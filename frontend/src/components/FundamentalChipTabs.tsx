import { useState } from 'react';
import type { ChipMetric, FundamentalMetric, UsChipMetric, UsFundamentalMetric } from '../types';
import { ValueBadge } from './ValueBadge';
import { SkeletonGrid } from './Skeleton';
import { FreshnessNote, type SectionStatus } from './FreshnessNote';

interface Props {
  symbol: string | null;
  market: 'TW' | 'US' | null;
  chipHistory: ChipMetric[];
  fundamentalHistory: FundamentalMetric[];
  usChipHistory: UsChipMetric[];
  usFundamentalHistory: UsFundamentalMetric[];
  loading: boolean;
  status?: SectionStatus;
}

type Tab = 'FUNDAMENTAL' | 'CHIP';

function toLots(shares: number | null): number | null {
  return shares === null ? null : Math.round(shares / 1000);
}

export function FundamentalChipTabs({
  symbol,
  market,
  chipHistory,
  fundamentalHistory,
  usChipHistory,
  usFundamentalHistory,
  loading,
  status,
}: Props) {
  const [tab, setTab] = useState<Tab>('FUNDAMENTAL');

  if (!symbol || !market) {
    return (
      <div className="panel">
        <h2>基本面｜籌碼面</h2>
        <p className="empty">點選一個標的</p>
      </div>
    );
  }

  const isTw = market === 'TW';
  const fundamentalLatest = isTw
    ? fundamentalHistory[fundamentalHistory.length - 1]
    : usFundamentalHistory[usFundamentalHistory.length - 1];
  const twChipLatest = chipHistory[chipHistory.length - 1];
  const usChipLatest = usChipHistory[usChipHistory.length - 1];
  const chipLatest = isTw ? twChipLatest : usChipLatest;

  const currentDate = tab === 'FUNDAMENTAL' ? fundamentalLatest?.asOfDate : isTw ? twChipLatest?.tradeDate : usChipLatest?.asOfDate;

  return (
    <div className="panel">
      <h2>
        基本面｜籌碼面
        <FreshnessNote status={status} />
        {currentDate && <span className="chip-date">資料日期 {currentDate}</span>}
      </h2>
      <div className="segment-tabs" role="tablist" aria-label="基本面或籌碼面">
        <button type="button" role="tab" aria-selected={tab === 'FUNDAMENTAL'} className={`segment-tab ${tab === 'FUNDAMENTAL' ? 'active' : ''}`} onClick={() => setTab('FUNDAMENTAL')}>
          基本面
        </button>
        <button type="button" role="tab" aria-selected={tab === 'CHIP'} className={`segment-tab ${tab === 'CHIP' ? 'active' : ''}`} onClick={() => setTab('CHIP')}>
          籌碼面
        </button>
      </div>

      {loading && !fundamentalLatest && !chipLatest ? (
        <SkeletonGrid count={6} />
      ) : tab === 'FUNDAMENTAL' ? (
        isTw ? <TwFundamentalGrid latest={fundamentalLatest as FundamentalMetric | undefined} /> : <UsFundamentalGrid latest={fundamentalLatest as UsFundamentalMetric | undefined} />
      ) : isTw ? (
        <TwChipGrid latest={chipLatest as ChipMetric | undefined} />
      ) : (
        <UsChipGrid latest={chipLatest as UsChipMetric | undefined} />
      )}
    </div>
  );
}

function TwFundamentalGrid({ latest }: { latest?: FundamentalMetric }) {
  if (!latest) {
    return <p className="empty">尚無基本面資料，自動更新中</p>;
  }
  const revenueInBillions = latest.monthlyRevenue !== null ? latest.monthlyRevenue / 100_000 : null;
  return (
    <div className="chip-grid chip-grid-3">
      <div className="chip-row-item">
        <span className="chip-label">本益比</span>
        <span className="chip-value chip-value-flat">{latest.peRatio?.toFixed(2) ?? '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">殖利率</span>
        <span className="chip-value chip-value-flat">{latest.dividendYield !== null ? `${latest.dividendYield.toFixed(2)}%` : '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">股價淨值比</span>
        <span className="chip-value chip-value-flat">{latest.pbRatio?.toFixed(2) ?? '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">月營收{latest.revenueYearMonth ? `（${latest.revenueYearMonth}）` : ''}</span>
        <span className="chip-value chip-value-flat">{revenueInBillions !== null ? `${revenueInBillions.toFixed(1)} 億` : '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">營收月增率</span>
        <ValueBadge value={latest.revenueMomPct} format={(v) => `${v.toFixed(2)}%`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">營收年增率</span>
        <ValueBadge value={latest.revenueYoyPct} format={(v) => `${v.toFixed(2)}%`} />
      </div>
    </div>
  );
}

function UsFundamentalGrid({ latest }: { latest?: UsFundamentalMetric }) {
  if (!latest) {
    return <p className="empty">尚無基本面資料，自動更新中</p>;
  }
  const revenueInBillions = latest.quarterlyRevenue !== null ? latest.quarterlyRevenue / 1_000_000_000 : null;
  return (
    <div className="chip-grid chip-grid-3">
      <div className="chip-row-item">
        <span className="chip-label">本益比（TTM）</span>
        <span className="chip-value chip-value-flat">{latest.peRatio?.toFixed(2) ?? '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">EPS（TTM）</span>
        <span className="chip-value chip-value-flat">{latest.epsTtm !== null ? `$${latest.epsTtm.toFixed(2)}` : '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">單季營收{latest.revenuePeriod ? `（${latest.revenuePeriod}）` : ''}</span>
        <span className="chip-value chip-value-flat">{revenueInBillions !== null ? `$${revenueInBillions.toFixed(2)}B` : '—'}</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">營收季增率</span>
        <ValueBadge value={latest.revenueQoqPct} format={(v) => `${v.toFixed(2)}%`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">營收年增率</span>
        <ValueBadge value={latest.revenueYoyPct} format={(v) => `${v.toFixed(2)}%`} />
      </div>
    </div>
  );
}

function TwChipGrid({ latest }: { latest?: ChipMetric }) {
  if (!latest) {
    return <p className="empty">尚無籌碼面資料，自動更新中</p>;
  }
  return (
    <div className="chip-grid chip-grid-3">
      <div className="chip-row-item">
        <span className="chip-label">外資買賣超</span>
        <ValueBadge value={toLots(latest.foreignNetShares)} format={(v) => `${v}張`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">投信買賣超</span>
        <ValueBadge value={toLots(latest.trustNetShares)} format={(v) => `${v}張`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">自營商買賣超</span>
        <ValueBadge value={toLots(latest.dealerNetShares)} format={(v) => `${v}張`} />
      </div>
      <div className="chip-row-item chip-row-total">
        <span className="chip-label">三大法人合計</span>
        <ValueBadge value={toLots(latest.institutionalNetShares)} format={(v) => `${v}張`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">融資餘額變化</span>
        <ValueBadge value={toLots(latest.marginBalanceChange)} format={(v) => `${v}張`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">融券餘額變化</span>
        <ValueBadge value={toLots(latest.shortBalanceChange)} format={(v) => `${v}張`} />
      </div>
    </div>
  );
}

function UsChipGrid({ latest }: { latest?: UsChipMetric }) {
  if (!latest) {
    return <p className="empty">尚無內部人申報資料，自動更新中</p>;
  }
  return (
    <div className="chip-grid chip-grid-3">
      <div className="chip-row-item">
        <span className="chip-label">內部人買進股數（近{latest.windowDays}天）</span>
        <ValueBadge value={latest.insiderBuyShares} format={(v) => `${v.toLocaleString('en-US')}股`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">內部人賣出股數</span>
        <ValueBadge value={latest.insiderSellShares !== null ? -latest.insiderSellShares : null} format={(v) => `${v.toLocaleString('en-US')}股`} />
      </div>
      <div className="chip-row-item chip-row-total">
        <span className="chip-label">淨買賣超股數</span>
        <ValueBadge value={latest.insiderNetShares} format={(v) => `${v.toLocaleString('en-US')}股`} />
      </div>
      <div className="chip-row-item">
        <span className="chip-label">申報買進家數</span>
        <span className="chip-value chip-value-flat">{latest.insiderBuyCount ?? 0} 件</span>
      </div>
      <div className="chip-row-item">
        <span className="chip-label">申報賣出家數</span>
        <span className="chip-value chip-value-flat">{latest.insiderSellCount ?? 0} 件</span>
      </div>
    </div>
  );
}
