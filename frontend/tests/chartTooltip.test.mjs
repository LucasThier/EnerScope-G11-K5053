import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const { focusTipAt, focusTipAfterScroll } = createLoader()(resolve(root, 'utils/chartTooltip.ts'));

const viewport = { width: 1000, height: 500 };
const box = (left, top) => ({ left, top, right: left + 20, bottom: top + 100 });
const bar = (bounds, keyboard = true) => ({
  bounds,
  getBoundingClientRect() { return this.bounds; },
  matches: (selector) => keyboard && selector === ':focus-visible',
});

test('the tooltip of a focused bar hangs from its top right corner', () => {
  const target = bar(box(100, 700));
  assert.deepEqual(focusTipAt('Año 2030', target), { content: 'Año 2030', bar: target, x: 120, y: 700, offScreen: false });
});

test('a scroll moves the keyboard tooltip with its bar instead of closing it', () => {
  const target = bar(box(100, 700));
  const tip = focusTipAt('a', target);
  target.bounds = box(100, 200);
  assert.deepEqual(focusTipAfterScroll(tip, viewport), { content: 'a', bar: target, x: 120, y: 200, offScreen: false });
});

test('the tooltip is held back while its bar is out of the window, and comes back with it', () => {
  const target = bar(box(100, 200));
  let tip = focusTipAt('a', target);
  for (const bounds of [box(100, 500), box(100, -100), box(1000, 200), box(-20, 200)]) {
    target.bounds = bounds;
    tip = focusTipAfterScroll(tip, viewport);
    assert.equal(tip.offScreen, true, JSON.stringify(bounds));
  }
  // One pixel inside any edge is on screen.
  for (const bounds of [box(100, 499), box(100, -99), box(999, 200), box(-19, 200)]) {
    target.bounds = bounds;
    assert.equal(focusTipAfterScroll(tip, viewport).offScreen, false, JSON.stringify(bounds));
  }
});

test('a scroll closes the tooltip of a bar the mouse left focused, as before', () => {
  assert.equal(focusTipAfterScroll(focusTipAt('a', bar(box(100, 200), false)), viewport), null);
});

test('a scroll does not bring back a tooltip that was closed', () => {
  assert.equal(focusTipAfterScroll(null, viewport), null);
});

test('both charts take their tooltip from the shared hook, with no listener of their own', () => {
  for (const name of ['CashFlowChart', 'OperationalResults']) {
    const source = readFileSync(resolve(root, `components/economics/${name}.tsx`), 'utf8');
    assert.match(source, /useChartTooltip</, name);
    assert.match(source, /\{\.\.\.barProps\(/, name);
    assert.doesNotMatch(source, /addEventListener\('(scroll|resize)'/, name);
  }
});
