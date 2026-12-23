// 007-2、007-3 的固定資料：沿用 004 的 base 案例（v1 已逐筆驗過），加上報酬指數（大盤含股利）。
// 試算數字的正確性由 007-1（tests/e2e/mystrategy）負責；這裡只獨立推算畫面會用到的兩件事：
//   1. 大盤一年走勢（沒有範本時的首頁）＝ 報酬指數的比值
//   2. 今天的選股 ＝ 004 推算的選股（基本面與總經當作 0，和回測相同）
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { build, FRIDAY, write } from '../strategy/fixtures.ts';
import { StrategyOracle, type Params } from '../strategy/oracle.ts';

export const TRIAL_DAYS = 20;
export { FRIDAY };

export interface StrategyInput {
  score: { rsiWeight: number; macdWeight: number; ma5Weight: number; technicalWeight: number; entryThreshold: number };
  direction: 'LONG' | 'SHORT' | 'BOTH';
  conditions: { logic: 'AND' | 'OR'; items: { indicatorKey: string; operator: 'GT' | 'GTE' | 'LT' | 'LTE'; value: number }[] };
  exit: {
    takeProfit: { mode: 'PCT' | 'ATR'; value: number } | null; stopLoss: { mode: 'PCT' | 'ATR'; value: number } | null;
    maxHoldingDays: number; scoreWeakens: boolean; conditionsFail: boolean;
  };
  allocation: { mode: 'EQUAL' | 'SCORE_WEIGHTED' | 'FIXED'; amountPerStock: number | null; maxPositions: number };
  picksPerDirection: number;
  skipLimitLocked: boolean;
}

const r2 = (x: number) => Math.round(x * 100) / 100;

export interface Data { oracle: StrategyOracle; index: Map<string, number>; folder: string }

/** 產生並寫出假來源的 CSV。報酬指數：每個交易日一個值，有漲有跌（才有回撤）。 */
export function prepare(): Data {
  const built = build('base');
  const folder = write(built.rows);
  const oracle = new StrategyOracle(built.rows);
  const index = new Map(oracle.days.map((d, i) => [d, r2(40_000 + i * 9 - (i % 7) * 45)]));
  writeFileSync(path.join(folder, 'index_tr.csv'),
    ['date,close,step', ...[...index].filter(([day]) => day <= FRIDAY).map(([day, v]) => `${day},${v},`), ''].join('\n'));
  writeFileSync(path.join(folder, 'events.csv'), 'date,code,type,prev_close,reference\n');
  return { oracle, index, folder };
}

/** 大盤從 from 收盤到 day 收盤的報酬率（%）。 */
export const benchPct = (d: Data, from: string, day: string) => (d.index.get(day)! / d.index.get(from)! - 1) * 100;

export const params = (s: StrategyInput): Params => ({
  rsiWeight: s.score.rsiWeight, macdWeight: s.score.macdWeight, ma5Weight: s.score.ma5Weight,
  technicalWeight: s.score.technicalWeight, chipWeight: r2(0.8 - s.score.technicalWeight), entryThreshold: s.score.entryThreshold,
});

export interface ExpectedPick { rank: number; code: string; close: number; shortScore: number; midScore: number }

/** 今天的選股：只支援「收盤價」條件（PRICE_LAST），其他條件不在這裡推算。 */
export function expectedPicks(d: Data, day: string, s: StrategyInput, direction: 'LONG' | 'SHORT'): ExpectedPick[] {
  if (s.direction !== 'BOTH' && s.direction !== direction) return [];
  const all = d.oracle.select(day, direction, params(s), false, Number.MAX_SAFE_INTEGER);
  const pass = (close: number) => {
    if (!s.conditions.items.length) return true;
    const results = s.conditions.items.map((c) => {
      if (c.indicatorKey !== 'PRICE_LAST') throw new Error(`推算不支援 ${c.indicatorKey}`);
      return { GT: close > c.value, GTE: close >= c.value, LT: close < c.value, LTE: close <= c.value }[c.operator];
    });
    return s.conditions.logic === 'AND' ? results.every(Boolean) : results.some(Boolean);
  };
  return all.filter((p) => pass(p.close)).slice(0, s.picksPerDirection)
    .map((p, i) => ({ rank: i + 1, code: p.code, close: p.close, shortScore: p.shortScore, midScore: p.midScore }));
}
