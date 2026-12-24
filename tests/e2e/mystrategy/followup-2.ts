import { execFileSync } from 'node:child_process';
import { BASE, get, setTime } from '../screener/env.ts';
import { FRIDAY, TRIAL_DAYS } from './fixtures.ts';
import { V1_INPUT } from './oracle.ts';
process.env.STOCKWASH_LAB_TRIAL_DAYS = String(TRIAL_DAYS);
setTime(`${FRIDAY}T22:40`);
const r = await fetch(`${BASE}/api/my-strategy/trials`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ principal: 1e8, strategy: V1_INPUT }) });
let t = (await r.json()) as { id: string; status: string; message?: string };
console.log('trial', r.status, t.status);
while (['QUEUED', 'RUNNING'].includes(t.status)) { await new Promise((x) => setTimeout(x, 500)); t = (await get<typeof t>(`/api/my-strategy/trials/${t.id}`)).body; }
console.log('trial done', t.status, t.message ?? '');
const log = execFileSync('docker', ['logs', 'stock-qa-app-1'], { encoding: 'utf8', maxBuffer: 1e8 });
console.log(log.split('\n').filter((l) => /11%|單日漲跌|AdjustmentCheck/.test(l)).map((l) => l.slice(0, 400)).join('\n') || '（沒有警告）');
