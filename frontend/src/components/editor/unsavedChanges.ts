/*
 * What protects a screen's unsaved changes outside its own actions, kept pure so it can be tested without a browser:
 * navigation inside the app, a change of project, closing the session, and reloading or closing the tab.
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

/**
 * Runs `action` now, or later (or never) after asking the person. `leaving` is `session` when the person is closing
 * the session; without it, the action is a change of project.
 */
export type LeaveGuard = (action: () => void, leaving?: 'session') => void;

/**
 * The guard of a screen whose navigations the router already holds back (a change of project is one there): only
 * closing the session, which unmounts it without asking the router, has to ask.
 */
export function sessionEndGuard(unsaved: boolean, ask: (action: () => void) => void): LeaveGuard {
  return (action, leaving) => {
    if (unsaved && leaving === 'session') ask(action);
    else action();
  };
}

/**
 * Lets the screen on show hold back an app-wide action that would drop its changes without a navigation `useBlocker`
 * can hold (changing project from the top bar on `/editor`, closing the session). With no guard the action just runs.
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
    run(action: () => void, leaving?: 'session'): void {
      if (current) current(action, leaving);
      else action();
    },
  };
}
