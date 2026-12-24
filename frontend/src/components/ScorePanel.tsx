import { useState } from 'react';
import { useColorConvention } from '../hooks/useColorConvention';
import { DIMENSION_LABEL } from '../dimensionLabels';
import type { StandardScore } from '../types';
import { BarsIcon, LinkIcon, ShuffleIcon, TrendIcon } from './Icons';
import { GlossaryText, Term } from './Glossary';
import { SkeletonLines } from './Skeleton';
import { FreshnessNote, type SectionStatus } from './FreshnessNote';

interface Props {
  score: StandardScore | null;
  loading: boolean;
  status?: SectionStatus;
}

type Horizon = 'SHORT' | 'MID' | 'LONG';

const HORIZON_LABEL: Record<Horizon, string> = { SHORT: '短期', MID: '中期', LONG: '長期' };
const ACTION_LABEL: Record<string, string> = { BUY: '偏多', SELL: '偏空', HOLD: '中性' };

const DIMENSION_ICON: Record<string, typeof TrendIcon> = {
  TECHNICAL: TrendIcon,
  CHIP: BarsIcon,
  FUNDAMENTAL: LinkIcon,
  MACRO: ShuffleIcon,
};

export function ScorePanel({ score, loading, status }: Props) {
  const { colors } = useColorConvention();
  const [horizon, setHorizon] = useState<Horizon>('SHORT');
  const [showMethod, setShowMethod] = useState(false);

  if (!score) {
    return (
      <div className="panel standard-score-panel">
        <h2>
          本檔評分
          <FreshnessNote status={status} />
        </h2>
        {loading ? <SkeletonLines count={4} /> : <p className="empty">點選一個標的</p>}
      </div>
    );
  }

  const current = score.horizons.find((h) => h.horizon === horizon) ?? score.horizons[0];
  const scoreColor = current.score > 0.15 ? colors.up : current.score < -0.15 ? colors.down : 'var(--text-weak)';

  return (
    <div className="panel standard-score-panel">
      <h2>
        <Term term="本檔評分" />
        <FreshnessNote status={status} />
        <button type="button" className="link-button" onClick={() => setShowMethod((v) => !v)}>
          計算方式
        </button>
      </h2>

      {showMethod && (
        <p className="score-method-note">
          {HORIZON_LABEL[horizon]}權重：
          {Object.entries(current.weights)
            .map(([dim, w]) => `${DIMENSION_LABEL[dim] ?? dim} ${(w * 100).toFixed(0)}%`)
            .join('＋')}
          （四個面向分數各自 −1～+1，依權重加權平均後 {'>'} 0.3 判定偏多、{'<'} −0.3 判定偏空，其餘中性）
        </p>
      )}

      <div className="segment-tabs" role="tablist" aria-label="評分期間">
        {score.horizons.map((h) => (
          <button
            key={h.horizon}
            type="button"
            role="tab"
            aria-selected={h.horizon === horizon}
            className={`segment-tab ${h.horizon === horizon ? 'active' : ''}`}
            onClick={() => setHorizon(h.horizon as Horizon)}
          >
            {HORIZON_LABEL[h.horizon as Horizon] ?? h.horizon}
          </button>
        ))}
      </div>

      <div className="score-summary-row">
        <span className="score-summary-label" style={{ color: scoreColor }}>
          {ACTION_LABEL[current.action] ?? current.action}
        </span>
        <span className="score-summary-value tabular-nums" style={{ color: scoreColor }}>
          {current.score >= 0 ? '+' : ''}
          {current.score.toFixed(2)}
        </span>
        <ScoreScale value={current.score} colors={colors} />
      </div>

      <div className="layer-list">
        {current.dimensions.map((d) => {
          const Icon = DIMENSION_ICON[d.dimension] ?? TrendIcon;
          return (
            <div className="score-dimension-row" key={d.dimension}>
              <div className="score-dimension-head">
                <Icon size={14} />
                <span className="score-dimension-name">{DIMENSION_LABEL[d.dimension] ?? d.dimension}</span>
                <span className="layer-score tabular-nums">
                  {d.score >= 0 ? '+' : ''}
                  {d.score.toFixed(2)}
                </span>
              </div>
              <DimensionBar value={d.score} colors={colors} />
              <p className="score-dimension-rationale">
                <GlossaryText text={d.rationale} />
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ScoreScale({ value, colors }: { value: number; colors: { up: string; down: string } }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const pct = ((clamped + 1) / 2) * 100;
  return (
    <div className="score-scale" aria-hidden="true">
      <div className="score-scale-track">
        <div className="score-scale-mid" />
        <div className="score-scale-dot" style={{ left: `${pct}%`, background: clamped >= 0 ? colors.up : colors.down }} />
      </div>
      <div className="score-scale-labels">
        <span>−1 偏空</span>
        <span>+1 偏多</span>
      </div>
    </div>
  );
}

function DimensionBar({ value, colors }: { value: number; colors: { up: string; down: string } }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const widthPct = (Math.abs(clamped) / 1) * 50;
  const color = clamped >= 0 ? colors.up : colors.down;
  return (
    <div className="dimension-bar" aria-hidden="true">
      <div className="dimension-bar-mid" />
      {clamped >= 0 ? (
        <div className="dimension-bar-fill" style={{ left: '50%', width: `${widthPct}%`, background: color }} />
      ) : (
        <div className="dimension-bar-fill" style={{ right: '50%', width: `${widthPct}%`, background: color }} />
      )}
    </div>
  );
}
