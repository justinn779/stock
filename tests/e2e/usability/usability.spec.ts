import { expect, test, type Page } from '@playwright/test';
import { FRIDAY, fugle, mis, MONDAY, TW_NOW } from '../quotes/cases.ts';
import { loadDaily, restart, setBodies, settle, track, up } from '../quotes/env.ts';
import { BASE, get } from '../screener/env.ts';
import { MOVERS, OPEN_BODIES, pctPattern, plainSummary, SIGNALS, TEMPLATES, WATCH, type Condition, type Dimension } from './cases.ts';

// 需求 008 的 A1、A2、A4、A5、A7、A8（畫面）。A3 是前端單元測試；A6 由 006 的「不在自選股」案例和這裡的 A5（搜尋全部股票）涵蓋。
// 環境沿用 010／006 的假報價來源：真的觸發條件通知，通知紀錄和首頁的內容才是後端寫的。
// 每日選股清單、舊的通知紀錄（沒有快照欄位）用 page.route 換成假資料，只驗畫面規則；清單內容的正確性在 003。
// 瀏覽器的時間用 page.clock 固定在 QA 環境的時間，首頁的「今天」才會和後端一致。
// 依序執行，時間只往前走；一項失敗時後面照樣執行（workers 1）。
test.setTimeout(900_000);

const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const tabs = (page: Page) => page.getByRole('tablist', { name: '主分頁' });
type Tab = '總覽' | '個股' | '每日選股' | '我的策略' | '條件通知';
async function mainTab(page: Page, name: Tab) {
  const tab = tabs(page).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}
const selected = (page: Page, name: Tab) => expect(tabs(page).getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
const home = (page: Page) => page.getByRole('tabpanel', { name: '總覽' });
const today = (page: Page, name: '自選股今天' | '今天的選股摘要' | '今天觸發的通知' | '大盤與總經') => page.getByRole('region', { name, exact: true });
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const call = (method: string, url: string, body?: unknown) =>
  fetch(`${BASE}${url}`, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });

/** 固定瀏覽器時間（台北）後開首頁。 */
async function open(page: Page, at: string, width = 1360) {
  await page.clock.setFixedTime(new Date(`${at}+08:00`));
  await page.setViewportSize({ width, height: width < 768 ? 812 : 900 });
  await page.goto('/');
  await selected(page, '總覽');
}
const errors: string[] = [];
function watchConsole(page: Page) {
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => errors.push(e.message));
}

interface Rule { id: number; name: string; code: string | null; market: string; scope: string; active: boolean; eodConditions: Condition[];
  intradayConditions: Condition[]; conditionLogic: string; maxNotificationsPerDay: number }
interface Log { id: number; ruleId: number; ruleName: string | null; ruleScope: string | null; ruleMarket: string | null; ruleCode: string | null;
  triggeredAt: string; stage: string; matchedConditions: Condition[]; notifyStatus: string; errorMessage: string | null }
/** 規則 id：規則還在就從清單找，刪了就從通知紀錄的快照找（失敗後 worker 重開，模組裡的變數會不見）。 */
async function ruleId(name: string): Promise<number> {
  const rule = (await get<Rule[]>('/api/smart-order/rules')).body.find((r) => r.name === name);
  if (rule) return rule.id;
  const log = (await get<Log[]>('/api/smart-order/triggers')).body.find((l) => l.ruleName === name);
  if (!log) throw new Error(`找不到規則 ${name}`);
  return log.ruleId;
}
async function addRule(name: string, intraday: Condition[]) {
  const res = await call('POST', '/api/smart-order/rules', { name, scope: 'STOCK', market: 'TW', code: '2330', active: true, eodConditions: [],
    intradayConditions: intraday, conditionLogic: 'AND', maxNotificationsPerDay: 1 });
  expect(res.status, `新增規則 ${name}：${await res.clone().text()}`).toBe(200);
}
const DELETED = 'QA 觸發後刪除的規則';
const KEPT = 'QA 觸發後保留的規則';
const hhmm = (iso: string) => new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));

// ---------------------------------------------------------------- 準備 ----

test('準備：環境（週五收盤後）、沒有自選股', async () => {
  await up(`${FRIDAY}T15:30:00`, FRIDAY);
  await track([]);
  await loadDaily(FRIDAY);
  expect((await get<unknown[]>('/api/symbols')).body).toEqual([]);
  expect((await get<unknown[]>('/api/smart-order/rules')).body).toEqual([]);
});

// ---------------------------------------------------------------- A1 沒有資料 ----

test('A1 沒有自選股、沒有規則：首頁四區的順序與說明；「建立一條」打開新增表單', async ({ page }) => {
  watchConsole(page);
  await open(page, `${FRIDAY}T15:31:00`);
  // 順序：自選股今天 → 今天的選股 → 今天觸發的通知 → 大盤與總經 → 007-3 原有內容
  const order = await home(page).locator('.ov-panel').evaluate((panel) => {
    const first = panel.firstElementChild!;
    return { today: [...first.querySelectorAll('section[aria-label]')].map((e) => e.getAttribute('aria-label')), after: panel.children.length - 1,
      firstClass: first.className };
  });
  note('首頁順序', JSON.stringify(order));
  expect(order.today, '「今天」四區在最上面，依序').toEqual(['自選股今天', '今天的選股摘要', '今天觸發的通知', '大盤與總經']);
  expect(order.after, '007-3 原有內容放在後面').toBeGreaterThan(0);
  await expect(today(page, '自選股今天')).toContainText('還沒有自選股，用上面的搜尋加入');
  await expect(today(page, '今天觸發的通知')).toContainText('還沒有條件通知，建立一條');
  // 今天的選股：依 lastRun.status（front.md FE1 的表）
  const signals = (await get<{ dataDate: string | null; lastRun: { status: string } | null }>('/api/screener/signals')).body;
  note('今天的選股', `dataDate ${signals.dataDate}、lastRun ${JSON.stringify(signals.lastRun)}`);
  if (!signals.dataDate) await expect(today(page, '今天的選股摘要')).toContainText(EMPTY_REASON[signals.lastRun?.status ?? 'null']);
  // 大盤與總經：沒有資料時「大盤資料準備中」
  const macro = (await get<unknown[]>('/api/macro/history')).body, us = (await get<unknown[]>('/api/macro/us/history')).body;
  note('總經資料', `台灣 ${macro.length} 筆、美國 ${us.length} 筆`);
  if (!macro.length && !us.length) await expect(today(page, '大盤與總經')).toContainText('大盤資料準備中');
  await shot(page, 'a1-empty-1360');
  // 「建立一條」→ 條件通知並打開新增表單
  await today(page, '今天觸發的通知').getByRole('button', { name: '建立一條' }).click();
  await selected(page, '條件通知');
  await expect(page.locator('.smart-order-form')).toBeVisible();
  await expect(page.getByRole('group', { name: '常用範本' })).toBeVisible();
});

/** front.md FE1「今天的選股」沒有清單時。 */
const EMPTY_REASON: Record<string, string> = {
  null: '今天的清單還在產生，通常交易日晚上完成', RUNNING: '今天的清單還在產生，通常交易日晚上完成',
  WAITING_SOURCE: '證交所資料還沒公布，晚一點會自動再試', NON_TRADING_DAY: '今天不是交易日', EXPIRED: '這一天沒有產生清單', FAILED: '這一天沒有產生清單',
};

test('A1 今天的選股：沒有清單時依狀態說明；舊清單標資料日期', async ({ page }) => {
  watchConsole(page);
  const empty = (status: string | null) => ({ ...SIGNALS, dataDate: null, completedAt: null, long: [], short: [],
    lastRun: status ? { status, dataDate: MONDAY, finishedAt: null } : null });
  let body: unknown = null;
  await page.route('**/api/screener/signals', (r) => r.fulfill({ json: body }));
  for (const status of [null, 'RUNNING', 'WAITING_SOURCE', 'NON_TRADING_DAY', 'EXPIRED', 'FAILED']) {
    body = empty(status);
    await open(page, `${MONDAY}T10:31:00`);
    await expect(today(page, '今天的選股摘要'), String(status)).toContainText(EMPTY_REASON[status ?? 'null']);
  }
  // 非交易日但有上一個交易日的清單：照常顯示並說明
  body = { ...SIGNALS, dataDate: FRIDAY, lastRun: { status: 'NON_TRADING_DAY', dataDate: '2026-12-19', finishedAt: null } };
  await open(page, '2026-12-19T10:31:00');
  await expect(today(page, '今天的選股摘要')).toContainText('今天不是交易日，下面是上一個交易日的清單');
  await expect(today(page, '今天的選股摘要').locator('.today-pick')).toHaveCount(4);
  // COMPLETED 但資料日期早於今天：標題旁寫「資料日期 12/18」
  body = { ...SIGNALS, dataDate: FRIDAY, lastRun: { status: 'COMPLETED', dataDate: FRIDAY, finishedAt: null } };
  await open(page, `${MONDAY}T10:31:00`);
  await expect(today(page, '今天的選股摘要').locator('h3')).toContainText('資料日期 12/18');
  await shot(page, 'a1-picks-old-1360');
});

// ---------------------------------------------------------------- 準備：觸發條件通知 ----

test('準備：自選股、兩條規則；週一 09:05 開盤真的觸發', async ({ page }) => {
  await track([...WATCH]);
  await addRule(DELETED, [{ indicatorKey: 'PRICE_LAST', operator: 'GTE', value: '2000' }]);
  await addRule(KEPT, [{ indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GTE', value: '3' }]);
  // A1：有規則但今天沒觸發
  await open(page, `${FRIDAY}T15:35:00`);
  await expect(today(page, '今天觸發的通知')).toContainText('今天還沒有條件成立');

  await setBodies({ FUGLE: { 2330: fugle('2330', { price: 2195, time: '09:04:50', ref: 2125 }) }, TWSE_MIS: { 2330: mis('2330', { price: null, y: 2125 }) } });
  await restart(`${MONDAY}T09:05:00`);
  const id: Record<string, number> = { [DELETED]: await ruleId(DELETED), [KEPT]: await ruleId(KEPT) };
  await expect.poll(async () => {
    const logs = (await get<Log[]>('/api/smart-order/triggers')).body;
    return [DELETED, KEPT].filter((n) => logs.some((l) => l.ruleId === id[n] && ['SENT', 'FAILED'].includes(l.notifyStatus))).length;
  }, { timeout: 300_000, intervals: [3_000], message: '兩條規則在 5 分鐘內觸發' }).toBe(2);
  const logs = (await get<Log[]>('/api/smart-order/triggers')).body;
  for (const n of [DELETED, KEPT]) {
    const l = logs.find((x) => x.ruleId === id[n])!;
    expect(l, `${n} 的紀錄有規則快照（api.md v6）`).toMatchObject({ ruleName: n, ruleScope: 'STOCK', ruleMarket: 'TW', ruleCode: '2330' });
  }
  // 換成 10:30 的盤中報價（首頁的漲跌幅）
  await setBodies(OPEN_BODIES);
  await restart(TW_NOW);
  await settle('FUGLE');
});

// ---------------------------------------------------------------- A1 有資料 ----

test('A1 自選股今天、今天觸發的通知：內容、順序、點一檔進個股', async ({ page }) => {
  watchConsole(page);
  await open(page, `${MONDAY}T10:31:00`);
  const watch = today(page, '自選股今天');
  const rowsOf = (title: string) => watch.locator('.today-movers > div', { has: page.locator('h4', { hasText: title }) }).locator('.today-row');
  for (const [title, want] of [['漲幅前', MOVERS.gainers], ['跌幅前', MOVERS.losers]] as const) {
    const rows = rowsOf(title);
    await expect(rows.locator('.symbol-main'), title).toHaveText(want.map(([c]) => c));
    for (const [i, [, pct]] of want.entries()) await expect(rows.nth(i).locator('.today-row-change')).toHaveText(pctPattern(pct));
  }
  await expect(watch.getByRole('note')).toHaveText(new RegExp(`^報價可能過期：(${MOVERS.warned.join('、')}|${[...MOVERS.warned].reverse().join('、')})$`));
  await expect(watch, '漲跌 0 不算').not.toContainText('2609');

  // 今天觸發的通知：時間、規則名稱、股票、白話條件，最新在上
  const deletedId = await ruleId(DELETED);
  const keptId = await ruleId(KEPT);
  const logs = (await get<Log[]>('/api/smart-order/triggers')).body.filter((l) => [deletedId, keptId].includes(l.ruleId))
    .sort((a, b) => Date.parse(b.triggeredAt) - Date.parse(a.triggeredAt));
  const items = today(page, '今天觸發的通知').locator('li');
  await expect(items).toHaveCount(logs.length);
  const PLAIN: Record<string, string> = { [DELETED]: '目前價達 2000 元以上' /* QA 12/24：Fix 1-1 後的新寫法 */, [KEPT]: '今日漲幅達 3% 以上' };
  for (const [i, l] of logs.entries()) {
    const name = l.ruleId === deletedId ? DELETED : KEPT;
    await expect(items.nth(i)).toContainText(hhmm(l.triggeredAt));
    await expect(items.nth(i)).toContainText(name);
    await expect(items.nth(i)).toContainText('2330');
    await expect(items.nth(i)).toContainText(PLAIN[name]);
  }
  await shot(page, 'a1-today-1360');

  // 點一檔進個股並選到它
  await rowsOf('漲幅前').filter({ hasText: '6488' }).click();
  await selected(page, '個股');
  await expect(page.locator('.stock-header-code')).toHaveText('6488');
  await expect(page.locator('.watchlist-row').filter({ has: page.locator('.watchlist-row-main', { hasText: '6488' }) }).locator('.watchlist-row-main')).toHaveAttribute('aria-current', 'true');
  // 標題連到條件通知
  await mainTab(page, '總覽');
  await today(page, '今天觸發的通知').getByRole('button', { name: /今天觸發的通知/ }).click();
  await selected(page, '條件通知');
});

test('A1 今天的選股：前 3 檔、每檔一句理由；點一檔開個股；標題連到每日選股', async ({ page }) => {
  watchConsole(page);
  await page.route('**/api/screener/signals', (r) => r.fulfill({ json: SIGNALS }));
  await open(page, `${MONDAY}T10:31:00`);
  const picks = today(page, '今天的選股摘要');
  const all = [...SIGNALS.long.slice(0, 3), ...SIGNALS.short.slice(0, 3)];
  await expect(picks.locator('.today-pick .symbol-main')).toHaveText(all.map((s) => s.code));
  for (const s of all) {
    const want = plainSummary({ action: s.direction === 'LONG' ? 'BUY' : 'SELL', dimensions: s.dimensions as Dimension[] });
    await expect(picks.locator('.today-pick', { hasText: s.code }).locator('.today-pick-reason'), s.code).toHaveText(want);
  }
  // front.md FE3 的例子
  await expect(picks.locator('.today-pick', { hasText: '2884' })).toContainText('短期偏強：法人偏買、走勢轉強');
  await expect(picks.locator('.today-pick', { hasText: '2002' })).toContainText('短期偏弱：法人偏賣、景氣環境不利');
  const before = (await get<unknown[]>('/api/symbols')).body.length;
  await picks.locator('.today-pick', { hasText: '2885' }).click();
  await selected(page, '個股');
  await expect(page.locator('.stock-header-code')).toHaveText('2885');
  expect((await get<unknown[]>('/api/symbols')).body.length, '點一檔不會加自選').toBe(before);
  await mainTab(page, '總覽');
  await picks.getByRole('button', { name: /今天的選股/ }).click();
  await selected(page, '每日選股');
});

test('A1 今天觸發的通知：只列今天的 SENT／FAILED，最多 5 則，最新在上', async ({ page }) => {
  watchConsole(page);
  const rules = (await get<Rule[]>('/api/smart-order/rules')).body;
  const kept = rules.find((r) => r.name === KEPT)!;
  const log = (id: number, time: string, status: string, day = MONDAY): Log => ({ id, ruleId: kept.id, ruleName: `QA 假紀錄 ${id}`, ruleScope: 'STOCK',
    ruleMarket: 'TW', ruleCode: '2330', triggeredAt: `${day}T${time}+08:00`, stage: 'INTRADAY', matchedConditions: kept.intradayConditions, notifyStatus: status, errorMessage: null });
  const fake = [log(1, '09:01:00', 'SENT'), log(2, '10:32:05', 'SENT'), log(3, '09:30:00', 'FAILED'), log(4, '09:40:00', 'SKIPPED'), log(5, '10:00:00', 'SENT'),
    log(6, '10:10:00', 'SENT'), log(7, '10:20:00', 'SENT'), log(8, '15:15:01', 'SENT', '2026-12-11')];
  await page.route('**/api/smart-order/triggers', (r) => r.fulfill({ json: fake }));
  await open(page, `${MONDAY}T10:40:00`);
  const items = today(page, '今天觸發的通知').locator('li');
  // 今天、SENT 或 FAILED：2、7、6、5、3、1 → 前 5 則
  await expect(items).toHaveCount(5);
  for (const [i, id] of [2, 7, 6, 5, 3].entries()) await expect(items.nth(i)).toContainText(`QA 假紀錄 ${id}`);
  await expect(items.first()).toContainText('10:32');
  await expect(today(page, '今天觸發的通知')).not.toContainText('QA 假紀錄 4');
  await expect(today(page, '今天觸發的通知')).not.toContainText('QA 假紀錄 8');
});

// ---------------------------------------------------------------- A7 ----

test('A7 通知紀錄顯示規則名稱、股票與白話條件；刪除規則後仍顯示', async ({ page }) => {
  watchConsole(page);
  await open(page, `${MONDAY}T10:41:00`);
  await mainTab(page, '條件通知');
  const panel = page.locator('.smart-order-panel');
  const history = async () => {
    const toggle = panel.getByRole('button', { name: /通知紀錄/ });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
    return panel.locator('.smart-order-trigger-item');
  };
  const PLAIN: Record<string, string> = { [DELETED]: '目前價達 2000 元以上' /* QA 12/24：Fix 1-1 後的新寫法 */, [KEPT]: '今日漲幅達 3% 以上' };
  const check = async (when: string) => {
    const items = await history();
    for (const name of [DELETED, KEPT]) {
      const item = items.filter({ hasText: name });
      await expect(item, `${when}：${name}`).toHaveCount(1);
      await expect(item.locator('.smart-order-trigger-rule')).toContainText(`${name} · 2330`);
      await expect(item.locator('.smart-order-trigger-conditions')).toHaveText(PLAIN[name]);
      await expect(item).toContainText('盤中條件');
    }
    await expect(items.filter({ hasText: /[A-Z][A-Z0-9]*_[A-Z0-9_]+|\b(GTE|LTE|GT|LT)\b/ }), '不能有代碼').toHaveCount(0);
  };
  await check('刪除前');
  // 規則清單也是白話
  await expect(panel.locator('.smart-order-rule-item', { hasText: KEPT }).locator('.smart-order-rule-conditions')).toHaveText('盤中：今日漲幅達 3% 以上');
  await shot(page, 'a7-before-delete');
  await panel.locator('.smart-order-rule-item', { hasText: DELETED }).getByRole('button', { name: '刪除規則' }).click();
  await expect(panel.locator('.smart-order-rule-item', { hasText: DELETED })).toHaveCount(0);
  expect((await get<Rule[]>('/api/smart-order/rules')).body.some((r) => r.name === DELETED)).toBe(false);
  await page.reload();
  await mainTab(page, '條件通知');
  await check('刪除並重新整理後');
  await expect(panel, '有快照時不顯示「已刪除的規則」').not.toContainText('已刪除的規則');
  await shot(page, 'a7-after-delete');
  // 首頁也一樣
  await mainTab(page, '總覽');
  await expect(today(page, '今天觸發的通知')).toContainText(DELETED);
});

test('A7 舊紀錄（沒有快照）：用目前的規則；規則刪了寫「已刪除的規則」，條件照常顯示', async ({ page }) => {
  watchConsole(page);
  const kept = (await get<Rule[]>('/api/smart-order/rules')).body.find((r) => r.name === KEPT)!;
  const old = (id: number, ruleId: number, matched: Condition[]): Log => ({ id, ruleId, ruleName: null, ruleScope: null, ruleMarket: null, ruleCode: null,
    triggeredAt: '2026-12-11T15:15:01+08:00', stage: 'EOD', matchedConditions: matched, notifyStatus: 'SENT', errorMessage: null });
  const fake = [old(901, kept.id, [{ indicatorKey: 'RSI14', operator: 'LTE', value: '30' }]), old(902, await ruleId(DELETED), [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }])];
  await page.route('**/api/smart-order/triggers', (r) => r.fulfill({ json: fake }));
  await open(page, `${MONDAY}T10:42:00`);
  await mainTab(page, '條件通知');
  const panel = page.locator('.smart-order-panel');
  await panel.getByRole('button', { name: /通知紀錄/ }).click();
  const items = panel.locator('.smart-order-trigger-item');
  await expect(items).toHaveCount(2);
  await expect(items.nth(0).locator('.smart-order-trigger-rule')).toContainText(`${KEPT} · 2330`);
  await expect(items.nth(0).locator('.smart-order-trigger-conditions')).toHaveText('RSI 在 30 以下（過冷）');
  await expect(items.nth(1).locator('.smart-order-trigger-rule')).toContainText('已刪除的規則');
  await expect(items.nth(1).locator('.smart-order-trigger-conditions')).toHaveText('目前價跌破 20 日均線');
  await expect(items.nth(1)).toContainText('盤後條件');
});

// ---------------------------------------------------------------- A2 ----

test('Fix 1-1 不是 0 的數值也用白話：不出現「目前價 - MA20」這種寫法', async ({ page }) => {
  watchConsole(page);
  // PM 12/24：任何數值都用白話（例如「收盤價比 20 日均線高 5 元以上」）。確切文字由 Front 定，這裡只檢查沒有指標代號或算式
  const name = 'QA 非零均線差';
  const res = await call('POST', '/api/smart-order/rules', { name, scope: 'STOCK', market: 'TW', code: '2882', active: false, eodConditions: [],
    intradayConditions: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'GT', value: '5' }, { indicatorKey: 'PRICE_VS_MA5', operator: 'LT', value: '-100000' }],
    conditionLogic: 'AND', maxNotificationsPerDay: 1 });
  expect(res.status, await res.clone().text()).toBe(200);
  await open(page, `${MONDAY}T10:42:30`);
  await mainTab(page, '條件通知');
  const text = page.locator('.smart-order-rule-item', { hasText: name }).locator('.smart-order-rule-conditions');
  await expect(text).toBeVisible();
  note('非零均線差的白話', await text.innerText());
  await expect(text).not.toHaveText(/MA\d|目前價\s*-|PRICE_|\b(GTE|LTE|GT|LT)\b/);
  await expect(text).toContainText('20 日均線');
  await expect(text).toContainText('5 日均線');
  const del = await call('DELETE', `/api/smart-order/rules/${await ruleId(name)}`);
  expect(del.status).toBeLessThan(300);
});

test('Fix 1-2 規則全部刪除後，首頁仍顯示今天已觸發的通知', async ({ page }) => {
  watchConsole(page);
  // 不真的刪光（後面的測試還要用）：規則清單換成空的，通知紀錄用真的
  await page.route('**/api/smart-order/rules', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.continue()));
  await open(page, `${MONDAY}T10:42:40`);
  const box = today(page, '今天觸發的通知');
  await expect(box.locator('li')).toHaveCount(2);
  await expect(box).toContainText(DELETED);
  await expect(box).toContainText(KEPT);
  await expect(box, '有紀錄就不顯示引導').not.toContainText('還沒有條件通知');
});

test('A2 個股頁不顯示總經；首頁「大盤與總經」按「看更多」展開', async ({ page }) => {
  watchConsole(page);
  await open(page, `${MONDAY}T10:43:00`);
  const market = today(page, '大盤與總經');
  const more = market.getByRole('button', { name: '看更多' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(market.getByRole('heading', { name: '總體經濟' })).toHaveCount(0);
  await more.click();
  await expect(market.getByRole('button', { name: '收合' })).toHaveAttribute('aria-expanded', 'true');
  await expect(market.getByRole('heading', { name: '總體經濟' })).toBeVisible();
  await shot(page, 'a2-macro-open');
  await mainTab(page, '個股');
  const stock = page.getByRole('tabpanel', { name: '個股' });
  await expect(stock.locator('.standard-score-panel')).toBeVisible();
  for (const b of await stock.locator('main button[aria-expanded="false"]:visible').all()) await b.click({ timeout: 5_000 }).catch(() => {});
  await expect(stock.getByRole('heading', { name: /總體經濟/ })).toHaveCount(0);
  await expect(stock).not.toContainText('景氣對策信號');
});

// ---------------------------------------------------------------- A4 ----

/** front.md FE4 的說明文字（句尾的「。」可有可無）。 */
const GLOSSARY: Record<string, string> = {
  本檔評分: '技術、籌碼、基本面、總經四個面向合成的分數，-1 偏空到 +1 偏多',
  目標幅度: '這檔入選時預估的漲跌幅，以入選隔天開盤後的表現判定成敗',
};

test('A4 個股頁：白話結論、術語提示、均線交叉在評分後面且預設收合', async ({ page }) => {
  watchConsole(page);
  await open(page, `${MONDAY}T10:44:00`);
  await mainTab(page, '個股');
  await page.locator('.watchlist-row-main', { hasText: '2330' }).click();
  await expect(page.locator('.stock-header-code')).toHaveText('2330');
  await expect(page.locator('.standard-score-panel .skeleton')).toHaveCount(0, { timeout: 90_000 });
  // 白話結論：用 API 的 SHORT 自己組句
  const res = await get<{ horizons: { horizon: string; action: 'BUY' | 'SELL' | 'HOLD'; dimensions: Dimension[] }[] }>('/api/scoring/2330?market=TW');
  const short = res.status === 200 ? res.body.horizons.find((h) => h.horizon === 'SHORT') ?? null : null;
  note('2330 SHORT', JSON.stringify(short && { action: short.action, dims: short.dimensions.map((d) => [d.dimension, d.score]) }));
  await expect(page.getByTestId('plain-summary')).toHaveText(plainSummary(short));
  // 術語提示：點一下展開（手機也能用）
  const term = page.locator('.standard-score-panel button.term', { hasText: '本檔評分' }).first();
  await expect(term).toBeVisible();
  await term.click();
  await expect(page.locator('.standard-score-panel .term-tip').first()).toContainText(GLOSSARY['本檔評分']);
  // 均線交叉：頁首不再有摘要卡；區塊在評分後面、預設收合
  await expect(page.locator('.stock-header')).not.toContainText('均線交叉');
  const after = await page.evaluate(() => {
    const score = document.querySelector('.standard-score-panel'), backtest = document.querySelector('.backtest-panel');
    return !!score && !!backtest && !!(score.compareDocumentPosition(backtest) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after, '均線交叉試算在評分區塊後面').toBe(true);
  const toggle = page.locator('.backtest-panel .backtest-toggle');
  if (await toggle.count()) {
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.backtest-panel .backtest-body')).toHaveCount(0);
    await toggle.click();
    await expect(page.locator('.backtest-panel .backtest-body')).toBeVisible();
  } else {
    note('未測', `均線交叉試算沒有交易（${await page.locator('.backtest-panel').innerText()}），沒有收合按鈕`);
  }
  await shot(page, 'a4-stock-1360');
});

test('A4 每日選股卡片：同分寫排名依據、目標幅度有說明', async ({ page }) => {
  watchConsole(page);
  await page.route('**/api/screener/signals', (r) => r.fulfill({ json: SIGNALS }));
  await open(page, `${MONDAY}T10:45:00`);
  await mainTab(page, '每日選股');
  const card = (code: string) => page.locator('.screener-panel .screener-card').filter({ has: page.locator('.symbol-main', { hasText: new RegExp(`^${code}$`) }) });
  // 0.4812 與 0.4791 四捨五入到 2 位都是 0.48 → 同分；0.40 不同分；偏空只有一檔
  for (const code of ['2884', '2885']) await expect(card(code), code).toContainText('同分，依中期分數排序');
  for (const code of ['1301', '2002']) await expect(card(code).locator('.screener-tie'), code).toHaveCount(0);
  const term = card('2884').locator('button.term', { hasText: '目標幅度' });
  await term.click();
  await expect(card('2884').locator('.term-tip')).toContainText(GLOSSARY['目標幅度']);
  await expect(page.locator('.screener-panel'), '術語提示打開時卡片不會被點開').toBeVisible();
  await selected(page, '每日選股');
  await shot(page, 'a4-screener-1360');
});

// ---------------------------------------------------------------- A5 ----

interface Payload { name: string; scope: string; market: string; code: string | null; active: boolean; eodConditions: Condition[];
  intradayConditions: Condition[]; conditionLogic: string; maxNotificationsPerDay: number }

async function newForm(page: Page) {
  const panel = page.locator('.smart-order-panel');
  await panel.locator('.smart-order-add-button').click();
  const form = panel.locator('.smart-order-form');
  await expect(form).toBeVisible();
  await form.getByLabel('搜尋個股').fill('2330');
  await form.locator('.symbol-search-result').filter({ has: page.locator('.result-code', { hasText: /^2330$/ }) }).click();
  await expect(form.locator('.rule-symbol-picked')).toContainText('2330');
  return form;
}
async function save(page: Page, form: ReturnType<Page['locator']>) {
  const req = page.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/smart-order/rules');
  await form.getByRole('button', { name: '儲存', exact: true }).click();
  const body = (await req).postDataJSON() as Payload;
  await expect(form).toBeHidden();
  return body;
}

test('A5 五個範本：帶入白話、存檔內容和手動選同樣條件完全相同', async ({ page }) => {
  watchConsole(page);
  await open(page, `${MONDAY}T10:46:00`);
  await mainTab(page, '條件通知');
  const panel = page.locator('.smart-order-panel');
  await panel.locator('.smart-order-add-button').click();
  await expect(panel.getByRole('group', { name: '常用範本' }).getByRole('button')).toHaveText(TEMPLATES.map((t) => t.name));
  await panel.locator('.smart-order-form').getByRole('button', { name: '取消' }).click();

  for (const t of TEMPLATES) {
    // 範本
    let form = await newForm(page);
    await form.getByRole('group', { name: '常用範本' }).getByRole('button', { name: t.name, exact: true }).click();
    await expect(form.getByPlaceholder('例如：台積電融資過熱'), '名稱預設「股票名稱＋範本名稱」').toHaveValue(`台積電${t.name}`);
    await expect(form.getByTestId('rule-plain')).toHaveText(`白話：盤中：${t.plain}`);
    if (t === TEMPLATES[0]) await shot(page, 'a5-template-form');
    const fromTemplate = await save(page, form);
    await expect(page.locator('.toast', { hasText: `已新增規則「台積電${t.name}」` })).toHaveCount(1);
    // Fix.md 1-3（PM 12/24）：表單送出後的提示或規則列表寫明從下一個交易日盤中開始檢查（文字由 Front 定，只認關鍵字）
    if (t === TEMPLATES[0]) await expect(page.locator('.toast, .smart-order-panel').filter({ hasText: /下一個交易日/ }).first()).toBeVisible();
    expect(fromTemplate, `${t.name}：範本帶入的內容`).toEqual({ name: `台積電${t.name}`, scope: 'STOCK', market: 'TW', code: '2330', active: true,
      eodConditions: [], intradayConditions: t.intraday, conditionLogic: t.logic, maxNotificationsPerDay: 1 });

    // 手動選同樣的條件
    form = await newForm(page);
    await form.getByPlaceholder('例如：台積電融資過熱').fill(`手動${t.name}`);
    await form.getByLabel('條件合併方式').selectOption(t.logic);
    // 盤後的標題也含「盤中條件」字樣：用標題開頭比對
    const group = form.locator('.smart-order-condition-group').filter({ has: page.locator('.smart-order-condition-group-title', { hasText: /^盤中條件/ }) });
    for (const [i, c] of t.intraday.entries()) {
      await group.getByRole('button', { name: '新增條件' }).click();
      const row = group.locator('.smart-order-condition-row').nth(i);
      await row.locator('select').first().selectOption(c.indicatorKey);
      await row.locator('.smart-order-operator-select').selectOption(c.operator);
      await row.locator('.smart-order-value-input').fill(c.value);
    }
    await expect(form.getByTestId('rule-plain'), '手動的白話和範本相同').toHaveText(`白話：盤中：${t.plain}`);
    const manual = await save(page, form);
    expect({ ...manual, name: '' }, `${t.name}：範本和手動送出的內容`).toEqual({ ...fromTemplate, name: '' });

    // 存進去的也相同；規則清單是白話
    const rules = (await get<Rule[]>('/api/smart-order/rules')).body;
    const strip = (r: Rule) => ({ scope: r.scope, market: r.market, code: r.code, active: r.active, eod: r.eodConditions, intraday: r.intradayConditions,
      logic: r.conditionLogic, max: r.maxNotificationsPerDay });
    const a = rules.find((r) => r.name === `台積電${t.name}`)!, b = rules.find((r) => r.name === `手動${t.name}`)!;
    expect(strip(a), `${t.name}：存進資料庫的內容`).toEqual(strip(b));
    for (const n of [`台積電${t.name}`, `手動${t.name}`]) {
      await expect(panel.locator('.smart-order-rule-item', { hasText: n }).locator('.smart-order-rule-conditions')).toHaveText(`盤中：${t.plain}`);
    }
  }
  await shot(page, 'a5-rules');
  // 先選範本再選股票：名稱跟著股票改
  await panel.locator('.smart-order-add-button').click();
  const form = panel.locator('.smart-order-form');
  await form.getByRole('button', { name: 'RSI 過熱', exact: true }).click();
  await expect(form.getByPlaceholder('例如：台積電融資過熱')).toHaveValue('RSI 過熱');
  await form.getByLabel('搜尋個股').fill('2317');
  await form.locator('.symbol-search-result').filter({ has: page.locator('.result-code', { hasText: /^2317$/ }) }).click();
  await expect(form.getByPlaceholder('例如：台積電融資過熱')).toHaveValue('鴻海RSI 過熱');
  await form.getByRole('button', { name: '取消' }).click();
});

// ---------------------------------------------------------------- A8 ----

test('A8 375px：自選股預設收合；點股票後捲到個股內容', async ({ page }) => {
  watchConsole(page);
  await open(page, `${MONDAY}T10:50:00`, 375);
  await mainTab(page, '個股');
  const toggle = page.getByRole('button', { name: /自選股清單/ });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.watchlist-row').first()).toBeHidden();
  await shot(page, 'a8-collapsed-375');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.watchlist-row-main', { hasText: '2317' }).click();
  await expect(page.locator('.stock-header-code')).toHaveText('2317');
  await expect.poll(async () => Math.round((await page.locator('#stock-content').boundingBox())!.y), { message: '捲到個股內容頂端' }).toBeLessThanOrEqual(10);
  expect(Math.round((await page.locator('#stock-content').boundingBox())!.y)).toBeGreaterThanOrEqual(-10);
  // PM 12/24：只捲動、不收合（以 spec F4-1 為準），清單收不收合都可以
  await shot(page, 'a8-after-pick-375');
});

test('A8 選股卡片直接開個股，不加自選；不在自選股的個股頁可以「＋加自選」', async ({ page }) => {
  watchConsole(page);
  await page.route('**/api/screener/signals', (r) => r.fulfill({ json: SIGNALS }));
  await open(page, `${MONDAY}T10:51:00`);
  await mainTab(page, '每日選股');
  const before = (await get<{ code: string }[]>('/api/symbols')).body;
  const card = page.locator('.screener-panel .screener-card').filter({ has: page.locator('.symbol-main', { hasText: /^2884$/ }) });
  await expect(card.locator('.screener-pick-action')).toHaveText('＋ 加自選');
  await card.locator('.screener-open').click();
  await selected(page, '個股');
  await expect(page.locator('.stock-header-code')).toHaveText('2884');
  expect((await get<{ code: string }[]>('/api/symbols')).body.length, '點卡片不加自選').toBe(before.length);
  await expect(page.locator('.watchlist-row', { hasText: '2884' })).toHaveCount(0);
  const add = page.locator('.stock-header-add');
  await expect(add).toHaveText('＋ 加自選');
  await shot(page, 'a8-untracked-stock');
  await add.click();
  await expect.poll(async () => (await get<{ code: string }[]>('/api/symbols')).body.some((s) => s.code === '2884')).toBe(true);
  await expect(page.locator('.watchlist-row', { hasText: '2884' })).toHaveCount(1);
  await expect(add).toHaveCount(0);
  // 「＋加自選」按鈕不會開卡片（停在每日選股）
  await mainTab(page, '每日選股');
  const other = page.locator('.screener-panel .screener-card').filter({ has: page.locator('.symbol-main', { hasText: /^2885$/ }) });
  await other.locator('.screener-pick-action').click();
  await expect(other.locator('.screener-pick-action')).toHaveText('查看');
  await selected(page, '每日選股');
});

test('A8 頁首：「設定」文字、「重新抓取資料」次要、手機隱藏「/」；美股有中文名不顯示英文名', async ({ page }) => {
  watchConsole(page);
  const res = await call('POST', '/api/symbols', { code: 'AAPL', market: 'US', nameZh: '蘋果', nameEn: 'Apple Inc.' });
  expect(res.status).toBeLessThan(300);
  await open(page, `${MONDAY}T10:52:00`);
  const settings = page.getByRole('button', { name: '設定', exact: true });
  await expect(settings).toBeVisible();
  await expect(settings).toContainText('設定');
  const refresh = page.locator('.refresh-button');
  await expect(refresh).toHaveAttribute('aria-label', '重新抓取資料');
  const style = await refresh.evaluate((e) => { const s = getComputedStyle(e); return { bg: s.backgroundColor, border: s.borderStyle, cls: e.className }; });
  note('重新抓取資料的樣式', JSON.stringify(style));
  expect(style.border, '外框按鈕').not.toBe('none');
  await expect(page.locator('.global-search-kbd')).toBeVisible();
  await mainTab(page, '個股');
  const aapl = page.locator('.watchlist-row').filter({ has: page.locator('.watchlist-row-main', { hasText: 'AAPL' }) });
  await expect(aapl).toContainText('蘋果');
  await expect(aapl, '有 nameZh 的美股不顯示英文名').not.toContainText('Apple');
  await shot(page, 'a8-header-1360');

  await open(page, `${MONDAY}T10:52:00`, 375);
  await expect(page.locator('.global-search-kbd'), '手機隱藏「/」提示').toBeHidden();
  await expect(page.locator('.refresh-button .refresh-button-text'), '手機只留圖示').toBeHidden();
  await expect(page.locator('.refresh-button')).toHaveAttribute('aria-label', '重新抓取資料');
  await shot(page, 'a8-header-375');
});

for (const width of [1360, 768, 375]) {
  test(`A8 ${width}px：首頁、個股、條件通知表單都不能左右捲動`, async ({ page }) => {
    watchConsole(page);
    await page.route('**/api/screener/signals', (r) => r.fulfill({ json: SIGNALS }));
    await open(page, `${MONDAY}T10:53:00`, width);
    const problems: string[] = [];
    const check = async (name: string) => {
      await page.waitForTimeout(500);
      const o = await overflow(page);
      if (o > 0) problems.push(`${name} 超出 ${o}px`);
      await shot(page, `a8-${name}-${width}`);
    };
    await expect(today(page, '自選股今天').locator('.today-row').first()).toBeVisible({ timeout: 30_000 });
    await check('today');
    await today(page, '大盤與總經').getByRole('button', { name: '看更多' }).click();
    await check('today-macro');
    await mainTab(page, '個股');
    await expect(page.locator('.standard-score-panel')).toBeVisible();
    await check('stock');
    await mainTab(page, '每日選股');
    await check('screener');
    await mainTab(page, '條件通知');
    await page.locator('.smart-order-add-button').click();
    await page.locator('.smart-order-form').getByRole('button', { name: '單日漲跌超過 3%' }).click();
    await check('alert-form');
    expect(problems).toEqual([]);
  });
}

test('console 沒有 error', () => {
  note('console', `${errors.length} 則`);
  expect(errors, errors.join('\n')).toEqual([]);
});
