import { useState } from 'react';
import { MacroSection } from '../components/MacroSection';
import { Term } from '../components/Glossary';
import type { SectionStatus } from '../components/FreshnessNote';
import type { MacroIndicator, UsMacroIndicator } from '../types';

interface Props {
  twHistory: MacroIndicator[];
  usHistory: UsMacroIndicator[];
  loading: boolean;
  status?: SectionStatus;
}

/** 大盤與總經一行摘要；「看更多」展開原本的總經區塊（總經已從個股頁移到這裡）。 */
export function TodayMarket({ twHistory, usHistory, loading, status }: Props) {
  const [more, setMore] = useState(false);
  const tw = twHistory.length > 0 ? twHistory[twHistory.length - 1] : null;
  const us = usHistory.length > 0 ? usHistory[usHistory.length - 1] : null;

  const parts: React.ReactNode[] = [];
  if (tw?.signalLight) {
    parts.push(
      <span key="light">
        <Term term="景氣燈號" />：{tw.signalLight}
        {tw.signalScore !== null ? `（${tw.signalScore} 分）` : ''}
      </span>,
    );
  }
  if (us?.unemploymentRate !== null && us?.unemploymentRate !== undefined) parts.push(<span key="un">美國失業率 {us.unemploymentRate.toFixed(1)}%</span>);
  if (us?.leadingIndex !== null && us?.leadingIndex !== undefined) parts.push(<span key="spread">美國公債利差 {us.leadingIndex.toFixed(2)}</span>);

  return (
    <section className="panel today-market" aria-label="大盤與總經">
      <h3>大盤與總經</h3>
      {parts.length === 0 ? (
        <p className="empty">{loading ? '載入中…' : '大盤資料準備中。'}</p>
      ) : (
        <p className="today-market-line">
          {parts.map((p, i) => (
            <span key={i}>
              {i > 0 && '　·　'}
              {p}
            </span>
          ))}
        </p>
      )}
      <button type="button" className="link-button" aria-expanded={more} onClick={() => setMore((m) => !m)}>
        {more ? '收合' : '看更多'}
      </button>
      {more && <MacroSection twHistory={twHistory} usHistory={usHistory} loading={loading} status={status} />}
    </section>
  );
}
