import { describe, expect, it } from 'vitest';
import { RULE_TEMPLATES, plainCondition, plainConditions, triggerView } from './ruleText';
import type { IndicatorCatalogEntry, SmartOrderCondition, SmartOrderRule, SmartOrderTriggerLog } from './types';

const CAT: IndicatorCatalogEntry[] = [
  { key: 'PRICE_LAST', label: '價格：目前成交價', timing: 'INTRADAY', scope: 'STOCK', valueType: 'NUMBER' },
  { key: 'PRICE_VS_MA20', label: '價格：目前價 - MA20', timing: 'INTRADAY', scope: 'STOCK', valueType: 'NUMBER' },
];
const c = (indicatorKey: string, operator: SmartOrderCondition['operator'], value: string): SmartOrderCondition => ({ indicatorKey, operator, value });

describe('plainCondition（白話條件）', () => {
  it.each([
    [c('PRICE_VS_MA20', 'LT', '0'), '目前價跌破 20 日均線'],
    [c('PRICE_VS_MA20', 'LTE', '0'), '目前價跌破 20 日均線'],
    [c('PRICE_VS_MA20', 'GT', '0'), '目前價站上 20 日均線'],
    [c('PRICE_VS_MA20', 'GTE', '0'), '目前價站上 20 日均線'],
    [c('PRICE_VS_MA5', 'GT', '0'), '目前價站上 5 日均線'],
    [c('PRICE_VS_MA10', 'GT', '0'), '目前價站上 10 日均線'],
    [c('BOLL_UPPER_DIFF', 'GT', '0'), '目前價突破布林上緣'],
    [c('BOLL_LOWER_DIFF', 'LT', '0'), '目前價跌破布林下緣'],
    [c('PRICE_CHANGE_PCT', 'GTE', '3'), '今日漲幅達 3% 以上'],
    [c('PRICE_CHANGE_PCT', 'LTE', '-3'), '今日跌幅達 3% 以上'],
    [c('RSI14', 'GTE', '70'), 'RSI 達 70 以上（過熱）'],
    [c('RSI14', 'LTE', '30'), 'RSI 在 30 以下（過冷）'],
  ])('%j → %s', (cond, text) => expect(plainCondition(cond, CAT)).toBe(text));

  it('其他：目錄 label 去掉前綴＋運算子', () => {
    expect(plainCondition(c('PRICE_LAST', 'GTE', '2200'), CAT)).toBe('目前成交價達 2200 以上');
    expect(plainCondition(c('PRICE_VS_MA20', 'GT', '5'), CAT)).toBe('目前價 - MA20 高於 5');
    expect(plainCondition(c('PRICE_LAST', 'LT', '10'), CAT)).toBe('目前成交價低於 10');
    expect(plainCondition(c('PRICE_LAST', 'EQ', '10'), CAT)).toBe('目前成交價等於 10');
  });
  it('目錄裡找不到的代碼', () => expect(plainCondition(c('NOPE', 'GT', '1'), CAT)).toBe('未知條件'));
  it('多個條件依 AND／OR 接起來', () => {
    const list = [c('PRICE_CHANGE_PCT', 'GTE', '3'), c('PRICE_CHANGE_PCT', 'LTE', '-3')];
    expect(plainConditions(list, 'OR', CAT)).toBe('今日漲幅達 3% 以上，或今日跌幅達 3% 以上');
    expect(plainConditions(list, 'AND', CAT)).toBe('今日漲幅達 3% 以上，且今日跌幅達 3% 以上');
  });
  it('範本都有白話', () => {
    expect(RULE_TEMPLATES.map((t) => plainConditions(t.intraday, t.logic, CAT))).toEqual([
      '目前價跌破 20 日均線',
      '目前價站上 20 日均線',
      '今日漲幅達 3% 以上，或今日跌幅達 3% 以上',
      'RSI 達 70 以上（過熱）',
      'RSI 在 30 以下（過冷）',
    ]);
  });
});

describe('triggerView（通知紀錄）', () => {
  const log = (over: Partial<SmartOrderTriggerLog> = {}): SmartOrderTriggerLog => ({
    id: 1, ruleId: 3, ruleName: '台積電跌破月線', ruleScope: 'STOCK', ruleMarket: 'TW', ruleCode: '2330',
    triggeredAt: '2026-12-24T10:32:05+08:00', stage: 'INTRADAY', matchedConditions: [c('PRICE_VS_MA20', 'LT', '0')],
    notifyStatus: 'SENT', errorMessage: null, ...over,
  });
  const rule = { id: 3, name: '目前名稱', scope: 'STOCK', market: 'TW', code: '2330', conditionLogic: 'AND' } as SmartOrderRule;

  it('優先用快照，規則改名或刪除都不變', () => {
    expect(triggerView(log(), [rule], CAT)).toMatchObject({ ruleName: '台積電跌破月線', stockLabel: '2330', conditions: '目前價跌破 20 日均線', deleted: false });
    expect(triggerView(log(), [], CAT).ruleName).toBe('台積電跌破月線');
  });
  it('舊紀錄（快照是 null）用目前的規則', () => {
    const old = log({ ruleName: null, ruleScope: null, ruleMarket: null, ruleCode: null });
    expect(triggerView(old, [rule], CAT)).toMatchObject({ ruleName: '目前名稱', stockLabel: '2330' });
  });
  it('舊紀錄而且規則刪了：已刪除的規則，條件照常顯示', () => {
    const old = log({ ruleName: null, ruleScope: null, ruleMarket: null, ruleCode: null });
    expect(triggerView(old, [], CAT)).toMatchObject({ ruleName: '已刪除的規則', deleted: true, conditions: '目前價跌破 20 日均線' });
  });
  it('大盤規則', () => {
    expect(triggerView(log({ ruleScope: 'MARKET', ruleCode: null }), [], CAT).stockLabel).toBe('台股大盤');
  });
});
