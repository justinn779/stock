// 事先推算關鍵案例的預期答案（不需要測試環境）：node mystrategy-ui/precompute.ts
// 輸出大盤走勢與幾組策略今天的選股，寫進 qa-report 當作對照。
import { at } from '../strategy/fixtures.ts';
import { benchPct, expectedPicks, FRIDAY, prepare, TRIAL_DAYS } from './fixtures.ts';
import { CASES } from './cases.ts';

const d = prepare();
const from = at(FRIDAY, -TRIAL_DAYS);
console.log(`資料日 ${FRIDAY}，第一個選股日（推測）${from}`);
console.log(`大盤 ${from} ${d.index.get(from)} → ${FRIDAY} ${d.index.get(FRIDAY)}：${benchPct(d, from, FRIDAY).toFixed(4)}%，10 萬 → ${Math.round(100_000 * (1 + benchPct(d, from, FRIDAY) / 100))}`);
console.log(`符合資格 ${d.oracle.eligible(FRIDAY).length} 檔`);
for (const [name, s] of Object.entries(CASES)) {
  for (const dir of ['LONG', 'SHORT'] as const) {
    const list = expectedPicks(d, FRIDAY, s, dir);
    if (s.direction === 'BOTH' || s.direction === dir) console.log(`${name} ${dir}：${list.map((p) => `${p.rank}.${p.code} ${p.close} ${p.shortScore.toFixed(2)}`).join('、') || '（0 檔）'}`);
  }
}
