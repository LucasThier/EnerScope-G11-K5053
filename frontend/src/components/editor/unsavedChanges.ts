/*
 * What protects the node panel's unsaved changes outside the editor's own actions, kept pure so it can be tested
 * without a browser: navigation inside the app, a change of project, and reloading or closing the tab.
 */

interface Place {
  pathname: string;
  search: string;
}

/**
 * Whether a navigation has to ask first. The query counts: on the editor, `?versionId=` picks the version, so
 * changing it drops the form just like leaving the screen.
 */
export function shouldBlockNavigation(dirty: boolean, current: Place, next: Place): boolean {
  return dirty && (current.pathname !== next.pathname || current.search !== next.search);
}

/** `beforeunload`: asks for the browser's own warning, only with something to lose. */
export function warnBeforeUnload(
  dirty: boolean,
  event: { preventDefault: () => void; returnValue: unknown },
): void {
  if (!dirty) return;
  event.preventDefault();
  event.returnValue = '';
}

/** Runs `action` now, or later (or never) after asking the person. */
export type LeaveGuard = (action: () => void) => void;

/**
 * Lets the screen on show hold back an app-wide action that would drop its changes without navigating (changing
 * project from the top bar, which `useBlocker` cannot see on `/editor`). With no guard the action just runs.
 */
export function createLeaveGuardRegistry() {
  let current: LeaveGuard | null = null;
  return {
    /** Returns how to unregister; a stale one leaves a newer guard in place. */
    register(guard: LeaveGuard): () => void {
      current = guard;
      return () => {
        if (current === guard) current = null;
      };
    },
    run(action: () => void): void {
      if (current) current(action);
      else action();
    },
  };
}
