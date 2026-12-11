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
    expect(screen.getByText('還沒有追蹤任何標的，先從下面熱門標的快速加入：（刻意弄錯，驗證 CI 會紅燈)')).toBeInTheDocument();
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
});
