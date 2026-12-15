import { expect, test } from '@playwright/test';
import { Oracle, predictions, stats, type Direction } from './oracle.ts';

// 不需要測試環境。用手算的答案檢查推算程式和測試資料，兩邊要各自得到同樣的結果。算式見 README。
const o = new Oracle();
const codes = (day: string, d: Direction, limit?: number) => o.picks(day, d, limit).map((p) => p.code);

test('門檻、檔數上限、排序', () => {
  expect(codes('2026-12-11', 'LONG', 99)).toEqual(['9802', '8069', '6182', '3008', '4904', '1216', '1229']);
  expect(codes('2026-12-11', 'SHORT', 99)).toEqual(['2603', '5483']);
  expect(codes('2026-12-14', 'LONG', 99)).toEqual([]);
  expect(codes('2026-12-14', 'SHORT', 99)).toEqual(['9921', '8299', '6488', '2615', '3711', '1301', '1303']);
  expect(codes('2026-12-16', 'LONG', 99)).toEqual(['1504', '1605', '3105']);
  expect(codes('2026-12-16', 'SHORT', 99)).toEqual(['2801', '5347']);
  expect(codes('2026-12-18', 'LONG', 99)).toEqual(['1717', '6147']);
  expect(codes('2026-12-18', 'SHORT', 99)).toEqual([]);
  expect(o.picks('2026-12-11', 'LONG', 99).map((p) => [p.shortScore, p.midScore])).toEqual([
    [0.6334, 0.4], [0.6334, 0.3], [0.6334, 0.3], [0.6334, 0.3], [0.6334, 0.3], [0.6334, 0.3], [0.4667, 0.48]]);
  expect(o.score('2610', '2026-12-11').short).toBe(-0.3); // 剛好在門檻上，不入選
  expect(o.score('1402', '2026-12-14').short).toBe(0.3);
  expect(o.eligible('2026-12-11')).toContain('2610');
  expect(o.eligible('2026-12-14')).toContain('1402');
});

test('存託憑證不是普通股', () => {
  const day = '2026-12-11', { short, mid } = o.score('9105', day);
  expect([short, mid >= 0.4]).toEqual([0.6334, true]); // 誤當普通股就會入選
  for (const list of [o.scanned(day), o.eligible(day), codes(day, 'LONG', 99)]) expect(list).not.toContain('9105');
});

test('F4 排除', () => {
  const day = '2026-12-11';
  const excluded = o.scanned(day).filter((c) => !o.eligible(day).includes(c));
  expect(excluded).toEqual(['1101', '1432', '1435', '1438', '1441', '4105', '4107', '4111', '4113', '4114', '4116']);
  for (const c of ['1432', '1435', '1438', '1441']) expect(o.score(c, day).short).toBe(0.6334); // 不是因為分數不夠
  expect(o.scanned(day)).toHaveLength(41);
  expect(o.scanned('2026-12-14')).toHaveLength(40); // 5483 停牌
});

test('預計漲跌幅、目標、到達時間與結果', () => {
  const row = (day: string, d: Direction) => o.picks(day, d).map((p) => {
    const r = o.outcome(p.code, day, d);
    return [p.code, +p.expectedMovePct.toFixed(8), r.targetPrice, r.stopPrice, r.targetHitAt, r.stopHitAt, r.undeterminedReason ?? r.status];
  });
  expect(row('2026-12-11', 'LONG')).toEqual([
    ['9802', 2, 103.02, 98.98, '09:42', '11:00', 'SUCCESS'],
    ['8069', 2, 102, 98, '12:30', '10:05', 'FAILED'],
    ['6182', 1.5, 50.75, 49.25, '10:15', '10:15', 'FAILED'],
    // ATR = 56.03 ÷ 14，漲跌幅 2.00107142…%，開盤 1000 → 1020.0107；先四捨五入到 4 位會變成 1020.0110
    ['3008', 2.00107143, 1020.0107, 979.9893, null, null, 'MISSED'],
    ['4904', 2, 201.96, 194.04, '13:30', null, 'SUCCESS']]);
  expect(row('2026-12-11', 'SHORT')).toEqual([
    ['2603', 2.5, 97.5, 102.5, '09:00', null, 'SUCCESS'],
    ['5483', 2, null, null, null, null, 'NO_TRADE']]);
  expect(row('2026-12-14', 'SHORT')).toEqual([
    ['9921', 2, 98, 102, '13:30', null, 'SUCCESS'],
    ['8299', 2, 98.98, 103.02, '13:24', '09:15', 'FAILED'],
    ['6488', 1.5, 197, 203, '11:11', '11:11', 'FAILED'],
    ['2615', 2, 98, 102, null, null, 'MISSED'],
    ['3711', 2, 98, 102, null, null, 'MINUTE_DATA_MISMATCH']]);
  expect(row('2026-12-16', 'LONG')).toEqual([
    ['1504', 2, 103.02, 98.98, '10:20', null, 'SUCCESS'],
    ['1605', 2, 102, 98, null, '10:40', 'FAILED'],
    ['3105', 2, 102, 98, null, null, 'MINUTE_DATA_MISSING']]);
  expect(row('2026-12-16', 'SHORT')).toEqual([
    ['2801', 2, 99.96, 104.04, '12:34', null, 'SUCCESS'],
    ['5347', 2, 98, 102, null, null, 'MISSED']]);
  expect(row('2026-12-18', 'LONG')).toEqual([
    ['1717', 2, 102, 98, null, '13:30', 'FAILED'],
    ['6147', 2, 102, 98, '10:00', null, 'MINUTE_DATA_MISMATCH']]);
});

test('成功率、平均漲跌幅與對照組', () => {
  const list = predictions(o, ['2026-12-11', '2026-12-14'], () => false);
  const long = stats(o, list.filter((p) => p.direction === 'LONG'));
  // 成功 2、失敗 2、未達 1；(1 - 1 + 0.5 + 0.5 + 2) / 5
  expect([long.success, long.failed, long.missed, long.undetermined]).toEqual([2, 2, 1, 0]);
  expect(long.successRate).toBeCloseTo(40, 8);
  expect(long.avgDirectionalChangePct).toBeCloseTo(0.6, 8);
  expect([long.dailyHitRate, long.dailyHitSample]).toEqual([80, 5]);
  // 12/14 沒有偏多股票，那天的對照組不計入
  expect(long.controlHitRate).toBeCloseTo((13 / 29) * 100, 8);
  expect(long.controlSample).toBe(29);

  const short = stats(o, list.filter((p) => p.direction === 'SHORT'));
  // 12/11：成功 1、無法判定 1；12/14：成功 1、失敗 2、未達 1、無法判定 1
  expect([short.success, short.failed, short.missed, short.undetermined]).toEqual([2, 2, 1, 2]);
  expect(short.successRate).toBeCloseTo(40, 8);
  // 跌為正：(1.5 + 2 + 1 + 0.5 - 0.8) / 5（8299 由 101 跌到 99.99）
  expect(short.avgDirectionalChangePct).toBeCloseTo(0.84, 8);
  expect(short.dailyHitSample).toBe(6); // 停牌的 5483 不列入
  expect(short.dailyHitRate).toBeCloseTo((5 / 6) * 100, 8);
  expect(short.controlHitRate).toBeCloseTo((((12 / 29) * 1 + (20 / 31) * 5) / 6) * 100, 8);
  expect(short.controlSample).toBe(60);
});

test('對照組沒有意外落在目標價上的股票', () => {
  const intended = ['4904', '9921', '1504', '2801', '1605'];
  for (const day of o.days.filter((d) => d >= '2026-12-11' && d < '2026-12-25')) {
    const { code, margin } = o.closestControlMargin(day);
    expect(margin > 0.005 || intended.includes(code), `${day} ${code} ${margin}`).toBe(true);
  }
});
