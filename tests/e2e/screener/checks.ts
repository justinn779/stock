import { expect, type Page } from '@playwright/test';
import { get, messages } from './env.ts';
import { Oracle, stats, type Direction, type Pick, type Prediction } from './oracle.ts';

export const oracle = new Oracle();

interface Dimension { dimension: string; score: number; rationale: string }
export interface Signal {
  rank: number; code: string; name: string; market: string; exchange: string; direction: Direction; close: number;
  shortScore: number; midScore: number; dimensions: Dimension[]; expectedMovePct: number;
}
export interface SignalList {
  dataDate: string | null; completedAt: string | null; strategyVersion: string | null; scannedCount: number;
  scannedByMarket: Record<'TWSE' | 'TPEX', number>; eligibleCount: number; long: Signal[]; short: Signal[];
  lastRun: { status: string; dataDate: string } | null; disclaimer: string;
}
export type ApiPrediction = Prediction & { signalClose: number; strategyVersion: string };
interface Page_<T> { items: T[]; page: number; size: number; totalItems: number; totalPages: number }
type Stats = ReturnType<typeof stats>;
interface Performance {
  summary: Stats; daily: { dataDate: string; direction: Direction; strategyVersion: string; stats: Stats }[];
  strategyVersions: string[]; disclaimer: string;
}

/** 百分比的小數位數 spec 沒有規定，容許四捨五入到 2 位的差。 */
function closePct(actual: number | null, expected: number | null, label: string) {
  if (expected === null) expect(actual, label).toBeNull();
  else expect(Math.abs((actual ?? NaN) - expected), `${label}：實際 ${actual}，預期 ${expected}`).toBeLessThanOrEqual(0.0051);
}

export const fetchSignals = async () => {
  const { status, body } = await get<SignalList>('/api/screener/signals');
  expect(status).toBe(200);
  return body;
};

export async function checkSignals(day: string): Promise<SignalList> {
  const s = await fetchSignals();
  expect(s.dataDate).toBe(day);
  expect(s.strategyVersion).toBe('v1');
  const scanned = oracle.scanned(day);
  const on = (ex: string) => scanned.filter((c) => oracle.stocks.get(c)!.exchange === ex).length;
  expect(s.scannedByMarket).toEqual({ TWSE: on('TWSE'), TPEX: on('TPEX') }); // A1
  expect(s.scannedCount).toBe(scanned.length);
  expect(s.eligibleCount).toBe(oracle.eligible(day).length);
  for (const [direction, actual] of [['LONG', s.long], ['SHORT', s.short]] as const) {
    const expected = oracle.picks(day, direction);
    const brief = (p: Pick | Signal) => [p.rank, p.code, p.name, p.exchange, p.direction, p.close, p.shortScore, p.midScore];
    expect(actual.map(brief), `${day} ${direction}`).toEqual(expected.map(brief));
    actual.forEach((a, i) => {
      closePct(a.expectedMovePct, expected[i].expectedMovePct, `${a.code} 預計漲跌幅`);
      expect(a.market).toBe('TW');
      expect(a.dimensions.map((d) => d.dimension)).toEqual(['TECHNICAL', 'CHIP', 'FUNDAMENTAL', 'MACRO']);
    });
  }
  return s;
}

/** A2：/api/scoring 和篩選、和推算的答案都一致。 */
export async function checkScoring(day: string, list: SignalList, extra: string[]) {
  const signals = new Map([...list.long, ...list.short].map((x) => [x.code, x]));
  const codes = [...signals.keys(), ...extra];
  expect(codes.length).toBeGreaterThanOrEqual(5);
  for (const code of codes) {
    const { body } = await get<{ dataDate: string; horizons: { horizon: string; score: number; dimensions: Dimension[] }[] }>(
      `/api/scoring/${code}?market=TW`);
    expect(body.dataDate, code).toBe(day);
    const short = body.horizons.find((h) => h.horizon === 'SHORT')!, mid = body.horizons.find((h) => h.horizon === 'MID')!;
    const expected = oracle.score(code, day);
    expect([code, short.score, mid.score]).toEqual([code, expected.short, expected.mid]);
    const signal = signals.get(code);
    if (signal) {
      expect(signal.shortScore).toBe(short.score);
      expect(signal.dimensions.map((d) => [d.dimension, d.score, d.rationale]))
        .toEqual(short.dimensions.map((d) => [d.dimension, d.score, d.rationale]));
    }
  }
}

export async function checkPredictions(expected: Prediction[]) {
  const { body } = await get<Page_<ApiPrediction>>('/api/screener/predictions?size=100');
  expect(body.totalItems).toBe(expected.length);
  expect(body.items.map((p) => [p.dataDate, p.direction, p.rank, p.code]))
    .toEqual(expected.map((p) => [p.dataDate, p.direction, p.rank, p.code]));
  body.items.forEach((a, i) => {
    const e = expected[i], label = `${e.dataDate} ${e.code} ${e.name}`;
    expect([a.signalClose, a.strategyVersion, a.status, a.undeterminedReason], label)
      .toEqual([oracle.bars.get(e.code)!.get(e.dataDate)!.close, 'v1', e.status, e.undeterminedReason]);
    closePct(a.expectedMovePct, e.expectedMovePct, `${label} 預計漲跌幅`);
    // 等待中、缺分鐘資料時，已知的日線價格要不要先顯示，合約沒有規定
    if (e.status === 'PENDING' || e.undeterminedReason === 'MINUTE_DATA_MISSING') return;
    expect(a.outcomeDate, label).toBe(e.outcomeDate);
    for (const key of ['open', 'targetPrice', 'stopPrice', 'high', 'low', 'close'] as const) {
      if (e[key] === null) expect(a[key], `${label} ${key}`).toBeNull();
      else expect(Math.abs((a[key] ?? NaN) - e[key]), `${label} ${key}：實際 ${a[key]}，預期 ${e[key]}`).toBeLessThan(0.00005);
    }
    closePct(a.openToClosePct, e.openToClosePct, `${label} 開盤到收盤`);
    if (e.undeterminedReason === null) expect([a.targetHitAt, a.stopHitAt], label).toEqual([e.targetHitAt, e.stopHitAt]);
  });
  return body.items;
}

function compareStats(actual: Stats, expected: Stats, label: string) {
  for (const k of ['success', 'failed', 'missed', 'undetermined', 'pending', 'dailyHitSample', 'controlSample'] as const) {
    expect(actual[k], `${label} ${k}`).toBe(expected[k]);
  }
  for (const k of ['successRate', 'avgDirectionalChangePct', 'dailyHitRate', 'controlHitRate'] as const) {
    closePct(actual[k], expected[k], `${label} ${k}`);
  }
}

export async function checkPerformance(expected: Prediction[], asOf: string) {
  for (const direction of [undefined, 'LONG', 'SHORT'] as const) {
    for (const version of [undefined, 'v1', 'no-such-version']) {
      const query = new URLSearchParams({ ...(direction && { direction }), ...(version && { strategyVersion: version }) });
      const label = `performance ${query}`;
      const { status, body } = await get<Performance>(`/api/screener/performance?${query}`);
      expect(status, label).toBe(200);
      const list = expected.filter((p) => version !== 'no-such-version' && (!direction || p.direction === direction));
      compareStats(body.summary, stats(oracle, list, asOf), label);
      expect(body.strategyVersions, label).toEqual(['v1']);
      const groups = [...new Set(list.map((p) => `${p.dataDate}|${p.direction}`))];
      const daily = body.daily.filter((d) => groups.includes(`${d.dataDate}|${d.direction}`));
      expect(daily.map((d) => d.dataDate)).toEqual([...daily.map((d) => d.dataDate)].sort().reverse());
      expect(daily.map((d) => `${d.dataDate}|${d.direction}`).sort(), label).toEqual([...groups].sort());
      for (const d of daily) {
        compareStats(d.stats, stats(oracle, list.filter((p) => p.dataDate === d.dataDate && p.direction === d.direction), asOf),
          `${label} ${d.dataDate} ${d.direction}`);
      }
      const page = await get<Page_<ApiPrediction>>(`/api/screener/predictions?${query}&size=2&page=1`);
      expect(page.body, label).toMatchObject({ page: 1, size: 2, totalItems: list.length, totalPages: Math.ceil(list.length / 2) });
      expect(page.body.items.map((p) => p.code), label).toEqual(list.slice(2, 4).map((p) => p.code));
    }
  }
}

const RESULT_WORD = { PENDING: '等待結果', SUCCESS: '成功', FAILED: '失敗', MISSED: '未達', UNDETERMINED: '無法判定' };

/** 篩選推播（不含綁定訊息）。 */
export const pushes = async (disclaimer: string) => (await messages()).filter((m) => m.text.includes(disclaimer));

/** A5、A9、A12：推播內容和網頁清單一致、順序相同，並包含前一份預測的結果。 */
export function checkPush(text: string, list: SignalList, previous: Prediction[]) {
  expect(text.length).toBeLessThanOrEqual(4096);
  const [, month, day] = list.dataDate!.split('-');
  expect(text).toMatch(new RegExp(`${month}[-/]${day}`));
  expect(text).toContain(list.scannedCount.toLocaleString('en-US'));
  let cursor = 0;
  for (const s of [...list.long, ...list.short]) {
    const index = text.indexOf(s.code, cursor);
    expect(index, `推播少了 ${s.code}，或順序和網頁不同：\n${text}`).toBeGreaterThanOrEqual(0);
    expect(text).toContain(s.name);
    cursor = index + s.code.length;
  }
  if (previous.length) {
    const [, m, d] = previous[0].dataDate.split('-');
    expect(text, '要標明前一份清單的日期').toMatch(new RegExp(`${m}[-/]${d}`));
  }
  for (const p of previous) {
    const line = text.split('\n').find((l) => l.includes(p.code) && l.includes(RESULT_WORD[p.status]));
    expect(line, `推播少了前一份結果 ${p.code} ${RESULT_WORD[p.status]}：\n${text}`).toBeTruthy();
  }
}

// ---------------------------------------------------------------- 網頁 ----

export const VIEWPORTS = { desktop: { width: 1366, height: 900 }, mobile: { width: 375, height: 812 } };
const money = (x: number | null) => x === null ? '—' : x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (x: number | null) => (x === null ? '—' : `${x.toFixed(2)}%`);
const signedPct = (x: number | null) => (x === null ? '—' : `${x > 0 ? '+' : ''}${x.toFixed(2)}%`);
const score = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`;

/** 開首頁，並讓瀏覽器的「今天」和測試環境的固定時間一致。 */
export async function open(page: Page, now: string, size: keyof typeof VIEWPORTS) {
  await page.setViewportSize(VIEWPORTS[size]);
  await page.clock.setFixedTime(new Date(`${now}:00+08:00`));
  await page.goto('/');
  const panel = page.locator('.screener-panel');
  await expect(panel.locator('.screener-disclaimer')).toBeVisible();
  return panel;
}

export async function checkLayout(page: Page) {
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const panel = document.querySelector('.screener-panel')!;
    const right = panel.getBoundingClientRect().right;
    return {
      page: document.documentElement.scrollWidth - width,
      outside: [...panel.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > right + 1).map((e) => e.className),
      clipped: [...panel.querySelectorAll<HTMLElement>('dd, dt, button, p, span')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map((e) => e.textContent),
    };
  });
  expect(overflow).toEqual({ page: 0, outside: [], clipped: [] });
}

export async function checkSignalsPage(page: Page, list: SignalList) {
  const panel = page.locator('.screener-panel');
  await expect(panel).toContainText(`資料日期 ${list.dataDate}`);
  await expect(panel).toContainText(`掃描 ${list.scannedCount} 檔`);
  await expect(panel.locator('.screener-disclaimer')).toHaveText(list.disclaimer);
  for (const [label, items] of [['偏多清單', list.long], ['偏空清單', list.short]] as const) {
    const region = panel.getByRole('region', { name: label });
    await expect(region.locator('.screener-card')).toHaveCount(items.length);
    if (!items.length) await expect(region).toContainText('今日沒有符合條件的標的');
    for (const [i, s] of items.entries()) {
      const card = region.locator('.screener-card').nth(i);
      for (const text of [s.code, s.name, money(s.close), score(s.shortScore), pct(s.expectedMovePct), ...s.dimensions.map((d) => d.rationale)]) {
        await expect(card).toContainText(text);
      }
    }
  }
}

export async function checkPredictionsPage(page: Page, direction: '' | Direction) {
  const panel = page.locator('.screener-panel');
  await panel.getByRole('tab', { name: '預測紀錄' }).click();
  await panel.getByLabel('方向').selectOption(direction);
  await panel.getByLabel('策略版本').selectOption('v1');
  const query = `strategyVersion=v1${direction && `&direction=${direction}`}`;
  const { items } = (await get<Page_<ApiPrediction>>(`/api/screener/predictions?${query}`)).body;
  const { summary, disclaimer } = (await get<Performance>(`/api/screener/performance?${query}`)).body;

  const cards = panel.locator('.screener-card');
  await expect(cards).toHaveCount(items.length);
  for (const [i, p] of items.entries()) {
    await expect(cards.nth(i)).toContainText(p.code);
    await expect(cards.nth(i).locator('.screener-result')).toContainText(RESULT_WORD[p.status]);
    await expect(cards.nth(i).locator('dd')).toHaveText([money(p.signalClose), pct(p.expectedMovePct), p.outcomeDate ?? '—',
      money(p.open), money(p.targetPrice), money(p.stopPrice), p.targetHitAt ?? '—', p.stopHitAt ?? '—',
      money(p.high), money(p.low), money(p.close), signedPct(p.openToClosePct)]);
  }
  const box = panel.getByRole('region', { name: '累計成效' });
  await expect(box.locator('dd')).toHaveText([pct(summary.successRate),
    ...[summary.success, summary.failed, summary.missed, summary.undetermined, summary.pending].map(String),
    signedPct(summary.avgDirectionalChangePct)]);
  await expect(box).toContainText(`${pct(summary.dailyHitRate)}／${pct(summary.controlHitRate)}`);
  await expect(box).toContainText(`樣本數 ${summary.dailyHitSample}／${summary.controlSample}`);
  await expect(panel.locator('.screener-disclaimer')).toHaveText(disclaimer);
}
