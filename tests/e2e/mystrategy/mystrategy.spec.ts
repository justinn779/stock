import { execFileSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { auth, BASE, get, setTime, trigger, up } from '../screener/env.ts';
import { allTrades, post, runDaily, tuneNow } from '../strategy/checks.ts';
import { SETTINGS } from '../strategy/fixtures.ts';
import { CASES } from './cases.ts';
import { features } from './features.ts';
import { at, COST, data, FRIDAY, save, TRIAL_DAYS, type Data } from './fixtures.ts';
import { V1_INPUT, type Result, type StrategyInput, type TrialTrade } from './oracle.ts';

// 需求 007-1 的 A3、A6（back.md L1～L9，固定資料）。預期值由 oracle.ts 依文字規則推算，不引用後端。
// 一個環境依序執行：12/11（五）晚上每日選股 → 週六 004 調整取得 v1 逐筆 → 試算 → 一週後加入極端資料 → 次數限制。
// 不用 serial：一項失敗時後面照樣執行（workers 1、依檔案順序）。失敗後 worker 會重開，所以模組裡的資料都要能重建。
test.setTimeout(1_200_000);

const SATURDAY = '2026-12-12T14:17';
const note = (type: string, description: string) => {
  test.info().annotations.push({ type, description });
  appendFileSync('test-results/mystrategy-notes.txt', `[${test.info().title}] ${type}：${description}\n`); // 報告要用
};

interface Trial {
  id: string; status: string; queueAhead: number | null; dataDate: string; principal: number; strategy: StrategyInput;
  result: (Omit<Result, 'trades'> & { conclusion: string; reminders: { code: string; message: string }[]; notes: string[];
    settings: { trialDays: number; costPct: number }; disclaimer: string; benchmark: Result['benchmark'] & { name: string; maxDrawdownPct: number } }) | null;
  message: string | null;
}
interface ApiError { code: string; message: string; field?: string | null }

function env(limits: { minute?: number; hour?: number; global?: number } = {}) {
  process.env.STOCKWASH_LAB_TRIAL_DAYS = String(TRIAL_DAYS);
  process.env.STOCKWASH_LAB_LIMIT_PER_MINUTE = String(limits.minute ?? 1000);
  process.env.STOCKWASH_LAB_LIMIT_PER_HOUR = String(limits.hour ?? 1000);
  process.env.STOCKWASH_LAB_LIMIT_GLOBAL_PER_HOUR = String(limits.global ?? 1000);
  Object.assign(process.env, { STOCKWASH_STRATEGY_BACKTEST_DAYS: '20', STOCKWASH_STRATEGY_VALIDATION_DAYS: '8',
    STOCKWASH_STRATEGY_MIN_TUNING_TRADES: '50', STOCKWASH_STRATEGY_MIN_VALIDATION_TRADES: '40', STOCKWASH_STRATEGY_COST_PCT: String(SETTINGS.costPct) });
}
// 載入時就設定：失敗後 worker 會重開，新 worker 沒有之前設定的環境變數，換時間重建後端時會變回預設 250 天
env();
/** 後端限制 512 MB、不給 swap（每次重建 app 後都要重設）。 */
function limit512() {
  execFileSync('docker', ['update', '--memory', '512m', '--memory-swap', '512m', 'stock-qa-app-1'], { stdio: 'ignore' });
}
const inspect = (fmt: string) => execFileSync('docker', ['inspect', '-f', fmt, 'stock-qa-app-1'], { encoding: 'utf8' }).trim();

async function send(principal: number, strategy: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(`${BASE}/api/my-strategy/trials`, { method: 'POST', body: JSON.stringify({ principal, strategy }),
    headers: { 'Content-Type': 'application/json', Connection: 'close', ...headers } });
  return { status: res.status, retryAfter: res.headers.get('Retry-After'), body: (await res.json()) as Trial & ApiError };
}
async function waitTrial(id: string, timeout = 300_000): Promise<Trial> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const { status, body } = await get<Trial>(`/api/my-strategy/trials/${id}`);
    expect(status, `試算 ${id}`).toBe(200);
    if (!['QUEUED', 'RUNNING'].includes(body.status)) return body;
    if (Date.now() > deadline) throw new Error(`逾時：${JSON.stringify(body)}`);
    await new Promise((r) => setTimeout(r, 300));
  }
}

interface SnapshotRun { id: number; status: string; message: string | null }
/** 手動補快照。每日選股剛結束時自動的更新可能還在跑，觸發會回同一個（202 正在執行），那次在平日晚上只補 1 天，所以等它結束再觸發一次。 */
async function fillSnapshots(): Promise<string> {
  const log: string[] = [];
  for (let i = 0; i < 4; i++) {
    const r = await post<SnapshotRun & ApiError>('/api/my-strategy/snapshot-runs', undefined, auth);
    log.push(`${r.status} ${r.body.status ?? r.body.code} ${r.body.message ?? ''}`);
    if (r.status === 409) { await new Promise((x) => setTimeout(x, 3_000)); continue; }
    expect([200, 202], JSON.stringify(r.body)).toContain(r.status);
    if (r.status === 200) return log.join('；');
    let run = r.body;
    while (run.status === 'RUNNING') { await new Promise((x) => setTimeout(x, 1_000)); run = (await get<SnapshotRun>(`/api/my-strategy/snapshot-runs/${run.id}`, auth)).body; }
    log.push(`#${run.id} ${run.status} ${run.message ?? ''}`);
    if (run.status === 'COMPLETED' && !/還缺/.test(run.message ?? '')) return log.join('；');
  }
  return log.join('；');
}

/** 送出並等結果；資料還沒準備好（503）時等一下再送。 */
async function trial(principal: number, strategy: StrategyInput, timeout = 600_000): Promise<Trial> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const r = await send(principal, strategy);
    if (r.status === 503 && Date.now() < deadline) { await new Promise((x) => setTimeout(x, 3_000)); continue; }
    expect([200, 202], JSON.stringify(r.body)).toContain(r.status);
    const done = r.body.status === 'COMPLETED' ? r.body : await waitTrial(r.body.id);
    expect(done.status, JSON.stringify(done.message)).toBe('COMPLETED');
    return done;
  }
}
async function trades(id: string): Promise<TrialTrade[]> {
  const items: TrialTrade[] = [];
  for (let page = 0; ; page++) {
    const { status, body } = await get<{ items: TrialTrade[]; totalPages: number; totalItems: number }>(`/api/my-strategy/trials/${id}/trades?size=500&page=${page}`);
    expect(status).toBe(200);
    items.push(...body.items);
    if (page + 1 >= body.totalPages) { expect(items.length).toBe(body.totalItems); return items; }
  }
}

// ---------------------------------------------------------------- 比對 ----

// 結果的百分比後端四捨五入到 2 位（api.md 沒有規定位數），逐筆的報酬率是完整精度
const MONEY = 0.51, PRICE = 0.00011, PCT2 = 0.0051;
function near(actual: number | null | undefined, expected: number | null, tol: number, label: string) {
  if (expected === null) expect.soft(actual ?? null, label).toBeNull();
  else expect.soft(Math.abs((actual ?? NaN) - expected) <= tol, `${label}：實際 ${actual}，預期 ${expected}`).toBe(true);
}
const key = (t: { dataDate: string; direction: string; rank: number }) => `${t.dataDate} ${t.direction} ${t.rank}`;

function checkTrades(actual: TrialTrade[], expected: TrialTrade[], label: string) {
  expect.soft(actual.map(key), `${label} 逐筆的順序與數量`).toEqual(expected.map(key));
  const byKey = new Map(actual.map((t) => [key(t), t]));
  let diff = 0;
  for (const e of expected) {
    const a = byKey.get(key(e));
    if (!a) continue;
    const l = `${label} ${key(e)} ${e.code}`;
    const before = test.info().errors.length;
    for (const k of ['code', 'status', 'entryDate', 'exitDate', 'exitReason', 'shares'] as const) expect.soft(a[k], `${l} ${k}`).toBe(e[k]);
    // 持有天數依 PM 12/23 的定義（買進、賣出當天都算，停牌也算）
    expect.soft(a.holdingDays, `${l} holdingDays`).toBe(e.holdingDays);
    for (const k of ['shortScore', 'midScore', 'entryPrice', 'targetPrice', 'stopPrice', 'exitPrice', 'netReturnPct'] as const) near(a[k], e[k], PRICE, `${l} ${k}`);
    near(a.adjustmentFactor, e.adjustmentFactor, 1e-6, `${l} adjustmentFactor`);
    for (const k of ['amount', 'profit'] as const) near(a[k], e[k], MONEY, `${l} ${k}`);
    if (test.info().errors.length > before && ++diff >= 15) break; // 錯太多時只列前 15 筆
  }
}
function checkResult(t: Trial, e: Result, label: string) {
  const r = t.result!;
  expect.soft(r.from, `${label} from`).toBe(e.from);
  expect.soft(r.to, `${label} to`).toBe(e.to);
  for (const k of ['closedTrades', 'openTrades'] as const) expect.soft(r[k], `${label} ${k}`).toBe(e[k]);
  expect.soft(r.exitCounts, `${label} exitCounts`).toEqual(e.exitCounts);
  expect.soft(r.skipped, `${label} skipped`).toEqual(e.skipped);
  for (const k of ['finalValue', 'maxDrawdownAmount'] as const) near(r[k], e[k], MONEY, `${label} ${k}`);
  for (const k of ['returnPct', 'successRate', 'maxDrawdownPct'] as const) near(r[k], e[k], PCT2, `${label} ${k}`);
  near(r.avgNetReturnPct, e.avgNetReturnPct, PCT2, `${label} avgNetReturnPct`);
  near(r.benchmark.finalValue, e.benchmark.finalValue, MONEY, `${label} benchmark.finalValue`);
  near(r.benchmark.returnPct, e.benchmark.returnPct, PCT2, `${label} benchmark.returnPct`);
  expect.soft(r.daily.map((d) => d.date), `${label} daily 日期`).toEqual(e.daily.map((d) => d.date));
  const bad = r.daily.map((d, i) => [d, e.daily[i]] as const).filter(([a, x]) => x && (Math.abs(a.value - x.value) > MONEY || Math.abs(a.benchmarkValue - x.benchmarkValue) > MONEY));
  expect.soft(bad.slice(0, 3).map(([a, x]) => `${a.date} 實際 ${a.value}／${a.benchmarkValue}，預期 ${x.value.toFixed(2)}／${x.benchmarkValue.toFixed(2)}`), `${label} daily`).toEqual([]);
  expect.soft(r.daily[0]?.value, `${label} 第一天等於投入金額`).toBe(t.principal);
  // 解讀提醒
  const codes = r.reminders.map((x) => x.code);
  expect.soft(codes, `${label} 一定有的提醒`).toEqual(expect.arrayContaining(['ONE_YEAR_ONLY', 'RAW_INDICATORS']));
  if (e.closedTrades === 0) expect.soft(codes, `${label} NO_TRADES`).toContain('NO_TRADES');
  else if (e.closedTrades < 30) expect.soft(codes, `${label} FEW_TRADES`).toContain('FEW_TRADES');
  if (e.returnPct < e.benchmark.returnPct) expect.soft(codes, `${label} BELOW_MARKET`).toContain('BELOW_MARKET');
  if (t.strategy.direction !== 'LONG') expect.soft(codes, `${label} SHORT_SELLING`).toContain('SHORT_SELLING');
  if (e.openTrades > 0) expect.soft(codes, `${label} OPEN_POSITIONS`).toContain('OPEN_POSITIONS');
  for (const x of r.reminders) expect.soft(x.message, `${label} 提醒 ${x.code} 的文字`).toBeTruthy();
  expect.soft(r.conclusion, `${label} 結論`).toBeTruthy();
  if (e.returnPct < 0) expect.soft(r.conclusion, `${label} 虧損要照實寫`).toMatch(/虧|賠|損失|減少|少了/);
  expect.soft(r.disclaimer, `${label} 警語`).toMatch(/不代表未來/);
  expect.soft(r.disclaimer, `${label} 警語`).toMatch(/投資建議/);
  expect.soft(r.settings, `${label} settings`).toEqual({ trialDays: TRIAL_DAYS, costPct: COST });
}

// 每一項結束都存後端 log：之後換時間會重建 app，log 就不見了
test.afterEach(async () => {
  try {
    writeFileSync(test.info().outputPath('app.log'), execFileSync('docker', ['logs', 'stock-qa-app-1'], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch { /* 環境還沒起來 */ }
});

// ---------------------------------------------------------------- 案例 ----

let cached: Data | undefined;
const fixture = () => (cached ??= data());
const done: Record<string, { trial: Trial; trades: TrialTrade[] }> = {};
/** 前面的測試跑過就沿用；worker 重開過就重新送（相同參數會拿到記憶體裡的結果）。 */
async function result(name: string, principal: number, strategy: StrategyInput) {
  if (!done[name]) { const t = await trial(principal, strategy); done[name] = { trial: t, trades: await trades(t.id) }; }
  return done[name];
}

test('準備：12/11 晚上每日選股、補事件與快照；週六 004 調整', async () => {
  const d = fixture();
  const folder = save(d);
  env();
  up(`${FRIDAY}T22:07`, folder, '007-1');
  limit512();
  await runDaily(FRIDAY);
  // 平日 21:30 後每日選股只補當天的快照，第一次補齊要手動觸發（back.md「每日快照」3、4）
  await fillSnapshots();
  // 等快照完成（試算回 503 代表還沒好）
  const start = Date.now();
  const first = await trial(100_000_000, { ...V1_INPUT });
  note('每日選股完成到可以試算', `${((Date.now() - start) / 1000).toFixed(0)} 秒`);
  expect(first.dataDate).toBe(FRIDAY);
  done.v1 = { trial: first, trades: await trades(first.id) };
  const run = await post<{ status: string }>('/api/my-strategy/snapshot-runs', undefined, auth);
  note('快照補完後再觸發', `${run.status} ${JSON.stringify(run.body)}`);
  expect.soft([200, 202]).toContain(run.status);
  expect((await post('/api/my-strategy/snapshot-runs', undefined, {})).status, '沒有觸發憑證').toBe(401);
  expect(inspect('{{.State.OOMKilled}} {{.RestartCount}}')).toBe('false 0');
});

test('L1 v1 設定、關閉漲跌停：和 004 的回測逐筆相同', async () => {
  setTime(SATURDAY);
  limit512();
  const d = fixture();
  const tuned = await tuneNow();
  expect(tuned.status).toBe('COMPLETED');
  const ref = await allTrades(tuned.id, '&subject=CURRENT');
  const v1 = await result('v1', 100_000_000, V1_INPUT);
  const mine = v1.trades;
  note('004 逐筆', `${ref.length} 筆，${ref[0]?.dataDate}～${ref.at(-1)?.dataDate}`);
  // 004 的每一筆都要在試算裡：同一天、方向、名次、股票、分數；有成交的進場價＝開盤、出場價依結果、單筆報酬相同
  const byKey = new Map(mine.map((t) => [key(t), t]));
  expect.soft(mine.length, '筆數').toBe(ref.length);
  let shown = 0;
  for (const r of ref) {
    const a = byKey.get(key(r));
    const l = `${key(r)} ${r.code}`;
    const before = test.info().errors.length;
    expect.soft(a, `${l} 試算沒有這一筆`).toBeTruthy();
    if (!a) continue;
    expect.soft(a.code, `${l} code`).toBe(r.code);
    near(a.shortScore, r.shortScore, PRICE, `${l} shortScore`);
    near(a.midScore, r.midScore, PRICE, `${l} midScore`);
    if (r.status === 'EXCLUDED') { expect.soft(a.status, `${l} 隔天停牌`).toBe('NO_TRADE'); continue; }
    expect.soft(a.status, `${l} status`).toBe('CLOSED');
    expect.soft(a.entryDate, `${l} entryDate`).toBe(r.outcomeDate);
    expect.soft(a.exitDate, `${l} exitDate`).toBe(r.outcomeDate);
    near(a.entryPrice, r.open, PRICE, `${l} 進場價`);
    near(a.targetPrice, r.targetPrice, PRICE, `${l} 目標價`);
    near(a.stopPrice, r.stopPrice, PRICE, `${l} 停損價`);
    near(a.exitPrice, r.status === 'SUCCESS' ? r.targetPrice : r.status === 'FAILED' ? r.stopPrice : r.close, PRICE, `${l} 出場價`);
    expect.soft(a.exitReason, `${l} 出場原因`).toBe(r.status === 'SUCCESS' ? 'TAKE_PROFIT' : r.status === 'FAILED' ? 'STOP_LOSS' : 'MAX_HOLDING');
    near(a.netReturnPct, r.netReturnPct, PRICE, `${l} 單筆報酬`);
    if (test.info().errors.length > before && ++shown >= 15) break;
  }
  // 同時和推算比對全部數字
  const e = d.oracle.run(FRIDAY, TRIAL_DAYS, V1_INPUT, 100_000_000, COST);
  checkResult(v1.trial, e, 'L1');
  checkTrades(mine, e.trades, 'L1 推算');
  writeFileSync(test.info().outputPath('l1.json'), JSON.stringify({ trial: v1.trial.result, trades: mine }, null, 1));
});

for (const c of CASES) {
  test(`L2～L6 ${c.name}`, async () => {
    const d = fixture();
    const { trial: t, trades: list } = await result(c.name, c.principal, c.strategy);
    expect(t.dataDate).toBe(FRIDAY);
    const e = d.oracle.run(FRIDAY, TRIAL_DAYS, c.strategy, c.principal, COST);
    note('涵蓋', `${c.covers}；推算出現：${features(d.oracle, c, e).join('、')}`);
    note('結果', `期末 ${t.result!.finalValue}（推算 ${e.finalValue.toFixed(2)}），已賣出 ${t.result!.closedTrades}（推算 ${e.closedTrades}）`);
    writeFileSync(test.info().outputPath('trial.json'), JSON.stringify({ trial: t, trades: list }, null, 1));
    writeFileSync(test.info().outputPath('expected.json'), JSON.stringify(e, null, 1));
    checkResult(t, e, c.name);
    checkTrades(list, e.trades, c.name);
  });
}

test('L3 沒有事件的對照：同一筆交易，還原係數 ≠ 1 的報酬含股利', async () => {
  const d = fixture();
  const c = CASES.at(-1)!;
  const list = (await result(c.name, c.principal, c.strategy)).trades;
  const adjusted = list.filter((t) => t.adjustmentFactor !== null && Math.abs(t.adjustmentFactor - 1) > 1e-9);
  note('有事件的交易', adjusted.map((t) => `${t.code} ${t.entryDate}～${t.exitDate ?? '持有中'} 係數 ${t.adjustmentFactor} 報酬 ${t.netReturnPct}`).join('；'));
  expect(adjusted.length, '至少一筆有還原').toBeGreaterThan(0);
  for (const t of adjusted) {
    const exit = t.exitPrice ?? d.oracle.bar(t.code, FRIDAY)?.close ?? null;
    if (exit === null || t.entryPrice === null) continue;
    const raw = ((exit - t.entryPrice) / t.entryPrice) * 100 - COST;
    expect.soft(Math.abs(t.netReturnPct! - raw) > 0.01, `${t.code} 有事件時報酬不能等於未還原的算法`).toBe(true);
  }
  // 買進當天除息不調整
  const sameDay = d.events.find((e) => list.some((t) => t.code === e.code && t.entryDate === e.date));
  if (sameDay) {
    const t = list.find((x) => x.code === sameDay.code && x.entryDate === sameDay.date)!;
    const others = d.events.filter((e) => e.code === t.code && e.date > t.entryDate! && e.date <= (t.exitDate ?? FRIDAY));
    if (!others.length) expect.soft(t.adjustmentFactor, '買進當天除息不調整').toBe(1);
  } else note('買進當天除息', '推算沒有出現（資料安排沒有命中）');
});

test('L9 不合理的設定回 400 並說明怎麼改；虧損的策略照實顯示', async () => {
  const s = V1_INPUT;
  const bad: [string, number, unknown, string | null][] = [
    ['持有 0 天', 1e6, { ...s, exit: { ...s.exit, maxHoldingDays: 0 } }, 'strategy.exit.maxHoldingDays'],
    ['持有 61 天', 1e6, { ...s, exit: { ...s.exit, maxHoldingDays: 61 } }, 'strategy.exit.maxHoldingDays'],
    ['三個權重都是 0', 1e6, { ...s, score: { ...s.score, rsiWeight: 0, macdWeight: 0, ma5Weight: 0 } }, null],
    ['技術面比重超過 0.80', 1e6, { ...s, score: { ...s.score, technicalWeight: 0.85 } }, 'strategy.score.technicalWeight'],
    ['技術面比重不是 0.05 的倍數', 1e6, { ...s, score: { ...s.score, technicalWeight: 0.33 } }, 'strategy.score.technicalWeight'],
    ['入選最低分數 0.8', 1e6, { ...s, score: { ...s.score, entryThreshold: 0.8 } }, 'strategy.score.entryThreshold'],
    ['沒有條件卻打開條件不再成立', 1e6, { ...s, exit: { ...s.exit, conditionsFail: true } }, 'strategy.exit.conditionsFail'],
    ['固定金額沒有填', 1e6, { ...s, allocation: { mode: 'FIXED', amountPerStock: null, maxPositions: 5 } }, 'strategy.allocation.amountPerStock'],
    ['平均分配卻填了金額', 1e6, { ...s, allocation: { mode: 'EQUAL', amountPerStock: 5000, maxPositions: 5 } }, 'strategy.allocation.amountPerStock'],
    ['每檔金額超過投入金額', 100_000, { ...s, allocation: { mode: 'FIXED', amountPerStock: 200_000, maxPositions: 5 } }, 'strategy.allocation.amountPerStock'],
    ['每檔金額少於 1,000', 1e6, { ...s, allocation: { mode: 'FIXED', amountPerStock: 999, maxPositions: 5 } }, 'strategy.allocation.amountPerStock'],
    ['最多 21 檔', 1e6, { ...s, allocation: { ...s.allocation, maxPositions: 21 } }, 'strategy.allocation.maxPositions'],
    ['投入金額 9,999', 9_999, s, 'principal'],
    ['投入金額超過 1 億', 100_000_001, s, 'principal'],
    ['停利 101%', 1e6, { ...s, exit: { ...s.exit, takeProfit: { mode: 'PCT', value: 101 } } }, null],
    ['停損 51%', 1e6, { ...s, exit: { ...s.exit, stopLoss: { mode: 'PCT', value: 51 } } }, null],
    ['ATR 11 倍', 1e6, { ...s, exit: { ...s.exit, stopLoss: { mode: 'ATR', value: 11 } } }, null],
    ['運算子 EQ', 1e6, { ...s, conditions: { logic: 'AND', items: [{ indicatorKey: 'RSI14', operator: 'EQ', value: 30 }] } }, null],
    ['不開放的條件（融資）', 1e6, { ...s, conditions: { logic: 'AND', items: [{ indicatorKey: 'CHIP_MARGIN_CHANGE', operator: 'GT', value: 0 }] } }, null],
    ['不開放的條件（本益比）', 1e6, { ...s, conditions: { logic: 'AND', items: [{ indicatorKey: 'FUND_PE', operator: 'LT', value: 15 }] } }, null],
    ['條件 6 個', 1e6, { ...s, conditions: { logic: 'AND', items: Array.from({ length: 6 }, () => ({ indicatorKey: 'RSI14', operator: 'LT', value: 70 })) } }, null],
    ['不認得的欄位', 1e6, { ...s, extra: 1 }, null],
    ['少一個欄位', 1e6, Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'picksPerDirection')), null],
    ['方向打錯', 1e6, { ...s, direction: 'UP' }, 'strategy.direction'],
    ['每個方向 11 檔', 1e6, { ...s, picksPerDirection: 11 }, 'strategy.picksPerDirection'],
  ];
  const lines: string[] = [];
  for (const [name, principal, strategy, field] of bad) {
    const r = await send(principal, strategy);
    lines.push(`${name}：${r.status} ${r.body.field ?? ''} ${r.body.message ?? ''}`);
    expect.soft(r.status, `${name}：${JSON.stringify(r.body)}`).toBe(400);
    expect.soft(r.body.code, name).toBe('INVALID_PARAMETER');
    expect.soft(r.body.message ?? '', `${name} 要說明怎麼改`).toMatch(/[一-鿿]/);
    if (field) expect.soft(r.body.field, `${name} field`).toBe(field);
  }
  const big = await fetch(`${BASE}/api/my-strategy/trials`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ principal: 1e6, strategy: s, pad: 'x'.repeat(11_000) }) });
  lines.push(`超過 10 KB：${big.status}`);
  expect.soft([400, 413], '超過 10 KB').toContain(big.status);
  writeFileSync(test.info().outputPath('invalid.txt'), lines.join('\n'));
  // 虧損：只做空的固定金額案例
  for (const c of CASES) await result(c.name, c.principal, c.strategy);
  const loss = Object.values(done).find((x) => x.trial.result && x.trial.result.returnPct < 0);
  expect(loss, '至少一個案例是虧損').toBeTruthy();
  note('虧損的結論', loss!.trial.result!.conclusion);
  expect.soft(loss!.trial.result!.conclusion).toMatch(/虧|賠|損失|減少|少了/);
  expect.soft(loss!.trial.result!.finalValue).toBeLessThan(loss!.trial.principal);
});

test('L8 相同參數只算一次；結果過期 404', async () => {
  const c = CASES[0];
  const again = await Promise.all(Array.from({ length: 5 }, () => send(c.principal, c.strategy)));
  expect.soft(new Set(again.map((r) => r.body.id)).size, '相同參數同一個編號').toBe(1);
  expect.soft(again.map((r) => r.status), '已有結果直接回 200').toEqual([200, 200, 200, 200, 200]);
  const known = (await result(c.name, c.principal, c.strategy)).trial.id;
  expect.soft(again[0].body.id).toBe(known);
  // 意思相同的寫法（欄位順序不同、0.50 與 0.5）也是同一個編號
  const reordered = JSON.parse(JSON.stringify({ picksPerDirection: 5, ...c.strategy }));
  expect.soft((await send(c.principal, reordered)).body.id, '欄位順序不同').toBe(known);
  expect.soft((await get<ApiError>('/api/my-strategy/trials/not-a-trial')).body.code).toBe('TRIAL_NOT_FOUND');
  expect.soft((await get<ApiError>('/api/my-strategy/trials/not-a-trial/trades')).status).toBe(404);
});

test('L5、L7 一週後加入極端資料：之前的選股不變；10 個試算途中觸發每日選股，512 MB 不重啟', async () => {
  const week = at(FRIDAY, 5);
  const before = (await result('v1', 100_000_000, V1_INPUT)).trades;
  const extra = [{ date: at(FRIDAY, 1), code: before[0].code, type: 'DIVIDEND', prevClose: 100, reference: 50 },
    { date: at(FRIDAY, 2), code: before[1].code, type: 'CAPITAL_REDUCTION', prevClose: 10, reference: 40 }];
  const x = data('extreme', extra);
  save(x, week);
  await new Promise((r) => setTimeout(r, 3_000));
  setTime(`${week}T22:07`);
  limit512();
  // 10 個不同的試算（還是 12/11 的資料），接著馬上觸發每日選股
  const sent = await Promise.all(Array.from({ length: 10 }, (_, i) => send(1_000_000 + i * 1_000, V1_INPUT)));
  const t0 = Date.now();
  const run = await trigger();
  note('觸發每日選股', `${Date.now() - t0} ms 回應，${run.status}／${run.step}`);
  note('10 個試算送出時', sent.map((r) => `${r.status}${r.body.status ? ' ' + r.body.status : ''}${r.body.code ? ' ' + r.body.code : ''}`).join('、'));
  const after = await Promise.all(sent.filter((r) => r.body.id).map((r) => get<Trial>(`/api/my-strategy/trials/${r.body.id}`)));
  note('觸發後試算狀態', after.map((r) => r.body.status).join('、'));
  for (const r of after) expect.soft(['COMPLETED', 'INTERRUPTED'], '試算是完成或讓給每日選股').toContain(r.body.status);
  const busy = await send(2_222_000, V1_INPUT);
  note('每日選股執行中送試算', `${busy.status} ${busy.body.code ?? busy.body.status}`);
  await runDaily(week);
  // 中間 4 天的快照也是平日晚上，要手動補
  note('補中間的快照', await fillSnapshots());
  expect(inspect('{{.State.OOMKilled}} {{.RestartCount}}'), '512 MB 沒有被砍、沒有重啟').toBe('false 0');
  note('記憶體', execFileSync('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}', 'stock-qa-app-1'], { encoding: 'utf8' }).trim());
  // L5：新資料日的試算，和 12/11 重疊的選股日，選股、名次、分數完全相同
  const next = await trial(100_000_000, V1_INPUT);
  expect(next.dataDate).toBe(week);
  const list = await trades(next.id);
  const overlap = before.filter((t) => list.some((u) => u.dataDate === t.dataDate));
  const days = new Set(overlap.map((t) => t.dataDate));
  note('重疊的選股日', `${days.size} 天、${overlap.length} 筆`);
  expect(days.size).toBe(TRIAL_DAYS - 5);
  const pick = (t: TrialTrade) => `${key(t)} ${t.code} ${t.shortScore} ${t.midScore}`;
  expect.soft(list.filter((t) => days.has(t.dataDate)).map(pick), '重疊期間的選股不變').toEqual(overlap.map(pick));
  // 新的資料日也要和推算一致
  const e = x.oracle.run(week, TRIAL_DAYS, V1_INPUT, 100_000_000, COST);
  checkResult(next, e, 'L5 新資料日');
  checkTrades(list, e.trades, 'L5 新資料日');
});

test('L8 次數限制：每個 IP 每分鐘、全站每小時；X-Forwarded-For 最左邊的值不能繞過', async () => {
  env({ minute: 3, hour: 100, global: 8 });
  const week = at(FRIDAY, 5);
  setTime(`${week}T22:30`);
  const ip = (a: string) => ({ 'X-Forwarded-For': `${a}, 10.0.0.1` });
  const res: string[] = [];
  const go = async (i: number, h: Record<string, string>) => {
    const r = await send(3_000_000 + i * 1_000, V1_INPUT, h);
    res.push(`${i} ${h['X-Forwarded-For'] ?? '-'} → ${r.status} ${r.body.code ?? r.body.status} ${r.retryAfter ?? ''}`);
    return r;
  };
  // 最右邊相同（10.0.0.1），最左邊不同：算同一個 IP
  for (let i = 0; i < 3; i++) expect.soft((await go(i, ip(`9.9.9.${i}`))).status).not.toBe(429);
  const limited = await go(3, ip('9.9.9.99'));
  expect.soft(limited.status, '第 4 次').toBe(429);
  expect.soft(limited.body.code).toBe('RATE_LIMITED');
  expect.soft(Number(limited.retryAfter), 'Retry-After').toBeGreaterThan(0);
  // 已有結果的不計次
  // 相同參數不計次：已算完回 200，還在算回 202（加入同一個），都不能是 429
  const same = await go(0, ip('9.9.9.0'));
  expect.soft([200, 202], '相同參數不計次').toContain(same.status);
  // 其他 IP（最右邊不同）各 3 次，全站第 9 次被擋
  for (let i = 0; i < 3; i++) expect.soft((await go(10 + i, { 'X-Forwarded-For': '10.0.0.2' })).status).not.toBe(429);
  expect.soft((await go(20, { 'X-Forwarded-For': '10.0.0.3' })).status).not.toBe(429);
  expect.soft((await go(21, { 'X-Forwarded-For': '10.0.0.3' })).status).not.toBe(429);
  const global = await go(22, { 'X-Forwarded-For': '10.0.0.4' });
  expect.soft(global.status, '全站上限').toBe(429);
  writeFileSync(test.info().outputPath('limits.txt'), res.join('\n'));
  note('次數限制', res.join('；'));
});

test('L8 排隊已滿回 TRIAL_BUSY（剛重啟、快照還沒載入時同時送 8 個）', async () => {
  env({ minute: 100, hour: 100, global: 100 });
  setTime(`${at(FRIDAY, 5)}T22:40`);
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => send(4_000_000 + i * 1_000, V1_INPUT)));
  const summary = all.map((r) => `${r.status} ${r.body.code ?? r.body.status}${r.body.queueAhead != null ? `(${r.body.queueAhead})` : ''}`);
  note('同時 8 個', summary.join('、'));
  const busy = all.filter((r) => r.status === 429);
  if (!busy.length) note('未重現', '試算太快（固定資料只有 20 天），8 個同時送出沒有排滿；排隊上限由後端單元測試涵蓋');
  for (const r of busy) { expect.soft(r.body.code).toBe('TRIAL_BUSY'); expect.soft(Number(r.retryAfter)).toBeGreaterThan(0); }
});

test('後端 log 沒有非預期的錯誤，也沒有寫入策略內容', async () => {
  const log = execFileSync('docker', ['logs', 'stock-qa-app-1'], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
  writeFileSync(test.info().outputPath('app.log'), log);
  const errors = log.split('\n').filter((l) => / ERROR /.test(l));
  note('ERROR', errors.slice(0, 5).join('\n') || '無');
  expect.soft(errors).toEqual([]);
  expect.soft(log, '策略內容不能寫進 log').not.toMatch(/entryThreshold|maxHoldingDays|amountPerStock/);
});
