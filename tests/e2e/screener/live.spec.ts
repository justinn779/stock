import { expect, test } from '@playwright/test';
import { fetchSignals } from './checks.ts';
import { get, run } from './env.ts';

// A1、A2 連真實來源（一般 QA 環境，不加 -Fixtures），晚上資料公布後執行：
//   E2E_LIVE=1 npx playwright test -c playwright.screener.config.ts live
test.skip(!process.env.E2E_LIVE, '需要 E2E_LIVE=1 和連真實來源的環境');

const json = async (url: string) => (await (await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } })).json()) as {
  tables: { title?: string; fields?: string[]; data?: string[][] }[];
};

test('A1、A2 真實資料', async () => {
  test.setTimeout(3 * 3_600_000);
  const done = await run(2.9 * 3_600_000);
  console.log(JSON.stringify(done));
  expect(done.status).toBe('COMPLETED');
  const list = await fetchSignals();
  const day = list.dataDate!;

  // 普通股：1～9 開頭的四位數字，91 開頭的是存託憑證；收盤價不是數字代表當天沒有成交
  const count = (rows: string[][], close: number) =>
    rows.filter((r) => /^(?!91)[1-9]\d{3}$/.test(r[0].trim()) && /\d/.test(r[close])).length;
  const twse = await json(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${day.replaceAll('-', '')}&type=ALLBUT0999&response=json`);
  const tpex = await json(`https://www.tpex.org.tw/www/zh-tw/afterTrading/dailyQuotes?date=${day.replaceAll('-', '/')}&type=EW&response=json`);
  const table = twse.tables.find((t) => t.title?.includes('每日收盤行情'))!;
  expect(list.scannedByMarket).toEqual({
    TWSE: count(table.data!, table.fields!.indexOf('收盤價')),
    TPEX: count(tpex.tables[0].data!, tpex.tables[0].fields!.findIndex((f) => f.trim() === '收盤')),
  });

  // 用證券名稱再查一次：代號規則若漏掉存託憑證，這裡會發現
  const receipts = table.data!.filter((r) => /^[1-9]\d{3}$/.test(r[0].trim()) && /DR$/.test(r[1].trim())).map((r) => r[0].trim());
  expect(receipts.filter((c) => !c.startsWith('91')), '不是 91 開頭的存託憑證').toEqual([]);

  const signals = [...list.long, ...list.short].slice(0, 5);
  expect(signals.length, '入選的不到 5 檔，其餘改用人工抽查').toBeGreaterThan(0);
  for (const s of signals) {
    const { body } = await get<{ dataDate: string; horizons: { horizon: string; score: number }[] }>(`/api/scoring/${s.code}?market=TW`);
    expect([s.code, body.dataDate, body.horizons.find((h) => h.horizon === 'SHORT')!.score]).toEqual([s.code, day, s.shortScore]);
  }
  console.log(JSON.stringify({ day, ...list.scannedByMarket, eligible: list.eligibleCount, checked: signals.map((s) => [s.code, s.shortScore]) }));
});
