import type { QuoteSummary } from '../types';

interface Props {
  title: string;
  badge: string;
  quotes: QuoteSummary[];
  selectedSymbol: string | null;
  onSelect: (symbol: string) => void;
}

export function QuoteTable({ title, badge, quotes, selectedSymbol, onSelect }: Props) {
  return (
    <div className="panel">
      <h2>
        <span className="market-badge">{badge}</span>
        {title}
      </h2>
      <table className="quote-table">
        <tbody>
          {quotes.map((q) => (
            <tr
              key={q.symbol}
              className={q.symbol === selectedSymbol ? 'selected' : ''}
              onClick={() => onSelect(q.symbol)}
            >
              <td className="symbol-cell">
                {q.market === 'TW' ? (
                  <>
                    <div className="symbol-main">{q.symbol}</div>
                    {q.nameZh && <div className="symbol-sub">{q.nameZh}</div>}
                  </>
                ) : (
                  <>
                    <div className="symbol-main">{q.nameZh ?? q.symbol}</div>
                    <div className="symbol-sub">
                      {[q.nameEn, q.symbol].filter(Boolean).join(' · ')}
                    </div>
                  </>
                )}
              </td>
              <td className="price-cell">{q.price.toFixed(2)}</td>
              <td className="quality-cell">
                <span
                  className={`quality-dot ${confidenceClass(q.confidence)}`}
                  title={`信心 ${(q.confidence * 100).toFixed(0)}% · 來源 ${q.sourceCount} 個 · 價差 ${q.maxDeviationPct.toFixed(2)}%`}
                />
              </td>
            </tr>
          ))}
          {quotes.length === 0 && (
            <tr>
              <td colSpan={3} className="empty">尚無資料</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function confidenceClass(confidence: number): string {
  if (confidence >= 0.8) return 'confidence-high';
  if (confidence >= 0.5) return 'confidence-mid';
  return 'confidence-low';
}
