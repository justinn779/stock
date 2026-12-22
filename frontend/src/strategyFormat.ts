import type { ActivationSource, ScreenerStats, StrategyParams, TuningCheckCode, TuningDecision } from './types';

export const DECISION_LABEL: Record<TuningDecision, string> = {
  ADOPTED: '已換上新版本',
  KEPT_NO_BETTER_CANDIDATE: '沒有更好的候選，維持現行版本',
  KEPT_CHECK_FAILED: '候選沒有通過驗證，維持現行版本',
  KEPT_AUTO_UPDATE_OFF: '候選通過驗證，但自動更換已關閉，維持現行版本',
  KEPT_CHANGED_DURING_RUN: '執行途中設定有變更，這次不更換',
  INSUFFICIENT_DATA: '歷史資料不足，這次沒有調整',
};

export const SOURCE_LABEL: Record<ActivationSource, string> = {
  INITIAL: '初始版本',
  AUTO_ADOPT: '自動更換',
  AUTO_ROLLBACK: '自動退回',
  MANUAL: '手動選擇',
};

export const PARAM_LABEL: Record<keyof StrategyParams, string> = {
  rsiWeight: 'RSI 權重',
  macdWeight: 'MACD 權重',
  ma5Weight: 'MA5 權重',
  technicalWeight: '技術面權重',
  chipWeight: '籌碼面權重',
  entryThreshold: '入選最低分數',
};

export const PARAM_KEYS = Object.keys(PARAM_LABEL) as (keyof StrategyParams)[];

export const CHECK_LABEL: Record<TuningCheckCode, { text: string; reference: string; unit: 'pct' | 'count' }> = {
  NET_RETURN: { text: '驗證期扣除成本後平均報酬高於現行版本', reference: '現行版本', unit: 'pct' },
  BEATS_CONTROL: { text: '驗證期成功率高於對照組', reference: '對照組', unit: 'pct' },
  DRAWDOWN: { text: '最大回撤沒有比現行版本差', reference: '現行版本', unit: 'pct' },
  MIN_TRADES: { text: '驗證筆數達最低門檻', reference: '最低筆數', unit: 'count' },
};

/** 「2026-12-14T22:15:03+08:00」→「2026-12-14 22:15」。API 一律是台北時間。 */
export function formatDateTime(value: string | null): string {
  return value ? value.slice(0, 16).replace('T', ' ') : '—';
}

export function hasLiveResults(stats: ScreenerStats): boolean {
  return stats.success + stats.failed + stats.missed + stats.undetermined + stats.pending > 0;
}
