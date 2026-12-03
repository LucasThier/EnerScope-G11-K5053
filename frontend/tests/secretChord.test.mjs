import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const { createChordDetector, CHORD_WINDOW_MS } = createLoader()(resolve(root, 'utils/secretChord.ts'));

const key = (code, over = {}) => ({ code, ctrlKey: true, altKey: true, ...over });

function detector() {
  let time = 0;
  const feed = createChordDetector(() => time);
  return { feed, advance: (ms) => { time += ms; } };
}

test('chordFiresWhenSixThenNineArePressedWithCtrlAlt', () => {
  const { feed } = detector();
  assert.equal(feed(key('Digit6')), false);
  assert.equal(feed(key('Digit9')), true);
});

test('chordFiresWhenNineThenSixArePressedWithCtrlAlt', () => {
  const { feed } = detector();
  assert.equal(feed(key('Digit9')), false);
  assert.equal(feed(key('Digit6')), true);
});

test('chordAcceptsTheNumericKeypad', () => {
  const { feed } = detector();
  feed(key('Numpad6'));
  assert.equal(feed(key('Numpad9')), true);
});

test('chordIgnoresModifierKeysPressedBetweenTheDigits', () => {
  const { feed } = detector();
  feed(key('Digit6'));
  feed(key('AltLeft'));
  assert.equal(feed(key('Digit9')), true);
});

test('chordNeedsBothCtrlAndAlt', () => {
  for (const over of [{ ctrlKey: false }, { altKey: false }, { ctrlKey: false, altKey: false }]) {
    const { feed } = detector();
    feed(key('Digit6', over));
    assert.equal(feed(key('Digit9', over)), false);
  }
});

test('chordIsBrokenByAnotherKeyBetweenTheDigits', () => {
  const { feed } = detector();
  feed(key('Digit6'));
  feed(key('KeyA'));
  assert.equal(feed(key('Digit9')), false);
});

test('chordIsBrokenWhenCtrlOrAltIsReleasedBetweenTheDigits', () => {
  const { feed } = detector();
  feed(key('Digit6'));
  feed(key('Digit1', { ctrlKey: false }));
  assert.equal(feed(key('Digit9')), false);
});

test('chordExpiresAfterTheWindow', () => {
  const { feed, advance } = detector();
  feed(key('Digit6'));
  advance(CHORD_WINDOW_MS + 1);
  assert.equal(feed(key('Digit9')), false);
});

test('chordIgnoresKeyAutoRepeatAndCanFireAgain', () => {
  const { feed } = detector();
  assert.equal(feed(key('Digit6')), false);
  assert.equal(feed(key('Digit6', { repeat: true })), false);
  assert.equal(feed(key('Digit9')), true);
  assert.equal(feed(key('Digit9')), false);
  assert.equal(feed(key('Digit6')), true);
});

test('chordIsMountedAtTheRootOfTheApp', () => {
  const app = readFileSync(resolve(root, 'App.tsx'), 'utf8');
  assert.match(app, /<MessiEnano \/>/);
});
