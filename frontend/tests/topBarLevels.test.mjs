// The top bar links to the levels above a nested screen and never to the screen itself: the page's h1 names where one
// is (option C of the top bar mock-up). Real widths, overflow and keyboard: topBarHeadings-browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const route = { pathname: '/app' };
const load = createLoader((name) => {
  if (name === 'react-router-dom') {
    return {
      Link: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children),
      useLocation: () => route,
    };
  }
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  // The bar no longer reads the projects: only the switcher names the active one.
  if (name.endsWith('/useActiveProject')) return { useActiveProject: () => assert.fail('the top bar reads the projects') };
  if (name.endsWith('/useSidebar')) return { useSidebar: () => ({ isFixed: true, isVisible: true, menuId: 'm', menuButtonRef: null, toggle() {} }) };
  if (name.endsWith('/Logo')) return { Logo: () => null };
  if (name.endsWith('/ProjectSwitcher')) return { ProjectSwitcher: () => null };
  if (name.endsWith('/UserMenu')) return { UserMenu: () => null };
  return undefined;
});
const { upperLevelsFor, breadcrumbsFor, moduleTitleFor, NAV_GROUPS, MY_ORGANIZATIONS } = load(resolve(root, 'components/layout/navItems.tsx'));
const { TopBar } = load(resolve(root, 'components/layout/TopBar.tsx'));

const PROJECTS = ['Proyectos', '/projects'];
const CONFIGURATION = ['Escenarios', '/projects/p1/scenario-configurations'];
const SIMULATION = ['Simulaciones', '/projects/p1/simulations'];
const COMPARISON = ['Comparaciones', '/projects/p1/comparisons'];
const OF_VERSION = ['Escenarios de la versión', '/projects/p1/versions/v1/simulations'];
const ORGANIZATIONS = ['Mis organizaciones', '/organizations'];

const scenario = '/projects/p1/versions/v1/scenarios/s1';
const NESTED = [
  ['/projects/p1/versions/v1/scenarios', [CONFIGURATION]],
  [`${scenario}/configuration`, [CONFIGURATION]],
  ['/projects/p1/versions/v1/simulations', [SIMULATION]],
  [`${scenario}/history`, [SIMULATION, OF_VERSION]],
  [`${scenario}/results`, [SIMULATION, OF_VERSION]],
  [`${scenario}/results/e1`, [SIMULATION, OF_VERSION]],
  ['/projects/p1/comparisons/c1', [COMPARISON]],
  ['/projects/p1/comparisons/sin-guardar', [COMPARISON]],
  ['/projects/p1/versions', [PROJECTS]],
  ['/projects/p1/team', [PROJECTS]],
  ['/organizations/o1', [ORGANIZATIONS]],
];
const FIRST_LEVEL = [
  '/app', '/projects', '/versions', '/editor', '/profile', '/organizations', '/admin/users', '/admin/organizations',
  '/projects/p1/scenario-configurations', '/projects/p1/simulations', '/projects/p1/comparisons',
];
const UNKNOWN = ['', '/', '/nada', '/projects/p1', '/projects/p1/nada', `${scenario}/unknown`, '/projects/p1/versions/v1/economics/history', '/organizations/o1/nada'];

const asPairs = (levels) => levels.map((level) => [level.label, level.to]);

test('each nested route gets its upper levels, outermost first, with their destinations', () => {
  for (const [path, levels] of NESTED) {
    assert.deepEqual(asPairs(upperLevelsFor(path)), levels, path);
    assert.deepEqual(asPairs(upperLevelsFor(`${path}/`)), levels, `${path}/`);
  }
});

test('the levels never include the current page', () => {
  for (const [path] of NESTED) {
    for (const level of upperLevelsFor(path)) {
      assert.notEqual(level.to, path, path);
      assert.deepEqual(upperLevelsFor(path).filter((other) => other.to === level.to).length, 1, path);
    }
  }
  // The team and the version list are screens of their own in the sidebar: not their own upper level, by name either.
  // (A screen nested in a module is named after it, so its tab and its level do share the name.)
  for (const path of ['/projects/p1/versions', '/projects/p1/team']) {
    assert.ok(!upperLevelsFor(path).some((level) => level.label === moduleTitleFor(path)), path);
  }
});

test('first-level and unknown routes have no upper level', () => {
  for (const path of [...FIRST_LEVEL, ...UNKNOWN]) assert.deepEqual(upperLevelsFor(path), [], path);
});

test('ids in the destinations are kept as the address writes them', () => {
  assert.equal(upperLevelsFor('/projects/a%20b/versions/c%2Fd/scenarios/s/history')[1].to, '/projects/a%20b/versions/c%2Fd/simulations');
});

test('the module levels are named as the sidebar writes them', () => {
  const items = NAV_GROUPS.flatMap((group) => group.items);
  const byRequirement = (requires) => items.find((item) => item.requires === requires).label;
  assert.equal(CONFIGURATION[0], byRequirement('scenarioConfiguration'));
  assert.equal(SIMULATION[0], byRequirement('scenarioSimulation'));
  assert.equal(COMPARISON[0], byRequirement('scenarioComparison'));
  assert.equal(PROJECTS[0], items.find((item) => item.id === 'projects').label);
  assert.equal(ORGANIZATIONS[0], MY_ORGANIZATIONS.label);
});

test('the tab title keeps coming from breadcrumbsFor, with the current page and the project', () => {
  assert.deepEqual(breadcrumbsFor('/projects/p1/team', 'Cuenca').map((crumb) => crumb.label), ['Proyectos', 'Cuenca', 'Equipo del proyecto']);
});

const render = (pathname) => {
  route.pathname = pathname;
  return renderToStaticMarkup(React.createElement(TopBar));
};

test('on a nested screen the bar links to the upper levels, each followed by a separator, with no current page and no h1', () => {
  for (const [path, levels] of NESTED) {
    const bar = render(path);
    const nav = bar.match(/<nav aria-label="Ubicación" class="([^"]*)">(.*?)<\/nav>/);
    assert.ok(nav, path);
    const links = [...nav[2].matchAll(/<a href="([^"]*)" class="([^"]*)">([^<]*)<\/a><span aria-hidden="true" class="[^"]*">\/<\/span>/g)];
    assert.deepEqual(links.map((link) => [link[3], link[1]]), levels, path);
    for (const [, , classes] of links) {
      for (const wanted of ['text-sm', 'text-ink-500', 'hover:text-ink-700', 'focus-visible:ring-2', 'focus-visible:ring-focus']) {
        assert.ok(classes.split(' ').includes(wanted), `${path}: ${wanted}`);
      }
    }
    assert.equal(nav[2].replace(/<[^>]*>/g, ''), levels.map(([label]) => `${label}/`).join(''), `${path}: nothing but the levels`);
    assert.doesNotMatch(bar, /aria-current|<h1\b/, path);
  }
});

test('the levels are drawn only from md, and the block does not shrink away', () => {
  const [, classes] = render('/projects/p1/team').match(/<nav aria-label="Ubicación" class="([^"]*)"/);
  const list = classes.split(' ');
  assert.ok(list.includes('hidden') && list.includes('md:flex') && list.includes('shrink-0'), classes);
  assert.ok(!list.includes('flex') && !list.includes('sm:flex'), classes);
});

test('the middle of the bar is empty on a first-level screen, the editor included: the bar never carries a title', () => {
  for (const path of FIRST_LEVEL) assert.doesNotMatch(render(path), /<nav|<h1\b/, path);
  assert.equal(render('/editor'), render('/app'));
});
