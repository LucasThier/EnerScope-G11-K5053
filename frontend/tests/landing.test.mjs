import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

const file = name => fileURLToPath(new URL('../src/' + name, import.meta.url));
const source = name => readFileSync(file(name), 'utf8');
const load = createLoader();
const { diagram, scenarios, outcome } = load(file('landing/caseData.ts'));
const { boardColumns, boardEdges, boardNodes } = load(file('landing/caseLayout.ts'));
const { draft, track } = load(file('landing/contact.ts'));
const { Product } = load(file('landing/Product.tsx'));
const { Offer } = load(file('landing/Offer.tsx'));
const { InvestmentCase } = load(file('landing/InvestmentCase.tsx'));

test('only root loads the public entry and sign-in leads to the workspace', () => {
  assert.match(source('main.tsx'), /pathname === '\/' \? import\('\.\/landing\/LandingPage'\) : import\('\.\/App'\)/);
  assert.match(source('landing/LandingPage.tsx'), /href="\/login">Ingresar/);
  assert.match(source('App.tsx'), /path="\/login"[\s\S]*<ProtectedRoute[\s\S]*path="\/app"/);
  const login = source('pages/LoginPage.tsx');
  assert.match(login, /isAuthenticated\) return <Navigate to="\/app"/);
  assert.match(login, /onSuccess=\{\(\) => navigate\('\/app'/);
});

test('the public map connects all six located nodes in flow order without an edit action', () => {
  assert.deepEqual(diagram.nodes.map(node => node.type.nodeType),
    ['WELL', 'GATHERING_NETWORK', 'TREATMENT_PLANT', 'PIPELINE', 'FLNG_UNIT', 'LNG_CAMER']);
  assert.equal(diagram.connections.length, 5);
  for (const [i, node] of diagram.nodes.entries()) {
    assert.ok(Object.values(node.graphData.geographicalPosition).every(Number.isFinite));
    if (i === 0) continue;
    assert.equal(diagram.connections[i - 1].fromNodeId, diagram.nodes[i - 1].id);
    assert.equal(diagram.connections[i - 1].toNodeId, node.id);
  }
  assert.doesNotMatch(source('landing/CaseMap.tsx'), /canEdit|onCreateAt|onRequestDelete|onEditNode|\/api\//);
});

test('the three saved results and their changes against base match the simulation', () => {
  assert.deepEqual(scenarios.map(s => [s.well, s.pipeline, s.investment, s.volume, s.npv]), [
    [120, 80, 0, 700000, 350909.09], [160, 80, 50000, 700000, 303636.36], [120, 120, 50000, 1050000, 526363.64],
  ]);
  assert.match(outcome(scenarios[0]), /40 unidades/);
  assert.match(outcome(scenarios[1]), /baja USD 47\.272,73/);
  assert.match(outcome(scenarios[2]), /350\.000 unidades más.*175\.454,55/);
});

test('the board fits six unique nodes in connected rows across screen sizes', () => {
  for (const [width, columns] of [[320, 1], [550, 2], [1120, 3]]) {
    assert.equal(boardColumns(width), columns);
    const nodes = boardNodes(columns);
    assert.deepEqual(nodes.map(n => n.id), diagram.nodes.map(n => n.id));
    assert.equal(new Set(nodes.map(n => JSON.stringify(n.position))).size, 6);
    for (const [index, node] of nodes.entries()) {
      assert.equal(node.domAttributes['aria-controls'], 'node-detail');
      assert.equal(node.deletable, false);
      if (!index) continue;
      const previous = nodes[index - 1];
      const ports = node.position.y > previous.position.y ? ['bottom', 'top']
        : node.position.x > previous.position.x ? ['right', 'left'] : ['left', 'right'];
      assert.deepEqual([previous.sourcePosition, node.targetPosition], ports);
    }
  }
});

test('moving a board node leaves the example, reset layout and five fixed arrows intact', () => {
  const nodes = boardNodes(3);
  nodes[0].position.x += 100;
  assert.equal(boardNodes(3)[0].position.x, 0);
  assert.equal(diagram.nodes[0].graphData.graphPosition, null);
  const edges = boardEdges('light');
  assert.equal(edges.length, 5);
  for (const [index, edge] of edges.entries()) {
    assert.deepEqual([edge.source, edge.target], [nodes[index].id, nodes[index + 1].id]);
    assert.equal(edge.deletable, false);
    assert.equal(edge.markerEnd.type, 'arrowclosed');
  }
});

test('the initial case renders the base metrics, all comparison rows and a diagram without WebGL', () => {
  const html = renderToStaticMarkup(createElement(InvestmentCase));
  assert.match(html, /<dd>700\.000<\/dd>.*<dd>350\.909,09<\/dd>/);
  assert.equal((html.match(/scope="row"/g) ?? []).length, 3);
  assert.match(html, /id="node-detail" aria-live="polite"/);
  assert.match(html, /aria-pressed="true">Diagrama/);
  assert.match(html, /Mapa 3D/);
  assert.doesNotMatch(html, /base-model\.png|Ver captura del modelo base/);
});

test('each profile tab controls its own panel and only the current one is accessible', () => {
  const html = renderToStaticMarkup(createElement(Product));
  const tabs = [...html.matchAll(/<button [^>]*role="tab"[^>]*>/g)];
  const panels = [...html.matchAll(/<div [^>]*role="tabpanel"[^>]*>/g)];
  assert.equal(tabs.length, 4);
  assert.equal(panels.length, tabs.length);
  for (const [index, id] of ['tecnico', 'finanzas', 'gerencia', 'direccion'].entries()) {
    const tab = tabs[index][0];
    const panel = panels[index][0];
    assert.ok(tab.includes('aria-controls="profile-' + id + '"'));
    assert.ok(panel.includes('id="profile-' + id + '"'));
    assert.ok(panel.includes('aria-labelledby="tab-' + id + '"'));
    assert.equal(tab.includes('aria-selected="true"'), index === 0);
    assert.equal(panel.includes('aria-hidden="true"'), index !== 0);
    assert.equal(panel.includes('inert='), index !== 0);
  }
});

test('the landing shows the agreed project and comparison limits and training by plan', () => {
  const html = renderToStaticMarkup(createElement(Offer));
  const [individual, professional, corporate] = Array.from(html.matchAll(/<article.*?<\/article>/gs), match => match[0]);
  assert.match(individual, /Proyectos activos<\/dt><dd[^>]*>5<\/dd>/);
  assert.match(individual, /Escenarios por comparación<\/dt><dd[^>]*>Hasta 3<\/dd>/);
  assert.match(professional, /Capacitación personalizada<\/dt><dd[^>]*>No incluida<\/dd>/);
  assert.match(corporate, /Capacitación personalizada<\/dt><dd[^>]*>Incluida<\/dd>/);
  assert.equal((html.match(/<details /g) ?? []).length, 10);
});

test('invalid or blank fields stop the draft at the first error', () => {
  const data = new FormData();
  data.set('name', '  ');
  assert.equal(draft(data).invalid, 'name');
  data.set('name', 'Test');
  data.set('email', 'test@');
  assert.equal(draft(data).invalid, 'email');
  data.set('email', 'test@example.org');
  data.set('message', ' ');
  assert.equal(draft(data).invalid, 'message');
});

test('the demo email preserves the selected plan and encodes message text as body only', () => {
  const data = new FormData();
  data.set('name', 'Ana');
  data.set('email', 'test@example.org');
  data.set('message', '¿Cómo funciona? &cc=otro');
  data.set('plan', 'Profesional');
  const url = new URL(draft(data).url);
  assert.equal(url.pathname, 'consultas@enerscope.org');
  assert.equal(url.searchParams.get('subject'), 'Solicitud de demo de EnerScope | Landing');
  assert.match(url.searchParams.get('body'), /Plan: Profesional\n\n¿Cómo funciona\? &cc=otro/);
  assert.equal(url.searchParams.has('cc'), false);
});

test('analytics emits only the action and CTA location to a local receiver', () => {
  const events = [];
  globalThis.window = { gtag: (...args) => events.push(args) };
  try {
    for (const [action, location] of [['demo_cta_click', 'navegacion'], ['investment_case_click', 'portada'], ['demo_email_draft', 'contacto']]) {
      track(action, location);
      assert.deepEqual(events.pop(), ['event', action, { cta_location: location }]);
    }
  } finally {
    delete globalThis.window;
  }
});
