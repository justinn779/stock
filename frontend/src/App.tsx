import { useCallback, useEffect, useMemo, useState } from 'react';
import './App.css';
import {
  addSymbol,
  fetchBacktest,
  fetchChipHistory,
  fetchFundamentalHistory,
  fetchMacroHistory,
  fetchPriceHistory,
  fetchQuoteHistory,
  fetchQuotes,
  fetchStandardScore,
  fetchSymbols,
  fetchUsChipHistory,
  fetchUsFundamentalHistory,
  fetchUsMacroHistory,
  removeSymbol,
  runChipIngestion,
  runFundamentalIngestion,
  runIngestion,
  runMacroIngestion,
  runPriceIngestion,
  runSignals,
  runUsChipIngestion,
  runUsFundamentalIngestion,
  runUsMacroIngestion,
  runUsPriceIngestion,
} from './api';
import { AlertIcon, ClockIcon, RefreshIcon } from './components/Icons';
import { BacktestPanel } from './components/BacktestPanel';
import { FundamentalChipTabs } from './components/FundamentalChipTabs';
import { GlobalSearch } from './components/GlobalSearch';
import { MyStrategyPanel, type IncomingEdit } from './myStrategy/MyStrategyPanel';
import { ScorePanel } from './components/ScorePanel';
import { ScreenerPanel } from './components/ScreenerPanel';
import { OverviewPanel } from './overview/OverviewPanel';
import { SettingsPopover } from './components/SettingsPopover';
import { SmartOrderPanel } from './components/SmartOrderPanel';
import { StockHeader } from './components/StockHeader';
import { ToastStack } from './components/Toast';
import { TrendPanel } from './components/TrendPanel';
import { WatchlistPanel } from './components/WatchlistPanel';
import { useQuoteDisconnected } from './hooks/useQuoteDisconnected';
import { useToast } from './hooks/useToast';
import { getTwMarketState, getUsMarketState } from './marketStatus';
import type { SectionStatus } from './components/FreshnessNote';
import twSymbolsData from './data/twSymbols.json';
import usSymbolsData from './data/usSymbols.json';
import type {
  BacktestResult,
  ChipMetric,
  FundamentalMetric,
  MacroIndicator,
  PriceHistoryBar,
  QuotePoint,
  QuoteSummary,
  StandardScore,
  SymbolRef,
  TrackedSymbol,
  UsChipMetric,
  UsFundamentalMetric,
  UsMacroIndicator,
  ViewExtra,
} from './types';

const TW_REFERENCE: SymbolRef[] = twSymbolsData;
const US_REFERENCE: SymbolRef[] = usSymbolsData;

function marketStateLabel(state: ReturnType<typeof getTwMarketState>): string {
  if (state === 'OPEN') return '盤中';
  if (state === 'WEEKEND') return '休市（週末）';
  return '收盤';
}

type MainTab = 'overview' | 'stock' | 'screener' | 'myStrategy' | 'alerts';

const MAIN_TABS: { key: MainTab; label: string }[] = [
  { key: 'overview', label: '總覽' },
  { key: 'stock', label: '個股' },
  { key: 'screener', label: '每日選股' },
  { key: 'myStrategy', label: '我的策略' },
  { key: 'alerts', label: '條件通知' },
];

type SectionKey = 'quotes' | 'symbols' | 'macro' | 'usMacro' | 'price' | 'backtest' | 'score' | 'fundamentalChip';

function App() {
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [trackedSymbols, setTrackedSymbols] = useState<TrackedSymbol[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  // 從每日選股、首頁直接看一檔不在自選股的股票時，記下它的市場與名稱
  const [extraSymbol, setExtraSymbol] = useState<TrackedSymbol | null>(null);
  const [history, setHistory] = useState<QuotePoint[]>([]);
  const [quotesLoadedAt, setQuotesLoadedAt] = useState<number | null>(null);
  const [chipHistory, setChipHistory] = useState<ChipMetric[]>([]);
  const [fundamentalHistory, setFundamentalHistory] = useState<FundamentalMetric[]>([]);
  const [macroHistory, setMacroHistory] = useState<MacroIndicator[]>([]);
  const [usMacroHistory, setUsMacroHistory] = useState<UsMacroIndicator[]>([]);
  const [usChipHistory, setUsChipHistory] = useState<UsChipMetric[]>([]);
  const [usFundamentalHistory, setUsFundamentalHistory] = useState<UsFundamentalMetric[]>([]);
  const [priceHistory, setPriceHistory] = useState<PriceHistoryBar[]>([]);
  const [backtestResult, setBacktestResult] = useState<BacktestResult | null>(null);
  const [standardScore, setStandardScore] = useState<StandardScore | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [mainTab, setMainTab] = useState<MainTab>('overview');
  // 開過的分頁用 hidden 保留，不卸載，這樣條件通知表單填到一半切換也不會丟掉內容
  const [visitedTabs, setVisitedTabs] = useState<Set<MainTab>>(() => new Set<MainTab>(['overview']));
  const [status, setStatus] = useState<Partial<Record<SectionKey, SectionStatus>>>({});

  const { toasts, showToast, dismiss } = useToast();

  const markOk = useCallback((key: SectionKey) => {
    setStatus((s) => ({ ...s, [key]: { updatedAt: new Date(), failing: false } }));
  }, []);
  const markFail = useCallback((key: SectionKey) => {
    setStatus((s) => ({ ...s, [key]: { updatedAt: s[key]?.updatedAt ?? null, failing: true } }));
  }, []);

  // 自動更新：任何一個來源失敗或回傳空值都「保留上一次成功的資料」，不會整批清空已顯示的內容。
  const refresh = useCallback(async () => {
    const [quoteRes, symbolRes, macroRes, usMacroRes] = await Promise.allSettled([
      fetchQuotes(),
      fetchSymbols(),
      fetchMacroHistory(),
      fetchUsMacroHistory(),
    ]);
    if (quoteRes.status === 'fulfilled') {
      setQuotes(quoteRes.value);
      setQuotesLoadedAt(Date.now());
      markOk('quotes');
    } else {
      markFail('quotes');
    }
    if (symbolRes.status === 'fulfilled') {
      setTrackedSymbols(symbolRes.value);
      markOk('symbols');
    } else {
      markFail('symbols');
    }
    if (macroRes.status === 'fulfilled') {
      setMacroHistory(macroRes.value);
      markOk('macro');
    } else {
      markFail('macro');
    }
    if (usMacroRes.status === 'fulfilled') {
      setUsMacroHistory(usMacroRes.value);
      markOk('usMacro');
    } else {
      markFail('usMacro');
    }
    setLastUpdated(new Date());
  }, [markFail, markOk]);

  useEffect(() => {
    refresh().finally(() => setInitialLoading(false));
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  // 自選股不應該「沒有選中任何一檔」：預設選第一檔，移除目前選中的之後改選下一個可用的。
  useEffect(() => {
    if (trackedSymbols.length === 0) {
      if (selectedSymbol !== null) setSelectedSymbol(null);
      return;
    }
    if (!selectedSymbol || (!trackedSymbols.some((s) => s.code === selectedSymbol) && extraSymbol?.code !== selectedSymbol)) {
      setSelectedSymbol(trackedSymbols[0].code);
    }
  }, [trackedSymbols, selectedSymbol, extraSymbol]);

  const selectedMarket =
    trackedSymbols.find((s) => s.code === selectedSymbol)?.market ?? (extraSymbol?.code === selectedSymbol ? extraSymbol.market : null);

  useEffect(() => {
    if (!selectedSymbol) {
      setHistory([]);
      return;
    }
    fetchQuoteHistory(selectedSymbol).then(setHistory).catch(() => {});
  }, [selectedSymbol]);

  useEffect(() => {
    if (!selectedSymbol || !selectedMarket) {
      setChipHistory([]);
      setFundamentalHistory([]);
      setUsChipHistory([]);
      setUsFundamentalHistory([]);
      setPriceHistory([]);
      setBacktestResult(null);
      setStandardScore(null);
      return;
    }

    fetchPriceHistory(selectedSymbol)
      .then((v) => {
        setPriceHistory(v);
        markOk('price');
      })
      .catch(() => markFail('price'));
    fetchBacktest(selectedSymbol)
      .then((v) => {
        setBacktestResult(v);
        markOk('backtest');
      })
      .catch(() => markFail('backtest'));
    fetchStandardScore(selectedSymbol, selectedMarket as 'TW' | 'US')
      .then((v) => {
        setStandardScore(v);
        markOk('score');
      })
      .catch(() => markFail('score'));
    if (selectedMarket === 'TW') {
      fetchChipHistory(selectedSymbol)
        .then((v) => {
          setChipHistory(v);
          markOk('fundamentalChip');
        })
        .catch(() => markFail('fundamentalChip'));
      fetchFundamentalHistory(selectedSymbol).then(setFundamentalHistory).catch(() => {});
    } else {
      fetchUsChipHistory(selectedSymbol)
        .then((v) => {
          setUsChipHistory(v);
          markOk('fundamentalChip');
        })
        .catch(() => markFail('fundamentalChip'));
      fetchUsFundamentalHistory(selectedSymbol).then(setUsFundamentalHistory).catch(() => {});
    }
  }, [selectedSymbol, selectedMarket, markOk, markFail]);

  const handleRunAll = useCallback(async () => {
    setBusy(true);
    setActionError(null);
    try {
      await runIngestion();
      await runSignals();
      await runChipIngestion();
      await runFundamentalIngestion();
      await runMacroIngestion();
      await runPriceIngestion();
      await runUsPriceIngestion();
      await runUsMacroIngestion();
      await runUsFundamentalIngestion();
      await runUsChipIngestion();
      await refresh();
      if (selectedSymbol) {
        setHistory(await fetchQuoteHistory(selectedSymbol));
        setPriceHistory(await fetchPriceHistory(selectedSymbol));
        setBacktestResult(await fetchBacktest(selectedSymbol));
        setStandardScore(await fetchStandardScore(selectedSymbol, selectedMarket as 'TW' | 'US'));
        if (selectedMarket === 'TW') {
          setChipHistory(await fetchChipHistory(selectedSymbol));
          setFundamentalHistory(await fetchFundamentalHistory(selectedSymbol));
        } else if (selectedMarket === 'US') {
          setUsChipHistory(await fetchUsChipHistory(selectedSymbol));
          setUsFundamentalHistory(await fetchUsFundamentalHistory(selectedSymbol));
        }
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [refresh, selectedSymbol, selectedMarket]);

  const selectMainTab = useCallback((tab: MainTab) => {
    setMainTab(tab);
    setVisitedTabs((v) => (v.has(tab) ? v : new Set(v).add(tab)));
  }, []);

  /** 切到個股頁、選取該檔、捲到頂端（「查看」與頁首搜尋共用）。 */
  const viewStock = useCallback(
    (code: string, extra?: ViewExtra) => {
      setSelectedSymbol(code);
      setExtraSymbol(extra ? { code, market: extra.market, nameZh: extra.nameZh ?? null, nameEn: null } : null);
      selectMainTab('stock');
      window.scrollTo?.({ top: 0 });
    },
    [selectMainTab],
  );

  /** 從總覽前往「我的策略」，可帶著範本或要編輯的策略 */
  const [alertsOpenNew, setAlertsOpenNew] = useState(0);
  const [incomingEdit, setIncomingEdit] = useState<IncomingEdit | null>(null);
  const clearIncomingEdit = useCallback(() => setIncomingEdit(null), []);
  const goEditStrategy = useCallback(
    (incoming: IncomingEdit | null) => {
      setIncomingEdit(incoming);
      selectMainTab('myStrategy');
      window.scrollTo?.({ top: 0 });
    },
    [selectMainTab],
  );

  /** 加入自選股。失敗時顯示錯誤並回傳 false；成功不會自動選取，由呼叫端決定要不要切過去。 */
  const handleAdd = useCallback(
    async (market: 'TW' | 'US', entry: SymbolRef): Promise<boolean> => {
      try {
        setActionError(null);
        await addSymbol({ code: entry.code, market, nameZh: entry.nameZh, nameEn: entry.nameEn });
        await refresh();
        return true;
      } catch (e) {
        setActionError(e instanceof Error ? e.message : String(e));
        return false;
      }
    },
    [refresh],
  );

  // 頁首搜尋、自選股清單的「新增標的」：加入後直接看那一檔
  const handleAddAndView = useCallback(
    async (market: 'TW' | 'US', entry: SymbolRef) => {
      if (await handleAdd(market, entry)) viewStock(entry.code);
    },
    [handleAdd, viewStock],
  );

  // 每日選股的「＋加自選」：加入後留在清單，按鈕變成「查看」
  const handleAddFromScreener = useCallback(
    async (market: 'TW' | 'US', entry: SymbolRef) => {
      if (await handleAdd(market, entry)) showToast('已加入自選股');
    },
    [handleAdd, showToast],
  );

  const handleRemove = useCallback(
    async (market: 'TW' | 'US', code: string) => {
      try {
        setActionError(null);
        await removeSymbol(market, code);
        await refresh();
      } catch (e) {
        setActionError(e instanceof Error ? e.message : String(e));
      }
    },
    [refresh],
  );

  const twMarketState = useMemo(() => getTwMarketState(lastUpdated ?? new Date()), [lastUpdated]);
  const usMarketState = useMemo(() => getUsMarketState(lastUpdated ?? new Date()), [lastUpdated]);
  const trackedMatch = trackedSymbols.find((s) => s.code === selectedSymbol) ?? null;
  const selectedTracked = trackedMatch ?? (extraSymbol?.code === selectedSymbol ? extraSymbol : null);
  const selectedQuote = quotes.find((q) => q.symbol === selectedSymbol) ?? null;
  const quotesDisconnected = useQuoteDisconnected(quotesLoadedAt);

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>台美股儀表板</h1>
        <GlobalSearch
          twReference={TW_REFERENCE}
          usReference={US_REFERENCE}
          trackedSymbols={trackedSymbols}
          onSelectExisting={viewStock}
          onAddNew={handleAddAndView}
        />
        <div className="market-status-chips">
          <span className={`market-status-chip ${twMarketState === 'OPEN' ? 'open' : ''}`}>台股 {marketStateLabel(twMarketState)}</span>
          <span className={`market-status-chip ${usMarketState === 'OPEN' ? 'open' : ''}`}>美股 {marketStateLabel(usMarketState)}</span>
        </div>
        <div className="header-actions">
          <span className="timestamp">
            <ClockIcon /> 每 30 秒自動更新
          </span>
          <SettingsPopover />
          <button type="button" className="refresh-button is-secondary" aria-label="重新抓取資料" onClick={handleRunAll} disabled={busy} title="報價每 30 秒自動更新，不用常按。這個按鈕會重新抓取報價與各項資料；不會重跑每日選股">
            <RefreshIcon size={16} className={busy ? 'spin' : ''} /> <span className="refresh-button-text">重新抓取資料</span>
          </button>
        </div>
      </header>

      {actionError && (
        <div className="error-banner">
          <AlertIcon size={15} /> {actionError}
        </div>
      )}

      <nav className="main-tabs" role="tablist" aria-label="主分頁">
        {MAIN_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={mainTab === t.key}
            className={`main-tab ${mainTab === t.key ? 'active' : ''}`}
            onClick={() => selectMainTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="tab-page" role="tabpanel" aria-label="總覽" hidden={mainTab !== 'overview'}>
        <OverviewPanel
          trackedSymbols={trackedSymbols}
          onSelect={viewStock}
          onAdd={handleAddFromScreener}
          onEdit={goEditStrategy}
          today={{
            quotes,
            macroHistory,
            usMacroHistory,
            loading: initialLoading,
            macroStatus: status.macro ?? status.usMacro,
            onGoScreener: () => selectMainTab('screener'),
            onGoAlerts: (openNew) => {
              if (openNew) setAlertsOpenNew((n) => n + 1);
              selectMainTab('alerts');
            },
          }}
        />
      </div>

      <div className="layout" role="tabpanel" aria-label="個股" hidden={mainTab !== 'stock'}>
        <aside className="layout-left">
          <WatchlistPanel
            trackedSymbols={trackedSymbols}
            quotes={quotes}
            disconnected={quotesDisconnected}
            selectedSymbol={selectedSymbol}
            onSelect={viewStock}
            onAdd={handleAddAndView}
            onRemove={handleRemove}
            twReference={TW_REFERENCE}
            usReference={US_REFERENCE}
            showToast={showToast}
            loading={initialLoading}
          />
        </aside>

        <main className="layout-right" id="stock-content">
          {selectedTracked ? (
            <StockHeader
              symbol={selectedTracked}
              quote={selectedQuote}
              disconnected={quotesDisconnected}
              standardScore={standardScore}
              onAddToWatchlist={
                trackedMatch
                  ? undefined
                  : () => handleAdd(selectedTracked.market, { code: selectedTracked.code, nameZh: selectedTracked.nameZh ?? selectedTracked.code })
              }
            />
          ) : (
            <div className="panel">
              <p className="empty">{initialLoading ? '載入中…' : '目前沒有可顯示的標的，先到左側新增一檔'}</p>
            </div>
          )}

          <div className="grid">
            <TrendPanel
              symbol={selectedSymbol}
              priceHistory={priceHistory}
              fallbackHistory={history}
              loading={initialLoading}
              status={status.price}
            />
            <ScorePanel score={standardScore} loading={initialLoading} status={status.score} />
          </div>

          <div className="grid">
            <FundamentalChipTabs
              symbol={selectedSymbol}
              market={selectedMarket}
              chipHistory={chipHistory}
              fundamentalHistory={fundamentalHistory}
              usChipHistory={usChipHistory}
              usFundamentalHistory={usFundamentalHistory}
              loading={initialLoading}
              status={status.fundamentalChip}
            />
            <BacktestPanel symbol={selectedSymbol} market={selectedMarket} result={backtestResult} loading={initialLoading} status={status.backtest} />
          </div>

          <p className="disclaimer">本頁評分與回測由公開資料自動計算，僅供參考，不構成投資建議。報價可能延遲。</p>
        </main>
      </div>

      {visitedTabs.has('screener') && (
        <div className="tab-page" role="tabpanel" aria-label="每日選股" hidden={mainTab !== 'screener'}>
          <ScreenerPanel trackedSymbols={trackedSymbols} onSelect={viewStock} onAdd={handleAddFromScreener} />
        </div>
      )}
      {visitedTabs.has('myStrategy') && (
        <div className="tab-page" role="tabpanel" aria-label="我的策略" hidden={mainTab !== 'myStrategy'}>
          <MyStrategyPanel incoming={incomingEdit} onIncomingConsumed={clearIncomingEdit} />
        </div>
      )}
      {visitedTabs.has('alerts') && (
        <div className="tab-page" role="tabpanel" aria-label="條件通知" hidden={mainTab !== 'alerts'}>
          <SmartOrderPanel trackedSymbols={trackedSymbols} showToast={showToast} openNew={alertsOpenNew} />
        </div>
      )}

      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}

export default App;
