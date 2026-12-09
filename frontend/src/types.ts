export interface QuoteSummary {
  symbol: string;
  market: 'TW' | 'US';
  nameZh: string | null;
  nameEn: string | null;
  price: number;
  confidence: number;
  sourceCount: number;
  maxDeviationPct: number;
  ts: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface SmartOrderTriggerLog {
  id: number;
  ruleId: number;
  triggeredAt: string;
  stage: 'EOD' | 'INTRADAY';
  matchedConditions: SmartOrderCondition[];
  notifyStatus: 'SENT' | 'FAILED';
  errorMessage: string | null;
}

export interface TelegramStatus {
  botConfigured: boolean;
  bound: boolean;
  boundCount: number;
}
