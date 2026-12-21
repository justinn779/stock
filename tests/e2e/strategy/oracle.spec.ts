import { expect, test } from '@playwright/test';
import { Oracle } from '../screener/oracle.ts';
import { at, build, DAYS, FRIDAY, SETTINGS, SPECIAL, VARIANTS, type Built, type Variant } from './fixtures.ts';
import { candidates, closestMargin, compare, judge, liveHits, maxDrawdown, paramKey, StrategyOracle, V1, type BacktestStats, type Params, type Settings } from './oracle.ts';

// 不需要測試環境。前半用手算的數字檢查推算程式，後半確認每個案例的資料真的有要驗的特性。
const built = new Map<Variant, Built>();
const of = (v: Variant) => { if (!built.has(v)) built.set(v, build(v)); return built.get(v)!; };
const tune = (v: Variant, s: Settings = SETTINGS) => of(v).oracle.tune(FRIDAY, s, V1);
const failedChecks = (r: ReturnType<typeof tune>) => r.checks.filter((c) => !c.passed).map((c) => c.code);

test.setTimeout(180_000);

test('手算：單筆結果與報酬', () => {
  // 開盤 100、目標停損各 2%、成本 0.585
  const bar = (high: number, low: number, close: number) => ({ open: 100, high, low, close });
  const long = (h: number, l: number, c: number) => judge('LONG', bar(h, l, c), 102, 98, 0.585);
  const short = (h: number, l: number, c: number) => judge('SHORT', bar(h, l, c), 98, 102, 0.585);
  const near = (r: { status: string; net: number }, status: string, net: number) => {
    expect(r.status).toBe(status); expect(r.net).toBeCloseTo(net, 10);
  };
  near(long(102, 99, 101), 'SUCCESS', 1.415); // 剛好碰到目標；出場是目標價，不是最高或收盤
  near(long(103, 97, 103), 'FAILED', -2.585); // 同一天兩者都碰到算失敗
  near(long(101, 98, 101), 'FAILED', -2.585);
  near(long(101.9, 98.1, 101), 'MISSED', 0.415); // 收盤價出場
  near(short(101, 98, 99), 'SUCCESS', 1.415);
  near(short(102, 97, 97), 'FAILED', -2.585);
  near(short(101, 99, 101), 'MISSED', -1.585);
});

test('手算：最大回撤', () => {
  expect(maxDrawdown([-10, 10])).toBeCloseTo(10, 10); // 起始的 1 也是高點
  expect(maxDrawdown([10, -10, -10, 50])).toBeCloseTo(19, 10); // 1.1 → 0.891：1 − 0.81
  expect(maxDrawdown([1, 0, 2])).toBe(0);
});

test('手算：候選', () => {
  const brief = (p: Params) => [p.rsiWeight, p.macdWeight, p.ma5Weight, p.technicalWeight, p.chipWeight, p.entryThreshold];
  expect(candidates(V1, [V1]).map(brief)).toEqual([
    [1, 2, 2, 0.5, 0.3, 0.3], [3, 2, 2, 0.5, 0.3, 0.3], [2, 1, 2, 0.5, 0.3, 0.3], [2, 3, 2, 0.5, 0.3, 0.3], [2, 2, 1, 0.5, 0.3, 0.3], [2, 2, 3, 0.5, 0.3, 0.3],
    [2, 2, 2, 0.4, 0.4, 0.3], [2, 2, 2, 0.6, 0.2, 0.3], [2, 2, 2, 0.5, 0.3, 0.25], [2, 2, 2, 0.5, 0.3, 0.35]]);
  // 邊界：0～4、0.20～0.70、0.25～0.45；不能全部是 0
  const edge = { rsiWeight: 0, macdWeight: 0, ma5Weight: 1, technicalWeight: 0.7, chipWeight: 0.1, entryThreshold: 0.45 };
  expect(candidates(edge, [edge]).map(brief)).toEqual([
    [1, 0, 1, 0.7, 0.1, 0.45], [0, 1, 1, 0.7, 0.1, 0.45], [0, 0, 1, 0.6, 0.2, 0.45], [0, 0, 1, 0.7, 0.1, 0.4]]); // 0,0,2 和 0,0,1 相同
  // 2,1,1 減一步是 1,1,1，和 v1 的 2,2,2 同比例
  const v2 = { ...V1, rsiWeight: 2, macdWeight: 1, ma5Weight: 1 };
  expect(candidates(v2, [V1, v2]).map(brief)).not.toContainEqual([1, 1, 1, 0.5, 0.3, 0.3]);
});

test('手算：四個條件剛好相等', () => {
  const s = { avgNetReturnPct: 0.1, successRate: 50, controlSuccessRate: 50, maxDrawdownPct: 5, trades: 100 } as BacktestStats;
  expect(compare(s, s, 100).map((c) => c.passed)).toEqual([false, false, true, true]); // 大於、大於、小於或等於、至少
  expect(compare({ ...s, trades: 99 }, s, 100)[3].passed).toBe(false);
});

test('A1：v1 的每日選股和 003 的推算相同', () => {
  const old = new Oracle(), now = new StrategyOracle();
  for (const day of ['2026-12-11', '2026-12-14', '2026-12-16', '2026-12-18']) for (const d of ['LONG', 'SHORT'] as const) {
    const strip = (xs: object[]) => xs.map((x) => ({ ...x, technical: 0, chip: 0 }));
    expect(strip(now.select(day, d, V1, true))).toEqual(strip(old.picks(day, d)));
  }
});

test('A2：期間切分、逐筆種類、對照組和資料不足的股票', () => {
  const { oracle, target } = of('base');
  const r = tune('base');
  expect([r.days.tuning.length, r.days.validation.length, r.days.all.length]).toEqual([11, 8, 20]);
  expect([r.days.tuning[0], r.days.tuning.at(-1), r.days.gap, r.days.validation[0], r.days.validation.at(-1)])
    .toEqual(['2026-11-11', '2026-11-25', '2026-11-26', '2026-11-30', '2026-12-10']);
  // 調整期的結果日早於驗證期第一天。11/27、12/01 休市，用日曆日算會切在別的地方
  expect(r.current.tuning.lastOutcomeDate).toBe('2026-11-26');
  expect(r.current.tuning.lastOutcomeDate < r.days.validation[0]).toBe(true);

  for (const p of [V1, target]) {
    const trades = oracle.trades(r.days.all, p, SETTINGS.costPct);
    for (const d of ['LONG', 'SHORT']) expect(new Set(trades.filter((t) => t.direction === d).map((t) => t.status)).size).toBeGreaterThanOrEqual(3);
    expect(trades.filter((t) => t.status === 'EXCLUDED').length).toBeGreaterThanOrEqual(2);
    const both = trades.filter((t) => t.status === 'FAILED' && (t.direction === 'LONG' ? t.high! >= t.targetPrice! : t.low! <= t.targetPrice!));
    expect(both.length, '同一天兩者都碰到').toBeGreaterThanOrEqual(2);
  }
  expect(r.days.tuning.filter((d) => !oracle.select(d, 'SHORT', V1).length), '有一天偏空 0 檔').not.toEqual([]);
  // 中途下市、剛滿 60 日
  const days = r.days.tuning;
  expect(days.map((d) => oracle.eligible(d).includes(SPECIAL.DELISTED))).toEqual(days.map((_, i) => i <= 5));
  expect(days.map((d) => oracle.eligible(d).includes(SPECIAL.NEW))).toEqual(days.map((_, i) => i >= 6));
  expect(oracle.eligible(days[0])).not.toContain(SPECIAL.RECEIPT);
  expect(oracle.trades(days, V1, 0).some((t) => t.code === SPECIAL.DELISTED), '已下市的股票要有入選過').toBe(true);
});

test('A2：資料足以分辨偷看未來、誤用營收與景氣、錯誤的權重', () => {
  const { oracle, target } = of('base');
  const { days, current } = tune('base');
  const names = (f: (d: string, x: 'LONG' | 'SHORT') => { code: string }[]) =>
    days.all.map((d) => (['LONG', 'SHORT'] as const).map((x) => f(d, x).map((p) => p.code).join()).join('|'));
  const right = names((d, x) => oracle.select(d, x, V1));
  const differs = (other: string[]) => right.filter((x, i) => x !== other[i]).length;
  expect(differs(names((d, x) => oracle.select(d, x, V1, true))), 'D5 若用了營收與景氣').toBeGreaterThan(10);
  expect(differs(names((d, x) => oracle.select(oracle.nextDay(d)!, x, V1))), '若用到下一個交易日').toBeGreaterThan(15);
  expect(differs(names((d, x) => oracle.select(d, x, target))), '新舊版本').toBeGreaterThan(5);
  // 對照組若用所有股票直接平均、不依檔數加權，數字會不同
  let hits = 0, all = 0;
  for (const d of days.tuning) for (const x of ['LONG', 'SHORT'] as const) for (const c of oracle.eligible(d)) {
    const p = oracle.pricesOf(c, d, x);
    if (p) { all++; hits += judge(x, p.bar, p.target, p.stop, 0).status === 'SUCCESS' ? 1 : 0; }
  }
  expect(Math.abs((hits / all) * 100 - current.tuning.controlSuccessRate!)).toBeGreaterThan(0.01);
  // 每筆權重相同，不是先算每天平均
  const daily = days.tuning.map((d) => oracle.backtest([d], V1, 0.585).avgNetReturnPct!);
  expect(Math.abs(daily.reduce((a, b) => a + b) / daily.length - current.tuning.avgNetReturnPct!)).toBeGreaterThan(0.001);
});

test('A2：加入之後的極端資料，原本日期的結果不變（D4）', () => {
  const before = of('base').oracle, after = of('extreme').oracle;
  const { days } = tune('base');
  expect(after.trades(days.all, V1, 0)).toEqual(before.trades(days.all, V1, 0));
  const last = DAYS.filter((d) => d > FRIDAY)[0];
  const moves = after.eligible(last).map((c) => after.bars.get(c)!.get(last)!.close / before.bars.get(c)!.get(FRIDAY)!.close);
  expect(moves.every((x) => Math.abs(x - 1) > 0.3)).toBe(true);
  const week = at(FRIDAY, 5);
  expect(after.split(week, SETTINGS).all.filter((d) => days.all.includes(d)).length, '兩次重疊的天數').toBe(15);
  after.tune(week, { ...SETTINGS, costPct: 0 }, V1); // 推算得出答案，沒有規格未定義的情況
});

test('A2：成本只影響報酬與回撤（D3）', () => {
  const { oracle } = of('base');
  const { days } = tune('base');
  const strip = (cost: number) => oracle.trades(days.all, V1, cost).map(({ netReturnPct, ...t }) => t);
  expect(strip(0)).toEqual(strip(0.585));
  const a = oracle.backtest(days.all, V1, 0), b = oracle.backtest(days.all, V1, 0.585);
  expect(a.avgNetReturnPct! - b.avgNetReturnPct!).toBeCloseTo(0.585, 9);
  expect(a.maxDrawdownPct).not.toBeCloseTo(b.maxDrawdownPct, 2);
  expect(tune('base', { ...SETTINGS, costPct: 0 }).pass, '關閉自動更換的案例用成本 0，四個條件仍要都符合').toBe(true);
});

test('A3：每個案例的決定', () => {
  const base = tune('base');
  expect(base.pass).toBe(true);
  expect(paramKey(base.candidate!.params)).toBe(paramKey(of('base').target));
  expect(base.tested).toBe(10);
  const trades = base.candidate!.validation!.trades;
  expect(tune('base', { ...SETTINGS, minValidationTrades: trades }).pass, '剛好達到最低筆數').toBe(true);
  expect(failedChecks(tune('base', { ...SETTINGS, minValidationTrades: trades + 1 }))).toEqual(['MIN_TRADES']);
  expect(failedChecks(tune('net'))).toEqual(['NET_RETURN']);
  expect(failedChecks(tune('control'))).toEqual(['BEATS_CONTROL']);
  expect(failedChecks(tune('drawdown'))).toEqual(['DRAWDOWN']);
  // 只改驗證期：調整期的數字完全相同
  for (const v of ['net', 'control', 'drawdown'] as const) expect(tune(v).candidate!.tuning).toEqual(base.candidate!.tuning);
  // 用 4 位小數也能分出高低，不會因為捨入方式不同而改變決定
  for (const v of ['base', 'net', 'control', 'drawdown'] as const) {
    const r = tune(v);
    for (const c of r.checks.slice(0, 3)) expect(Math.abs(c.candidateValue! - c.referenceValue!)).toBeGreaterThan(0.05);
    const sorted = r.ranked.map((c) => c.tuning.avgNetReturnPct!).sort((a, b) => b - a);
    expect(sorted[0] - sorted[1]).toBeGreaterThan(0.01);
  }
});

test('A5：49 筆、50 筆與等於或高於對照組', () => {
  const days = [1, 2, 3, 4, 5].map((i) => at(FRIDAY, i));
  const sum = (v: Variant, n = 5) => liveHits(of(v).oracle, days.slice(0, n), of(v).target);
  expect(sum('live50', 4).sample).toBeLessThan(50);
  expect(sum('live50').sample).toBe(50);
  expect(sum('live49').sample).toBe(49);
  expect(sum('live50').hitRate).toBeLessThan(sum('live50').controlRate);
  expect(sum('live49').hitRate).toBeLessThan(sum('live49').controlRate);
  expect(sum('good').sample).toBe(50);
  expect(sum('good').hitRate).toBeGreaterThan(sum('good').controlRate);
  const later = [...days, at(FRIDAY, 6), at(FRIDAY, 7)];
  expect(liveHits(of('live49').oracle, later, of('live49').target).hitRate).toBeLessThan(liveHits(of('live49').oracle, later, of('live49').target).controlRate);
  // 退回後的下一次調整，候選不能再包含 v2
  const next = of('live50').oracle.tune(at(FRIDAY, 10), SETTINGS, V1, [V1, of('live50').target]);
  expect(next.tested).toBe(9);
});

test('沒有價格剛好落在目標或停損邊界', () => {
  for (const v of ['base', ...VARIANTS] as Variant[]) {
    const o = of(v).oracle;
    const days = v === 'extreme' ? o.split(at(FRIDAY, 5), SETTINGS).all : [...o.split(FRIDAY, SETTINGS).all, ...[1, 2, 3, 4, 5, 6, 7].map((i) => at(FRIDAY, i))];
    expect(closestMargin(o, days), v).toBeGreaterThan(0.0002);
  }
});
