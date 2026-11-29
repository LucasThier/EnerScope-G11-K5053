import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * The value-chain editor's node palette (paso 2b): a card floating over the
 * canvas, grouped along the value chain, foldable to icons, shown only to who
 * may edit; and where a node added by click or button lands. Real window sizes
 * and overlaps: canvasLayout-browser.mjs; keyboard, tooltips and drag:
 * valueChainEditor-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');
const paletteSource = source('components/editor/NodePalette.tsx');
const layoutSource = source('components/editor/canvasLayout.ts');

const load = createLoader((name) => {
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  return undefined;
});
const { NODE_TYPE_SPECS, NODE_PALETTE_GROUPS, VERTICAL_LABELS } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const layout = load(resolve(root, 'components/editor/canvasLayout.ts'));
const { NodePalette, NODE_DRAG_TYPE, PALETTE_HINT } = load(resolve(root, 'components/editor/NodePalette.tsx'));
const { editorGates } = load(resolve(root, 'utils/editorPermissions.ts'));

const render = (collapsed) =>
  renderToStaticMarkup(React.createElement(NodePalette, { onPick() {}, onToggle() {}, collapsed }));
const rectAt = ({ x, y }) => ({ x, y, ...layout.NODE_SIZE });
const clear = (a, b, gap) =>
  a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y;

test('the palette groups hold all 12 node types once each, in the order of the value chain', () => {
  assert.deepEqual(
    NODE_PALETTE_GROUPS.map((g) => [g.label, g.specs.map((s) => s.type)]),
    [
      ['Extracción y tratamiento', ['WELL', 'GATHERING_NETWORK', 'TREATMENT_PLANT']],
      ['Transporte', ['PIPELINE', 'PIPELINE_CONECTION', 'COMPRESSING_PLANT']],
      ['Licuefacción y exportación', ['GROUND_LIQUEFACTION_PLANT', 'FLNG_UNIT', 'SEAPORT_TERMINAL', 'LNG_CAMER']],
      ['Consumo', ['INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION']],
    ],
  );
  const grouped = NODE_PALETTE_GROUPS.flatMap((g) => g.specs.map((s) => s.type));
  assert.equal(NODE_TYPE_SPECS.length, 12);
  assert.equal(new Set(grouped).size, grouped.length, 'a type is repeated');
  assert.deepEqual([...grouped].sort(), NODE_TYPE_SPECS.map((s) => s.type).sort(), 'a type is missing');
});

test('every category belongs to exactly one group, so a new node type cannot be left out', () => {
  const verticals = NODE_PALETTE_GROUPS.flatMap((g) => g.verticals);
  assert.equal(new Set(verticals).size, verticals.length);
  assert.deepEqual([...verticals].sort(), Object.keys(VERTICAL_LABELS).sort());
  for (const group of NODE_PALETTE_GROUPS) assert.ok(group.specs.length > 0, group.label);
});

test('open, the palette shows the full names under short headings, with nothing truncated', () => {
  const html = render(false);
  assert.match(html, /<aside aria-label="Paleta de nodos"/);
  assert.match(html, /aria-expanded="true"[^>]*aria-label="Plegar paleta de nodos"/);
  for (const group of NODE_PALETTE_GROUPS) assert.ok(html.includes(`>${group.label}</h3>`), group.label);
  assert.equal((html.match(/role="group"/g) ?? []).length, NODE_PALETTE_GROUPS.length);
  for (const spec of NODE_TYPE_SPECS) assert.ok(html.includes(`>${spec.label}</span>`), spec.label);
  assert.doesNotMatch(html, /truncate|text-ellipsis/);
  assert.equal((html.match(/draggable="true"/g) ?? []).length, 12);
  assert.ok(html.includes(PALETTE_HINT));
  assert.match(html, /w-56/);
});

test('collapsed, it shows only 36px icons named by the full type name', () => {
  const html = render(true);
  assert.match(html, /aria-expanded="false"[^>]*aria-label="Desplegar paleta de nodos"/);
  for (const spec of NODE_TYPE_SPECS) assert.ok(html.includes(`aria-label="${spec.label}"`), spec.label);
  assert.equal((html.match(/h-9 w-9 justify-center/g) ?? []).length, 12, 'a tile is not 36×36');
  assert.doesNotMatch(html, new RegExp(`>${NODE_TYPE_SPECS[1].label}</span>`));
  // Headings stay for screen readers only; every tile is still described by the hint.
  assert.match(html, /class="sr-only"[^>]*>Extracción y tratamiento</);
  assert.equal((html.match(/aria-describedby=/g) ?? []).length, 12);
  assert.match(html, /w-14/);
});

test('the collapsed tooltip opens on hover and on keyboard focus and closes with Escape', () => {
  assert.match(paletteSource, /onMouseEnter=\{\(e\) => showTip\(spec\.label, e\.currentTarget\)\}/);
  assert.match(paletteSource, /onFocus=\{\(e\) => showTip\(spec\.label, e\.currentTarget\)\}/);
  assert.match(paletteSource, /onBlur=\{hideTip\}/);
  assert.match(paletteSource, /event\.key === 'Escape'\) setTip\(null\)/);
  // Outside the scrolling list, so its overflow never clips it.
  assert.match(paletteSource, /\{collapsed && tip && \(\s*<span\s+aria-hidden="true"/);
});

test('tiles keep the drag, the click and the keyboard of the old palette', () => {
  assert.match(paletteSource, /e\.dataTransfer\.setData\(NODE_DRAG_TYPE, spec\.type\)/);
  assert.match(paletteSource, /onClick=\{\(\) => !disabled && onPick\(spec\.type\)\}/);
  // Native <button>s: Enter and space activate them, like before.
  assert.match(paletteSource, /<button\s+key=\{spec\.type\}\s+type="button"/);
  assert.equal(NODE_DRAG_TYPE, 'application/enerscope-node');
  assert.match(source('components/editor/DiagramCanvas.tsx'), /getData\(NODE_DRAG_TYPE\)/);
  // A drop still opens the form for a node at the drop point (the form now opens in the docked panel).
  assert.match(editor, /openCreateAt\(flowX, flowY, type\)/);
});

test('the palette shows only with permission to edit, and never while the permissions load', () => {
  const shown = { hasDiagram: true, diagramMode: true, canEdit: true };
  assert.equal(layout.paletteState(shown, false), 'open');
  assert.equal(layout.paletteState(shown, true), 'collapsed');
  assert.equal(layout.paletteState({ ...shown, canEdit: false }, false), 'hidden');
  assert.equal(layout.paletteState({ ...shown, diagramMode: false }, false), 'hidden');
  assert.equal(layout.paletteState({ ...shown, hasDiagram: false }, false), 'hidden');
  const access = { projectId: 'p', canCreateRootVersions: true, versions: [{ versionId: 'v', canEdit: true, canEditConnections: true }] };
  const loading = editorGates(access, 'v', false, true);
  const failed = editorGates(access, 'v', true, false);
  const reader = editorGates({ ...access, versions: [{ versionId: 'v', canEdit: false, canEditConnections: false }] }, 'v', false, false);
  for (const gates of [loading, failed, reader]) assert.equal(layout.paletteState({ ...shown, canEdit: gates.canEdit }, false), 'hidden');
  assert.equal(layout.paletteState({ ...shown, canEdit: editorGates(access, 'v', false, false).canEdit }, false), 'open');
  assert.match(editor, /\{palette !== 'hidden' && \(\s*<NodePalette/);
});

test('the folded state is remembered per person through the existing local preference', () => {
  assert.notEqual(layout.paletteCollapsedKey('u1'), layout.paletteCollapsedKey('u2'));
  assert.equal(layout.paletteCollapsedKey('u1'), 'valueChainPaletteCollapsed:u1');
  assert.match(editor, /useLocalPreference<boolean>\(paletteCollapsedKey\(user\?\.id\), false\)/);
});

test('the tab order is floating tools, then the palette, then the canvas', () => {
  const tools = editor.indexOf('{/* Tool row:');
  const palette = editor.indexOf('<NodePalette');
  const canvas = editor.indexOf('<DiagramCanvas');
  assert.ok(tools > 0 && tools < palette && palette < canvas, `${tools} ${palette} ${canvas}`);
});

test('what sits beside the palette clears it: alerts, zoom controls and the first fit', () => {
  const px = (cls) => Number(cls.match(/-(\d+)!?$/)[1]) * 4;
  for (const state of ['open', 'collapsed']) {
    const edge = layout.CANVAS_TOOLS_INSET + layout.PALETTE_WIDTH[state];
    assert.equal(layout.paletteRightEdge(state), edge);
    assert.equal(px(layout.ALERTS_LEFT[state]), edge + 12, `alerts, ${state}`);
    assert.equal(px(layout.ZOOM_CONTROLS_CLASS[state]), edge, `zoom, ${state}`);
    assert.equal(layout.fitViewOptions(state).padding.left, `${edge + 24}px`);
    assert.equal(layout.fitViewOptions(state).padding.top, '72px');
  }
  assert.equal(layout.PALETTE_WIDTH.open, 224);
  assert.equal(layout.PALETTE_WIDTH.collapsed, 56);
  assert.equal(layout.paletteRightEdge('hidden'), 0);
  assert.equal(layout.fitViewOptions('hidden').padding.left, '24px');
  assert.match(paletteSource, /absolute bottom-3 left-3 top-18 z-30/);
  assert.match(paletteSource, /\$\{collapsed \? 'w-14' : 'w-56'\}/);
});

test('a new node goes to the middle of the visible canvas when that spot is free', () => {
  // A 218×96 card (NODE_SIZE) centred on the point.
  assert.deepEqual(layout.placeNewNode({ x: 500, y: 300 }, []), { x: 391, y: 252 });
  const far = [rectAt({ x: 2000, y: 2000 })];
  assert.deepEqual(layout.placeNewNode({ x: 500, y: 300 }, far), { x: 391, y: 252 });
});

test('new nodes never land on top of another node, however many are added', () => {
  const occupied = [rectAt({ x: 391, y: 252 }), rectAt({ x: 600, y: 280 })];
  const before = JSON.stringify(occupied);
  const placed = [];
  for (let i = 0; i < 25; i++) {
    const next = rectAt(layout.placeNewNode({ x: 500, y: 300 }, [...occupied, ...placed]));
    for (const other of [...occupied, ...placed]) assert.ok(clear(next, other, layout.NEW_NODE_GAP), JSON.stringify([next, other]));
    placed.push(next);
  }
  // Saved and imported positions are only read, never moved.
  assert.equal(JSON.stringify(occupied), before);
  // The nearest free cell first: the second node sits next to the first, not far away.
  const second = layout.placeNewNode({ x: 500, y: 300 }, [rectAt({ x: 391, y: 252 })]);
  assert.ok(Math.hypot(second.x - 391, second.y - 252) <= layout.NODE_SIZE.width + layout.NEW_NODE_GAP, JSON.stringify(second));
});

test('click and «Agregar nodo» use the visible middle; the six-step diagonal is gone', () => {
  assert.doesNotMatch(editor, /count % 6/);
  assert.match(editor, /const handlePickFromPalette = useCallback\([\s\S]*?setCreatePos\(newNodePosition\(\)\)/);
  assert.match(editor, /function toggleCreate\(\)[\s\S]*?setCreatePos\(newNodePosition\(\)\)/);
  // Between the palette and the node panel as it will be once the form opens (newNodeArea, canvasPanel.test.mjs).
  assert.match(editor, /const area = newNodeArea\(rect, palette, \{ placement: panelPlacement, open: panelOpen \}\);/);
  assert.match(layoutSource, /let left = canvas\.left \+ paletteRightEdge\(palette\) \+ CANVAS_TOOLS_INSET;/);
  assert.match(source('components/editor/DiagramCanvas.tsx'), /placeNewNode\(instance\.screenToFlowPosition\(screenPoint\), occupied\)/);
});
