// 010 的案例。預期值依 spec.md、back.md 的文字規則手算，算式寫在旁邊，不引用後端的公式或輸出。
import type { Bodies, Quote } from './env.ts';

export type Code = (typeof STOCKS)[number]['code'];
export const STOCKS = [
  { code: '2330', market: 'TW', exchange: 'TWSE', nameZh: '台積電', nameEn: null },
  { code: '2317', market: 'TW', exchange: 'TWSE', nameZh: '鴻海', nameEn: null },
  { code: '6488', market: 'TW', exchange: 'TPEX', nameZh: '環球晶', nameEn: null },
  { code: '1817', market: 'TW', exchange: 'TWSE', nameZh: '凱撒衛', nameEn: null },
  { code: '5306', market: 'TW', exchange: 'TPEX', nameZh: '桂盟', nameEn: null },
  { code: '2603', market: 'TW', exchange: 'TWSE', nameZh: '長榮', nameEn: null },
  { code: '2609', market: 'TW', exchange: 'TWSE', nameZh: '陽明', nameEn: null },
  { code: '1203', market: 'TW', exchange: 'TWSE', nameZh: '味王', nameEn: null },
  { code: '1101', market: 'TW', exchange: 'TWSE', nameZh: '台泥', nameEn: null },
  { code: '1216', market: 'TW', exchange: 'TWSE', nameZh: '統一', nameEn: null },
  { code: '2882', market: 'TW', exchange: 'TWSE', nameZh: '國泰金', nameEn: null },
  { code: '2891', market: 'TW', exchange: 'TWSE', nameZh: '中信金', nameEn: null },
  { code: '2412', market: 'TW', exchange: 'TWSE', nameZh: '中華電', nameEn: null },
  { code: '1234', market: 'TW', exchange: 'TWSE', nameZh: '沒有報價', nameEn: null },
  { code: 'AAPL', market: 'US', exchange: null, nameZh: '蘋果', nameEn: 'Apple Inc.' },
  { code: 'TSLA', market: 'US', exchange: null, nameZh: '特斯拉', nameEn: 'Tesla, Inc.' },
  { code: 'NVDA', market: 'US', exchange: null, nameZh: '輝達', nameEn: 'NVIDIA Corporation' },
  { code: 'MSFT', market: 'US', exchange: null, nameZh: '微軟', nameEn: 'Microsoft Corporation' },
] as const;

export const TW = STOCKS.filter((s) => s.market === 'TW').map((s) => s.code) as Code[];
export const US = STOCKS.filter((s) => s.market === 'US').map((s) => s.code) as Code[];
export const MONDAY = '2026-12-21', FRIDAY = '2026-12-18', THURSDAY = '2026-12-17';

/** 台股日線收盤價（1234 沒有）。12/21 的收盤和盤中價故意不同。 */
export const DAILY: Record<string, [string, number][]> = Object.fromEntries(([
  // 代號、12/16、12/17、12/18、12/21
  ['2330', 2080, 2090, 2125, 2190], ['2317', 195, 196, 198, 201], ['6488', 520, 525, 529, 569], ['1817', 40.5, 40.6, 40.8, 39.3],
  ['5306', 83, 83.5, 84.1, 84], ['2603', 97, 98, 99, 100], ['2609', 48, 49, 50, 50.5], ['1203', 38, 38.5, 38.85, 41.35],
  ['1101', 29, 29.5, 30, 30.6], ['1216', 78, 79, 80, 81], ['2882', 61, 62, 63.5, 64], ['2891', 48, 49, 50, 50.4], ['2412', 122, 123, 124, 125],
] as [string, number, number, number, number][]).map(([code, ...c]) => [code, [['2026-12-16', c[0]], [THURSDAY, c[1]], [FRIDAY, c[2]], [MONDAY, c[3]]]]));

/** 美股日線。Alpaca 沒有可用的昨收，備援時的基準來自這裡。 */
export const US_DAILY: Record<string, [string, number][]> = {
  AAPL: [['2026-12-16', 326], [THURSDAY, 328.73], [FRIDAY, 337.76]], TSLA: [['2026-12-16', 380], [THURSDAY, 385.1], [FRIDAY, 393.33]],
  NVDA: [['2026-12-16', 136], [THURSDAY, 137.77], [FRIDAY, 141.22]], MSFT: [['2026-12-16', 495], [THURSDAY, 498], [FRIDAY, 500]],
};

// ---------------------------------------------------------------- 各來源的回應 ----
// 欄位照 2026-12-21 實際取得的回應（MIS、Yahoo）和官方文件（富果、Alpaca）。干擾用的欄位都填錯誤的價格，誤用就會被抓到。

const at = (day: string, time: string, zone = '+08:00') => Date.parse(`${day}T${time}${zone}`);

interface Fugle { price: number | null; time: string; day?: string; ref?: number | null; date?: string; closeOnly?: boolean }
export function fugle(code: string, q: Fugle) {
  const day = q.day ?? MONDAY, micros = at(day, q.time) * 1000;
  return {
    date: q.date ?? day, type: 'EQUITY', exchange: 'TWSE', market: 'TSE', symbol: code,
    ...(q.ref === null ? {} : { referencePrice: q.ref }), previousClose: (q.ref ?? 100) * 1.1, // 除權息前的昨收，不能用
    ...(q.price === null ? {} : { closePrice: q.price, closeTime: micros, lastPrice: q.price * 1.05, // 含試撮，不能用
      ...(q.closeOnly ? {} : { lastTrade: { bid: q.price - 0.5, ask: q.price + 0.5, price: q.price, size: 1, time: micros, serial: 1 } }) }),
    lastTrial: { price: (q.price ?? 100) * 1.05, time: micros }, lastUpdated: micros,
  };
}

interface Mis { price: number | null; time?: string; y: number | null; ex?: 'tse' | 'otc'; day?: string; z?: string; volume?: string }
/** price 是 null：盤中有成交量但沒有成交價。z 盤中大多是「-」，最近成交在 trade 裡。 */
export function mis(code: string, q: Mis) {
  const d = (q.day ?? MONDAY).replaceAll('-', '');
  return {
    ex: q.ex ?? 'tse', c: code, ch: `${code}.tw`, d, '^': d, t: '10:29:55', tlong: String(at(q.day ?? MONDAY, '10:29:55')), v: q.volume ?? '1234', z: q.z ?? '-',
    ...(q.y === null ? { y: '-' } : { y: q.y.toFixed(4) }), pz: String((q.y ?? 100) * 0.95), a: '0.0000_', b: `${q.y ?? 100}_`, o: '1.0000', h: '1.0000', l: '1.0000',
    ...(q.price === null ? {} : { trade: { t: q.time, v: 1, z: q.price.toFixed(4), ft: 20 } }),
  };
}

const EST = '-05:00';
interface Yahoo { price: number; day: string; time: string; prev: number }
export function yahoo(code: string, q: Yahoo) {
  const s = (t: string) => at(q.day, t, EST) / 1000;
  const period = { timezone: 'EST', gmtoffset: -18000, start: s('09:30:00'), end: s('16:00:00') };
  return { chart: { result: [{ meta: { currency: 'USD', symbol: code, regularMarketTime: s(q.time), regularMarketPrice: q.price, fulldayPrice: q.price * 1.05,
    chartPreviousClose: q.prev, previousClose: q.prev, exchangeTimezoneName: 'America/New_York', gmtoffset: -18000,
    currentTradingPeriod: { regular: period }, tradingPeriods: [[period]], dataGranularity: '1m', range: '1d' },
  timestamp: [], indicators: { quote: [{}] } }], error: null } };
}
/** 買價是 0：舊程式取平均就會變成一半。 */
export function alpaca(price: number, day: string, time: string) {
  return { latestTrade: { p: price, t: new Date(at(day, time, EST)).toISOString(), s: 10, x: 'V' },
    latestQuote: { ap: 321.54, bp: 0, as: 1, bs: 0, t: new Date(at(day, time, EST)).toISOString() },
    prevDailyBar: { c: 1, o: 1, h: 1, l: 1, t: `${THURSDAY}T05:00:00Z` }, dailyBar: { c: price }, minuteBar: { c: price } };
}
const pick = <T>(rows: Record<string, T>, make: (code: string, q: T) => unknown) => Object.fromEntries(Object.entries(rows).map(([c, q]) => [c, make(c, q)]));

// ---------------------------------------------------------------- 台股盤中 12/21 10:30 ----

export const TW_NOW = `${MONDAY}T10:30:00`;
export const TW_OPEN: Bodies = {
  FUGLE: pick<Fugle>({
    2330: { price: 2195, time: '10:29:40', ref: 2125 }, 2317: { price: 200.5, time: '10:29:40', ref: 198 },
    1817: { price: 39.2, time: '10:29:40', ref: 39 }, 5306: { price: 84, time: '10:29:40', ref: 82.85 },
    2603: { price: 100, time: '10:29:40', ref: 99 }, 2609: { price: 50, time: '10:29:40', ref: 50, closeOnly: true },
    1203: { price: 41.35, time: '10:05:00', ref: 38.85 }, 1101: { price: 30.5, time: '10:10:00', ref: 30 }, 1216: { price: 81, time: '10:10:00', ref: 80 },
    2882: { price: null, time: '10:29:40', ref: 63.5 }, // 今天還沒有成交
    2891: { price: 50, time: '13:30:00', day: FRIDAY, date: MONDAY, ref: 51 }, // 只有星期五的成交，但基準已經是今天的
    2412: { price: 125, time: '10:29:40', ref: null },
  }, fugle),
  TWSE_MIS: pick<Mis>({
    2330: { price: null, y: 2125 }, 2317: { price: 200, time: '10:29:30', y: 198 }, 6488: { price: 569, time: '10:29:30', y: 529, ex: 'otc' },
    1817: { price: 39.2, time: '10:29:30', y: 39 }, 5306: { price: 84, time: '10:29:30', y: 82.9, ex: 'otc' },
    2603: { price: 97.9, time: '10:29:30', y: 99 }, 2609: { price: 49, time: '10:29:30', y: 50 }, 1203: { price: 41.35, time: '10:05:00', y: 38.85 },
    1101: { price: 31.5, time: '10:29:30', y: 30 }, 2882: { price: null, y: 63.5, volume: '0' }, 2891: { price: null, y: 51, volume: '0' },
  }, mis),
};

export type Expected = Partial<Quote>;
const quote = (price: number, change: number, changePct: number, referencePrice: number, rest: Expected): Expected =>
  ({ price, change, changePct, referencePrice, referenceType: 'EXCHANGE', tradeDate: MONDAY, checkSource: null, deviationPct: null, ...rest });

/** 案例說明 → 預期。change = 價格 − 基準；changePct = change ÷ 基準 × 100，四捨五入到 4 位。 */
export const TW_EXPECTED: Record<string, { why: string; want: Expected; label: string; note?: string }> = {
  2330: { why: 'MIS 有成交量但沒有成交價，不能填昨收 2125', label: '10:29', // 70 ÷ 2125 = 3.29411…
    want: quote(2195, 70, 3.2941, 2125, { source: 'FUGLE', status: 'OK' }) },
  2317: { why: '兩個來源都有，採用主要來源，不取平均', label: '10:29', // 2.5 ÷ 198 = 1.26262…；差 0.5 ÷ 200.5 = 0.24937…
    want: quote(200.5, 2.5, 1.2626, 198, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0.2494, status: 'OK' }) },
  6488: { why: '上櫃，富果沒有資料，改用 MIS 的 otc_', label: '10:29', // 40 ÷ 529 = 7.56143…
    want: quote(569, 40, 7.5614, 529, { source: 'TWSE_MIS', status: 'OK' }) },
  1817: { why: '除息日：昨收 40.80、基準價 39.00，要是上漲', label: '10:29', // 0.2 ÷ 39 = 0.51282…
    want: quote(39.2, 0.2, 0.5128, 39, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0, status: 'OK' }) },
  5306: { why: '除息日：富果參考價 82.85、MIS 基準價 82.90，以 MIS 為準', label: '10:29', // 1.1 ÷ 82.9 = 1.32689…
    want: quote(84, 1.1, 1.3269, 82.9, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0, status: 'OK' }) },
  2603: { why: '差 2.1%，超過 2%，仍顯示主要來源', label: '來源不一致', // 1 ÷ 99 = 1.01010…；2.1 ÷ 100
    want: quote(100, 1, 1.0101, 99, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 2.1, status: 'MISMATCH' }) },
  2609: { why: '剛好差 2%，不算超過；富果只有 closePrice；漲跌是 0', label: '10:29', // 1 ÷ 50
    want: quote(50, 0, 0, 50, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 2, status: 'OK' }) },
  1203: { why: '冷門股：25 分鐘沒成交，檢查來源也沒有更新的成交', label: '10:05', // 2.5 ÷ 38.85 = 6.43500…
    want: quote(41.35, 2.5, 6.435, 38.85, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0, status: 'OK' }) },
  1101: { why: '主要來源停在 20 分鐘前，檢查來源有較新的成交；時間差太多，不比較差異', label: '過期 10:10', // 0.5 ÷ 30 = 1.66666…
    want: quote(30.5, 0.5, 1.6667, 30, { source: 'FUGLE', status: 'STALE' }) },
  1216: { why: '主要來源停在 20 分鐘前，檢查來源沒有資料', label: '過期 10:10', // 1 ÷ 80
    want: quote(81, 1, 1.25, 80, { source: 'FUGLE', status: 'STALE' }) },
  2882: { why: '今天還沒成交，顯示星期五的收盤價；基準是星期四', label: '收盤 12/18', note: '漲跌以昨收計算', // 1.5 ÷ 62 = 2.41935…
    want: quote(63.5, 1.5, 2.4194, 62, { source: 'DAILY_CLOSE', referenceType: 'PREVIOUS_CLOSE', tradeDate: FRIDAY, ts: null, status: 'CLOSED' }) },
  2891: { why: '只有星期五的成交、今天的基準：不能混用（混用會變成 -1.96%）', label: '收盤 12/18', note: '漲跌以昨收計算', // 1 ÷ 49 = 2.04081…
    want: quote(50, 1, 2.0408, 49, { referenceType: 'PREVIOUS_CLOSE', tradeDate: FRIDAY, status: 'CLOSED' }) },
  2412: { why: '拿不到基準價，用昨收並標示', label: '10:29', note: '漲跌以昨收計算', // 1 ÷ 124 = 0.80645…
    want: quote(125, 1, 0.8065, 124, { source: 'FUGLE', referenceType: 'PREVIOUS_CLOSE', status: 'OK' }) },
  1234: { why: '完全沒有資料也要有一筆', label: '無報價',
    want: { price: null, change: null, changePct: null, referencePrice: null, referenceType: null, tradeDate: null, ts: null, source: null, checkSource: null, deviationPct: null, status: 'NO_DATA' } },
};

// ---------------------------------------------------------------- 收盤後、週末 ----

/** 12/18（五）收盤後的資料，星期六使用。富果沒有資料的 6488 用 MIS。 */
export const TW_WEEKEND: Bodies = {
  FUGLE: pick<Fugle>({ 2330: { price: 2125, time: '13:30:00', day: FRIDAY, ref: 2090 }, 2317: { price: 198, time: '13:30:00', day: FRIDAY, ref: 196 } }, fugle),
  TWSE_MIS: pick<Mis>({ 2330: { price: 2125, time: '13:30:00', day: FRIDAY, y: 2090, z: '2125.0000' }, 2317: { price: 198, time: '13:30:00', day: FRIDAY, y: 196 },
    6488: { price: 529, time: '13:30:00', day: FRIDAY, y: 525, ex: 'otc' } }, mis),
};
const friday = { tradeDate: FRIDAY, status: 'CLOSED' } as const;
export const WEEKEND_EXPECTED: Record<string, Expected> = {
  2330: quote(2125, 35, 1.6746, 2090, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0, ...friday }), // 35 ÷ 2090 = 1.67464…
  2317: quote(198, 2, 1.0204, 196, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0, ...friday }), // 2 ÷ 196 = 1.02040…
  6488: quote(529, 4, 0.7619, 525, { source: 'TWSE_MIS', ...friday }), // 4 ÷ 525 = 0.76190…
};
/** 12/21 收盤後的正式收盤價，和盤中的 2195 不同。 */
export const TW_CLOSED: Bodies = {
  FUGLE: pick<Fugle>({ 2330: { price: 2190, time: '13:30:00', ref: 2125 } }, fugle),
  TWSE_MIS: pick<Mis>({ 2330: { price: 2190, time: '13:30:00', y: 2125, z: '2190.0000' } }, mis),
};
export const CLOSED_2330 = quote(2190, 65, 3.0588, 2125, { source: 'FUGLE', checkSource: 'TWSE_MIS', deviationPct: 0, status: 'CLOSED' }); // 65 ÷ 2125 = 3.05882…

// ---------------------------------------------------------------- 美股 ----

const us = (price: number, change: number, changePct: number, referencePrice: number, rest: Expected): Expected =>
  quote(price, change, changePct, referencePrice, { referenceType: 'PREVIOUS_CLOSE', ...rest });

/** 台北 12/19 12:00（六）：美股星期五已收盤。Alpaca 的買價是 0，這就是線上 AAPL 顯示一半價格的情況。 */
export const US_WEEKEND: Bodies = {
  YAHOO: pick<Yahoo>({ AAPL: { price: 337.76, day: FRIDAY, time: '16:00:00', prev: 328.73 }, NVDA: { price: 141.22, day: FRIDAY, time: '16:00:00', prev: 137.77 },
    MSFT: { price: 0, day: FRIDAY, time: '16:00:00', prev: 498 } }, yahoo),
  // TSLA 剛好 16:00:00 收盤那一秒，要採用；MSFT 是 16:00:01 的盤後成交，不能採用
  ALPACA: { AAPL: alpaca(337.7, FRIDAY, '15:59:58'), NVDA: alpaca(0, FRIDAY, '15:59:58'), TSLA: alpaca(393, FRIDAY, '16:00:00'), MSFT: alpaca(501, FRIDAY, '16:00:01') },
  US_DAILY,
};
export const US_WEEKEND_EXPECTED: Record<string, Expected> = {
  AAPL: us(337.76, 9.03, 2.7469, 328.73, { source: 'YAHOO', checkSource: 'ALPACA', deviationPct: 0.0178, ...friday }), // 9.03 ÷ 328.73 = 2.74693…；0.06 ÷ 337.76 = 0.01776…
  NVDA: us(141.22, 3.45, 2.5042, 137.77, { source: 'YAHOO', ...friday }), // 3.45 ÷ 137.77 = 2.50417…；Alpaca 價格 0 不算
  TSLA: us(393, 7.9, 2.0514, 385.1, { source: 'ALPACA', ...friday }), // Yahoo 沒有資料；7.9 ÷ 385.1 = 2.05141…
  MSFT: us(500, 2, 0.4016, 498, { source: 'DAILY_CLOSE', ts: null, ...friday }), // Yahoo 是 0、Alpaca 是盤後成交；2 ÷ 498 = 0.40160…
};

/** 台北 12/21 23:30 = 美東 10:30，盤中。 */
export const US_NOW = `${MONDAY}T23:30:00`;
export const US_OPEN: Bodies = {
  YAHOO: pick<Yahoo>({ AAPL: { price: 340, day: MONDAY, time: '10:29:40', prev: 337.76 }, NVDA: { price: 150, day: MONDAY, time: '10:29:40', prev: 141.22 },
    MSFT: { price: 505, day: MONDAY, time: '10:10:00', prev: 500 } }, yahoo),
  ALPACA: { AAPL: alpaca(339.5, MONDAY, '10:29:30'), NVDA: alpaca(145, MONDAY, '10:29:30'), TSLA: alpaca(400, MONDAY, '10:29:30'), MSFT: alpaca(507, MONDAY, '10:29:30') },
};
export const US_EXPECTED: Record<string, { why: string; want: Expected; label: string }> = {
  AAPL: { why: 'Alpaca 買價是 0', label: '23:29', // 2.24 ÷ 337.76 = 0.66319…；0.5 ÷ 340 = 0.14705…
    want: us(340, 2.24, 0.6632, 337.76, { source: 'YAHOO', checkSource: 'ALPACA', deviationPct: 0.1471, status: 'OK' }) },
  NVDA: { why: '差 3.33%', label: '來源不一致', // 8.78 ÷ 141.22 = 6.21724…；5 ÷ 150
    want: us(150, 8.78, 6.2172, 141.22, { source: 'YAHOO', checkSource: 'ALPACA', deviationPct: 3.3333, status: 'MISMATCH' }) },
  TSLA: { why: 'Yahoo 沒有資料，用 Alpaca 的成交價，基準用日線', label: '23:29', // 6.67 ÷ 393.33 = 1.69577…
    want: us(400, 6.67, 1.6958, 393.33, { source: 'ALPACA', status: 'OK' }) },
  MSFT: { why: 'Yahoo 停在 20 分鐘前，Alpaca 有較新的成交', label: '過期 23:10', // 5 ÷ 500
    want: us(505, 5, 1, 500, { source: 'YAHOO', status: 'STALE' }) },
};
