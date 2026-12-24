// 操作 QA 的固定資料環境（stock-backend 的 scripts/qa-env.ps1 與假來源服務）。
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';
import { FIXTURES } from './oracle.ts';

export const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:18080';
const SOURCES = process.env.E2E_SOURCES_URL ?? 'http://localhost:18081';
const BACKEND = process.env.STOCK_BACKEND_DIR
  ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../stock-backend');
const TOKEN = 'qa-local-trigger'; // 只存在於本機測試環境，寫在 stock-backend 的 docker-compose.qa.yml

function script(...args: string[]) {
  // Windows 用內建的 Windows PowerShell，其他平台（GitHub Actions）用 pwsh
  execFileSync(process.platform === 'win32' ? 'powershell.exe' : 'pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/qa-env.ps1', ...args],
    { cwd: BACKEND, stdio: ['ignore', 'inherit', 'inherit'], timeout: 420_000 });
}

export function up(now: string, fixtures = FIXTURES, id = '003') {
  const sha = process.env.QA_SHA256;
  if (!sha) throw new Error('請設定 QA_SHA256（PM 給的 jar SHA-256）');
  script('-Action', 'up', '-Id', process.env.QA_ID ?? id, '-Sha256', sha, '-Fixtures', fixtures, '-Now', now);
}
export const setTime = (now: string) => script('-Action', 'time', '-Now', now);

export interface Fault { source: string; date?: string; mode: string }
async function control<T>(action: string, body?: unknown): Promise<T> {
  const res = await fetch(`${SOURCES}/__control/${action}`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) });
  expect(res.status, `假來源服務 ${action}`).toBe(200);
  return (await res.json()) as T;
}
export const setFaults = (faults: Fault[]) => control('faults', faults);
export const requestCounts = () => control<Record<string, number>>('requests');
export interface Message { text: string; delivered: boolean }
export const messages = () => control<Message[]>('messages');

export interface Run {
  id: number; dataDate: string; status: string; step: string; failedSource: string | null; notification: string;
}
export const auth = { Authorization: `Bearer ${TOKEN}` };
const FRESH = { Connection: 'close' }; // app 會重啟，沿用舊連線會 ECONNRESET

export async function get<T>(url: string, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(BASE + url, { headers: { ...headers, ...FRESH } });
  return { status: res.status, body: (await res.json()) as T };
}

export async function trigger(): Promise<Run> {
  const res = await fetch(`${BASE}/api/screener/runs`, { method: 'POST', headers: { ...auth, ...FRESH } });
  expect([200, 202]).toContain(res.status);
  return (await res.json()) as Run;
}

/** 觸發並等到這次工作結束；清單已發布時也等推播有結果。 */
export async function run(timeoutMs = 300_000): Promise<Run> {
  let current = await trigger();
  const deadline = Date.now() + timeoutMs;
  while (current.status === 'RUNNING' || (current.status === 'COMPLETED' && current.notification === 'PENDING')) {
    if (Date.now() > deadline) throw new Error(`逾時：${JSON.stringify(current)}`);
    await new Promise((r) => setTimeout(r, 500));
    const { status, body } = await get<Run>(`/api/screener/runs/${current.id}`, auth);
    expect(status).toBe(200);
    current = body;
  }
  return current;
}
