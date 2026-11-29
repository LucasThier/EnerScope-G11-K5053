/*
 * The content of the top bar's project switcher, kept free of React so it can
 * be unit-tested: the projects grouped by organization, plus the organizations
 * the person can see that have no project yet.
 */

interface SwitcherProject {
  id: string;
  name: string;
  organizationId: string;
  organizationName: string;
}

interface SwitcherOrganization {
  id: string;
  name: string;
}

export interface SwitcherGroup<P extends SwitcherProject> {
  organizationId: string;
  organizationName: string;
  projects: P[];
  /** Same rule as ProjectService.createProject: a member of the organization, or a platform admin. */
  canCreateProject: boolean;
}

/**
 * Groups the projects by organization, alphabetically, keeping each group's projects in the
 * order the API returned them. `organizations` is the list from `useMyOrganizations` — every
 * organization for a platform admin, the person's own otherwise — which is exactly where the
 * service lets them create a project; the ones without projects become empty groups.
 */
export function projectSwitcherGroups<P extends SwitcherProject>(
  projects: P[],
  organizations: SwitcherOrganization[],
): SwitcherGroup<P>[] {
  const creatable = new Set(organizations.map((organization) => organization.id));
  const groups = new Map<string, SwitcherGroup<P>>();
  for (const project of projects) {
    const group = groups.get(project.organizationId);
    if (group) {
      group.projects.push(project);
    } else {
      groups.set(project.organizationId, {
        organizationId: project.organizationId,
        organizationName: project.organizationName,
        projects: [project],
        canCreateProject: creatable.has(project.organizationId),
      });
    }
  }
  for (const organization of organizations) {
    if (!groups.has(organization.id)) {
      groups.set(organization.id, {
        organizationId: organization.id,
        organizationName: organization.name,
        projects: [],
        canCreateProject: true,
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.organizationName.localeCompare(b.organizationName, 'es'));
}

/**
 * Whether the switcher has anything to offer beyond naming the active project: another project
 * to switch to, or an organization without projects to show (and maybe create one in).
 */
export function switcherHasMenu(groups: SwitcherGroup<SwitcherProject>[], activeProjectId: string | null): boolean {
  return groups.some(
    (group) => group.projects.length === 0 || group.projects.some((project) => project.id !== activeProjectId),
  );
}
