import type { DimensionScore } from './types';

export type Tendency = 'BUY' | 'SELL' | 'HOLD';

const ORDER = ['TECHNICAL', 'CHIP', 'FUNDAMENTAL', 'MACRO'] as const;

const UP: Record<string, string> = {
  TECHNICAL: '走勢轉強',
  CHIP: '法人偏買',
  FUNDAMENTAL: '基本面轉好',
  MACRO: '景氣環境有利',
};
const DOWN: Record<string, string> = {
  TECHNICAL: '走勢轉弱',
  CHIP: '法人偏賣',
  FUNDAMENTAL: '基本面轉差',
  MACRO: '景氣環境不利',
};

export const NO_SCORE_TEXT = '評分資料不足，暫時無法判斷';

interface Input {
  action: Tendency;
  dimensions: Pick<DimensionScore, 'dimension' | 'score'>[];
}

/**
 * 個股標題下的一句白話結論（只組句，不改任何評分）。
 * 傾向看 action；原因只看各面向分數的正負，0 與缺少的面向略過。
 * 偏強取分數最高的正向面向最多 2 個、偏弱取分數最低的負向面向最多 2 個，同分依 技術→籌碼→基本面→總經。
 * 中性時有正有負就各取最極端的一個，否則沒有原因。
 */
export function plainSummary(input: Input | null | undefined, horizonLabel = '短期'): string {
  if (!input) return NO_SCORE_TEXT;
  const dims = ORDER.map((d) => input.dimensions.find((x) => x.dimension === d)).filter(
    (x): x is Pick<DimensionScore, 'dimension' | 'score'> => !!x && Number.isFinite(x.score),
  );
  const rank = (d: string) => ORDER.indexOf(d as (typeof ORDER)[number]);
  const positives = dims.filter((d) => d.score > 0).sort((a, b) => b.score - a.score || rank(a.dimension) - rank(b.dimension));
  const negatives = dims.filter((d) => d.score < 0).sort((a, b) => a.score - b.score || rank(a.dimension) - rank(b.dimension));

  if (input.action === 'BUY') {
    const reasons = positives.slice(0, 2).map((d) => UP[d.dimension]);
    return `${horizonLabel}偏強${reasons.length ? `：${reasons.join('、')}` : ''}`;
  }
  if (input.action === 'SELL') {
    const reasons = negatives.slice(0, 2).map((d) => DOWN[d.dimension]);
    return `${horizonLabel}偏弱${reasons.length ? `：${reasons.join('、')}` : ''}`;
  }
  if (positives.length > 0 && negatives.length > 0) {
    return `${horizonLabel}中性：${UP[positives[0].dimension]}，但${DOWN[negatives[0].dimension]}`;
  }
  return `${horizonLabel}中性：沒有明顯的強弱訊號`;
}
