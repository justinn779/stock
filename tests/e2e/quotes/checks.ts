import { expect, type Page } from '@playwright/test';
import type { Expected } from './cases.ts';
import type { Quote } from './env.ts';

const FIELDS = ['symbol', 'market', 'nameZh', 'nameEn', 'price', 'change', 'changePct', 'referencePrice', 'referenceType', 'tradeDate',
  'ts', 'fetchedAt', 'source', 'checkSource', 'deviationPct', 'status'];

export function checkQuote(actual: Quote | undefined, want: Expected, label: string) {
  expect(actual, `${label}：每檔都要有一筆`).toBeDefined();
  expect(Object.keys(actual!), `${label}：欄位不能省略`).toEqual(expect.arrayContaining(FIELDS));
  for (const old of ['confidence', 'sourceCount', 'maxDeviationPct']) expect(Object.keys(actual!)).not.toContain(old);
  expect.soft(actual, label).toMatchObject(want);
}

const number = (text: string) => { const m = text.replaceAll(',', '').match(/[-+]?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const signed = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(2)}`;

export async function openPage(page: Page, width = 1366) {
  await page.setViewportSize({ width, height: width < 500 ? 812 : 900 });
  await page.goto('/');
  await page.getByRole('tablist', { name: '主分頁' }).getByRole('tab', { name: '個股', exact: true }).click(); // 007-3：第一頁是總覽
  // 008 F4-1：小於 768px 自選股預設收合，先展開才看得到每一列
  if (width < 768) await page.getByRole('button', { name: '展開自選股清單' }).click();
  await expect(page.locator('.watchlist-row').first()).toBeVisible({ timeout: 30_000 });
}
export const row = (page: Page, code: string) => page.locator('.watchlist-row').filter({ has: page.locator('.watchlist-row-main', { hasText: code }) });

/** A2：自選股和個股標題的數字都和預期相同，兩邊的文字也一致。 */
export async function checkRow(page: Page, code: string, want: Expected, label: string, header: { text: RegExp; note?: string }) {
  const r = row(page, code);
  const price = want.price === null ? '—' : want.price!.toFixed(2);
  const pct = want.changePct === null ? '—' : `${signed(want.changePct!)}%`;
  await expect.soft(r.locator('.watchlist-row-price'), code).toHaveText(price);
  await expect.soft(r.locator('.watchlist-row-change'), code).toHaveText(pct);
  await expect.soft(r.locator('.watchlist-row-status'), code).toContainText(label);
  await r.locator('.watchlist-row-main').click();
  const h = page.locator('.stock-header');
  await expect.soft(page.locator('.stock-header-code')).toHaveText(code);
  await expect.soft(page.locator('.stock-header-price'), `${code} 標題`).toHaveText(price);
  const change = await page.locator('.stock-header-change').innerText();
  if (want.change === null) expect.soft(change, code).toContain('—');
  else {
    expect.soft(change, `${code} 標題漲跌`).toContain(signed(want.change!));
    expect.soft(change, `${code} 標題漲跌幅和自選股相同`).toContain(`(${pct})`);
    if (want.change === 0) expect.soft(change, '0 不能加「+」').not.toContain('+');
  }
  const noteLine = page.locator('.stock-header-quote-note');
  await expect.soft(noteLine, code).toHaveText(header.text);
  if (header.note) await expect.soft(noteLine, code).toContainText(header.note);
  else await expect.soft(noteLine, code).not.toContainText('以昨收計算');
  const warned = want.status === 'STALE' || want.status === 'MISMATCH';
  expect.soft(/quote-warning/.test((await noteLine.getAttribute('class')) ?? ''), `${code} 警示色`).toBe(warned);
  return number(await h.locator('.stock-header-price').innerText());
}

/** 列高一致、文字不和走勢圖重疊、沒有水平捲動、不再顯示網頁更新時間。 */
export async function checkLayout(page: Page) {
  const r = await page.evaluate(() => {
    const box = (e: Element) => e.getBoundingClientRect();
    const rows = [...document.querySelectorAll('.watchlist-row')];
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, heights: [...new Set(rows.map((x) => Math.round(box(x).height)))],
      overlap: rows.filter((x) => { const s = x.querySelector('.watchlist-row-spark'), q = x.querySelector('.watchlist-row-quote');
        return s && q && s.children.length > 0 && box(s).right > box(q).left + 1 && box(s).left < box(q).right; }).length };
  });
  expect.soft(r.overflow, '水平捲動').toBeLessThanOrEqual(0);
  expect.soft(r.heights, '列高一致').toHaveLength(1);
  expect.soft(r.overlap, '報價和走勢圖重疊').toBe(0);
  await expect.soft(page.locator('body')).not.toContainText('更新於');
  await expect.soft(page.locator('body')).toContainText('每 30 秒自動更新');
}
