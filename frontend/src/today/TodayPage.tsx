import type { SectionStatus } from '../components/FreshnessNote';
import type { MacroIndicator, QuoteSummary, TrackedSymbol, UsMacroIndicator, ViewExtra } from '../types';
import { TodayAlerts } from './TodayAlerts';
import { TodayMarket } from './TodayMarket';
import { TodayPicks } from './TodayPicks';
import { TodayWatchlist } from './TodayWatchlist';

export interface TodayProps {
  quotes: QuoteSummary[];
  macroHistory: MacroIndicator[];
  usMacroHistory: UsMacroIndicator[];
  loading: boolean;
  macroStatus?: SectionStatus;
  onGoScreener: () => void;
  onGoAlerts: (openNew?: boolean) => void;
}

interface Props extends TodayProps {
  trackedSymbols: TrackedSymbol[];
  onSelect: (code: string, extra?: ViewExtra) => void;
}

/** 「今天」首頁上半部：四個區塊各自載入，一個失敗不影響其他。 */
export function TodayPage({ trackedSymbols, quotes, macroHistory, usMacroHistory, loading, macroStatus, onSelect, onGoScreener, onGoAlerts }: Props) {
  return (
    <div className="today-page">
      <div className="today-grid">
        <TodayWatchlist trackedSymbols={trackedSymbols} quotes={quotes} loading={loading} onSelect={onSelect} />
        <TodayPicks onSelect={onSelect} onGoScreener={onGoScreener} />
        <TodayAlerts onGoAlerts={onGoAlerts} />
        <TodayMarket twHistory={macroHistory} usHistory={usMacroHistory} loading={loading} status={macroStatus} />
      </div>
    </div>
  );
}
