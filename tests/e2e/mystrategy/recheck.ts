// 不是測試：用上一輪存下的 trial.json 和目前的推算重新比對（不需要 Docker）。node mystrategy/recheck.ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { CASES } from './cases.ts';
import { COST, data, TRIAL_DAYS } from './fixtures.ts';
import { FRIDAY } from '../strategy/fixtures.ts';
const d = data(), root = path.resolve('test-results/mystrategy');
for (const c of CASES) {
  const dir = readdirSync(root).find((n) => n.includes('L2') && n.includes(c.name.slice(0, 6).replace(/[ .]/g, '-')));
  if (!dir) { console.log('找不到', c.name); continue; }
  const { trial, trades } = JSON.parse(readFileSync(path.join(root, dir, 'trial.json'), 'utf8'));
  const e = d.oracle.run(FRIDAY, TRIAL_DAYS, c.strategy, c.principal, COST);
  const bad = trial.result.daily.filter((x: any, i: number) => Math.abs(x.value - e.daily[i].value) > 0.51);
  const k = (t: any) => `${t.dataDate}${t.direction}${t.rank}`;
  const tb = trades.filter((t: any) => { const x = e.trades.find((y) => k(y) === k(t)); return !x || x.shares !== t.shares || x.status !== t.status || x.exitReason !== t.exitReason || x.holdingDays !== t.holdingDays || Math.abs((x.netReturnPct ?? 0) - (t.netReturnPct ?? 0)) > 1e-4; });
  console.log(c.name, 'final', trial.result.finalValue, e.finalValue.toFixed(2), 'closed', trial.result.closedTrades, e.closedTrades, 'daily差', bad.length, bad[0]?.date ?? '', '逐筆差', tb.length, tb.slice(0, 2).map((t: any) => `${t.code} ${t.dataDate} ${t.status} ${t.exitReason} ${t.holdingDays} ${t.shares}`).join('; '));
}
