import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtDrawdown, fmtMoney, fmtPct, sign, strategySignature } from '../myStrategy/format';
import type { SavedStrategy, TemplateList, TrialResult } from '../myStrategy/types';
import { useTrial } from '../myStrategy/useTrial';
import { useOnScreen } from './useOnScreen';

interface Props {
  saved: SavedStrategy[];
  templates: TemplateList | null;
  /** 上面的區塊都載入完了才開始送試算 */
  enabled: boolean;
  onSettled: () => void;
}

type Entry =
  | { kind: 'done'; result: TrialResult; principal: number }
  | { kind: 'error'; message: string };

interface Row {
  key: string;
  name: string;
  source: string;
  principal: number | null;
  returnPct: number | null;
  drawdownPct: number | null;
  note: string | null;
}

/**
 * 策略排行：已儲存的策略和範本依報酬率排序，附上大盤。
 * 已儲存的策略要試算，一次只送一個，算完一個顯示一個；這區不在畫面上時不送。
 */
export function RankingSection({ saved, templates, enabled, onSettled }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const onScreen = useOnScreen(ref);
  const { phase, run, cancel } = useTrial();
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);
  const settledRef = useRef(false);

  const keyOf = (s: SavedStrategy) => `${s.id}:${strategySignature(s.principal, s.strategy)}`;
  const pending = saved.filter((s) => !entries[keyOf(s)]);

  // 依序送出下一個
  useEffect(() => {
    if (!enabled || !onScreen || stopped || current || pending.length === 0) return;
    const next = pending[0];
    setCurrent(keyOf(next));
    void run(next.principal, next.strategy);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, onScreen, stopped, current, pending.length]);

  // 收到結果或失敗
  useEffect(() => {
    if (!current) return;
    const item = saved.find((s) => keyOf(s) === current);
    if (phase.kind === 'done' && phase.trial.result && item) {
      setEntries((e) => ({ ...e, [current]: { kind: 'done', result: phase.trial.result as TrialResult, principal: item.principal } }));
      setCurrent(null);
    } else if (phase.kind === 'invalid') {
      setEntries((e) => ({ ...e, [current]: { kind: 'error', message: phase.message } }));
      setCurrent(null);
    } else if (phase.kind === 'busy-screener') {
      setStopped('正在產生今天的每日選股，完成後再試。');
      setCurrent(null);
    } else if (phase.kind === 'data-not-ready') {
      setStopped('資料準備中，請稍後再試。');
      setCurrent(null);
    } else if (phase.kind === 'rate-limited' || phase.kind === 'failed') {
      setStopped(phase.message);
      setCurrent(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // 全部完成或停下來就通知外層（只通知一次）
  useEffect(() => {
    if (enabled && !settledRef.current && (stopped || (pending.length === 0 && !current))) {
      settledRef.current = true;
      onSettled();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, stopped, pending.length, current]);

  // 離開畫面時停止查詢
  useEffect(() => () => cancel(), [cancel]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    for (const s of saved) {
      const e = entries[keyOf(s)];
      out.push({
        key: `s:${s.id}`,
        name: s.name,
        source: '我的策略',
        principal: s.principal,
        returnPct: e?.kind === 'done' ? e.result.returnPct : null,
        drawdownPct: e?.kind === 'done' ? e.result.maxDrawdownPct : null,
        note: e?.kind === 'error' ? e.message : e ? null : keyOf(s) === current ? '試算中…' : '等待試算',
      });
    }
    for (const t of templates?.templates ?? []) {
      const r = t.results.find((x) => x.principal === 100000) ?? t.results[0];
      out.push({
        key: `t:${t.id}`,
        name: t.name,
        source: '範本',
        principal: r?.principal ?? null,
        returnPct: r?.result.returnPct ?? null,
        drawdownPct: r?.result.maxDrawdownPct ?? null,
        note: r ? null : '範本結果還沒算好',
      });
    }
    const firstDone = Object.values(entries).find((e) => e.kind === 'done');
    const bench = templates?.benchmark?.returnPct ?? (firstDone?.kind === 'done' ? firstDone.result.benchmark.returnPct : null);
    const benchDd = firstDone?.kind === 'done' ? firstDone.result.benchmark.maxDrawdownPct : null;
    const sorted = out.filter((r) => r.returnPct !== null).sort((a, b) => (b.returnPct as number) - (a.returnPct as number));
    const rest = out.filter((r) => r.returnPct === null);
    if (bench !== null) {
      const benchName = templates?.benchmark?.name || (firstDone?.kind === 'done' ? firstDone.result.benchmark.name : '') || '大盤';
      const benchRow: Row = { key: 'bench', name: benchName, source: '大盤（含股利）', principal: null, returnPct: bench, drawdownPct: benchDd, note: null };
      sorted.push(benchRow);
      sorted.sort((a, b) => (b.returnPct as number) - (a.returnPct as number));
    }
    return [...sorted, ...rest];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved, templates, entries, current]);

  return (
    <div ref={ref}>
      {stopped && (
        <p className="ms-status ms-status-warn" role="status">
          {stopped}{' '}
          <button
            type="button"
            className="ms-secondary"
            onClick={() => {
              setStopped(null);
              settledRef.current = false;
            }}
          >
            重試
          </button>
        </p>
      )}
      <table className="ov-ranking">
        <thead>
          <tr>
            <th scope="col">名次</th>
            <th scope="col">名稱</th>
            <th scope="col">投入</th>
            <th scope="col">一年報酬率</th>
            <th scope="col">最大回撤</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.key} className={r.key === 'bench' ? 'ov-bench' : undefined}>
              <td>{r.returnPct === null ? '—' : i + 1}</td>
              <td>
                <strong>{r.name}</strong>
                <span className="ov-source">{r.source}</span>
              </td>
              <td>{r.principal === null ? '—' : fmtMoney(r.principal)}</td>
              <td className={r.returnPct === null ? undefined : `ms-${sign(r.returnPct)}`}>{r.returnPct === null ? r.note ?? '—' : fmtPct(r.returnPct, true)}</td>
              <td>{r.drawdownPct === null ? '—' : fmtDrawdown(r.drawdownPct)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ms-hint">投入金額不同的策略，用報酬率比較。歷史試算不代表未來績效。</p>
    </div>
  );
}
