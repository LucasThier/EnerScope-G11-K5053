/* Where the tooltip of a focused chart bar goes, kept pure so it can be tested without a browser. */

interface Bounds {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** The part of the bar's element the tooltip needs. */
export interface TooltipBar {
  getBoundingClientRect(): Bounds;
  matches(selector: string): boolean;
}

export interface FocusTip<T> {
  content: T;
  bar: TooltipBar;
  x: number;
  y: number;
  /** The bar is out of the window: nothing is shown until a scroll brings it back. */
  offScreen: boolean;
}

/** The tooltip hangs from the top right corner of its bar. */
export function focusTipAt<T>(content: T, bar: TooltipBar): FocusTip<T> {
  const { right, top } = bar.getBoundingClientRect();
  return { content, bar, x: right, y: top, offScreen: false };
}

/**
 * A scroll must not close the tooltip of a bar reached with the keyboard: focusing a bar that is off screen scrolls it
 * into view. It follows the bar instead. A focus left by the mouse (no `:focus-visible`) closes, like the hover.
 */
export function focusTipAfterScroll<T>(tip: FocusTip<T> | null, viewport: Viewport): FocusTip<T> | null {
  if (!tip || !tip.bar.matches(':focus-visible')) return null;
  const bounds = tip.bar.getBoundingClientRect();
  const offScreen =
    bounds.bottom <= 0 || bounds.top >= viewport.height || bounds.right <= 0 || bounds.left >= viewport.width;
  return { ...tip, x: bounds.right, y: bounds.top, offScreen };
}
