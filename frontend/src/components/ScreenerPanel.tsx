import { useCallback, useEffect, useState } from 'react';
import { fetchScreenerSignals } from '../api';
import type { SignalList, SymbolRef, TrackedSymbol, ViewExtra } from '../types';
import { AlertIcon, TrendIcon } from './Icons';
import { ScreenerPredictions } from './ScreenerPredictions';
import { ScreenerSignals } from './ScreenerSignals';
import { ScreenerStrategy } from './ScreenerStrategy';

// 清單一天只變一次，不需要跟著首頁的 30 秒更新頻率。
const SIGNALS_REFRESH_MS = 10 * 60_000;

const TABS = [
  { key: 'signals', label: '今日清單' },
  { key: 'predictions', label: '歷史結果' },
  { key: 'strategy', label: '選股策略' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

interface Props {
  trackedSymbols: TrackedSymbol[];
  /** 「查看」：由 App 切到個股頁並選取該檔 */
  onSelect: (code: string, extra?: ViewExtra) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => unknown;
}

export function ScreenerPanel({ trackedSymbols, onSelect, onAdd }: Props) {
  const [tab, setTab] = useState<TabKey>('signals');
  // 開過的子分頁用 hidden 保留，切回來時篩選條件不會被重設
  const [visited, setVisited] = useState<Set<TabKey>>(() => new Set<TabKey>(['signals']));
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

  const selectTab = (key: TabKey) => {
    setTab(key);
    setVisited((v) => (v.has(key) ? v : new Set(v).add(key)));
  };

  return (
    <div className="panel screener-panel">
      <h2>
        <TrendIcon size={16} /> 每日選股
      </h2>
      <p className="tab-intro">每個交易日收盤後，從全部上市、上櫃普通股選出短期評分最強的標的，偏多、偏空各最多 5 檔。</p>

      <div className="segment-tabs" role="tablist" aria-label="每日選股分頁">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={t.key === tab}
            className={`segment-tab ${t.key === tab ? 'active' : ''}`}
            onClick={() => selectTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div hidden={tab !== 'signals'}>
        {/* 成績警示放在所有收合區外面，載入失敗、沒有資料時也要看得到 */}
        <p className="screener-performance-warning" role="note">
          <AlertIcon size={15} /> <span>過去一年回測為虧損，僅供觀察</span>
        </p>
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
      </div>
      {visited.has('predictions') && (
        <div hidden={tab !== 'predictions'}>
          <ScreenerPredictions />
        </div>
      )}
      {visited.has('strategy') && (
        <div hidden={tab !== 'strategy'}>
          <ScreenerStrategy />
        </div>
      )}
    </div>
  );
}
