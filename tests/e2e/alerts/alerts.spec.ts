import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { BASE, get, messages } from '../screener/env.ts';
import { alpaca, FRIDAY, fugle, mis, MONDAY, TW_OPEN, yahoo } from '../quotes/cases.ts';
import { appLog, clearRequests, jump, loadDaily, requests, restart, setBodies, setModes, sql, track, up, wait } from '../quotes/env.ts';

// 需求 006 的 A1～A3、A5～A7 和 PM 追加的項目（固定資料）。A4 是上線後抽查，A8 用 002、003、004、010 的既有測試。
// 所有案例共用一個環境，時間只往前走，依序執行；預期值依 spec.md、back.md 的文字規則，不引用後端的輸出。
// 不用 serial：一項失敗時後面照樣執行（workers 1、依檔案順序），方便一次看到所有結果
test.setTimeout(1_200_000);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '../quotes/fixtures');
const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const ALL_OK = { FUGLE: 'ok', TWSE_MIS: 'ok', YAHOO: 'ok', ALPACA: 'ok' } as const;

interface LastCheck { checkedAt: string; stage: 'EOD' | 'INTRADAY'; result: 'MET' | 'NOT_MET' | 'SKIPPED'; price: number | null; quoteTs: string | null; skipReason: string | null }
interface Rule { id: number; name: string; code: string | null; armedDate: string | null; armedToday?: boolean; lastCheck: LastCheck | null }
interface Log { ruleId: number; stage: string; notifyStatus: string; errorMessage: string | null; triggeredAt: string }
interface Catalog { key: string; label: string; timing: 'EOD' | 'INTRADAY'; scope: 'STOCK' | 'MARKET'; valueType: string }

const ids: Record<string, number> = {};
const rules = async () => new Map((await get<Rule[]>('/api/smart-order/rules')).body.map((r) => [r.name, r]));
// 一項失敗後 Playwright 會換新的 worker，模組變數會清空：從 API 依名稱查回，避免後面的項目連帶失敗
test.beforeAll(async () => {
  if (Object.keys(ids).length) return;
  try { for (const [name, r] of await rules()) ids[name] = r.id; } catch { /* 環境還沒起來（第一項會建立） */ }
});
const logs = async () => (await get<Log[]>('/api/smart-order/triggers')).body;
const sent = async (name: string) => (await messages()).filter((m) => m.text.startsWith(`[條件通知] ${name} 條件成立`)).map((m) => m.text);
const call = (method: string, url: string, body: unknown) =>
  fetch(`${BASE}${url}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function addRule(name: string, rule: { market?: 'TW' | 'US'; scope?: 'STOCK' | 'MARKET'; code?: string | null; eod?: object[]; intraday?: object[]; logic?: string; max?: number }) {
  const res = await call('POST', '/api/smart-order/rules', { name, scope: rule.scope ?? 'STOCK', market: rule.market ?? 'TW', code: rule.code ?? null, active: true,
    eodConditions: rule.eod ?? [], intradayConditions: rule.intraday ?? [], conditionLogic: rule.logic ?? 'AND', maxNotificationsPerDay: rule.max ?? 1 });
  expect(res.status, `新增規則 ${name}：${await res.clone().text()}`).toBe(200);
  ids[name] = ((await res.json()) as { id: number }).id;
}
const price = (op: string, value: string) => ({ indicatorKey: 'PRICE_LAST', operator: op, value });
const minutes = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 60_000;
/** 等到這條規則有一次比 after 晚的盤中檢查。 */
async function nextIntraday(name: string, after: string, timeout = 120_000) {
  let last: LastCheck | null = null;
  await expect.poll(async () => { last = (await rules()).get(name)?.lastCheck ?? null; return !!last && last.stage === 'INTRADAY' && Date.parse(last.checkedAt) > Date.parse(after); },
    { timeout, intervals: [2_000], message: `${name} 的盤中檢查` }).toBe(true);
  return last! as LastCheck;
}
const CODE = /\b(GTE|LTE|GT|LT|EQ)\b|[A-Z][A-Z0-9]*_[A-Z0-9_]+/;

// 台股盤中報價。時間是台北時間。
const tw = (time: string, day = MONDAY) => ({
  FUGLE: { 2330: fugle('2330', { price: 2195, time, day, ref: 2125 }), 1101: fugle('1101', { price: 30.5, time, day, ref: 30 }),
    1203: fugle('1203', { price: 41.35, time, day, ref: 38.85 }), 2317: fugle('2317', { price: 200.5, time, day, ref: 198 }) },
  TWSE_MIS: { 2330: mis('2330', { price: 2195, time, day, y: 2125 }), 6488: mis('6488', { price: 569, time, day, y: 529, ex: 'otc' }),
    1203: mis('1203', { price: 41.35, time, day, y: 38.85 }), 2317: mis('2317', { price: 200.5, time, day, y: 198 }) },
});

test('準備：環境、資料、規則', async () => {
  await up(`${FRIDAY}T15:30:00`, FRIDAY);
  // 籌碼資料讓盤後條件有值；010 的固定資料沒有融資
  writeFileSync(path.join(FIXTURES, 'margin.csv'), 'date,code,margin,margin_prev,short,short_prev\n2026-12-01..2026-12-31,2330,27000,27100,30,20\n');
  await track(['2330']);
  await loadDaily(FRIDAY);
  note('籌碼', `/api/chip/run ${(await get('/api/chip/run')).status}`);
  const catalog = (await get<Catalog[]>('/api/smart-order/catalog')).body;
  const any = (c: Catalog) => ({ indicatorKey: c.key, operator: c.valueType === 'STRING' ? 'EQ' : 'GTE', value: c.valueType === 'STRING' ? '綠' : '-999999999999' });
  await addRule('盤中價格', { code: '2330', intraday: [price('GT', '2000')] });
  await addRule('不在自選股', { code: '1101', intraday: [price('GT', '1')] });
  await addRule('所有盤中條件', { code: '2330', intraday: catalog.filter((c) => c.timing === 'INTRADAY' && c.scope === 'STOCK').map(any), logic: 'OR' });
  await addRule('所有盤後條件', { code: '2330', eod: catalog.filter((c) => c.timing === 'EOD' && c.scope === 'STOCK').map(any), logic: 'OR' });
  await addRule('大盤條件', { scope: 'MARKET', eod: catalog.filter((c) => c.scope === 'MARKET' && c.timing === 'EOD').map(any), logic: 'OR' });
  await addRule('美股盤中', { market: 'US', code: 'AAPL', intraday: [price('GT', '1')] });
  writeFileSync(test.info().outputPath('catalog.json'), JSON.stringify(catalog, null, 1));
});

test('A1、A3 週一 09:05 開盤：沒有網頁也會抓報價並通知；不在自選股的股票也會抓', async () => {
  await setModes(ALL_OK);
  await setBodies(tw('09:04:50'));
  // 先停掉舊的 app、清除請求紀錄再重啟：環境啟動快時（GitHub Actions）第一輪在重啟後馬上就抓完，規則成立後不會再抓
  execFileSync('docker', ['stop', 'stock-qa-app-1'], { stdio: 'ignore', timeout: 60_000 });
  await clearRequests();
  await restart(`${MONDAY}T09:05:00`);
  const ready = Date.now();
  // 不呼叫 /api/quotes、不開網頁，只靠排程
  for (const name of ['盤中價格', '不在自選股', '所有盤中條件']) {
    await expect.poll(async () => (await sent(name)).length, { timeout: 300_000, intervals: [3_000], message: `${name} 5 分鐘內通知` }).toBe(1);
  }
  note('啟動到通知', `${((Date.now() - ready) / 1000).toFixed(0)} 秒`);
  const r = await rules();
  const check = r.get('盤中價格')!.lastCheck!;
  expect(check).toMatchObject({ stage: 'INTRADAY', result: 'MET', price: 2195, skipReason: null });
  expect(minutes(check.checkedAt, check.quoteTs!), '判斷用的報價時間在 5 分鐘內').toBeLessThanOrEqual(5);
  expect(r.get('盤中價格')!.armedToday, '週五收盤後武裝，週一要檢查').toBe(true);
  expect(r.get('不在自選股')!.lastCheck).toMatchObject({ stage: 'INTRADAY', result: 'MET', price: 30.5 });
  const fetched = await requests();
  expect(fetched.some((q) => q.source === 'FUGLE' && q.codes.includes('1101')), '規則的股票不在自選股也要抓').toBe(true);
  expect(sql(`SELECT count(*) FROM smart_order_trigger_log WHERE notify_status = 'SENT' AND stage = 'INTRADAY'`)).toBe('3');
  const text = (await sent('盤中價格'))[0];
  note('盤中通知', text);
  expect(text).toContain('範圍：2330（台股）');
  expect(text).toContain('階段：盤中條件');
  expect(text).toMatch(/- 價格：目前成交價 大於 2000（目前 2195(\.0+)?）/);
  expect(text).toContain('報價時間 09:04:50・富果');
});

test('A6 每種條件都是中文，沒有代碼', async () => {
  const catalog = (await get<Catalog[]>('/api/smart-order/catalog')).body;
  const check = (text: string, keys: Catalog[]) => {
    for (const c of keys) expect.soft(text, c.key).toContain(c.label);
    for (const line of text.split('\n').slice(1)) expect.soft(line, '不能有代碼').not.toMatch(CODE);
  };
  const intraday = (await sent('所有盤中條件'))[0];
  check(intraday, catalog.filter((c) => c.timing === 'INTRADAY' && c.scope === 'STOCK'));
  const eod = (await sent('所有盤後條件'));
  expect(eod.length, '盤後條件（週五的收盤判斷）').toBe(1);
  check(eod[0], catalog.filter((c) => c.timing === 'EOD' && c.scope === 'STOCK'));
  expect(eod[0]).toContain('階段：盤後條件');
  const market = await sent('大盤條件');
  if (market.length) {
    check(market[0], catalog.filter((c) => c.scope === 'MARKET' && c.timing === 'EOD'));
    expect(market[0]).toContain('範圍：台股大盤／總經');
  } else note('大盤條件', '固定資料沒有大盤資料，條件都不成立，沒有通知可看（由後端的單元測試列舉）');
  for (const m of await messages()) if (m.text.startsWith('[條件通知]')) expect.soft(m.text.split('\n').slice(1).join('\n'), '所有通知都沒有代碼').not.toMatch(CODE);
  writeFileSync(test.info().outputPath('messages.txt'), (await messages()).map((m) => m.text).join('\n----\n'));
});

test('喚醒端點：1 秒內回應，連續 20 次只抓一輪、不重複補做', async () => {
  const before = (await messages()).length;
  await wait(65_000); // 讓下一次喚醒可以抓
  await clearRequests();
  const times = await Promise.all(Array.from({ length: 20 }, async () => { const t = Date.now(); const r = await fetch(`${BASE}/api/health/wake`); return [r.status, Date.now() - t, await r.json()] as const; }));
  note('20 次喚醒', `最慢 ${Math.max(...times.map((t) => t[1]))} 毫秒`);
  for (const [status, ms, body] of times) {
    expect(status).toBe(200);
    expect(ms).toBeLessThan(1_000);
    expect(body).toEqual({ status: 'OK', twOpen: true, usOpen: false });
  }
  await wait(10_000);
  const r = await requests();
  expect(r.filter((q) => q.source === 'TWSE_MIS').length, 'MIS 最多一輪（排程可能剛抓過）').toBeLessThanOrEqual(1);
  for (const code of ['2330', '1101']) expect(r.filter((q) => q.source === 'FUGLE' && q.codes.includes(code)).length, `富果 ${code} 最多一次`).toBeLessThanOrEqual(1);
  note('喚醒後的請求', r.map((q) => `${q.source}:${q.codes}`).join(' '));
  expect((await messages()).length, '沒有重複通知').toBe(before);
});

test('PM 追加：新增自選股、新增或修改啟用中的規則，立刻抓那一檔', async () => {
  await wait(5_000);
  const single = async (code: string, from: number) => {
    await expect.poll(async () => (await requests()).some((q) => q.source === 'TWSE_MIS' && q.codes.length === 1 && q.codes[0] === code && q.at * 1000 >= from - 1000),
      { timeout: 10_000, intervals: [500], message: `${code} 立刻抓` }).toBe(true);
    note(`立刻抓 ${code}`, `${((Math.max(...(await requests()).filter((q) => q.codes.includes(code)).map((q) => q.at * 1000)) - from) / 1000).toFixed(1)} 秒`);
  };
  let t = Date.now();
  expect((await call('POST', '/api/symbols', { code: '6488', market: 'TW', nameZh: '環球晶' })).status).toBeLessThan(300);
  await single('6488', t);
  t = Date.now();
  await addRule('新增規則', { code: '1203', intraday: [price('GT', '1')] });
  await single('1203', t);
  t = Date.now();
  const res = await call('PUT', `/api/smart-order/rules/${ids['不在自選股']}`, { name: '不在自選股', scope: 'STOCK', market: 'TW', code: '2317', active: true,
    eodConditions: [], intradayConditions: [price('GT', '1')], conditionLogic: 'AND', maxNotificationsPerDay: 1 });
  expect(res.status).toBe(200);
  await single('2317', t);
  // 新規則下一次喚醒就用最近一個交易日（星期五）的收盤判斷並武裝
  await fetch(`${BASE}/api/health/wake`);
  await expect.poll(async () => sql(`SELECT eod_judged_date FROM smart_order_rule WHERE id = ${ids['新增規則']}`), { timeout: 20_000 }).toBe(FRIDAY);
  const rule = (await rules()).get('新增規則')!;
  expect(rule.armedToday).toBe(true);
  await expect.poll(async () => (await sent('新增規則')).length, { timeout: 90_000, message: '新規則當天就會檢查' }).toBe(1);
});

test('A7 報價有問題時不通知並顯示原因；恢復後下一次檢查就正常判斷', async ({ page }) => {
  // 010 的盤中情境：1216 富果停在 10:10、MIS 沒有；2603 差 2.1%；2882 今天還沒成交；1234 完全沒有報價
  await setBodies(TW_OPEN);
  await addRule('過期', { code: '1216', intraday: [price('GT', '1')] });
  await addRule('來源不一致', { code: '2603', intraday: [price('GT', '1')] });
  await addRule('還沒成交', { code: '2882', intraday: [price('GT', '1')] });
  await addRule('沒有報價', { code: '1234', intraday: [price('GT', '1')] });
  await restart(`${MONDAY}T10:30:00`);
  const want: Record<string, [string, boolean]> = { 過期: ['報價已過期', true], 來源不一致: ['報價來源不一致', true], 還沒成交: ['今天還沒有成交', false], 沒有報價: ['沒有報價', false] };
  for (const [name, [reason]] of Object.entries(want)) {
    await expect.poll(async () => (await rules()).get(name)?.lastCheck, { timeout: 150_000, intervals: [3_000], message: name })
      .toMatchObject({ stage: 'INTRADAY', result: 'SKIPPED', skipReason: reason });
  }
  await wait(65_000); // 多檢查兩次，紀錄不能重複
  const all = await logs();
  for (const [name, [reason, logged]] of Object.entries(want)) {
    expect.soft(all.filter((l) => l.ruleId === ids[name]).map((l) => [l.notifyStatus, l.errorMessage]), name).toEqual(logged ? [['SKIPPED', reason]] : []);
    expect.soft(await sent(name), name).toEqual([]);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name: '條件通知' }).click(); // 005 主分頁
  const item = (name: string) => page.locator('.smart-order-rule-item').filter({ has: page.getByText(name, { exact: true }) }).locator('.smart-order-last-check');
  await expect(item('過期')).toContainText(/\d\d:\d\d 未判斷：報價已過期/);
  await expect(item('來源不一致')).toContainText('未判斷：報價來源不一致');
  await expect(item('盤中價格')).toContainText(/最後檢查 (\d\d\/\d\d )?\d\d:\d\d，價格 2195\.00/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), '375px 不能撐寬').toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath('last-check-375.png'), fullPage: true });

  // 恢復：1216 有新的成交
  const now = (await rules()).get('過期')!.lastCheck!.checkedAt;
  const time = new Date(Date.parse(now) - 5_000).toLocaleTimeString('en-GB', { timeZone: 'Asia/Taipei', hour12: false });
  await setBodies({ ...TW_OPEN, FUGLE: { ...TW_OPEN.FUGLE, 1216: fugle('1216', { price: 81, time, ref: 80 }) } });
  const fixed = await nextIntraday('過期', new Date(Date.parse(now) + 61_000).toISOString(), 150_000).catch(() => null);
  await expect.poll(async () => (await rules()).get('過期')!.lastCheck, { timeout: 150_000, intervals: [3_000] }).toMatchObject({ result: 'MET', price: 81, skipReason: null });
  await expect.poll(async () => (await sent('過期')).length, { timeout: 60_000 }).toBe(1);
  note('恢復', fixed ? `${fixed.checkedAt} 判斷` : '');
  await page.reload();
  await page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name: '條件通知' }).click(); // 重新整理後回到預設頁（007-3 起是總覽）
  await expect(item('過期')).toContainText(/最後檢查 (\d\d\/\d\d )?\d\d:\d\d，價格 81\.00/);
});

test('A7 後端剛啟動、還沒抓到報價：原因不同，也不寫紀錄', async () => {
  await setModes({ FUGLE: 'error', TWSE_MIS: 'error' });
  await jump(`${MONDAY}T11:30:00`); // 資料庫裡的報價是 10:3x 抓的，已經過期
  await expect.poll(async () => (await rules()).get('盤中價格')?.lastCheck, { timeout: 150_000, intervals: [3_000] })
    .toMatchObject({ stage: 'INTRADAY', result: 'SKIPPED', skipReason: '後端剛啟動，報價更新中' });
  expect((await logs()).filter((l) => l.ruleId === ids['盤中價格'] && l.notifyStatus === 'SKIPPED'), '剛啟動不寫紀錄').toEqual([]);
  await setModes(ALL_OK);
  await setBodies(tw('11:31:00'));
  await expect.poll(async () => (await rules()).get('盤中價格')?.lastCheck, { timeout: 180_000, intervals: [3_000] }).toMatchObject({ result: 'MET', price: 2195 });
});

test('自己呼叫自己：每分鐘一次；網址錯誤只記警告、檢查照常；沒有網址不呼叫', async () => {
  const count = (log: string, text: string) => log.split('\n').filter((l) => l.includes(text)).length;
  process.env.QA_KEEPALIVE_URL = 'http://localhost:8080';
  process.env.QA_KEEPALIVE_INTERVAL = 'PT1M';
  await jump(`${MONDAY}T12:00:00`);
  await wait(200_000);
  const ok = count(appLog(), '自我喚醒成功');
  note('3 分 20 秒內成功', String(ok));
  expect(ok).toBeGreaterThanOrEqual(2);
  expect(ok).toBeLessThanOrEqual(4);

  process.env.QA_KEEPALIVE_URL = 'http://localhost:9';
  await jump(`${MONDAY}T12:10:00`);
  const start = (await nextIntraday('盤中價格', '2026-12-21T04:09:00Z')).checkedAt;
  await wait(150_000);
  const log = appLog();
  const failed = log.split('\n').filter((l) => l.includes('自我喚醒') && l.includes('WARN'));
  note('網址錯誤', failed.slice(0, 2).join('\n'));
  expect(failed.length).toBeGreaterThanOrEqual(2);
  expect(log, '錯誤時不丟例外').not.toMatch(/ERROR .*KeepAlive/);
  const later = (await rules()).get('盤中價格')!.lastCheck!.checkedAt;
  expect((Date.parse(later) - Date.parse(start)) / 1000, '盤中檢查照常每 30 秒').toBeGreaterThan(110);

  delete process.env.QA_KEEPALIVE_URL;
  delete process.env.QA_KEEPALIVE_INTERVAL;
  await jump(`${MONDAY}T12:20:00`);
  await wait(130_000);
  expect(count(appLog(), '自我喚醒成功') + count(appLog(), '自我喚醒失敗'), '沒有網址不呼叫').toBe(0);
  expect(appLog()).not.toContain('自我喚醒已啟用');
});

test('A5 只看收盤的規則：錯過 15:15 補做一次，重啟、喚醒、美股場次都不重複', async () => {
  await jump(`${MONDAY}T16:00:00`);
  await loadDaily(MONDAY);
  await get('/api/chip/run');
  await Promise.all(Array.from({ length: 20 }, () => fetch(`${BASE}/api/health/wake`)));
  await expect.poll(async () => (await sent('所有盤後條件')).length, { timeout: 60_000, message: '12/21 的收盤判斷' }).toBe(2);
  expect(sql(`SELECT eod_judged_date FROM smart_order_rule WHERE id = ${ids['所有盤後條件']}`)).toBe(MONDAY);
  await jump(`${MONDAY}T16:05:00`); // 重啟也會補做
  await Promise.all(Array.from({ length: 5 }, () => fetch(`${BASE}/api/health/wake`)));
  await wait(20_000);
  expect((await sent('所有盤後條件')).length, '同一個交易日只通知一次').toBe(2);
  // 盤中規則：星期一收盤判斷後武裝到星期二
  expect(sql(`SELECT armed_date FROM smart_order_rule WHERE id = ${ids['盤中價格']}`)).toBe('2026-12-22');
});

test('A2 美股冬令：台北 00:30、04:30 都檢查，05:01 收盤後不檢查', async () => {
  const us = (time: string, p: number) => ({ YAHOO: { AAPL: yahoo('AAPL', { price: p, day: MONDAY, time, prev: 337.76 }) }, ALPACA: { AAPL: alpaca(p, MONDAY, time) } });
  await setBodies(us('11:29:40', 340)); // 紐約 12/21 11:29:40
  await jump('2026-12-22T00:30:00');
  await expect.poll(async () => (await sent('美股盤中')).length, { timeout: 300_000, intervals: [3_000], message: '台北 00:30 通知' }).toBe(1);
  const first = (await rules()).get('美股盤中')!;
  expect(first.armedToday, '美股看紐約的日期').toBe(true);
  expect(first.lastCheck).toMatchObject({ stage: 'INTRADAY', result: 'MET', price: 340 });
  expect(minutes(first.lastCheck!.checkedAt, first.lastCheck!.quoteTs!)).toBeLessThanOrEqual(5);
  expect((await sent('美股盤中'))[0]).toContain('範圍：AAPL（美股）');
  expect((await sent('美股盤中'))[0]).toContain('報價時間 00:29:40・Yahoo');

  await setBodies(us('15:29:40', 341)); // 紐約 15:29:40 = 台北 04:29:40
  await jump('2026-12-22T04:30:00');
  const late = await nextIntraday('美股盤中', '2026-12-21T20:29:00Z', 150_000);
  expect(late, '過了台北 00:00 仍檢查').toMatchObject({ result: 'MET', price: 341 });
  expect((await sent('美股盤中')).length, '同一個紐約交易日的上限').toBe(1);
  expect((await rules()).get('美股盤中')!.armedToday).toBe(true);

  await jump('2026-12-22T05:01:00');
  expect(await (await fetch(`${BASE}/api/health/wake`)).json()).toEqual({ status: 'OK', twOpen: false, usOpen: false });
  await wait(75_000);
  const after = (await rules()).get('美股盤中')!.lastCheck!;
  expect(after.stage === 'INTRADAY' && Date.parse(after.checkedAt) > Date.parse('2026-12-21T21:00:00Z'), '05:01 之後不檢查').toBe(false);
});

test('A5 美股 06:45 的場次不判斷台股規則', async () => {
  const before = sql(`SELECT eod_judged_date FROM smart_order_rule WHERE id = ${ids['所有盤後條件']}`);
  await jump('2026-12-22T07:00:00');
  await expect.poll(async () => sql(`SELECT eod_judged_date FROM smart_order_rule WHERE id = ${ids['美股盤中']}`), { timeout: 30_000 }).toBe(MONDAY);
  expect(sql(`SELECT eod_judged_date FROM smart_order_rule WHERE id = ${ids['所有盤後條件']}`)).toBe(before);
  expect((await sent('所有盤後條件')).length).toBe(2);
});

test('A1 台股休市日（12/25 行憲紀念日）不檢查', async () => {
  await setBodies(tw('09:59:50', '2026-12-25'));
  await jump('2026-12-25T10:00:00');
  expect(await (await fetch(`${BASE}/api/health/wake`)).json()).toMatchObject({ twOpen: false });
  await wait(90_000);
  const r = await rules();
  for (const name of ['盤中價格', '新增規則']) {
    const c = r.get(name)!.lastCheck!;
    expect(c.stage === 'INTRADAY' && Date.parse(c.checkedAt) >= Date.parse('2026-12-25T00:00:00+08:00'), `${name} 休市日不檢查`).toBe(false);
    expect(r.get(name)!.armedToday, `${name} 休市日沒有武裝`).toBe(false);
  }
  // 從 12/22 直接跳到 12/25，錯過了 12/24 的 15:15，所以啟動時會補做 12/24 的收盤判斷（盤後通知是對的）；休市日本身不能有盤中檢查或通知
  expect(sql(`SELECT count(*) FROM smart_order_trigger_log WHERE stage = 'INTRADAY' AND triggered_at >= TIMESTAMP '2026-12-24 16:00'`), '休市日沒有盤中通知').toBe('0');
  expect(sql(`SELECT max(eod_judged_date) FROM smart_order_rule WHERE id = ${ids['所有盤後條件']}`), '補做的是 12/24').toBe('2026-12-24');
});

test('A2 美股夏令：台北 00:30 檢查，04:30 已經收盤', async () => {
  // 2027-07-12（一）紐約 12:29:40（夏令）= 台北 7/13 00:29:40；yahoo() 用 UTC-5 表示，所以寫 11:29:40
  await setBodies({ YAHOO: { AAPL: yahoo('AAPL', { price: 350, day: '2027-07-12', time: '11:29:40', prev: 345 }) }, ALPACA: { AAPL: alpaca(350, '2027-07-12', '11:29:30') } });
  await jump('2027-07-13T00:30:00');
  await expect.poll(async () => (await sent('美股盤中')).length, { timeout: 300_000, intervals: [3_000], message: '夏令 00:30 通知' }).toBe(2);
  expect((await sent('美股盤中'))[1]).toContain('報價時間 00:29:40');
  await jump('2027-07-13T04:30:00');
  expect(await (await fetch(`${BASE}/api/health/wake`)).json(), '紐約 16:30 已收盤').toMatchObject({ usOpen: false });
  await wait(75_000);
  const c = (await rules()).get('美股盤中')!.lastCheck!;
  expect(c.stage === 'INTRADAY' && Date.parse(c.checkedAt) > Date.parse('2027-07-12T20:00:00Z'), '04:30 不檢查').toBe(false);
});

test('A6 所有通知（含後來成立的大盤條件）都沒有代碼', async () => {
  const catalog = (await get<Catalog[]>('/api/smart-order/catalog')).body;
  const all = (await messages()).filter((m) => m.text.startsWith('[條件通知]')).map((m) => m.text);
  for (const text of all) for (const line of text.split('\n').slice(1)) expect.soft(line).not.toMatch(CODE);
  const market = all.find((t) => t.includes('大盤條件'));
  expect(market, '大盤條件有通知').toBeDefined();
  for (const c of catalog.filter((x) => x.scope === 'MARKET' && x.timing === 'EOD')) expect.soft(market!, c.key).toContain(c.label);
  writeFileSync(test.info().outputPath('messages.txt'), all.join('\n----\n'));
});

test('紀錄沒有非預期的錯誤', async () => {
  const errors = appLog().split('\n').filter((l) => l.includes(' ERROR '));
  note('ERROR', errors.slice(0, 5).join('\n') || '沒有');
  expect(errors).toEqual([]);
});
