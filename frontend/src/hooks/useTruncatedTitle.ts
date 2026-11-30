import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { isTruncated } from '../utils/truncation';

/**
 * A tooltip with the whole text only while the element cuts it. Measured through the returned `ref` when the text or
 * the element's width changes, and again on `onMouseEnter` (a late web font changes the text's width, not the box's).
 */
export function useTruncatedTitle<T extends HTMLElement>(text: string) {
  const ref = useRef<T>(null);
  const [truncated, setTruncated] = useState(false);
  const measure = useCallback(() => {
    if (ref.current) setTruncated(isTruncated(ref.current));
  }, []);

  useLayoutEffect(() => {
    measure();
    if (!ref.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [text, measure]);

  return { ref, title: truncated ? text : undefined, onMouseEnter: measure };
}
