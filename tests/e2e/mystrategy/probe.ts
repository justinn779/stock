// 不是測試：印出推算的結果，確認每個案例真的有要驗的特性。node mystrategy/probe.ts
import { CASES } from './cases.ts';
import { COST, data, TRIAL_DAYS } from './fixtures.ts';
import { features } from './features.ts';
import { FRIDAY } from '../strategy/fixtures.ts';

const d = data();
console.log('鎖死', d.locked, '事件', d.events.map((e) => `${e.date} ${e.code} ${e.type}`).join('; '));
for (const c of CASES) {
  const r = d.oracle.run(FRIDAY, TRIAL_DAYS, c.strategy, c.principal, COST);
  console.log(c.name, JSON.stringify({ final: Math.round(r.finalValue), ret: r.returnPct.toFixed(2), closed: r.closedTrades, open: r.openTrades,
    exits: r.exitCounts, skipped: r.skipped, mdd: r.maxDrawdownPct.toFixed(2), bench: r.benchmark.returnPct.toFixed(2), features: features(d.oracle, c, r) }));
}
