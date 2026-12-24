import { useCallback, useEffect, useState } from 'react';
import { fetchIndicatorCatalog, fetchSmartOrderRules, fetchSmartOrderTriggers } from '../api';
import { SkeletonLines } from '../components/Skeleton';
import { triggerView } from '../ruleText';
import type { IndicatorCatalogEntry, SmartOrderRule, SmartOrderTriggerLog } from '../types';
import { fmtTriggerTime, taipeiDate } from './todayFormat';

interface Props {
  /** 前往條件通知；openNew 為 true 時直接打開新增表單 */
  onGoAlerts: (openNew?: boolean) => void;
}

interface Data {
  rules: SmartOrderRule[];
  triggers: SmartOrderTriggerLog[];
  catalog: IndicatorCatalogEntry[];
}

export function TodayAlerts({ onGoAlerts }: Props) {
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    Promise.all([fetchSmartOrderRules(), fetchSmartOrderTriggers(), fetchIndicatorCatalog().catch(() => [] as IndicatorCatalogEntry[])])
      .then(([rules, triggers, catalog]) => setData({ rules, triggers, catalog }))
      .catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  let body;
  if (failed && !data) {
    body = (
      <p className="ms-field-error" role="alert">
        載入失敗。
        <button type="button" className="ms-link-btn" onClick={load}>
          重試
        </button>
      </p>
    );
  } else if (!data) body = <SkeletonLines count={2} />;
  else {
    const today = taipeiDate(new Date());
    const hits = data.triggers
      .filter((t) => (t.notifyStatus === 'SENT' || t.notifyStatus === 'FAILED') && taipeiDate(t.triggeredAt) === today)
      .sort((a, b) => b.triggeredAt.localeCompare(a.triggeredAt))
      .slice(0, 5);
    // 今天有紀錄就顯示（規則被刪光也一樣）；沒有規則、今天也沒有紀錄才引導建立
    if (hits.length === 0 && data.rules.length === 0) {
      body = (
        <p className="empty">
          還沒有條件通知，
          <button type="button" className="link-button" onClick={() => onGoAlerts(true)}>
            建立一條
          </button>
        </p>
      );
    } else if (hits.length === 0) {
      body = <p className="empty">今天還沒有條件成立。</p>;
    } else {
      body = (
        <ul className="today-alert-list">
          {hits.map((t) => {
            const v = triggerView(t, data.rules, data.catalog);
            return (
              <li key={t.id}>
                <span className="today-alert-time">{fmtTriggerTime(t.triggeredAt)}</span>
                <span className="today-alert-name">
                  {v.ruleName}
                  {v.stockLabel && ` · ${v.stockLabel}`}
                </span>
                <span className="today-alert-cond">{v.conditions}</span>
              </li>
            );
          })}
        </ul>
      );
    }
  }

  return (
    <section className="panel today-alerts" aria-label="今天觸發的通知">
      <h3>
        <button type="button" className="link-button today-title-link" onClick={() => onGoAlerts()}>
          今天觸發的通知 ›
        </button>
      </h3>
      {body}
    </section>
  );
}
