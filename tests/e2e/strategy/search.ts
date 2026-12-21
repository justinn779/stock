// 找種子用，不是測試。改了 fixtures.ts 的產生方式，原本的種子就不再符合，要重新執行：node strategy/search.ts
import { at, build, FRIDAY, SEEDS, SETTINGS, type Seeds, type Variant } from './fixtures.ts';
import { liveHits, paramKey, V1 } from './oracle.ts';

const tune = (v: Variant, s: Seeds) => { const b = build(v, s); return { b, r: b.oracle.tune(FRIDAY, SETTINGS, V1) }; };
const pattern = (r: ReturnType<typeof tune>['r']) => r.checks.map((c) => (c.passed ? 1 : 0)).join('');
const gaps = (r: ReturnType<typeof tune>['r']) => r.checks.slice(0, 3).every((c) => Math.abs(c.candidateValue! - c.referenceValue!) > 0.05);

function base(): Seeds {
  for (let market = 1; market < 400; market++) for (const target of [3, 5, 1]) for (let tuning = 1; tuning <= 2; tuning++) {
    const s = { ...SEEDS, market, target, tuning, validation: tuning };
    let found: ReturnType<typeof tune>;
    try { found = tune('base', s); } catch { continue; } // 選出的全部停牌：避開
    const { b, r } = found;
    if (!r.candidate || paramKey(r.candidate.params) !== paramKey(b.target)) continue;
    const others = r.ranked.filter((c) => paramKey(c.params) !== paramKey(b.target)).map((c) => c.tuning.avgNetReturnPct!);
    if (r.ranked.length !== 10 || r.candidate.tuning.avgNetReturnPct! - Math.max(...others, r.current.tuning.avgNetReturnPct!) < 0.05) continue;
    const none = r.days.tuning.some((d) => !b.oracle.select(d, 'SHORT', V1).length);
    const ex = [r.candidate.tuning, r.candidate.validation!].every((x) => x.excluded > 0);
    console.log(market, target, tuning, pattern(r), none, ex);
    if (pattern(r) === '1111' && gaps(r) && none && ex) return s;
  }
  throw new Error('base');
}
function variant(v: 'net' | 'control' | 'drawdown', s: Seeds, want: string): number {
  for (let seed = 1; seed < 600; seed++) { const { r } = tune(v, { ...s, [v]: seed }); if (pattern(r) === want && gaps(r)) return seed; }
  console.log(`${v}：找不到`); return 0;
}
function post(s: Seeds): number {
  for (let seed = 1; seed < 400; seed++) {
    const days = [1, 2, 3, 4, 5].map((i) => at(FRIDAY, i));
    const a = build('live50', { ...s, post: seed });
    const full = [...days, at(FRIDAY, 6)].every((d) => (['LONG', 'SHORT'] as const).every((x) => a.oracle.select(d, x, a.target, true).length === 5));
    if (!full) continue;
    const bad = liveHits(a.oracle, days, a.target), g = build('good', { ...s, post: seed }), fine = liveHits(g.oracle, days, g.target);
    const n = build('live49', { ...s, post: seed }), few = liveHits(n.oracle, days, n.target);
    if (bad.sample === 50 && few.sample === 49 && bad.hitRate < bad.controlRate - 5 && few.hitRate < few.controlRate - 5 && fine.hitRate > fine.controlRate + 5) return seed;
  }
  console.log('post：找不到'); return 0;
}
const s = base();
s.net = variant('net', s, '0111'); s.control = variant('control', s, '1011'); s.drawdown = variant('drawdown', s, '1101'); s.post = post(s);
console.log(JSON.stringify(s));
