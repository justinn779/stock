import type { QuoteSummary, Recommendation } from './types';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080';

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`);
  if (!res.ok) {
    throw new Error(`${path} 失敗：HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function fetchQuotes(): Promise<QuoteSummary[]> {
  return getJson('/api/quotes');
}

export function fetchQuoteHistory(symbol: string): Promise<QuoteSummary[]> {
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
