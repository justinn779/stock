import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useColorConvention } from '../hooks/useColorConvention';
import type { PriceHistoryBar, QuoteSummary } from '../types';
import { TrendIcon } from './Icons';
import { Skeleton } from './Skeleton';
import { FreshnessNote, type SectionStatus } from './FreshnessNote';

interface Props {
  symbol: string | null;
  priceHistory: PriceHistoryBar[];
  /** 剛追蹤、還沒有日線資料時，退而求其次用即時洗價序列畫一條簡單折線。 */
  fallbackHistory: QuoteSummary[];
  loading: boolean;
  status?: SectionStatus;
}

type Period = '1M' | '3M' | '6M' | '1Y';
type SubChart = 'RSI' | 'MACD';

const PERIOD_BARS: Record<Period, number> = { '1M': 22, '3M': 66, '6M': 127, '1Y': 252 };

interface CandleShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: PriceHistoryBar;
  upColor: string;
  downColor: string;
}

// recharts 的自訂 shape 型別對外部額外 props 支援得不好，這裡用寬鬆型別收它傳進來的 bar 幾何資訊，
// upColor/downColor 由呼叫端用 closure 帶進來，不是靠它的型別系統推導。
function Candle({ x = 0, y = 0, width = 0, height = 0, payload, upColor, downColor }: CandleShapeProps) {
  if (!payload || payload.open === null || payload.high === null || payload.low === null || payload.close === null) {
    return null;
  }
  const { open, high, low, close } = payload;
  const range = high - low;
  if (range <= 0) {
    return null;
  }
  const color = close >= open ? upColor : downColor;
  const scaleY = (value: number) => y + height * (1 - (value - low) / range);
  const openY = scaleY(open);
  const closeY = scaleY(close);
  const bodyTop = Math.min(openY, closeY);
  const bodyHeight = Math.max(Math.abs(closeY - openY), 1);
  const wickX = x + width / 2;
  const bodyWidth = Math.max(width * 0.6, 2);
  const bodyX = x + (width - bodyWidth) / 2;
  return (
    <g>
      <line x1={wickX} x2={wickX} y1={y} y2={y + height} stroke={color} strokeWidth={1} />
      <rect x={bodyX} y={bodyTop} width={bodyWidth} height={bodyHeight} fill={color} />
    </g>
  );
}

function formatDate(tradeDate: string): string {
  return tradeDate.slice(5);
}

export function TrendPanel({ symbol, priceHistory, fallbackHistory, loading, status }: Props) {
  const { colors } = useColorConvention();
  const [period, setPeriod] = useState<Period>('3M');
  const [sub, setSub] = useState<SubChart>('RSI');

  const data = useMemo(() => {
    const sliced = priceHistory.slice(-PERIOD_BARS[period]);
    return sliced.map((bar) => ({
      ...bar,
      date: formatDate(bar.tradeDate),
      hlRange: bar.high !== null && bar.low !== null ? [bar.low, bar.high] : null,
    }));
  }, [priceHistory, period]);

  const summary = useMemo(() => {
    if (data.length === 0) {
      return '尚無走勢資料';
    }
    const first = data[0];
    const last = data[data.length - 1];
    const firstClose = first.close ?? 0;
    const lastClose = last.close ?? 0;
    const pct = firstClose !== 0 ? (((lastClose - firstClose) / firstClose) * 100).toFixed(1) : '0';
    return `${symbol ?? ''} 近${data.length}個交易日，從 ${firstClose} 到 ${lastClose}，變動 ${pct}%，最新 RSI ${last.rsi14?.toFixed(1) ?? '無資料'}`;
  }, [data, symbol]);

  if (!symbol) {
    return (
      <div className="panel trend-panel">
        <h2>
          <TrendIcon size={15} /> 走勢
        </h2>
        <p className="empty">點選標的查看走勢</p>
      </div>
    );
  }

  return (
    <div className="panel trend-panel">
      <h2>
        <TrendIcon size={15} />
        {symbol}
        <FreshnessNote status={status} />
        <span className="chip-date">日K線 + MA5/10/20</span>
      </h2>

      <div className="trend-controls">
        <div className="segment-tabs" role="tablist" aria-label="走勢期間">
          {(['1M', '3M', '6M', '1Y'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              className={`segment-tab ${period === p ? 'active' : ''}`}
              onClick={() => setPeriod(p)}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="segment-tabs" role="tablist" aria-label="副圖指標">
          {(['RSI', 'MACD'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={sub === s}
              className={`segment-tab ${sub === s ? 'active' : ''}`}
              onClick={() => setSub(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading && data.length === 0 ? (
        <Skeleton height={240} />
      ) : data.length === 0 && fallbackHistory.length > 0 ? (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={fallbackHistory.map((q) => ({ time: new Date(q.ts).toLocaleTimeString('zh-TW'), price: q.price }))}>
            <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} width={60} />
            <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', fontSize: 12 }} />
            <Line type="monotone" dataKey="price" stroke="var(--accent-blue)" dot={false} strokeWidth={2} />
          </ComposedChart>
        </ResponsiveContainer>
      ) : data.length === 0 ? (
        <p className="empty">這段期間沒有資料</p>
      ) : (
        <div role="img" aria-label={summary}>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={30} />
              <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={55} />
              <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', fontSize: 12 }} />
              <Bar
                dataKey="hlRange"
                shape={(p: unknown) => <Candle {...(p as CandleShapeProps)} upColor={colors.up} downColor={colors.down} />}
                isAnimationActive={false}
              />
              <Line type="monotone" dataKey="ma5" stroke="#f2c94c" dot={false} strokeWidth={1.3} connectNulls />
              <Line type="monotone" dataKey="ma10" stroke="#7fa4ff" dot={false} strokeWidth={1.3} connectNulls />
              <Line type="monotone" dataKey="ma20" stroke="#bb86fc" dot={false} strokeWidth={1.3} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>

          {sub === 'RSI' ? (
            <ResponsiveContainer width="100%" height={90}>
              <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="date" tick={false} height={4} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 9 }} width={55} ticks={[30, 50, 70]} />
                <ReferenceLine y={70} stroke={colors.down} strokeDasharray="3 3" />
                <ReferenceLine y={30} stroke={colors.up} strokeDasharray="3 3" />
                <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', fontSize: 12 }} />
                <Line type="monotone" dataKey="rsi14" name="RSI14" stroke="#7fa4ff" dot={false} strokeWidth={1.3} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          ) : (
            <ResponsiveContainer width="100%" height={90}>
              <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={30} />
                <YAxis domain={['auto', 'auto']} tick={{ fontSize: 9 }} width={55} />
                <ReferenceLine y={0} stroke="var(--text-weak)" />
                <Tooltip contentStyle={{ background: 'var(--bg-card)', border: '1px solid var(--border)', fontSize: 12 }} />
                <Bar dataKey="macdHist" isAnimationActive={false}>
                  {data.map((d, i) => (
                    <Cell key={i} fill={(d.macdHist ?? 0) >= 0 ? colors.up : colors.down} />
                  ))}
                </Bar>
                <Line type="monotone" dataKey="macd" name="MACD" stroke="#f2c94c" dot={false} strokeWidth={1.3} connectNulls />
                <Line type="monotone" dataKey="macdSignal" name="Signal" stroke="#7fa4ff" dot={false} strokeWidth={1.3} connectNulls />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      )}
    </div>
  );
}
