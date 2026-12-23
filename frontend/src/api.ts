import type {
  BacktestResult,
  ChipMetric,
  FundamentalMetric,
  IndicatorCatalogEntry,
  MacroIndicator,
  PredictionPage,
  PriceHistoryBar,
  QuotePoint,
  QuoteSummary,
  Recommendation,
  ScreenerDirection,
  ScreenerPerformance,
  SignalList,
  SmartOrderCondition,
  SmartOrderRule,
  SmartOrderTriggerLog,
  StandardScore,
  StrategyOverview,
  TelegramStatus,
  TrackedSymbol,
  TuningRun,
  UsChipMetric,
  UsFundamentalMetric,
  UsMacroIndicator,
} from './types';
import type { MyStrategyOptions, StrategyInput, Trial, TrialTradePage, Picks, TemplateList } from './myStrategy/types';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';
// 後端某些抓取資料的 /run 端點會依序呼叫多個外部來源，正常情況下可能要數十秒；
// 但曾經發生過後端某個外部來源沒設逾時、整個請求卡住不回應，前端的 fetch 又沒有逾時，
// 導致畫面的「重新整理」轉圈圈轉到天荒地老。這裡統一加上一個寬鬆但有界的逾時，避免再次發生。
const REQUEST_TIMEOUT_MS = 120_000;

async function fetchWithTimeout(input: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(input, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new Error(`請求逾時（超過 ${REQUEST_TIMEOUT_MS / 1000} 秒無回應）：${input}`);
    }
    throw e;
  }
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetchWithTimeout(`${BASE_URL}${path}`);
  if (!res.ok) {
    throw new Error(`${path} 失敗：HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function fetchQuotes(): Promise<QuoteSummary[]> {
  return getJson('/api/quotes');
}

export function fetchQuoteHistory(symbol: string): Promise<QuotePoint[]> {
  return getJson(`/api/quotes/${symbol}/history`);
}

export function fetchRecommendations(): Promise<Recommendation[]> {
  return getJson('/api/recommendations');
}

export function runIngestion(): Promise<unknown> {
  return getJson('/api/ingestion/run');
}

export function runSignals(): Promise<Recommendation[]> {
  return getJson('/api/signals/run');
}

export function fetchSymbols(): Promise<TrackedSymbol[]> {
  return getJson('/api/symbols');
}

export async function addSymbol(entry: {
  code: string;
  market: 'TW' | 'US';
  nameZh?: string | null;
  nameEn?: string | null;
}): Promise<TrackedSymbol> {
  const res = await fetchWithTimeout(`${BASE_URL}/api/symbols`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
  });
  if (!res.ok) {
    throw new Error(res.status === 409 ? `${entry.code} 已經在追蹤清單中` : `新增失敗：HTTP ${res.status}`);
  }
  return res.json() as Promise<TrackedSymbol>;
}

export async function removeSymbol(market: 'TW' | 'US', code: string): Promise<void> {
  const res = await fetchWithTimeout(`${BASE_URL}/api/symbols/${market}/${encodeURIComponent(code)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`移除失敗：HTTP ${res.status}`);
  }
}

export function fetchChipHistory(code: string): Promise<ChipMetric[]> {
  return getJson(`/api/chip/${encodeURIComponent(code)}/history`);
}

export function runChipIngestion(): Promise<ChipMetric[]> {
  return getJson('/api/chip/run');
}

export function fetchFundamentalHistory(code: string): Promise<FundamentalMetric[]> {
  return getJson(`/api/fundamental/${encodeURIComponent(code)}/history`);
}

export function runFundamentalIngestion(): Promise<FundamentalMetric[]> {
  return getJson('/api/fundamental/run');
}

export function fetchMacroHistory(): Promise<MacroIndicator[]> {
  return getJson('/api/macro/history');
}

export function runMacroIngestion(): Promise<MacroIndicator[]> {
  return getJson('/api/macro/run');
}

export function fetchPriceHistory(code: string): Promise<PriceHistoryBar[]> {
  return getJson(`/api/price/${encodeURIComponent(code)}/history`);
}

export function runPriceIngestion(): Promise<PriceHistoryBar[]> {
  return getJson('/api/price/run');
}

export function fetchBacktest(code: string): Promise<BacktestResult> {
  return getJson(`/api/backtest/${encodeURIComponent(code)}`);
}

export function runUsPriceIngestion(): Promise<PriceHistoryBar[]> {
  return getJson('/api/price/us/run');
}

export function fetchUsMacroHistory(): Promise<UsMacroIndicator[]> {
  return getJson('/api/macro/us/history');
}

export function runUsMacroIngestion(): Promise<UsMacroIndicator[]> {
  return getJson('/api/macro/us/run');
}

export function fetchUsFundamentalHistory(code: string): Promise<UsFundamentalMetric[]> {
  return getJson(`/api/us-fundamental/${encodeURIComponent(code)}/history`);
}

export function runUsFundamentalIngestion(): Promise<UsFundamentalMetric[]> {
  return getJson('/api/us-fundamental/run');
}

export function fetchUsChipHistory(code: string): Promise<UsChipMetric[]> {
  return getJson(`/api/us-chip/${encodeURIComponent(code)}/history`);
}

export function runUsChipIngestion(): Promise<UsChipMetric[]> {
  return getJson('/api/us-chip/run');
}

export function fetchStandardScore(code: string, market: 'TW' | 'US'): Promise<StandardScore> {
  return getJson(`/api/scoring/${encodeURIComponent(code)}?market=${market}`);
}

export function fetchIndicatorCatalog(): Promise<IndicatorCatalogEntry[]> {
  return getJson('/api/smart-order/catalog');
}

export function fetchSmartOrderRules(): Promise<SmartOrderRule[]> {
  return getJson('/api/smart-order/rules');
}

export interface SaveSmartOrderRuleInput {
  name: string;
  scope: 'STOCK' | 'MARKET';
  market: 'TW' | 'US';
  code?: string | null;
  active: boolean;
  eodConditions: SmartOrderCondition[];
  intradayConditions: SmartOrderCondition[];
  conditionLogic: 'AND' | 'OR';
  maxNotificationsPerDay: number;
}

export async function createSmartOrderRule(input: SaveSmartOrderRuleInput): Promise<SmartOrderRule> {
  const res = await fetchWithTimeout(`${BASE_URL}/api/smart-order/rules`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`新增規則失敗：HTTP ${res.status}`);
  }
  return res.json() as Promise<SmartOrderRule>;
}

export async function updateSmartOrderRule(id: number, input: SaveSmartOrderRuleInput): Promise<SmartOrderRule> {
  const res = await fetchWithTimeout(`${BASE_URL}/api/smart-order/rules/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    throw new Error(`更新規則失敗：HTTP ${res.status}`);
  }
  return res.json() as Promise<SmartOrderRule>;
}

export async function deleteSmartOrderRule(id: number): Promise<void> {
  const res = await fetchWithTimeout(`${BASE_URL}/api/smart-order/rules/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    throw new Error(`刪除規則失敗：HTTP ${res.status}`);
  }
}

export function fetchSmartOrderTriggers(ruleId?: number): Promise<SmartOrderTriggerLog[]> {
  return getJson(ruleId ? `/api/smart-order/triggers?ruleId=${ruleId}` : '/api/smart-order/triggers');
}

export function fetchTelegramStatus(): Promise<TelegramStatus> {
  return getJson('/api/smart-order/telegram/status');
}

export interface ScreenerFilter {
  direction?: ScreenerDirection;
  strategyVersion?: string;
}

function screenerQuery(params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value));
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

export function fetchScreenerSignals(): Promise<SignalList> {
  return getJson('/api/screener/signals');
}

export function fetchScreenerPredictions(filter: ScreenerFilter, page: number, size: number): Promise<PredictionPage> {
  return getJson(`/api/screener/predictions${screenerQuery({ ...filter, page, size })}`);
}

export function fetchScreenerPerformance(filter: ScreenerFilter): Promise<ScreenerPerformance> {
  return getJson(`/api/screener/performance${screenerQuery({ ...filter })}`);
}

// ---------- 策略（api.md v2） ----------

/** 帶 HTTP 狀態碼的錯誤；訊息只含路徑與狀態，絕不放憑證或回應內容。 */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function fetchStrategy(): Promise<StrategyOverview> {
  return getJson('/api/strategy');
}

export function fetchTuningRuns(limit = 12): Promise<TuningRun[]> {
  return getJson(`/api/strategy/tuning-runs?limit=${limit}`);
}

async function postWithAdminCredential<T>(path: string, body: unknown, credential: string): Promise<T> {
  const res = await fetchWithTimeout(`${BASE_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${credential}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new ApiError(res.status, `${path} 失敗：HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function setActiveStrategy(version: string, credential: string): Promise<StrategyOverview> {
  return postWithAdminCredential('/api/strategy/active', { version }, credential);
}

export function setStrategyAutoUpdate(enabled: boolean, credential: string): Promise<StrategyOverview> {
  return postWithAdminCredential('/api/strategy/auto-update', { enabled }, credential);
}

// ---------- 我的策略（api.md v3） ----------


/** 我的策略端點的錯誤：除了狀態碼，還帶後端的 code／field／message（可直接顯示）與 Retry-After。 */
export class MyStrategyApiError extends ApiError {
  readonly code: string | null;
  readonly field: string | null;
  /** 後端 message，是給使用者看的（不含憑證或內部資訊）。 */
  readonly detail: string | null;
  readonly retryAfterSec: number | null;

  constructor(
    status: number,
    path: string,
    body: { code?: string | null; field?: string | null; message?: string | null } | null,
    retryAfterSec: number | null,
  ) {
    super(status, `${path} 失敗：HTTP ${status}`);
    this.code = body?.code ?? null;
    this.field = body?.field ?? null;
    this.detail = body?.message ?? null;
    this.retryAfterSec = retryAfterSec;
  }
}

async function myStrategyRequest<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetchWithTimeout(`${BASE_URL}/api/my-strategy${path}`, init);
  if (!res.ok) {
    let body: { code?: string; field?: string | null; message?: string } | null = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    const retry = Number(res.headers.get('Retry-After'));
    throw new MyStrategyApiError(res.status, `/api/my-strategy${path}`, body, Number.isFinite(retry) && retry > 0 ? retry : null);
  }
  return { status: res.status, data: (await res.json()) as T };
}

export async function fetchMyStrategyOptions(): Promise<MyStrategyOptions> {
  return (await myStrategyRequest<MyStrategyOptions>('/options')).data;
}

/** 200 已有結果；202 排隊或計算中。兩者都回 Trial，看 status。 */
export async function submitTrial(principal: number, strategy: StrategyInput): Promise<Trial> {
  return (
    await myStrategyRequest<Trial>('/trials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ principal, strategy }),
    })
  ).data;
}

export async function fetchTrial(id: string): Promise<Trial> {
  return (await myStrategyRequest<Trial>(`/trials/${encodeURIComponent(id)}`)).data;
}

export async function fetchTrialTrades(id: string, page = 0, size = 50): Promise<TrialTradePage> {
  return (await myStrategyRequest<TrialTradePage>(`/trials/${encodeURIComponent(id)}/trades?page=${page}&size=${size}`)).data;
}

export async function fetchPicks(strategy: StrategyInput): Promise<Picks> {
  return (
    await myStrategyRequest<Picks>('/picks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy }),
    })
  ).data;
}

export async function fetchTemplates(): Promise<TemplateList> {
  return (await myStrategyRequest<TemplateList>('/templates')).data;
}
