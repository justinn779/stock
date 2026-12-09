import { useCallback, useEffect, useState } from 'react';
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
  fetchRecommendations,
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
import { ChipPanel } from './components/ChipPanel';
import { FundamentalPanel } from './components/FundamentalPanel';
import { MacroPanel } from './components/MacroPanel';
import { PriceChart } from './components/PriceChart';
import { QuoteTable } from './components/QuoteTable';
import { RecommendationCard } from './components/RecommendationCard';
import { StandardScorePanel } from './components/StandardScorePanel';
import { UsChipPanel } from './components/UsChipPanel';
import { UsFundamentalPanel } from './components/UsFundamentalPanel';
import { UsMacroPanel } from './components/UsMacroPanel';
import twSymbolsData from './data/twSymbols.json';
import usSymbolsData from './data/usSymbols.json';
import type {
  BacktestResult,
  ChipMetric,
  FundamentalMetric,
  MacroIndicator,
  PriceHistoryBar,
  QuoteSummary,
  Recommendation,
  StandardScore,
  SymbolRef,
  TrackedSymbol,
  UsChipMetric,
  UsFundamentalMetric,
  UsMacroIndicator,
} from './types';

const TW_REFERENCE: SymbolRef[] = twSymbolsData;
const US_REFERENCE: SymbolRef[] = usSymbolsData;

function App() {
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [trackedSymbols, setTrackedSymbols] = useState<TrackedSymbol[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [history, setHistory] = useState<QuoteSummary[]>([]);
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
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [quoteRes, recoRes, symbolRes, macroRes, usMacroRes] = await Promise.allSettled([
      fetchQuotes(),
      fetchRecommendations(),
      fetchSymbols(),
      fetchMacroHistory(),
      fetchUsMacroHistory(),
    ]);
    const errors: string[] = [];
    const describe = (e: unknown) => (e instanceof Error ? e.message : String(e));
    if (quoteRes.status === 'fulfilled') setQuotes(quoteRes.value);
    else errors.push(describe(quoteRes.reason));
    if (recoRes.status === 'fulfilled') setRecommendations(recoRes.value);
    else errors.push(describe(recoRes.reason));
    if (symbolRes.status === 'fulfilled') setTrackedSymbols(symbolRes.value);
    else errors.push(describe(symbolRes.reason));
    if (macroRes.status === 'fulfilled') setMacroHistory(macroRes.value);
    else errors.push(describe(macroRes.reason));
    if (usMacroRes.status === 'fulfilled') setUsMacroHistory(usMacroRes.value);
    else errors.push(describe(usMacroRes.reason));
    setError(errors.length > 0 ? errors.join('；') : null);
    setLastUpdated(new Date());
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!selectedSymbol) {
      setHistory([]);
      return;
    }
    fetchQuoteHistory(selectedSymbol)
      .then(setHistory)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [selectedSymbol]);

  const selectedMarket = trackedSymbols.find((s) => s.code === selectedSymbol)?.market ?? null;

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
      .then(setPriceHistory)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    fetchBacktest(selectedSymbol)
      .then(setBacktestResult)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    fetchStandardScore(selectedSymbol, selectedMarket as 'TW' | 'US')
      .then(setStandardScore)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    if (selectedMarket === 'TW') {
      setUsChipHistory([]);
      setUsFundamentalHistory([]);
      fetchChipHistory(selectedSymbol)
        .then(setChipHistory)
        .catch((e) => setError(e instanceof Error ? e.message : String(e)));
      fetchFundamentalHistory(selectedSymbol)
        .then(setFundamentalHistory)
        .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    } else {
      setChipHistory([]);
      setFundamentalHistory([]);
      fetchUsChipHistory(selectedSymbol)
        .then(setUsChipHistory)
        .catch((e) => setError(e instanceof Error ? e.message : String(e)));
      fetchUsFundamentalHistory(selectedSymbol)
        .then(setUsFundamentalHistory)
        .catch((e) => setError(e instanceof Error ? e.message : String(e)));
    }
  }, [selectedSymbol, selectedMarket]);

  const handleRunAll = useCallback(async () => {
    setBusy(true);
    setError(null);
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
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [refresh, selectedSymbol, selectedMarket]);

  const handleAdd = useCallback(
    async (market: 'TW' | 'US', entry: SymbolRef) => {
      try {
        setError(null);
        await addSymbol({ code: entry.code, market, nameZh: entry.nameZh, nameEn: entry.nameEn });
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [refresh],
  );

  const handleRemove = useCallback(
    async (market: 'TW' | 'US', code: string) => {
      try {
        setError(null);
        await removeSymbol(market, code);
        if (selectedSymbol === code) {
          setSelectedSymbol(null);
        }
        await refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    },
    [refresh, selectedSymbol],
  );

  const twTracked = trackedSymbols.filter((s) => s.market === 'TW');
  const usTracked = trackedSymbols.filter((s) => s.market === 'US');
  const twQuotes = quotes.filter((q) => q.market === 'TW');
  const usQuotes = quotes.filter((q) => q.market === 'US');
  const selectedRecommendation = recommendations.find((r) => r.symbol === selectedSymbol) ?? null;
  const selectedQuote = quotes.find((q) => q.symbol === selectedSymbol) ?? null;

  return (
    <div className="dashboard">
      <header className="dashboard-header">
        <h1>台美股儀表板</h1>
        <div className="header-actions">
          {lastUpdated && (
            <span className="timestamp">
              <ClockIcon /> {lastUpdated.toLocaleTimeString('zh-TW')}
            </span>
          )}
          <button type="button" className="icon-button" onClick={handleRunAll} disabled={busy} title="抓取報價並重新計算建議">
            <RefreshIcon size={18} className={busy ? 'spin' : ''} />
          </button>
        </div>
      </header>

      {error && (
        <div className="error-banner">
          <AlertIcon size={15} /> {error}
        </div>
      )}

      <div className="grid">
        <MacroPanel history={macroHistory} />
        <UsMacroPanel history={usMacroHistory} />
      </div>

      <div className="grid">
        <QuoteTable
          title="台股"
          badge="TW"
          trackedSymbols={twTracked}
          quotes={twQuotes}
          referenceList={TW_REFERENCE}
          selectedSymbol={selectedSymbol}
          onSelect={setSelectedSymbol}
          onAdd={(entry) => handleAdd('TW', entry)}
          onRemove={(code) => handleRemove('TW', code)}
        />
        <QuoteTable
          title="美股"
          badge="US"
          trackedSymbols={usTracked}
          quotes={usQuotes}
          referenceList={US_REFERENCE}
          selectedSymbol={selectedSymbol}
          onSelect={setSelectedSymbol}
          onAdd={(entry) => handleAdd('US', entry)}
          onRemove={(code) => handleRemove('US', code)}
        />
      </div>

      <div className="grid">
        <PriceChart symbol={selectedSymbol} history={history} priceHistory={priceHistory} />
        <RecommendationCard recommendation={selectedRecommendation} quote={selectedQuote} />
      </div>

      <div className="grid">
        <StandardScorePanel score={standardScore} />
      </div>

      <div className="grid">
        {selectedMarket === 'US' ? (
          <>
            <UsChipPanel symbol={selectedSymbol} market={selectedMarket} history={usChipHistory} />
            <UsFundamentalPanel symbol={selectedSymbol} market={selectedMarket} history={usFundamentalHistory} />
          </>
        ) : (
          <>
            <ChipPanel symbol={selectedSymbol} market={selectedMarket} history={chipHistory} />
            <FundamentalPanel symbol={selectedSymbol} market={selectedMarket} history={fundamentalHistory} />
          </>
        )}
      </div>

      <div className="grid">
        <BacktestPanel symbol={selectedSymbol} market={selectedMarket} result={backtestResult} />
      </div>
    </div>
  );
}

export default App;
