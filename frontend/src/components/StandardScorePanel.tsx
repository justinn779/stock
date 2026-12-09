import { useState } from 'react';
import type { StandardScore } from '../types';
import { ArrowDownIcon, ArrowUpIcon, BarsIcon, ChevronIcon, LinkIcon, MinusIcon, ShuffleIcon, TrendIcon } from './Icons';

interface Props {
  score: StandardScore | null;
}

type Horizon = 'SHORT' | 'MID' | 'LONG';

const HORIZON_LABEL: Record<Horizon, string> = { SHORT: '短期', MID: '中期', LONG: '長期' };

const ACTION_ICON: Record<string, typeof ArrowUpIcon> = {
  BUY: ArrowUpIcon,
  SELL: ArrowDownIcon,
  HOLD: MinusIcon,
};

const ACTION_LABEL: Record<string, string> = { BUY: '偏多', SELL: '偏空', HOLD: '中性' };

const DIMENSION_LABEL: Record<string, string> = {
  TECHNICAL: '技術面',
  CHIP: '籌碼面',
  FUNDAMENTAL: '基本面',
  MACRO: '總經面',
};

const DIMENSION_ICON: Record<string, typeof TrendIcon> = {
  TECHNICAL: TrendIcon,
  CHIP: BarsIcon,
  FUNDAMENTAL: LinkIcon,
  MACRO: ShuffleIcon,
};

function signalClass(score: number): string {
  if (score > 0.15) return 'signal-pos';
  if (score < -0.15) return 'signal-neg';
  return 'signal-neutral';
}

export function StandardScorePanel({ score }: Props) {
  const [horizon, setHorizon] = useState<Horizon>('SHORT');
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!score) {
    return (
      <div className="panel standard-score-panel">
        <h2>綜合評分建議</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  const current = score.horizons.find((h) => h.horizon === horizon) ?? score.horizons[0];
  const ActionIcon = ACTION_ICON[current.action] ?? MinusIcon;

  return (
    <div className="panel standard-score-panel">
      <h2>綜合評分建議</h2>

      <div className="horizon-tabs">
        {score.horizons.map((h) => (
          <button
            key={h.horizon}
            type="button"
            className={`horizon-tab ${h.horizon === horizon ? 'active' : ''}`}
            onClick={() => setHorizon(h.horizon as Horizon)}
          >
            {HORIZON_LABEL[h.horizon as Horizon] ?? h.horizon}
          </button>
        ))}
      </div>

      <div className="reco-top">
        <div className={`action-badge action-${current.action}`}>
          <ActionIcon size={22} />
        </div>
        <div className="confidence-ring" title={`綜合分數 ${current.score.toFixed(2)}`}>
          {ACTION_LABEL[current.action] ?? current.action}
        </div>
        <span className="chip" title="綜合分數（-1 偏空 ~ +1 偏多）">
          {current.score.toFixed(2)}
        </span>
      </div>

      <div className="layer-list">
        {current.dimensions.map((d) => {
          const Icon = DIMENSION_ICON[d.dimension] ?? TrendIcon;
          const isOpen = expanded === `${horizon}-${d.dimension}`;
          return (
            <div className={`layer-row ${isOpen ? 'open' : ''}`} key={d.dimension}>
              <button
                type="button"
                className="layer-row-head"
                onClick={() => setExpanded(isOpen ? null : `${horizon}-${d.dimension}`)}
              >
                <Icon size={14} />
                <span>{DIMENSION_LABEL[d.dimension] ?? d.dimension}</span>
                <span className={`signal-dot ${signalClass(d.score)}`} />
                <span className="layer-score">{d.score.toFixed(2)}</span>
                <ChevronIcon size={14} open={isOpen} className="layer-chevron" />
              </button>
              {isOpen && <p className="layer-rationale">{d.rationale}</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
