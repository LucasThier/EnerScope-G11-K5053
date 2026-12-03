import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * The value-chain editor, paso 2e: no fixed palette; «Agregar nodo» opens a
 * menu of the 12 node types, grouped along the value chain, and choosing one
 * opens the create form on that type; the double click keeps its point; the
 * canvas controls sit where option C of the mock-up puts them; the top bar
 * carries no title. Real window sizes, keyboard and focus:
 * canvasLayout-browser.mjs and valueChainEditor-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');
const menuSource = source('components/editor/NodeTypeMenu.tsx');
const canvasSource = source('components/editor/DiagramCanvas.tsx');
const mapSource = source('components/editor/MapView.tsx');

const route = { pathname: '/editor' };
const load = createLoader((name) => {
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  if (name === 'react-router-dom') {
    return {
      Link: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children),
      useLocation: () => route,
      useMatch: () => null,
    };
  }
  if (name.endsWith('/useActiveProject')) return { PROJECT_ROUTE_PATTERN: '/projects/:projectId/*', useActiveProject: () => ({ projects: [] }) };
  if (name.endsWith('/useSidebar')) return { useSidebar: () => ({ isFixed: true, isVisible: true, menuId: 'm', menuButtonRef: null, toggle() {} }) };
  if (name.endsWith('/Logo')) return { Logo: () => null };
  if (name.endsWith('/ProjectSwitcher')) return { ProjectSwitcher: () => null };
  if (name.endsWith('/UserMenu')) return { UserMenu: () => null };
  if (name.endsWith('/useProjectAccessCache')) return { useProjectAccessCache: () => ({ state: { projectId: null, loaded: false, access: null, error: null, forbidden: false } }) };
  return undefined;
});
const { NODE_TYPE_SPECS, NODE_TYPE_GROUPS, VERTICAL_LABELS } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const layout = load(resolve(root, 'components/editor/canvasLayout.ts'));
const { NodeTypeMenu, NodeTypeMenuList, NODE_TYPE_MENU_LABEL, CANVAS_BOUNDS_ATTRIBUTE } = load(resolve(root, 'components/editor/NodeTypeMenu.tsx'));
const navItems = load(resolve(root, 'components/layout/navItems.tsx'));
const { TopBar } = load(resolve(root, 'components/layout/TopBar.tsx'));

const renderList = () => renderToStaticMarkup(React.createElement(NodeTypeMenuList, { id: 'm', onPick() {} }));
const rectAt = ({ x, y }) => ({ x, y, ...layout.NODE_SIZE });
const clear = (a, b, gap) =>
  a.x + a.width + gap <= b.x || b.x + b.width + gap <= a.x || a.y + a.height + gap <= b.y || b.y + b.height + gap <= a.y;
const canvas = (left, width, top = 64, height = 700) => ({ left, top, right: left + width, bottom: top + height });

test('the menu groups hold all 12 node types once each, in the order of the value chain', () => {
  assert.deepEqual(
    NODE_TYPE_GROUPS.map((g) => [g.label, g.specs.map((s) => s.type)]),
    [
      ['Extracción y tratamiento', ['WELL', 'GATHERING_NETWORK', 'TREATMENT_PLANT']],
      ['Transporte', ['PIPELINE', 'PIPELINE_CONECTION', 'COMPRESSING_PLANT']],
      ['Licuefacción y exportación', ['GROUND_LIQUEFACTION_PLANT', 'FLNG_UNIT', 'SEAPORT_TERMINAL', 'LNG_CAMER']],
      ['Consumo', ['INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION']],
    ],
  );
  const grouped = NODE_TYPE_GROUPS.flatMap((g) => g.specs.map((s) => s.type));
  assert.equal(NODE_TYPE_SPECS.length, 12);
  assert.equal(new Set(grouped).size, grouped.length, 'a type is repeated');
  assert.deepEqual([...grouped].sort(), NODE_TYPE_SPECS.map((s) => s.type).sort(), 'a type is missing');
});

test('every category belongs to exactly one group, so a new node type cannot be left out', () => {
  const verticals = NODE_TYPE_GROUPS.flatMap((g) => g.verticals);
  assert.equal(new Set(verticals).size, verticals.length);
  assert.deepEqual([...verticals].sort(), Object.keys(VERTICAL_LABELS).sort());
  for (const group of NODE_TYPE_GROUPS) assert.ok(group.specs.length > 0, group.label);
});

test('the open menu lists the 12 types once each, with icon and full name, in named groups', () => {
  const html = renderList();
  assert.match(html, new RegExp(`^<ul id="m" role="menu" aria-label="${NODE_TYPE_MENU_LABEL}"`));
  const items = [...html.matchAll(/role="menuitem" data-node-type="([A-Z_]+)"/g)].map((m) => m[1]);
  assert.equal(items.length, 12);
  assert.equal(new Set(items).size, 12, 'a type is repeated');
  assert.deepEqual([...items].sort(), NODE_TYPE_SPECS.map((s) => s.type).sort(), 'a type is missing');
  for (const spec of NODE_TYPE_SPECS) assert.ok(html.includes(`<span class="min-w-0 flex-1">${spec.label}</span>`), spec.label);
  // One group per stretch of the chain, named by its heading.
  const groups = [...html.matchAll(/<ul role="group" aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(groups.length, NODE_TYPE_GROUPS.length);
  for (const [index, group] of NODE_TYPE_GROUPS.entries()) {
    assert.ok(html.includes(`<p id="${groups[index]}" class="px-3 pb-0.5 pt-1.5 text-xs font-semibold text-ink-500">${group.label}</p>`), group.label);
  }
  // Icons in the category colour, decorative; nothing is cut.
  assert.equal((html.match(/aria-hidden="true" class="flex h-6 w-6/g) ?? []).length, 12);
  assert.equal((html.match(/style="background:#/g) ?? []).length, 12);
  assert.doesNotMatch(html, /truncate|text-ellipsis|draggable/);
});

test('the items are 40px targets (44px under 768px) with a visible focus ring, in theme tokens only, and the menu scrolls inside', () => {
  const html = renderList();
  assert.equal((html.match(/class="flex w-full min-h-control-compact max-md:min-h-11 /g) ?? []).length, 12);
  assert.equal((html.match(/focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-inset/g) ?? []).length, 12);
  for (const token of ['bg-raised', 'border-ink-100', 'shadow-float', 'overflow-y-auto', 'hover:bg-nav-hover', 'text-ink-700']) {
    assert.ok(html.includes(token), token);
  }
  // Opens upwards from the bottom middle, centred on its button.
  assert.match(html, /absolute bottom-full left-1\/2 z-40 mb-3 w-72/);
  assert.doesNotMatch(menuSource, /#[0-9a-f]{3,6}\b|\b(?:w|h|text|p[xy]?|m[bt]?)-\[\d+px\]/i);
  assert.match(renderToStaticMarkup(React.createElement(NodeTypeMenuList, { id: 'm', onPick() {}, maxHeight: 300 })), /style="max-height:300px"/);
});

test('the «Agregar nodo» button is a closed 40px menu button until it is used', () => {
  const html = renderToStaticMarkup(React.createElement(NodeTypeMenu, { onPick() {} }));
  assert.match(html, /^<div class="relative"><button type="button" class="[^"]*h-control-compact[^"]*" aria-haspopup="menu" aria-expanded="false">/);
  assert.match(html, />Agregar nodo<\/button><\/div>$/);
  assert.doesNotMatch(html, /role="menu"|aria-controls/);
  assert.match(renderToStaticMarkup(React.createElement(NodeTypeMenu, { onPick() {}, disabled: true })), /disabled=""/);
  // On a narrow map only the «+» shows; the name stays for assistive technology and as a tooltip.
  const narrow = renderToStaticMarkup(React.createElement(NodeTypeMenu, { onPick() {}, iconOnly: true }));
  assert.match(narrow, /title="Agregar nodo"/);
  assert.match(narrow, /<span class="sr-only">Agregar nodo<\/span><\/button>/);
  assert.match(editor, /<NodeTypeMenu onPick=\{handlePickType\} disabled=\{busy\} iconOnly=\{mode === 'map' && mapToolsNarrow\} \/>/);
});

test('the menu walks with the arrows, Home and End, and closes with Escape (focus back), Tab or a click outside', () => {
  // A click, Enter or space (native button) opens it on the first type; ArrowUp/ArrowDown on the button too.
  assert.match(menuSource, /onClick=\{\(\) => \{\s+openAtRef\.current = 'first';\s+setOpen\(!open\);/);
  assert.match(menuSource, /event\.key !== 'ArrowDown' && event\.key !== 'ArrowUp'\) return;/);
  assert.match(menuSource, /items\[openAtRef\.current === 'last' \? items\.length - 1 : 0\]\?\.focus\(\);/);
  for (const [key, call] of [['ArrowDown', 'focusItem\\(current \\+ 1\\)'], ['ArrowUp', 'focusItem\\(current - 1\\)'], ['Home', 'focusItem\\(0\\)'], ['End', 'focusItem\\(-1\\)']]) {
    assert.match(menuSource, new RegExp(`case '${key}':\\s+event\\.preventDefault\\(\\);\\s+${call};`), key);
  }
  // Wraps around at both ends.
  assert.match(menuSource, /items\[\(\(index % count\) \+ count\) % count\]\?\.focus\(\);/);
  assert.match(menuSource, /case 'Escape':\s+event\.preventDefault\(\);[\s\S]*?event\.stopPropagation\(\);\s+close\(true\);/);
  assert.match(menuSource, /if \(refocus\) triggerRef\.current\?\.focus\(\);/);
  assert.match(menuSource, /case 'Tab':\s+close\(false\);/);
  // Capture phase, as the canvas's pan handler stops the event before it bubbles.
  assert.match(menuSource, /!wrapRef\.current\.contains\(event\.target as Node\)\) setOpen\(false\)/);
  assert.match(menuSource, /addEventListener\('pointerdown', onPointerDown, true\)/);
  // Choosing a type closes the menu without taking the focus back: the form takes it.
  assert.match(menuSource, /onPick=\{\(type\) => \{\s+close\(false\);\s+onPick\(type\);/);
});

test('choosing a type opens the create form on it, in the docked panel, with the focus on its first field', () => {
  assert.match(editor, /<NodeTypeMenu onPick=\{handlePickType\} disabled=\{busy\} iconOnly=\{mode === 'map' && mapToolsNarrow\} \/>/);
  assert.match(
    editor,
    /const handlePickType = useCallback\(\s+\(type: NodeType\) => \{\s+if \(!canEdit\) return;\s+guardPanel\(\(\) => \{\s+if \(mode === 'map'\) \{[\s\S]*?\} else \{\s+setCreatePos\(newNodePosition\(\)\);\s+setCreateGeo\(null\);\s+\}\s+setCreateType\(type\);\s+setPanelMode\('create'\);/,
  );
  assert.match(editor, /mode="create"[\s\S]*?initialType=\{createType \?\? undefined\}/);
  // The node is only created when the form is sent, at the position worked out when the type was chosen.
  // On the map it also carries the point of the Earth it was asked for (the middle of the map, or the double click).
  assert.match(editor, /onSubmit=\{\(spec, base, typeFields\) =>\s+addNode\(spec, base, typeFields, createPos\.x, createPos\.y, createGeo \?\? undefined\)/);
  assert.match(editor, /setCreatePos\(diagramPositionForMapNode\(diagramRef\.current\?\.nodes \?\? \[\]\)\);\s+setCreateGeo\(mapCenterRef\.current\?\.\(\) \?\? null\);/);
  assert.match(source('components/editor/NodeFormPanel.tsx'), /useState<NodeType>\(initial\?\.type \?\? initialType \?\? 'WELL'\)/);
  assert.match(source('components/editor/NodeFormPanel.tsx'), /querySelector<HTMLElement>\('input:not\(:disabled\), select:not\(:disabled\), textarea:not\(:disabled\)'\)\s+\?\.focus\(\);/);
});

test('closing the form drops it without creating, asking first, and gives the focus back to «Agregar nodo»', () => {
  // The form's footer has the only «Cancelar»: the bottom row keeps «Agregar nodo» while the form is open.
  assert.doesNotMatch(editor, /cancelCreate|Cancelar\s+<\/Button>/);
  assert.match(editor, /function closeForm\(\) \{[\s\S]*?guardPanel\(\(\) => \{\s+closePanel\(\);\s+if \(from === 'create'\)/);
  assert.match(editor, /mode="create"[\s\S]*?onClose=\{closeForm\}/);
  // «Agregar nodo» is waited for while the save ends (diagram and map); the view takes the focus only without it.
  assert.match(editor, /bottomRowRef\.current\?\.querySelector<HTMLElement>\('button\[aria-haspopup="menu"\]:not\(:disabled\)'\) \?\?\s+canvasWrapRef\.current\?\.querySelector/);
  // Picking a type again starts a new form, even with one already open.
  assert.match(editor, /<NodeFormPanel\s+key=\{createRequest\}\s+mode="create"/);
  assert.equal((editor.match(/setCreateRequest\(\(request\) => request \+ 1\)/g) ?? []).length, 3);
  assert.doesNotMatch(editor, /toggleCreate/);
});

test('the double click keeps its point and opens the form on the type selector; the palette and its drag are gone', () => {
  assert.match(editor, /const openCreateAt = useCallback\(\s+\(flowX: number, flowY: number\) => \{\s+if \(!canEdit\) return;\s+guardPanel\(\(\) => \{\s+setCreatePos\(\{ x: flowX, y: flowY \}\);\s+setCreateGeo\(null\);\s+setCreateType\(null\);/);
  // On the map the double click keeps its point of the Earth.
  assert.match(editor, /const openCreateAtGeo = useCallback\(\s+\(longitude: number, latitude: number\) => \{\s+if \(!canEdit\) return;[\s\S]*?setCreateGeo\(\[longitude, latitude\]\);\s+setCreateType\(null\);/);
  assert.match(editor, /onCreateAt=\{openCreateAtGeo\}/);
  assert.match(editor, /onCreateAt=\{\(flowX, flowY\) => openCreateAt\(flowX, flowY\)\}/);
  assert.equal(existsSync(resolve(root, 'components/editor/NodePalette.tsx')), false);
  // No drag and drop handler is left: only React Flow's own node drag.
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  const all = walk(root).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
  assert.doesNotMatch(all, /NodePalette|NODE_DRAG_TYPE|onDropNode|dataTransfer|onDragOver|onDrop=|draggable=\{|paletteCollapsed|valueChainPaletteCollapsed/);
  assert.doesNotMatch(canvasSource, /palette/i);
});

test('the menu shows only to who may edit, in the diagram and on the map, and never while the permissions load', () => {
  assert.match(editor, /const canAddNode = Boolean\(versionId && diagram\) && canEdit;/);
  assert.match(editor, /\{canAddNode && \(\s+<ToolCard>\s+<NodeTypeMenu /);
  assert.equal((editor.match(/<NodeTypeMenu\b/g) ?? []).length, 1);
  // canEdit is false while /access loads or failed (editorPermissions.test.mjs).
  assert.match(source('utils/editorPermissions.ts'), /canEdit/);
});

test('a node chosen from the menu lands in the middle of the canvas between the two tool rows, clear of the panel', () => {
  // 1440×800: canvas 1200×736 at 240/64; the docked panel, not open yet, will take 360px.
  const area = layout.newNodeArea(canvas(240, 1200, 64, 736), { placement: 'docked', open: false });
  assert.deepEqual(area, { left: 252, right: 1068, top: 136, bottom: 728 });
  assert.deepEqual(layout.areaCenter(area), { x: 660, y: 432 });
  // A 218×96 card (NODE_SIZE) centred on that point, when it is free.
  assert.deepEqual(layout.placeNewNode({ x: 500, y: 300 }, []), { x: 391, y: 252 });
  assert.deepEqual(layout.placeNewNode({ x: 500, y: 300 }, [rectAt({ x: 2000, y: 2000 })]), { x: 391, y: 252 });
  assert.match(editor, /const area = newNodeArea\(rect, \{ placement: panelPlacement, open: panelOpen \}\);\s+return placerRef\.current\(areaCenter\(area\)\) \?\? fallback;/);
  assert.match(canvasSource, /placeNewNode\(instance\.screenToFlowPosition\(screenPoint\), occupied\)/);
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
  const second = layout.placeNewNode({ x: 500, y: 300 }, [rectAt({ x: 391, y: 252 })]);
  assert.ok(Math.hypot(second.x - 391, second.y - 252) <= layout.NODE_SIZE.width + layout.NEW_NODE_GAP, JSON.stringify(second));
});

test('the open menu grows up to the top tool row and scrolls inside past it', () => {
  // 1280×720: the canvas starts at 64; the button's top is 40 + 6 + 1 + 12 above the bottom (720 − 59 = 661).
  assert.equal(layout.addMenuMaxHeight(661, 64), 661 - 12 - (64 + 72));
  assert.equal(layout.addMenuMaxHeight(661, 64), 513);
  // Never shorter than a few types.
  assert.equal(layout.addMenuMaxHeight(300, 64), layout.ADD_MENU_MIN_HEIGHT);
  assert.equal(layout.ADD_MENU_GAP, 12);
  assert.match(menuSource, /closest\(`\[\$\{CANVAS_BOUNDS_ATTRIBUTE\}\]`\)/);
  assert.equal(CANVAS_BOUNDS_ATTRIBUTE, 'data-canvas-bounds');
  assert.match(editor, /<div ref=\{canvasWrapRef\} data-canvas-bounds="" className="relative min-h-0 min-w-0 flex-1">/);
});

test('every canvas control sits where option C of the mock-up puts it', () => {
  assert.deepEqual(layout.CANVAS_CONTROL_SLOTS, {
    version: 'top-left',
    view: 'top-center',
    help: 'top-right',
    zoom: 'bottom-left',
    addNode: 'bottom-center',
    minimap: 'bottom-right',
    mapZoom: 'bottom-left',
    projection: 'bottom-center',
  });
  // Top row: version, view, help, in that order, each in its column.
  const slots = [...editor.matchAll(/data-slot=\{CANVAS_CONTROL_SLOTS\.(\w+)\}/g)].map((m) => m[1]);
  assert.deepEqual(slots, ['version', 'view', 'help']);
  assert.match(editor, /<div data-slot=\{CANVAS_CONTROL_SLOTS\.version\} className=\{TOOL_ROW_CELLS\.version\}>\s+<ToolCard className="min-w-0 max-w-full">\s+<div[^>]*>\s+<label htmlFor=\{versionSelectId\}/);
  assert.match(editor, /<div data-slot=\{CANVAS_CONTROL_SLOTS\.view\} className=\{TOOL_ROW_CELLS\.view\}>\s+<ToolCard>\s+<SegmentedControl label="Vista"/);
  assert.match(editor, /<div data-slot=\{CANVAS_CONTROL_SLOTS\.help\} className=\{TOOL_ROW_CELLS\.help\}>[\s\S]*?<CanvasHelp/);
  // Bottom row: «Agregar nodo» in the diagram; on the map the 2D/3D projection and «Agregar nodo» beside it, centred
  // left of an overlaying panel.
  assert.match(editor, /data-slot=\{mode === 'diagram' \? CANVAS_CONTROL_SLOTS\.addNode : CANVAS_CONTROL_SLOTS\.projection\}\s+className="pointer-events-none absolute bottom-0 left-0 z-30 flex justify-center gap-2 p-3"\s+style=\{\{ right: rightInset \}\}/);
  assert.match(editor, /\{mode === 'map' && \(\s+<ToolCard>\s+<SegmentedControl\s+label="Proyección"[\s\S]*?\)\}\s+\{canAddNode && \(/);
  // Zoom at the bottom left in the diagram and on the map; «Minimapa» at the bottom right.
  assert.match(canvasSource, /<Controls fitViewOptions=\{buttonFitOptions\} showInteractive=\{false\} position=\{CANVAS_CONTROL_SLOTS\.zoom\} className=\{ZOOM_CONTROLS_CLASSES\} \/>/);
  assert.match(mapSource, /addControl\(new maplibregl\.NavigationControl\(\), CANVAS_CONTROL_SLOTS\.mapZoom\)/);
  assert.match(canvasSource, /style=\{\{ right: MINIMAP_MARGIN\.right \+ rightInset \}\}\s+className=\{\s+'absolute bottom-3/);
});

test('on a wide canvas the side columns of the top row never shrink below their content, so the middle moves aside instead of overlapping', () => {
  assert.ok(layout.TOOL_ROW_GRID.split(' ').includes('@min-[600px]:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)]'));
  assert.match(editor, /className=\{`items-start p-3 \$\{TOOL_ROW_GRID\}`\}/);
  // The tab order: top row, then «Agregar nodo», then the canvas, then the panel.
  const order = ['<SegmentedControl label="Vista"', '<CanvasHelp', '<NodeTypeMenu', '<DiagramCanvas', '<NodeSidePanel'].map((s) => editor.indexOf(s));
  assert.ok(order.every((index, i) => index > 0 && (i === 0 || index > order[i - 1])), JSON.stringify(order));
  // On a wide canvas both rows are 72px deep: the first fit, the reveal and new nodes keep clear of them.
  assert.equal(layout.CANVAS_BOTTOM_CLEARANCE, 72);
  // The fit keeps 4px less than that, and always more than the cards take (inset and card, 66px).
  assert.deepEqual(layout.fitViewOptions().padding, { top: '68px', right: '24px', bottom: '68px', left: '24px' });
  assert.ok(layout.CANVAS_TOOLS_CLEARANCE - layout.FIT_CLEARANCE_TRIM > layout.CANVAS_TOOLS_INSET + layout.CANVAS_TOOLS_HEIGHT);
});

test('the top bar has no title on this screen: it is the same bar as on Inicio', () => {
  assert.equal('topBarTitleFor' in navItems, false);
  const bar = (pathname) => {
    route.pathname = pathname;
    return renderToStaticMarkup(React.createElement(TopBar));
  };
  assert.doesNotMatch(bar('/editor'), /<h1\b|Cadena de valor|<a href="\/projects/);
  assert.equal(bar('/editor'), bar('/app'));
});

test('under 600px of canvas the top row takes two lines, and what keeps clear of it moves down with it', () => {
  assert.equal(layout.TOOL_ROW_STACK_BELOW, 600);
  // The classes repeat the number the geometry uses.
  assert.ok(layout.TOOL_ROW_GRID.startsWith('grid grid-cols-[minmax(0,1fr)_auto] gap-3 '));
  assert.ok(layout.TOOL_ROW_GRID.includes(`@min-[${layout.TOOL_ROW_STACK_BELOW}px]:`));
  assert.ok(source('components/editor/CanvasHelp.tsx').includes(`@max-[${layout.TOOL_ROW_STACK_BELOW - 1}px]:`));
  // The version takes the whole first line and may shrink; Diagrama/Mapa and the «?» share the second.
  assert.deepEqual(layout.TOOL_ROW_CELLS, {
    version: 'col-span-2 flex min-w-0 justify-start md:ml-3 @min-[600px]:col-span-1',
    view: 'flex justify-start @min-[600px]:justify-center',
    help: 'flex justify-end',
  });
  assert.match(editor, /<div className="@container pointer-events-none absolute inset-x-0 top-0 z-30">/);
  for (const [width, stacked] of [[0, false], [320, true], [375, true], [599, true], [600, false], [768, false], [1040, false]]) {
    assert.equal(layout.toolsStacked(width), stacked, String(width));
    const top = stacked ? 138 : 72;
    assert.equal(layout.topClearance(width), top, String(width));
    assert.equal(layout.fitViewOptions(width).padding.top, `${top - 4}px`);
    assert.equal(layout.initialFitViewOptions(width).padding.top, `${top - 4}px`);
    assert.equal(layout.revealArea({ width, height: 700 }).top, top);
    assert.equal(layout.addMenuMaxHeight(661, 64, width), 661 - 12 - (64 + top));
  }
  // A docked panel never leaves the canvas narrow enough to stack the row.
  assert.ok(layout.MIN_DOCKED_CANVAS >= layout.TOOL_ROW_STACK_BELOW);
});

test('on a narrow canvas «Minimapa» is only its icon, still named, and 40px both ways', () => {
  assert.match(canvasSource, /inline-flex h-10 min-w-10 items-center justify-center/);
  assert.match(canvasSource, /toolsStacked\(canvasWidth\) \? 'sr-only' : undefined\}>Minimapa</);
});
