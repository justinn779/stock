import { useEffect, useState } from 'react';
import { fetchPriceHistory } from '../api';
import { useColorConvention } from '../hooks/useColorConvention';
import { useDismissablePopover } from '../hooks/useDismissablePopover';
import { changeColor, quoteView, signed, type QuoteView } from '../quoteFormat';
import type { QuoteSummary, SymbolRef, TrackedSymbol } from '../types';
import { GlobalSearch } from './GlobalSearch';
import { BellIcon, ChevronIcon, MoreIcon, TrashIcon } from './Icons';
import { Sparkline } from './Sparkline';
import { SkeletonLines } from './Skeleton';

type MarketFilter = 'ALL' | 'TW' | 'US';

interface Props {
  trackedSymbols: TrackedSymbol[];
  quotes: QuoteSummary[];
  disconnected?: boolean;
  selectedSymbol: string | null;
  onSelect: (code: string) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => void;
  onRemove: (market: 'TW' | 'US', code: string) => void;
  twReference: SymbolRef[];
  usReference: SymbolRef[];
  showToast: (message: string, options?: { actionLabel?: string; onAction?: () => void }) => void;
  loading: boolean;
}

function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 767px)').matches;
}

/** 手機上點了股票，捲到個股內容（整頁由上往下排，內容在清單下面） */
function scrollToStockContent() {
  if (!isMobileViewport()) return;
  requestAnimationFrame(() => document.getElementById('stock-content')?.scrollIntoView?.({ block: 'start' }));
}

const POPULAR_TW = ['2330', '2317', '0050'];
const POPULAR_US = ['AAPL', 'TSLA', 'NVDA'];

export function WatchlistPanel({
  trackedSymbols,
  quotes,
  disconnected,
  selectedSymbol,
  onSelect,
  onAdd,
  onRemove,
  twReference,
  usReference,
  showToast,
  loading,
}: Props) {
  const [filter, setFilter] = useState<MarketFilter>('ALL');
  const [seriesByCode, setSeriesByCode] = useState<Record<string, number[]>>({});
  // 手機（< 768px）預設收合，個股內容才不會被整份自選股推到很下面
  const [collapsed, setCollapsed] = useState(isMobileViewport);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled(trackedSymbols.map((s) => fetchPriceHistory(s.code).then((bars) => ({ code: s.code, bars })))).then(
      (results) => {
        if (cancelled) return;
        setSeriesByCode((prev) => {
          const next = { ...prev };
          for (const r of results) {
            if (r.status === 'fulfilled') {
              const closes = r.value.bars.map((b) => b.close).filter((c): c is number => c !== null);
              if (closes.length > 0) {
                next[r.value.code] = closes;
              }
            }
          }
          return next;
        });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [trackedSymbols]);

  const quoteByCode = new Map(quotes.map((q) => [q.symbol, q]));
  const visible = trackedSymbols.filter((s) => filter === 'ALL' || s.market === filter);

  function handleRemove(s: TrackedSymbol) {
    onRemove(s.market, s.code);
    showToast(`已移除 ${s.code}`, {
      actionLabel: '復原',
      onAction: () => onAdd(s.market, { code: s.code, nameZh: s.nameZh ?? s.code, nameEn: s.nameEn ?? undefined }),
    });
  }

  if (!loading && trackedSymbols.length === 0) {
    return (
      <div className="panel watchlist-panel">
        <h2>自選股</h2>
        <EmptyWatchlist twReference={twReference} usReference={usReference} onAdd={onAdd} />
      </div>
    );
  }

  return (
    <div className="panel watchlist-panel">
      <div className="watchlist-header">
        <h2>自選股</h2>
        <button
          type="button"
          className="icon-button watchlist-collapse-toggle"
          aria-label={collapsed ? '展開自選股清單' : '收合自選股清單'}
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((c) => !c)}
        >
          <ChevronIcon size={16} open={!collapsed} />
        </button>
      </div>
      <div className={`watchlist-collapsible ${collapsed ? 'is-collapsed' : ''}`}>
        <div className="segment-tabs" role="tablist" aria-label="市場篩選">
          {(['ALL', 'TW', 'US'] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              className={`segment-tab ${filter === f ? 'active' : ''}`}
              onClick={() => setFilter(f)}
            >
              {f === 'ALL' ? '全部' : f === 'TW' ? '台股' : '美股'}
            </button>
          ))}
        </div>

        {loading && trackedSymbols.length === 0 ? (
          <SkeletonLines count={4} />
        ) : (
          <ul className="watchlist-list">
            {visible.map((s) => {
              const q = quoteByCode.get(s.code);
              const series = seriesByCode[s.code];
              const isSelected = s.code === selectedSymbol;
              return (
                <WatchlistRow
                  key={s.code}
                  symbol={s}
                  quote={quoteView(q, disconnected)}
                  series={series}
                  selected={isSelected}
                  onSelect={() => {
                    onSelect(s.code);
                    scrollToStockContent();
                  }}
                  onRemove={() => handleRemove(s)}
                  showToast={showToast}
                />
              );
            })}
            {visible.length === 0 && <li className="empty">這個分類目前沒有追蹤標的</li>}
          </ul>
        )}

        <GlobalSearch
          variant="inline"
          twReference={twReference}
          usReference={usReference}
          trackedSymbols={trackedSymbols}
          onSelectExisting={onSelect}
          onAddNew={onAdd}
        />
      </div>
    </div>
  );
}

function WatchlistRow({
  symbol,
  quote,
  series,
  selected,
  onSelect,
  onRemove,
  showToast,
}: {
  symbol: TrackedSymbol;
  quote: QuoteView;
  series?: number[];
  selected: boolean;
  onSelect: () => void;
  onRemove: () => void;
  showToast: (message: string) => void;
}) {
  const { colors } = useColorConvention();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useDismissablePopover<HTMLDivElement>(menuOpen, () => setMenuOpen(false));
  const { price, changePct, shortLabel, warning } = quote;

  return (
    <li className={`watchlist-row ${selected ? 'selected' : ''}`}>
      <button type="button" className="watchlist-row-main" onClick={onSelect} aria-current={selected}>
        <span className="market-badge market-badge-inline">{symbol.market}</span>
        <span className="watchlist-row-name">
          <span className="symbol-main">{symbol.market === 'TW' ? symbol.code : (symbol.nameZh ?? symbol.code)}</span>
          <span className="symbol-sub">
            {symbol.market === 'TW' ? symbol.nameZh ?? '' : symbol.nameZh ? symbol.code : [symbol.nameEn, symbol.code].filter(Boolean).join(' · ')}
          </span>
        </span>
        <span className="watchlist-row-spark">{series && <Sparkline values={series} />}</span>
        <span className="watchlist-row-quote">
          <span className="watchlist-row-price tabular-nums">{price !== null ? price.toFixed(2) : '—'}</span>
          <span className="watchlist-row-change tabular-nums" style={{ color: changeColor(changePct, colors) }}>
            {changePct !== null ? `${signed(changePct)}%` : '—'}
          </span>
          {/* 沒有內容時也佔一行，列高才不會忽高忽低 */}
          <span className={`watchlist-row-status tabular-nums ${warning ? 'quote-warning' : ''}`}>{shortLabel || '\u00a0'}</span>
        </span>
      </button>
      <div className="watchlist-row-menu" ref={menuRef}>
        <button
          type="button"
          className="icon-button watchlist-menu-trigger"
          aria-label={`更多操作 ${symbol.nameZh ?? symbol.code}`}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <MoreIcon size={16} />
        </button>
        {menuOpen && (
          <div className="watchlist-menu-popover" role="menu">
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                showToast('提醒功能即將推出');
              }}
            >
              <BellIcon size={13} /> 設提醒
            </button>
            <button
              type="button"
              role="menuitem"
              className="menu-item menu-item-danger"
              onClick={() => {
                setMenuOpen(false);
                onRemove();
              }}
            >
              <TrashIcon size={13} /> 移除
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

function EmptyWatchlist({
  twReference,
  usReference,
  onAdd,
}: {
  twReference: SymbolRef[];
  usReference: SymbolRef[];
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => void;
}) {
  const popularTw = POPULAR_TW.map((code) => twReference.find((s) => s.code === code)).filter((s): s is SymbolRef => !!s);
  const popularUs = POPULAR_US.map((code) => usReference.find((s) => s.code === code)).filter((s): s is SymbolRef => !!s);

  return (
    <div className="empty-watchlist">
      <p className="empty-watchlist-hint">還沒有追蹤任何標的，先從下面熱門標的快速加入：</p>
      <div className="empty-watchlist-quick">
        {[...popularTw.map((s) => ({ ...s, market: 'TW' as const })), ...popularUs.map((s) => ({ ...s, market: 'US' as const }))].map(
          (s) => (
            <button key={s.code} type="button" className="quick-add-chip" onClick={() => onAdd(s.market, s)}>
              <span className="market-badge market-badge-inline">{s.market}</span>
              {s.nameZh}
            </button>
          ),
        )}
      </div>
      <GlobalSearch
        variant="inline"
        twReference={twReference}
        usReference={usReference}
        trackedSymbols={[]}
        onSelectExisting={() => {}}
        onAddNew={onAdd}
      />
    </div>
  );
}
