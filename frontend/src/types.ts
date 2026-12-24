export type QuoteStatus = 'OK' | 'STALE' | 'MISMATCH' | 'CLOSED' | 'NO_DATA';

export type QuoteSource = 'FUGLE' | 'TWSE_MIS' | 'YAHOO' | 'ALPACA' | 'DAILY_CLOSE';

export interface QuoteSummary {
  symbol: string;
  market: 'TW' | 'US';
  nameZh: string | null;
  nameEn: string | null;
  price: number | null;
  change: number | null;
  changePct: number | null;
  referencePrice: number | null;
  referenceType: 'EXCHANGE' | 'PREVIOUS_CLOSE' | null;
  tradeDate: string | null;
  ts: string | null;
  fetchedAt: string | null;
  source: QuoteSource | null;
  checkSource: QuoteSource | null;
  deviationPct: number | null;
  status: QuoteStatus;
}

export interface QuotePoint {
  ts: string;
  price: number;
}

export interface SignalLayer {
  strategy: string;
  signalType: string;
  score: number;
  rationale: string;
}

export interface RationaleDetail {
  combinedScore: number;
  layers: SignalLayer[];
}

export interface Recommendation {
  id: number;
  symbol: string;
  action: 'BUY' | 'SELL' | 'HOLD';
  confidence: number;
  rationaleJson: string;
  ts: string;
}

export interface TrackedSymbol {
  code: string;
  market: 'TW' | 'US';
  nameZh: string | null;
  nameEn: string | null;
}

/** 看一檔不在自選股的股票時，個股頁需要的最少資料 */
export interface ViewExtra {
  market: 'TW' | 'US';
  nameZh?: string;
}

export interface SymbolRef {
  code: string;
  nameZh: string;
  nameEn?: string;
}

export interface ChipMetric {
  code: string;
  tradeDate: string;
  foreignNetShares: number | null;
  trustNetShares: number | null;
  dealerNetShares: number | null;
  institutionalNetShares: number | null;
  marginBalance: number | null;
  marginBalanceChange: number | null;
  shortBalance: number | null;
  shortBalanceChange: number | null;
}

export interface MacroIndicator {
  yearMonth: string;
  leadingIndex: number | null;
  coincidentIndex: number | null;
  laggingIndex: number | null;
  signalScore: number | null;
  signalLight: string | null;
}

export interface PriceHistoryBar {
  code: string;
  tradeDate: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  volume: number | null;
  ma5: number | null;
  ma10: number | null;
  ma20: number | null;
  rsi14: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  bbUpper: number | null;
  bbMiddle: number | null;
  bbLower: number | null;
}

export interface BacktestTrade {
  entryDate: string;
  entryPrice: number;
  exitDate: string;
  exitPrice: number;
  returnPct: number;
}

export interface BacktestResult {
  code: string;
  strategyName: string;
  barCount: number;
  totalReturnPct: number;
  buyHoldReturnPct: number;
  winRatePct: number;
  maxDrawdownPct: number;
  tradeCount: number;
  trades: BacktestTrade[];
}

export interface FundamentalMetric {
  code: string;
  asOfDate: string;
  peRatio: number | null;
  dividendYield: number | null;
  pbRatio: number | null;
  revenueYearMonth: string | null;
  monthlyRevenue: number | null;
  revenueMomPct: number | null;
  revenueYoyPct: number | null;
}

export interface UsMacroIndicator {
  yearMonth: string;
  leadingIndex: number | null;
  coincidentIndex: number | null;
  unemploymentRate: number | null;
}

export interface UsFundamentalMetric {
  code: string;
  asOfDate: string;
  peRatio: number | null;
  epsTtm: number | null;
  revenuePeriod: string | null;
  quarterlyRevenue: number | null;
  revenueQoqPct: number | null;
  revenueYoyPct: number | null;
}

export interface UsChipMetric {
  code: string;
  asOfDate: string;
  windowDays: number;
  insiderBuyShares: number | null;
  insiderSellShares: number | null;
  insiderNetShares: number | null;
  insiderBuyCount: number | null;
  insiderSellCount: number | null;
}

export interface DimensionScore {
  dimension: 'TECHNICAL' | 'CHIP' | 'FUNDAMENTAL' | 'MACRO';
  score: number;
  rationale: string;
}

export interface HorizonScore {
  horizon: 'SHORT' | 'MID' | 'LONG';
  score: number;
  action: 'BUY' | 'SELL' | 'HOLD';
  dimensions: DimensionScore[];
  weights: Record<string, number>;
}

export interface StandardScore {
  code: string;
  market: string;
  horizons: HorizonScore[];
}

export interface SmartOrderCondition {
  indicatorKey: string;
  operator: 'GTE' | 'LTE' | 'GT' | 'LT' | 'EQ';
  value: string;
}

export interface IndicatorCatalogEntry {
  key: string;
  label: string;
  timing: 'EOD' | 'INTRADAY';
  scope: 'STOCK' | 'MARKET';
  valueType: 'NUMBER' | 'STRING';
}

export interface SmartOrderLastCheck {
  checkedAt: string;
  stage: 'EOD' | 'INTRADAY';
  result: 'MET' | 'NOT_MET' | 'SKIPPED';
  price: number | null;
  quoteTs: string | null;
  skipReason: string | null;
}

export interface SmartOrderRule {
  id: number;
  name: string;
  scope: 'STOCK' | 'MARKET';
  market: 'TW' | 'US' | null;
  code: string | null;
  active: boolean;
  eodConditions: SmartOrderCondition[];
  intradayConditions: SmartOrderCondition[];
  conditionLogic: 'AND' | 'OR';
  maxNotificationsPerDay: number;
  notifiedCountToday: number;
  lastTriggerDate: string | null;
  armedDate: string | null;
  /** v5 新增；舊版後端沒有這兩個欄位 */
  armedToday?: boolean;
  lastCheck?: SmartOrderLastCheck | null;
  createdAt: string;
  updatedAt: string;
}

export interface SmartOrderTriggerLog {
  id: number;
  ruleId: number;
  triggeredAt: string;
  stage: 'EOD' | 'INTRADAY';
  matchedConditions: SmartOrderCondition[];
  notifyStatus: 'SENT' | 'FAILED' | 'SKIPPED';
  errorMessage: string | null;
  /** v6 新增：觸發當時的規則快照；舊紀錄與舊版後端沒有或是 null */
  ruleName?: string | null;
  ruleScope?: 'STOCK' | 'MARKET' | null;
  ruleMarket?: 'TW' | 'US' | null;
  ruleCode?: string | null;
}

export interface TelegramStatus {
  botConfigured: boolean;
  bound: boolean;
  boundCount: number;
}

// ---------- 每日訊號篩選（api.md v1 Screener） ----------

export type ScreenerDirection = 'LONG' | 'SHORT';

export type ScreenerRunStatus = 'RUNNING' | 'COMPLETED' | 'NON_TRADING_DAY' | 'WAITING_SOURCE' | 'EXPIRED' | 'FAILED';

export interface ScreenerSignal {
  rank: number;
  code: string;
  name: string;
  market: 'TW';
  exchange: 'TWSE' | 'TPEX';
  direction: ScreenerDirection;
  close: number;
  shortScore: number;
  midScore: number;
  dimensions: DimensionScore[];
  expectedMovePct: number;
}

export interface SignalList {
  dataDate: string | null;
  completedAt: string | null;
  strategyVersion: string | null;
  scannedCount: number;
  scannedByMarket: { TWSE: number; TPEX: number };
  eligibleCount: number;
  long: ScreenerSignal[];
  short: ScreenerSignal[];
  lastRun: { status: ScreenerRunStatus; dataDate: string; finishedAt: string | null } | null;
  disclaimer: string;
}

export type PredictionStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'MISSED' | 'UNDETERMINED';

export type UndeterminedReason = 'NO_TRADE' | 'MINUTE_DATA_MISSING' | 'MINUTE_DATA_MISMATCH';

export interface Prediction {
  dataDate: string;
  direction: ScreenerDirection;
  rank: number;
  code: string;
  name: string;
  exchange: 'TWSE' | 'TPEX';
  strategyVersion: string;
  signalClose: number;
  expectedMovePct: number;
  status: PredictionStatus;
  undeterminedReason: UndeterminedReason | null;
  outcomeDate: string | null;
  open: number | null;
  targetPrice: number | null;
  stopPrice: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  targetHitAt: string | null;
  stopHitAt: string | null;
  openToClosePct: number | null;
}

export interface PredictionPage {
  items: Prediction[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export interface ScreenerStats {
  success: number;
  failed: number;
  missed: number;
  undetermined: number;
  pending: number;
  successRate: number | null;
  avgDirectionalChangePct: number | null;
  dailyHitRate: number | null;
  controlHitRate: number | null;
  dailyHitSample: number;
  controlSample: number;
}

export interface ScreenerPerformance {
  summary: ScreenerStats;
  daily: {
    dataDate: string;
    outcomeDate: string | null;
    direction: ScreenerDirection;
    strategyVersion: string;
    stats: ScreenerStats;
  }[];
  strategyVersions: string[];
  disclaimer: string;
}

// ---------- 策略版本與每週調整（api.md v2 Strategy） ----------

export interface StrategyParams {
  rsiWeight: number;
  macdWeight: number;
  ma5Weight: number;
  technicalWeight: number;
  chipWeight: number;
  entryThreshold: number;
}

export type ActivationSource = 'INITIAL' | 'AUTO_ADOPT' | 'AUTO_ROLLBACK' | 'MANUAL';

export interface StrategyActivation {
  activatedAt: string;
  deactivatedAt: string | null;
  source: ActivationSource;
  previousVersion: string | null;
}

export interface BacktestStats {
  from: string;
  to: string;
  lastOutcomeDate: string;
  signalDays: number;
  trades: number;
  success: number;
  failed: number;
  missed: number;
  excluded: number;
  successRate: number | null;
  avgNetReturnPct: number | null;
  maxDrawdownPct: number;
  controlSuccessRate: number | null;
  controlAvgNetReturnPct: number | null;
  controlSample: number;
}

export interface StrategyBacktest {
  runId: number;
  dataDate: string;
  full: BacktestStats;
  validation: BacktestStats;
  notes: string[];
}

export interface StrategyVersion {
  version: string;
  basedOn: string | null;
  changeSummary: string | null;
  params: StrategyParams;
  activations: StrategyActivation[];
  backtest: StrategyBacktest | null;
  live: ScreenerStats;
}

export interface StrategyOverview {
  activeVersion: string;
  autoUpdateEnabled: boolean;
  versions: StrategyVersion[];
  disclaimer: string;
}

export type TuningDecision =
  | 'ADOPTED'
  | 'KEPT_NO_BETTER_CANDIDATE'
  | 'KEPT_CHECK_FAILED'
  | 'KEPT_AUTO_UPDATE_OFF'
  | 'KEPT_CHANGED_DURING_RUN'
  | 'INSUFFICIENT_DATA';

export type TuningCheckCode = 'NET_RETURN' | 'BEATS_CONTROL' | 'DRAWDOWN' | 'MIN_TRADES';

export interface TuningEvaluation {
  version: string | null;
  params: StrategyParams;
  changeSummary: string | null;
  tuning: BacktestStats;
  validation: BacktestStats | null;
  full: BacktestStats | null;
}

export interface TuningRun {
  id: number;
  dataDate: string | null;
  status: 'RUNNING' | 'COMPLETED' | 'INTERRUPTED' | 'FAILED';
  step: string;
  decision: TuningDecision | null;
  adoptedVersion: string | null;
  candidatesTested: number;
  current: TuningEvaluation | null;
  candidate: TuningEvaluation | null;
  checks: { code: TuningCheckCode; passed: boolean; candidateValue: number | null; referenceValue: number | null }[];
  settings: {
    backtestDays: number;
    validationDays: number;
    minTuningTrades: number;
    minValidationTrades: number;
    costPct: number;
  };
  notes: string[];
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}
