// A6：上線後的抽查。只讀公開資料，不改任何東西，可以重複執行。
//   node quotes/live-check.ts TW [API 網址]    台股盤中 09:05～13:25
//   node quotes/live-check.ts US [API 網址]    美股盤中（冬令時間台北 22:35～04:55）
// 比對來源：台股用證交所 MIS，美股用 CNBC。兩者都不經過我們的後端。
const [market = 'TW', base = 'https://stockwash-backend.onrender.com'] = process.argv.slice(2);
interface Quote { symbol: string; market: string; price: number | null; change: number | null; changePct: number | null; referencePrice: number | null;
  referenceType: string | null; tradeDate: string | null; ts: string | null; fetchedAt: string | null; source: string | null; checkSource: string | null; deviationPct: number | null; status: string }
interface Public { price: number; reference: number; time: string }
const NEED = 5, LIMIT_PCT = 0.5; // 兩邊抓取的時間差幾秒到一分鐘，盤中會小幅跳動
const json = async (url: string, timeout = 30_000) => {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`${url.split('?')[0]} 回應 ${res.status}`);
  return res.json();
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const taipei = (t: string | null) => (t ? new Date(t).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false }) : '—');

async function publicQuotes(codes: string[]): Promise<Map<string, Public>> {
  const out = new Map<string, Public>();
  if (market === 'TW') {
    const channels = codes.flatMap((c) => [`tse_${c}.tw`, `otc_${c}.tw`]).join('|');
    const { msgArray } = await json(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${encodeURIComponent(channels)}&json=1&delay=0`);
    for (const r of msgArray) if (r.c) out.set(r.c, { price: Number(r.trade?.z ?? r.z), reference: Number(r.y), time: `${r.d} ${r.trade?.t ?? r.t}` });
  } else {
    const url = `https://quote.cnbc.com/quote-html-webservice/restQuote/symbolType/symbol?symbols=${encodeURIComponent(codes.join('|'))}&requestMethod=itv&noform=1&partnerId=2&fund=1&exthrs=0&output=json`;
    for (const r of (await json(url)).FormattedQuoteResult.FormattedQuote) {
      const price = Number(String(r.last).replaceAll(',', '')), change = Number(String(r.change).replace('UNCH', '0').replaceAll(',', ''));
      out.set(r.symbol, { price, reference: price - change, time: r.last_time });
    }
  }
  return out;
}

const read = async () => ((await json(`${base}/api/quotes`, 120_000)) as Quote[]).filter((q) => q.market === market);
console.log(`${taipei(new Date().toISOString())} 喚醒後端並觸發補抓（免費方案休眠後要等一下）`);
await read();
await wait(75_000); // 超過 60 秒才會補抓下一輪
await read();
await wait(15_000);
const ours = await read(), outside = await publicQuotes(ours.map((q) => q.symbol));
let bad = 0;
const rows = ours.map((q) => {
  const p = outside.get(q.symbol), problems: string[] = [];
  if (!p || !Number.isFinite(p.price)) problems.push('公開報價沒有成交價，請人工比對');
  if (q.status !== 'OK') problems.push(`狀態是 ${q.status}`);
  if (q.price == null) problems.push('沒有價格');
  if (p && q.price != null && Number.isFinite(p.price)) {
    if (Math.abs(q.price - p.price) / p.price * 100 > LIMIT_PCT) problems.push(`價格差超過 ${LIMIT_PCT}%`);
    if (q.referencePrice == null || Math.abs(q.referencePrice - p.reference) > 0.011) problems.push('比較基準不同');
  }
  if (q.price !== null && q.referencePrice) { // 用回傳的價格和基準重算
    if (!(Math.abs((q.price - q.referencePrice) - (q.change ?? NaN)) <= 0.0001)) problems.push('漲跌算錯');
    if (!(Math.abs((q.price - q.referencePrice) / q.referencePrice * 100 - (q.changePct ?? NaN)) <= 0.0001)) problems.push('漲跌幅算錯');
  }
  if (problems.length) bad++;
  const lag = q.ts && q.fetchedAt ? Math.round((Date.parse(q.fetchedAt) - Date.parse(q.ts)) / 1000) : null;
  return { 代號: q.symbol, 我們: q.price, 公開: p?.price, 基準: q.referencePrice, 公開基準: p && Number(p.reference.toFixed(2)), '漲跌%': q.changePct, 來源: q.source,
    成交時間: taipei(q.ts), 公開時間: p?.time, 延遲秒: lag, 檢查: q.checkSource, '差異%': q.deviationPct, 狀態: q.status, 問題: problems.join('；') };
});
console.table(rows);
if (ours.length < NEED) console.log(`只追蹤 ${ours.length} 檔，A6 要 ${NEED} 檔。請 Josh 先在網頁加入，這支程式不會修改自選股。`);
console.log(bad ? `有 ${bad} 檔要查。冷門股或剛好大幅跳動時，隔一分鐘重跑一次再判斷。` : '全部相符');
process.exitCode = bad || ours.length < NEED ? 1 : 0;
