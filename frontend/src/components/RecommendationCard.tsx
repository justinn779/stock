import type { Recommendation, RationaleDetail } from '../types';

interface Props {
  recommendation: Recommendation | null;
}

const ACTION_LABEL: Record<string, string> = {
  BUY: '買進',
  SELL: '賣出',
  HOLD: '觀望',
};

const SIGNAL_LABEL: Record<string, string> = {
  BUY: '偏多',
  SELL: '偏空',
  HOLD: '持平',
  OK: '正常',
  WARNING: '異常',
  UNKNOWN: '未知',
};

export function RecommendationCard({ recommendation }: Props) {
  if (!recommendation) {
    return (
      <div className="panel">
        <h2>投資建議</h2>
        <p className="empty">選擇一個標的查看三層訊號分析</p>
      </div>
    );
  }

  let detail: RationaleDetail | null = null;
  try {
    detail = JSON.parse(recommendation.rationaleJson) as RationaleDetail;
  } catch {
    detail = null;
  }

  return (
    <div className="panel">
      <h2>投資建議：{recommendation.symbol}</h2>
      <div className={`action-badge action-${recommendation.action}`}>
        {ACTION_LABEL[recommendation.action] ?? recommendation.action}
      </div>
      <p>信心分數：{(recommendation.confidence * 100).toFixed(1)}%</p>
      {detail && (
        <table className="layer-table">
          <thead>
            <tr>
              <th>策略層</th>
              <th>判斷</th>
              <th>分數</th>
              <th>說明</th>
            </tr>
          </thead>
          <tbody>
            {detail.layers.map((layer) => (
              <tr key={layer.strategy}>
                <td>{layer.strategy}</td>
                <td>{SIGNAL_LABEL[layer.signalType] ?? layer.signalType}</td>
                <td>{layer.score.toFixed(2)}</td>
                <td>{layer.rationale}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="timestamp">更新時間：{new Date(recommendation.ts).toLocaleString('zh-TW')}</p>
    </div>
  );
}
