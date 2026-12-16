// 產生 fixtures/*.csv。案例都在下面的 CASES，改案例後執行：node screener/build-fixtures.ts
// 價格以「訊號日收盤 = 100」為單位設計，再乘上 k，所以門檻、目標價都能手算。
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FIXTURES, technical, weekdays } from './oracle.ts';

const HOLIDAYS = ['2026-04-03', '2026-04-06', '2026-05-01', '2026-06-19', '2026-09-25', '2026-10-09', '2026-12-15'];
const DAYS = weekdays('2026-03-02..2026-12-28', new Set(HOLIDAYS));
const A = '2026-12-11', B = '2026-12-14', C = '2026-12-16', F = '2026-12-18'; // 各案例的訊號日（12/15 休市）

/** 訊號日前的收盤走勢，最後一個是訊號日。前面補平盤 base。分數見 README「推算方式」。 */
const PATTERNS = {
  up: { base: 98, closes: [96, 97, 100] }, //  技術 +0.6667
  hotUp: { base: 97, closes: [98, 100] }, //  RSI 100，技術 +0.3333
  zeroUp: { base: 100, closes: [96, 96, 96, 96, 100, 101, 101, 101, 100] }, // 技術 0
  down: { base: 102, closes: [104, 103, 100] }, // 技術 -0.6667
  hotDown: { base: 103, closes: [102, 100] }, // RSI 0，技術 -0.3333
  zeroDown: { base: 100, closes: [104, 104, 104, 104, 100, 99, 99, 99, 100] }, // 技術 0
};

interface Case {
  code: string; name: string; ex: 'TWSE' | 'TPEX';
  day: string; pattern: keyof typeof PATTERNS; why: string;
  k?: number; // 價格倍數
  atr?: number; // 訊號日的 ATR14（收盤 100 時），預計漲跌幅 = atr / 2 %
  trExtra?: number; // 其中一天的 True Range 多加這麼多，讓平均除不盡
  amount?: number; amountLast?: number; // 每日成交金額、訊號日的成交金額
  ratio: number; // 訊號日法人買賣超金額占成交金額的比例；0 代表來源沒有列出這一檔
  yoy: number;
  listed?: number; // 到訊號日為止的上市天數
  halt?: number; // 訊號日前第幾個交易日停牌
  // 下一個交易日。價格是開盤價的百分比；minutes: [時間, 最高, 最低]
  next?: { open: number; close: number; minutes: [string, number, number][]; high?: number; low?: number; noMinutes?: true } | 'halt';
}

const CASES: Case[] = [
  // ---- 12/11 偏多：7 檔符合，只取 5 檔。代號順序和法人股數順序都刻意和正確答案相反 ----
  { code: '9802', name: '測多一', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.001, yoy: 20, why: '中期分數最高，法人比例卻最低 → 第 1',
    next: { open: 101, close: 101, minutes: [['09:42', 102.2, 100], ['11:00', 100, 97.5]] } }, // 先目標後停損 → 成功
  { code: '8069', name: '測多二', ex: 'TPEX', day: A, pattern: 'up', ratio: 0.05, yoy: 10, amount: 50_000_000, why: '20 日均額剛好 5,000 萬；法人比例最高 → 第 2',
    next: { open: 100, close: 99, minutes: [['10:05', 100, 97.8], ['12:30', 102.5, 99]] } }, // 先停損後目標 → 失敗
  { code: '6182', name: '測多三', ex: 'TPEX', day: A, pattern: 'up', ratio: 0.02, yoy: 10, k: 0.5, atr: 3, amount: 400_000_000, listed: 60, why: '歷史剛好 60 日 → 第 3',
    next: { open: 100, close: 100.5, minutes: [['10:15', 101.8, 98]] } }, // 同一分鐘都碰到 → 失敗
  { code: '4904', name: '測多五', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.01, yoy: 10, k: 2, amount: 400_000_000, why: '和 3008 完全同分 → 代號較大排第 5',
    next: { open: 99, close: 102, minutes: [['13:10', 101, 99.5]] } }, // 13:30 收盤價剛好等於目標 → 成功
  { code: '3008', name: '測多四', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.01, yoy: 10, k: 10, trExtra: 0.03, why: '和 4904 完全同分 → 代號較小排第 4；預計漲跌幅除不盡，先四捨五入再算目標價就會錯',
    next: { open: 100, close: 100.5, minutes: [['11:20', 101.5, 98.5]] } }, // 都沒碰到 → 未達
  { code: '1216', name: '測多六', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.005, yoy: 10, amount: 2_000_000_000, why: '法人股數最多但比例最低 → 第 6，不入選' },
  { code: '1229', name: '測多七', ex: 'TWSE', day: A, pattern: 'hotUp', ratio: 0.05, yoy: 40, why: '短期分數 0.4667，中期再高也排第 7' },
  // ---- 12/11 分數夠高但被 F4 排除 ----
  { code: '1432', name: '測額度', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.1, yoy: 40, amount: 50_000_000, amountLast: 49_999_980, why: '20 日均額 49,999,999 元 → 排除' },
  { code: '1435', name: '測天數', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.1, yoy: 40, listed: 59, why: '歷史 59 日 → 排除' },
  { code: '1438', name: '測停牌天數', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.1, yoy: 40, listed: 60, halt: 30, why: '上市 60 日但停牌 1 日，有收盤價只有 59 日 → 排除' },
  { code: '1441', name: '測停牌額度', ex: 'TWSE', day: A, pattern: 'up', ratio: 0.1, yoy: 40, amount: 51_000_000, halt: 17, why: '停牌日以 0 計，均額 4,845 萬 → 排除' },
  // ---- 12/11 偏空：只有 2 檔，不硬湊 ----
  { code: '2603', name: '測空甲', ex: 'TWSE', day: A, pattern: 'down', ratio: -0.02, yoy: 0, atr: 5, why: '偏空第 1',
    next: { open: 100, close: 98.5, minutes: [['09:00', 100.5, 97], ['09:30', 100, 97.2]] } }, // 第一分鐘就碰到 → 成功
  { code: '5483', name: '測空乙', ex: 'TPEX', day: A, pattern: 'down', ratio: 0, yoy: 0, why: '法人表沒有列出 → 當 0，短期 -0.3334，剛好過門檻',
    next: 'halt' }, // 停牌 → 無法判定
  { code: '2610', name: '測空門檻', ex: 'TWSE', day: A, pattern: 'zeroDown', ratio: -0.1, yoy: -40, why: '短期剛好 -0.3 → 不入選' },
  // ---- 12/14 偏空：7 檔符合，只取 5 檔；前三個排序條件都反過來，代號仍是小到大 ----
  { code: '9921', name: '測空一', ex: 'TWSE', day: B, pattern: 'down', ratio: -0.001, yoy: -20, why: '中期分數最低 → 第 1',
    next: { open: 100, close: 98, minutes: [['10:00', 100.5, 98.5]] } }, // 13:30 收盤剛好碰到目標 → 成功
  { code: '8299', name: '測空二', ex: 'TPEX', day: B, pattern: 'down', ratio: -0.05, yoy: -10, amount: 100_000_000, why: '法人賣超比例最高 → 第 2',
    next: { open: 101, close: 99, minutes: [['09:15', 102.5, 100], ['13:24', 100, 97]] } }, // 先停損後目標 → 失敗
  { code: '6488', name: '測空三', ex: 'TPEX', day: B, pattern: 'down', ratio: -0.02, yoy: -10, atr: 3, k: 2, amount: 400_000_000, why: '→ 第 3',
    next: { open: 100, close: 99.5, minutes: [['11:11', 102, 98]] } }, // 同一分鐘都碰到 → 失敗
  { code: '3711', name: '測空五', ex: 'TWSE', day: B, pattern: 'down', ratio: -0.01, yoy: -10, why: '和 2615 完全同分 → 代號較大排第 5',
    next: { open: 100, close: 99, minutes: [['10:30', 100.5, 99]], low: 97.5 } }, // 日線碰到、分鐘線沒有 → 無法判定
  { code: '2615', name: '測空四', ex: 'TWSE', day: B, pattern: 'down', ratio: -0.01, yoy: -10, why: '和 3711 完全同分 → 代號較小排第 4',
    next: { open: 100, close: 100.8, minutes: [['12:00', 101.5, 98.6]] } }, // 都沒碰到 → 未達
  { code: '1301', name: '測空六', ex: 'TWSE', day: B, pattern: 'down', ratio: -0.005, yoy: -10, amount: 2_000_000_000, why: '賣超股數最多但比例最低 → 第 6，不入選' },
  { code: '1303', name: '測空七', ex: 'TWSE', day: B, pattern: 'hotDown', ratio: -0.05, yoy: -40, why: '短期 -0.4667 → 第 7' },
  { code: '1402', name: '測多門檻', ex: 'TWSE', day: B, pattern: 'zeroUp', ratio: 0.1, yoy: 40, why: '短期剛好 0.3；當天偏多 0 檔' },
  // ---- 12/16：剛好碰到、差一檔、缺分鐘資料 ----
  { code: '1504', name: '測剛好目標', ex: 'TWSE', day: C, pattern: 'up', ratio: 0.03, yoy: 20, why: '偏多第 1',
    next: { open: 101, close: 101.5, minutes: [['10:20', 102, 100]] } }, // 最高剛好等於目標 → 成功
  { code: '1605', name: '測剛好停損', ex: 'TWSE', day: C, pattern: 'up', ratio: 0.03, yoy: 10, why: '偏多第 2',
    next: { open: 100, close: 99.5, minutes: [['10:40', 100.5, 98]] } }, // 最低剛好等於停損 → 失敗
  { code: '3105', name: '測缺分鐘', ex: 'TPEX', day: C, pattern: 'up', ratio: 0, yoy: 10, why: '法人表沒有列出，短期 0.3334 → 偏多第 3',
    next: { open: 100, close: 103, minutes: [['10:00', 103, 100]], noMinutes: true } }, // Yahoo 查無資料
  { code: '2801', name: '測空目標', ex: 'TWSE', day: C, pattern: 'down', ratio: -0.03, yoy: -20, why: '偏空第 1',
    next: { open: 102, close: 101, minutes: [['12:34', 100.5, 98]] } }, // 最低剛好等於目標 → 成功
  { code: '5347', name: '測差一點', ex: 'TPEX', day: C, pattern: 'down', ratio: -0.03, yoy: -10, why: '偏空第 2',
    next: { open: 100, close: 99, minutes: [['12:34', 101.99, 98.01]] } }, // 兩邊都差 0.01 → 未達
  // ---- 12/18 ----
  { code: '1717', name: '測收盤停損', ex: 'TWSE', day: F, pattern: 'up', ratio: 0.03, yoy: 20, why: '偏多第 1',
    next: { open: 100, close: 97.9, minutes: [['10:00', 101, 98.5]] } }, // 13:30 才碰到停損 → 失敗
  { code: '6147', name: '測反向矛盾', ex: 'TPEX', day: F, pattern: 'up', ratio: 0.03, yoy: 10, why: '偏多第 2',
    next: { open: 100, close: 100.5, minutes: [['10:00', 103, 99.5]], high: 101.5 } }, // 分鐘線碰到、日線沒有 → 無法判定
];

// 一直平盤的股票，當對照組的母體。skew 讓每天的最高比最低離平盤遠（或相反），目標才有碰到與沒碰到之分
const IDLE: [code: string, name: string, ex: 'TWSE' | 'TPEX', skew: 1 | -1, amount: number][] = [
  ['2330', '台積電', 'TWSE', 1, 900_000_000], ['2317', '鴻海', 'TWSE', -1, 300_000_000], ['2308', '台達電', 'TWSE', 1, 200_000_000],
  ['3293', '鈊象', 'TPEX', 1, 200_000_000], ['5274', '信驊', 'TPEX', -1, 200_000_000],
  ['1101', '測低量', 'TWSE', 1, 3_000_000], // 成交金額太低
  // 上櫃檔數太少的話，6182 上市前少一檔就達到「少 10% 以上」，會被當成資料不完整
  ...['4105', '4107', '4111', '4113', '4114', '4116'].map((c): [string, string, 'TPEX', 1, number] => [c, `測低量${c}`, 'TPEX', 1, 3_000_000]),
];
// 四碼的存託憑證（91 開頭）。12/11 若誤當普通股，會以中期分數最高排進偏多，也會改變對照組
const TDR = '9105';
// 都不是普通股，成交金額與漲勢再好也不能掃描到
const NOT_COMMON: [string, string, 'TWSE' | 'TPEX'][] = [['0050', '元大台灣50', 'TWSE'], ['00679B', '元大美債20年', 'TPEX'],
  ['2881A', '富邦特', 'TWSE'], ['910322', '康師傅-DR', 'TWSE'], ['006201', '元大富櫃50', 'TPEX'], [TDR, '泰金寶-DR', 'TWSE']];

interface Bar { o: number; h: number; l: number; c: number; amount: number }
const r2 = (x: number) => Math.round(x * 100 + 1e-6) / 100;
const price = new Map<string, Map<string, Bar | null>>();
const inst: string[] = [], minutes: string[] = [];
const at = (day: string, offset: number) => DAYS[DAYS.indexOf(day) + offset];
const holdBar = (c: number, k: number, skew: number, amount: number): Bar =>
  ({ o: c, h: r2(c + (skew > 0 ? 6 : 4) * k), l: r2(c - (skew > 0 ? 4 : 6) * k), c, amount });

/** 沒有要當訊號的日子，法人方向和技術面相反，分數就一定落在 ±0.3 之內。 */
function writeInstitutional(code: string, special?: { day: string; shares: number }) {
  const closes: number[] = [];
  let run: { from: string; to: string; shares: number } | null = null;
  const flush = () => { if (run) inst.push(`${run.from}..${run.to},${code},${run.shares + 3000},-2000,-1000`); run = null; };
  for (const day of DAYS) {
    const bar = price.get(code)!.get(day);
    if (bar === undefined) continue;
    if (bar) closes.push(bar.c);
    const shares = day === special?.day ? special.shares : technical(closes).short > 0 ? -1000 : 1000;
    if (shares === 0) { flush(); continue; }
    if (run && run.shares === shares) run.to = day;
    else { flush(); run = { from: day, to: day, shares }; }
  }
  flush();
}

for (const x of CASES) {
  const { base, closes } = PATTERNS[x.pattern];
  const k = x.k ?? 1, atr = x.atr ?? 4, amount = x.amount ?? 200_000_000, s = DAYS.indexOf(x.day);
  const bars = new Map<string, Bar | null>();
  price.set(x.code, bars);
  const closeAt = (i: number) => (i > s - closes.length ? closes[i - s + closes.length - 1] : base);
  const skew = x.ratio >= 0 ? -1 : 1;
  for (let i = x.listed ? s - x.listed + 1 : 0; i < DAYS.length; i++) {
    if (i <= s - 14) { bars.set(DAYS[i], holdBar(base * k, k, skew, amount)); continue; } // 14 日以外的振幅是 10，多算一天就會錯
    if (i > s) break;
    // 視窗內 True Range 平均 = atr，其中兩天改成 atr±2，用簡單平均才會剛好；跳空日的最高減最低小於 True Range
    const c = closeAt(i), pc = closeAt(i - 1);
    const tr = atr + (i === s - 12 ? 2 : i === s - 11 ? -2 : i === s - 10 ? x.trExtra ?? 0 : 0);
    const move = c - pc;
    const [h, l] = move === 0 ? [c + tr / 2, c - tr / 2]
      : move > 0 ? [pc + tr, Math.min(c, pc + tr) - 0.5] : [Math.max(c, pc - tr) + 0.5, pc - tr];
    if (h < c || l > c) throw new Error(`${x.code} ${DAYS[i]}：atr 太小，放不下收盤價`);
    bars.set(DAYS[i], { o: r2(c * k), h: r2(h * k), l: r2(l * k), c: r2(c * k), amount: i === s ? x.amountLast ?? amount : amount });
  }
  if (x.halt) bars.set(at(x.day, -x.halt), null);
  let hold = 100 * k;
  if (x.next === 'halt') bars.set(at(x.day, 1), null);
  else if (x.next) {
    const n = x.next, o = r2(n.open * k), p = (pct: number) => r2((o * pct) / 100);
    const day = at(x.day, 1), quiet: [number, number] = [100.1, 99.9];
    const highs = [quiet[0], n.close, ...n.minutes.map((m) => m[1])], lows = [quiet[1], n.close, ...n.minutes.map((m) => m[2])];
    hold = p(n.close);
    bars.set(day, { o, h: p(n.high ?? Math.max(...highs)), l: p(n.low ?? Math.min(...lows)), c: hold, amount });
    if (!n.noMinutes) {
      minutes.push(`# ${x.code} ${x.name}`, `${day},${x.code},09:00..13:24,${o},${p(quiet[0])},${p(quiet[1])},${o}`);
      minutes.push(`${day},${x.code},09:50..09:52,,,,`); // 沒有成交的分鐘
      for (const [time, h, l] of n.minutes) minutes.push(`${day},${x.code},${time},${o},${p(h)},${p(l)},${p((h + l) / 2)}`);
      minutes.push(`${day},${x.code},13:25..13:29,,,,`);
    }
  }
  for (let i = s + (x.next ? 2 : 1); i < DAYS.length; i++) bars.set(DAYS[i], holdBar(hold, k, skew, amount));
  const signal = bars.get(x.day)!;
  writeInstitutional(x.code, { day: x.day, shares: Math.round((x.ratio * signal.amount) / signal.c) });
}
const idle = IDLE;
for (const [code, , , skew, amount] of idle) {
  price.set(code, new Map(DAYS.map((d) => [d, holdBar(100, 1, skew, amount)])));
  writeInstitutional(code);
}
for (const [code] of NOT_COMMON) {
  const { base, closes } = PATTERNS.up;
  const s = DAYS.indexOf(A);
  price.set(code, new Map(DAYS.map((d, i) => [d, holdBar(i > s ? 100 : closes[i - s + closes.length - 1] ?? base, 1, 1, 900_000_000)])));
  inst.push(`${DAYS[0]}..${DAYS.at(-1)},${code},1000000,0,0`);
}

const priceRows: string[] = [];
for (const [code, bars] of price) {
  let from = '', to = '', cells = '';
  const flush = () => { if (from) priceRows.push(`${from === to ? from : `${from}..${to}`},${code},${cells},`); };
  for (const day of DAYS) {
    const b = bars.get(day);
    if (b === undefined) continue;
    const next = b ? `${b.o},${b.h},${b.l},${b.c},1000000,${b.amount}` : ',,,,,';
    if (next === cells) to = day;
    else { flush(); from = to = day; cells = next; }
  }
  flush();
}

const stocks = [...CASES.map((x) => [x.code, x.name, x.ex]), ...idle.map(([c, n, e]) => [c, n, e]), ...NOT_COMMON];
const all = `${DAYS[0]}..${DAYS.at(-1)}`;
const note = '# 由 screener/build-fixtures.ts 產生，不要手改';
const write = (name: string, header: string, lines: string[]) =>
  writeFileSync(path.join(FIXTURES, `${name}.csv`), [note, header, ...lines, ''].join('\n'));
mkdirSync(FIXTURES, { recursive: true });
write('stocks', 'code,name,exchange', stocks.map((s) => s.join(',')));
write('holidays', 'date', HOLIDAYS);
write('prices', 'date,code,open,high,low,close,volume,amount,step', priceRows);
write('institutional', 'date,code,foreign,trust,dealer', inst);
write('margin', 'date,code,margin,margin_prev,short,short_prev', stocks.map(([c]) => `${all},${c},5000,5010,10,10`));
write('valuation', 'date,code,pe,yield,pb', stocks.map(([c]) => `${all},${c},15,3,1.5`));
write('revenue', 'year_month,code,revenue,mom,yoy', [...CASES.map((x) => [x.code, x.yoy]), ...idle.map(([c]) => [c, 0]), [TDR, 40]]
  .map(([c, yoy]) => `2026-11,${c},1000000,0,${yoy}`));
write('macro', 'year_month,leading,coincident,lagging,score,light', ['2026-09,100,100,100,27,綠', '2026-10,100,100,100,27,綠']);
write('minutes', 'date,code,time,open,high,low,close', minutes);
console.log(`${stocks.length} 檔、${DAYS.length} 個交易日，到 ${A} 有 ${DAYS.indexOf(A) + 1} 日`);
