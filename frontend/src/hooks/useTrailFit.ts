import { useLayoutEffect, useRef } from 'react';

/**
 * How the top bar's trail is drawn, as `data-fit` on its nav (the classes that read it are in TopBar and
 * ProjectSwitcher): `full`, one line with the organization; `compact`, one line without it; `wrap`, more than one line.
 */
export type TrailFit = 'full' | 'compact' | 'wrap';

/**
 * The first fit whose single line is no wider than the room, in the order names give way: the organization goes before
 * anything breaks into lines. Names are never cut, so `wrap` is what is left. `measure` draws a fit and returns the
 * line's width.
 */
export function fitTrail(room: number, measure: (fit: TrailFit) => number): TrailFit {
  for (const fit of ['full', 'compact'] as const) {
    if (measure(fit) <= room) return fit;
  }
  return 'wrap';
}

/**
 * Keeps the nav's `data-fit` up to date: when its width changes and when what it holds does (the projects arrive, the
 * route adds a level, a name loads). It writes the attribute itself, outside React, so measuring renders nothing; the
 * nav's width must not depend on its content, and the list must be as wide as its line (`w-max`) unless it wraps.
 */
export function useTrailFit() {
  const ref = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    const nav = ref.current;
    const list = nav?.firstElementChild as HTMLElement | null | undefined;
    if (!nav || !list) return;
    let cancelled = false;
    const apply = () => {
      if (cancelled) return;
      const draw = (fit: TrailFit) => {
        nav.dataset.fit = fit;
        return list.offsetWidth;
      };
      nav.dataset.fit = fitTrail(nav.clientWidth, draw);
    };
    apply();
    const resize = new ResizeObserver(apply);
    resize.observe(nav);
    // Attributes are left out on purpose: `apply` writes one.
    const changes = new MutationObserver(apply);
    changes.observe(nav, { childList: true, characterData: true, subtree: true });
    // A web font that arrives late changes the widths without changing either of the above.
    void document.fonts?.ready.then(apply);
    return () => {
      cancelled = true;
      resize.disconnect();
      changes.disconnect();
    };
  }, []);

  return ref;
}
