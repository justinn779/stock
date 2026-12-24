import { describe, expect, it } from 'vitest';
import type { QuoteSummary } from '../types';
import { fmtChangePct, fmtTriggerTime, pickMovers } from './todayFormat';

const q = (symbol: string, changePct: number | null, status: QuoteSummary['status'] = 'OK'): QuoteSummary =>
  ({ symbol, market: 'TW', nameZh: symbol, nameEn: null, price: 100, change: null, changePct, status }) as QuoteSummary;

describe('首頁格式', () => {
  it('漲跌幅：2 位、四捨五入、0 不加正負號', () => {
    expect(fmtChangePct(2.4194)).toBe('+2.42%');
    expect(fmtChangePct(-1.005)).toBe('−1.01%');
    expect(fmtChangePct(0)).toBe('0.00%');
    expect(fmtChangePct(0.001)).toBe('0.00%');
  });
  it('通知時間：台北時間，不是今天加日期', () => {
    const now = new Date('2026-12-24T08:00:00+08:00');
    expect(fmtTriggerTime('2026-12-24T10:32:05+08:00', now)).toBe('10:32');
    expect(fmtTriggerTime('2026-12-11T15:15:01+08:00', now)).toBe('12/11 15:15');
    expect(fmtTriggerTime('2026-12-24T02:00:00Z', now)).toBe('10:00');
  });
  it('漲幅前 3、跌幅前 3；null 與 0 不列入；過期與不一致另列', () => {
    const m = pickMovers([q('A', 3), q('B', 5), q('C', 1), q('D', 2), q('E', -4), q('F', -1), q('G', 0), q('H', null), q('I', -2, 'STALE'), q('J', 1, 'MISMATCH')]);
    expect(m.gainers.map((x) => x.symbol)).toEqual(['B', 'A', 'D']);
    expect(m.losers.map((x) => x.symbol)).toEqual(['E', 'I', 'F']);
    expect(m.warned).toEqual(['I', 'J']);
    expect(m.withChange).toBe(9);
  });
  it('沒有報價', () => expect(pickMovers([q('A', null)]).withChange).toBe(0));
});
