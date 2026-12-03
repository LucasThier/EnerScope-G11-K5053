import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * The value-chain map (Cadena de valor → Mapa, 2D and 3D): which node is drawn how, which connection is a run of
 * pipeline and which a plain link, the lines it draws, where a node created on the map goes, the key and the map's
 * share of the diagram's actions. The WebGL and MapLibre parts are checked in the browser (manual checklist in
 * docs/testing.md); here, the rules they draw from.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const load = createLoader();
const map = load(resolve(root, 'components/editor/mapModel.ts'));
const { NODE_SIZE } = load(resolve(root, 'components/editor/canvasLayout.ts'));
const { NODE_TYPE_SPECS } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const { MapMarker } = load(resolve(root, 'components/editor/MapMarker.tsx'));
const { MapLegend } = load(resolve(root, 'components/editor/MapLegend.tsx'));
const mapView = source('components/editor/MapView.tsx');
const editor = source('pages/EditorPage.tsx');

const specOf = (type) => NODE_TYPE_SPECS.find((s) => s.type === type);
function node(id, type, geo, extra = {}) {
  const spec = specOf(type);
  return {
    id,
    identity: `i-${id}`,
    name: `Nodo ${id}`,
    state: 'RUNNING',
    type: { nodeType: type, vertical: spec.vertical, role: spec.role },
    graphData: {
      graphPosition: extra.graph ?? null,
      geographicalPosition: geo ? { longitude: geo[0], latitude: geo[1] } : null,
    },
    ...extra.node,
  };
}
const link = (id, from, to) => ({ id, identity: `c-${id}`, fromNodeId: from, toNodeId: to });

test('only a node with both coordinates is on the map', () => {
  assert.deepEqual(map.nodeLngLat(node('a', 'WELL', [-68.1, -38.9])), [-68.1, -38.9]);
  assert.equal(map.nodeLngLat(node('a', 'WELL', null)), null);
  assert.equal(map.nodeLngLat({ ...node('a', 'WELL', null), graphData: { geographicalPosition: { longitude: -60, latitude: null } } }), null);
  assert.equal(map.nodeLngLat({ ...node('a', 'WELL', null), graphData: null }), null);
  assert.equal(map.nodeLngLat(undefined), null);
  assert.equal(map.nodeLngLat(node('a', 'WELL', [Number.NaN, 0])), null);
  // 0, 0 is a real place, not "no position".
  assert.deepEqual(map.nodeLngLat(node('a', 'WELL', [0, 0])), [0, 0]);
});

test('the pipeline network (pipeline and its junction) is drawn apart from every other node', () => {
  assert.deepEqual([...map.PIPELINE_NETWORK_TYPES], ['PIPELINE', 'PIPELINE_CONECTION']);
  for (const spec of NODE_TYPE_SPECS) {
    const pipe = spec.type === 'PIPELINE' || spec.type === 'PIPELINE_CONECTION';
    assert.equal(map.isPipelineNetworkNode(spec.type), pipe, spec.type);
    assert.equal(map.markerShape(spec.type), pipe ? 'pipeline' : 'facility', spec.type);
  }
  assert.equal(map.isPipelineNetworkNode(undefined), false);
});

test('a connection is a run of pipeline when either end is part of the pipeline network, a plain link otherwise', () => {
  assert.equal(map.connectionKind('TREATMENT_PLANT', 'PIPELINE'), 'pipeline');
  assert.equal(map.connectionKind('PIPELINE', 'COMPRESSING_PLANT'), 'pipeline');
  assert.equal(map.connectionKind('PIPELINE', 'PIPELINE_CONECTION'), 'pipeline');
  assert.equal(map.connectionKind('PIPELINE_CONECTION', 'INDUSTRIAL_CONSUMPTION'), 'pipeline');
  assert.equal(map.connectionKind('WELL', 'GATHERING_NETWORK'), 'link');
  assert.equal(map.connectionKind('COMPRESSING_PLANT', 'GROUND_LIQUEFACTION_PLANT'), 'link');
  assert.equal(map.connectionKind('SEAPORT_TERMINAL', 'LNG_CAMER'), 'link');
  assert.equal(map.connectionDescription('pipeline', 'A', 'B'), 'Gasoducto: A → B');
  assert.equal(map.connectionDescription('link', 'A', 'B'), 'Conexión: A → B');
});

test('one line per connection with both ends placed, with its kind, its ends and whether an end was deleted', () => {
  const nodes = [
    node('w', 'WELL', [-68.5, -38.5]),
    node('g', 'GATHERING_NETWORK', [-68.4, -38.6]),
    node('t', 'TREATMENT_PLANT', [-68.3, -38.7]),
    node('p', 'PIPELINE', [-66, -37], { node: { state: 'REMOVED' } }),
    node('x', 'COMPRESSING_PLANT', null),
  ];
  const connections = [link('1', 'w', 'g'), link('2', 'g', 't'), link('3', 't', 'p'), link('4', 'p', 'x'), link('5', 'gone', 'w')];
  const { type, features } = map.connectionFeatures({ nodes, connections });
  assert.equal(type, 'FeatureCollection');
  // «4» has an end with no position and «5» an end that is not in the version: left out until placed.
  assert.deepEqual(features.map((f) => f.properties.id), ['1', '2', '3']);
  assert.deepEqual(features.map((f) => f.properties.kind), ['link', 'link', 'pipeline']);
  assert.deepEqual(features.map((f) => f.properties.removed), [false, false, true]);
  assert.deepEqual(features[0].properties, { id: '1', kind: 'link', removed: false, from: 'Nodo w', to: 'Nodo g' });
  for (const feature of features) assert.equal(feature.geometry.type, 'LineString');
  // Short connections stay one straight segment; their ends are the nodes.
  assert.deepEqual(features[0].geometry.coordinates, [[-68.5, -38.5], [-68.4, -38.6]]);
  assert.ok(features[2].geometry.coordinates.length > 2, 'a long run of pipe follows the curve of the Earth');
});

test('long connections follow the great circle: exact ends, points on the arc, no jump at the antimeridian', () => {
  const from = [-58.4, -34.6]; // Buenos Aires
  const to = [151.2, -33.9]; // Sydney
  const arc = map.greatCircle(from, to);
  assert.deepEqual(arc[0], from);
  assert.deepEqual(arc.at(-1), to.map((v, i) => (i === 0 ? arc.at(-1)[0] : v)));
  assert.ok(arc.length > 10 && arc.length <= 65, String(arc.length));
  // Every step is the same small angle, and the whole arc adds up to the distance between the ends.
  const total = map.angularDistance(from, to);
  const steps = arc.slice(1).map((p, i) => map.angularDistance(arc[i], p));
  assert.ok(Math.abs(steps.reduce((a, b) => a + b, 0) - total) < 1e-6);
  for (const step of steps) assert.ok(Math.abs(step - total / steps.length) < 1e-6);
  // The shortest way goes over the South Pole side and crosses the antimeridian without a 360° jump.
  for (let i = 1; i < arc.length; i++) assert.ok(Math.abs(arc[i][0] - arc[i - 1][0]) < 180, JSON.stringify([arc[i - 1], arc[i]]));
  assert.ok(Math.abs(((arc.at(-1)[0] % 360) + 360) % 360 - (to[0] + 360) % 360) < 1e-9);
  assert.ok(Math.min(...arc.map((p) => p[1])) < -60, 'the arc bends towards the pole');
  // Quarter of the Equator: 90°.
  assert.ok(Math.abs(map.angularDistance([0, 0], [90, 0]) - 90) < 1e-9);
  assert.deepEqual(map.greatCircle([10, 10], [10.2, 10.1]), [[10, 10], [10.2, 10.1]]);
});

test('unplaced nodes are listed (deleted ones aside) and the bounds frame every placed node', () => {
  const nodes = [
    node('a', 'WELL', [-70, -40]),
    node('b', 'PIPELINE', [-60, -30]),
    node('c', 'TREATMENT_PLANT', null),
    node('d', 'WELL', null, { node: { state: 'REMOVED' } }),
  ];
  assert.deepEqual(map.unplacedNodes(nodes).map((n) => n.id), ['c']);
  assert.deepEqual(map.nodeBounds(nodes), [[-70, -40], [-60, -30]]);
  assert.equal(map.nodeBounds([node('c', 'WELL', null)]), null);
  assert.equal(map.findConnection({ connections: [link('1', 'a', 'b')] }, '1').id, '1');
  assert.equal(map.findConnection({ connections: [link('1', 'a', 'b')] }, '2'), null);
  assert.equal(map.findConnection({ connections: [link('1', 'a', 'b')] }, null), null);
});

test('a node created on the map goes under the diagram\'s nodes, never on top of one', () => {
  assert.deepEqual(map.diagramPositionForMapNode([]), { x: 120, y: 120 });
  assert.deepEqual(map.diagramPositionForMapNode([node('a', 'WELL', [0, 0])]), { x: 120, y: 120 });
  const nodes = [
    node('a', 'WELL', null, { graph: { x: 100, y: 100 } }),
    node('b', 'WELL', null, { graph: { x: 400, y: 300 } }),
  ];
  const at = map.diagramPositionForMapNode(nodes);
  assert.ok(at.y >= 300 + NODE_SIZE.height, JSON.stringify(at));
  for (const other of nodes.map((n) => n.graphData.graphPosition)) {
    const apart = at.x + NODE_SIZE.width <= other.x || other.x + NODE_SIZE.width <= at.x || at.y + NODE_SIZE.height <= other.y || other.y + NODE_SIZE.height <= at.y;
    assert.ok(apart, JSON.stringify({ at, other }));
  }
});

test('models keep their size on screen: metres per pixel halve with each zoom level and shrink towards the poles', () => {
  const equator = map.metersPerPixel(0, 0);
  assert.ok(Math.abs(equator - 78271.517) < 0.01, String(equator));
  assert.ok(Math.abs(map.metersPerPixel(1, 0) - equator / 2) < 1e-6);
  assert.ok(Math.abs(map.metersPerPixel(0, 60) - equator / 2) < 1e-6);
  // Smaller on the whole globe, full size from a region's zoom, never under a 24px target (WCAG 2.5.8).
  assert.equal(map.modelFootprintPx(0), map.MODEL_FOOTPRINT_MIN_PX);
  assert.equal(map.modelFootprintPx(3), map.MODEL_FOOTPRINT_MIN_PX);
  assert.equal(map.modelFootprintPx(6), map.MODEL_FOOTPRINT_PX);
  assert.equal(map.modelFootprintPx(18), map.MODEL_FOOTPRINT_PX);
  assert.ok(map.modelFootprintPx(4.5) > map.MODEL_FOOTPRINT_MIN_PX && map.modelFootprintPx(4.5) < map.MODEL_FOOTPRINT_PX);
  for (let zoom = 0; zoom <= 20; zoom += 0.5) assert.ok(map.modelFootprintPx(zoom) >= 24, String(zoom));
  assert.ok(map.MODEL_SELECTED_SCALE > 1);
  assert.ok(map.GLOBE_PITCH > 0 && map.GLOBE_PITCH <= 60);
  assert.deepEqual(map.MAP_PROJECTION_LABELS, { mercator: '2D', globe: '3D' });
});

test('model heights are in the unit the projection reads: metres on the globe, mercator units on the flat map', () => {
  const perMeter = 2.5e-8; // mercator units per metre, about Argentina's latitude
  // Whole globe: metres, unchanged.
  assert.equal(map.shaderHeight(100, perMeter, 1), 100);
  assert.equal(map.shaderHeight(100, perMeter, 0.9995), 100);
  // Flat map (zoomed in far): the height must be in mercator units like x and y, or the model is a giant column.
  assert.ok(Math.abs(map.shaderHeight(100, perMeter, 0) - 100 * perMeter) < 1e-12);
  // In between, the shader mixes the flat and globe results with the transition: the mix of both must land on 100 m.
  for (const t of [0.1, 0.5, 0.9]) {
    const e = map.shaderHeight(100, perMeter, t);
    const mixed = (1 - t) * (e / perMeter) + t * e; // metres read from the flat part and from the globe part
    assert.ok(Math.abs(mixed - 100) < 1e-6, `${t}: ${mixed}`);
  }
  // A negative or over-range transition never gives a negative or infinite height.
  assert.ok(Number.isFinite(map.shaderHeight(100, perMeter, -0.2)) && map.shaderHeight(100, perMeter, -0.2) >= 0);
  assert.equal(map.shaderHeight(0, perMeter, 0.4), 0);
});

test('a model stored relative to its own position keeps its shape at deep zoom (translated projection matrix)', () => {
  // Column-major mercator → clip matrix: scale 2^20 on x, y, z and a shift, like a deeply zoomed camera.
  const scale = 2 ** 20;
  const m = new Float64Array(16);
  m[0] = m[5] = m[10] = scale;
  m[15] = 1;
  m[12] = -0.3 * scale;
  m[13] = -0.45 * scale;
  const ox = Math.fround(0.28733344), oy = 0.52150321;
  const t = map.translatedMatrix(m, ox, oy);
  assert.equal(t.length, 16);
  // A vertex 3 m east of the node (7.5e-8 mercator units) lands where matrix × absolute position puts it.
  const dx = 7.5e-8;
  const viaTranslated = t[0] * dx + t[12];
  const viaAbsolute = m[0] * (ox + dx) + m[12];
  assert.ok(Math.abs(viaTranslated - viaAbsolute) < 1e-3, `${viaTranslated} vs ${viaAbsolute}`);
  // The matrix itself is untouched, and the linear part is the same.
  assert.equal(m[12], -0.3 * scale);
  for (const i of [0, 5, 10, 15]) assert.equal(t[i], m[i]);
  // Absolute float32 coordinates cannot tell 0.4 m from nothing (the step near 0.29 is about 1.2 m); relative ones can.
  const small = 1e-8;
  assert.equal(Math.fround(ox + small), Math.fround(ox));
  assert.notEqual(Math.fround(small), 0);
});

test('the 3D view opens tilted and pulled back from the 2D framing, so the globe reads as a whole', () => {
  assert.equal(map.GLOBE_PITCH, 60);
  assert.equal(map.globeEntryZoom(6), 6 - map.GLOBE_ENTRY_ZOOM_OUT);
  assert.equal(map.globeEntryZoom(9), 9 - map.GLOBE_ENTRY_ZOOM_OUT);
  // Never so far out that the chain is a few pixels.
  assert.equal(map.globeEntryZoom(3.2), map.GLOBE_ENTRY_MIN_ZOOM);
  assert.equal(map.globeEntryZoom(0), map.GLOBE_ENTRY_MIN_ZOOM);
  // The camera comes from the nodes' bounds, with the same padding as the 2D framing, and faces north.
  assert.match(mapView, /map\.cameraForBounds\(bounds, \{ padding: fitPadding\(\), maxZoom: FIT_MAX_ZOOM \}\)/);
  assert.match(mapView, /map\.fitBounds\(bounds, \{ padding: fitPadding\(\), maxZoom: FIT_MAX_ZOOM, duration: 0 \}\)/);
});

test('flat markers: a round badge for a facility, a diamond for the pipeline network, the name when asked', () => {
  const render = (n, props = {}) => renderToStaticMarkup(React.createElement(MapMarker, {
    node: n, color: '#3b86b8', selected: false, showLabel: false, variant: 'flat', ringColor: '#000000', ...props,
  }));
  const well = render(node('w', 'WELL', [0, 0]));
  assert.match(well, /rounded-full/);
  assert.doesNotMatch(well, /rotate-45/);
  const pipe = render(node('p', 'PIPELINE', [0, 0]));
  assert.match(pipe, /rotate-45/);
  assert.doesNotMatch(pipe, /rounded-full/);
  assert.match(well, /background-color:#3b86b8/);
  assert.doesNotMatch(well, /Nodo w/);
  assert.match(render(node('w', 'WELL', [0, 0]), { showLabel: true }), />Nodo w</);
  assert.match(render(node('w', 'WELL', [0, 0]), { selected: true }), /box-shadow:0 0 0 3px #000000/);
  const removed = render(node('w', 'WELL', [0, 0], { node: { state: 'REMOVED' } }), { showLabel: true });
  assert.match(removed, /opacity-50/);
  assert.match(removed, /border-style:dashed/);
  assert.match(removed, /line-through/);
  // In 3D the model is the picture: the marker only rings its base.
  const model = render(node('w', 'WELL', [0, 0]), { variant: 'model' });
  assert.match(model, /rounded-\[50%\]/);
  assert.doesNotMatch(model, /<svg/);
});

test('the key explains every element, lists the unplaced nodes and folds behind «Referencias»', () => {
  const props = { theme: 'light', open: true, onOpenChange() {}, unplaced: [node('c', 'TREATMENT_PLANT', null)], canEdit: true, onSelectNode() {}, selectedNodeId: null };
  const open = renderToStaticMarkup(React.createElement(MapLegend, props));
  for (const text of ['Nodo (instalación)', 'Nodo de gasoducto', 'Gasoducto (tramo)', 'Conexión (sentido del flujo)', 'Extracción y tratamiento', 'Transporte', 'Licuefacción y exportación', 'Consumo', 'Sin ubicación (1)', 'Nodo c']) {
    assert.ok(open.includes(text), text);
  }
  assert.match(open, /aria-expanded="true"/);
  assert.match(open, /Elegí uno y hacé clic en el mapa para ubicarlo/);
  const readOnly = renderToStaticMarkup(React.createElement(MapLegend, { ...props, canEdit: false }));
  assert.doesNotMatch(readOnly, /hacé clic en el mapa para ubicarlo/);
  const closed = renderToStaticMarkup(React.createElement(MapLegend, { ...props, open: false }));
  assert.match(closed, /aria-expanded="false"/);
  assert.doesNotMatch(closed, /Nodo de gasoducto/);
  assert.match(closed, />Referencias</);
  // On a narrow map, only its icon (the name stays for assistive technology and as a tooltip).
  const narrow = renderToStaticMarkup(React.createElement(MapLegend, { ...props, open: false, iconOnly: true }));
  assert.match(narrow, /<span class="sr-only">Referencias<\/span>/);
  assert.match(narrow, /title="Referencias"/);
});

test('the map draws pipelines and links with their own layers, arrows and a 3D layer, and offers the diagram\'s actions', () => {
  // Pipes: casing + fill + sheen; links: dashed; both with arrows along the flow.
  for (const layer of ['pipeCasing', 'pipeFill', 'pipeSheen', 'links', 'arrows', 'hit', 'selected']) {
    assert.match(mapView, new RegExp(`id: LAYER\\.${layer},`), layer);
  }
  assert.match(mapView, /'line-dasharray': \[2, 1\.5\]/);
  assert.match(mapView, /'symbol-placement': 'line'/);
  assert.match(mapView, /new NodeModelsLayer\(LAYER\.models, \(\) => setModelsFailed\(true\)\)/);
  // The basemap is muted with its own paint, not a filter over the canvas (that would grey the pipes and models).
  assert.doesNotMatch(mapView, /style\.filter/);
  // Same actions as the diagram, under the same permissions (checked again by the page).
  assert.match(editor, /<MapView[\s\S]*?onEditNode=\{openEditNode\}\s+onRequestDelete=\{setPendingDeletion\}\s+onCreateAt=\{openCreateAtGeo\}\s+connecting=\{!!connectingFrom\}\s+canEdit=\{canEdit\}\s+canEditConnections=\{canEditConnections\}/);
  assert.match(mapView, /if \(canEditConnectionsRef\.current\) onRequestDeleteRef\.current\?\.\(\{ nodeIds: \[\], connectionIds: \[hit\] \}\);/);
  assert.match(mapView, /\(ev\.key === 'Delete' \|\| ev\.key === 'Backspace'\) && canEditRef\.current/);
  // The flat map does not tilt; the 3D view tilts and can rotate.
  assert.match(mapView, /map\.dragRotate\.enable\(\);[\s\S]*?map\.easeTo\(\{ \.\.\.globeCamera\(\), pitch: GLOBE_PITCH, bearing: 0, duration \}\);/);
  assert.match(mapView, /map\.dragRotate\.disable\(\);[\s\S]*?map\.easeTo\(\{ pitch: 0, bearing: 0, duration \}\);/);
});
