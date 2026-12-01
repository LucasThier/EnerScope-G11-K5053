export const NO_EDITABLE_PARENT_MESSAGE =
  'No tenés permiso para editar ninguna versión de este proyecto, así que no podés crear una versión derivada.';

export const FIRST_VERSION_ADMIN_MESSAGE =
  'Pedile al administrador del proyecto que cree la primera versión.';

export const NAME_REQUIRED_MESSAGE = 'El nombre es obligatorio.';

/** The parent selector's value for «no parent»; never a version id. */
export const NO_PARENT = 'none';
export const NO_PARENT_LABEL = 'Sin versión padre (versión vacía)';
export const NO_PARENT_HINT = 'Empieza sin nodos ni escenarios heredados.';

export type NewVersionMode = 'loading' | 'blocked-first' | 'blocked-no-parent' | 'form';

interface NewVersionModeInput {
  loading: boolean;
  versionCount: number;
  parentCount: number;
  canCreateRoot: boolean;
}

export function newVersionMode({
  loading,
  versionCount,
  parentCount,
  canCreateRoot,
}: NewVersionModeInput): NewVersionMode {
  if (loading) {
    return 'loading';
  }
  if (versionCount === 0 && !canCreateRoot) {
    return 'blocked-first';
  }
  if (versionCount > 0 && parentCount === 0 && !canCreateRoot) {
    return 'blocked-no-parent';
  }
  return 'form';
}

export function newVersionBlockMessage(mode: NewVersionMode): string | null {
  if (mode === 'blocked-first') {
    return FIRST_VERSION_ADMIN_MESSAGE;
  }
  return mode === 'blocked-no-parent' ? NO_EDITABLE_PARENT_MESSAGE : null;
}

export function pickDefaultParent(
  parents: { id: string; parentVersionId: string | null; createdAt?: string }[],
  defaultParentId?: string,
): string | null {
  if (parents.length === 0) {
    return null;
  }
  if (defaultParentId && parents.some((version) => version.id === defaultParentId)) {
    return defaultParentId;
  }
  // The project's first root, even if the list (newest change first) puts a later, empty one before it.
  const roots = parents
    .filter((version) => version.parentVersionId === null)
    .sort((a, b) => Date.parse(a.createdAt ?? '') - Date.parse(b.createdAt ?? '') || 0);
  return (roots[0] ?? parents[0]).id;
}

export function parentOptions(
  parents: { id: string; name: string }[],
  canCreateRoot: boolean,
): { value: string; label: string }[] {
  const options = parents.map((version) => ({ value: version.id, label: version.name }));
  return canCreateRoot ? [...options, { value: NO_PARENT, label: NO_PARENT_LABEL }] : options;
}

/**
 * The selector's value once the list is known: what the person chose while it is still offered, otherwise the suggested
 * parent. «No parent» is the suggestion only when there is no parent to offer.
 */
export function nextParentSelection(
  current: string,
  parents: Parameters<typeof pickDefaultParent>[0],
  canCreateRoot: boolean,
  defaultParentId?: string,
): string {
  const offered = (current === NO_PARENT && canCreateRoot) || parents.some((version) => version.id === current);
  if (offered) {
    return current;
  }
  return pickDefaultParent(parents, defaultParentId) ?? (canCreateRoot ? NO_PARENT : '');
}

export function validateVersionName(
  raw: string,
): { name: string; error: null } | { name: null; error: string } {
  const name = raw.trim();
  return name ? { name, error: null } : { name: null, error: NAME_REQUIRED_MESSAGE };
}

export function parentForNewVersion(versionCount: number, parentVersionId: string): string | null {
  return versionCount > 0 && parentVersionId !== NO_PARENT ? parentVersionId : null;
}
