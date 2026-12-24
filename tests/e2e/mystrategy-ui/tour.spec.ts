import { expect, test, type Page } from '@playwright/test';
import { mainTab, pageOverflow, tabs, watchConsole } from './ui.ts';

// 007-2、007-3 的回歸（PM 指示依影響面）：每個主分頁與子分頁都找得到主要元素、切換正常、375px 不會整頁左右捲動、
// console 沒有 error。數字的回歸（003／004／006／010）這次不跑。用目前開著的環境，不寫入資料。
const errors: string[] = [];

async function subTab(page: Page, name: string) {
  const tab = page.getByRole('tablist', { name: '每日選股分頁' }).getByRole('tab', { name, exact: true });
  await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

for (const width of [1366, 375]) {
  test(`巡覽 ${width}px`, async ({ page }) => {
    watchConsole(page, errors);
    await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
    await page.goto('/');
    await expect(tabs(page).getByRole('tab')).toHaveText(['總覽', '個股', '每日選股', '我的策略', '條件通知']);
    const problems: string[] = [];
    const check = async (name: string) => {
      await page.waitForTimeout(500);
      const o = await pageOverflow(page);
      if (o > 0) problems.push(`${name} 整頁超出 ${o}px`);
      await page.screenshot({ path: test.info().outputPath(`tour-${name}-${width}.png`), fullPage: true });
    };
    await expect(page.getByRole('tabpanel', { name: '總覽' }).locator('.ov-panel')).toBeVisible();
    await expect(page.getByRole('tabpanel', { name: '總覽' }).getByRole('button').first()).toBeVisible({ timeout: 30_000 });
    await check('overview');
    await mainTab(page, '個股');
    await expect(page.locator('.watchlist-row').first()).toBeAttached({ timeout: 30_000 }); // 008：375px 自選股預設收合
    await expect(page.locator('.standard-score-panel')).toBeVisible();
    await check('stock');
    await mainTab(page, '每日選股');
    await expect(page.locator('.screener-panel').getByRole('heading', { name: /每日選股/ })).toBeVisible();
    for (const name of ['今日清單', '歷史結果', '選股策略']) { await subTab(page, name); await check(`screener-${name}`); }
    await mainTab(page, '我的策略');
    await expect(page.locator('.ms-panel').getByRole('button', { name: '試算', exact: true })).toBeVisible({ timeout: 30_000 });
    await check('mystrategy');
    await mainTab(page, '條件通知');
    await expect(page.locator('.smart-order-panel').getByRole('heading', { name: /條件通知/ })).toBeVisible();
    await check('alerts');
    await mainTab(page, '總覽');
    await expect(page.getByRole('tabpanel', { name: '總覽' })).toBeVisible();
    if (width < 500) {
      const tops = await tabs(page).getByRole('tab').evaluateAll((es) => es.map((e) => Math.round(e.getBoundingClientRect().top)));
      expect(new Set(tops).size, '主分頁一列').toBe(1);
    }
    expect(problems).toEqual([]);
  });
}

test('console 沒有 error', () => {
  expect(errors, errors.join('\n')).toEqual([]);
});
