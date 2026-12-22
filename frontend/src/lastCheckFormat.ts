import type { SmartOrderLastCheck } from './types';

export interface LastCheckView {
  text: string;
  warning: boolean;
}

function taipeiParts(value: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(value))
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, md: `${parts.month}/${parts.day}`, hm: `${parts.hour}:${parts.minute}` };
}

/**
 * 條件通知清單的「最後檢查」一行（api.md v5 lastCheck）。
 * undefined 代表舊版後端沒有這個欄位，不顯示任何東西；null 代表從來沒檢查過。
 */
export function lastCheckView(lastCheck: SmartOrderLastCheck | null | undefined, now = new Date()): LastCheckView | null {
  if (lastCheck === undefined) return null;
  if (lastCheck === null) return { text: '尚未檢查', warning: false };

  const at = taipeiParts(lastCheck.checkedAt);
  const today = taipeiParts(now.toISOString()).date;
  const isEod = lastCheck.stage === 'EOD';
  // 不是今天（或收盤判斷）要帶日期，避免看起來像今天有檢查
  const time = at.date === today && !isEod ? at.hm : `${at.md} ${at.hm}`;

  if (lastCheck.result === 'SKIPPED') {
    return { text: `${time} 未判斷：${lastCheck.skipReason ?? '原因不明'}`, warning: true };
  }
  if (isEod) {
    return { text: `最後檢查 ${time}（收盤判斷）`, warning: false };
  }
  const price = lastCheck.price === null ? '' : `，價格 ${lastCheck.price.toFixed(2)}`;
  return { text: `最後檢查 ${time}${price}`, warning: false };
}
