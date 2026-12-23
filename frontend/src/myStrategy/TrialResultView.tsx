import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { TrialTrades } from './TrialTrades';
import { EXIT_REASON_LABEL, fmtDrawdown, fmtMoney, fmtPct, sign } from './format';
import type { ExitReason, Trial, TrialResult } from './types';

const STRATEGY_COLOR = '#4c8dff';
const BENCHMARK_COLOR = '#e3b341';

function ResultChart({ result }: { result: TrialResult }) {
  const first = result.daily[0];
  const last = result.daily[result.daily.length - 1];
  const summary = first && last
    ? `${first.date} 到 ${last.date}：策略從 ${fmtMoney(first.value)} 到 ${fmtMoney(last.value)}，大盤從 ${fmtMoney(first.benchmarkValue)} 到 ${fmtMoney(last.benchmarkValue)}`
    : '沒有走勢資料';
  if (result.daily.length === 0) return <p className="empty">沒有走勢資料</p>;
  return (
    <figure className="ms-chart">
      <div role="img" aria-label={summary}>
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={result.daily} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={40} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={58} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
            <Tooltip
              contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', fontSize: 12 }}
              formatter={(v, name) => [fmtMoney(Number(v)), String(name)]}
            />
            <Line type="monotone" dataKey="value" name="我的策略" stroke={STRATEGY_COLOR} strokeWidth={2.4} dot={false} isAnimationActive={false} />
            <Line type="monotone" dataKey="benchmarkValue" name={result.benchmark.name || '大盤'} stroke={BENCHMARK_COLOR} strokeWidth={1.8} strokeDasharray="6 4" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <figcaption className="ms-legend">
        <span>
          <svg width="28" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="28" y2="4" stroke={STRATEGY_COLOR} strokeWidth="3" />
          </svg>
          實線：我的策略
        </span>
        <span>
          <svg width="28" height="8" aria-hidden="true">
            <line x1="0" y1="4" x2="28" y2="4" stroke={BENCHMARK_COLOR} strokeWidth="2" strokeDasharray="6 4" />
          </svg>
          虛線：{result.benchmark.name || '大盤'}（含股利）
        </span>
      </figcaption>
    </figure>
  );
}

interface Props {
  trial: Trial;
  /** 設定改過但還沒重新試算 */
  stale: boolean;
  /** 範本的預先算好結果沒有逐筆明細可查 */
  showTrades?: boolean;
}

export function TrialResultView({ trial, stale, showTrades = true }: Props) {
  const r = trial.result;
  if (!r) return null;
  const tone = sign(r.returnPct);
  const vs = sign(r.returnPct - r.benchmark.returnPct);
  const exits = (Object.entries(r.exitCounts) as [ExitReason, number][]).filter(([, n]) => n > 0);
  const skippedTotal = r.skipped.noTrade + r.skipped.limitLocked + r.skipped.noCash;
  return (
    <section className="ms-result" aria-label="試算結果">
      {stale && (
        <p className="ms-stale" role="status">
          設定已變更，以下是上一次設定的結果。按「試算」重新計算。
        </p>
      )}
      <p className="ms-conclusion">{r.conclusion}</p>
      <p className="ms-range">
        試算期間 {r.from} 到 {r.to}・資料到 {trial.dataDate}
      </p>

      <dl className="ms-figures">
        <div className="ms-figure ms-figure-main">
          <dt>期末金額</dt>
          <dd>
            <span className="ms-big">{fmtMoney(r.finalValue)}</span>
            <span className="ms-sub">投入 {fmtMoney(trial.principal)}</span>
          </dd>
        </div>
        <div className="ms-figure ms-figure-main">
          <dt>報酬率</dt>
          <dd>
            <span className={`ms-big ms-${tone}`}>{fmtPct(r.returnPct, true)}</span>
            <span className="ms-sub">
              同期{r.benchmark.name || '大盤'}（含股利）{fmtPct(r.benchmark.returnPct, true)}・{vs === 'up' ? '贏過大盤' : vs === 'down' ? '輸給大盤' : '和大盤相同'}
            </span>
          </dd>
        </div>
        <div className="ms-figure">
          <dt>成功率</dt>
          <dd>
            <span className="ms-mid">{fmtPct(r.successRate)}</span>
            <span className="ms-sub">扣除成本後賺錢的筆數占比，和「選股策略」的回測成功率算法不同。</span>
          </dd>
        </div>
        <div className="ms-figure">
          <dt>最大回撤</dt>
          <dd>
            <span className="ms-mid">{fmtDrawdown(r.maxDrawdownPct)}</span>
            <span className="ms-sub">
              最多少 {fmtMoney(r.maxDrawdownAmount)}；大盤{fmtDrawdown(r.benchmark.maxDrawdownPct)}
            </span>
          </dd>
        </div>
        <div className="ms-figure">
          <dt>筆數</dt>
          <dd>
            <span className="ms-mid">已賣出 {r.closedTrades}</span>
            <span className="ms-sub">仍持有 {r.openTrades} 檔</span>
          </dd>
        </div>
      </dl>

      <ResultChart result={r} />

      {(exits.length > 0 || skippedTotal > 0) && (
        <p className="ms-breakdown">
          {exits.length > 0 && <>賣出原因：{exits.map(([k, n]) => `${EXIT_REASON_LABEL[k] ?? k} ${n}`).join('、')}。</>}
          {skippedTotal > 0 && (
            <>
              {' '}
              選到但沒買進 {skippedTotal} 次（隔天沒成交 {r.skipped.noTrade}、漲跌停買不到 {r.skipped.limitLocked}、資金不足 {r.skipped.noCash}）。
            </>
          )}
        </p>
      )}

      {r.reminders.length > 0 && (
        <ul className="ms-reminders" aria-label="提醒">
          {r.reminders.map((m) => (
            <li key={m.code}>{m.message}</li>
          ))}
        </ul>
      )}

      {showTrades && <TrialTrades trialId={trial.id} />}

      {r.notes.length > 0 && (
        <div className="ms-notes">
          <h4>說明</h4>
          <ul>
            {r.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="ms-disclaimer">{r.disclaimer}</p>
    </section>
  );
}
