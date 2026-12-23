import { expect, type Page } from '@playwright/test';
import { mainTab, pushes, type ApiPrediction, type SignalList } from '../screener/checks.ts';
import { auth, BASE, get, messages, run, up, type Message } from '../screener/env.ts';
import { build, FRIDAY, SETTINGS, write, type Built, type Variant } from './fixtures.ts';
import { paramKey, type BacktestStats, type Check, type Params, type Settings, type StrategyOracle, type Trade } from './oracle.ts';

export const ADMIN = 'qa-local-admin-token-for-tests-only'; // 只供本機測試環境，back.md 指定的固定值
export const admin = { Authorization: `Bearer ${ADMIN}` };

interface Evaluation {
  version: string | null; params: Params; changeSummary: string | null; tuning: BacktestStats;
  validation: BacktestStats | null; full: BacktestStats | null;
}
export interface TuningRun {
  id: number; dataDate: string | null; status: 'RUNNING' | 'COMPLETED' | 'INTERRUPTED' | 'FAILED'; step: string;
  decision: string | null; adoptedVersion: string | null; candidatesTested: number; current: Evaluation | null;
  candidate: Evaluation | null; checks: Check[]; settings: Settings; notes: string[]; message: string | null;
}
export interface Version {
  version: string; basedOn: string | null; changeSummary: string | null; params: Params;
  activations: { activatedAt: string; deactivatedAt: string | null; source: string; previousVersion: string | null }[];
  backtest: { runId: number; dataDate: string; full: BacktestStats; validation: BacktestStats; notes: string[] } | null;
  live: Record<string, number | null>;
}
export interface Overview { activeVersion: string; autoUpdateEnabled: boolean; versions: Version[]; disclaimer: string }

// ---------------------------------------------------------------- 操作 ----

const SETTING_ENV: Record<keyof Settings, string> = {
  backtestDays: 'STOCKWASH_STRATEGY_BACKTEST_DAYS', validationDays: 'STOCKWASH_STRATEGY_VALIDATION_DAYS',
  minTuningTrades: 'STOCKWASH_STRATEGY_MIN_TUNING_TRADES', minValidationTrades: 'STOCKWASH_STRATEGY_MIN_VALIDATION_TRADES',
  costPct: 'STOCKWASH_STRATEGY_COST_PCT',
};

/** 用某個案例的資料重建環境。時間是 12/11（五）晚上，資料庫是空的。 */
export function start(variant: Variant, settings: Settings = SETTINGS, now = `${FRIDAY}T22:07`): Built {
  const b = build(variant);
  const folder = write(b.rows);
  for (const [key, name] of Object.entries(SETTING_ENV)) process.env[name] = String(settings[key as keyof Settings]);
  up(now, folder, '004');
  return b;
}

export async function post<T>(url: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(BASE + url, { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers, Connection: 'close' } });
  return { status: res.status, body: (await res.json()) as T };
}
export const overview = async () => {
  const { status, body } = await get<Overview>('/api/strategy');
  expect(status).toBe(200);
  return body;
};
export const setActive = (version: string, headers: Record<string, string> = admin) => post<Overview>('/api/strategy/active', { version }, headers);
export const setAuto = (enabled: boolean, headers: Record<string, string> = admin) => post<Overview>('/api/strategy/auto-update', { enabled }, headers);

export async function waitTuning(id: number, timeoutMs = 900_000): Promise<TuningRun> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { status, body } = await get<TuningRun>(`/api/strategy/tuning-runs/${id}`, auth);
    expect(status).toBe(200);
    if (body.status !== 'RUNNING') return body;
    if (Date.now() > deadline) throw new Error(`逾時：${JSON.stringify(body)}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}
export async function tuneNow(): Promise<TuningRun> {
  const { status, body } = await post<TuningRun>('/api/strategy/tuning-runs', undefined, auth);
  expect(status, JSON.stringify(body)).toBe(202);
  const done = await waitTuning(body.id);
  expect(done.id).toBe(body.id);
  return done;
}

/** 策略更換、退回的通知。每日清單也含相同警語，用內容有沒有列出兩個版本來分。 */
export const strategyMessages = async (): Promise<Message[]> => {
  const list = await pushes((await overview()).disclaimer);
  return list.filter((m) => m.text.includes('v1') && m.text.includes('v2'));
};

// ---------------------------------------------------------------- 核對 ----

/** API 四捨五入到 4 位。 */
function near(actual: number | null | undefined, expected: number | null, label: string) {
  if (expected === null) expect(actual, label).toBeNull();
  else expect(Math.abs((actual ?? NaN) - expected), `${label}：實際 ${actual}，預期 ${expected}`).toBeLessThanOrEqual(0.0000501);
}
const TEXT = ['from', 'to', 'lastOutcomeDate', 'signalDays', 'trades', 'success', 'failed', 'missed', 'excluded', 'controlSample'] as const;
const RATIO = ['successRate', 'avgNetReturnPct', 'maxDrawdownPct', 'controlSuccessRate', 'controlAvgNetReturnPct'] as const;

export function checkStats(actual: BacktestStats | null, expected: BacktestStats | null, label: string) {
  if (!expected) return expect(actual, label).toBeNull();
  for (const k of TEXT) expect(actual![k], `${label} ${k}`).toBe(expected[k]);
  for (const k of RATIO) near(actual![k], expected[k], `${label} ${k}`);
}
export function checkParams(actual: Params, expected: Params, label: string) {
  for (const k of Object.keys(expected) as (keyof Params)[]) near(actual[k], expected[k], `${label} ${k}`);
}

type Tuned = ReturnType<StrategyOracle['tune']>;

/** 一次調整的全部數字：期間、候選、四個條件、使用的設定。 */
export function checkTuning(actual: TuningRun, expected: Tuned, settings: Settings, decision: string, dataDate = FRIDAY) {
  expect(actual, JSON.stringify(actual.message)).toMatchObject({ status: 'COMPLETED', dataDate, decision, candidatesTested: expected.tested });
  expect(actual.settings).toEqual(settings); // 換時間重啟後設定也要保留
  expect(actual.notes.length).toBeGreaterThan(0);
  const cur = actual.current!, want = expected.current;
  checkParams(cur.params, want.params, '目前版本');
  checkStats(cur.tuning, want.tuning, '目前版本 調整期');
  checkStats(cur.validation, want.validation, '目前版本 驗證期');
  checkStats(cur.full, want.full, '目前版本 完整期間');
  if (!expected.candidate) return expect(actual.candidate).toBeNull();
  checkParams(actual.candidate!.params, expected.candidate.params, '候選');
  expect(actual.candidate!.changeSummary).toBeTruthy();
  checkStats(actual.candidate!.tuning, expected.candidate.tuning, '候選 調整期');
  checkStats(actual.candidate!.validation, expected.candidate.validation, '候選 驗證期');
  checkStats(actual.candidate!.full, expected.candidate.full, '候選 完整期間');
  expect(actual.checks.map((c) => [c.code, c.passed])).toEqual(expected.checks.map((c) => [c.code, c.passed]));
  actual.checks.forEach((c, i) => {
    near(c.candidateValue, expected.checks[i].candidateValue, `${c.code} 候選`);
    near(c.referenceValue, expected.checks[i].referenceValue, `${c.code} 基準`);
  });
  // D11：調整期的選股日、結果日都早於驗證期第一天，而且中間空一個選股日
  if (cur.validation) {
    expect(cur.tuning.to < cur.tuning.lastOutcomeDate).toBe(true);
    expect(cur.tuning.lastOutcomeDate < cur.validation.from).toBe(true);
    expect(cur.tuning.signalDays + 1 + cur.validation.signalDays).toBe(cur.full!.signalDays);
  }
}

type ApiTrade = Trade & { subject: 'CURRENT' | 'CANDIDATE' };
interface TradePage { items: ApiTrade[]; page: number; size: number; totalItems: number; totalPages: number }

export async function allTrades(id: number, query = ''): Promise<ApiTrade[]> {
  const items: ApiTrade[] = [];
  for (let page = 0; ; page++) {
    const { status, body } = await get<TradePage>(`/api/strategy/tuning-runs/${id}/trades?size=100&page=${page}${query}`, auth);
    expect(status).toBe(200);
    items.push(...body.items);
    if (page + 1 >= body.totalPages) { expect(items.length).toBe(body.totalItems); return items; }
  }
}

/** 逐筆：每天選了誰、名次、分數、目標停損、結果與報酬。 */
export function checkTrades(actual: ApiTrade[], expected: Trade[], label: string) {
  const brief = (t: Trade) => [t.dataDate, t.direction, t.rank, t.code, t.shortScore, t.midScore, t.outcomeDate, t.status].join(' ');
  expect(actual.map(brief), label).toEqual(expected.map(brief));
  actual.forEach((a, i) => {
    const e = expected[i], name = `${label} ${brief(e)}`;
    near(a.expectedMovePct, e.expectedMovePct, `${name} 預計漲跌幅`);
    for (const k of ['open', 'targetPrice', 'stopPrice', 'high', 'low', 'close', 'netReturnPct'] as const) near(a[k], e[k], `${name} ${k}`);
  });
}

/** 每日清單：用指定版本的參數推算，並標示該版本。 */
export async function checkList(o: StrategyOracle, day: string, p: Params, version: string): Promise<SignalList> {
  const { status, body } = await get<SignalList>(`/api/screener/signals?date=${day}`);
  expect(status).toBe(200);
  expect([body.dataDate, body.strategyVersion]).toEqual([day, version]);
  expect([body.scannedCount, body.eligibleCount]).toEqual([o.scanned(day).length, o.eligible(day).length]);
  for (const [d, actual] of [['LONG', body.long], ['SHORT', body.short]] as const) {
    const brief = (x: { rank: number; code: string; shortScore: number; midScore: number }) => [x.rank, x.code, x.shortScore, x.midScore].join(' ');
    expect(actual.map(brief), `${day} ${d} ${version}`).toEqual(o.select(day, d, p, true).map(brief));
    const equalWeights = p.rsiWeight === p.macdWeight && p.macdWeight === p.ma5Weight;
    for (const s of actual) {
      const text = s.dimensions.find((x) => x.dimension === 'TECHNICAL')!.rationale;
      expect(text).toContain(equalWeights ? '綜合平均' : '加權平均');
      expect(text).not.toContain(equalWeights ? '加權平均' : '綜合平均');
    }
  }
  const { body: list } = await get<{ items: ApiPrediction[] }>('/api/screener/predictions?size=100');
  const today = list.items.filter((x) => x.dataDate === day);
  expect(new Set(today.map((x) => x.strategyVersion))).toEqual(new Set(today.length ? [version] : []));
  return body;
}
export async function runDaily(day: string) {
  expect(await run(600_000)).toMatchObject({ dataDate: day, status: 'COMPLETED' });
}

/** 通知要有：改了什麼、兩個版本、兩邊的數字、警語。數字用驗證期或完整期間都可以，規格沒有指定。 */
export function checkAdoptMessage(text: string, r: Tuned, disclaimer: string) {
  expect(text).toContain(disclaimer);
  const [a, b] = [r.current, r.candidate!];
  const key = (Object.keys(a.params) as (keyof Params)[]).find((k) => a.params[k] !== b.params[k])!;
  expect(text, '參數的舊值與新值').toMatch(new RegExp(`${a.params[key]}\\s*(→|->|➜)\\s*${b.params[key]}`));
  const shown = (x: number) => [x.toFixed(2), x.toFixed(1)].some((s) => text.includes(s));
  for (const e of [a, b]) for (const k of ['successRate', 'avgNetReturnPct', 'maxDrawdownPct', 'controlSuccessRate'] as const) {
    expect([e.validation, e.full].some((s) => shown(s![k]!)), `通知少了 ${k}\n${text}`).toBe(true);
  }
  for (const e of [a, b]) expect([e.validation, e.full].some((s) => text.includes(String(s!.trades))), `通知少了筆數\n${text}`).toBe(true);
}
export const noSecrets = async () => {
  for (const m of await messages()) for (const s of [ADMIN, 'qa-local-trigger', 'qa-fake-bot']) expect(m.text).not.toContain(s);
};

// ---------------------------------------------------------------- 網頁 ----

const pct = (x: number | null) => (x === null ? '—' : `${x.toFixed(2)}%`);
const signed = (x: number | null) => (x === null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(2)}%`);

export async function openStrategy(page: Page) {
  // 重新整理後回到預設頁（007-3 起是「總覽」），先切回每日選股
  await mainTab(page, '每日選股');
  await page.locator('.screener-panel').getByRole('tab', { name: '選股策略', exact: true }).click();
  await expect(page.getByRole('region', { name: '目前版本' })).toBeVisible();
}

/** 005 A3：明細預設收合；全部點開再核對數字。 */
async function expandStrategy(page: Page) {
  const toggles = page.locator('.screener-panel .strategy-collapsible > button');
  const n = await toggles.count();
  for (let i = 0; i < n; i++) {
    const t = toggles.nth(i);
    if (!(await t.isVisible())) continue;
    if ((await t.getAttribute('aria-expanded')) === 'false') await t.click();
    await expect(t).toHaveAttribute('aria-expanded', 'true');
  }
}

/** A6：畫面上的每個數字都和 API 一致。 */
export async function checkStrategyPage(page: Page) {
  const o = await overview();
  const { body: runs } = await get<TuningRun[]>('/api/strategy/tuning-runs');
  const panel = page.locator('.screener-panel');
  await expect(panel.getByRole('region', { name: '目前版本' })).toContainText(o.activeVersion);
  await expect(panel).toContainText(`自動更換：${o.autoUpdateEnabled ? '開啟' : '關閉'}`);
  await expect(panel.locator('.screener-disclaimer:visible')).toHaveText(o.disclaimer);
  await expandStrategy(page);

  const block = async (root: ReturnType<Page['locator']>, title: string, s: BacktestStats) => {
    const box = root.getByRole('region', { name: title, exact: true });
    await expect(box).toContainText(`${s.from}～${s.to}`);
    for (const text of [`${s.success}／${s.failed}／${s.missed}`, pct(s.successRate), `對照組 ${pct(s.controlSuccessRate)}`,
      signed(s.avgNetReturnPct), `對照組 ${signed(s.controlAvgNetReturnPct)}`, pct(s.maxDrawdownPct)]) await expect(box).toContainText(text);
    await expect(box.locator('dd').first()).toHaveText(String(s.trades));
  };
  for (const v of o.versions) {
    const card = panel.getByRole('article', { name: `策略版本 ${v.version}` });
    for (const x of v.activations) {
      const label = { INITIAL: '初始版本', AUTO_ADOPT: '自動更換', AUTO_ROLLBACK: '自動退回', MANUAL: '手動選擇' }[x.source]!;
      await expect(card.getByRole('region', { name: '啟用紀錄' })).toContainText(label);
      await expect(card.getByRole('region', { name: '啟用紀錄' })).toContainText(x.activatedAt.slice(0, 16).replace('T', ' '));
    }
    if (v.changeSummary) await expect(card).toContainText(v.changeSummary);
    const history = card.getByRole('region', { name: '選股策略回測（全市場）' });
    if (!v.backtest) await expect(history).toContainText('尚未回測，每週六自動執行');
    else {
      await block(history, '完整回測期間', v.backtest.full);
      await block(history, '驗證期', v.backtest.validation);
      for (const n of v.backtest.notes) await expect(history).toContainText(n);
    }
    const live = card.getByRole('region', { name: '實際結果', exact: true });
    const count = ['success', 'failed', 'missed', 'undetermined', 'pending'].reduce((sum, k) => sum + (v.live[k] ?? 0), 0);
    if (!count) await expect(live).toContainText('尚無實際結果');
    else await expect(live).toContainText(`${pct(v.live.dailyHitRate)}／${pct(v.live.controlHitRate)}`);
  }
  const done = runs.find((r) => r.status === 'COMPLETED');
  const last = panel.getByRole('region', { name: '最近一次調整' });
  if (!done) return;
  await expect(last).toContainText({ ADOPTED: '已換上新版本', KEPT_AUTO_UPDATE_OFF: '自動更換已關閉', KEPT_CHECK_FAILED: '候選沒有通過驗證' }[done.decision!] ?? '');
  for (const [title, e] of [['現行版本（調整開始時）', done.current], ['候選', done.candidate]] as const) {
    const card = last.getByRole('region', { name: title, exact: true });
    await block(card, '調整期', e!.tuning);
    await block(card, '驗證期', e!.validation!);
  }
  const items = last.getByRole('region', { name: '驗證條件' }).locator('li');
  await expect(items).toHaveCount(4);
  for (const [i, c] of done.checks.entries()) {
    const fmt = (x: number | null) => (c.code === 'MIN_TRADES' ? String(x) : pct(x));
    await expect(items.nth(i)).toContainText(c.passed ? '✓ 符合' : '✕ 不符合');
    await expect(items.nth(i)).toContainText(fmt(c.candidateValue));
    await expect(items.nth(i)).toContainText(fmt(c.referenceValue));
  }
}

export const sameParams = (a: Params, b: Params) => paramKey(a) === paramKey(b);
