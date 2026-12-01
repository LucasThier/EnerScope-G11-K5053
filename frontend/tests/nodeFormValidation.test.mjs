import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { createLoader } from './loadModule.mjs';

/*
 * The node form, paso 3b: errors by field and when they show, required fields and ranges, server errors inside the
 * panel, «Operación y mantenimiento» in view, the link to Escenarios and the protection of unsaved changes. Focus, typing that is not a number,
 * the dialog and the browser's warning: valueChainEditor-browser.mjs.
 */
const require = createRequire(import.meta.url);
const { MemoryRouter } = require('react-router-dom');
const { AxiosError } = require('axios');
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');
const formSource = source('components/editor/NodeFormPanel.tsx');

const load = createLoader((name) => {
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  // The loader and this test have to share one copy of both libraries (router context, `instanceof AxiosError`).
  if (name === 'react-router-dom') return require('react-router-dom');
  if (name === 'axios') return require('axios');
  return undefined;
});
const rules = load(resolve(root, 'components/editor/nodeFormRules.ts'));
const { NodeFormPanel } = load(resolve(root, 'components/editor/NodeFormPanel.tsx'));
const { defaultBaseValues } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const errorsApi = load(resolve(root, 'api/errors.ts'));
const unsaved = load(resolve(root, 'components/editor/unsavedChanges.ts'));

const noop = () => {};
const render = (props) => renderToStaticMarkup(React.createElement(MemoryRouter, null,
  React.createElement(NodeFormPanel, { mode: 'create', busy: false, initialType: 'WELL', onSubmit: noop, onClose: noop, ...props })));
const editing = (base, typeFields = {}) =>
  render({ mode: 'edit', initial: { type: 'WELL', base: { ...defaultBaseValues(), name: 'Nodo', ...base }, typeFields } });
const values = (over = {}) => ({ name: 'Pozo', typeFields: [], decline: null, operations: [], ...over });
const field = (key, text, badInput) => ({ key, text, badInput });

test('the name is required, spaces included', () => {
  for (const name of ['', '   ']) assert.deepEqual(rules.nodeFormErrors(values({ name })), { name: 'Escribí un nombre.' });
  assert.deepEqual(rules.nodeFormErrors(values()), {});
});

test('gas richness accepts empty and 0 to 1, as the Well entity does', () => {
  for (const text of ['', '0', '0.85', '1']) assert.equal(rules.typeFieldError('gasRichness', field('gasRichness', text)), null, text);
  for (const text of ['2', '1.0001', '-0.1']) assert.equal(rules.typeFieldError('gasRichness', field('gasRichness', text)), 'Tiene que estar entre 0 y 1.', text);
  const entity = readFileSync(resolve(root, '../../backend/src/main/java/org/enerscope/node/model/extraction/Well.java'), 'utf8');
  assert.match(entity, /@DecimalMin\("0\.0"\)\s+@DecimalMax\("1\.0"\)\s+private float gasRichness;/);
});

test('a field without a rule gets no range, wastePercentage included', () => {
  for (const key of ['surface', 'dtmTime', 'connectedWells', 'portDepth', 'contaminantWaste', 'outputPriority']) {
    for (const text of ['-5', '2', '100000', '1.5']) assert.equal(rules.typeFieldError(key, field(key, text)), null, `${key} ${text}`);
  }
  const operations = ['wastePercentage', 'maintenanceIntervalInDays'].map((key) => field(key, '-500'));
  assert.deepEqual(rules.nodeFormErrors(values({ operations })), {});
  // Nor does the backend limit it: if it ever does, this form should follow.
  assert.doesNotMatch(backend('java/org/enerscope/node/model/BaseNode.java'), /@(Min|Max|DecimalMin|DecimalMax|PositiveOrZero)[^;]*wastePercentage;/);
  assert.doesNotMatch(backend('java/org/enerscope/simulator/SimulationParameters.java'), /wastePercentage|WastePercentage/);
});

const backend = (name) => readFileSync(resolve(root, '../../backend/src/main', name), 'utf8');

test('the name accepts up to 320 characters, as the BaseNode column does', () => {
  const tooLong = 'El nombre admite hasta 320 caracteres';
  assert.equal(rules.nameError('a'.repeat(320)), null);
  assert.equal(rules.nameError('a'.repeat(321)), tooLong);
  // The name is sent untrimmed, so its spaces count; the column counts an emoji as one character.
  assert.equal(rules.nameError(`${'a'.repeat(320)} `), tooLong);
  assert.equal(rules.nameError('🛢'.repeat(320)), null);
  assert.equal(rules.nameError('🛢'.repeat(321)), tooLong);
  assert.equal(rules.nameError(' '.repeat(321)), 'Escribí un nombre.');
  assert.deepEqual(rules.nodeFormErrors(values({ name: 'a'.repeat(321) })), { name: tooLong });
  assert.match(backend('java/org/enerscope/node/model/BaseNode.java'), /@Column\(nullable = false, length = 320\)\s+protected String name;/);
  assert.match(backend('resources/db/migration/V2__create_nodes.sql'), /CREATE TABLE\s+base_node \([^;]*?\sname\s+VARCHAR\(320\)/);
});

test('the maintenance duration cannot be negative, as NodeService requires', () => {
  const negative = 'La duración del mantenimiento no puede ser negativa';
  const errorOf = (text, badInput) => rules.operationFieldError('maintenanceDuration', field('maintenanceDuration', text, badInput));
  for (const text of ['-1', '-0.5']) assert.equal(errorOf(text), negative, text);
  for (const text of ['', '0', '-0', '1', '48']) assert.equal(errorOf(text), null, text);
  assert.equal(errorOf('', true), 'Ingresá un número válido.');
  const service = backend('java/org/enerscope/node/service/NodeService.java');
  assert.match(service, /if \(duration < 0\) \{\s+throw new IllegalArgumentException\("La duración del mantenimiento no puede ser negativa"\);/);
});

test('a negative duration is an error of its field', () => {
  const errors = rules.nodeFormErrors(values({ operations: [field('maintenanceDuration', '-1')] }));
  assert.deepEqual(Object.keys(errors), ['base.maintenanceDuration']);
  for (const interaction of [{ touched: { 'base.maintenanceDuration': true }, attempted: false }, { touched: {}, attempted: true }]) {
    assert.deepEqual(Object.keys(rules.visibleErrors(errors, interaction)), ['base.maintenanceDuration']);
  }
  assert.deepEqual(rules.visibleErrors(errors, { touched: {}, attempted: false }), {});
});

test('text that is not a number is an error everywhere, and an empty optional field is not one', () => {
  for (const value of [field('x', '', true), field('x', 'abc'), field('x', '1e999')]) assert.equal(rules.isNotANumber(value), true, value.text);
  for (const text of ['', '  ', '0', '-3.5', '1e3']) assert.equal(rules.isNotANumber(field('x', text)), false, text);
  const errors = rules.nodeFormErrors(values({
    typeFields: [field('surface', '', true), field('gasRichness', '', true)],
    decline: { type: 'UNIFORM', a: '', b: '', badFirst: true, badSecond: true },
    operations: [field('wastePercentage', '', true)],
  }));
  assert.deepEqual(Object.keys(errors), ['type.surface', 'type.gasRichness', 'decline.first', 'decline.second', 'base.wastePercentage']);
  assert.ok(Object.values(errors).every((message) => message === 'Ingresá un número válido.'));
  assert.match(formSource, /const bad = Boolean\(input\.validity\?\.badInput\);/);
});

test('an error shows only for a touched field or after trying to send, and server errors show at once', () => {
  const errors = rules.nodeFormErrors(values({ name: '', typeFields: [field('gasRichness', '2')] }));
  const show = (touched, attempted, server) => Object.keys(rules.visibleErrors(errors, { touched, attempted }, server)).sort();
  assert.deepEqual(show({}, false), []);
  assert.deepEqual(show({ 'type.gasRichness': true }, false), ['type.gasRichness']);
  assert.deepEqual(show({}, true), ['name', 'type.gasRichness']);
  assert.deepEqual(show({}, false, { 'base.wastePercentage': 'x' }), ['base.wastePercentage']);
  assert.deepEqual([rules.reviewSummary(1), rules.reviewSummary(3)], ['Revisá 1 campo', 'Revisá 3 campos']);
});

test('a blocked send shows the summary and moves to the first invalid field', () => {
  assert.match(formSource, /setAttempted\(true\);\s+setServerError\(null\);\s+setFocusRequest/);
  assert.match(formSource, /querySelector<HTMLElement>\('\[aria-invalid="true"\]'\);\s+field\?\.focus\(\);/);
  assert.match(formSource, /reviewSummary\(clientErrorCount\)/);
});

const specs = load(resolve(root, 'components/editor/nodeCatalog.ts')).NODE_TYPE_SPECS;
const REQUIRED = {
  WELL: ['maxCollectionCapacity'],
  GATHERING_NETWORK: ['maxTransportCapacity'],
  TREATMENT_PLANT: ['maxTreatmentCapacity'],
  PIPELINE: ['maxFlowCapacity'],
  PIPELINE_CONECTION: ['transferCapacity'],
  COMPRESSING_PLANT: ['maxCompressionCapacity'],
  GROUND_LIQUEFACTION_PLANT: ['maxProcessingCapacity', 'mtpaRatio', 'intermediateStorage'],
  FLNG_UNIT: ['maxProcessingCapacity', 'mtpaRatio', 'intermediateStorage', 'shipCapacity'],
  SEAPORT_TERMINAL: ['intermediateStorage', 'shipCapacity'],
  LNG_CAMER: ['shipCapacity'],
  INTERNAL_CONSUMPTION: ['consumptionSummer', 'consumptionAutumn', 'consumptionWinter', 'consumptionSpring'],
  INDUSTRIAL_CONSUMPTION: ['consumption'],
};
/** The type fields of a form where `typed` is what was written; the rest are empty. */
const fieldsOf = (type, typed = {}) => specs.find((s) => s.type === type).fields
  .filter((f) => !f.economic && f.key !== 'declineCurve')
  .map((f) => ({ key: f.key, required: f.required, text: typed[f.key] ?? '' }));
const typeErrors = (type, typed) => rules.nodeFormErrors(values({ typeFields: fieldsOf(type, typed) }));

test('each type requires its capacities, and nothing else of its parameters', () => {
  assert.deepEqual(specs.map((s) => s.type).sort(), Object.keys(REQUIRED).sort());
  for (const [type, keys] of Object.entries(REQUIRED)) {
    const errors = typeErrors(type);
    assert.deepEqual(Object.keys(errors), keys.map((key) => `type.${key}`), type);
    assert.ok(Object.values(errors).every((message) => message === 'Completá este campo.'), type);
    // An explicit 0 is a value, not a missing one.
    assert.deepEqual(typeErrors(type, Object.fromEntries(keys.map((key) => [key, '0']))), {}, type);
    for (const key of keys) {
      assert.equal(typeErrors(type, { [key]: '   ' })[`type.${key}`], 'Completá este campo.', `${type} ${key}`);
    }
  }
});

test('the useful life is required, whole and above 0 for every node', () => {
  const life = (text, badInput) => rules.operationFieldError('lifespanInMonths', field('lifespanInMonths', text, badInput));
  assert.equal(life(''), 'Completá este campo.');
  for (const text of ['0', '-0', '-12']) assert.equal(life(text), 'Tiene que ser mayor que 0: con 0 el nodo nunca opera.', text);
  for (const text of ['0.5', '12.5']) assert.equal(life(text), 'Ingresá un número entero de meses.', text);
  for (const text of ['1', '240']) assert.equal(life(text), null, text);
  assert.equal(life('', true), 'Ingresá un número válido.');
  assert.deepEqual(rules.OPERATION_NUMBER_FIELDS.filter((f) => f.required).map((f) => f.key), ['lifespanInMonths']);
});

test('the capacities and the rest of the simulator quantities cannot be negative', () => {
  const source = backend('java/org/enerscope/simulator/SimulationParameters.java');
  const keys = [...source.matchAll(/nonNegative\((?:n|node), "([A-Za-z]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 10);
  // The two percentages have their own message, which also rules out negatives.
  for (const key of new Set([...keys, 'shipCapacity'])) {
    const expected = ['processWaste', 'gasConsumption'].includes(key) ? 'Tiene que estar entre 0 y 100.' : 'Tiene que ser 0 o más.';
    assert.equal(rules.typeFieldError(key, field(key, '-0.1')), expected, key);
    assert.equal(rules.typeFieldError(key, field(key, '0')), null, key);
  }
});

test('gas consumption and process waste are percentages that add up to 100 at most', () => {
  for (const key of ['gasConsumption', 'processWaste']) {
    assert.equal(rules.typeFieldError(key, field(key, '100')), null);
    assert.equal(rules.typeFieldError(key, field(key, '100.5')), 'Tiene que estar entre 0 y 100.');
  }
  const plant = (processWaste, gasConsumption) =>
    typeErrors('COMPRESSING_PLANT', { maxCompressionCapacity: '10', processWaste, gasConsumption });
  assert.deepEqual(plant('60', '40'), {});
  assert.deepEqual(plant('60', '40.5'), { 'type.gasConsumption': 'Pérdidas del proceso más consumo de gas no puede superar 100.' });
  assert.deepEqual(plant('101', '1'), { 'type.processWaste': 'Tiene que estar entre 0 y 100.' });
  assert.deepEqual(plant('', '100'), {});
});

test('the loss of a whole pipe or network is 100 at most, multiplied in single precision as the simulator does', () => {
  const pipe = (length, lossPerKm) => typeErrors('PIPELINE', { maxFlowCapacity: '10', length, lossPerKm });
  assert.deepEqual(pipe('1000', '0.1'), {});
  assert.deepEqual(pipe('1000', '0.2'), { 'type.lossPerKm': 'Pérdidas por kilómetro × longitud no puede superar 100.' });
  assert.deepEqual(pipe('5000', ''), {});
  assert.deepEqual(pipe('-1', '500'), { 'type.length': 'Tiene que ser 0 o más.' });
  const network = (length, lossPerMeter) => typeErrors('GATHERING_NETWORK', { maxTransportCapacity: '10', length, lossPerMeter });
  assert.deepEqual(network('200', '0.5'), {});
  assert.deepEqual(network('201', '0.5'), { 'type.lossPerMeter': 'Pérdidas por metro × longitud no puede superar 100.' });
});

test('an empty field is never turned into a number before it is validated', () => {
  assert.deepEqual(rules.filledNumbers({ maxFlowCapacity: '12.5', length: '', lossPerKm: '  ', transferCapacity: '0' }),
    { maxFlowCapacity: 12.5, transferCapacity: 0 });
  assert.deepEqual(['', ' ', '0', '3'].map(rules.optionalNumber), [0, 0, 0, 3]);
  assert.match(formSource, /lifespanInMonths: Number\(numericBase\.lifespanInMonths\),/);
  assert.match(formSource, /\}, filledNumbers\(typeFields\)\);/);
});

test('the form marks the required fields, says what an empty optional one saves and starts without a useful life of 0', () => {
  const markup = render({ initialType: 'FLNG_UNIT' });
  const marked = [...markup.matchAll(/>([^<]*)<\/label><span aria-hidden="true"[^>]*>\*<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(marked, ['Nombre', 'Vida útil (meses)', 'Capacidad de procesamiento', 'Relación MTPA', 'Almacenamiento intermedio', 'Capacidad del buque']);
  assert.match(markup, /Capacidades y almacenamiento van en unidades del simulador\. Un campo opcional vacío se guarda como 0\./);
  const lifespan = markup.match(/>Vida útil \(meses\)<\/label>.*?<input[^>]*>/)[0].match(/<input[^>]*>/)[0];
  assert.match(lifespan, /aria-required="true"/);
  assert.match(lifespan, /value=""/);
});

test('«Operación y mantenimiento» is in view, above the parameters of the type', () => {
  for (const markup of [render(), editing({}), editing({ lifespanInMonths: 240 })]) {
    assert.doesNotMatch(markup, /aria-expanded|hidden=""/);
    assert.ok(markup.indexOf('>Operación y mantenimiento</h3>') > 0);
    assert.ok(markup.indexOf('>Operación y mantenimiento</h3>') < markup.indexOf('>Parámetros de Pozo</h3>'));
  }
});

test('a value the node does not have leaves its input empty instead of reading «null»', () => {
  const markup = render({ mode: 'edit', initial: { type: 'GROUND_LIQUEFACTION_PLANT',
    base: { ...defaultBaseValues(), name: 'Planta' }, typeFields: { maxProcessingCapacity: null, mtpaRatio: 3 } } });
  assert.doesNotMatch(markup, /value="null"/);
  assert.match(markup, /value="3"/);
});

test('the note links to the Escenarios screen of the active project', () => {
  const markup = render({ scenariosPath: '/projects/p1/scenario-configurations' });
  assert.match(markup, /se edita en <a [^>]*href="\/projects\/p1\/scenario-configurations"[^>]*>Escenarios<\/a>/);
  assert.match(editor, /`\/projects\/\$\{encodeURIComponent\(projectId\)\}\/scenario-configurations`/);
  assert.equal((editor.match(/scenariosPath=\{scenariosPath\}/g) ?? []).length, 2);
});

const failure = (status, message, data) => {
  const error = new AxiosError(`Request failed with status code ${status}`);
  error.response = { status, data: { success: false, message, data } };
  return error;
};
const describe = (error) => errorsApi.describeNodeSaveError(error, 'No se pudo crear el nodo', ['gasRichness', 'dtmTime']);
const FRIENDLY = 'El servidor no pudo guardar el nodo. Revisá los valores e intentá de nuevo.';

test('any server error gets the plain message', () => {
  for (const status of [500, 502, 503]) assert.deepEqual(describe(failure(status, 'Internal error')), { message: FRIENDLY, fieldErrors: {} });
});

test('400, 403 and 409 say why in the footer, and a request without answer uses the fallback', () => {
  assert.equal(describe(failure(400, 'La duración del mantenimiento no puede ser negativa')).message, 'La duración del mantenimiento no puede ser negativa');
  assert.equal(describe(failure(403, 'You are not allowed to edit this version')).message, 'No tenés permiso para editar esta versión.');
  assert.match(describe(failure(409, 'El escenario cambió desde otra pantalla')).message, /cambió desde otra pantalla/);
  assert.deepEqual(describe(new AxiosError('Network Error')), { message: 'No se pudo crear el nodo', fieldErrors: {} });
});

test('errors by field go to their fields, and the rest stay in the footer', () => {
  const placed = describe(failure(400, 'Validation error', { gasRichness: 'Fuera de rango', DTMTime: 'Falta', 'declineCurve.val_b': 'Mal', maintenanceDuration: 'No' }));
  assert.deepEqual(placed.fieldErrors, { 'type.gasRichness': 'Fuera de rango', 'type.dtmTime': 'Falta', 'decline.second': 'Mal', 'base.maintenanceDuration': 'No' });
  assert.equal(placed.message, 'El servidor rechazó el nodo. Revisá los campos marcados.');
  const unknown = describe(failure(400, 'Validation error', { investmentCost: 'Falta' }));
  assert.deepEqual(unknown.fieldErrors, {});
  assert.match(unknown.message, /\(investmentCost: Falta\)$/);
});

test('a failed save is told only in the panel, which stays open', () => {
  const hook = source('hooks/useDiagram.ts');
  for (const name of ['addNode', 'editNodeData']) {
    const body = hook.slice(hook.indexOf(`const ${name} = useCallback(`), hook.indexOf('[versionId, reload],', hook.indexOf(`const ${name} = useCallback(`)));
    assert.doesNotMatch(body, /setError\(getErrorMessage|catch/, name);
    assert.match(body, /finally \{\s+setBusy\(false\);/, name);
  }
  assert.match(formSource, /<p role="alert"[^>]*>\s+\{serverError\}/);
  assert.match(formSource, /catch \(error\) \{[\s\S]*?setServerError\(failure\.message\);[\s\S]*?return;\s+\} finally \{\s+sending\.current = false;/);
  // Closed while saving: the message is not lost.
  assert.match(formSource, /if \(!mounted\.current\) \{\s+onDetachedError\?\.\(failure\.message\);/);
  assert.equal((editor.match(/onDetachedError=\{reportError\}/g) ?? []).length, 2);
});

test('navigation is blocked only with unsaved changes and a different place, the query included', () => {
  const at = (pathname, search = '') => ({ pathname, search });
  assert.equal(unsaved.shouldBlockNavigation(false, at('/editor'), at('/projects')), false);
  assert.equal(unsaved.shouldBlockNavigation(true, at('/editor'), at('/projects')), true);
  assert.equal(unsaved.shouldBlockNavigation(true, at('/editor', '?versionId=v2'), at('/editor')), true);
  assert.equal(unsaved.shouldBlockNavigation(true, at('/editor'), at('/editor')), false);
});

test('reloading or closing the tab asks only with unsaved changes', () => {
  for (const dirty of [false, true]) {
    let prevented = false;
    const event = { returnValue: undefined, preventDefault: () => { prevented = true; } };
    unsaved.warnBeforeUnload(dirty, event);
    assert.equal(prevented, dirty);
    assert.equal(event.returnValue, dirty ? '' : undefined);
  }
});

test('a change of project goes through the guard of the screen, while it is registered', () => {
  const registry = unsaved.createLeaveGuardRegistry();
  const done = [];
  registry.run(() => done.push('free'));
  const held = [];
  const unregisterFirst = registry.register(() => assert.fail('replaced'));
  const unregister = registry.register((action) => held.push(action));
  unregisterFirst();
  registry.run(() => done.push('held'));
  assert.deepEqual(done, ['free']);
  held[0]();
  unregister();
  registry.run(() => done.push('after'));
  assert.deepEqual(done, ['free', 'held', 'after']);
});

test('the editor wires the router, the project change and the tab to the same question', () => {
  assert.match(editor, /useBlocker\(\(\{ currentLocation, nextLocation \}\) =>\s+shouldBlockNavigation\(panelDirtyRef\.current, currentLocation, nextLocation\)\);/);
  assert.match(editor, /useEffect\(\(\) => registerLeaveGuard\(guardPanel\), \[registerLeaveGuard, guardPanel\]\);/);
  assert.match(editor, /warnBeforeUnload\(panelDirtyRef\.current, event\)/);
  assert.match(editor, /if \(blocker\.state === 'blocked'\) blocker\.proceed\(\);\s+else action\?\.\(\);/);
  assert.match(editor, /if \(blocker\.state === 'blocked'\) blocker\.reset\(\);/);
  // A reload of the project list does not unmount what is being typed.
  assert.match(editor, /if \(isLoading && !activeProject\) return/);
  const provider = source('hooks/ActiveProjectProvider.tsx');
  assert.match(provider, /if \(projectId === activeProjectId\) select\(\);\s+else leaveGuards\.run\(select\);/);
  assert.match(provider, /registerLeaveGuard: leaveGuards\.register,/);
});

const { NodeDataPanel } = load(resolve(root, 'components/editor/NodeDataPanel.tsx'));
const dataPanel = (name, canEdit = true) => renderToStaticMarkup(React.createElement(NodeDataPanel, {
  node: { id: 'n', identity: 'i', name, state: 'RUNNING', type: { nodeType: 'WELL', vertical: 'EXTRACTION', role: 'SOURCE' }, graphData: null },
  detail: null, busy: false, canEdit,
  onUpdateBasics: noop, onEditData: noop, onStartConnect: noop, onRestore: noop, onDelete: noop,
}));
const nameInput = (markup) => markup.match(/<input[^>]*>/)[0];

test('the data panel refuses a name with the node form rule and message, tied to its input', () => {
  for (const [name, message] of [['a'.repeat(321), rules.NAME_TOO_LONG], ['', rules.NAME_REQUIRED], ['   ', rules.NAME_REQUIRED]]) {
    const markup = dataPanel(name);
    const input = nameInput(markup);
    assert.match(input, /aria-invalid="true"/, message);
    const errorId = input.match(/aria-describedby="([^"]+)"/)[1];
    assert.ok(markup.includes(`<p id="${errorId}"`), message);
    assert.ok(markup.includes(`<span>${message}</span>`), message);
    // Typing is not cut short, as in the form.
    assert.doesNotMatch(input, /maxlength/i);
  }
});

test('the data panel accepts a name of 320 characters, counted as the column counts them', () => {
  for (const name of ['a'.repeat(320), '🛢'.repeat(320), 'Pozo Norte']) {
    const markup = dataPanel(name);
    assert.doesNotMatch(nameInput(markup), /aria-invalid=|aria-describedby=/);
    assert.ok(!markup.includes(rules.NAME_TOO_LONG) && !markup.includes(rules.NAME_REQUIRED));
  }
});

test('without permission to edit the data panel complains about no name', () => {
  assert.doesNotMatch(nameInput(dataPanel('a'.repeat(321), false)), /aria-invalid=/);
});

test('the data panel cannot save a refused name and repeats neither the limit nor its text', () => {
  const panelSource = source('components/editor/NodeDataPanel.tsx');
  assert.match(panelSource, /const invalidName = canEdit \? nameError\(name\) : null;/);
  assert.match(panelSource, /disabled=\{!dirty \|\| invalidName !== null\}/);
  assert.doesNotMatch(panelSource, /320|El nombre admite/);
});
