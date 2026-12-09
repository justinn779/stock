import type { BacktestResult } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  symbol: string | null;
  market: 'TW' | 'US' | null;
  result: BacktestResult | null;
}

function PctValue({ value }: { value: number }) {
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
      <Icon size={12} /> {value.toFixed(2)}%
    </span>
  );
}

export function BacktestPanel({ symbol, market, result }: Props) {
  if (!symbol) {
    return (
      <div className="panel chip-panel backtest-panel">
        <h2>回測（MA5/MA20 交叉策略）</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  if (market !== 'TW') {
    return (
      <div className="panel chip-panel backtest-panel">
        <h2>回測（MA5/MA20 交叉策略）</h2>
        <p className="empty">美股回測尚未支援</p>
      </div>
    );
  }

  if (!result || result.tradeCount === 0) {
    return (
      <div className="panel chip-panel backtest-panel">
        <h2>回測（MA5/MA20 交叉策略）</h2>
        <p className="empty">
          {result ? '這段期間沒有產生交叉訊號，無交易紀錄' : '尚無回測資料，按右上角重新整理抓取'}
        </p>
      </div>
    );
  }

  return (
    <div className="panel chip-panel backtest-panel">
      <h2>
        回測（MA5/MA20 交叉策略）
        <span className="chip-date">近 {result.barCount} 個交易日</span>
      </h2>
      <div className="chip-grid">
        <div className="chip-row-item">
          <span className="chip-label">策略總報酬率</span>
          <PctValue value={result.totalReturnPct} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">買進持有報酬率</span>
          <PctValue value={result.buyHoldReturnPct} />
        </div>
        <div className="chip-row-item">
          <span className="chip-label">勝率</span>
          <span className="chip-value chip-value-flat">{result.winRatePct.toFixed(1)}%</span>
        </div>
        <div className="chip-row-item">
          <span className="chip-label">最大回撤</span>
          <span className="chip-value chip-value-neg">-{result.maxDrawdownPct.toFixed(2)}%</span>
        </div>
        <div className="chip-row-item chip-row-total">
          <span className="chip-label">交易次數</span>
          <span className="chip-value chip-value-flat">{result.tradeCount} 次</span>
        </div>
      </div>

      <table className="backtest-trades">
        <thead>
          <tr>
            <th>進場</th>
            <th>進場價</th>
            <th>出場</th>
            <th>出場價</th>
            <th>報酬</th>
          </tr>
        </thead>
        <tbody>
          {result.trades
            .slice()
            .reverse()
            .map((trade, i) => (
              <tr key={i}>
                <td>{trade.entryDate}</td>
                <td>{trade.entryPrice.toFixed(2)}</td>
                <td>{trade.exitDate}</td>
                <td>{trade.exitPrice.toFixed(2)}</td>
                <td>
                  <PctValue value={trade.returnPct} />
                </td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}
