import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import type { QuoteSummary, SymbolRef, TrackedSymbol } from '../types';
import { WatchlistPanel } from './WatchlistPanel';

vi.mock('../api', () => ({
  fetchPriceHistory: vi.fn().mockResolvedValue([]),
}));

interface PanelProps {
  trackedSymbols: TrackedSymbol[];
  quotes: QuoteSummary[];
  selectedSymbol: string | null;
  onSelect: (code: string) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => void;
  onRemove: (market: 'TW' | 'US', code: string) => void;
  twReference: SymbolRef[];
  usReference: SymbolRef[];
  showToast: (message: string, options?: { actionLabel?: string; onAction?: () => void }) => void;
  loading: boolean;
}

function renderPanel(overrides: Partial<PanelProps> = {}) {
  const props: PanelProps = {
    trackedSymbols: [],
    quotes: [],
    selectedSymbol: null,
    onSelect: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
    twReference: [],
    usReference: [],
    showToast: vi.fn(),
    loading: false,
    ...overrides,
  };
  return { props, ...render(
    <ColorConventionProvider>
      <WatchlistPanel {...props} />
    </ColorConventionProvider>,
  ) };
}

describe('WatchlistPanel', () => {
  it('沒有追蹤標的時顯示空狀態提示', () => {
    renderPanel();
    expect(screen.getByText('還沒有追蹤任何標的，先從下面熱門標的快速加入：')).toBeInTheDocument();
  });

  it('點擊列表項目選單裡的「移除」會呼叫 onRemove 並顯示可復原的 toast', async () => {
    const user = userEvent.setup();
    const onRemove = vi.fn();
    const showToast = vi.fn();
    renderPanel({
      trackedSymbols: [{ code: '2330', market: 'TW', nameZh: '台積電', nameEn: null }],
      onRemove,
      showToast,
    });

    await user.click(screen.getByLabelText('更多操作 台積電'));
    await user.click(screen.getByRole('menuitem', { name: /移除/ }));

    expect(onRemove).toHaveBeenCalledWith('TW', '2330');
    expect(showToast).toHaveBeenCalledWith('已移除 2330', expect.objectContaining({ actionLabel: '復原' }));
  });

  it('手機（< 768px）預設收合自選股，電腦預設展開', () => {
    const mq = (matches: boolean) => vi.fn().mockReturnValue({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const tracked = [{ code: '2330', market: 'TW' as const, nameZh: '台積電', nameEn: null }];
    window.matchMedia = mq(true) as never;
    const { unmount } = renderPanel({ trackedSymbols: tracked });
    expect(screen.getByRole('button', { name: '展開自選股清單' })).toHaveAttribute('aria-expanded', 'false');
    unmount();
    window.matchMedia = mq(false) as never;
    renderPanel({ trackedSymbols: tracked });
    expect(screen.getByRole('button', { name: '收合自選股清單' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('有中文名稱的美股不顯示英文名稱', () => {
    renderPanel({ trackedSymbols: [{ code: 'AAPL', market: 'US', nameZh: '蘋果', nameEn: 'Apple Inc.' }] });
    expect(screen.queryByText(/Apple Inc/)).not.toBeInTheDocument();
    expect(screen.getByText('蘋果')).toBeInTheDocument();
  });
});
