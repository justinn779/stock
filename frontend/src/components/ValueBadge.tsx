import { useColorConvention } from '../hooks/useColorConvention';
import { ArrowDownIcon, ArrowUpIcon, MinusIcon } from './Icons';

interface Props {
  /** 原始數值（已經是「漲跌／增減」方向那個數字，null 代表無資料）。 */
  value: number | null;
  /** 把數值格式化成要顯示的文字，例如 (v) => `${v.toFixed(2)}%`。傳入的是絕對值。 */
  format: (absValue: number) => string;
  /** 數值越小代表越好的情況（例如失業率下降＝正面），顏色跟著反過來。 */
  invert?: boolean;
  /** 視為持平的門檻，預設 0.005。 */
  flatThreshold?: number;
}

/**
 * 全站共用的「正負值徽章」：曾經有 4~6 個元件各自土炮一份幾乎一樣的邏輯，
 * 漲跌色也各寫各的、沒有統一依據，整合成這一個，顏色一律跟著 useColorConvention() 走。
 */
export function ValueBadge({ value, format, invert = false, flatThreshold = 0.005 }: Props) {
  const { colors } = useColorConvention();

  if (value === null) {
    return (
      <span className="value-badge value-flat" style={{ color: 'var(--text-weak)' }}>
        <MinusIcon size={12} /> 無資料
      </span>
    );
  }
  if (Math.abs(value) < flatThreshold) {
    return (
      <span className="value-badge value-flat" style={{ color: 'var(--text-weak)' }}>
        <MinusIcon size={12} /> {format(0)}
      </span>
    );
  }
  const isUp = invert ? value < 0 : value > 0;
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className="value-badge" style={{ color: isUp ? colors.up : colors.down }}>
      <Icon size={12} /> {format(Math.abs(value))}
    </span>
  );
}
