import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchScreenerPerformance, fetchScreenerPredictions, fetchScreenerSignals } from '../api';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import { taipeiToday } from '../screenerFormat';
import type { Prediction, ScreenerSignal, ScreenerStats, SignalList, TrackedSymbol } from '../types';
import { ScreenerPanel } from './ScreenerPanel';
import { isTied } from './ScreenerSignals';

vi.mock('../api', () => ({
  fetchScreenerSignals: vi.fn(),
  fetchScreenerPredictions: vi.fn(),
  fetchScreenerPerformance: vi.fn(),
}));

function signal(overrides: Partial<ScreenerSignal> = {}): ScreenerSignal {
  return {
    rank: 1,
    code: '2330',
    name: '台積電',
    market: 'TW',
    exchange: 'TWSE',
    direction: 'LONG',
    close: 1000,
    shortScore: 0.55,
    midScore: 0.4,
    dimensions: [{ dimension: 'TECHNICAL', score: 0.8, rationale: '站上均線' }],
    expectedMovePct: 1.25,
    ...overrides,
  };
}

function signalList(overrides: Partial<SignalList> = {}): SignalList {
  return {
    dataDate: taipeiToday(),
    completedAt: null,
    strategyVersion: 'v1',
    scannedCount: 1800,
    scannedByMarket: { TWSE: 1000, TPEX: 800 },
    eligibleCount: 700,
    long: [signal()],
    short: [],
    lastRun: null,
    disclaimer: '測試警語',
    ...overrides,
  };
}

function prediction(overrides: Partial<Prediction>): Prediction {
  return {
    dataDate: '2026-12-14',
    direction: 'LONG',
    rank: 1,
    code: '1101',
    name: '台泥',
    exchange: 'TWSE',
    strategyVersion: 'v1',
    signalClose: 30,
    expectedMovePct: 1,
    status: 'PENDING',
    undeterminedReason: null,
    outcomeDate: null,
    open: null,
    targetPrice: null,
    stopPrice: null,
    high: null,
    low: null,
    close: null,
    targetHitAt: null,
    stopHitAt: null,
    openToClosePct: null,
    ...overrides,
  };
}

const stats: ScreenerStats = {
  success: 1,
  failed: 1,
  missed: 1,
  undetermined: 1,
  pending: 1,
  successRate: null,
  avgDirectionalChangePct: null,
  dailyHitRate: 40,
  controlHitRate: 30,
  dailyHitSample: 5,
  controlSample: 700,
};

function renderPanel(trackedSymbols: TrackedSymbol[] = []) {
  const onSelect = vi.fn();
  const onAdd = vi.fn();
  render(
    <ColorConventionProvider>
      <ScreenerPanel trackedSymbols={trackedSymbols} onSelect={onSelect} onAdd={onAdd} />
    </ColorConventionProvider>,
  );
  return { onSelect, onAdd };
}

describe('ScreenerPanel', () => {
  beforeEach(() => {
    vi.mocked(fetchScreenerSignals).mockReset().mockResolvedValue(signalList());
    vi.mocked(fetchScreenerPredictions).mockReset().mockResolvedValue({ items: [], page: 0, size: 30, totalItems: 0, totalPages: 0 });
    vi.mocked(fetchScreenerPerformance)
      .mockReset()
      .mockResolvedValue({ summary: stats, daily: [], strategyVersions: ['v1'], disclaimer: '測試警語' });
  });

  it('顯示清單內容與警語；沒有符合的方向顯示空清單文字', async () => {
    renderPanel();
    const long = await screen.findByRole('region', { name: '偏多清單' });
    for (const text of ['2330', '台積電', '上市', '1,000.00', '+0.55', '+1.25%']) {
      expect(long).toHaveTextContent(text);
    }
    expect(screen.getByRole('region', { name: '偏空清單' })).toHaveTextContent('今日沒有符合條件的標的');
    // 理由預設收合，點開才看
    expect(long).not.toHaveTextContent('站上均線');
    await userEvent.click(within(long).getByRole('button', { name: '理由' }));
    expect(long).toHaveTextContent('站上均線');
    expect(screen.getByText('測試警語')).toBeInTheDocument();
    expect(screen.queryByText('資料可能已過期')).not.toBeInTheDocument();
  });

  it('顯示使用的策略版本；不是 v1 時說明分數可能和個股評分不同', async () => {
    const { unmount } = render(
      <ColorConventionProvider>
        <ScreenerPanel trackedSymbols={[]} onSelect={vi.fn()} onAdd={vi.fn()} />
      </ColorConventionProvider>,
    );
    expect(await screen.findByText('策略版本 v1')).toBeInTheDocument();
    expect(screen.queryByText(/可能和個股評分不同/)).not.toBeInTheDocument();
    unmount();

    vi.mocked(fetchScreenerSignals).mockResolvedValue(signalList({ strategyVersion: 'v3' }));
    renderPanel();
    expect(await screen.findByText('策略版本 v3')).toBeInTheDocument();
    expect(screen.getByText('依策略 v3 計算，可能和個股評分不同')).toBeInTheDocument();
  });

  it('點「＋ 加自選」會加入自選股，不開個股', async () => {
    const { onAdd, onSelect } = renderPanel();
    await screen.findByRole('region', { name: '偏多清單' });
    await userEvent.click(screen.getByRole('button', { name: '＋ 加自選' }));
    expect(onAdd).toHaveBeenCalledWith('TW', { code: '2330', nameZh: '台積電' });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('點卡片直接開個股內容，不加自選（帶著市場與名稱）', async () => {
    const { onAdd, onSelect } = renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: /查看 2330/ }));
    expect(onSelect).toHaveBeenCalledWith('2330', { market: 'TW', nameZh: '台積電' });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('已追蹤的標的顯示「查看」，點選只切換到個股頁', async () => {
    const { onAdd, onSelect } = renderPanel([{ code: '2330', market: 'TW', nameZh: '台積電', nameEn: null }]);
    await screen.findByRole('region', { name: '偏多清單' });
    const button = screen.getByRole('button', { name: '查看' });
    await userEvent.click(button);
    expect(onSelect).toHaveBeenCalledWith('2330', { market: 'TW', nameZh: '台積電' });
    expect(onAdd).not.toHaveBeenCalled();
  });

  it('「目標幅度」有說明提示', async () => {
    renderPanel();
    await screen.findByRole('region', { name: '偏多清單' });
    expect(screen.getByRole('button', { name: /目標幅度：/ })).toBeInTheDocument();
  });

  it('從未完成過時顯示尚未有篩選結果', async () => {
    vi.mocked(fetchScreenerSignals).mockResolvedValue(signalList({ dataDate: null, long: [] }));
    renderPanel();
    expect(await screen.findByText('尚未有篩選結果')).toBeInTheDocument();
  });

  it('最近一次執行失敗時保留清單並標示，資料太舊時提示過期', async () => {
    vi.mocked(fetchScreenerSignals).mockResolvedValue(
      signalList({ dataDate: '2000-01-03', lastRun: { status: 'FAILED', dataDate: '2000-01-04', finishedAt: null } }),
    );
    renderPanel();
    expect(await screen.findByText('最近一次更新失敗，顯示 2000-01-03 的結果')).toBeInTheDocument();
    expect(screen.getByText('資料可能已過期')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '偏多清單' })).toHaveTextContent('台積電');
  });

  it('第一次載入就失敗時顯示錯誤文字，可重新載入', async () => {
    vi.mocked(fetchScreenerSignals).mockRejectedValueOnce(new Error('HTTP 500'));
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: '重新載入' }));
    expect(await screen.findByRole('region', { name: '偏多清單' })).toBeInTheDocument();
  });

  it('歷史結果顯示四種結果與等待中，比例為 null 顯示「—」', async () => {
    vi.mocked(fetchScreenerPredictions).mockResolvedValue({
      items: [
        prediction({ rank: 1, code: '1', status: 'SUCCESS' }),
        prediction({ rank: 2, code: '2', status: 'FAILED' }),
        prediction({ rank: 3, code: '3', status: 'MISSED' }),
        prediction({ rank: 4, code: '4', status: 'UNDETERMINED', undeterminedReason: 'MINUTE_DATA_MISSING' }),
        prediction({ rank: 5, code: '5', status: 'PENDING' }),
      ],
      page: 0,
      size: 30,
      totalItems: 5,
      totalPages: 1,
    });
    renderPanel();
    await userEvent.click(screen.getByRole('tab', { name: '歷史結果' }));

    expect(await screen.findByText('✓ 成功')).toBeInTheDocument();
    expect(screen.getByText('✕ 失敗')).toBeInTheDocument();
    expect(screen.getByText('－ 未達')).toBeInTheDocument();
    expect(screen.getByText('？ 無法判定（缺分鐘資料）')).toBeInTheDocument();
    expect(screen.getByText('… 等待結果')).toBeInTheDocument();

    const summary = screen.getByRole('region', { name: '累計成效' });
    expect(within(summary).getByText('實際成功率').nextElementSibling).toHaveTextContent('—');
    expect(summary).toHaveTextContent('40.00%／30.00%');
    expect(summary).toHaveTextContent('樣本數 5／700');
  });

  it('方向、策略版本與換頁都送到 API', async () => {
    vi.mocked(fetchScreenerPredictions).mockResolvedValue({
      items: [prediction({})],
      page: 0,
      size: 30,
      totalItems: 31,
      totalPages: 2,
    });
    renderPanel();
    await userEvent.click(screen.getByRole('tab', { name: '歷史結果' }));
    await screen.findByRole('option', { name: 'v1' });

    await userEvent.click(screen.getByRole('button', { name: '下一頁' }));
    await waitFor(() =>
      expect(fetchScreenerPredictions).toHaveBeenLastCalledWith({ direction: undefined, strategyVersion: undefined }, 1, 30),
    );

    await userEvent.selectOptions(screen.getByLabelText('方向'), 'SHORT');
    await userEvent.selectOptions(screen.getByLabelText('策略版本'), 'v1');
    await waitFor(() =>
      expect(fetchScreenerPredictions).toHaveBeenLastCalledWith({ direction: 'SHORT', strategyVersion: 'v1' }, 0, 30),
    );
    expect(fetchScreenerPerformance).toHaveBeenLastCalledWith({ direction: 'SHORT', strategyVersion: 'v1' });
  });
});

describe('isTied（同分判斷）', () => {
  const sig = (shortScore: number) => ({ shortScore }) as never;
  it('四捨五入到 2 位後和上一名或下一名相同才算同分', () => {
    const items = [sig(0.4812), sig(0.4791), sig(0.3)];
    expect(isTied(items, 0)).toBe(true);
    expect(isTied(items, 1)).toBe(true);
    expect(isTied(items, 2)).toBe(false);
    expect(isTied([sig(0.5)], 0)).toBe(false);
  });
});
