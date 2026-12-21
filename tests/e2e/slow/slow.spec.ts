import { expect, test } from '@playwright/test';
import { auth, get, run, setTime, trigger, type Run } from '../screener/env.ts';
import type { SignalList } from '../screener/checks.ts';
import { checkList, checkTuning, post, runDaily, setAuto, start, tuneNow, waitTuning, type TuningRun } from '../strategy/checks.ts';
import { at, FRIDAY, SETTINGS } from '../strategy/fixtures.ts';
import { V1 } from '../strategy/oracle.ts';
import { entries, setRules, useSlowSources, wait, type Rule } from './env.ts';

// 背景工作的期限是連線 30 秒、整個請求 90 秒；網頁按鈕維持 8 秒、15 秒。
const SATURDAY = '2026-12-12T14:17';
const slash = (day: string) => day.replaceAll('-', '/'), plain = (day: string) => day.replaceAll('-', '');
const twse = (day: string, api: string) => `/twse/.*${api}.*date=${plain(day)}`;
const tpex = (day: string, api: string) => `/tpex/.*${api}.*date=(${slash(day)}|${encodeURIComponent(slash(day))})`;
const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const run1 = async (id: number) => (await get<Run>(`/api/screener/runs/${id}`, auth)).body;

test.setTimeout(2_400_000);

test('很慢但會回應：清單和不延遲時相同；網頁更新不會跟著變慢', async () => {
  const b = start('base');
  await runDaily(FRIDAY);
  const normal = await checkList(b.oracle, FRIDAY, V1, 'v1');

  start('base'); // 全新的資料庫，同一天、同樣的資料
  await useSlowSources();
  const rules: Rule[] = [
    { match: twse(FRIDAY, 'MI_INDEX'), mode: 'delay', seconds: 20 }, { match: tpex(FRIDAY, 'dailyQuotes'), mode: 'delay', seconds: 60 },
    { match: twse(FRIDAY, 'T86'), mode: 'drip', seconds: 45 }, { match: tpex(FRIDAY, 'insti'), mode: 'drip', seconds: 60 },
    { match: tpex(at(FRIDAY, -3), 'dailyQuotes'), mode: 'delay', seconds: 30 },
  ];
  await setRules(rules);
  const started = await trigger();
  await expect.poll(async () => (await entries()).some((e) => new RegExp(rules[1].match).test(e.path)), { timeout: 60_000 }).toBe(true);
  await wait(3_000); // 背景工作正在等 60 秒的回應
  for (const url of ['/api/price/run', '/api/chip/run', '/api/fundamental/run']) {
    const t = Date.now();
    expect((await get(url)).status).toBe(200);
    note('背景請求進行中', `${url} ${((Date.now() - t) / 1000).toFixed(1)} 秒`);
    expect(Date.now() - t, url).toBeLessThan(10_000);
  }
  expect((await entries()).filter((e) => new RegExp(rules[1].match).test(e.path)), '當時還在等').toMatchObject([{ end: null }]);
  expect(await run(900_000)).toMatchObject({ id: started.id, status: 'COMPLETED', dataDate: FRIDAY });
  const slow = await checkList(b.oracle, FRIDAY, V1, 'v1');
  expect({ ...slow, completedAt: null }).toEqual({ ...normal, completedAt: null });
  const log = await entries();
  for (const r of rules) {
    const hit = log.filter((e) => new RegExp(r.match).test(e.path));
    note('延遲', `${r.mode} ${r.seconds} 秒 → ${hit.map((e) => `${e.end} ${e.seconds}`)}`);
    expect(hit, `${r.match} 一次就成功，沒有重試`).toMatchObject([{ end: 'sent' }]);
    expect(hit[0].seconds!).toBeGreaterThanOrEqual(r.seconds! - 1);
  }

  // 沒有背景工作時，網頁自己抓很慢的來源：15 秒就放棄
  const monday = at(FRIDAY, 1);
  setTime(`${monday}T22:07`);
  await setRules([{ match: `(${twse(monday, 'MI_INDEX')})|(${tpex(monday, 'dailyQuotes')})`, mode: 'delay', seconds: 60 }]);
  const t = Date.now();
  expect((await get('/api/price/run')).status).toBeLessThan(600);
  const took = (Date.now() - t) / 1000;
  await wait(1_000);
  const web = (await entries()).filter((e) => e.mode);
  note('網頁自己抓', `共 ${took.toFixed(1)} 秒；每個請求 ${web.map((e) => `${e.end} ${e.seconds}`)}`);
  expect(web.length).toBeGreaterThan(0);
  for (const e of web) {
    expect(e.end).toBe('client_closed');
    expect(e.seconds!).toBeGreaterThan(13);
    expect(e.seconds!).toBeLessThan(18);
  }
});

test('完全不回應：90 秒停止、記為失敗，再觸發從已存的進度繼續', async () => {
  const b = start('base');
  await useSlowSources();
  const old = at(FRIDAY, -60); // 補歷史補到一半
  const stuck = tpex(old, 'dailyQuotes');
  await setRules([{ match: stuck, mode: 'hang' }]);
  const t = Date.now();
  const failed = await run(600_000);
  const took = (Date.now() - t) / 1000;
  expect(failed).toMatchObject({ status: 'FAILED', failedSource: 'TPEX_PRICE' });
  await wait(1_000);
  const first = await entries();
  const hung = first.filter((e) => e.mode);
  note('不回應', `${hung.map((e) => `${e.end} ${e.seconds}`)}；整個工作 ${took.toFixed(0)} 秒`);
  expect(hung, '第一次加兩次重試').toHaveLength(3);
  for (const e of hung) {
    expect(e.end).toBe('client_closed');
    expect(e.seconds!).toBeGreaterThan(85);
    expect(e.seconds!).toBeLessThan(95);
  }
  const { status, body } = await get<SignalList | null>('/api/screener/signals').catch(() => ({ status: 204, body: null }));
  note('失敗時的清單', `HTTP ${status} dataDate=${body?.dataDate ?? '無'}`);
  expect(body?.dataDate ?? null, '失敗不能發布').toBeNull();

  // 一直慢慢送、但整體超過 90 秒：也要停
  await setRules([{ match: stuck, mode: 'drip', seconds: 200 }]);
  const second = await run(600_000);
  expect(second).toMatchObject({ status: 'FAILED', failedSource: 'TPEX_PRICE' });
  expect(second.id).not.toBe(failed.id);
  await wait(3_000);
  const dripped = await entries();
  note('一直慢慢送', `${dripped.filter((e) => e.mode).map((e) => `${e.end} ${e.seconds}`)}`);
  for (const e of dripped.filter((x) => x.mode)) {
    expect(e.end).toBe('client_closed');
    expect(e.seconds!).toBeLessThan(96);
  }

  const dated = (list: typeof first) => list.filter((e) => /MI_INDEX|dailyQuotes|T86|insti/.test(e.path) && e.end === 'sent').map((e) => e.path);
  const done = new Set(dated(first));
  expect(done.size, '第一次已經補了幾十天').toBeGreaterThan(60);
  expect(dated(dripped).filter((p) => done.has(p) && !p.includes(plain(FRIDAY)) && !p.includes(slash(FRIDAY)) && !p.includes(encodeURIComponent(slash(FRIDAY)))),
    '第二次不重抓已存的日子').toEqual([]);
  await setRules([]);
  expect(await run(600_000)).toMatchObject({ status: 'COMPLETED', dataDate: FRIDAY });
  const last = dated(await entries());
  note('請求數', `第一次成功 ${done.size}、恢復後 ${last.length}，重複 ${last.filter((p) => done.has(p)).length}`);
  await checkList(b.oracle, FRIDAY, V1, 'v1');
});

test('調整卡在不回應的來源時，每日選股照樣完成', async () => {
  const thursday = at(FRIDAY, -1);
  // 等待重試時才會檢查要不要讓給每日選股。QA 預設等 0 秒，會檢查不到，所以用和正式環境相同的前兩個間隔
  process.env.QA_RETRY_DELAYS = '10s,20s';
  const b = start('base', SETTINGS, `${thursday}T22:07`);
  expect((await setAuto(false)).status).toBe(200);
  await runDaily(thursday);
  await useSlowSources();
  setTime(SATURDAY);
  await setRules([{ match: twse(at(FRIDAY, -190), 'MI_INDEX'), mode: 'hang' }]);
  const tuning = await post<TuningRun>('/api/strategy/tuning-runs', undefined, auth);
  expect(tuning.status).toBe(202);
  await expect.poll(async () => (await entries()).some((e) => e.mode), { timeout: 60_000 }).toBe(true);
  const t = Date.now();
  const daily = await trigger();
  expect(Date.now() - t, '觸發立即回應').toBeLessThan(5_000);
  expect(await run(300_000)).toMatchObject({ id: daily.id, status: 'COMPLETED', dataDate: FRIDAY });
  note('每日選股', `觸發後 ${((Date.now() - t) / 1000).toFixed(0)} 秒完成`);
  expect(Date.now() - t, '最多等一個請求的期限').toBeLessThan(130_000);
  expect(await waitTuning(tuning.body.id, 120_000)).toMatchObject({ status: 'INTERRUPTED' });
  await checkList(b.oracle, FRIDAY, V1, 'v1');
  await setRules([]);
  checkTuning(await tuneNow(), b.oracle.tune(FRIDAY, SETTINGS, V1), SETTINGS, 'KEPT_AUTO_UPDATE_OFF');
  expect(await run1(daily.id)).toMatchObject({ status: 'COMPLETED' });
});
test.afterEach(() => { delete process.env.QA_RETRY_DELAYS; });
