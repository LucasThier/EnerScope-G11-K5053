/**
 * Detects the secret chord Ctrl + Alt + 6 + 9: with Ctrl and Alt held, the 6 and the 9 are pressed (in any order, one
 * after the other or together). It matches the physical keys (`event.code`), not the typed character, because on
 * Windows Ctrl + Alt is AltGr and the digit row can type other symbols there.
 */

/** How long the first digit stays "armed" waiting for the second one. */
export const CHORD_WINDOW_MS = 1500;

export interface ChordKeyEvent {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  repeat?: boolean;
}

const SIX = new Set(['Digit6', 'Numpad6']);
const NINE = new Set(['Digit9', 'Numpad9']);

/** Returns a function to feed every `keydown`; it answers `true` on the event that completes the chord. */
export function createChordDetector(now: () => number = Date.now) {
  let sixAt: number | null = null;
  let nineAt: number | null = null;

  function reset() {
    sixAt = null;
    nineAt = null;
  }

  return function feed(event: ChordKeyEvent): boolean {
    if (!event.ctrlKey || !event.altKey) {
      reset();
      return false;
    }
    const isSix = SIX.has(event.code);
    const isNine = NINE.has(event.code);
    if (!isSix && !isNine) {
      // A modifier key itself (pressing Ctrl, then Alt) must not break the chord; any other key does.
      if (!/^(Control|Alt|Shift|Meta)(Left|Right)$/.test(event.code)) {
        reset();
      }
      return false;
    }
    if (event.repeat) {
      return false;
    }
    const time = now();
    if (isSix) sixAt = time;
    else nineAt = time;
    if (sixAt !== null && nineAt !== null && Math.abs(sixAt - nineAt) <= CHORD_WINDOW_MS) {
      reset();
      return true;
    }
    return false;
  };
}
