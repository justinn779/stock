// 自選股和個股標題共用同一份報價的解讀方式，兩邊的數字與狀態才會一致（api.md v4「即時報價」）。
import type { QuoteSource, QuoteStatus, QuoteSummary } from './types';

/** 超過這段時間沒有成功讀到 /api/quotes，就不能再把手上的報價當成最新的。 */
export const QUOTE_DISCONNECT_MS = 5 * 60_000;

const SOURCE_LABEL: Record<QuoteSource, string> = {
  FUGLE: '富果',
  TWSE_MIS: '證交所',
  YAHOO: 'Yahoo',
  ALPACA: 'Alpaca',
  DAILY_CLOSE: '日線',
};

export interface QuoteView {
  price: number | null;
  change: number | null;
  changePct: number | null;
  /** 舊版後端沒有 status（前後端分開部署的空窗），這時是 null。 */
  status: QuoteStatus | null;
  warning: boolean;
  shortLabel: string;
  longLabel: string;
  referenceNote: string | null;
}

const EMPTY: QuoteView = {
  price: null,
  change: null,
  changePct: null,
  status: null,
  warning: false,
  shortLabel: '',
  longLabel: '',
  referenceNote: null,
};

function taipeiTime(ts: string, withSeconds: boolean): string {
  return new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hourCycle: 'h23',
  }).format(new Date(ts));
}

/** 「2026-12-18」→「12/18」 */
function monthDay(date: string): string {
  return date.slice(5).replace('-', '/');
}

export function quoteView(quote: QuoteSummary | null | undefined, disconnected = false): QuoteView {
  if (!quote) return EMPTY;
  if (!quote.status) return { ...EMPTY, price: quote.price ?? null };

  const status: QuoteStatus = disconnected && quote.status === 'OK' ? 'STALE' : quote.status;
  if (status === 'NO_DATA') {
    return { ...EMPTY, status, shortLabel: '無報價', longLabel: '目前沒有報價' };
  }

  const { ts, tradeDate } = quote;
  const short = ts ? taipeiTime(ts, false) : tradeDate ? monthDay(tradeDate) : '';
  const long = ts ? taipeiTime(ts, true) : (tradeDate ?? '');
  const source = quote.source ? (SOURCE_LABEL[quote.source] ?? quote.source) : null;
  const join = (...parts: (string | null)[]) => parts.filter(Boolean).join('・');

  let shortLabel: string;
  let longLabel: string;
  switch (status) {
    case 'STALE':
      shortLabel = `過期 ${short}`.trim();
      longLabel = join('報價可能過期', long);
      break;
    case 'MISMATCH': {
      const diff = quote.deviationPct === null ? '' : `（差 ${quote.deviationPct.toFixed(1)}%）`;
      shortLabel = '來源不一致';
      longLabel = join(`來源不一致${diff}`, long, source);
      break;
    }
    case 'CLOSED':
      shortLabel = tradeDate ? `收盤 ${monthDay(tradeDate)}` : '收盤';
      longLabel = join('收盤價', tradeDate);
      break;
    default:
      shortLabel = short;
      longLabel = join(long && `報價時間 ${long}`, source);
  }

  return {
    price: quote.price,
    change: quote.change,
    changePct: quote.changePct,
    status,
    warning: status === 'STALE' || status === 'MISMATCH',
    shortLabel,
    longLabel,
    referenceNote: quote.market === 'TW' && quote.referenceType === 'PREVIOUS_CLOSE' ? '漲跌以昨收計算' : null,
  };
}

/** 0 和 null 都用中性色、不加「+」。 */
export function changeColor(value: number | null, colors: { up: string; down: string }): string {
  if (value === null || value === 0) return 'var(--text-weak)';
  return value > 0 ? colors.up : colors.down;
}

export function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
}
