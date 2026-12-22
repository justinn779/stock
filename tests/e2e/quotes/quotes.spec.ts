import { expect, test, type Page } from '@playwright/test';
import { BASE, get, messages } from '../screener/env.ts';
import { CLOSED_2330, FRIDAY, fugle, MONDAY, THURSDAY, TW, TW_CLOSED, TW_EXPECTED, TW_NOW, TW_OPEN, TW_WEEKEND, US, US_DAILY, US_EXPECTED, US_NOW,
  US_OPEN, US_WEEKEND, US_WEEKEND_EXPECTED, WEEKEND_EXPECTED, type Code } from './cases.ts';
import { checkLayout, checkQuote, checkRow, openPage, row } from './checks.ts';
import { appLog, clearRequests, jump, loadDaily, quotes, requests, restart, rounds, setBodies, setModes, settle, sql, track, up, wait } from './env.ts';

// 需求 010 的 A1～A5（固定資料）。每一組的第一個案例重建環境，其他案例只清掉報價、重設時間，所以其中一個失敗不影響後面。A6 見 README，A7 用 003、004 的既有測試。
const ALL_OK = { FUGLE: 'ok', TWSE_MIS: 'ok', YAHOO: 'ok', ALPACA: 'ok' } as const;
const NAMES: Record<string, string> = { FUGLE: '富果', TWSE_MIS: '證交所', YAHOO: 'Yahoo', ALPACA: 'Alpaca' };
const note = (type: string, description: string) => test.info().annotations.push({ type, description });
test.setTimeout(1_500_000);

/** 標題的說明文字，依 front.md 的表格。 */
function headerText(q: { status?: string; source?: string | null; tradeDate?: string | null; deviationPct?: number | null }): RegExp {
  switch (q.status) {
    case 'STALE': return /報價可能過期・\d\d:\d\d:\d\d/;
    case 'MISMATCH': return new RegExp(`來源不一致（差 ${q.deviationPct!.toFixed(1)}%）・\\d\\d:\\d\\d:\\d\\d・${NAMES[q.source!]}`);
    case 'CLOSED': return new RegExp(`收盤價・${q.tradeDate}`);
    case 'NO_DATA': return /目前沒有報價/;
    default: return new RegExp(`報價時間 \\d\\d:\\d\\d:\\d\\d・${NAMES[q.source!]}`);
  }
}
async function capture(page: Page, name: string) {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: false });
  await test.info().attach(name, { path: test.info().outputPath(`${name}.png`), contentType: 'image/png' });
}

test.describe('台股盤中', () => {
  test('A1、A2、A4 價格、漲跌與狀態', async ({ page }) => {
    await up(`${THURSDAY}T15:30:00`, THURSDAY);
    await track(TW);
    await setBodies(TW_OPEN);
    await loadDaily(THURSDAY);

    // 星期五的日線還沒有：拿不到基準價時，不能拿星期四的收盤當昨收
    await restart(TW_NOW);
    await clearRequests();
    await settle('TWSE_MIS');
    checkQuote((await quotes()).get('2412'), { price: 125, change: null, changePct: null, status: 'OK' }, '2412：日線漏了一個交易日，不硬算');

    await loadDaily(FRIDAY);
    const actual = await quotes();
    expect([...actual.keys()].sort()).toEqual([...TW].sort());
    for (const [code, c] of Object.entries(TW_EXPECTED)) checkQuote(actual.get(code), c.want, `${code}：${c.why}`);
    expect.soft(actual.get('2330')!.ts && Date.parse(actual.get('2330')!.ts!), 'ts 是成交時間').toBe(Date.parse(`${MONDAY}T10:29:40+08:00`));
    expect.soft(Date.parse(actual.get('2330')!.fetchedAt!), 'fetchedAt 是抓取時間').toBeGreaterThan(Date.parse(`${MONDAY}T10:30:00+08:00`));

    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await openPage(page);
    for (const [code, c] of Object.entries(TW_EXPECTED)) await checkRow(page, code, c.want, c.label, { text: headerText(c.want), note: c.note });
    await checkLayout(page);
    await capture(page, 'tw-desktop');
    await openPage(page, 375);
    await checkLayout(page);
    await capture(page, 'tw-mobile');
    expect(errors, 'console error').toEqual([]);
  });

  test('A3 不按更新也會看到新報價；多人同時開啟只抓一輪；讀取不等待', async ({ browser }) => {
    const codes: Code[] = ['2330', '2317', '6488'];
    await track(codes);
    await setModes({ ...ALL_OK, FUGLE: 6 }); // 每檔 6 秒（後端逾時 8 秒），讀取若在等抓取一定看得出來
    await restart(TW_NOW);
    for (let i = 0; i < 5; i++) { await get('/api/symbols'); await get('/api/settings'); } // 剛啟動的後端先暖機，這些不會觸發抓報價
    await clearRequests();

    const t = Date.now();
    await get('/api/quotes'); // 第一次讀取會開始背景補抓
    note('第一次讀取', `${Date.now() - t} 毫秒`);
    expect(Date.now() - t, '第一次讀取不能等抓取（富果一檔就要 6 秒）').toBeLessThan(5_000); // 剛啟動的後端第一次查詢本身要 0.3～2.3 秒（實測，富果正常時也一樣）
    const twenty = await Promise.all(Array.from({ length: 20 }, async () => { const s = Date.now(); await get('/api/quotes'); return Date.now() - s; }));
    note('抓取進行中 20 個同時讀取', `最慢 ${Math.max(...twenty)} 毫秒`);
    expect(Math.max(...twenty), '讀取不能等抓取').toBeLessThan(1_000);
    const ran = await get('/api/ingestion/run'); // 同時按「更新」，等同一輪
    expect(ran.status).toBe(200);
    note('更新按鈕', `${Date.now() - t} 毫秒`);
    await get('/api/ingestion/run'); // 10 秒內抓過，不能再抓
    // 006 起盤中排程也會自己抓，清除紀錄前可能已經抓過這一輪，所以是「最多一次」
    for (const code of codes) expect((await rounds('FUGLE')).filter((r) => r.codes[0] === code).length, `富果 ${code} 最多抓一次`).toBeLessThanOrEqual(1);
    expect((await rounds('TWSE_MIS')).length, 'MIS 一批最多一次').toBeLessThanOrEqual(1);

    await setModes({ FUGLE: 'ok' });
    // 5 個人開著網頁，不按任何按鈕
    const pages = await Promise.all(Array.from({ length: 5 }, () => browser.newPage()));
    await Promise.all(pages.map((p) => openPage(p)));
    await expect(row(pages[0], '2330').locator('.watchlist-row-price')).toHaveText('2195.00');
    await setBodies({ ...TW_OPEN, FUGLE: { ...TW_OPEN.FUGLE, 2330: fugle('2330', { price: 2200, time: '10:31:00', ref: 2125 }) } });
    const changed = Date.now();
    await Promise.all(pages.map((p) => expect(row(p, '2330').locator('.watchlist-row-price')).toHaveText('2200.00', { timeout: 110_000 })));
    note('看到新報價', `${((Date.now() - changed) / 1000).toFixed(0)} 秒`);
    expect(Date.now() - changed, '60 秒後補抓，再加一次 30 秒的自動更新').toBeLessThan(100_000);
    await wait(65_000);
    const at = (await rounds('TWSE_MIS')).map((r) => r.at);
    const gaps = at.slice(1).map((x, i) => x - at[i]);
    note('每輪間隔', gaps.map((g) => g.toFixed(0)).join('、'));
    expect(gaps.length, '觀察約 3 分鐘，至少兩輪（006 起排程也會抓，起點不同時是 2～3 輪）').toBeGreaterThanOrEqual(1);
    for (const g of gaps) expect(g, '間隔不能短於 60 秒').toBeGreaterThan(57);
    // 清除紀錄時，排程啟動後的第一輪可能已經抓到一半，所以多算一輪
    for (const code of codes) expect((await rounds('FUGLE')).filter((r) => r.codes[0] === code).length, `富果 ${code} 每輪一次`).toBeLessThanOrEqual(at.length + 1);
    await Promise.all(pages.map((p) => p.close()));
  });

  test('A5 主要來源失效用備援，恢復後換回來；A4 全部失效 5 分鐘後過期', async ({ page }) => {
    const codes: Code[] = ['2317'];
    await track(codes);
    await setBodies(TW_OPEN);
    await setModes({ ...ALL_OK, FUGLE: 'error' });
    await restart(TW_NOW);
    await clearRequests();
    await settle('TWSE_MIS');
    // 200 − 198 = 2；2 ÷ 198 = 1.01010…
    checkQuote((await quotes()).get('2317'), { price: 200, change: 2, changePct: 1.0101, source: 'TWSE_MIS', checkSource: null, status: 'OK' }, '富果回 500，改用 MIS');

    for (const [mode, label] of [['ok', '恢復'], ['hang', '沒有回應'], ['ok', '再次恢復']] as const) {
      await setModes({ FUGLE: mode });
      const t = Date.now();
      const want = mode === 'ok' ? { price: 200.5, source: 'FUGLE' } : { price: 200, source: 'TWSE_MIS' };
      // 每 60 秒以上抓一輪，最慢下一輪換過來；沒有回應時要多等 8 秒逾時
      await expect.poll(async () => (await quotes()).get('2317'), { timeout: 150_000, intervals: [2_000], message: `富果${label}` }).toMatchObject(want);
      note(`富果${label}`, `${((Date.now() - t) / 1000).toFixed(0)} 秒後採用 ${want.source}`);
    }

    await setModes({ FUGLE: 'error', TWSE_MIS: 'error' });
    const last = (await quotes()).get('2317')!;
    await openPage(page);
    // 成交時間 10:29:40、10:29:30 都已超過 5 分鐘時，兩邊一樣舊，仍是 OK；只有抓取時間超過才過期
    let stale = await quotes();
    const t = Date.now();
    while (stale.get('2317')!.status !== 'STALE') {
      expect(Date.now() - t, '一直沒有變成過期').toBeLessThan(400_000);
      await wait(1_000);
      stale = await quotes();
    }
    const q = stale.get('2317')!;
    expect([q.price, q.changePct, q.fetchedAt], '數字保留最後一次成功的').toEqual([last.price, last.changePct, last.fetchedAt]);
    note('全部失效', `${((Date.now() - t) / 1000).toFixed(0)} 秒後過期`);
    expect(Date.now() - t, '從最後一次成功算起 5 分鐘').toBeGreaterThan(200_000);
    await expect(row(page, '2317').locator('.watchlist-row-status')).toContainText('過期', { timeout: 40_000 });
    await setModes(ALL_OK);
    await expect.poll(async () => (await quotes()).get('2317')!.fetchedAt! > last.fetchedAt!, { timeout: 90_000 }).toBe(true);
    expect((await quotes()).get('2317')!.status, '恢復').toBe('OK');
  });

  test('A4 條件通知：過期、來源不一致、收盤、沒有報價都不通知，並記錄原因', async ({ page }) => {
    const codes: Code[] = ['2330', '1817', '2603', '1101', '2882', '1234'];
    await track(codes);
    await setBodies(TW_OPEN);
    await setModes(ALL_OK);
    await restart(TW_NOW);
    await clearRequests();
    await settle('TWSE_MIS');
    const price = { indicatorKey: 'PRICE_LAST', operator: 'GT', value: '1' };
    const other = { indicatorKey: 'CHIP_INSTITUTIONAL_NET', operator: 'GTE', value: '-999999999999' }; // 不用報價
    const rules: { name: string; code: Code; conditions: object[]; logic?: string; want: 'SENT' | 'SKIPPED' | 'NONE'; reason?: string }[] = [
      { name: '正常', code: '2330', conditions: [price], want: 'SENT' },
      { name: '除息日漲跌幅用基準價', code: '1817', conditions: [{ indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GT', value: '0.5' }], want: 'SENT' }, // 0.5128；用昨收會是 -3.92
      { name: '正常但不成立', code: '2330', conditions: [{ indicatorKey: 'PRICE_LAST', operator: 'GT', value: '2195' }], want: 'NONE' },
      { name: '來源不一致', code: '2603', conditions: [price], want: 'SKIPPED', reason: '報價來源不一致' },
      { name: '來源不一致的漲跌幅', code: '2603', conditions: [{ indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GT', value: '-99' }], want: 'SKIPPED', reason: '報價來源不一致' },
      { name: '任一成立也整條不判斷', code: '2603', conditions: [other, price], logic: 'OR', want: 'SKIPPED', reason: '報價來源不一致' },
      { name: '過期', code: '1101', conditions: [price], want: 'SKIPPED', reason: '報價已過期' },
      { name: '收盤價', code: '2882', conditions: [price], want: 'NONE' },
      { name: '沒有報價', code: '1234', conditions: [price], want: 'NONE' },
    ];
    const ids: number[] = [];
    for (const r of rules) {
      const res = await fetch(`${BASE}/api/smart-order/rules`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
        name: r.name, scope: 'STOCK', market: 'TW', code: r.code, active: true, eodConditions: [], intradayConditions: r.conditions,
        conditionLogic: r.logic ?? 'AND', maxNotificationsPerDay: 1 }) });
      expect(res.status, r.name).toBe(200);
      ids.push(((await res.json()) as { id: number }).id);
    }
    // 規則要由前一天收盤後的排程啟用，那是 006 的範圍，這裡直接設定成今天已啟用
    sql(`UPDATE smart_order_rule SET armed_date = DATE '${MONDAY}', notified_count_today = 0`);
    interface Log { ruleId: number; stage: string; notifyStatus: string; errorMessage: string | null }
    const logs = async () => (await get<Log[]>('/api/smart-order/triggers')).body;
    await expect.poll(async () => (await logs()).filter((l) => l.notifyStatus === 'SENT').length, { timeout: 100_000 }).toBe(2);
    await wait(65_000); // 再檢查兩次以上，不能重複記錄
    const all = await logs();
    for (const [i, r] of rules.entries()) {
      const mine = all.filter((l) => l.ruleId === ids[i]).map((l) => [l.notifyStatus, l.errorMessage]);
      expect.soft(mine, r.name).toEqual(r.want === 'NONE' ? [] : [[r.want, r.reason ?? null]]);
    }
    const sent = (await messages()).map((m) => m.text).filter((t) => /^\[(智慧單|條件通知)\]/.test(t));
    expect(sent.map((t) => rules.find((r) => t.includes(` ${r.name} 條件`))?.name).sort(), '只通知正常的報價').toEqual(['正常', '除息日漲跌幅用基準價'].sort());
    expect(sql(`SELECT count(*) FROM smart_order_rule WHERE notified_count_today > 0`), '沒有判斷的不佔通知次數').toBe('2');

    await openPage(page);
    await page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name: '條件通知' }).click(); // 005 主分頁
    await page.getByText(/通知紀錄/).first().click();
    await expect(page.locator('.smart-order-trigger-item').filter({ hasText: '未判斷：報價已過期' })).toHaveCount(1);
    await expect(page.locator('.smart-order-trigger-item').filter({ hasText: '未判斷：報價來源不一致' })).toHaveCount(3);
    await expect(page.locator('.smart-order-trigger-item').filter({ hasText: '通知失敗' })).toHaveCount(0);
    await capture(page, 'smart-order-skipped');
  });

  test('A2、A4 收盤後：盤中價不能當收盤價；隔天早上', async () => {
    await track(['2330']);
    await setBodies(TW_OPEN);
    await setModes(ALL_OK);
    await restart(TW_NOW);
    await clearRequests();
    await settle('TWSE_MIS');
    // 收盤後還沒抓到收盤價
    await setModes({ FUGLE: 'error', TWSE_MIS: 'error' });
    await jump(`${MONDAY}T14:00:00`);
    checkQuote((await quotes()).get('2330'), { price: 2195, change: 70, status: 'STALE' }, '14:00 只有 10:30 抓的價格');
    // 一直抓不到，隔天改用日線收盤價，不能把盤中的 2195 當成收盤價
    await jump('2026-12-22T08:00:00');
    await loadDaily(MONDAY);
    checkQuote((await quotes()).get('2330'), { price: 2190, change: 65, changePct: 3.0588, tradeDate: MONDAY, source: 'DAILY_CLOSE', status: 'CLOSED' }, '隔天早上用日線');
    // 抓到收盤價
    await setBodies(TW_CLOSED);
    await setModes(ALL_OK);
    await restart(`${MONDAY}T14:00:00`);
    await clearRequests();
    await settle('TWSE_MIS');
    checkQuote((await quotes()).get('2330'), CLOSED_2330, '收盤後抓到的收盤價');
    await clearRequests();
    for (let i = 0; i < 8; i++) { await quotes(); await wait(10_000); }
    // 006 起啟用中規則的股票也會補抓（前面案例留下的規則），只看自選股的 2330
    expect((await rounds('TWSE_MIS')).filter((r) => r.codes.includes('2330')), '已經有收盤價就不再抓').toHaveLength(0);
  });
});

test.describe('週末與美股', () => {
  test('A1、A2 週末：台股、美股都是星期五收盤價', async ({ page }) => {
    await up(`${FRIDAY}T15:30:00`, FRIDAY);
    const codes: Code[] = ['2330', '2317', '6488', ...US];
    await track(codes);
    await setBodies({ ...TW_WEEKEND, ...US_WEEKEND });
    await loadDaily(FRIDAY);
    await setModes(ALL_OK);
    await restart('2026-12-19T12:00:00');
    expect((await get('/api/price/us/run')).status).toBe(200);
    await settle('ALPACA');
    await settle('TWSE_MIS');
    const actual = await quotes();
    const expected = { ...WEEKEND_EXPECTED, ...US_WEEKEND_EXPECTED };
    for (const [code, want] of Object.entries(expected)) checkQuote(actual.get(code), want, `週末 ${code}`);
    await openPage(page);
    for (const [code, want] of Object.entries(expected)) await checkRow(page, code, want, '收盤 12/18', { text: headerText(want) });
    await capture(page, 'weekend');
  });

  test('A1、A2、A4 美股盤中', async ({ page }) => {
    await track(US);
    await setModes(ALL_OK);
    await setBodies({ ...US_OPEN, US_DAILY });
    await restart(US_NOW);
    await clearRequests();
    await settle('ALPACA');
    const actual = await quotes();
    for (const [code, c] of Object.entries(US_EXPECTED)) checkQuote(actual.get(code), c.want, `${code}：${c.why}`);
    expect((await requests()).filter((r) => r.source === 'FUGLE' || r.source === 'TWSE_MIS'), '沒有追蹤台股就不抓').toEqual([]);
    await openPage(page);
    for (const [code, c] of Object.entries(US_EXPECTED)) await checkRow(page, code, c.want, c.label, { text: headerText(c.want) });
    await checkLayout(page);
    await capture(page, 'us-open');
  });

  test('A5 美股：Yahoo 失效用 Alpaca，恢復後換回來', async () => {
    await setModes({ YAHOO: 'error' });
    await restart(US_NOW);
    await clearRequests();
    await settle('ALPACA');
    // 339.5 − 337.76 = 1.74；1.74 ÷ 337.76 = 0.51515…
    checkQuote((await quotes()).get('AAPL'), { price: 339.5, change: 1.74, changePct: 0.5152, source: 'ALPACA', checkSource: null, status: 'OK' }, 'Yahoo 回 500');
    await setModes({ YAHOO: 'ok' });
    await expect.poll(async () => (await quotes()).get('AAPL'), { timeout: 110_000 }).toMatchObject({ price: 340, source: 'YAHOO' });
  });

  test('紀錄沒有憑證，也沒有非預期的錯誤', async () => {
    const log = appLog();
    for (const secret of ['qa-fake-fugle', 'qa-fake-alpaca']) expect(log.includes(secret), secret).toBe(false);
    note('ERROR', log.split('\n').filter((l) => l.includes(' ERROR ')).slice(0, 5).join('\n') || '沒有');
  });
});
