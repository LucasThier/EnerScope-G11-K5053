import { useCallback, useEffect, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type MouseEvent } from 'react';
import { focusTipAfterScroll, focusTipAt, type FocusTip } from '../utils/chartTooltip';

/**
 * The tooltip of a chart's bars, by pointer and by keyboard. The pointer wins while it is over a bar. A resize closes
 * both; a scroll closes the pointer's and moves the keyboard's along with its bar.
 */
export function useChartTooltip<T>() {
  const [hover, setHover] = useState<{ content: T; x: number; y: number } | null>(null);
  const [focus, setFocus] = useState<FocusTip<T> | null>(null);
  const dismiss = useCallback(() => {
    setHover(null);
    setFocus(null);
  }, []);

  useEffect(() => {
    const scrolled = () => {
      setHover(null);
      setFocus((tip) => focusTipAfterScroll(tip, { width: window.innerWidth, height: window.innerHeight }));
    };
    window.addEventListener('scroll', scrolled, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', scrolled, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [dismiss]);

  const barProps = (content: T) => {
    const point = (event: PointerEvent | MouseEvent) => setHover({ content, x: event.clientX, y: event.clientY });
    return {
      onPointerMove: point,
      onPointerLeave: () => setHover(null),
      onFocus: (event: FocusEvent<Element>) => setFocus(focusTipAt(content, event.currentTarget)),
      onBlur: () => setFocus(null),
      onClick: point,
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key === 'Escape') dismiss();
      },
    };
  };

  return { detail: hover ?? (focus?.offScreen ? null : focus), barProps, dismiss };
}
