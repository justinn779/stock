import type { PredictionStatus, ScreenerDirection, UndeterminedReason } from './types';

export const DIRECTION_LABEL: Record<ScreenerDirection, string> = { LONG: '偏多', SHORT: '偏空' };

export const EXCHANGE_LABEL: Record<'TWSE' | 'TPEX', string> = { TWSE: '上市', TPEX: '上櫃' };

/** 文字前的符號讓「成功／失敗」不只靠顏色區分。 */
export const STATUS_LABEL: Record<PredictionStatus, string> = {
  PENDING: '… 等待結果',
  SUCCESS: '✓ 成功',
  FAILED: '✕ 失敗',
  MISSED: '－ 未達',
  UNDETERMINED: '？ 無法判定',
};

export const REASON_LABEL: Record<UndeterminedReason, string> = {
  NO_TRADE: '停牌或整天沒有成交',
  MINUTE_DATA_MISSING: '缺分鐘資料',
  MINUTE_DATA_MISMATCH: '分鐘資料和交易所日線矛盾',
};

const DASH = '—';

export function formatPrice(value: number | null): string {
  return value === null ? DASH : value.toLocaleString('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatPct(value: number | null): string {
  return value === null ? DASH : `${value.toFixed(2)}%`;
}

export function formatSignedPct(value: number | null): string {
  return value === null ? DASH : `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
}

/** 目標幅度：API 的 expectedMovePct 永遠是正數，正負號只在顯示時依方向加上。 */
export function formatTargetPct(value: number | null, direction: ScreenerDirection): string {
  return value === null ? DASH : `${direction === 'SHORT' ? '-' : '+'}${Math.abs(value).toFixed(2)}%`;
}

export function formatScore(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
}

/** 台北時間的今天（YYYY-MM-DD），和 API 的日期格式一致。 */
export function taipeiToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function isStale(dataDate: string, today = taipeiToday()): boolean {
  return (Date.parse(today) - Date.parse(dataDate)) / 86_400_000 > 4;
}
