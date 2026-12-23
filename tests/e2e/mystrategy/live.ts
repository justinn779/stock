// 007-1 真實資料快速檢查（不是 Playwright 測試）：node mystrategy/live.ts
// 需要 QA_SHA256；STOCK_BACKEND_DIR 預設 ../../../stock-backend-007。會重建 QA 環境（資料庫清空），結束後不關閉。
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { V1_INPUT } from './oracle.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BACKEND = process.env.STOCK_BACKEND_DIR ?? path.resolve(HERE, '../../../../stock-backend-007');
const BASE = 'http://localhost:18080', TOKEN = { Authorization: 'Bearer qa-local-trigger' };
const jarDir = path.join(BACKEND, 'dist', process.env.QA_ID ?? '007-1');
const log: string[] = [];
const say = (s: string) => { const line = `${new Date().toLocaleTimeString('zh-TW', { hour12: false })} ${s}`; console.log(line); log.push(line); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const files = ['-f', 'docker-compose.qa.yml', '-f', path.join(HERE, 'docker-compose.real.yml')];
const compose = (...args: string[]) => execFileSync('docker', ['compose', ...files, ...args], { cwd: BACKEND, stdio: 'inherit', env: { ...process.env, QA_JAR_DIR: jarDir } });
const mem = () => execFileSync('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}', 'stock-qa-app-1'], { encoding: 'utf8' }).trim();
const sql = (q: string) => { try { return execFileSync('docker', ['exec', 'stock-qa-postgres-1', 'psql', '-U', 'stockwash', '-d', 'stockwash_qa', '-tAc', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch { return '?'; } };
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => null) as any };
}

const sha = createHash('sha256').update(readFileSync(path.join(jarDir, 'app.jar'))).digest('hex');
if (sha !== process.env.QA_SHA256?.toLowerCase()) throw new Error(`jar SHA-256 不符：${sha}`);
compose('down', '-v', '--remove-orphans');
compose('up', '-d');
for (let i = 0; i < 120; i++) { if ((await call('GET', '/api/symbols').catch(() => ({ status: 0 }))).status === 200) break; await wait(2000); }
say(`環境就緒，記憶體 ${mem()}`);
let peak = 0;
const sample = setInterval(() => { try { const m = mem(); const v = parseFloat(m); const mib = m.includes('GiB') ? v * 1024 : v; if (mib > peak) peak = mib; } catch { /* 重啟中 */ } }, 10_000);

const t0 = Date.now();
const run = await call('POST', '/api/screener/runs', undefined, TOKEN);
say(`觸發每日選股 ${run.status} ${JSON.stringify(run.body)}`);
for (;;) {
  await wait(15_000);
  const r = await call('GET', `/api/screener/runs/${run.body.id}`, undefined, TOKEN);
  if (r.body?.status !== 'RUNNING') { say(`每日選股 ${r.body?.status}（${((Date.now() - t0) / 60000).toFixed(1)} 分）${r.body?.failedSource ?? ''}`); break; }
}
// 等快照：試算回 503 代表還沒好
const t1 = Date.now();
let first: any;
for (;;) {
  first = await call('POST', '/api/my-strategy/trials', { principal: 100_000_000, strategy: V1_INPUT });
  if (first.status !== 503) break;
  if (Date.now() - t1 > 60 * 60_000) { say('60 分鐘仍 503'); break; }
  await wait(15_000);
}
say(`快照完成到可試算：${((Date.now() - t1) / 60000).toFixed(1)} 分；第一次試算 ${first.status} ${first.body?.status}`);
const t2 = Date.now();
let trial = first.body;
while (trial && ['QUEUED', 'RUNNING'].includes(trial.status)) { await wait(500); trial = (await call('GET', `/api/my-strategy/trials/${trial.id}`)).body; }
say(`第一次試算 ${trial?.status}：${(Date.now() - t2) / 1000} 秒（含載入），dataDate ${trial?.dataDate}`);
if (trial?.result) {
  const r = trial.result;
  say(`v1：${r.from}～${r.to}，已賣出 ${r.closedTrades}、平均 ${r.avgNetReturnPct?.toFixed(3)}%、成功率 ${r.successRate?.toFixed(1)}%、期末 ${Math.round(r.finalValue)}（${r.returnPct.toFixed(2)}%），大盤 ${r.benchmark.name} ${r.benchmark.returnPct.toFixed(2)}%`);
  say(`結論：${r.conclusion}`);
  say(`提醒：${r.reminders.map((x: any) => x.code).join('、')}`);
}
const t3 = Date.now();
const second = await call('POST', '/api/my-strategy/trials', { principal: 1_000_000, strategy: { ...V1_INPUT, exit: { ...V1_INPUT.exit, maxHoldingDays: 5 }, skipLimitLocked: true } });
let t = second.body;
while (t && ['QUEUED', 'RUNNING'].includes(t.status)) { await wait(200); t = (await call('GET', `/api/my-strategy/trials/${t.id}`)).body; }
say(`第二次試算（快照已在記憶體）${t?.status}：${(Date.now() - t3) / 1000} 秒；期末 ${Math.round(t?.result?.finalValue)}`);
// 004 比對：每週調整的 v1 逐筆（真實資料 20 天，等價於 STOCKWASH_STRATEGY_BACKTEST_DAYS 預設的情況不一定相同，只記錄）
say(`公司事件 ${sql('SELECT count(*) FROM corporate_event')} 筆、快照 ${sql('SELECT count(*) FROM strategy_snapshot')} 天、快照表 ${sql("SELECT pg_size_pretty(pg_total_relation_size('strategy_snapshot'))")}、資料庫 ${sql("SELECT pg_size_pretty(pg_database_size('stockwash_qa'))")}`);
say(`報酬指數 ${sql("SELECT count(*) || ' 天，' || min(trade_date) || '～' || max(trade_date) FROM index_price_history WHERE index_code = 'TAIEX_TR'")}`);
clearInterval(sample);
say(`記憶體：取樣最高 ${peak.toFixed(1)} MiB；現在 ${mem()}；OOM/重啟 ${execFileSync('docker', ['inspect', '-f', '{{.State.OOMKilled}} {{.RestartCount}}', 'stock-qa-app-1'], { encoding: 'utf8' }).trim()}`);
const appLog = execFileSync('docker', ['logs', 'stock-qa-app-1'], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
const errors = appLog.split('\n').filter((l) => / (ERROR|WARN) /.test(l));
say(`log ERROR/WARN ${errors.length} 行`);
writeFileSync(path.join(HERE, '../test-results/mystrategy-live.txt'), [...log, '', ...errors.slice(0, 80)].join('\n'));
