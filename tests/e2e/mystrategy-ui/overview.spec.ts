import { expect, test, type Browser, type Page } from '@playwright/test';
import { admin } from '../strategy/checks.ts';
import { DEFAULT, EDITED, NONE_TODAY, SHORT_ONLY } from './cases.ts';
import { benchPct, expectedPicks, FRIDAY, prepare, type Data, type StrategyInput } from './fixtures.ts';
import {
  api, BACKUP, checkResult, editor, fillEditor, getStore, KEY, mainTab, money, overview, pageOverflow, pct, PICKS_NOTE, price, runTrialInPage,
  saved, score, setStore, STORAGE_NOTE, tabs, trackTrials, trial, watchConsole, type Options, type Picks, type TemplateList, type Trial,
} from './ui.ts';

// 需求 007-2、007-3 的 A1、A2、A4、A5（畫面），固定資料。A3、A6（引擎與容量）在 007-1 的 tests/e2e/mystrategy。
// 環境由 setup.ts 準備（12/11（五）晚上每日選股、快照、試算 20 個選股日；第二次起還原資料庫快照）。
// 不用 serial：一項失敗時後面照樣執行。失敗後 worker 會重開，所以模組裡的資料都要能重建。
test.setTimeout(900_000);

const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const errors: string[] = [];
let data: Data | null = null;
const fixture = () => (data ??= prepare());

async function fresh(browser: Browser, width = 1366) {
  const context = await browser.newContext({ viewport: { width, height: width < 500 ? 812 : 900 }, locale: 'zh-TW', timezoneId: 'Asia/Taipei' });
  const page = await context.newPage();
  watchConsole(page, errors, [/status of (409|429|503|400|404)/]); // 故意模擬的錯誤回應
  return page;
}
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
const options = async () => (await api<Options>('GET', '/api/my-strategy/options')).body;

test('options：範圍與預設值', async () => {
  const o = await options();
  note('options', `預設 ${JSON.stringify(o.defaults)}；條件 ${o.indicators.length} 個，最多 ${o.maxConditions} 個`);
  expect(o.defaults.strategy, 'cases.ts 的 DEFAULT 要和後端預設相同').toEqual(DEFAULT);
  expect(o.maxConditions).toBe(5);
  expect(o.indicators.map((i) => i.key)).toContain('PRICE_LAST');
});

// ---------------------------------------------------------------- A1：沒有範本、沒存過 ----

test('A1、F2 沒有範本：首頁顯示 10 萬跟著大盤與「建立自己的策略」', async ({ browser }) => {
  const d = fixture();
  const list = (await api<TemplateList>('GET', '/api/my-strategy/templates')).body;
  expect(list.templates).toEqual([]);
  const b = list.benchmark!;
  expect(b, '0 份範本也要有 benchmark（BE13）').not.toBeNull();
  // 獨立推算：報酬指數的比值
  const first = b.daily[0].date, last = b.daily.at(-1)!.date;
  expect(last).toBe(FRIDAY);
  expect(b.daily[0].returnPct).toBeCloseTo(0, 6);
  expect(b.returnPct).toBeCloseTo(benchPct(d, first, last), 2);
  for (const p of b.daily) expect(p.returnPct, p.date).toBeCloseTo(benchPct(d, first, p.date), 2);
  const t = await trial(100_000, DEFAULT);
  expect([first, last], '和試算同一段期間').toEqual([t.result!.from, t.result!.to]);
  expect(t.result!.benchmark.returnPct).toBeCloseTo(b.returnPct, 2);
  note('A1 大盤', `${first}～${last}：${b.returnPct}%（推算 ${benchPct(d, first, last).toFixed(4)}%）`);

  const page = await fresh(browser);
  const tracked = trackTrials(page);
  await page.goto('/');
  await expect(tabs(page).getByRole('tab')).toHaveText(['總覽', '個股', '每日選股', '我的策略', '條件通知']);
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  const home = overview(page);
  await expect(home.getByRole('heading', { name: '10 萬元跟著大盤（含股利），一年後變成多少' })).toBeVisible();
  await expect(home.locator('.ms-conclusion')).toContainText(`${money(100_000)} → ${money(100_000 * (1 + b.returnPct / 100))}`);
  await expect(home.locator('.ms-conclusion')).toContainText(pct(b.returnPct, true));
  await expect(home.getByRole('img')).toBeVisible();
  await expect(home.locator('.recharts-surface')).toBeVisible();
  await expect(home).toContainText('含股利');
  await expect(home.locator('.ms-disclaimer')).toContainText('不代表未來績效');
  await expect(home.getByText('用這個策略'), '沒有範本時隱藏選範本').toHaveCount(0);
  await expect(home.getByRole('button', { name: '儲存這個策略' })).toHaveCount(0);
  await shot(page, 'a1-benchmark-1366');
  expect(tracked.posts, '沒有範本時不送試算（不用 v1 代替）').toHaveLength(0);
  await home.getByRole('button', { name: '建立自己的策略' }).click();
  await expect(tabs(page).getByRole('tab', { name: '我的策略' })).toHaveAttribute('aria-selected', 'true');
  await page.context().close();
});

// ---------------------------------------------------------------- A2（007-2）：編輯與試算 ----

test('A2、A4 我的策略：預設值、改比重／條件／賣出／資金後依新設定試算', async ({ browser }) => {
  const o = await options();
  const page = await fresh(browser);
  const tracked = trackTrials(page);
  await page.goto('/');
  await mainTab(page, '我的策略');
  const ed = editor(page);
  // 預設值來自 options
  await expect(ed.getByLabel('投入金額', { exact: true })).toHaveValue(String(o.defaults.principal));
  await expect(ed.getByLabel('技術面與籌碼面比重')).toHaveText(`技術面 ${Math.round(DEFAULT.score.technicalWeight * 100)}、籌碼面 ${Math.round((0.8 - DEFAULT.score.technicalWeight) * 100)}`);
  await expect(ed.getByLabel('最長持有天數', { exact: true })).toHaveValue(String(DEFAULT.exit.maxHoldingDays));
  await expect(ed.locator('details.ms-advanced')).not.toHaveAttribute('open', '');
  await expect(ed.getByLabel('進場條件不再成立就賣出'), '沒有條件時停用').toBeDisabled();
  await expect(ed).toContainText('要先在「進階」加上條件');
  await expect(ed.getByText(STORAGE_NOTE)).toBeVisible();
  expect(tracked.posts, '按「試算」才送出').toHaveLength(0);

  // 1. 預設值試算
  const a = await runTrialInPage(page);
  expect(a.sent).toEqual({ principal: o.defaults.principal, strategy: DEFAULT });
  await checkResult(ed, a.trial);
  await shot(page, 'a2-default-result-1366');

  // 2. 全部改一輪
  await fillEditor(page, EDITED, 300_000);
  await expect(ed.getByLabel('技術面與籌碼面比重')).toHaveText('技術面 30、籌碼面 50');
  await expect(ed).toContainText('實際放空有券源和借券費用的限制，試算沒有計入。');
  await expect(ed.locator('.ms-stale'), '改過還沒重新試算').toContainText('設定已變更');
  await page.waitForTimeout(1_000);
  expect(tracked.posts, '改設定不會自動送出').toHaveLength(1);
  const b = await runTrialInPage(page);
  expect(b.sent, '送出的內容就是畫面上的設定').toEqual({ principal: 300_000, strategy: EDITED });
  await expect(ed.locator('.ms-stale')).toHaveCount(0);
  await checkResult(ed, b.trial);
  expect(b.trial.id).not.toBe(a.trial.id);
  const r = b.trial.result!;
  // 依新設定計算的跡象：沒有停損、沒有評分轉弱；每檔金額固定、最多 3 檔
  expect(r.exitCounts.STOP_LOSS, '停損關閉').toBe(0);
  expect(r.exitCounts.SCORE_WEAK, '評分轉弱關閉').toBe(0);
  note('A2 改過的設定', `已賣出 ${r.closedTrades}，賣出原因 ${JSON.stringify(r.exitCounts)}，略過 ${JSON.stringify(r.skipped)}`);
  // 逐筆明細：展開才讀取，賣出原因用中文，金額不超過每檔 20,000，同時最多 3 檔
  const trades = (await api<{ items: { status: string; direction: string; amount: number | null; entryDate: string | null; exitDate: string | null; exitReason: string | null; holdingDays: number | null }[]; totalItems: number }>(
    'GET', `/api/my-strategy/trials/${b.trial.id}/trades?size=500`)).body;
  for (const t of trades.items.filter((x) => x.amount !== null)) expect(t.amount!).toBeLessThanOrEqual(20_000 + 1);
  for (const t of trades.items.filter((x) => x.holdingDays !== null)) expect(t.holdingDays!).toBeLessThanOrEqual(7);
  expect(new Set(trades.items.map((t) => t.direction)), '偏多和偏空都有').toEqual(new Set(['LONG', 'SHORT']));
  const toggle = ed.locator('details.ms-trades > summary', { hasText: '逐筆明細' });
  await expect(ed.locator('details.ms-trades'), '逐筆明細預設收合').not.toHaveAttribute('open', '');
  const tradeReq = page.waitForRequest((q) => q.url().includes(`/trials/${b.trial.id}/trades`));
  await toggle.click();
  await tradeReq;
  await expect(ed.locator('.ms-trade').first()).toBeVisible();
  const shown = await ed.locator('.ms-trades').innerText();
  expect(shown, '賣出原因不能是英文代碼').not.toMatch(/TAKE_PROFIT|STOP_LOSS|MAX_HOLDING|SCORE_WEAK|CONDITION_FAILED|LIMIT_LOCKED|NO_CASH/);
  await shot(page, 'a2-edited-result-1366');
  await page.context().close();
});

test('A2 不合理的設定：欄位旁提示怎麼改、停用試算；後端 400 顯示 message', async ({ browser }) => {
  const page = await fresh(browser);
  const tracked = trackTrials(page);
  await page.goto('/');
  await mainTab(page, '我的策略');
  const ed = editor(page);
  const run = ed.getByRole('button', { name: '試算', exact: true });
  await expect(run).toBeEnabled();
  const bad: [string, string, string][] = [
    ['最長持有天數', '0', '1'], ['最長持有天數', '61', '60'], ['投入金額', '5000', '10000'], ['入選最低分數', '0.9', '0.75'], ['同時最多持有', '21', '20'],
  ];
  for (const [label, value, fix] of bad) {
    const field = ed.getByLabel(label, { exact: true });
    const before = await field.inputValue();
    await field.fill(value);
    await expect(field, label).toHaveAttribute('aria-invalid', 'true');
    const hint = ed.locator(`#${await field.getAttribute('aria-describedby')}`.replace(/:/g, '\\:'));
    await expect(hint, `${label} 的提示`).toContainText(fix);
    await expect(run).toBeDisabled();
    await field.fill(before);
    await expect(run).toBeEnabled();
  }
  // 三個比重都是 0
  for (const l of ['RSI比重', 'MACD比重', '均線比重']) await ed.getByLabel(l).fill('0');
  await expect(ed).toContainText('不能全部是 0');
  await expect(run).toBeDisabled();
  for (const l of ['RSI比重', 'MACD比重', '均線比重']) await ed.getByLabel(l).fill('2');
  // 每檔金額超過投入金額
  await ed.getByLabel('分配方式').selectOption('FIXED');
  await ed.getByLabel('每檔金額').fill('200000');
  await expect(ed.getByLabel('每檔金額')).toHaveAttribute('aria-invalid', 'true');
  await expect(run).toBeDisabled();
  await ed.getByLabel('分配方式').selectOption('EQUAL');
  await expect(run).toBeEnabled();
  await shot(page, 'a2-invalid-1366');
  expect(tracked.posts, '不合理的設定不會送出').toHaveLength(0);

  // 後端的檢查（L9）：直接送不合理的值
  const direct = await api<{ code: string; message: string; field: string }>('POST', '/api/my-strategy/trials',
    { principal: 100_000, strategy: { ...DEFAULT, exit: { ...DEFAULT.exit, maxHoldingDays: 61 } } });
  expect(direct.status).toBe(400);
  expect(direct.body).toMatchObject({ code: 'INVALID_PARAMETER', field: 'strategy.exit.maxHoldingDays' });
  expect(direct.body.message).toMatch(/60/);
  // 畫面收到 400 時把 message 顯示在對應欄位旁
  await page.route('**/api/my-strategy/trials', (r) => r.fulfill({ status: 400, json: { code: 'INVALID_PARAMETER', message: direct.body.message, field: direct.body.field } }));
  await run.click();
  await expect(ed.getByLabel('最長持有天數', { exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(ed.locator('.ms-field-error', { hasText: direct.body.message })).toBeVisible();
  await page.context().close();
});

test('A4 虧損的策略照實顯示虧損，結論、提醒、警語都在', async ({ browser }) => {
  // 找一組虧損的設定（試算數字的正確性在 007-1 驗）
  const candidates: [string, number, StrategyInput][] = [
    ['偏空 3 天', 100_000, SHORT_ONLY],
    ['偏多 1 天', 100_000, { ...DEFAULT, exit: { ...DEFAULT.exit, takeProfit: null, stopLoss: null, maxHoldingDays: 1, scoreWeakens: false } }],
    ['兩者 1 天', 100_000, { ...DEFAULT, direction: 'BOTH', exit: { ...DEFAULT.exit, takeProfit: null, stopLoss: null, maxHoldingDays: 1, scoreWeakens: false } }],
    ['偏空預設', 100_000, { ...DEFAULT, direction: 'SHORT' }],
    ['改過的設定', 300_000, EDITED],
  ];
  let loss: [string, number, StrategyInput, Trial] | null = null, gain: Trial | null = null;
  for (const [name, p, s] of candidates) {
    const t = await trial(p, s);
    note('A4 候選', `${name}：${t.result!.returnPct}%`);
    if (t.result!.returnPct < 0 && !loss) loss = [name, p, s, t];
    if (t.result!.returnPct > 0 && !gain) gain = t;
  }
  test.skip(!loss, '未測：固定資料裡找不到虧損的設定');
  const [name, principal, strategy, t] = loss!;
  expect(t.result!.conclusion, '結論寫虧損').toMatch(/虧|賠|少了|減少|輸/);

  const page = await fresh(browser);
  await page.goto('/');
  await setStore(page, { schemaVersion: 1, homeStrategyId: 'loss', homeView: 'TRIAL', items: [saved('loss', `QA 虧損 ${name}`, principal, strategy)] });
  await page.reload();
  // 我的策略
  await mainTab(page, '我的策略');
  await editor(page).locator('.ms-saved-open', { hasText: 'QA 虧損' }).click();
  await runTrialInPage(page);
  await checkResult(editor(page), t);
  const big = editor(page).locator('.ms-figure').filter({ hasText: '報酬率' }).locator('.ms-big');
  await expect(big).toHaveText(/^−/);
  await expect(big).toHaveClass(/ms-down/);
  await expect(big, '虧損不能縮小或收合').toBeVisible();
  const lossSize = await big.evaluate((e) => getComputedStyle(e).fontSize);
  await shot(page, 'a4-loss-mystrategy-1366');
  // 總覽的「模擬金額和走勢」
  await mainTab(page, '總覽');
  const main = overview(page).getByRole('region', { name: '模擬金額和走勢' });
  await expect(main.getByRole('region', { name: '試算結果' })).toBeVisible({ timeout: 300_000 });
  await checkResult(main, t);
  await shot(page, 'a4-loss-overview-1366');
  if (gain) {
    // 賺錢的字級要和虧損相同
    await setStore(page, { schemaVersion: 1, homeStrategyId: 'gain', homeView: 'TRIAL', items: [saved('gain', 'QA 賺錢', gain.principal, gain.strategy)] });
    await page.reload();
    const up = overview(page).getByRole('region', { name: '試算結果' }).locator('.ms-figure').filter({ hasText: '報酬率' }).locator('.ms-big');
    await expect(up).toHaveText(/^\+/, { timeout: 300_000 });
    expect(await up.evaluate((e) => getComputedStyle(e).fontSize), '賺賠同樣字級').toBe(lossSize);
  } else note('A4', '沒有賺錢的設定可比較字級');
  await page.context().close();
});

// ---------------------------------------------------------------- A5：存在瀏覽器 ----

test('A5 不登入可以儲存、改名、複製、刪除，重新打開還在', async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto('/');
  await mainTab(page, '我的策略');
  const ed = editor(page);
  const list = page.getByRole('complementary', { name: '已儲存的策略' });
  await expect(list).toContainText('還沒有儲存的策略');
  await fillEditor(page, EDITED, 300_000);
  // 名稱檢查
  const name = ed.getByLabel('策略名稱');
  await name.fill('');
  await expect(ed.getByRole('button', { name: '儲存', exact: true })).toBeDisabled();
  await name.fill('長'.repeat(31));
  await expect(ed.getByRole('button', { name: '儲存', exact: true })).toBeDisabled();
  await name.fill('QA 短線');
  await ed.getByRole('button', { name: '儲存', exact: true }).click();
  await expect(ed.getByRole('status').filter({ hasText: '已儲存「QA 短線」' })).toBeVisible();
  const doc = JSON.parse((await getStore(page))!);
  expect(doc).toMatchObject({ schemaVersion: 1, homeView: 'PICKS', items: [{ name: 'QA 短線', principal: 300_000, sourceTemplateId: null, strategy: EDITED }] });
  expect(doc.homeStrategyId ?? doc.items[0].id).toBe(doc.items[0].id);
  expect(JSON.stringify(doc), '試算編號不存進瀏覽器').not.toMatch(/trial|"result"/i);
  // 重新打開還在
  await page.reload();
  await mainTab(page, '我的策略');
  await expect(list.locator('.ms-saved-item')).toHaveCount(1);
  await list.locator('.ms-saved-open', { hasText: 'QA 短線' }).click();
  await expect(ed.getByLabel('最長持有天數', { exact: true })).toHaveValue('7');
  await expect(ed.getByLabel('每檔金額')).toHaveValue('20000');
  // 修改：改名與持有天數
  await name.fill('QA 短線改');
  await ed.getByLabel('最長持有天數', { exact: true }).fill('9');
  await ed.getByRole('button', { name: '儲存變更' }).click();
  await page.reload();
  await mainTab(page, '我的策略');
  await expect(list.locator('.ms-saved-item')).toHaveText([/QA 短線改/]);
  expect(JSON.parse((await getStore(page))!).items[0].strategy.exit.maxHoldingDays).toBe(9);
  // 複製
  await list.getByRole('button', { name: '複製 QA 短線改', exact: true }).click();
  await expect(list.locator('.ms-saved-item')).toHaveCount(2);
  await page.reload();
  await mainTab(page, '我的策略');
  await expect(list.locator('.ms-saved-item')).toHaveCount(2);
  const names = await list.locator('.ms-saved-open strong').allInnerTexts();
  // 刪除（要確認）
  await list.getByRole('button', { name: `刪除 ${names[1]}`, exact: true }).click();
  await list.getByRole('button', { name: `確認刪除 ${names[1]}`, exact: true }).click();
  await expect(list.locator('.ms-saved-item')).toHaveCount(1);
  await page.reload();
  await mainTab(page, '我的策略');
  await expect(list.locator('.ms-saved-item')).toHaveText([/QA 短線改/]);
  await shot(page, 'a5-saved-1366');
  await page.context().close();
});

test('A5 瀏覽器儲存的例外：損壞、比程式新、寫入失敗、最多 10 個、兩個分頁', async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto('/');
  for (const [label, raw, text] of [['損壞', '{"schemaVersion":1,"items":', '已損壞'], ['比程式新', JSON.stringify({ schemaVersion: 99, items: [] }), '更新的格式']] as const) {
    await page.evaluate(([k, b, v]) => { localStorage.removeItem(b); localStorage.setItem(k, v); }, [KEY, BACKUP, raw]);
    await page.reload();
    await mainTab(page, '我的策略');
    await expect(editor(page).getByRole('alert').filter({ hasText: text }), label).toBeVisible();
    expect(await page.evaluate((b) => localStorage.getItem(b), BACKUP), `${label}：另存備份`).toBe(raw);
    expect(await getStore(page), `${label}：讀取時不覆蓋原內容`).toBe(raw);
    await mainTab(page, '總覽');
    await expect(overview(page).getByRole('alert')).toContainText('原內容已另存備份');
    await mainTab(page, '我的策略');
    // 告訴使用者之後再儲存：原內容仍留在備份
    await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
    expect(await page.evaluate((b) => localStorage.getItem(b), BACKUP), `${label}：儲存後備份還在`).toBe(raw);
    await shot(page, `a5-${label}-1366`);
  }
  await page.evaluate((k) => localStorage.removeItem(k), KEY);
  // 最多 10 個
  const ten = Array.from({ length: 10 }, (_, i) => saved(`id-${i}`, `QA ${i + 1}`, 100_000, DEFAULT));
  await setStore(page, { schemaVersion: 1, homeStrategyId: null, homeView: 'PICKS', items: ten });
  await page.reload();
  await mainTab(page, '我的策略');
  await expect(editor(page)).toContainText('已存 10 個');
  await editor(page).getByRole('button', { name: '＋新策略' }).click();
  await expect(editor(page).getByRole('button', { name: '儲存', exact: true })).toBeDisabled();
  await expect(editor(page).getByRole('button', { name: '複製 QA 1', exact: true })).toBeDisabled();
  // 寫入失敗：不能顯示成功
  await setStore(page, { schemaVersion: 1, homeStrategyId: null, homeView: 'PICKS', items: [] });
  await page.reload();
  await mainTab(page, '我的策略');
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('quota', 'QuotaExceededError'); }; });
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await expect(editor(page).getByRole('alert').last()).toBeVisible();
  await expect(editor(page).getByText(/^已儲存/)).toHaveCount(0);
  await shot(page, 'a5-write-failed-1366');
  // 兩個分頁：一邊儲存，另一邊更新
  const context = page.context();
  const a = await context.newPage(), b = await context.newPage();
  for (const p of [a, b]) { await p.goto('/'); await mainTab(p, '我的策略'); }
  await editor(a).getByLabel('策略名稱').fill('QA 分頁 A');
  await editor(a).getByRole('button', { name: '儲存', exact: true }).click();
  await expect(b.getByRole('complementary', { name: '已儲存的策略' })).toContainText('QA 分頁 A');
  await editor(b).getByRole('button', { name: '＋新策略' }).click();
  await editor(b).getByLabel('策略名稱').fill('QA 分頁 B');
  await editor(b).getByRole('button', { name: '儲存', exact: true }).click();
  await a.reload();
  await mainTab(a, '我的策略');
  await expect(a.getByRole('complementary', { name: '已儲存的策略' }).locator('.ms-saved-item')).toHaveCount(2); // 沒有互相蓋掉
  await context.close();
});

// ---------------------------------------------------------------- A1：存過策略（007-3） ----

async function checkPicks(page: Page, d: Data, s: StrategyInput, region = overview(page).getByRole('region', { name: '今天的選股', exact: true }) /* 008：首頁上方另有「今天的選股摘要」 */) {
  const api0 = (await api<Picks>('POST', '/api/my-strategy/picks', { strategy: s })).body;
  expect(api0.dataDate).toBe(FRIDAY);
  expect(api0.eligibleCount).toBe(d.oracle.eligible(FRIDAY).length);
  for (const dir of ['LONG', 'SHORT'] as const) {
    const want = expectedPicks(d, FRIDAY, s, dir);
    const got = (dir === 'LONG' ? api0.long : api0.short).map((p) => ({ rank: p.rank, code: p.code, close: p.close, shortScore: p.shortScore, midScore: p.midScore }));
    expect(got, `${dir} 選股和 004 推算相同（基本面、總經當作 0）`).toEqual(want);
  }
  await expect(region.locator('.screener-meta')).toContainText(`資料日期 ${FRIDAY}`);
  await expect(region).toContainText(PICKS_NOTE);
  const total = (s.direction !== 'SHORT' ? api0.long.length : 0) + (s.direction !== 'LONG' ? api0.short.length : 0);
  if (!total) {
    await expect(region).toContainText('今天沒有符合的股票');
    return api0;
  }
  for (const [dir, label, list] of [['LONG', '偏多', api0.long], ['SHORT', '偏空', api0.short]] as const) {
    if (s.direction !== 'BOTH' && s.direction !== dir) { await expect(region.getByRole('region', { name: `${label}選股` })).toHaveCount(0); continue; }
    const cards = region.getByRole('region', { name: `${label}選股` }).locator('.screener-card');
    await expect(cards).toHaveCount(list.length);
    for (const [i, p] of list.entries()) {
      await expect(cards.nth(i).locator('.screener-rank')).toHaveText(String(p.rank));
      await expect(cards.nth(i).locator('.symbol-main')).toHaveText(p.code);
      await expect(cards.nth(i).locator('.screener-fields')).toContainText(price(p.close));
      await expect(cards.nth(i).locator('.screener-fields')).toContainText(score(p.shortScore));
    }
  }
  return api0;
}

test('A1、F3 存過策略：今天的選股是主角，另外兩種依序在下面；加自選、查看', async ({ browser }) => {
  const d = fixture();
  const page = await fresh(browser);
  const tracked = trackTrials(page);
  await page.goto('/');
  await setStore(page, { schemaVersion: 1, homeStrategyId: null, homeView: 'PICKS', items: [saved('s1', 'QA 預設', 100_000, DEFAULT), saved('s2', 'QA 偏空', 100_000, SHORT_ONLY)] });
  await page.reload();
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  const home = overview(page);
  await expect(home.locator('.ov-section > h3')).toHaveText(['今天的選股', '模擬金額和走勢', '策略排行']);
  await expect(home.getByRole('button', { name: '今天的選股', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(home.getByLabel('首頁使用的策略'), '預設是第一個儲存的').toHaveValue('s1');
  const picks = await checkPicks(page, d, DEFAULT);
  // 加自選 → 變「查看」→ 查看切到個股
  const card = home.getByRole('region', { name: '偏多選股' }).locator('.screener-card').first();
  const code = picks.long[0].code;
  await expect(card.locator('.screener-pick-action')).toHaveText('＋ 加自選');
  await card.getByRole('button').click();
  await expect(card.locator('.screener-pick-action')).toHaveText('查看');
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  await card.getByRole('button').click();
  await expect(tabs(page).getByRole('tab', { name: '個股' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.stock-header-code')).toHaveText(code);
  await mainTab(page, '總覽');
  // 模擬金額和走勢：主角載入完成後才載入，結果和 API 相同
  const t = await trial(100_000, DEFAULT);
  await checkResult(home.getByRole('region', { name: '模擬金額和走勢' }), t);
  await shot(page, 'a1-saved-picks-1366');
  // 策略排行：在畫面上才送，一次一個
  const ranking = home.getByRole('region', { name: '策略排行' });
  await ranking.scrollIntoViewIfNeeded();
  await expect(ranking.locator('tbody tr')).toHaveCount(3, { timeout: 300_000 }); // 兩個策略＋大盤
  await expect(ranking.locator('tbody')).not.toContainText('試算中', { timeout: 300_000 });
  await expect(ranking.locator('tbody')).not.toContainText('等待試算');
  const t2 = await trial(100_000, SHORT_ONLY);
  const bench = (await api<TemplateList>('GET', '/api/my-strategy/templates')).body.benchmark!.returnPct;
  const rows = [['QA 預設', t.result!.returnPct], ['QA 偏空', t2.result!.returnPct], ['大盤', bench]] as const;
  const sorted = [...rows].sort((x, y) => y[1] - x[1]);
  for (const [i, [n, v]] of sorted.entries()) {
    const row = ranking.locator('tbody tr').nth(i);
    if (n !== '大盤') await expect(row).toContainText(n);
    else await expect(row).toContainText('大盤（含股利）');
    await expect(row.locator('td').nth(3)).toHaveText(pct(v, true));
  }
  await expect(ranking.locator('tbody tr').filter({ hasText: 'QA 預設' })).toContainText('我的策略');
  expect(tracked.overlaps, '一次只送一個試算').toEqual([]);
  await shot(page, 'a1-saved-ranking-1366');
  await page.context().close();
});

test('A1 切換主角後重新打開仍記得；切換首頁策略；0 檔是正常結果', async ({ browser }) => {
  const d = fixture();
  const page = await fresh(browser);
  await page.goto('/');
  await setStore(page, { schemaVersion: 1, homeStrategyId: null, homeView: 'PICKS', items: [saved('s1', 'QA 預設', 100_000, DEFAULT), saved('s2', 'QA 偏空', 100_000, SHORT_ONLY), saved('s3', 'QA 沒有', 100_000, NONE_TODAY)] });
  await page.reload();
  const home = overview(page);
  for (const [view, order] of [
    ['策略排行', ['策略排行', '今天的選股', '模擬金額和走勢']],
    ['模擬金額和走勢', ['模擬金額和走勢', '今天的選股', '策略排行']],
  ] as const) {
    await home.getByRole('button', { name: view }).click();
    await expect(home.locator('.ov-section > h3')).toHaveText([...order]);
    await page.reload();
    await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
    await expect(home.getByRole('button', { name: view }), `重新打開仍是 ${view}`).toHaveAttribute('aria-pressed', 'true');
    await expect(home.locator('.ov-section > h3')).toHaveText([...order]);
    await shot(page, `a1-view-${view}-1366`);
  }
  expect(JSON.parse((await getStore(page))!).homeView).toBe('TRIAL');
  await home.getByRole('button', { name: '今天的選股', exact: true }).click();
  // 首頁策略：偏空
  await home.getByLabel('首頁使用的策略').selectOption('s2');
  await page.reload();
  await expect(home.getByLabel('首頁使用的策略')).toHaveValue('s2');
  await checkPicks(page, d, SHORT_ONLY);
  // 0 檔
  await home.getByLabel('首頁使用的策略').selectOption('s3');
  expect(expectedPicks(d, FRIDAY, NONE_TODAY, 'LONG')).toEqual([]);
  await checkPicks(page, d, NONE_TODAY);
  await shot(page, 'a1-no-picks-1366');
  // 編輯這個策略 → 我的策略並打開它
  await home.getByRole('button', { name: '編輯這個策略' }).click();
  await expect(tabs(page).getByRole('tab', { name: '我的策略' })).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page).getByLabel('策略名稱')).toHaveValue('QA 沒有');
  await page.context().close();
});

test('A1 第一次打開看到試算畫面，儲存後再打開看到今天的選股', async ({ browser }) => {
  // 沒有範本時的「試算畫面」：首頁 → 建立自己的策略 → 試算 → 儲存 → 重新打開
  const d = fixture();
  const page = await fresh(browser);
  await page.goto('/');
  await expect(overview(page).getByRole('button', { name: '建立自己的策略' })).toBeVisible();
  await overview(page).getByRole('button', { name: '建立自己的策略' }).click();
  await runTrialInPage(page);
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await page.reload();
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  await expect(overview(page).locator('.ov-main > h3')).toHaveText('今天的選股');
  await checkPicks(page, d, DEFAULT);
  await page.context().close();
});

// ---------------------------------------------------------------- A2（007-3）：範本 ----

const TEMPLATES = [
  { id: 'qa-short', name: 'QA 短線', tagline: '分數高就買，五天內出場', horizon: 'SHORT', strategy: { ...DEFAULT, exit: { ...DEFAULT.exit, maxHoldingDays: 5 } },
    validation: { from: '2025-01-02', to: '2025-12-31', summary: 'QA 測試用，不是真的驗證結果' } },
  { id: 'qa-mid', name: 'QA 中期', tagline: '只看籌碼，持有一個月', horizon: 'MID', strategy: { ...DEFAULT, score: { ...DEFAULT.score, technicalWeight: 0.1 }, exit: { ...DEFAULT.exit, maxHoldingDays: 20 } },
    validation: { from: '2025-01-02', to: '2025-12-31', summary: 'QA 測試用，不是真的驗證結果' } },
] as const;

test('A2 範本：匯入檢查、先算好的結果和試算相同', async () => {
  test.setTimeout(1_800_000);
  // 整份拒絕：有一份偏空就全部不收
  const bad = await api<{ code: string; field: string | null }>('POST', '/api/my-strategy/templates',
    { templates: [TEMPLATES[0], { ...TEMPLATES[1], strategy: { ...TEMPLATES[1].strategy, direction: 'SHORT' } }] }, admin);
  expect(bad.status).toBe(400);
  expect((await api<TemplateList>('GET', '/api/my-strategy/templates')).body.templates).toEqual([]);
  expect((await api('POST', '/api/my-strategy/templates', { templates: TEMPLATES }, { Authorization: 'Bearer wrong' })).status, '要管理憑證').toBe(401);
  const ok = await api<TemplateList>('POST', '/api/my-strategy/templates', { templates: TEMPLATES }, admin);
  expect(ok.status).toBe(200);
  let list = ok.body;
  const deadline = Date.now() + 1_200_000;
  while (list.templates.some((t) => t.results.length < list.principals.length) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 10_000));
    list = (await api<TemplateList>('GET', '/api/my-strategy/templates')).body;
  }
  expect(list.principals).toEqual([30_000, 100_000, 300_000, 1_000_000]);
  expect(list.templates.map((t) => t.id), '依匯入的順序').toEqual(['qa-short', 'qa-mid']);
  for (const t of list.templates) {
    expect(t.results.map((r) => r.principal)).toEqual(list.principals);
    for (const r of t.results) {
      const same = await trial(r.principal, t.strategy);
      expect([r.result.finalValue, r.result.returnPct, r.result.closedTrades, r.result.maxDrawdownPct], `${t.id} ${r.principal}`)
        .toEqual([same.result!.finalValue, same.result!.returnPct, same.result!.closedTrades, same.result!.maxDrawdownPct]);
    }
  }
  note('A2 範本', list.templates.map((t) => `${t.id}：${t.results.map((r) => `${r.principal} → ${r.result.returnPct}%`).join('、')}`).join('；'));
});

test('A2、F2 範本首頁：選範本與金額不用等，直接看結果、儲存、帶進編輯', async ({ browser }) => {
  const list = (await api<TemplateList>('GET', '/api/my-strategy/templates')).body;
  test.skip(list.templates.length === 0, '上一項沒有匯入範本');
  const page = await fresh(browser);
  const tracked = trackTrials(page);
  await page.goto('/');
  const home = overview(page);
  const amounts = home.getByRole('group', { name: '如果一年前投入' });
  await expect(amounts.getByRole('button')).toHaveText(list.principals.map(money));
  await expect(amounts.getByRole('button', { name: money(100_000) })).toHaveAttribute('aria-pressed', 'true');
  const chips = home.getByRole('group', { name: '用這個策略' });
  await expect(chips.getByRole('button')).toHaveText(list.templates.map((t) => t.name));
  for (const t of list.templates) {
    await chips.getByRole('button', { name: t.name }).click();
    await expect(home).toContainText(`${t.name}：${t.tagline}`);
    await expect(home).toContainText(t.validation.summary);
    for (const r of t.results) {
      await amounts.getByRole('button', { name: money(r.principal) }).click();
      const t0 = Date.now();
      await checkResult(home, { id: '', status: 'COMPLETED', queueAhead: null, dataDate: list.dataDate!, principal: r.principal, strategy: t.strategy, result: r.result, message: null });
      expect(Date.now() - t0, '先算好，切換時不用等').toBeLessThan(5_000);
    }
  }
  expect(tracked.posts, '範本結果是先算好的，不送試算').toHaveLength(0);
  await shot(page, 'a2-template-home-1366');
  // 自己調整 → 我的策略，帶著範本的設定
  await chips.getByRole('button', { name: 'QA 中期' }).click();
  await amounts.getByRole('button', { name: money(300_000) }).click();
  await home.getByRole('button', { name: '自己調整' }).click();
  await expect(tabs(page).getByRole('tab', { name: '我的策略' })).toHaveAttribute('aria-selected', 'true');
  await expect(editor(page).getByLabel('策略名稱')).toHaveValue('QA 中期');
  await expect(editor(page).getByLabel('投入金額', { exact: true })).toHaveValue('300000');
  await expect(editor(page).getByLabel('技術面與籌碼面比重')).toHaveText('技術面 10、籌碼面 70');
  // 範本直接試算（A2「範本可以直接試算」）：帶進來後不改設定直接試算，結果和先算好的相同
  const { sent, trial: t } = await runTrialInPage(page);
  expect(sent).toEqual({ principal: 300_000, strategy: TEMPLATES[1].strategy });
  const pre = list.templates[1].results.find((r) => r.principal === 300_000)!.result;
  expect(t.result!.finalValue).toBe(pre.finalValue);
  // 儲存這個策略
  await mainTab(page, '總覽');
  await chips.getByRole('button', { name: 'QA 短線' }).click();
  await home.getByRole('button', { name: '儲存這個策略' }).click();
  await expect(home.locator('.ov-main > h3')).toHaveText('今天的選股');
  const doc = JSON.parse((await getStore(page))!);
  expect(doc.items).toMatchObject([{ name: 'QA 短線', sourceTemplateId: 'qa-short', strategy: TEMPLATES[0].strategy }]);
  // 策略排行有範本，標示來源
  await home.getByRole('button', { name: '策略排行' }).click();
  const ranking = home.getByRole('region', { name: '策略排行' });
  await expect(ranking.locator('tbody tr').filter({ hasText: 'QA 中期' })).toContainText('範本');
  await expect(ranking.locator('tbody')).not.toContainText('試算中', { timeout: 300_000 });
  await shot(page, 'a2-template-ranking-1366');
  await page.context().close();
});

test('375px：總覽與我的策略不會整頁左右捲動，主分頁一列', async ({ browser }) => {
  const page = await fresh(browser, 375);
  await page.goto('/');
  const problems: string[] = [];
  const check = async (name: string) => {
    await page.waitForTimeout(800);
    const o = await pageOverflow(page);
    if (o > 0) problems.push(`${name} 超出 ${o}px`);
    await shot(page, `375-${name}`);
  };
  const tops = await tabs(page).getByRole('tab').evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size, '主分頁一列（放不下時分頁列自己捲動）').toBe(1);
  await check('overview-new');
  await mainTab(page, '我的策略');
  await page.locator('details.ms-advanced summary').click();
  await editor(page).getByRole('button', { name: '＋新增條件' }).click();
  await check('editor');
  await runTrialInPage(page);
  await editor(page).locator('details.ms-trades > summary').click();
  await check('result');
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await mainTab(page, '總覽');
  await expect(overview(page).getByRole('region', { name: '模擬金額和走勢' }).getByRole('region', { name: '試算結果' })).toBeVisible({ timeout: 300_000 });
  await check('overview-saved');
  await overview(page).getByRole('button', { name: '策略排行' }).click();
  await check('overview-ranking');
  expect(problems).toEqual([]);
  await page.context().close();
});

test('試算狀態：排隊、讓給每日選股、次數過多、資料準備中', async ({ browser }) => {
  const page = await fresh(browser);
  await page.goto('/');
  await mainTab(page, '我的策略');
  const ed = editor(page);
  const run = ed.getByRole('button', { name: '試算', exact: true });
  let posts = 0;
  const mock = async (status: number, body: unknown, headers: Record<string, string> = {}) => {
    await page.unroute('**/api/my-strategy/trials');
    await page.route('**/api/my-strategy/trials', (r) => { posts++; return r.fulfill({ status, json: body, headers }); });
  };
  await mock(409, { code: 'SCREENER_PRIORITY', message: '每日選股執行中' });
  await run.click();
  await expect(page.getByText('正在產生今天的每日選股，完成後再試。')).toBeVisible();
  await page.waitForTimeout(5_000);
  expect(posts, '不要自動一直重送').toBe(1);
  await expect(page.locator('.ms-status').getByRole('button', { name: '重試' })).toBeVisible();
  await mock(429, { code: 'RATE_LIMITED', message: '試算次數太多，請稍後再試' }, { 'Retry-After': '6' });
  await run.click();
  await expect(page.getByText('試算次數太多，請稍後再試')).toBeVisible();
  await expect(ed.getByRole('button', { name: /秒後可再試/ })).toBeDisabled();
  await expect(ed.getByRole('button', { name: '試算', exact: true })).toBeEnabled({ timeout: 10_000 });
  await mock(503, { code: 'DATA_NOT_READY', message: '資料準備中' });
  await run.click();
  await expect(page.getByText('資料準備中，請稍後再試。')).toBeVisible();
  // 排隊：前面還有幾個；每 2 秒查一次
  await page.unroute('**/api/my-strategy/trials');
  const queued = { id: 'qa-queued', status: 'QUEUED', queueAhead: 2, dataDate: FRIDAY, principal: 100_000, strategy: DEFAULT, result: null, message: null };
  const polls: number[] = [];
  let trialPosts = 0;
  await page.route('**/api/my-strategy/trials', (r) => { trialPosts++; return r.fulfill({ status: 202, json: queued }); });
  await page.route('**/api/my-strategy/trials/qa-queued', (r) => { polls.push(Date.now()); return r.fulfill({ status: 200, json: queued }); });
  await run.click();
  await expect(page.getByText('前面還有 2 個')).toBeVisible();
  await expect(page.getByText('第一次試算需要載入一年資料')).toBeVisible({ timeout: 15_000 });
  const gaps = polls.slice(1).map((t, i) => t - polls[i]);
  expect(Math.min(...gaps), `查詢間隔 ${gaps.join(',')}`).toBeGreaterThan(1_500);
  // PM：切到別的分頁（我的策略隱藏）時不能新送出試算，只能把已送出的那一筆查到完成，完成後停止
  const postsBefore = trialPosts;
  await mainTab(page, '總覽');
  await page.waitForTimeout(5_000);
  expect(trialPosts - postsBefore, '隱藏時不新送出試算').toBe(0);
  await page.unroute('**/api/my-strategy/trials/qa-queued');
  const done = (await trial(100_000, DEFAULT));
  await page.route('**/api/my-strategy/trials/qa-queued', (r) => { polls.push(Date.now()); return r.fulfill({ status: 200, json: { ...done, id: 'qa-queued' } }); });
  await page.waitForTimeout(5_000);
  const afterDone = polls.length;
  await page.waitForTimeout(6_000);
  expect(polls.length - afterDone, '完成後不再查詢（隱藏時也不無限輪詢）').toBe(0);
  expect(trialPosts - postsBefore, '隱藏期間都沒有新送出').toBe(0);
  await mainTab(page, '我的策略');
  await expect(ed.getByRole('region', { name: '試算結果' })).toBeVisible();
  // 再送一筆排隊中的，用來驗「換新策略後停止查詢」
  await page.unroute('**/api/my-strategy/trials/qa-queued');
  await page.route('**/api/my-strategy/trials/qa-queued', (r) => { polls.push(Date.now()); return r.fulfill({ status: 200, json: queued }); });
  await run.click();
  await expect(page.getByText('前面還有 2 個')).toBeVisible();
  // 離開頁面後停止查詢
  const n = polls.length;
  await ed.getByRole('button', { name: '＋新策略' }).click(); // 改送新的試算前，舊的停止
  await page.waitForTimeout(5_000);
  expect(polls.length - n, '換成新策略後不再查舊的').toBeLessThanOrEqual(1);
  await page.context().close();
});

test('PM 追加：參數錯誤時使用者看到中文說明，不是欄位代號', async ({ browser }) => {
  const CODE = /strategy\.|principal|[a-z][A-Z][a-z]|\b(PCT|ATR|GT|LT|LONG|SHORT|EQUAL|FIXED)\b/;
  // 後端的 message（前端會原樣顯示）
  const cases: [string, unknown][] = [
    ['持有 61 天', { principal: 100_000, strategy: { ...DEFAULT, exit: { ...DEFAULT.exit, maxHoldingDays: 61 } } }],
    ['每檔金額超過投入', { principal: 100_000, strategy: { ...DEFAULT, allocation: { mode: 'FIXED', amountPerStock: 200_000, maxPositions: 5 } } }],
    ['沒有條件卻要條件不再成立', { principal: 100_000, strategy: { ...DEFAULT, exit: { ...DEFAULT.exit, conditionsFail: true } } }],
    ['比重全 0', { principal: 100_000, strategy: { ...DEFAULT, score: { ...DEFAULT.score, rsiWeight: 0, macdWeight: 0, ma5Weight: 0 } } }],
    ['停利 0.1%', { principal: 100_000, strategy: { ...DEFAULT, exit: { ...DEFAULT.exit, takeProfit: { mode: 'PCT', value: 0.1 } } } }],
    ['投入 5,000', { principal: 5_000, strategy: DEFAULT }],
    ['不認得的欄位', { principal: 100_000, strategy: { ...DEFAULT, extra: 1 } }],
  ];
  const coded: string[] = [];
  for (const [name, body] of cases) {
    const r = await api<{ code: string; message: string; field: string | null }>('POST', '/api/my-strategy/trials', body);
    expect(r.status, name).toBe(400);
    note('400 訊息', `${name}：${r.body.message}（field ${r.body.field}）`);
    if (CODE.test(r.body.message)) coded.push(`${name}：${r.body.message}`);
  }
  // 007-3 今天的選股的 400（不認得的設定、缺少策略），以及策略內容錯誤
  for (const [name, body] of [['選股：不認得的設定', { strategy: DEFAULT, extra: 1 }], ['選股：缺少策略', {}],
    ['選股：持有 61 天', { strategy: { ...DEFAULT, exit: { ...DEFAULT.exit, maxHoldingDays: 61 } } }]] as const) {
    const r = await api<{ code: string; message: string; field: string | null }>('POST', '/api/my-strategy/picks', body);
    expect(r.status, name).toBe(400);
    note('400 訊息', `${name}：${r.body.message}（field ${r.body.field}）`);
    if (CODE.test(r.body.message)) coded.push(`${name}：${r.body.message}`);
  }
  // 畫面：前端自己的檢查訊息，以及收到後端 400 時顯示的內容
  const page = await fresh(browser);
  await page.goto('/');
  await mainTab(page, '我的策略');
  const ed = editor(page);
  await ed.getByLabel('最長持有天數', { exact: true }).fill('61');
  await ed.getByLabel('投入金額', { exact: true }).fill('5000');
  for (const l of ['RSI比重', 'MACD比重', '均線比重']) await ed.getByLabel(l).fill('0');
  const shown = await ed.locator('.ms-field-error').allInnerTexts();
  expect(shown.length).toBeGreaterThan(0);
  for (const t of shown) if (CODE.test(t)) coded.push(`畫面：${t}`);
  await page.reload();
  await mainTab(page, '我的策略');
  for (const [name, body] of cases) {
    const r = await api<{ code: string; message: string; field: string | null }>('POST', '/api/my-strategy/trials', body);
    await page.route('**/api/my-strategy/trials', (x) => x.fulfill({ status: 400, json: r.body }));
    await ed.getByRole('button', { name: '試算', exact: true }).click();
    const box = ed.locator('.ms-field-error', { hasText: r.body.message.slice(0, 10) });
    await expect(box.first(), `${name}：畫面要顯示後端的說明`).toBeVisible();
    for (const t of await box.allInnerTexts()) if (CODE.test(t)) coded.push(`畫面（${name}）：${t}`);
    await page.unroute('**/api/my-strategy/trials');
  }
  await shot(page, 'pm-400-messages-1366');
  expect(coded, '使用者看到欄位代號').toEqual([]);
  await page.context().close();
});

test('console 沒有 error', () => {
  expect(errors, errors.join('\n')).toEqual([]);
});
