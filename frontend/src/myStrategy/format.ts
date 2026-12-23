import type { ExitReason, IndicatorOption, MyStrategyOptions, Operator, StrategyInput, TradeStatus } from './types';

export const EXIT_REASON_LABEL: Record<ExitReason, string> = {
  TAKE_PROFIT: '停利',
  STOP_LOSS: '停損',
  MAX_HOLDING: '持有天數到了',
  SCORE_WEAK: '評分轉弱',
  CONDITION_FAILED: '條件不再成立',
  DELISTED: '下市',
};

export const TRADE_STATUS_LABEL: Record<TradeStatus, string> = {
  CLOSED: '已賣出',
  OPEN: '持有中',
  NO_TRADE: '沒有成交',
  LIMIT_LOCKED: '漲跌停買不到',
  NO_CASH: '資金不足',
};

export const OPERATOR_LABEL: Record<string, string> = {
  GT: '大於',
  GTE: '大於等於',
  LT: '小於',
  LTE: '小於等於',
};

export function operatorLabel(op: string): string {
  return OPERATOR_LABEL[op] ?? op;
}

export const DIRECTION_LABEL = { LONG: '偏多', SHORT: '偏空', BOTH: '多空都做' } as const;
export const ALLOCATION_LABEL = { EQUAL: '平均分配', SCORE_WEIGHTED: '依評分加權', FIXED: '自己設定每檔金額' } as const;

const NUMBER = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const INTEGER = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 });

/** null、非數字顯示「—」，不當成 0。 */
export function fmtNumber(v: number | null | undefined): string {
  return v === null || v === undefined || Number.isNaN(v) ? '—' : NUMBER.format(v);
}

export function fmtMoney(v: number | null | undefined): string {
  return v === null || v === undefined || Number.isNaN(v) ? '—' : `${INTEGER.format(v)} 元`;
}

/** 百分比（後端已是 %）。signed 時正數加「+」，0 不加。 */
export function fmtPct(v: number | null | undefined, signed = false): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  const text = NUMBER.format(Math.abs(v));
  if (v < 0) return `−${text}%`;
  return `${signed && v > 0 ? '+' : ''}${text}%`;
}

/** 最大回撤用「下跌 x%」，同一頁固定這種寫法。回撤是 0 就說沒有下跌。 */
export function fmtDrawdown(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || Number.isNaN(pct)) return '—';
  return pct === 0 ? '沒有下跌' : `下跌 ${NUMBER.format(Math.abs(pct))}%`;
}

export function sign(v: number | null | undefined): 'up' | 'down' | 'flat' {
  if (v === null || v === undefined || v === 0 || Number.isNaN(v)) return 'flat';
  return v > 0 ? 'up' : 'down';
}

export function indicatorOf(options: MyStrategyOptions | null, key: string): IndicatorOption | undefined {
  return options?.indicators.find((i) => i.key === key);
}

// ---------- 驗證 ----------

export interface Draft {
  principal: number | null;
  strategy: StrategyInput;
}

/** 欄位路徑 → 提示。路徑和後端 400 的 `field` 寫法相同。 */
export type FieldErrors = Record<string, string>;

function range(options: MyStrategyOptions, field: string) {
  return options.ranges.find((r) => r.field === field);
}

function checkRange(errors: FieldErrors, options: MyStrategyOptions, field: string, value: number | null, label: string, unit = '') {
  if (value === null || Number.isNaN(value)) {
    errors[field] = `請輸入${label}`;
    return;
  }
  const r = range(options, field);
  if (!r) return;
  if (value < r.min || value > r.max) {
    errors[field] = `${label}要在 ${r.min}${unit} 到 ${r.max}${unit} 之間，請調整`;
  }
}

export function validateDraft(draft: Draft, options: MyStrategyOptions): FieldErrors {
  const errors: FieldErrors = {};
  const s = draft.strategy;
  checkRange(errors, options, 'principal', draft.principal, '投入金額', ' 元');
  if (s.score.rsiWeight + s.score.macdWeight + s.score.ma5Weight === 0) {
    errors['strategy.score.rsiWeight'] = 'RSI、MACD、均線的比重不能全部是 0，至少要有一個大於 0';
  }
  for (const [k, label] of [
    ['rsiWeight', 'RSI 比重'],
    ['macdWeight', 'MACD 比重'],
    ['ma5Weight', '均線比重'],
  ] as const) {
    checkRange(errors, options, `strategy.score.${k}`, s.score[k], label);
  }
  checkRange(errors, options, 'strategy.score.technicalWeight', s.score.technicalWeight, '技術面比重');
  checkRange(errors, options, 'strategy.score.entryThreshold', s.score.entryThreshold, '入選最低分數');

  if (s.conditions.items.length > options.maxConditions) {
    errors['strategy.conditions.items'] = `條件最多 ${options.maxConditions} 個，請刪除幾個`;
  }
  s.conditions.items.forEach((c, i) => {
    const ind = indicatorOf(options, c.indicatorKey);
    const field = `strategy.conditions.items[${i}].value`;
    if (Number.isNaN(c.value) || c.value === null) {
      errors[field] = '請輸入數值';
    } else if (ind && ((ind.min !== null && c.value < ind.min) || (ind.max !== null && c.value > ind.max))) {
      errors[field] = `${ind.label}的數值要在 ${ind.min ?? '不限'} 到 ${ind.max ?? '不限'}${ind.unit ?? ''} 之間`;
    }
  });

  for (const key of ['takeProfit', 'stopLoss'] as const) {
    const rule = s.exit[key];
    if (!rule) continue;
    checkRange(errors, options, `strategy.exit.${key}.${rule.mode}`, rule.value, key === 'takeProfit' ? '停利' : '停損', rule.mode === 'PCT' ? '%' : ' 倍');
  }
  checkRange(errors, options, 'strategy.exit.maxHoldingDays', s.exit.maxHoldingDays, '最長持有天數', ' 天');
  if (s.exit.conditionsFail && s.conditions.items.length === 0) {
    errors['strategy.exit.conditionsFail'] = '沒有設定條件，不能選「條件不再成立就賣出」';
  }

  checkRange(errors, options, 'strategy.allocation.maxPositions', s.allocation.maxPositions, '同時最多持有', ' 檔');
  if (s.allocation.mode === 'FIXED') {
    const amount = s.allocation.amountPerStock;
    const r = range(options, 'strategy.allocation.amountPerStock');
    if (amount === null || Number.isNaN(amount)) {
      errors['strategy.allocation.amountPerStock'] = '請輸入每檔金額';
    } else if (r && amount < r.min) {
      errors['strategy.allocation.amountPerStock'] = `每檔金額至少 ${INTEGER.format(r.min)} 元`;
    } else if (draft.principal !== null && amount > draft.principal) {
      errors['strategy.allocation.amountPerStock'] = '每檔金額不能超過投入金額，請調低';
    }
  }
  return errors;
}

/** 後端 400 的 field 可能是陣列索引或不同寫法；找不到對應欄位時回傳 null，由畫面顯示在表單頂端。 */
export function matchField(field: string | null, known: Iterable<string>): string | null {
  if (!field) return null;
  for (const k of known) if (k === field) return k;
  return field;
}

/** 送出前整理：沒用到的欄位一律 null，條件為空時關閉「條件不再成立」。 */
export function normalizeStrategy(s: StrategyInput): StrategyInput {
  const noConditions = s.conditions.items.length === 0;
  return {
    ...s,
    exit: { ...s.exit, conditionsFail: noConditions ? false : s.exit.conditionsFail },
    allocation: { ...s.allocation, amountPerStock: s.allocation.mode === 'FIXED' ? s.allocation.amountPerStock : null },
  };
}

export function strategySignature(principal: number, strategy: StrategyInput): string {
  return JSON.stringify({ principal, strategy: normalizeStrategy(strategy) });
}

export function countDecimals(step: number): number {
  const text = String(step);
  const dot = text.indexOf('.');
  return dot < 0 ? 0 : text.length - dot - 1;
}

export type { Operator };

/** 後端 400 的 field 寫法可能略有不同（例如 takeProfit.value），對應到畫面欄位使用的寫法。 */
export function canonicalField(field: string | null, s: StrategyInput): string | null {
  if (!field) return null;
  const exit = /^strategy\.exit\.(takeProfit|stopLoss)(?:\.(?:value|mode|PCT|ATR))?$/.exec(field);
  if (exit) {
    const rule = s.exit[exit[1] as 'takeProfit' | 'stopLoss'];
    return `strategy.exit.${exit[1]}.${rule?.mode ?? 'PCT'}`;
  }
  const cond = /^strategy\.conditions\.items\[(\d+)\](?:\.\w+)?$/.exec(field);
  if (cond) return `strategy.conditions.items[${cond[1]}].value`;
  if (/^strategy\.score\.(rsiWeight|macdWeight|ma5Weight)$/.test(field)) return field;
  return field;
}
