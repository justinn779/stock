// 需求 010 的測試環境：固定資料環境＋四個報價來源＋會前進的時間。
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { BASE, get } from '../screener/env.ts';
import { DAILY, STOCKS, type Code } from './cases.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = process.env.STOCK_BACKEND_DIR ?? path.resolve(HERE, '../../../../stock-backend');
const CONTROL = `${process.env.E2E_SOURCES_URL ?? 'http://localhost:18081'}/__control`;
const FIXTURES = path.join(HERE, 'fixtures');

export type Source = 'FUGLE' | 'TWSE_MIS' | 'YAHOO' | 'ALPACA';
export type Status = 'OK' | 'STALE' | 'MISMATCH' | 'CLOSED' | 'NO_DATA';
export interface Quote {
  symbol: string; market: string; nameZh: string | null; nameEn: string | null; price: number | null; change: number | null;
  changePct: number | null; referencePrice: number | null; referenceType: string | null; tradeDate: string | null; ts: string | null;
  fetchedAt: string | null; source: Source | 'DAILY_CLOSE' | null; checkSource: Source | null; deviationPct: number | null; status: Status;
}
export interface Request { source: Source; codes: string[]; at: number }
type Mode = 'ok' | 'error' | 'hang' | number;
export type Bodies = Partial<Record<Source | 'US_DAILY', Record<string, unknown>>>;

export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- 環境 ----

function compose(now: string, ...args: string[]) {
  const files = ['docker-compose.qa.yml', 'docker-compose.qa.fixtures.yml', path.join(HERE, 'docker-compose.quotes.yml')];
  execFileSync('docker', ['compose', ...files.flatMap((f) => ['-f', f]), ...args], {
    cwd: BACKEND, stdio: ['ignore', 'ignore', 'inherit'], timeout: 300_000,
    env: { ...process.env, QA_JAR_DIR: path.join(BACKEND, 'dist', process.env.QA_ID ?? '010'), QA_FIXTURES_DIR: FIXTURES,
      QA_QUOTES_DIR: HERE, QA_FIXED_NOW: now },
  });
}
async function ready() {
  await expect.poll(async () => fetch(`${BASE}/api/symbols`).then((r) => r.status, () => 0), { timeout: 240_000, intervals: [2_000] }).toBe(200);
}

/** 台股日線、清單，只有收盤價有意義。只寫到 lastDay：來源的整月查詢會回傳檔案裡的每一天，不能讓後端看到未來。 */
export function writeFixtures(lastDay: string) {
  mkdirSync(FIXTURES, { recursive: true });
  const save = (name: string, rows: (string | number)[][]) => writeFileSync(path.join(FIXTURES, `${name}.csv`), `${rows.map((r) => r.join(',')).join('\n')}\n`);
  save('stocks', [['code', 'name', 'exchange'], ...STOCKS.filter((s) => s.market === 'TW').map((s) => [s.code, s.nameZh, s.exchange!])]);
  save('prices', [['date', 'code', 'open', 'high', 'low', 'close', 'volume', 'amount'],
    ...Object.entries(DAILY).flatMap(([code, days]) => days.filter(([day]) => day <= lastDay).map(([day, close]) => [day, code, close, close, close, close, 1_000_000, close * 1_000_000]))]);
  // 報價不使用這些資料，但「更新」會抓，缺少時會有無關的重試
  save('institutional', [['date', 'code', 'foreign', 'trust', 'dealer'], ['2026-12-01..2026-12-22', '2330', 1000, 0, 0]]);
}

export async function up(now: string, lastDay: string) {
  const expected = process.env.QA_SHA256?.toLowerCase();
  if (!expected) throw new Error('請設定 QA_SHA256（PM 給的 jar SHA-256）');
  const jar = path.join(BACKEND, 'dist', process.env.QA_ID ?? '010', 'app.jar');
  const { createHash } = await import('node:crypto'), { readFileSync } = await import('node:fs');
  expect(createHash('sha256').update(readFileSync(jar)).digest('hex'), 'jar 的 SHA-256').toBe(expected);
  writeFixtures(lastDay);
  compose(now, 'down', '-v', '--remove-orphans');
  compose(now, 'up', '-d');
  await ready();
}
/** 只重建後端，資料庫和假來源保留。也會驗到最新報價從資料庫載入。 */
export async function jump(now: string) {
  compose(now, 'up', '-d', '--no-deps', 'app');
  await ready();
}
/** 換時間並清掉已存的報價。時間會往回跳時一定要用這個，不然資料庫裡會有「未來」的報價。 */
export async function restart(now: string) {
  execFileSync('docker', ['stop', 'stock-qa-app-1'], { stdio: 'ignore', timeout: 60_000 });
  sql('DELETE FROM clean_quotes');
  await jump(now);
}
export const sql = (text: string) => execFileSync('docker', ['exec', 'stock-qa-postgres-1', 'psql', '-U', 'stockwash', '-d', 'stockwash_qa', '-tAc', text], { encoding: 'utf8' }).trim();
export const appLog = () => execFileSync('docker', ['logs', 'stock-qa-app-1'], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });

/** 自選股剛好是這些。內建的 4 檔不需要時會移除。 */
export async function track(codes: Code[]) {
  const { body } = await get<{ code: string; market: string }[]>('/api/symbols');
  for (const s of body) if (!codes.includes(s.code as Code)) await fetch(`${BASE}/api/symbols/${s.market}/${s.code}`, { method: 'DELETE' });
  for (const code of codes) if (!body.some((s) => s.code === code)) {
    const { market, nameZh, nameEn } = STOCKS.find((s) => s.code === code)!;
    const res = await fetch(`${BASE}/api/symbols`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, market, nameZh, nameEn }) });
    expect(res.status, `加入 ${code}`).toBeLessThan(300);
  }
}

// ---------------------------------------------------------------- 假來源 ----

async function control(body: unknown): Promise<Request[]> {
  const res = await fetch(`${CONTROL}/quotes`, { method: 'POST', body: JSON.stringify(body) });
  expect(res.status).toBe(200);
  return (await res.json()) as Request[];
}
export const setBodies = (bodies: Bodies) => control({ bodies });
export const setModes = (modes: Partial<Record<Source, Mode>>) => control({ modes });
export const clearRequests = () => control({ clearLog: true });
export const requests = async () => (await (await fetch(`${CONTROL}/quotes`)).json()) as Request[];

/** 台股每一檔都問過 MIS（一批一次），所以 MIS 的請求次數就是抓了幾輪。 */
export const rounds = async (source: Source) => (await requests()).filter((r) => r.source === source);

// ---------------------------------------------------------------- 讀取 ----

export async function quotes(): Promise<Map<string, Quote>> {
  const { status, body } = await get<Quote[]>('/api/quotes');
  expect(status).toBe(200);
  return new Map(body.map((q) => [q.symbol, q]));
}
/** 台股日線寫進資料庫。 */
export async function loadDaily(lastDay: string) {
  writeFixtures(lastDay);
  await wait(2_000); // 假來源每秒最多重讀一次檔案
  expect((await get('/api/price/run')).status).toBe(200);
}
/** 觸發背景補抓，等到每一檔都抓過至少一次。 */
export async function settle(source: Source, count = 1, timeout = 90_000) {
  await expect.poll(async () => { await quotes(); return (await rounds(source)).length; }, { timeout, intervals: [1_000] }).toBeGreaterThanOrEqual(count);
  await wait(3_000); // 等這一輪寫完
}
