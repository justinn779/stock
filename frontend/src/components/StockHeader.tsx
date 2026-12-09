import { useColorConvention } from '../hooks/useColorConvention';
import type { BacktestResult, PriceHistoryBar, QuoteSummary, StandardScore, TrackedSymbol } from '../types';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  symbol: TrackedSymbol;
  quote: QuoteSummary | null;
  priceHistory: PriceHistoryBar[];
  standardScore: StandardScore | null;
  backtestResult: BacktestResult | null;
}

const ACTION_LABEL: Record<string, string> = { BUY: '偏多', SELL: '偏空', HOLD: '中性' };

export function StockHeader({ symbol, quote, priceHistory, standardScore, backtestResult }: Props) {
  const { colors } = useColorConvention();

  const closes = priceHistory.map((b) => b.close).filter((c): c is number => c !== null);
  const lastClose = closes.length > 0 ? closes[closes.length - 1] : null;
  const prevClose = closes.length > 1 ? closes[closes.length - 2] : null;
  const currentPrice = quote?.price ?? lastClose;
  const change = currentPrice !== null && prevClose !== null ? currentPrice - prevClose : null;
  const changePct = change !== null && prevClose !== null && prevClose !== 0 ? (change / prevClose) * 100 : null;

  const isUp = change !== null && change >= 0;
  const ChangeIcon = change === null ? MinusIcon : isUp ? ArrowUpIcon : ArrowDownIcon;
  const changeColor = change === null ? 'var(--text-weak)' : isUp ? colors.up : colors.down;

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
          <span className="stock-header-price tabular-nums">{currentPrice !== null ? currentPrice.toFixed(2) : '—'}</span>
          <span className="stock-header-change tabular-nums" style={{ color: changeColor }}>
            <ChangeIcon size={16} />
            {change !== null ? `${isUp ? '+' : ''}${change.toFixed(2)}` : '—'}
            {changePct !== null ? ` (${isUp ? '+' : ''}${changePct.toFixed(2)}%)` : ''}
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
    </div>
  );
}
