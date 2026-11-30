// 2026-11-30, tanda F: the scenario's date with its label, the version tooltip only when the name is cut, a version
// without a parent (modal, tree and delete dialog) and Comparaciones keeping the chosen simulations. Components run
// with a minimal hook runtime and a stubbed API; shared components stay as elements named after them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
globalThis.document ??= { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible', getElementById: () => null };

let current;
let world;
const slot = (init) => {
  const index = current.cursor++;
  if (!(index in current.slots)) current.slots[index] = init();
  return index;
};
const changed = (a, b) => !a || !b || a.some((dep, i) => !Object.is(dep, b[i]));
const effect = (run, deps) => {
  const state = current.slots[slot(() => ({}))];
  if (changed(state.deps, deps)) {
    state.deps = deps;
    current.pending.push(() => { state.cleanup?.(); state.cleanup = run(); });
  }
};
const memo = (make, deps) => {
  const state = current.slots[slot(() => ({}))];
  if (changed(state.deps, deps)) Object.assign(state, { deps, value: make() });
  return state.value;
};
const react = {
  useState: (initial) => {
    const own = current;
    const index = slot(() => (typeof initial === 'function' ? initial() : initial));
    return [own.slots[index], (next) => { own.slots[index] = typeof next === 'function' ? next(own.slots[index]) : next; }];
  },
  useRef: (initial) => current.slots[slot(() => ({ current: initial }))],
  useId: () => current.slots[slot(() => `id-${Math.random()}`)],
  useEffect: effect,
  useLayoutEffect: effect,
  useMemo: memo,
  useCallback: (callback, deps) => memo(() => callback, deps),
};
const element = (type, props) => ({ type, props });
const components = new Proxy({}, { get: (_, name) => name });
const api = (name) => new Proxy({}, { get: (_, method) => (...args) => world.api(`${name}.${String(method)}`, args) });
const reload = async () => {};
const hooks = {
  useActiveProject: () => ({ reload }),
  useGuardedProjectAccess: () => ({ access: world.access, failure: null, retry() {} }),
  useVersions: () => world.versions,
};
const load = createLoader((name) => {
  if (name === 'react') return react;
  if (name === 'react/jsx-runtime') return { jsx: element, jsxs: element, Fragment: 'Fragment' };
  if (name === 'react-router-dom') return {
    Link: 'Link', useParams: () => world.params, useNavigate: () => () => {}, useSearchParams: () => [world.search],
  };
  const last = name.split('/').pop();
  if (name.includes('/hooks/') && hooks[last]) return { [last]: hooks[last] };
  if (name.endsWith('/api/errors')) {
    return { getErrorMessage: (_, fallback) => fallback, getErrorStatus: () => null, getScenarioIncomplete: () => null, translateBackendMessage: (m) => m };
  }
  if (name.includes('/api/')) return { [`${last}Api`]: api(last) };
  if (name.endsWith('/focusClasses') || name.endsWith('/headingClasses') || name.endsWith('/tableClasses')) return undefined;
  if (name.includes('/components/') || name.startsWith('../ui/') || /^\.\/(Scenario|Delete)/.test(name)) return components;
  return undefined;
});
const module = (path) => load(resolve(root, path));

function mount(Component, props = {}) {
  const instance = { slots: [], cursor: 0, pending: [] };
  let shown = props;
  return {
    render(next) {
      shown = next ?? shown;
      current = instance;
      instance.cursor = 0;
      const tree = Component(shown);
      instance.pending.splice(0).forEach((run) => run());
      return tree;
    },
    /** After the effects' requests resolve, with one more render for the effects that follow a state change. */
    async settle() {
      for (let round = 0; round < 3; round++) {
        for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done));
        this.render();
      }
      return this.render();
    },
  };
}
function all(node, found = []) {
  if (Array.isArray(node)) node.forEach((child) => all(child, found));
  else if (node && typeof node === 'object' && node.props) {
    found.push(node);
    for (const value of [node.props.children, node.props.actions, node.props.aside, node.props.choice]) all(value, found);
  }
  return found;
}
const byType = (tree, type) => all(tree).filter((node) => node.type === type || node.type?.name === type);
const text = (node) => {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node && typeof node === 'object') return text(node.props?.children);
  return node === null || node === undefined || node === false ? '' : String(node);
};

// ---- the scenario's date and the version's name

const version = { id: 'v1', name: 'Ampliación de la planta compresora con un nombre largo', lastModified: '2026-11-29T15:00:00Z' };
const { VersionHeader } = module('components/scenarios/VersionScenariosBlock.tsx');
const header = (props) => all(mount(VersionHeader, { version, titleId: 't', ...props }).render());
const headerLine = (nodes) => nodes.filter((node) => node.type === 'p').map(text);

test('the version name wraps in both indexes: never cut, no tooltip', () => {
  for (const props of [{}, { dated: false }]) {
    const nodes = header(props);
    const heading = nodes.find((node) => node.type === 'h2');
    assert.match(heading.props.className, /\[overflow-wrap:anywhere\]/);
    assert.doesNotMatch(heading.props.className, /truncate/);
    assert.deepEqual(nodes.filter((node) => node.props.title !== undefined), []);
  }
});

test('in the Escenarios index the header keeps only the count', () => {
  const line = (props) => headerLine(header({ dated: false, ...props }));
  assert.deepEqual(line({ count: 1 }), ['1 escenario']);
  assert.deepEqual(line({ count: 3 }), ['3 escenarios']);
  assert.deepEqual(line({}), [], 'no empty line while the list is not there');
});

test('the Simulaciones header keeps the version’s date, which no row there shows', () => {
  assert.deepEqual(headerLine(header({ count: 1 })), ['Actualizada 29/11/2026 · 1 escenario']);
});

test('each scenario row of the Escenarios index shows «Actualizado» and its date, in view', async () => {
  const blocks = module('components/scenarios/VersionScenariosBlock.tsx');
  world = { access: null, api: async () => [{ id: 's1', name: 'Escenario base', lastModified: '2026-11-29T15:00:00Z' }] };
  const props = { projectId: 'p', version, access: { platformAdmin: true, versions: [] } };
  const outer = blocks.VersionScenariosBlock(props);
  const visible = outer.props.children('title');
  const screen = mount(visible.type, visible.props);
  screen.render();
  const tree = await screen.settle();
  const [row] = byType(tree, 'ScenarioRow');
  const date = all(row.props.children).find((node) => node.type === 'span' && text(node).startsWith('Actualizado'));
  assert.equal(text(date), 'Actualizado 29/11/2026');
  // The link is named after its action and scenario; the date is still read, as its description.
  assert.equal(row.props.label, 'Ver configuración Escenario base');
  assert.equal(row.props.describedBy, date.props.id);
  assert.doesNotMatch(JSON.stringify(row.props.children), /sr-only/);
});

// ---- a version without a parent

const newVersion = module('utils/newVersion.ts');
const { NewVersionModal } = module('components/versions/NewVersionModal.tsx');
const roots = [
  { id: 'base', name: 'Base 2026', parentVersionId: null, createdAt: '2026-01-01T00:00:00Z' },
  { id: 'child', name: 'Rama', parentVersionId: 'base', createdAt: '2026-02-01T00:00:00Z' },
];

function modal(canCreateRoot) {
  const sent = [];
  world = { versions: { versions: roots, loading: false, createVersion: async (data) => { sent.push(data); return 'new'; } } };
  const screen = mount(NewVersionModal, { projectId: 'p', open: true, onClose() {}, onCreated() {}, canCreateRoot });
  screen.render();
  return { screen, sent, tree: screen.render() };
}
const select = (tree) => byType(tree, 'FilterSelect')[0].props;
const submit = async (screen, tree) => {
  byType(tree, 'TextField')[0].props.onChange({ target: { value: 'Nueva' } });
  tree = screen.render();
  await all(tree).find((node) => node.type === 'form').props.onSubmit({ preventDefault() {} });
};

test('the modal still suggests the parent, and a project administrator can choose «Sin versión padre»', async () => {
  let { screen, sent, tree } = modal(true);
  assert.equal(select(tree).value, 'base');
  assert.deepEqual(select(tree).options.map((o) => o.label), ['Base 2026', 'Rama', 'Sin versión padre (versión vacía)']);
  assert.doesNotMatch(text(tree), /Empieza sin nodos/);
  select(tree).onChange(newVersion.NO_PARENT);
  tree = screen.render();
  assert.equal(select(tree).value, newVersion.NO_PARENT);
  assert.match(text(tree), /Empieza sin nodos ni escenarios heredados\./);
  // The list arriving again does not undo the choice.
  world.versions = { ...world.versions, versions: [...roots] };
  screen.render();
  tree = screen.render();
  assert.equal(select(tree).value, newVersion.NO_PARENT);
  await submit(screen, tree);
  assert.deepEqual(sent, [{ name: 'Nueva', parentVersion: null }]);
});

test('who cannot create a root is not offered «Sin versión padre» and sends the parent', async () => {
  const { screen, sent, tree } = modal(false);
  assert.deepEqual(select(tree).options.map((o) => o.value), ['base', 'child']);
  await submit(screen, tree);
  assert.deepEqual(sent, [{ name: 'Nueva', parentVersion: 'base' }]);
});

test('closing the modal forgets «Sin versión padre»', () => {
  let { screen, tree } = modal(true);
  select(tree).onChange(newVersion.NO_PARENT);
  screen.render();
  const props = { projectId: 'p', onClose() {}, onCreated() {}, canCreateRoot: true };
  screen.render({ ...props, open: false });
  screen.render({ ...props, open: true });
  tree = screen.render();
  assert.equal(select(tree).value, 'base');
});

const versionTree = module('utils/versionTree.ts');

test('two roots are two branches of the tree, oldest first, and only the first is labelled «Base»', () => {
  const summary = (id, parentVersionId, createdAt) => ({ id, name: id, parentVersionId, createdAt, nodes: [] });
  const nodes = versionTree.buildVersionTree([
    summary('empty', null, '2026-11-30T00:00:00Z'), summary('base', null, '2026-01-01T00:00:00Z'),
    summary('child', 'base', '2026-02-01T00:00:00Z'), summary('grandchild', 'empty', '2026-12-01T00:00:00Z'),
  ]);
  assert.deepEqual(nodes.map((n) => [n.version.id, n.children.map((c) => c.version.id)]), [['base', ['child']], ['empty', ['grandchild']]]);
  const { VersionTree } = module('components/versions/VersionTree.tsx');
  const none = () => false;
  const list = VersionTree({ nodes, canEdit: true, canMergeInto: () => true, canImportInto: none, unresolvedConflicts: {},
    onDelete() {}, onImport() {}, onMerge() {}, onResolveConflicts() {} });
  /** The rows in reading order. The tree's own components are expanded; the shared ones stay as elements. */
  const own = new Set(['VersionChildren', 'VersionRow']);
  const rows = [];
  (function walk(node) {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (typeof node.type === 'function' && own.has(node.type.name)) {
      const drawn = node.type(node.props);
      if (node.type.name === 'VersionRow') rows.push({ name: node.props.node.version.name, line: drawn });
      return walk(drawn);
    }
    walk(node.props?.children);
  })(list);
  const badge = (line) => text(all(line).find((node) => node.type === 'span' && /rounded-full/.test(node.props.className ?? '')) ?? '');
  assert.deepEqual(rows.map((row) => [row.name, badge(row.line)]),
    [['base', 'Base'], ['child', ''], ['empty', 'Sin versión padre'], ['grandchild', '']]);
  // No root offers to merge; every branch does.
  assert.deepEqual(rows.map((row) => all(row.line).some((node) => /^Mergear /.test(node.props.label ?? ''))), [false, true, false, true]);
});

test('deleting a root says the project runs out of versions only when it does', () => {
  const note = versionTree.rootDeletionNote;
  assert.equal(note(0, 0), 'Es la versión base del proyecto, así que el proyecto queda sin versiones.');
  assert.equal(note(2, 0), 'Es la versión base del proyecto: se elimina junto con todas sus versiones derivadas.');
  assert.equal(note(0, 1), null);
  assert.match(note(2, 3), /^No tiene versión padre: .*Las demás versiones del proyecto no se tocan\.$/);
  const { DeleteVersionDialog } = module('components/versions/DeleteVersionDialog.tsx');
  const screen = mount(DeleteVersionDialog, { version: { id: 'empty', name: 'Vacía' }, descendants: [], isRoot: true, remainingCount: 2,
    onDelete() {}, onRefresh() {}, onClose() {} });
  assert.doesNotMatch(text(screen.render()), /sin versiones|versión base/);
});

// ---- Comparaciones keeps the chosen simulations

const comparison = module('utils/comparison.ts');
const scenario = (scenarioId, extra = {}) => ({ projectId: 'p', projectName: 'P', versionId: 'v', versionName: 'V', scenarioId,
  scenarioName: scenarioId.toUpperCase(), defaultScenario: false, status: 'UP_TO_DATE', latestEvaluationId: `${scenarioId}-new`,
  latestEvaluatedAt: '2026-11-29T10:00:00Z', mode: 'PROBABILISTIC', rounds: 5, ready: true, readinessErrors: [], canSimulate: true,
  job: null, configured: true, draftPending: false, ...extra });
const catalog = [scenario('a'), scenario('b'), scenario('c', { status: 'OUTDATED' })];
const refs = (...ids) => ids.map((scenarioId) => ({ projectId: 'p', scenarioId }));
const compared = (scenarioId, evaluationId, deleted = false) => ({ scenarioId, evaluationId, deleted });

test('«Modificar la selección» takes the scenarios that still exist and the simulation of each', () => {
  const query = new URLSearchParams(comparison.reselectQuery('p', [
    compared('a', 'a-old'), compared('b', 'b-new'), compared('gone', 'x', true), compared(null, 'legacy')]));
  assert.equal(query.get('escenarios'), 'p:a,p:b');
  assert.equal(query.get('simulaciones'), 'a:a-old,b:b-new');
  assert.deepEqual(comparison.simulationsFromQuery(query.get('simulaciones')), { a: 'a-old', b: 'b-new' });
  assert.deepEqual(comparison.simulationsFromQuery('a:1,broken,:2,b:'), { a: '1' });
  assert.deepEqual(comparison.simulationsFromQuery(null), {});
});

test('a simulation from the history stays chosen; the latest of an up-to-date scenario stays «Última»', () => {
  const arrived = { a: 'a-old', b: 'b-new', c: 'c-new' };
  // The outdated one was compared through its latest because it was chosen: without it, it could not be compared again.
  assert.deepEqual(comparison.restoredChoices(arrived, refs('a', 'b', 'c'), catalog), { a: 'a-old', c: 'c-new' });
});

test('the simulation of a scenario that is not selected is dropped', () => {
  assert.deepEqual(comparison.restoredChoices({ a: 'a-old', b: 'b-old' }, refs('b'), catalog), { b: 'b-old' });
  assert.deepEqual(comparison.restoredChoices({ zzz: 'e' }, refs('zzz'), catalog), {});
  assert.deepEqual(comparison.restoredChoices({ a: 'e' }, refs('a'), [scenario('a', { latestEvaluationId: null })]), {});
});

test('the picker reopens with the simulations chosen, and deselecting a scenario forgets its own', async () => {
  const requests = [];
  const query = comparison.reselectQuery('p', [compared('a', 'a-old'), compared('b', 'b-new'), compared('c', 'c-old')]);
  world = {
    params: { projectId: 'p' }, access: null, search: new URLSearchParams(query),
    api: async (name, args) => {
      if (name === 'comparisons.scenarios') return catalog;
      if (name === 'comparisons.preview') { requests.push(args[1]); return { scenarios: [] }; }
      return [];
    },
  };
  const { ComparisonsPage } = module('pages/ComparisonsPage.tsx');
  const outer = ComparisonsPage();
  const screen = mount(outer.type, outer.props);
  screen.render();
  let tree = await screen.settle();
  const panel = () => byType(tree, 'SelectionPanel')[0].props;
  assert.deepEqual(panel().selected.map((s) => s.scenarioId), ['a', 'b', 'c']);
  assert.deepEqual(panel().choices, { a: 'a-old', c: 'c-old' });
  const choices = () => Object.fromEntries(byType(tree, 'SimulationChoice').map((node) => [node.props.scenarioId, node.props.value]));
  assert.deepEqual(choices(), { a: 'a-old', b: undefined, c: 'c-old' });
  panel().onCompare();
  tree = await screen.settle();
  assert.deepEqual(requests.at(-1), { items: [{ scenarioId: 'a', evaluationId: 'a-old' }, { scenarioId: 'b' }, { scenarioId: 'c', evaluationId: 'c-old' }] });

  const tile = byType(tree, 'ScenarioTile').find((node) => node.props.scenario.scenarioId === 'a');
  tile.props.onToggle();
  tree = screen.render();
  assert.deepEqual(panel().choices, { c: 'c-old' });
  byType(tree, 'ScenarioTile').find((node) => node.props.scenario.scenarioId === 'a').props.onToggle();
  tree = screen.render();
  assert.deepEqual(panel().choices, { c: 'c-old' }, 'selecting it again starts from «Última»');
});

test('a chosen simulation that is not in the history any more goes back to «Última»', async () => {
  const { SimulationChoice } = module('components/comparison/SimulationChoice.tsx');
  const sent = [];
  world = { api: async () => [{ id: 'a-old', createdAt: '2026-11-20T10:00:00Z', upToDate: true, snapshot: { schemaVersion: 3, simulation: { rounds: 5 } } }] };
  const props = { projectId: 'p', scenarioId: 'a', scenarioName: 'A', refreshKey: 'k', value: 'deleted', onChange: (id) => sent.push(id) };
  const screen = mount(SimulationChoice, props);
  screen.render();
  assert.deepEqual(sent, [], 'nothing is dropped while the history loads');
  await screen.settle();
  assert.equal(sent[0], undefined);
  assert.ok(sent.length > 0);
  sent.length = 0;
  screen.render({ ...props, value: 'a-old' });
  await screen.settle();
  assert.deepEqual(sent, []);
});
