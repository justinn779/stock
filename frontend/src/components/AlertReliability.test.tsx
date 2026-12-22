import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { addSymbol, fetchIndicatorCatalog, fetchQuotes, fetchScreenerSignals, fetchSmartOrderRules, fetchSmartOrderTriggers, fetchSymbols, fetchTelegramStatus, runIngestion } from '../api';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import { lastCheckView } from '../lastCheckFormat';
import type { SmartOrderLastCheck, SmartOrderRule } from '../types';
import { SmartOrderPanel } from './SmartOrderPanel';

// 其他 API 一律回空陣列；這份測試只關心智慧單清單和「新增標的後重抓報價」
vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(Object.entries(actual).map(([k, v]) => [k, typeof v === 'function' ? vi.fn().mockResolvedValue([]) : v]));
});

const NOW = new Date('2026-12-23T10:00:00+08:00');

function check(overrides: Partial<SmartOrderLastCheck>): SmartOrderLastCheck {
  return {
    checkedAt: '2026-12-23T09:31:05+08:00',
    stage: 'INTRADAY',
    result: 'NOT_MET',
    price: 2160,
    quoteTs: '2026-12-23T09:30:58+08:00',
    skipReason: null,
    ...overrides,
  };
}

describe('lastCheckView', () => {
  it('舊版後端沒有 lastCheck 欄位時不顯示；null 顯示尚未檢查', () => {
    expect(lastCheckView(undefined, NOW)).toBeNull();
    expect(lastCheckView(null, NOW)).toEqual({ text: '尚未檢查', warning: false });
  });

  it('成立／不成立：顯示時間與價格（小數位數同自選股）', () => {
    expect(lastCheckView(check({}), NOW)).toEqual({ text: '最後檢查 09:31，價格 2160.00', warning: false });
    expect(lastCheckView(check({ result: 'MET' }), NOW)?.text).toBe('最後檢查 09:31，價格 2160.00');
  });

  it('條件沒用到報價時只顯示時間', () => {
    expect(lastCheckView(check({ price: null, quoteTs: null }), NOW)?.text).toBe('最後檢查 09:31');
  });

  it('收盤判斷帶日期', () => {
    const view = lastCheckView(check({ stage: 'EOD', price: null, checkedAt: '2026-12-22T15:15:02+08:00' }), NOW);
    expect(view).toEqual({ text: '最後檢查 12/22 15:15（收盤判斷）', warning: false });
  });

  it('未判斷：用警示並寫出原因，缺原因時也不留空', () => {
    expect(lastCheckView(check({ result: 'SKIPPED', price: null, skipReason: '報價已過期' }), NOW)).toEqual({
      text: '09:31 未判斷：報價已過期',
      warning: true,
    });
    expect(lastCheckView(check({ result: 'SKIPPED', skipReason: null }), NOW)?.text).toBe('09:31 未判斷：原因不明');
  });

  it('檢查時間不是今天（台北）時加上日期，不管輸入的時區寫法', () => {
    expect(lastCheckView(check({ checkedAt: '2026-12-22T09:31:05+08:00' }), NOW)?.text).toBe('最後檢查 12/22 09:31，價格 2160.00');
    // UTC 的 12/22 17:00 其實是台北 12/23 01:00，算今天
    expect(lastCheckView(check({ checkedAt: '2026-12-22T17:00:00Z' }), NOW)?.text).toBe('最後檢查 01:00，價格 2160.00');
  });
});

function rule(id: number, overrides: Partial<SmartOrderRule>): SmartOrderRule {
  return {
    id,
    name: `規則${id}`,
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
    ...overrides,
  };
}

describe('SmartOrderPanel 最後檢查與今日已武裝', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    vi.mocked(fetchIndicatorCatalog).mockResolvedValue([]);
    vi.mocked(fetchSmartOrderTriggers).mockResolvedValue([]);
    vi.mocked(fetchTelegramStatus).mockResolvedValue({ botConfigured: true, bound: true, boundCount: 1 });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('假資料的四種情況與舊格式都正確顯示', async () => {
    vi.mocked(fetchSmartOrderRules).mockResolvedValue([
      rule(1, { armedToday: true, lastCheck: check({}) }),
      rule(2, { armedToday: true, lastCheck: check({ result: 'SKIPPED', price: null, quoteTs: null, skipReason: '報價已過期' }) }),
      rule(3, { market: 'US', armedToday: false, lastCheck: check({ stage: 'EOD', price: null, quoteTs: null, checkedAt: '2026-12-22T15:15:02+08:00' }) }),
      rule(4, { market: 'US', armedToday: false, lastCheck: null }),
      rule(5, {}),
    ]);
    render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} />);
    const items = await screen.findAllByRole('listitem');
    const rules = items.filter((li) => li.classList.contains('smart-order-rule-item'));
    const lastCheck = (i: number) => rules[i].querySelector('.smart-order-last-check');

    expect(lastCheck(0)).toHaveTextContent('最後檢查 09:31，價格 2160.00');
    expect(lastCheck(0)).not.toHaveClass('quote-warning');
    expect(lastCheck(1)).toHaveTextContent('09:31 未判斷：報價已過期');
    expect(lastCheck(1)).toHaveClass('quote-warning');
    expect(lastCheck(2)).toHaveTextContent('最後檢查 12/22 15:15（收盤判斷）');
    expect(lastCheck(3)).toHaveTextContent('尚未檢查');
    expect(lastCheck(4)).toBeNull();

    // 今日已武裝改用後端的 armedToday
    expect(rules[0]).toHaveTextContent('今日已武裝');
    expect(rules[2]).toHaveTextContent('待隔日條件成立');
  });

  it('沒有 armedToday（舊版後端）時照舊用 armedDate 比較；armedToday 優先', async () => {
    const today = new Date().toISOString().slice(0, 10);
    vi.mocked(fetchSmartOrderRules).mockResolvedValue([
      rule(1, { armedDate: today }),
      rule(2, { armedDate: today, armedToday: false }),
      rule(3, { armedDate: null, armedToday: true }),
      rule(4, { active: false, armedToday: true }),
    ]);
    render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} />);
    const items = (await screen.findAllByRole('listitem')).filter((li) => li.classList.contains('smart-order-rule-item'));
    expect(items[0]).toHaveTextContent('今日已武裝');
    expect(items[1]).toHaveTextContent('待隔日條件成立');
    expect(items[2]).toHaveTextContent('今日已武裝');
    expect(items[3]).toHaveTextContent('已停用');
  });
});

describe('新增標的後立刻重抓報價', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchSymbols).mockResolvedValue([]);
    vi.mocked(fetchQuotes).mockResolvedValue([]);
    vi.mocked(fetchScreenerSignals).mockResolvedValue({
      dataDate: null,
      completedAt: null,
      strategyVersion: null,
      scannedCount: 0,
      scannedByMarket: { TWSE: 0, TPEX: 0 },
      eligibleCount: 0,
      long: [],
      short: [],
      lastRun: null,
      disclaimer: '',
    });
    vi.mocked(addSymbol).mockResolvedValue({ code: '2330', market: 'TW', nameZh: '台積電', nameEn: null });
  });

  it('加入成功後呼叫 /api/ingestion/run，完成後再讀一次報價', async () => {
    render(
      <ColorConventionProvider>
        <App />
      </ColorConventionProvider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /台積電/ }));
    await waitFor(() => expect(runIngestion).toHaveBeenCalledTimes(1));
    expect(vi.mocked(addSymbol).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(runIngestion).mock.invocationCallOrder[0]);

    const quoteReadsBefore = vi.mocked(fetchQuotes).mock.calls.length;
    await waitFor(() => expect(vi.mocked(fetchQuotes).mock.calls.length).toBeGreaterThan(quoteReadsBefore - 1));
    // 重抓完成後的那次讀取發生在 runIngestion 之後
    const afterIngestion = vi.mocked(fetchQuotes).mock.invocationCallOrder.filter((n) => n > vi.mocked(runIngestion).mock.invocationCallOrder[0]);
    expect(afterIngestion.length).toBeGreaterThanOrEqual(1);
  });

  it('重抓失敗不影響畫面（等下一次自動更新）', async () => {
    vi.mocked(runIngestion).mockRejectedValueOnce(new Error('boom'));
    render(
      <ColorConventionProvider>
        <App />
      </ColorConventionProvider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: /台積電/ }));
    await waitFor(() => expect(runIngestion).toHaveBeenCalled());
    expect(screen.queryByText(/boom/)).not.toBeInTheDocument();
  });
});
