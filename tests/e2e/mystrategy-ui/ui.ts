// 007-2、007-3 共用：API 呼叫、畫面操作、顯示格式（照 front.md：金額「1,234 元」、百分比最多兩位、虧損用「−」）。
import { expect, type Page, type Request } from '@playwright/test';
import type { StrategyInput } from './fixtures.ts';

export const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:18080';
export const KEY = 'stockwash.myStrategies';
export const BACKUP = 'stockwash.myStrategies.backup';
export const STORAGE_NOTE = '存在這個瀏覽器。換裝置或清除瀏覽資料後就會不見。';
export const PICKS_NOTE = '依你的策略計算，不含基本面和總經，所以可能和「每日選股」的清單不同。';
export const SUCCESS_NOTE = '扣除成本後賺錢的筆數占比，和「選股策略」的回測成功率算法不同。';

export interface TrialResult {
  from: string; to: string; finalValue: number; returnPct: number; closedTrades: number; openTrades: number;
  successRate: number | null; avgNetReturnPct: number | null; maxDrawdownPct: number; maxDrawdownAmount: number;
  exitCounts: Record<string, number>; skipped: { noTrade: number; limitLocked: number; noCash: number };
  benchmark: { name: string; finalValue: number; returnPct: number; maxDrawdownPct: number };
  daily: { date: string; value: number; benchmarkValue: number }[];
  conclusion: string; reminders: { code: string; message: string }[]; notes: string[]; disclaimer: string;
}
export interface Trial { id: string; status: string; queueAhead: number | null; dataDate: string; principal: number; strategy: StrategyInput; result: TrialResult | null; message: string | null }
export interface Options { defaults: { principal: number; strategy: StrategyInput }; ranges: { field: string; min: number; max: number; step: number }[];
  indicators: { key: string; group: string; label: string; unit: string | null; min: number | null; max: number | null; step: number }[]; maxConditions: number; operators: string[] }
export interface Template { id: string; name: string; tagline: string; horizon: 'SHORT' | 'MID'; strategy: StrategyInput; validation: { from: string; to: string; summary: string }; results: { principal: number; result: TrialResult }[] }
export interface TemplateList { dataDate: string | null; principals: number[]; templates: Template[]; benchmark: { name: string; returnPct: number; daily: { date: string; returnPct: number }[] } | null; disclaimer: string }
export interface Pick { rank: number; code: string; name: string; exchange: string; direction: string; close: number; shortScore: number; midScore: number }
export interface Picks { dataDate: string; eligibleCount: number; long: Pick[]; short: Pick[]; notes: string[]; disclaimer: string }

export async function api<T>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T; headers: Headers }> {
  const res = await fetch(BASE + url, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), Connection: 'close', ...headers } });
  return { status: res.status, body: (await res.json().catch(() => null)) as T, headers: res.headers };
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 用 API 試算並等結果（資料還沒準備好時重送）。 */
export async function trial(principal: number, strategy: StrategyInput, timeout = 900_000): Promise<Trial> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const r = await api<Trial>('POST', '/api/my-strategy/trials', { principal, strategy });
    if ((r.status === 503 || r.status === 409 || r.status === 429) && Date.now() < deadline) {
      await sleep(Math.max(5, Number(r.headers.get('Retry-After') ?? 0)) * 1000);
      continue;
    }
    expect([200, 202], JSON.stringify(r.body)).toContain(r.status);
    let t = r.body;
    while (['QUEUED', 'RUNNING'].includes(t.status)) {
      if (Date.now() > deadline) throw new Error(`試算逾時 ${JSON.stringify(t)}`);
      await sleep(500);
      t = (await api<Trial>('GET', `/api/my-strategy/trials/${t.id}`)).body;
    }
    expect(t.status, t.message ?? '').toBe('COMPLETED');
    return t;
  }
}

// ---------------------------------------------------------------- 格式 ----
const NUMBER = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
export const money = (v: number) => `${new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 }).format(v)} 元`;
export const pct = (v: number | null, signed = false) => v === null ? '—' : v < 0 ? `−${NUMBER.format(-v)}%` : `${signed && v > 0 ? '+' : ''}${NUMBER.format(v)}%`;
export const drawdown = (v: number) => (v === 0 ? '沒有下跌' : `下跌 ${NUMBER.format(Math.abs(v))}%`);
export const price = (v: number) => v.toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const score = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;

// ---------------------------------------------------------------- 畫面 ----
export const tabs = (page: Page) => page.getByRole('tablist', { name: '主分頁' });
export async function mainTab(page: Page, name: '總覽' | '個股' | '每日選股' | '我的策略' | '條件通知') {
  const tab = tabs(page).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}
export const overview = (page: Page) => page.getByRole('tabpanel', { name: '總覽' });
export const editor = (page: Page) => page.locator('.ms-panel');

export function watchConsole(page: Page, errors: string[], allow: RegExp[] = []) {
  page.on('console', (m) => m.type() === 'error' && !allow.some((a) => a.test(m.text())) && errors.push(`${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => errors.push(e.message));
}

export const isTrialPost = (r: Request) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/my-strategy/trials';

/** 記錄網頁送出的試算，並檢查「一次只送一個」：送新的時，前一個必須已經有結果。 */
export function trackTrials(page: Page) {
  const posts: { at: number; body: { principal: number; strategy: StrategyInput } }[] = [];
  const open = new Set<string>();
  const overlaps: string[] = [];
  page.on('request', (r) => {
    if (!isTrialPost(r)) return;
    if (open.size) overlaps.push(`送出新試算時還有 ${[...open].join(',')} 在算`);
    posts.push({ at: Date.now(), body: JSON.parse(r.postData() ?? '{}') });
  });
  page.on('response', async (res) => {
    if (!new URL(res.url()).pathname.startsWith('/api/my-strategy/trials') || res.url().includes('/trades')) return;
    const t = (await res.json().catch(() => null)) as Trial | null;
    if (!t?.id) return;
    if (['QUEUED', 'RUNNING'].includes(t.status)) open.add(t.id); else open.delete(t.id);
  });
  return { posts, overlaps };
}

/** 檢查畫面上的試算結果和 API 的結果一致（A4：結論、五個數字、提醒、說明、警語都要顯示）。 */
export async function checkResult(scope: ReturnType<Page['locator']>, t: Trial) {
  const r = t.result!;
  const view = scope.getByRole('region', { name: '試算結果' });
  const figure = (name: string) => view.locator('.ms-figure').filter({ has: view.page().locator('dt', { hasText: name }) });
  await expect(view.locator('.ms-conclusion')).toHaveText(r.conclusion);
  await expect(figure('期末金額').locator('.ms-big')).toHaveText(money(r.finalValue));
  await expect(figure('期末金額')).toContainText(`投入 ${money(t.principal)}`);
  await expect(figure('報酬率').locator('.ms-big')).toHaveText(pct(r.returnPct, true));
  await expect(figure('報酬率')).toContainText(pct(r.benchmark.returnPct, true));
  await expect(figure('成功率').locator('.ms-mid')).toHaveText(pct(r.successRate));
  await expect(figure('成功率')).toContainText(SUCCESS_NOTE);
  await expect(figure('最大回撤').locator('.ms-mid')).toHaveText(drawdown(r.maxDrawdownPct));
  await expect(figure('筆數')).toContainText(`已賣出 ${r.closedTrades}`);
  await expect(figure('筆數')).toContainText(`仍持有 ${r.openTrades} 檔`);
  await expect(view.getByRole('img')).toHaveAttribute('aria-label', new RegExp(`策略從 ${money(r.daily[0].value)} 到 ${money(r.daily.at(-1)!.value)}`));
  await expect(view.locator('.ms-legend')).toContainText('實線：我的策略');
  await expect(view.locator('.ms-legend')).toContainText('虛線：');
  await expect(view.getByRole('list', { name: '提醒' }).locator('li')).toHaveText(r.reminders.map((m) => m.message));
  if (r.notes.length) await expect(view.locator('.ms-notes li')).toHaveText(r.notes);
  await expect(view.locator('.ms-disclaimer')).toHaveText(r.disclaimer);
  expect(r.disclaimer, 'F9 警語').toMatch(/不代表未來績效/);
  expect(r.disclaimer, 'F9 警語').toMatch(/不是投資建議/);
  expect(r.reminders.map((m) => m.code), '一定有的提醒').toEqual(expect.arrayContaining(['ONE_YEAR_ONLY', 'RAW_INDICATORS']));
  // 金額和百分比互相一致（獨立於後端的檢查）
  expect(r.returnPct).toBeCloseTo((r.finalValue / t.principal - 1) * 100, 1);
  expect(r.daily[0].value).toBeCloseTo(t.principal, 0);
}

/** 在「我的策略」把畫面設成指定的策略（從目前的設定開始改）。 */
export async function fillEditor(page: Page, s: StrategyInput, principal: number) {
  const ed = editor(page);
  await ed.getByLabel('技術面比重', { exact: true }).fill(String(Math.round(s.score.technicalWeight * 100)));
  await ed.getByLabel('RSI比重').fill(String(s.score.rsiWeight));
  await ed.getByLabel('MACD比重').fill(String(s.score.macdWeight));
  await ed.getByLabel('均線比重').fill(String(s.score.ma5Weight));
  await ed.getByLabel('入選最低分數', { exact: true }).fill(String(s.score.entryThreshold));
  await ed.getByLabel('方向', { exact: true }).selectOption(s.direction);
  // 進階條件：先清空再加
  const adv = ed.locator('details.ms-advanced');
  if (!(await adv.evaluate((e) => (e as HTMLDetailsElement).open))) await adv.locator('summary').click();
  while (await ed.getByRole('button', { name: /^刪除條件/ }).count()) await ed.getByRole('button', { name: /^刪除條件/ }).first().click();
  for (const [i, c] of s.conditions.items.entries()) {
    await ed.getByRole('button', { name: '＋新增條件' }).click();
    await ed.getByLabel(`條件 ${i + 1} 指標`).selectOption(c.indicatorKey);
    await ed.getByLabel(`條件 ${i + 1} 比較`).selectOption(c.operator);
    await ed.getByLabel(`條件 ${i + 1} 數值`).fill(String(c.value));
  }
  if (s.conditions.items.length > 1) await ed.getByLabel('符合方式').selectOption(s.conditions.logic);
  for (const [key, label] of [['takeProfit', '停利'], ['stopLoss', '停損']] as const) {
    const rule = s.exit[key];
    await ed.getByLabel(`${label}方式`).selectOption(rule?.mode ?? 'OFF');
    if (rule) await ed.getByLabel(`${label}數值`).fill(String(rule.value));
  }
  await ed.getByLabel('最長持有天數', { exact: true }).fill(String(s.exit.maxHoldingDays));
  await ed.getByLabel(/評分轉弱就賣出/).setChecked(s.exit.scoreWeakens);
  if (s.conditions.items.length) await ed.getByLabel('進場條件不再成立就賣出').setChecked(s.exit.conditionsFail);
  await ed.getByLabel('投入金額', { exact: true }).fill(String(principal));
  await ed.getByLabel('分配方式').selectOption(s.allocation.mode);
  if (s.allocation.mode === 'FIXED') await ed.getByLabel('每檔金額').fill(String(s.allocation.amountPerStock));
  await ed.getByLabel('同時最多持有').fill(String(s.allocation.maxPositions));
}

/** 按「試算」，回傳網頁送出的內容與完成的結果。 */
export async function runTrialInPage(page: Page): Promise<{ sent: { principal: number; strategy: StrategyInput }; trial: Trial }> {
  const req = page.waitForRequest(isTrialPost);
  await editor(page).getByRole('button', { name: '試算', exact: true }).click();
  const sent = JSON.parse((await req).postData()!);
  const done = await trial(sent.principal, sent.strategy); // 相同參數會拿到同一個結果
  await expect(editor(page).getByRole('region', { name: '試算結果' })).toBeVisible({ timeout: 300_000 });
  return { sent, trial: done };
}

/** 直接寫入瀏覽器儲存（重新整理後生效）。 */
export async function setStore(page: Page, doc: unknown) {
  await page.evaluate(([k, v]) => localStorage.setItem(k as string, typeof v === 'string' ? v : JSON.stringify(v)), [KEY, doc] as const);
}
export const getStore = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
export function saved(id: string, name: string, principal: number, strategy: StrategyInput, sourceTemplateId: string | null = null) {
  const now = '2026-12-11T22:00:00+08:00';
  return { id, name, sourceTemplateId, principal, strategy, createdAt: now, updatedAt: now };
}

/** 整頁不能左右捲動。 */
export const pageOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
