import { act, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSmartOrderTriggers } from '../api';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import { useQuoteDisconnected } from '../hooks/useQuoteDisconnected';
import type { QuoteSummary, TrackedSymbol } from '../types';
import { SmartOrderPanel } from './SmartOrderPanel';
import { StockHeader } from './StockHeader';
import { WatchlistPanel } from './WatchlistPanel';

vi.mock('../api', () => ({
  fetchPriceHistory: vi.fn().mockResolvedValue([]),
  fetchIndicatorCatalog: vi.fn().mockResolvedValue([]),
  fetchSmartOrderRules: vi.fn().mockResolvedValue([]),
  fetchSmartOrderTriggers: vi.fn().mockResolvedValue([]),
  fetchTelegramStatus: vi.fn().mockResolvedValue({ botConfigured: true, bound: true, boundCount: 1 }),
  createSmartOrderRule: vi.fn(),
  updateSmartOrderRule: vi.fn(),
  deleteSmartOrderRule: vi.fn(),
}));

function quote(overrides: Partial<QuoteSummary>): QuoteSummary {
  return {
    symbol: '2330',
    market: 'TW',
    nameZh: '台積電',
    nameEn: null,
    price: 2195,
    change: 70,
    changePct: 3.2941,
    referencePrice: 2125,
    referenceType: 'EXCHANGE',
    tradeDate: '2026-12-21',
    ts: '2026-12-21T10:32:05+08:00',
    fetchedAt: '2026-12-21T10:32:20+08:00',
    source: 'FUGLE',
    checkSource: 'TWSE_MIS',
    deviationPct: 0.2278,
    status: 'OK',
    ...overrides,
  };
}

const CASES = {
  OK: {
    quote: quote({}),
    short: '10:32',
    long: '報價時間 10:32:05・富果',
    price: '2195.00',
    pct: '+3.29%',
    change: '+70.00',
  },
  STALE: {
    quote: quote({ price: 93, change: 3, changePct: 3.3333, referenceType: 'PREVIOUS_CLOSE', ts: '2026-12-21T10:20:11+08:00', source: 'TWSE_MIS', status: 'STALE' }),
    short: '過期 10:20',
    long: '報價可能過期・10:20:11',
    price: '93.00',
    pct: '+3.33%',
    change: '+3.00',
  },
  MISMATCH: {
    quote: quote({ price: 569, change: 40, changePct: 7.5614, ts: '2026-12-21T10:32:01+08:00', deviationPct: 3.1634, status: 'MISMATCH' }),
    short: '來源不一致',
    long: '來源不一致（差 3.2%）・10:32:01・富果',
    price: '569.00',
    pct: '+7.56%',
    change: '+40.00',
  },
  CLOSED: {
    quote: quote({ market: 'US', price: 337.76, change: -9.03, changePct: -2.7469, referenceType: 'PREVIOUS_CLOSE', tradeDate: '2026-12-18', ts: null, source: 'YAHOO', status: 'CLOSED' }),
    short: '收盤 12/18',
    long: '收盤價・2026-12-18',
    price: '337.76',
    pct: '-2.75%',
    change: '-9.03',
  },
  NO_DATA: {
    quote: quote({ price: null, change: null, changePct: null, referencePrice: null, referenceType: null, tradeDate: null, ts: null, source: null, checkSource: null, deviationPct: null, status: 'NO_DATA' }),
    short: '無報價',
    long: '目前沒有報價',
    price: '—',
    pct: '—',
    change: '—',
  },
};

function renderBoth(q: QuoteSummary, disconnected = false) {
  const tracked: TrackedSymbol = { code: q.symbol, market: q.market, nameZh: q.nameZh, nameEn: null };
  const { container } = render(
    <ColorConventionProvider>
      <WatchlistPanel
        trackedSymbols={[tracked]}
        quotes={[q]}
        disconnected={disconnected}
        selectedSymbol={q.symbol}
        onSelect={vi.fn()}
        onAdd={vi.fn()}
        onRemove={vi.fn()}
        twReference={[]}
        usReference={[]}
        showToast={vi.fn()}
        loading={false}
      />
      <StockHeader symbol={tracked} quote={q} disconnected={disconnected} standardScore={null} backtestResult={null} />
    </ColorConventionProvider>,
  );
  const text = (selector: string) => container.querySelector(selector)?.textContent ?? '';
  return {
    row: { price: text('.watchlist-row-price'), pct: text('.watchlist-row-change'), status: text('.watchlist-row-status') },
    header: { price: text('.stock-header-price'), change: text('.stock-header-change'), note: text('.stock-header-quote-note') },
    container,
  };
}

describe('報價顯示', () => {
  it.each(Object.entries(CASES))('狀態 %s：兩個地方的數字相同，時間與狀態有文字說明', (_, c) => {
    const { row, header } = renderBoth(c.quote);
    expect(row.price).toBe(c.price);
    expect(header.price).toBe(c.price);
    expect(row.pct).toBe(c.pct);
    expect(row.status).toBe(c.short);
    expect(header.change).toBe(c.change === '—' ? '—' : `${c.change} (${c.pct})`);
    expect(header.note).toContain(c.long);
  });

  it('過期與來源不一致用警示樣式，正常不用', () => {
    expect(renderBoth(CASES.MISMATCH.quote).container.querySelectorAll('.quote-warning')).toHaveLength(2);
    expect(renderBoth(CASES.OK.quote).container.querySelectorAll('.quote-warning')).toHaveLength(0);
  });

  it('漲跌為 0 不加「+」並用中性色', () => {
    const { row, header, container } = renderBoth(quote({ change: 0, changePct: 0 }));
    expect(row.pct).toBe('0.00%');
    expect(header.change).toBe('0.00 (0.00%)');
    expect(container.querySelector<HTMLElement>('.watchlist-row-change')!.style.color).toBe('var(--text-weak)');
    expect(container.querySelector<HTMLElement>('.stock-header-change')!.style.color).toBe('var(--text-weak)');
  });

  it('ts 是 null 時顯示交易日', () => {
    const { row, header } = renderBoth(quote({ ts: null }));
    expect(row.status).toBe('12/21');
    expect(header.note).toContain('報價時間 2026-12-21');
  });

  it('台股用昨收當基準時在個股標題註明，美股不用', () => {
    expect(renderBoth(CASES.STALE.quote).header.note).toContain('漲跌以昨收計算');
    expect(renderBoth(CASES.CLOSED.quote).container).not.toHaveTextContent('漲跌以昨收計算');
  });

  it('舊版後端沒有 status 時照常顯示價格，漲跌顯示「—」', () => {
    const old = { symbol: '2330', market: 'TW', nameZh: '台積電', nameEn: null, price: 2160, ts: '2026-12-21T10:32:05+08:00' } as unknown as QuoteSummary;
    const { row, header } = renderBoth(old);
    expect(row.price).toBe('2160.00');
    expect(row.pct).toBe('—');
    expect(header.price).toBe('2160.00');
    expect(header.change).toBe('—');
    expect(header.note).toBe('');
  });

  it('連線中斷時把 OK 當成過期，其他狀態不變', () => {
    const { row, header } = renderBoth(CASES.OK.quote, true);
    expect(row.status).toBe('過期 10:32');
    expect(header.note).toContain('報價可能過期・10:32:05');
    expect(renderBoth(CASES.CLOSED.quote, true).row.status).toBe('收盤 12/18');
  });
});

describe('useQuoteDisconnected', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('超過 5 分鐘沒有成功讀取才算中斷，讀到之後恢復', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ at }) => useQuoteDisconnected(at), { initialProps: { at: Date.now() } });
    act(() => vi.advanceTimersByTime(5 * 60_000));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current).toBe(true);
    rerender({ at: Date.now() });
    expect(result.current).toBe(false);
  });
});

describe('條件通知的通知紀錄', () => {
  it('SKIPPED 顯示「未判斷」與原因，不顯示成通知失敗', async () => {
    vi.mocked(fetchSmartOrderTriggers).mockResolvedValue([
      { id: 1, ruleId: 1, triggeredAt: '2026-12-21T10:00:00+08:00', stage: 'INTRADAY', matchedConditions: [], notifyStatus: 'SKIPPED', errorMessage: '報價過期' },
    ]);
    render(<SmartOrderPanel trackedSymbols={[]} showToast={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: /通知紀錄（1）/ }));
    expect(screen.getByText('未判斷：報價過期')).toHaveClass('skipped');
    expect(screen.queryByText('通知失敗')).not.toBeInTheDocument();
  });
});
