// 007-2、007-3 用到的策略。DEFAULT 是 back 的預設值（options.defaults 以實際回應為準，測試會先比對）。
import type { StrategyInput } from './fixtures.ts';

const V1_SCORE = { rsiWeight: 2, macdWeight: 2, ma5Weight: 2, technicalWeight: 0.5, entryThreshold: 0.3 };

export const DEFAULT: StrategyInput = {
  score: V1_SCORE, direction: 'LONG', conditions: { logic: 'AND', items: [] },
  exit: { takeProfit: { mode: 'PCT', value: 10 }, stopLoss: { mode: 'PCT', value: 5 }, maxHoldingDays: 10, scoreWeakens: true, conditionsFail: false },
  allocation: { mode: 'EQUAL', amountPerStock: null, maxPositions: 5 }, picksPerDirection: 5, skipLimitLocked: true,
};

/** 畫面上改過一輪之後的設定（A2：比重、條件、賣出、資金都改）。條件只用收盤價，選股才能獨立推算。 */
export const EDITED: StrategyInput = {
  score: { rsiWeight: 4, macdWeight: 2, ma5Weight: 1, technicalWeight: 0.3, entryThreshold: 0.2 },
  direction: 'BOTH',
  conditions: { logic: 'AND', items: [{ indicatorKey: 'PRICE_LAST', operator: 'LT', value: 200 }] },
  exit: { takeProfit: { mode: 'ATR', value: 1.5 }, stopLoss: null, maxHoldingDays: 7, scoreWeakens: false, conditionsFail: true },
  allocation: { mode: 'FIXED', amountPerStock: 20_000, maxPositions: 3 }, picksPerDirection: 5, skipLimitLocked: true,
};

export const SHORT_ONLY: StrategyInput = { ...DEFAULT, direction: 'SHORT', exit: { ...DEFAULT.exit, takeProfit: null, stopLoss: null, maxHoldingDays: 3 } };

/** 門檻最高：今天應該 0 檔（推算確認）。 */
export const NONE_TODAY: StrategyInput = { ...DEFAULT, score: { ...V1_SCORE, entryThreshold: 0.75 } };

export const CASES = { DEFAULT, EDITED, SHORT_ONLY, NONE_TODAY };
