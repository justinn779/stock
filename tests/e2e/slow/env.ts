// 把固定資料環境的假來源換成 slow-sources.py，用來控制每個請求多慢。
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = process.env.STOCK_BACKEND_DIR ?? path.resolve(HERE, '../../../../stock-backend');
const CONTROL = `${process.env.E2E_SOURCES_URL ?? 'http://localhost:18081'}/__control`;

export interface Rule { match: string; mode: 'delay' | 'drip' | 'hang'; seconds?: number }
export interface Entry { path: string; mode: string; start: number; end: 'sent' | 'client_closed' | null; seconds: number | null }

/** 在 start() 之後呼叫：只重建假來源，後端和資料庫不動。 */
export async function useSlowSources() {
  const files = ['docker-compose.qa.yml', 'docker-compose.qa.fixtures.yml', path.join(HERE, 'docker-compose.slow.yml')];
  execFileSync('docker', ['compose', ...files.flatMap((f) => ['-f', f]), 'up', '-d', '--no-deps', '--wait', 'sources'], {
    cwd: BACKEND, stdio: ['ignore', 'inherit', 'inherit'], timeout: 120_000,
    env: { ...process.env, QA_JAR_DIR: path.join(BACKEND, 'dist', process.env.QA_ID ?? '004'), QA_FIXED_NOW: 'unused',
      QA_FIXTURES_DIR: path.resolve(HERE, '../strategy/fixtures'), QA_SLOW_DIR: HERE },
  });
  // 容器起來不代表服務已經在聽（runner 上比較快就會碰到）：最多等 30 秒
  await expect.poll(async () => fetch(`${CONTROL}/slow`).then((r) => r.status, () => 0), { timeout: 30_000, intervals: [500] }).toBe(200);
  await setRules([]);
}

/** 更換規則並清空紀錄。已經在處理的請求不受影響。 */
export async function setRules(rules: Rule[]) {
  expect((await fetch(`${CONTROL}/slow`, { method: 'POST', body: JSON.stringify(rules) })).status).toBe(200);
}
export const entries = async () => (await (await fetch(`${CONTROL}/slow`)).json()) as Entry[];
export const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
