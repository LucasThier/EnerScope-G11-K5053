import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * Behaviour and accessibility of the value chain editor (/editor): what asks
 * for confirmation and what the screen reader is promised. The canvas tools and
 * the top bar's project switcher are in canvasTools.test.mjs. Keyboard
 * behaviour that needs a real DOM is in valueChainKeyboard-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');

const load = createLoader();
const {
  DELETE_KEYS, KEYBOARD_STEP, KEYBOARD_STEP_SHIFT,
  deletionRequest, allowedDeletion, describeDeletion, nodeAriaLabel, flowAriaLabels,
} = load(resolve(root, 'components/editor/diagramInteraction.ts'));

const node = (id, name, state = 'RUNNING', nodeType = 'WELL') => ({ id, name, state, type: { nodeType } });
const diagram = {
  versionId: 'v',
  nodes: [node('a', 'Pozo Norte'), node('b', 'Planta', 'PROPOSED', 'TREATMENT_PLANT'), node('c', 'Aislado')],
  connections: [{ id: 'ab', fromNodeId: 'a', toNodeId: 'b' }],
};
const rfEdge = { id: 'ab', source: 'a', target: 'b' };

test('both Backspace and Delete are delete keys', () => {
  assert.deepEqual(DELETE_KEYS, ['Backspace', 'Delete']);
});

test('deleting a node does not also delete the connections React Flow attaches to it', () => {
  assert.deepEqual(deletionRequest([{ id: 'a' }], [rfEdge]), { nodeIds: ['a'], connectionIds: [] });
});

test('a connection selected on its own, or unrelated to the deleted nodes, is deleted', () => {
  assert.deepEqual(deletionRequest([], [rfEdge]), { nodeIds: [], connectionIds: ['ab'] });
  assert.deepEqual(deletionRequest([{ id: 'c' }], [rfEdge]), { nodeIds: ['c'], connectionIds: ['ab'] });
  assert.equal(deletionRequest([], []), null);
});

test('a deletion keeps only what the permissions allow', () => {
  const request = { nodeIds: ['a'], connectionIds: ['ab'] };
  assert.deepEqual(allowedDeletion(request, diagram, true, true), request);
  assert.deepEqual(allowedDeletion(request, diagram, true, false), { nodeIds: ['a'], connectionIds: [] });
  assert.deepEqual(allowedDeletion(request, diagram, false, true), { nodeIds: [], connectionIds: ['ab'] });
  assert.equal(allowedDeletion(request, diagram, false, false), null);
});

test('a deletion of something no longer in the diagram is dropped', () => {
  assert.equal(allowedDeletion({ nodeIds: ['ghost'], connectionIds: ['gone'] }, diagram, true, true), null);
  assert.equal(allowedDeletion({ nodeIds: ['a'], connectionIds: [] }, null, true, true), null);
  assert.equal(allowedDeletion(null, diagram, true, true), null);
});

test('the node confirmation names the node and mentions its connections only when it has them', () => {
  assert.deepEqual(describeDeletion({ nodeIds: ['a'], connectionIds: [] }, diagram), {
    title: 'Eliminar nodo',
    message: '¿Eliminar el nodo «Pozo Norte»? Sus conexiones también dejarán de verse en el diagrama.',
  });
  assert.equal(describeDeletion({ nodeIds: ['c'], connectionIds: [] }, diagram).message, '¿Eliminar el nodo «Aislado»?');
});

test('the connection confirmation names both ends', () => {
  assert.deepEqual(describeDeletion({ nodeIds: [], connectionIds: ['ab'] }, diagram), {
    title: 'Eliminar conexión',
    message: '¿Eliminar la conexión entre «Pozo Norte» y «Planta»?',
  });
});

test('a multiple selection states how much is deleted and which nodes', () => {
  const { title, message } = describeDeletion({ nodeIds: ['a', 'c'], connectionIds: ['x'] }, diagram);
  assert.equal(title, 'Eliminar selección');
  assert.match(message, /^¿Eliminar 2 nodos y 1 conexión\? Nodos: Pozo Norte, Aislado\./);
});

test('the dialog is closed without a description and puts Cancel before the destructive button', () => {
  const { DeleteElementsDialog } = load(resolve(root, 'components/editor/DeleteElementsDialog.tsx'));
  const render = (description) => renderToStaticMarkup(React.createElement(DeleteElementsDialog, {
    description, onConfirm: () => {}, onCancel: () => {},
  }));
  assert.equal(render(null), '');
  const markup = render({ title: 'Eliminar nodo', message: '¿Eliminar el nodo «X»?' });
  assert.match(markup, /role="dialog"/);
  assert.ok(markup.indexOf('>Cancelar<') > 0 && markup.indexOf('>Cancelar<') < markup.indexOf('>Eliminar</button>'));
  // Modal focuses the first control of its body and closes on Escape.
  const modal = source('components/ui/Modal.tsx');
  assert.match(modal, /focusablesIn\(body\)\[0\]/);
  assert.match(modal, /event\.key === 'Escape'/);
});

test('the canvas never deletes on its own and never uses a browser confirm', () => {
  const canvas = source('components/editor/DiagramCanvas.tsx');
  assert.match(canvas, /deleteKeyCode=\{DELETE_KEYS\}/);
  assert.match(canvas, /onBeforeDelete=[\s\S]*?return false;/);
  assert.doesNotMatch(canvas, /onNodesDelete|onEdgesDelete/);
  const page = source('pages/EditorPage.tsx');
  assert.doesNotMatch(page + canvas, /\bconfirm\(/);
  assert.match(page, /onDelete=\{\(id\) => setPendingDeletion\(/);
});

test('a node is announced with its name, type and state', () => {
  assert.equal(nodeAriaLabel(diagram.nodes[1]), 'Planta, Planta de tratamiento, Propuesto');
  assert.equal(nodeAriaLabel(node('z', '', 'PENDING')), '(sin nombre), Pozo, Pendiente');
  // Paso 2d: the card shows at most two lines of the name; the accessible name always carries all of it.
  const long = 'Planta de tratamiento y acondicionamiento de gas natural Añelo Norte';
  assert.equal(nodeAriaLabel(node('y', long, 'RUNNING')), `${long}, Pozo, En operación`);
  const canvas = source('components/editor/DiagramCanvas.tsx');
  assert.match(canvas, /ariaLabel: nodeAriaLabel\(node\),/);
});

test('the screen reader help describes both delete keys, the confirmation and the arrow step', () => {
  const labels = flowAriaLabels(true, true);
  const text = labels['node.a11yDescription.keyboardDisabled'];
  assert.equal(labels['node.a11yDescription.default'], text);
  for (const word of [/Enter/, /abrir los datos/, /flechas/, /Suprimir o Retroceso/, /confirmación/, /Escape/]) {
    assert.match(text, word);
  }
  assert.ok(text.includes(`${KEYBOARD_STEP} unidades`) && text.includes(`${KEYBOARD_STEP_SHIFT} con Mayús`));
  assert.match(labels['edge.a11yDescription.default'], /Suprimir o Retroceso.*confirmación/);
});

test('without permission the help does not offer to move or delete', () => {
  const readOnly = flowAriaLabels(false, false);
  for (const key of ['node.a11yDescription.keyboardDisabled', 'edge.a11yDescription.default']) {
    assert.doesNotMatch(readOnly[key], /Suprimir|Retroceso|flechas|elimin/);
  }
  assert.match(flowAriaLabels(false, true)['edge.a11yDescription.default'], /Suprimir/);
});

test('the node form focuses its first editable field when it opens', () => {
  const form = source('components/editor/NodeFormPanel.tsx');
  assert.match(form, /'input:not\(:disabled\), select:not\(:disabled\), textarea:not\(:disabled\)'\)\s*\?\.focus\(\)/);
  assert.match(form, /<form\s+ref=\{panelRef\}/);
});
