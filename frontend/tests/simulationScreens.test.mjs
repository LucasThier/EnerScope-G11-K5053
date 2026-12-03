// The simulation screens of a scenario: round counts, the short seed, when a run is seen ending, and what the runs card
// and the evaluation's header say. Components are run with a minimal hook runtime (effects with dependencies, so the
// polling restarts as it does in React) and a stubbed API; shared components stay as elements named after them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
globalThis.document ??= { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' };

let current;
let world;
const slot = (init) => {
  const index = current.cursor++;
  if (!(index in current.slots)) current.slots[index] = init();
  return index;
};
const react = {
  useState: (initial) => {
    const own = current;
    const index = slot(() => (typeof initial === 'function' ? initial() : initial));
    return [own.slots[index], (next) => { own.slots[index] = typeof next === 'function' ? next(own.slots[index]) : next; }];
  },
  useRef: (initial) => current.slots[slot(() => ({ current: initial }))],
  useEffect: (effect, deps) => {
    const state = current.slots[slot(() => ({}))];
    if (!state.deps || !deps || deps.some((dep, i) => !Object.is(dep, state.deps[i]))) {
      state.deps = deps;
      current.pending.push(() => { state.cleanup?.(); state.cleanup = effect(); });
    }
  },
};
const element = (type, props) => ({ type, props });
const components = new Proxy({}, { get: (_, name) => name });
const api = (name) => new Proxy({}, { get: (_, method) => (...args) => world.api(`${name}.${String(method)}`, args) });
const reload = async () => {};
const hooks = {
  useActiveProject: () => ({ reload }),
  useGuardedProjectAccess: () => ({ access: world.access, failure: null, retry() {} }),
};
const load = createLoader((name) => {
  if (name === 'react') return react;
  if (name === 'react/jsx-runtime') return { jsx: element, jsxs: element, Fragment: 'Fragment' };
  if (name === 'react-router-dom') return { Link: 'Link', Navigate: 'Navigate', useParams: () => world.params };
  const last = name.split('/').pop();
  if (name.includes('/hooks/')) return { [last]: hooks[last] };
  if (name.endsWith('/api/errors')) return { getErrorMessage: (_, fallback) => fallback, getErrorStatus: () => null, translateBackendMessage: (message) => message };
  if (name.includes('/api/')) return { [`${last}Api`]: api(last) };
  if (name.endsWith('/versionAccessRules')) return { versionEconomics: () => ({ canViewResults: true }), findVersionAccess: () => null };
  if (name.endsWith('/focusClasses') || name.endsWith('/headingClasses') || name.endsWith('/tableClasses')) return undefined;
  if (name.includes('/components/') || name.startsWith('../ui/') || /^\.\/Job/.test(name)) return components;
  return undefined;
});
const module = (path) => load(resolve(root, path));
const { roundsLabel } = module('utils/rounds.ts');
const { shortSeed, jobsSettled } = module('utils/probabilisticResults.ts');
const { scenarioContextLine } = module('utils/scenarioRules.ts');
const comparison = module('utils/comparison.ts');

function mount(Component, props = {}) {
  const instance = { slots: [], cursor: 0, pending: [] };
  let shown = props;
  return {
    render(next) {
      shown = next ?? shown;
      current = instance;
      instance.cursor = 0;
      const tree = Component(shown);
      instance.pending.splice(0).forEach((effect) => effect());
      return tree;
    },
    /** After the effects' requests resolve. */
    async settle() {
      for (let i = 0; i < 5; i++) await new Promise((done) => setImmediate(done));
      return this.render();
    },
    unmount() { instance.slots.forEach((state) => state?.cleanup?.()); },
  };
}

function all(node, found = []) {
  if (Array.isArray(node)) node.forEach((child) => all(child, found));
  else if (node && typeof node === 'object' && node.props) {
    found.push(node);
    for (const value of [node.props.children, node.props.actions]) all(value, found);
  }
  return found;
}
const byType = (tree, type) => all(tree).filter((node) => node.type === type);
const text = (node) => {
  if (Array.isArray(node)) return node.map(text).join('');
  if (node && typeof node === 'object') return text(node.props?.children);
  return node === null || node === undefined || node === false ? '' : String(node);
};

const job = (extra = {}) => ({ id: 'j1', status: 'RUNNING', rounds: 5, completedRounds: 0, seed: '9223372036854775807',
  createdAt: '2030-01-01T12:00:00Z', startedAt: null, finishedAt: null, errorMessage: null, evaluationId: null, ...extra });

test('a number of rounds agrees with its noun', () => {
  assert.equal(roundsLabel(1), '1 ronda');
  assert.equal(roundsLabel(5), '5 rondas');
  assert.equal(roundsLabel(0), '0 rondas');
});

test('the comparison texts write one round in singular', () => {
  const cell = (availableRounds, totalRounds) => ({ value: { value: 5, status: 'AVAILABLE', availableRounds, totalRounds } });
  assert.equal(comparison.roundsNote(cell(5, 5)), 'Media de 5 rondas');
  const base = { latestEvaluatedAt: null, mode: 'PROBABILISTIC', rounds: 1, job: null };
  assert.equal(comparison.scenarioStatusView({ ...base, status: 'UP_TO_DATE' }).detail, '1 ronda');
  assert.equal(comparison.scenarioStatusView({ ...base, status: 'UP_TO_DATE', rounds: null }).detail, '? rondas');
  const running = { ...base, status: 'SIMULATING', job: { status: 'RUNNING', completedRounds: 0, rounds: 1 } };
  assert.equal(comparison.scenarioStatusView(running).detail, '0 de 1 ronda');
});

test('no screen writes a round count with a fixed plural', async () => {
  const { readFile } = await import('node:fs/promises');
  for (const file of ['components/economics/EconomicJobs.tsx', 'components/economics/ProbabilisticResults.tsx',
    'components/comparison/NpvRanking.tsx', 'components/comparison/IndicatorLeaders.tsx', 'utils/comparison.ts']) {
    assert.doesNotMatch(await readFile(resolve(root, file), 'utf8'), /(rounds|Rounds|denominator)\} rondas/, file);
  }
});

test('a long seed shows its last six digits and a short one is shown whole, without going through a number', () => {
  assert.equal(shortSeed('9223372036854775807'), '…775807');
  assert.equal(shortSeed('-9223372036854775808'), '…775808');
  assert.equal(shortSeed('123456'), '123456');
  assert.equal(shortSeed('1234567'), '…234567');
  assert.equal(shortSeed('42'), '42');
});

test('a run is seen ending only when it was pending before', () => {
  for (const before of ['QUEUED', 'RUNNING']) for (const after of ['COMPLETED', 'FAILED', 'INTERRUPTED']) {
    assert.equal(jobsSettled([job({ status: before })], [job({ status: after })]), true, `${before} → ${after}`);
  }
  assert.equal(jobsSettled([job({ status: 'QUEUED' })], [job()]), false);
  assert.equal(jobsSettled([], [job({ status: 'COMPLETED' })]), false, 'already ended on the first read');
  assert.equal(jobsSettled([job({ status: 'FAILED' })], [job({ status: 'FAILED' })]), false);
  assert.equal(jobsSettled([job()], [job({ id: 'j2', status: 'COMPLETED' })]), false, 'another run');
});

const { EconomicJobs } = module('components/economics/EconomicJobs.tsx');
const jobsProps = (extra = {}) => ({ projectId: 'p', versionId: 'v', scenarioId: 's', canEdit: true, refreshToken: 0, ...extra });

test('onJobSettled is called once, when the poll sees the run end, and the polling keeps its 2 s and stops', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = [job(), job({ completedRounds: 3 }), job({ status: 'COMPLETED', completedRounds: 5 })];
  let requests = 0, calls = 0;
  world = { api: async () => [answers[Math.min(requests++, 2)]] };
  // A new callback on every render, as the page passes it: it must not restart the polling.
  const props = () => jobsProps({ onJobSettled: () => { calls++; } });
  const screen = mount(EconomicJobs, props());
  screen.render();
  await screen.settle();
  screen.render(props());
  assert.deepEqual([requests, calls], [1, 0]);
  t.mock.timers.tick(1999);
  await screen.settle();
  assert.equal(requests, 1);
  t.mock.timers.tick(1);
  await screen.settle();
  assert.deepEqual([requests, calls], [2, 0]);
  t.mock.timers.tick(2000);
  await screen.settle();
  assert.deepEqual([requests, calls], [3, 1]);
  t.mock.timers.tick(60_000);
  await screen.settle();
  assert.deepEqual([requests, calls], [3, 1]);
  screen.unmount();
});

test('onJobSettled is also called when «Actualizar» of the page is what finds the run ended, and never for old runs', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let status = 'COMPLETED', calls = 0;
  world = { api: async () => [job({ status })] };
  const onJobSettled = () => { calls++; };
  const screen = mount(EconomicJobs, jobsProps({ onJobSettled }));
  screen.render();
  await screen.settle();
  assert.equal(calls, 0);
  status = 'RUNNING';
  screen.render(jobsProps({ onJobSettled, refreshToken: 1 }));
  await screen.settle();
  status = 'FAILED';
  screen.render(jobsProps({ onJobSettled, refreshToken: 2 }));
  await screen.settle();
  assert.equal(calls, 1);
  screen.unmount();
});

test('a pending run announces its rounds, with the bar and the seed outside the announcement', async () => {
  world = { api: async () => [job({ rounds: 1 })] };
  const screen = mount(EconomicJobs, jobsProps());
  screen.render();
  const tree = await screen.settle();
  const [announced] = all(tree).filter((node) => node.props.role === 'status');
  assert.equal(text(announced), '0 de 1 ronda');
  assert.equal(byType(tree, 'JobProgress').length, 1);
  assert.equal(byType(tree, 'JobSeed')[0].props.seed, '9223372036854775807');
  screen.unmount();
});

test('«Ocultar» and «Mostrar» carry aria-expanded and look like «Actualizar avance»; the summary agrees in number', async () => {
  world = { api: async () => [job({ status: 'COMPLETED', completedRounds: 5, evaluationId: 'e1' })] };
  const screen = mount(EconomicJobs, jobsProps());
  screen.render();
  let tree = await screen.settle();
  const button = (label) => byType(tree, 'Button').find((node) => text(node) === label);
  assert.equal(button('Ocultar').props['aria-expanded'], true);
  for (const prop of ['variant', 'size']) assert.equal(button('Ocultar').props[prop], button('Actualizar avance').props[prop], prop);
  const [link] = byType(tree, 'ActionLink');
  assert.equal(text(link), 'Ver resultados');
  assert.equal(link.props.to, '/projects/p/versions/v/scenarios/s/results/e1');
  assert.equal(all(tree).filter((node) => node.props.role === 'status').length, 0);
  button('Ocultar').props.onClick();
  tree = screen.render();
  assert.equal(button('Mostrar').props['aria-expanded'], false);
  assert.equal(byType(tree, 'ActionLink').length, 0);
  assert.ok(all(tree).some((node) => node.type === 'p' && text(node) === '1 ejecución · 0 en curso'));
  screen.unmount();
});

test('the progress bar is a named progressbar with its values and a visible track', () => {
  const real = createLoader()(resolve(root, 'components/economics/JobProgress.tsx'));
  const bar = real.JobProgress({ completed: 0, total: 1 });
  assert.equal(bar.props.role, 'progressbar');
  assert.deepEqual(['aria-label', 'aria-valuemin', 'aria-valuenow', 'aria-valuemax', 'aria-valuetext'].map((name) => bar.props[name]),
    ['Rondas terminadas', 0, 0, 1, '0 de 1 ronda']);
  for (const token of ['border', 'border-ink-300', 'bg-ink-100']) assert.ok(bar.props.className.split(' ').includes(token), token);
  assert.equal(bar.props.children.props.className, 'h-full bg-brand-800');
  assert.equal(bar.props.children.props.style.width, '0%');
  assert.equal(real.JobProgress({ completed: 2, total: 5 }).props.children.props.style.width, '40%');
});

test('«Copiar» puts the whole seed on the clipboard, confirms it briefly and says when it cannot', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { JobSeed } = module('components/economics/JobSeed.tsx');
  const written = [];
  let refuse = false;
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (value) => {
    if (refuse) throw new Error('denied');
    written.push(value);
  } } } });
  t.after(() => Object.defineProperty(globalThis, 'navigator', original));
  const screen = mount(JobSeed, { seed: '9223372036854775807', runLabel: 'hoy' });
  let tree = screen.render();
  const shown = all(tree).find((node) => node.props.title);
  assert.deepEqual([text(shown), shown.props.title], ['…775807', '9223372036854775807']);
  const status = () => text(all(tree).find((node) => node.props.role === 'status'));
  assert.equal(status(), '');
  const [copy] = byType(tree, 'Button');
  assert.equal(copy.props['aria-label'], 'Copiar semilla de la ejecución del hoy');
  copy.props.onClick();
  tree = await screen.settle();
  assert.deepEqual(written, ['9223372036854775807']);
  assert.equal(status(), 'Copiada');
  t.mock.timers.tick(2000);
  tree = screen.render();
  assert.equal(status(), '');
  refuse = true;
  byType(tree, 'Button')[0].props.onClick();
  tree = await screen.settle();
  assert.equal(status(), 'No se pudo copiar');
  screen.unmount();
});

test('the context line names the version, and the default scenario only when it is', () => {
  assert.equal(scenarioContextLine('Base', { defaultScenario: true }), 'Versión: Base · escenario por defecto');
  assert.equal(scenarioContextLine('Base', { defaultScenario: false }), 'Versión: Base');
  assert.equal(scenarioContextLine('', { defaultScenario: true }), undefined);
  assert.equal(scenarioContextLine('Base', null), undefined);
});

const { EconomicsPage } = module('pages/EconomicsPage.tsx');
const summary = { id: 's', versionId: 'v', name: 'Escenario alto', defaultScenario: true, status: 'SIMULATING' };

/** The page's inner component, which holds its state. */
function evaluationScreen(tab, answers, given = {}) {
  const calls = {};
  world = { params: { projectId: 'p', versionId: 'v', scenarioId: 's', tab }, access: null, ...given,
    api: (name) => { calls[name] = (calls[name] ?? 0) + 1; return (answers[name] ?? (() => new Promise(() => {})))(); } };
  const outer = EconomicsPage();
  return { screen: mount(outer.type, outer.props), calls };
}
const loaded = {
  'scenarios.get': async () => summary,
  'scenarios.evaluations': async () => [],
  'economics.scenarios': async () => [{ id: 'other', name: 'Otra' }, { id: 'v', name: 'Base' }],
};
const header = (tree) => byType(tree, 'PageHeader')[0].props;

test('the evaluation is titled with the scenario, with its version under it, on both tabs and without a state line', async () => {
  for (const tab of ['history', 'results']) {
    const { screen } = evaluationScreen(tab, loaded);
    assert.equal(header(screen.render()).title, 'Evaluación del escenario', 'until the name is known');
    const tree = await screen.settle();
    assert.equal(header(tree).title, 'Escenario alto', tab);
    assert.equal(header(tree).description, 'Versión: Base · escenario por defecto', tab);
    assert.equal(header(tree).children, undefined);
    assert.doesNotMatch(text(tree), /Estado:|Simulando/);
    screen.unmount();
  }
});

test('without the version’s name, still loading or failed, the evaluation only lacks that line', async () => {
  for (const versions of [() => new Promise(() => {}), () => Promise.reject(new Error('down'))]) {
    const { screen } = evaluationScreen('history', { ...loaded, 'economics.scenarios': versions });
    screen.render();
    const tree = await screen.settle();
    assert.equal(header(tree).title, 'Escenario alto');
    assert.equal(header(tree).description, undefined);
    assert.equal(byType(tree, 'Alert').length, 0);
    assert.equal(byType(tree, 'EconomicJobs').length, 1);
    screen.unmount();
  }
});

test('a run ending reads the scenario and its evaluations again, without restarting the runs’ polling', async () => {
  const { screen, calls } = evaluationScreen('history', loaded);
  screen.render();
  let tree = await screen.settle();
  const [jobs] = byType(tree, 'EconomicJobs');
  jobs.props.onJobSettled();
  screen.render();
  tree = await screen.settle();
  assert.equal(calls['scenarios.get'], 2);
  assert.equal(calls['scenarios.evaluations'], 2);
  assert.equal(calls['economics.scenarios'], 1);
  assert.equal(byType(tree, 'EconomicJobs')[0].props.refreshToken, jobs.props.refreshToken);
  assert.equal(byType(tree, 'LoadingState').length, 0, 'the table stays on screen meanwhile');
  screen.unmount();
});

// ---- 2026-11-29, tanda D: the restored notice and the choice of which simulation is compared
const NOTICE = 'La base cambió: revisá este escenario.';
const notices = (tree) => byType(tree, 'Alert').filter((alert) => text(alert) === NOTICE);

test('an outdated scenario gets its notice back, apart from any state line, on both tabs', async () => {
  for (const tab of ['history', 'results']) {
    const { screen } = evaluationScreen(tab, { ...loaded, 'scenarios.get': async () => ({ ...summary, status: 'OUTDATED' }) });
    screen.render();
    const tree = await screen.settle();
    assert.equal(notices(tree).length, 1, tab);
    assert.equal(notices(tree)[0].props.tone, 'warning');
    assert.equal(header(tree).children, undefined);
    assert.doesNotMatch(text(tree), /Estado:/);
    screen.unmount();
  }
});

test('no other status shows the notice, and a run ending takes it away', async () => {
  for (const status of ['UP_TO_DATE', 'NEVER_SIMULATED', 'SIMULATING']) {
    const { screen } = evaluationScreen('history', { ...loaded, 'scenarios.get': async () => ({ ...summary, status }) });
    screen.render();
    assert.equal(notices(await screen.settle()).length, 0, status);
    screen.unmount();
  }
  let status = 'OUTDATED';
  const { screen } = evaluationScreen('history', { ...loaded, 'scenarios.get': async () => ({ ...summary, status }) });
  screen.render();
  let tree = await screen.settle();
  assert.equal(notices(tree).length, 1);
  status = 'UP_TO_DATE';
  byType(tree, 'EconomicJobs')[0].props.onJobSettled();
  screen.render();
  tree = await screen.settle();
  assert.equal(notices(tree).length, 0);
  screen.unmount();
});

const evaluation = (id, createdAt, extra = {}) => ({ id, createdAt, upToDate: true,
  snapshot: { schemaVersion: 3, configuration: null, result: null, simulation: { rounds: 5, seed: '1', algorithm: 'a', calculationVersion: 1 } },
  ...extra });

test('the history reads «Simulación del 29/11, 5 rondas», with the time only for days that repeat', () => {
  const labels = comparison.simulationOptions([
    evaluation('a', '2026-11-29T15:30:00'), evaluation('b', '2026-11-29T09:05:00'),
    evaluation('c', '2026-11-20T10:00:00', { upToDate: false }),
    evaluation('d', '2026-10-01T10:00:00', { upToDate: undefined, snapshot: { schemaVersion: 2, configuration: null, result: null } }),
  ]);
  assert.deepEqual(labels.map((option) => option.label), [
    'Simulación del 29/11 15:30, 5 rondas', 'Simulación del 29/11 09:05, 5 rondas',
    'Simulación del 20/11, 5 rondas (anterior a un cambio)', 'Simulación del 01/10, determinista',
  ]);
  assert.deepEqual(labels.map((option) => option.outdated), [false, false, true, false]);
  assert.equal(comparison.LATEST_SIMULATION_LABEL, 'Última');
  assert.equal(comparison.STALE_EVALUATION_NOTICE, 'Simulación anterior a un cambio del escenario.');
  assert.equal(comparison.simulationKind('PROBABILISTIC', 1), '1 ronda');
  assert.deepEqual(comparison.scenarioCardLines({ versionName: 'V1', evaluatedAt: '2026-11-29T15:30:00', mode: 'PROBABILISTIC', rounds: 5 }),
    ['Versión: V1', 'Simulación del 29/11/2026', '5 rondas']);
});

test('the request names a simulation only for the scenarios where one was chosen', () => {
  assert.deepEqual(comparison.toRequest(['a', 'b'], { b: 'e9', z: 'e1' }),
    { items: [{ scenarioId: 'a' }, { scenarioId: 'b', evaluationId: 'e9' }] });
  assert.deepEqual(comparison.toRequest(['a']), { items: [{ scenarioId: 'a' }] });
});

test('a chosen simulation lets an outdated scenario be compared, while a run in progress is still waited for', () => {
  const picked = (id, status) => ({ scenarioId: id, status, ready: false, canSimulate: true });
  const two = [picked('a', 'UP_TO_DATE'), picked('b', 'OUTDATED')];
  assert.equal(comparison.selectionCheck(two).canCompare, false);
  const chosen = comparison.selectionCheck(two, { b: 'e1' });
  assert.deepEqual([chosen.canCompare, chosen.blocked.length], [true, 0]);
  const running = comparison.selectionCheck([two[0], picked('b', 'SIMULATING')], { b: 'e1' });
  assert.equal(running.reason, 'Esperá a que termine la simulación en curso.');
  assert.equal(comparison.selectionCheck([two[0], picked('b', 'NEVER_SIMULATED')], { b: 'e1' }).canCompare, false);
});

test('the stale items of a result are the ones its STALE_EVALUATION warnings name', () => {
  const ids = comparison.staleEvaluationIds({ warnings: [
    { code: 'STALE_EVALUATION', evaluationIds: ['b'] }, { code: 'DIFFERENT_ROUND_COUNT', evaluationIds: ['a', 'b'] },
    { code: 'STALE_EVALUATION', evaluationIds: ['c'] },
  ] });
  assert.deepEqual([...ids], ['b', 'c']);
});

test('the selector starts on «Última», reads the history and warns only for an outdated choice', async () => {
  const { SimulationChoice } = module('components/comparison/SimulationChoice.tsx');
  const chosen = [];
  let reads = 0;
  world = { api: async () => { reads++; return [evaluation('new', '2026-11-29T10:00:00'), evaluation('old', '2026-11-20T10:00:00', { upToDate: false })]; } };
  const props = (value, refreshKey = 'k') => ({ projectId: 'p', scenarioId: 's', scenarioName: 'Base', refreshKey, value,
    onChange: (id) => chosen.push(id) });
  const screen = mount(SimulationChoice, props());
  screen.render();
  let tree = await screen.settle();
  const select = () => byType(tree, 'SelectField')[0];
  assert.equal(select().props.value, '');
  assert.deepEqual(all(select()).filter((node) => node.type === 'option').map(text),
    ['Última', 'Simulación del 29/11, 5 rondas', 'Simulación del 20/11, 5 rondas (anterior a un cambio)']);
  select().props.onChange({ target: { value: 'old' } });
  select().props.onChange({ target: { value: '' } });
  assert.deepEqual(chosen, ['old', undefined]);
  const warned = () => all(tree).filter((node) => node.props.role === 'status').map(text);
  assert.deepEqual(warned(), []);
  tree = screen.render(props('old'));
  assert.deepEqual(warned(), ['Simulación anterior a un cambio del escenario.']);
  tree = screen.render(props('new'));
  assert.deepEqual(warned(), []);
  assert.equal(reads, 1);
  screen.render(props('new', 'another'));
  await screen.settle();
  assert.equal(reads, 2, 'a new latest simulation or status reads the history again');
  screen.unmount();
});

test('the summary of rounds keeps how to read it in an «i» and highlights its headline figures', async () => {
  const { readFile } = await import('node:fs/promises');
  const results = await readFile(resolve(root, 'components/economics/ProbabilisticResults.tsx'), 'utf8');
  const note = 'P10 es bajo, P50 es la mediana y P90 es alto.';
  // The note lives only inside the popover, next to the heading of the headline cards.
  assert.equal(results.split(note).length, 2, 'the note is written once');
  assert.match(results, /<h2 id="probabilistic-highlights" className=\{blockHeading\}>Resultados principales<\/h2>\s*<InfoPopover title="[^"]+">\s*P10 es bajo/);
  assert.doesNotMatch(results, /<p className="[^"]*">P10 es bajo/);
  const visuals = await readFile(resolve(root, 'components/economics/SummaryVisuals.tsx'), 'utf8');
  const card = visuals.match(/export function SummaryCard[\s\S]*?\n\}/)[0];
  assert.match(card, /border-t-4 border-t-brand-800/);
  assert.match(card, /text-3xl font-bold tabular-nums text-brand-800/);
  assert.match(card, /<h3 /, 'the cards sit under the «Resultados principales» heading');
});
