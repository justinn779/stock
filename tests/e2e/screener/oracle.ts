// 需求 003 的預期答案推算。只依 spec.md、back.md 的文字規則和既有評分規則撰寫，
// 直接讀 fixtures/*.csv，不引用後端的篩選程式或輸出。
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

export type Direction = 'LONG' | 'SHORT';
export interface Bar { open: number; high: number; low: number; close: number; amount: number }
export interface Outcome {
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'MISSED' | 'UNDETERMINED';
  undeterminedReason: string | null;
  outcomeDate: string | null;
  open: number | null; targetPrice: number | null; stopPrice: number | null;
  high: number | null; low: number | null; close: number | null;
  targetHitAt: string | null; stopHitAt: string | null; openToClosePct: number | null;
}
export interface Pick {
  rank: number; code: string; name: string; exchange: 'TWSE' | 'TPEX'; direction: Direction;
  close: number; shortScore: number; midScore: number; expectedMovePct: number; ratio: number;
}
interface Minute { time: string; high: number; low: number }

export type Row = Record<string, string>;

function readRows(folder: string, name: string): Row[] {
  const lines = readFileSync(path.join(folder, `${name}.csv`), 'utf8')
    .split(/\r?\n/).filter((l) => l.trim() && !l.startsWith('#'));
  const header = lines[0].split(',');
  return lines.slice(1).map((l) => {
    const cells = l.split(',');
    return Object.fromEntries(header.map((h, i) => [h, (cells[i] ?? '').trim()]));
  });
}

export function weekdays(range: string, holidays: Set<string>): string[] {
  if (!range.includes('..')) return [range];
  const [from, to] = range.split('..');
  const days: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) {
    const d = new Date(t);
    const iso = d.toISOString().slice(0, 10);
    if (d.getUTCDay() % 6 !== 0 && !holidays.has(iso)) days.push(iso);
  }
  return days;
}

export const roundAway = (x: number, digits: number) => {
  const f = 10 ** digits;
  return (Math.sign(x) * Math.round(Math.abs(x) * f + 1e-7)) / f;
};
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function ema(xs: number[], n: number): number[] {
  const out = [xs[0]];
  for (let i = 1; i < xs.length; i++) out.push(out[i - 1] + (xs[i] - out[i - 1]) * (2 / (n + 1)));
  return out;
}

/** 技術面短期、中期分數（四捨五入到 4 位）。closes 由舊到新，只看最近 180 筆。 */
export function technical(all: number[]): { short: number; mid: number; signals: number[] } {
  const c = all.slice(-180);
  const last = c[c.length - 1];
  const changes = c.slice(-15).map((v, i, a) => (i ? v - a[i - 1] : 0)).slice(1);
  const gain = changes.filter((x) => x > 0).reduce((a, b) => a + b, 0);
  const loss = -changes.filter((x) => x < 0).reduce((a, b) => a + b, 0);
  // 先四捨五入到 4 位再和 30、70 比較（004 back.md），否則剛好 30 會因浮點誤差被當成超賣
  const rsi = roundAway(loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss), 4);
  const slow = ema(c, 26);
  const macd = ema(c, 12).map((v, i) => v - slow[i]);
  const hist = roundAway(macd[macd.length - 1] - ema(macd, 9)[macd.length - 1], 4);
  const ma5 = roundAway(mean(c.slice(-5)), 4);
  const ma20 = roundAway(mean(c.slice(-20)), 4);
  const sd = Math.sqrt(mean(c.slice(-20).map((v) => (v - mean(c.slice(-20))) ** 2)));
  const short = [rsi > 70 ? -1 : rsi < 30 ? 1 : 0, hist > 0 ? 1 : -1, last > ma5 ? 1 : -1];
  const mid = [ma5 > ma20 ? 1 : -1, last > ma20 ? 1 : -1,
    last >= roundAway(ma20 + 2 * sd, 4) ? -1 : last <= roundAway(ma20 - 2 * sd, 4) ? 1 : 0];
  return { short: roundAway(mean(short), 4), mid: roundAway(mean(mid), 4), signals: short };
}

/** 各面向分數 × 權重，用整數運算避免浮點誤差，再四捨五入到 4 位。 */
export function combine(parts: [score: number, weightPct: number][]): number {
  const micro = parts.reduce((sum, [s, w]) => sum + Math.round(s * 1e4) * w, 0); // 單位 1e-6
  return (Math.sign(micro) * Math.floor((Math.abs(micro) + 50) / 100)) / 1e4;
}

export class Oracle {
  days: string[]; // 有市場股價的日子
  stocks = new Map<string, { name: string; exchange: 'TWSE' | 'TPEX' }>();
  bars = new Map<string, Map<string, Bar>>(); // code → date → bar（停牌沒有）
  inst = new Map<string, Map<string, number>>();
  minutes = new Map<string, Minute[]>();
  yoy = new Map<string, number>();
  macro: { short: number; mid: number };

  /** source：資料夾，或直接給每個檔案的內容（產生測試資料時用）。 */
  constructor(source: string | ((name: string) => Row[]) = FIXTURES) {
    const rows = (name: string) => (typeof source === 'string' ? readRows(source, name) : source(name));
    const holidays = new Set(rows('holidays').map((r) => r.date));
    for (const r of rows('stocks')) this.stocks.set(r.code, { name: r.name, exchange: r.exchange as 'TWSE' });
    const days = new Set<string>();
    for (const r of rows('prices')) {
      const byDate = this.bars.get(r.code) ?? new Map<string, Bar>();
      this.bars.set(r.code, byDate);
      for (const d of weekdays(r.date, holidays)) {
        if (!r.close) { byDate.delete(d); continue; }
        days.add(d);
        byDate.set(d, { open: +r.open, high: +r.high, low: +r.low, close: +r.close, amount: +r.amount });
      }
    }
    this.days = [...days].sort();
    for (const r of rows('institutional')) {
      const byDate = this.inst.get(r.code) ?? new Map<string, number>();
      this.inst.set(r.code, byDate);
      for (const d of weekdays(r.date, holidays)) byDate.set(d, +r.foreign + +r.trust + +r.dealer);
    }
    const raw = new Map<string, Map<string, Minute | null>>();
    for (const r of rows('minutes')) {
      const key = `${r.date}|${r.code}`;
      const m = raw.get(key) ?? new Map<string, Minute | null>();
      raw.set(key, m);
      const [from, to] = [...r.time.split('..'), r.time].map((t) => +t.slice(0, 2) * 60 + +t.slice(3, 5));
      for (let t = from; t <= to; t++) {
        const time = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
        m.set(time, r.close ? { time, high: +r.high, low: +r.low } : null);
      }
    }
    for (const [key, m] of raw) {
      this.minutes.set(key, [...m.values()].filter((x): x is Minute => !!x).sort((a, b) => a.time.localeCompare(b.time)));
    }
    for (const r of rows('revenue')) this.yoy.set(r.code, +r.yoy);
    const [prev, cur] = rows('macro').sort((a, b) => a.year_month.localeCompare(b.year_month)).slice(-2).map((r) => +r.score);
    const momentum = Math.sign(cur - prev);
    this.macro = { short: momentum, mid: roundAway((momentum + Math.max(-1, Math.min(1, (27 - cur) / 11))) / 2, 4) };
  }

  protected series(code: string, day: string): [string, Bar][] {
    return [...(this.bars.get(code) ?? [])].filter(([d]) => d <= day).sort(([a], [b]) => a.localeCompare(b));
  }

  /** 普通股：1～9 開頭的四位數字，且當天有收盤價。 */
  scanned(day: string): string[] {
    return [...this.stocks.keys()].filter((c) => /^(?!91)[1-9]\d{3}$/.test(c) && this.bars.get(c)?.has(day)).sort();
  }

  eligible(day: string): string[] {
    const last20 = this.days.filter((d) => d <= day).slice(-20);
    return this.scanned(day).filter((c) => {
      const total = last20.reduce((sum, d) => sum + (this.bars.get(c)!.get(d)?.amount ?? 0), 0);
      return this.series(c, day).length >= 60 && total / 20 >= 50_000_000;
    });
  }

  score(code: string, day: string): { short: number; mid: number; technical: number; chip: number } {
    const t = technical(this.series(code, day).map(([, b]) => b.close));
    // 來源沒有列出的日子當作 0
    const signs = this.days.filter((d) => d <= day).slice(-5).map((d) => Math.sign(this.inst.get(code)?.get(d) ?? 0));
    const chip = signs[signs.length - 1];
    const chipMid = roundAway(mean(signs), 4);
    const revenue = roundAway(Math.max(-1, Math.min(1, (this.yoy.get(code) ?? 0) / 20)), 4);
    return {
      technical: t.short, chip,
      short: combine([[t.short, 50], [chip, 30], [0, 5], [this.macro.short, 15]]),
      mid: combine([[t.mid, 30], [chipMid, 30], [revenue, 20], [this.macro.mid, 20]]),
    };
  }

  /** 0.5 × ATR14 ÷ 收盤價，單位 %。 */
  movePct(code: string, day: string): number {
    const s = this.series(code, day).map(([, b]) => b);
    const tr = s.slice(-14).map((b, i) => {
      const pc = s[s.length - 14 + i - 1].close;
      return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
    });
    return (50 * mean(tr)) / s[s.length - 1].close;
  }

  picks(day: string, direction: Direction, limit = 5): Pick[] {
    const sign = direction === 'LONG' ? 1 : -1;
    return this.eligible(day)
      .map((code) => {
        const s = this.score(code, day);
        const bar = this.bars.get(code)!.get(day)!;
        return { code, ...this.stocks.get(code)!, direction, close: bar.close, shortScore: s.short, midScore: s.mid,
          expectedMovePct: this.movePct(code, day), ratio: ((this.inst.get(code)?.get(day) ?? 0) * bar.close) / bar.amount };
      })
      .filter((p) => p.shortScore * sign > 0.3)
      .sort((a, b) => sign * (b.shortScore - a.shortScore) || sign * (b.midScore - a.midScore)
        || (Math.abs(a.ratio - b.ratio) > 1e-12 ? sign * (b.ratio - a.ratio) : 0) || a.code.localeCompare(b.code))
      .slice(0, limit)
      .map((p, i) => ({ rank: i + 1, ...p }));
  }

  nextDay(day: string): string | undefined {
    return this.days.find((d) => d > day);
  }

  protected prices(code: string, day: string, direction: Direction) {
    const bar = this.bars.get(code)!.get(this.nextDay(day)!);
    if (!bar) return null;
    const move = ((direction === 'LONG' ? 1 : -1) * this.movePct(code, day)) / 100;
    const target = roundAway(bar.open * (1 + move), 4);
    const stop = roundAway(bar.open * (1 - move), 4);
    const hit = (high: number, low: number) => direction === 'LONG'
      ? { target: high >= target, stop: low <= stop } : { target: low <= target, stop: high >= stop };
    return { bar, target, stop, hit };
  }

  outcome(code: string, day: string, direction: Direction): Outcome {
    const outcomeDate = this.nextDay(day)!;
    const empty = { undeterminedReason: null, outcomeDate, open: null, targetPrice: null, stopPrice: null, high: null,
      low: null, close: null, targetHitAt: null, stopHitAt: null, openToClosePct: null };
    const p = this.prices(code, day, direction);
    if (!p) return { ...empty, status: 'UNDETERMINED', undeterminedReason: 'NO_TRADE' };
    const { bar } = p;
    const base = { ...empty, open: bar.open, targetPrice: p.target, stopPrice: p.stop, high: bar.high, low: bar.low,
      close: bar.close, openToClosePct: ((bar.close - bar.open) / bar.open) * 100 };
    const minutes = this.minutes.get(`${outcomeDate}|${code}`);
    if (!minutes) return { ...base, status: 'UNDETERMINED', undeterminedReason: 'MINUTE_DATA_MISSING' };
    const all = [...minutes, { time: '13:30', high: bar.close, low: bar.close }]; // 收盤集合競價
    const targetHitAt = all.find((m) => p.hit(m.high, m.low).target)?.time ?? null;
    const stopHitAt = all.find((m) => p.hit(m.high, m.low).stop)?.time ?? null;
    const daily = p.hit(bar.high, bar.low);
    if (daily.target !== !!targetHitAt || daily.stop !== !!stopHitAt) {
      return { ...base, targetHitAt, stopHitAt, status: 'UNDETERMINED', undeterminedReason: 'MINUTE_DATA_MISMATCH' };
    }
    const status = !targetHitAt && !stopHitAt ? 'MISSED'
      : targetHitAt && (!stopHitAt || targetHitAt < stopHitAt) ? 'SUCCESS' : 'FAILED';
    return { ...base, targetHitAt, stopHitAt, status };
  }

  /** 日線算法：下一個交易日有成交的檔數、碰到目標的檔數。 */
  dailyHits(codes: string[], day: string, direction: Direction): { sample: number; hits: number } {
    const traded = codes.map((c) => this.prices(c, day, direction)).filter((p) => p !== null);
    return { sample: traded.length, hits: traded.filter((p) => p.hit(p.bar.high, p.bar.low).target).length };
  }

  /** 日線和目標價的最小差距。非刻意的案例若剛好相等，答案會取決於浮點誤差，自我檢查時用來排除。 */
  closestControlMargin(day: string): { code: string; margin: number } {
    let best = { code: '', margin: Infinity };
    for (const code of this.eligible(day)) for (const d of ['LONG', 'SHORT'] as const) {
      const p = this.prices(code, day, d);
      const margin = p ? Math.abs((d === 'LONG' ? p.bar.high : p.bar.low) - p.target) : Infinity;
      if (margin < best.margin) best = { code, margin };
    }
    return best;
  }
}

export interface Prediction extends Pick, Outcome { dataDate: string }

/** 已發布的清單與它們的結果。pending 判斷某一檔現在是否還在等結果。 */
export function predictions(o: Oracle, published: string[], pending: (p: Prediction) => boolean): Prediction[] {
  const none: Outcome = { status: 'PENDING', undeterminedReason: null, outcomeDate: null, open: null, targetPrice: null,
    stopPrice: null, high: null, low: null, close: null, targetHitAt: null, stopHitAt: null, openToClosePct: null };
  return [...published].sort().reverse().flatMap((dataDate) => (['LONG', 'SHORT'] as const).flatMap((direction) =>
    o.picks(dataDate, direction).map((pick) => {
      const p: Prediction = { ...pick, dataDate, ...none };
      return pending(p) ? p : { ...p, ...o.outcome(p.code, dataDate, direction) };
    })));
}

/** asOf：系統已經有行情的最後一天。下一個交易日還沒到的清單，日線比例也還不能算。 */
export function stats(o: Oracle, list: Prediction[], asOf = '9999-12-31') {
  const count = (s: Outcome['status']) => list.filter((p) => p.status === s).length;
  const judged = list.filter((p) => ['SUCCESS', 'FAILED', 'MISSED'].includes(p.status));
  const ratio = (a: number, b: number) => (b ? (a / b) * 100 : null);
  let hits = 0, sample = 0, controlSample = 0, weighted = 0, weight = 0;
  // 只算該方向有選出股票的日子；當日對照比例以選出股票中結果日有成交的檔數加權，和 dailyHitRate 的樣本一致
  for (const key of new Set(list.map((p) => `${p.dataDate}|${p.direction}`))) {
    const [day, direction] = key.split('|') as [string, Direction];
    if ((o.nextDay(day) ?? '9999-12-31') > asOf) continue;
    const group = list.filter((p) => p.dataDate === day && p.direction === direction);
    const own = o.dailyHits(group.map((p) => p.code), day, direction);
    const control = o.dailyHits(o.eligible(day), day, direction);
    hits += own.hits; sample += own.sample; controlSample += control.sample;
    weighted += (control.hits / control.sample) * own.sample; weight += own.sample;
  }
  return {
    success: count('SUCCESS'), failed: count('FAILED'), missed: count('MISSED'),
    undetermined: count('UNDETERMINED'), pending: count('PENDING'),
    successRate: ratio(count('SUCCESS'), judged.length),
    avgDirectionalChangePct: judged.length
      ? mean(judged.map((p) => (p.direction === 'LONG' ? 1 : -1) * p.openToClosePct!)) : null,
    dailyHitRate: ratio(hits, sample), controlHitRate: ratio(weighted, weight), dailyHitSample: sample, controlSample,
  };
}
