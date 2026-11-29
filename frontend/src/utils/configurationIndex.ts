import { getErrorMessage, getErrorStatus } from '../api/errors';
import type { ScenarioSummary } from '../types/scenario';
import type { ProjectAccess } from '../types/versionAccess';
import { createBlockedReason, scenarioPermissions, type ScenarioPermissions } from './scenarioRules';

/** The rules of the Configuración index: every version of the project, each with its own scenarios. */

export const NO_VERSIONS_REASON = 'Este proyecto todavía no tiene versiones disponibles.';
export const NO_VISIBLE_VERSIONS_REASON = 'No tenés permiso para ver ninguna versión de este proyecto.';

/**
 * Whether the block of a version shows its scenarios. Without access data (the check failed) the list is still asked
 * for, as in the version's scenario list: the backend decides, and nothing can be created meanwhile.
 */
export function showsScenarios(access: ProjectAccess | null, versionId: string): boolean {
  return access === null || scenarioPermissions(access, versionId).canView;
}

/** Why there is no block to show at all; null when at least one version can be listed. */
export function emptyIndexReason(versions: { id: string }[], access: ProjectAccess | null): string | null {
  if (!versions.length) return NO_VERSIONS_REASON;
  return versions.some(version => showsScenarios(access, version.id)) ? null : NO_VISIBLE_VERSIONS_REASON;
}

/** The default scenario first; the rest keep the order the API gave. The input is not reordered. */
export function orderScenarios(scenarios: ScenarioSummary[]): ScenarioSummary[] {
  return [...scenarios].sort((a, b) => Number(b.defaultScenario) - Number(a.defaultScenario));
}

export type VersionScenarios =
  | { status: 'loading' }
  | { status: 'error'; message: string; httpStatus: number | null }
  | { status: 'ready'; scenarios: ScenarioSummary[] };

/** The scenarios of one version. It never rejects: a failure stays in that version's block. */
export async function loadVersionScenarios(
  list: (projectId: string, versionId: string) => Promise<ScenarioSummary[]>,
  projectId: string,
  versionId: string,
): Promise<VersionScenarios> {
  try {
    return { status: 'ready', scenarios: orderScenarios(await list(projectId, versionId)) };
  } catch (failure) {
    return {
      status: 'error',
      message: getErrorMessage(failure, 'No se pudieron cargar los escenarios.'),
      httpStatus: getErrorStatus(failure) ?? null,
    };
  }
}

/** "1 escenario" / "3 escenarios". */
export function scenarioCountLabel(count: number): string {
  return `${count} ${count === 1 ? 'escenario' : 'escenarios'}`;
}

export interface NewScenarioControl {
  /** Offered only to who may edit the version. */
  visible: boolean;
  /** Until the list is known, neither the limit nor a repeated name can be checked. */
  disabled: boolean;
  /** Shown next to a disabled button when the version is full. */
  reason: string | null;
}

/** "Nuevo escenario" of one version; `count` is null while its list is loading or failed. */
export function newScenarioControl(permissions: ScenarioPermissions, count: number | null): NewScenarioControl {
  if (!permissions.canEdit) return { visible: false, disabled: true, reason: null };
  if (count === null) return { visible: true, disabled: true, reason: null };
  const reason = createBlockedReason(permissions, count);
  return { visible: true, disabled: reason !== null, reason };
}

export type ScenarioMenuAction = 'duplicate' | 'rename' | 'delete';

export interface ScenarioMenuItem {
  action: ScenarioMenuAction;
  label: string;
  /** Why the item is unavailable, shown under its label; null when it can be used. */
  disabledReason: string | null;
}

/**
 * The «⋯» menu of a scenario, only for who may edit the version; null means no menu. Same rules as the buttons of the
 * version's scenario list: the default and the last scenario are not blocked here (the delete dialog explains the first,
 * the backend refuses the second).
 */
export function scenarioMenuItems(permissions: ScenarioPermissions, count: number): ScenarioMenuItem[] | null {
  if (!permissions.canEdit) return null;
  return [
    { action: 'duplicate', label: 'Duplicar', disabledReason: createBlockedReason(permissions, count) },
    { action: 'rename', label: 'Renombrar', disabledReason: null },
    { action: 'delete', label: 'Eliminar', disabledReason: permissions.canDelete ? null : permissions.reasons.delete },
  ];
}

/** Deletes a scenario; one already gone (deleted from another screen) counts as deleted. */
export async function removeScenario(
  remove: (projectId: string, scenarioId: string) => Promise<unknown>,
  projectId: string,
  scenarioId: string,
): Promise<void> {
  try {
    await remove(projectId, scenarioId);
  } catch (failure) {
    if (getErrorStatus(failure) !== 404) throw failure;
  }
}

/** The item a key moves to in a menu of `count` items, wrapping around; null for any other key. */
export function menuFocusIndex(key: string, current: number, count: number): number | null {
  switch (key) {
    case 'ArrowDown': return (current + 1) % count;
    case 'ArrowUp': return current <= 0 ? count - 1 : current - 1;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}

const MENU_GAP = 4;

/**
 * Where a fixed menu goes: under its button, right edges aligned, or above it when it would not fit below (the last row
 * of the screen). Being fixed, it neither gets clipped nor makes the page scroll.
 */
export function menuPosition(
  button: { top: number; bottom: number; right: number },
  menuHeight: number,
  viewport: { width: number; height: number },
): { top: number; right: number } {
  const below = button.bottom + MENU_GAP;
  const top = below + menuHeight <= viewport.height ? below : Math.max(MENU_GAP, button.top - MENU_GAP - menuHeight);
  return { top, right: Math.max(MENU_GAP, viewport.width - button.right) };
}
