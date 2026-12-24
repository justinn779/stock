// 需求 008 的預期值。依 spec.md、front.md 的文字規則自己寫一份，不引用前端的函式（frontend/src/plainSummary.ts、ruleText.ts）。
import { fugle, mis, MONDAY } from '../quotes/cases.ts';
import type { Bodies } from '../quotes/env.ts';

// ---------------------------------------------------------------- 白話結論（front.md FE3） ----

type Dim = 'TECHNICAL' | 'CHIP' | 'FUNDAMENTAL' | 'MACRO';
export interface Dimension { dimension: Dim; score: number; rationale?: string }
const ORDER: Dim[] = ['TECHNICAL', 'CHIP', 'FUNDAMENTAL', 'MACRO'];
const UP: Record<Dim, string> = { TECHNICAL: '走勢轉強', CHIP: '法人偏買', FUNDAMENTAL: '基本面轉好', MACRO: '景氣環境有利' };
const DOWN: Record<Dim, string> = { TECHNICAL: '走勢轉弱', CHIP: '法人偏賣', FUNDAMENTAL: '基本面轉差', MACRO: '景氣環境不利' };

/** action：BUY 偏強、SELL 偏弱、HOLD 中性；選股卡片用方向（LONG＝BUY、SHORT＝SELL）。 */
export function plainSummary(score: { action: 'BUY' | 'SELL' | 'HOLD'; dimensions: Dimension[] } | null): string {
  if (!score) return '評分資料不足，暫時無法判斷';
  const dims = ORDER.flatMap((d) => score.dimensions.filter((x) => x.dimension === d));
  const byOrder = (a: Dimension, b: Dimension) => ORDER.indexOf(a.dimension) - ORDER.indexOf(b.dimension);
  const pos = dims.filter((d) => d.score > 0).sort((a, b) => b.score - a.score || byOrder(a, b));
  const neg = dims.filter((d) => d.score < 0).sort((a, b) => a.score - b.score || byOrder(a, b));
  if (score.action === 'BUY') {
    const why = pos.slice(0, 2).map((d) => UP[d.dimension]);
    return why.length ? `短期偏強：${why.join('、')}` : '短期偏強';
  }
  if (score.action === 'SELL') {
    const why = neg.slice(0, 2).map((d) => DOWN[d.dimension]);
    return why.length ? `短期偏弱：${why.join('、')}` : '短期偏弱';
  }
  if (pos.length && neg.length) return `短期中性：${UP[pos[0].dimension]}，但${DOWN[neg[0].dimension]}`;
  return '短期中性：沒有明顯的強弱訊號';
}

// ---------------------------------------------------------------- 白話條件（front.md FE6） ----

export interface Condition { indicatorKey: string; operator: 'GT' | 'GTE' | 'LT' | 'LTE' | 'EQ'; value: string }
export interface Template { name: string; plain: string; logic: 'AND' | 'OR'; intraday: Condition[] }

/** front.md FE6 的範本表。plain 是「白話」欄。 */
export const TEMPLATES: Template[] = [
  { name: '跌破 20 日均線', plain: '目前價跌破 20 日均線', logic: 'AND', intraday: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }] },
  { name: '站上 20 日均線', plain: '目前價站上 20 日均線', logic: 'AND', intraday: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'GT', value: '0' }] },
  { name: '單日漲跌超過 3%', plain: '今日漲幅達 3% 以上，或今日跌幅達 3% 以上', logic: 'OR',
    intraday: [{ indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GTE', value: '3' }, { indicatorKey: 'PRICE_CHANGE_PCT', operator: 'LTE', value: '-3' }] },
  { name: 'RSI 過熱', plain: 'RSI 達 70 以上（過熱）', logic: 'AND', intraday: [{ indicatorKey: 'RSI14', operator: 'GTE', value: '70' }] },
  { name: 'RSI 過冷', plain: 'RSI 在 30 以下（過冷）', logic: 'AND', intraday: [{ indicatorKey: 'RSI14', operator: 'LTE', value: '30' }] },
];

// ---------------------------------------------------------------- 首頁漲跌幅（front.md「顯示格式」） ----

/** 2 位、HALF_UP；0 不加正負號。負號前端可能用「-」或「−」，兩種都接受。 */
export function pctPattern(v: number): RegExp {
  const r = (Math.round(Math.abs(v) * 100 + 1e-9) / 100).toFixed(2);
  if (Number(r) === 0) return new RegExp(`^${r}%$`);
  return new RegExp(`^${v > 0 ? '\\+' : '[-−]'}${r.replace('.', '\\.')}%$`);
}

// ---------------------------------------------------------------- 盤中報價 12/21 10:30 ----
// MIS 的 price 是 null：MIS 有成交量但沒有成交價，只用富果（010 的 2330 案例，狀態 OK）。
// 1101（STALE）、2603（MISMATCH）照 010 的 TW_OPEN。

export const WATCH = ['2330', '2317', '6488', '1817', '1203', '1216', '2603', '1101', '2609'] as const;
export const OPEN_BODIES: Bodies = {
  FUGLE: {
    2330: fugle('2330', { price: 2195, time: '10:29:40', ref: 2125 }), // +70 ÷ 2125 = +3.2941%
    2317: fugle('2317', { price: 194.04, time: '10:29:40', ref: 198 }), // −3.96 ÷ 198 = −2%
    1817: fugle('1817', { price: 38.61, time: '10:29:40', ref: 39 }), // −0.39 ÷ 39 = −1%
    1203: fugle('1203', { price: 41.35, time: '10:29:40', ref: 38.85 }), // +2.5 ÷ 38.85 = +6.4350%：HALF_UP 是 +6.44%
    1216: fugle('1216', { price: 79.6, time: '10:29:40', ref: 80 }), // −0.4 ÷ 80 = −0.5%
    2603: fugle('2603', { price: 100, time: '10:29:40', ref: 99 }), // +1.0101%，MISMATCH
    1101: fugle('1101', { price: 30.5, time: '10:10:00', ref: 30 }), // +1.6667%，STALE
    2609: fugle('2609', { price: 50, time: '10:29:40', ref: 50 }), // 漲跌 0，不列入
  },
  TWSE_MIS: {
    2330: mis('2330', { price: null, y: 2125 }), 2317: mis('2317', { price: null, y: 198 }), 1817: mis('1817', { price: null, y: 39 }),
    1203: mis('1203', { price: null, y: 38.85 }), 1216: mis('1216', { price: null, y: 80 }), 2609: mis('2609', { price: null, y: 50 }),
    6488: mis('6488', { price: 569, time: '10:29:30', y: 529, ex: 'otc' }), // 上櫃只有 MIS：+40 ÷ 529 = +7.5614%
    2603: mis('2603', { price: 97.9, time: '10:29:30', y: 99 }), 1101: mis('1101', { price: 31.5, time: '10:29:30', y: 30 }),
  },
};
/** 手算的首頁結果（front.md FE1：漲幅前 3、跌幅前 3，依 changePct）。 */
export const MOVERS = {
  // 顯示：+7.56%、+6.44%（6.435 HALF_UP）、+3.29%；−2.00%、−1.00%、−0.50%
  gainers: [['6488', 7.5614], ['1203', 6.435], ['2330', 3.2941]],
  losers: [['2317', -2], ['1817', -1], ['1216', -0.5]],
  warned: ['1101', '2603'],
} as const;

// ---------------------------------------------------------------- 選股清單（假資料，只驗畫面） ----

const dim = (dimension: Dim, score: number) => ({ dimension, score, rationale: `${dimension} 的理由，RSI 與三大法人` });
const sig = (rank: number, code: string, name: string, direction: 'LONG' | 'SHORT', shortScore: number, midScore: number, d: number[]) => ({
  rank, code, name, market: 'TW', exchange: 'TWSE', direction, close: 52.3, shortScore, midScore, expectedMovePct: 1.85,
  dimensions: ORDER.map((x, i) => dim(x, d[i])) });
/** 2884、2885、1301、2002 都不在自選股。偏多第 1、2 名同分（四捨五入到 2 位都是 0.48），第 3 名不同分。 */
export const SIGNALS = {
  dataDate: MONDAY, completedAt: `${MONDAY}T22:10:00+08:00`, strategyVersion: 'v1', scannedCount: 1873, scannedByMarket: { TWSE: 1000, TPEX: 873 },
  eligibleCount: 1500, lastRun: { status: 'COMPLETED', dataDate: MONDAY, finishedAt: `${MONDAY}T22:10:00+08:00` }, disclaimer: '依公開資料計算的訊號，不是獲利保證或投資建議',
  long: [sig(1, '2884', '玉山金', 'LONG', 0.4812, 0.3, [0.5, 1, 0.2, 0]), sig(2, '2885', '元大金', 'LONG', 0.4791, 0.2, [1, 1, 1, 0]),
    sig(3, '1301', '台塑', 'LONG', 0.4, 0.1, [0, 0, 0, -1])],
  short: [sig(1, '2002', '中鋼', 'SHORT', -0.51, -0.2, [0, -1, 0, -1])],
};
