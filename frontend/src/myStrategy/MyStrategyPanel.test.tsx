import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MyStrategyApiError, fetchMyStrategyOptions, fetchTrial, fetchTrialTrades, submitTrial } from '../api';
import { OPTIONS, makeResult, makeTrial } from './fixtures';
import { MyStrategyPanel } from './MyStrategyPanel';
import { STORAGE_KEY } from './storage';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return { ...actual, fetchMyStrategyOptions: vi.fn(), submitTrial: vi.fn(), fetchTrial: vi.fn(), fetchTrialTrades: vi.fn() };
});

// recharts 在 jsdom 沒有尺寸，換成簡單的替身
vi.mock('recharts', () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { ResponsiveContainer: Stub, LineChart: Stub, Line: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null };
});

beforeEach(() => {
  localStorage.clear();
  vi.mocked(fetchMyStrategyOptions).mockReset().mockResolvedValue(OPTIONS);
  vi.mocked(submitTrial).mockReset();
  vi.mocked(fetchTrial).mockReset();
  vi.mocked(fetchTrialTrades).mockReset();
});

async function setup() {
  render(<MyStrategyPanel />);
  await screen.findByRole('button', { name: '試算' });
}

function error(status: number, code: string, message: string, extra: { field?: string | null; retry?: number | null } = {}) {
  return new MyStrategyApiError(status, '/api/my-strategy/trials', { code, message, field: extra.field ?? null }, extra.retry ?? null);
}

describe('我的策略：編輯與試算', () => {
  it('依 options 的預設值載入編輯畫面，四區都有', async () => {
    await setup();
    for (const name of ['基本', '賣出', '資金']) expect(screen.getByRole('region', { name })).toBeInTheDocument();
    expect(screen.getByText('進階：條件')).toBeInTheDocument();
    expect(screen.getByLabelText('投入金額')).toHaveValue(100000);
    // 技術面 50、籌碼面 30（不換算成合計 100）
    expect(screen.getByLabelText('技術面與籌碼面比重')).toHaveTextContent('技術面 50、籌碼面 30');
  });

  it('options 讀取失敗：顯示錯誤與重新讀取按鈕', async () => {
    vi.mocked(fetchMyStrategyOptions).mockRejectedValueOnce(new Error('x'));
    render(<MyStrategyPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent('讀取策略選項失敗');
    await userEvent.click(screen.getByRole('button', { name: '重新讀取' }));
    expect(await screen.findByRole('button', { name: '試算' })).toBeInTheDocument();
  });

  it('超出範圍：欄位旁提示怎麼改，並停用「試算」', async () => {
    await setup();
    const days = screen.getByLabelText('最長持有天數');
    await userEvent.clear(days);
    await userEvent.type(days, '90');
    expect(screen.getByText(/最長持有天數要在 1 天 到 60 天/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '試算' })).toBeDisabled();
    await userEvent.clear(days);
    await userEvent.type(days, '20');
    expect(screen.getByRole('button', { name: '試算' })).toBeEnabled();
  });

  it('沒有條件時，「條件不再成立」停用並說明原因；加上條件後可以勾選', async () => {
    await setup();
    const box = screen.getByLabelText(/進場條件不再成立/);
    expect(box).toBeDisabled();
    expect(screen.getByText(/要先在「進階」加上條件/)).toBeInTheDocument();
    await userEvent.click(screen.getByText('進階：條件'));
    await userEvent.click(screen.getByRole('button', { name: '＋新增條件' }));
    expect(screen.getByLabelText(/進場條件不再成立/)).toBeEnabled();
  });

  it('選偏空：提示放空限制', async () => {
    await setup();
    expect(screen.queryByText(/券源和借券費用/)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('方向'), 'SHORT');
    expect(screen.getByText(/券源和借券費用/)).toBeInTheDocument();
  });

  it('只有按「試算」才送出；送出內容保留 picksPerDirection 與 skipLimitLocked', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial());
    await setup();
    await userEvent.selectOptions(screen.getByLabelText('分配方式'), 'SCORE_WEIGHTED');
    expect(submitTrial).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    await screen.findByLabelText('試算結果');
    expect(submitTrial).toHaveBeenCalledTimes(1);
    const [principal, strategy] = vi.mocked(submitTrial).mock.calls[0];
    expect(principal).toBe(100000);
    expect(strategy.allocation.mode).toBe('SCORE_WEIGHTED');
    expect(strategy.allocation.amountPerStock).toBeNull();
    expect(strategy.picksPerDirection).toBe(5);
    expect(strategy.skipLimitLocked).toBe(true);
  });
});

describe('我的策略：試算結果', () => {
  it('依序顯示結論、數字、提醒、說明、警語；成功率有說明', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial());
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    const result = await screen.findByLabelText('試算結果');
    const r = within(result);
    expect(r.getByText(/10 萬元變成 11.83 萬元/)).toBeInTheDocument();
    expect(r.getByText('118,300 元')).toBeInTheDocument();
    expect(r.getByText('+18.3%')).toBeInTheDocument();
    expect(r.getByText('54.8%')).toBeInTheDocument();
    expect(r.getAllByText(/下跌 8.1%/).length).toBeGreaterThan(0);
    expect(r.getByText('已賣出 42')).toBeInTheDocument();
    expect(r.getByText(/和「選股策略」的回測成功率算法不同/)).toBeInTheDocument();
    expect(r.getByLabelText('提醒')).toHaveTextContent('只用過去一年試算');
    expect(r.getByText('歷史試算不代表未來績效，也不是投資建議。')).toBeInTheDocument();
    expect(r.getByRole('img', { name: /策略從 100,000 元 到 118,300 元/ })).toBeInTheDocument();
  });

  it('虧損照實顯示，字級與賺錢相同（同一個 class），並有負號文字', async () => {
    const result = makeResult({ finalValue: 91000, returnPct: -9, successRate: null, conclusion: '輸給大盤。' });
    vi.mocked(submitTrial).mockResolvedValue(makeTrial({ result }));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    const el = await screen.findByText('−9%');
    expect(el).toHaveClass('ms-big');
    expect(el).toHaveClass('ms-down');
    expect(screen.getByText('—')).toBeInTheDocument(); // 成功率 null
  });

  it('修改後還沒重新試算，舊結果標示「設定已變更」', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial());
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    await screen.findByLabelText('試算結果');
    expect(screen.queryByText(/設定已變更/)).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('方向'), 'BOTH');
    expect(screen.getByText(/設定已變更/)).toBeInTheDocument();
  });

  it('逐筆明細展開才讀取，賣出原因顯示中文，可換頁', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial());
    const trade = {
      dataDate: '2026-03-02', direction: 'LONG' as const, rank: 1, code: '2330', name: '台積電', shortScore: 0.5, midScore: 0.4,
      status: 'CLOSED' as const, entryDate: '2026-03-03', entryPrice: 900, shares: 100, amount: 90000, targetPrice: 972, stopPrice: 864,
      exitDate: '2026-03-10', exitPrice: 972, exitReason: 'TAKE_PROFIT' as const, adjustmentFactor: 1, holdingDays: 6, netReturnPct: 7.4, profit: 6660,
    };
    vi.mocked(fetchTrialTrades).mockResolvedValue({ items: [trade], page: 0, size: 20, totalItems: 41, totalPages: 3 });
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    await screen.findByLabelText('試算結果');
    expect(fetchTrialTrades).not.toHaveBeenCalled();
    await userEvent.click(screen.getByText('逐筆明細'));
    expect(await screen.findByText('2330 台積電')).toBeInTheDocument();
    expect(within(screen.getByText('2330 台積電').closest('li') as HTMLElement).getByText('停利')).toBeInTheDocument();
    expect(screen.getByText('+7.4%')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '下一頁' }));
    expect(fetchTrialTrades).toHaveBeenLastCalledWith('trial-1', 1, 20);
  });
});

describe('我的策略：試算狀態與錯誤', () => {
  it('排隊與計算中：顯示試算中與前面幾個，之後每 2 秒查一次直到完成', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial({ status: 'QUEUED', queueAhead: 2, result: null }));
    vi.mocked(fetchTrial).mockResolvedValue(makeTrial());
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText(/試算中…前面還有 2 個/)).toBeInTheDocument();
    expect(fetchTrial).not.toHaveBeenCalled();
    await screen.findByLabelText('試算結果', undefined, { timeout: 4000 });
    expect(fetchTrial).toHaveBeenCalledWith('trial-1');
  }, 8000);

  it('離開頁面後停止查詢', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial({ status: 'RUNNING', result: null }));
    vi.mocked(fetchTrial).mockResolvedValue(makeTrial({ status: 'RUNNING', result: null }));
    const { unmount } = render(<MyStrategyPanel />);
    await userEvent.click(await screen.findByRole('button', { name: '試算' }));
    await waitFor(() => expect(submitTrial).toHaveBeenCalled());
    unmount();
    await new Promise((r) => setTimeout(r, 2600));
    expect(fetchTrial).not.toHaveBeenCalled();
  }, 8000);

  it('409 每日選股執行中：說明並提供重試，不自動重送', async () => {
    vi.mocked(submitTrial).mockRejectedValueOnce(error(409, 'SCREENER_PRIORITY', 'x'));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText('正在產生今天的每日選股，完成後再試。')).toBeInTheDocument();
    expect(submitTrial).toHaveBeenCalledTimes(1);
    vi.mocked(submitTrial).mockResolvedValueOnce(makeTrial());
    await userEvent.click(screen.getByRole('button', { name: '重試' }));
    await screen.findByLabelText('試算結果');
    expect(submitTrial).toHaveBeenCalledTimes(2);
  });

  it('INTERRUPTED 也視為讓給每日選股', async () => {
    vi.mocked(submitTrial).mockResolvedValue(makeTrial({ status: 'INTERRUPTED', result: null }));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText('正在產生今天的每日選股，完成後再試。')).toBeInTheDocument();
  });

  it('429：顯示後端訊息，並依 Retry-After 停用按鈕', async () => {
    vi.mocked(submitTrial).mockRejectedValueOnce(error(429, 'RATE_LIMITED', '試算次數太多了', { retry: 30 }));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText('試算次數太多了')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /試算（\d+ 秒後可再試）/ })).toBeDisabled();
  });

  it('503 資料準備中', async () => {
    vi.mocked(submitTrial).mockRejectedValueOnce(error(503, 'DATA_NOT_READY', 'x'));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText('資料準備中，請稍後再試。')).toBeInTheDocument();
  });

  it('輪詢時 404（結果過期）：自動重送一次', async () => {
    vi.mocked(submitTrial)
      .mockResolvedValueOnce(makeTrial({ status: 'RUNNING', result: null }))
      .mockResolvedValueOnce(makeTrial());
    vi.mocked(fetchTrial).mockRejectedValueOnce(error(404, 'TRIAL_NOT_FOUND', 'x'));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    await screen.findByLabelText('試算結果', undefined, { timeout: 4000 });
    expect(submitTrial).toHaveBeenCalledTimes(2);
  }, 8000);

  it('400：顯示後端 message，對應到欄位旁', async () => {
    vi.mocked(submitTrial).mockRejectedValueOnce(error(400, 'INVALID_PARAMETER', '最長持有天數太長，請改成 60 以內', { field: 'strategy.exit.maxHoldingDays' }));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    const msg = await screen.findByText('最長持有天數太長，請改成 60 以內');
    expect(msg.id).toMatch(/days-err$/);
  });

  it('400 沒有對應欄位：顯示在表單頂端', async () => {
    vi.mocked(submitTrial).mockRejectedValueOnce(error(400, 'INVALID_PARAMETER', '設定組合不合理'));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText('設定組合不合理')).toBeInTheDocument();
  });

  it('其他錯誤：顯示失敗與重試', async () => {
    vi.mocked(submitTrial).mockRejectedValueOnce(new Error('network'));
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '試算' }));
    expect(await screen.findByText('試算失敗，請稍後再試')).toBeInTheDocument();
  });
});

describe('我的策略：儲存、改名、複製、刪除', () => {
  function stored() {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{"items":[]}') as { items: { name: string; principal: number }[] };
  }

  it('不登入就能儲存；左側列出，重新載入頁面還在', async () => {
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '儲存' }));
    expect(await screen.findByText(/已儲存「我的策略 1」/)).toBeInTheDocument();
    expect(stored().items.map((i) => i.name)).toEqual(['我的策略 1']);
    expect(within(screen.getByLabelText('已儲存的策略')).getByText('我的策略 1')).toBeInTheDocument();
    expect(screen.getByText('存在這個瀏覽器。換裝置或清除瀏覽資料後就會不見。')).toBeInTheDocument();
  });

  it('改名並儲存變更；名稱空白不能存', async () => {
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '儲存' }));
    const name = screen.getByLabelText('策略名稱');
    await userEvent.clear(name);
    expect(screen.getByRole('button', { name: '儲存變更' })).toBeDisabled();
    await userEvent.type(name, '我的短線');
    await userEvent.click(screen.getByRole('button', { name: '儲存變更' }));
    expect(stored().items.map((i) => i.name)).toEqual(['我的短線']);
  });

  it('複製、刪除（要確認）', async () => {
    await setup();
    await userEvent.click(screen.getByRole('button', { name: '儲存' }));
    await userEvent.click(screen.getByRole('button', { name: '複製 我的策略 1' }));
    await waitFor(() => expect(stored().items.map((i) => i.name)).toEqual(['我的策略 1', '我的策略 1（複製）']));
    await userEvent.click(screen.getByRole('button', { name: '刪除 我的策略 1（複製）' }));
    expect(stored().items).toHaveLength(2); // 還沒確認
    await userEvent.click(screen.getByRole('button', { name: '確認刪除 我的策略 1（複製）' }));
    expect(stored().items.map((i) => i.name)).toEqual(['我的策略 1']);
  });

  it('寫入失敗：顯示錯誤，不顯示儲存成功', async () => {
    await setup();
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await userEvent.click(screen.getByRole('button', { name: '儲存' }));
    expect(await screen.findByText(/策略沒有儲存/)).toBeInTheDocument();
    expect(screen.queryByText(/已儲存「/)).not.toBeInTheDocument();
    spy.mockRestore();
  });

  it('瀏覽器裡的資料損壞：告知使用者、原內容已備份', async () => {
    localStorage.setItem(STORAGE_KEY, '{壞');
    render(<MyStrategyPanel />);
    expect(await screen.findByText(/已損壞，無法讀取/)).toHaveTextContent('已另存備份');
    expect(localStorage.getItem('stockwash.myStrategies.backup')).toBe('{壞');
  });

  it('選已儲存的策略會載入它的設定', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        homeStrategyId: 'a',
        homeView: 'PICKS',
        items: [{ id: 'a', name: '範例', sourceTemplateId: null, principal: 250000, strategy: { ...OPTIONS.defaults.strategy, direction: 'SHORT' }, createdAt: '2026-12-21T14:00:00+08:00', updatedAt: '2026-12-21T14:00:00+08:00' }],
      }),
    );
    await setup();
    await userEvent.click(within(screen.getByLabelText('已儲存的策略')).getByText('範例'));
    expect(screen.getByLabelText('投入金額')).toHaveValue(250000);
    expect(screen.getByLabelText('方向')).toHaveValue('SHORT');
    expect(screen.getByLabelText('策略名稱')).toHaveValue('範例');
  });
});
