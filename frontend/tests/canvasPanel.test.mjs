import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * The value-chain editor, paso 2c (updated in paso 2e, without the palette): the node panel docked to the right of the
 * canvas (in the diagram and on the map), the «?» help instead of the help card,
 * the foldable minimap, zoom controls without the lock, and the question before
 * unsaved panel edits are lost. Real window sizes, overlaps and focus:
 * canvasLayout-browser.mjs and valueChainEditor-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');
const canvasSource = source('components/editor/DiagramCanvas.tsx');
const mapSource = source('components/editor/MapView.tsx');

const load = createLoader((name) => {
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  return undefined;
});
const layout = load(resolve(root, 'components/editor/canvasLayout.ts'));
const { nodePanelContent, NODE_PANEL_LABEL } = load(resolve(root, 'components/editor/nodePanel.ts'));
const { NodeSidePanel } = load(resolve(root, 'components/editor/NodeSidePanel.tsx'));
const help = load(resolve(root, 'components/editor/canvasHelpText.ts'));
const { CanvasHelp } = load(resolve(root, 'components/editor/CanvasHelp.tsx'));
const { NodeDataPanel } = load(resolve(root, 'components/editor/NodeDataPanel.tsx'));
const { flowAriaLabels } = load(resolve(root, 'components/editor/diagramInteraction.ts'));

const canvas = (left, width, top = 64, height = 700) => ({ left, top, right: left + width, bottom: top + height });

test('the node panel docks beside the canvas at the three window sizes and floats over it only when too narrow', () => {
  assert.equal(layout.NODE_PANEL_COLUMN, 360);
  // Editor body width: 1440 and 1280 keep the 240px sidebar column; at 1024 the sidebar is a drawer.
  for (const body of [1200, 1040, 1024]) assert.equal(layout.nodePanelPlacement(body), 'docked', body);
  // Docked at 1024 the canvas keeps 664px, as much as at 1280×720 (680px): enough for the tool row on one line.
  assert.equal(1024 - layout.NODE_PANEL_COLUMN, 664);
  assert.equal(layout.nodePanelPlacement(layout.NODE_PANEL_COLUMN + layout.MIN_DOCKED_CANVAS), 'docked');
  assert.equal(layout.nodePanelPlacement(layout.NODE_PANEL_COLUMN + layout.MIN_DOCKED_CANVAS - 1), 'overlay');
  assert.equal(layout.nodePanelPlacement(900), 'overlay');
  // Only an overlaying, open panel pushes what floats on the canvas's right side.
  assert.equal(layout.canvasRightInset('docked', true), 0);
  assert.equal(layout.canvasRightInset('overlay', false), 0);
  assert.equal(layout.canvasRightInset('overlay', true), 360);
});

test('a node added from the menu lands left of the panel as it will be once the form opens', () => {
  const wide = canvas(240, 1200);
  // Docked and closed: the form will take its column out of the canvas. Between the two tool rows (72px each).
  assert.deepEqual(layout.newNodeArea(wide, { placement: 'docked', open: false }), { left: 252, right: 1068, top: 136, bottom: 692 });
  // Docked and already open: the canvas is already narrower, nothing more to take.
  const narrow = canvas(240, 840);
  assert.equal(layout.newNodeArea(narrow, { placement: 'docked', open: true }).right, 1068);
  // Floating over the canvas: always covers its right side.
  assert.equal(layout.newNodeArea(canvas(0, 900), { placement: 'overlay', open: true }).right, 528);
  assert.equal(layout.newNodeArea(canvas(0, 900), { placement: 'overlay', open: true }).left, 12);
  // Too narrow for both: the whole canvas.
  // A canvas under 600px has the tool row on two lines, so the area starts 138px down.
  assert.deepEqual(layout.newNodeArea(canvas(0, 360), { placement: 'overlay', open: false }), { left: 0, right: 360, top: 202, bottom: 692 });
});

test('revealing a node moves the view as little as needed, and not at all when it is visible', () => {
  const area = layout.revealArea({ width: 840, height: 736 });
  assert.deepEqual(area, { left: 12, top: 72, right: 828, bottom: 664 });
  const node = (x, y) => ({ x, y, ...layout.NODE_SIZE }); // 218×96
  assert.deepEqual(layout.revealOffset(node(400, 300), area), { x: 0, y: 0 });
  // Cut by the right edge (the panel opened): moved left just enough.
  assert.deepEqual(layout.revealOffset(node(800, 300), area), { x: -190, y: 0 });
  // Past the left edge or under the top tool row: moved right or down just enough.
  assert.deepEqual(layout.revealOffset(node(0, 40), area), { x: 12, y: 32 });
  // Under the bottom tool row.
  assert.deepEqual(layout.revealOffset(node(400, 640), area), { x: 0, y: -72 });
  // Bigger than the area: aligned to its left and top edges.
  assert.deepEqual(layout.revealOffset({ x: 100, y: 10, width: 900, height: 800 }, area), { x: -88, y: 62 });
  // A panel floating over the canvas narrows the area.
  assert.equal(layout.revealArea({ width: 900, height: 700 }, 360).right, 528);
});

test('the panel opens only with a form or a selected node, and closes when there is neither', () => {
  const base = { hasDiagram: true, panelMode: 'data', canEdit: true, hasEditState: false, hasSelectedNode: false };
  assert.equal(nodePanelContent(base), null);
  assert.equal(nodePanelContent({ ...base, hasSelectedNode: true }), 'data');
  assert.equal(nodePanelContent({ ...base, panelMode: 'create' }), 'create');
  assert.equal(nodePanelContent({ ...base, panelMode: 'edit', hasEditState: true, hasSelectedNode: true }), 'edit');
  // Without permission a form never shows; the data of the selection does.
  assert.equal(nodePanelContent({ ...base, panelMode: 'create', canEdit: false }), null);
  assert.equal(nodePanelContent({ ...base, panelMode: 'edit', hasEditState: true, canEdit: false, hasSelectedNode: true }), 'data');
  assert.equal(nodePanelContent({ ...base, hasDiagram: false, hasSelectedNode: true }), null);
  assert.deepEqual(NODE_PANEL_LABEL, { data: 'Datos del nodo', create: 'Agregar nodo', edit: 'Editar nodo' });
});

test('the docked panel is a full-height card column that scrolls inside; the overlay floats under the tool row', () => {
  const docked = renderToStaticMarkup(React.createElement(NodeSidePanel, { content: 'data', placement: 'docked' }, 'x'));
  assert.match(docked, /^<aside aria-label="Datos del nodo" data-placement="docked" class="flex w-90 max-w-full shrink-0 flex-col p-3 relative">/);
  for (const token of ['rounded-card', 'border-ink-100', 'bg-surface', 'shadow-raise', 'flex-1', 'overflow-y-auto']) {
    assert.ok(docked.includes(token), token);
  }
  const overlay = renderToStaticMarkup(React.createElement(NodeSidePanel, { content: 'create', placement: 'overlay' }, 'x'));
  assert.match(overlay, /aria-label="Agregar nodo"/);
  // Floating, it starts under the page header (72px) and the tool row (72px), which keeps the canvas's full width.
  assert.match(overlay, /absolute bottom-0 right-0 z-20" style="top:132px"/);
  // Under a two-line tool row (a narrow canvas) it starts one card lower.
  const stacked = renderToStaticMarkup(React.createElement(NodeSidePanel, { content: 'data', placement: 'overlay', toolsClearance: layout.CANVAS_TOOLS_STACKED_CLEARANCE }, 'x'));
  assert.match(stacked, /style="top:198px"/);
  assert.match(overlay, /shadow-float/);
});

test('the panel comes after the canvas, in the diagram and on the map, so the tab order ends with it', () => {
  const tools = editor.indexOf('<SegmentedControl label="Vista"');
  const addNode = editor.indexOf('<NodeTypeMenu');
  const diagram = editor.indexOf('<DiagramCanvas');
  const map = editor.indexOf('<MapView');
  const panel = editor.indexOf('<NodeSidePanel');
  assert.ok(tools > 0 && tools < addNode && addNode < diagram && diagram < map && map < panel);
  // Not gated by the view any more: on the map a selected node shows (and edits) its data too.
  assert.match(editor, /\{panelContent && \(\s*<NodeSidePanel content=\{panelContent\} placement=\{panelPlacement\} toolsClearance=\{toolsClearance\}>/);
  assert.doesNotMatch(editor, /mode === 'diagram' && \(\s*<FloatingPanel/);
  // Each selection starts its own data panel, which has a close button and reports unsaved edits.
  assert.match(editor, /<NodeDataPanel\s+key=\{selectedNode\.id\}/);
  assert.match(editor, /onClose=\{closeDataPanel\}\s+onDirtyChange=\{setPanelDirty\}/);
  // The map is told about an overlaying panel and resizes itself when its width changes.
  assert.match(editor, /<MapView[\s\S]*?rightInset=\{rightInset\}/);
  assert.match(mapSource, /new ResizeObserver\(\(\) => \{[\s\S]*?map\.resize\(\);\s+revealSelected\(\);/);
  // The map's zoom is at the bottom left, like the diagram's (paso 2e): the top right holds the «?».
  assert.match(mapSource, /addControl\(new maplibregl\.NavigationControl\(\), CANVAS_CONTROL_SLOTS\.mapZoom\)/);
});

test('the data panel has a named close button and still offers the same actions', () => {
  const node = { id: 'n1', identity: 'i', name: 'Pozo Norte', state: 'RUNNING', type: { nodeType: 'WELL', vertical: 'EXTRACTION', role: 'SOURCE' }, graphData: null };
  const props = { node, detail: null, busy: false, onUpdateBasics() {}, onEditData() {}, onStartConnect() {}, onRestore() {}, onDelete() {}, canEdit: true, canEditConnections: true };
  const markup = renderToStaticMarkup(React.createElement(NodeDataPanel, { ...props, onClose() {} }));
  assert.match(markup, /aria-label="Cerrar panel"/);
  assert.match(markup, /<button[^>]*aria-label="Cerrar panel"[^>]*class="[^"]*\bh-11 w-11\b/);
  for (const text of ['Datos del nodo', 'Guardar', 'Editar', 'Conectar con otro nodo…', 'Eliminar nodo']) assert.ok(markup.includes(text), text);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(NodeDataPanel, props)), /Cerrar panel/);
});

test('unsaved panel edits are asked about before a selection change, a close or another form', () => {
  // The panels report what differs from how they opened; saving a form clears it before closing.
  const dataPanel = source('components/editor/NodeDataPanel.tsx');
  assert.match(dataPanel, /const dirty = Boolean\(node\) && canEdit && \(name !== node\?\.name \|\| state !== node\?\.state\);/);
  const form = source('components/editor/NodeFormPanel.tsx');
  assert.match(form, /const dirty = snapshot !== openedWith;/);
  assert.match(form, /onDirtyChange\?\.\(false\);\s+onClose\(\);/);
  // Every way out goes through the guard.
  assert.match(editor, /if \(dropsPanel\) guardPanel\(\(\) => selectNodeNow\(id\)\);/);
  for (const pattern of [
    /onClose=\{closeForm\}/,
    /onEditData=\{\(id\) => guardPanel\(\(\) => void handleEditData\(id\)\)\}/,
    /function closeForm\(\) \{[\s\S]*?guardPanel\(/,
    /const handlePickType = useCallback\([\s\S]*?guardPanel\(/,
    /const openCreateAt = useCallback\([\s\S]*?guardPanel\(/,
    /function closeDataPanel\(\) \{[\s\S]*?guardPanel\(/,
  ]) {
    assert.match(editor, pattern);
  }
  // Keeping the edits re-applies the kept selection on the canvas.
  assert.match(editor, /<DiscardChangesDialog\s+open=\{pendingDiscard !== null \|\| blocker\.state === 'blocked'\}\s+onKeepEditing=\{keepEditing\}\s+onDiscard=\{discardAndContinue\}\s+\/>/);
  assert.match(canvasSource, /\[diagram\.nodes, fallbackSlots, selectedNodeId, canEdit, setNodes, selectionEpoch\]/);
});

test('the help only describes what the person may do', () => {
  const terms = (context) => help.canvasHelpItems(context).map((item) => item.term);
  assert.deepEqual(terms({ mode: 'diagram', canEdit: true, canEditConnections: true }), ['Ver datos', 'Agregar', 'Mover', 'Eliminar', 'Conectar', 'Quitar conexión', 'Navegar']);
  assert.deepEqual(terms({ mode: 'diagram', canEdit: true, canEditConnections: false }), ['Ver datos', 'Agregar', 'Mover', 'Eliminar', 'Navegar']);
  const readOnly = help.canvasHelpItems({ mode: 'diagram', canEdit: false, canEditConnections: false });
  assert.deepEqual(readOnly.map((item) => item.term), ['Ver datos', 'Navegar']);
  const text = readOnly.map((item) => item.text).join(' ');
  for (const invite of [/agreg/i, /arrastr[aá] de un nodo/i, /eliminar/i, /doble clic/i, /paleta/i]) assert.doesNotMatch(text, invite);
  assert.equal(help.helpFootnote({ canEdit: false }), 'En esta versión tenés acceso de solo lectura.');
  assert.equal(help.helpFootnote({ canEdit: true }), null);
  // The map has the diagram's actions too, and explains its elements and its 2D/3D views to everyone.
  assert.deepEqual(terms({ mode: 'map', canEdit: true, canEditConnections: true }), ['Ver datos', 'Elementos', '2D y 3D', 'Agregar', 'Mover', 'Ubicar', 'Editar', 'Eliminar', 'Conectar', 'Quitar conexión', 'Navegar']);
  assert.deepEqual(terms({ mode: 'map', canEdit: true, canEditConnections: false }), ['Ver datos', 'Elementos', '2D y 3D', 'Agregar', 'Mover', 'Ubicar', 'Editar', 'Eliminar', 'Navegar']);
  const mapReadOnly = help.canvasHelpItems({ mode: 'map', canEdit: false, canEditConnections: false });
  assert.deepEqual(mapReadOnly.map((item) => item.term), ['Ver datos', 'Elementos', '2D y 3D', 'Navegar']);
  const mapText = mapReadOnly.map((item) => item.text).join(' ');
  for (const invite of [/agreg/i, /arrastr[aá] (el|un) nodo/i, /eliminar/i, /doble clic/i, /quitar/i]) assert.doesNotMatch(mapText, invite);
});

test('the «?» button is a named 44px toggle whose popover closes with Escape (focus back) or a click outside', () => {
  const closed = renderToStaticMarkup(React.createElement(CanvasHelp, { open: false, onOpenChange() {}, mode: 'diagram', canEdit: true, canEditConnections: true }));
  assert.match(closed, /aria-label="Ayuda"/);
  assert.match(closed, /aria-expanded="false"/);
  assert.match(closed, /<button[^>]*aria-label="Ayuda"[^>]*class="[^"]*\bh-11 w-11\b/);
  assert.match(closed, /<div id="[^"]+" hidden="">/);
  const id = closed.match(/aria-controls="([^"]+)"/)[1];
  assert.ok(closed.includes(`id="${id}"`), 'aria-controls points at the popover');
  const open = renderToStaticMarkup(React.createElement(CanvasHelp, { open: true, onOpenChange() {}, mode: 'diagram', canEdit: false, canEditConnections: false }));
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /Cómo usar el diagrama/);
  assert.match(open, /solo lectura/);
  assert.doesNotMatch(open, /Agregar/);
  const helpSource = source('components/editor/CanvasHelp.tsx');
  assert.match(helpSource, /event\.key !== 'Escape'\) return;\s+onOpenChange\(false\);\s+buttonRef\.current\?\.focus\(\);/);
  assert.match(helpSource, /!wrapRef\.current\.contains\(event\.target as Node\)\) onOpenChange\(false\)/);
  // It replaces the help card, which is gone from the page.
  assert.doesNotMatch(editor, /Hacé doble clic en un espacio vacío del lienzo para agregar un nodo/);
  assert.match(editor, /<CanvasHelp\s+open=\{helpOpen\}/);
});

test('an empty diagram says so, pointing who may edit to «Agregar nodo»', () => {
  assert.deepEqual(help.emptyDiagramMessage(true), {
    title: 'Este diagrama todavía no tiene nodos.',
    hint: 'Agregá el primero con «Agregar nodo», abajo, o con doble clic en el lienzo.',
  });
  assert.deepEqual(help.emptyDiagramMessage(false), { title: 'Este diagrama todavía no tiene nodos.', hint: null });
  assert.match(editor, /diagram\.nodes\.length === 0\s+\? emptyDiagramMessage\(canEdit\)/);
  // No second button: the bottom row's «Agregar nodo» is the way in (paso 2e).
  assert.match(editor, /\{empty\.hint && <p className="text-sm text-ink-600">\{empty\.hint\}<\/p>\}/);
  assert.doesNotMatch(editor, /Agregar el primer nodo/);
});

test('the minimap is folded by default behind a named button, remembered per person', () => {
  assert.equal(layout.minimapOpenKey('u1'), 'valueChainMinimapOpen:u1');
  assert.notEqual(layout.minimapOpenKey('u1'), layout.minimapOpenKey('u2'));
  assert.equal(layout.minimapOpenKey(undefined), 'valueChainMinimapOpen:anonymous');
  assert.match(editor, /useLocalPreference<boolean>\(minimapOpenKey\(user\?\.id\), false\)/);
  assert.match(canvasSource, /\{minimapOpen && \(\s*<MiniMap/);
  assert.match(canvasSource, /aria-expanded=\{minimapOpen\}/);
  assert.match(canvasSource, /<LayersIcon className="h-4 w-4" \/>\s+<span className=\{toolsStacked\(canvasWidth\) \? 'sr-only' : undefined\}>Minimapa<\/span>/);
  // Open, it stands 12px above its 40px button.
  assert.deepEqual(layout.MINIMAP_MARGIN, { right: 12, bottom: 64 });
});

test('the zoom controls keep zoom in, zoom out and fit, without the lock', () => {
  assert.match(canvasSource, /<Controls fitViewOptions=\{buttonFitOptions\} showInteractive=\{false\}/);
  const labels = flowAriaLabels(true, true);
  assert.equal(labels['controls.interactive.ariaLabel'], undefined);
  assert.equal(labels['controls.zoomIn.ariaLabel'], 'Acercar');
  assert.equal(labels['controls.zoomOut.ariaLabel'], 'Alejar');
  assert.equal(labels['controls.fitView.ariaLabel'], 'Ajustar la vista');
  // Nothing else switched the editing through React Flow's interactivity.
  assert.doesNotMatch(canvasSource + editor, /onInteractiveChange|elementsSelectable=\{/);
});

test('a node focused with the keyboard or selected is brought clear of the floating tools', () => {
  assert.match(canvasSource, /useEffect\(\(\) => \{\s+reveal\(selectedNodeId\);\s+\}, \[selectedNodeId, reveal\]\);/);
  assert.match(canvasSource, /matches\(':focus-visible'\)\) \{\s+requestAnimationFrame\(\(\) => revealRef\.current\(nodeId\)\);/);
  assert.match(canvasSource, /new ResizeObserver\(\(\) => \{[\s\S]*?revealRef\.current\(selectedRef\.current\);/);
  // Closing the data panel gives the focus back to its node.
  assert.match(editor, /\.react-flow__node\[data-id="\$\{CSS\.escape\(nodeId\)\}"\]`\)\s+\?\.focus\(\);/);
});
