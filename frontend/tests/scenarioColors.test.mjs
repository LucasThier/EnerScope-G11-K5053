import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';
import { closestPair, contrast, deltaE, mix } from './colorMath.mjs';

/*
 * Tanda Q, AJ-07: the colour of each scenario in Comparaciones. Eight slots (palette A of the colour study, slot 7 a
 * muted plum), given to a scenario when it is chosen and kept until it is removed; the selection screen and the result
 * read the same map. Thresholds: 3:1 for graphic marks against their ground, 4.5:1 for text; ΔE (CIE76) ≥ 25 between any two
 * slots for normal vision and ≥ 15 for deuteranopia and protanopia.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const {
  assignSlot, releaseSlot, slotsInOrder, resultSlots, firstFreeSlot, seriesColor, seriesBarBackground, DASHES, PATTERNS, MAX_SCENARIOS,
} = createLoader()(resolve(root, 'utils/comparison.ts'));
const css = readFileSync(resolve(root, 'index.css'), 'utf8');

// Every declaration of a token: the first is the light one, the second the dark override.
const tokens = (name) => [...css.matchAll(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`, 'g'))].map((m) => m[1]);
const light = (name) => tokens(name)[0];
const SLOTS = Array.from({ length: 8 }, (_, i) => light(`series-${i + 1}`));
const TINTS = Array.from({ length: 8 }, (_, i) => light(`series-${i + 1}-tint`));

test('the eight light scenario colours are the ones of palette A (slot 7 adjusted)', () => {
  assert.deepEqual(SLOTS, ['#298e5c', '#2020b6', '#1c879c', '#828217', '#302277', '#206bb6', '#523d5c', '#774d22']);
});

test('series tokens are only used by the comparison utilities (no other screen depends on them)', () => {
  assert.equal(Object.keys(SLOTS).length, 8);
  for (const name of ['components/editor/EnerNode.tsx', 'components/editor/nodeCatalog.ts']) {
    assert.doesNotMatch(readFileSync(resolve(root, name), 'utf8'), /series-\d/);
  }
});

test('every scenario colour clears 3:1 against white, the page, and its own chosen-card tint', () => {
  SLOTS.forEach((colour, i) => {
    for (const [ground, hex] of [['surface', light('surface')], ['page', light('page')], ['tint', TINTS[i]]]) {
      const found = contrast(colour, hex);
      assert.ok(found >= 3, `slot ${i + 1} ${colour} on ${ground} ${hex} is ${found.toFixed(2)}:1`);
    }
  });
});

test('the chosen-card tint is the colour at 7% over white, and the card text clears 4.5:1 on it', () => {
  SLOTS.forEach((colour, i) => {
    assert.equal(TINTS[i], mix(colour, '#ffffff', 0.07), `tint ${i + 1}`);
    for (const ink of ['ink-800', 'ink-700', 'ink-600', 'ink-500']) {
      const found = contrast(light(ink), TINTS[i]);
      assert.ok(found >= 4.5, `${ink} on tint ${i + 1} is ${found.toFixed(2)}:1`);
    }
  });
});

test('slot 7 does not read as the error red', () => {
  const danger = '#e7000b'; // --color-danger-600 (oklch 57.7% .245 27.3) as sRGB
  SLOTS.forEach((colour, i) => assert.ok(deltaE(colour, danger) >= 60, `slot ${i + 1} is too close to the error red`));
});

for (const [vision, minimum] of [['normal', 25], ['deuteranopia', 15], ['protanopia', 15]]) {
  test(`no two scenario colours are closer than ΔE ${minimum} (${vision})`, () => {
    const { min, a, b } = closestPair(SLOTS, vision);
    assert.ok(min >= minimum, `slots ${a + 1} and ${b + 1} are ΔE ${min.toFixed(1)} apart`);
  });
}

test('each slot has its own colour classes, stroke pattern and bar fill (a second signal besides colour)', () => {
  assert.equal(MAX_SCENARIOS, 8);
  assert.equal(seriesColor(0).bg, 'bg-series-1');
  assert.equal(seriesColor(0).tint, 'bg-series-1-tint');
  assert.equal(seriesColor(7).stroke, 'stroke-series-8');
  assert.equal(seriesColor(12).bg, 'bg-series-8', 'never cycles past the palette');
  assert.equal(new Set(DASHES).size, 8);
  assert.equal(new Set(PATTERNS).size, 8);
  assert.equal(seriesBarBackground(0), undefined);
  assert.match(seriesBarBackground(3), /var\(--color-series-4\)$/);
});

/* ---- the assignment of slots ---- */

test('a chosen scenario takes the first free slot', () => {
  let slots = {};
  for (const id of ['a', 'b', 'c']) slots = assignSlot(slots, id);
  assert.deepEqual(slots, { a: 0, b: 1, c: 2 });
});

test('a scenario keeps its slot while chosen and choosing it again changes nothing', () => {
  const slots = { a: 0, b: 1 };
  assert.equal(assignSlot(slots, 'b'), slots);
});

test('removing one scenario does not move the others, and frees its slot for the next one chosen', () => {
  let slots = { a: 0, b: 1, c: 2 };
  slots = releaseSlot(slots, 'b');
  assert.deepEqual(slots, { a: 0, c: 2 });
  assert.equal(releaseSlot(slots, 'zzz'), slots);
  slots = assignSlot(slots, 'd');
  assert.deepEqual(slots, { a: 0, c: 2, d: 1 });
});

test('there are never more than eight slots, and none repeats', () => {
  let slots = {};
  for (let i = 0; i < 12; i++) slots = assignSlot(slots, `s${i}`);
  assert.equal(Object.keys(slots).length, 8);
  assert.deepEqual([...Object.values(slots)].sort(), [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.equal(firstFreeSlot(Object.values(slots)), -1);
});

test('slots derived from an order are stable and capped at eight', () => {
  assert.deepEqual(slotsInOrder(['x', 'y']), { x: 0, y: 1 });
  assert.equal(Object.keys(slotsInOrder(Array.from({ length: 10 }, (_, i) => `s${i}`))).length, 8);
});

test('the result reads the same map as the selection: the carried slots win, a gap stays a gap', () => {
  const carried = { a: 0, c: 2, d: 5 };
  const scenarios = [{ scenarioId: 'a' }, { scenarioId: 'c' }, { scenarioId: 'd' }];
  assert.deepEqual(resultSlots(scenarios, carried), [0, 2, 5]);
});

test('a result opened without a carried map derives one by the order of the comparison', () => {
  const scenarios = [{ scenarioId: 'a' }, { scenarioId: 'c' }, { scenarioId: null }];
  assert.deepEqual(resultSlots(scenarios, null), [0, 1, 2]);
  assert.deepEqual(resultSlots(scenarios, undefined), [0, 1, 2]);
});

test('the result fills what the carried map lacks and ignores repeated or invalid slots', () => {
  const scenarios = [{ scenarioId: 'a' }, { scenarioId: 'b' }, { scenarioId: 'c' }];
  assert.deepEqual(resultSlots(scenarios, { a: 1, c: 1 }), [1, 0, 2]);
  assert.deepEqual(resultSlots(scenarios, { a: 9, b: -1, c: 0.5 }), [0, 1, 2]);
});

/* ---- both screens wire the same map ---- */

const read = (name) => readFileSync(resolve(root, name), 'utf8');

test('the selection screen and the result colour their scenarios from slots, not from the list position', () => {
  const page = read('pages/ComparisonsPage.tsx');
  assert.match(page, /assignSlot\(current, scenario\.scenarioId\)/);
  assert.match(page, /releaseSlot\(current, scenarioId\)/);
  assert.match(page, /navigate\(`\/projects\/\$\{projectId\}\/comparisons\/\$\{run\.id\}`, \{ state: \{ slots \} \}\)/);
  assert.match(page, /comparisons\/\$\{PREVIEW_ID\}`, \{ state: \{ result, selection, slots \} \}/);
  assert.match(read('pages/ComparisonResultPage.tsx'), /state as \{ slots\?: ScenarioSlots \}/);
  assert.match(read('components/comparison/ComparisonResults.tsx'), /resultSlots\(result\.scenarios, carried\)/);
  assert.doesNotMatch(read('components/comparison/ScenarioTile.tsx'), /seriesColor\(position\)/);
});

test('charts and legends carry a stroke pattern and a marker shape; headers, chip and panel carry the colour only', () => {
  const chart = read('components/comparison/ComparisonChart.tsx');
  assert.match(chart, /strokeDasharray=\{color\.dash\}/);
  assert.match(chart, /<SeriesMarker slot=/);
  // The ranges (they replaced the bars) draw each scenario's mean with its shape, and name it with its marker.
  assert.match(read('components/comparison/RangePlot.tsx'), /<path d=\{seriesShapePath\(slot\)\}/);
  for (const file of ['IndicatorRanges', 'ScenarioProsCons', 'MoreIndicators', 'NpvRanking']) {
    assert.match(read(`components/comparison/${file}.tsx`), /<SeriesMarker slot=/, file);
  }
  assert.doesNotMatch(read('components/comparison/SelectionPanel.tsx'), /SeriesMarker/);
  assert.doesNotMatch(read('components/comparison/ScenarioTile.tsx'), /SeriesMarker/);
  assert.doesNotMatch(read('components/comparison/ComparisonResults.tsx'), /SeriesMarker/);
});
