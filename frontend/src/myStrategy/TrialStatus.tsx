import { useCountdown } from './useCountdown';
import type { TrialPhase } from './useTrial';

interface Props {
  phase: TrialPhase;
  cooldownUntil: number | null;
  onRetry: () => void;
}

export function TrialStatus({ phase, cooldownUntil, onRetry }: Props) {
  const left = useCountdown(cooldownUntil);
  switch (phase.kind) {
    case 'running':
      return (
        <div className="ms-status" role="status" aria-live="polite">
          <span className="ms-spinner" aria-hidden="true" />
          <div>
            <p>試算中…{phase.queueAhead !== null && phase.queueAhead > 0 ? `前面還有 ${phase.queueAhead} 個` : ''}</p>
            {phase.slow && <p className="ms-hint">第一次試算需要載入一年資料，請稍等。</p>}
          </div>
        </div>
      );
    case 'busy-screener':
      return (
        <div className="ms-status ms-status-warn" role="status">
          <p>正在產生今天的每日選股，完成後再試。</p>
          <button type="button" className="ms-secondary" onClick={onRetry}>
            重試
          </button>
        </div>
      );
    case 'rate-limited':
      return (
        <div className="ms-status ms-status-warn" role="status">
          <p>{phase.message}</p>
          {left > 0 && <p className="ms-hint">請等 {left} 秒後再按「試算」。</p>}
        </div>
      );
    case 'data-not-ready':
      return (
        <div className="ms-status ms-status-warn" role="status">
          <p>資料準備中，請稍後再試。</p>
          <button type="button" className="ms-secondary" onClick={onRetry}>
            重試
          </button>
        </div>
      );
    case 'failed':
      return (
        <div className="ms-status ms-status-error" role="alert">
          <p>{phase.message}</p>
          <button type="button" className="ms-secondary" onClick={onRetry}>
            重試
          </button>
        </div>
      );
    default:
      return null;
  }
}
