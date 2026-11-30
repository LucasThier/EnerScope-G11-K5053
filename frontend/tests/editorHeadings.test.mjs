// The editor's headings: one h1 (the page's, over the canvas, naming its <main>), then the canvas help's and the node panels' h2, and the form's
// sections as h3, with no level skipped. Rendered to static markup; sizes in a browser: topBarHeadings-browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader((name) => {
  if (name === 'react-router-dom') {
    return {
      Link: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children),
      useLocation: () => ({ pathname: '/editor' }),
    };
  }
  if (name.endsWith('/useTheme')) return { useTheme: () => ({ resolved: 'light' }) };
  if (name.endsWith('/useSidebar')) return { useSidebar: () => ({ isFixed: true, isVisible: true, menuId: 'm', menuButtonRef: null, toggle() {} }) };
  if (name.endsWith('/Logo')) return { Logo: () => null };
  if (name.endsWith('/ProjectSwitcher')) return { ProjectSwitcher: () => null };
  if (name.endsWith('/UserMenu')) return { UserMenu: () => null };
  if (name.endsWith('/useProjectAccessCache')) return { useProjectAccessCache: () => ({ state: { projectId: null, loaded: false, access: null, error: null, forbidden: false } }) };
  return undefined;
});
const { PageHeader } = load(resolve(root, 'components/ui/PageHeader.tsx'));
const { TopBar } = load(resolve(root, 'components/layout/TopBar.tsx'));
const { CanvasHelp } = load(resolve(root, 'components/editor/CanvasHelp.tsx'));
const { NodeFormPanel } = load(resolve(root, 'components/editor/NodeFormPanel.tsx'));
const { NodeDataPanel } = load(resolve(root, 'components/editor/NodeDataPanel.tsx'));
const { defaultBaseValues, NODE_TYPE_SPECS } = load(resolve(root, 'components/editor/nodeCatalog.ts'));
const { blockHeading, subHeading, popoverHeading } = load(resolve(root, 'components/ui/headingClasses.ts'));

const noop = () => {};
const DETAIL = { id: 'n1', lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} };
const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const headings = (markup) => [...markup.matchAll(/<h([1-6])\b[^>]*?class="([^"]*)"/g)].map((m) => ({ level: Number(m[1]), classes: m[2] }));
const levels = (markup) => headings(markup).map((heading) => heading.level);

const bar = () => html(TopBar, {});
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');
/** The page's header as EditorPage writes it. */
const title = () => html(PageHeader, { spaced: false, title: 'Cadena de valor', titleId: 't', className: 'shrink-0 px-6 pt-8 pb-2' });
const help = () => html(CanvasHelp, { open: true, onOpenChange: noop, mode: 'diagram', canEdit: true, canEditConnections: true });
const form = (mode, type) => html(NodeFormPanel, {
  mode, busy: false, initialType: type, onSubmit: noop, onClose: noop,
  ...(mode === 'edit' ? { initial: { type, base: { ...defaultBaseValues(), name: 'Nodo' }, typeFields: {} } } : {}),
});
const data = (detail = null) => html(NodeDataPanel, {
  node: { id: 'n1', identity: 'i1', name: 'Pozo', state: 'RUNNING', type: { nodeType: 'WELL', vertical: 'EXTRACTION', role: 'INTERMEDIATE' }, graphData: null },
  detail, busy: false, onUpdateBasics: noop, onEditData: noop, onStartConnect: noop, onRestore: noop, onDelete: noop,
});

test('the editor\'s h1 is the same as Inicio\'s, 24px, and visible at every width', () => {
  const [, classes] = title().match(/<h1 id="t" class="([^"]*)">Cadena de valor<\/h1>/);
  assert.equal(classes.trim(), 'break-words text-2xl font-semibold text-ink-800');
  assert.doesNotMatch(title(), /sr-only|\bhidden\b|md:/);
  assert.match(editor, /<PageHeader spaced=\{false\} title="Cadena de valor" titleId=\{titleId\} className="shrink-0 px-6 pt-8 pb-2" \/>/);
  // 32px above (Inicio's `py-8`), the 32px line and 8px below: the 72px the floating panel counts on.
  assert.match(source('components/layout/PaddedMain.tsx'), /px-6 py-8/);
  const { EDITOR_HEADER_HEIGHT } = load(resolve(root, 'components/editor/canvasLayout.ts'));
  assert.equal(EDITOR_HEADER_HEIGHT, 8 * 4 + 32 + 2 * 4);
  // No «volver»: the editor is a first-level screen.
  assert.doesNotMatch(editor, /back=\{/);
});

test('the top bar of the editor has no title', () => {
  assert.doesNotMatch(bar(), /<h1\b|Cadena de valor/);
});

test('the editor has one main, named by its h1, around the header and the canvas; the panel is beside it', () => {
  assert.equal((editor.match(/<main\b/g) ?? []).length, 1);
  assert.match(editor, /const titleId = useId\(\);/);
  assert.match(editor, /<main aria-labelledby=\{titleId\}/);
  const at = (text) => editor.indexOf(text);
  const [open, header, canvas, close, panel] = ['<main ', '<PageHeader', 'data-canvas-bounds', '</main>', '<NodeSidePanel'].map(at);
  assert.ok(open > 0 && open < header && header < canvas && canvas < close && close < panel, JSON.stringify([open, header, canvas, close, panel]));
  // No second one around it: the shell has none, and the editor's route is not inside the padded pages' main.
  assert.doesNotMatch(source('components/layout/AppLayout.tsx'), /<main\b/);
  for (const file of ['EnerNode', 'DiagramCanvas', 'MapView', 'NodeDataPanel', 'NodeFormPanel', 'NodeSidePanel', 'CanvasHelp', 'CanvasTools', 'NodeTypeMenu']) {
    assert.doesNotMatch(source(`components/editor/${file}.tsx`), /<main\b|role="main"/, file);
  }
});

test('«Datos» is an h3 under the data panel\'s h2, and its text and controls are 14px and 40px', () => {
  const panel = data(DETAIL);
  assert.deepEqual(headings(panel), [{ level: 2, classes: `${blockHeading} min-w-0 flex-1` }, { level: 3, classes: subHeading }]);
  assert.match(panel, />Datos<\/h3>/);
  assert.deepEqual(levels(title() + help() + panel), [1, 2, 2, 3]);
  assert.doesNotMatch(panel, /text-xs|uppercase|\bh-control(?!-compact)\b/);
  const lists = [...panel.matchAll(/<dl class="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(lists.length, 2);
  for (const classes of lists) assert.match(classes, /\btext-sm\b/);
  for (const [, classes] of panel.matchAll(/<(?:input|select|button)\b[^>]*?class="([^"]*)"/g)) assert.match(classes, /\bh-control-compact\b/);
});

test('with the help and either node panel open, the headings go h1, h2, h3 without skipping a level', () => {
  const panels = [data(), data(DETAIL), ...NODE_TYPE_SPECS.flatMap((spec) => [form('create', spec.type), form('edit', spec.type)])];
  for (const panel of panels) {
    // In DOM order: the top bar, the page's header, the canvas help, then the side panel.
    const order = levels(bar() + title() + help() + panel);
    assert.equal(order.filter((level) => level === 1).length, 1);
    assert.equal(order[0], 1);
    order.forEach((level, i) => assert.ok(i === 0 || level <= order[i - 1] + 1, order.join(' ')));
    assert.ok(order.every((level) => level <= 3), order.join(' '));
    // The panel alone also starts at h2: without the help open there is no skip either.
    assert.equal(levels(panel)[0], 2, order.join(' '));
  }
});

test('each editor heading wears its shared class', () => {
  assert.deepEqual(headings(help()), [{ level: 2, classes: popoverHeading }]);
  assert.deepEqual(headings(data()), [{ level: 2, classes: `${blockHeading} min-w-0 flex-1` }]);
  const [title, ...sections] = headings(form('create', 'WELL'));
  assert.deepEqual(title, { level: 2, classes: blockHeading });
  assert.deepEqual(sections, Array(3).fill({ level: 3, classes: subHeading }));
});

test('no section of the node form folds: its headings are plain text', () => {
  assert.doesNotMatch(form('create', 'WELL'), /aria-expanded/);
});
