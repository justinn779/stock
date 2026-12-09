import { useCallback, useRef, useState } from 'react';

export interface ToastItem {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

let nextId = 1;

export function useToast() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const showToast = useCallback(
    (message: string, options?: { actionLabel?: string; onAction?: () => void; durationMs?: number }) => {
      const id = nextId++;
      setToasts((prev) => [...prev, { id, message, actionLabel: options?.actionLabel, onAction: options?.onAction }]);
      const timer = setTimeout(() => dismiss(id), options?.durationMs ?? 6000);
      timers.current.set(id, timer);
      return id;
    },
    [dismiss],
  );

  return { toasts, showToast, dismiss };
}
