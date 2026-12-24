import { expect, test } from '@playwright/test';
import { VIEWPORTS, checkLayout, checkPerformance, checkPredictions, checkPredictionsPage, checkPush, checkScoring,
  checkSignals, checkSignalsPage, checkWarning, fetchSignals, open, oracle, pushes, type SignalList } from './checks.ts';
import { BASE, auth, get, messages, requestCounts, run, setFaults, setTime, trigger, up, type Fault, type Run } from './env.ts';
import { predictions, type Prediction } from './oracle.ts';

// 需求 003 的 A1～A12（固定資料）。依時間順序往前走，前一步失敗後面就沒有意義，所以整組依序執行。
// 交易日：12/11（五）、12/14（一）、12/16（三，12/15 休市）、12/17、12/18 …
test.describe.configure({ mode: 'serial' });

let disclaimer = '';
let latest: SignalList; // 目前應該顯示的清單
const published: string[] = [];
const frozen = new Map<string, string>(); // A10：預測第一次出現時的內容

const codesOf = (url: string) => get<{ code: string }>(url);
const lastOf = <T,>(xs: T[]) => xs[xs.length - 1];

/** asOf 之前的結果都應該出來了；missing 是還在等分鐘資料的預測。 */
function expectedPredictions(asOf: string, missing: (p: Prediction) => boolean = () => false) {
  return predictions(oracle, published, (p) => oracle.nextDay(p.dataDate)! > asOf || missing(p));
}

async function checkState(asOf: string, missing?: (p: Prediction) => boolean, performance = true) {
  const expected = expectedPredictions(asOf, missing);
  const items = await checkPredictions(expected);
  for (const p of items) {
    const key = `${p.dataDate}|${p.direction}|${p.code}`;
    const core = JSON.stringify([p.rank, p.name, p.signalClose, p.expectedMovePct, p.strategyVersion]);
    if (frozen.has(key)) expect(core, `A10 ${key} 的預測被改動`).toBe(frozen.get(key));
    else frozen.set(key, core);
  }
  if (performance) await checkPerformance(expected, asOf);
  return expected;
}

/** 清單完全沒有變（含產生時間）。lastRun 會變，不比。 */
async function checkUnchanged() {
  const now = await fetchSignals();
  expect({ ...now, lastRun: null }).toEqual({ ...latest, lastRun: null });
}

test('A7 沒有憑證不能觸發；尚未有結果的畫面', async ({ page }) => {
  test.setTimeout(600_000);
  up('2026-12-11T22:07');
  const before = await requestCounts();
  for (const headers of [{}, { Authorization: 'Bearer wrong' }, { Authorization: 'Bearer ' }, { Authorization: 'Basic qa-local-trigger' }]) {
    const res = await fetch(`${BASE}/api/screener/runs`, { method: 'POST', headers: headers as Record<string, string> });
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('UNAUTHORIZED');
    expect((await get('/api/screener/runs/1', headers as Record<string, string>)).status).toBe(401);
  }
  const prices = (c: Record<string, number>) => c['/twse/rwd/zh/afterTrading/MI_INDEX'] ?? 0;
  expect(prices(await requestCounts()), '被拒絕的觸發不能開始抓資料').toBe(prices(before));

  const empty = await fetchSignals();
  expect(empty).toMatchObject({ dataDate: null, long: [], short: [] });
  disclaimer = empty.disclaimer;
  expect(disclaimer).toContain('依公開資料計算的訊號，不是獲利保證或投資建議');
  const panel = await open(page, '2026-12-11T22:07', 'desktop');
  await expect(panel).toContainText('尚未有篩選結果');
  await expect(panel.locator('.screener-disclaimer')).toHaveText(disclaimer);
  await checkWarning(page); // 005 A7：沒有資料時也要有警示
});

test('A8 來源尚未公布時不發布；中斷後可以接手', async () => {
  test.setTimeout(900_000);
  await setFaults([{ source: 'TPEX_PRICE', date: '2026-12-11', mode: 'pending' }]);
  const waiting = await run(600_000); // 包含第一次補歷史
  expect(waiting).toMatchObject({ dataDate: '2026-12-11', status: 'WAITING_SOURCE', failedSource: 'TPEX_PRICE' });
  expect((await fetchSignals()).dataDate).toBeNull();

  // 工作做到一半時服務被停掉，40 分鐘後的下一次觸發要能完成
  await setFaults([{ source: 'TPEX_PRICE', date: '2026-12-11', mode: 'timeout' }]);
  expect((await trigger()).status).toBe('RUNNING');
  setTime('2026-12-11T22:47');
  await setFaults([]);
});

test('A1～A5、A7 第一份清單', async ({ page }) => {
  test.setTimeout(900_000);
  expect(await run(600_000)).toMatchObject({ dataDate: '2026-12-11', status: 'COMPLETED', notification: 'SENT' });
  published.push('2026-12-11');
  latest = await checkSignals('2026-12-11');
  expect(latest.long).toHaveLength(5);
  expect(latest.short).toHaveLength(2); // 不硬湊
  await checkScoring('2026-12-11', latest, ['2610', '1216', '1432', '1435', '2330']);
  await checkState('2026-12-11');
  let sent = await pushes(disclaimer);
  expect(sent).toHaveLength(1);
  checkPush(sent[0].text, latest, []);

  // 再觸發：清單、預測、推播都不變。週末觸發的資料日是週五，也一樣
  expect(await run()).toMatchObject({ dataDate: '2026-12-11', status: 'COMPLETED' });
  await checkUnchanged();
  setTime('2026-12-12T10:00');
  expect(await run()).toMatchObject({ dataDate: '2026-12-11', status: 'COMPLETED' });
  await checkUnchanged();
  await checkState('2026-12-11');
  sent = await pushes(disclaimer);
  expect(sent).toHaveLength(1);

  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(`${m.text()} @ ${m.location().url}`));
  page.on('pageerror', (e) => errors.push(e.message));
  for (const size of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
    const panel = await open(page, '2026-12-11T22:47', size);
    await checkSignalsPage(page, latest);
    await expect(panel.locator('.screener-notice')).toHaveCount(0);
    await checkLayout(page);
    await page.screenshot({ path: test.info().outputPath(`a4-signals-${size}.png`), fullPage: true });
    // A4：桌面加入偏多第一檔，手機加入偏空第一檔。
    // 005 F5：加入後留在清單、按鈕變「查看」，按「查看」才切到個股頁
    const pick = size === 'desktop' ? latest.long[0] : latest.short[0];
    // 008 F2-4：「加自選／查看」是卡片裡獨立的按鈕（點卡片本身是開個股，008 另外測）
    const button = panel.locator('.screener-card').filter({ has: page.locator('.symbol-main', { hasText: new RegExp(`^${pick.code}$`) }) }).locator('.screener-pick-action');
    await expect(button).toContainText('加自選');
    await button.click();
    await expect(button).toContainText('查看');
    await expect(page.locator('.toast', { hasText: '已加入自選股' })).toHaveCount(1);
    await expect(panel).toBeVisible();
    await expect(page.locator('.watchlist-row', { hasText: pick.code })).toHaveCount(1);
    await button.click();
    await expect(page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name: '個股' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.stock-header-code')).toHaveText(pick.code);
    const symbols = (await get<{ code: string; market: string; nameZh: string }[]>('/api/symbols')).body;
    expect(symbols).toContainEqual(expect.objectContaining({ code: pick.code, market: 'TW', nameZh: pick.name }));
  }
  expect(errors).toEqual([]);
});

test('A5、A6、A10～A12 隔天的結果', async ({ page }) => {
  test.setTimeout(600_000);
  setTime('2026-12-14T22:07');
  const [first, second] = await Promise.all([trigger(), trigger()]);
  expect(second.id, '同時觸發兩次只能有一個工作').toBe(first.id);
  expect(await run()).toMatchObject({ dataDate: '2026-12-14', status: 'COMPLETED', notification: 'SENT' });
  published.push('2026-12-14');
  latest = await checkSignals('2026-12-14');
  expect(latest.long).toEqual([]);
  await checkScoring('2026-12-14', latest, ['1402', '1303']);
  const expected = await checkState('2026-12-14');
  const sent = await pushes(disclaimer);
  expect(sent).toHaveLength(2);
  checkPush(sent[1].text, latest, expected.filter((p) => p.dataDate === '2026-12-11'));

  // 查詢參數
  const old = await get<SignalList>('/api/screener/signals?date=2026-12-11');
  expect(old.status).toBe(200);
  expect(old.body.long.map((s) => s.code)).toEqual(['9802', '8069', '6182', '3008', '4904']);
  expect(await codesOf('/api/screener/signals?date=2026-12-10')).toMatchObject({ status: 404, body: { code: 'SIGNALS_NOT_FOUND' } });
  for (const url of ['signals?date=abc', 'predictions?direction=UP', 'predictions?page=-1', 'predictions?size=101', 'performance?direction=UP']) {
    expect(await codesOf(`/api/screener/${url}`), url).toMatchObject({ status: 400, body: { code: 'INVALID_PARAMETER' } });
  }
  expect((await get('/api/screener/runs/999999', auth)).status).toBe(404);

  for (const size of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
    await open(page, '2026-12-14T22:07', size);
    await checkSignalsPage(page, latest);
    for (const direction of ['', 'LONG', 'SHORT'] as const) await checkPredictionsPage(page, direction);
    await checkPredictionsPage(page, '');
    await checkLayout(page);
    await page.screenshot({ path: test.info().outputPath(`a12-predictions-${size}.png`), fullPage: true });
  }
});

test('A8 非交易日不會產生清單', async () => {
  test.setTimeout(300_000);
  const count = (await pushes(disclaimer)).length;
  setTime('2026-12-15T22:07');
  expect(await run()).toMatchObject({ dataDate: '2026-12-15', status: 'WAITING_SOURCE' }); // 當天還分不出是休市還是沒公布
  setTime('2026-12-16T06:37');
  expect(await run()).toMatchObject({ dataDate: '2026-12-15', status: 'NON_TRADING_DAY' });
  await checkUnchanged();
  await checkState('2026-12-14');
  expect(await pushes(disclaimer)).toHaveLength(count);
});

test('A8 任一來源失敗都不發布，網頁保留上一次結果', async ({ page }) => {
  test.setTimeout(900_000);
  setTime('2026-12-16T22:07');
  const day = '2026-12-16';
  let faults: Fault[] = [
    { source: 'TWSE_PRICE', date: day, mode: 'error' }, { source: 'TPEX_PRICE', date: day, mode: 'partial' },
    { source: 'TWSE_INSTITUTIONAL', date: day, mode: 'pending' }, { source: 'TPEX_INSTITUTIONAL', date: day, mode: 'wrong_date' },
    { source: 'TWSE_MARGIN', date: day, mode: 'error' }, { source: 'TPEX_MARGIN', date: day, mode: 'pending' },
    { source: 'TWSE_VALUATION', date: day, mode: 'wrong_date' }, { source: 'TPEX_VALUATION', date: day, mode: 'error' },
    { source: 'TWSE_REVENUE', mode: 'error' }, { source: 'TPEX_REVENUE', mode: 'error' }, { source: 'MACRO', mode: 'error' },
  ];
  let failed!: Run;
  // 每次只修好系統回報的那一個，所以每個來源都會輪到當「失敗的來源」
  while (faults.length) {
    await setFaults(faults);
    failed = await run();
    const label = `故障 ${faults.map((f) => `${f.source}:${f.mode}`).join(' ')} → ${JSON.stringify(failed)}`;
    const fault = faults.find((f) => f.source === failed.failedSource);
    expect(fault, label).toBeTruthy();
    if (fault!.mode === 'error') expect(failed.status, label).toBe('FAILED');
    else if (fault!.mode === 'pending') expect(failed.status, label).toBe('WAITING_SOURCE');
    else expect(['FAILED', 'WAITING_SOURCE'], label).toContain(failed.status);
    await checkUnchanged();
    faults = faults.filter((f) => f !== fault);
  }
  await open(page, '2026-12-16T22:07', 'desktop');
  await checkSignalsPage(page, latest);
  await expect(page.locator('.screener-notice')).toContainText(
    failed.status === 'FAILED' ? '最近一次更新失敗，顯示 2026-12-14 的結果' : '資料更新中');
  await checkWarning(page); // 005 A7：更新失敗時也要有警示
  await page.screenshot({ path: test.info().outputPath('a8-source-failed.png'), fullPage: true });
});

test('A5 推播失敗可以重試，但只會送達一次', async () => {
  test.setTimeout(600_000);
  const count = (await pushes(disclaimer)).length;
  setTime('2026-12-17T08:59'); // 開盤前還可以發布 12/16 的清單
  await setFaults([{ source: 'TELEGRAM', mode: 'error' }]);
  expect(await run()).toMatchObject({ dataDate: '2026-12-16', status: 'COMPLETED', notification: 'FAILED' });
  published.push('2026-12-16');
  latest = await checkSignals('2026-12-16');
  await checkScoring('2026-12-16', latest, ['1101']);
  const expected = await checkState('2026-12-16');
  await setFaults([]);
  expect(await run()).toMatchObject({ dataDate: '2026-12-16', status: 'COMPLETED', notification: 'SENT' });
  await run();
  await checkUnchanged();
  const delivered = (await pushes(disclaimer)).slice(count).filter((m) => m.delivered);
  expect(delivered).toHaveLength(1);
  checkPush(delivered[0].text, latest, expected.filter((p) => p.dataDate === '2026-12-14'));
});

test('開盤後不補做預測；Yahoo 失敗時結果先等待', async ({ page }) => {
  test.setTimeout(600_000);
  const count = (await pushes(disclaimer)).length;
  setTime('2026-12-18T09:05');
  await setFaults([{ source: 'YAHOO_MINUTE', mode: 'error' }]);
  expect(await run()).toMatchObject({ dataDate: '2026-12-17', status: 'EXPIRED' });
  await checkUnchanged();
  expect((await get('/api/screener/signals?date=2026-12-17')).status).toBe(404);
  expect((await get<{ dataDate: string }>('/api/scoring/2330?market=TW')).body.dataDate, '市場資料仍要補齊').toBe('2026-12-17');
  await checkState('2026-12-17', (p) => p.dataDate === '2026-12-16', false);
  expect(await pushes(disclaimer)).toHaveLength(count);
  await open(page, '2026-12-18T09:05', 'desktop');
  await expect(page.locator('.screener-notice')).toContainText('最近一次更新失敗，顯示 2026-12-16 的結果');
});

test('Yahoo 恢復後補上結果；推播逾時不重送', async ({ page }) => {
  test.setTimeout(600_000);
  const count = (await pushes(disclaimer)).length;
  setTime('2026-12-18T22:07');
  await setFaults([{ source: 'TELEGRAM', mode: 'timeout' }]);
  const done = await run();
  expect(done).toMatchObject({ dataDate: '2026-12-18', status: 'COMPLETED' });
  expect(done.notification).not.toBe('SENT');
  published.push('2026-12-18');
  latest = await checkSignals('2026-12-18');
  const expected = await checkState('2026-12-18', (p) => p.code === '3105');
  await setFaults([]);
  await run();
  const sent = (await pushes(disclaimer)).slice(count);
  expect(sent, '不確定有沒有送達時不能重送').toHaveLength(1);
  // 12/17 沒有清單，所以「前一日結果」是前一份清單 12/16 的結果
  checkPush(sent[0].text, latest, expected.filter((p) => p.dataDate === '2026-12-16'));

  await open(page, '2026-12-22T12:00', 'desktop');
  await expect(page.locator('.screener-notice')).toHaveCount(0);
  await open(page, '2026-12-23T12:00', 'desktop'); // 早超過 4 天
  await expect(page.locator('.screener-notice')).toContainText('資料可能已過期');
});

test('缺分鐘資料：第 4 個交易日仍等待，第 5 個定案', async ({ page }) => {
  test.setTimeout(900_000);
  // 結果日是 12/17，之後的第 4、第 5 個交易日是 12/23、12/24
  setTime('2026-12-23T22:07');
  expect(await run()).toMatchObject({ dataDate: '2026-12-23', status: 'COMPLETED', notification: 'SENT' });
  published.push('2026-12-23');
  latest = await checkSignals('2026-12-23'); // 兩個方向都是 0 檔
  let expected = await checkState('2026-12-23', (p) => p.code === '3105');
  checkPush(lastOf(await pushes(disclaimer)).text, latest, expected.filter((p) => p.dataDate === '2026-12-18'));

  setTime('2026-12-24T22:07');
  expect(await run()).toMatchObject({ dataDate: '2026-12-24', status: 'COMPLETED' });
  published.push('2026-12-24');
  latest = await checkSignals('2026-12-24');
  expected = await checkState('2026-12-24');
  expect(expected.find((p) => p.code === '3105')!.undeterminedReason).toBe('MINUTE_DATA_MISSING');
  for (const size of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
    await open(page, '2026-12-24T22:07', size);
    await checkSignalsPage(page, latest);
    await checkPredictionsPage(page, '');
    await checkLayout(page);
    await page.screenshot({ path: test.info().outputPath(`a12-final-${size}.png`), fullPage: true });
  }
  expect((await messages()).every((m) => !m.text.includes('qa-fake-bot'))).toBe(true);
});
