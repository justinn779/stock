import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchTrial, MyStrategyApiError, submitTrial } from '../api';
import type { StrategyInput, Trial } from './types';

export const POLL_MS = 2000;
export const SLOW_HINT_MS = 10_000;

export type TrialPhase =
  | { kind: 'idle' }
  | { kind: 'running'; queueAhead: number | null; slow: boolean }
  | { kind: 'done'; trial: Trial }
  /** 每日選股執行中被讓出：提供重試按鈕，不自動重送 */
  | { kind: 'busy-screener' }
  | { kind: 'rate-limited'; message: string }
  | { kind: 'data-not-ready' }
  | { kind: 'failed'; message: string }
  /** 後端 400：field 對應欄位，由編輯區顯示 */
  | { kind: 'invalid'; message: string; field: string | null };

/**
 * 送出試算並每 2 秒查一次。離開頁面或送新的試算時，舊的查詢會停止。
 * 結果不存進瀏覽器，試算編號也不存。
 */
export function useTrial() {
  const [phase, setPhase] = useState<TrialPhase>({ kind: 'idle' });
  /** 429 的冷卻截止時間（ms）；畫面據此停用按鈕 */
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const runRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  useEffect(
    () => () => {
      runRef.current += 1;
      stopTimer();
    },
    [stopTimer],
  );

  const run = useCallback(
    async (principal: number, strategy: StrategyInput) => {
      const myRun = ++runRef.current;
      stopTimer();
      const startedAt = Date.now();
      const alive = () => runRef.current === myRun;
      let resubmitted = false;

      const handle = (trial: Trial) => {
        if (!alive()) return;
        if (trial.status === 'COMPLETED' && trial.result) {
          setPhase({ kind: 'done', trial });
        } else if (trial.status === 'INTERRUPTED') {
          setPhase({ kind: 'busy-screener' });
        } else if (trial.status === 'FAILED') {
          setPhase({ kind: 'failed', message: trial.message ?? '試算失敗，請稍後再試' });
        } else {
          setPhase({ kind: 'running', queueAhead: trial.queueAhead, slow: Date.now() - startedAt > SLOW_HINT_MS });
          timerRef.current = setTimeout(() => poll(trial.id), POLL_MS);
        }
      };

      const fail = (err: unknown) => {
        if (!alive()) return;
        if (err instanceof MyStrategyApiError) {
          if (err.status === 409) return setPhase({ kind: 'busy-screener' });
          if (err.status === 429) {
            const sec = err.retryAfterSec ?? 30;
            setCooldownUntil(Date.now() + sec * 1000);
            return setPhase({ kind: 'rate-limited', message: err.detail ?? '試算次數太多，請稍後再試' });
          }
          if (err.status === 503) return setPhase({ kind: 'data-not-ready' });
          if (err.status === 400) return setPhase({ kind: 'invalid', message: err.detail ?? '設定不正確，請檢查後再試', field: err.field });
        }
        setPhase({ kind: 'failed', message: '試算失敗，請稍後再試' });
      };

      const submit = async () => {
        try {
          handle(await submitTrial(principal, strategy));
        } catch (e) {
          fail(e);
        }
      };

      const poll = async (id: string) => {
        if (!alive()) return;
        try {
          handle(await fetchTrial(id));
        } catch (e) {
          if (!alive()) return;
          // 結果已過期：自動重送一次
          if (e instanceof MyStrategyApiError && e.status === 404 && !resubmitted) {
            resubmitted = true;
            await submit();
            return;
          }
          fail(e);
        }
      };

      setPhase({ kind: 'running', queueAhead: null, slow: false });
      await submit();
    },
    [stopTimer],
  );

  const cancel = useCallback(() => {
    runRef.current += 1;
    stopTimer();
    setPhase({ kind: 'idle' });
  }, [stopTimer]);

  return { phase, run, cancel, cooldownUntil, clearCooldown: () => setCooldownUntil(null) };
}
