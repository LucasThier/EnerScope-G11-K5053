import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * The node form, paso 3a: compact fields with their full names, «Operación y mantenimiento» above the fields of the
 * type, the type under the title on edit, a fixed footer, the close button, the curve's error only after
 * an interaction and the selection of a new node. Focus, keys and sizes: valueChainEditor-browser.mjs and
 * canvasLayout-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');
const formSource = source('components/editor/NodeFormPanel.tsx');

const load = createLoader((name) => {
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  return undefined;
});
const { NodeFormPanel } = load(resolve(root, 'components/editor/NodeFormPanel.tsx'));
const { NodeDataPanel } = load(resolve(root, 'components/editor/NodeDataPanel.tsx'));
const { TextField } = load(resolve(root, 'components/ui/TextField.tsx'));
const { NODE_TYPE_SPECS, operationalFields, defaultBaseValues } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const { declineErrors, nodeFormErrors, visibleErrors } = load(resolve(root, 'components/editor/nodeFormRules.ts'));
const { findCreatedNode } = load(resolve(root, 'components/editor/nodePanel.ts'));

const noop = () => {};
const render = (mode, type, extra = {}) =>
  renderToStaticMarkup(React.createElement(NodeFormPanel, {
    mode, busy: false, initialType: type, onSubmit: noop, onClose: noop,
    ...(mode === 'edit' ? { initial: { type, base: { ...defaultBaseValues(), name: 'Nodo' }, typeFields: {} } } : {}),
    ...extra,
  }));
const labels = (markup) => [...markup.matchAll(/<label[^>]*>([^<]*)<\/label>/g)].map((m) => m[1]);
const BASE = ['Vida útil (meses)', 'Pérdidas (%)', 'Intervalo de mantenimiento (días)', 'Duración del mantenimiento (horas)', 'Puesta en marcha'];

test('every type keeps its full labels in order: basics, operation and maintenance, type fields, then the curve', () => {
  for (const spec of NODE_TYPE_SPECS) {
    for (const mode of ['create', 'edit']) {
      const typeLabels = operationalFields(spec).filter((f) => f.key !== 'declineCurve').map((f) => f.label);
      const curve = spec.type === 'WELL' ? ['Distribución de declinación', 'Declinación anual (puntos porcentuales)'] : [];
      assert.deepEqual(labels(render(mode, spec.type)),
        [...(mode === 'create' ? ['Tipo'] : []), 'Nombre', 'Estado', ...BASE, ...typeLabels, ...curve], `${spec.type} ${mode}`);
    }
  }
});

test('each block is a group named by its title', () => {
  const markup = render('create', 'WELL');
  const ids = [...markup.matchAll(/<div role="group" aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
  const titles = ids.map((id) => markup.slice(markup.indexOf(` id="${id}"`)).match(/>([^<]+)</)[1]);
  assert.deepEqual(titles, ['Operación y mantenimiento', 'Parámetros de Pozo', 'Curva de declinación']);
});

test('the form uses 40px controls, and the shared field keeps 48px for the screens that do not ask for compact', () => {
  const controls = [...render('create', 'WELL').matchAll(/<(?:input|select)\b[^>]*>/g)].map((m) => m[0]);
  assert.ok(controls.length > 10);
  for (const control of controls) assert.match(control, /class="h-control-compact /, control);
  const plain = renderToStaticMarkup(React.createElement(TextField, { label: 'Nombre', id: 'x', required: true }));
  assert.match(plain, /^<div class="flex flex-col gap-2 "><label for="x" class="text-sm font-medium text-ink-600">Nombre<\/label>/);
  assert.match(plain, /class="h-control px-3 /);
  assert.doesNotMatch(plain, /\*|aria-required/);
});

test('required fields show an asterisk outside the label, so their accessible name stays exact', () => {
  const markup = render('create', 'WELL');
  const marked = [...markup.matchAll(/>([^<]*)<\/label><span aria-hidden="true"[^>]*>\*<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(marked, ['Nombre', 'Vida útil (meses)', 'Capacidad máxima de recolección', 'Declinación anual (puntos porcentuales)']);
  assert.equal((markup.match(/aria-required="true"/g) ?? []).length, 4);
  assert.match(markup, />\* Obligatorio</);
  assert.equal((render('create', 'PIPELINE').match(/aria-required="true"/g) ?? []).length, 3);
});

test('long type labels take the whole row; short ones share it', () => {
  const wide = (type) => NODE_TYPE_SPECS.find((s) => s.type === type).fields.filter((f) => f.wide).map((f) => f.label);
  assert.deepEqual(wide('WELL'), ['Capacidad máxima de recolección', 'Caída de producción por mantenimiento (%)']);
  assert.deepEqual(wide('INTERNAL_CONSUMPTION'), ['Consumo de verano', 'Consumo de otoño', 'Consumo de invierno', 'Consumo de primavera']);
  assert.deepEqual(wide('GATHERING_NETWORK'), ['Capacidad máxima de transporte']);
  assert.match(render('create', 'WELL'), /<div class="col-span-2"><div[^>]*><div class="flex[^"]*"><label[^>]*>Capacidad máxima de recolección</);
  assert.doesNotMatch(render('create', 'WELL'), /<div class="col-span-2"><div[^>]*><label[^>]*>(Riqueza|Tiempo DTM|Vida útil|Pérdidas \(%\))/);
});

test('edit shows the type under the title instead of a disabled selector', () => {
  const edit = render('edit', 'WELL');
  assert.match(edit, />Editar nodo<\/h2><p class="text-xs text-ink-500">Pozo<\/p>/);
  assert.doesNotMatch(edit, /node-form-type|disabled=""[^>]*>\s*<option/);
  const create = render('create', 'WELL');
  assert.match(create, /id="node-form-type"/);
  assert.match(create, />Agregar nodo<\/h2><\/div>/);
});

test('the close button is a named icon button and the actions sit outside the scrolling fields', () => {
  const markup = render('create', 'WELL');
  const close = markup.match(/<button[^>]*aria-label="Cerrar"[^>]*>(.*?)<\/button>/);
  assert.ok(close);
  assert.match(close[0], /\bh-11 w-11\b/);
  assert.match(close[1], /^<svg/);
  assert.doesNotMatch(markup, /underline/);
  const scroller = markup.indexOf('overflow-y-auto');
  assert.equal(markup.split('overflow-y-auto').length, 2);
  assert.ok(markup.indexOf('Cerrar') < scroller);
  assert.match(markup, /se edita en Escenarios\.<\/p><\/div><div class="flex shrink-0[^"]*border-t/);
  assert.match(markup, /type="button"[^>]*>Cancelar<\/button><button type="submit"[^>]*>Crear nodo<\/button><\/div><\/div><\/form>$/);
  assert.match(render('edit', 'WELL'), /type="submit"[^>]*>Guardar nodo</);
});

test('the start-up date hint is only on edit, tied to its field', () => {
  assert.doesNotMatch(render('create', 'WELL'), /no borrar/);
  const edit = render('edit', 'WELL');
  const hint = edit.match(/<p id="([^"]+-hint)"[^>]*>Una fecha ya cargada se puede cambiar, pero no borrar desde acá\.<\/p>/);
  assert.ok(hint);
  assert.ok(edit.includes(`aria-describedby="${hint[1]}"`));
});

test('a new well opens without errors or summary, and the submit button can be pressed to see them', () => {
  const markup = render('create', 'WELL');
  assert.doesNotMatch(markup, /aria-invalid="true"|role="alert"|Revisá|Ingresá|Escribí/);
  assert.doesNotMatch(markup, /<button type="submit"[^>]*disabled=""/);
  assert.match(markup, />\* Obligatorio</);
  // Even a saved node that breaks a rule opens quiet.
  const stored = render('edit', 'WELL', { initial: { type: 'WELL', base: { ...defaultBaseValues(), name: '' }, typeFields: { gasRichness: 2 } } });
  assert.doesNotMatch(stored, /aria-invalid="true"|Revisá/);
});

test('the curve rules stay as they were, now naming the input to fix', () => {
  const errors = (type, a, b = '') => Object.keys(declineErrors({ type, a, b }));
  assert.deepEqual(['0', '100', '', '-1', '101', 'x'].map((a) => errors('CONSTANT', a).length === 0), [true, true, false, false, false, false]);
  assert.deepEqual([errors('UNIFORM', '1', '3'), errors('UNIFORM', '3', '3'), errors('UNIFORM', '1', '101'), errors('UNIFORM', '-1', '3'), errors('UNIFORM', '1', '')],
    [[], ['second'], ['second'], ['first'], ['second']]);
  assert.deepEqual([errors('NORMAL', '-5', '1'), errors('NORMAL', '2', '0'), errors('NORMAL', '2', ''), errors('NORMAL', '', '1')], [[], ['second'], ['second'], ['first']]);
  assert.equal(declineErrors({ type: 'CONSTANT', a: '', b: '' }).first, 'Ingresá un valor entre 0 y 100.');
  assert.equal(declineErrors({ type: 'NORMAL', a: '2', b: '0' }).second, 'La desviación estándar tiene que ser mayor que 0.');
  assert.equal(declineErrors({ type: 'UNIFORM', a: '3', b: '1' }).second, 'El máximo tiene que ser mayor que el mínimo y de hasta 100.');
});

test('the curve error waits for an interaction or an attempt to send', () => {
  const shown = (type, a, b, interaction) => Object.keys(visibleErrors(
    nodeFormErrors({ name: 'Pozo', typeFields: [], decline: { type, a, b }, operations: [] }),
    { touched: {}, attempted: false, ...interaction }));
  assert.deepEqual(shown('CONSTANT', '', '', {}), []);
  assert.deepEqual(shown('CONSTANT', '', '', { touched: { 'decline.first': true } }), ['decline.first']);
  assert.deepEqual(shown('CONSTANT', '', '', { attempted: true }), ['decline.first']);
  assert.deepEqual(shown('CONSTANT', '8', '', { attempted: true }), []);
  // Moving from a good minimum to the maximum does not complain yet.
  assert.deepEqual(shown('UNIFORM', '1', '', { touched: { 'decline.first': true } }), []);
  assert.deepEqual(shown('UNIFORM', '200', '', { touched: { 'decline.first': true } }), ['decline.first']);
  assert.deepEqual(shown('UNIFORM', '1', '', { touched: { 'decline.second': true } }), ['decline.second']);
});

test('the new node is found among the ones the reload added', () => {
  const node = (id, name, nodeType) => ({ id, name, type: { nodeType } });
  const nodes = [node('old', 'Pozo', 'WELL'), node('other', 'Otro', 'WELL'), node('new', 'Pozo', 'WELL')];
  const created = { knownIds: new Set(['old']), name: 'Pozo', nodeType: 'WELL' };
  assert.equal(findCreatedNode(nodes, created).id, 'new');
  assert.equal(findCreatedNode(nodes.slice(0, 1), created), null);
  assert.equal(findCreatedNode([node('n', 'Renombrado', 'WELL')], created).id, 'n');
  assert.equal(findCreatedNode([node('n', 'Pozo', 'PIPELINE')], created), null);
  assert.equal(findCreatedNode([node('a', 'x', 'WELL'), node('b', 'y', 'WELL')], created), null);
});

test('the page remembers the create request, selects its node and drops the request if it fails', () => {
  assert.match(editor, /pendingCreatedRef\.current = \{\s+knownIds: new Set\(diagramRef\.current\?\.nodes\.map\(\(n\) => n\.id\)\),\s+name: base\.name,\s+nodeType: spec\.type,/);
  assert.match(editor, /catch \(err\) \{\s+pendingCreatedRef\.current = null;\s+throw err;/);
  assert.match(editor, /const created = findCreatedNode\(diagram\.nodes, pending\);[\s\S]*?setSelectedNodeId\(created\.id\);/);
});

test('Enter sends through the form, Escape closes it without reaching the canvas, and a change of type keeps what was typed', () => {
  assert.match(formSource, /<form\s+ref=\{panelRef\}\s+noValidate\s+onSubmit=\{submit\}\s+onKeyDown=\{handleKeyDown\}/);
  assert.match(formSource, /if \(busy \|\| sending\.current \|\| !spec\) return;\s+if \(clientErrorCount > 0\) \{[\s\S]*?return;\s+\}\s+sending\.current = true;/);
  assert.match(formSource, /event\.key !== 'Escape'[\s\S]*?event\.preventDefault\(\);\s+event\.stopPropagation\(\);\s+if \(!busy\) onClose\(\);/);
  assert.doesNotMatch(formSource, /setTypeFields\(\{\}\)/);
});

test('the empty data panel points to «Agregar nodo» and the double click, only for who may edit', () => {
  const empty = (canEdit) => renderToStaticMarkup(React.createElement(NodeDataPanel, {
    node: null, detail: null, busy: false, canEdit, onUpdateBasics: noop, onEditData: noop, onStartConnect: noop, onRestore: noop, onDelete: noop,
  }));
  assert.match(empty(true), /«Agregar nodo» o con doble clic en el lienzo\./);
  assert.doesNotMatch(empty(false), /Agregar nodo|paleta/);
  assert.doesNotMatch(empty(true), /paleta/);
});
