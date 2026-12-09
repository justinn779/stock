export interface SectionStatus {
  updatedAt: Date | null;
  failing: boolean;
}

/** 自動更新失敗時，在卡片右上角標示「上次成功時間＋重試中」，絕不清空已經顯示的資料。 */
export function FreshnessNote({ status }: { status: SectionStatus | undefined }) {
  if (!status || !status.failing || !status.updatedAt) {
    return null;
  }
  const time = status.updatedAt.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
  return <span className="freshness-note">資料時間 {time}（更新失敗，重試中）</span>;
}
