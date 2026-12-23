// 「我的策略」型別，對應 stock-spec/api.md「我的策略」。
// 全部欄位必填，沒有值用 null；StrategyInput 也是存在瀏覽器的格式。

export type Direction = 'LONG' | 'SHORT' | 'BOTH';
export type Logic = 'AND' | 'OR';
export type Operator = 'GT' | 'GTE' | 'LT' | 'LTE';
export type ExitMode = 'PCT' | 'ATR';
export type AllocationMode = 'EQUAL' | 'SCORE_WEIGHTED' | 'FIXED';

export interface StrategyCondition {
  indicatorKey: string;
  operator: Operator;
  value: number;
}

export interface ExitRule {
  mode: ExitMode;
  value: number;
}

export interface StrategyInput {
  score: {
    rsiWeight: number;
    macdWeight: number;
    ma5Weight: number;
    /** 0～0.80；籌碼面 = 0.80 − 這個值 */
    technicalWeight: number;
    entryThreshold: number;
  };
  direction: Direction;
  conditions: { logic: Logic; items: StrategyCondition[] };
  exit: {
    takeProfit: ExitRule | null;
    stopLoss: ExitRule | null;
    maxHoldingDays: number;
    scoreWeakens: boolean;
    conditionsFail: boolean;
  };
  allocation: { mode: AllocationMode; amountPerStock: number | null; maxPositions: number };
  picksPerDirection: number;
  skipLimitLocked: boolean;
}

export interface OptionRange {
  field: string;
  min: number;
  max: number;
  step: number;
}

export interface IndicatorOption {
  key: string;
  group: 'CHIP' | 'SCORE' | 'PRICE' | 'TECHNICAL' | string;
  label: string;
  unit: string | null;
  description: string;
  min: number | null;
  max: number | null;
  step: number;
}

export interface MyStrategyOptions {
  defaults: { principal: number; strategy: StrategyInput };
  ranges: OptionRange[];
  indicators: IndicatorOption[];
  maxConditions: number;
  operators: string[];
}

export type TrialStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'INTERRUPTED' | 'FAILED';

export type ExitReason = 'TAKE_PROFIT' | 'STOP_LOSS' | 'MAX_HOLDING' | 'SCORE_WEAK' | 'CONDITION_FAILED' | 'DELISTED';

export interface TrialReminder {
  code: string;
  message: string;
}

export interface TrialResult {
  from: string;
  to: string;
  finalValue: number;
  returnPct: number;
  closedTrades: number;
  openTrades: number;
  successRate: number | null;
  avgNetReturnPct: number | null;
  maxDrawdownPct: number;
  maxDrawdownAmount: number;
  exitCounts: Partial<Record<ExitReason, number>>;
  skipped: { noTrade: number; limitLocked: number; noCash: number };
  benchmark: { name: string; finalValue: number; returnPct: number; maxDrawdownPct: number };
  daily: { date: string; value: number; benchmarkValue: number }[];
  conclusion: string;
  reminders: TrialReminder[];
  notes: string[];
  settings: { trialDays: number; costPct: number };
  disclaimer: string;
}

export interface Trial {
  id: string;
  status: TrialStatus;
  queueAhead: number | null;
  dataDate: string;
  principal: number;
  strategy: StrategyInput;
  result: TrialResult | null;
  message: string | null;
}

export type TradeStatus = 'CLOSED' | 'OPEN' | 'NO_TRADE' | 'LIMIT_LOCKED' | 'NO_CASH';

export interface TrialTrade {
  dataDate: string;
  direction: 'LONG' | 'SHORT';
  rank: number;
  code: string;
  name: string;
  shortScore: number | null;
  midScore: number | null;
  status: TradeStatus;
  entryDate: string | null;
  entryPrice: number | null;
  shares: number | null;
  amount: number | null;
  targetPrice: number | null;
  stopPrice: number | null;
  exitDate: string | null;
  exitPrice: number | null;
  exitReason: ExitReason | null;
  adjustmentFactor: number | null;
  holdingDays: number | null;
  netReturnPct: number | null;
  profit: number | null;
}

export interface TrialTradePage {
  items: TrialTrade[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

/** 存在瀏覽器的一筆策略 */
export interface SavedStrategy {
  id: string;
  name: string;
  sourceTemplateId: string | null;
  principal: number;
  strategy: StrategyInput;
  createdAt: string;
  updatedAt: string;
}

export type HomeView = 'PICKS' | 'TRIAL' | 'RANKING';

export interface MyStrategiesStore {
  schemaVersion: number;
  homeStrategyId: string | null;
  homeView: HomeView;
  items: SavedStrategy[];
}

// ---------- 總覽（007-3）：picks、templates ----------

export interface PickConditionValue {
  indicatorKey: string;
  value: number | null;
}

export interface Pick {
  rank: number;
  code: string;
  name: string;
  market: 'TW';
  exchange: 'TWSE' | 'TPEX';
  direction: 'LONG' | 'SHORT';
  close: number;
  shortScore: number;
  midScore: number;
  technicalScore: number;
  chipScore: number;
  conditionValues: PickConditionValue[];
}

export interface Picks {
  dataDate: string;
  eligibleCount: number;
  long: Pick[];
  short: Pick[];
  notes: string[];
  disclaimer: string;
}

export interface Template {
  id: string;
  name: string;
  tagline: string;
  horizon: 'SHORT' | 'MID';
  strategy: StrategyInput;
  validation: { from: string; to: string; summary: string };
  /** 還沒算好時是空陣列 */
  results: { principal: number; result: TrialResult }[];
}

export interface TemplateList {
  dataDate: string | null;
  principals: number[];
  templates: Template[];
  benchmark: { name: string; returnPct: number; daily: { date: string; returnPct: number }[] } | null;
  disclaimer: string;
}
