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
    expect(screen.getByTestId('new-rule-note')).toHaveTextContent('新規則從下一個交易日盤中開始檢查');
    await user.type(screen.getByPlaceholderText('例如：台積電融資過熱'), '測試規則');
    await user.type(screen.getByLabelText('搜尋個股'), '2330');
    await user.click(await screen.findByRole('button', { name: /2330.*台積電/ }));
    await user.click(screen.getByRole('button', { name: '儲存' }));

    expect(mockedCreateSmartOrderRule).toHaveBeenCalledWith(
      expect.objectContaining({ name: '測試規則', code: '2330' }),
    );
    expect(showToast).toHaveBeenCalledWith('已新增規則「測試規則」。新規則從下一個交易日盤中開始檢查。這檔不在自選股，條件照常檢查。');
  });

  const CATALOG = [
    { key: 'PRICE_VS_MA20', label: '價格：目前價 - MA20', timing: 'INTRADAY', scope: 'STOCK', valueType: 'NUMBER' },
    { key: 'PRICE_CHANGE_PCT', label: '價格：今日漲跌幅', timing: 'INTRADAY', scope: 'STOCK', valueType: 'NUMBER' },
    { key: 'RSI14', label: '技術：RSI(14)', timing: 'INTRADAY', scope: 'STOCK', valueType: 'NUMBER' },
  ] as never;

  it.each([
    ['跌破 20 日均線', '目前價跌破 20 日均線', [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }], 'AND'],
    ['站上 20 日均線', '目前價站上 20 日均線', [{ indicatorKey: 'PRICE_VS_MA20', operator: 'GT', value: '0' }], 'AND'],
    ['單日漲跌超過 3%', '今日漲幅達 3% 以上，或今日跌幅達 3% 以上', [{ indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GTE', value: '3' }, { indicatorKey: 'PRICE_CHANGE_PCT', operator: 'LTE', value: '-3' }], 'OR'],
    ['RSI 過熱', 'RSI 達 70 以上（過熱）', [{ indicatorKey: 'RSI14', operator: 'GTE', value: '70' }], 'AND'],
    ['RSI 過冷', 'RSI 在 30 以下（過冷）', [{ indicatorKey: 'RSI14', operator: 'LTE', value: '30' }], 'AND'],
  ])('範本「%s」：帶入條件、白話顯示、存檔內容和手動相同條件一致', async (label, plain, intraday, logic) => {
    const user = userEvent.setup();
    mockedFetchIndicatorCatalog.mockResolvedValue(CATALOG);
    render(<SmartOrderPanel trackedSymbols={[{ code: '2330', market: 'TW', nameZh: '台積電', nameEn: null }]} showToast={vi.fn()} />);
    await screen.findByText(/目前沒有任何條件通知規則/);
    await user.click(screen.getByRole('button', { name: /新增規則/ }));
    await user.type(screen.getByLabelText('搜尋個股'), '2330');
    await user.click(await screen.findByRole('button', { name: /2330.*台積電/ }));
    await user.click(screen.getByRole('button', { name: label }));

    expect(screen.getByTestId('rule-plain')).toHaveTextContent(`白話：盤中：${plain}`);
    expect(screen.getByPlaceholderText('例如：台積電融資過熱')).toHaveValue(`台積電${label}`);
    await user.click(screen.getByRole('button', { name: '儲存' }));
    expect(mockedCreateSmartOrderRule).toHaveBeenCalledWith({
      name: `台積電${label}`,
      scope: 'STOCK',
      market: 'TW',
      code: '2330',
      active: true,
      eodConditions: [],
      intradayConditions: intraday,
      conditionLogic: logic,
      maxNotificationsPerDay: 1,
    });
  });

  it('範本帶入後仍可修改條件的數值', async () => {
    const user = userEvent.setup();
    mockedFetchIndicatorCatalog.mockResolvedValue(CATALOG);
    render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} />);
    await screen.findByText(/目前沒有任何條件通知規則/);
    await user.click(screen.getByRole('button', { name: /新增規則/ }));
    await user.click(screen.getByRole('button', { name: 'RSI 過熱' }));
    const value = screen.getByPlaceholderText('門檻值');
    await user.clear(value);
    await user.type(value, '80');
    expect(screen.getByTestId('rule-plain')).toHaveTextContent('RSI 達 80 以上');
  });

  it('規則清單用白話顯示條件；通知紀錄顯示規則名稱、股票與條件，規則刪除後仍看得懂', async () => {
    const user = userEvent.setup();
    mockedFetchIndicatorCatalog.mockResolvedValue(CATALOG);
    mockedFetchSmartOrderRules.mockResolvedValue([
      {
        id: 3, name: '台積電跌破月線', scope: 'STOCK', market: 'TW', code: '2330', active: true, eodConditions: [],
        intradayConditions: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }], conditionLogic: 'AND',
        maxNotificationsPerDay: 1, notifiedCountToday: 0, lastTriggerDate: null, armedDate: null, createdAt: '', updatedAt: '',
      },
    ]);
    mockedFetchSmartOrderTriggers.mockResolvedValue([
      { id: 11, ruleId: 3, ruleName: '台積電跌破月線', ruleScope: 'STOCK', ruleMarket: 'TW', ruleCode: '2330', triggeredAt: '2026-12-24T10:32:05+08:00', stage: 'INTRADAY', matchedConditions: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }], notifyStatus: 'SENT', errorMessage: null },
      { id: 4, ruleId: 1, ruleName: null, ruleScope: null, ruleMarket: null, ruleCode: null, triggeredAt: '2026-12-11T15:15:01+08:00', stage: 'EOD', matchedConditions: [{ indicatorKey: 'RSI14', operator: 'LTE', value: '30' }], notifyStatus: 'SENT', errorMessage: null },
    ]);
    render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} />);
    expect(await screen.findByText('盤中：目前價跌破 20 日均線')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /通知紀錄/ }));
    const items = screen.getAllByRole('listitem').filter((li) => li.className.includes('smart-order-trigger-item'));
    expect(items[0]).toHaveTextContent('台積電跌破月線');
    expect(items[0]).toHaveTextContent('2330');
    expect(items[0]).toHaveTextContent('目前價跌破 20 日均線');
    // 舊紀錄、規則也已刪除
    expect(items[1]).toHaveTextContent('已刪除的規則');
    expect(items[1]).toHaveTextContent('RSI 在 30 以下（過冷）');
  });

  it('openNew 變動時直接打開新增表單', async () => {
    const { rerender } = render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} openNew={0} />);
    await screen.findByText(/目前沒有任何條件通知規則/);
    expect(screen.queryByLabelText('搜尋個股')).not.toBeInTheDocument();
    rerender(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} openNew={1} />);
    expect(await screen.findByLabelText('搜尋個股')).toBeInTheDocument();
  });
});
