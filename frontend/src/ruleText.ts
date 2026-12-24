import type { IndicatorCatalogEntry, SmartOrderCondition, SmartOrderRule, SmartOrderTriggerLog } from './types';

/** 條件通知的白話顯示（規則清單、通知紀錄、首頁共用）。 */

const MA_LABEL: Record<string, string> = { PRICE_VS_MA5: '5', PRICE_VS_MA10: '10', PRICE_VS_MA20: '20' };

function isZero(v: string): boolean {
  return v.trim() !== '' && Number(v) === 0;
}

function num(v: string): number | null {
  const n = Number(v);
  return v.trim() !== '' && Number.isFinite(n) ? n : null;
}

/** 目錄的 label 常見「價格：目前價 - MA20」，去掉「價格：」這類前綴。 */
export function stripLabelPrefix(label: string): string {
  return label.replace(/^[^：:]{1,6}[：:]\s*/, '');
}

const OP_TEXT: Record<SmartOrderCondition['operator'], (v: string) => string> = {
  GT: (v) => `高於 ${v}`,
  GTE: (v) => `達 ${v} 以上`,
  LT: (v) => `低於 ${v}`,
  LTE: (v) => `在 ${v} 以下`,
  EQ: (v) => `等於 ${v}`,
};

export function plainCondition(c: SmartOrderCondition, catalog: IndicatorCatalogEntry[] = []): string {
  const { indicatorKey: key, operator: op, value } = c;
  const n = num(value);

  const ma = MA_LABEL[key];
  if (ma && isZero(value)) {
    if (op === 'LT' || op === 'LTE') return `目前價跌破 ${ma} 日均線`;
    if (op === 'GT' || op === 'GTE') return `目前價站上 ${ma} 日均線`;
  }
  if (key === 'BOLL_UPPER_DIFF' && isZero(value) && (op === 'GT' || op === 'GTE')) return '目前價突破布林上緣';
  if (key === 'BOLL_LOWER_DIFF' && isZero(value) && (op === 'LT' || op === 'LTE')) return '目前價跌破布林下緣';
  if (key === 'PRICE_CHANGE_PCT' && n !== null) {
    if (op === 'GTE' && n > 0) return `今日漲幅達 ${n}% 以上`;
    if (op === 'LTE' && n < 0) return `今日跌幅達 ${Math.abs(n)}% 以上`;
  }
  if (key === 'RSI14' && n !== null) {
    if (op === 'GTE') return `RSI 達 ${n} 以上${n === 70 ? '（過熱）' : ''}`;
    if (op === 'LTE') return `RSI 在 ${n} 以下${n === 30 ? '（過冷）' : ''}`;
  }

  const entry = catalog.find((x) => x.key === key);
  if (!entry) return '未知條件';
  const label = stripLabelPrefix(entry.label);
  const sep = /[A-Za-z0-9%)]$/.test(label) ? ' ' : '';
  return `${label}${sep}${OP_TEXT[op](value)}`;
}

export function plainConditions(list: SmartOrderCondition[], logic: 'AND' | 'OR', catalog: IndicatorCatalogEntry[] = []): string {
  return list.map((c) => plainCondition(c, catalog)).join(logic === 'OR' ? '，或' : '，且');
}

/** 一條規則的完整白話：盤後、盤中兩組各自一句。 */
export function describeRule(
  rule: Pick<SmartOrderRule, 'eodConditions' | 'intradayConditions' | 'conditionLogic'>,
  catalog: IndicatorCatalogEntry[] = [],
): string {
  const parts: string[] = [];
  if (rule.eodConditions.length > 0) parts.push(`盤後：${plainConditions(rule.eodConditions, rule.conditionLogic, catalog)}`);
  if (rule.intradayConditions.length > 0) parts.push(`盤中：${plainConditions(rule.intradayConditions, rule.conditionLogic, catalog)}`);
  return parts.join('；') || '沒有條件';
}

export interface RuleTemplate {
  id: string;
  name: string;
  intraday: SmartOrderCondition[];
  logic: 'AND' | 'OR';
}

export const RULE_TEMPLATES: RuleTemplate[] = [
  { id: 'below-ma20', name: '跌破 20 日均線', logic: 'AND', intraday: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'LT', value: '0' }] },
  { id: 'above-ma20', name: '站上 20 日均線', logic: 'AND', intraday: [{ indicatorKey: 'PRICE_VS_MA20', operator: 'GT', value: '0' }] },
  {
    id: 'move-3pct',
    name: '單日漲跌超過 3%',
    logic: 'OR',
    intraday: [
      { indicatorKey: 'PRICE_CHANGE_PCT', operator: 'GTE', value: '3' },
      { indicatorKey: 'PRICE_CHANGE_PCT', operator: 'LTE', value: '-3' },
    ],
  },
  { id: 'rsi-hot', name: 'RSI 過熱', logic: 'AND', intraday: [{ indicatorKey: 'RSI14', operator: 'GTE', value: '70' }] },
  { id: 'rsi-cold', name: 'RSI 過冷', logic: 'AND', intraday: [{ indicatorKey: 'RSI14', operator: 'LTE', value: '30' }] },
];

export interface TriggerView {
  ruleName: string;
  /** 股票代號；大盤規則為 null */
  stock: string | null;
  stockLabel: string;
  conditions: string;
  deleted: boolean;
}

/** 通知紀錄一筆要顯示的內容：優先用觸發當時的快照，舊紀錄再用目前規則，規則刪了就寫「已刪除的規則」。 */
export function triggerView(t: SmartOrderTriggerLog, rules: SmartOrderRule[], catalog: IndicatorCatalogEntry[]): TriggerView {
  const rule = rules.find((r) => r.id === t.ruleId);
  const ruleName = t.ruleName ?? rule?.name ?? '已刪除的規則';
  const scope = t.ruleScope ?? rule?.scope ?? null;
  const code = t.ruleCode ?? rule?.code ?? null;
  const market = t.ruleMarket ?? rule?.market ?? null;
  const stockLabel = scope === 'MARKET' ? (market === 'US' ? '美股大盤' : '台股大盤') : (code ?? '');
  return {
    ruleName,
    stock: scope === 'MARKET' ? null : code,
    stockLabel,
    conditions: plainConditions(t.matchedConditions, rule?.conditionLogic ?? 'AND', catalog),
    deleted: !rule && (t.ruleName === null || t.ruleName === undefined),
  };
}
