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

/** 005 F8：今日清單頂端與每日清單推播的固定警示。 */
export const PERFORMANCE_WARNING = '過去一年回測為虧損，僅供觀察';
/** 005 A2：推播裡不能再出現的舊名稱。 */
const OLD_PUSH_WORDS = ['今日訊號', '預計', '分數', '智慧單', '可以在網頁的「策略」分頁'];

const RESULT_WORD = { PENDING: '等待結果', SUCCESS: '成功', FAILED: '失敗', MISSED: '未達', UNDETERMINED: '無法判定' };

/** 篩選推播（不含綁定訊息）。 */
export const pushes = async (disclaimer: string) => (await messages()).filter((m) => m.text.includes(disclaimer));

/** A5、A9、A12：推播內容和網頁清單一致、順序相同，並包含前一份預測的結果。 */
export function checkPush(text: string, list: SignalList, previous: Prediction[]) {
  expect(text.length).toBeLessThanOrEqual(4096);
  const [, month, day] = list.dataDate!.split('-');
  expect(text).toMatch(new RegExp(`${month}[-/]${day}`));
  expect(text).toContain(list.scannedCount.toLocaleString('en-US'));
  // 005 A2、A7：新名稱；【今日清單】的下一行是成績警示
  const lines = text.split('\n');
  expect(lines[0], text).toMatch(/^【今日清單】/);
  expect(lines[1], `成績警示要在【今日清單】的下一行：\n${text}`).toBe(PERFORMANCE_WARNING);
  for (const old of OLD_PUSH_WORDS) expect(text, `推播還有舊名稱「${old}」`).not.toContain(old);
  let cursor = 0;
  for (const s of [...list.long, ...list.short]) {
    const index = text.indexOf(s.code, cursor);
    expect(index, `推播少了 ${s.code}，或順序和網頁不同：\n${text}`).toBeGreaterThanOrEqual(0);
    expect(text).toContain(s.name);
    const line = lines.find((l) => l.includes(` ${s.code} ${s.name}`))!;
    expect(Number(line.match(/評分 ([+-]?[\d.]+)/)?.[1]), `推播的 ${s.code} 評分：${line}`).toBe(s.shortScore);
    expect(line, `推播的 ${s.code}`).toContain(`目標幅度 ${targetPct(s.expectedMovePct, s.direction)}`);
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
/** 005 A2：目標幅度依方向加正負號（API 的 expectedMovePct 永遠是正數）。 */
export const targetPct = (x: number | null, direction: Direction) => (x === null ? '—' : `${direction === 'SHORT' ? '-' : '+'}${Math.abs(x).toFixed(2)}%`);
const score = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}`;

/** 005：切換主分頁（007 加上總覽、我的策略）。 */
export async function mainTab(page: Page, name: '總覽' | '個股' | '每日選股' | '我的策略' | '條件通知') {
  const tab = page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

/** 開首頁並切到「每日選股」，讓瀏覽器的「今天」和測試環境的固定時間一致。 */
export async function open(page: Page, now: string, size: keyof typeof VIEWPORTS) {
  await page.setViewportSize(VIEWPORTS[size]);
  await page.clock.setFixedTime(new Date(`${now}:00+08:00`));
  await page.goto('/');
  await mainTab(page, '每日選股');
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

/** 005 A7：今日清單不用點開就看得到成績警示（沒有資料、載入失敗、0 檔時也要）。 */
export async function checkWarning(page: Page) {
  const warning = page.locator('.screener-panel .screener-performance-warning:visible');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText(PERFORMANCE_WARNING);
  const box = await warning.evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth, closed: !!e.closest('details:not([open]), [hidden]') }));
  expect(box.scroll, '警示不能被截斷').toBeLessThanOrEqual(box.client + 1);
  expect(box.closed).toBe(false);
}

export async function checkSignalsPage(page: Page, list: SignalList) {
  await page.locator('.screener-panel').getByRole('tab', { name: '今日清單' }).click();
  const panel = activeSubTab(page);
  await checkWarning(page);
  await expect(panel).toContainText(`資料日期 ${list.dataDate}`);
  await expect(panel).toContainText(`掃描 ${list.scannedCount} 檔`);
  await expect(panel.locator('.screener-disclaimer')).toHaveText(list.disclaimer);
  for (const [label, items] of [['偏多清單', list.long], ['偏空清單', list.short]] as const) {
    const region = panel.getByRole('region', { name: label });
    await expect(region.locator('.screener-card')).toHaveCount(items.length);
    if (!items.length) await expect(region).toContainText('今日沒有符合條件的標的');
    for (const [i, s] of items.entries()) {
      const card = region.locator('.screener-card').nth(i);
      for (const text of [s.code, s.name, money(s.close), score(s.shortScore), targetPct(s.expectedMovePct, s.direction)]) {
        await expect(card).toContainText(text);
      }
      // 005 A3：理由預設收合，點開後和 API 一致
      const toggle = card.getByRole('button', { name: '理由' });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await expect(card.locator('.screener-reasons')).toHaveCount(0);
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(card.locator('.screener-reasons li')).toHaveCount(s.dimensions.length);
      for (const d of s.dimensions) await expect(card.locator('.screener-reasons')).toContainText(d.rationale);
    }
  }
}

/** 005：開過的子分頁只是隱藏，CSS 選擇器要限定在目前顯示的子分頁。 */
export const activeSubTab = (page: Page) =>
  page.locator('.screener-panel').locator('xpath=./div[not(@hidden) and not(contains(@class, "segment-tabs"))]');

export async function checkPredictionsPage(page: Page, direction: '' | Direction) {
  await page.locator('.screener-panel').getByRole('tab', { name: '歷史結果' }).click();
  const panel = activeSubTab(page);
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
    await expect(cards.nth(i).locator('dd')).toHaveText([money(p.signalClose), targetPct(p.expectedMovePct, p.direction), p.outcomeDate ?? '—',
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
