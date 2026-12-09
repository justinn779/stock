import type { UsChipMetric } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  symbol: string | null;
  market: 'TW' | 'US' | null;
  history: UsChipMetric[];
}

function SignedValue({ value, unit }: { value: number | null; unit: string }) {
  if (value === null) {
    return (
      <span className="chip-value chip-value-na">
        <MinusIcon size={12} /> 無資料
      </span>
    );
  }
  if (value === 0) {
    return (
      <span className="chip-value chip-value-flat">
        <MinusIcon size={12} /> 0{unit}
      </span>
    );
  }
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className={`chip-value ${value > 0 ? 'chip-value-pos' : 'chip-value-neg'}`}>
      <Icon size={12} /> {Math.abs(value).toLocaleString('en-US')}
      {unit}
    </span>
  );
}

export function UsChipPanel({ symbol, market, history }: Props) {
  if (!symbol) {
    return (
      <div className="panel chip-panel">
        <h2>籌碼面（內部人申報）</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  if (market !== 'US') {
    return (
      <div className="panel chip-panel">
        <h2>籌碼面（內部人申報）</h2>
        <p className="empty">台股請看籌碼面面板</p>
      </div>
    );
  }

  const latest = history.length > 0 ? history[history.length - 1] : null;

  if (!latest) {
    return (
      <div className="panel chip-panel">
        <h2>籌碼面（內部人申報）</h2>
        <p className="empty">尚無資料，按右上角重新整理抓取</p>
      </div>
    );
  }

  return (
    <div className="panel chip-panel">
      <h2>
        籌碼面（內部人申報）
        <span className="chip-date">近 {latest.windowDays} 天</span>
      </h2>
      <div className="chip-grid">
        <div className="chip-row-item">
          <span className="chip-label">內部人買進股數</span>
          <SignedValue value={latest.insiderBuyShares} unit="股" />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">內部人賣出股數</span>
          <SignedValue value={latest.insiderSellShares !== null ? -latest.insiderSellShares : null} unit="股" />
        </div>
        <div className="chip-row-item chip-row-total">
          <span className="chip-label">淨買賣超股數</span>
          <SignedValue value={latest.insiderNetShares} unit="股" />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">申報買進家數</span>
          <span className="chip-value chip-value-flat">{latest.insiderBuyCount ?? 0} 件</span>
        </div>
        <div className="chip-row-item">
          <span className="chip-label">申報賣出家數</span>
          <span className="chip-value chip-value-flat">{latest.insiderSellCount ?? 0} 件</span>
        </div>
      </div>
    </div>
  );
}
