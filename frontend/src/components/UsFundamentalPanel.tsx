import type { UsFundamentalMetric } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  symbol: string | null;
  market: 'TW' | 'US' | null;
  history: UsFundamentalMetric[];
}

function PctValue({ value }: { value: number | null }) {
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
        <MinusIcon size={12} /> 0.00%
      </span>
    );
  }
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className={`chip-value ${value > 0 ? 'chip-value-pos' : 'chip-value-neg'}`}>
      <Icon size={12} /> {Math.abs(value).toFixed(2)}%
    </span>
  );
}

export function UsFundamentalPanel({ symbol, market, history }: Props) {
  if (!symbol) {
    return (
      <div className="panel chip-panel">
        <h2>基本面</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  if (market !== 'US') {
    return (
      <div className="panel chip-panel">
        <h2>基本面</h2>
        <p className="empty">台股請看基本面面板</p>
      </div>
    );
  }

  const latest = history.length > 0 ? history[history.length - 1] : null;

  if (!latest) {
    return (
      <div className="panel chip-panel">
        <h2>基本面</h2>
        <p className="empty">尚無基本面資料，按右上角重新整理抓取</p>
      </div>
    );
  }

  const revenueInBillions = latest.quarterlyRevenue !== null ? latest.quarterlyRevenue / 1_000_000_000 : null;

  return (
    <div className="panel chip-panel">
      <h2>
        基本面
        <span className="chip-date">{latest.asOfDate}</span>
      </h2>
      <div className="chip-grid">
        <div className="chip-row-item">
          <span className="chip-label">本益比（TTM）</span>
          <span className="chip-value chip-value-flat">{latest.peRatio?.toFixed(2) ?? '—'}</span>
        </div>
        <div className="chip-row-item">
          <span className="chip-label">EPS（TTM）</span>
          <span className="chip-value chip-value-flat">
            {latest.epsTtm !== null ? `$${latest.epsTtm.toFixed(2)}` : '—'}
          </span>
        </div>
        <div className="chip-row-item chip-row-total">
          <span className="chip-label">單季營收 {latest.revenuePeriod ? `（${latest.revenuePeriod}）` : ''}</span>
          <span className="chip-value chip-value-flat">
            {revenueInBillions !== null ? `$${revenueInBillions.toFixed(2)}B` : '—'}
          </span>
        </div>
        <div className="chip-row-item">
          <span className="chip-label">營收季增率</span>
          <PctValue value={latest.revenueQoqPct} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">營收年增率</span>
          <PctValue value={latest.revenueYoyPct} />
        </div>
      </div>
    </div>
  );
}
