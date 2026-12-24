// 007 上線後小修正（stock-backend PR 16）的 e2e 抽查：node mystrategy/followup.ts
// 1. 試算條件數值超出範圍 → 400，訊息帶條件名稱與範圍
// 2. 中途第一次成交的股票，前 5 個交易日不做 11% 檢查，第 6 天起照常
// 3. 日線不足時，快照訊息說明可用交易日
// 4. 每日選股後自動的快照（平日 21:30 後只算最新一天）正在跑時手動觸發：沿用同一筆，最後補齊
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { auth, BASE, get, setTime, up } from '../screener/env.ts';
import { post, runDaily } from '../strategy/checks.ts';
import { at, data, FRIDAY, save, TRIAL_DAYS } from './fixtures.ts';
import { V1_INPUT } from './oracle.ts';

const out: string[] = [];
const say = (s: string) => { console.log(s); out.push(s); };
const appLog = () => execFileSync('docker', ['logs', 'stock-qa-app-1'], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
interface SnapshotRun { id: number; status: string; message: string | null }

Object.assign(process.env, { STOCKWASH_LAB_TRIAL_DAYS: String(TRIAL_DAYS), STOCKWASH_LAB_LIMIT_PER_MINUTE: '1000',
  STOCKWASH_LAB_LIMIT_PER_HOUR: '1000', STOCKWASH_LAB_LIMIT_GLOBAL_PER_HOUR: '1000' });

// 新上市：9901 在選股日前 10 個交易日第一次成交。第 1、3 天（不檢查期間）各漲 30%，第 5 天（索引差 5，照常檢查）再漲 30%
const NEW = '9901';
const first = at(FRIDAY, -10);
const folder = save(data('base'));
appendFileSync(path.join(folder, 'stocks.csv'), `${NEW},新上市測試,TWSE\n`);
let close = 50;
const moves = new Map([[1, 1.3], [3, 1.3], [5, 1.3]]);
const rows: string[] = [];
for (let i = 0; i <= 10; i++) {
  close = Math.round(close * (moves.get(i) ?? 1.01) * 100) / 100;
  rows.push(`${at(first, i)},${NEW},${close},${close},${close},${close},1000000,${Math.round(close * 1e6)}`);
}
const prices = path.join(folder, 'prices.csv');
writeFileSync(prices, readFileSync(prices, 'utf8').replace(/\n?$/, '\n') + rows.join('\n') + '\n');
say(`9901 第一次成交 ${first}；漲 30% 的日子 ${[1, 3, 5].map((i) => at(first, i)).join('、')}（第 5 天應該要警告）`);

up(`${FRIDAY}T22:07`, folder, '007-followup');
await runDaily(FRIDAY);
// 4. 每日選股剛結束，自動的快照應該正在跑：手動觸發
const manual = await post<SnapshotRun>('/api/my-strategy/snapshot-runs', undefined, auth);
say(`4. 選股完成後立刻手動觸發：${manual.status} ${JSON.stringify(manual.body)}`);
let run = manual.body;
while (run.status === 'RUNNING') { await sleep(1_000); run = (await get<SnapshotRun>(`/api/my-strategy/snapshot-runs/${run.id}`, auth)).body; }
say(`4. 結束：#${run.id} ${run.status} ${run.message}`);
const again = await post<SnapshotRun>('/api/my-strategy/snapshot-runs', undefined, auth);
say(`4. 再觸發一次：${again.status} ${again.body.status} ${again.body.message}`);
const count = execFileSync('docker', ['exec', 'stock-qa-postgres-1', 'psql', '-U', 'stockwash', '-d', 'stockwash_qa', '-tAc',
  "SELECT count(*) FROM information_schema.tables WHERE table_name LIKE '%snapshot%'"], { encoding: 'utf8' }).trim();
say(`4. snapshot 相關表 ${count} 個`);

// 2. 11% 警告
const warns = appLog().split('\n').filter((l) => l.includes('11%') || l.includes('還原後單日漲跌'));
say(`2. 11% 警告：\n${warns.map((l) => l.slice(0, 300)).join('\n') || '（沒有）'}`);

// 1. 範圍
const { body: options } = await get<unknown>('/api/my-strategy/options');
const text = JSON.stringify(options);
const rsi = /"RSI14"/.test(text) ? "RSI14" : null;
say(`1. RSI 的條件代號：${rsi}`);
const res = await fetch(`${BASE}/api/my-strategy/trials`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ principal: 1_000_000, strategy: { ...V1_INPUT, conditions: { logic: 'AND', items: [{ indicatorKey: rsi, operator: 'GT', value: 1000 }] }, exit: { ...V1_INPUT.exit, conditionsFail: false } } }) });
say(`1. RSI 1000：${res.status} ${await res.text()}`);

// 3. 試算天數回到預設 250：日線不夠 251 天
delete process.env.STOCKWASH_LAB_TRIAL_DAYS;
setTime(`${FRIDAY}T22:30`);
const short = await post<SnapshotRun>('/api/my-strategy/snapshot-runs', undefined, auth);
let s = short.body;
while (s.status === 'RUNNING') { await sleep(1_000); s = (await get<SnapshotRun>(`/api/my-strategy/snapshot-runs/${s.id}`, auth)).body; }
say(`3. 預設 250 天：${short.status} → #${s.id} ${s.status} ${s.message}`);
writeFileSync('test-results/followup.txt', out.join('\n') + '\n');
