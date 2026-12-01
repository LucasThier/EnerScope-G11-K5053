// The Simulaciones index: its rules and the markup of one version's card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const nodeRequire = createRequire(import.meta.url);
const { createElement } = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');
const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader((name) => {
  if (name === 'react-router-dom') return { Link: ({ to, children, ...rest }) => createElement('a', { href: to, ...rest }, children) };
  if (name.endsWith('/api/scenarios')) return { scenariosApi: {} };
  if (name.endsWith('/hooks/useActiveProject')) return { useActiveProject: () => ({ reload() {} }) };
  return undefined;
});
const rules = load(resolve(root, 'utils/simulationIndex.ts'));
const { SimulationVersionBlock } = load(resolve(root, 'components/scenarios/SimulationVersionBlock.tsx'));

const row = (scenarioId, over = {}) => ({
  projectId: 'p1', projectName: 'P', versionId: 'v1', versionName: 'Neuquina', scenarioId, scenarioName: `Escenario ${scenarioId}`,
  defaultScenario: false, status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: '2026-11-29T15:00:00', mode: 'PROBABILISTIC',
  rounds: 5, ready: true, readinessErrors: [], canSimulate: true, job: null, configured: true, draftPending: false, ...over,
});
const version = { id: 'v1', name: 'Neuquina', lastModified: '2026-11-28T12:00:00' };
const entry = (flags = {}) => ({ versionId: 'v1', canView: true, canEdit: true, canManage: true, canSimulate: true, ...flags });
const access = (flags) => ({ platformAdmin: false, projectRole: 'ADMIN', projectPermissions: ['VIEW_PROJECT', 'EDIT_PROJECT'], versions: [entry(flags)] });
const render = (scenarios, acc = access()) => renderToStaticMarkup(createElement(SimulationVersionBlock,
  { projectId: 'p1', version, access: acc, scenarios, onSimulate() {} }));
const buttons = (html) => [...html.matchAll(/<button\b([^>]*)>Simular<\/button>/g)].map((m) => m[1]);

test('a version’s rows are its own, the default one first', () => {
  const list = [row('a'), row('x', { versionId: 'v2' }), row('b', { defaultScenario: true }), row('c')];
  assert.deepEqual(rules.versionRows(list, 'v1').map((s) => s.scenarioId), ['b', 'a', 'c']);
  assert.deepEqual(list.map((s) => s.scenarioId), ['a', 'x', 'b', 'c'], 'the input is not reordered');
});

test('the search is by version name, ignoring case', () => {
  const versions = [{ name: 'Neuquina' }, { name: 'Austral' }];
  assert.deepEqual(rules.filterVersions(versions, ' aus ').map((v) => v.name), ['Austral']);
  assert.equal(rules.filterVersions(versions, '').length, 2);
});

test('the last simulation reads as its date and rounds, or says there is none', () => {
  assert.equal(rules.lastSimulationText(row('a')), '29/11/2026 · 5 rondas');
  assert.equal(rules.lastSimulationText(row('a', { rounds: 1 })), '29/11/2026 · 1 ronda');
  assert.equal(rules.lastSimulationText(row('a', { mode: 'DETERMINISTIC', rounds: 1 })), '29/11/2026 · determinista');
  assert.equal(rules.lastSimulationText(row('a', { latestEvaluatedAt: null, mode: null, rounds: null })), 'Sin simulaciones');
});

test('the card has its header with the count, the link to the version’s detail and the two destinations of a row', () => {
  const html = render([row('s1', { defaultScenario: true }), row('s2', { status: 'OUTDATED' })]);
  assert.match(html, /Actualizada 28\/11\/2026 · 2 escenarios/);
  assert.match(html, /href="\/projects\/p1\/versions\/v1\/simulations"[^>]*>Ver detalle de la versión/);
  assert.match(html, /href="\/projects\/p1\/versions\/v1\/scenarios\/s1\/history"/, 'the row opens the history');
  assert.match(html, /href="\/projects\/p1\/versions\/v1\/scenarios\/s1\/results"[^>]*>Ver resultados/);
  assert.equal(html.match(/>Por defecto</g).length, 1);
  assert.match(html, />Al día</);
  assert.match(html, />Desactualizado</);
  assert.match(html, /29\/11\/2026 · 5 rondas/);
  for (const attributes of buttons(html)) assert.doesNotMatch(attributes, / disabled=""/);
  // Neither action is inside the row's link.
  for (const [, content] of html.matchAll(/<a\b[^>]*>(.*?)<\/a>/g)) assert.doesNotMatch(content, /<(a|button)\b/);
});

test('«Simular» is disabled with the same reason as in the version’s list', () => {
  const cases = [
    [row('a', { ready: false, readinessErrors: ['Falta un ingreso.'] }), access(), /Configuración incompleta: Falta un ingreso\./],
    [row('a', { ready: false, configured: false }), access(), /Configurá el escenario antes de simularlo\./],
    [row('a', { ready: false, draftPending: true }), access(), /borrador pendiente/],
    [row('a', { status: 'SIMULATING' }), access(), /Ya hay una simulación en curso\./],
    [row('a'), access({ canSimulate: false }), /Necesitás permiso para simular esta versión\./],
  ];
  for (const [scenario, acc, reason] of cases) {
    const html = render([scenario], acc);
    assert.match(buttons(html)[0], / disabled=""/);
    assert.match(buttons(html)[0], /title="[^"]+"/);
    assert.match(html, reason);
  }
});

test('an incomplete configuration is its own chip beside the simulation’s status', () => {
  const html = render([row('a', { ready: false, readinessErrors: ['x'] })]);
  assert.match(html, />Al día</);
  assert.match(html, />Configuración incompleta</);
  assert.doesNotMatch(render([row('a')]), />Configuración incompleta</);
});

test('a version that cannot be viewed says so and lists nothing; one without scenarios says that', () => {
  const hidden = render([row('a')], access({ canView: false }));
  assert.match(hidden, /Sin acceso a esta versión/);
  assert.doesNotMatch(hidden, /Escenario a|Ver detalle/);
  assert.match(render([]), /Esta versión no tiene escenarios visibles\./);
});

test('long names wrap as in Escenarios, and under md the two actions go below the name', () => {
  const long = 'EscenarioSinEspacios'.repeat(5);
  const html = render([row('s1', { scenarioName: long, defaultScenario: true })]);
  assert.doesNotMatch(html, /truncate|text-ellipsis|line-clamp/);
  assert.ok(!html.includes(`title="${long}"`) && !html.includes('title="Neuquina"'), 'a name that wraps has no tooltip');
  assert.match(html, new RegExp(`<h2 [^>]*\\[overflow-wrap:anywhere\\][^>]*>Neuquina</h2>`));
  assert.match(html, new RegExp(`<span class="[^"]*\\[overflow-wrap:anywhere\\][^"]*">${long}</span>`));
  assert.match(html, /<a href="[^"]*\/history" class="[^"]*max-md:flex-col[^"]*max-md:basis-full/);
});

test('every link and button of the card is named after its scenario or its version', () => {
  const html = render([row('s1')]);
  const names = [...html.matchAll(/<(a|button)\b([^>]*)>(.*?)<\/\1>/g)]
    .map(([, , attributes, content]) => attributes.match(/aria-label="([^"]*)"/)?.[1] ?? content.replace(/<[^>]+>/g, ''));
  assert.equal(names.length, 4);
  assert.equal(names[0], 'Ver detalle de la versión Neuquina');
  assert.match(names[1], /^Escenario s1.*Última simulación: 29\/11\/2026/);
  assert.deepEqual(names.slice(2), ['Simular Escenario s1', 'Ver resultados de Escenario s1']);
});

test('the index adds no polling and reads the aggregated list once', () => {
  const page = readFileSync(resolve(root, 'pages/ScenariosPage.tsx'), 'utf8');
  assert.doesNotMatch(page, /setInterval|setTimeout/);
  assert.equal(page.match(/comparisonsApi\.scenarios\(/g).length, 1);
  assert.match(page, /label="Buscar versión"/);
});
