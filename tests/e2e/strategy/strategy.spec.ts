import { expect, test } from '@playwright/test';
import { checkLayout, open, VIEWPORTS } from '../screener/checks.ts';
import { auth, BASE, get, requestCounts, run, setFaults, setTime, trigger, type Run } from '../screener/env.ts';
import { ADMIN, admin, allTrades, checkAdoptMessage, checkList, checkStrategyPage, checkTrades, checkTuning, noSecrets, openStrategy,
  overview, post, runDaily, sameParams, setActive, setAuto, start, strategyMessages, tuneNow, waitTuning, type TuningRun } from './checks.ts';
import { at, build, FRIDAY, SETTINGS, write, type Built, type Variant } from './fixtures.ts';
import { liveHits, paramKey, V1, type Settings } from './oracle.ts';

// 需求 004 的 A2～A6（固定資料）。A1 的回歸用 003 的 screener.spec.ts，不修改。
// 每一組各自重建環境，一組失敗不影響其他組；同一組內依序執行。
const SATURDAY = '2026-12-12T14:17';
const night = (n: number) => `${at(FRIDAY, n)}T22:07`;
type Expected = ReturnType<Built['oracle']['tune']>;

/** 12/11 的清單發布後，在週六執行每週調整。 */
async function firstTuning(): Promise<TuningRun> {
  await runDaily(FRIDAY);
  setTime(SATURDAY);
  return tuneNow();
}
async function checkAllTrades(b: Built, r: TuningRun, e: Expected, costPct: number) {
  checkTrades(await allTrades(r.id, '&subject=CURRENT'), b.oracle.trades(e.days.all, e.current.params, costPct), '目前版本');
  checkTrades(await allTrades(r.id, '&subject=CANDIDATE'), b.oracle.trades(e.days.all, e.candidate!.params, costPct), '候選');
}

test.describe('換上新版本、手動退回、管理憑證、畫面', () => {
  test.describe.configure({ mode: 'serial' });
  test.setTimeout(1_200_000);
  let b: Built, expected: Expected, settings: Settings, tuned: TuningRun;

  test('還沒有回測時的內容；平日晚上不能調整', async ({ page }) => {
    const probe = build('base');
    // 最低筆數設成剛好等於候選的筆數，驗「至少」而不是「大於」
    const trades = probe.oracle.tune(FRIDAY, SETTINGS, V1).candidate!.validation!.trades;
    settings = { ...SETTINGS, minValidationTrades: trades };
    b = start('base', settings);
    expected = b.oracle.tune(FRIDAY, settings, V1);
    const o = await overview();
    expect(o).toMatchObject({ activeVersion: 'v1', autoUpdateEnabled: true });
    expect(o.versions).toHaveLength(1);
    expect(o.versions[0]).toMatchObject({ version: 'v1', basedOn: null, params: V1, backtest: null });
    expect(o.versions[0].activations.map((a) => [a.source, a.deactivatedAt])).toEqual([['INITIAL', null]]);
    expect((await get('/api/strategy/tuning-runs')).body).toEqual([]);
    await open(page, night(0), 'mobile');
    await openStrategy(page);
    await checkStrategyPage(page);

    // D14：平日 21:30 到隔天 09:00 讓給每日選股
    expect(await post('/api/strategy/tuning-runs', undefined, auth)).toMatchObject({ status: 409, body: { code: 'SCREENER_PRIORITY' } });
    await runDaily(FRIDAY);
    await checkList(b.oracle, FRIDAY, V1, 'v1');
  });

  test('D2、D6、D11 回測數字與逐筆明細；四個條件都符合就換上 v2', async () => {
    setTime(SATURDAY);
    for (const headers of [{}, { Authorization: 'Bearer wrong' }, admin] as Record<string, string>[]) {
      expect(await post('/api/strategy/tuning-runs', undefined, headers)).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });
      expect((await get('/api/strategy/tuning-runs/1', headers)).status).toBe(401);
      expect((await get('/api/strategy/tuning-runs/1/trades', headers)).status).toBe(401);
    }
    expect((await get('/api/strategy/tuning-runs')).body, '被拒絕的觸發不能留下紀錄').toEqual([]);
    tuned = await tuneNow();
    checkTuning(tuned, expected, settings, 'ADOPTED');
    expect(tuned.adoptedVersion).toBe('v2');
    await checkAllTrades(b, tuned, expected, settings.costPct);
    const day = expected.days.validation[2];
    checkTrades(await allTrades(tuned.id, `&subject=CURRENT&dataDate=${day}`), b.oracle.trades([day], V1, settings.costPct), '單日查詢');
    expect(await get('/api/strategy/tuning-runs/999999', auth)).toMatchObject({ status: 404, body: { code: 'RUN_NOT_FOUND' } });

    const o = await overview();
    expect(o.activeVersion).toBe('v2');
    expect(o.versions.map((v) => v.version)).toEqual(['v2', 'v1']);
    const [v2, v1] = o.versions;
    expect(v2.basedOn).toBe('v1');
    expect(sameParams(v2.params, b.target)).toBe(true);
    expect(Object.keys(V1).filter((k) => v2.params[k as keyof typeof V1] !== V1[k as keyof typeof V1]), '只改一個參數').toHaveLength(1);
    expect(v2.activations.map((a) => [a.source, a.previousVersion, a.deactivatedAt])).toEqual([['AUTO_ADOPT', 'v1', null]]);
    expect(v1.activations[0].deactivatedAt).not.toBeNull();
    expect(v2.backtest).toMatchObject({ runId: tuned.id, dataDate: FRIDAY, full: tuned.candidate!.full, validation: tuned.candidate!.validation });
    expect(v1.backtest).toMatchObject({ runId: tuned.id, full: tuned.current!.full, validation: tuned.current!.validation });
  });

  test('D12 一則通知，重複觸發不重跑也不重送', async () => {
    await expect.poll(async () => (await strategyMessages()).length, { timeout: 60_000 }).toBe(1);
    checkAdoptMessage((await strategyMessages())[0].text, expected, (await overview()).disclaimer);
    setTime('2026-12-13T14:17'); // 週日的備援觸發
    for (let i = 0; i < 2; i++) {
      const again = await post<TuningRun>('/api/strategy/tuning-runs', undefined, auth);
      expect([again.status, again.body.id], '同一個資料日已完成').toEqual([200, tuned.id]);
    }
    await new Promise((r) => setTimeout(r, 5_000));
    expect(await strategyMessages()).toHaveLength(1);
    expect((await get<TuningRun[]>('/api/strategy/tuning-runs')).body.map((r) => r.id), '沒有新的執行紀錄').toEqual([tuned.id]);
    expect((await overview()).activeVersion).toBe('v2');
    await checkList(b.oracle, FRIDAY, V1, 'v1'); // 已發布的清單不變
    await noSecrets();
  });

  test('D12 沒有正確的管理憑證不能改設定', async () => {
    const before = await overview();
    for (const headers of [{}, { Authorization: 'Bearer wrong' }, { Authorization: 'Bearer ' }, { Authorization: ADMIN }, { Authorization: `Basic ${ADMIN}` }, auth]) {
      for (const result of [await setActive('v1', headers as Record<string, string>), await setAuto(false, headers as Record<string, string>)]) {
        expect(result, JSON.stringify(Object.keys(headers))).toMatchObject({ status: 401, body: { code: 'UNAUTHORIZED' } });
      }
    }
    expect((await post('/api/screener/runs', undefined, admin)).status, '管理憑證不能觸發選股').toBe(401);
    expect(await setActive('v99')).toMatchObject({ status: 404, body: { code: 'VERSION_NOT_FOUND' } });
    // 設成目前的值：200，不新增紀錄
    expect((await setActive('v2')).status).toBe(200);
    expect((await setAuto(true)).status).toBe(200);
    expect(await overview()).toEqual(before);
  });

  test('D12 下一份清單用 v2；在網頁退回 v1、關閉自動更換', async ({ page }) => {
    setTime(night(1));
    await runDaily(at(FRIDAY, 1));
    await checkList(b.oracle, at(FRIDAY, 1), b.target, 'v2');
    await checkList(b.oracle, FRIDAY, V1, 'v1');
    // 個股評分不受策略版本影響
    const code = b.oracle.select(at(FRIDAY, 1), 'LONG', b.target, true)[0].code;
    const scoring = await get<{ horizons: { horizon: string; score: number }[] }>(`/api/scoring/${code}?market=TW`);
    expect(scoring.body.horizons.find((h) => h.horizon === 'SHORT')!.score).toBe(b.oracle.score(code, at(FRIDAY, 1)).short);
    const o = await overview();
    for (const v of o.versions) {
      const { body } = await get<{ summary: object }>(`/api/screener/performance?strategyVersion=${v.version}`);
      expect(v.live).toEqual(body.summary);
    }

    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    for (const size of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
      const panel = await open(page, night(1), size);
      await expect(panel).toContainText('依策略 v2 計算，可能和個股評分不同');
      await openStrategy(page);
      await checkStrategyPage(page);
      await checkLayout(page);
      await page.screenshot({ path: test.info().outputPath(`a6-strategy-${size}.png`), fullPage: true });
    }

    // 手機寬度操作：先取消，再用錯的憑證，最後用正確的
    const dialog = page.getByRole('dialog');
    const rollback = page.getByRole('article', { name: '策略版本 v1' }).getByRole('button', { name: '退回此版本' });
    await rollback.click();
    await expect(dialog).toContainText('將從 v2 換到 v1');
    await dialog.getByRole('button', { name: '取消' }).click();
    await rollback.click();
    await dialog.getByLabel('管理憑證').fill('wrong');
    await dialog.getByRole('button', { name: '確認退回' }).click();
    await expect(dialog).toContainText('管理憑證不正確');
    await expect(dialog.getByLabel('管理憑證')).toHaveValue('');
    await page.screenshot({ path: test.info().outputPath('a4-wrong-token-mobile.png') });
    expect((await overview()).activeVersion).toBe('v2');
    await dialog.getByLabel('管理憑證').fill(ADMIN);
    await dialog.getByRole('button', { name: '確認退回' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('region', { name: '目前版本' })).toContainText('手動選擇');
    expect((await overview()).activeVersion).toBe('v1');
    await page.getByRole('button', { name: '關閉自動更換' }).click();
    await expect(dialog).toContainText('自動退回也會停用');
    await dialog.getByRole('button', { name: '確認關閉' }).click(); // 憑證沿用，不用重新輸入
    await expect(page.locator('.screener-panel')).toContainText('自動更換：關閉');
    expect((await overview()).autoUpdateEnabled).toBe(false);
    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie, location.href]));
    expect(stored, '憑證不能留在瀏覽器').not.toContain(ADMIN);
    await page.reload();
    await openStrategy(page);
    await checkStrategyPage(page);
    await page.getByRole('button', { name: '開啟自動更換' }).click();
    await expect(dialog.getByLabel('管理憑證'), '重新整理後要重新輸入').toHaveValue('');
    expect(errors).toEqual([]);

    expect(await strategyMessages(), '手動操作不推播').toHaveLength(1);
    setTime(night(2));
    await runDaily(at(FRIDAY, 2));
    await checkList(b.oracle, at(FRIDAY, 2), V1, 'v1');
    await checkList(b.oracle, at(FRIDAY, 1), b.target, 'v2');
  });
});

test.describe('關閉自動更換、成本、之後的資料', () => {
  test.setTimeout(1_800_000);
  test('D3、D4、D5、D12', async () => {
    const settings = { ...SETTINGS, costPct: 0 };
    const b = start('base', settings);
    const e = b.oracle.tune(FRIDAY, settings, V1);
    expect(e.pass).toBe(true);
    expect((await setAuto(false)).status).toBe(200);
    const first = await firstTuning();
    checkTuning(first, e, settings, 'KEPT_AUTO_UPDATE_OFF');
    expect(first.adoptedVersion).toBeNull();
    await checkAllTrades(b, first, e, 0);
    const before = await allTrades(first.id, '&subject=CURRENT');
    expect(await overview()).toMatchObject({ activeVersion: 'v1', autoUpdateEnabled: false, versions: [{ version: 'v1' }] });
    expect(await strategyMessages()).toHaveLength(0);

    // 加入 12/14～12/18 的極端股價與法人，一週後重跑
    const x = build('extreme');
    write(x.rows);
    await new Promise((r) => setTimeout(r, 3_000));
    const week = at(FRIDAY, 5);
    setTime(`${week}T22:07`);
    await runDaily(week);
    setTime('2026-12-19T14:17');
    const next = x.oracle.tune(week, settings, V1);
    const second = await tuneNow();
    checkTuning(second, next, settings, next.pass ? 'KEPT_AUTO_UPDATE_OFF' : next.checks.length ? 'KEPT_CHECK_FAILED' : 'KEPT_NO_BETTER_CANDIDATE', week);
    const after = await allTrades(second.id, '&subject=CURRENT');
    const overlap = e.days.all.filter((d) => next.days.all.includes(d));
    expect(overlap).toHaveLength(15);
    const same = (list: typeof after) => list.filter((t) => overlap.includes(t.dataDate));
    expect(same(after), '重疊的日子：名單、分數、目標、停損、結果都不能變').toEqual(same(before));
    checkTrades(after, x.oracle.trades(next.days.all, V1, 0), '第二次');
    expect((await get(`/api/strategy/tuning-runs/${first.id}/trades`, auth)).status, '只保留最近一次的明細').toBe(404);
  });
});

test.describe('D7～D10 四個條件各自不符合就不換', () => {
  test.setTimeout(1_200_000);
  for (const [variant, code] of [['net', 'NET_RETURN'], ['control', 'BEATS_CONTROL'], ['drawdown', 'DRAWDOWN'], ['base', 'MIN_TRADES']] as [Variant, string][]) {
    test(code, async ({ page }) => {
      const probe = build(variant).oracle.tune(FRIDAY, SETTINGS, V1);
      const settings = code === 'MIN_TRADES' ? { ...SETTINGS, minValidationTrades: probe.candidate!.validation!.trades + 1 } : SETTINGS;
      const b = start(variant, settings);
      const e = b.oracle.tune(FRIDAY, settings, V1);
      expect(e.checks.filter((c) => !c.passed).map((c) => c.code)).toEqual([code]);
      const r = await firstTuning();
      checkTuning(r, e, settings, 'KEPT_CHECK_FAILED');
      expect(r.adoptedVersion).toBeNull();
      const o = await overview();
      expect([o.activeVersion, o.versions.length]).toEqual(['v1', 1]);
      expect(await strategyMessages()).toHaveLength(0);
      if (code !== 'DRAWDOWN') return;
      await open(page, SATURDAY, 'mobile');
      await openStrategy(page);
      await checkStrategyPage(page);
      await checkLayout(page);
    });
  }
});

test.describe('D13 自動退回', () => {
  test.setTimeout(2_400_000);

  async function adopted(variant: Variant) {
    const b = start(variant);
    const r = await firstTuning();
    expect([r.decision, r.adoptedVersion]).toEqual(['ADOPTED', 'v2']);
    await expect.poll(async () => (await strategyMessages()).length, { timeout: 60_000 }).toBe(1);
    return b;
  }
  const days = (n: number) => Array.from({ length: n }, (_, i) => at(FRIDAY, i + 1));
  async function daily(b: Built, n: number, version: 'v1' | 'v2') {
    setTime(night(n));
    await runDaily(at(FRIDAY, n));
    await checkList(b.oracle, at(FRIDAY, n), version === 'v1' ? V1 : b.target, version);
    expect((await overview()).activeVersion).toBe(version);
  }
  /** performance 的數字要和推算的「這次啟用後」相同，確認真的是 49 或 50 筆。 */
  async function checkLive(b: Built, n: number) {
    const want = liveHits(b.oracle, days(n), b.target);
    const { body } = await get<{ summary: { dailyHitSample: number; dailyHitRate: number; controlHitRate: number } }>('/api/screener/performance?strategyVersion=v2');
    expect(body.summary.dailyHitSample).toBe(want.sample);
    expect(Math.abs(body.summary.dailyHitRate - want.hitRate)).toBeLessThan(0.0051);
    expect(Math.abs(body.summary.controlHitRate - want.controlRate)).toBeLessThan(0.0051);
    return want;
  }

  test('滿 50 筆且低於對照組：當天清單就退回 v1，通知一次，下次調整不再選同一組', async () => {
    const b = await adopted('live50');
    for (let n = 1; n <= 5; n++) await daily(b, n, 'v2');
    await daily(b, 6, 'v1');
    const want = await checkLive(b, 5);
    expect(want.sample).toBe(50);
    const o = await overview();
    expect(o.versions.find((v) => v.version === 'v1')!.activations[0]).toMatchObject({ source: 'AUTO_ROLLBACK', previousVersion: 'v2', deactivatedAt: null });
    await expect.poll(async () => (await strategyMessages()).length, { timeout: 60_000 }).toBe(2);
    const text = (await strategyMessages())[1].text;
    expect(text).toContain('50');
    for (const x of [want.hitRate, want.controlRate]) expect([x.toFixed(2), x.toFixed(1)].some((s) => text.includes(s)), text).toBe(true);
    await run();
    expect(await strategyMessages()).toHaveLength(2);

    setTime(`${at(FRIDAY, 10)}T22:07`); // 12/25（五）
    await runDaily(at(FRIDAY, 10));
    setTime('2026-12-26T14:17');
    const r = await tuneNow();
    const e = b.oracle.tune(at(FRIDAY, 10), SETTINGS, V1, [V1, b.target]);
    checkTuning(r, e, SETTINGS, e.pass ? 'ADOPTED' : e.checks.length ? 'KEPT_CHECK_FAILED' : 'KEPT_NO_BETTER_CANDIDATE', at(FRIDAY, 10));
    expect(paramKey(r.candidate!.params)).not.toBe(paramKey(b.target));
  });

  test('49 筆不退回；自動更換關閉時也不退回，重新開啟後才退回', async () => {
    const b = await adopted('live49');
    for (let n = 1; n <= 6; n++) await daily(b, n, 'v2');
    expect((await checkLive(b, 5)).sample).toBe(49);
    expect((await setAuto(false)).status).toBe(200);
    await daily(b, 7, 'v2');
    expect((await checkLive(b, 6)).sample).toBeGreaterThanOrEqual(50);
    expect((await setAuto(true)).status).toBe(200);
    await daily(b, 8, 'v1');
  });

  test('高於對照組不退回', async () => {
    const b = await adopted('good');
    for (let n = 1; n <= 6; n++) await daily(b, n, 'v2');
    expect((await checkLive(b, 5)).sample).toBe(50);
    expect(await strategyMessages()).toHaveLength(1);
  });

  test('手動選的 v2 不退回', async () => {
    const b = await adopted('live50');
    expect((await setActive('v1')).status).toBe(200);
    const back = await setActive('v2');
    expect(back.body.versions[0].activations[0]).toMatchObject({ source: 'MANUAL', previousVersion: 'v1', deactivatedAt: null });
    for (let n = 1; n <= 6; n++) await daily(b, n, 'v2');
    expect((await checkLive(b, 5)).sample).toBe(50);
    expect(await strategyMessages()).toHaveLength(1);
  });
});

test.describe('D14、D15 不影響每日選股；中斷與等待重試', () => {
  test.setTimeout(1_800_000);

  test('調整途中觸發每日選股；中斷後同時觸發只有一個新工作', async () => {
    const thursday = at(FRIDAY, -1);
    const b = start('base', SETTINGS, `${thursday}T22:07`);
    expect((await setAuto(false)).status).toBe(200); // 版本固定是 v1，最後的數字才好核對
    await runDaily(thursday);
    setTime(SATURDAY); // 週五的清單還沒做

    // 只有回測才需要的舊資料沒有回應 → 調整停在補歷史。
    // 每日選股則停在景氣資料：調整不用這個來源，兩邊不會互相等待
    const old = at(FRIDAY, -190);
    await setFaults([{ source: 'TWSE_PRICE', date: old, mode: 'timeout' }, { source: 'MACRO', mode: 'timeout' }]);
    const tuning = await post<TuningRun>('/api/strategy/tuning-runs', undefined, auth);
    expect([tuning.status, tuning.body.status]).toEqual([202, 'RUNNING']);
    await new Promise((r) => setTimeout(r, 3_000));
    const asked = Date.now();
    const daily = await trigger();
    expect(daily).toMatchObject({ status: 'RUNNING', dataDate: FRIDAY });
    expect(Date.now() - asked, '每日選股的觸發不能等調整結束').toBeLessThan(5_000);
    expect(await post('/api/strategy/tuning-runs', undefined, auth), '每日選股執行中').toMatchObject({ status: 409, body: { code: 'SCREENER_PRIORITY' } });
    await setFaults([{ source: 'MACRO', mode: 'timeout' }]);
    expect(await waitTuning(tuning.body.id, 90_000)).toMatchObject({ status: 'INTERRUPTED', decision: null });
    await setFaults([]);
    expect(await run()).toMatchObject({ id: daily.id, dataDate: FRIDAY, status: 'COMPLETED' });
    await checkList(b.oracle, FRIDAY, V1, 'v1');

    // D15 調整工作：服務中途停掉，40 分鐘後同時觸發兩次
    await setFaults([{ source: 'TWSE_PRICE', date: old, mode: 'timeout' }]);
    const broken = await post<TuningRun>('/api/strategy/tuning-runs', undefined, auth);
    expect(broken.status, '中斷後可以再觸發').toBe(202);
    expect(broken.body.id).not.toBe(tuning.body.id);
    setTime('2026-12-12T14:57');
    const pair = await Promise.all([1, 2].map(() => post<TuningRun>('/api/strategy/tuning-runs', undefined, auth)));
    expect(pair.map((p) => p.status)).toEqual([202, 202]);
    expect(pair[0].body.id).toBe(pair[1].body.id);
    expect(pair[0].body.id, '不能拿到中斷的舊編號').not.toBe(broken.body.id);
    await setFaults([]);
    const done = await waitTuning(pair[0].body.id);
    checkTuning(done, b.oracle.tune(FRIDAY, SETTINGS, V1), SETTINGS, 'KEPT_AUTO_UPDATE_OFF');
    const { body: history } = await get<TuningRun[]>('/api/strategy/tuning-runs');
    expect(history.map((r) => r.status)).toEqual(['COMPLETED', 'INTERRUPTED', 'INTERRUPTED']);

    // D15 每日選股：同樣的情況
    setTime(night(1));
    await setFaults([{ source: 'TPEX_PRICE', date: at(FRIDAY, 1), mode: 'timeout' }]);
    const stopped = await trigger();
    expect(stopped.status).toBe('RUNNING');
    setTime(`${at(FRIDAY, 1)}T22:47`);
    const two = await Promise.all([trigger(), trigger()]);
    expect(two[0].id).toBe(two[1].id);
    expect(two[0].id, '不能拿到中斷的舊編號').not.toBe(stopped.id);
    await setFaults([]);
    expect(await run()).toMatchObject({ id: two[0].id, status: 'COMPLETED' });
    await checkList(b.oracle, at(FRIDAY, 1), V1, 'v1');
  });

  test('等待重試時，網頁的更新 10 秒內回應', async () => {
    process.env.QA_RETRY_DELAYS = '60s,60s';
    try {
      const b = start('base');
      await runDaily(FRIDAY);
      const day = at(FRIDAY, 1);
      setTime(night(1));
      await setFaults([{ source: 'TWSE_PRICE', date: day, mode: 'error' }, { source: 'TWSE_INSTITUTIONAL', date: day, mode: 'error' }]);
      const started: Run = await trigger();
      const refresh = async (waiting: string) => {
        await new Promise((r) => setTimeout(r, 5_000)); // 已經失敗一次，正在等 60 秒
        for (const url of ['/api/price/run', '/api/chip/run', '/api/fundamental/run']) {
          const t = Date.now();
          const { status, body } = await get<unknown[]>(url);
          const seconds = (Date.now() - t) / 1000;
          test.info().annotations.push({ type: waiting, description: `${url} ${seconds.toFixed(1)} 秒` });
          expect(seconds, `等待 ${waiting} 時 ${url}`).toBeLessThan(10);
          expect(status).toBe(200);
          expect(Array.isArray(body)).toBe(true);
        }
        expect((await get<Run>(`/api/screener/runs/${started.id}`, auth)).body.status, '測試當下每日選股要還在等待').toBe('RUNNING');
      };
      await refresh('TWSE_PRICE');
      const asked = async () => (await requestCounts())['/twse/rwd/zh/fund/T86'] ?? 0;
      const before = await asked(); // 股價和法人是同一個步驟，所以看來源有沒有收到請求
      await setFaults([{ source: 'TWSE_INSTITUTIONAL', date: day, mode: 'error' }]);
      await expect.poll(asked, { timeout: 90_000 }).toBeGreaterThan(before);
      await refresh('TWSE_INSTITUTIONAL');
      await setFaults([]);
      expect(await run(600_000)).toMatchObject({ id: started.id, status: 'COMPLETED' });
      await checkList(b.oracle, day, V1, 'v1');
    } finally {
      delete process.env.QA_RETRY_DELAYS;
    }
  });
});

test('既有問題：前端在另一個網域時可以修改條件通知規則', async ({ page }) => {
  test.setTimeout(900_000);
  start('base');
  // 用 127.0.0.1 呼叫、來源是 localhost，對瀏覽器和後端來說就是不同網域（正式環境是 GitHub Pages 呼叫 Render）
  const api = BASE.replace('localhost', '127.0.0.1'), origin = BASE;
  const preflight = (method: string, from = origin) => fetch(`${api}/api/smart-order/rules/1`, { method: 'OPTIONS',
    headers: { Origin: from, 'Access-Control-Request-Method': method, 'Access-Control-Request-Headers': 'content-type' } });
  for (const method of ['PUT', 'DELETE', 'POST', 'GET']) {
    const res = await preflight(method);
    expect(res.status, `${method} 的預檢請求`).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(origin);
    expect(res.headers.get('access-control-allow-methods')).toContain(method);
  }
  expect((await preflight('PUT', 'https://example.com')).status, '沒有允許的網域仍要拒絕').toBe(403);
  // 004 新增的管理操作帶 Authorization
  const strategy = await fetch(`${api}/api/strategy/active`, { method: 'OPTIONS',
    headers: { Origin: origin, 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
  expect(strategy.status).toBe(200);

  await page.goto('/');
  const result = await page.evaluate(async (root) => {
    const call = async (method: string, url: string, body?: unknown) => {
      const res = await fetch(root + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: res.status === 200 || res.status === 201 ? await res.json().catch(() => null) : null };
    };
    const rule = { name: '跨網域測試', scope: 'STOCK', market: 'TW', code: '2330', active: false, eodConditions: [],
      intradayConditions: [{ indicatorKey: 'price', operator: 'GTE', value: '100' }], conditionLogic: 'AND', maxNotificationsPerDay: 1 };
    const catalog = await call('GET', '/api/smart-order/catalog');
    const key = catalog.body.find((x: { timing: string; scope: string; valueType: string }) => x.timing === 'INTRADAY' && x.scope === 'STOCK' && x.valueType === 'NUMBER').key;
    rule.intradayConditions[0].indicatorKey = key;
    const created = await call('POST', '/api/smart-order/rules', rule);
    const updated = await call('PUT', `/api/smart-order/rules/${created.body.id}`, { ...rule, name: '跨網域已修改' });
    const list = await call('GET', '/api/smart-order/rules');
    const removed = await call('DELETE', `/api/smart-order/rules/${created.body.id}`);
    return { updated: updated.status, names: list.body.map((r: { name: string }) => r.name), removed: removed.status };
  }, api);
  expect(result.updated).toBe(200);
  expect(result.names).toContain('跨網域已修改');
  expect(result.removed).toBeLessThan(300);
});
