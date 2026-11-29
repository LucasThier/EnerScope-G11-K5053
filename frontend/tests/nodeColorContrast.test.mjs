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

/*
 * Paso 2d: the text on the node card, light and dark, at 4.5:1 (it is 12–14px
 * text): each state label on its own ground, and the name (ink-700) and the
 * type (ink-500) on the card (surface). The category colours, darkened in
 * tanda 1, only paint the icon tile and the border (3:1 above).
 */
const { NODE_STATE_STYLES } = createLoader()(resolve(root, 'components/editor/nodeCatalog.ts'));
// Every declaration of a token: the first is light, the second the dark override.
const tokens = (name) => [...css.matchAll(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`, 'g'))].map((m) => m[1]);
const themeToken = (name, theme) => tokens(name)[theme === 'light' ? 0 : 1];

for (const theme of ['light', 'dark']) {
  test(`every ${theme} state label on a node clears 4.5:1 on its own ground`, () => {
    for (const [state, { bg, text }] of Object.entries(NODE_STATE_STYLES[theme])) {
      const found = ratio(text, bg);
      assert.ok(found >= 4.5, `${state} ${text} on ${bg} is ${found.toFixed(2)}:1`);
    }
  });

  test(`the ${theme} node name and type clear 4.5:1 on the card`, () => {
    assert.equal(tokens('surface').length >= 2 && tokens('ink-500').length >= 2 && tokens('ink-700').length >= 2, true);
    for (const ink of ['ink-700', 'ink-500']) {
      const found = ratio(themeToken(ink, theme), themeToken('surface', theme));
      assert.ok(found >= 4.5, `${ink} on surface is ${found.toFixed(2)}:1`);
    }
  });
}
