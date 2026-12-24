import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchIndicatorCatalog, fetchScreenerSignals, fetchSmartOrderRules, fetchSmartOrderTriggers } from '../api';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import { taipeiToday } from '../screenerFormat';
import type { QuoteSummary, SignalList, SmartOrderRule, SmartOrderTriggerLog, TrackedSymbol } from '../types';
import { TodayAlerts } from './TodayAlerts';
import { TodayMarket } from './TodayMarket';
import { TodayPicks, emptyReason } from './TodayPicks';
import { TodayWatchlist } from './TodayWatchlist';

vi.mock('../api', () => ({
  fetchScreenerSignals: vi.fn(),
  fetchSmartOrderRules: vi.fn(),
  fetchSmartOrderTriggers: vi.fn(),
  fetchIndicatorCatalog: vi.fn(),
}));

const wrap = (ui: React.ReactElement) => render(<ColorConventionProvider>{ui}</ColorConventionProvider>);

const q = (symbol: string, changePct: number | null, status: QuoteSummary['status'] = 'OK'): QuoteSummary =>
  ({ symbol, market: 'TW', nameZh: `${symbol}名`, nameEn: null, price: 100, change: null, changePct, status }) as QuoteSummary;
const tracked = (code: string): TrackedSymbol => ({ code, market: 'TW', nameZh: `${code}名`, nameEn: null });

describe('自選股今天', () => {
  it('漲幅前 3、跌幅前 3，過期的另外提醒，點一檔進個股', async () => {
    const onSelect = vi.fn();
    wrap(<TodayWatchlist trackedSymbols={['A', 'B', 'C'].map(tracked)} quotes={[q('A', 2.4194), q('B', -3), q('C', 1, 'STALE')]} loading={false} onSelect={onSelect} />);
    expect(screen.getByText('+2.42%')).toBeInTheDocument();
    expect(screen.getByText('−3.00%')).toBeInTheDocument();
    expect(screen.getByText('報價可能過期：C')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /A/ }));
    expect(onSelect).toHaveBeenCalledWith('A');
  });
  it('沒有自選股、沒有報價各有說明', () => {
    const { unmount } = wrap(<TodayWatchlist trackedSymbols={[]} quotes={[]} loading={false} onSelect={vi.fn()} />);
    expect(screen.getByText('還沒有自選股，用上面的搜尋加入。')).toBeInTheDocument();
    unmount();
    wrap(<TodayWatchlist trackedSymbols={[tracked('A')]} quotes={[q('A', null)]} loading={false} onSelect={vi.fn()} />);
    expect(screen.getByText('目前沒有報價。')).toBeInTheDocument();
  });
});

function signals(over: Partial<SignalList> = {}): SignalList {
  const sig = (code: string, direction: 'LONG' | 'SHORT') =>
    ({ rank: 1, code, name: `${code}名`, market: 'TW', exchange: 'TWSE', direction, close: 10, shortScore: direction === 'LONG' ? 0.5 : -0.5, midScore: 0, expectedMovePct: 1,
      dimensions: [{ dimension: 'TECHNICAL', score: direction === 'LONG' ? 1 : -1, rationale: '' }] }) as never;
  return {
    dataDate: taipeiToday(), completedAt: null, strategyVersion: 'v1', scannedCount: 1, scannedByMarket: { TWSE: 1, TPEX: 0 }, eligibleCount: 1,
    long: ['1', '2', '3', '4'].map((c) => sig(`L${c}`, 'LONG')), short: [sig('S1', 'SHORT')], lastRun: null, disclaimer: '', ...over,
  };
}

describe('今天的選股', () => {
  beforeEach(() => vi.mocked(fetchScreenerSignals).mockReset());

  it('偏多、偏空各前 3 檔，附一句理由，點一檔開個股', async () => {
    vi.mocked(fetchScreenerSignals).mockResolvedValue(signals());
    const onSelect = vi.fn();
    wrap(<TodayPicks onSelect={onSelect} onGoScreener={vi.fn()} />);
    expect(await screen.findByText('L1')).toBeInTheDocument();
    expect(screen.queryByText('L4')).not.toBeInTheDocument();
    expect(screen.getAllByText('短期偏強：走勢轉強')).toHaveLength(3);
    expect(screen.getByText('短期偏弱：走勢轉弱')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /S1/ }));
    expect(onSelect).toHaveBeenCalledWith('S1', { market: 'TW', nameZh: 'S1名' });
  });

  it('標題連到每日選股', async () => {
    vi.mocked(fetchScreenerSignals).mockResolvedValue(signals());
    const go = vi.fn();
    wrap(<TodayPicks onSelect={vi.fn()} onGoScreener={go} />);
    await userEvent.click(await screen.findByRole('button', { name: /今天的選股/ }));
    expect(go).toHaveBeenCalled();
  });

  it('資料日期不是今天時標在標題旁', async () => {
    vi.mocked(fetchScreenerSignals).mockResolvedValue(signals({ dataDate: '2000-12-23' }));
    wrap(<TodayPicks onSelect={vi.fn()} onGoScreener={vi.fn()} />);
    expect(await screen.findByText('資料日期 12/23')).toBeInTheDocument();
  });

  it.each([
    [null, '今天的清單還在產生，通常交易日晚上完成。'],
    [{ status: 'RUNNING', dataDate: 'x', finishedAt: null }, '今天的清單還在產生，通常交易日晚上完成。'],
    [{ status: 'WAITING_SOURCE', dataDate: 'x', finishedAt: null }, '證交所資料還沒公布，晚一點會自動再試。'],
    [{ status: 'NON_TRADING_DAY', dataDate: 'x', finishedAt: null }, '今天不是交易日。'],
    [{ status: 'FAILED', dataDate: 'x', finishedAt: null }, '這一天沒有產生清單。'],
    [{ status: 'EXPIRED', dataDate: 'x', finishedAt: null }, '這一天沒有產生清單。'],
  ])('清單還沒有時依 lastRun 說明原因：%j', async (lastRun, text) => {
    expect(emptyReason(lastRun as never)).toBe(text);
    vi.mocked(fetchScreenerSignals).mockResolvedValue(signals({ dataDate: null, long: [], short: [], lastRun: lastRun as never }));
    wrap(<TodayPicks onSelect={vi.fn()} onGoScreener={vi.fn()} />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('載入失敗只影響這一區，可重試', async () => {
    vi.mocked(fetchScreenerSignals).mockRejectedValueOnce(new Error('x')).mockResolvedValue(signals());
    wrap(<TodayPicks onSelect={vi.fn()} onGoScreener={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: '重試' }));
    expect(await screen.findByText('L1')).toBeInTheDocument();
  });
});

describe('今天觸發的通知', () => {
  const rule = { id: 3, name: '台積電跌破月線', scope: 'STOCK', market: 'TW', code: '2330', conditionLogic: 'AND' } as SmartOrderRule;
  const trig = (id: number, at: string, notifyStatus: SmartOrderTriggerLog['notifyStatus']): SmartOrderTriggerLog => ({
    id, ruleId: 3, ruleName: '台積電跌破月線', ruleScope: 'STOCK', ruleMarket: 'TW', ruleCode: '2330', triggeredAt: at, stage: 'INTRADAY',
    matchedConditions: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }], notifyStatus, errorMessage: null,
  });

  beforeEach(() => {
    vi.mocked(fetchIndicatorCatalog).mockReset().mockResolvedValue([]);
    vi.mocked(fetchSmartOrderRules).mockReset().mockResolvedValue([rule]);
    vi.mocked(fetchSmartOrderTriggers).mockReset().mockResolvedValue([]);
  });

  it('沒有規則：引導建立，連到條件通知並打開新增表單', async () => {
    vi.mocked(fetchSmartOrderRules).mockResolvedValue([]);
    const go = vi.fn();
    wrap(<TodayAlerts onGoAlerts={go} />);
    await userEvent.click(await screen.findByRole('button', { name: '建立一條' }));
    expect(go).toHaveBeenCalledWith(true);
  });

  it('規則刪光了，今天有觸發紀錄照樣顯示（已刪除的規則）；沒有紀錄才引導建立', async () => {
    vi.mocked(fetchSmartOrderRules).mockResolvedValue([]);
    const at = new Date(Date.now() - 5000).toISOString();
    vi.mocked(fetchSmartOrderTriggers).mockResolvedValue([{ ...trig(9, at, 'SENT'), ruleName: null, ruleScope: null, ruleMarket: null, ruleCode: null }]);
    wrap(<TodayAlerts onGoAlerts={vi.fn()} />);
    const list = await screen.findByRole('list');
    expect(within(list).getByText('已刪除的規則')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '建立一條' })).not.toBeInTheDocument();
  });

  it('有規則但今天沒觸發', async () => {
    vi.mocked(fetchSmartOrderTriggers).mockResolvedValue([trig(1, '2020-01-02T10:00:00+08:00', 'SENT')]);
    wrap(<TodayAlerts onGoAlerts={vi.fn()} />);
    expect(await screen.findByText('今天還沒有條件成立。')).toBeInTheDocument();
  });

  it('今天已通知或通知失敗的才列出（最多 5 則、最新在上），略過 SKIPPED', async () => {
    const now = new Date();
    const at = (min: number) => new Date(now.getTime() - min * 1000).toISOString();
    // 台北今天：用現在減幾秒，避免跨日
    vi.mocked(fetchSmartOrderTriggers).mockResolvedValue([
      trig(1, at(50), 'SENT'), trig(2, at(40), 'FAILED'), trig(3, at(30), 'SKIPPED'), trig(4, at(20), 'SENT'),
      trig(5, at(10), 'SENT'), trig(6, at(5), 'SENT'), trig(7, at(3), 'SENT'),
    ]);
    wrap(<TodayAlerts onGoAlerts={vi.fn()} />);
    const list = await screen.findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(5);
    expect(items[0]).toHaveTextContent('台積電跌破月線 · 2330');
    expect(items[0]).toHaveTextContent('目前價跌破 20 日均線');
  });
});

describe('大盤與總經', () => {
  it('一行摘要，看更多展開原本的總經區塊；沒資料顯示準備中', async () => {
    const { unmount } = wrap(<TodayMarket twHistory={[]} usHistory={[]} loading={false} />);
    expect(screen.getByText('大盤資料準備中。')).toBeInTheDocument();
    unmount();
    wrap(
      <TodayMarket
        twHistory={[{ yearMonth: '202611', leadingIndex: 1, coincidentIndex: 1, laggingIndex: 1, signalScore: 28, signalLight: '紅' }]}
        usHistory={[{ yearMonth: '202611', leadingIndex: 0.42, coincidentIndex: 1, unemploymentRate: 4.3 }]}
        loading={false}
      />,
    );
    expect(screen.getByText(/美國失業率 4.3%/)).toBeInTheDocument();
    expect(screen.getByText(/美國公債利差 0.42/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '看更多' }));
    await waitFor(() => expect(screen.getByText('總體經濟')).toBeInTheDocument());
  });
});
