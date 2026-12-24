import type { QuoteSummary } from '../types';

/** 首頁漲跌幅：2 位、四捨五入（HALF_UP），正數加「+」，0 不加正負號。 */
export function fmtChangePct(v: number): string {
  const r = Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100;
  if (r === 0) return '0.00%';
  return `${v > 0 ? '+' : '−'}${r.toFixed(2)}%`;
}

const DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' });
const TIME_FMT = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function taipeiDate(iso: string | Date): string {
  return DATE_FMT.format(typeof iso === 'string' ? new Date(iso) : iso);
}

/** 通知時間：台北時間，今天只顯示 10:32，不是今天加日期 12/11 15:15。 */
export function fmtTriggerTime(iso: string, now = new Date()): string {
  const time = TIME_FMT.format(new Date(iso));
  const d = taipeiDate(iso);
  if (d === taipeiDate(now)) return time;
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))} ${time}`;
}

/** 「2026-12-23」→「12/23」 */
export function fmtMonthDay(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;
}

export interface Movers {
  gainers: QuoteSummary[];
  losers: QuoteSummary[];
  /** 狀態是 STALE 或 MISMATCH 的股票代號 */
  warned: string[];
  /** 有漲跌幅可比的檔數 */
  withChange: number;
}

/** 漲幅前 3、跌幅前 3：依 changePct，null 排除，漲跌 0 不算。 */
export function pickMovers(quotes: QuoteSummary[], n = 3): Movers {
  const priced = quotes.filter((q) => q.changePct !== null);
  const gainers = priced.filter((q) => (q.changePct as number) > 0).sort((a, b) => (b.changePct as number) - (a.changePct as number)).slice(0, n);
  const losers = priced.filter((q) => (q.changePct as number) < 0).sort((a, b) => (a.changePct as number) - (b.changePct as number)).slice(0, n);
  const warned = quotes.filter((q) => q.status === 'STALE' || q.status === 'MISMATCH').map((q) => q.symbol);
  return { gainers, losers, warned, withChange: priced.length };
}
