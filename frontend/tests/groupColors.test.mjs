import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';
import { closestPair, contrast } from './colorMath.mjs';

/*
 * Tanda Q, AJ-06: the nodes of the value chain take the colour of their GROUP (the four groups of «Agregar nodo»),
 * not of their vertical: every node of a group shares one colour. Contrast 3:1 (icon, border, minimap, pin) on the
 * canvas and the card, ΔE (CIE76) ≥ 25 between any two groups for normal vision and ≥ 15 for deuteranopia/protanopia.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const catalog = createLoader()(resolve(root, 'components/editor/nodeCatalog.ts'));
const { NODE_TYPE_SPECS, NODE_TYPE_GROUPS, GROUP_COLORS, VERTICAL_GROUP, verticalColor, groupColor, FALLBACK_VERTICAL_COLOR } = catalog;
const css = readFileSync(resolve(root, 'index.css'), 'utf8');
const light = (name) => css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))[1];

test('the four groups have the colours chosen in the study (palette B)', () => {
  assert.deepEqual(GROUP_COLORS.light, { extraction: '#3c7c27', transport: '#3b86b8', export: '#2f2a8c', consumption: '#7a3a6a' });
  assert.deepEqual(NODE_TYPE_GROUPS.map((g) => g.id), ['extraction', 'transport', 'export', 'consumption']);
});

test('every node type of the catalogue belongs to one group and gets that group\'s colour', () => {
  for (const theme of ['light', 'dark']) {
    for (const spec of NODE_TYPE_SPECS) {
      const groups = NODE_TYPE_GROUPS.filter((g) => g.specs.includes(spec));
      assert.equal(groups.length, 1, `${spec.type} is in ${groups.length} groups`);
      const colour = verticalColor(theme, spec.vertical);
      assert.match(colour, /^#[0-9a-f]{6}$/);
      assert.equal(colour, groupColor(theme, groups[0].id), `${spec.type} (${theme})`);
      if (theme === 'light') assert.notEqual(colour, FALLBACK_VERTICAL_COLOR.light, `${spec.type} fell back to the neutral colour`);
    }
  }
});

test('nodes of one group share one colour and nodes of other groups do not', () => {
  for (const group of NODE_TYPE_GROUPS) {
    const own = new Set(group.specs.map((s) => verticalColor('light', s.vertical)));
    assert.equal(own.size, 1, `${group.id} has ${own.size} colours`);
    for (const other of NODE_TYPE_GROUPS.filter((g) => g !== group)) {
      assert.ok(!other.specs.some((s) => own.has(verticalColor('light', s.vertical))), `${group.id} shares a colour with ${other.id}`);
    }
  }
});

test('liquefaction and export, which were two greens, are one colour; no vertical is left out of the group map', () => {
  assert.equal(verticalColor('light', 'LIQUEFACTION'), verticalColor('light', 'EXPORT'));
  for (const spec of NODE_TYPE_SPECS) assert.ok(VERTICAL_GROUP[spec.vertical], spec.vertical);
  assert.equal(verticalColor('light', undefined), FALLBACK_VERTICAL_COLOR.light);
});

test('every light group colour clears 3:1 on the canvas, the card and under the white icon', () => {
  for (const [group, colour] of Object.entries(GROUP_COLORS.light)) {
    for (const ground of ['page', 'surface', 'on-accent']) {
      const found = contrast(colour, light(ground));
      assert.ok(found >= 3, `${group} ${colour} on ${ground} is ${found.toFixed(2)}:1`);
    }
  }
});

for (const [vision, minimum] of [['normal', 25], ['deuteranopia', 15], ['protanopia', 15]]) {
  test(`no two group colours are closer than ΔE ${minimum} (${vision})`, () => {
    const colours = Object.values(GROUP_COLORS.light);
    const { min, a, b } = closestPair(colours, vision);
    assert.ok(min >= minimum, `${Object.keys(GROUP_COLORS.light)[a]} and ${Object.keys(GROUP_COLORS.light)[b]} are ΔE ${min.toFixed(1)} apart`);
  });
}

test('no screen paints a node with a fixed vertical palette any more', () => {
  const files = ['EnerNode', 'NodeTypeMenu', 'NodeDataPanel', 'NodeFormPanel', 'DiagramCanvas', 'MapView'];
  for (const name of files) {
    const source = readFileSync(resolve(root, `components/editor/${name}.tsx`), 'utf8');
    assert.doesNotMatch(source, /VERTICAL_COLORS/, name);
    assert.doesNotMatch(source, /#[0-9a-fA-F]{6}.*vertical/i, name);
  }
  assert.equal('VERTICAL_COLORS' in catalog, false);
});

test('groupNodeCounts: the four groups in catalogue order, 0 kept, and the nodes of no group reported apart', () => {
  const { groupNodeCounts } = catalog;
  const typeOf = (group) => NODE_TYPE_GROUPS.find((g) => g.id === group).specs[0].type;
  const none = groupNodeCounts([]);
  assert.deepEqual(none.groups.map((g) => [g.label, g.count]), [['Extracción y tratamiento', 0], ['Transporte', 0], ['Licuefacción y exportación', 0], ['Consumo', 0]]);
  assert.equal(none.unknown, 0);
  const nodes = [{ type: typeOf('extraction') }, { type: typeOf('extraction') }, { type: typeOf('export') }, { type: typeOf('consumption') }];
  const counted = groupNodeCounts(nodes);
  assert.deepEqual(counted.groups.map((g) => g.count), [2, 0, 1, 1]);
  assert.equal(counted.groups.reduce((n, g) => n + g.count, 0) + counted.unknown, nodes.length);
  assert.equal(groupNodeCounts([...nodes, { type: 'NOT_A_TYPE' }]).unknown, 1);
});
