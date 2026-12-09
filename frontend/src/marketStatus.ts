export type MarketState = 'OPEN' | 'CLOSED';

function getZonedParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12: false,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { weekday: get('weekday'), hour: Number(get('hour')), minute: Number(get('minute')) };
}

function isWeekday(weekday: string): boolean {
  return weekday !== 'Sat' && weekday !== 'Sun';
}

/** 只算一般交易時段，不處理假日／盤前盤後，當作輕量原型的簡化版判斷。 */
export function getTwMarketState(now: Date = new Date()): MarketState {
  const { weekday, hour, minute } = getZonedParts(now, 'Asia/Taipei');
  if (!isWeekday(weekday)) return 'CLOSED';
  const minutes = hour * 60 + minute;
  return minutes >= 9 * 60 && minutes <= 13 * 60 + 30 ? 'OPEN' : 'CLOSED';
}

export function getUsMarketState(now: Date = new Date()): MarketState {
  const { weekday, hour, minute } = getZonedParts(now, 'America/New_York');
  if (!isWeekday(weekday)) return 'CLOSED';
  const minutes = hour * 60 + minute;
  return minutes >= 9 * 60 + 30 && minutes <= 16 * 60 ? 'OPEN' : 'CLOSED';
}
