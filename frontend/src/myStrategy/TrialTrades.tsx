import { useCallback, useState } from 'react';
import { fetchTrialTrades } from '../api';
import { EXIT_REASON_LABEL, TRADE_STATUS_LABEL, fmtNumber, fmtPct, sign } from './format';
import type { TrialTrade, TrialTradePage } from './types';

const PAGE_SIZE = 20;

function money(v: number | null): string {
  if (v === null) return '—';
  const text = Math.abs(Math.round(v)).toLocaleString('zh-TW');
  return v < 0 ? `−${text} 元` : v > 0 ? `+${text} 元` : '0 元';
}

function TradeCard({ t }: { t: TrialTrade }) {
  const tone = sign(t.netReturnPct);
  return (
    <li className="ms-trade">
      <div className="ms-trade-head">
        <strong>
          {t.code} {t.name}
        </strong>
        <span className="ms-chip">{t.direction === 'LONG' ? '偏多' : '偏空'}</span>
        <span className="ms-chip">{TRADE_STATUS_LABEL[t.status] ?? t.status}</span>
      </div>
      <dl className="ms-trade-grid">
        <div>
          <dt>選出日</dt>
          <dd>
            {t.dataDate}（第 {t.rank} 名）
          </dd>
        </div>
        <div>
          <dt>買進</dt>
          <dd>{t.entryDate ? `${t.entryDate}，${fmtNumber(t.entryPrice)}` : '—'}</dd>
        </div>
        <div>
          <dt>賣出</dt>
          <dd>{t.exitDate ? `${t.exitDate}，${fmtNumber(t.exitPrice)}` : t.status === 'OPEN' ? '尚未賣出' : '—'}</dd>
        </div>
        <div>
          <dt>賣出原因</dt>
          <dd>{t.exitReason ? EXIT_REASON_LABEL[t.exitReason] ?? t.exitReason : '—'}</dd>
        </div>
        <div>
          <dt>持有天數</dt>
          <dd>{t.holdingDays === null ? '—' : `${t.holdingDays} 天`}</dd>
        </div>
        <div>
          <dt>股數</dt>
          <dd>{fmtNumber(t.shares)}</dd>
        </div>
        <div>
          <dt>報酬率（扣成本）</dt>
          <dd className={`ms-${tone}`}>{fmtPct(t.netReturnPct, true)}</dd>
        </div>
        <div>
          <dt>損益</dt>
          <dd className={`ms-${tone}`}>{money(t.profit)}</dd>
        </div>
      </dl>
    </li>
  );
}

/** 展開才讀取，分頁顯示。 */
export function TrialTrades({ trialId }: { trialId: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<TrialTradePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(
    async (n: number) => {
      setLoading(true);
      setFailed(false);
      try {
        setPage(await fetchTrialTrades(trialId, n, PAGE_SIZE));
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    },
    [trialId],
  );

  return (
    <details
      className="ms-trades"
      open={open}
      onToggle={(e) => {
        const next = (e.currentTarget as HTMLDetailsElement).open;
        setOpen(next);
        if (next && !page && !loading) void load(0);
      }}
    >
      <summary>逐筆明細</summary>
      {loading && !page && <p className="empty">讀取中…</p>}
      {failed && (
        <p className="ms-field-error" role="alert">
          明細讀取失敗。
          <button type="button" className="ms-link-btn" onClick={() => void load(page?.page ?? 0)}>
            重新讀取
          </button>
        </p>
      )}
      {page && page.items.length === 0 && <p className="empty">這次試算沒有任何選股紀錄</p>}
      {page && page.items.length > 0 && (
        <>
          <ul className="ms-trade-list">
            {page.items.map((t, i) => (
              <TradeCard key={`${t.dataDate}-${t.code}-${t.direction}-${i}`} t={t} />
            ))}
          </ul>
          <div className="ms-pager">
            <button type="button" className="ms-secondary" disabled={loading || page.page <= 0} onClick={() => void load(page.page - 1)}>
              上一頁
            </button>
            <span>
              第 {page.page + 1} / {Math.max(page.totalPages, 1)} 頁（共 {page.totalItems} 筆）
            </span>
            <button type="button" className="ms-secondary" disabled={loading || page.page + 1 >= page.totalPages} onClick={() => void load(page.page + 1)}>
              下一頁
            </button>
          </div>
        </>
      )}
    </details>
  );
}
