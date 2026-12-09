import type { UsMacroIndicator } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  history: UsMacroIndicator[];
}

function DeltaValue({ value, invert = false }: { value: number | null; invert?: boolean }) {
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
  const positive = invert ? value < 0 : value > 0;
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className={`chip-value ${positive ? 'chip-value-pos' : 'chip-value-neg'}`}>
      <Icon size={12} /> {value.toFixed(2)}
    </span>
  );
}

function formatYearMonth(yearMonth: string): string {
  return `${yearMonth.slice(0, 4)}/${yearMonth.slice(4)}`;
}

export function UsMacroPanel({ history }: Props) {
  if (history.length === 0) {
    return (
      <div className="panel macro-panel">
        <h2>美股總經指標</h2>
        <p className="empty">尚無總經指標資料，按右上角重新整理抓取</p>
      </div>
    );
  }

  const latest = history[history.length - 1];
  const prev = history.length > 1 ? history[history.length - 2] : null;

  const delta = (key: keyof UsMacroIndicator): number | null => {
    if (!prev) return null;
    const curVal = latest[key];
    const prevVal = prev[key];
    if (typeof curVal !== 'number' || typeof prevVal !== 'number') return null;
    return curVal - prevVal;
  };

  return (
    <div className="panel macro-panel">
      <h2>
        美股總經指標
        <span className="chip-date">{formatYearMonth(latest.yearMonth)}</span>
      </h2>
      <div className="macro-grid">
        <div className="chip-row-item">
          <span className="chip-label">領先指標（OECD CLI）</span>
          <span className="chip-value chip-value-flat">{latest.leadingIndex?.toFixed(2) ?? '—'}</span>
          <DeltaValue value={delta('leadingIndex')} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">同時指標（Philly Fed）</span>
          <span className="chip-value chip-value-flat">{latest.coincidentIndex?.toFixed(2) ?? '—'}</span>
          <DeltaValue value={delta('coincidentIndex')} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">落後指標（失業率%）</span>
          <span className="chip-value chip-value-flat">{latest.unemploymentRate?.toFixed(1) ?? '—'}</span>
          <DeltaValue value={delta('unemploymentRate')} invert />
        </div>
      </div>
    </div>
  );
}
