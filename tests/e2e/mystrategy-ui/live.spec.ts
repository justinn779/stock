import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import {
  api, checkResult, editor, getStore, mainTab, money, overview, pageOverflow, pct, PICKS_NOTE, price, runTrialInPage, score, tabs, trackTrials,
  trial, watchConsole, type Options, type Picks, type TemplateList,
} from './ui.ts';

// 007-2、007-3 真實資料快速跑一次（冒煙）：重建 QA 環境、匯入 007-1 的真實資料庫（PM 指示，省去重補）→ 主要流程。
// 數字不獨立推算，只檢查畫面和 API 一致、流程走得通、沒有 console error。結束後不關閉環境（之後跑回歸）。
// 需要 QA_SHA256；STOCK_BACKEND_DIR 是 jar 所在的 stock-backend 目錄，QA_ID 是 dist 底下的資料夾。
test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = process.env.STOCK_BACKEND_DIR ?? path.resolve(HERE, '../../../../stock-backend');
const JAR_DIR = path.join(BACKEND, 'dist', process.env.QA_ID ?? '007-23');
const TRIGGER = { Authorization: 'Bearer qa-local-trigger' }; // 只存在於本機測試環境
// 007-1 QA 的真實資料庫匯出檔；設成空字串就從空資料庫開始
const DUMP = process.env.QA_DB_DUMP ?? 'D:/project/stock-backend-007/dist/qa-db-007-1-real.sql';
const errors: string[] = [];
const note = (type: string, description: string) => test.info().annotations.push({ type, description });
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const compose = (...args: string[]) => execFileSync('docker', ['compose', '-f', 'docker-compose.qa.yml', '-f', path.join(HERE, 'docker-compose.real.yml'), ...args],
  { cwd: BACKEND, stdio: 'inherit', env: { ...process.env, QA_JAR_DIR: JAR_DIR } });

let options: Options;

test('準備：匯入 007-1 的真實資料庫，換成這個 jar 啟動', async () => {
  test.setTimeout(5_400_000);
  const sha = createHash('sha256').update(readFileSync(path.join(JAR_DIR, 'app.jar'))).digest('hex');
  expect(sha, 'jar SHA-256').toBe(process.env.QA_SHA256?.toLowerCase());
  compose('down', '-v', '--remove-orphans');
  if (DUMP) {
    // 007-1 QA 匯出的資料庫（12/22 每日選股完成、快照 21 天），先只起 postgres 匯入，再起 app（Flyway 會套上 V21）
    compose('up', '-d', 'postgres');
    for (let i = 0; i < 60; i++) {
      try { execFileSync('docker', ['exec', 'stock-qa-postgres-1', 'pg_isready', '-U', 'stockwash', '-d', 'stockwash_qa'], { stdio: 'ignore' }); break; } catch { await sleep(2_000); }
    }
    execFileSync('docker', ['exec', '-i', 'stock-qa-postgres-1', 'psql', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'stockwash', '-d', 'stockwash_qa'],
      { input: readFileSync(DUMP), stdio: ['pipe', 'ignore', 'inherit'], maxBuffer: 1 << 30 });
    note('資料庫', `匯入 ${DUMP}`);
  }
  compose('up', '-d');
  for (let i = 0; i < 150; i++) { if ((await api('GET', '/api/symbols').catch(() => ({ status: 0 }))).status === 200) break; await sleep(2_000); }
  options = (await api<Options>('GET', '/api/my-strategy/options')).body;
  const probe = await api('POST', '/api/my-strategy/trials', { principal: options.defaults.principal, strategy: options.defaults.strategy });
  if (probe.status === 503) {
    // 沒有匯入檔或資料不夠：從頭跑每日選股並補快照（約 40 分鐘以上）
    const t0 = Date.now();
    const run = await api<{ id: number }>('POST', '/api/screener/runs', undefined, TRIGGER);
    expect([200, 202]).toContain(run.status);
    for (;;) {
      await sleep(15_000);
      const r = await api<{ status: string; failedSource: string | null }>('GET', `/api/screener/runs/${run.body.id}`, undefined, TRIGGER);
      if (r.body.status !== 'RUNNING') { note('每日選股', `${r.body.status}，${((Date.now() - t0) / 60_000).toFixed(1)} 分 ${r.body.failedSource ?? ''}`); break; }
    }
    await api('POST', '/api/my-strategy/snapshot-runs', undefined, TRIGGER);
  }
  const t1 = Date.now();
  const t = await trial(options.defaults.principal, options.defaults.strategy, 3_600_000);
  note('可試算', `${((Date.now() - t1) / 1000).toFixed(0)} 秒；資料日 ${t.dataDate}，${t.result!.from}～${t.result!.to}，報酬 ${t.result!.returnPct}%，大盤 ${t.result!.benchmark.returnPct}%`);
});

test('冒煙：首頁（沒有範本）→ 建立策略 → 試算 → 儲存 → 今天的選股 → 排行', async ({ page }) => {
  options ??= (await api<Options>('GET', '/api/my-strategy/options')).body;
  watchConsole(page, errors);
  const tracked = trackTrials(page);
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto('/');
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  const list = (await api<TemplateList>('GET', '/api/my-strategy/templates')).body;
  note('範本', `${list.templates.length} 份；大盤 ${list.benchmark?.name} ${list.benchmark?.returnPct}%（${list.benchmark?.daily[0]?.date}～${list.benchmark?.daily.at(-1)?.date}）`);
  const home = overview(page);
  if (list.templates.length === 0) {
    await expect(home.getByRole('heading', { name: '10 萬元跟著大盤（含股利），一年後變成多少' })).toBeVisible();
    await expect(home.locator('.ms-conclusion')).toContainText(money(100_000 * (1 + list.benchmark!.returnPct / 100)));
    await expect(home.locator('.ms-conclusion')).toContainText(pct(list.benchmark!.returnPct, true));
    await expect(home.locator('.recharts-surface')).toBeVisible();
  }
  await shot(page, 'live-home-new-1366');
  await home.getByRole('button', { name: list.templates.length ? '從空白開始' : '建立自己的策略' }).click();
  await expect(tabs(page).getByRole('tab', { name: '我的策略' })).toHaveAttribute('aria-selected', 'true');
  const { sent, trial: t } = await runTrialInPage(page);
  expect(sent).toEqual({ principal: options.defaults.principal, strategy: options.defaults.strategy });
  await checkResult(editor(page), t);
  await editor(page).locator('details.ms-trades > summary').click();
  await expect(editor(page).locator('.ms-trade').first()).toBeVisible();
  await shot(page, 'live-result-1366');
  await editor(page).getByLabel('策略名稱').fill('QA 真實資料');
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  expect(JSON.parse((await getStore(page))!).items).toHaveLength(1);

  await page.reload();
  await expect(tabs(page).getByRole('tab', { name: '總覽' })).toHaveAttribute('aria-selected', 'true');
  const picks = (await api<Picks>('POST', '/api/my-strategy/picks', { strategy: options.defaults.strategy })).body;
  note('今天的選股', `資料日 ${picks.dataDate}，符合資格 ${picks.eligibleCount}；偏多 ${picks.long.map((p) => p.code).join('、') || '0 檔'}`);
  const region = home.getByRole('region', { name: '今天的選股', exact: true });
  await expect(region.locator('.screener-meta')).toContainText(`資料日期 ${picks.dataDate}`);
  await expect(region).toContainText(PICKS_NOTE);
  const cards = region.getByRole('region', { name: '偏多選股' }).locator('.screener-card');
  if (picks.long.length) {
    await expect(cards).toHaveCount(picks.long.length);
    for (const [i, p] of picks.long.entries()) {
      await expect(cards.nth(i).locator('.symbol-main')).toHaveText(p.code);
      await expect(cards.nth(i).locator('.screener-fields')).toContainText(price(p.close));
      await expect(cards.nth(i).locator('.screener-fields')).toContainText(score(p.shortScore));
    }
  } else await expect(region).toContainText('今天沒有符合的股票');
  await checkResult(home.getByRole('region', { name: '模擬金額和走勢' }), t);
  const ranking = home.getByRole('region', { name: '策略排行' });
  await ranking.scrollIntoViewIfNeeded();
  await expect(ranking.locator('tbody tr').filter({ hasText: 'QA 真實資料' })).toContainText(pct(t.result!.returnPct, true), { timeout: 300_000 });
  await expect(ranking.locator('tbody tr').filter({ hasText: '大盤（含股利）' })).toHaveCount(1);
  expect(tracked.overlaps).toEqual([]);
  await shot(page, 'live-home-saved-1366');
});

test('冒煙：375px', async ({ page }) => {
  watchConsole(page, errors);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  expect(await pageOverflow(page), '總覽（沒存過）').toBeLessThanOrEqual(0);
  await shot(page, 'live-home-new-375');
  await mainTab(page, '我的策略');
  await runTrialInPage(page);
  expect(await pageOverflow(page), '我的策略').toBeLessThanOrEqual(0);
  await shot(page, 'live-result-375');
  await editor(page).getByRole('button', { name: '儲存', exact: true }).click();
  await mainTab(page, '總覽');
  await expect(overview(page).getByRole('region', { name: '模擬金額和走勢' }).getByRole('region', { name: '試算結果' })).toBeVisible({ timeout: 300_000 });
  expect(await pageOverflow(page), '總覽（存過）').toBeLessThanOrEqual(0);
  await shot(page, 'live-home-saved-375');
});

test('console 沒有 error', () => {
  expect(errors, errors.join('\n')).toEqual([]);
});
