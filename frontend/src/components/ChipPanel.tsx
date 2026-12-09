import type { ChipMetric } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  symbol: string | null;
  market: 'TW' | 'US' | null;
  history: ChipMetric[];
}

function toLots(shares: number | null): number | null {
  if (shares === null) {
    return null;
  }
  return Math.round(shares / 1000);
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
      <Icon size={12} /> {Math.abs(value).toLocaleString('zh-TW')}
      {unit}
    </span>
  );
}

export function ChipPanel({ symbol, market, history }: Props) {
  if (!symbol) {
    return (
      <div className="panel chip-panel">
        <h2>籌碼面</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  if (market !== 'TW') {
    return (
      <div className="panel chip-panel">
        <h2>籌碼面</h2>
        <p className="empty">美股請看籌碼面（內部人申報）面板</p>
      </div>
    );
  }

  const latest = history.length > 0 ? history[history.length - 1] : null;

  if (!latest) {
    return (
      <div className="panel chip-panel">
        <h2>籌碼面</h2>
        <p className="empty">尚無籌碼面資料，按右上角重新整理抓取</p>
      </div>
    );
  }

  return (
    <div className="panel chip-panel">
      <h2>
        籌碼面
        <span className="chip-date">{latest.tradeDate}</span>
      </h2>
      <div className="chip-grid">
        <div className="chip-row-item">
          <span className="chip-label">外資買賣超</span>
          <SignedValue value={toLots(latest.foreignNetShares)} unit="張" />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">投信買賣超</span>
          <SignedValue value={toLots(latest.trustNetShares)} unit="張" />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">自營商買賣超</span>
          <SignedValue value={toLots(latest.dealerNetShares)} unit="張" />
        </div>
        <div className="chip-row-item chip-row-total">
          <span className="chip-label">三大法人合計</span>
          <SignedValue value={toLots(latest.institutionalNetShares)} unit="張" />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">融資餘額變化</span>
          <SignedValue value={toLots(latest.marginBalanceChange)} unit="張" />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">融券餘額變化</span>
          <SignedValue value={toLots(latest.shortBalanceChange)} unit="張" />
        </div>
      </div>
    </div>
  );
}
