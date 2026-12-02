/* eslint-disable react-refresh/only-export-components -- Navigation data contains icon elements; this module exports no components. */
import { COMPARISON_PATTERN, CONFIGURATION_PATTERN, REPORTS_PATTERN, SIMULATION_PATTERN, VERSION_MANAGEMENT_PATTERN } from '../../utils/workspaceRoutes';
import type { ReactNode } from 'react';
import {
  BranchIcon,
  BuildingIcon,
  CompareIcon,
  FlaskIcon,
  FolderIcon,
  HomeIcon,
  LayersIcon,
  ReportIcon,
  UsersIcon,
  ValueChainIcon,
} from '../ui/icons';

export const VERSIONS_PATH_PATTERN = VERSION_MANAGEMENT_PATTERN;
export const PROJECTS_PATH_PATTERN = /^\/projects\/?$/;
export const PROJECT_TEAM_PATH_PATTERN = /^\/projects\/[^/]+\/team(\/|$)/;
export const VERSIONING_PATH_PATTERN = /^\/(?:versions|projects\/[^/]+\/versions)\/?$/;
export const ORGANIZATION_PATH_PATTERN = /^\/organizations\/[^/]+/;
export const MY_ORGANIZATIONS_PATH_PATTERN = /^\/organizations(\/|$)/;

export const MY_ORGANIZATIONS = {
  label: 'Mis organizaciones',
  description: 'Revisá tus organizaciones y gestioná sus integrantes.',
  to: '/organizations',
};

export type NavRequirement =
  | 'platformAdmin'
  | 'organizationMember'
  | 'projectTeam'
  | 'activeProject'
  | 'scenarioConfiguration'
  | 'scenarioSimulation'
  | 'scenarioComparison'
  | 'scenarioReports';

export interface NavItem {
  label: string;
  icon?: ReactNode;
  id?: string;
  /** Absent until the section has a page; the entry renders locked instead of linking nowhere. */
  to?: string;
  matchPattern?: RegExp;
  fullLabel?: string;
  availability?: 'soon' | 'unavailable';
  reason?: string;
  requires?: NavRequirement;
  keepsOwnName?: boolean;
  children?: NavItem[];
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

/**
 * The sections from the product design. The ones still to be built are listed
 * but locked: showing the full map of the product is intentional, linking to
 * pages that do not exist is not.
 */
export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Trabajo',
    items: [
      { label: 'Inicio', icon: <HomeIcon />, to: '/app' },
      {
        id: 'projects',
        label: 'Proyectos',
        icon: <FolderIcon />,
        children: [
          {
            label: 'Todos los proyectos',
            to: '/projects',
            matchPattern: PROJECTS_PATH_PATTERN,
          },
          {
            label: 'Equipo del proyecto',
            matchPattern: PROJECT_TEAM_PATH_PATTERN,
            requires: 'projectTeam',
          },
        ],
      },
      {
        label: 'Cadena de valor',
        fullLabel: 'Mapa de la Cadena de Valor',
        icon: <ValueChainIcon />,
        to: '/editor',
      },
      {
        id: 'versions',
        label: 'Versionado',
        icon: <BranchIcon />,
        to: '/versions',
        matchPattern: VERSIONING_PATH_PATTERN,
        requires: 'activeProject',
      },
    ],
  },
  {
    title: 'Análisis',
    items: [
      {
        label: 'Escenarios',
        icon: <LayersIcon />,
        matchPattern: CONFIGURATION_PATTERN,
        requires: 'scenarioConfiguration',
      },
      {
        label: 'Simulaciones',
        fullLabel: 'Simulación de escenarios',
        icon: <FlaskIcon />,
        matchPattern: SIMULATION_PATTERN,
        requires: 'scenarioSimulation',
      },
      {
        label: 'Comparaciones',
        fullLabel: 'Comparación de escenarios',
        icon: <CompareIcon />,
        matchPattern: COMPARISON_PATTERN,
        requires: 'scenarioComparison',
      },
      {
        label: 'Reportes',
        icon: <ReportIcon />,
        matchPattern: REPORTS_PATTERN,
        requires: 'scenarioReports',
      },
    ],
  },
  /** Platform administration, kept separate because it is not part of the project workspace. */
  {
    title: 'Administración',
    items: [
      {
        id: 'organizations',
        label: 'Organizaciones',
        icon: <BuildingIcon />,
        children: [
          {
            label: MY_ORGANIZATIONS.label,
            to: MY_ORGANIZATIONS.to,
            matchPattern: MY_ORGANIZATIONS_PATH_PATTERN,
            requires: 'organizationMember',
            keepsOwnName: true,
          },
          {
            label: 'Todas',
            fullLabel: 'Todas las organizaciones',
            to: '/admin/organizations',
            requires: 'platformAdmin',
          },
        ],
      },
      {
        label: 'Usuarios',
        fullLabel: 'Gestión de usuarios',
        icon: <UsersIcon />,
        to: '/admin/users',
        requires: 'platformAdmin',
      },
    ],
  },
];

export function leavesOf(groups: NavGroup[]): NavItem[] {
  return groups.flatMap((group) => group.items.flatMap((item) => item.children ?? [item]));
}

function matchScore(item: NavItem, pathname: string): number {
  if (item.to === undefined) {
    return -1;
  }
  if (item.matchPattern) {
    return item.matchPattern.test(pathname) ? pathname.length : -1;
  }
  return pathname === item.to || pathname.startsWith(`${item.to}/`) ? item.to.length : -1;
}

export function activeLeaf(groups: NavGroup[], pathname: string): NavItem | null {
  let best: NavItem | null = null;
  let bestScore = -1;
  for (const leaf of leavesOf(groups)) {
    const score = matchScore(leaf, pathname);
    if (score > bestScore) {
      best = leaf;
      bestScore = score;
    }
  }
  return best;
}

/**
 * The name of each route's module, as the sidebar writes it: what the browser tab says and what a «volver» to a module
 * names. The longer, descriptive name of a screen is its `h1`. The team of one organization belongs to «Mis
 * organizaciones»; «Mi perfil» is not in the sidebar.
 */
const MODULE_TITLES: { pattern: RegExp; title: string }[] = [
  { pattern: /^\/app\/?$/, title: 'Inicio' },
  { pattern: CONFIGURATION_PATTERN, title: 'Escenarios' },
  { pattern: SIMULATION_PATTERN, title: 'Simulaciones' },
  { pattern: COMPARISON_PATTERN, title: 'Comparaciones' },
  { pattern: REPORTS_PATTERN, title: 'Reportes' },
  { pattern: VERSIONS_PATH_PATTERN, title: 'Versionado' },
  { pattern: /^\/projects\/[^/]+\/team(\/|$)/, title: 'Equipo del proyecto' },
  { pattern: /^\/projects\/?$/, title: 'Proyectos' },
  { pattern: /^\/versions\/?$/, title: 'Versionado' },
  { pattern: /^\/editor(\/|$)/, title: 'Cadena de valor' },
  { pattern: /^\/organizations\/?$/, title: 'Mis organizaciones' },
  { pattern: /^\/organizations\/[^/]+/, title: 'Mis organizaciones' },
  { pattern: /^\/admin\/users(\/|$)/, title: 'Usuarios' },
  { pattern: /^\/admin\/organizations(\/|$)/, title: 'Organizaciones' },
  { pattern: /^\/profile\/?$/, title: 'Mi perfil' },
];

export function moduleTitleFor(pathname: string): string | null {
  return MODULE_TITLES.find((entry) => entry.pattern.test(pathname))?.title ?? null;
}

export interface Crumb {
  label: string;
  to?: string;
}

const PROJECT_SCOPED = /^\/projects\/[^/]+\/(team|versions|scenario-configurations|simulations|comparisons|reports)(\/|$)/;

export function breadcrumbsFor(pathname: string, projectName: string | null): Crumb[] {
  const title = moduleTitleFor(pathname);
  if (!title) {
    return [];
  }
  if (PROJECT_SCOPED.test(pathname)) {
    const trail: Crumb[] = [{ label: 'Proyectos', to: '/projects' }];
    if (projectName) {
      trail.push({ label: projectName });
    }
    return [...trail, { label: title }];
  }
  if (ORGANIZATION_PATH_PATTERN.test(pathname)) {
    return [{ label: MY_ORGANIZATIONS.label, to: MY_ORGANIZATIONS.to }, { label: title }];
  }
  if (pathname.startsWith('/admin/')) {
    return [{ label: 'Administración' }, { label: title }];
  }
  return [{ label: title }];
}

export interface UpperLevel {
  label: string;
  to: string;
  /** Set on the level that is one version's own list: the bar adds the version's name when it already has it. */
  versionId?: string;
}

/** A module's name as the sidebar writes it (the row's visible `label`, not its longer `fullLabel`). */
const moduleLabel = (requires: NavRequirement) => leavesOf(NAV_GROUPS).find((item) => item.requires === requires)!.label;

const UPPER_LEVELS: { pattern: RegExp; levels: (match: RegExpExecArray) => UpperLevel[] }[] = [
  {
    pattern: /^\/projects\/([^/]+)\/versions\/[^/]+\/scenarios(?:\/[^/]+\/configuration)?\/?$/,
    levels: ([, project]) => [
      { label: moduleLabel('scenarioConfiguration'), to: `/projects/${project}/scenario-configurations` },
    ],
  },
  {
    pattern: /^\/projects\/([^/]+)\/versions\/[^/]+\/simulations\/?$/,
    levels: ([, project]) => [{ label: moduleLabel('scenarioSimulation'), to: `/projects/${project}/simulations` }],
  },
  {
    pattern: /^\/projects\/([^/]+)\/versions\/([^/]+)\/scenarios\/[^/]+\/(?:history|results)(?:\/[^/]+)?\/?$/,
    levels: ([, project, version]) => [
      { label: moduleLabel('scenarioSimulation'), to: `/projects/${project}/simulations` },
      { label: 'Escenarios de la versión', to: `/projects/${project}/versions/${version}/simulations`, versionId: version },
    ],
  },
  {
    pattern: /^\/projects\/([^/]+)\/comparisons\/[^/]+\/?$/,
    levels: ([, project]) => [{ label: moduleLabel('scenarioComparison'), to: `/projects/${project}/comparisons` }],
  },
  {
    pattern: /^\/organizations\/[^/]+\/?$/,
    levels: () => [{ label: MY_ORGANIZATIONS.label, to: MY_ORGANIZATIONS.to }],
  },
];

/**
 * The levels above a nested screen, outermost first and without the screen itself: what the top bar links to after the
 * project switcher. Empty on a first-level screen (Versionado and the project's team included: the switcher already
 * stands for the project) and on a route it does not know. The page names where one is (its h1), the bar where one
 * comes from; under `md`, where the bar shows none, `PageHeader`'s «volver» goes to the last of them.
 */
export function upperLevelsFor(pathname: string): UpperLevel[] {
  for (const { pattern, levels } of UPPER_LEVELS) {
    const match = pattern.exec(pathname);
    if (match) {
      return levels(match);
    }
  }
  return [];
}

export function documentSectionFor(
  pathname: string,
  projectName: string | null,
  organizationName: string | null,
): string | null {
  const crumbs = breadcrumbsFor(pathname, projectName);
  if (crumbs.length === 0) {
    return null;
  }
  const section = crumbs[crumbs.length - 1].label;
  const entity = ORGANIZATION_PATH_PATTERN.test(pathname)
    ? organizationName
    : PROJECT_SCOPED.test(pathname)
      ? projectName
      : null;
  return entity ? `${section} · ${entity}` : section;
}
