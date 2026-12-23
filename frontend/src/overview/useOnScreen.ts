import { useEffect, useState, type RefObject } from 'react';

/** 元素有沒有在畫面上。瀏覽器不支援 IntersectionObserver（例如測試環境）時一律當作在畫面上。 */
export function useOnScreen(ref: RefObject<Element | null>): boolean {
  const supported = typeof IntersectionObserver !== 'undefined';
  const [visible, setVisible] = useState(!supported);
  useEffect(() => {
    const el = ref.current;
    if (!supported || !el) return;
    const io = new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, supported]);
  return visible;
}
