import { useColorConvention } from '../hooks/useColorConvention';
import { changeColor } from '../quoteFormat';
import type { QuoteSummary, TrackedSymbol, ViewExtra } from '../types';
import { fmtChangePct, pickMovers } from './todayFormat';

interface Props {
  trackedSymbols: TrackedSymbol[];
  quotes: QuoteSummary[];
  loading: boolean;
  onSelect: (code: string, extra?: ViewExtra) => void;
}

export function TodayWatchlist({ trackedSymbols, quotes, loading, onSelect }: Props) {
  const { colors } = useColorConvention();
  const m = pickMovers(quotes);

  const row = (qs: QuoteSummary) => (
    <li key={qs.symbol}>
      <button type="button" className="today-row" onClick={() => onSelect(qs.symbol)}>
        <span className="symbol-main">{qs.market === 'TW' ? qs.symbol : (qs.nameZh ?? qs.symbol)}</span>
        <span className="today-row-name">{qs.market === 'TW' ? (qs.nameZh ?? '') : qs.symbol}</span>
        <span className="tabular-nums today-row-change" style={{ color: changeColor(qs.changePct, colors) }}>
          {fmtChangePct(qs.changePct as number)}
        </span>
      </button>
    </li>
  );

  let body;
  if (loading && trackedSymbols.length === 0) body = <p className="empty">載入中…</p>;
  else if (trackedSymbols.length === 0) body = <p className="empty">還沒有自選股，用上面的搜尋加入。</p>;
  else if (m.withChange === 0) body = <p className="empty">目前沒有報價。</p>;
  else
    body = (
      <div className="today-movers">
        <div>
          <h4>漲幅前 {m.gainers.length || 3}</h4>
          {m.gainers.length === 0 ? <p className="empty">今天沒有上漲的</p> : <ul>{m.gainers.map(row)}</ul>}
        </div>
        <div>
          <h4>跌幅前 {m.losers.length || 3}</h4>
          {m.losers.length === 0 ? <p className="empty">今天沒有下跌的</p> : <ul>{m.losers.map(row)}</ul>}
        </div>
      </div>
    );

  return (
    <section className="panel today-watchlist" aria-label="自選股今天">
      <h3>自選股今天</h3>
      {body}
      {m.warned.length > 0 && (
        <p className="quote-warning today-warn" role="note">
          報價可能過期：{m.warned.join('、')}
        </p>
      )}
    </section>
  );
}
