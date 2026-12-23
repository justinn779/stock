// 007-1 的固定資料：沿用 004 的 base 案例（選股日 20 天、v1 已逐筆驗過），再加上公司事件、報酬指數與一天漲停鎖死。
// 事件和鎖死的位置依推算挑選：放在推算顯示有持股的日子，才真的會影響結果。
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Row } from '../screener/oracle.ts';
import { at, build, DAYS, FRIDAY, write, type Variant } from '../strategy/fixtures.ts';
import { StrategyOracle } from '../strategy/oracle.ts';
import { TrialOracle, V1_INPUT, withExit, type Event, type StrategyInput } from './oracle.ts';

export const TRIAL_DAYS = 20;
export const COST = 0.585;

/** 只靠持有天數賣出、會持有好幾天：用來放事件。 */
export const HOLD5: StrategyInput = { ...withExit(V1_INPUT, { takeProfit: null, stopLoss: null, maxHoldingDays: 5 }), direction: 'LONG', skipLimitLocked: true };

const r2 = (x: number) => Math.round(x * 100) / 100;
export const EXPENSIVE = '1513';

export interface Data { rows: (name: string) => Row[]; events: Event[]; index: Map<string, number>; oracle: TrialOracle; locked: { code: string; day: string } }

/** variant 用 004 的 base 或 extreme（12/14 之後極端）。extra：之後才加入的事件（L5）。 */
export function data(variant: Variant = 'base', extra: Event[] = []): Data {
  const built = build(variant);
  // 一檔的股價放大 10 倍（技術指標、ATR 百分比不變），才有一股都買不起的情況
  const scale = (r: Row): Row => (r.code === EXPENSIVE ? { ...r, ...Object.fromEntries(['open', 'high', 'low', 'close'].map((k) => [k, r[k] ? `${r2(+r[k] * 10)}` : ''])) } : r);
  const b = { rows: (name: string) => (name === 'prices' ? built.rows('prices').map(scale) : built.rows(name)) };
  const plain = new StrategyOracle(b.rows);
  const index = new Map(plain.days.map((d, i) => [d, r2(40_000 + i * 7.5 + (i % 5) * 31)]));
  // 漲停鎖死：v1 選股日第 5 天偏多第 1 名，隔天整天一個價格、漲 10%
  const sel = new TrialOracle(plain).selectionDays(FRIDAY, TRIAL_DAYS);
  const lockDay = sel[4];
  const lockCode = plain.select(lockDay, 'LONG', { ...V1_INPUT.score, chipWeight: 0.3 })[0].code;
  const next = at(lockDay, 1), prev = plain.bars.get(lockCode)!.get(lockDay)!.close, up = r2(prev * 1.1);
  const lockRow: Row = { date: next, code: lockCode, open: `${up}`, high: `${up}`, low: `${up}`, close: `${up}`, volume: '1000000', amount: `${Math.round(up * 2e6)}` };
  const rows1 = (name: string) => (name === 'prices' ? [...b.rows('prices'), lockRow] : b.rows(name));
  // 事件：放在 HOLD5 推算有持股的地方
  const probe = new TrialOracle(new StrategyOracle(rows1), [], index).run(FRIDAY, TRIAL_DAYS, HOLD5, 1_000_000, COST);
  const held = probe.trades.filter((t) => t.status !== 'NO_TRADE' && t.status !== 'LIMIT_LOCKED' && t.status !== 'NO_CASH' && t.holdingDays! >= 4);
  const pick = (i: number) => held[i % held.length];
  const ev = (t: (typeof held)[number], offset: number, type: string, prevClose: number, reference: number): Event =>
    ({ date: at(t.entryDate!, offset), code: t.code, type, prevClose, reference });
  const events: Event[] = [
    ev(pick(0), 1, 'DIVIDEND', 100, 97.5), // 現金股利：隔天除息
    ev(pick(1), 2, 'DIVIDEND', 60, 54.55), // 配股
    ev(pick(2), 1, 'CAPITAL_REDUCTION', 40, 57.14), // 減資：參考價高於前收盤
    ev(pick(3), 3, 'PAR_VALUE_CHANGE', 500, 50), // 面額變更 10 → 1
    ev(pick(4), 1, 'DIVIDEND', 80, 78), ev(pick(4), 1, 'CAPITAL_REDUCTION', 30, 33), // 同一天兩種事件
    ev(pick(5), 0, 'DIVIDEND', 90, 85), // 買進當天除息：不調整
    // 分割（SPLIT）後端只收 0050（back.md：ETF 分割只有 0050 會用到），0050 不是普通股、不會被選到，所以不影響試算，由後端單元測試涵蓋
    ...extra,
  ];
  const rows = (name: string) => rows1(name);
  return { rows, events, index, oracle: new TrialOracle(new StrategyOracle(rows), events, index), locked: { code: lockCode, day: next } };
}

/** 寫成假來源的 CSV。 */
export function save(d: Data, until = FRIDAY): string {
  const folder = write(d.rows);
  writeFileSync(path.join(folder, 'events.csv'), ['date,code,type,prev_close,reference',
    ...d.events.map((e) => `${e.date},${e.code},${e.type},${e.prevClose},${e.reference}`), ''].join('\n'));
  writeFileSync(path.join(folder, 'index_tr.csv'), ['date,close,step', ...[...d.index].filter(([day]) => day <= until).map(([day, v]) => `${day},${v},`), ''].join('\n'));
  return folder;
}

export { at, DAYS, FRIDAY };
