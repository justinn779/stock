import type { MacroIndicator, UsMacroIndicator } from '../types';
import { Term } from './Glossary';
import { ValueBadge } from './ValueBadge';
import { SkeletonGrid } from './Skeleton';
import { FreshnessNote, type SectionStatus } from './FreshnessNote';

interface Props {
  twHistory: MacroIndicator[];
  usHistory: UsMacroIndicator[];
  loading: boolean;
  status?: SectionStatus;
}

const LIGHT_COLOR: Record<string, string> = {
  紅: '#e36a6a',
  黃紅: '#e3a35f',
  綠: '#5fd38d',
  黃藍: '#7fb8e3',
  藍: '#4a7fd6',
};

const LIGHT_INTERPRETATION: Record<string, string> = {
  紅: '景氣過熱',
  黃紅: '轉熱，留意反轉',
  綠: '景氣穩定',
  黃藍: '轉弱，留意風險',
  藍: '景氣低迷',
};

function formatYearMonth(yearMonth: string): string {
  return `${yearMonth.slice(0, 4)}/${yearMonth.slice(4)}`;
}

export function MacroSection({ twHistory, usHistory, loading, status }: Props) {
  const twLatest = twHistory.length > 0 ? twHistory[twHistory.length - 1] : null;
  const twPrev = twHistory.length > 1 ? twHistory[twHistory.length - 2] : null;
  const usLatest = usHistory.length > 0 ? usHistory[usHistory.length - 1] : null;
  const usPrev = usHistory.length > 1 ? usHistory[usHistory.length - 2] : null;

  const twDelta = (key: keyof MacroIndicator): number | null => {
    if (!twLatest || !twPrev) return null;
    const cur = twLatest[key];
    const prev = twPrev[key];
    return typeof cur === 'number' && typeof prev === 'number' ? cur - prev : null;
  };
  const usDelta = (key: keyof UsMacroIndicator): number | null => {
    if (!usLatest || !usPrev) return null;
    const cur = usLatest[key];
    const prev = usPrev[key];
    return typeof cur === 'number' && typeof prev === 'number' ? cur - prev : null;
  };

  const light = twLatest?.signalLight ?? '';
  const lightColor = LIGHT_COLOR[light] ?? '#8a93a8';

  if (loading && !twLatest && !usLatest) {
    return (
      <div className="panel macro-section">
        <h2>總體經濟</h2>
        <SkeletonGrid count={6} />
      </div>
    );
  }

  return (
    <div className="panel macro-section">
      <h2>
        總體經濟
        <FreshnessNote status={status} />
      </h2>
      <div className="macro-grid">
        {twLatest && (
          <div className="macro-light-item" style={{ borderColor: lightColor }}>
            <span className="macro-light-dot" style={{ background: lightColor }} />
            <div>
              <div className="macro-light-label">台 <Term term="景氣燈號">景氣對策信號</Term>（{formatYearMonth(twLatest.yearMonth)}）</div>
              <div className="macro-light-value" style={{ color: lightColor }}>
                {light || '—'}（{twLatest.signalScore ?? '—'} 分）· {LIGHT_INTERPRETATION[light] ?? ''}
              </div>
            </div>
          </div>
        )}
        {twLatest && (
          <>
            <div className="chip-row-item">
              <span className="chip-label">台 領先指標</span>
              <span className="chip-value chip-value-flat">{twLatest.leadingIndex?.toFixed(2) ?? '—'}</span>
              <ValueBadge value={twDelta('leadingIndex')} format={(v) => v.toFixed(2)} />
            </div>
            <div className="chip-row-item">
              <span className="chip-label">台 同時指標</span>
              <span className="chip-value chip-value-flat">{twLatest.coincidentIndex?.toFixed(2) ?? '—'}</span>
              <ValueBadge value={twDelta('coincidentIndex')} format={(v) => v.toFixed(2)} />
            </div>
            <div className="chip-row-item">
              <span className="chip-label">台 落後指標</span>
              <span className="chip-value chip-value-flat">{twLatest.laggingIndex?.toFixed(2) ?? '—'}</span>
              <ValueBadge value={twDelta('laggingIndex')} format={(v) => v.toFixed(2)} />
            </div>
          </>
        )}
        {usLatest && (
          <>
            <div className="chip-row-item">
              <span className="chip-label">美 公債利差</span>
              <span className="chip-value chip-value-flat">{usLatest.leadingIndex?.toFixed(2) ?? '—'}</span>
              <ValueBadge value={usDelta('leadingIndex')} format={(v) => v.toFixed(2)} />
            </div>
            <div className="chip-row-item">
              <span className="chip-label">美 工業生產</span>
              <span className="chip-value chip-value-flat">{usLatest.coincidentIndex?.toFixed(2) ?? '—'}</span>
              <ValueBadge value={usDelta('coincidentIndex')} format={(v) => v.toFixed(2)} />
            </div>
            <div className="chip-row-item">
              <span className="chip-label">美 失業率</span>
              <span className="chip-value chip-value-flat">{usLatest.unemploymentRate?.toFixed(1) ?? '—'}%</span>
              <ValueBadge value={usDelta('unemploymentRate')} format={(v) => `${v.toFixed(2)}`} invert />
            </div>
          </>
        )}
        {!twLatest && !usLatest && <p className="empty">尚無總經指標資料，自動更新中</p>}
      </div>
    </div>
  );
}
