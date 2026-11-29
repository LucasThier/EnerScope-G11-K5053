/*
 * Value chain editor in a real browser with a fully mocked API: delete
 * confirmation, keyboard selection and moves, focus, permissions and the
 * organization without projects.
 *   APP_URL=http://localhost:5199 PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/valueChainEditor-browser.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const loaded = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const chromium = loaded.chromium ?? loaded.default.chromium;
const APP = process.env.APP_URL || 'http://localhost:5173';
const EMPTY = 'Esta organización no tiene proyectos';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

async function open({ platformRole = 'ADMIN', canEdit = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole };
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
  }, user);
  const node = (id, name, nodeType, vertical, x) => ({
    id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical, role: 'INTERMEDIATE' },
    graphData: { graphPosition: { x, y: 120 }, geographicalPosition: null },
  });
  const data = {
    nodes: [
      node('a', 'Pozo Norte', 'WELL', 'EXTRACTION', 100),
      node('b', 'Red Sur', 'GATHERING_NETWORK', 'EXTRACTION', 400),
    ],
    connections: [{ id: 'ab', identity: 'i-ab', fromNodeId: 'a', toNodeId: 'b' }],
  };
  const writes = [];
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await context.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    const ok = (body) => route.fulfill({ json: { success: true, data: body, message: 'OK' } });
    if (path === '/auth/refresh') return ok({ user, accessToken: 'test', refreshToken: 'test' });
    if (method !== 'GET') writes.push({ method, path, body: request.postDataJSON() });
    if (path === '/projects') return ok(['p1', 'p2'].map((id) => ({ id, name: 'Proyecto ' + id, organizationId: 'o1', organizationName: 'Org' })));
    if (path === '/organizations') return ok([{ id: 'o1', name: 'Org' }, { id: 'o2', name: 'Org vacía' }]);
    if (path.endsWith('/access')) {
      return ok({ projectId: path.split('/')[2], canCreateRootVersions: canEdit, versions: [{ versionId: 'v1', canEdit, canEditConnections: canEdit }] });
    }
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: 'Versión A', nodes: [] }]);
    if (path === '/version/v1/diagram') return ok({ versionId: 'v1', ...data });
    if (path.endsWith('/basics')) {
      const target = data.nodes.find((n) => path.includes(`/node/${n.id}/`));
      Object.assign(target, request.postDataJSON());
      return ok(target);
    }
    if (path.endsWith('/position')) {
      const target = data.nodes.find((n) => path.includes(`/node/${n.id}/`));
      target.graphData.graphPosition = request.postDataJSON().graphPosition;
      return ok(null);
    }
    if (path === '/version/v1/connection/ab') { data.connections = []; return ok(null); }
    const detail = data.nodes.find((n) => path === `/version/v1/node/${n.id}`);
    if (detail) return ok({ ...detail, lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} });
    return ok([]);
  });
  await page.goto(APP + '/editor');
  await page.locator('.react-flow__node').first().waitFor();
  await page.waitForTimeout(500);
  return { context, page, writes, errors };
}

try {
  const { context, page, writes, errors } = await open();
  const dialog = page.getByRole('dialog');
  const first = page.locator('.react-flow__node[data-id="a"]');
  const settle = () => page.waitForTimeout(300);

  assert.equal(await page.getByRole('heading', { level: 1, name: 'Cadena de valor' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Diagrama', exact: true }).getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByRole('button', { name: 'Mapa', exact: true }).getAttribute('aria-pressed'), 'false');
  assert.equal(await first.getAttribute('aria-label'), 'Pozo Norte, Pozo, En operación');
  const helpId = await first.getAttribute('aria-describedby');
  assert.match(await page.locator(`[id="${helpId}"]`).textContent(), /Suprimir o Retroceso; antes se pide confirmación/);

  // Enter opens the data panel and keeps the focus on the node.
  await first.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Datos del nodo' }).waitFor();
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-id')), 'a');

  // A held arrow saves once, on release; Shift moves a longer step.
  for (let i = 0; i < 3; i++) await page.keyboard.down('ArrowRight');
  assert.equal(writes.length, 0, 'nothing is saved while the key is held');
  await page.keyboard.up('ArrowRight');
  await settle();
  assert.deepEqual(writes.map((w) => w.path), ['/version/v1/node/a/position']);
  assert.deepEqual(writes[0].body, { graphPosition: { x: 115, y: 120 }, geographicalPosition: null });
  await page.keyboard.press('Shift+ArrowDown');
  await settle();
  assert.deepEqual(writes[1].body.graphPosition, { x: 115, y: 140 });
  writes.length = 0;

  // Both keys ask first; Escape and Cancel delete nothing.
  for (const [key, dismiss] of [['Delete', 'Escape'], ['Backspace', 'Cancel']]) {
    await first.focus();
    await page.keyboard.press(key);
    await dialog.waitFor();
    assert.match(await dialog.textContent(), /¿Eliminar el nodo «Pozo Norte»\? Sus conexiones también/);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Cancelar', key);
    if (dismiss === 'Escape') await page.keyboard.press('Escape');
    else await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    await settle();
    assert.equal(await page.locator('.react-flow__node').count(), 2, key);
    assert.equal(await page.locator('.react-flow__edge').count(), 1, key);
  }
  assert.deepEqual(writes, []);

  // Backspace inside a panel field edits text only.
  await page.getByLabel('Nombre', { exact: true }).press('Backspace');
  await settle();
  assert.equal(await dialog.count(), 0);

  // Connection: keyboard and double click, cancelled.
  const edge = page.locator('.react-flow__edge');
  await edge.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Delete');
  await dialog.waitFor();
  assert.match(await dialog.textContent(), /¿Eliminar la conexión entre «Pozo Norte» y «Red Sur»\?/);
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await edge.locator('.react-flow__edge-interaction').dispatchEvent('dblclick');
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await settle();
  assert.deepEqual(writes, []);
  assert.equal(await edge.count(), 1);

  // The panel button asks too.
  await first.click();
  await page.getByRole('button', { name: 'Eliminar nodo', exact: true }).click();
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await settle();
  assert.deepEqual(writes, []);

  // Opening a form focuses its first editable field.
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('heading', { name: 'Editar nodo' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.value), 'Pozo Norte');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await page.getByRole('button', { name: '+ Agregar nodo', exact: true }).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'node-form-type');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();

  // The rejected-connection warning has a 24px close target.
  await page.locator('.react-flow__node[data-id="b"]').click();
  await page.getByRole('button', { name: 'Conectar con otro nodo…' }).click();
  await first.click();
  const close = page.getByRole('button', { name: 'Cerrar', exact: true });
  const box = await close.boundingBox();
  assert.ok(box.height >= 24 && box.width >= 24, JSON.stringify(box));
  await close.click();

  // Organization without projects: both selectors say so, and the way back works.
  const org = page.locator('select').nth(0);
  await org.selectOption('o2');
  await settle();
  const project = page.locator('select').nth(1);
  assert.equal((await project.locator('option').allTextContents()).join(), EMPTY);
  assert.ok(await project.isDisabled());
  const topBar = page.locator('header').first();
  assert.match(await topBar.textContent(), new RegExp(EMPTY));
  assert.doesNotMatch(await topBar.textContent(), /Proyecto p1/);
  assert.ok(await page.getByRole('button', { name: '+ Agregar nodo', exact: true }).isDisabled());
  // Picking in the top bar the project that was already active also leaves the empty state.
  await topBar.getByRole('button', { name: EMPTY }).click();
  await page.getByRole('menuitemradio', { name: /Proyecto p1/ }).click();
  await page.locator('.react-flow__node').first().waitFor();
  assert.equal(await org.inputValue(), 'o1');
  assert.equal(await project.inputValue(), 'p1');
  // Leaving the editor restores the top bar.
  await org.selectOption('o2');
  await page.locator('aside').getByRole('link', { name: 'Inicio', exact: true }).click();
  await topBar.getByRole('button', { name: 'Proyecto activo: Proyecto p1' }).waitFor();
  await page.goto(APP + '/editor');
  await page.locator('.react-flow__node').first().waitFor();
  await page.waitForTimeout(500);
  writes.length = 0;

  // Confirming with the mouse removes the node without hard-deleting its connection.
  await first.click();
  await page.waitForTimeout(300);
  await page.keyboard.press('Delete');
  await dialog.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await first.waitFor({ state: 'detached' });
  await settle();
  assert.deepEqual(writes, [{ method: 'PATCH', path: '/version/v1/node/a/basics', body: { state: 'REMOVED' } }]);
  assert.equal(await page.getByRole('button', { name: 'Nueva organización' }).count(), 1);
  assert.deepEqual(errors, []);
  await context.close();

  // Confirming a connection deletion by double click deletes it.
  const second = await open();
  await second.page.locator('.react-flow__edge-interaction').dispatchEvent('dblclick');
  await second.page.getByRole('dialog').getByRole('button', { name: 'Eliminar', exact: true }).click();
  await second.page.locator('.react-flow__edge').waitFor({ state: 'detached' });
  assert.deepEqual(second.writes.map((w) => [w.method, w.path]), [['DELETE', '/version/v1/connection/ab']]);
  await second.context.close();

  // Read only, regular user: no organization button, no delete, no move.
  const reader = await open({ platformRole: 'USER', canEdit: false });
  assert.equal(await reader.page.getByRole('button', { name: 'Nueva organización' }).count(), 0);
  const readOnly = reader.page.locator('.react-flow__node[data-id="a"]');
  await readOnly.focus();
  await reader.page.keyboard.press('Enter');
  await reader.page.getByRole('heading', { name: 'Datos del nodo' }).waitFor();
  for (const key of ['ArrowRight', 'Delete', 'Backspace']) await reader.page.keyboard.press(key);
  await reader.page.locator('.react-flow__edge-interaction').dispatchEvent('dblclick');
  await reader.page.waitForTimeout(400);
  assert.equal(await reader.page.getByRole('dialog').count(), 0);
  assert.ok(await reader.page.getByRole('button', { name: 'Eliminar nodo', exact: true }).isDisabled());
  assert.deepEqual(reader.writes, []);
  assert.deepEqual(reader.errors, []);
  console.log('PASS: delete confirmation, keyboard selection and moves, focus, close target, empty organization and read-only role.');
} finally {
  await browser.close();
}
