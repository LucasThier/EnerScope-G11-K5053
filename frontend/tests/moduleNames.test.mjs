// One name per module: the bar, the «volver», the browser tab and the sidebar row's accessible name say what the
// sidebar says; the screen's h1 is the more descriptive one, in sentence case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const state = { groups: [] };
const load = createLoader((name) => {
  if (name === 'react-router-dom') {
    return {
      Link: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children),
      useLocation: () => ({ pathname: '/app' }),
    };
  }
  if (name.endsWith('/useSidebar')) return { useSidebar: () => ({ isFixed: false, isVisible: true, pushes: true, isDrawer: false, menuId: 'm', panelRef: { current: null }, menuButtonRef: { current: null }, close() {} }) };
  if (name.endsWith('/useNavigationTree')) return { useNavigationTree: () => state.groups };
  if (name.endsWith('/Logo')) return { Logo: () => null };
  return undefined;
});
const nav = load(resolve(root, 'components/layout/navItems.tsx'));
const { Sidebar } = load(resolve(root, 'components/layout/Sidebar.tsx'));

const leaves = nav.leavesOf(nav.NAV_GROUPS);
const sidebarLabel = {
  Escenarios: leaves.find((item) => item.requires === 'scenarioConfiguration').label,
  Simulaciones: leaves.find((item) => item.requires === 'scenarioSimulation').label,
  Comparaciones: leaves.find((item) => item.requires === 'scenarioComparison').label,
  Proyectos: nav.NAV_GROUPS[0].items.find((item) => item.id === 'projects').label,
};

/** The back link as the page writes it, to the module: a literal, or the module's title (VersionScenariosPage). */
const FAMILIES = [
  {
    name: 'Escenarios',
    list: '/projects/p/scenario-configurations',
    nested: ['/projects/p/versions/v/scenarios', '/projects/p/versions/v/scenarios/s/configuration'],
    backIn: ['pages/ScenarioConfigurationPage.tsx', "label:'← Escenarios'"],
    h1: ['pages/ConfigurationPage.tsx', 'title="Configuración de escenarios"'],
  },
  {
    name: 'Simulaciones',
    list: '/projects/p/simulations',
    nested: ['/projects/p/versions/v/simulations'],
    backIn: ['pages/VersionScenariosPage.tsx', 'label: `← ${moduleTitleFor(backPath)}`'],
    h1: ['pages/ScenariosPage.tsx', 'title="Simulación de escenarios"'],
  },
  {
    name: 'Comparaciones',
    list: '/projects/p/comparisons',
    nested: ['/projects/p/comparisons/c'],
    // Its «volver» names the action, not the module.
    backIn: ['pages/ComparisonResultPage.tsx', "label: '← Comparar otros escenarios'"],
    h1: ['pages/ComparisonsPage.tsx', 'title="Comparaciones de escenarios"'],
  },
  {
    name: 'Proyectos',
    list: '/projects',
    // The team and the versions are sidebar entries of their own: their tab says their name, their «volver» (narrow
    // screens), Proyectos. The bar has no such level: its project switcher is there.
    nested: [],
    switched: ['/projects/p/team', '/projects/p/versions'],
    backIn: ['pages/ProjectTeamPage.tsx', "label: '← Proyectos'"],
    h1: ['pages/ProjectsPage.tsx', 'title="Proyectos"'],
  },
];

test('for each module the bar, the tab and the «volver» use the sidebar name, and the h1 its own', () => {
  for (const family of FAMILIES) {
    assert.equal(sidebarLabel[family.name], family.name);
    for (const path of [family.list, ...family.nested]) {
      assert.equal(nav.moduleTitleFor(path), family.name, path);
      assert.equal(nav.breadcrumbsFor(path, 'Cuenca').at(-1).label, family.name, path);
      assert.ok(nav.documentSectionFor(path, 'Cuenca', null).startsWith(family.name), path);
    }
    for (const path of family.switched ?? []) assert.deepEqual(nav.upperLevelsFor(path), [], path);
    for (const path of family.nested) {
      assert.deepEqual(nav.upperLevelsFor(path).map((level) => [level.label, level.to]),
        [[family.name, family.list]], path);
    }
    for (const [file, text] of [family.backIn, family.h1]) assert.ok(source(file).includes(text), `${file}: ${text}`);
  }
});

test('the other tab titles follow the sidebar too, organizations included', () => {
  for (const [path, title] of [
    ['/editor', 'Cadena de valor'], ['/organizations', 'Mis organizaciones'], ['/organizations/o', 'Mis organizaciones'],
    ['/admin/users', 'Usuarios'], ['/admin/organizations', 'Organizaciones'], ['/projects/p/versions', 'Versionado'],
    ['/projects/p/team', 'Equipo del proyecto'], ['/app', 'Inicio'],
  ]) assert.equal(nav.moduleTitleFor(path), title, path);
  assert.equal(nav.documentSectionFor('/organizations/o', null, 'YPF'), 'Mis organizaciones · YPF');
  assert.deepEqual(nav.upperLevelsFor('/organizations/o').map((level) => level.label), ['Mis organizaciones']);
});

test('the module is written in one case everywhere: no «Simulación de Escenarios» nor «Comparación de Escenarios»', () => {
  for (const file of [
    'components/layout/navItems.tsx', 'utils/homeScenarios.ts', 'pages/ScenariosPage.tsx', 'pages/EconomicsPage.tsx',
    'pages/ScenarioConfigurationPage.tsx',
  ]) assert.doesNotMatch(source(file), /(Simulación|Comparación) de Escenarios/, file);
});

test('every sidebar row is named by its visible text; the longer description is only its tooltip', () => {
  // As the sidebar draws them with an active project: every entry with an address, groups open on the current one.
  state.groups = nav.NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.flatMap((item) => item.children ?? [item]).map((item) => ({ ...item, to: item.availability ? undefined : item.to ?? '/x' })),
  }));
  const markup = renderToStaticMarkup(React.createElement(Sidebar));
  const links = [...markup.matchAll(/<a\b([^>]*)>(.*?)<\/a>/g)].map((m) => ({ attributes: m[1], text: m[2].replace(/<[^>]+>/g, '') }));
  assert.equal(links.length, nav.leavesOf(state.groups).filter((item) => item.to).length);
  for (const { attributes, text } of links) assert.doesNotMatch(attributes, /aria-label/, text);
  assert.doesNotMatch(markup, /<(a|button)\b[^>]*aria-label=/);
  const tooltip = (text) => links.find((link) => link.text === text).attributes.match(/title="([^"]*)"/)[1];
  assert.equal(tooltip('Escenarios'), 'Escenarios');
  assert.equal(tooltip('Simulaciones'), 'Simulación de escenarios');
  assert.equal(tooltip('Comparaciones'), 'Comparación de escenarios');
  assert.equal(tooltip('Cadena de valor'), 'Mapa de la Cadena de Valor');
});
