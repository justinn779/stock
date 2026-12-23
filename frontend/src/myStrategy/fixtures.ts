// 測試用的假資料（只給測試檔使用，不會被正式程式碼引用）
import type { MyStrategyOptions, StrategyInput, Trial, TrialResult } from './types';

export const DEFAULT_STRATEGY: StrategyInput = {
  score: { rsiWeight: 1, macdWeight: 1, ma5Weight: 1, technicalWeight: 0.5, entryThreshold: 0.3 },
  direction: 'LONG',
  conditions: { logic: 'AND', items: [] },
  exit: { takeProfit: { mode: 'PCT', value: 8 }, stopLoss: { mode: 'PCT', value: 4 }, maxHoldingDays: 10, scoreWeakens: true, conditionsFail: false },
  allocation: { mode: 'EQUAL', amountPerStock: null, maxPositions: 5 },
  picksPerDirection: 5,
  skipLimitLocked: true,
};

export const OPTIONS: MyStrategyOptions = {
  defaults: { principal: 100000, strategy: DEFAULT_STRATEGY },
  ranges: [
    { field: 'principal', min: 10000, max: 100000000, step: 1000 },
    { field: 'strategy.score.rsiWeight', min: 0, max: 4, step: 1 },
    { field: 'strategy.score.macdWeight', min: 0, max: 4, step: 1 },
    { field: 'strategy.score.ma5Weight', min: 0, max: 4, step: 1 },
    { field: 'strategy.score.technicalWeight', min: 0, max: 0.8, step: 0.05 },
    { field: 'strategy.score.entryThreshold', min: 0.05, max: 0.75, step: 0.05 },
    { field: 'strategy.exit.takeProfit.PCT', min: 0.5, max: 100, step: 0.5 },
    { field: 'strategy.exit.takeProfit.ATR', min: 0.1, max: 10, step: 0.1 },
    { field: 'strategy.exit.stopLoss.PCT', min: 0.5, max: 50, step: 0.5 },
    { field: 'strategy.exit.stopLoss.ATR', min: 0.1, max: 10, step: 0.1 },
    { field: 'strategy.exit.maxHoldingDays', min: 1, max: 60, step: 1 },
    { field: 'strategy.allocation.maxPositions', min: 1, max: 20, step: 1 },
    { field: 'strategy.allocation.amountPerStock', min: 1000, max: 100000000, step: 1000 },
  ],
  indicators: [
    { key: 'RSI14', group: 'TECHNICAL', label: 'RSI(14)', unit: null, description: '14 日相對強弱指標', min: 0, max: 100, step: 1 },
    { key: 'FOREIGN_NET', group: 'CHIP', label: '外資買賣超', unit: '張', description: '外資當日買賣超張數', min: null, max: null, step: 1 },
  ],
  maxConditions: 5,
  operators: ['GT', 'GTE', 'LT', 'LTE'],
};

export function makeResult(over: Partial<TrialResult> = {}): TrialResult {
  return {
    from: '2025-12-19',
    to: '2026-12-18',
    finalValue: 118300,
    returnPct: 18.3,
    closedTrades: 42,
    openTrades: 2,
    successRate: 54.8,
    avgNetReturnPct: 0.6,
    maxDrawdownPct: 8.1,
    maxDrawdownAmount: 9400,
    exitCounts: { TAKE_PROFIT: 10, STOP_LOSS: 12, MAX_HOLDING: 20 },
    skipped: { noTrade: 3, limitLocked: 1, noCash: 0 },
    benchmark: { name: '加權報酬指數', finalValue: 112000, returnPct: 12, maxDrawdownPct: 9.5 },
    daily: [
      { date: '2025-12-19', value: 100000, benchmarkValue: 100000 },
      { date: '2026-06-01', value: 110000, benchmarkValue: 104000 },
      { date: '2026-12-18', value: 118300, benchmarkValue: 112000 },
    ],
    conclusion: '過去一年用這個策略，10 萬元變成 11.83 萬元，贏過大盤。',
    reminders: [
      { code: 'ONE_YEAR_ONLY', message: '只用過去一年試算，不代表未來。' },
      { code: 'RAW_INDICATORS', message: '股票分割或大幅除權後指標會失真。' },
    ],
    notes: ['以隔天開盤價買進。'],
    settings: { trialDays: 250, costPct: 0.585 },
    disclaimer: '歷史試算不代表未來績效，也不是投資建議。',
    ...over,
  };
}

export function makeTrial(over: Partial<Trial> = {}): Trial {
  return {
    id: 'trial-1',
    status: 'COMPLETED',
    queueAhead: null,
    dataDate: '2026-12-18',
    principal: 100000,
    strategy: DEFAULT_STRATEGY,
    result: makeResult(),
    message: null,
    ...over,
  };
}
