import { useEffect, useState } from 'react';
import { fetchScreenerPerformance, fetchScreenerPredictions } from '../api';
import { useColorConvention } from '../hooks/useColorConvention';
import { DIRECTION_LABEL, EXCHANGE_LABEL, REASON_LABEL, STATUS_LABEL, formatPct, formatPrice, formatSignedPct, formatTargetPct } from '../screenerFormat';
import type { Prediction, PredictionPage, ScreenerDirection, ScreenerPerformance, ScreenerStats } from '../types';
import { SkeletonLines } from './Skeleton';

const PAGE_SIZE = 30;

interface Loaded {
  key: string;
  page: PredictionPage;
  performance: ScreenerPerformance;
}

export function ScreenerPredictions() {
  const [direction, setDirection] = useState<ScreenerDirection | ''>('');
  const [version, setVersion] = useState('');
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const key = `${direction}|${version}|${page}`;

  useEffect(() => {
    // 快速切換條件時，丟掉較早送出、較晚回來的回應
    let stale = false;
    const filter = { direction: direction || undefined, strategyVersion: version || undefined };
    Promise.all([fetchScreenerPredictions(filter, page, PAGE_SIZE), fetchScreenerPerformance(filter)])
      .then(([predictions, performance]) => {
        if (stale) return;
        setLoaded({ key, page: predictions, performance });
        setFailedKey(null);
      })
      .catch(() => {
        if (!stale) setFailedKey(key);
      });
    return () => {
      stale = true;
    };
  }, [direction, version, page, attempt, key]);

  const failed = failedKey === key;
  const updating = !failed && loaded !== null && loaded.key !== key;

  return (
    <div>
      <div className="screener-filters">
        <label>
          方向
          <select
            className="select-input"
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value as ScreenerDirection | '');
              setPage(0);
            }}
          >
            <option value="">全部</option>
            <option value="LONG">偏多</option>
            <option value="SHORT">偏空</option>
          </select>
        </label>
        <label>
          策略版本
          <select
            className="select-input"
            value={version}
            onChange={(e) => {
              setVersion(e.target.value);
              setPage(0);
            }}
          >
            <option value="">全部</option>
            {loaded?.performance.strategyVersions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>

      {failed && (
        <div className="screener-notice" role="alert">
          {loaded ? '更新失敗，顯示上次載入的內容。' : '歷史結果載入失敗，請稍後再試。'}
          <button type="button" className="link-button" onClick={() => { setFailedKey(null); setAttempt((n) => n + 1); }}>
            重新載入
          </button>
        </div>
      )}
      {updating && (
        <p className="screener-notice screener-notice-info" role="status">
          載入中…
        </p>
      )}

      {!loaded ? (
        !failed && <SkeletonLines count={5} />
      ) : (
        <>
          <Summary stats={loaded.performance.summary} />
          <PredictionList data={loaded.page} performance={loaded.performance} />
          {loaded.page.totalPages > 1 && (
            <div className="screener-pager">
              <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page === 0 || updating}>
                上一頁
              </button>
              <span className="tabular-nums">
                第 {loaded.page.page + 1} / {loaded.page.totalPages} 頁（共 {loaded.page.totalItems} 筆）
              </span>
              <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page + 1 >= loaded.page.totalPages || updating}>
                下一頁
              </button>
            </div>
          )}
          <p className="screener-disclaimer">{loaded.performance.disclaimer}</p>
        </>
      )}
    </div>
  );
}

export function Summary({ stats, label = '累計成效' }: { stats: ScreenerStats; label?: string }) {
  return (
    <section className="screener-summary" aria-label={label}>
      <dl className="screener-fields">
        <Field label="實際成功率" value={formatPct(stats.successRate)} />
        <Field label="成功" value={stats.success} />
        <Field label="失敗" value={stats.failed} />
        <Field label="未達" value={stats.missed} />
        <Field label="無法判定" value={stats.undetermined} />
        <Field label="等待結果" value={stats.pending} />
        <Field label="平均漲跌幅（依預測方向）" value={formatSignedPct(stats.avgDirectionalChangePct)} />
      </dl>
      <p className="screener-hint">平均漲跌幅依預測方向計算，偏空時下跌為正。</p>
      <div className="screener-hit-rate">
        <span>碰到目標的比例（日線）：選出的股票／全市場</span>
        <strong className="tabular-nums">
          {formatPct(stats.dailyHitRate)}／{formatPct(stats.controlHitRate)}
        </strong>
        <span className="screener-hint">
          樣本數 {stats.dailyHitSample.toLocaleString('zh-TW')}／{stats.controlSample.toLocaleString('zh-TW')}
        </span>
      </div>
    </section>
  );
}

function PredictionList({ data, performance }: { data: PredictionPage; performance: ScreenerPerformance }) {
  if (data.items.length === 0) {
    return <p className="empty">尚無歷史結果</p>;
  }

  // API 已依資料日、方向、名次排序，這裡只把相鄰的同一組收在一起
  const groups: { id: string; items: Prediction[] }[] = [];
  for (const item of data.items) {
    const id = `${item.dataDate}|${item.direction}|${item.strategyVersion}`;
    const last = groups[groups.length - 1];
    if (last?.id === id) last.items.push(item);
    else groups.push({ id, items: [item] });
  }

  return (
    <>
      {groups.map((group) => {
        const { dataDate, direction, strategyVersion } = group.items[0];
        const day = performance.daily.find(
          (d) => d.dataDate === dataDate && d.direction === direction && d.strategyVersion === strategyVersion,
        );
        return (
          <section key={group.id} className="screener-day" aria-label={`${dataDate} ${DIRECTION_LABEL[direction]}`}>
            <h3>
              {dataDate} {DIRECTION_LABEL[direction]}
              <span className="screener-hint">策略 {strategyVersion}</span>
            </h3>
            {day && (
              <p className="screener-hint">
                當日實際成功率 {formatPct(day.stats.successRate)}・平均漲跌幅（依預測方向） {formatSignedPct(day.stats.avgDirectionalChangePct)}
                ・碰到目標的比例（日線）：選出的股票／全市場 {formatPct(day.stats.dailyHitRate)}／{formatPct(day.stats.controlHitRate)}
                （樣本 {day.stats.dailyHitSample}／{day.stats.controlSample}）
              </p>
            )}
            <ul className="screener-list">
              {group.items.map((p) => (
                <PredictionCard key={p.code} prediction={p} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function PredictionCard({ prediction: p }: { prediction: Prediction }) {
  const { colors } = useColorConvention();
  const changeColor = p.openToClosePct === null || p.openToClosePct === 0 ? undefined : p.openToClosePct > 0 ? colors.up : colors.down;

  return (
    <li className="screener-card">
      <div className="screener-card-head">
        <span className="screener-rank">{p.rank}</span>
        <span className="symbol-main">{p.code}</span>
        <span className="screener-name">{p.name}</span>
        <span className="result-tag">{EXCHANGE_LABEL[p.exchange] ?? p.exchange}</span>
        <span className={`screener-result screener-result-${p.status.toLowerCase()}`}>
          {STATUS_LABEL[p.status] ?? p.status}
          {p.status === 'UNDETERMINED' && p.undeterminedReason && `（${REASON_LABEL[p.undeterminedReason] ?? p.undeterminedReason}）`}
        </span>
      </div>
      <dl className="screener-fields">
        <Field label="訊號收盤價" value={formatPrice(p.signalClose)} />
        <Field label="目標幅度" value={formatTargetPct(p.expectedMovePct, p.direction)} />
        <Field label="結果日" value={p.outcomeDate ?? '—'} />
        <Field label="開盤" value={formatPrice(p.open)} />
        <Field label="目標" value={formatPrice(p.targetPrice)} />
        <Field label="停損" value={formatPrice(p.stopPrice)} />
        <Field label="到達目標時間" value={p.targetHitAt ?? '—'} />
        <Field label="到達停損時間" value={p.stopHitAt ?? '—'} />
        <Field label="最高" value={formatPrice(p.high)} />
        <Field label="最低" value={formatPrice(p.low)} />
        <Field label="收盤" value={formatPrice(p.close)} />
        <Field label="開盤到收盤漲跌幅" value={formatSignedPct(p.openToClosePct)} color={changeColor} />
      </dl>
    </li>
  );
}

function Field({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="tabular-nums" style={{ color }}>
        {value}
      </dd>
    </div>
  );
}
