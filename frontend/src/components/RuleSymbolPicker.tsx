import { useMemo, useState } from 'react';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import type { SymbolRef } from '../types';

export interface PickedSymbol {
  market: 'TW' | 'US';
  code: string;
  name: string;
}

interface Props {
  twReference: SymbolRef[];
  usReference: SymbolRef[];
  value: PickedSymbol | null;
  onPick: (s: PickedSymbol) => void;
  onClear: () => void;
}

/** 條件通知規則的個股：搜尋全部台美股，不限自選股；市場跟著選到的股票。 */
export function RuleSymbolPicker({ twReference, usReference, value, onPick, onClear }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useDismissablePopover<HTMLDivElement>(open, () => setOpen(false));

  const all = useMemo(
    () => [...twReference.map((s) => ({ ...s, market: 'TW' as const })), ...usReference.map((s) => ({ ...s, market: 'US' as const }))],
    [twReference, usReference],
  );
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return all
      .filter((s) => s.code.toLowerCase().includes(q) || s.nameZh.toLowerCase().includes(q) || (s.nameEn ?? '').toLowerCase().includes(q))
      .slice(0, 8);
  }, [query, all]);

  if (value) {
    return (
      <span className="rule-symbol-picked">
        <span className="market-badge market-badge-inline">{value.market}</span> {value.code} {value.name}{' '}
        <button type="button" className="link-button" onClick={onClear}>
          更換
        </button>
      </span>
    );
  }

  return (
    <div className="symbol-search rule-symbol-search" ref={ref}>
      <input
        type="text"
        className="text-input"
        aria-label="搜尋個股"
        value={query}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        placeholder="搜尋代碼或名稱，例如 2330、台積電、AAPL"
      />
      {open && query.trim() !== '' && (
        <div className="symbol-search-popover rule-symbol-popover">
          {results.map((r) => (
            <button
              type="button"
              key={`${r.market}-${r.code}`}
              className="symbol-search-result"
              onClick={() => {
                onPick({ market: r.market, code: r.code, name: r.nameZh });
                setQuery('');
                setOpen(false);
              }}
            >
              <span className="market-badge market-badge-inline">{r.market}</span>
              <span className="result-code">{r.code}</span>
              <span className="result-name">{r.nameZh}{r.nameEn ? ` · ${r.nameEn}` : ''}</span>
            </button>
          ))}
          {results.length === 0 && <div className="symbol-search-empty">找不到符合的標的</div>}
        </div>
      )}
    </div>
  );
}
