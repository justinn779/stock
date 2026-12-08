import { useCallback, useEffect, useState } from 'react';
import './App.css';
import { fetchQuoteHistory, fetchQuotes, fetchRecommendations, runIngestion, runSignals } from './api';
import { AlertIcon, ClockIcon, RefreshIcon } from './components/Icons';
import { PriceChart } from './components/PriceChart';
import { QuoteTable } from './components/QuoteTable';
import { RecommendationCard } from './components/RecommendationCard';
import type { QuoteSummary, Recommendation } from './types';

function App() {
  const [quotes, setQuotes] = useState<QuoteSummary[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [history, setHistory] = useState<QuoteSummary[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setError(null);
      const [quoteList, recoList] = await Promise.all([fetchQuotes(), fetchRecommendations()]);
      setQuotes(quoteList);
      setRecommendations(recoList);
      setLastUpdated(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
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

  const handleRunAll = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await runIngestion();
      await runSignals();
      await refresh();
      if (selectedSymbol) {
        setHistory(await fetchQuoteHistory(selectedSymbol));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [refresh, selectedSymbol]);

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
        <QuoteTable title="台股" badge="TW" quotes={twQuotes} selectedSymbol={selectedSymbol} onSelect={setSelectedSymbol} />
        <QuoteTable title="美股" badge="US" quotes={usQuotes} selectedSymbol={selectedSymbol} onSelect={setSelectedSymbol} />
      </div>

      <div className="grid">
        <PriceChart symbol={selectedSymbol} history={history} />
        <RecommendationCard recommendation={selectedRecommendation} quote={selectedQuote} />
      </div>
    </div>
  );
}

export default App;
