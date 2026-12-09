import { useEffect, useMemo, useRef, useState } from 'react';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import type { SymbolRef, TrackedSymbol } from '../types';
import { PlusIcon, SearchIcon } from './Icons';

interface SearchEntry extends SymbolRef {
  market: 'TW' | 'US';
}

interface Props {
  twReference: SymbolRef[];
  usReference: SymbolRef[];
  trackedSymbols: TrackedSymbol[];
  onSelectExisting: (code: string) => void;
  onAddNew: (market: 'TW' | 'US', entry: SymbolRef) => void;
  /** header：頂部常駐搜尋框（可按 / 聚焦）；inline：清單底部的虛線按鈕，點了才展開搜尋框。 */
  variant?: 'header' | 'inline';
}

/**
 * 全域搜尋：選到已追蹤的標的直接切換選中，沒追蹤過的先新增再選中。
 * 頭部（variant="header"）跟自選股清單底部的「＋ 新增標的」（variant="inline"）共用同一份邏輯，
 * 不然兩邊的搜尋/新增行為容易越改越不一致。
 */
export function GlobalSearch({
  twReference,
  usReference,
  trackedSymbols,
  onSelectExisting,
  onAddNew,
  variant = 'header',
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useDismissablePopover<HTMLDivElement>(open, () => setOpen(false));

  const trackedCodes = useMemo(() => new Set(trackedSymbols.map((s) => s.code.toUpperCase())), [trackedSymbols]);

  const allEntries = useMemo<SearchEntry[]>(
    () => [
      ...twReference.map((s) => ({ ...s, market: 'TW' as const })),
      ...usReference.map((s) => ({ ...s, market: 'US' as const })),
    ],
    [twReference, usReference],
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [];
    }
    return allEntries
      .filter(
        (s) =>
          s.code.toLowerCase().includes(q) ||
          s.nameZh.toLowerCase().includes(q) ||
          (s.nameEn ?? '').toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [query, allEntries]);

  useEffect(() => {
    if (variant !== 'header') {
      return;
    }
    function handleGlobalKey(e: KeyboardEvent) {
      if (e.key !== '/') {
        return;
      }
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
    document.addEventListener('keydown', handleGlobalKey);
    return () => document.removeEventListener('keydown', handleGlobalKey);
  }, [variant]);

  function pick(entry: SearchEntry) {
    if (trackedCodes.has(entry.code.toUpperCase())) {
      onSelectExisting(entry.code);
    } else {
      onAddNew(entry.market, entry);
    }
    setQuery('');
    setOpen(false);
  }

  function close() {
    setOpen(false);
    setQuery('');
  }

  const resultList = (
    <div className={variant === 'header' ? 'global-search-popover' : 'symbol-search-popover'}>
      {variant === 'inline' && (
        <input
          autoFocus
          className="symbol-search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && close()}
          placeholder="搜尋代碼或名稱，例如 2317、鴻海、AAPL"
        />
      )}
      <div className={variant === 'header' ? undefined : 'symbol-search-results'}>
        {results.map((r) => (
          <button type="button" key={`${r.market}-${r.code}`} className="symbol-search-result" onClick={() => pick(r)}>
            <span className="market-badge market-badge-inline">{r.market}</span>
            <span className="result-code">{r.code}</span>
            <span className="result-name">
              {r.nameZh}
              {r.nameEn ? ` · ${r.nameEn}` : ''}
            </span>
            {trackedCodes.has(r.code.toUpperCase()) && <span className="result-tag">追蹤中</span>}
          </button>
        ))}
        {query.trim() !== '' && results.length === 0 && <div className="symbol-search-empty">找不到符合的標的</div>}
      </div>
    </div>
  );

  if (variant === 'inline') {
    return (
      <div className="symbol-search" ref={containerRef}>
        <button type="button" className="watchlist-add-button" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <PlusIcon size={14} /> 新增標的
        </button>
        {open && resultList}
      </div>
    );
  }

  return (
    <div className="global-search" ref={containerRef}>
      <div className="global-search-box">
        <SearchIcon size={15} className="global-search-icon" />
        <input
          ref={inputRef}
          className="global-search-input"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              close();
              inputRef.current?.blur();
            }
          }}
          placeholder="搜尋代碼或名稱，例如 2317、鴻海、AAPL"
          aria-label="搜尋代碼或名稱"
        />
        <kbd className="global-search-kbd">/</kbd>
      </div>
      {open && query.trim() !== '' && resultList}
    </div>
  );
}
