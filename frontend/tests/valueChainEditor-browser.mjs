/*
 * Value chain editor in a real browser with a fully mocked API: delete
 * confirmation, keyboard selection and moves, focus, permissions, the
 * floating canvas tools and the top bar's project switcher (grouped by
 * organization; an organization without projects links to Proyectos, where a
 * project created shows up in it)
 * and (paso 2e) the «Agregar nodo» menu: tab order, Enter/space/arrows/Home/
 * End/Escape/click outside, focus, one node of each group created from it in
 * the visible middle without landing on each other, «Cancelar» with and
 * without typed data, the double click at its point, no drag left; and (paso 2c)
 * the node panel docked at the right in the diagram and on the map, its close
 * button, the question before unsaved edits are lost, the «?» help, and the
 * minimap folded by default and kept on reload.
 * Also the data panel's name limit, the question before closing the session with unsaved changes and the expired
 * session notice on the sign-in screen.
 * Overlaps and canvas area at three window sizes: canvasLayout-browser.mjs.
 *   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/valueChainEditor-browser.mjs   (port: BROWSER_PORT or --port, default 5231)
 */
import assert from 'node:assert/strict';
import { startBrowserApp } from './browserHarness.mjs';
const EMPTY = 'Esta organización no tiene proyectos';
const { browser, APP } = await startBrowserApp();
const overlapsBox = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Writes a value in every required input of the node form that is still empty (the name is filled apart). */
async function fillRequired(page) {
  for (const input of await page.locator('aside form input[aria-required="true"]').all()) {
    if (await input.inputValue() === '') await input.fill('12');
  }
}

async function open({ platformRole = 'ADMIN', canEdit = true, graph = null } = {}) {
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
      { ...node('b', 'Red Sur', 'GATHERING_NETWORK', 'EXTRACTION', 400), graphData: { graphPosition: { x: 400, y: 120 }, geographicalPosition: { longitude: -68, latitude: -38 } } },
    ],
    connections: [{ id: 'ab', identity: 'i-ab', fromNodeId: 'a', toNodeId: 'b' }],
  };
  if (graph) Object.assign(data, graph(node));
  const projects = ['p1', 'p2'].map((id) => ({ id, name: 'Proyecto ' + id, organizationId: 'o1', organizationName: 'Org' }));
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
    if (path === '/projects' && method === 'POST') {
      const body = request.postDataJSON();
      const created = { id: 'p3', name: body.name, organizationId: body.organizationId, organizationName: 'Org vacía' };
      projects.push(created);
      return ok(created);
    }
    if (path === '/projects') return ok(projects);
    if (path === '/organizations') return ok([{ id: 'o1', name: 'Org' }, { id: 'o2', name: 'Org vacía' }]);
    if (path.endsWith('/access')) {
      return ok({ projectId: path.split('/')[2], canCreateRootVersions: canEdit, versions: [{ versionId: 'v1', canEdit, canEditConnections: canEdit }] });
    }
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: 'Versión A', nodes: [] }]);
    if (path === '/version/v1/node' && method === 'POST') {
      const body = request.postDataJSON();
      const created = { id: 'new' + data.nodes.length, identity: 'i-new' + data.nodes.length, name: body.name, state: body.state, type: body.type, graphData: body.graphData };
      data.nodes.push(created);
      return ok(created);
    }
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
    if (path === '/version/v1/connection' && method === 'POST') {
      const created = { id: 'c' + data.connections.length, identity: 'i-c' + data.connections.length, ...request.postDataJSON() };
      data.connections.push(created);
      return ok(created);
    }
    const detail = data.nodes.find((n) => path === `/version/v1/node/${n.id}`);
    if (detail) return ok({ ...detail, lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0,
      attributes: { maxCollectionCapacity: 10, maxTransportCapacity: 10 } });
    return ok([]);
  });
  await page.goto(APP + '/editor');
  await page.locator('.react-flow__node').first().waitFor();
  await page.waitForTimeout(500);
  return { context, page, writes, errors, data };
}

try {
  const { context, page, writes, errors, data } = await open();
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
  // Saved on release, after the previous save's reload: wait for the request rather than a fixed time.
  for (let i = 0; i < 20 && writes.length < 2; i++) await settle();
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

  // An unsaved name: opening the form asks first. «Seguir editando» keeps it.
  const discard = page.getByRole('dialog', { name: 'Hay cambios sin guardar' });
  await page.getByLabel('Nombre', { exact: true }).fill('Pozo Nort');
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await discard.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Seguir editando');
  await discard.getByRole('button', { name: 'Seguir editando', exact: true }).click();
  await discard.waitFor({ state: 'hidden' });
  assert.equal(await page.getByLabel('Nombre', { exact: true }).inputValue(), 'Pozo Nort');
  // Another node asks too; Escape keeps the edit and the selection. The wider node card puts the middle of
  // «b» under the docked panel, so it is clicked near its top left corner; the canvas shows the page's
  // selection again once the question closes, so it is read after a settle.
  await page.locator('.react-flow__node[data-id="b"]').click({ position: { x: 24, y: 24 } });
  await discard.waitFor();
  await page.keyboard.press('Escape');
  await discard.waitFor({ state: 'hidden' });
  await settle();
  assert.equal(await page.getByLabel('Nombre', { exact: true }).inputValue(), 'Pozo Nort');
  assert.equal(await page.locator('.react-flow__node.selected').getAttribute('data-id'), 'a');
  // «Descartar cambios» goes on to the form, which starts from the saved values.
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await discard.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  assert.deepEqual(writes, []);

  // Opening a form focuses its first editable field.
  await page.getByRole('heading', { name: 'Editar nodo' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.value), 'Pozo Norte');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-id')), 'a', 'closing the edit form does not return to the node');
  await page.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Pozo', exact: true }).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'node-form-type');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Agregar nodo');

  // The rejected-connection warning has a 24px close target.
  await page.locator('.react-flow__node[data-id="b"]').click();
  await page.getByRole('button', { name: 'Conectar con otro nodo…' }).click();
  // Two nodes at zoom 2 do not fit beside the docked panel: keeping «Red Sur» in view pushed «Pozo Norte» out.
  // Focused with the keyboard, it is brought back clear of the tool rows (WCAG 2.4.11).
  // (A key first, so Chrome treats the focus as keyboard focus, `:focus-visible`, as a Tab would.)
  await page.keyboard.press('Shift');
  await first.focus();
  await page.waitForTimeout(300);
  const revealed = await first.boundingBox();
  const canvasEdge = await page.locator('.react-flow').boundingBox();
  assert.ok(revealed.x >= canvasEdge.x && revealed.x + revealed.width <= canvasEdge.x + canvasEdge.width,
    `the focused node is covered: ${JSON.stringify(revealed)}`);
  await page.keyboard.press('Enter');
  const close = page.getByRole('button', { name: 'Cerrar', exact: true });
  const box = await close.boundingBox();
  assert.ok(box.height >= 24 && box.width >= 24, JSON.stringify(box));
  await close.click();

  // The floating tools: the version select (no organization or project select is left), then «Nueva versión»,
  // the view group, «Ayuda» and «Agregar nodo», in that tab order, each with a visible focus ring.
  assert.equal(await page.getByLabel('Organización', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Proyecto', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('group', { name: 'Vista' }).getByRole('button').count(), 2);
  await page.getByLabel('Versión', { exact: true }).focus();
  const order = [];
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => {
      const el = document.activeElement;
      return `${el.getAttribute('aria-label') ?? el.textContent.trim()}|${getComputedStyle(el).boxShadow !== 'none'}`;
    }));
  }
  assert.deepEqual(order, ['Nueva versión|true', 'Diagrama|true', 'Mapa|true', 'Ayuda|true', 'Agregar nodo|true']);
  const helpBox = await page.getByRole('button', { name: 'Ayuda', exact: true }).boundingBox();
  assert.ok(helpBox.width >= 32 && helpBox.height >= 32, JSON.stringify(helpBox));
  const addBox = await page.getByRole('button', { name: 'Agregar nodo', exact: true }).boundingBox();
  assert.equal(Math.round(addBox.height), 40);

  // «Agregar nodo» is a menu button: Enter opens it on the first type, the arrows wrap, Home and End jump,
  // Escape closes it and gives the focus back; space opens it too, a click outside closes it.
  const addButton = page.getByRole('button', { name: 'Agregar nodo', exact: true });
  const typeMenu = page.getByRole('menu', { name: 'Tipo de nodo' });
  const focused = () => page.evaluate(() => {
    const el = document.activeElement;
    return `${el.getAttribute('aria-label') ?? el.textContent.trim()}|${getComputedStyle(el).boxShadow !== 'none'}`;
  });
  assert.equal(await addButton.getAttribute('aria-haspopup'), 'menu');
  assert.equal(await addButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('[draggable="true"]').count(), 0, 'something can still be dragged onto the canvas');
  await page.keyboard.press('Enter');
  await typeMenu.waitFor();
  assert.equal(await addButton.getAttribute('aria-expanded'), 'true');
  assert.equal(await addButton.getAttribute('aria-controls'), await typeMenu.getAttribute('id'));
  assert.equal(await focused(), 'Pozo|true');
  assert.deepEqual(
    await typeMenu.getByRole('group').evaluateAll((groups) =>
      groups.map((g) => `${document.getElementById(g.getAttribute('aria-labelledby')).textContent}:${g.querySelectorAll('[role="menuitem"]').length}`)),
    ['Extracción y tratamiento:3', 'Transporte:3', 'Licuefacción y exportación:4', 'Consumo:2'],
  );
  for (const [key, name] of [['ArrowDown', 'Red de recolección'], ['End', 'Consumo industrial'], ['ArrowDown', 'Pozo'], ['ArrowUp', 'Consumo industrial'], ['Home', 'Pozo']]) {
    await page.keyboard.press(key);
    assert.equal(await focused(), `${name}|true`, key);
  }
  for (const item of await typeMenu.getByRole('menuitem').all()) {
    const b = await item.boundingBox();
    assert.ok(b.height >= 24 && b.width >= 24, `${await item.textContent()}: ${JSON.stringify(b)}`);
    assert.equal(await item.evaluate((el) => el.scrollWidth <= el.clientWidth), true, `${await item.textContent()} is cut`);
  }
  await page.keyboard.press('Escape');
  await typeMenu.waitFor({ state: 'detached' });
  assert.equal(await addButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Agregar nodo');
  await page.keyboard.press('Space');
  await typeMenu.waitFor();
  const outside = await page.locator('.react-flow').boundingBox();
  await page.mouse.click(outside.x + 40, outside.y + 100);
  await typeMenu.waitFor({ state: 'detached' });

  // One type of each group, chosen with Enter, space and a click: the form opens on that type with the focus on
  // its first field; the new nodes go to the visible middle and never land on another node.
  const created = [];
  for (const [name, how, type] of [['Red de recolección', 'Enter', 'GATHERING_NETWORK'], ['Gasoducto', 'Space', 'PIPELINE'], ['Buque metanero', 'click', 'LNG_CAMER'], ['Consumo interno', 'click', 'INTERNAL_CONSUMPTION']]) {
    await addButton.click();
    const item = typeMenu.getByRole('menuitem', { name, exact: true });
    if (how === 'click') await item.click();
    else { await item.focus(); await page.keyboard.press(how); }
    await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
    assert.equal(await typeMenu.count(), 0, `${how}: the menu stays open`);
    assert.equal(await page.locator('#node-form-type').inputValue(), type, how);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'node-form-type', `${how}: the focus is not on the form`);
    // The form's footer has the only «Cancelar»; «Agregar nodo» stays in the bottom row.
    assert.equal(await page.getByRole('button', { name: 'Agregar nodo', exact: true }).count(), 1, how);
    assert.equal(await page.getByRole('button', { name: 'Cancelar', exact: true }).count(), 1);
    await page.getByLabel('Nombre', { exact: true }).fill(`Nuevo ${how} ${type}`);
    await fillRequired(page);
    await page.getByRole('button', { name: 'Crear nodo', exact: true }).click();
    await page.getByRole('button', { name: 'Crear nodo', exact: true }).waitFor({ state: 'hidden' });
    await page.locator(`.react-flow__node:has-text("Nuevo ${how} ${type}")`).waitFor();
    // The new node ends selected, with its data in the panel, and the focus back on «Agregar nodo».
    await page.locator(`.react-flow__node.selected:has-text("Nuevo ${how} ${type}")`).waitFor();
    await settle();
    assert.equal(await page.getByRole('complementary', { name: 'Datos del nodo' }).getByLabel('Nombre', { exact: true }).inputValue(), `Nuevo ${how} ${type}`);
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Agregar nodo', how);
    await page.waitForTimeout(300);
    const newBox = await page.locator('.react-flow__node.selected').boundingBox();
    const canvasBox = await page.locator('.react-flow').boundingBox();
    assert.ok(newBox.x >= canvasBox.x + 11 && newBox.x + newBox.width <= canvasBox.x + canvasBox.width - 11
      && newBox.y >= canvasBox.y + 71 && newBox.y + newBox.height <= canvasBox.y + canvasBox.height - 71,
      `${how}: the new node is not fully visible ${JSON.stringify([newBox, canvasBox])}`);
    created.push(writes.find((w) => w.method === 'POST' && w.body.name === `Nuevo ${how} ${type}`).body.graphData.graphPosition);
  }
  const rects = await page.locator('.react-flow__node').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    return { name: el.textContent, x: r.x, y: r.y, width: r.width, height: r.height };
  }));
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.ok(!overlapsBox(rects[i], rects[j]), `${rects[i].name} lands on ${rects[j].name}`);
    }
  }
  const flowBox = await page.locator('.react-flow').boundingBox();
  assert.equal(new Set(created.map((p) => `${p.x},${p.y}`)).size, 4, JSON.stringify(created));

  // «Cancelar» without anything typed closes the form at once, creates nothing and gives the focus back.
  writes.length = 0;
  await addButton.click();
  await typeMenu.getByRole('menuitem', { name: 'Planta compresora', exact: true }).click();
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor({ state: 'detached' });
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Agregar nodo');
  // With a name typed, «Cancelar» and «Cerrar» ask first; «Seguir editando» keeps it, «Descartar cambios» drops it.
  const discardDialog = page.getByRole('dialog');
  await addButton.click();
  await typeMenu.getByRole('menuitem', { name: 'Terminal portuaria', exact: true }).click();
  await page.getByLabel('Nombre', { exact: true }).fill('A medias');
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await discardDialog.getByRole('button', { name: 'Seguir editando', exact: true }).click();
  assert.equal(await page.getByLabel('Nombre', { exact: true }).inputValue(), 'A medias');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await discardDialog.getByRole('button', { name: 'Seguir editando', exact: true }).click();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await discardDialog.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor({ state: 'detached' });
  assert.deepEqual(writes.filter((w) => w.method === 'POST'), [], 'a cancelled form created a node');

  // A double click on empty canvas opens the form on the type selector (the type is not chosen yet), and the
  // node goes to that point.
  const spot = { x: 120, y: flowBox.height - 150 };
  const [tx, ty, zoom] = await page.locator('.react-flow__viewport').evaluate((el) => {
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
    return [m.e, m.f, m.a];
  });
  await page.locator('.react-flow__pane').dblclick({ position: spot });
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'node-form-type');
  await page.locator('#node-form-type').selectOption('SEAPORT_TERMINAL');
  await page.getByLabel('Nombre', { exact: true }).fill('Por doble clic');
  await fillRequired(page);
  await page.getByRole('button', { name: 'Crear nodo', exact: true }).click();
  await page.locator('.react-flow__node:has-text("Por doble clic")').waitFor();
  const atSpot = writes.find((w) => w.method === 'POST' && w.body.name === 'Por doble clic').body;
  assert.equal(atSpot.type.nodeType ?? atSpot.type, 'SEAPORT_TERMINAL');
  assert.ok(Math.abs(atSpot.graphData.graphPosition.x - (spot.x - tx) / zoom) < 1 && Math.abs(atSpot.graphData.graphPosition.y - (spot.y - ty) / zoom) < 1,
    `the double-clicked node is not at the point: ${JSON.stringify(atSpot.graphData.graphPosition)}`);
  await page.locator('.react-flow__node.selected:has-text("Por doble clic")').waitFor();

  // A double click at the right edge with the panel closed: opening it narrows the canvas over that point, and
  // the node created there still ends selected and in view.
  await page.getByRole('button', { name: 'Cerrar panel', exact: true }).click();
  await settle();
  const wide = await page.locator('.react-flow').boundingBox();
  await page.locator('.react-flow__pane').dblclick({ position: { x: wide.width - 60, y: wide.height / 2 + 120 } });
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
  await page.locator('#node-form-type').selectOption('SEAPORT_TERMINAL');
  await page.getByLabel('Nombre', { exact: true }).fill('Al borde');
  await fillRequired(page);
  await page.getByRole('button', { name: 'Crear nodo', exact: true }).click();
  const edgeNode = page.locator('.react-flow__node.selected:has-text("Al borde")');
  await edgeNode.waitFor();
  await page.waitForTimeout(600);
  const edgeBox = await edgeNode.boundingBox();
  const narrow = await page.locator('.react-flow').boundingBox();
  assert.ok(edgeBox.x >= narrow.x && edgeBox.x + edgeBox.width <= narrow.x + narrow.width, `the new node is out of view: ${JSON.stringify([edgeBox, narrow])}`);
  writes.length = 0;

  // Keyboard. Enter without a name sends nothing and says why; Escape closes an untouched form back to «Agregar nodo».
  const openForm = async (name) => {
    await addButton.click();
    await typeMenu.getByRole('menuitem', { name, exact: true }).click();
    await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
  };
  const formHeading = page.getByRole('heading', { name: 'Agregar nodo' });
  const nameField = page.getByLabel('Nombre', { exact: true });
  const curve = page.getByLabel('Declinación anual (puntos porcentuales)', { exact: true });
  const curveError = page.getByText('Ingresá un valor entre 0 y 100.', { exact: true });
  await openForm('Pozo');
  assert.equal(await curveError.count(), 0, 'the curve complains before any interaction');
  assert.equal(await page.getByText('Escribí un nombre.', { exact: true }).count(), 0, 'the name complains on opening');
  await nameField.press('Enter');
  await page.getByText('Escribí un nombre.', { exact: true }).waitFor();
  await page.getByText('Revisá 4 campos', { exact: true }).waitFor();
  assert.equal(await nameField.evaluate((el) => el === document.activeElement), true);
  assert.equal(await nameField.getAttribute('aria-invalid'), 'true');
  assert.equal(await formHeading.count(), 1);
  await page.keyboard.press('Escape');
  await formHeading.waitFor({ state: 'detached' });
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Agregar nodo');
  assert.deepEqual(writes, []);

  // With something typed Escape asks; Escape again keeps editing and the focus returns to the field. The canvas
  // selection is left alone.
  const selectedBefore = await page.locator('.react-flow__node.selected').count();
  await openForm('Pozo');
  await nameField.fill('Con Escape');
  await nameField.press('Escape');
  await discardDialog.waitFor();
  await settle();
  await page.keyboard.press('Escape');
  await discardDialog.waitFor({ state: 'hidden' });
  assert.equal(await nameField.inputValue(), 'Con Escape');
  assert.equal(await nameField.evaluate((el) => el === document.activeElement), true);
  assert.equal(await page.locator('.react-flow__node.selected').count(), selectedBefore);

  // The curve complains once its input is left, and Enter with it invalid sends nothing and focuses it.
  await page.getByLabel('Vida útil (meses)', { exact: true }).fill('240');
  await page.getByLabel('Capacidad máxima de recolección', { exact: true }).fill('100');
  await curve.focus();
  await page.keyboard.press('Tab');
  await curveError.waitFor();
  await nameField.press('Enter');
  await settle();
  assert.equal(await curve.evaluate((el) => el === document.activeElement), true);
  assert.deepEqual(writes, []);

  // The footer stays put while the fields scroll.
  const submit = page.getByRole('button', { name: 'Crear nodo', exact: true });
  const submitAt = await submit.boundingBox();
  const scroller = page.locator('aside form > .overflow-y-auto');
  assert.ok(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight), 'nothing to scroll');
  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  assert.deepEqual(await submit.boundingBox(), submitAt);
  for (const name of ['Cerrar', 'Cancelar', 'Crear nodo']) {
    const b = await page.getByRole('button', { name, exact: true }).boundingBox();
    assert.ok(b.width >= 24 && b.height >= 24, name);
  }

  // Changing the type keeps what was typed: shared fields carry over and the rest comes back with its type.
  await page.getByLabel('Riqueza del gas (0–1)', { exact: true }).fill('0.5');
  await page.locator('#node-form-type').selectOption('PIPELINE');
  await page.getByLabel('Longitud', { exact: true }).fill('12');
  await page.locator('#node-form-type').selectOption('GATHERING_NETWORK');
  assert.equal(await page.getByLabel('Longitud', { exact: true }).inputValue(), '12');
  await page.locator('#node-form-type').selectOption('WELL');
  assert.equal(await page.getByLabel('Riqueza del gas (0–1)', { exact: true }).inputValue(), '0.5');
  assert.equal(await discardDialog.count(), 0);

  // Choosing a type in the menu over a form with data asks, and discarding starts a new form.
  await addButton.click();
  await typeMenu.getByRole('menuitem', { name: 'Gasoducto', exact: true }).click();
  await discardDialog.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  await settle();
  assert.equal(await page.locator('#node-form-type').inputValue(), 'PIPELINE');
  assert.equal(await nameField.inputValue(), '');

  // A failed save keeps the form as typed, without an unhandled error.
  const refuse = (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 500, json: { success: false, message: 'Internal error' } })
    : route.fallback();
  await context.route('**/api/v1/version/v1/node', refuse);
  await nameField.fill('Con Enter');
  await fillRequired(page);
  await nameField.press('Enter');
  const serverAlert = page.getByRole('alert').filter({ hasText: 'El servidor no pudo guardar el nodo. Revisá los valores e intentá de nuevo.' });
  await serverAlert.waitFor();
  await settle();
  // Told once, inside the panel; the button works again and keeps the keyboard in the form.
  assert.equal(await page.getByRole('alert').count(), 1, 'the failure is repeated over the canvas');
  assert.equal(await page.locator('aside form [role="alert"]').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Crear nodo', exact: true }).isEnabled(), true);
  assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('aside form'))), true);
  assert.equal(await nameField.inputValue(), 'Con Enter');
  await context.unroute('**/api/v1/version/v1/node', refuse);

  // Enter in a field sends a valid form once.
  writes.length = 0;
  await nameField.press('Enter');
  await page.locator('.react-flow__node.selected:has-text("Con Enter")').waitFor();
  assert.equal(writes.filter((w) => w.method === 'POST').length, 1);
  assert.deepEqual(errors.filter((e) => !/500/.test(e)), []);

  // Saving an edit may bring the node back under another id (clone on write): the focus follows it.
  const cloned = async (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    const target = data.nodes.find((n) => n.id === 'b');
    Object.assign(target, { id: 'b2' });
    await route.fulfill({ json: { success: true, data: target, message: 'OK' } });
  };
  await context.route('**/api/v1/version/v1/node/b', cloned);
  await page.locator('.react-flow__node[data-id="b"]').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('heading', { name: 'Editar nodo' }).waitFor();
  await page.getByLabel('Nombre', { exact: true }).press('Enter');
  await page.getByRole('heading', { name: 'Editar nodo' }).waitFor({ state: 'detached' });
  await page.locator('.react-flow__node[data-id="b2"]').waitFor();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-id')), 'b2');
  data.nodes.find((n) => n.id === 'b2').id = 'b';
  await context.unroute('**/api/v1/version/v1/node/b', cloned);
  await page.reload();
  await page.locator('.react-flow__node[data-id="b"]').waitFor();
  await page.waitForTimeout(500);
  writes.length = 0;
  // The minimap starts folded behind a named button; open, it is kept for this person after a reload too.
  const minimapButton = page.getByRole('button', { name: 'Minimapa', exact: true });
  assert.equal(await minimapButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.locator('.react-flow__minimap').count(), 0);
  await minimapButton.click();
  assert.equal(await minimapButton.getAttribute('aria-expanded'), 'true');
  await page.locator('.react-flow__minimap').waitFor();
  // No lock among the zoom controls: zoom in, zoom out and fit only.
  assert.deepEqual(await page.locator('.react-flow__controls button').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label'))),
    ['Acercar', 'Alejar', 'Ajustar la vista']);
  // The minimap's state is kept for this person after a reload.
  await page.reload();
  await page.locator('.react-flow__node').first().waitFor();
  await page.locator('.react-flow__minimap').waitFor();
  assert.equal(await minimapButton.getAttribute('aria-expanded'), 'true');
  await minimapButton.click();
  assert.equal(await page.locator('.react-flow__minimap').count(), 0);

  // The «?» help: a popover with aria-expanded; Escape closes it and gives the focus back, a click outside closes it.
  const helpButton = page.getByRole('button', { name: 'Ayuda', exact: true });
  const helpRegion = page.getByRole('region', { name: 'Cómo usar el diagrama' });
  await helpButton.click();
  assert.equal(await helpButton.getAttribute('aria-expanded'), 'true');
  assert.match(await helpRegion.textContent(), /Agregar.*Conectar/s);
  await page.keyboard.press('Escape');
  assert.equal(await helpRegion.count(), 0);
  assert.equal(await helpButton.getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Ayuda');
  await helpButton.click();
  await page.locator('.react-flow__pane').click({ position: { x: 500, y: 500 } });
  assert.equal(await helpRegion.count(), 0);

  // The panel docks at the right only while a node is selected; the canvas gets narrower and wider again.
  const dataPanel = page.getByRole('complementary', { name: 'Datos del nodo' });
  assert.equal(await dataPanel.count(), 0);
  const fullWidth = (await page.locator('.react-flow').boundingBox()).width;
  await page.locator('.react-flow__node[data-id="b"]').click();
  await dataPanel.waitFor();
  const narrowWidth = (await page.locator('.react-flow').boundingBox()).width;
  assert.equal(Math.round(fullWidth - narrowWidth), 360);
  // Tab order: the canvas, then the panel — the minimap button is the canvas's last stop.
  await minimapButton.focus();
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Cerrar panel');
  // Its close button clears the selection and gives the focus back to the node.
  await page.keyboard.press('Enter');
  await dataPanel.waitFor({ state: 'detached' });
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-id')), 'b');
  assert.equal(Math.round((await page.locator('.react-flow').boundingBox()).width), Math.round(fullWidth));

  // On the map, a marker opens the same panel, editable with the same permissions.
  await page.getByRole('button', { name: 'Mapa', exact: true }).click();
  await page.locator('.maplibregl-marker').first().waitFor();
  await page.locator('.maplibregl-marker').first().click();
  await dataPanel.waitFor();
  assert.equal(await dataPanel.getByLabel('Nombre', { exact: true }).inputValue(), 'Red Sur');
  assert.equal(await dataPanel.getByLabel('Nombre', { exact: true }).isDisabled(), false);
  await dataPanel.getByRole('button', { name: 'Editar', exact: true }).click();
  await page.getByRole('heading', { name: 'Editar nodo' }).waitFor();
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
  await settle();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-node-id')), 'b', 'the focus is not on the marker');
  await page.getByRole('button', { name: 'Cerrar panel', exact: true }).click();
  await dataPanel.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Diagrama', exact: true }).click();
  await page.locator('.react-flow__node').first().waitFor();
  writes.length = 0;

  // The top bar names organization and project, groups the menu by organization and links
  // to Proyectos under the organization that has none. It creates nothing itself.
  const topBar = page.locator('header').first();
  const switcher = topBar.getByRole('button', { name: /^Proyecto activo:/ });
  assert.equal(await switcher.getAttribute('aria-label'), 'Proyecto activo: Proyecto p1, de Org');
  assert.match(await switcher.textContent(), /Org \/ Proyecto p1/);
  await switcher.click();
  const menu = page.getByRole('menu', { name: 'Cambiar de proyecto' });
  await menu.waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-checked')), 'true');
  assert.deepEqual(
    await menu.getByRole('group').evaluateAll((groups) =>
      groups.map((g) => document.getElementById(g.getAttribute('aria-labelledby')).textContent)),
    ['Org', 'Org vacía'],
  );
  assert.equal(await menu.getByRole('menuitem', { name: EMPTY }).count(), 1);
  const toProjects = menu.getByRole('menuitem', { name: 'Ir a Proyectos', exact: true });
  const hasFocus = (locator) => locator.evaluate((el) => el === document.activeElement);
  assert.equal(await menu.getByText(/Crear proyecto|Nuevo proyecto/).count(), 0);
  await page.keyboard.press('End');
  assert.ok(await hasFocus(toProjects), 'End reaches the link');
  assert.match(await toProjects.evaluate((el) => getComputedStyle(el).boxShadow), /inset/, 'visible focus ring');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-checked')), 'true', 'wraps to the first');
  await page.keyboard.press('ArrowUp');
  assert.ok(await hasFocus(toProjects));
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-checked')), 'true');
  await page.keyboard.press('End');
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  assert.ok(await hasFocus(switcher), 'Escape returns to the trigger');
  await page.keyboard.press('Enter');
  await menu.waitFor();
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await menu.waitFor({ state: 'detached' });
  // Enter and the space bar follow the link.
  for (const key of ['Enter', ' ']) {
    await switcher.click();
    await page.keyboard.press('End');
    await page.keyboard.press(key);
    await page.waitForURL('**/projects');
    await menu.waitFor({ state: 'detached' });
    assert.ok(await hasFocus(switcher), `focus after ${JSON.stringify(key)}`);
    if (key === 'Enter') {
      await page.goBack();
      await page.locator('.react-flow__node').first().waitFor();
    }
  }
  // A project created in Proyectos shows up in the switcher and can be picked.
  await page.getByRole('button', { name: 'Nuevo proyecto', exact: true }).first().click();
  const newProject = page.getByRole('dialog', { name: 'Nuevo proyecto' });
  await newProject.waitFor();
  assert.equal(await newProject.getByLabel('Organización', { exact: true }).inputValue(), '');
  await newProject.getByLabel('Nombre del proyecto').fill('Proyecto nuevo');
  await newProject.getByLabel('Organización', { exact: true }).selectOption('o2');
  await newProject.getByRole('button', { name: 'Crear proyecto', exact: true }).click();
  await newProject.waitFor({ state: 'hidden' });
  assert.deepEqual(writes.filter((w) => w.path === '/projects').map((w) => w.body.organizationId), ['o2']);
  await switcher.click();
  await menu.getByRole('menuitemradio', { name: 'Proyecto nuevo', exact: true }).click();
  await topBar.getByRole('button', { name: 'Proyecto activo: Proyecto nuevo, de Org vacía' }).waitFor();
  await page.locator('nav[aria-label="Secciones"] a[href="/editor"]').click();
  await page.locator('.react-flow__node').first().waitFor();
  // And back to the first project.
  await switcher.click();
  await page.getByRole('menuitemradio', { name: 'Proyecto p1', exact: true }).click();
  await topBar.getByRole('button', { name: 'Proyecto activo: Proyecto p1, de Org' }).waitFor();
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
  // Organizations are created in Administración › Organizaciones, never from the editor.
  assert.equal(await page.getByRole('button', { name: 'Nueva organización' }).count(), 0);
  assert.deepEqual(errors, []);
  await context.close();

  // Paso 3b: errors by field, required fields, server errors and the protection of unsaved changes.
  {
    const guarded = await open();
    const { page } = guarded;
    const wait = () => page.waitForTimeout(300);
    const unsavedDialog = page.getByRole('dialog', { name: 'Hay cambios sin guardar' });
    const keep = unsavedDialog.getByRole('button', { name: 'Seguir editando', exact: true });
    const drop = unsavedDialog.getByRole('button', { name: 'Descartar cambios', exact: true });
    const nameInput = page.getByLabel('Nombre', { exact: true });
    const lifespanInput = page.getByLabel('Vida útil (meses)', { exact: true });
    const heading = page.getByRole('heading', { name: 'Agregar nodo' });
    const path = () => new URL(page.url()).pathname;
    const sidebar = (href) => page.locator(`nav[aria-label="Secciones"] a[href="${href}"]`);
    const focused = (locator) => locator.evaluate((el) => el === document.activeElement);
    const describedBy = (locator) => locator.evaluate((el) => (el.getAttribute('aria-describedby') ?? '')
      .split(' ').filter(Boolean).map((id) => document.getElementById(id)?.textContent).join(' '));
    const newWell = async () => {
      await page.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Pozo', exact: true }).click();
      await heading.waitFor();
    };

    // Without changes nothing asks: not the sidebar, the project switcher or a reload.
    const unloads = [];
    page.on('dialog', (native) => { unloads.push(native.type()); void native.dismiss(); });
    await newWell();
    await sidebar('/app').click();
    await page.waitForFunction(() => location.pathname !== '/editor');
    assert.equal(await unsavedDialog.count(), 0);
    await sidebar('/editor').click();
    await page.locator('.react-flow__node').first().waitFor();
    await wait();
    await newWell();
    await page.reload();
    await page.locator('.react-flow__node').first().waitFor();
    await wait();
    assert.deepEqual(unloads, []);
    // History to go back to, inside the app.
    await sidebar('/app').click();
    await page.waitForFunction(() => location.pathname !== '/editor');
    await sidebar('/editor').click();
    await page.locator('.react-flow__node').first().waitFor();
    await wait();
    await newWell();

    // «Operación y mantenimiento» is never folded, and the useful life is above the parameters of the type.
    assert.equal(await page.getByRole('button', { name: 'Operación y mantenimiento', exact: true }).count(), 0);
    assert.equal(await lifespanInput.isVisible(), true);
    const capacity = page.getByLabel('Capacidad máxima de recolección', { exact: true });
    assert.ok((await lifespanInput.boundingBox()).y < (await capacity.boundingBox()).y);

    await nameInput.fill('Pozo 3b');
    await page.getByLabel('Declinación anual (puntos porcentuales)', { exact: true }).fill('8');
    await lifespanInput.fill('240');
    await capacity.fill('100');

    // Gas richness 2: the error waits for the field to be left, then is tied to it and counted when sending.
    const richness = page.getByLabel('Riqueza del gas (0–1)', { exact: true });
    await richness.fill('2');
    assert.equal(await richness.getAttribute('aria-invalid'), null);
    await richness.press('Tab');
    assert.equal(await richness.getAttribute('aria-invalid'), 'true');
    assert.equal(await describedBy(richness), 'Tiene que estar entre 0 y 1.');
    await nameInput.press('Enter');
    await page.getByText('Revisá 1 campo', { exact: true }).waitFor();
    await wait();
    assert.equal(await focused(richness), true);
    assert.deepEqual(guarded.writes, []);
    await richness.fill('0.8');
    assert.equal(await richness.getAttribute('aria-invalid'), null);
    assert.equal(await page.getByText('Revisá 1 campo', { exact: true }).count(), 0);

    // Text that is not a number stays on screen, is marked, and clearing it clears the error (it sends 0).
    const surface = page.getByLabel('Superficie', { exact: true });
    await surface.pressSequentially('e');
    await surface.press('Tab');
    await wait();
    assert.equal(await surface.getAttribute('aria-invalid'), 'true', 'text that is not a number passes');
    assert.equal(await surface.evaluate((el) => el.validity.badInput), true, 'the typed text was wiped');
    await nameInput.press('Enter');
    await wait();
    assert.equal(await focused(surface), true);
    assert.deepEqual(guarded.writes, []);
    await surface.press('ControlOrMeta+A');
    await surface.press('Backspace');
    assert.equal(await surface.getAttribute('aria-invalid'), null);

    // Empty required fields and a useful life of 0 send nothing; each says why.
    await lifespanInput.fill('0');
    await capacity.fill('');
    await nameInput.press('Enter');
    await page.getByText('Tiene que ser mayor que 0: con 0 el nodo nunca opera.', { exact: true }).waitFor();
    assert.equal(await describedBy(capacity), 'Completá este campo.');
    await page.getByText('Revisá 2 campos', { exact: true }).waitFor();
    await wait();
    assert.equal(await focused(lifespanInput), true);
    assert.deepEqual(guarded.writes, []);
    await lifespanInput.fill('240');
    await capacity.fill('100');

    // Text that is not a number in an operation field is marked too, and sending takes the focus there.
    const losses = page.getByLabel('Pérdidas (%)', { exact: true });
    await losses.pressSequentially('e');
    await losses.press('Tab');
    await wait();
    await nameInput.press('Enter');
    await wait();
    assert.equal(await focused(losses), true);
    await losses.press('ControlOrMeta+A');
    await losses.press('Backspace');

    // A server error by field takes the focus to that field; others stay in the footer.
    let answer = { status: 400, json: { success: false, message: 'Validation error', data: { wastePercentage: 'Rechazado por el servidor' } } };
    const refuse = (route) => route.request().method() === 'POST' ? route.fulfill(answer) : route.fallback();
    await guarded.context.route('**/api/v1/version/v1/node', refuse);
    await nameInput.press('Enter');
    await page.getByText('Rechazado por el servidor', { exact: true }).waitFor();
    await wait();
    assert.equal(await focused(losses), true);
    assert.equal(await page.getByRole('alert').count(), 1);
    await losses.fill('1');
    assert.equal(await losses.getAttribute('aria-invalid'), null);
    for (const [status, message, shown] of [
      [403, 'You are not allowed to edit this version', 'No tenés permiso para editar esta versión.'],
      [409, 'El escenario cambió desde otra pantalla', 'El escenario cambió desde otra pantalla.'],
    ]) {
      answer = { status, json: { success: false, message } };
      await nameInput.press('Enter');
      await page.getByRole('alert').filter({ hasText: shown }).waitFor();
      assert.equal(await page.getByRole('alert').count(), 1, String(status));
      assert.equal(await nameInput.inputValue(), 'Pozo 3b');
    }
    // No answer at all.
    const down = (route) => route.request().method() === 'POST' ? route.abort() : route.fallback();
    await guarded.context.route('**/api/v1/version/v1/node', down);
    await page.getByRole('button', { name: 'Crear nodo', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: 'No se pudo crear el nodo' }).waitFor();
    assert.equal(await page.getByRole('alert').count(), 1);
    await guarded.context.unroute('**/api/v1/version/v1/node', down);
    await guarded.context.unroute('**/api/v1/version/v1/node', refuse);

    // Leaving asks: sidebar, the link to Escenarios, the back button and the project switcher. «Seguir editando»
    // takes the first focus, and keeping stays put with everything typed.
    const kept = async (label) => {
      await unsavedDialog.waitFor();
      await wait();
      assert.equal(await focused(keep), true, label);
      await keep.click();
      await unsavedDialog.waitFor({ state: 'hidden' });
      await wait();
      assert.equal(path(), '/editor', label);
      assert.equal(await nameInput.inputValue(), 'Pozo 3b', label);
    };
    const switcher = page.locator('header').first().getByRole('button', { name: /^Proyecto activo:/ });
    const chooseOther = async () => {
      await switcher.click();
      await page.getByRole('menuitemradio', { name: 'Proyecto p2', exact: true }).click();
    };
    const scenariosLink = page.locator('aside form').getByRole('link', { name: 'Escenarios', exact: true });
    assert.equal(await scenariosLink.getAttribute('href'), '/projects/p1/scenario-configurations');
    await sidebar('/app').click();
    await kept('sidebar');
    await scenariosLink.click();
    await kept('Escenarios link');
    await page.evaluate(() => history.back());
    await kept('back button');
    await chooseOther();
    await kept('project switcher');
    await switcher.click();
    await page.getByRole('menuitem', { name: 'Ir a Proyectos', exact: true }).click();
    await kept('link to Proyectos');
    assert.match(await switcher.getAttribute('aria-label'), /Proyecto p1,/);
    // Picking the project already in use asks nothing.
    await switcher.click();
    await page.getByRole('menuitemradio', { name: 'Proyecto p1', exact: true }).click();
    await wait();
    assert.equal(await unsavedDialog.count(), 0);
    // Reload or close: the browser's own warning.
    await nameInput.focus();
    await page.evaluate(() => { setTimeout(() => location.reload(), 0); });
    await page.waitForTimeout(800);
    assert.deepEqual(unloads, ['beforeunload']);
    assert.equal(await nameInput.inputValue(), 'Pozo 3b');

    // Discarding goes where the person was going: another project, another screen, back.
    await chooseOther();
    await drop.click();
    await page.locator('header').first().getByRole('button', { name: 'Proyecto activo: Proyecto p2, de Org' }).waitFor();
    await page.locator('.react-flow__node').first().waitFor();
    await wait();
    assert.equal(await heading.count(), 0);
    await newWell();
    await nameInput.fill('Se descarta');
    await scenariosLink.click();
    await drop.click();
    await page.waitForURL(/\/projects\/p2\/scenario-configurations$/);
    await page.evaluate(() => history.back());
    await page.waitForURL(/\/editor$/);
    await page.locator('.react-flow__node').first().waitFor();
    await wait();
    await newWell();
    await nameInput.fill('Se descarta');
    await page.evaluate(() => history.back());
    await drop.click();
    // The entry before the editor is where the person came from.
    await page.waitForURL(/\/app$/);
    assert.equal(unloads.length, 1);
    assert.deepEqual(guarded.errors, []);
    await guarded.context.close();
  }

  // Confirming a connection deletion by double click deletes it.
  const second = await open();
  await second.page.locator('.react-flow__edge-interaction').dispatchEvent('dblclick');
  await second.page.getByRole('dialog').getByRole('button', { name: 'Eliminar', exact: true }).click();
  await second.page.locator('.react-flow__edge').waitFor({ state: 'detached' });
  assert.deepEqual(second.writes.map((w) => [w.method, w.path]), [['DELETE', '/version/v1/connection/ab']]);
  await second.context.close();

  // Read only, regular user: no «Agregar nodo», no «Nueva versión», no delete, no move.
  const reader = await open({ platformRole: 'USER', canEdit: false });
  assert.equal(await reader.page.getByRole('button', { name: 'Nueva organización' }).count(), 0);
  assert.equal(await reader.page.getByRole('button', { name: 'Agregar nodo', exact: true }).count(), 0);
  assert.equal(await reader.page.getByRole('button', { name: 'Nueva versión', exact: true }).count(), 0);
  assert.equal(await reader.page.getByRole('menu', { name: 'Tipo de nodo' }).count(), 0, 'no type menu without permission');
  assert.equal(await reader.page.locator('[data-slot="bottom-center"] button').count(), 0, 'nothing to add from the bottom row');
  const readOnly = reader.page.locator('.react-flow__node[data-id="a"]');
  await readOnly.focus();
  await reader.page.keyboard.press('Enter');
  await reader.page.getByRole('heading', { name: 'Datos del nodo' }).waitFor();
  for (const key of ['ArrowRight', 'Delete', 'Backspace']) await reader.page.keyboard.press(key);
  await reader.page.locator('.react-flow__edge-interaction').dispatchEvent('dblclick');
  await reader.page.waitForTimeout(400);
  assert.equal(await reader.page.getByRole('dialog').count(), 0);
  assert.ok(await reader.page.getByRole('button', { name: 'Eliminar nodo', exact: true }).isDisabled());
  // The help does not invite who only reads to add, move or connect anything.
  await reader.page.getByRole('button', { name: 'Ayuda', exact: true }).click();
  const readerHelp = await reader.page.getByRole('region', { name: 'Cómo usar el diagrama' }).textContent();
  assert.doesNotMatch(readerHelp, /Agregar|Mover|Conectar|Eliminar/);
  assert.match(readerHelp, /solo lectura/);
  assert.deepEqual(reader.writes, []);
  assert.deepEqual(reader.errors, []);
  await reader.context.close();

  // The name typed in the data panel follows the form's rule: 320 characters can be saved, 321 or none cannot.
  const leaving = await open();
  const lp = leaving.page;
  const question = lp.getByRole('dialog', { name: 'Hay cambios sin guardar' });
  await lp.locator('.react-flow__node[data-id="a"]').click();
  const panel = lp.getByRole('complementary', { name: 'Datos del nodo' });
  const panelName = panel.getByLabel('Nombre', { exact: true });
  const panelSave = panel.getByRole('button', { name: 'Guardar', exact: true });
  for (const [value, message] of [['a'.repeat(321), 'El nombre admite hasta 320 caracteres'], ['   ', 'Escribí un nombre.'], ['', 'Escribí un nombre.']]) {
    await panelName.fill(value);
    await panel.getByText(message, { exact: true }).waitFor();
    assert.equal(await panelName.inputValue(), value, 'the name is not cut short');
    assert.equal(await panelName.getAttribute('aria-invalid'), 'true', message);
    const describedBy = await panelName.getAttribute('aria-describedby');
    assert.equal(await lp.locator(`[id="${describedBy}"]`).textContent(), message);
    assert.equal(await panelName.evaluate((el) => el === document.activeElement), true, 'the error moves the focus');
    assert.equal(await panelSave.isDisabled(), true, message);
    await panelName.press('Enter');
  }
  await panelName.fill('a'.repeat(320));
  assert.equal(await panelName.getAttribute('aria-invalid'), null);
  assert.equal(await panelName.getAttribute('aria-describedby'), null);
  assert.equal(await panelSave.isDisabled(), false);
  assert.deepEqual(leaving.writes, []);

  // Closing the session with unsaved changes asks first. «Seguir editando» keeps the session and the edit.
  const logOut = async (page) => {
    await page.getByRole('button', { name: /Menú de usuario$/ }).click();
    await page.getByRole('menuitem', { name: 'Cerrar sesión', exact: true }).click();
  };
  const onUserButton = () => lp.evaluate(() => /Menú de usuario$/.test(document.activeElement.getAttribute('aria-label') ?? ''));
  await panelName.fill('Sin guardar');
  await logOut(lp);
  await question.waitFor();
  assert.equal(await lp.evaluate(() => document.activeElement.textContent), 'Seguir editando');
  await question.getByRole('button', { name: 'Seguir editando', exact: true }).click();
  await question.waitFor({ state: 'hidden' });
  assert.equal(await onUserButton(), true, 'the focus does not return to the user menu');
  assert.equal(new URL(lp.url()).pathname, '/editor');
  assert.equal(await panelName.inputValue(), 'Sin guardar');
  await logOut(lp);
  await question.waitFor();
  await lp.keyboard.press('Escape');
  await question.waitFor({ state: 'hidden' });
  assert.deepEqual(leaving.writes, [], 'the session was closed or something was saved');
  assert.equal(await lp.evaluate(() => localStorage.getItem('accessToken')), 'test');
  // «Descartar cambios» closes the session, saving nothing and announcing no expiry.
  await logOut(lp);
  await question.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  await lp.waitForURL('**/login');
  await lp.getByRole('heading', { name: 'Iniciar sesión', exact: true }).waitFor();
  assert.deepEqual(leaving.writes.map((w) => [w.method, w.path]), [['POST', '/auth/logout']]);
  assert.equal(await lp.evaluate(() => localStorage.getItem('accessToken')), null);
  assert.equal(await lp.getByText('Tu sesión venció', { exact: false }).count(), 0);
  assert.equal(await lp.getByRole('dialog').count(), 0);
  assert.deepEqual(leaving.errors, []);
  await leaving.context.close();

  // A node form half filled is covered too; with nothing unsaved the session closes at once, even if the request fails.
  const formLeaving = await open();
  const fp = formLeaving.page;
  await fp.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
  await fp.getByRole('menuitem', { name: 'Pozo', exact: true }).click();
  await fp.getByLabel('Nombre', { exact: true }).fill('A medias');
  await logOut(fp);
  await fp.getByRole('dialog', { name: 'Hay cambios sin guardar' }).getByRole('button', { name: 'Seguir editando', exact: true }).click();
  assert.equal(await fp.getByLabel('Nombre', { exact: true }).inputValue(), 'A medias');
  await fp.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await fp.getByRole('button', { name: 'Descartar cambios', exact: true }).click();
  await formLeaving.context.route('**/api/v1/auth/logout', (route) => route.fulfill({ status: 500, json: { success: false } }));
  await logOut(fp);
  await fp.waitForURL('**/login');
  await fp.getByRole('heading', { name: 'Iniciar sesión', exact: true }).waitFor();
  assert.equal(await fp.getByRole('dialog').count(), 0);
  assert.deepEqual(formLeaving.errors, []);
  await formLeaving.context.close();

  // An expired session cannot ask: the next request that cannot renew it ends on the sign-in screen, which says so.
  const expired = await open();
  const ep = expired.page;
  await ep.locator('.react-flow__node[data-id="a"]').click();
  const unauthorized = (route) => route.fulfill({ status: 401, json: { success: false, message: 'Authentication required' } });
  await expired.context.route('**/api/v1/auth/refresh', unauthorized);
  await expired.context.route('**/api/v1/version/v1/node/a/basics', unauthorized);
  const expiredPanel = ep.getByRole('complementary', { name: 'Datos del nodo' });
  await expiredPanel.getByLabel('Nombre', { exact: true }).fill('Se pierde');
  await expiredPanel.getByRole('button', { name: 'Guardar', exact: true }).click();
  await ep.waitForURL('**/login');
  await ep.getByRole('status').filter({ hasText: 'Tu sesión venció. Volvé a iniciar sesión.' }).waitFor();
  assert.equal(await ep.getByRole('dialog').count(), 0);
  assert.deepEqual(expired.errors.filter((message) => !/401/.test(message)), []);
  // A new connection that closes a cycle is saved and announced; one that does not says nothing.
  {
    const { context, page, writes, errors } = await open({
      graph: (node) => ({
        nodes: ['Tramo A', 'Tramo B', 'Tramo C'].map((name, i) => node('p' + i, name, 'PIPELINE', 'TRANSPORTATION', 100 + i * 260)),
        connections: [{ id: 'p01', identity: 'i-p01', fromNodeId: 'p0', toNodeId: 'p1' }],
      }),
    });
    const connect = async (from, to) => {
      await page.locator(`.react-flow__node[data-id="${from}"]`).click();
      await page.getByRole('button', { name: 'Conectar con otro nodo…' }).click();
      await page.locator(`.react-flow__node[data-id="${to}"]`).focus();
      await page.keyboard.press('Enter');
    };
    const notice = page.getByRole('status').filter({ hasText: 'Hay un ciclo en el diagrama' });
    await connect('p1', 'p2');
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 2);
    assert.equal(await notice.count(), 0);
    await connect('p2', 'p0');
    await notice.waitFor();
    assert.match(await notice.textContent(), /Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo/);
    assert.deepEqual(writes.map((w) => [w.method, w.path, w.body.fromNodeId, w.body.toNodeId]), [
      ['POST', '/version/v1/connection', 'p1', 'p2'], ['POST', '/version/v1/connection', 'p2', 'p0'],
    ], 'the cycle is not blocked');
    // The notice can come a frame before React Flow draws the edges again: wait for them instead of counting at once.
    await page.waitForFunction(() => document.querySelectorAll('.react-flow__edge').length === 3);
    assert.deepEqual(errors, []);
    await context.close();
  }

  console.log('PASS: delete confirmation, keyboard selection and moves, focus, close target, canvas tools, «Agregar nodo» menu (keyboard, one node per group, cancel, double click), docked node panel (diagram and map), unsaved-changes question, help, minimap, project switcher (link to Proyectos, project created there), read-only role, data panel name limit, question before closing the session, expired session notice and the notice of a connection that closes a cycle.');
} finally {
  await browser.close();
}
