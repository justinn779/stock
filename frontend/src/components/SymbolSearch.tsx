import { useMemo, useState } from 'react';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import type { SymbolRef } from '../types';
import { PlusIcon } from './Icons';

interface Props {
  referenceList: SymbolRef[];
  excludeCodes: Set<string>;
  onPick: (entry: SymbolRef) => void;
}

export function SymbolSearch({ referenceList, excludeCodes, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useDismissablePopover<HTMLDivElement>(open, () => setOpen(false));

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [];
    }
    return referenceList
      .filter((s) => !excludeCodes.has(s.code.toUpperCase()))
      .filter(
        (s) =>
          s.code.toLowerCase().includes(q) ||
          s.nameZh.toLowerCase().includes(q) ||
          (s.nameEn ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [query, referenceList, excludeCodes]);

  function pick(entry: SymbolRef) {
    onPick(entry);
    setQuery('');
    setOpen(false);
  }

  return (
    <div className="symbol-search" ref={containerRef}>
      <button
        type="button"
        className="add-button"
        onClick={() => setOpen((o) => !o)}
        aria-label="新增追蹤標的"
        aria-expanded={open}
        title="新增追蹤標的"
      >
        <PlusIcon size={13} />
      </button>
      {open && (
        <div className="symbol-search-popover">
          <input
            autoFocus
            className="symbol-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setOpen(false);
              }
            }}
            placeholder="輸入代碼或中英文名稱"
          />
          <div className="symbol-search-results">
            {results.map((r) => (
              <button type="button" key={r.code} className="symbol-search-result" onClick={() => pick(r)}>
                <span className="result-code">{r.code}</span>
                <span className="result-name">
                  {r.nameZh}
                  {r.nameEn ? ` · ${r.nameEn}` : ''}
                </span>
              </button>
            ))}
            {query.trim() !== '' && results.length === 0 && (
              <div className="symbol-search-empty">找不到符合的標的</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
