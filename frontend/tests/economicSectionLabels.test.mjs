import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRequire } from 'node:module';
import { createLoader } from './loadModule.mjs';

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader((name) => {
  if (name === 'react-router-dom') return require('react-router-dom');
  return undefined;
});
const { EconomicEditor } = load(resolve(root, 'components/economics/EconomicEditor.tsx'));
const { emptyDraft } = load(resolve(root, 'utils/economicDraft.ts'));

test('the scenario form calls the section «Inversión» in the menu, the summary and the accessible names', () => {
  // An incomplete asset, so the summary also lists the section as pending.
  const draft = { ...emptyDraft(), assets: [{ id: 'a1', concept: '', nodeId: '', cost: '', residual: '', purchase: '', service: '', life: '' }] };
  const noop = () => {};
  const markup = renderToStaticMarkup(React.createElement(EconomicEditor,
    { draft, onChange: noop, nodes: [], disabled: false, save: noop, busy: false, dirty: false, discard: noop }));
  assert.match(markup, />Inversión<\/button>/);
  assert.match(markup, />Inversión: Pendiente<\/button>/);
  assert.match(markup, /aria-label="Revisar Inversión"[^>]*>Inversión<\/button>/);
  assert.doesNotMatch(markup, /Inversion\b/);
});
