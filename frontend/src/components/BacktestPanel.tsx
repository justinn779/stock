import { useState } from 'react';
import { useColorConvention } from '../hooks/useColorConvention';
import type { BacktestResult } from '../types';
import { ChevronIcon } from './Icons';
import { ValueBadge } from './ValueBadge';
import { SkeletonLines } from './Skeleton';
import { FreshnessNote, type SectionStatus } from './FreshnessNote';

interface Props {
  symbol: string | null;
  market: 'TW' | 'US' | null;
  result: BacktestResult | null;
  loading: boolean;
  status?: SectionStatus;
}

export function BacktestPanel({ symbol, market, result, loading, status }: Props) {
  const { colors } = useColorConvention();
  const [tradesOpen, setTradesOpen] = useState(false);
  // 預設收合：這是歷史參考，不要搶在評分前面
  const [open, setOpen] = useState(false);

  if (!symbol || !market) {
    return (
      <div className="panel backtest-panel">
        <h2>均線交叉試算（本檔）</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="panel backtest-panel">
        <h2>均線交叉試算（本檔）</h2>
        {loading ? <SkeletonLines count={3} /> : <p className="empty">尚無均線交叉試算資料，自動更新中</p>}
      </div>
    );
  }

  if (result.tradeCount === 0) {
    return (
      <div className="panel backtest-panel">
        <h2>均線交叉試算（本檔）</h2>
        <p className="empty">這段期間沒有產生交叉訊號，無交易紀錄</p>
      </div>
    );
  }

  const maxBar = Math.max(Math.abs(result.totalReturnPct), Math.abs(result.buyHoldReturnPct), 1);
  const edge = result.totalReturnPct - result.buyHoldReturnPct;

  return (
    <div className="panel backtest-panel">
      <h2>
        均線交叉試算（本檔）
        <FreshnessNote status={status} />
        <span className="chip-date">近 {result.barCount} 個交易日</span>
      </h2>
      <button type="button" className="link-button backtest-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <ChevronIcon size={13} open={open} /> {open ? '收合' : '展開'}
        <span className="backtest-summary-line tabular-nums">
          {' '}
          均線交叉 {result.totalReturnPct >= 0 ? '+' : ''}
          {result.totalReturnPct.toFixed(2)}%，
          <span style={{ color: edge >= 0 ? colors.up : colors.down }}>
            {edge >= 0 ? '優於' : '落後'}持有 {Math.abs(edge).toFixed(1)}pt
          </span>
        </span>
      </button>
      {open && (
        <div className="backtest-body">
      <div className="backtest-compare">
        <BacktestBar label="均線交叉報酬率" value={result.totalReturnPct} max={maxBar} colors={colors} />
        <BacktestBar label="買進持有報酬率" value={result.buyHoldReturnPct} max={maxBar} colors={colors} />
      </div>

      <div className="chip-grid chip-grid-3">
        <div className="chip-row-item">
          <span className="chip-label">獲利交易比例</span>
          <span className="chip-value chip-value-flat">{result.winRatePct.toFixed(1)}%</span>
        </div>
        <div className="chip-row-item">
          <span className="chip-label">最大回撤</span>
          <span className="chip-value" style={{ color: colors.down }}>
            -{result.maxDrawdownPct.toFixed(2)}%
          </span>
        </div>
        <div className="chip-row-item chip-row-total">
          <span className="chip-label">交易次數</span>
          <span className="chip-value chip-value-flat">{result.tradeCount} 次</span>
        </div>
      </div>

      {result.tradeCount < 5 && <p className="backtest-warning">樣本少，統計意義有限</p>}

      <button type="button" className="link-button backtest-trades-toggle" onClick={() => setTradesOpen((v) => !v)} aria-expanded={tradesOpen}>
        <ChevronIcon size={13} open={tradesOpen} /> 交易明細（{result.trades.length} 筆）
      </button>

      {tradesOpen && (
        <div className="table-scroll">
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
                      <ValueBadge value={trade.returnPct} format={(v) => `${v.toFixed(2)}%`} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
        </div>
      )}
    </div>
  );
}

function BacktestBar({
  label,
  value,
  max,
  colors,
}: {
  label: string;
  value: number;
  max: number;
  colors: { up: string; down: string };
}) {
  const widthPct = (Math.abs(value) / max) * 100;
  const color = value >= 0 ? colors.up : colors.down;
  return (
    <div className="backtest-bar-row">
      <span className="backtest-bar-label">{label}</span>
      <div className="backtest-bar-track">
        <div className="backtest-bar-fill" style={{ width: `${widthPct}%`, background: color }} />
      </div>
      <span className="backtest-bar-value tabular-nums" style={{ color }}>
        {value >= 0 ? '+' : ''}
        {value.toFixed(2)}%
      </span>
    </div>
  );
}
