import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const load = createLoader((name) => ({ 'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) } })[name]);
const root = fileURLToPath(new URL('../src/', import.meta.url));
const { loadingText } = load(resolve(root, 'components/ui/loadingText.ts'));

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}
const sources = walk(root).map((file) => ({ name: path.relative(root, file).split(path.sep).join('/'), source: readFileSync(file, 'utf8') }));

test('a load reads "Cargando <what>…" with the … character, never three dots', () => {
  assert.equal(loadingText('versiones'), 'Cargando versiones…');
  assert.equal(loadingText('datos del usuario'), 'Cargando datos del usuario…');
  assert.ok(!loadingText('escenarios').includes('...'));
});

test('only the shared loading files (and the doc comment) write "Cargando"; every other screen goes through them', () => {
  const allowed = new Set(['components/ui/loadingText.ts', 'components/ui/LoadingState.tsx']);
  const offenders = sources.filter((file) => !allowed.has(file.name) && /Cargando/.test(file.source)).map((file) => file.name);
  assert.deepEqual(offenders, []);
});

test('every <LoadingState> names what it loads, in lower case and without its own "Cargando"', () => {
  const uses = sources.flatMap((file) => [...file.source.matchAll(/<LoadingState\b([^>]*?)\/>/g)].map((match) => ({ file: file.name, props: match[1] })));
  assert.ok(uses.length >= 20, `expected many uses, found ${uses.length}`);
  for (const { file, props } of uses) {
    const what = /what="([^"]+)"/.exec(props)?.[1];
    assert.ok(what, `${file}: LoadingState without \`what\``);
    assert.equal(what, what.toLowerCase(), `${file}: "${what}" must be lower case`);
    assert.doesNotMatch(what, /…|\.\.\./, `${file}: "${what}" carries its own ellipsis`);
  }
});

test('the retired PageLoader and hand-made "Cargando" status paragraphs are gone', () => {
  assert.ok(!sources.some((file) => file.name === 'components/ui/PageLoader.tsx'));
  assert.deepEqual(sources.filter((file) => /PageLoader/.test(file.source)).map((file) => file.name), []);
});
