import { expect, test } from '@playwright/test';

// 2330（台積電）保證存在於前端內建的台股參考清單（frontend/src/data/twSymbols.json），
// 不需要真的連到任何外部資料來源就能被全域搜尋找到。
const SYMBOL_CODE = '2330';

test('首頁載入無 console error，搜尋加入自選股後評分卡正確顯示', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    consoleErrors.push(err.message);
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: '台美股儀表板' })).toBeVisible();
  await expect(page.getByText('還沒有追蹤任何標的')).toBeVisible();

  const searchInput = page.getByLabel('搜尋代碼或名稱');
  await searchInput.click();
  await searchInput.fill(SYMBOL_CODE);

  const result = page.locator('.symbol-search-result', { hasText: SYMBOL_CODE }).first();
  await expect(result).toBeVisible();
  await result.click();

  const watchlistRow = page.locator('.watchlist-row', { hasText: SYMBOL_CODE });
  await expect(watchlistRow).toBeVisible();

  const scoreValue = page.locator('.standard-score-panel .score-summary-value');
  await expect(scoreValue).toHaveText(/^[+-]\d+\.\d{2}$/);

  expect(consoleErrors, `頁面出現未預期的 console error：\n${consoleErrors.join('\n')}`).toEqual([]);
});
