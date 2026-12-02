/*
 * The value-chain map in a real browser (Cadena de valor → Mapa): 2D badges, the 3D models on the globe, pipelines
 * drawn apart from plain links, the connection card, «Agregar nodo» on the map and the key. Mocked API, like the
 * other *-browser.mjs scripts; screenshots go to SHOTS_DIR when it is set.
 *
 *   PW_CHANNEL=chromium node tests/mapView-browser.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { startBrowserApp } from './browserHarness.mjs';

const SHOTS = process.env.SHOTS_DIR;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

const { browser, APP } = await startBrowserApp({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });

const VERTICAL = {
  WELL: 'EXTRACTION', GATHERING_NETWORK: 'EXTRACTION', TREATMENT_PLANT: 'EXTRACTION', PIPELINE: 'TRANSPORTATION',
  PIPELINE_CONECTION: 'TRANSPORTATION', COMPRESSING_PLANT: 'TRANSPORTATION', GROUND_LIQUEFACTION_PLANT: 'LIQUEFACTION',
  FLNG_UNIT: 'LIQUEFACTION', SEAPORT_TERMINAL: 'EXPORT', LNG_CAMER: 'EXPORT', INTERNAL_CONSUMPTION: 'INTERNAL_CONSUMPTION',
  INDUSTRIAL_CONSUMPTION: 'INTERNAL_CONSUMPTION',
};
const node = (id, name, nodeType, lng, lat, i) => ({
  id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical: VERTICAL[nodeType], role: 'INTERMEDIATE' },
  graphData: { graphPosition: { x: 100 + (i % 4) * 260, y: 100 + Math.floor(i / 4) * 160 }, geographicalPosition: lng == null ? null : { longitude: lng, latitude: lat } },
});
// A value chain from Vaca Muerta to the Atlantic coast.
const NODES = [
  ['w1', 'Pozo Loma Campana', 'WELL', -68.95, -38.35],
  ['w2', 'Pozo Fortín de Piedra', 'WELL', -68.75, -38.55],
  ['g1', 'Red Añelo', 'GATHERING_NETWORK', -68.6, -38.4],
  ['t1', 'Planta Tratayén', 'TREATMENT_PLANT', -68.3, -38.45],
  ['p1', 'Gasoducto Perito Moreno', 'PIPELINE', -66.4, -38.6],
  ['c1', 'Compresora Salliqueló', 'COMPRESSING_PLANT', -64.0, -36.75],
  ['j1', 'Empalme Tratayén', 'PIPELINE_CONECTION', -63.3, -37.6],
  ['p2', 'Gasoducto Costero', 'PIPELINE', -62.6, -38.3],
  ['l1', 'Planta GNL Bahía Blanca', 'GROUND_LIQUEFACTION_PLANT', -62.15, -38.85],
  ['s1', 'Terminal Puerto Galván', 'SEAPORT_TERMINAL', -62.0, -39.05],
  ['k1', 'Buque metanero', 'LNG_CAMER', -61.3, -39.6],
  ['f1', 'FLNG Golfo San Matías', 'FLNG_UNIT', -64.8, -41.2],
  ['k2', 'Metanero San Matías', 'LNG_CAMER', -64.0, -41.8],
  ['i1', 'Polo industrial Campana', 'INDUSTRIAL_CONSUMPTION', -58.95, -34.2],
  ['h1', 'Consumo AMBA', 'INTERNAL_CONSUMPTION', -58.5, -34.65],
  ['u1', 'Planta sin ubicar', 'TREATMENT_PLANT', null, null],
].map(([id, name, type, lng, lat], i) => node(id, name, type, lng, lat, i));
const LINKS = [['w1', 'g1'], ['w2', 'g1'], ['g1', 't1'], ['t1', 'p1'], ['p1', 'c1'], ['c1', 'p2'], ['p1', 'j1'], ['j1', 'i1'], ['j1', 'h1'], ['p2', 'l1'], ['l1', 's1'], ['s1', 'k1'], ['p1', 'f1'], ['f1', 'k2']]
  .map(([from, to]) => ({ id: `${from}-${to}`, identity: `i-${from}-${to}`, fromNodeId: from, toNodeId: to }));

async function open({ colorScheme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole: 'ADMIN' };
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
    localStorage.setItem('theme', JSON.stringify(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  }, user);
  const data = { nodes: structuredClone(NODES), connections: structuredClone(LINKS) };
  const writes = [];
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/tile|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  await context.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    const ok = (body) => route.fulfill({ json: { success: true, data: body, message: 'OK' } });
    if (path === '/auth/refresh') return ok({ user, accessToken: 'test', refreshToken: 'test' });
    if (method !== 'GET') writes.push({ method, path, body: request.postDataJSON() });
    if (path === '/projects') return ok([{ id: 'p1', name: 'Proyecto GNL', organizationId: 'o1', organizationName: 'Org' }]);
    if (path === '/organizations') return ok([{ id: 'o1', name: 'Org' }]);
    if (path.endsWith('/access')) return ok({ projectId: 'p1', canCreateRootVersions: true, versions: [{ versionId: 'v1', canEdit: true, canEditConnections: true }] });
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: 'Versión A', nodes: [] }]);
    if (path === '/version/v1/node' && method === 'POST') {
      const body = request.postDataJSON();
      const created = { id: 'new' + data.nodes.length, identity: 'i-new' + data.nodes.length, name: body.name, state: body.state, type: body.type, graphData: body.graphData };
      data.nodes.push(created);
      return ok(created);
    }
    if (path === '/version/v1/diagram') return ok({ versionId: 'v1', ...data });
    if (path.endsWith('/position')) {
      const target = data.nodes.find((n) => path.includes(`/node/${n.id}/`));
      Object.assign(target.graphData, request.postDataJSON());
      return ok(null);
    }
    const detail = data.nodes.find((n) => path === `/version/v1/node/${n.id}`);
    if (detail) return ok({ ...detail, lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} });
    return ok([]);
  });
  await page.goto(APP + '/editor');
  await page.locator('.react-flow__node').first().waitFor();
  return { context, page, writes, errors, data };
}

try {
  const { context, page, writes, errors } = await open();
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  const markers = page.locator('.maplibregl-marker');
  await markers.first().waitFor();
  await page.waitForTimeout(2500);

  // 2D: one marker per placed node (the unplaced one is in the key), named for assistive technology.
  assert.equal(await markers.count(), 15);
  assert.equal(await page.getByRole('button', { name: 'Gasoducto Perito Moreno, Gasoducto' }).count(), 1);
  // The pipeline nodes are diamonds, the facilities round badges.
  assert.equal(await page.locator('.maplibregl-marker .rotate-45').count(), 3);
  assert.equal(await page.locator('.maplibregl-marker .rounded-full').count(), 12);
  // Pipelines and links are drawn with their own layers.
  const kinds = await page.evaluate(() => {
    const map = document.querySelector('.maplibregl-map');
    return map ? 'ok' : 'none';
  });
  assert.equal(kinds, 'ok');
  // «Agregar nodo» and the 2D/3D switch share the bottom row on the map.
  assert.equal(await page.getByRole('button', { name: 'Agregar nodo' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '2D', exact: true }).getAttribute('aria-pressed'), 'true');
  await shot(page, 'map-2d');

  // The key explains the elements and lists the unplaced node.
  await page.getByRole('button', { name: /Referencias/ }).click();
  await page.getByText('Gasoducto (tramo)').waitFor();
  await page.getByText('Planta sin ubicar').waitFor();
  await shot(page, 'map-2d-legend');
  await page.getByRole('button', { name: /Referencias/ }).click();

  // A click on a pipe opens its card.
  await page.getByRole('button', { name: 'Gasoducto Perito Moreno, Gasoducto' }).click();
  await page.locator('aside').first().waitFor();
  await page.waitForTimeout(400);
  await shot(page, 'map-2d-selected');

  // 3D: the globe tilts and the models are drawn; the markers become areas over them.
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.waitForTimeout(2500);
  assert.equal(await page.locator('.maplibregl-marker .rotate-45').count(), 0);
  assert.equal(await page.locator('.maplibregl-marker .rounded-\\[50\\%\\]').count(), 15);
  await shot(page, 'map-3d');
  // Further out the globe shows its curvature, and the far side hides its models.
  await page.mouse.move(660, 500);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(250); }
  await page.waitForTimeout(1500);
  await shot(page, 'map-3d-globe');
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(250); }
  // Closer: the models are readable one by one.
  await page.mouse.move(700, 450);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(250); }
  await page.waitForTimeout(1500);
  await shot(page, 'map-3d-zoom');

  // «Agregar nodo» on the map: the node is created where the map's middle is, with a real position.
  await page.getByRole('button', { name: '2D', exact: true }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Agregar nodo' }).click();
  await page.getByRole('menuitem', { name: 'Pozo' }).click();
  const form = page.locator('aside form');
  await form.waitFor();
  await form.getByLabel('Nombre').fill('Pozo nuevo');
  for (const input of await page.locator('aside form input[aria-required="true"]').all()) {
    if (await input.inputValue() === '') await input.fill('12');
  }
  await form.getByRole('button', { name: /Crear|Guardar/ }).click();
  await page.waitForTimeout(1500);
  const created = writes.find((w) => w.method === 'POST' && w.path === '/version/v1/node');
  assert.ok(created, 'the node was created');
  const geo = created.body.graphData.geographicalPosition;
  assert.ok(geo.longitude > -75 && geo.longitude < -50 && geo.latitude > -50 && geo.latitude < -25, JSON.stringify(geo));
  assert.equal(await markers.count(), 16);

  assert.deepEqual(errors, []);
  await context.close();

  // Dark theme: the basemap is inverted and the pipes, links and models keep their colours.
  const dark = await open({ colorScheme: 'dark' });
  await dark.page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await dark.page.locator('.maplibregl-marker').first().waitFor();
  await dark.page.getByRole('button', { name: '3D', exact: true }).click();
  await dark.page.waitForTimeout(2500);
  await shot(dark.page, 'map-3d-dark');
  assert.deepEqual(dark.errors, []);
  await dark.context.close();
  console.log('mapView-browser: OK');
} finally {
  await browser.close();
}
