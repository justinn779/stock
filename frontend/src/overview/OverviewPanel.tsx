import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchTemplates } from '../api';
import { fmtMoney, strategySignature } from '../myStrategy/format';
import type { IncomingEdit } from '../myStrategy/MyStrategyPanel';
import type { HomeView, SavedStrategy, TemplateList } from '../myStrategy/types';
import { useMyStrategies } from '../myStrategy/useMyStrategies';
import type { SymbolRef, TrackedSymbol, ViewExtra } from '../types';
import { TodayPage, type TodayProps } from '../today/TodayPage';
import { PicksSection } from './PicksSection';
import { RankingSection } from './RankingSection';
import { TemplateHome } from './TemplateHome';
import { TrialSection } from './TrialSection';

const VIEW_ORDER: HomeView[] = ['PICKS', 'TRIAL', 'RANKING'];
const VIEW_LABEL: Record<HomeView, string> = { PICKS: '今天的選股', TRIAL: '模擬金額和走勢', RANKING: '策略排行' };

interface Props {
  trackedSymbols: TrackedSymbol[];
  onSelect: (code: string, extra?: ViewExtra) => void;
  onAdd: (market: 'TW' | 'US', entry: SymbolRef) => unknown;
  /** 前往「我的策略」，可帶著範本或要編輯的策略 */
  onEdit: (incoming: IncomingEdit | null) => void;
  /** 「今天」首頁上半部要的資料；沒給就只顯示原本的總覽（測試用） */
  today?: TodayProps;
}

export function OverviewPanel({ trackedSymbols, onSelect, onAdd, onEdit, today }: Props) {
  const { store, problem, save, setHome } = useMyStrategies();
  const todayBlock = today ? <TodayPage {...today} trackedSymbols={trackedSymbols} onSelect={onSelect} /> : null;
  if (store.items.length === 0) {
    return (
      <div className="ov-panel">
        {todayBlock}
        {problem && <ProblemBanner />}
        <TemplateHome
          onCreate={() => onEdit(null)}
          onEdit={onEdit}
          onSave={(t, principal) => save({ id: null, name: t.name, principal, strategy: t.strategy, sourceTemplateId: t.id })}
        />
      </div>
    );
  }
  const home = store.items.find((i) => i.id === store.homeStrategyId) ?? store.items[0];
  const view: HomeView = VIEW_ORDER.includes(store.homeView) ? store.homeView : 'PICKS';
  return (
    <div className="ov-panel">
      {todayBlock}
      {problem && <ProblemBanner />}
      <StrategyHome
        key={`${home.id}:${strategySignature(home.principal, home.strategy)}:${view}`}
        items={store.items}
        home={home}
        view={view}
        setHome={setHome}
        trackedSymbols={trackedSymbols}
        onSelect={onSelect}
        onAdd={onAdd}
        onEdit={onEdit}
      />
    </div>
  );
}

function ProblemBanner() {
  return (
    <div className="ms-banner ms-banner-warn" role="alert">
      瀏覽器裡的策略資料無法讀取（原內容已另存備份，沒有被覆蓋），請到「我的策略」查看。
    </div>
  );
}

interface HomeProps extends Omit<Props, 'onEdit'> {
  items: SavedStrategy[];
  home: SavedStrategy;
  view: HomeView;
  setHome: (patch: { strategyId?: string | null; view?: HomeView }) => unknown;
  onEdit: Props['onEdit'];
}

function StrategyHome({ items, home, view, setHome, trackedSymbols, onSelect, onAdd, onEdit }: HomeProps) {
  const order = useMemo(() => [view, ...VIEW_ORDER.filter((v) => v !== view)], [view]);
  // 主角載入完才開始載入下面的；一個一個來，避免同時送出多個試算
  const [done, setDone] = useState<Set<HomeView>>(() => new Set());
  const settle = useCallback((v: HomeView) => setDone((d) => (d.has(v) ? d : new Set(d).add(v))), []);
  const enabled = (v: HomeView) => order.slice(0, order.indexOf(v)).every((x) => done.has(x));

  // 策略排行需要範本；載入失敗就只排自己的策略
  const [templates, setTemplates] = useState<TemplateList | null>(null);
  const rankingWanted = enabled('RANKING');
  useEffect(() => {
    if (!rankingWanted || templates) return;
    let alive = true;
    fetchTemplates()
      .then((l) => alive && setTemplates(l))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [rankingWanted, templates]);

  return (
    <div>
      <section className="panel ov-head" aria-label="首頁設定">
        <div className="ov-pick">
          {items.length > 1 ? (
            <>
              <label className="ms-label" htmlFor="ov-home-strategy">
                首頁使用的策略
              </label>
              <select id="ov-home-strategy" value={home.id} onChange={(e) => setHome({ strategyId: e.target.value })}>
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <p>
              <strong>{home.name}</strong>
            </p>
          )}
          <span className="ms-hint">投入 {fmtMoney(home.principal)}</span>
          <button type="button" className="ms-link-btn" onClick={() => onEdit({ kind: 'open', id: home.id })}>
            編輯這個策略
          </button>
        </div>
        <div className="ov-chips" role="group" aria-label="首頁主角">
          {VIEW_ORDER.map((v) => (
            <button key={v} type="button" className={`segment-tab ${v === view ? 'active' : ''}`} aria-pressed={v === view} onClick={() => setHome({ view: v })}>
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
      </section>

      {order.map((v, idx) => {
        if (!enabled(v)) {
          return (
            <section key={v} className="panel ov-section" aria-label={VIEW_LABEL[v]}>
              <h3>{VIEW_LABEL[v]}</h3>
              <p className="empty">上面載入完成後會接著載入。</p>
            </section>
          );
        }
        return (
          <section key={v} className={`panel ov-section ${idx === 0 ? 'ov-main' : ''}`} aria-label={VIEW_LABEL[v]}>
            <h3>{VIEW_LABEL[v]}</h3>
            {v === 'PICKS' && (
              <PicksSection strategy={home.strategy} trackedSymbols={trackedSymbols} onSelect={onSelect} onAdd={onAdd} onSettled={() => settle('PICKS')} />
            )}
            {v === 'TRIAL' && <TrialSection principal={home.principal} strategy={home.strategy} onSettled={() => settle('TRIAL')} />}
            {v === 'RANKING' && <RankingSection saved={items} templates={templates} enabled onSettled={() => settle('RANKING')} />}
          </section>
        );
      })}
      <p className="ms-disclaimer">歷史試算不代表未來績效，也不是投資建議。</p>
    </div>
  );
}
