import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const load = createLoader();
const root = fileURLToPath(new URL('../src/', import.meta.url));
const catalog = load(resolve(root, 'components/editor/nodeCatalog.ts'));

// The same file the backend's ConnectionRulesTest compares `ConnectionRules` with.
const fixture = JSON.parse(
  readFileSync(new URL('../../backend/src/test/resources/connection-rules.json', import.meta.url), 'utf8'),
);

test('the editor allows exactly the type pairs the importer does not warn about', () => {
  assert.deepEqual(Object.keys(catalog.ALLOWED_CONNECTIONS).sort(), Object.keys(fixture).sort());
  for (const [from, targets] of Object.entries(fixture)) {
    assert.deepEqual([...catalog.allowedTargetTypes(from)].sort(), targets, from);
  }
});
