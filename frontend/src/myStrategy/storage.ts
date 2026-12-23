import type { HomeView, MyStrategiesStore, SavedStrategy, StrategyInput } from './types';

export const STORAGE_KEY = 'stockwash.myStrategies';
export const BACKUP_KEY = 'stockwash.myStrategies.backup';
export const SCHEMA_VERSION = 1;
export const MAX_STRATEGIES = 10;
export const MAX_NAME_LENGTH = 30;

export type LoadProblem =
  /** 內容損壞，無法解讀 */
  | 'CORRUPT'
  /** 是比目前程式更新的版本寫的 */
  | 'NEWER';

export interface LoadResult {
  store: MyStrategiesStore;
  /** 有問題時：原內容已（嘗試）另存到 backup，沒有覆蓋 */
  problem: LoadProblem | null;
  backedUp: boolean;
}

export function emptyStore(): MyStrategiesStore {
  return { schemaVersion: SCHEMA_VERSION, homeStrategyId: null, homeView: 'PICKS', items: [] };
}

/** 舊版本依序升級。目前只有 v1，之後加版本時在這裡補。 */
const MIGRATIONS: Record<number, (old: Record<string, unknown>) => Record<string, unknown>> = {};

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isSaved(v: unknown): v is SavedStrategy {
  if (!isObject(v)) return false;
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.principal === 'number' &&
    isObject(v.strategy) &&
    isObject(v.strategy.score) &&
    isObject(v.strategy.conditions) &&
    isObject(v.strategy.exit) &&
    isObject(v.strategy.allocation) &&
    typeof v.createdAt === 'string' &&
    typeof v.updatedAt === 'string'
  );
}

const HOME_VIEWS: HomeView[] = ['PICKS', 'TRIAL', 'RANKING'];

function normalize(raw: unknown): { store: MyStrategiesStore } | { problem: LoadProblem } {
  if (!isObject(raw) || typeof raw.schemaVersion !== 'number' || !Array.isArray(raw.items)) return { problem: 'CORRUPT' };
  let doc: Record<string, unknown> = raw;
  let version = raw.schemaVersion;
  if (version > SCHEMA_VERSION) return { problem: 'NEWER' };
  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) return { problem: 'CORRUPT' };
    doc = step(doc);
    version += 1;
  }
  const items = (doc.items as unknown[]).filter(isSaved);
  if (items.length !== (doc.items as unknown[]).length) return { problem: 'CORRUPT' };
  const homeId = typeof doc.homeStrategyId === 'string' && items.some((i) => i.id === doc.homeStrategyId) ? doc.homeStrategyId : (items[0]?.id ?? null);
  const homeView = HOME_VIEWS.includes(doc.homeView as HomeView) ? (doc.homeView as HomeView) : 'PICKS';
  return { store: { schemaVersion: SCHEMA_VERSION, homeStrategyId: homeId, homeView, items } };
}

function readRaw(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function loadStore(): LoadResult {
  const text = readRaw();
  if (text === null) return { store: emptyStore(), problem: null, backedUp: false };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return backup(text, 'CORRUPT');
  }
  const out = normalize(parsed);
  if ('problem' in out) return backup(text, out.problem);
  return { store: out.store, problem: null, backedUp: false };
}

function backup(text: string, problem: LoadProblem): LoadResult {
  let backedUp = false;
  try {
    localStorage.setItem(BACKUP_KEY, text);
    backedUp = true;
  } catch {
    backedUp = false;
  }
  return { store: emptyStore(), problem, backedUp };
}

export type WriteResult = { ok: true } | { ok: false; error: string };

/** 寫入失敗（空間不足、無痕模式）要回報，呼叫端不能顯示成功。 */
export function writeStore(store: MyStrategiesStore): WriteResult {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return { ok: true };
  } catch {
    return { ok: false, error: '無法存到這個瀏覽器（可能是儲存空間已滿，或使用無痕模式）。策略沒有儲存。' };
  }
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

/** 台北時間的 ISO 字串，例如 2026-12-21T14:00:00+08:00 */
export function taipeiIso(now = new Date()): string {
  const t = new Date(now.getTime() + 8 * 3600_000);
  return `${t.toISOString().slice(0, 19)}+08:00`;
}

export function validateName(name: string, others: SavedStrategy[], selfId: string | null): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) return '請輸入策略名稱';
  if (trimmed.length > MAX_NAME_LENGTH) return `名稱最多 ${MAX_NAME_LENGTH} 字`;
  if (others.some((o) => o.id !== selfId && o.name === trimmed)) return '已有同名的策略，請換一個名稱';
  return null;
}

export type StoreMutation =
  | { ok: true; store: MyStrategiesStore; id: string }
  | { ok: false; error: string };

export function upsertStrategy(
  store: MyStrategiesStore,
  input: { id: string | null; name: string; principal: number; strategy: StrategyInput; sourceTemplateId?: string | null },
  now = new Date(),
): StoreMutation {
  const nameError = validateName(input.name, store.items, input.id);
  if (nameError) return { ok: false, error: nameError };
  const stamp = taipeiIso(now);
  const name = input.name.trim();
  const existing = input.id ? store.items.find((i) => i.id === input.id) : undefined;
  if (existing) {
    const items = store.items.map((i) =>
      i.id === existing.id ? { ...i, name, principal: input.principal, strategy: input.strategy, updatedAt: stamp } : i,
    );
    return { ok: true, store: { ...store, items }, id: existing.id };
  }
  if (store.items.length >= MAX_STRATEGIES) return { ok: false, error: `最多只能儲存 ${MAX_STRATEGIES} 個策略，請先刪除不用的` };
  const item: SavedStrategy = {
    id: newId(),
    name,
    sourceTemplateId: input.sourceTemplateId ?? null,
    principal: input.principal,
    strategy: input.strategy,
    createdAt: stamp,
    updatedAt: stamp,
  };
  const items = [...store.items, item];
  return { ok: true, store: { ...store, items, homeStrategyId: store.homeStrategyId ?? item.id }, id: item.id };
}

export function removeStrategy(store: MyStrategiesStore, id: string): MyStrategiesStore {
  const items = store.items.filter((i) => i.id !== id);
  const homeStrategyId = store.homeStrategyId === id ? (items[0]?.id ?? null) : store.homeStrategyId;
  return { ...store, items, homeStrategyId };
}

/** 複製：名稱加「（複製）」，超過字數就截短；有同名再加數字。 */
export function copyStrategy(store: MyStrategiesStore, id: string, now = new Date()): StoreMutation {
  const src = store.items.find((i) => i.id === id);
  if (!src) return { ok: false, error: '找不到要複製的策略' };
  const suffix = '（複製）';
  const base = src.name.slice(0, MAX_NAME_LENGTH - suffix.length) + suffix;
  let name = base;
  for (let n = 2; store.items.some((i) => i.name === name); n += 1) {
    const tail = `${suffix.slice(0, -1)}${n}）`;
    name = src.name.slice(0, MAX_NAME_LENGTH - tail.length) + tail;
  }
  return upsertStrategy(store, { id: null, name, principal: src.principal, strategy: structuredClone(src.strategy), sourceTemplateId: src.sourceTemplateId }, now);
}
