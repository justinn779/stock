import { useColorConvention } from '../hooks/useColorConvention';
import { formatPct, formatSignedPct } from '../screenerFormat';
import { PARAM_KEYS, PARAM_LABEL, hasLiveResults } from '../strategyFormat';
import type { BacktestStats, ScreenerStats, StrategyBacktest, StrategyParams } from '../types';
import { Summary } from './ScreenerPredictions';

/** 歷史回測的一個期間。成功率與平均報酬旁邊的對照組規則相同，可以直接比較。 */
export function BacktestBlock({ title, stats }: { title: string; stats: BacktestStats | null }) {
  const { colors } = useColorConvention();
  if (stats === null) {
    return (
      <section className="strategy-backtest-block" aria-label={title}>
        <h4>{title}</h4>
        <p className="empty">尚未進入驗證，沒有這個期間的數字</p>
      </section>
    );
  }
  const returnColor = stats.avgNetReturnPct === null || stats.avgNetReturnPct === 0 ? undefined : stats.avgNetReturnPct > 0 ? colors.up : colors.down;

  return (
    <section className="strategy-backtest-block" aria-label={title}>
      <h4>{title}</h4>
      <p className="screener-hint">
        {stats.from}～{stats.to}（{stats.signalDays} 個選股日）
      </p>
      <dl className="screener-fields">
        <Field label="筆數" value={stats.trades} />
        <Field label="成功／失敗／未達" value={`${stats.success}／${stats.failed}／${stats.missed}`} />
        <Field label="不計入（沒成交）" value={stats.excluded} />
        <Field label="回測成功率" value={formatPct(stats.successRate)} sub={`對照組 ${formatPct(stats.controlSuccessRate)}`} />
        <Field
          label="扣除成本後平均報酬"
          value={formatSignedPct(stats.avgNetReturnPct)}
          sub={`對照組 ${formatSignedPct(stats.controlAvgNetReturnPct)}`}
          color={returnColor}
        />
        <Field label="最大回撤" value={formatPct(stats.maxDrawdownPct)} />
        <Field label="對照組檔數" value={stats.controlSample.toLocaleString('zh-TW')} />
      </dl>
    </section>
  );
}

function Field({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className="tabular-nums" style={{ color }}>
        {value}
      </dd>
      {sub && <dd className="screener-hint tabular-nums">{sub}</dd>}
    </div>
  );
}

export function ParamsList({ params, compareTo }: { params: StrategyParams; compareTo?: StrategyParams }) {
  return (
    <dl className="screener-fields strategy-params">
      {PARAM_KEYS.map((key) => {
        const changed = compareTo !== undefined && compareTo[key] !== params[key];
        return (
          <div key={key}>
            <dt>{PARAM_LABEL[key]}</dt>
            <dd className="tabular-nums">
              {params[key]}
              {changed && <span className="strategy-changed">（原 {compareTo[key]}）</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function NotesList({ notes }: { notes: string[] }) {
  if (notes.length === 0) return null;
  return (
    <ul className="strategy-notes">
      {notes.map((note) => (
        <li key={note}>{note}</li>
      ))}
    </ul>
  );
}

/** 「選股策略回測（全市場）」區：完整期間、驗證期與限制說明，標明和實際結果的算法不同。 */
export function BacktestSection({ backtest }: { backtest: StrategyBacktest | null }) {
  return (
    <section className="strategy-section" aria-label="選股策略回測（全市場）">
      <h4>選股策略回測（全市場）</h4>
      {backtest === null ? (
        <p className="empty">尚未回測，每週六自動執行</p>
      ) : (
        <>
          <p className="screener-hint">資料日 {backtest.dataDate}。回測用日線判斷，和下方實際結果（分鐘線）算法不同，兩者不能直接比較。</p>
          <div className="strategy-backtest-grid">
            <BacktestBlock title="完整回測期間" stats={backtest.full} />
            <BacktestBlock title="驗證期" stats={backtest.validation} />
          </div>
          <NotesList notes={backtest.notes} />
          <TermNotes />
        </>
      )}
    </section>
  );
}

/** 「實際結果」區：沿用預測紀錄的 Stats 顯示方式。 */
export function LiveSection({ stats, version }: { stats: ScreenerStats; version: string }) {
  return (
    <section className="strategy-section" aria-label="實際結果">
      <h4>實際結果</h4>
      {hasLiveResults(stats) ? <Summary stats={stats} label={`策略 ${version} 實際結果`} /> : <p className="empty">尚無實際結果</p>}
    </section>
  );
}

/** 「調整期」「驗證期」「對照組」不改名（API 的 notes 與 Telegram 都用這些詞），改在明細裡各加一句說明。 */
export function TermNotes() {
  return (
    <ul className="screener-hint strategy-term-notes">
      <li>調整期：用來挑選參數的較早資料。</li>
      <li>驗證期：沒有參與挑選的最近資料，用來檢查參數是否真的有效。</li>
      <li>對照組：同一天所有符合資格的股票，用相同算法得到的結果。</li>
    </ul>
  );
}
