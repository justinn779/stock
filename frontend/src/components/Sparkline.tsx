import { useColorConvention } from '../hooks/useColorConvention';

interface Props {
  values: number[];
  width?: number;
  height?: number;
}

/** 自選股列表用的小走勢圖，看頭尾判斷漲跌並套用統一漲跌色。 */
export function Sparkline({ values, width = 56, height = 24 }: Props) {
  const { colors } = useColorConvention();
  const clean = values.filter((v) => Number.isFinite(v));
  if (clean.length < 2) {
    return <svg width={width} height={height} aria-hidden="true" />;
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const range = max - min || 1;
  const stepX = width / (clean.length - 1);
  const points = clean.map((v, i) => {
    const x = i * stepX;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const color = clean[clean.length - 1] >= clean[0] ? colors.up : colors.down;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
