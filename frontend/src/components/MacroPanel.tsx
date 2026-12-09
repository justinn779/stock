import type { MacroIndicator } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  history: MacroIndicator[];
}

const LIGHT_COLOR: Record<string, string> = {
  紅: '#e36a6a',
  黃紅: '#e3a35f',
  綠: '#5fd38d',
  黃藍: '#7fb8e3',
  藍: '#4a7fd6',
};

function DeltaValue({ value }: { value: number | null }) {
  if (value === null) {
    return (
      <span className="chip-value chip-value-na">
        <MinusIcon size={12} /> 無資料
      </span>
    );
  }
  if (Math.abs(value) < 0.005) {
    return (
      <span className="chip-value chip-value-flat">
        <MinusIcon size={12} /> {value.toFixed(2)}
      </span>
    );
  }
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className={`chip-value ${value > 0 ? 'chip-value-pos' : 'chip-value-neg'}`}>
      <Icon size={12} /> {value.toFixed(2)}
    </span>
  );
}

function formatYearMonth(yearMonth: string): string {
  const year = yearMonth.slice(0, 4);
  const month = yearMonth.slice(4);
  return `${year}/${month}`;
}

export function MacroPanel({ history }: Props) {
  if (history.length === 0) {
    return (
      <div className="panel macro-panel">
        <h2>台灣景氣指標</h2>
        <p className="empty">尚無景氣指標資料，按右上角重新整理抓取</p>
      </div>
    );
  }

  const latest = history[history.length - 1];
  const prev = history.length > 1 ? history[history.length - 2] : null;
  const light = latest.signalLight ?? '';
  const lightColor = LIGHT_COLOR[light] ?? '#8a93a8';

  const delta = (key: keyof MacroIndicator): number | null => {
    if (!prev) return null;
    const curVal = latest[key];
    const prevVal = prev[key];
    if (typeof curVal !== 'number' || typeof prevVal !== 'number') return null;
    return curVal - prevVal;
  };

  return (
    <div className="panel macro-panel">
      <h2>
        台灣景氣指標
        <span className="chip-date">{formatYearMonth(latest.yearMonth)}</span>
      </h2>
      <div className="macro-grid">
        <div className="macro-light-item">
          <span className="macro-light-dot" style={{ background: lightColor }} />
          <div>
            <div className="macro-light-label">景氣對策信號</div>
            <div className="macro-light-value" style={{ color: lightColor }}>
              {light || '—'}（{latest.signalScore ?? '—'} 分）
            </div>
          </div>
        </div>
        <div className="chip-row-item">
          <span className="chip-label">領先指標綜合指數</span>
          <span className="chip-value chip-value-flat">{latest.leadingIndex?.toFixed(2) ?? '—'}</span>
          <DeltaValue value={delta('leadingIndex')} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">同時指標綜合指數</span>
          <span className="chip-value chip-value-flat">{latest.coincidentIndex?.toFixed(2) ?? '—'}</span>
          <DeltaValue value={delta('coincidentIndex')} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">落後指標綜合指數</span>
          <span className="chip-value chip-value-flat">{latest.laggingIndex?.toFixed(2) ?? '—'}</span>
          <DeltaValue value={delta('laggingIndex')} />
        </div>
      </div>
    </div>
  );
}
