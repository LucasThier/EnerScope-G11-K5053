import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

// The same (CommonJS) copy of React Flow the loaded component requires, so the provider is its own.
const { ReactFlowProvider } = createRequire(import.meta.url)('@xyflow/react');

/*
 * The value-chain diagram node card (paso 2d): a wider card whose name shows
 * on up to two lines, type and state in 12px text, 24px connection points, and
 * the sizes the canvas derives from the card (new-node cells, the grid for
 * nodes without a position, the first fit). Real measures, overlaps, focus,
 * minimap and connecting: nodeCard-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
let theme = 'light';
const load = createLoader((name) => {
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: theme }) };
  return undefined;
});
const layout = load(resolve(root, 'components/editor/canvasLayout.ts'));
const { EnerNode } = load(resolve(root, 'components/editor/EnerNode.tsx'));
const { NODE_STATE_STYLES } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const canvas = source('components/editor/DiagramCanvas.tsx');

const LONG = 'Planta de tratamiento y acondicionamiento de gas natural Añelo Norte';
const render = (data, selected = false) =>
  renderToStaticMarkup(
    React.createElement(ReactFlowProvider, null, React.createElement(EnerNode, { id: 'n1', data, selected, type: 'ener' })),
  );
const card = (overrides = {}) => ({ name: LONG, state: 'PROPOSED', vertical: 'EXTRACTION', nodeType: 'TREATMENT_PLANT', ...overrides });
const meet = (a, b, gap = 0) =>
  a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

test('the card is 216 to 220px wide and EnerNode takes its width and minimum height from canvasLayout', () => {
  assert.ok(layout.NODE_SIZE.width >= 216 && layout.NODE_SIZE.width <= 220, String(layout.NODE_SIZE.width));
  assert.ok(layout.NODE_SIZE.height >= layout.NODE_MIN_HEIGHT);
  const html = render(card());
  assert.match(html, new RegExp(`width:${layout.NODE_SIZE.width}px`));
  assert.match(html, new RegExp(`min-height:${layout.NODE_MIN_HEIGHT}px`));
  assert.doesNotMatch(source('components/editor/EnerNode.tsx'), /w-\[\d+px\]/, 'no width of its own');
});

test('the card is lifted like the cards on Inicio, its name in ink-800, and keeps the vertical\'s colour on its border', () => {
  const html = render(card());
  assert.match(html, /^<div class="[^"]*\brounded-xl border-2 bg-surface\b[^"]*\bshadow-raise\b/);
  assert.doesNotMatch(html, /\bshadow-sm\b/);
  assert.match(html, /<div class="[^"]*\bline-clamp-2\b[^"]*\btext-ink-800\b/);
  assert.match(html, /style="[^"]*border-color:#[0-9a-f]{6};border-style:dashed/);
});

test('the name shows whole on up to two lines, with the full name in its title', () => {
  const html = render(card());
  assert.match(html, new RegExp(`<div class="[^"]*\\bline-clamp-2\\b[^"]*" title="${LONG}">${LONG}</div>`));
  assert.doesNotMatch(html, /class="[^"]*\btruncate\b[^"]*" title="Planta de tratamiento y/);
  assert.match(render(card({ name: '' })), /title="\(sin nombre\)">\(sin nombre\)</);
});

test('type and state read in 12px text, not 10px capitals, and the state label does not squeeze the type', () => {
  const html = render(card());
  assert.doesNotMatch(html, /text-\[10px\]|uppercase|tracking-wide/);
  // One wrapping row in text-xs: the type first (cut only when longer than the whole row), then the label.
  const row = html.match(/<div class="([^"]*\bflex-wrap\b[^"]*)">(.*?)<\/div>/);
  assert.ok(row, 'the type and state row was not found');
  assert.match(row[1], /\btext-xs\b/);
  assert.match(row[2], /^<span class="max-w-full truncate text-ink-500" title="Planta de tratamiento">Planta de tratamiento<\/span><span class="shrink-0 [^"]*"[^>]*>Propuesto<\/span>$/);
  const { bg, text } = NODE_STATE_STYLES.light.PROPOSED;
  assert.match(row[2], new RegExp(`background:${bg};color:${text}`));
});

test('state borders and colours per theme are kept: dashed until the node runs', () => {
  for (const [state, style] of [['RUNNING', 'solid'], ['PROPOSED', 'dashed'], ['PENDING', 'dashed']]) {
    for (const t of ['light', 'dark']) {
      theme = t;
      const html = render(card({ state }));
      assert.match(html, new RegExp(`border-style:${style}`), `${state} ${t}`);
      assert.match(html, new RegExp(`color:${NODE_STATE_STYLES[t][state].text}`), `${state} ${t}`);
    }
  }
  theme = 'light';
});

test('the keyboard focus on a node shows as an outline in the focus colour', () => {
  assert.match(render(card()), /in-focus-visible:outline-2 in-focus-visible:outline-offset-2 in-focus-visible:outline-focus/);
});

test('each connection point is a HANDLE_HIT_SIZE square around a 12px dot', () => {
  const html = render(card());
  const handles = [...html.matchAll(/data-handleid="(in|out)"[^>]*style="([^"]*)"[^>]*>(.*?)<\/div>/g)];
  assert.deepEqual(handles.map((h) => h[1]), ['in', 'out']);
  for (const [, id, style, inner] of handles) {
    assert.match(style, new RegExp(`width:${layout.HANDLE_HIT_SIZE}px;height:${layout.HANDLE_HIT_SIZE}px`), id);
    assert.match(style, /background:transparent/, id);
    assert.match(inner, /class="[^"]*\bsize-3\b[^"]*rounded-full/, id);
  }
  // Unselected, the body is still a connection source under the out point; the in point stays under it.
  assert.match(html, /data-handleid="body"/);
  assert.doesNotMatch(render(card(), true), /data-handleid="body"/);
});

test('the first fit stops where the smallest node text is still 9px; the handles are 24px on screen there', () => {
  assert.equal(layout.NODE_TEXT_MIN_PX, 12);
  assert.equal(layout.INITIAL_FIT_MIN_ZOOM, 0.75);
  assert.ok(layout.INITIAL_FIT_MIN_ZOOM > layout.CANVAS_DEFAULT_MIN_ZOOM, 'above the canvas\'s minimum, so zooming out still goes further');
  assert.equal(layout.HANDLE_HIT_SIZE, 32);
  assert.ok(layout.HANDLE_HIT_SIZE * layout.INITIAL_FIT_MIN_ZOOM >= 24);
  // Without the palette (paso 2e) there is a single set of fit options.
  const initial = layout.initialFitViewOptions();
  assert.deepEqual(initial.padding, layout.fitViewOptions().padding);
  assert.equal(initial.minZoom, 0.75);
  assert.equal('minZoom' in layout.fitViewOptions(), false, 'the fit button can show a whole large network');
  assert.match(canvas, /fitView\s+fitViewOptions=\{initialFitOptions\}/);
  assert.match(canvas, /<Controls fitViewOptions=\{buttonFitOptions\}/);
  // Manual zoom and the fit button go as low as canvasMinZoom allows (React Flow's 0.5 for a network that fits).
  assert.match(canvas, /minZoom=\{minZoom\}/);
  assert.match(canvas, /canvasMinZoom\(diagramBounds\(rects\), \{ width: canvasWidth, height: canvasHeight \}\)/);
});

test('a network that fits keeps React Flow\'s 0.5 as the minimum zoom; a larger one can zoom out until all of it shows', () => {
  const canvas = { width: 1200, height: 700 };
  assert.equal(layout.CANVAS_DEFAULT_MIN_ZOOM, 0.5);
  // No nodes or a canvas not measured yet: React Flow's own minimum.
  assert.equal(layout.canvasMinZoom(null, canvas), 0.5);
  assert.equal(layout.canvasMinZoom({ x: 0, y: 0, width: 500, height: 300 }, { width: 0, height: 0 }), 0.5);
  // Fits at zoom 1 or more: unchanged.
  assert.equal(layout.canvasMinZoom({ x: 0, y: 0, width: 800, height: 400 }, canvas), 0.5);
  // Larger: half the zoom that fits it between the tool rows, so the fit button reaches the whole of it.
  const huge = { x: -3000, y: 500, width: 12000, height: 6000 };
  const fitWidth = (canvas.width - 48) / huge.width;
  const fitHeight = (canvas.height - (layout.topClearance(canvas.width) - layout.FIT_CLEARANCE_TRIM)
    - (layout.CANVAS_BOTTOM_CLEARANCE - layout.FIT_CLEARANCE_TRIM)) / huge.height;
  const min = layout.canvasMinZoom(huge, canvas);
  assert.ok(min < 0.5 && min <= Math.min(fitWidth, fitHeight), String(min));
  assert.ok(min >= Math.min(fitWidth, fitHeight) * layout.MIN_ZOOM_FIT_SLACK - 0.01, String(min));
  assert.equal(min, Math.round(min * 100) / 100, 'in hundredths, so a drag does not change it every frame');
  // Never below the floor, however large.
  assert.equal(layout.canvasMinZoom({ x: 0, y: 0, width: 1e7, height: 1e7 }, canvas), layout.CANVAS_FLOOR_MIN_ZOOM);
});

test('the bounds of the diagram cover every node card', () => {
  assert.equal(layout.diagramBounds([]), null);
  const { width, height } = layout.NODE_SIZE;
  assert.deepEqual(
    layout.diagramBounds([{ x: 100, y: -50, width, height }, { x: -200, y: 300, width, height }]),
    { x: -200, y: -50, width: 300 + width, height: 350 + height },
  );
});

test('new nodes keep the pointer areas of neighbours apart: the gap is wider than two half handles', () => {
  assert.equal(layout.NEW_NODE_GAP, layout.HANDLE_HIT_SIZE + 8);
  const size = layout.NODE_SIZE;
  const occupied = [{ x: 0, y: 0, ...size }];
  const placed = [];
  for (let i = 0; i < 12; i++) {
    const p = layout.placeNewNode({ x: size.width / 2, y: size.height / 2 }, [...occupied, ...placed]);
    const rect = { ...p, ...size };
    for (const other of [...occupied, ...placed]) {
      assert.ok(!meet(rect, other, layout.NEW_NODE_GAP), JSON.stringify([rect, other]));
    }
    placed.push(rect);
  }
  // The nearest free cell next to the first card: one card plus the gap away (above, the shorter step).
  assert.deepEqual(layout.placeNewNode({ x: size.width / 2, y: size.height / 2 }, occupied), { x: 0, y: -(size.height + layout.NEW_NODE_GAP) });
  // A half handle sticks out on each side; between two neighbours there are still 8px.
  const half = layout.HANDLE_HIT_SIZE / 2;
  assert.equal(layout.NEW_NODE_GAP - 2 * half, 8);
});

test('nodes without a position fall on a grid of whole cards that never meet', () => {
  const { stepX, stepY, perRow, origin } = layout.FALLBACK_GRID;
  assert.equal(stepX, layout.NODE_SIZE.width + 48);
  assert.equal(stepY, layout.NODE_SIZE.height + 42);
  assert.deepEqual(layout.fallbackPosition(0), { x: origin, y: origin });
  assert.deepEqual(layout.fallbackPosition(perRow), { x: origin, y: origin + stepY });
  const rects = Array.from({ length: 13 }, (_, i) => ({ ...layout.fallbackPosition(i), ...layout.NODE_SIZE }));
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) assert.ok(!meet(rects[i], rects[j], layout.NEW_NODE_GAP), `${i} and ${j}`);
  }
  // DiagramCanvas lays them out with fallbackLayout (through reuseFallbackLayout), only for nodes without a saved position.
  assert.match(canvas, /const position = savedPosition\(node\) \?\? fallback \?\? \{ x: 0, y: 0 \};/);
  assert.match(canvas, /reuseFallbackLayout\(fallbackRef\.current, fallbackInputs\(diagram\.nodes\)\)/);
  assert.doesNotMatch(canvas, /function fallbackPosition|function fallbackLayout/);
});

const at = (x, y) => ({ x, y });
const free = (id, key = id) => ({ id, position: null, key });
const placed = (id, x, y, key = id) => ({ id, position: at(x, y), key });

test('with no placed node, the fallback grid starts at its origin in the server order', () => {
  const { origin, stepX } = layout.FALLBACK_GRID;
  const slots = layout.fallbackLayout([free('a'), free('b'), free('c')]);
  assert.deepEqual([...slots.keys()], ['a', 'b', 'c']);
  assert.deepEqual(slots.get('a'), at(origin, origin));
  assert.deepEqual(slots.get('c'), at(origin + 2 * stepX, origin));
});

test('nodes without a position go one grid step under the lowest placed node, aligned with the leftmost', () => {
  const { stepX, stepY } = layout.FALLBACK_GRID;
  const slots = layout.fallbackLayout([placed('p1', 300, 40), free('n1'), placed('p2', -120, 500), free('n2')]);
  assert.deepEqual(slots.get('n1'), at(-120, 500 + stepY));
  assert.deepEqual(slots.get('n2'), at(-120 + stepX, 500 + stepY));
  assert.equal(slots.has('p1'), false, 'saved positions are not in the result, so they are never rewritten');
  const lowest = 500 + layout.NODE_SIZE.height;
  for (const point of slots.values()) assert.ok(point.y > lowest, 'below the bottom edge of the placed diagram');
});

test('two equal batches land in different rows, each copy under its original', () => {
  const { origin, stepX, stepY } = layout.FALLBACK_GRID;
  const batch = (suffix) => [free(`planta-${suffix}`, 'TREATMENT_PLANT|planta 1'), free(`gasoducto-${suffix}`, 'PIPELINE|gasoducto 1')];
  const slots = layout.fallbackLayout([...batch(1), ...batch(2)]);
  assert.deepEqual(slots.get('planta-1'), at(origin, origin));
  assert.deepEqual(slots.get('gasoducto-1'), at(origin + stepX, origin));
  assert.deepEqual(slots.get('planta-2'), at(origin, origin + stepY));
  assert.deepEqual(slots.get('gasoducto-2'), at(origin + stepX, origin + stepY));
  // A third copy goes to a third block; a full row wraps inside its block before the next block starts.
  const many = layout.fallbackLayout(['a', 'b', 'c', 'd', 'e', 'a2'].map((id) => free(id, id.replace('2', ''))));
  assert.deepEqual(many.get('e'), at(origin, origin + stepY));
  assert.deepEqual(many.get('a2'), at(origin, origin + 2 * stepY));
});

test('the fallback layout is stable: the same input gives the same slots, and no two slots meet', () => {
  const input = ['x', 'y', 'x', 'z', 'y', 'x', 'w', 'v', 'u'].map((key, i) => free(`n${i}`, key));
  const first = layout.fallbackLayout(input);
  assert.deepEqual([...layout.fallbackLayout(input)], [...first]);
  const rects = [...first.values()].map((p) => ({ ...p, ...layout.NODE_SIZE }));
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) assert.ok(!meet(rects[i], rects[j], layout.NEW_NODE_GAP), `${i} and ${j}`);
  }
});

test('moving one node out of the grid keeps the others in their slots; a new node lays the grid out again', () => {
  const before = layout.reuseFallbackLayout(null, [free('a'), free('b'), free('c')]);
  const moved = layout.reuseFallbackLayout(before, [placed('a', 900, 900), free('b'), free('c')]);
  assert.equal(moved, before, 'same nodes, only a position changed: the same slots');
  assert.deepEqual(moved.slots.get('c'), before.slots.get('c'));
  const added = layout.reuseFallbackLayout(moved, [placed('a', 900, 900), free('b'), free('c'), free('d')]);
  assert.notEqual(added, moved);
  assert.deepEqual(added.slots.get('b'), at(900, 900 + layout.FALLBACK_GRID.stepY));
});
