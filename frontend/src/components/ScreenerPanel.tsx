import { useCallback, useEffect, useState } from 'react';
import { fetchScreenerSignals } from '../api';
import type { SignalList, SymbolRef, TrackedSymbol } from '../types';
import { TrendIcon } from './Icons';
import { ScreenerPredictions } from './ScreenerPredictions';
import { ScreenerSignals } from './ScreenerSignals';
import { ScreenerStrategy } from './ScreenerStrategy';

// 清單一天只變一次，不需要跟著首頁的 30 秒更新頻率。
const SIGNALS_REFRESH_MS = 10 * 60_000;

const TABS = [
  { key: 'signals', label: '今日訊號' },
  { key: 'predictions', label: '預測紀錄' },
  { key: 'strategy', label: '策略' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

interface Props {
  trackedSymbols: TrackedSymbol[];
  onSelect: (code: string) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => void | Promise<void>;
}

export function ScreenerPanel({ trackedSymbols, onSelect, onAdd }: Props) {
  const [tab, setTab] = useState<TabKey>('signals');
  const [signals, setSignals] = useState<SignalList | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      setSignals(await fetchScreenerSignals());
      setFailed(false);
    } catch {
      // 保留上一次成功的內容，只標示更新失敗
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, SIGNALS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <div className="panel screener-panel">
      <h2>
        <TrendIcon size={16} /> 全市場訊號篩選
      </h2>

      <div className="segment-tabs" role="tablist" aria-label="訊號篩選分頁">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={t.key === tab}
            className={`segment-tab ${t.key === tab ? 'active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'signals' ? (
        <ScreenerSignals
          signals={signals}
          loading={loading}
          failed={failed}
          onRetry={() => {
            setLoading(true);
            load();
          }}
          trackedSymbols={trackedSymbols}
          onSelect={onSelect}
          onAdd={onAdd}
        />
      ) : tab === 'predictions' ? (
        <ScreenerPredictions />
      ) : (
        <ScreenerStrategy />
      )}
    </div>
  );
}
