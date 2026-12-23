import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSmartOrderRule, fetchIndicatorCatalog, fetchSmartOrderRules, fetchSmartOrderTriggers, fetchTelegramStatus } from '../api';
import { SmartOrderPanel } from './SmartOrderPanel';

vi.mock('../api', () => ({
  fetchIndicatorCatalog: vi.fn(),
  fetchSmartOrderRules: vi.fn(),
  fetchSmartOrderTriggers: vi.fn(),
  fetchTelegramStatus: vi.fn(),
  createSmartOrderRule: vi.fn(),
  updateSmartOrderRule: vi.fn(),
  deleteSmartOrderRule: vi.fn(),
}));

const mockedFetchIndicatorCatalog = vi.mocked(fetchIndicatorCatalog);
const mockedFetchSmartOrderRules = vi.mocked(fetchSmartOrderRules);
const mockedFetchSmartOrderTriggers = vi.mocked(fetchSmartOrderTriggers);
const mockedFetchTelegramStatus = vi.mocked(fetchTelegramStatus);
const mockedCreateSmartOrderRule = vi.mocked(createSmartOrderRule);

beforeEach(() => {
  vi.clearAllMocks();
  mockedFetchIndicatorCatalog.mockResolvedValue([]);
  mockedFetchSmartOrderRules.mockResolvedValue([]);
  mockedFetchSmartOrderTriggers.mockResolvedValue([]);
  mockedFetchTelegramStatus.mockResolvedValue({ botConfigured: true, bound: true, boundCount: 1 });
  mockedCreateSmartOrderRule.mockResolvedValue({
    id: 1,
    name: '測試規則',
    scope: 'STOCK',
    market: 'TW',
    code: '2330',
    active: true,
    eodConditions: [],
    intradayConditions: [],
    conditionLogic: 'AND',
    maxNotificationsPerDay: 1,
    notifiedCountToday: 0,
    lastTriggerDate: null,
    armedDate: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  });
});

describe('SmartOrderPanel', () => {
  it('載入完成後沒有規則時顯示提示文字', async () => {
    render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} />);

    expect(await screen.findByText('目前沒有任何條件通知規則，點上面「新增規則」開始設定')).toBeInTheDocument();
  });

  it('點擊「新增規則」填入名稱並儲存會呼叫 createSmartOrderRule 並顯示 toast', async () => {
    const user = userEvent.setup();
    const showToast = vi.fn();
    render(<SmartOrderPanel trackedSymbols={[]} showToast={showToast} />);

    await screen.findByText('目前沒有任何條件通知規則，點上面「新增規則」開始設定');

    await user.click(screen.getByRole('button', { name: /新增規則/ }));
    await user.type(screen.getByPlaceholderText('例如：台積電融資過熱'), '測試規則');
    await user.type(screen.getByPlaceholderText('例如：2330'), '2330');
    await user.click(screen.getByRole('button', { name: '儲存' }));

    expect(mockedCreateSmartOrderRule).toHaveBeenCalledWith(
      expect.objectContaining({ name: '測試規則', code: '2330' }),
    );
    expect(showToast).toHaveBeenCalledWith('已新增規則「測試規則」');
  });
});
