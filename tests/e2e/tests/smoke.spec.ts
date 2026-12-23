import { expect, test } from '@playwright/test';

// 需求 002-test-baseline 的驗收條件 A3～A6。要在全新的 QA 環境上跑。
const BUILT_IN = ['2330', '2317', 'AAPL', 'TSLA'];
const ADDED = '2454';

interface ScoreResponse {
  code: string;
  horizons: { horizon: string; score: number; dimensions: { rationale: string }[] }[];
}

test('開首頁 → 搜尋並加入自選股 → 看到評分卡', async ({ page }, testInfo) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`${msg.text()} @ ${msg.location().url}`);
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  const rows = page.locator('.watchlist-row');
  const row = (code: string) => rows.filter({ hasText: code });

  await test.step('A3 首頁與內建自選股', async () => {
    await page.goto('/');
    await page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name: '個股', exact: true }).click(); // 007-3：第一頁是總覽
    await expect(page.getByRole('heading', { name: '台美股儀表板' })).toBeVisible();
    await expect(rows).toHaveCount(BUILT_IN.length);
    for (const code of BUILT_IN) await expect(row(code)).toHaveCount(1);
  });

  const scoreResponse = page.waitForResponse(
    (res) => res.url().includes(`/api/scoring/${ADDED}?market=TW`),
    { timeout: 60_000 },
  );
  // 前面步驟若先失敗，避免這個 promise 變成 unhandled rejection 蓋掉真正的錯誤
  scoreResponse.catch(() => {});
  let addedAt = 0;

  await test.step('A4 搜尋並加入 2454', async () => {
    await page.getByLabel('搜尋代碼或名稱').fill(ADDED);
    const result = page.locator('.global-search-popover .symbol-search-result', { hasText: ADDED });
    await expect(result).toContainText('聯發科');
    await expect(result).not.toContainText('追蹤中');
    addedAt = Date.now();
    await result.click();
    await expect(rows).toHaveCount(BUILT_IN.length + 1);
    for (const code of [...BUILT_IN, ADDED]) await expect(row(code)).toHaveCount(1);
  });

  await test.step('A5 評分卡切換成 2454', async () => {
    const response = await scoreResponse;
    expect(response.status()).toBe(200);
    const body = (await response.json()) as ScoreResponse;
    expect(body.code).toBe(ADDED);

    // 評分卡本身不顯示代號：用標頭、清單選取項目與 API 回應內容一起確認
    await expect(page.locator('.stock-header-code')).toHaveText(ADDED);
    await expect(row(ADDED).locator('.watchlist-row-main')).toHaveAttribute('aria-current', 'true');

    const panel = page.locator('.standard-score-panel');
    const short = body.horizons.find((h) => h.horizon === 'SHORT')!;
    const score = `${short.score >= 0 ? '+' : ''}${short.score.toFixed(2)}`;
    await expect(panel.locator('.score-summary-value')).toHaveText(score);
    await expect(panel.locator('.score-dimension-rationale')).toHaveText(
      short.dimensions.map((d) => d.rationale),
    );
    await expect(panel.locator('.skeleton')).toHaveCount(0);
    await expect(page.locator('.error-banner')).toHaveCount(0);
    await expect(page.locator('.freshness-note')).toHaveCount(0);

    const elapsed = Date.now() - addedAt;
    expect(elapsed).toBeLessThan(60_000);
    const shown = `分數 ${score}；各面向說明：${short.dimensions.map((d) => d.rationale).join('、')}；加入後 ${elapsed} ms`;
    testInfo.annotations.push({ type: 'A5', description: shown });
    console.log(`A5 實際顯示：${shown}`);
  });

  await test.step('A6 console 沒有 error', async () => {
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: testInfo.outputPath('a5-score-card.png'), fullPage: true });
    expect(consoleErrors, consoleErrors.join('\n')).toEqual([]);
  });
});
