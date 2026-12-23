// 需求 007-1 試算引擎的預期答案推算。只依 007 的 spec.md、back.md「試算規則」、api.md「我的策略」的文字撰寫，
// 不引用後端的程式或輸出。選股（資格、分數、排序、ATR、目標停損的四捨五入）沿用 004 已驗收的推算（strategy/oracle.ts）。
import { roundAway, type Bar, type Direction } from '../screener/oracle.ts';
import { StrategyOracle, type Params } from '../strategy/oracle.ts';

export interface Exit { mode: 'PCT' | 'ATR'; value: number }
export interface Condition { indicatorKey: string; operator: 'GT' | 'GTE' | 'LT' | 'LTE'; value: number }
export interface StrategyInput {
  score: { rsiWeight: number; macdWeight: number; ma5Weight: number; technicalWeight: number; entryThreshold: number };
  direction: 'LONG' | 'SHORT' | 'BOTH';
  conditions: { logic: 'AND' | 'OR'; items: Condition[] };
  exit: { takeProfit: Exit | null; stopLoss: Exit | null; maxHoldingDays: number; scoreWeakens: boolean; conditionsFail: boolean };
  allocation: { mode: 'EQUAL' | 'SCORE_WEIGHTED' | 'FIXED'; amountPerStock: number | null; maxPositions: number };
  picksPerDirection: number;
  skipLimitLocked: boolean;
}
/** back.md L1 的設定。 */
export const V1_INPUT: StrategyInput = {
  score: { rsiWeight: 2, macdWeight: 2, ma5Weight: 2, technicalWeight: 0.5, entryThreshold: 0.3 },
  direction: 'BOTH', conditions: { logic: 'AND', items: [] },
  exit: { takeProfit: { mode: 'ATR', value: 0.5 }, stopLoss: { mode: 'ATR', value: 0.5 }, maxHoldingDays: 1, scoreWeakens: false, conditionsFail: false },
  allocation: { mode: 'EQUAL', amountPerStock: null, maxPositions: 10 }, picksPerDirection: 5, skipLimitLocked: false,
};
export const withExit = (s: StrategyInput, exit: Partial<StrategyInput['exit']>): StrategyInput => ({ ...s, exit: { ...s.exit, ...exit } });

export type ExitReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'MAX_HOLDING' | 'SCORE_WEAK' | 'CONDITION_FAILED' | 'DELISTED';
export interface TrialTrade {
  dataDate: string; direction: Direction; rank: number; code: string; shortScore: number; midScore: number;
  status: 'CLOSED' | 'OPEN' | 'NO_TRADE' | 'LIMIT_LOCKED' | 'NO_CASH';
  entryDate: string | null; entryPrice: number | null; shares: number | null; amount: number | null;
  targetPrice: number | null; stopPrice: number | null; exitDate: string | null; exitPrice: number | null; exitReason: ExitReason | null;
  adjustmentFactor: number | null; holdingDays: number | null; netReturnPct: number | null; profit: number | null;
}
export interface Event { date: string; code: string; type: string; prevClose: number; reference: number }
export interface Result {
  from: string; to: string; finalValue: number; returnPct: number; closedTrades: number; openTrades: number;
  successRate: number | null; avgNetReturnPct: number | null; maxDrawdownPct: number; maxDrawdownAmount: number;
  exitCounts: Record<ExitReason, number>; skipped: { noTrade: number; limitLocked: number; noCash: number };
  benchmark: { finalValue: number; returnPct: number };
  daily: { date: string; value: number; benchmarkValue: number }[];
  trades: TrialTrade[];
}

interface Position {
  t: TrialTrade; sign: number; days: number; sell: ExitReason | null; done: boolean;
}

const LIMIT = 9.5;
/** 推算記下的 NO_CASH 原因（API 沒有這個欄位，只用來確認案例有涵蓋）。 */
export const why = new WeakMap<TrialTrade, 'CASH' | 'SHARE'>();

export class TrialOracle {
  readonly o: StrategyOracle; readonly events: Event[]; readonly index: Map<string, number>;
  constructor(o: StrategyOracle, events: Event[] = [], index = new Map<string, number>()) { this.o = o; this.events = events; this.index = index; }

  bar(code: string, day: string): Bar | undefined { return this.o.bars.get(code)?.get(day); }

  /** 買進日之後（不含買進當天）到 day 為止的事件，還原係數相乘。 */
  factor(code: string, entry: string, day: string): number {
    return this.events.filter((e) => e.code === code && e.date > entry && e.date <= day).reduce((f, e) => f * (e.prevClose / e.reference), 1);
  }

  /** 前一個有成交的交易日的收盤價（漲跌停的比較基準）。 */
  private prevClose(code: string, day: string): number | null {
    const s = [...(this.o.bars.get(code) ?? [])].filter(([d]) => d < day).sort(([a], [b]) => a.localeCompare(b));
    return s.length ? s[s.length - 1][1].close : null;
  }
  /** 整天一個價格，比前一日漲（up）或跌 9.5% 以上。 */
  locked(code: string, day: string, up: boolean): boolean {
    const b = this.bar(code, day), prev = this.prevClose(code, day);
    if (!b || prev === null || !(b.open === b.high && b.high === b.low && b.low === b.close)) return false;
    const pct = ((b.close - prev) / prev) * 100;
    return up ? pct >= LIMIT - 1e-9 : pct <= -LIMIT + 1e-9;
  }

  params(s: StrategyInput): Params {
    return { ...s.score, chipWeight: Math.round((0.8 - s.score.technicalWeight) * 100) / 100 };
  }

  /** 選股：004 的分數與排序；條件先篩再排名。目前推算只支援價格、法人兩種條件。 */
  select(day: string, d: Direction, s: StrategyInput) {
    const all = this.o.select(day, d, this.params(s), false, 100_000);
    return all.filter((p) => this.conditionsMet(p.code, day, s)).slice(0, s.picksPerDirection).map((p, i) => ({ ...p, rank: i + 1 }));
  }
  shortScore(code: string, day: string, s: StrategyInput): number | null {
    const all = this.o.select(day, 'LONG', { ...this.params(s), entryThreshold: -10 }, false, 100_000);
    return all.find((p) => p.code === code)?.shortScore ?? null;
  }
  conditionValue(key: string, code: string, day: string): number | null {
    const b = this.bar(code, day);
    if (!b) return null;
    if (key === 'PRICE_LAST') return b.close;
    if (key === 'CHIP_INSTITUTIONAL_NET') return this.o.inst.get(code)?.get(day) ?? null;
    throw new Error(`推算還不支援條件 ${key}`);
  }
  conditionsMet(code: string, day: string, s: StrategyInput): boolean {
    const items = s.conditions.items;
    if (!items.length) return true;
    const ok = items.map((c) => {
      const v = this.conditionValue(c.indicatorKey, code, day);
      if (v === null) return false;
      return c.operator === 'GT' ? v > c.value : c.operator === 'GTE' ? v >= c.value : c.operator === 'LT' ? v < c.value : v <= c.value;
    });
    return s.conditions.logic === 'AND' ? ok.every(Boolean) : ok.some(Boolean);
  }

  /** 選股日：資料日之前的 trialDays 個交易日。 */
  selectionDays(dataDate: string, trialDays: number): string[] {
    return this.o.days.filter((d) => d <= dataDate).slice(-(trialDays + 1), -1);
  }

  levels(s: StrategyInput, sign: number, entry: number, movePct: number) {
    const lvl = (e: Exit | null, dir: number) => {
      if (!e) return null;
      const pct = e.mode === 'PCT' ? e.value : (movePct * e.value) / 0.5;
      return roundAway(entry * (1 + (dir * sign * pct) / 100), 4);
    };
    return { target: lvl(s.exit.takeProfit, 1), stop: lvl(s.exit.stopLoss, -1) };
  }

  run(dataDate: string, trialDays: number, s: StrategyInput, principal: number, costPct: number,
    weighting: 'TO_BUY' | 'ALL_PICKS' = 'TO_BUY'): Result {
    const sel = this.selectionDays(dataDate, trialDays);
    const from = sel[0];
    const days = this.o.days.filter((d) => d > from && d <= dataDate);
    const dirs: Direction[] = s.direction === 'BOTH' ? ['LONG', 'SHORT'] : [s.direction];
    let cash = principal, prevTotal = principal;
    const open: Position[] = [], trades: TrialTrade[] = [];
    const daily = [{ date: from, value: principal, benchmarkValue: principal }];
    const idx0 = this.index.get(from) ?? 40_000;
    // 明細的持有天數（PM 12/23 決定）：賣出日的交易日位置 − 買進日位置 + 1，買進、賣出當天都算，停牌日也算。
    // 只影響顯示；最長持有天數何時觸發仍用 p.days（back.md：買進當天算第 1 天，停牌也算）
    const span = (from: string, to: string) => this.o.days.indexOf(to) - this.o.days.indexOf(from) + 1;
    const lastBar = (code: string) => [...(this.o.bars.get(code)?.keys() ?? [])].sort().at(-1)!;

    const valueOf = (p: Position, price: number, day: string) => {
      const f = this.factor(p.t.code, p.t.entryDate!, day);
      const r = (p.sign * (price * f - p.t.entryPrice!)) / p.t.entryPrice!;
      return Math.max(0, p.t.amount! * (1 + r - costPct / 100));
    };
    const close = (p: Position, day: string, price: number, reason: ExitReason, adjusted = false) => {
      const f = this.factor(p.t.code, p.t.entryDate!, day);
      const effective = adjusted ? price : price * f; // 停利停損價是還原後的價格
      const net = ((p.sign * (effective - p.t.entryPrice!)) / p.t.entryPrice!) * 100 - costPct;
      const value = Math.max(0, p.t.amount! * (1 + net / 100));
      cash += value;
      Object.assign(p.t, { status: 'CLOSED', exitDate: day, exitPrice: adjusted ? price / f : price, exitReason: reason,
        adjustmentFactor: f, holdingDays: span(p.t.entryDate!, day), netReturnPct: net, profit: value - p.t.amount! });
      p.done = true;
    };

    let picks = this.picksOf(from, dirs, s);
    for (const day of days) {
      // 1. 開盤賣出（前一晚的條件反轉、之前賣不掉的）
      for (const p of open) {
        if (p.done || !p.sell) continue;
        const b = this.bar(p.t.code, day);
        if (!b) {
          if (day > lastBar(p.t.code)) close(p, lastBar(p.t.code), this.bar(p.t.code, lastBar(p.t.code))!.close, 'DELISTED');
          continue;
        }
        if (s.skipLimitLocked && this.locked(p.t.code, day, p.sign < 0)) continue;
        close(p, day, b.open, p.sell);
      }
      // 2. 開盤買進：偏多第 1、偏空第 1、偏多第 2……
      const held = new Set(open.filter((p) => !p.done).map((p) => p.t.code));
      const order = picks.flatMap((_, i) => picks[i]).sort((a, b) => a.rank - b.rank || (a.direction === 'LONG' ? -1 : 1));
      const slots = s.allocation.maxPositions - held.size;
      const toBuy = order.filter((x) => !held.has(x.code)).slice(0, Math.max(0, slots));
      const weightBase = weighting === 'TO_BUY' ? toBuy : order;
      const avgAbs = weightBase.length ? weightBase.reduce((a, x) => a + Math.abs(x.shortScore), 0) / weightBase.length : 1;
      let count = held.size;
      for (const x of order) {
        if (held.has(x.code)) continue;
        if (count >= s.allocation.maxPositions) break;
        const t: TrialTrade = { dataDate: x.dataDate, direction: x.direction, rank: x.rank, code: x.code, shortScore: x.shortScore,
          midScore: x.midScore, status: 'NO_TRADE', entryDate: null, entryPrice: null, shares: null, amount: null, targetPrice: null,
          stopPrice: null, exitDate: null, exitPrice: null, exitReason: null, adjustmentFactor: null, holdingDays: null, netReturnPct: null, profit: null };
        trades.push(t);
        const b = this.bar(x.code, day);
        if (!b) continue;
        const sign = x.direction === 'LONG' ? 1 : -1;
        if (s.skipLimitLocked && this.locked(x.code, day, sign > 0)) { t.status = 'LIMIT_LOCKED'; continue; }
        const base = prevTotal / s.allocation.maxPositions;
        let planned = s.allocation.mode === 'EQUAL' ? base : s.allocation.mode === 'FIXED' ? s.allocation.amountPerStock!
          : (base * Math.abs(x.shortScore)) / avgAbs;
        if (cash < planned) {
          if (cash < planned * 0.2) { t.status = 'NO_CASH'; why.set(t, 'CASH'); continue; }
          planned = cash;
        }
        const shares = Math.floor(planned / b.open + 1e-9);
        if (shares < 1) { t.status = 'NO_CASH'; why.set(t, 'SHARE'); continue; }
        const amount = shares * b.open;
        cash -= amount;
        const lv = this.levels(s, sign, b.open, x.expectedMovePct);
        Object.assign(t, { status: 'OPEN', entryDate: day, entryPrice: b.open, shares, amount, targetPrice: lv.target, stopPrice: lv.stop });
        open.push({ t, sign, days: 0, sell: null, done: false });
        held.add(x.code);
        count++;
      }
      // 3、4. 盤中停損停利，收盤到期
      for (const p of open) {
        if (p.done) continue;
        p.days++;
        const b = this.bar(p.t.code, day);
        if (!b) {
          if (day > lastBar(p.t.code)) close(p, lastBar(p.t.code), this.bar(p.t.code, lastBar(p.t.code))!.close, 'DELISTED');
          else if (p.days >= s.exit.maxHoldingDays && !p.sell) p.sell = 'MAX_HOLDING';
          continue;
        }
        if (p.sell) continue; // 開盤賣不掉（鎖死），等下一個開盤
        const f = this.factor(p.t.code, p.t.entryDate!, day);
        const [o, h, l] = [b.open * f, b.high * f, b.low * f];
        const { targetPrice: tp, stopPrice: sp } = p.t;
        const beyond = (price: number, lvl: number | null, good: boolean) => lvl !== null && (p.sign * (price - lvl) * (good ? 1 : -1) >= 0);
        if (sp !== null && beyond(o, sp, false)) { close(p, day, b.open, 'STOP_LOSS'); continue; }
        if (tp !== null && beyond(o, tp, true)) { close(p, day, b.open, 'TAKE_PROFIT'); continue; }
        const hitStop = sp !== null && (p.sign > 0 ? l <= sp : h >= sp);
        const hitTarget = tp !== null && (p.sign > 0 ? h >= tp : l <= tp);
        if (hitStop) { close(p, day, sp!, 'STOP_LOSS', true); continue; }
        if (hitTarget) { close(p, day, tp!, 'TAKE_PROFIT', true); continue; }
        if (p.days >= s.exit.maxHoldingDays) {
          if (s.skipLimitLocked && this.locked(p.t.code, day, p.sign < 0)) p.sell = 'MAX_HOLDING';
          else { close(p, day, b.close, 'MAX_HOLDING'); continue; }
        }
        // 下市：back.md「用最後一個收盤價賣出」＝最後一個交易日收盤賣出，隔天開盤前名額與現金就空出來
        if (day === lastBar(p.t.code) && day < dataDate) close(p, day, b.close, 'DELISTED');
      }
      // 收盤總資產
      let total = cash;
      for (const p of open) if (!p.done) {
        // 停牌時用最後一個收盤價，還原係數也只算到那一天（事件前的價格不乘事件之後的係數）
        const priced = this.bar(p.t.code, day) ? day : this.lastBefore(p.t.code, day);
        total += valueOf(p, this.bar(p.t.code, priced)!.close, priced);
      }
      daily.push({ date: day, value: total, benchmarkValue: (principal * (this.index.get(day) ?? 40_000)) / idx0 });
      prevTotal = total;
      // 5. 晚上：條件反轉、選下一批
      for (const p of open) {
        if (p.done || p.sell || !this.bar(p.t.code, day)) continue;
        if (s.exit.scoreWeakens) {
          const sc = this.shortScore(p.t.code, day, s);
          if (sc !== null && p.sign * sc <= 0) { p.sell = 'SCORE_WEAK'; continue; }
        }
        if (s.exit.conditionsFail && !this.conditionsMet(p.t.code, day, s)) p.sell = 'CONDITION_FAILED';
      }
      picks = sel.includes(day) ? this.picksOf(day, dirs, s) : [];
    }
    // 期末仍持有
    const to = days.at(-1)!;
    for (const p of open) if (!p.done) {
      const priced = this.bar(p.t.code, to) ? to : this.lastBefore(p.t.code, to);
      const b = this.bar(p.t.code, priced)!;
      const f = this.factor(p.t.code, p.t.entryDate!, priced);
      const net = ((p.sign * (b.close * f - p.t.entryPrice!)) / p.t.entryPrice!) * 100 - costPct;
      Object.assign(p.t, { adjustmentFactor: f, holdingDays: span(p.t.entryDate!, to), netReturnPct: net, profit: valueOf(p, b.close, priced) - p.t.amount! });
    }
    const closed = trades.filter((t) => t.status === 'CLOSED');
    let peak = principal, mdd = 0, mddAmount = 0;
    for (const d of daily) {
      peak = Math.max(peak, d.value);
      mdd = Math.max(mdd, ((peak - d.value) / peak) * 100);
      mddAmount = Math.max(mddAmount, peak - d.value);
    }
    const final = daily.at(-1)!.value;
    const reasons: ExitReason[] = ['TAKE_PROFIT', 'STOP_LOSS', 'MAX_HOLDING', 'SCORE_WEAK', 'CONDITION_FAILED', 'DELISTED'];
    const bench = daily.at(-1)!.benchmarkValue;
    return {
      from, to, finalValue: final, returnPct: (final / principal - 1) * 100, closedTrades: closed.length,
      openTrades: trades.filter((t) => t.status === 'OPEN').length,
      successRate: closed.length ? (closed.filter((t) => t.netReturnPct! > 0).length / closed.length) * 100 : null,
      avgNetReturnPct: closed.length ? closed.reduce((a, t) => a + t.netReturnPct!, 0) / closed.length : null,
      maxDrawdownPct: mdd, maxDrawdownAmount: mddAmount,
      exitCounts: Object.fromEntries(reasons.map((r) => [r, closed.filter((t) => t.exitReason === r).length])) as Record<ExitReason, number>,
      skipped: { noTrade: trades.filter((t) => t.status === 'NO_TRADE').length, limitLocked: trades.filter((t) => t.status === 'LIMIT_LOCKED').length,
        noCash: trades.filter((t) => t.status === 'NO_CASH').length },
      benchmark: { finalValue: bench, returnPct: (bench / principal - 1) * 100 },
      daily,
      trades: trades.sort((a, b) => a.dataDate.localeCompare(b.dataDate) || a.rank - b.rank || (a.direction === b.direction ? 0 : a.direction === 'LONG' ? -1 : 1)),
    };
  }

  private lastBefore(code: string, day: string): string {
    return [...(this.o.bars.get(code)?.keys() ?? [])].filter((d) => d < day).sort().at(-1)!;
  }

  private picksOf(day: string, dirs: Direction[], s: StrategyInput) {
    return dirs.map((d) => this.select(day, d, s).map((p) => ({ ...p, dataDate: day })));
  }
}
