import { useCallback, useEffect, useState } from 'react';
import { fetchStrategy, fetchTuningRuns, setActiveStrategy, setStrategyAutoUpdate } from '../api';
import {
  CHECK_LABEL,
  DECISION_LABEL,
  SOURCE_LABEL,
  formatDateTime,
} from '../strategyFormat';
import { formatPct } from '../screenerFormat';
import type { StrategyOverview, StrategyVersion, TuningEvaluation, TuningRun } from '../types';
import { AdminConfirmDialog } from './AdminConfirmDialog';
import { SkeletonLines } from './Skeleton';
import { BacktestBlock, BacktestSection, LiveSection, NotesList, ParamsList } from './StrategyBlocks';

type Pending = { kind: 'rollback'; version: string } | { kind: 'auto-update'; enabled: boolean };

export function ScreenerStrategy() {
  const [overview, setOverview] = useState<StrategyOverview | null>(null);
  const [runs, setRuns] = useState<TuningRun[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async () => {
    const [overviewRes, runsRes] = await Promise.allSettled([fetchStrategy(), fetchTuningRuns()]);
    // 失敗時保留上次的內容，只標示更新失敗
    if (overviewRes.status === 'fulfilled') setOverview(overviewRes.value);
    if (runsRes.status === 'fulfilled') setRuns(runsRes.value);
    setFailed(overviewRes.status === 'rejected' || runsRes.status === 'rejected');
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const closeDialog = useCallback(() => setPending(null), []);

  if (!overview) {
    if (loading) return <SkeletonLines count={6} />;
    return (
      <div className="screener-load-error" role="alert">
        <p>策略資料載入失敗，請稍後再試。</p>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            load();
          }}
        >
          重新載入
        </button>
      </div>
    );
  }

  const active = overview.versions.find((v) => v.version === overview.activeVersion);
  const others = overview.versions.filter((v) => v.version !== overview.activeVersion);

  return (
    <div className="strategy-tab">
      {failed && (
        <div className="screener-notice" role="alert">
          更新失敗，顯示上次載入的內容。
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setLoading(true);
              load();
            }}
          >
            重新載入
          </button>
        </div>
      )}

      <section className="strategy-section" aria-label="目前版本">
        <div className="strategy-heading">
          <h3>
            目前版本 <span className="strategy-version-name">{overview.activeVersion}</span>
          </h3>
          <div className="strategy-auto">
            <span>自動更換：{overview.autoUpdateEnabled ? '開啟' : '關閉'}</span>
            <button
              type="button"
              className="strategy-secondary-button"
              onClick={() => setPending({ kind: 'auto-update', enabled: !overview.autoUpdateEnabled })}
            >
              {overview.autoUpdateEnabled ? '關閉自動更換' : '開啟自動更換'}
            </button>
          </div>
        </div>
        {active ? <VersionCard version={active} isActive onRollback={undefined} /> : <p className="empty">找不到目前版本的內容</p>}
      </section>

      <TuningRunSection runs={runs} />

      <section className="strategy-section" aria-label="版本歷史">
        <h3>版本歷史</h3>
        {others.length === 0 ? (
          <p className="empty">目前只有一個版本</p>
        ) : (
          others.map((v) => (
            <VersionCard key={v.version} version={v} isActive={false} onRollback={() => setPending({ kind: 'rollback', version: v.version })} />
          ))
        )}
      </section>

      <p className="screener-disclaimer">{overview.disclaimer}</p>

      {pending?.kind === 'rollback' && (
        <AdminConfirmDialog
          title={`退回到版本 ${pending.version}`}
          confirmLabel="確認退回"
          onClose={closeDialog}
          onSubmit={async (credential) => setOverview(await setActiveStrategy(pending.version, credential))}
        >
          <p>
            將從 {overview.activeVersion} 換到 {pending.version}。下一次選股生效，之前已發布的清單不變。
          </p>
        </AdminConfirmDialog>
      )}
      {pending?.kind === 'auto-update' && (
        <AdminConfirmDialog
          title={pending.enabled ? '開啟自動更換' : '關閉自動更換'}
          confirmLabel={pending.enabled ? '確認開啟' : '確認關閉'}
          onClose={closeDialog}
          onSubmit={async (credential) => setOverview(await setStrategyAutoUpdate(pending.enabled, credential))}
        >
          {pending.enabled ? (
            <p>開啟後，每週調整通過驗證的候選會自動換上，自動退回也會啟用。</p>
          ) : (
            <p>
              關閉後不再自動更換，<strong>自動退回也會停用</strong>。目前版本維持不變，直到你手動選擇其他版本或重新開啟。
            </p>
          )}
        </AdminConfirmDialog>
      )}
    </div>
  );
}

function VersionCard({ version: v, isActive, onRollback }: { version: StrategyVersion; isActive: boolean; onRollback: (() => void) | undefined }) {
  return (
    <article className="strategy-version" aria-label={`策略版本 ${v.version}`}>
      <div className="strategy-heading">
        <h4>
          {v.version}
          {isActive && <span className="result-tag strategy-active-tag">使用中</span>}
        </h4>
        {onRollback && (
          <button type="button" className="strategy-secondary-button" onClick={onRollback}>
            退回此版本
          </button>
        )}
      </div>
      <p className="screener-hint">
        {v.basedOn ? `從 ${v.basedOn} 調整而來` : '初始版本'}
        {v.changeSummary && `：${v.changeSummary}`}
      </p>
      <ParamsList params={v.params} />

      <section className="strategy-section" aria-label="啟用紀錄">
        <h4>啟用紀錄</h4>
        {v.activations.length === 0 ? (
          <p className="empty">尚未啟用過</p>
        ) : (
          <ul className="strategy-activations">
            {v.activations.map((a) => (
              <li key={a.activatedAt}>
                <span className="tabular-nums">
                  {formatDateTime(a.activatedAt)}～{a.deactivatedAt ? formatDateTime(a.deactivatedAt) : '目前'}
                </span>{' '}
                {SOURCE_LABEL[a.source] ?? a.source}
                {a.previousVersion && `（前一版 ${a.previousVersion}）`}
              </li>
            ))}
          </ul>
        )}
      </section>

      <BacktestSection backtest={v.backtest} />
      <LiveSection stats={v.live} version={v.version} />
    </article>
  );
}

function TuningRunSection({ runs }: { runs: TuningRun[] | null }) {
  const latest = runs?.[0] ?? null;
  const completed = runs?.find((r) => r.status === 'COMPLETED') ?? null;

  return (
    <section className="strategy-section" aria-label="最近一次調整">
      <h3>最近一次調整</h3>
      {latest && (latest.status === 'FAILED' || latest.status === 'INTERRUPTED') && (
        <p className="screener-notice" role="status">
          最近一次調整沒有完成{latest.message ? `：${latest.message}` : ''}
          {completed && '，以下顯示上一次完成的結果'}
        </p>
      )}
      {latest?.status === 'RUNNING' && (
        <p className="screener-notice screener-notice-info" role="status">
          調整進行中（{latest.step}）
        </p>
      )}
      {completed ? <RunDetail run={completed} /> : <p className="empty">尚無完成的調整紀錄</p>}
    </section>
  );
}

function RunDetail({ run }: { run: TuningRun }) {
  const { settings } = run;
  return (
    <div>
      <p className="strategy-decision">
        <strong>{run.decision ? DECISION_LABEL[run.decision] : '—'}</strong>
        {run.decision === 'ADOPTED' && run.adoptedVersion && `（${run.adoptedVersion}）`}
      </p>
      <p className="screener-hint">
        資料日 {run.dataDate ?? '—'}・完成 {formatDateTime(run.finishedAt)}・測試 {run.candidatesTested} 個候選・回測 {settings.backtestDays} 天、驗證{' '}
        {settings.validationDays} 天、來回成本 {settings.costPct}%
      </p>
      <NotesList notes={run.notes} />

      {run.current || run.candidate ? (
        <div className="strategy-compare">
          <EvaluationCard title="現行版本（調整開始時）" evaluation={run.current} />
          <EvaluationCard title="候選" evaluation={run.candidate} compareTo={run.current} />
        </div>
      ) : (
        <p className="empty">這次沒有可比較的候選</p>
      )}

      {run.checks.length > 0 && (
        <section className="strategy-section" aria-label="驗證條件">
          <h4>驗證條件（四項都符合才換上）</h4>
          <ul className="strategy-checks">
            {run.checks.map((c) => {
              const label = CHECK_LABEL[c.code];
              const fmt = (n: number | null) => (n === null ? '—' : label?.unit === 'count' ? String(n) : formatPct(n));
              return (
                <li key={c.code}>
                  <strong>{c.passed ? '✓ 符合' : '✕ 不符合'}</strong> {label?.text ?? c.code}
                  <span className="screener-hint tabular-nums">
                    {' '}
                    候選 {fmt(c.candidateValue)}／{label?.reference ?? '基準'} {fmt(c.referenceValue)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function EvaluationCard({ title, evaluation, compareTo }: { title: string; evaluation: TuningEvaluation | null; compareTo?: TuningEvaluation | null }) {
  return (
    <section className="strategy-version" aria-label={title}>
      <h4>{title}</h4>
      {evaluation === null ? (
        <p className="empty">沒有任何候選達到最低筆數</p>
      ) : (
        <>
          <p className="screener-hint">
            {evaluation.version ? `版本 ${evaluation.version}` : '新候選（尚未成為版本）'}
            {evaluation.changeSummary && `：${evaluation.changeSummary}`}
          </p>
          <ParamsList params={evaluation.params} compareTo={compareTo?.params} />
          <BacktestBlock title="調整期" stats={evaluation.tuning} />
          <BacktestBlock title="驗證期" stats={evaluation.validation} />
          {evaluation.full && <BacktestBlock title="完整回測期間" stats={evaluation.full} />}
        </>
      )}
    </section>
  );
}
