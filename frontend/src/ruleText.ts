import type { IndicatorCatalogEntry, SmartOrderCondition, SmartOrderRule, SmartOrderTriggerLog } from './types';

/** 條件通知的白話顯示（規則清單、通知紀錄、首頁共用）。 */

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

/** 「目前價 − 參考線」類指標：參考線的白話名稱。 */
const DIFF_REF: Record<string, { subject: string; ref: string; unit: string }> = {
  PRICE_VS_MA5: { subject: '目前價', ref: ' 5 日均線', unit: '元' },
  PRICE_VS_MA10: { subject: '目前價', ref: ' 10 日均線', unit: '元' },
  PRICE_VS_MA20: { subject: '目前價', ref: ' 20 日均線', unit: '元' },
  BOLL_UPPER_DIFF: { subject: '目前價', ref: '布林上緣', unit: '元' },
  BOLL_LOWER_DIFF: { subject: '目前價', ref: '布林下緣', unit: '元' },
  INDEX_VS_MA_MONTH: { subject: '加權指數', ref: '月線', unit: '點' },
  INDEX_VS_MA_QUARTER: { subject: '加權指數', ref: '季線', unit: '點' },
  INDEX_VS_MA_YEAR: { subject: '加權指數', ref: '年線', unit: '點' },
};

/** 差值類條件的白話：正數、負數、0 都說成「高／低多少」或「站上／跌破」。 */
function plainDiff(key: string, op: SmartOrderCondition['operator'], n: number): string | null {
  const d = DIFF_REF[key];
  if (!d) return null;
  const { subject, ref, unit } = d;
  const abs = Math.abs(n);
  if (op === 'EQ') {
    if (n === 0) return `${subject}剛好等於${ref}`;
    return `${subject}比${ref}${n > 0 ? '高' : '低'}剛好 ${abs} ${unit}`;
  }
  const up = op === 'GT' || op === 'GTE';
  if (n === 0 && key === 'BOLL_UPPER_DIFF' && up) return '目前價突破布林上緣';
  if (up) {
    if (n === 0) return `${subject}站上${ref}`;
    if (n > 0) return `${subject}比${ref}高 ${abs} ${unit}以上`;
    return `${subject}沒有比${ref}低超過 ${abs} ${unit}`;
  }
  if (n === 0) return `${subject}跌破${ref}`;
  if (n < 0) return `${subject}比${ref}低 ${abs} ${unit}以上`;
  return `${subject}沒有比${ref}高超過 ${n} ${unit}`;
}

export function plainCondition(c: SmartOrderCondition, catalog: IndicatorCatalogEntry[] = []): string {
  const { indicatorKey: key, operator: op, value } = c;
  const n = num(value);

  if (n !== null) {
    const diff = plainDiff(key, op, n);
    if (diff) return diff;
    if (key === 'PRICE_CHANGE_PCT') {
      if (op === 'GTE' && n > 0) return `今日漲幅達 ${n}% 以上`;
      if (op === 'LTE' && n < 0) return `今日跌幅達 ${Math.abs(n)}% 以上`;
      if (op === 'GT' && n >= 0) return `今日漲幅超過 ${n}%`;
      if (op === 'LT' && n <= 0) return `今日跌幅超過 ${Math.abs(n)}%`;
      const t = { GT: `高於 ${n}%`, GTE: `達 ${n}% 以上`, LT: `低於 ${n}%`, LTE: `在 ${n}% 以下`, EQ: `等於 ${n}%` };
      return `今日漲跌幅${t[op]}`;
    }
    if (key === 'RSI14') {
      if (op === 'GTE') return `RSI 達 ${n} 以上${n === 70 ? '（過熱）' : ''}`;
      if (op === 'LTE') return `RSI 在 ${n} 以下${n === 30 ? '（過冷）' : ''}`;
    }
    if (key === 'PRICE_LAST') {
      const t = { GT: `高於 ${n} 元`, GTE: `達 ${n} 元以上`, LT: `低於 ${n} 元`, LTE: `在 ${n} 元以下`, EQ: `等於 ${n} 元` };
      return `目前價${t[op]}`;
    }
    if (key === 'VOLUME_RATIO') {
      if (op === 'GTE' || op === 'GT') return `成交量${op === 'GT' ? '超過' : '達'}近 20 日均量的 ${n} 倍${op === 'GT' ? '' : '以上'}`;
      if (op === 'LTE' || op === 'LT') return `成交量${op === 'LT' ? '不到' : '在'}近 20 日均量的 ${n} 倍${op === 'LT' ? '' : '以下'}`;
    }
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
