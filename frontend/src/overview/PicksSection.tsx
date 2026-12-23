import { useEffect, useState } from 'react';
import { fetchPicks, MyStrategyApiError } from '../api';
import { SkeletonLines } from '../components/Skeleton';
import { useColorConvention } from '../hooks/useColorConvention';
import { DIRECTION_LABEL, EXCHANGE_LABEL, formatPrice, formatScore } from '../screenerFormat';
import type { SymbolRef, TrackedSymbol } from '../types';
import type { Pick, Picks, StrategyInput } from '../myStrategy/types';

interface Props {
  strategy: StrategyInput;
  trackedSymbols: TrackedSymbol[];
  onSelect: (code: string) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => unknown;
  /** 載入完成（成功或失敗）時通知，讓下面的區塊開始載入 */
  onSettled: () => void;
}

type State = { kind: 'loading' } | { kind: 'ok'; picks: Picks } | { kind: 'not-ready' } | { kind: 'failed' };

export function PicksSection({ strategy, trackedSymbols, onSelect, onAdd, onSettled }: Props) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [addingCode, setAddingCode] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setState({ kind: 'loading' });
    fetchPicks(strategy)
      .then((picks) => alive && setState({ kind: 'ok', picks }))
      .catch((e) => alive && setState(e instanceof MyStrategyApiError && e.status === 503 ? { kind: 'not-ready' } : { kind: 'failed' }))
      .finally(() => alive && onSettled());
    return () => {
      alive = false;
    };
    // onSettled 是穩定的；strategy 變了就由外層換 key 重新掛載
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const tracked = new Set(trackedSymbols.filter((s) => s.market === 'TW').map((s) => s.code));

  const pick = async (p: Pick) => {
    if (tracked.has(p.code)) return onSelect(p.code);
    setAddingCode(p.code);
    try {
      await onAdd('TW', { code: p.code, nameZh: p.name });
    } finally {
      setAddingCode(null);
    }
  };

  if (state.kind === 'loading') return <SkeletonLines count={4} />;
  if (state.kind === 'not-ready') {
    return (
      <p className="ms-hint" role="status">
        資料準備中，請稍後再試。
        <button type="button" className="ms-link-btn" onClick={() => setAttempt((n) => n + 1)}>
          重試
        </button>
      </p>
    );
  }
  if (state.kind === 'failed') {
    return (
      <p className="ms-field-error" role="alert">
        今天的選股載入失敗。
        <button type="button" className="ms-link-btn" onClick={() => setAttempt((n) => n + 1)}>
          重新載入
        </button>
      </p>
    );
  }

  const { picks } = state;
  const showLong = strategy.direction !== 'SHORT';
  const showShort = strategy.direction !== 'LONG';
  const total = (showLong ? picks.long.length : 0) + (showShort ? picks.short.length : 0);
  return (
    <div>
      <p className="screener-meta">
        <span>資料日期 {picks.dataDate}</span>
        <span>符合資格 {picks.eligibleCount.toLocaleString('zh-TW')} 檔</span>
      </p>
      <p className="ms-hint">依你的策略計算，不含基本面和總經，所以可能和「每日選股」的清單不同。</p>
      {total === 0 ? (
        <p className="empty">今天沒有符合的股票。這是正常的結果，不代表出錯。</p>
      ) : (
        <div className="screener-columns">
          {showLong && <PickColumn direction="LONG" items={picks.long} tracked={tracked} addingCode={addingCode} onPick={pick} />}
          {showShort && <PickColumn direction="SHORT" items={picks.short} tracked={tracked} addingCode={addingCode} onPick={pick} />}
        </div>
      )}
      {picks.notes.length > 0 && (
        <ul className="ms-hint ov-notes">
          {picks.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      <p className="screener-disclaimer">{picks.disclaimer}</p>
    </div>
  );
}

interface ColumnProps {
  direction: 'LONG' | 'SHORT';
  items: Pick[];
  tracked: Set<string>;
  addingCode: string | null;
  onPick: (p: Pick) => void;
}

function PickColumn({ direction, items, tracked, addingCode, onPick }: ColumnProps) {
  const { colors } = useColorConvention();
  const color = direction === 'LONG' ? colors.up : colors.down;
  const label = DIRECTION_LABEL[direction];
  return (
    <section className="screener-column" aria-label={`${label}選股`}>
      <h3 style={{ color }}>{label}</h3>
      {items.length === 0 ? (
        <p className="empty">今天沒有符合的股票</p>
      ) : (
        <ol className="screener-list">
          {items.map((s) => (
            <li key={s.code} className="screener-card">
              <button type="button" className="screener-pick" onClick={() => onPick(s)} disabled={addingCode !== null}>
                <span className="screener-rank">{s.rank}</span>
                <span className="symbol-main">{s.code}</span>
                <span className="screener-name">{s.name}</span>
                <span className="result-tag">{EXCHANGE_LABEL[s.exchange] ?? s.exchange}</span>
                <span className="screener-pick-action">{tracked.has(s.code) ? '查看' : addingCode === s.code ? '加入中…' : '＋ 加自選'}</span>
              </button>
              <dl className="screener-fields">
                <div>
                  <dt>收盤價</dt>
                  <dd className="tabular-nums">{formatPrice(s.close)}</dd>
                </div>
                <div>
                  <dt>評分（短期）</dt>
                  <dd className="tabular-nums" style={{ color }}>
                    {formatScore(s.shortScore)}
                  </dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
