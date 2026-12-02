// The version tree (docs/considerations.md, 2026-11-30, M): one card per family, nested lists, the base marked with a
// green accent, a secondary line with the data the list of versions brings, and action names that carry the version's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const jsx = (type, props) => (typeof type === 'function' ? type(props) : { type, props });
const load = createLoader((name) => (name === 'react/jsx-runtime' ? { jsx, jsxs: jsx, Fragment: 'fragment' } : undefined));
const root = fileURLToPath(new URL('../src/', import.meta.url));
const { VersionTree } = load(resolve(root, 'components/versions/VersionTree.tsx'));
const { buildVersionTree } = load(resolve(root, 'utils/versionTree.ts'));
const { formatDate } = load(resolve(root, 'utils/date.ts'));

const version = (id, parentVersionId, day, nodes) => ({
  id, name: id, parentVersionId, createdAt: `2026-11-${day}T12:00:00Z`,
  // A date of its own, far from every createdAt: it must never reach the screen.
  lastModified: '2031-05-05T12:00:00Z',
  ...(nodes === undefined ? {} : { nodes: Array.from({ length: nodes }, (_, i) => ({ id: `${id}-${i}`, name: 'n', type: 'WELL' })) }),
});
const versions = [
  version('base', null, '01', 12), version('hija', 'base', '02', 1), version('nieta', 'hija', '03', 0),
  version('bisnieta', 'nieta', '04'), version('hermana', 'base', '05', 2), version('suelta', null, '06', 5),
];

const render = (extra = {}) => VersionTree({
  nodes: buildVersionTree(versions), canEdit: true, canMergeInto: () => true, canImportInto: () => true,
  unresolvedConflicts: {}, onDelete() {}, onImport() {}, onMerge() {}, onResolveConflicts() {}, ...extra,
});

const elements = (node, found = []) => {
  if (Array.isArray(node)) node.forEach((child) => elements(child, found));
  else if (node && typeof node === 'object') {
    found.push(node);
    elements(node.props?.children, found);
  }
  return found;
};
const textOf = (node) => (Array.isArray(node) ? node.map(textOf).join('')
  : node && typeof node === 'object' ? textOf(node.props?.children)
    : typeof node === 'string' || typeof node === 'number' ? String(node) : '');
const rowsOf = (tree) => elements(tree).filter((node) => node.props['data-version-row']);
const rowOf = (tree, id) => rowsOf(tree).find((node) => node.props['data-version-row'] === id);
/** `[row id, [the same for each nested item]]`, following only the lists. */
const hierarchy = (list) => [list.props.children].flat().map(function item(li) {
  const own = [li.props.children].flat(Infinity).filter(Boolean);
  const inside = own.length === 1 && !own[0].props['data-version-row'] ? [own[0].props.children].flat().filter(Boolean) : own;
  const row = inside.find((node) => node.props['data-version-row']);
  const nested = inside.find((node) => node.type === 'ul');
  return [row.props['data-version-row'], nested ? hierarchy(nested) : []];
});

test('each family is its own card, and the versions nest under their parent as lists, four levels deep', () => {
  const tree = render();
  assert.equal(tree.type, 'ul');
  assert.deepEqual(hierarchy(tree), [
    ['base', [['hija', [['nieta', [['bisnieta', []]]]]], ['hermana', []]]],
    ['suelta', []],
  ]);
  const cards = elements(tree).filter((node) => /\brounded-card\b/.test(node.props.className ?? ''));
  assert.equal(cards.length, 2);
});

test('every version without a parent has the green accent and the «Base» label; the nested ones have neither', () => {
  const tree = render();
  const accented = rowsOf(tree).filter((row) => row.props.className.includes('before:bg-brand-800'));
  assert.deepEqual(accented.map((row) => row.props['data-version-row']), ['base', 'suelta']);
  assert.ok(rowsOf(tree).every((row) => !/shadow-\[/.test(row.props.className)));
  const labels = (id) => elements(rowOf(tree, id)).filter((node) => node.type === 'span' && /rounded-full/.test(node.props.className ?? '')).map(textOf);
  assert.deepEqual(labels('base'), ['Base']);
  assert.deepEqual(labels('suelta'), ['Base']);
  assert.deepEqual(labels('hija'), []);
});

test('the secondary line: creation date, nodes and direct children, and nothing about scenarios or the last change', () => {
  const tree = render();
  const line = (id) => elements(elements(rowOf(tree, id)).find((node) => node.type === 'p')).filter((node) => node.type === 'span').map(textOf);
  const created = (day) => `Creada ${formatDate(`2026-11-${day}T12:00:00Z`)}`;
  assert.deepEqual(line('base'), [created('01'), '12 nodos', '2 versiones hijas']);
  assert.deepEqual(line('hija'), [created('02'), '1 nodo', '1 versión hija']);
  assert.deepEqual(line('nieta'), [created('03'), '0 nodos', '1 versión hija']);
  // Without `nodes` in the answer there is no count: nothing is made up.
  assert.deepEqual(line('bisnieta'), [created('04')]);
  assert.doesNotMatch(textOf(tree), /escenario|modifica|2031/i);
});

test('the text of the tree is only the names, the labels, the secondary line and the conflict chip', () => {
  const shown = textOf(render({ unresolvedConflicts: { nieta: 2 } }));
  const left = shown
    .replace(/Creada \d{2}\/\d{2}\/\d{4}|\d+ nodos?|\d+ (?:versión hija|versiones hijas)|2 conflictos|Base/g, '')
    .replace(new RegExp(versions.map((v) => v.id).sort((a, b) => b.length - a.length).join('|'), 'g'), '');
  assert.equal(left, '');
});

test('every action names its version, with a short tooltip, in a 44px icon button; the trash is the red one', () => {
  const tree = render();
  const buttons = (id) => elements(rowOf(tree, id)).filter((node) => node.type === 'button');
  assert.deepEqual(buttons('hija').map((b) => [b.props['aria-label'], b.props.title]), [
    ['Mergear hija', 'Mergear'], ['Importar CSV a hija', 'Importar CSV'], ['Eliminar hija', 'Eliminar'],
  ]);
  assert.deepEqual(buttons('base').map((b) => b.props['aria-label']), ['Importar CSV a base', 'Eliminar base']);
  for (const button of buttons('hija')) assert.match(button.props.className, /\bh-11 w-11\b/);
  assert.match(buttons('hija')[2].props.className, /hover:text-danger-700/);
  assert.doesNotMatch(buttons('hija')[1].props.className, /danger/);
});

test('with pending conflicts «Mergear» stays focusable, says why, and does nothing', () => {
  const calls = [];
  const tree = render({ unresolvedConflicts: { hija: 1 }, onMerge: (v) => calls.push(v.id) });
  const merge = (id) => elements(rowOf(tree, id)).find((node) => node.props['aria-label'] === `Mergear ${id}`);
  assert.equal(merge('hija').props['aria-disabled'], true);
  assert.equal(merge('hija').props.disabled, undefined);
  assert.equal(merge('hija').props.title, 'Resolvé los conflictos pendientes antes de mergear');
  merge('hija').props.onClick();
  merge('hermana').props.onClick();
  assert.deepEqual(calls, ['hermana']);
});
