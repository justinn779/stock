import type { QuoteSummary } from '../types';

interface Props {
  title: string;
  quotes: QuoteSummary[];
  selectedSymbol: string | null;
  onSelect: (symbol: string) => void;
}

export function QuoteTable({ title, quotes, selectedSymbol, onSelect }: Props) {
  return (
    <div className="panel">
      <h2>{title}</h2>
      <table className="quote-table">
        <thead>
          <tr>
            <th>標的</th>
            <th>共識價格</th>
            <th>信心分數</th>
            <th>來源數</th>
            <th>最大價差</th>
          </tr>
        </thead>
        <tbody>
          {quotes.map((q) => (
            <tr
              key={q.symbol}
              className={q.symbol === selectedSymbol ? 'selected' : ''}
              onClick={() => onSelect(q.symbol)}
            >
              <td>{q.symbol}</td>
              <td>{q.price.toFixed(2)}</td>
              <td className={confidenceClass(q.confidence)}>{(q.confidence * 100).toFixed(1)}%</td>
              <td>{q.sourceCount}</td>
              <td>{q.maxDeviationPct.toFixed(2)}%</td>
            </tr>
          ))}
          {quotes.length === 0 && (
            <tr>
              <td colSpan={5} className="empty">尚無資料，請先按「更新報價」</td>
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
