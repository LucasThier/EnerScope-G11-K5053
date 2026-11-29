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
 * The node form, paso 3b: errors by field and when they show, server errors inside the panel, the folding «Operación
 * y mantenimiento», the link to Escenarios and the protection of unsaved changes. Focus, typing that is not a number,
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

test('no other numeric field gets a range', () => {
  for (const key of ['maxCollectionCapacity', 'surface', 'dtmTime', 'length']) {
    for (const text of ['-5', '2', '100000', '1.5']) assert.equal(rules.typeFieldError(key, field(key, text)), null, `${key} ${text}`);
  }
  const operations = ['lifespanInMonths', 'wastePercentage', 'maintenanceIntervalInDays'].map((key) => field(key, '-500'));
  assert.deepEqual(rules.nodeFormErrors(values({ operations })), {});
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

test('a negative duration is an error of the folding section, which is what unfolds it', () => {
  const errors = rules.nodeFormErrors(values({ operations: [field('maintenanceDuration', '-1')] }));
  assert.deepEqual(Object.keys(errors), ['base.maintenanceDuration']);
  // Shown after leaving the field or trying to send; the form unfolds on any shown or blocking `base.` error.
  for (const interaction of [{ touched: { 'base.maintenanceDuration': true }, attempted: false }, { touched: {}, attempted: true }]) {
    assert.deepEqual(Object.keys(rules.visibleErrors(errors, interaction)), ['base.maintenanceDuration']);
  }
  assert.deepEqual(rules.visibleErrors(errors, { touched: {}, attempted: false }), {});
  assert.match(formSource, /const operationsError = Object\.keys\(shown\)\.some\(\(key\) => key\.startsWith\('base\.'\)\);/);
});

test('text that is not a number is an error everywhere, while empty is still accepted (it is sent as 0)', () => {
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

test('a blocked send shows the summary, unfolds the section and moves to the first invalid field', () => {
  assert.match(formSource, /setAttempted\(true\);\s+setServerError\(null\);\s+if \(Object\.keys\(errors\)\.some\(\(key\) => key\.startsWith\('base\.'\)\)\) setOperationsOpen\(true\);\s+setFocusRequest/);
  assert.match(formSource, /querySelector<HTMLElement>\('\[aria-invalid="true"\]'\);\s+field\?\.focus\(\);/);
  assert.match(formSource, /if \(operationsError && !operationsOpen\) setOperationsOpen\(true\);/);
  assert.match(formSource, /reviewSummary\(clientErrorCount\)/);
});

const defaults = defaultBaseValues();
const texts = (over = {}) => ({ lifespanInMonths: '', wastePercentage: '', maintenanceIntervalInDays: '30', maintenanceDuration: '', ...over });

test('the folded summary names every field with a value in full', () => {
  assert.equal(rules.operationsSummary(texts({ lifespanInMonths: '240' }), '', defaults),
    'Vida útil (meses): 240 · Intervalo de mantenimiento (días): 30');
  assert.equal(rules.operationsSummary(texts({ wastePercentage: '1.5', maintenanceDuration: '12', maintenanceIntervalInDays: '' }), '2027-03-01', defaults),
    'Pérdidas (%): 1.5 · Duración del mantenimiento (horas): 12 · Puesta en marcha: 01/03/2027');
  assert.equal(rules.operationsSummary(texts({ maintenanceIntervalInDays: '', lifespanInMonths: '0' }), '', defaults), 'Sin datos cargados');
});

test('the section counts as holding data only beyond empty and default values', () => {
  assert.equal(rules.operationsHaveData(texts(), '', defaults), false);
  assert.equal(rules.operationsHaveData(texts({ lifespanInMonths: '0', wastePercentage: '0', maintenanceDuration: '0', maintenanceIntervalInDays: '' }), '', defaults), false);
  assert.equal(rules.operationsHaveData(texts({ lifespanInMonths: '12' }), '', defaults), true);
  assert.equal(rules.operationsHaveData(texts({ maintenanceIntervalInDays: '0' }), '', defaults), true);
  assert.equal(rules.operationsHaveData(texts(), '2027-03-01', defaults), true);
});

const toggle = (markup) => markup.match(/<button type="button" aria-expanded="(true|false)" aria-controls="([^"]+)"/);

test('«Operación y mantenimiento» is folded on create and on an edit without data, and open with data', () => {
  for (const [markup, open] of [
    [render(), false],
    [editing({}), false],
    [editing({ lifespanInMonths: 240 }), true],
    [editing({ startupDate: '2027-03-01T00:00:00Z' }), true],
  ]) {
    const [, expanded, contentId] = toggle(markup);
    assert.equal(expanded, String(open));
    assert.ok(markup.includes(`<div id="${contentId}"${open ? '' : ' hidden=""'}>`));
    // The fields stay mounted either way, and the other sections have no toggle.
    assert.match(markup, />Vida útil \(meses\)<\/label>/);
    assert.equal(markup.split('aria-expanded=').length, 2);
  }
  assert.match(render(), />Intervalo de mantenimiento \(días\): 30<\/span>/);
  assert.doesNotMatch(editing({ lifespanInMonths: 240 }), /Intervalo de mantenimiento \(días\): 30</);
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
