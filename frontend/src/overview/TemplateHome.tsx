import { useCallback, useEffect, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchTemplates } from '../api';
import { Skeleton } from '../components/Skeleton';
import { fmtMoney, fmtPct, sign } from '../myStrategy/format';
import { TrialResultView } from '../myStrategy/TrialResultView';
import { TrialStatus } from '../myStrategy/TrialStatus';
import { useTrial } from '../myStrategy/useTrial';
import type { IncomingEdit } from '../myStrategy/MyStrategyPanel';
import type { ActionResult } from '../myStrategy/useMyStrategies';
import type { Template, TemplateList, Trial } from '../myStrategy/types';

const BASE_PRINCIPAL = 100_000;

interface Props {
  onCreate: () => void;
  onEdit: (draft: IncomingEdit) => void;
  onSave: (t: Template, principal: number) => ActionResult;
}

/** 還沒存過策略時的首頁：用範本看「如果一年前投入」。沒有範本時只顯示大盤和「建立自己的策略」。 */
export function TemplateHome({ onCreate, onEdit, onSave }: Props) {
  const [list, setList] = useState<TemplateList | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    fetchTemplates()
      .then(setList)
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (failed) {
    return (
      <section className="panel ov-home" aria-label="總覽">
        <p className="ms-field-error" role="alert">
          範本載入失敗。
          <button type="button" className="ms-link-btn" onClick={load}>
            重新載入
          </button>
        </p>
        <button type="button" className="ms-primary" onClick={onCreate}>
          建立自己的策略
        </button>
      </section>
    );
  }
  if (!list) {
    return (
      <section className="panel ov-home" aria-label="總覽">
        <p className="empty">載入中…</p>
        <Skeleton height={160} />
      </section>
    );
  }
  if (list.templates.length === 0) return <BenchmarkOnly list={list} onCreate={onCreate} />;
  return <WithTemplates list={list} onCreate={onCreate} onEdit={onEdit} onSave={onSave} />;
}

function BenchmarkOnly({ list, onCreate }: { list: TemplateList; onCreate: () => void }) {
  const b = list.benchmark;
  const data = b ? b.daily.map((d) => ({ date: d.date, value: BASE_PRINCIPAL * (1 + d.returnPct / 100) })) : [];
  const final = b ? BASE_PRINCIPAL * (1 + b.returnPct / 100) : null;
  return (
    <section className="panel ov-home" aria-label="總覽">
      <h2>10 萬元跟著大盤（含股利），一年後變成多少</h2>
      {b && final !== null ? (
        <>
          <p className="ms-conclusion">
            {fmtMoney(BASE_PRINCIPAL)} → <span className="ms-big">{fmtMoney(final)}</span>{' '}
            <span className={`ms-big ms-${sign(b.returnPct)}`}>{fmtPct(b.returnPct, true)}</span>
          </p>
          <p className="ms-hint">{b.name}，含股利。{list.dataDate ? `資料到 ${list.dataDate}。` : ''}</p>
          {data.length > 0 && (
            <figure className="ms-chart">
              <div role="img" aria-label={`${b.name}一年走勢：從 ${fmtMoney(BASE_PRINCIPAL)} 到 ${fmtMoney(final)}`}>
                <ResponsiveContainer width="100%" height={220}>
                  <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={40} />
                    <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={58} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                    <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', fontSize: 12 }} formatter={(v) => [fmtMoney(Number(v)), b.name]} />
                    <Line type="monotone" dataKey="value" name={b.name} stroke="#e3b341" strokeWidth={2} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <figcaption className="ms-legend">
                <span>虛線：{b.name}（含股利）</span>
              </figcaption>
            </figure>
          )}
        </>
      ) : (
        <p className="empty">大盤資料還沒準備好。</p>
      )}
      <div className="ms-actions">
        <button type="button" className="ms-primary" onClick={onCreate}>
          建立自己的策略
        </button>
      </div>
      <p className="ms-disclaimer">{list.disclaimer || '歷史試算不代表未來績效，也不是投資建議。'}</p>
    </section>
  );
}

function WithTemplates({ list, onCreate, onEdit, onSave }: Props & { list: TemplateList }) {
  const principals = list.principals.length > 0 ? list.principals : [BASE_PRINCIPAL];
  const [principal, setPrincipal] = useState(principals.includes(BASE_PRINCIPAL) ? BASE_PRINCIPAL : principals[0]);
  const [tid, setTid] = useState(list.templates[0].id);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const t = list.templates.find((x) => x.id === tid) ?? list.templates[0];
  const pre = t.results.find((r) => r.principal === principal);
  const { phase, run, cancel, cooldownUntil } = useTrial();

  // 換範本或金額就停掉舊的試算
  useEffect(() => {
    cancel();
    setMsg(null);
  }, [tid, principal, cancel]);

  const asTrial = (): Trial | null =>
    pre ? { id: '', status: 'COMPLETED', queueAhead: null, dataDate: list.dataDate ?? pre.result.to, principal, strategy: t.strategy, result: pre.result, message: null } : null;
  const trial = asTrial();

  return (
    <section className="panel ov-home" aria-label="總覽">
      <div className="ov-pick">
        <span className="ms-label" id="ov-principal-label">如果一年前投入</span>
        <div className="ov-chips" role="group" aria-labelledby="ov-principal-label">
          {principals.map((p) => (
            <button key={p} type="button" className={`segment-tab ${p === principal ? 'active' : ''}`} aria-pressed={p === principal} onClick={() => setPrincipal(p)}>
              {fmtMoney(p)}
            </button>
          ))}
        </div>
      </div>
      <div className="ov-pick">
        <span className="ms-label" id="ov-template-label">用這個策略</span>
        <div className="ov-chips" role="group" aria-labelledby="ov-template-label">
          {list.templates.map((x) => (
            <button key={x.id} type="button" className={`segment-tab ${x.id === t.id ? 'active' : ''}`} aria-pressed={x.id === t.id} onClick={() => setTid(x.id)}>
              {x.name}
            </button>
          ))}
        </div>
        <p className="ms-hint">
          <strong>{t.name}</strong>：{t.tagline}
        </p>
        <p className="ms-hint">{t.validation.summary}（驗證期間 {t.validation.from} 到 {t.validation.to}）</p>
      </div>

      {trial ? (
        <TrialResultView trial={trial} stale={false} showTrades={false} />
      ) : phase.kind === 'done' ? (
        <TrialResultView trial={phase.trial} stale={false} />
      ) : (
        <div>
          <p className="empty">這個範本在這個金額的結果還沒算好。</p>
          <TrialStatus phase={phase} cooldownUntil={cooldownUntil} onRetry={() => void run(principal, t.strategy)} />
          <button type="button" className="ms-secondary" onClick={() => void run(principal, t.strategy)} disabled={phase.kind === 'running'}>
            {phase.kind === 'running' ? '試算中…' : '試算'}
          </button>
        </div>
      )}

      <div className="ms-actions">
        <button
          type="button"
          className="ms-primary"
          onClick={() => {
            const out = onSave(t, principal);
            setMsg(out.ok ? null : { ok: false, text: out.error });
          }}
        >
          儲存這個策略
        </button>
        <button type="button" className="ms-secondary" onClick={() => onEdit({ kind: 'draft', name: t.name, principal, strategy: t.strategy, sourceTemplateId: t.id })}>
          自己調整
        </button>
        <button type="button" className="ms-link-btn" onClick={onCreate}>
          從空白開始
        </button>
      </div>
      <p className="ms-hint">存在這個瀏覽器。換裝置或清除瀏覽資料後就會不見。</p>
      {msg && (
        <p className="ms-field-error" role="alert">
          {msg.text}
        </p>
      )}
      <p className="ms-disclaimer">
        歷史試算不代表未來績效，也不是投資建議{list.dataDate ? `・資料到 ${list.dataDate}` : ''}。{list.disclaimer}
      </p>
    </section>
  );
}
