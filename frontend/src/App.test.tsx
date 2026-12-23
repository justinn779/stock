import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import * as api from './api';
import { ColorConventionProvider } from './hooks/useColorConvention';
import { taipeiToday } from './screenerFormat';
import type { SignalList, TrackedSymbol } from './types';

// 其他 API 一律回空值；這份測試只關心主分頁、加入自選與「查看」
vi.mock('./api', async () => {
  const names = [
    'addSymbol', 'fetchBacktest', 'fetchChipHistory', 'fetchFundamentalHistory', 'fetchMacroHistory', 'fetchPriceHistory',
    'fetchQuoteHistory', 'fetchQuotes', 'fetchStandardScore', 'fetchSymbols', 'fetchUsChipHistory', 'fetchUsFundamentalHistory',
    'fetchUsMacroHistory', 'removeSymbol', 'runChipIngestion', 'runFundamentalIngestion', 'runIngestion', 'runMacroIngestion',
    'runPriceIngestion', 'runSignals', 'runUsChipIngestion', 'runUsFundamentalIngestion', 'runUsMacroIngestion', 'runUsPriceIngestion',
    'fetchScreenerSignals', 'fetchScreenerPredictions', 'fetchScreenerPerformance', 'fetchStrategy', 'fetchTuningRuns',
    'fetchIndicatorCatalog', 'fetchSmartOrderRules', 'fetchSmartOrderTriggers', 'fetchTelegramStatus',
    'fetchTemplates', 'fetchPicks', 'fetchMyStrategyOptions',
  ];
  return Object.fromEntries(names.map((n) => [n, vi.fn()]));
});

const mocked = vi.mocked(api);

const COVER: TrackedSymbol = { code: '2317', market: 'TW', nameZh: '鴻海', nameEn: null };
const TARGET: TrackedSymbol = { code: '2330', market: 'TW', nameZh: '台積電', nameEn: null };

function signals(): SignalList {
  return {
    dataDate: taipeiToday(),
    completedAt: null,
    strategyVersion: 'v1',
    scannedCount: 10,
    scannedByMarket: { TWSE: 6, TPEX: 4 },
    eligibleCount: 5,
    long: [
      {
        rank: 1,
        code: '2330',
        name: '台積電',
        market: 'TW',
        exchange: 'TWSE',
        direction: 'LONG',
        close: 1000,
        shortScore: 0.5,
        midScore: 0.4,
        dimensions: [],
        expectedMovePct: 1.2,
      },
    ],
    short: [],
    lastRun: null,
    disclaimer: '測試警語',
  };
}

let tracked: TrackedSymbol[];

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  tracked = [COVER];
  mocked.fetchSymbols.mockImplementation(async () => [...tracked]);
  mocked.addSymbol.mockImplementation(async () => {
    tracked = [...tracked, TARGET];
    return TARGET as never;
  });
  for (const name of [
    'fetchQuotes', 'fetchMacroHistory', 'fetchUsMacroHistory', 'fetchPriceHistory', 'fetchQuoteHistory', 'fetchChipHistory',
    'fetchFundamentalHistory', 'fetchUsChipHistory', 'fetchUsFundamentalHistory', 'fetchIndicatorCatalog', 'fetchSmartOrderRules',
    'fetchSmartOrderTriggers',
  ] as const) {
    (mocked[name] as ReturnType<typeof vi.fn>).mockResolvedValue([]);
  }
  mocked.fetchBacktest.mockResolvedValue(null as never);
  mocked.fetchStandardScore.mockResolvedValue(null as never);
  mocked.fetchTelegramStatus.mockResolvedValue({ botConfigured: true, bound: true, boundCount: 1 });
  mocked.fetchTemplates.mockResolvedValue({ dataDate: null, principals: [], templates: [], benchmark: null, disclaimer: '' });
  mocked.fetchScreenerSignals.mockResolvedValue(signals());
  mocked.fetchScreenerPredictions.mockResolvedValue({ items: [], page: 0, size: 30, totalItems: 0, totalPages: 0 });
});

function renderApp() {
  return render(
    <ColorConventionProvider>
      <App />
    </ColorConventionProvider>,
  );
}

function mainTab(name: string) {
  const list = screen.getByRole('tablist', { name: '主分頁' });
  return within(list).getByRole('tab', { name });
}

describe('App 主分頁', () => {
  it('預設停在總覽；各個主分頁都能切換', async () => {
    renderApp();
    expect(mainTab('總覽')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('tabpanel', { name: '總覽' })).toBeVisible();

    await userEvent.click(mainTab('個股'));
    expect(mainTab('個股')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('tabpanel', { name: '個股' })).toBeVisible();

    await userEvent.click(mainTab('每日選股'));
    expect(mainTab('每日選股')).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('tabpanel', { name: '每日選股' })).toBeVisible();
    expect(screen.queryByRole('tabpanel', { name: '個股' })).not.toBeInTheDocument();

    await userEvent.click(mainTab('條件通知'));
    expect(await screen.findByText('條件成立時用 Telegram 通知，不會自動下單。')).toBeVisible();
  });

  it('今日清單的成績警示不用點開就看得到', async () => {
    renderApp();
    await userEvent.click(mainTab('每日選股'));
    const warning = await screen.findByText('過去一年回測為虧損，僅供觀察');
    expect(warning).toBeVisible();
    expect(warning.closest('.screener-performance-warning')).not.toBeNull();
  });

  it('條件通知表單填到一半切換主分頁再回來，內容還在', async () => {
    renderApp();
    await userEvent.click(mainTab('條件通知'));
    await userEvent.click(await screen.findByRole('button', { name: /新增規則/ }));
    const name = await screen.findByLabelText('規則名稱');
    await userEvent.type(name, '填到一半');

    await userEvent.click(mainTab('個股'));
    await userEvent.click(mainTab('條件通知'));
    expect(screen.getByLabelText('規則名稱')).toHaveValue('填到一半');
  });

  it('加入自選後留在清單並顯示「查看」；按「查看」切到個股頁並選到該檔', async () => {
    renderApp();
    await userEvent.click(mainTab('每日選股'));
    await userEvent.click(await screen.findByRole('button', { name: /台積電/ }));

    expect(mocked.addSymbol).toHaveBeenCalledWith({ code: '2330', market: 'TW', nameZh: '台積電', nameEn: undefined });
    expect(await screen.findByText('已加入自選股')).toBeInTheDocument();
    expect(mainTab('每日選股')).toHaveAttribute('aria-selected', 'true');
    const view = await screen.findByRole('button', { name: /台積電.*查看/ });

    await userEvent.click(view);
    expect(mainTab('個股')).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(mocked.fetchBacktest).toHaveBeenLastCalledWith('2330'));
    expect(window.scrollTo).toHaveBeenCalled();
  });

  it('加入失敗時顯示錯誤，不出現成功提示，按鈕維持「加自選」', async () => {
    mocked.addSymbol.mockRejectedValue(new Error('加入失敗：HTTP 500'));
    renderApp();
    await userEvent.click(mainTab('每日選股'));
    await userEvent.click(await screen.findByRole('button', { name: /台積電/ }));

    expect(await screen.findByText(/加入失敗：HTTP 500/)).toBeInTheDocument();
    expect(screen.queryByText('已加入自選股')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /台積電/ })).toHaveTextContent('加自選');
  });

  it('頁首的搜尋選到已追蹤的標的，會切到個股頁', async () => {
    tracked = [COVER, TARGET];
    renderApp();
    await userEvent.click(mainTab('條件通知'));
    await userEvent.type(screen.getByLabelText('搜尋代碼或名稱'), '2330');
    await userEvent.click(await screen.findByRole('button', { name: /2330.*台積電/ }));
    expect(mainTab('個股')).toHaveAttribute('aria-selected', 'true');
  });
});
