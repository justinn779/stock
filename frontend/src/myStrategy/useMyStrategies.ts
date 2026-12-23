import { useCallback, useEffect, useState } from 'react';
import { copyStrategy, loadStore, removeStrategy, STORAGE_KEY, upsertStrategy, writeStore, type LoadProblem } from './storage';
import type { HomeView, MyStrategiesStore, StrategyInput } from './types';

export interface SaveInput {
  id: string | null;
  name: string;
  principal: number;
  strategy: StrategyInput;
  sourceTemplateId?: string | null;
}

/** 同一個分頁裡有兩處（總覽、我的策略）在讀寫，寫入後用這個事件通知對方；storage 事件只會傳給別的分頁。 */
export const STORE_CHANGED_EVENT = 'stockwash:myStrategies-changed';

export type ActionResult = { ok: true; id: string } | { ok: false; error: string };

/** 瀏覽器儲存的策略。兩個分頁同時開啟時，用 storage 事件同步，避免互相蓋掉。 */
export function useMyStrategies() {
  const [loaded, setLoaded] = useState(() => loadStore());
  const store = loaded.store;

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === STORAGE_KEY) setLoaded(loadStore());
    };
    const onLocal = () => setLoaded(loadStore());
    window.addEventListener('storage', onStorage);
    window.addEventListener(STORE_CHANGED_EVENT, onLocal);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(STORE_CHANGED_EVENT, onLocal);
    };
  }, []);

  /** 每次都讀最新內容再改，不用 state 裡可能已過期的副本。 */
  const mutate = useCallback((fn: (current: MyStrategiesStore) => { ok: true; store: MyStrategiesStore; id: string } | { ok: false; error: string }): ActionResult => {
    const fresh = loadStore();
    // 現有內容讀不出來時：原內容已另存備份，之後寫入的是新格式；備份失敗就不寫，避免遺失
    if (fresh.problem && !fresh.backedUp) {
      setLoaded(fresh);
      return { ok: false, error: '瀏覽器裡原有的策略資料無法讀取，也無法備份，所以暫時不能儲存。' };
    }
    const out = fn(fresh.store);
    if (!out.ok) return out;
    const written = writeStore(out.store);
    if (!written.ok) return { ok: false, error: written.error };
    setLoaded({ store: out.store, problem: null, backedUp: false });
    window.dispatchEvent(new Event(STORE_CHANGED_EVENT));
    return { ok: true, id: out.id };
  }, []);

  const save = useCallback((input: SaveInput) => mutate((s) => upsertStrategy(s, input)), [mutate]);
  const copy = useCallback((id: string) => mutate((s) => copyStrategy(s, id)), [mutate]);
  const remove = useCallback(
    (id: string): ActionResult => mutate((s) => ({ ok: true, store: removeStrategy(s, id), id })),
    [mutate],
  );

  /** 記住首頁用哪一個策略、哪一種主角。 */
  const setHome = useCallback(
    (patch: { strategyId?: string | null; view?: HomeView }) =>
      mutate((s) => ({
        ok: true,
        id: patch.strategyId ?? s.homeStrategyId ?? '',
        store: {
          ...s,
          homeStrategyId: patch.strategyId === undefined ? s.homeStrategyId : patch.strategyId,
          homeView: patch.view ?? s.homeView,
        },
      })),
    [mutate],
  );

  const problem: LoadProblem | null = loaded.problem;
  return { store, problem, backedUp: loaded.backedUp, save, copy, remove, setHome };
}
