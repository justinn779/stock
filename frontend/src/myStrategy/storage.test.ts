import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STRATEGY } from './fixtures';
import {
  BACKUP_KEY,
  MAX_STRATEGIES,
  STORAGE_KEY,
  copyStrategy,
  emptyStore,
  loadStore,
  removeStrategy,
  taipeiIso,
  upsertStrategy,
  validateName,
  writeStore,
} from './storage';

beforeEach(() => localStorage.clear());

function add(store = emptyStore(), name = '甲') {
  const out = upsertStrategy(store, { id: null, name, principal: 100000, strategy: DEFAULT_STRATEGY });
  if (!out.ok) throw new Error(out.error);
  return out;
}

describe('瀏覽器儲存', () => {
  it('沒有資料時回空的清單', () => {
    const r = loadStore();
    expect(r.store.items).toEqual([]);
    expect(r.problem).toBeNull();
  });

  it('存了再讀得回來，homeStrategyId 預設是第一個儲存的，homeView 預設 PICKS', () => {
    const a = add();
    const b = add(a.store, '乙');
    expect(writeStore(b.store)).toEqual({ ok: true });
    const r = loadStore();
    expect(r.store.items.map((i) => i.name)).toEqual(['甲', '乙']);
    expect(r.store.homeStrategyId).toBe(a.id);
    expect(r.store.homeView).toBe('PICKS');
    expect(r.store.schemaVersion).toBe(1);
  });

  it('時間是台北時間', () => {
    expect(taipeiIso(new Date('2026-12-21T06:00:00Z'))).toBe('2026-12-21T14:00:00+08:00');
  });

  it('內容損壞：另存備份、不覆蓋原內容、回報問題', () => {
    localStorage.setItem(STORAGE_KEY, '{壞掉');
    const r = loadStore();
    expect(r.problem).toBe('CORRUPT');
    expect(r.backedUp).toBe(true);
    expect(localStorage.getItem(BACKUP_KEY)).toBe('{壞掉');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('{壞掉');
  });

  it('比程式新的版本：不覆蓋，先備份', () => {
    const newer = JSON.stringify({ schemaVersion: 99, items: [], x: 1 });
    localStorage.setItem(STORAGE_KEY, newer);
    const r = loadStore();
    expect(r.problem).toBe('NEWER');
    expect(localStorage.getItem(BACKUP_KEY)).toBe(newer);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(newer);
  });

  it('項目格式不對也算損壞', () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, items: [{ id: 1 }] }));
    expect(loadStore().problem).toBe('CORRUPT');
  });

  it('寫入失敗要回報，不能當成成功', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const r = writeStore(emptyStore());
    expect(r.ok).toBe(false);
    spy.mockRestore();
  });

  it('名稱 1～30 字、不能重複', () => {
    const a = add();
    expect(validateName('', a.store.items, null)).toMatch(/名稱/);
    expect(validateName('字'.repeat(31), a.store.items, null)).toMatch(/30/);
    expect(validateName('字'.repeat(30), a.store.items, null)).toBeNull();
    expect(validateName('甲', a.store.items, null)).toMatch(/同名/);
    expect(validateName('甲', a.store.items, a.id)).toBeNull();
  });

  it('最多 10 個', () => {
    let store = emptyStore();
    for (let i = 0; i < MAX_STRATEGIES; i += 1) store = add(store, `策略${i}`).store;
    const out = upsertStrategy(store, { id: null, name: '第 11 個', principal: 100000, strategy: DEFAULT_STRATEGY });
    expect(out.ok).toBe(false);
  });

  it('修改既有策略：更新內容、保留 id 與建立時間', () => {
    const a = add();
    const out = upsertStrategy(a.store, { id: a.id, name: '改名', principal: 200000, strategy: DEFAULT_STRATEGY }, new Date('2027-01-01T00:00:00Z'));
    if (!out.ok) throw new Error('fail');
    const item = out.store.items[0];
    expect(item.id).toBe(a.id);
    expect(item.name).toBe('改名');
    expect(item.principal).toBe(200000);
    expect(item.createdAt).toBe(a.store.items[0].createdAt);
    expect(item.updatedAt).toBe('2027-01-01T08:00:00+08:00');
  });

  it('複製：加上「（複製）」，不改原本的，內容是獨立的一份', () => {
    const a = add();
    const out = copyStrategy(a.store, a.id);
    if (!out.ok) throw new Error('fail');
    expect(out.store.items.map((i) => i.name)).toEqual(['甲', '甲（複製）']);
    expect(out.store.items[1].strategy).toEqual(a.store.items[0].strategy);
    expect(out.store.items[1].strategy).not.toBe(a.store.items[0].strategy);
    const again = copyStrategy(out.store, a.id);
    if (!again.ok) throw new Error('fail');
    expect(again.store.items[2].name).toBe('甲（複製2）');
  });

  it('刪除首頁策略時，首頁策略改成剩下的第一個', () => {
    const a = add();
    const b = add(a.store, '乙');
    const after = removeStrategy(b.store, a.id);
    expect(after.items.map((i) => i.name)).toEqual(['乙']);
    expect(after.homeStrategyId).toBe(b.id);
    expect(removeStrategy(after, b.id).homeStrategyId).toBeNull();
  });

  it('保留 picksPerDirection 與 skipLimitLocked 原值', () => {
    const strategy = { ...DEFAULT_STRATEGY, picksPerDirection: 3, skipLimitLocked: false };
    const out = upsertStrategy(emptyStore(), { id: null, name: 'x', principal: 100000, strategy });
    if (!out.ok) throw new Error('fail');
    writeStore(out.store);
    const back = loadStore().store.items[0].strategy;
    expect(back.picksPerDirection).toBe(3);
    expect(back.skipLimitLocked).toBe(false);
  });
});
