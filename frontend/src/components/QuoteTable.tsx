import type { QuoteSummary, SymbolRef, TrackedSymbol } from '../types';
import { XIcon } from './Icons';
import { SymbolSearch } from './SymbolSearch';

interface Props {
  title: string;
  badge: string;
  trackedSymbols: TrackedSymbol[];
  quotes: QuoteSummary[];
  referenceList: SymbolRef[];
  selectedSymbol: string | null;
  onSelect: (symbol: string) => void;
  onAdd: (entry: SymbolRef) => void;
  onRemove: (code: string) => void;
}

export function QuoteTable({
  title,
  badge,
  trackedSymbols,
  quotes,
  referenceList,
  selectedSymbol,
  onSelect,
  onAdd,
  onRemove,
}: Props) {
  const quoteByCode = new Map(quotes.map((q) => [q.symbol, q]));
  const excludeCodes = new Set(trackedSymbols.map((s) => s.code.toUpperCase()));

  return (
    <div className="panel">
      <h2>
        <span className="market-badge">{badge}</span>
        {title}
        <SymbolSearch referenceList={referenceList} excludeCodes={excludeCodes} onPick={onAdd} />
      </h2>
      <table className="quote-table">
        <tbody>
          {trackedSymbols.map((s) => {
            const q = quoteByCode.get(s.code);
            return (
              <tr
                key={s.code}
                className={s.code === selectedSymbol ? 'selected' : ''}
                onClick={() => onSelect(s.code)}
              >
                <td className="symbol-cell">
                  {s.market === 'TW' ? (
                    <>
                      <div className="symbol-main">{s.code}</div>
                      {s.nameZh && <div className="symbol-sub">{s.nameZh}</div>}
                    </>
                  ) : (
                    <>
                      <div className="symbol-main">{s.nameZh ?? s.code}</div>
                      <div className="symbol-sub">{[s.nameEn, s.code].filter(Boolean).join(' · ')}</div>
                    </>
                  )}
                </td>
                <td className="price-cell">{q ? q.price.toFixed(2) : '—'}</td>
                <td className="quality-cell">
                  {q && (
                    <span
                      className={`quality-dot ${confidenceClass(q.confidence)}`}
                      title={`信心 ${(q.confidence * 100).toFixed(0)}% · 來源 ${q.sourceCount} 個 · 價差 ${q.maxDeviationPct.toFixed(2)}%`}
                    />
                  )}
                </td>
                <td className="remove-cell">
                  <button
                    type="button"
                    className="remove-button"
                    title={`取消追蹤 ${s.code}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(s.code);
                    }}
                  >
                    <XIcon size={11} />
                  </button>
                </td>
              </tr>
            );
          })}
          {trackedSymbols.length === 0 && (
            <tr>
              <td colSpan={4} className="empty">
                尚未追蹤任何標的，按右上角「+」新增
              </td>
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
