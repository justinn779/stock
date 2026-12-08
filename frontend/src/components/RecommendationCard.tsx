import { useState } from 'react';
import type { QuoteSummary, Recommendation, RationaleDetail } from '../types';
import { ArrowDownIcon, ArrowUpIcon, BarsIcon, ChevronIcon, GapIcon, LinkIcon, MinusIcon, ShuffleIcon, TrendIcon } from './Icons';

interface Props {
  recommendation: Recommendation | null;
  quote: QuoteSummary | null;
}

const ACTION_ICON: Record<string, { Icon: typeof ArrowUpIcon; cls: string }> = {
  BUY: { Icon: ArrowUpIcon, cls: 'action-BUY' },
  SELL: { Icon: ArrowDownIcon, cls: 'action-SELL' },
  HOLD: { Icon: MinusIcon, cls: 'action-HOLD' },
};

const SIGNAL_CLASS: Record<string, string> = {
  BUY: 'signal-pos',
  SELL: 'signal-neg',
  HOLD: 'signal-neutral',
  OK: 'signal-pos',
  WARNING: 'signal-neg',
  UNKNOWN: 'signal-neutral',
};

const LAYER_ICON: Record<string, typeof TrendIcon> = {
  TECHNICAL_INDICATOR: TrendIcon,
  QUANT_SCORING: BarsIcon,
  CROSS_SOURCE_ANOMALY: ShuffleIcon,
};

export function RecommendationCard({ recommendation, quote }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!recommendation) {
    return (
      <div className="panel">
        <h2>投資建議</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  let detail: RationaleDetail | null = null;
  try {
    detail = JSON.parse(recommendation.rationaleJson) as RationaleDetail;
  } catch {
    detail = null;
  }

  const action = ACTION_ICON[recommendation.action] ?? ACTION_ICON.HOLD;

  return (
    <div className="panel">
      <h2>{recommendation.symbol}</h2>

      <div className="reco-top">
        <div className={`action-badge ${action.cls}`}>
          <action.Icon size={22} />
        </div>
        <div className="confidence-ring" title={`信心分數 ${(recommendation.confidence * 100).toFixed(0)}%`}>
          {(recommendation.confidence * 100).toFixed(0)}%
        </div>
        {quote && (
          <div className="chip-row">
            <span className="chip" title="資料來源數">
              <LinkIcon size={12} /> {quote.sourceCount}
            </span>
            <span className="chip" title="來源間最大價差">
              <GapIcon size={12} /> {quote.maxDeviationPct.toFixed(1)}%
            </span>
          </div>
        )}
      </div>

      {detail && (
        <div className="layer-list">
          {detail.layers.map((layer) => {
            const Icon = LAYER_ICON[layer.strategy] ?? TrendIcon;
            const isOpen = expanded === layer.strategy;
            return (
              <div className={`layer-row ${isOpen ? 'open' : ''}`} key={layer.strategy}>
                <button
                  type="button"
                  className="layer-row-head"
                  onClick={() => setExpanded(isOpen ? null : layer.strategy)}
                >
                  <Icon size={14} />
                  <span className={`signal-dot ${SIGNAL_CLASS[layer.signalType] ?? 'signal-neutral'}`} />
                  <span className="layer-score">{layer.score.toFixed(2)}</span>
                  <ChevronIcon size={14} open={isOpen} className="layer-chevron" />
                </button>
                {isOpen && <p className="layer-rationale">{layer.rationale}</p>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
