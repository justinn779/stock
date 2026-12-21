// 004 的固定測試資料。收盤價與法人用固定的亂數種子產生，決定「選到誰」；開盤、最高、最低另外安排，決定「結果如何」。
// 同一個案例每次產生的內容都相同。每個案例刻意安排的特性由 oracle.spec.ts 檢查。
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { weekdays, type Direction, type Row } from '../screener/oracle.ts';
import { candidates, StrategyOracle, V1, type Params, type Settings } from './oracle.ts';

/** 選股日 20 天＝調整期 11 ＋ 空 1 ＋ 驗證期 8。 */
export const SETTINGS: Settings = { backtestDays: 20, validationDays: 8, minTuningTrades: 50, minValidationTrades: 40, costPct: 0.585 };

const HOLIDAYS = ['2026-11-27', '2026-12-01']; // 夾在空白日前後，日曆日和交易日算出來的分界會不同
export const DAYS = weekdays('2025-10-01..2027-01-08', new Set(HOLIDAYS));
export const FRIDAY = '2026-12-11'; // 第一次調整的資料日
export const at = (day: string, offset: number) => DAYS[DAYS.indexOf(day) + offset];
const X = DAYS.indexOf(FRIDAY);
const WINDOW = X - SETTINGS.backtestDays; // 第一個選股日
const ACTIVE = WINDOW - 40; // 在這之前都是平盤

/**
 * base     調整後四個條件都符合，換上 v2
 * extreme  和 base 相同，但 12/14 起的股價、法人都是極端值（D4）
 * net、control、drawdown  和 base 相同，只改驗證期結果日的開高低（D7～D9）
 * live50、live49、good    和 base 相同，換上 v2 之後的實際結果不同（D13）
 */
export const VARIANTS = ['extreme', 'net', 'control', 'drawdown', 'live50', 'live49', 'good'] as const;
export type Variant = 'base' | (typeof VARIANTS)[number];

type Shape = 'UP' | 'DOWN' | 'BOTH' | 'CALM';
interface Bar { o: number; h: number; l: number; c: number; amount: number }
interface Stock { code: string; name: string; ex: 'TWSE' | 'TPEX'; price: number; amount: number; yoy: number; from: number; to: number }

const ACTIVE_CODES = ['1103', '1210', '1326', '1513', '2002', '2105', '2327', '2409', '2542', '2912'];
const ACTIVE_TPEX = ['3227', '4966', '5371', '6121', '6274', '8044', '8436', '9933'];
const DELISTED = '2543', NEW = '6996', RECEIPT = '9105';
export const SPECIAL = { DELISTED, NEW, RECEIPT };
const FILLERS = [...Array.from({ length: 30 }, (_, i) => [`${1701 + i}`, 'TWSE']), ...Array.from({ length: 25 }, (_, i) => [`${4201 + i}`, 'TPEX'])];

/** mulberry32：很小的固定亂數。 */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r2 = (x: number) => Math.round(x * 100) / 100;

export interface Seeds { market: number; target: number; tuning: number; validation: number; net: number; control: number; drawdown: number; post: number }
/** 用 search.ts 找出來的種子，讓每個案例剛好有要驗的特性。 */
export const SEEDS: Seeds = { market: 1, target: 3, tuning: 1, validation: 1, net: 3, control: 6, drawdown: 92, post: 1 };

export interface Built { rows: (name: string) => Row[]; oracle: StrategyOracle; target: Params }

export function build(variant: Variant, seeds: Seeds = SEEDS): Built {
  const rnd = random(seeds.market), pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const last = DAYS.length - 1;
  const stock = (code: string, ex: 'TWSE' | 'TPEX', from = 0, to = last): Stock =>
    ({ code, name: `測${code}`, ex, price: 80 + Math.floor(rnd() * 200), amount: 1e6 * (100 + Math.floor(rnd() * 300)), yoy: -40 + Math.floor(rnd() * 81), from, to });
  const stocks = [...ACTIVE_CODES.map((c) => stock(c, 'TWSE')), ...ACTIVE_TPEX.map((c) => stock(c, 'TPEX')),
    stock(DELISTED, 'TWSE', 0, WINDOW + 5), // 調整期第 6 天之後下市
    stock(NEW, 'TPEX', WINDOW + 6 - 59)]; // 調整期第 7 天剛好滿 60 日

  const flatBars = () => new Map<string, (Bar | null)[]>(stocks.map((s) => [s.code, close.get(s.code)!.map((c, i) =>
    (c === null ? null : { o: c, h: c, l: c, c, amount: variant === 'extreme' && i > X ? s.amount * 20 : s.amount }))]));

  // ---- 收盤價與法人 ----
  const close = new Map<string, (number | null)[]>(), inst = new Map<string, number[]>();
  for (const s of stocks) {
    const c: (number | null)[] = [], n: number[] = [];
    let price = s.price, drift = 0;
    for (let i = 0; i < DAYS.length; i++) {
      const a = rnd(), b = rnd(), e = rnd(), g = rnd();
      if (i < s.from || i > s.to) { c.push(null); n.push(0); continue; }
      if (i >= Math.max(ACTIVE, s.from)) {
        if (a < 0.25) drift = (b - 0.5) * 0.05;
        price = r2(Math.max(40, Math.min(900, price * (1 + drift + (e - 0.5) * 0.07))));
      }
      c.push(price);
      const size = Math.round((0.001 + g * 0.08) * s.amount / price);
      n.push(i < ACTIVE ? 1000 : a > 0.6 ? size : a > 0.2 ? -size : 0);
    }
    close.set(s.code, c); inst.set(s.code, n);
  }
  for (const s of stocks) if (inst.get(s.code)![WINDOW + 3] <= 0) inst.get(s.code)![WINDOW + 3] = 1000 + Math.floor(rnd() * 9000); // 這天 v1 偏空 0 檔
  // 調整期、驗證期各有一次：入選的隔天停牌
  const target = candidates(V1, [V1])[seeds.target];
  for (const i of [WINDOW + 3, X - 4]) {
    const before = new StrategyOracle((name) => table(name, stocks, flatBars(), inst));
    const both = (['LONG', 'SHORT'] as const).flatMap((d) => {
      const a = before.select(DAYS[i - 1], d, V1).map((x) => x.code), b = before.select(DAYS[i - 1], d, target).map((x) => x.code);
      return a.length > 2 && b.length > 2 ? a.filter((c) => b.includes(c) && c !== DELISTED) : [];
    });
    close.get(both[0] ?? pick(ACTIVE_CODES))![i] = null;
  }

  // ---- 12/14 以後 ----
  const post = random(seeds.post);
  for (const s of stocks) {
    const c = close.get(s.code)!, n = inst.get(s.code)!;
    if (c[X] === null) continue;
    let price = c[X]!;
    for (let i = X + 1; i < DAYS.length; i++) {
      const a = post(), b = post(), g = post();
      if (variant === 'extreme') {
        price = r2(price * (a < 0.5 ? 1.4 : 0.6)); // 真實市場不會有，用來放大「偷看未來」的影響
        price = Math.max(5, Math.min(5000, price));
        n[i] = (b < 0.5 ? 1 : -1) * 50_000_000;
      } else {
        price = r2(Math.max(40, Math.min(900, price * (1 + (a - 0.5) * 0.12))));
        n[i] = 0; // 下面依技術面方向決定
      }
      c[i] = price;
      if (variant !== 'extreme') {
        const past = c.slice(Math.max(0, i - 4), i + 1).filter((x) => x !== null), ma5 = past.reduce((x, y) => x + y, 0) / past.length;
        n[i] = (price > ma5 ? 1 : -1) * Math.round((0.001 + g * 0.08) * s.amount / price);
      }
    }
  }

  // ---- 選到誰：只看收盤與法人，所以先用沒有高低差的日線算 ----
  const bars = flatBars();
  const rows = (name: string) => table(name, stocks, bars, inst);
  const flat = new StrategyOracle(rows);
  const chosen = (i: number, p: Params, live = false) => {
    const pickOf = (d: Direction) => flat.select(DAYS[i], d, p, live).map((x) => x.code);
    return { LONG: new Set(pickOf('LONG')), SHORT: new Set(pickOf('SHORT')) };
  };
  if (variant === 'live49') { // 第 5 天清單的第一檔，隔天停牌 → 只累計到 49 筆
    const halted = [...chosen(X + 5, target, true).LONG][0];
    bars.get(halted)![X + 6] = null;
  }

  // ---- 結果如何：依序安排每一天的開高低。高低會影響之後 14 日的 ATR，所以要照日期算 ----
  const shape = new Map<string, Shape>();
  const good = (d: Direction): Shape => (d === 'LONG' ? 'UP' : 'DOWN'), bad = (d: Direction): Shape => (d === 'LONG' ? 'DOWN' : 'UP');
  const any = (r: () => number): Shape => (['UP', 'DOWN', 'BOTH', 'CALM', 'CALM'] as const)[Math.floor(r() * 5)];
  const arrange = (from: number, to: number, r: () => number, odds: { own: number; shared: number; old: number }) => {
    for (let i = from; i <= to; i++) { // i 是選股日，安排 i + 1 的日線
      const now = chosen(i, V1), next = chosen(i, target);
      for (const s of stocks) {
        const roll = r(), other = any(r);
        let value = other;
        for (const d of ['LONG', 'SHORT'] as const) {
          const a = now[d].has(s.code), b = next[d].has(s.code);
          if (!a && !b) continue;
          const win = a && b ? odds.shared : b ? odds.own : odds.old;
          value = roll < win ? good(d) : roll < win + (1 - win) / 2 ? bad(d) : other === good(d) ? 'CALM' : other;
        }
        shape.set(`${s.code}|${i + 1}`, value);
      }
    }
  };
  const v = X - SETTINGS.validationDays; // 驗證期第一個選股日
  arrange(WINDOW, v - 1, random(seeds.tuning), { own: 0.85, shared: 0.5, old: 0.15 });
  const odds = { net: { own: 0.35, shared: 0.55, old: 0.75 }, control: { own: 0.3, shared: 0.2, old: 0.1 }, drawdown: { own: 0.6, shared: 0.5, old: 0.4 } };
  if (variant === 'net' || variant === 'control' || variant === 'drawdown') arrange(v, X - 1, random(seeds[variant]), odds[variant]);
  else arrange(v, X - 1, random(seeds.validation), { own: 0.85, shared: 0.55, old: 0.15 });
  for (let i = X + 1; i < DAYS.length - 1 && variant !== 'extreme'; i++) {
    const live = chosen(i, target, true);
    for (const s of stocks) {
      const d = live.LONG.has(s.code) ? 'LONG' : live.SHORT.has(s.code) ? 'SHORT' : null;
      // 選出的大多失敗、其他的大多碰到目標；good 相反
      shape.set(`${s.code}|${i + 1}`, !d ? (variant === 'good' ? 'CALM' : 'BOTH') : (post() < 0.8) === (variant === 'good') ? good(d) : bad(d));
    }
  }
  const spread = random(seeds.market + 7);
  for (const s of stocks) {
    const tr: number[] = [];
    let previous: number | null = null;
    bars.get(s.code)!.forEach((b, i) => {
      if (!b) return;
      const g = spread() - 0.5, recent = tr.slice(-14);
      if (i < ACTIVE || previous === null || recent.length < 14) { b.h = r2(b.c * 1.02); b.l = r2(b.c * 0.98); }
      else {
        const m = (0.5 * recent.reduce((x, y) => x + y, 0)) / 14 / previous; // 預計漲跌幅
        const kind = shape.get(`${s.code}|${i}`) ?? 'CALM';
        b.o = r2(b.c * (1 + g * 0.8 * m));
        const top = Math.max(b.o, b.c), bottom = Math.min(b.o, b.c);
        b.h = r2(kind === 'UP' || kind === 'BOTH' ? b.o * (1 + 1.35 * m) : top * (1 + 0.15 * m));
        b.l = r2(kind === 'DOWN' || kind === 'BOTH' ? b.o * (1 - 1.35 * m) : bottom * (1 - 0.15 * m));
      }
      tr.push(previous === null ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - previous), Math.abs(b.l - previous)));
      previous = b.c;
    });
  }
  return { rows, oracle: new StrategyOracle(rows), target };
}

function table(name: string, stocks: Stock[], bars: Map<string, (Bar | null)[]>, inst: Map<string, number[]>): Row[] {
  const all = `${DAYS[0]}..${DAYS.at(-1)}`, str = (o: Record<string, string | number>): Row =>
    Object.fromEntries(Object.entries(o).map(([k, v]) => [k, String(v)]));
  const codes = [...stocks.map((s) => s.code), ...FILLERS.map(([c]) => c), RECEIPT];
  /** 內容相同的連續日子合併成一列範圍。 */
  const compress = (cells: (Record<string, string | number> | null)[]) => {
    const out: Row[] = [];
    let from = 0;
    for (let i = 1; i <= cells.length; i++) {
      if (i < cells.length && JSON.stringify(cells[i]) === JSON.stringify(cells[from])) continue;
      if (cells[from]) out.push(str({ date: from === i - 1 ? DAYS[from] : `${DAYS[from]}..${DAYS[i - 1]}`, ...cells[from]! }));
      from = i;
    }
    return out;
  };
  switch (name) {
    case 'stocks': return [...stocks.map((s) => str({ code: s.code, name: s.name, exchange: s.ex })),
      ...FILLERS.map(([code, exchange]) => ({ code, name: `測低量${code}`, exchange })), { code: RECEIPT, name: '測存託-DR', exchange: 'TWSE' }];
    case 'holidays': return HOLIDAYS.map((date) => ({ date }));
    case 'prices': return [
      ...stocks.flatMap((s) => compress(bars.get(s.code)!.map((b, i) => (i < s.from || i > s.to ? null
        : b ? { code: s.code, open: b.o, high: b.h, low: b.l, close: b.c, volume: 1000000, amount: b.amount }
          : { code: s.code, open: '', high: '', low: '', close: '', volume: '', amount: '' })))),
      ...FILLERS.map(([code]) => str({ date: all, code, open: 50, high: 51, low: 49, close: 50, volume: 1000000, amount: 3000000 })),
      str({ date: all, code: RECEIPT, open: 50, high: 51, low: 49, close: 50, volume: 1000000, amount: 900000000 })];
    case 'institutional': return [...stocks.flatMap((s) => compress(inst.get(s.code)!.map((n, i) => (n && i >= s.from && i <= s.to
      ? { code: s.code, foreign: n + 3000, trust: -2000, dealer: -1000 } : null)))),
    ...[...FILLERS.map(([c]) => c), RECEIPT].map((code) => str({ date: all, code, foreign: 1000, trust: 0, dealer: 0 }))];
    case 'margin': return codes.map((code) => str({ date: all, code, margin: 5000, margin_prev: 5010, short: 10, short_prev: 10 }));
    case 'valuation': return codes.map((code) => str({ date: all, code, pe: 15, yield: 3, pb: 1.5 }));
    // 回測不能使用的資料，刻意給很大的差異（D5）
    case 'revenue': return codes.map((code) => str({ year_month: '2026-11', code, revenue: 1000000, mom: 0, yoy: stocks.find((s) => s.code === code)?.yoy ?? 0 }));
    case 'macro': return [['2026-09', 24, '綠'], ['2026-10', 34, '黃紅']].map(([m, score, light]) =>
      str({ year_month: m, leading: 100, coincident: 100, lagging: 100, score, light }));
    case 'minutes': return []; // 只驗日線
    default: throw new Error(name);
  }
}

const HEADERS: Record<string, string> = {
  stocks: 'code,name,exchange', holidays: 'date', prices: 'date,code,open,high,low,close,volume,amount',
  institutional: 'date,code,foreign,trust,dealer', margin: 'date,code,margin,margin_prev,short,short_prev',
  valuation: 'date,code,pe,yield,pb', revenue: 'year_month,code,revenue,mom,yoy',
  macro: 'year_month,leading,coincident,lagging,score,light', minutes: 'date,code,time,open,high,low,close',
};
/** 寫成假來源服務讀的 CSV，回傳資料夾。內容不進版控，每次測試前重新產生。寫到同一個資料夾就是在測試途中更換資料。 */
export function write(rows: Built['rows']): string {
  const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
  mkdirSync(folder, { recursive: true });
  for (const [name, header] of Object.entries(HEADERS)) {
    const keys = header.split(',');
    writeFileSync(path.join(folder, `${name}.csv`), [header, ...rows(name).map((r) => keys.map((k) => r[k] ?? '').join(',')), ''].join('\n'));
  }
  return folder;
}
