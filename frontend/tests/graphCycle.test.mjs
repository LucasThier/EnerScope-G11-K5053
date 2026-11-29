import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const load = createLoader();
const root = fileURLToPath(new URL('../src/', import.meta.url));
const { wouldCloseCycle } = load(resolve(root, 'utils/graphCycle.ts'));

const edges = (...pairs) => pairs.map(([fromNodeId, toNodeId]) => ({ fromNodeId, toNodeId }));

test('closing a chain is a cycle, in one step or several', () => {
  assert.equal(wouldCloseCycle(edges(['a', 'b']), 'b', 'a'), true);
  assert.equal(wouldCloseCycle(edges(['a', 'b'], ['b', 'c']), 'c', 'a'), true);
  assert.equal(wouldCloseCycle([], 'a', 'a'), true);
});

test('extending a chain, a shortcut or a diamond is not a cycle', () => {
  assert.equal(wouldCloseCycle(edges(['a', 'b']), 'b', 'c'), false);
  assert.equal(wouldCloseCycle(edges(['a', 'b'], ['b', 'c']), 'a', 'c'), false);
  assert.equal(wouldCloseCycle(edges(['a', 'b'], ['a', 'c'], ['b', 'd']), 'c', 'd'), false);
});

test('a cycle elsewhere in the diagram does not make an unrelated connection close one', () => {
  assert.equal(wouldCloseCycle(edges(['x', 'y'], ['y', 'x']), 'a', 'b'), false);
});
