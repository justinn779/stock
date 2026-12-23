import { useEffect } from 'react';
import { TrialResultView } from '../myStrategy/TrialResultView';
import { TrialStatus } from '../myStrategy/TrialStatus';
import { useTrial } from '../myStrategy/useTrial';
import type { StrategyInput } from '../myStrategy/types';

interface Props {
  principal: number;
  strategy: StrategyInput;
  onSettled: () => void;
}

/** 首頁的「模擬金額和走勢」：打開就用已儲存的金額和策略試算一年。 */
export function TrialSection({ principal, strategy, onSettled }: Props) {
  const { phase, run, cooldownUntil } = useTrial();

  useEffect(() => {
    void run(principal, strategy);
    // 策略或金額變了由外層換 key 重新掛載
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (phase.kind !== 'idle' && phase.kind !== 'running') onSettled();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.kind]);

  return (
    <div>
      <TrialStatus phase={phase} cooldownUntil={cooldownUntil} onRetry={() => void run(principal, strategy)} />
      {phase.kind === 'invalid' && <p className="ms-field-error">{phase.message}</p>}
      {phase.kind === 'done' && <TrialResultView trial={phase.trial} stale={false} />}
    </div>
  );
}
