import { useEffect, useRef } from 'react';

/**
 * 共用的 popover 關閉邏輯：按 Esc 或點外部都要關閉。
 * 把回傳的 ref 包住「觸發按鈕＋popover 本體」整個容器，這樣點觸發按鈕本身不會被判定成「點外部」。
 */
export function useDismissablePopover<T extends HTMLElement = HTMLDivElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    }
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [open, onClose]);

  return ref;
}
