import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { QuoteSummary } from '../types';
import { TrendIcon } from './Icons';

interface Props {
  symbol: string | null;
  history: QuoteSummary[];
}

export function PriceChart({ symbol, history }: Props) {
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
          <LineChart data={data}>
            <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={30} />
            <YAxis domain={['auto', 'auto']} tick={{ fontSize: 11 }} width={60} />
            <Tooltip />
            <Line type="monotone" dataKey="price" stroke="#2f6fed" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
