// The top bar's trail: the project switcher, then links to the levels above a nested screen and never to the screen
// itself (the page's h1 names where one is). Names are never cut. Real widths, wrapping, overflow and keyboard:
// topBarHeadings-browser.mjs.
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const route = { pathname: '/app' };
/** The access cache as the screen under the bar leaves it: nothing asked for, unless a test fills it. */
const emptyAccess = { projectId: null, loaded: false, access: null, error: null, forbidden: false };
const cache = { state: emptyAccess };
const load = createLoader((name) => {
  if (name === 'react-router-dom') {
    return {
      Link: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children),
      useLocation: () => route,
    };
  }
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  // The bar only reads what is already cached: asking for it is the screens' job.
  if (name.endsWith('/useProjectAccessCache')) {
    return { useProjectAccessCache: () => ({ state: cache.state, ensure: () => assert.fail('the bar asks for the access'), reload: () => assert.fail('the bar asks for the access') }) };
  }
  // The bar does not read the projects: only the switcher names the active one.
  if (name.endsWith('/useActiveProject')) return { useActiveProject: () => assert.fail('the top bar reads the projects') };
  if (name.endsWith('/useSidebar')) return { useSidebar: () => ({ isFixed: true, isVisible: true, menuId: 'm', menuButtonRef: null, toggle() {} }) };
  if (name.endsWith('/Logo')) return { Logo: () => null };
  if (name.endsWith('/ProjectSwitcher')) return { ProjectSwitcher: () => React.createElement('button', null, 'SELECTOR') };
  if (name.endsWith('/UserMenu')) return { UserMenu: () => React.createElement('button', null, 'USUARIO') };
  return undefined;
});
const { upperLevelsFor, breadcrumbsFor, moduleTitleFor, NAV_GROUPS, MY_ORGANIZATIONS } = load(resolve(root, 'components/layout/navItems.tsx'));
const { TopBar } = load(resolve(root, 'components/layout/TopBar.tsx'));
const { fitTrail } = load(resolve(root, 'hooks/useTrailFit.ts'));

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
  ['/organizations/o1', [ORGANIZATIONS]],
];
const FIRST_LEVEL = [
  // The switcher stands for the project: no «Proyectos» level over its versions or its team.
  '/projects/p1/versions', '/projects/p1/team',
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
  assert.equal(ORGANIZATIONS[0], MY_ORGANIZATIONS.label);
});

test('only the level of a version carries its id, for the bar to name it', () => {
  for (const [path] of NESTED) {
    for (const level of upperLevelsFor(path)) {
      assert.equal(level.versionId, level.label === OF_VERSION[0] ? 'v1' : undefined, `${path}: ${level.label}`);
    }
  }
});

test('the tab title keeps coming from breadcrumbsFor, with the current page and the project', () => {
  assert.deepEqual(breadcrumbsFor('/projects/p1/team', 'Cuenca').map((crumb) => crumb.label), ['Proyectos', 'Cuenca', 'Equipo del proyecto']);
  assert.equal(moduleTitleFor('/projects/p1/versions'), 'Versionado');
});

const render = (pathname) => {
  route.pathname = pathname;
  return renderToStaticMarkup(React.createElement(TopBar));
};

/** The trail's items as drawn: the switcher first, then each level after its separator. */
const trail = (bar) => {
  const nav = bar.match(/<nav aria-label="Ruta de navegación" class="([^"]*)"><ol class="([^"]*)">(.*?)<\/ol><\/nav>/);
  assert.ok(nav, bar);
  return { navClasses: nav[1].split(' '), listClasses: nav[2].split(' '), items: [...nav[3].matchAll(/<li class="([^"]*)">(.*?)<\/li>/g)].map(([, classes, html]) => ({ classes: classes.split(' '), html })) };
};
const SEPARATOR = /^<svg [^>]*aria-hidden="true"[^>]*><path d="m9 6 6 6-6 6"><\/path><\/svg>/;

test('the trail is a labelled nav with a list: the switcher first, then a link per upper level, separators only between', () => {
  for (const [path, levels] of NESTED) {
    const bar = render(path);
    const [first, ...rest] = trail(bar).items;
    assert.equal(first.html, '<button>SELECTOR</button>', `${path}: no separator before or after the switcher's own item`);
    assert.equal(rest.length, levels.length, path);
    rest.forEach((item, i) => {
      assert.match(item.html, SEPARATOR, `${path}: the chevron leads the level`);
      const [, to, classes, label] = item.html.replace(SEPARATOR, '').match(/^<a href="([^"]*)" class="([^"]*)">([^<]*)<\/a>$/);
      assert.deepEqual([label, to], levels[i], path);
      for (const wanted of ['text-sm', 'text-ink-500', 'hover:text-ink-700', 'focus-visible:ring-2', 'focus-visible:ring-focus']) {
        assert.ok(classes.split(' ').includes(wanted), `${path}: ${wanted}`);
      }
    });
    assert.equal(bar.replace(/<[^>]*>/g, ''), ['SELECTOR', ...levels.map(([label]) => label), 'USUARIO'].join(''), `${path}: nothing but the trail and the user, in tab order`);
    assert.doesNotMatch(bar, /aria-current|<h1\b|>\/</, path);
  }
});

test('under md only the switcher is drawn: the levels give way to the «volver»', () => {
  const [first, ...rest] = trail(render(`${scenario}/history`)).items;
  assert.ok(!first.classes.includes('hidden'));
  for (const item of rest) assert.ok(item.classes.includes('hidden') && item.classes.includes('md:flex'), item.classes.join(' '));
});

test('with no upper level the trail is the switcher alone, and the bar never carries a title', () => {
  for (const path of FIRST_LEVEL) {
    const bar = render(path);
    assert.equal(trail(bar).items.length, 1, path);
    assert.doesNotMatch(bar, /<h1\b|<a href="\/projects"/, path);
  }
  assert.equal(render('/editor'), render('/app'));
});

test('no part of the trail is cut: no ellipsis, no width cap, no tooltip in its place', () => {
  for (const file of ['components/layout/TopBar.tsx', 'components/layout/ProjectSwitcher.tsx', 'hooks/useTrailFit.ts']) {
    const code = readFileSync(resolve(root, file), 'utf8');
    assert.doesNotMatch(code, /truncate|text-ellipsis|line-clamp|max-w-\[(?!calc)/, file);
  }
  assert.doesNotMatch(readFileSync(resolve(root, 'components/layout/ProjectSwitcher.tsx'), 'utf8'), /\btitle=/);
  const { items, listClasses } = trail(render(`${scenario}/results`));
  assert.ok(listClasses.includes('group-data-[fit=wrap]/trail:flex-wrap'));
  for (const item of items.slice(1)) assert.match(item.html, /group-data-\[fit=wrap\]\/trail:\[overflow-wrap:anywhere\]/);
});

test('the level of a version takes its name from the access already cached, for that project only', () => {
  const access = { versions: [{ versionId: 'v0', versionName: 'Otra' }, { versionId: 'v1', versionName: 'Ampliación 2027' }] };
  const label = () => trail(render(`${scenario}/history`)).items.at(-1).html.replace(/<[^>]*>/g, '');
  try {
    cache.state = { projectId: 'p1', loaded: true, access, error: null, forbidden: false };
    assert.equal(label(), 'Escenarios de la versión: Ampliación 2027');
    for (const state of [{ ...cache.state, projectId: 'p2' }, { ...cache.state, loaded: false }, { ...cache.state, access: null }, { ...cache.state, access: { versions: [] } }]) {
      cache.state = state;
      assert.equal(label(), 'Escenarios de la versión');
    }
  } finally {
    cache.state = emptyAccess;
  }
});

test('the trail gives way in order: the organization first, then a second line', () => {
  const widths = { full: 500, compact: 300 };
  for (const [room, expected, tried] of [
    [500, 'full', ['full']],
    [499, 'compact', ['full', 'compact']],
    [300, 'compact', ['full', 'compact']],
    [299, 'wrap', ['full', 'compact']],
    [0, 'wrap', ['full', 'compact']],
  ]) {
    const drawn = [];
    assert.equal(fitTrail(room, (fit) => { drawn.push(fit); return widths[fit]; }), expected, String(room));
    assert.deepEqual(drawn, tried, String(room));
  }
});

test('the magnifier and the bell are decoration: hidden from screen readers, nothing to focus or click, only from md', () => {
  const bar = render('/app');
  // Changed with the guide link: the question mark left this container, which now holds two icons (it held three).
  const [, attributes, icons] = bar.match(/<div (aria-hidden="true" data-topbar-decorations="true"[^>]*)>((?:<svg\b.*?<\/svg>){2})<\/div><a /);
  const classes = attributes.match(/class="([^"]*)"/)[1].split(' ');
  for (const wanted of ['flex', 'gap-6', 'text-ink-500']) assert.ok(classes.includes(wanted), wanted);
  assert.doesNotMatch(attributes + icons, /<(?:button|a)\b|role=|tabindex|focusable|<title|aria-label|hover:|cursor-/);
  // In order: magnifier, bell.
  assert.deepEqual([...icons.matchAll(/<svg\b.*?<\/svg>/g)].map(([svg]) => ['m20 20-3.5-3.5', 'M10 21h4'].find((d) => svg.includes(d))), ['m20 20-3.5-3.5', 'M10 21h4']);
  // The row (decorations and guide link) is what hides under md and does not shrink.
  const row = bar.match(/<div data-topbar-icons="true" class="([^"]*)">/)[1].split(' ');
  for (const wanted of ['hidden', 'md:flex', 'shrink-0']) assert.ok(row.includes(wanted), wanted);
  const code = readFileSync(resolve(root, 'components/layout/TopBarDecorations.tsx'), 'utf8');
  assert.doesNotMatch(code, /onClick|onKey|use[A-Z]\w*\(|Api\b|fetch\(/);
  assert.match(code, /DECORATIVE on purpose[\s\S]*?button with an `aria-label`/);
});

test('the question mark is a link to the user guide: a new tab, noopener noreferrer, named «Guía de uso»', () => {
  const bar = render('/app');
  const [, tag, icon] = bar.match(/<a ([^>]*data-topbar-guide="true"[^>]*)>(<svg\b.*?<\/svg>)<\/a>/);
  assert.match(tag, /\shref="\/guia\/index\.html"|^href="\/guia\/index\.html"/, 'the file is explicit, so the SPA router never takes the address');
  assert.match(tag, /\starget="_blank"/);
  const rel = tag.match(/\srel="([^"]*)"/)[1].split(' ');
  assert.ok(rel.includes('noopener') && rel.includes('noreferrer'), rel.join(' '));
  assert.match(tag, /\saria-label="Guía de uso"/);
  assert.ok(icon.includes('M12 17h.01'), 'the icon is the question mark');
  assert.match(icon, /aria-hidden="true"/, 'the name comes from the link, not from the drawing');
  // The 44px area, the radius and the focus ring of the icon button, and a hover that works on an <a>.
  const classes = tag.match(/class="([^"]*)"/)[1].split(' ');
  for (const wanted of ['h-11', 'w-11', 'rounded-xl', 'focus-visible:ring-2', 'focus-visible:ring-focus', 'hover:bg-nav-hover']) assert.ok(classes.includes(wanted), wanted);
  // It is a plain <a>: a router <Link> would take /guia/index.html as a route of the SPA instead of loading the file.
  const code = readFileSync(resolve(root, 'components/layout/TopBarDecorations.tsx'), 'utf8');
  assert.doesNotMatch(code, /react-router/);
  assert.match(code, /GUIDE_HREF = '\/guia\/index\.html'/);
  // The guide is a static file in public/ that the app serves as it is, and no route of the router starts with /guia.
  assert.ok(existsSync(fileURLToPath(new URL('../public/guia/index.html', import.meta.url))));
  assert.doesNotMatch(readFileSync(resolve(root, 'App.tsx'), 'utf8'), /path="\/?guia\b/);
});

test('the room of the trail is what the icons leave: the same names give way sooner beside them', () => {
  // Changed with the guide link: two icons of 20px with a 24px gap, 12px, the 44px link, and the 16px to the user menu, outside
  // the nav that `useTrailFit` measures (it was 3 × 20 + 2 × 24 + 16 when the question mark was a bare icon).
  const decorations = 2 * 20 + 24 + 12 + 44 + 16;
  assert.match(render('/app'), /<\/nav><div class="flex shrink-0 items-center gap-4 [^"]*"><div data-topbar-icons="true"/);
  const measure = (fit) => ({ full: 500, compact: 300 })[fit];
  assert.equal(fitTrail(560, measure), 'full');
  assert.equal(fitTrail(560 - decorations, measure), 'compact');
  assert.equal(fitTrail(400 - decorations, measure), 'wrap');
  // The hook measures the list, padding of the pill included, against the nav.
  assert.match(readFileSync(resolve(root, 'hooks/useTrailFit.ts'), 'utf8'), /return list\.offsetWidth;[\s\S]*fitTrail\(nav\.clientWidth, draw\)/);
});

test('regular pages share one left edge: 24px of padding, capped at 1600px and never centred', () => {
  const main = readFileSync(resolve(root, 'components/layout/PaddedMain.tsx'), 'utf8');
  assert.match(main, /<main className="min-w-0 flex-1 overflow-y-auto px-6 py-8">\s+<div className="w-full max-w-\[1600px\]">/);
  assert.doesNotMatch(main, /mx-auto|max-w-7xl/);
});
