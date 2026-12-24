import { useState } from 'react';
import { DIMENSION_LABEL } from '../dimensionLabels';
import { useColorConvention } from '../hooks/useColorConvention';
import { DIRECTION_LABEL, EXCHANGE_LABEL, formatPrice, formatScore, formatTargetPct, isStale } from '../screenerFormat';
import type { ScreenerDirection, ScreenerSignal, SignalList, SymbolRef, TrackedSymbol } from '../types';
import { ChevronIcon } from './Icons';
import { Term } from './Glossary';
import type { ViewExtra } from '../types';
import { SkeletonLines } from './Skeleton';

interface Props {
  signals: SignalList | null;
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  trackedSymbols: TrackedSymbol[];
  onSelect: (code: string, extra?: ViewExtra) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => unknown;
}

export function ScreenerSignals({ signals, loading, failed, onRetry, trackedSymbols, onSelect, onAdd }: Props) {
  const [addingCode, setAddingCode] = useState<string | null>(null);

  if (!signals) {
    if (loading) return <SkeletonLines count={5} />;
    return (
      <div className="screener-load-error" role="alert">
        <p>今日清單載入失敗，請稍後再試。</p>
        <button type="button" onClick={onRetry}>
          重新載入
        </button>
      </div>
    );
  }

  const tracked = new Set(trackedSymbols.filter((s) => s.market === 'TW').map((s) => s.code));

  /** 點卡片：直接看這一檔，不加自選 */
  const open = (signal: ScreenerSignal) => onSelect(signal.code, { market: signal.market, nameZh: signal.name });

  const pick = async (signal: ScreenerSignal) => {
    if (tracked.has(signal.code)) {
      open(signal);
      return;
    }
    setAddingCode(signal.code);
    try {
      await onAdd(signal.market, { code: signal.code, nameZh: signal.name });
    } finally {
      setAddingCode(null);
    }
  };

  const { dataDate, lastRun } = signals;
  const runFailed = lastRun?.status === 'FAILED' || lastRun?.status === 'EXPIRED';
  const updating = lastRun?.status === 'WAITING_SOURCE' || lastRun?.status === 'RUNNING';

  return (
    <div>
      {failed && (
        <p className="screener-notice" role="status">
          更新失敗，顯示上次載入的內容。
        </p>
      )}
      {runFailed && (
        <p className="screener-notice" role="status">
          {dataDate ? `最近一次更新失敗，顯示 ${dataDate} 的結果` : '最近一次更新失敗'}
        </p>
      )}
      {updating && (
        <p className="screener-notice screener-notice-info" role="status">
          資料更新中
        </p>
      )}
      {dataDate && isStale(dataDate) && (
        <p className="screener-notice" role="status">
          資料可能已過期
        </p>
      )}

      {dataDate === null ? (
        <p className="empty">尚未有篩選結果</p>
      ) : (
        <>
          <p className="screener-meta">
            <span>資料日期 {dataDate}</span>
            {signals.strategyVersion && <span>策略版本 {signals.strategyVersion}</span>}
            <span>
              掃描 {signals.scannedCount.toLocaleString('zh-TW')} 檔（上市 {signals.scannedByMarket.TWSE.toLocaleString('zh-TW')}、上櫃{' '}
              {signals.scannedByMarket.TPEX.toLocaleString('zh-TW')}）
            </span>
          </p>
          {signals.strategyVersion && signals.strategyVersion !== 'v1' && (
            <p className="screener-notice screener-notice-info" role="note">
              依策略 {signals.strategyVersion} 計算，可能和個股評分不同
            </p>
          )}
          <div className="screener-columns">
            <SignalColumn direction="LONG" items={signals.long} tracked={tracked} addingCode={addingCode} onPick={pick} onOpen={open} />
            <SignalColumn direction="SHORT" items={signals.short} tracked={tracked} addingCode={addingCode} onPick={pick} onOpen={open} />
          </div>
        </>
      )}

      <p className="screener-disclaimer">{signals.disclaimer}</p>
    </div>
  );
}

interface ColumnProps {
  direction: ScreenerDirection;
  items: ScreenerSignal[];
  tracked: Set<string>;
  addingCode: string | null;
  onPick: (signal: ScreenerSignal) => void;
  onOpen: (signal: ScreenerSignal) => void;
}

function SignalColumn({ direction, items, tracked, addingCode, onPick, onOpen }: ColumnProps) {
  const { colors } = useColorConvention();
  const [openCode, setOpenCode] = useState<string | null>(null);
  const color = direction === 'LONG' ? colors.up : colors.down;
  const label = DIRECTION_LABEL[direction];

  return (
    <section className="screener-column" aria-label={`${label}清單`}>
      <h3 style={{ color }}>{label}</h3>
      {items.length === 0 ? (
        <p className="empty">今日沒有符合條件的標的</p>
      ) : (
        <ol className="screener-list">
          {items.map((s, i) => (
            <li key={s.code} className="screener-card">
              <div className="screener-pick">
                <button type="button" className="screener-open" onClick={() => onOpen(s)} aria-label={`查看 ${s.code} ${s.name}`}>
                  <span className="screener-rank">{s.rank}</span>
                  <span className="symbol-main">{s.code}</span>
                  <span className="screener-name">{s.name}</span>
                  <span className="result-tag">{EXCHANGE_LABEL[s.exchange] ?? s.exchange}</span>
                </button>
                {isTied(items, i) && <span className="screener-tie">同分，依中期分數排序</span>}
                <button type="button" className="screener-pick-action" onClick={() => onPick(s)} disabled={addingCode !== null}>
                  {tracked.has(s.code) ? '查看' : addingCode === s.code ? '加入中…' : '＋ 加自選'}
                </button>
              </div>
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
                <div>
                  <dt>
                    <Term term="目標幅度" />
                  </dt>
                  <dd className="tabular-nums">{formatTargetPct(s.expectedMovePct, direction)}</dd>
                </div>
              </dl>
              <button
                type="button"
                className="link-button screener-reasons-toggle"
                aria-expanded={openCode === s.code}
                onClick={() => setOpenCode(openCode === s.code ? null : s.code)}
              >
                <ChevronIcon size={12} open={openCode === s.code} /> 理由
              </button>
              {openCode === s.code && (
                <ul className="screener-reasons">
                  {s.dimensions.map((d) => (
                    <li key={d.dimension}>
                      <strong>{DIMENSION_LABEL[d.dimension] ?? d.dimension}</strong>{' '}
                      <span className="tabular-nums">{formatScore(d.score)}</span> {d.rationale}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** 同方向、短期分數四捨五入到 2 位和上一名或下一名相同，就算同分。 */
export function isTied(items: ScreenerSignal[], i: number): boolean {
  const r = (n: number) => Number(n.toFixed(2));
  const cur = r(items[i].shortScore);
  return (i > 0 && r(items[i - 1].shortScore) === cur) || (i < items.length - 1 && r(items[i + 1].shortScore) === cur);
}
