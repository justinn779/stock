import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';

// 需求 008 的 A1、A2、A4～A8（e2e）。A3 與白話組句是單元測試（plainSummary.test.ts、ruleText.test.ts）。
// 真實資料的 QA 環境，疊 ui/docker-compose.008.yml 打開排程（A6、A7 要盤中檢查，台股 09:00～13:30 跑）。
// 整組依序執行，同一個環境只能跑一次。
test.describe.configure({ mode: 'serial' });

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:18080';
const OUTSIDE = { code: '2882', name: '國泰金' }; // 不在自選股
const RULE = '008 不在自選股的規則';

const errors: string[] = [];
function watchConsole(page: Page) {
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => errors.push(e.message));
}
async function api<T>(method: string, url: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(BASE + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json().catch(() => null)) as T };
}
const sql = (text: string) => execFileSync('docker', ['exec', 'stock-qa-postgres-1', 'psql', '-U', 'stockwash', '-d', 'stockwash_qa', '-tAc', text], { encoding: 'utf8' }).trim();
const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const tab = (page: Page, name: string) => page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name, exact: true });
async function go(page: Page, name: string) {
  await tab(page, name).click();
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
}

interface Rule { id: number; name: string; intradayConditions: { indicatorKey: string; operator: string; value: string }[]; conditionLogic: string;
  lastCheck: { result: string; skipReason: string | null; checkedAt: string } | null }
interface Trigger { id: number; ruleId: number; ruleName: string | null; ruleScope: string | null; ruleMarket: string | null; ruleCode: string | null;
  notifyStatus: string; matchedConditions: unknown[] }

test('準備：V22 在 PostgreSQL 成功', () => {
  expect(sql("SELECT success FROM flyway_schema_history WHERE version = '22'")).toBe('t');
  const cols = sql("SELECT string_agg(column_name || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_name = 'smart_order_trigger_log' AND column_name LIKE 'rule_%'");
  note('V22 欄位', cols);
  for (const c of ['rule_name', 'rule_scope', 'rule_market', 'rule_code']) expect(cols).toContain(`${c}:YES`);
});

test('A1 沒有規則、清單未產生時各有說明', async ({ page }) => {
  watchConsole(page);
  await page.goto('/');
  await expect(tab(page, '總覽')).toHaveAttribute('aria-selected', 'true');
  const alerts = page.locator('[aria-label="今天觸發的通知"]');
  await expect(alerts.locator('.empty')).toBeVisible();
  note('沒有規則', (await alerts.locator('.empty').innerText()).trim());
  await expect(alerts.getByRole('button', { name: '建立一條' })).toBeVisible(); // 引導去建立
  const picks = page.locator('[aria-label="今天的選股摘要"]');
  await expect(picks).toBeVisible();
  const text = (await picks.innerText()).trim();
  note('清單未產生', text);
  expect(text.split('\n').length, '不是只有標題').toBeGreaterThan(1);
});

test('A6、A7 不在自選股的股票：抓日線、RSI 與月線條件會判斷；通知紀錄有規則名稱，刪除後仍在', async ({ page }) => {
  test.setTimeout(600_000);
  watchConsole(page);
  const rule = await api<Rule>('POST', '/api/smart-order/rules', { name: RULE, scope: 'STOCK', market: 'TW', code: OUTSIDE.code, active: true,
    eodConditions: [], intradayConditions: [{ indicatorKey: 'RSI14', operator: 'GTE', value: '0' }, { indicatorKey: 'PRICE_VS_MA20', operator: 'GT', value: '-100000' }],
    conditionLogic: 'AND', maxNotificationsPerDay: 1 });
  expect(rule.status).toBeLessThan(300);
  const created = Date.now();
  // BE1：約 1 分鐘內有日線、ma20、rsi14
  await expect.poll(async () => {
    const { body } = await api<{ ma20?: number | null; rsi14?: number | null }[] | { bars?: unknown[] }>('GET', `/api/price/${OUTSIDE.code}/history?market=TW`);
    const bars = (Array.isArray(body) ? body : ((body as { bars?: unknown[] })?.bars ?? [])) as { ma20?: number | null; rsi14?: number | null }[];
    const last = bars.at(-1);
    return bars.length >= 20 && last?.ma20 != null && last?.rsi14 != null;
  }, { timeout: 120_000, intervals: [3_000] }).toBe(true);
  note('日線與指標', `${((Date.now() - created) / 1000).toFixed(0)} 秒`);
  // 條件檢查照常：兩個條件都一定成立。新規則要先有收盤判斷才會在盤中檢查（006 的設計），喚醒會補做錯過的收盤判斷
  expect((await api('GET', '/api/health/wake')).status).toBe(200);
  const met = async () => (await api<Trigger[]>('GET', '/api/smart-order/triggers')).body
    .filter((t) => t.ruleId === rule.body.id && t.notifyStatus !== 'SKIPPED' && t.matchedConditions.length === 2);
  await expect.poll(async () => (await met()).length, { timeout: 240_000, intervals: [5_000] }).toBeGreaterThan(0);
  const checked = (await api<Rule[]>('GET', '/api/smart-order/rules')).body.find((r) => r.id === rule.body.id)!.lastCheck;
  note('判斷', `成立 ${JSON.stringify((await met())[0])}；最後一次檢查 ${JSON.stringify(checked)}`);
  // 自選股與報價清單不含規則股票
  expect((await api<{ code: string }[]>('GET', '/api/symbols')).body.map((s) => s.code)).not.toContain(OUTSIDE.code);
  expect((await api<{ symbol: string }[]>('GET', '/api/quotes')).body.map((q) => q.symbol)).not.toContain(OUTSIDE.code);
  // 每天的抓取包含啟用中的規則股票（後端 log）
  const mine = async () => (await api<Trigger[]>('GET', '/api/smart-order/triggers')).body.filter((t) => t.ruleId === rule.body.id);
  const before = (await met())[0];
  note('通知紀錄', JSON.stringify(before));
  expect(before).toMatchObject({ ruleName: RULE, ruleScope: 'STOCK', ruleMarket: 'TW', ruleCode: OUTSIDE.code });

  await page.goto('/');
  await go(page, '條件通知');
  await expect(page.getByRole('tabpanel', { name: '條件通知' }).getByText(RULE).first()).toBeVisible();
  await go(page, '總覽');
  const today = page.locator('[aria-label="今天觸發的通知"]');
  await expect(today).toContainText(RULE);
  note('首頁今天觸發', (await today.innerText()).replace(/\s+/g, ' '));
  await go(page, '條件通知');
  expect((await api('DELETE', `/api/smart-order/rules/${rule.body.id}`)).status).toBeLessThan(300);
  const after = (await mine())[0];
  expect(after, '刪除後仍有當時的規則').toMatchObject({ ruleName: RULE, ruleScope: 'STOCK', ruleMarket: 'TW', ruleCode: OUTSIDE.code });
  await page.reload();
  await go(page, '條件通知');
  await page.getByRole('button', { name: /^通知紀錄/ }).click();
  const row = page.getByRole('tabpanel', { name: '條件通知' }).locator('li, tr').filter({ hasText: RULE }).first();
  await expect(row, '刪除後畫面仍顯示規則名稱').toBeVisible();
  const line = (await row.innerText()).replace(/\s+/g, ' ');
  note('刪除後的紀錄', line);
  expect(line, '條件用白話').toMatch(/RSI|20 日均線|月線/);
  expect(line).not.toContain('已刪除的規則');
  // 規則都刪掉後首頁改成「還沒有條件通知，建立一條」（spec：沒有規則時引導去建立），今天的紀錄只在條件通知分頁
  await go(page, '總覽');
  note('刪除後首頁', (await page.locator('[aria-label="今天觸發的通知"]').innerText()).replace(/\s+/g, ' '));
});

test('A1 首頁四區的順序、點自選股進個股；A2 個股頁沒有總經', async ({ page }) => {
  watchConsole(page);
  await page.goto('/');
  const labels = ['自選股今天', '今天的選股摘要', '今天觸發的通知', '大盤與總經', '總覽']; // 最後一個是 007-3 原有的內容
  const ys: number[] = [];
  for (const l of labels) {
    const region = page.getByRole('tabpanel', { name: '總覽' }).getByRole('region', { name: l, exact: true });
    await expect(region).toBeVisible();
    ys.push((await region.boundingBox())!.y);
  }
  note('位置', labels.map((l, i) => `${l} ${ys[i].toFixed(0)}`).join('、'));
  for (let i = 1; i < ys.length; i++) expect(ys[i], `${labels[i]} 在 ${labels[i - 1]} 下面`).toBeGreaterThanOrEqual(ys[i - 1]);
  // 總經在首頁，按「看更多」展開
  const market = page.locator('[aria-label="大盤與總經"]');
  await market.getByRole('button', { name: '看更多' }).click();
  await expect(market.getByRole('button', { name: '收合' })).toBeVisible();
  // 點自選股今天的一檔
  const movers = page.locator('[aria-label="自選股今天"] .today-row');
  await expect.poll(() => movers.count(), { timeout: 90_000 }).toBeGreaterThan(0);
  const picked = (await movers.first().locator('.symbol-main').innerText()).trim();
  await movers.first().click();
  await expect(tab(page, '個股')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('plain-summary')).toBeVisible({ timeout: 90_000 });
  note('點了', picked);
  // A2：個股頁沒有總經區塊
  await expect(page.locator('[aria-label="大盤與總經"]:visible')).toHaveCount(0);
  // 舊版個股頁的總經區塊（MacroSection，標題「總體經濟」）；評分卡本來就有「總經面」這個面向，不算
  await expect(page.getByRole('tabpanel', { name: '個股' }).locator('.macro-section')).toHaveCount(0);
  await expect(page.getByRole('tabpanel', { name: '個股' }).getByRole('heading', { name: /總體經濟/ })).toHaveCount(0);
});

test('A4 術語說明、均線交叉在評分後面、白話結論', async ({ page }) => {
  watchConsole(page);
  await page.goto('/');
  await go(page, '個股');
  const summary = page.getByTestId('plain-summary');
  await expect(summary).toBeVisible({ timeout: 90_000 });
  note('白話結論', (await summary.innerText()).trim());
  expect(await summary.innerText()).toMatch(/偏強|偏弱|中性/);
  const terms = page.locator('button.term:visible');
  await expect.poll(() => terms.count(), { timeout: 30_000 }).toBeGreaterThan(0);
  const names = await terms.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  note('術語提示', names.slice(0, 8).join('｜'));
  await terms.first().click();
  await expect(page.locator('.term-tip[role="note"]').first()).toBeVisible();
  // 均線交叉：在白話結論與評分之後、預設收合
  const cross = page.getByText('均線交叉試算').first();
  await expect(cross).toBeVisible();
  expect((await cross.boundingBox())!.y, '均線交叉在白話結論下面').toBeGreaterThan((await summary.boundingBox())!.y);
  const score = page.locator('.score-card, [class*="score"]').first();
  if (await score.count()) expect((await cross.boundingBox())!.y, '均線交叉在評分下面').toBeGreaterThan((await score.boundingBox())!.y);
});

// 每日選股用假清單（清單內容的正確性在 003 的固定資料案例）。偏多兩檔短期分數同為 0.55
const dims = (code: string) => ['TECHNICAL', 'CHIP', 'FUNDAMENTAL', 'MACRO'].map((d) => ({ dimension: d, score: 0.1, weight: 0.25, rationale: `${code} ${d} 理由` }));
const signal = (rank: number, code: string, name: string, direction: string, shortScore: number, midScore: number) => ({
  rank, code, name, market: 'TW', exchange: 'TWSE', direction, close: 100.5, shortScore, midScore, dimensions: dims(code), expectedMovePct: 1.5 });
const LIST = {
  dataDate: '2026-12-23', completedAt: '2026-12-23T22:10:00+08:00', strategyVersion: 'v1', scannedCount: 1873,
  scannedByMarket: { TWSE: 1000, TPEX: 873 }, eligibleCount: 1500, lastRun: null, disclaimer: '依公開資料計算的訊號，不是獲利保證或投資建議',
  long: [signal(1, '2603', '長榮', 'LONG', 0.55, 0.4), signal(2, '3008', '大立光', 'LONG', 0.55, 0.2), signal(3, '2308', '台達電', 'LONG', 0.5, 0.3)],
  short: [signal(1, '1216', '統一', 'SHORT', -0.47, -0.1)],
};

test('A4 同分寫出排名依據、目標幅度有說明；A8 選股卡片直接開個股、不加自選；A1 首頁的選股前 3 檔', async ({ page }) => {
  watchConsole(page);
  await page.route('**/api/screener/signals', (r) => r.fulfill({ json: LIST }));
  await page.goto('/');
  const before = (await api<{ code: string }[]>('GET', '/api/symbols')).body.length;
  // A1：首頁的選股摘要，點一檔進個股
  const picks = page.locator('[aria-label="今天的選股摘要"]');
  for (const code of ['2603', '3008', '2308', '1216']) await expect(picks).toContainText(code);
  note('首頁選股摘要', (await picks.innerText()).replace(/\s+/g, ' '));
  await tab(page, '每日選股').click();
  const panel = page.locator('.screener-panel');
  const card = (code: string) => panel.locator('.screener-card', { hasText: code });
  for (const code of ['2603', '3008']) await expect(card(code).locator('.screener-tie')).toHaveText('同分，依中期分數排序');
  await expect(card('2308').locator('.screener-tie')).toHaveCount(0);
  await expect(card('1216').locator('.screener-tie')).toHaveCount(0);
  const term = card('2603').getByRole('button', { name: /^目標幅度：/ });
  await expect(term).toBeVisible();
  note('目標幅度說明', (await term.getAttribute('aria-label')) ?? '');
  // F4-2：整張卡片開個股，不加自選
  await card('2308').locator('button.screener-open').click();
  await expect(tab(page, '個股')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.stock-header-code')).toHaveText('2308');
  await expect(page.getByTestId('plain-summary')).toBeVisible({ timeout: 90_000 });
  note('頁首', (await page.locator('.stock-header-top').innerText()).replace(/\s+/g, ' '));
  // 不在自選的股票頁首有「＋ 加自選」
  await expect(page.getByRole('button', { name: /加自選/ }).first()).toBeVisible();
  expect((await api<{ code: string }[]>('GET', '/api/symbols')).body.length, '開個股不會加自選').toBe(before);
});

const TEMPLATES: [string, { indicatorKey: string; operator: string; value: string }[], string][] = [
  ['跌破 20 日均線', [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }], 'AND'],
  ['站上 20 日均線', [{ indicatorKey: 'PRICE_VS_MA20', operator: 'GT', value: '0' }], 'AND'],
  ['單日漲跌超過 3%', [{ indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GTE', value: '3' }, { indicatorKey: 'PRICE_CHANGE_PCT', operator: 'LTE', value: '-3' }], 'OR'],
  ['RSI 過熱', [{ indicatorKey: 'RSI14', operator: 'GTE', value: '70' }], 'AND'],
  ['RSI 過冷', [{ indicatorKey: 'RSI14', operator: 'LTE', value: '30' }], 'AND'],
];

test('A5 每一種範本都能存檔、白話顯示，內容和手動建立相同', async ({ page }) => {
  watchConsole(page);
  await page.goto('/');
  await go(page, '條件通知');
  for (const [name, conditions, logic] of TEMPLATES) {
    await page.getByRole('button', { name: /新增規則|新增/ }).first().click();
    await page.getByRole('group', { name: '常用範本' }).getByRole('button', { name, exact: true }).click();
    const ruleName = `範本 ${name}`;
    await page.getByPlaceholder('例如：台積電融資過熱').fill(ruleName);
    await page.getByLabel('搜尋個股').fill('2330');
    await page.locator('.symbol-search-result, [role="option"]').filter({ hasText: '2330' }).first().click();
    await expect(page.getByRole('button', { name: '更換' })).toBeVisible();
    const plain = (await page.getByTestId('rule-plain').innerText()).trim();
    note(name, plain);
    expect(plain).not.toMatch(/PRICE_|RSI14|MA20 ≤|目前價 -/);
    await page.getByRole('button', { name: '儲存', exact: true }).click();
    await expect(page.getByText(ruleName).first()).toBeVisible();
    const saved = (await api<Rule[]>('GET', '/api/smart-order/rules')).body.find((r) => r.name === ruleName)!;
    expect(saved.intradayConditions.map(({ indicatorKey, operator, value }) => ({ indicatorKey, operator, value: String(+value) })),
      `${name} 和手動建立相同`).toEqual(conditions.map((c) => ({ ...c, value: String(+c.value) })));
    expect(saved.conditionLogic).toBe(logic);
  }
  // 規則列表用白話
  const list = await page.getByRole('tabpanel', { name: '條件通知' }).innerText();
  expect(list).not.toMatch(/目前價 - MA20/);
  for (const r of (await api<Rule[]>('GET', '/api/smart-order/rules')).body) await api('DELETE', `/api/smart-order/rules/${r.id}`);
});

for (const width of [375, 768, 1360]) {
  test(`A8 ${width}px：沒有左右捲動${width === 375 ? '；自選股預設收合、點股票捲到內容；頁首只剩圖示、沒有「/」、美股名稱' : ''}`, async ({ page }) => {
    watchConsole(page);
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    for (const name of ['總覽', '個股', '每日選股', '條件通知']) {
      await go(page, name);
      await page.waitForTimeout(1_500);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, `${name} 沒有左右捲動`).toBeLessThanOrEqual(0);
    }
    if (width !== 375) return;
    await go(page, '個股');
    const toggle = page.locator('.watchlist-collapse-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.global-search-kbd')).toBeHidden();
    for (const label of ['設定', '重新抓取資料']) {
      const b = page.getByRole('button', { name: label, exact: true });
      await expect(b).toBeVisible();
      expect((await b.innerText()).trim(), `${label} 只剩圖示`).toBe('');
    }
    await toggle.click();
    const rows = page.locator('.watchlist-row');
    await expect(rows.first()).toBeVisible();
    const us = rows.filter({ hasText: 'AAPL' });
    if (await us.count()) { note('AAPL 列', (await us.innerText()).replace(/\s+/g, ' ')); expect(await us.innerText()).not.toMatch(/Apple Inc|…/); }
    await rows.filter({ hasText: '2317' }).first().click();
    await expect(page.getByTestId('plain-summary')).toBeInViewport({ timeout: 30_000 });
  });
}

test('console 沒有 error', () => {
  expect(errors).toEqual([]);
});
