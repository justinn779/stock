import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MyStrategyApiError, fetchPicks, fetchTemplates, fetchTrial, fetchTrialTrades, submitTrial } from '../api';
import { ColorConventionProvider } from '../hooks/useColorConvention';
import { DEFAULT_STRATEGY, makeResult, makeTrial } from '../myStrategy/fixtures';
import { STORAGE_KEY } from '../myStrategy/storage';
import type { Picks, Template, TemplateList } from '../myStrategy/types';
import { OverviewPanel } from './OverviewPanel';

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return { ...actual, fetchPicks: vi.fn(), fetchTemplates: vi.fn(), submitTrial: vi.fn(), fetchTrial: vi.fn(), fetchTrialTrades: vi.fn() };
});

vi.mock('recharts', () => {
  const Stub = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { ResponsiveContainer: Stub, LineChart: Stub, Line: () => null, XAxis: () => null, YAxis: () => null, CartesianGrid: () => null, Tooltip: () => null };
});

const onSelect = vi.fn();
const onAdd = vi.fn();
const onEdit = vi.fn();

function renderPanel(tracked: { code: string }[] = []) {
  return render(
    <ColorConventionProvider>
      <OverviewPanel
        trackedSymbols={tracked.map((t) => ({ code: t.code, market: 'TW', nameZh: '', nameEn: null }))}
        onSelect={onSelect}
        onAdd={onAdd}
        onEdit={onEdit}
      />
    </ColorConventionProvider>,
  );
}

function seed(items: { id: string; name: string; principal?: number }[], homeView: 'PICKS' | 'TRIAL' | 'RANKING' = 'PICKS', homeId?: string) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      schemaVersion: 1,
      homeStrategyId: homeId ?? items[0].id,
      homeView,
      items: items.map((i) => ({
        id: i.id,
        name: i.name,
        sourceTemplateId: null,
        principal: i.principal ?? 100000,
        strategy: DEFAULT_STRATEGY,
        createdAt: '2026-12-21T14:00:00+08:00',
        updatedAt: '2026-12-21T14:00:00+08:00',
      })),
    }),
  );
}

function picks(over: Partial<Picks> = {}): Picks {
  return {
    dataDate: '2026-12-18',
    eligibleCount: 12,
    long: [
      { rank: 1, code: '2330', name: '台積電', market: 'TW', exchange: 'TWSE', direction: 'LONG', close: 1000, shortScore: 0.52, midScore: 0.4, technicalScore: 0.5, chipScore: 0.3, conditionValues: [] },
    ],
    short: [],
    notes: [],
    disclaimer: '選股警語',
    ...over,
  };
}

function template(id: string, name: string, results = true): Template {
  return {
    id,
    name,
    tagline: `${name}的一句話`,
    horizon: 'SHORT',
    strategy: DEFAULT_STRATEGY,
    validation: { from: '2025-01-01', to: '2025-12-31', summary: '沒參與調整的期間仍贏過大盤' },
    results: results
      ? [
          { principal: 100000, result: makeResult({ returnPct: 18.3, finalValue: 118300 }) },
          { principal: 300000, result: makeResult({ returnPct: 20, finalValue: 360000, conclusion: '30 萬元變成 36 萬元' }) },
        ]
      : [],
  };
}

function templateList(over: Partial<TemplateList> = {}): TemplateList {
  return {
    dataDate: '2026-12-18',
    principals: [100000, 300000],
    templates: [template('a', '範本甲'), template('b', '範本乙')],
    benchmark: { name: '加權報酬指數', returnPct: 12, daily: [{ date: '2025-12-19', returnPct: 0 }, { date: '2026-12-18', returnPct: 12 }] },
    disclaimer: '範本警語',
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
  onSelect.mockReset();
  onAdd.mockReset();
  onEdit.mockReset();
  vi.mocked(fetchPicks).mockReset().mockResolvedValue(picks());
  vi.mocked(fetchTemplates).mockReset().mockResolvedValue(templateList());
  vi.mocked(submitTrial).mockReset().mockResolvedValue(makeTrial());
  vi.mocked(fetchTrial).mockReset();
  vi.mocked(fetchTrialTrades).mockReset();
});

describe('總覽：還沒存過策略', () => {
  it('沒有範本時只顯示大盤的一年金額和「建立自己的策略」，不顯示範本選擇', async () => {
    vi.mocked(fetchTemplates).mockResolvedValue(templateList({ templates: [] }));
    renderPanel();
    expect(await screen.findByText('10 萬元跟著大盤（含股利），一年後變成多少')).toBeInTheDocument();
    expect(screen.getByText('112,000 元')).toBeInTheDocument();
    expect(screen.getByText('+12%')).toBeInTheDocument();
    expect(screen.queryByText('用這個策略')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '建立自己的策略' }));
    expect(onEdit).toHaveBeenCalledWith(null);
    expect(submitTrial).not.toHaveBeenCalled();
  });

  it('有範本時：預先算好的結果直接顯示，換金額不用等；沒有逐筆明細', async () => {
    renderPanel();
    expect(await screen.findByText('用這個策略')).toBeInTheDocument();
    expect(await screen.findByText('118,300 元')).toBeInTheDocument();
    expect(screen.getByText(/範本甲的一句話/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '300,000 元' }));
    expect(await screen.findByText('360,000 元')).toBeInTheDocument();
    expect(submitTrial).not.toHaveBeenCalled();
    expect(screen.queryByText(/逐筆明細/)).not.toBeInTheDocument();
    expect(screen.getByText(/歷史試算不代表未來績效，也不是投資建議・資料到 2026-12-18/)).toBeInTheDocument();
  });

  it('「儲存這個策略」存進瀏覽器並記下範本來源，之後首頁換成存過策略的版本', async () => {
    renderPanel();
    await screen.findByText('118,300 元');
    await userEvent.click(screen.getByRole('button', { name: '儲存這個策略' }));
    const doc = JSON.parse(localStorage.getItem(STORAGE_KEY) as string);
    expect(doc.items).toHaveLength(1);
    expect(doc.items[0].name).toBe('範本甲');
    expect(doc.items[0].sourceTemplateId).toBe('a');
    expect(await screen.findByRole('region', { name: '今天的選股' })).toBeInTheDocument();
  });

  it('「自己調整」把範本帶到編輯畫面', async () => {
    renderPanel();
    await screen.findByText('118,300 元');
    await userEvent.click(screen.getByRole('button', { name: '自己調整' }));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'draft', name: '範本甲', principal: 100000, sourceTemplateId: 'a' }));
  });

  it('範本載入失敗：說明並可重新載入，仍可建立自己的策略', async () => {
    vi.mocked(fetchTemplates).mockRejectedValueOnce(new Error('x'));
    renderPanel();
    expect(await screen.findByRole('alert')).toHaveTextContent('範本載入失敗');
    await userEvent.click(screen.getByRole('button', { name: '重新載入' }));
    expect(await screen.findByText('用這個策略')).toBeInTheDocument();
  });

  it('範本在這個金額還沒算好時，可以按「試算」', async () => {
    vi.mocked(fetchTemplates).mockResolvedValue(templateList({ templates: [template('a', '範本甲', false)] }));
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: '試算' }));
    expect(submitTrial).toHaveBeenCalledWith(100000, DEFAULT_STRATEGY);
    expect(await screen.findByLabelText('試算結果')).toBeInTheDocument();
  });
});

describe('總覽：存過策略', () => {
  it('預設主角是今天的選股，附說明、資料日期，並可加自選', async () => {
    seed([{ id: 's1', name: '短線' }]);
    renderPanel();
    expect(await screen.findByText('資料日期 2026-12-18')).toBeInTheDocument();
    expect(screen.getByText(/依你的策略計算，不含基本面和總經，所以可能和「每日選股」的清單不同。/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /台積電/ }));
    expect(onAdd).toHaveBeenCalledWith('TW', { code: '2330', nameZh: '台積電' });
  });

  it('已經在自選股裡的標的顯示「查看」', async () => {
    seed([{ id: 's1', name: '短線' }]);
    renderPanel([{ code: '2330' }]);
    await userEvent.click(await screen.findByRole('button', { name: /台積電.*查看/ }));
    expect(onSelect).toHaveBeenCalledWith('2330');
  });

  it('今天 0 檔時說明這是正常結果', async () => {
    seed([{ id: 's1', name: '短線' }]);
    vi.mocked(fetchPicks).mockResolvedValue(picks({ long: [], short: [] }));
    renderPanel();
    expect(await screen.findByText(/今天沒有符合的股票/)).toBeInTheDocument();
  });

  it('下面兩區等主角載入完成才開始載入', async () => {
    seed([{ id: 's1', name: '短線' }]);
    let release: (p: Picks) => void = () => undefined;
    vi.mocked(fetchPicks).mockReturnValue(new Promise<Picks>((r) => (release = r)));
    renderPanel();
    await screen.findByRole('region', { name: '今天的選股' });
    expect(submitTrial).not.toHaveBeenCalled();
    release(picks());
    await waitFor(() => expect(submitTrial).toHaveBeenCalledTimes(1));
  });

  it('切換主角會記住，主角排在最上面', async () => {
    seed([{ id: 's1', name: '短線' }]);
    renderPanel();
    await screen.findByText('資料日期 2026-12-18');
    await userEvent.click(screen.getByRole('button', { name: '策略排行' }));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string).homeView).toBe('RANKING');
    await waitFor(() => {
      const names = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
      expect(names.slice(-3)).toEqual(['策略排行', '今天的選股', '模擬金額和走勢']);
    });
  });

  it('模擬金額和走勢：用存的金額試算並顯示結果', async () => {
    seed([{ id: 's1', name: '短線', principal: 300000 }], 'TRIAL');
    renderPanel();
    expect(await screen.findByLabelText('試算結果')).toBeInTheDocument();
    expect(submitTrial).toHaveBeenCalledWith(300000, DEFAULT_STRATEGY);
  });

  it('存了多個策略時可以選首頁用哪一個，並記住', async () => {
    seed([{ id: 's1', name: '短線' }, { id: 's2', name: '長線' }]);
    renderPanel();
    await screen.findByText('資料日期 2026-12-18');
    await userEvent.selectOptions(screen.getByLabelText('首頁使用的策略'), 's2');
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY) as string).homeStrategyId).toBe('s2');
    expect(screen.getByLabelText('首頁使用的策略')).toHaveValue('s2');
  });

  it('策略排行：自己的策略、範本和大盤依報酬率排序，策略一次只送一個試算', async () => {
    seed([{ id: 's1', name: '短線' }, { id: 's2', name: '長線' }], 'RANKING');
    let inFlight = 0;
    let maxInFlight = 0;
    vi.mocked(submitTrial).mockImplementation(async (_p, _s) => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 10));
      inFlight -= 1;
      return makeTrial({ result: makeResult({ returnPct: vi.mocked(submitTrial).mock.calls.length === 1 ? 5 : 30 }) });
    });
    renderPanel();
    const table = await screen.findByRole('table');
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBe(1 + 5));
    await waitFor(() => expect(within(table).getByText('+30%')).toBeInTheDocument());
    await waitFor(() => expect(within(table).getByText('+5%')).toBeInTheDocument());
    expect(submitTrial).toHaveBeenCalledTimes(2);
    expect(maxInFlight).toBe(1);
    const rows = within(table).getAllByRole('row').slice(1).map((r) => within(r).getAllByRole('cell')[1].textContent);
    // 長線 30%、範本甲／乙 18.3%、大盤 12%、短線 5%
    expect(rows[0]).toContain('長線');
    expect(rows[rows.length - 1]).toContain('短線');
    expect(rows.some((r) => r?.includes('加權報酬指數'))).toBe(true);
  });

  it('策略排行遇到「資料準備中」就停下來，顯示說明和重試', async () => {
    seed([{ id: 's1', name: '短線' }], 'RANKING');
    vi.mocked(submitTrial).mockRejectedValue(new MyStrategyApiError(503, '/api/my-strategy/trials', { code: 'DATA_NOT_READY', message: 'x' }, null));
    renderPanel();
    expect(await screen.findByText(/資料準備中，請稍後再試/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '重試' })).toBeInTheDocument();
  });

  it('「編輯這個策略」帶著策略編號前往編輯畫面', async () => {
    seed([{ id: 's1', name: '短線' }]);
    renderPanel();
    await userEvent.click(await screen.findByRole('button', { name: '編輯這個策略' }));
    expect(onEdit).toHaveBeenCalledWith({ kind: 'open', id: 's1' });
  });
});
