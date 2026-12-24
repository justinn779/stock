import { describe, expect, it } from 'vitest';
import { NO_SCORE_TEXT, plainSummary } from './plainSummary';

const dims = (t: number, c: number, f: number, m: number) => [
  { dimension: 'TECHNICAL', score: t },
  { dimension: 'CHIP', score: c },
  { dimension: 'FUNDAMENTAL', score: f },
  { dimension: 'MACRO', score: m },
];

describe('plainSummary（白話結論）', () => {
  it('偏弱兩個原因', () => expect(plainSummary({ action: 'SELL', dimensions: dims(0, -1, 0, -1) })).toBe('短期偏弱：法人偏賣、景氣環境不利'));
  it('偏強取前兩名', () => expect(plainSummary({ action: 'BUY', dimensions: dims(0.5, 1, 0.2, 0) })).toBe('短期偏強：法人偏買、走勢轉強'));
  it('同分依 技術→籌碼→基本面→總經', () => expect(plainSummary({ action: 'BUY', dimensions: dims(1, 1, 1, 0) })).toBe('短期偏強：走勢轉強、法人偏買'));
  it('中性有正有負：各取最極端的一個', () => expect(plainSummary({ action: 'HOLD', dimensions: dims(0.5, -1, 0, 0) })).toBe('短期中性：走勢轉強，但法人偏賣'));
  it('中性只有正或只有負：沒有原因', () => {
    expect(plainSummary({ action: 'HOLD', dimensions: dims(0, 0, 0, 0) })).toBe('短期中性：沒有明顯的強弱訊號');
    expect(plainSummary({ action: 'HOLD', dimensions: dims(0.3, 0.2, 0, 0) })).toBe('短期中性：沒有明顯的強弱訊號');
  });
  it('傾向和面向不一致：只寫傾向', () => expect(plainSummary({ action: 'BUY', dimensions: dims(0, 0, 0, -1) })).toBe('短期偏強'));
  it('缺面向：略過', () => {
    expect(plainSummary({ action: 'SELL', dimensions: [{ dimension: 'TECHNICAL', score: -1 }] })).toBe('短期偏弱：走勢轉弱');
    expect(plainSummary({ action: 'BUY', dimensions: [] })).toBe('短期偏強');
  });
  it('沒有 SHORT 或載入失敗', () => {
    expect(plainSummary(null)).toBe(NO_SCORE_TEXT);
    expect(plainSummary(undefined)).toBe(NO_SCORE_TEXT);
  });
  it('分數是 NaN 的面向略過', () => expect(plainSummary({ action: 'SELL', dimensions: dims(Number.NaN, -1, 0, 0) })).toBe('短期偏弱：法人偏賣'));
});
