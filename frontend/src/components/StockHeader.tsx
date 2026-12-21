import { useColorConvention } from '../hooks/useColorConvention';
import { changeColor, quoteView, signed } from '../quoteFormat';
import type { BacktestResult, QuoteSummary, StandardScore, TrackedSymbol } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  symbol: TrackedSymbol;
  quote: QuoteSummary | null;
  disconnected?: boolean;
  standardScore: StandardScore | null;
  backtestResult: BacktestResult | null;
}

const ACTION_LABEL: Record<string, string> = { BUY: '偏多', SELL: '偏空', HOLD: '中性' };

export function StockHeader({ symbol, quote, disconnected, standardScore, backtestResult }: Props) {
  const { colors } = useColorConvention();

  const { price, change, changePct, warning, longLabel, referenceNote } = quoteView(quote, disconnected);
  const ChangeIcon = change === null || change === 0 ? MinusIcon : change > 0 ? ArrowUpIcon : ArrowDownIcon;

  const shortScore = standardScore?.horizons.find((h) => h.horizon === 'SHORT') ?? null;
  const edge =
    backtestResult && backtestResult.tradeCount > 0 ? backtestResult.totalReturnPct - backtestResult.buyHoldReturnPct : null;

  return (
    <div className="stock-header">
      <div className="stock-header-top">
        <span className="market-badge market-badge-inline">{symbol.market}</span>
        <span className="stock-header-code">{symbol.code}</span>
        {symbol.nameZh && <span className="stock-header-sub">{symbol.nameZh}</span>}
      </div>
      <div className="stock-header-price-row">
        <span className="stock-header-name">{symbol.nameZh ?? symbol.nameEn ?? symbol.code}</span>
        <div className="stock-header-price-block">
          <span className="stock-header-price tabular-nums">{price !== null ? price.toFixed(2) : '—'}</span>
          <span className="stock-header-change tabular-nums" style={{ color: changeColor(change, colors) }}>
            <ChangeIcon size={16} />
            {change !== null ? signed(change) : '—'}
            {changePct !== null ? ` (${signed(changePct)}%)` : ''}
          </span>
        </div>
        <div className="stock-header-summary-cards">
          <div className="summary-card">
            <span className="summary-card-label">綜合評分（短期）</span>
            <span className="summary-card-value">
              {shortScore ? `${ACTION_LABEL[shortScore.action] ?? shortScore.action} ${shortScore.score >= 0 ? '+' : ''}${shortScore.score.toFixed(2)}` : '—'}
            </span>
          </div>
          <div className="summary-card">
            <span className="summary-card-label">MA5/MA20 策略 · {backtestResult?.barCount ?? 0} 日</span>
            <span className="summary-card-value">
              {backtestResult && backtestResult.tradeCount > 0 ? (
                <>
                  {backtestResult.totalReturnPct >= 0 ? '+' : ''}
                  {backtestResult.totalReturnPct.toFixed(2)}%
                  {edge !== null && (
                    <span style={{ color: edge >= 0 ? colors.up : colors.down, marginLeft: 6 }}>
                      {edge >= 0 ? '優於' : '落後'}持有 {Math.abs(edge).toFixed(1)}pt
                    </span>
                  )}
                </>
              ) : (
                '—'
              )}
            </span>
          </div>
        </div>
      </div>
      {(longLabel || referenceNote) && (
        <p className={`stock-header-quote-note ${warning ? 'quote-warning' : ''}`}>
          {longLabel && <span>{longLabel}</span>}
          {referenceNote && <span>{referenceNote}</span>}
        </p>
      )}
    </div>
  );
}
