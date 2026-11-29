/*
 * Value chain editor in a real browser with a fully mocked API: delete
 * confirmation, keyboard selection and moves, focus, permissions, the
 * floating canvas tools and the top bar's project switcher (grouped by
 * organization, with «Crear proyecto» for an organization without projects)
 * and the floating node palette: tab order, Enter/space/click/drag, folding,
 * tooltips on focus and hover, the folded state kept on reload, and new nodes
 * placed in the visible middle without landing on each other; and (paso 2c)
 * the node panel docked at the right in the diagram and on the map, its close
 * button, the question before unsaved edits are lost, the «?» help, and the
 * minimap folded by default and kept on reload.
 * Overlaps and canvas area at three window sizes: canvasLayout-browser.mjs.
 *   APP_URL=http://localhost:5199 PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/valueChainEditor-browser.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const loaded = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const chromium = loaded.chromium ?? loaded.default.chromium;
const APP = process.env.APP_URL || 'http://localhost:5173';
const EMPTY = 'Esta organización no tiene proyectos';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const overlapsBox = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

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
      { ...node('b', 'Red Sur', 'GATHERING_NETWORK', 'EXTRACTION', 400), graphData: { graphPosition: { x: 400, y: 120 }, geographicalPosition: { longitude: -68, latitude: -38 } } },
    ],
    connections: [{ id: 'ab', identity: 'i-ab', fromNodeId: 'a', toNodeId: 'b' }],
  };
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
  await page.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
  assert.equal(await page.evaluate(() => document.activeElement.id), 'node-form-type');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();

  // The rejected-connection warning has a 24px close target.
  await page.locator('.react-flow__node[data-id="b"]').click();
  await page.getByRole('button', { name: 'Conectar con otro nodo…' }).click();
  // Two nodes at zoom 2 do not fit beside the docked panel: keeping «Red Sur» in view pushed «Pozo Norte» out.
  // Focused with the keyboard, it is brought back clear of the palette and the tools (WCAG 2.4.11).
  // (A key first, so Chrome treats the focus as keyboard focus, `:focus-visible`, as a Tab would.)
  await page.keyboard.press('Shift');
  await first.focus();
  await page.waitForTimeout(300);
  const revealed = await first.boundingBox();
  const paletteEdge = await page.getByRole('complementary', { name: 'Paleta de nodos' }).locator('.rounded-card').boundingBox();
  const canvasEdge = await page.locator('.react-flow').boundingBox();
  assert.ok(revealed.x >= paletteEdge.x + paletteEdge.width && revealed.x + revealed.width <= canvasEdge.x + canvasEdge.width,
    `the focused node is covered: ${JSON.stringify(revealed)}`);
  await page.keyboard.press('Enter');
  const close = page.getByRole('button', { name: 'Cerrar', exact: true });
  const box = await close.boundingBox();
  assert.ok(box.height >= 24 && box.width >= 24, JSON.stringify(box));
  await close.click();

  // The floating tools: the version select (no organization or project select is left), then «Nueva versión»,
  // the view group and «Agregar nodo», in that tab order, each with a visible focus ring.
  assert.equal(await page.getByLabel('Organización', { exact: true }).count(), 0);
  assert.equal(await page.getByLabel('Proyecto', { exact: true }).count(), 0);
  assert.equal(await page.getByRole('group', { name: 'Vista' }).getByRole('button').count(), 2);
  await page.getByLabel('Versión', { exact: true }).focus();
  const order = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => {
      const el = document.activeElement;
      return `${el.getAttribute('aria-label') ?? el.textContent.trim()}|${getComputedStyle(el).boxShadow !== 'none'}`;
    }));
  }
  assert.deepEqual(order, ['Nueva versión|true', 'Diagrama|true', 'Mapa|true', 'Agregar nodo|true']);
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Ayuda');
  const helpBox = await page.getByRole('button', { name: 'Ayuda', exact: true }).boundingBox();
  assert.ok(helpBox.width >= 32 && helpBox.height >= 32, JSON.stringify(helpBox));
  const addBox = await page.getByRole('button', { name: 'Agregar nodo', exact: true }).boundingBox();
  assert.equal(Math.round(addBox.height), 40);

  // The palette comes next in the tab order: its fold button, then the tiles, with a focus ring each.
  const palette = page.getByRole('complementary', { name: 'Paleta de nodos' });
  const focused = () => page.evaluate(() => {
    const el = document.activeElement;
    return `${el.getAttribute('aria-label') ?? el.textContent.trim()}|${getComputedStyle(el).boxShadow !== 'none'}`;
  });
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'Plegar paleta de nodos|true');
  assert.equal(await palette.getByRole('button', { name: 'Plegar paleta de nodos' }).getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'Pozo|true');
  for (const name of ['Planta de licuefacción en tierra', 'Conexión de gasoducto', 'Consumo industrial']) {
    const tile = palette.getByRole('button', { name, exact: true });
    assert.equal((await tile.textContent()).trim(), name, 'the full name shows');
    assert.equal(await tile.evaluate((el) => el.scrollWidth <= el.clientWidth), true, `${name} is cut`);
  }

  // Enter, space and a click each open the form on that type; the new nodes go to the visible middle and
  // never land on another node.
  const created = [];
  for (const [name, how, type] of [['Red de recolección', 'Enter', 'GATHERING_NETWORK'], ['Gasoducto', 'Space', 'PIPELINE'], ['Buque metanero', 'click', 'LNG_CAMER']]) {
    const tile = palette.getByRole('button', { name, exact: true });
    if (how === 'click') await tile.click();
    else { await tile.focus(); await page.keyboard.press(how); }
    await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
    assert.equal(await page.locator('#node-form-type').inputValue(), type, how);
    await page.getByLabel('Nombre', { exact: true }).fill(`Nuevo ${how}`);
    await page.getByRole('button', { name: 'Crear nodo', exact: true }).click();
    await page.getByRole('button', { name: 'Crear nodo', exact: true }).waitFor({ state: 'hidden' });
    await page.locator(`.react-flow__node:has-text("Nuevo ${how}")`).waitFor();
    created.push(writes.find((w) => w.method === 'POST' && w.body.name === `Nuevo ${how}`).body.graphData.graphPosition);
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
  const [newFirst] = rects.filter((r) => r.name.includes('Nuevo Enter'));
  const paletteBox = await palette.locator('.rounded-card').boundingBox();
  const flowBox = await page.locator('.react-flow').boundingBox();
  // The data panel of «Pozo Norte» is open, docked: the canvas already ends at the panel.
  assert.ok(newFirst.x > paletteBox.x + paletteBox.width && newFirst.x + newFirst.width < flowBox.x + flowBox.width - 12,
    `the first new node is not in the visible middle: ${JSON.stringify(newFirst)}`);
  assert.equal(new Set(created.map((p) => `${p.x},${p.y}`)).size, 3, JSON.stringify(created));

  // Dragging a tile onto the canvas opens the form at the drop point, on that type.
  await palette.getByRole('button', { name: 'Planta compresora', exact: true })
    .dragTo(page.locator('.react-flow__pane'), { targetPosition: { x: flowBox.width / 2, y: flowBox.height - 60 } });
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
  assert.equal(await page.locator('#node-form-type').inputValue(), 'COMPRESSING_PLANT');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();

  // Folded: 36px icons named by the full type name, the name in a tooltip on keyboard focus and on hover.
  await palette.getByRole('button', { name: 'Plegar paleta de nodos' }).click();
  const unfold = palette.getByRole('button', { name: 'Desplegar paleta de nodos' });
  assert.equal(await unfold.getAttribute('aria-expanded'), 'false');
  const tooltip = palette.locator('span[aria-hidden="true"].whitespace-nowrap');
  await unfold.focus();
  await page.keyboard.press('Tab');
  assert.equal(await focused(), 'Pozo|true');
  const pozo = await palette.getByRole('button', { name: 'Pozo', exact: true }).boundingBox();
  assert.equal(Math.round(pozo.width), 36);
  assert.equal(Math.round(pozo.height), 36);
  assert.equal(await tooltip.textContent(), 'Pozo');
  const tipBox = await tooltip.boundingBox();
  assert.ok(tipBox.x > pozo.x + pozo.width && tipBox.y < pozo.y + pozo.height && tipBox.y + tipBox.height > pozo.y, JSON.stringify(tipBox));
  await page.keyboard.press('Escape');
  assert.equal(await tooltip.count(), 0, 'Escape closes the tooltip');
  await palette.getByRole('button', { name: 'Planta de licuefacción en tierra', exact: true }).hover();
  assert.equal(await tooltip.textContent(), 'Planta de licuefacción en tierra');
  // A folded tile still adds by click.
  await palette.getByRole('button', { name: 'Consumo interno', exact: true }).click();
  await page.getByRole('heading', { name: 'Agregar nodo' }).waitFor();
  assert.equal(await page.locator('#node-form-type').inputValue(), 'INTERNAL_CONSUMPTION');
  await page.getByRole('button', { name: 'Cerrar', exact: true }).click();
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
  // The folded state is kept for this person after a reload; unfold again.
  await page.reload();
  await page.locator('.react-flow__node').first().waitFor();
  await page.locator('.react-flow__minimap').waitFor();
  assert.equal(await minimapButton.getAttribute('aria-expanded'), 'true');
  await minimapButton.click();
  assert.equal(await page.locator('.react-flow__minimap').count(), 0);
  await page.getByRole('button', { name: 'Desplegar paleta de nodos' }).click();
  await page.getByRole('button', { name: 'Plegar paleta de nodos' }).waitFor();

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
  await page.getByRole('button', { name: 'Cerrar panel', exact: true }).click();
  await dataPanel.waitFor({ state: 'detached' });
  await page.getByRole('button', { name: 'Diagrama', exact: true }).click();
  await page.locator('.react-flow__node').first().waitFor();
  writes.length = 0;

  // The top bar names organization and project, groups the menu by organization and offers
  // «Crear proyecto» under the organization that has none, through NewProjectModal.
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
  await page.keyboard.press('End');
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Crear proyecto en Org vacía');
  await page.keyboard.press('Enter');
  const newProject = page.getByRole('dialog', { name: 'Nuevo proyecto' });
  await newProject.waitFor();
  await page.waitForTimeout(300);
  assert.equal(await newProject.getByLabel('Organización', { exact: true }).inputValue(), 'o2');
  await newProject.getByLabel('Nombre del proyecto').fill('Proyecto nuevo');
  await newProject.getByRole('button', { name: 'Crear proyecto', exact: true }).click();
  await topBar.getByRole('button', { name: 'Proyecto activo: Proyecto nuevo, de Org vacía' }).waitFor();
  assert.deepEqual(writes.filter((w) => w.path === '/projects').map((w) => w.body.organizationId), ['o2']);
  assert.equal(new URL(page.url()).pathname, '/editor');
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
  assert.equal(await reader.page.getByRole('complementary', { name: 'Paleta de nodos' }).count(), 0, 'no palette without permission');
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
  console.log('PASS: delete confirmation, keyboard selection and moves, focus, close target, canvas tools, docked node panel (diagram and map), unsaved-changes question, help, minimap, project switcher with «Crear proyecto» and read-only role.');
} finally {
  await browser.close();
}
