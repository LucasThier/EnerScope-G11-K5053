import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const nodeRequire = createRequire(import.meta.url);
const { createElement } = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');

const stubs = {
  'react-router-dom': { Link: ({ to, children, ...rest }) => createElement('a', { href: to, ...rest }, children) },
};
const load = createLoader((name) => stubs[name]);
const root = fileURLToPath(new URL('../src/', import.meta.url));
const { readinessView } = load(resolve(root, 'utils/readiness.ts'));
const errors = load(resolve(root, 'api/errors.ts'));
const { ScenarioTile } = load(resolve(root, 'components/comparison/ScenarioTile.tsx'));
const { ScenarioStatusChip } = load(resolve(root, 'components/scenarios/ScenarioStatusChip.tsx'));
const { scenarioStatusView, simulateBlockedReason, configurationStatusView, scenarioPermissions } = load(resolve(root, 'utils/scenarioRules.ts'));

const INVALID_CONNECTION = 'The value chain graph has a connection the simulator cannot process';
const CARRIER = 'An LNG carrier has no seaport terminal or FLNG unit connected before it';
const UNPROCESSABLE = 'The simulator could not process the value chain graph; review its nodes and connections';
const NOT_CHECKED = 'The scenario could not be checked; review the server log';

const scenario = (over = {}) => ({
  projectId: 'p1', projectName: 'P', versionId: 'v1', versionName: 'Base', scenarioId: 's1', scenarioName: 'Escenario base',
  defaultScenario: true, status: 'NEVER_SIMULATED', latestEvaluationId: null, latestEvaluatedAt: null, mode: null,
  rounds: null, ready: false, readinessErrors: [INVALID_CONNECTION], canSimulate: true, job: null,
  configured: true, draftPending: false, ...over,
});
const tile = (over) => renderToStaticMarkup(createElement(ScenarioTile, {
  scenario: scenario(over), position: -1, disabled: false, starting: false, error: null, onToggle() {}, onSimulate() {},
}));

test('every new reason is shown in Spanish, both in the list and when the simulate call answers 400', () => {
  const expected = {
    [INVALID_CONNECTION]: 'El grafo tiene una conexión no válida: revisá las conexiones del diagrama.',
    [CARRIER]: 'Hay un buque metanero sin una terminal portuaria o una unidad FLNG conectada antes.',
    [UNPROCESSABLE]: 'El simulador no pudo procesar el grafo: revisá los nodos y las conexiones del diagrama.',
    [NOT_CHECKED]: 'No se pudo verificar este escenario. Avisá a quien administra el sistema.',
  };
  for (const [backend, spanish] of Object.entries(expected)) {
    assert.equal(errors.translateBackendMessage(backend), spanish);
    assert.equal(readinessView([backend]).reason, spanish);
  }
});

test('a diagram problem sends to the editor, an incomplete configuration to the scenario, and an unchecked one nowhere', () => {
  for (const reason of [INVALID_CONNECTION, CARRIER, UNPROCESSABLE, 'Simulation graph contains a cycle', 'Invalid or duplicate connection']) {
    assert.equal(readinessView([reason]).fix, 'diagram', reason);
  }
  assert.equal(readinessView(['Hay un borrador pendiente en Configuración del Escenario.']).fix, 'configuration');
  assert.deepEqual(readinessView([]), { reason: 'la configuración está incompleta.', fix: 'configuration' });
  assert.equal(readinessView([NOT_CHECKED]).fix, null);
});

test('the comparison tile of a broken graph shows the reason and links to the diagram, not to the configuration', () => {
  const html = tile();
  assert.match(html, /No se puede simular todavía: El grafo tiene una conexión no válida/);
  assert.match(html, /<a href="[^"]*v1[^"]*"[^>]*>Revisar el diagrama<\/a>/);
  assert.doesNotMatch(html, /Completar configuración|The value chain graph/);
  assert.match(html, /<button[^>]* disabled=""[^>]*>Simular ahora<\/button>/);
});

test('an outdated simulation on a broken graph shows the reason and a disabled simulate button', () => {
  const html = tile({ status: 'OUTDATED', latestEvaluationId: 'e1', latestEvaluatedAt: '2026-11-20T10:00:00Z', readinessErrors: [CARRIER] });
  assert.match(html, /buque metanero/);
  assert.match(html, /<button[^>]* disabled=""[^>]*>Volver a simular<\/button>/);
});

test('other tiles keep their behaviour: configuration link, no link when unchecked, the button when ready', () => {
  assert.match(tile({ readinessErrors: ['Hay un borrador pendiente en Configuración del Escenario.'] }), />Completar configuración<\/a>/);
  assert.doesNotMatch(tile({ readinessErrors: [NOT_CHECKED] }), /<a /);
  const ready = tile({ ready: true, readinessErrors: [] });
  assert.match(ready, /<button(?![^>]* disabled="")[^>]*>Simular ahora<\/button>/);
  const forbidden = tile({ ready: true, readinessErrors: [], canSimulate: false });
  assert.match(forbidden, /No tenés permiso para simular/);
  assert.match(forbidden, /<button[^>]* disabled=""[^>]*>Simular ahora<\/button>/);
});

test('a simulate call refused as incomplete lists in the card what blocks it, and only that', () => {
  const html = renderToStaticMarkup(createElement(ScenarioTile, {
    scenario: scenario({ ready: true, readinessErrors: [] }), position: -1, disabled: false, starting: false, error: null,
    missing: [{ section: 'rules', message: 'Falta un ingreso.', severity: 'ERROR' }, { section: 'rules', message: 'Solo aviso.', severity: 'WARNING' }],
    onToggle() {}, onSimulate() {},
  }));
  assert.match(html, /No se puede simular: la configuración está incompleta\./);
  assert.match(html, /Falta un ingreso\./);
  assert.doesNotMatch(html, /Solo aviso/);
});

test('the card puts the checkbox on the title row, titles with the scenario name as it is and keeps «Versión: …» under it', () => {
  const twin = (versionName) => tile({ versionName, scenarioName: 'Escenario base', ready: true, readinessErrors: [] });
  for (const version of ['demo', 'Cami']) {
    const html = twin(version);
    // One label holds the checkbox and then the name and the version line: same row, in that tab order.
    const row = html.match(/<label[^>]*>(.*?)<\/label>/)[1];
    assert.match(row, /^<span[^>]*><input id="[^"]+" type="checkbox"[^>]*aria-label="Comparar [^"]*Escenario base"[^>]*\/><\/span><span[^>]*><span[^>]*>Escenario base<\/span><span[^>]*>Versión: /);
    assert.ok(row.endsWith(`Versión: ${version}</span></span>`), version);
    // The title is the scenario's own name: no version in it and nothing added to tell two scenarios apart.
    assert.match(row, />Escenario base<\/span>/);
    assert.doesNotMatch(row, new RegExp(`>[^<]*Escenario base[^<]*${version}[^<]*</span><span`));
    assert.match(row, /h-11 w-11/, 'the checkbox keeps its 44px touch zone');
  }
  assert.notEqual(twin('demo'), twin('Cami'), 'two scenarios with the same name differ only in the version line');
});

test('the shared status chip is unaffected: no new status, and a broken scenario renders with the existing ones', () => {
  for (const status of ['OUTDATED', 'NEVER_SIMULATED']) {
    const view = scenarioStatusView(status);
    const html = renderToStaticMarkup(createElement(ScenarioStatusChip, { label: view.label, tone: view.tone }));
    assert.ok(html.includes(view.label));
  }
});

test('an out-of-range operating value names the node and the value in Spanish and sends to the diagram', () => {
  const backend = "Invalid parameter lossPerKm*length = 120 for node 'Gasoducto troncal' (must be between 0 and 100)";
  const spanish = 'El nodo «Gasoducto troncal» tiene la pérdida total del gasoducto (pérdidas por kilómetro × longitud, en %) = 120; '
    + 'tiene que estar entre 0 y 100. Corregilo en el diagrama de la versión.';
  assert.equal(errors.translateBackendMessage(backend), spanish);
  assert.deepEqual(readinessView([backend]), { reason: spanish, fix: 'diagram' });
  assert.equal(
    errors.translateBackendMessage("Invalid parameter maxFlowCapacity = -10 for node 'Gasoducto' (must be zero or greater)"),
    'El nodo «Gasoducto» tiene la capacidad máxima de flujo = -10; tiene que ser 0 o mayor. Corregilo en el diagrama de la versión.',
  );
});

test('a failed simulation with an invalid quantity is explained in Spanish, with or without the node name', () => {
  const id = '705d65b0-b3ae-4361-bfaf-1cae1cac9a67';
  assert.match(errors.translateBackendMessage(`Invalid simulator quantity for node ${id}`), new RegExp(`en el nodo ${id}\\. Suele deberse`));
  assert.match(
    errors.translateBackendMessage(`Invalid simulator quantity for node ${id} ('Planta de tratamiento': input went from 0.0 to -84853.07 in year 1)`),
    /en el nodo «Planta de tratamiento»\. Suele deberse a un nodo anterior con pérdidas mayores al 100%/,
  );
});

// ---- the configuration's readiness on the scenario list (2026-11-29)
const summary = (over = {}) => ({ id: 's', versionId: 'v1', name: 'A', defaultScenario: true, configured: true, draftPending: false,
  status: 'UP_TO_DATE', latestEvaluatedAt: '2026-11-01T00:00:00Z', createdAt: '2026-11-01T00:00:00Z', lastModified: '2026-11-01T00:00:00Z',
  ready: true, readinessErrors: [], readinessWarnings: [], ...over });
const missingIncome = { section: 'Ingresos', path: 'rules', message: 'Agregá al menos un ingreso: sin ingresos el escenario no puede simularse.', severity: 'ERROR' };
const simulator = scenarioPermissions({ platformAdmin: true, projectPermissions: ['EDIT_PROJECT', 'VIEW_PROJECT'], projectRole: 'ADMIN',
  versions: [{ versionId: 'v1', canView: true, canEdit: true, canManage: true, canSimulate: true }] }, 'v1');

test('simulateBlockedReason uses ready: a scenario that is not ready cannot be simulated, and says why', () => {
  assert.equal(simulator.canSimulate, true);
  assert.equal(simulateBlockedReason(simulator, summary()), null);
  assert.equal(simulateBlockedReason(simulator, summary({ ready: undefined })), null, 'an older response without ready is not blocked');
  assert.equal(simulateBlockedReason(simulator, summary({ ready: false, readinessErrors: [missingIncome] })),
    'Configuración incompleta: Agregá al menos un ingreso: sin ingresos el escenario no puede simularse.');
  assert.match(simulateBlockedReason(simulator, summary({ ready: false, readinessErrors: [missingIncome, { ...missingIncome, path: 'wacc' }] })), /\(y 1 más\)$/);
  assert.match(simulateBlockedReason(simulator, summary({ ready: false, draftPending: true })), /borrador pendiente/, 'the draft reason comes first');
  assert.equal(simulateBlockedReason(simulator, summary({ ready: true, readinessWarnings: [{ ...missingIncome, severity: 'WARNING' }] })), null,
    'warnings never block');
});

test('an «Al día» scenario that stopped meeting the rules is also «Configuración incompleta», a separate chip', () => {
  const view = configurationStatusView(summary({ ready: false, readinessErrors: [missingIncome] }));
  assert.equal(view.label, 'Configuración incompleta');
  assert.match(view.hint, /Falta completar 1 dato antes de simular\. Sus resultados anteriores se conservan\./);
  assert.notEqual(view.label, scenarioStatusView('UP_TO_DATE').label);
  assert.notEqual(view.label, scenarioStatusView('OUTDATED').label);
  assert.equal(configurationStatusView(summary()).label, 'Configuración completa');
  assert.equal(configurationStatusView({}), null);
});

test('a simulation refused with 400 SCENARIO_INCOMPLETE gives its missing items; anything else does not', async () => {
  const { AxiosError } = nodeRequire('axios');
  const refused = (status, data) => Object.assign(new AxiosError('x'), { response: { status, data: { success: false, message: 'x', data } } });
  assert.deepEqual(errors.getScenarioIncomplete(refused(400, { code: 'SCENARIO_INCOMPLETE', missing: [missingIncome, { nope: 1 }] })), [missingIncome]);
  assert.equal(errors.getScenarioIncomplete(refused(400, { code: 'OTHER', missing: [] })), null);
  assert.equal(errors.getScenarioIncomplete(refused(409, { code: 'SCENARIO_INCOMPLETE', missing: [] })), null);
  assert.equal(errors.getScenarioIncomplete(new Error('network')), null);
});

