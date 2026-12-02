// Headings of the screens while they load and when they fail, and the text of their «volver» links. Each page is run
// with a minimal hook runtime and a stubbed API; shared components are not run, they stay as elements named after them,
// so `PageHeader` (the only h1 of a regular page, pageHeader.test.mjs) can be read with its props.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));

// The effects that listen to the tab only need somewhere to subscribe.
const target = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };
globalThis.window ??= target;
globalThis.document ??= target;

let world;
let slots;
let cursor;
let effects;
const slot = (init) => {
  const index = cursor++;
  if (!(index in slots)) slots[index] = init();
  return [index, slots[index]];
};
const react = {
  useState: (initial) => {
    const [index, value] = slot(() => (typeof initial === 'function' ? initial() : initial));
    const own = slots;
    return [value, (next) => { own[index] = typeof next === 'function' ? next(own[index]) : next; }];
  },
  useRef: (initial) => slot(() => ({ current: initial }))[1],
  // Each effect runs once, after the first render: enough to take a screen from loading to loaded or failed.
  useEffect: (effect) => {
    const [, state] = slot(() => ({ ran: false }));
    if (!state.ran) { state.ran = true; effects.push(effect); }
  },
  useCallback: (fn) => fn,
  useMemo: (fn) => fn(),
};
const element = (type, props) => ({ type, props });
const components = new Proxy({}, { get: (_, name) => name });
const pending = () => new Promise(() => {});
const api = (name) => new Proxy({}, { get: (_, method) => () => world.api(`${name}.${String(method)}`) });
const access = () => ({ access: null, failure: null, retry() {}, loading: false, error: null, summaries: [], reload() {} });

const stubs = {
  react,
  'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
  'react-router-dom': {
    Link: 'Link', Navigate: 'Navigate',
    useParams: () => world.params, useLocation: () => ({ state: null, pathname: '' }), useNavigate: () => () => {},
    useSearchParams: () => [new URLSearchParams(), () => {}], useBlocker: () => ({ state: 'unblocked' }),
  },
};
const hooks = {
  useActiveProject: () => ({ projects: world.projects, reload: async () => {}, registerLeaveGuard: () => () => {} }),
  useGuardedProjectAccess: access,
  useProjectAccess: access,
  useAuth: () => ({ user: { id: 'u1', platformRole: 'USER' } }),
  useTheme: () => ({ resolved: 'light' }),
  useOwnedOrganizations: () => ({ owned: [], loading: false }),
  useCsvUserImport: () => ({ reset() {} }),
  useVersions: () => ({ versions: [], loading: world.loading, error: world.error, errorStatus: null, reload() {}, deleteVersion() {}, mergeVersion() {} }),
  useVersionConflicts: () => ({ unresolvedByVersion: {}, reload() {}, reloadVersion() {} }),
  useMemberRoleChange: () => ({ pending: null, cancel() {}, requestChange() {}, confirm() {}, busyMemberId: null, error: null }),
};
const load = createLoader((name) => {
  if (name in stubs) return stubs[name];
  const last = name.split('/').pop();
  if (name.includes('/hooks/')) return { [last]: hooks[last] };
  if (name.endsWith('/api/errors')) return { getErrorMessage: (_, fallback) => fallback, getErrorStatus: () => null };
  if (name.includes('/api/')) return { [`${last}Api`]: api(last) };
  if (name.endsWith('/unsavedChanges')) return { sessionEndGuard: () => () => {} };
  if (name.endsWith('/focusClasses') || name.endsWith('/linkClasses')) return undefined;
  if (name.endsWith('/navItems')) return undefined;
  if (name.includes('/components/') || name.startsWith('../ui/')) return components;
  return undefined;
});
const page = (name) => load(resolve(root, `pages/${name}.tsx`))[name];

/** Renders `Page`, following its own wrapper components, and keeps the hook state between calls. */
function mount(Page, props = {}, given = {}) {
  world = { params: {}, projects: [], loading: false, error: null, api: pending, ...given };
  slots = [];
  const own = world;
  const ownSlots = slots;
  return {
    render() {
      world = own;
      slots = ownSlots;
      cursor = 0;
      effects = [];
      let tree = element(Page, props);
      while (typeof tree?.type === 'function') tree = tree.type(tree.props);
      effects.forEach((effect) => effect());
      return tree;
    },
    async settle() {
      await new Promise((done) => setImmediate(done));
      return this.render();
    },
  };
}

function all(node, found = []) {
  if (Array.isArray(node)) node.forEach((child) => all(child, found));
  else if (node && typeof node === 'object') {
    found.push(node);
    Object.values(node.props ?? {}).forEach((value) => all(value, found));
  }
  return found;
}
const byType = (tree, type) => all(tree).filter((node) => node.type === type);
const text = (node) =>
  Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props?.children) : String(node || '');

/** The screen has exactly one `PageHeader` and writes no h1 of its own. */
function header(tree) {
  const headers = byType(tree, 'PageHeader');
  assert.equal(headers.length, 1, 'one PageHeader');
  assert.equal(byType(tree, 'h1').length, 0);
  return headers[0].props;
}
const fails = async () => { throw new Error('boom'); };

test('the scenario configuration has its h1 while it loads and when it fails', async () => {
  const params = { projectId: 'p1', versionId: 'v1', scenarioId: 's1' };
  const loading = mount(page('ScenarioConfigurationPage'), {}, { params }).render();
  assert.equal(header(loading).title, 'Configuración de escenario');
  assert.equal(byType(loading, 'LoadingState')[0].props.what, 'configuración');

  const screen = mount(page('ScenarioConfigurationPage'), {}, { params, api: fails });
  screen.render();
  const failed = await screen.settle();
  assert.equal(header(failed).title, 'Configuración de escenario');
  assert.equal(text(byType(failed, 'Alert')[0]), 'No se pudo cargar la configuración.');
  assert.equal(byType(failed, 'LoadingState').length, 0);
});

test('the comparison result has its h1 while it loads and when it fails, and keeps the way back', async () => {
  const params = { projectId: 'p1', comparisonId: 'c1' };
  const loading = mount(page('ComparisonResultPage'), {}, { params }).render();
  assert.equal(header(loading).title, 'Resultado de la comparación');
  assert.equal(byType(loading, 'LoadingState')[0].props.what, 'comparaciones');

  const screen = mount(page('ComparisonResultPage'), {}, { params, api: fails });
  screen.render();
  const failed = await screen.settle();
  assert.equal(header(failed).title, 'Resultado de la comparación');
  assert.equal(text(byType(failed, 'Alert')[0]), 'No se pudo abrir la comparación.');
  assert.equal(text(byType(failed, 'Link')[0]), '← Volver a elegir escenarios');
});

test('an unsaved comparison that is gone has its h1 too', () => {
  const gone = mount(page('ComparisonResultPage'), {}, { params: { projectId: 'p1', comparisonId: 'sin-guardar' } });
  const { PREVIEW_ID } = load(resolve(root, 'utils/comparison.ts'));
  world.params.comparisonId = PREVIEW_ID;
  assert.equal(header(gone.render()).title, 'Resultado de la comparación');
});

test('versioning keeps its header over the loader, which does not take the whole screen', () => {
  const tree = mount(page('VersionsPage'), {}, { params: { projectId: 'p1' }, projects: [{ id: 'p1', name: 'Cuenca' }], loading: true }).render();
  const props = header(tree);
  assert.equal(props.title, 'Versionado');
  assert.equal(props.description, 'Cuenca');
  assert.deepEqual(props.back, { to: '/projects', label: '← Proyectos' });
  assert.equal(byType(tree, 'LoadingState')[0].props.what, 'versiones');
  assert.ok(!byType(tree, 'LoadingState')[0].props.fullScreen);
});

test('versioning with a failed list keeps the same h1', () => {
  const tree = mount(page('VersionsPage'), {}, { params: { projectId: 'p1' }, error: 'No se pudo.' }).render();
  assert.equal(header(tree).title, 'Versionado');
});

/** The team screen's title never changes; the project's name, when known, is its subtitle. */
function teamHeader(tree, projectName) {
  const props = header(tree);
  assert.equal(props.title, 'Equipo del proyecto');
  assert.equal(props.description, projectName);
  assert.deepEqual(props.back, { to: '/projects', label: '← Proyectos' });
  return props;
}
const named = [{ id: 'p1', name: 'Cuenca' }];

test('the project team is titled with the screen while it loads, with the project name under it once known', () => {
  const params = { projectId: 'p1' };
  const unknown = mount(page('ProjectTeamPage'), {}, { params }).render();
  teamHeader(unknown, undefined);
  assert.equal(byType(unknown, 'LoadingState')[0].props.what, 'integrantes');
  teamHeader(mount(page('ProjectTeamPage'), {}, { params, projects: named }).render(), 'Cuenca');
});

test('a failed project team keeps the same h1 and subtitle', async () => {
  for (const [projects, name] of [[[], undefined], [named, 'Cuenca']]) {
    const screen = mount(page('ProjectTeamPage'), {}, { params: { projectId: 'p1' }, projects, api: fails });
    screen.render();
    const failed = await screen.settle();
    teamHeader(failed, name);
    assert.ok(byType(failed, 'Alert').some((alert) => text(alert) === 'No se pudieron cargar los integrantes'));
  }
});

test('a loaded project team keeps the explanation in the «Más información» box next to the title, and has no fallback title', async () => {
  for (const [projects, name] of [[[], undefined], [named, 'Cuenca']]) {
    const screen = mount(page('ProjectTeamPage'), {}, { params: { projectId: 'p1' }, projects, api: async () => ({ data: { data: [] } }) });
    screen.render();
    const loaded = await screen.settle();
    const props = teamHeader(loaded, name);
    assert.match(props.helpText, /^Quiénes integran el proyecto y qué puede hacer cada persona en cada versión\. Los Administradores del proyecto gestionan el equipo/);
    assert.doesNotMatch(text(loaded), /Integrantes del proyecto/);
  }
});

test('every «volver» of a PageHeader goes to the last level the top bar links to, except «← Proyectos», which has no level', () => {
  const { upperLevelsFor } = load(resolve(root, 'components/layout/navItems.tsx'));
  const ids = { projectId: 'p1', versionId: 'v1', scenarioId: 's1' };
  const scenario = '/projects/p1/versions/v1/scenarios/s1';
  for (const [name, path, props, params] of [
    ['VersionScenariosPage', '/projects/p1/versions/v1/scenarios', { mode: 'configuration' }, ids],
    ['VersionScenariosPage', '/projects/p1/versions/v1/simulations', { mode: 'simulation' }, ids],
    ['ScenarioConfigurationPage', `${scenario}/configuration`, {}, ids],
    ['EconomicsPage', `${scenario}/history`, {}, ids],
    ['ComparisonResultPage', '/projects/p1/comparisons/c1', {}, { projectId: 'p1', comparisonId: 'c1' }],
    ['OrganizationTeamPage', '/organizations/o1', {}, { organizationId: 'o1' }],
  ]) {
    const { back } = header(mount(page(name), props, { params }).render());
    assert.equal(back?.to, upperLevelsFor(path).at(-1).to, `${name} ${path}`);
    assert.match(back.label, /^← /, name);
  }
  // Versionado and the project's team: from md the bar starts with the switcher, so there is no «Proyectos» level.
  for (const [name, path] of [['VersionsPage', '/projects/p1/versions'], ['ProjectTeamPage', '/projects/p1/team']]) {
    const { back } = header(mount(page(name), {}, { params: ids }).render());
    assert.deepEqual(back, { to: '/projects', label: '← Proyectos' }, name);
    assert.deepEqual(upperLevelsFor(path), [], name);
  }
});

test('the «volver» of an organization’s team names the module it goes to', () => {
  const tree = mount(page('OrganizationTeamPage'), {}, { params: { organizationId: 'o1' } }).render();
  assert.deepEqual(header(tree).back, { to: '/organizations', label: '← Mis organizaciones' });
});

test('the loaded screens write the same «volver» as their loading states, and the comparisons list has none', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = (name) => readFile(resolve(root, `pages/${name}.tsx`), 'utf8');
  const configuration = await source('ScenarioConfigurationPage');
  assert.equal(configuration.split("back={{to:projectVersionsPath(projectId),label:'← Escenarios'}}").length - 1, 2);
  const comparison = await source('ComparisonResultPage');
  assert.equal(comparison.split("back={{ to: back, label: '← Comparar otros escenarios' }}").length - 1, 3);
  // The list of comparisons is a first-level screen, with nothing to go back to.
  assert.doesNotMatch(await source('ComparisonsPage'), /\bback=\{/);
  // Neither comparison screen has a step line: their titles sit where every module's does.
  for (const page of [await source('ComparisonsPage'), comparison]) assert.doesNotMatch(page, /eyebrow|Paso \d de \d/);
});

test('the «volver» of a version’s scenarios names the module list it goes to', () => {
  for (const [mode, to, label] of [
    ['configuration', '/projects/p1/scenario-configurations', '← Escenarios'],
    ['simulation', '/projects/p1/simulations', '← Simulaciones'],
  ]) {
    const tree = mount(page('VersionScenariosPage'), { mode }, { params: { projectId: 'p1', versionId: 'v1' } }).render();
    assert.deepEqual(header(tree).back, { to, label }, mode);
    const { moduleTitleFor } = load(resolve(root, 'components/layout/navItems.tsx'));
    assert.equal(`← ${moduleTitleFor(to)}`, label);
  }
});

test('the «volver» of a scenario’s evaluations goes to the scenarios of the version and says so', () => {
  const tree = mount(page('EconomicsPage'), {}, { params: { projectId: 'p1', versionId: 'v1', scenarioId: 's1' } }).render();
  assert.deepEqual(header(tree).back, { to: '/projects/p1/versions/v1/simulations', label: '← Escenarios de la versión' });
});

test('the links inside the scenario tables use the app focus ring', async () => {
  const { readFile } = await import('node:fs/promises');
  // The Simulaciones index has no table: its rows are the shared `ScenarioRow` and its actions `ActionLink`.
  assert.match(await readFile(resolve(root, 'components/scenarios/SimulationVersionBlock.tsx'), 'utf8'), /<ScenarioRow [\s\S]*<ActionLink /);
  for (const name of ['VersionScenariosPage', 'EconomicsPage']) {
    const source = await readFile(resolve(root, `pages/${name}.tsx`), 'utf8');
    const table = source.slice(source.indexOf('<table'), source.lastIndexOf('</table>'));
    const links = table.match(/<Link\s+className=(\{textLinkClasses\([^)]*\)\}|\{`[^`]*`\}|"[^"]*")/g) ?? [];
    // An `ActionLink` brings the ring with it.
    const actions = table.match(/<ActionLink\b/g) ?? [];
    assert.ok(links.length + actions.length > 0, `${name}: table links`);
    assert.equal(links.length, (table.match(/<Link\b/g) ?? []).length, `${name}: every table link has a class`);
    // `textLinkClasses` brings the ring too.
    for (const link of links) assert.match(link, /\$\{linkFocus\}|textLinkClasses\(/, `${name}: ${link}`);
  }
  assert.match(await readFile(resolve(root, 'components/ui/ActionLink.tsx'), 'utf8'), /<Link [^\n]*\$\{actionLinkClasses\}/);
  assert.match(await readFile(resolve(root, 'components/ui/linkClasses.ts'), 'utf8'), /actionLinkClasses =[\s\S]*?\$\{linkFocus\}[\s\S]*textLinkClasses[\s\S]*\$\{linkFocus\}/);
});
