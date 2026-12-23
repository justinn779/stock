// 某個案例的推算結果裡，實際出現了哪些要驗的情況。
import type { Case } from './cases.ts';
import { why, type Result, type TrialOracle } from './oracle.ts';

export function features(o: TrialOracle, c: Case, r: Result): string[] {
  const out = new Set<string>();
  const traded = r.trades.filter((t) => t.entryDate);
  for (const t of traded) {
    if (t.adjustmentFactor !== null && Math.abs(t.adjustmentFactor - 1) > 1e-9) out.add('還原係數≠1');
    if (t.exitDate && (t.exitReason === 'STOP_LOSS' || t.exitReason === 'TAKE_PROFIT')) {
      const b = o.bar(t.code, t.exitDate)!;
      if (t.exitPrice === b.open && t.exitDate !== t.entryDate) out.add('開盤越過');
      const long = t.direction === 'LONG', f = t.adjustmentFactor ?? 1;
      if (t.targetPrice !== null && t.stopPrice !== null && t.exitReason === 'STOP_LOSS'
        && (long ? b.high * f >= t.targetPrice : b.low * f <= t.targetPrice)) out.add('同一天停利停損都碰到');
      if (t.exitDate === t.entryDate) out.add('買進當天停利停損');
    }
    if (t.holdingDays === c.strategy.exit.maxHoldingDays && t.exitReason === 'MAX_HOLDING') out.add(`持有 ${t.holdingDays} 天到期`);
    if (t.exitReason === 'MAX_HOLDING' && t.holdingDays! > c.strategy.exit.maxHoldingDays) out.add('到期當天賣不掉');
    if (c.strategy.allocation.mode === 'FIXED' && t.amount! < c.strategy.allocation.amountPerStock! - t.entryPrice!) out.add('現金不足用剩下的');
  }
  for (const k of ['NO_TRADE', 'LIMIT_LOCKED', 'NO_CASH', 'OPEN'] as const) if (r.trades.some((t) => t.status === k)) out.add(k);
  for (const [k, v] of Object.entries(r.exitCounts)) if (v) out.add(k);
  const days = new Map<string, number>();
  for (const t of traded) days.set(t.entryDate!, (days.get(t.entryDate!) ?? 0) + 1);
  for (const t of r.trades) if (why.has(t)) out.add(why.get(t) === 'SHARE' ? '一股都買不起' : '現金少於 20%');
  return [...out];
}
