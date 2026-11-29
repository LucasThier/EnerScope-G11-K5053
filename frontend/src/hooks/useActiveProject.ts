import { createContext, useContext } from 'react';
import type { ProjectSummary } from '../types/project';
import type { LeaveGuard } from '../components/editor/unsavedChanges';

/** Route pattern that scopes a page to one project; the URL wins over any stored preference. */
export const PROJECT_ROUTE_PATTERN = '/projects/:projectId/*';

/** Said by the project switcher under an organization that has no projects. */
export const NO_PROJECTS_IN_ORGANIZATION = 'Esta organización no tiene proyectos';

export interface ActiveProjectContextValue {
  projects: ProjectSummary[];
  /** The project the app is currently working on, or null while loading or with no projects. */
  activeProject: ProjectSummary | null;
  storedProjectId: string | null;
  isLoading: boolean;
  error: string | null;
  selectProject: (projectId: string) => void;
  /** The screen on show may hold a change of project back to ask first; returns how to unregister. */
  registerLeaveGuard: (guard: LeaveGuard) => () => void;
  /** Runs an app-wide action that would drop the screen's changes, once its guard lets it. */
  guardLeave: LeaveGuard;
  reload: () => Promise<void>;
}

export const ActiveProjectContext = createContext<ActiveProjectContextValue | undefined>(undefined);

/** Access the project list and the active selection. Must be used within an {@link ActiveProjectProvider}. */
export function useActiveProject(): ActiveProjectContextValue {
  const ctx = useContext(ActiveProjectContext);
  if (!ctx) {
    throw new Error('useActiveProject must be used within an ActiveProjectProvider');
  }
  return ctx;
}
