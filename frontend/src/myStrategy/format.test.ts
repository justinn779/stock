import { describe, expect, it } from 'vitest';
import { DEFAULT_STRATEGY, OPTIONS } from './fixtures';
import { canonicalField, fmtDrawdown, fmtMoney, fmtPct, normalizeStrategy, validateDraft } from './format';

const base = { principal: 100000, strategy: DEFAULT_STRATEGY };

describe('validateDraft', () => {
  it('預設設定沒有錯誤', () => {
    expect(validateDraft(base, OPTIONS)).toEqual({});
  });

  it('三個比重全 0 要提示', () => {
    const s = { ...DEFAULT_STRATEGY, score: { ...DEFAULT_STRATEGY.score, rsiWeight: 0, macdWeight: 0, ma5Weight: 0 } };
    expect(validateDraft({ ...base, strategy: s }, OPTIONS)['strategy.score.rsiWeight']).toMatch(/不能全部是 0/);
  });

  it('投入金額超出範圍、空白', () => {
    expect(validateDraft({ ...base, principal: 5000 }, OPTIONS).principal).toMatch(/10000/);
    expect(validateDraft({ ...base, principal: null }, OPTIONS).principal).toMatch(/請輸入/);
  });

  it('最長持有天數超出範圍', () => {
    const s = { ...DEFAULT_STRATEGY, exit: { ...DEFAULT_STRATEGY.exit, maxHoldingDays: 61 } };
    expect(validateDraft({ ...base, strategy: s }, OPTIONS)['strategy.exit.maxHoldingDays']).toMatch(/1.*60/);
  });

  it('停利停損依模式使用不同範圍', () => {
    const s = { ...DEFAULT_STRATEGY, exit: { ...DEFAULT_STRATEGY.exit, stopLoss: { mode: 'ATR' as const, value: 20 } } };
    expect(validateDraft({ ...base, strategy: s }, OPTIONS)['strategy.exit.stopLoss.ATR']).toMatch(/0.1.*10/);
    const ok = { ...DEFAULT_STRATEGY, exit: { ...DEFAULT_STRATEGY.exit, stopLoss: { mode: 'ATR' as const, value: 2 } } };
    expect(validateDraft({ ...base, strategy: ok }, OPTIONS)).toEqual({});
  });

  it('沒有條件卻要「條件不再成立」', () => {
    const s = { ...DEFAULT_STRATEGY, exit: { ...DEFAULT_STRATEGY.exit, conditionsFail: true } };
    expect(validateDraft({ ...base, strategy: s }, OPTIONS)['strategy.exit.conditionsFail']).toBeTruthy();
  });

  it('自己設定每檔金額：不能超過投入金額、不能空白', () => {
    const fixed = (amount: number | null) => ({ ...DEFAULT_STRATEGY, allocation: { mode: 'FIXED' as const, amountPerStock: amount, maxPositions: 5 } });
    expect(validateDraft({ ...base, strategy: fixed(200000) }, OPTIONS)['strategy.allocation.amountPerStock']).toMatch(/不能超過/);
    expect(validateDraft({ ...base, strategy: fixed(null) }, OPTIONS)['strategy.allocation.amountPerStock']).toMatch(/請輸入/);
    expect(validateDraft({ ...base, strategy: fixed(500) }, OPTIONS)['strategy.allocation.amountPerStock']).toMatch(/至少/);
    expect(validateDraft({ ...base, strategy: fixed(20000) }, OPTIONS)).toEqual({});
  });

  it('條件數值依指標範圍檢查', () => {
    const s = { ...DEFAULT_STRATEGY, conditions: { logic: 'AND' as const, items: [{ indicatorKey: 'RSI14', operator: 'LT' as const, value: 130 }] } };
    expect(validateDraft({ ...base, strategy: s }, OPTIONS)['strategy.conditions.items[0].value']).toMatch(/0.*100/);
  });
});

describe('normalizeStrategy', () => {
  it('沒有條件時關閉「條件不再成立」；不是自己設定時每檔金額是 null；其他欄位原樣保留', () => {
    const s = {
      ...DEFAULT_STRATEGY,
      picksPerDirection: 3,
      skipLimitLocked: false,
      exit: { ...DEFAULT_STRATEGY.exit, conditionsFail: true },
      allocation: { mode: 'EQUAL' as const, amountPerStock: 5000, maxPositions: 5 },
    };
    const n = normalizeStrategy(s);
    expect(n.exit.conditionsFail).toBe(false);
    expect(n.allocation.amountPerStock).toBeNull();
    expect(n.picksPerDirection).toBe(3);
    expect(n.skipLimitLocked).toBe(false);
  });
});

describe('顯示格式', () => {
  it('null 顯示「—」，不是 0', () => {
    expect(fmtPct(null)).toBe('—');
    expect(fmtMoney(null)).toBe('—');
    expect(fmtDrawdown(null)).toBe('—');
  });
  it('正數加「+」、負數用「−」、0 不加', () => {
    expect(fmtPct(18.3, true)).toBe('+18.3%');
    expect(fmtPct(-4.2, true)).toBe('−4.2%');
    expect(fmtPct(0, true)).toBe('0%');
    expect(fmtDrawdown(8.1)).toBe('下跌 8.1%');
  });
  it('後端 400 的 field 對應到畫面欄位', () => {
    expect(canonicalField('strategy.exit.takeProfit.value', DEFAULT_STRATEGY)).toBe('strategy.exit.takeProfit.PCT');
    expect(canonicalField('strategy.conditions.items[2]', DEFAULT_STRATEGY)).toBe('strategy.conditions.items[2].value');
    expect(canonicalField(null, DEFAULT_STRATEGY)).toBeNull();
  });
});
