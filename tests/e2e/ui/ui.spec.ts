import { expect, test, type Page } from '@playwright/test';

// 需求 005 的 A1～A5、A7（畫面）。數字的正確性與 Telegram 推播由 003／004 的固定資料案例負責（A6）。
// 用一般的 QA 環境（真實資料、全新資料庫），整組依序執行；同一個環境只能跑一次。
test.describe.configure({ mode: 'serial' });

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:18080';
const WARNING = '過去一年回測為虧損，僅供觀察';
const EXTRA = [['2886', '兆豐金'], ['2412', '中華電'], ['2603', '長榮'], ['1101', '台泥'], ['2882', '國泰金'], ['2881', '富邦金'],
  ['2308', '台達電'], ['2891', '中信金']] as const; // 加上內建 4 檔共 12 檔（A5 要 10 檔以上）
const LONG_RULE = '台積電融資過熱並且外資連續賣超三天以上的長名稱規則';
const WIDTHS = [375, 768, 1024, 1360] as const;

/** 改名對照表的舊名稱（A2）。「成功率」要看前後文，另外檢查。 */
const OLD_NAMES = ['全市場訊號篩選', '今日訊號', '預測紀錄', '綜合評分', '短期分數', '預計漲跌幅', '回測（MA5/MA20', 'MA5/MA20 策略',
  '策略總報酬率', '歷史回測', '勝率', '進榜門檻', '智慧單', '今日已武裝', '待隔日條件成立', '隔日條件', '即時條件', '觸發歷史', '版本歷史'];

const errors: string[] = [];
function watchConsole(page: Page) {
  // A4 故意讓 POST /api/symbols 回 500（模擬加入失敗），那一筆不算
  page.on('console', (m) => m.type() === 'error' && !(m.text().includes('500') && m.location().url.endsWith('/api/symbols'))
    && errors.push(`${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => errors.push(e.message));
}

const tabs = (page: Page) => page.getByRole('tablist', { name: '主分頁' });
async function mainTab(page: Page, name: '總覽' | '個股' | '每日選股' | '我的策略' | '條件通知') {
  const tab = tabs(page).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}
async function subTab(page: Page, name: '今日清單' | '歷史結果' | '選股策略') {
  const tab = page.getByRole('tablist', { name: '每日選股分頁' }).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

async function api<T>(method: string, url: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(BASE + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json().catch(() => null)) as T };
}

async function chartWidth(page: Page) {
  const chart = page.locator('.trend-panel .recharts-surface').first();
  await expect(chart).toBeVisible({ timeout: 90_000 });
  return (await chart.boundingBox())!.width;
}

/** 點開目前畫面上所有收合的區塊（A2 找舊名稱、A3 收合內容）。 */
async function expandAll(page: Page) {
  for (let round = 0; round < 3; round++) {
    const closed = page.locator('main button[aria-expanded="false"]:visible, .tab-page button[aria-expanded="false"]:visible');
    const n = await closed.count();
    if (!n) return;
    for (let i = n - 1; i >= 0; i--) await closed.nth(i).click().catch(() => {});
  }
}

test('準備：12 檔自選股、一條長名稱的條件通知規則', async () => {
  for (const [code, nameZh] of EXTRA) {
    const res = await api('POST', '/api/symbols', { code, market: 'TW', nameZh });
    expect(res.status, code).toBeLessThan(300);
  }
  expect((await api<unknown[]>('GET', '/api/symbols')).body.length).toBeGreaterThanOrEqual(10);
  const catalog = (await api<{ key: string; timing: string; scope: string; valueType: string }[]>('GET', '/api/smart-order/catalog')).body;
  const key = catalog.find((x) => x.timing === 'INTRADAY' && x.scope === 'STOCK' && x.valueType === 'NUMBER')!.key;
  const rule = await api('POST', '/api/smart-order/rules', { name: LONG_RULE, scope: 'STOCK', market: 'TW', code: '2330', active: true,
    eodConditions: [], intradayConditions: [{ indicatorKey: key, operator: 'GTE', value: '100000' }], conditionLogic: 'AND', maxNotificationsPerDay: 3 });
  expect(rule.status).toBeLessThan(300);
});

test('A1 主分頁與子分頁；切換後表單內容還在、走勢圖正常', async ({ page }) => {
  watchConsole(page);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto('/');
  // 007-3：主分頁加上總覽（預設頁）與我的策略（front.md「畫面與狀態」），其餘照 005
  await expect(tabs(page).getByRole('tab')).toHaveText(['總覽', '個股', '每日選股', '我的策略', '條件通知']);
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  await mainTab(page, '個股');
  await expect(page.locator('.layout-left')).toBeVisible(); // 自選股
  await expect(page.locator('.standard-score-panel')).toBeVisible();
  // 008 F1-4：總經從個股頁移到首頁（「大盤與總經」按「看更多」才展開，008 的 A2 另外檢查）
  await expect(page.getByRole('tabpanel', { name: '個股' }).getByRole('heading', { name: /總體經濟/ })).toHaveCount(0);
  await expect(page.locator('.screener-panel')).toHaveCount(0);
  await expect(page.locator('.smart-order-panel')).toHaveCount(0);
  const before = await chartWidth(page);
  expect(before).toBeGreaterThan(200);

  await mainTab(page, '每日選股');
  await expect(page.locator('.layout-left')).toBeHidden(); // 每日選股不顯示自選股
  const screener = page.locator('.screener-panel');
  await expect(screener.getByRole('heading', { name: /每日選股/ })).toBeVisible();
  await expect(screener.locator('.tab-intro')).toContainText('每個交易日收盤後');
  await expect(page.getByRole('tablist', { name: '每日選股分頁' }).getByRole('tab')).toHaveText(['今日清單', '歷史結果', '選股策略']);
  await expect(screener.locator('.screener-performance-warning')).toHaveText(WARNING); // A7：資料庫是空的也要有
  await page.screenshot({ path: test.info().outputPath('a1-today-1360.png'), fullPage: true });
  await subTab(page, '歷史結果');
  await expect(screener.getByLabel('方向')).toBeVisible();
  await expect(screener.locator('.screener-performance-warning')).toBeHidden(); // 歷史結果不用加
  await subTab(page, '選股策略');
  await expect(page.getByRole('region', { name: '目前版本' })).toContainText('目前使用');
  await page.screenshot({ path: test.info().outputPath('a1-strategy-1360.png'), fullPage: true });
  await subTab(page, '今日清單');

  await mainTab(page, '條件通知');
  const alerts = page.locator('.smart-order-panel');
  await expect(alerts.getByRole('heading', { name: /條件通知/ })).toBeVisible();
  await expect(alerts.locator('.tab-intro')).toHaveText('條件成立時用 Telegram 通知，不會自動下單。');
  await expect(alerts.locator('.smart-order-rule-item', { hasText: LONG_RULE })).toContainText('等待盤後條件成立');
  await alerts.locator('.smart-order-add-button').click();
  const name = alerts.getByPlaceholder('例如：台積電融資過熱');
  await name.fill('QA 填到一半');
  await expect(alerts).toContainText('盤後條件（用收盤資料判斷，符合才會監看盤中條件）');
  await expect(alerts).toContainText('盤中條件（用盤中最新報價判斷）');

  await mainTab(page, '個股');
  await expect.poll(() => chartWidth(page), { message: '切回個股後走勢圖要重畫' }).toBeGreaterThan(before * 0.9);
  await mainTab(page, '每日選股');
  await mainTab(page, '條件通知');
  await expect(name, '切換主分頁後表單內容還在').toHaveValue('QA 填到一半');
  await mainTab(page, '個股');
  expect(await chartWidth(page)).toBeGreaterThan(before * 0.9);
  await page.screenshot({ path: test.info().outputPath('a1-back-to-stock-1360.png'), fullPage: true });
});

test('A2 網頁找不到舊名稱；更新按鈕說明範圍', async ({ page }) => {
  test.setTimeout(600_000);
  watchConsole(page);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.goto('/');
  const refresh = page.locator('.refresh-button');
  await expect(refresh).toHaveText('重新抓取資料');
  await expect(refresh).toHaveAttribute('title', /不會重跑每日選股/);
  // 冒煙：用真實資料抓一次（全新資料庫沒有日線，均線試算的欄位不會出現）
  await refresh.click();
  await expect(refresh).toBeDisabled();
  await expect(refresh).toBeEnabled({ timeout: 280_000 });
  await page.reload();
  await mainTab(page, '個股'); // 007-3：重新整理後回到總覽
  await expect(page.locator('.standard-score-panel')).toContainText('本檔評分');
  await expect(page.locator('.backtest-panel')).toContainText('均線交叉試算');
  await expect(page.locator('.backtest-panel .skeleton')).toHaveCount(0, { timeout: 90_000 });
  await expandAll(page);
  await mainTab(page, '每日選股');
  for (const name of ['今日清單', '歷史結果', '選股策略'] as const) {
    await subTab(page, name);
    await page.waitForLoadState('networkidle');
    await expandAll(page);
  }
  await mainTab(page, '條件通知');
  await page.locator('.smart-order-add-button').click().catch(() => {}); // A1 沒有存檔，重新開啟頁面後要再開表單
  await expandAll(page);

  const text = await page.evaluate(() => {
    const attrs = [...document.querySelectorAll('[title], [aria-label], [placeholder]')]
      .map((e) => [e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('placeholder')].join(' '));
    const options = [...document.querySelectorAll('option')].map((o) => o.textContent);
    return [document.body.textContent, ...attrs, ...options].join('\n');
  });
  const found = OLD_NAMES.filter((n) => text.includes(n));
  expect(found, '網頁還有舊名稱').toEqual([]);
  const bareSuccess = [...text.matchAll(/(.{0,6})成功率/g)].map((m) => m[0]).filter((s) => !/(實際|回測|對照組)成功率$/.test(s));
  expect(bareSuccess, '「成功率」要標明實際或回測').toEqual([]);
  // 條件的選項（後端 IndicatorKey）：表單要先加條件才會列出，直接看 catalog
  const labels = (await api<{ label: string }[]>('GET', '/api/smart-order/catalog')).body.map((x) => x.label);
  expect(labels.filter((l) => l.startsWith('本檔評分：')), '條件選項').toHaveLength(12);
  expect(labels.filter((l) => OLD_NAMES.some((n) => l.includes(n))), '條件選項的舊名稱').toEqual([]);
  if (await page.locator('.backtest-panel').getByText('無交易紀錄').count()) {
    test.info().annotations.push({ type: '未測', description: '均線交叉試算沒有交易，「獲利交易比例」「均線交叉報酬率」不會顯示' });
  } else {
    expect(text).toContain('獲利交易比例');
    expect(text).toContain('均線交叉報酬率');
  }
  test.info().annotations.push({ type: 'A2', description: `檢查文字 ${text.length} 字，舊名稱 ${OLD_NAMES.length} 個` });
});

// ---------------------------------------------------------------- A3、A4、A7（清單） ----

const reason = (dimension: string, score: number, rationale: string) => ({ dimension, score, rationale });
const dims = (tag: string) => [reason('TECHNICAL', 0.8, `${tag} 技術面理由`), reason('CHIP', 0.5, `${tag} 籌碼面理由`),
  reason('FUNDAMENTAL', 0.2, `${tag} 基本面理由`), reason('MACRO', -0.1, `${tag} 總經理由`)];
const signal = (rank: number, code: string, name: string, direction: 'LONG' | 'SHORT', shortScore: number, expectedMovePct: number) => ({
  rank, code, name, market: 'TW', exchange: 'TWSE', direction, close: 100.5, shortScore, midScore: 0.1, dimensions: dims(code), expectedMovePct });
/** 清單用假資料：這裡只驗畫面行為，清單內容的正確性在 003 的固定資料案例。 */
const LIST = {
  dataDate: '2026-12-21', completedAt: '2026-12-21T22:10:00+08:00', strategyVersion: 'v1', scannedCount: 1873,
  scannedByMarket: { TWSE: 1000, TPEX: 873 }, eligibleCount: 1500, lastRun: null, disclaimer: '依公開資料計算的訊號，不是獲利保證或投資建議',
  long: [signal(1, '2603', '長榮', 'LONG', 0.62, 1.23), signal(2, '3008', '大立光', 'LONG', 0.55, 2.5)],
  short: [signal(1, '1216', '統一', 'SHORT', -0.47, 1.23)],
};

test('A3、A4、A7 今日清單：警示、理由收合、加自選、查看、頁首搜尋', async ({ page }) => {
  watchConsole(page);
  await page.route('**/api/screener/signals', (r) => r.fulfill({ json: LIST }));
  // 1216 加入失敗
  await page.route('**/api/symbols', (r) => {
    const body = r.request().postData() ?? '';
    if (r.request().method() === 'POST' && body.includes('"1216"')) return r.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR', message: '測試用的失敗' } });
    return r.continue();
  });
  for (const width of [1360, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await mainTab(page, '每日選股');
    const panel = page.locator('.screener-panel');
    const warning = panel.locator('.screener-performance-warning');
    await expect(warning, 'A7 不用點開就看得到').toBeVisible();
    await expect(warning).toHaveText(WARNING);
    const box = await warning.evaluate((e) => ({ s: e.scrollWidth, c: e.clientWidth, top: e.getBoundingClientRect().top }));
    expect(box.s, 'A7 警示不能被截斷').toBeLessThanOrEqual(box.c + 1);
    const list = await panel.locator('.screener-columns').boundingBox();
    expect(box.top, '警示在清單上方').toBeLessThan(list!.y);
    await expect(panel.getByRole('button', { name: '關閉' })).toHaveCount(0);

    // A3
    const card = (code: string) => panel.locator('.screener-card', { hasText: code });
    for (const s of [...LIST.long, ...LIST.short]) {
      await expect(card(s.code).locator('.screener-reasons')).toHaveCount(0);
      await expect(card(s.code)).toContainText(`${s.direction === 'SHORT' ? '-' : '+'}${s.expectedMovePct.toFixed(2)}%`); // A2 正負號
      await expect(card(s.code)).toContainText('評分（短期）');
      await expect(card(s.code)).toContainText('目標幅度');
      const toggle = card(s.code).getByRole('button', { name: '理由' });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(card(s.code).locator('.screener-reasons li')).toHaveText(s.dimensions.map((d) => new RegExp(d.rationale)));
    }
    await page.screenshot({ path: test.info().outputPath(`a3-today-${width}.png`), fullPage: true });
    if (width === 375) break; // 加入的動作只做一次（會寫入資料庫）

    // A4：已在自選的顯示「查看」
    // 008 F2-4：卡片本身（.screener-open）開個股，「加自選／查看」是獨立的按鈕
    const action = (code: string) => card(code).locator('.screener-pick-action');
    const tracked = action('2603');
    await expect(tracked).toContainText('查看');
    // 加入成功：留在清單，變「查看」
    const rows = page.locator('.watchlist-row');
    const count = await rows.count();
    const add = action('3008');
    await expect(add).toContainText('加自選');
    await add.click();
    await expect(add).toContainText('查看');
    await expect(page.locator('.toast', { hasText: '已加入自選股' })).toHaveCount(1);
    await expect(tabs(page).getByRole('tab', { name: '每日選股' })).toHaveAttribute('aria-selected', 'true');
    await expect(rows).toHaveCount(count + 1);
    // 加入失敗：顯示錯誤，沒有成功提示，按鈕不變
    const fail = action('1216');
    await fail.click();
    await expect(page.locator('.error-banner')).toBeVisible();
    await expect(fail).toContainText('加自選');
    await expect(page.locator('.toast', { hasText: '已加入自選股' })).toHaveCount(1); // 還是上一次那一個
    await expect(rows).toHaveCount(count + 1);
    await page.screenshot({ path: test.info().outputPath('a4-add-failed.png'), fullPage: true });
    // 查看 → 個股頁並選到該檔
    for (const code of ['3008', '2603']) {
      await mainTab(page, '每日選股');
      await action(code).click();
      await expect(tabs(page).getByRole('tab', { name: '個股' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.stock-header-code')).toHaveText(code);
      await expect(page.locator('.watchlist-row', { hasText: code }).locator('.watchlist-row-main')).toHaveAttribute('aria-current', 'true');
      expect(await page.evaluate(() => window.scrollY)).toBeLessThan(5);
    }
  }

  // A4：頁首搜尋（已追蹤、新加入）都切到個股頁
  for (const [code, name] of [['2330', '台積電'], ['2884', '玉山金']]) {
    await page.setViewportSize({ width: 1360, height: 900 });
    await mainTab(page, '條件通知');
    await page.getByLabel('搜尋代碼或名稱').fill(code);
    const result = page.locator('.global-search-popover .symbol-search-result', { hasText: code });
    await expect(result).toContainText(name);
    await result.click();
    await expect(tabs(page).getByRole('tab', { name: '個股' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.stock-header-code')).toHaveText(code);
  }
});

// ---------------------------------------------------------------- A5 ----

/** 整頁左右捲動、一字一行、被截斷的文字。 */
async function layoutProblems(page: Page) {
  return page.evaluate(() => {
    const visible = (e: Element) => (e as HTMLElement).offsetParent !== null || getComputedStyle(e).position === 'fixed';
    const squeezed: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>('body *')) {
      if (!visible(e) || e.closest('svg')) continue;
      const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join('');
      if (own.length < 3) continue;
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      const font = parseFloat(cs.fontSize), line = parseFloat(cs.lineHeight) || font * 1.4;
      if (r.width > 0 && r.width < font * 2.2 && r.height > line * 2.5) squeezed.push(own.slice(0, 20));
    }
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, squeezed };
  });
}

/** 區塊旁的大片空白：同一個 .grid 裡，每個區塊不是佔滿整列，就是旁邊有另一個區塊。 */
async function blankBeside(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const grid of document.querySelectorAll<HTMLElement>('.grid')) {
      if (grid.offsetParent === null) continue;
      const g = grid.getBoundingClientRect();
      const kids = [...grid.children].filter((k) => (k as HTMLElement).offsetParent !== null).map((k) => ({ c: k.className, r: k.getBoundingClientRect() }));
      for (const k of kids) {
        const full = k.r.width >= g.width * 0.9;
        const partner = kids.some((o) => o !== k && Math.abs(o.r.top - k.r.top) < 5);
        if (!full && !partner) out.push(`${k.c}：寬 ${Math.round(k.r.width)}／${Math.round(g.width)}`);
      }
    }
    return out;
  });
}

for (const width of WIDTHS) {
  test(`A5 ${width}px：沒有整頁左右捲動、一字一行、大片空白`, async ({ page }) => {
    watchConsole(page);
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
    await page.goto('/');
    const tracked = (await api<unknown[]>('GET', '/api/symbols')).body.length;
    expect(tracked).toBeGreaterThanOrEqual(10);
    await expect(page.locator('.watchlist-row')).toHaveCount(tracked, { timeout: 30_000 });
    await expect(page.locator('.standard-score-panel .skeleton')).toHaveCount(0, { timeout: 90_000 });
    const pages: [string, () => Promise<void>][] = [
      ['stock', async () => { await mainTab(page, '個股'); await expandAll(page); }],
      ['today', async () => { await mainTab(page, '每日選股'); await subTab(page, '今日清單'); }],
      ['history', async () => { await subTab(page, '歷史結果'); await page.waitForLoadState('networkidle'); }],
      ['strategy', async () => { await subTab(page, '選股策略'); await page.waitForLoadState('networkidle'); await expandAll(page); }],
      ['alerts', async () => { await mainTab(page, '條件通知'); await expandAll(page); }],
    ];
    const problems: string[] = [];
    for (const [name, go] of pages) {
      await go();
      await page.waitForTimeout(500);
      const p = await layoutProblems(page);
      if (p.overflow > 0) problems.push(`${name} 整頁超出 ${p.overflow}px`);
      if (p.squeezed.length) problems.push(`${name} 一字一行：${p.squeezed.join('、')}`);
      if (name === 'stock') for (const b of await blankBeside(page)) problems.push(`${name} 旁邊空白 ${b}`);
      await page.screenshot({ path: test.info().outputPath(`a5-${name}-${width}.png`), fullPage: true });
    }

    await mainTab(page, '個股');
    if (width >= 1100) {
      // FE2：走勢與評分並排、基本面籌碼與均線試算並排
      const top = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y;
      expect(Math.abs((await top('.trend-panel')) - (await top('.standard-score-panel')))).toBeLessThan(5);
      const pair = await page.locator('.backtest-panel').evaluate((e) => [e.getBoundingClientRect().top, e.previousElementSibling!.getBoundingClientRect().top]);
      expect(Math.abs(pair[0] - pair[1]), '基本面籌碼與均線試算並排').toBeLessThan(5);
    }
    if (width < 768) {
      // FE3：頁首不固定、不顯示「每 30 秒自動更新」；主分頁一列放得下
      const header = page.locator('header').first();
      expect(await header.evaluate((e) => getComputedStyle(e).position)).not.toMatch(/sticky|fixed/);
      await expect(page.getByText('每 30 秒自動更新')).toBeHidden();
      const tops = await tabs(page).getByRole('tab').evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tops).size, '主分頁要一列').toBe(1);
      test.info().annotations.push({ type: 'A5', description: `375px 頁首高 ${Math.round((await header.boundingBox())!.height)}px` });
      // FE1：規則名稱不會一字一行
      await mainTab(page, '條件通知');
      const title = page.locator('.smart-order-rule-item', { hasText: LONG_RULE }).locator('.smart-order-rule-title');
      expect((await title.boundingBox())!.width, '規則名稱的寬度').toBeGreaterThan(200);
      await page.screenshot({ path: test.info().outputPath(`a5-rule-${width}.png`), fullPage: true });
      await mainTab(page, '個股');
    }
    if (width >= 768 && width < 1100) {
      // FE17 之後自選股可以在自己的區塊內捲動，「⋮」選單仍要點得到「移除」
      const last = page.locator('.watchlist-row').last();
      await last.scrollIntoViewIfNeeded();
      await last.locator('.watchlist-menu-trigger').click();
      const remove = page.locator('.watchlist-menu-popover').getByText('移除');
      await expect(remove).toBeVisible();
      const r = (await remove.boundingBox())!;
      expect(r.x >= 0 && r.x + r.width <= width, `「移除」在畫面內：x=${r.x} w=${r.width}`).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`a5-menu-${width}.png`) });
      await page.keyboard.press('Escape');
    }
    expect(problems).toEqual([]);
  });
}

test('console 沒有 error', () => {
  expect(errors, errors.join('\n')).toEqual([]);
});
