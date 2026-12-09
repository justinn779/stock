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
import type { PriceHistoryBar, QuoteSummary } from '../types';
import { TrendIcon } from './Icons';

interface Props {
  symbol: string | null;
  history: QuoteSummary[];
  priceHistory: PriceHistoryBar[];
}

const UP_COLOR = '#5fd38d';
const DOWN_COLOR = '#e36a6a';

interface CandleShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: PriceHistoryBar;
}

function Candle({ x = 0, y = 0, width = 0, height = 0, payload }: CandleShapeProps) {
  if (!payload || payload.open === null || payload.high === null || payload.low === null || payload.close === null) {
    return null;
  }
  const { open, high, low, close } = payload;
  const range = high - low;
  if (range <= 0) {
    return null;
  }
  const color = close >= open ? UP_COLOR : DOWN_COLOR;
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

export function PriceChart({ symbol, history, priceHistory }: Props) {
  if (priceHistory.length > 0) {
    const data = priceHistory.map((bar) => ({
      ...bar,
      date: formatDate(bar.tradeDate),
      hlRange: bar.high !== null && bar.low !== null ? [bar.low, bar.high] : null,
    }));

    return (
      <div className="panel price-chart-panel">
        <h2>
          <TrendIcon size={15} />
          {symbol ?? '走勢'}
          <span className="chip-date">日K線 + MA5/10/20 + RSI + MACD</span>
        </h2>
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#262c40" />
            <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={30} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 10 }} width={55} />
            <Tooltip contentStyle={{ background: '#171c2b', border: '1px solid #262c40', fontSize: 12 }} />
            <Bar dataKey="hlRange" shape={Candle} isAnimationActive={false} />
            <Line type="monotone" dataKey="ma5" stroke="#f2c94c" dot={false} strokeWidth={1.3} connectNulls />
            <Line type="monotone" dataKey="ma10" stroke="#7fa4ff" dot={false} strokeWidth={1.3} connectNulls />
            <Line type="monotone" dataKey="ma20" stroke="#bb86fc" dot={false} strokeWidth={1.3} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>

        <ResponsiveContainer width="100%" height={80}>
          <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey="date" tick={false} height={4} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 9 }} width={55} ticks={[30, 50, 70]} />
            <ReferenceLine y={70} stroke="#e36a6a" strokeDasharray="3 3" />
            <ReferenceLine y={30} stroke="#5fd38d" strokeDasharray="3 3" />
            <Tooltip contentStyle={{ background: '#171c2b', border: '1px solid #262c40', fontSize: 12 }} />
            <Line type="monotone" dataKey="rsi14" name="RSI14" stroke="#7fa4ff" dot={false} strokeWidth={1.3} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>

        <ResponsiveContainer width="100%" height={90}>
          <ComposedChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={30} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 9 }} width={55} />
            <ReferenceLine y={0} stroke="#6c7693" />
            <Tooltip contentStyle={{ background: '#171c2b', border: '1px solid #262c40', fontSize: 12 }} />
            <Bar dataKey="macdHist" isAnimationActive={false}>
              {data.map((d, i) => (
                <Cell key={i} fill={(d.macdHist ?? 0) >= 0 ? UP_COLOR : DOWN_COLOR} />
              ))}
            </Bar>
            <Line type="monotone" dataKey="macd" name="MACD" stroke="#f2c94c" dot={false} strokeWidth={1.3} connectNulls />
            <Line
              type="monotone"
              dataKey="macdSignal"
              name="Signal"
              stroke="#7fa4ff"
              dot={false}
              strokeWidth={1.3}
              connectNulls
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const data = history.map((q) => ({
    time: new Date(q.ts).toLocaleTimeString('zh-TW'),
    price: q.price,
  }));

  return (
    <div className="panel">
      <h2>
        <TrendIcon size={15} />
        {symbol ?? '走勢'}
      </h2>
      {data.length === 0 ? (
        <p className="empty">點選標的查看走勢</p>
      ) : (
        <ResponsiveContainer width="100%" height={240}>
          <ComposedChart data={data}>
            <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} width={60} />
            <Tooltip />
            <Line type="monotone" dataKey="price" stroke="#2f6fed" dot={false} strokeWidth={2} />
          </ComposedChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
