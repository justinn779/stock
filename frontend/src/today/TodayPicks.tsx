import { useCallback, useEffect, useState } from 'react';
import { fetchScreenerSignals } from '../api';
import { SkeletonLines } from '../components/Skeleton';
import { useColorConvention } from '../hooks/useColorConvention';
import { plainSummary } from '../plainSummary';
import { taipeiToday } from '../screenerFormat';
import type { ScreenerSignal, SignalList, ViewExtra } from '../types';
import { fmtMonthDay } from './todayFormat';

/** 清單通常在交易日晚上產生完成（003 自動觸發調整後由 PM 告知再改）。 */
export const PICKS_USUALLY_READY = '通常交易日晚上完成';

interface Props {
  onSelect: (code: string, extra?: ViewExtra) => void;
  onGoScreener: () => void;
}

/** 沒有清單時，依最近一次執行的狀態說明原因。 */
export function emptyReason(lastRun: SignalList['lastRun']): string {
  switch (lastRun?.status) {
    case 'WAITING_SOURCE':
      return '證交所資料還沒公布，晚一點會自動再試。';
    case 'NON_TRADING_DAY':
      return '今天不是交易日。';
    case 'EXPIRED':
    case 'FAILED':
      return '這一天沒有產生清單。';
    default:
      return `今天的清單還在產生，${PICKS_USUALLY_READY}。`;
  }
}

export function TodayPicks({ onSelect, onGoScreener }: Props) {
  const { colors } = useColorConvention();
  const [signals, setSignals] = useState<SignalList | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    fetchScreenerSignals()
      .then(setSignals)
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const card = (s: ScreenerSignal, dir: 'LONG' | 'SHORT') => (
    <li key={s.code}>
      <button type="button" className="today-row today-pick" onClick={() => onSelect(s.code, { market: 'TW', nameZh: s.name })}>
        <span className="symbol-main">{s.code}</span>
        <span className="today-row-name">{s.name}</span>
        <span className="tabular-nums" style={{ color: dir === 'LONG' ? colors.up : colors.down }}>
          {s.shortScore >= 0 ? '+' : ''}
          {s.shortScore.toFixed(2)}
        </span>
        <span className="today-pick-reason">{plainSummary({ action: dir === 'LONG' ? 'BUY' : 'SELL', dimensions: s.dimensions })}</span>
      </button>
    </li>
  );

  let body;
  if (failed && !signals) {
    body = (
      <p className="ms-field-error" role="alert">
        載入失敗。
        <button type="button" className="ms-link-btn" onClick={load}>
          重試
        </button>
      </p>
    );
  } else if (!signals) body = <SkeletonLines count={3} />;
  else if (!signals.dataDate) body = <p className="empty">{emptyReason(signals.lastRun)}</p>;
  else {
    const longs = signals.long.slice(0, 3);
    const shorts = signals.short.slice(0, 3);
    const old = signals.dataDate !== taipeiToday();
    body = (
      <>
        {signals.lastRun?.status === 'NON_TRADING_DAY' && <p className="ms-hint">今天不是交易日，下面是上一個交易日的清單。</p>}
        {old && signals.lastRun?.status !== 'NON_TRADING_DAY' && <p className="ms-hint">{emptyReason(signals.lastRun)}</p>}
        <div className="today-movers">
          <div>
            <h4 style={{ color: colors.up }}>偏多</h4>
            {longs.length === 0 ? <p className="empty">今天沒有符合條件的標的</p> : <ul>{longs.map((s) => card(s, 'LONG'))}</ul>}
          </div>
          <div>
            <h4 style={{ color: colors.down }}>偏空</h4>
            {shorts.length === 0 ? <p className="empty">今天沒有符合條件的標的</p> : <ul>{shorts.map((s) => card(s, 'SHORT'))}</ul>}
          </div>
        </div>
      </>
    );
  }

  return (
    <section className="panel today-picks" aria-label="今天的選股摘要">
      <h3>
        <button type="button" className="link-button today-title-link" onClick={onGoScreener}>
          今天的選股 ›
        </button>
        {signals?.dataDate && signals.dataDate !== taipeiToday() && <span className="today-date">資料日期 {fmtMonthDay(signals.dataDate)}</span>}
      </h3>
      {body}
    </section>
  );
}
