import { useEffect, useState } from 'react';
import { QUOTE_DISCONNECT_MS } from '../quoteFormat';

/**
 * 距離上次成功讀到報價超過 5 分鐘就回傳 true。
 * 用自己的計時器檢查：請求卡住時不會有任何狀態更新，不能等回應回來才判斷。
 */
export function useQuoteDisconnected(lastSuccessAt: number | null): boolean {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 10_000);
    return () => clearInterval(timer);
  }, []);

  return lastSuccessAt !== null && now - lastSuccessAt > QUOTE_DISCONNECT_MS;
}
