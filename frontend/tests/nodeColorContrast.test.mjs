import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

/*
 * Light theme, non-text contrast (3:1) of the node category colours from
 * nodeCatalog: as a border or marker on the canvas and on the node card, and
 * under the on-accent icon. The grounds are read from index.css.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const { VERTICAL_COLORS, FALLBACK_VERTICAL_COLOR } = createLoader()(resolve(root, 'components/editor/nodeCatalog.ts'));
const css = readFileSync(resolve(root, 'index.css'), 'utf8');

// The first declaration of a token is the light one; the dark block comes later.
const token = (name) => css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`))[1];

const channel = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) =>
  [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)))
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const colours = { ...VERTICAL_COLORS.light, FALLBACK: FALLBACK_VERTICAL_COLOR.light };

for (const [ground, use] of [['page', 'the canvas'], ['surface', 'the node card'], ['on-accent', 'its icon']]) {
  test(`every light category colour clears 3:1 against ${use} (${ground})`, () => {
    for (const [vertical, colour] of Object.entries(colours)) {
      const found = ratio(colour, token(ground));
      assert.ok(found >= 3, `${vertical} ${colour} on ${ground} is ${found.toFixed(2)}:1`);
    }
  });
}

test('each light category keeps its own colour', () => {
  const values = Object.values(VERTICAL_COLORS.light);
  assert.equal(new Set(values).size, values.length);
});
