import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAdminCredential } from '../adminCredential';
import { ApiError, fetchStrategy, fetchTuningRuns, setActiveStrategy, setStrategyAutoUpdate } from '../api';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import type { BacktestStats, ScreenerStats, StrategyOverview, StrategyParams, StrategyVersion, TuningDecision, TuningRun } from '../types';
import { ScreenerStrategy } from './ScreenerStrategy';

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  fetchStrategy: vi.fn(),
  fetchTuningRuns: vi.fn(),
  setActiveStrategy: vi.fn(),
  setStrategyAutoUpdate: vi.fn(),
}));

const params: StrategyParams = { rsiWeight: 1, macdWeight: 2, ma5Weight: 1, technicalWeight: 0.6, chipWeight: 0.4, entryThreshold: 0.3 };

function backtestStats(overrides: Partial<BacktestStats> = {}): BacktestStats {
  return {
    from: '2025-12-01',
    to: '2026-12-10',
    lastOutcomeDate: '2026-12-11',
    signalDays: 240,
    trades: 1800,
    success: 700,
    failed: 600,
    missed: 500,
    excluded: 12,
    successRate: 38.89,
    avgNetReturnPct: -0.12,
    maxDrawdownPct: 15.5,
    controlSuccessRate: 35.2,
    controlAvgNetReturnPct: -0.3,
    controlSample: 400000,
    ...overrides,
  };
}

const liveStats: ScreenerStats = {
  success: 6,
  failed: 4,
  missed: 3,
  undetermined: 1,
  pending: 2,
  successRate: 46.15,
  avgDirectionalChangePct: 0.21,
  dailyHitRate: 52.5,
  controlHitRate: 41.1,
  dailyHitSample: 80,
  controlSample: 9000,
};

const emptyLive: ScreenerStats = {
  success: 0,
  failed: 0,
  missed: 0,
  undetermined: 0,
  pending: 0,
  successRate: null,
  avgDirectionalChangePct: null,
  dailyHitRate: null,
  controlHitRate: null,
  dailyHitSample: 0,
  controlSample: 0,
};

function version(name: string, overrides: Partial<StrategyVersion> = {}): StrategyVersion {
  return {
    version: name,
    basedOn: null,
    changeSummary: null,
    params,
    activations: [{ activatedAt: '2026-12-01T22:00:00+08:00', deactivatedAt: null, source: 'INITIAL', previousVersion: null }],
    backtest: {
      runId: 1,
      dataDate: '2026-12-11',
      full: backtestStats(),
      validation: backtestStats({ trades: 150, successRate: 41.5, signalDays: 60 }),
      notes: ['回測沒有使用基本面與總經面。', '成本以固定比例估算。'],
    },
    live: liveStats,
    ...overrides,
  };
}

function overview(overrides: Partial<StrategyOverview> = {}): StrategyOverview {
  return {
    activeVersion: 'v2',
    autoUpdateEnabled: true,
    versions: [
      version('v2', {
        basedOn: 'v1',
        changeSummary: 'MACD 權重 2 → 3',
        params: { ...params, macdWeight: 3 },
        activations: [{ activatedAt: '2026-12-13T09:30:00+08:00', deactivatedAt: null, source: 'AUTO_ADOPT', previousVersion: 'v1' }],
      }),
      version('v1', {
        activations: [{ activatedAt: '2026-12-01T22:00:00+08:00', deactivatedAt: '2026-12-13T09:30:00+08:00', source: 'INITIAL', previousVersion: null }],
        live: emptyLive,
        backtest: null,
      }),
    ],
    disclaimer: '策略警語',
    ...overrides,
  };
}

function run(overrides: Partial<TuningRun> = {}): TuningRun {
  return {
    id: 7,
    dataDate: '2026-12-11',
    status: 'COMPLETED',
    step: 'DONE',
    decision: 'KEPT_CHECK_FAILED',
    adoptedVersion: null,
    candidatesTested: 48,
    current: { version: 'v2', params, changeSummary: null, tuning: backtestStats({ trades: 1200 }), validation: backtestStats({ trades: 150 }), full: backtestStats() },
    candidate: {
      version: null,
      params: { ...params, rsiWeight: 3 },
      changeSummary: 'RSI 權重 1 → 3',
      tuning: backtestStats({ trades: 1210 }),
      validation: backtestStats({ trades: 130, avgNetReturnPct: -0.05 }),
      full: null,
    },
    checks: [
      { code: 'NET_RETURN', passed: true, candidateValue: -0.05, referenceValue: -0.12 },
      { code: 'BEATS_CONTROL', passed: false, candidateValue: 33, referenceValue: 35.2 },
      { code: 'DRAWDOWN', passed: true, candidateValue: 12, referenceValue: 15.5 },
      { code: 'MIN_TRADES', passed: true, candidateValue: 130, referenceValue: 100 },
    ],
    settings: { backtestDays: 365, validationDays: 60, minTuningTrades: 300, minValidationTrades: 100, costPct: 0.585 },
    notes: ['調整期與驗證期沒有重疊。'],
    message: null,
    startedAt: '2026-12-13T03:00:00+08:00',
    finishedAt: '2026-12-13T03:40:00+08:00',
    ...overrides,
  };
}

function renderTab() {
  return render(
    <ColorConventionProvider>
      <ScreenerStrategy />
    </ColorConventionProvider>,
  );
}

const SECRET = 'correct-horse-battery';

beforeEach(() => {
  clearAdminCredential();
  localStorage.clear();
  sessionStorage.clear();
  vi.mocked(fetchStrategy).mockReset().mockResolvedValue(overview());
  vi.mocked(fetchTuningRuns).mockReset().mockResolvedValue([run()]);
  vi.mocked(setActiveStrategy).mockReset();
  vi.mocked(setStrategyAutoUpdate).mockReset();
});

describe('ScreenerStrategy 顯示', () => {
  it('目前版本的參數、回測與實際結果和 API 一致，並標明兩者算法不同', async () => {
    renderTab();
    const card = await screen.findByRole('article', { name: '策略版本 v2' });
    expect(card).toHaveTextContent('使用中');
    expect(card).toHaveTextContent('改了什麼：從 v1 調整而來：MACD 權重 2 → 3');
    // 摘要在外面：實際成功率與筆數，旁邊不放對照組
    expect(card).toHaveTextContent('實際成功率 46.15%');
    // 參數、回測與啟用紀錄預設收合
    expect(within(card).queryByText('MACD 權重')).not.toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: /參數、選股策略回測（全市場）與啟用紀錄/ }));
    expect(within(card).getByText('MACD 權重').nextElementSibling).toHaveTextContent('3');

    const backtest = within(card).getByRole('region', { name: '選股策略回測（全市場）' });
    const full = within(backtest).getByRole('region', { name: '完整回測期間' });
    expect(full).toHaveTextContent('2025-12-01～2026-12-10（240 個選股日）');
    expect(within(full).getByText('回測成功率').parentElement).toHaveTextContent('38.89%');
    expect(within(full).getByText('回測成功率').parentElement).toHaveTextContent('對照組 35.20%');
    expect(within(full).getByText('扣除成本後平均報酬').parentElement).toHaveTextContent('-0.12%');
    expect(within(full).getByText('扣除成本後平均報酬').parentElement).toHaveTextContent('對照組 -0.30%');
    expect(within(full).getByText('最大回撤').nextElementSibling).toHaveTextContent('15.50%');
    expect(within(backtest).getByRole('region', { name: '驗證期' })).toHaveTextContent('150');
    // notes 逐句原文顯示在回測數字附近
    expect(backtest).toHaveTextContent('回測沒有使用基本面與總經面。');
    expect(backtest).toHaveTextContent('成本以固定比例估算。');
    expect(backtest).toHaveTextContent('回測用日線判斷');

    const live = within(card).getByRole('region', { name: '實際結果' });
    expect(live).toHaveTextContent('46.15%');
    expect(live).toHaveTextContent('52.50%／41.10%');
    expect(live).toHaveTextContent('樣本數 80／9,000');
    expect(live).not.toHaveTextContent('對照組');
    expect(screen.getByText('策略警語')).toBeInTheDocument();
  });

  it('版本歷史列出其他版本：啟用期間與原因、沒有回測與實際結果的說明', async () => {
    renderTab();
    const history = await screen.findByRole('region', { name: '其他版本' });
    const v1 = within(history).getByRole('article', { name: '策略版本 v1' });
    await userEvent.click(within(v1).getByRole('button', { name: '明細' }));
    expect(v1).toHaveTextContent('2026-12-01 22:00～2026-12-13 09:30');
    expect(v1).toHaveTextContent('初始版本');
    expect(v1).toHaveTextContent('尚未回測，每週六自動執行');
    expect(v1).toHaveTextContent('尚無實際結果');
    const v2 = screen.getByRole('article', { name: '策略版本 v2' });
    await userEvent.click(within(v2).getByRole('button', { name: /參數、選股策略回測/ }));
    expect(v2).toHaveTextContent('自動更換（前一版 v1）');
  });

  it('null 顯示「—」而不是 0', async () => {
    vi.mocked(fetchStrategy).mockResolvedValue(
      overview({
        versions: [version('v1', { backtest: { runId: 1, dataDate: '2026-12-11', notes: [], full: backtestStats({ successRate: null, avgNetReturnPct: null, controlSuccessRate: null, controlAvgNetReturnPct: null }), validation: backtestStats() } })],
        activeVersion: 'v1',
      }),
    );
    renderTab();
    const card = await screen.findByRole('article', { name: '策略版本 v1' });
    await userEvent.click(within(card).getByRole('button', { name: /參數、選股策略回測/ }));
    const full = within(card).getByRole('region', { name: '完整回測期間' });
    expect(within(full).getByText('回測成功率').parentElement).toHaveTextContent('—');
    expect(within(full).getByText('回測成功率').parentElement).toHaveTextContent('對照組 —');
    expect(within(full).getByText('回測成功率').parentElement).not.toHaveTextContent('0.00%');
    expect(within(full).getByText('扣除成本後平均報酬').parentElement).not.toHaveTextContent('0.00%');
  });

  it('最近一次調整：新舊比較、變更的參數、四個條件各自符合與否', async () => {
    renderTab();
    const section = await screen.findByRole('region', { name: '最近一次調整' });
    expect(section).toHaveTextContent('候選沒有通過驗證，維持現行版本');
    expect(section).not.toHaveTextContent('測試 48 個候選');
    await userEvent.click(within(section).getByRole('button', { name: '比較明細' }));
    expect(section).toHaveTextContent('測試 48 個候選');
    expect(section).toHaveTextContent('驗證期：沒有參與挑選的最近資料');
    expect(section).toHaveTextContent('來回成本 0.585%');
    expect(section).toHaveTextContent('調整期與驗證期沒有重疊。');
    const candidate = within(section).getByRole('region', { name: '候選' });
    expect(candidate).toHaveTextContent('RSI 權重 1 → 3');
    expect(candidate).toHaveTextContent('（原 1）');
    expect(within(section).getByRole('region', { name: '現行版本（調整開始時）' })).not.toHaveTextContent('（原');

    const checks = within(within(section).getByRole('region', { name: '驗證條件' })).getAllByRole('listitem');
    expect(checks).toHaveLength(4);
    expect(checks[0]).toHaveTextContent('✓ 符合');
    expect(checks[1]).toHaveTextContent('✕ 不符合');
    expect(checks[1]).toHaveTextContent('候選 33.00%／對照組 35.20%');
    expect(checks[3]).toHaveTextContent('候選 130／最低筆數 100');
  });

  it.each<[TuningDecision, string]>([
    ['ADOPTED', '已換上新版本'],
    ['KEPT_NO_BETTER_CANDIDATE', '沒有更好的候選，維持現行版本'],
    ['KEPT_CHECK_FAILED', '候選沒有通過驗證，維持現行版本'],
    ['KEPT_AUTO_UPDATE_OFF', '候選通過驗證，但自動更換已關閉，維持現行版本'],
    ['KEPT_CHANGED_DURING_RUN', '執行途中設定有變更，這次不更換'],
    ['INSUFFICIENT_DATA', '歷史資料不足，這次沒有調整'],
  ])('決定 %s 顯示對應說明', async (decision, text) => {
    vi.mocked(fetchTuningRuns).mockResolvedValue([run({ decision, adoptedVersion: decision === 'ADOPTED' ? 'v3' : null })]);
    renderTab();
    const section = await screen.findByRole('region', { name: '最近一次調整' });
    await within(section).findByText(text);
    if (decision === 'ADOPTED') expect(section).toHaveTextContent('已換上新版本（v3）');
  });

  it('沒有任何候選、沒有進入驗證時不顯示驗證條件', async () => {
    vi.mocked(fetchTuningRuns).mockResolvedValue([run({ decision: 'INSUFFICIENT_DATA', candidate: null, checks: [] })]);
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: '比較明細' }));
    expect(await screen.findByText('沒有任何候選達到最低筆數')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '驗證條件' })).not.toBeInTheDocument();
  });

  it('最近一次執行失敗時標示沒有完成，並保留上一次完成的內容', async () => {
    vi.mocked(fetchTuningRuns).mockResolvedValue([run({ id: 9, status: 'FAILED', decision: null, message: '來源逾時' }), run()]);
    renderTab();
    expect(await screen.findByText(/最近一次調整沒有完成：來源逾時/)).toBeInTheDocument();
    expect(screen.getByText('候選沒有通過驗證，維持現行版本')).toBeInTheDocument();
  });

  it('從來沒有調整紀錄時說明尚無紀錄', async () => {
    vi.mocked(fetchTuningRuns).mockResolvedValue([]);
    renderTab();
    expect(await screen.findByText('尚無完成的調整紀錄')).toBeInTheDocument();
  });

  it('第一次載入失敗顯示錯誤文字，可重新載入', async () => {
    vi.mocked(fetchStrategy).mockRejectedValueOnce(new Error('HTTP 500'));
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: '重新載入' }));
    expect(await screen.findByRole('article', { name: '策略版本 v2' })).toBeInTheDocument();
  });
});

describe('ScreenerStrategy 變更設定', () => {
  async function openRollback() {
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: '退回此版本' }));
    return screen.getByRole('dialog');
  }

  it('退回前先確認：寫明從哪版換到哪版、下一次選股生效、之前清單不變；憑證欄位是密碼欄', async () => {
    const dialog = await openRollback();
    expect(dialog).toHaveTextContent('將從 v2 換到 v1。下一次選股生效，之前已發布的清單不變。');
    const input = within(dialog).getByLabelText('管理憑證');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('autocomplete', 'current-password');
    expect(setActiveStrategy).not.toHaveBeenCalled();
  });

  it('取消不會送出任何請求，畫面維持原狀', async () => {
    const dialog = await openRollback();
    await userEvent.type(within(dialog).getByLabelText('管理憑證'), SECRET);
    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(setActiveStrategy).not.toHaveBeenCalled();
    expect(screen.getByRole('article', { name: '策略版本 v2' })).toHaveTextContent('使用中');
  });

  it('按 Escape 也是取消', async () => {
    await openRollback();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(setActiveStrategy).not.toHaveBeenCalled();
  });

  it('沒輸入憑證不會送出', async () => {
    const dialog = await openRollback();
    await userEvent.click(within(dialog).getByRole('button', { name: '確認退回' }));
    expect(setActiveStrategy).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('alert')).toHaveTextContent('請輸入管理憑證');
  });

  it('送出期間停用按鈕，成功後用回應更新畫面，憑證沒有被存下', async () => {
    let resolve: (value: StrategyOverview) => void = () => {};
    vi.mocked(setActiveStrategy).mockReturnValue(new Promise((r) => (resolve = r)));
    const dialog = await openRollback();
    await userEvent.type(within(dialog).getByLabelText('管理憑證'), SECRET);
    await userEvent.click(within(dialog).getByRole('button', { name: '確認退回' }));

    expect(setActiveStrategy).toHaveBeenCalledWith('v1', SECRET);
    expect(within(dialog).getByRole('button', { name: '送出中…' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '取消' })).toBeDisabled();
    // 還沒回應之前不假設成功
    expect(screen.getByRole('article', { name: '策略版本 v2' })).toHaveTextContent('使用中');

    resolve(overview({ activeVersion: 'v1' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('article', { name: '策略版本 v1' })).toHaveTextContent('使用中');
    expect(screen.getByRole('heading', { name: /目前使用 v1/ })).toBeInTheDocument();

    // 憑證不在任何持久儲存空間或網址
    expect(JSON.stringify({ ...localStorage })).not.toContain(SECRET);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(SECRET);
    expect(window.location.href).not.toContain(SECRET);
  });

  it('同一次開啟頁面可沿用憑證（只在記憶體）', async () => {
    vi.mocked(setActiveStrategy).mockResolvedValue(overview({ activeVersion: 'v1' }));
    const dialog = await openRollback();
    await userEvent.type(within(dialog).getByLabelText('管理憑證'), SECRET);
    await userEvent.click(within(dialog).getByRole('button', { name: '確認退回' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: '退回此版本' }));
    expect(screen.getByLabelText('管理憑證')).toHaveValue(SECRET);
  });

  it('401 顯示「管理憑證不正確」、清掉輸入，畫面維持原本設定，也不再沿用', async () => {
    vi.mocked(setActiveStrategy).mockRejectedValue(new ApiError(401, '/api/strategy/active 失敗：HTTP 401'));
    const dialog = await openRollback();
    await userEvent.type(within(dialog).getByLabelText('管理憑證'), SECRET);
    await userEvent.click(within(dialog).getByRole('button', { name: '確認退回' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('管理憑證不正確');
    expect(within(dialog).getByLabelText('管理憑證')).toHaveValue('');
    expect(within(dialog).getByRole('button', { name: '確認退回' })).toBeEnabled();
    expect(document.body).not.toHaveTextContent(SECRET);
    expect(screen.getByRole('article', { name: '策略版本 v2' })).toHaveTextContent('使用中');

    await userEvent.click(within(dialog).getByRole('button', { name: '取消' }));
    await userEvent.click(screen.getByRole('button', { name: '退回此版本' }));
    expect(screen.getByLabelText('管理憑證')).toHaveValue('');
  });

  it('其他錯誤顯示通用訊息，不含憑證與內部細節', async () => {
    vi.mocked(setActiveStrategy).mockRejectedValue(new ApiError(500, '/api/strategy/active 失敗：HTTP 500'));
    const dialog = await openRollback();
    await userEvent.type(within(dialog).getByLabelText('管理憑證'), SECRET);
    await userEvent.click(within(dialog).getByRole('button', { name: '確認退回' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('操作失敗，設定沒有變更');
    expect(document.body).not.toHaveTextContent(SECRET);
  });

  it('關閉自動更換前要說明自動退回也會停用，成功後更新開關狀態', async () => {
    vi.mocked(setStrategyAutoUpdate).mockResolvedValue(overview({ autoUpdateEnabled: false }));
    renderTab();
    await userEvent.click(await screen.findByRole('button', { name: '關閉自動更換' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('自動退回也會停用');

    await userEvent.type(within(dialog).getByLabelText('管理憑證'), SECRET);
    await userEvent.click(within(dialog).getByRole('button', { name: '確認關閉' }));
    expect(setStrategyAutoUpdate).toHaveBeenCalledWith(false, SECRET);
    expect(await screen.findByText('自動更換：關閉')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '開啟自動更換' })).toBeInTheDocument();
  });
});
