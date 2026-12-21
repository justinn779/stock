// 需求 004 的預期答案推算：策略參數、回測、候選、四個條件。只依 spec.md、back.md、api.md 的文字規則撰寫，
// 不引用後端的程式或輸出。資格、ATR、目標停損、排序沿用 003 的推算（screener/oracle.ts）。
import { combine, mean, Oracle, roundAway, technical, type Bar, type Direction, type Pick, type Row } from '../screener/oracle.ts';

export interface Params {
  rsiWeight: number; macdWeight: number; ma5Weight: number; technicalWeight: number; chipWeight: number; entryThreshold: number;
}
export const V1: Params = { rsiWeight: 2, macdWeight: 2, ma5Weight: 2, technicalWeight: 0.5, chipWeight: 0.3, entryThreshold: 0.3 };

export interface Settings {
  backtestDays: number; validationDays: number; minTuningTrades: number; minValidationTrades: number; costPct: number;
}
export interface Trade {
  dataDate: string; direction: Direction; rank: number; code: string; shortScore: number; midScore: number;
  expectedMovePct: number; outcomeDate: string; status: 'SUCCESS' | 'FAILED' | 'MISSED' | 'EXCLUDED';
  open: number | null; targetPrice: number | null; stopPrice: number | null; high: number | null; low: number | null;
  close: number | null; netReturnPct: number | null;
}
export interface BacktestStats {
  from: string; to: string; lastOutcomeDate: string; signalDays: number; trades: number; success: number; failed: number;
  missed: number; excluded: number; successRate: number | null; avgNetReturnPct: number | null; maxDrawdownPct: number;
  controlSuccessRate: number | null; controlAvgNetReturnPct: number | null; controlSample: number;
}
export const CHECKS = ['NET_RETURN', 'BEATS_CONTROL', 'DRAWDOWN', 'MIN_TRADES'] as const;
export interface Check { code: (typeof CHECKS)[number]; passed: boolean; candidateValue: number | null; referenceValue: number | null }

const cents = (x: number) => Math.round(x * 100);
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** 相對權重同比例視為相同。 */
export function paramKey(p: Params): string {
  const w = [p.rsiWeight, p.macdWeight, p.ma5Weight], g = w.reduce(gcd);
  return [...w.map((x) => x / g), cents(p.technicalWeight), cents(p.entryThreshold)].join('|');
}

/** 每次只改一個參數、一步；依參數表順序，先減後加；去掉超出範圍和既有版本。 */
export function candidates(current: Params, existing: Params[]): Params[] {
  const known = new Set(existing.map(paramKey));
  const out: Params[] = [];
  const add = (p: Params) => {
    const w = [p.rsiWeight, p.macdWeight, p.ma5Weight];
    if (w.some((x) => x < 0 || x > 4) || w.every((x) => x === 0)) return;
    if (cents(p.technicalWeight) < 20 || cents(p.technicalWeight) > 70) return;
    if (cents(p.entryThreshold) < 25 || cents(p.entryThreshold) > 45) return;
    if (!known.has(paramKey(p))) out.push(p);
  };
  for (const k of ['rsiWeight', 'macdWeight', 'ma5Weight'] as const) for (const d of [-1, 1]) add({ ...current, [k]: current[k] + d });
  for (const d of [-10, 10]) {
    const t = cents(current.technicalWeight) + d;
    add({ ...current, technicalWeight: t / 100, chipWeight: (80 - t) / 100 });
  }
  for (const d of [-5, 5]) add({ ...current, entryThreshold: (cents(current.entryThreshold) + d) / 100 });
  return out;
}

/** 淨值從 1 開始連乘，最大跌幅 %（正數）。 */
export function maxDrawdown(dailyReturnsPct: number[]): number {
  let value = 1, peak = 1, worst = 0;
  for (const r of dailyReturnsPct) {
    value *= 1 + r / 100;
    peak = Math.max(peak, value);
    worst = Math.max(worst, (peak - value) / peak);
  }
  return worst * 100;
}

/** 單筆結果。目標、停損四捨五入到 4 位後再比較（和 003 相同）。 */
export function judge(direction: Direction, bar: { open: number; high: number; low: number; close: number }, target: number,
  stop: number, costPct: number): { status: 'SUCCESS' | 'FAILED' | 'MISSED'; net: number } {
  const long = direction === 'LONG';
  const hitTarget = long ? bar.high >= target : bar.low <= target;
  const hitStop = long ? bar.low <= stop : bar.high >= stop;
  const status = hitStop ? 'FAILED' : hitTarget ? 'SUCCESS' : 'MISSED';
  const exit = hitStop ? stop : hitTarget ? target : bar.close;
  return { status, net: ((long ? 1 : -1) * (exit - bar.open) * 100) / bar.open - costPct };
}

export interface Split { all: string[]; tuning: string[]; gap: string; validation: string[] }

interface Scored { code: string; signals: number[]; chip: number; mid: number; revenueMid: number; ratio: number }

export class StrategyOracle extends Oracle {
  private cache = new Map<string, Scored[]>();

  private sorted = new Map<string, [string, Bar][]>();
  private memo = new Map<string, unknown>();

  constructor(source?: string | ((name: string) => Row[])) { super(source); }

  private once<T>(key: string, make: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key) as T;
  }

  // 和 003 的算法相同，只是加上快取：同一檔同一天會被每個候選重複用到
  protected override series(code: string, day: string): [string, Bar][] {
    let all = this.sorted.get(code);
    if (!all) this.sorted.set(code, all = super.series(code, '9999-12-31'));
    let n = all.length;
    while (n && all[n - 1][0] > day) n--;
    return all.slice(0, n);
  }

  override eligible(day: string): string[] { return this.once(`e${day}`, () => super.eligible(day)); }
  override movePct(code: string, day: string): number { return this.once(`m${code}${day}`, () => super.movePct(code, day)); }

  private scored(day: string): Scored[] {
    let list = this.cache.get(day);
    if (!list) {
      const lastDays = this.days.filter((d) => d <= day).slice(-5);
      list = this.eligible(day).map((code) => {
        const t = technical(this.series(code, day).map(([, b]) => b.close));
        const signs = lastDays.map((d) => Math.sign(this.inst.get(code)?.get(d) ?? 0));
        const bar = this.bars.get(code)!.get(day)!;
        return { code, signals: t.signals, chip: signs[signs.length - 1],
          mid: combine([[t.mid, 30], [roundAway(mean(signs), 4), 30]]), // 回測：基本面、總經都是 0
          revenueMid: this.score(code, day).mid, // 每日選股：照 003
          ratio: ((this.inst.get(code)?.get(day) ?? 0) * bar.close) / bar.amount };
      });
      this.cache.set(day, list);
    }
    return list;
  }

  /** live = 每日選股（含基本面與總經）；否則是回測。 */
  select(day: string, direction: Direction, p: Params, live = false, limit = 5): Pick[] {
    const sign = direction === 'LONG' ? 1 : -1;
    const weights = [p.rsiWeight, p.macdWeight, p.ma5Weight], total = weights.reduce((a, b) => a + b);
    return this.scored(day)
      .map((s) => {
        const tech = roundAway(s.signals.reduce((sum, x, i) => sum + x * weights[i], 0) / total, 4);
        return { code: s.code, ...this.stocks.get(s.code)!, direction, close: this.bars.get(s.code)!.get(day)!.close,
          shortScore: combine([[tech, cents(p.technicalWeight)], [s.chip, cents(p.chipWeight)], [live ? this.macro.short : 0, 15]]),
          midScore: live ? s.revenueMid : s.mid, ratio: s.ratio };
      })
      .filter((x) => x.shortScore * sign > p.entryThreshold + 1e-9)
      .sort((a, b) => sign * (b.shortScore - a.shortScore) || sign * (b.midScore - a.midScore)
        || (Math.abs(a.ratio - b.ratio) > 1e-12 ? sign * (b.ratio - a.ratio) : 0) || a.code.localeCompare(b.code))
      .slice(0, limit)
      .map((x, i) => ({ rank: i + 1, ...x, expectedMovePct: this.movePct(x.code, day) }));
  }

  /** dataDate 是最後一個結果日；選股日到它的前一個交易日為止。 */
  split(dataDate: string, s: Pick2<Settings>): Split {
    const all = this.days.filter((d) => d <= dataDate).slice(-(s.backtestDays + 1), -1);
    if (all.length < s.backtestDays) throw new Error('交易日不足');
    const v = all.length - s.validationDays;
    return { all, tuning: all.slice(0, v - 1), gap: all[v - 1], validation: all.slice(v) };
  }

  pricesOf(code: string, day: string, direction: Direction) { return this.prices(code, day, direction); }

  trades(days: string[], p: Params, costPct: number): Trade[] {
    return days.flatMap((day) => (['LONG', 'SHORT'] as const).flatMap((direction) =>
      this.select(day, direction, p).map((pick) => this.trade(pick, day, direction, costPct))));
  }

  private trade(pick: Pick, day: string, direction: Direction, costPct: number): Trade {
    const x = this.prices(pick.code, day, direction);
    const base = { dataDate: day, direction, rank: pick.rank, code: pick.code, shortScore: pick.shortScore,
      midScore: pick.midScore, expectedMovePct: pick.expectedMovePct, outcomeDate: this.nextDay(day)! };
    if (!x) return { ...base, status: 'EXCLUDED', open: null, targetPrice: null, stopPrice: null, high: null, low: null, close: null, netReturnPct: null };
    const { status, net } = judge(direction, x.bar, x.target, x.stop, costPct);
    return { ...base, status, open: x.bar.open, targetPrice: x.target, stopPrice: x.stop, high: x.bar.high, low: x.bar.low,
      close: x.bar.close, netReturnPct: net };
  }

  backtest(days: string[], p: Params, costPct: number): BacktestStats {
    const list = this.trades(days, p, costPct);
    const traded = list.filter((t) => t.status !== 'EXCLUDED');
    const count = (s: Trade['status']) => list.filter((t) => t.status === s).length;
    let weight = 0, rate = 0, net = 0, controlSample = 0;
    for (const day of days) for (const direction of ['LONG', 'SHORT'] as const) {
      const own = traded.filter((t) => t.dataDate === day && t.direction === direction).length;
      if (!list.some((t) => t.dataDate === day && t.direction === direction)) continue;
      if (!own) throw new Error(`${day} ${direction}：選出的全部停牌，規格沒有寫對照組檔數怎麼算，測試資料要避開`);
      const control = this.eligible(day).map((c) => this.prices(c, day, direction)).filter((x) => x !== null)
        .map((x) => judge(direction, x.bar, x.target, x.stop, costPct));
      controlSample += control.length;
      weight += own;
      rate += (own * control.filter((c) => c.status === 'SUCCESS').length) / control.length;
      net += own * mean(control.map((c) => c.net));
    }
    const daily = days.map((d) => traded.filter((t) => t.dataDate === d).map((t) => t.netReturnPct!));
    return {
      from: days[0], to: days.at(-1)!, lastOutcomeDate: this.nextDay(days.at(-1)!)!, signalDays: days.length,
      trades: traded.length, success: count('SUCCESS'), failed: count('FAILED'), missed: count('MISSED'), excluded: count('EXCLUDED'),
      successRate: traded.length ? (count('SUCCESS') / traded.length) * 100 : null,
      avgNetReturnPct: traded.length ? mean(traded.map((t) => t.netReturnPct!)) : null,
      maxDrawdownPct: maxDrawdown(daily.map((xs) => (xs.length ? mean(xs) : 0))),
      controlSuccessRate: weight ? (rate / weight) * 100 : null, controlAvgNetReturnPct: weight ? net / weight : null, controlSample,
    };
  }

  tune(dataDate: string, s: Settings, current: Params, existing: Params[] = [current]) {
    const days = this.split(dataDate, s);
    const run = (p: Params, d: string[]) => this.backtest(d, p, s.costPct);
    const list = candidates(current, existing);
    const ranked = list.map((params) => ({ params, tuning: run(params, days.tuning) }))
      .filter((c) => c.tuning.trades >= s.minTuningTrades);
    const best = ranked.reduce<(typeof ranked)[number] | null>((a, b) => (!a || b.tuning.avgNetReturnPct! > a.tuning.avgNetReturnPct! ? b : a), null);
    const cur = { params: current, tuning: run(current, days.tuning), validation: run(current, days.validation), full: run(current, days.all) };
    if (!best || best.tuning.avgNetReturnPct! <= (cur.tuning.avgNetReturnPct ?? -Infinity)) {
      return { days, tested: list.length, ranked, current: cur, candidate: best && { ...best, validation: null, full: null }, checks: [] as Check[], pass: false };
    }
    const cand = { ...best, validation: run(best.params, days.validation), full: run(best.params, days.all) };
    const checks = compare(cand.validation, cur.validation, s.minValidationTrades);
    return { days, tested: list.length, ranked, current: cur, candidate: cand, checks, pass: checks.every((c) => c.passed) };
  }
}
type Pick2<T extends Settings> = { [K in 'backtestDays' | 'validationDays']: T[K] };

export function compare(c: BacktestStats, cur: BacktestStats, minTrades: number): Check[] {
  return [
    { code: 'NET_RETURN', passed: c.avgNetReturnPct! > cur.avgNetReturnPct!, candidateValue: c.avgNetReturnPct, referenceValue: cur.avgNetReturnPct },
    { code: 'BEATS_CONTROL', passed: c.successRate! > c.controlSuccessRate!, candidateValue: c.successRate, referenceValue: c.controlSuccessRate },
    { code: 'DRAWDOWN', passed: c.maxDrawdownPct <= cur.maxDrawdownPct, candidateValue: c.maxDrawdownPct, referenceValue: cur.maxDrawdownPct },
    { code: 'MIN_TRADES', passed: c.trades >= minTrades, candidateValue: c.trades, referenceValue: minTrades },
  ];
}

/** 一段期間內，某組參數每日選股的實際結果：日線碰到目標的比例與對照組（和 003 的 performance 相同）。 */
export function liveHits(o: StrategyOracle, days: string[], p: Params) {
  let hits = 0, sample = 0, weighted = 0, controlSample = 0;
  for (const day of days) for (const d of ['LONG', 'SHORT'] as const) {
    const picks = o.select(day, d, p, true);
    if (!picks.length) continue;
    const own = o.dailyHits(picks.map((x) => x.code), day, d), control = o.dailyHits(o.eligible(day), day, d);
    hits += own.hits; sample += own.sample; controlSample += control.sample; weighted += (control.hits / control.sample) * own.sample;
  }
  return { hits, sample, controlSample, hitRate: (hits / sample) * 100, controlRate: (weighted / sample) * 100 };
}

/** 兩個版本都有幾筆剛好踩在目標或停損附近時，答案會取決於四捨五入方式。自我檢查用來排除這種資料。 */
export function closestMargin(o: StrategyOracle, days: string[]): number {
  let best = Infinity;
  for (const day of days) for (const code of o.eligible(day)) for (const d of ['LONG', 'SHORT'] as const) {
    const x = o.pricesOf(code, day, d);
    if (x) for (const price of [x.bar.high, x.bar.low]) for (const line of [x.target, x.stop]) best = Math.min(best, Math.abs(price - line));
  }
  return best;
}
