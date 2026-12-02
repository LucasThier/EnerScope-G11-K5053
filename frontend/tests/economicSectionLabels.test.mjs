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
  assert.match(markup, /aria-label="Inversión: Incompleto · \d+ faltantes"/);
  assert.match(markup, /aria-label="Revisar Inversión"[^>]*>Inversión<\/button>/);
  assert.doesNotMatch(markup, /Inversion\b/);
});

test('the summary shows Vacío, Incompleto and Completo per section, and an empty Ingresos is required', () => {
  const noop = () => {};
  const markup = renderToStaticMarkup(React.createElement(EconomicEditor,
    { draft: { ...emptyDraft(), wacc: '7', entityName: 'Operadora', taxRate: '30' }, onChange: noop, nodes: [], disabled: false, save: noop, busy: false, dirty: false, discard: noop }));
  assert.match(markup, /Resumen de la configuración/);
  assert.match(markup, /aria-label="General: Completo"/);
  assert.match(markup, /aria-label="Impuestos: Completo"/);
  assert.match(markup, /aria-label="Ingresos: Vacío · obligatorio"/);
  assert.match(markup, /aria-label="Inversión: Vacío · opcional"/);
  assert.match(markup, /aria-label="Costos: Vacío · opcional"/);
  assert.match(markup, /Agregá al menos un ingreso/);
  assert.match(markup, /Aviso: No cargaste costos/);
  assert.doesNotMatch(markup, /Ingresos: Completo/, 'zero income is never «Completo»');
  assert.doesNotMatch(markup, /aria-label="General: Completo"[^>]*underline/, 'the summary rows are not underlined links');
});

test('a recovered draft marks its missing fields', () => {
  const noop = () => {};
  const props = { draft: emptyDraft(), onChange: noop, nodes: [], disabled: false, save: noop, busy: false, dirty: false, discard: noop };
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(EconomicEditor, props)), /aria-invalid="true"/, 'a fresh form is not marked');
  const marked = renderToStaticMarkup(React.createElement(EconomicEditor, { ...props, highlight: true }));
  assert.match(marked, /aria-invalid="true"/);
  assert.match(marked, /Ingresá un WACC no negativo\./);
});

