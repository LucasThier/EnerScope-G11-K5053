import { useEffect } from 'react';
import { createChordDetector } from '../utils/secretChord';

/** Calls `onChord` whenever Ctrl + Alt + 6 + 9 is pressed, anywhere in the app (including text fields). */
export function useSecretChord(onChord: () => void) {
  useEffect(() => {
    const feed = createChordDetector();
    function onKeyDown(event: KeyboardEvent) {
      if (feed(event)) {
        event.preventDefault();
        onChord();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onChord]);
}
