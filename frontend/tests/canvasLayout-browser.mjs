/*
 * Value chain editor, «Lienzo» layout (option C of the mock-up, paso 2e), in a
 * real browser with a fully mocked API: at 1440×800, 1280×720 and 1024×768,
 * with the node panel closed and open, every floating control sits in its
 * slot — version top left, Diagrama/Mapa top middle, «?» top right, zoom
 * bottom left, «Agregar nodo» bottom middle, «Minimapa» bottom right — and
 * none of them, the open «Agregar nodo» menu, the open help, the connect hint
 * or the open minimap cover each other, nor a node of the first fit; there is
 * no palette; the node panel docks beside the canvas (never over it) and the
 * selected node stays in view. On the map the projection takes the bottom
 * middle and MapLibre's zoom the bottom left. The page titles itself as Inicio
 * does: its 24px h1 sits where Inicio's does, over the canvas column, and names
 * the one <main>; the top bar has no title. At 320, 375, 768 and 1280px, with a
 * short and a very long version name, no floating control is cut off or covers
 * another (the tool row takes two lines under 600px of canvas) and nothing
 * scrolls sideways. Prints how much of the window
 * the canvas gets, and how much of it no floating control covers.
 *   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/canvasLayout-browser.mjs   (port: BROWSER_PORT or --port, default 5231)
 */
import assert from 'node:assert/strict';
import { startBrowserApp } from './browserHarness.mjs';
const { browser, APP } = await startBrowserApp();

// The demo layout of the mock-up: eleven nodes over about 1000×510 units.
const NODES = [
  ['n1', 'Pozo Norte', 'WELL', 'EXTRACTION', 0, 0], ['n2', 'Pozo Sur', 'WELL', 'EXTRACTION', 0, 120],
  ['n3', 'Red de recolección Añelo', 'GATHERING_NETWORK', 'EXTRACTION', 255, 60],
  ['n4', 'Planta de tratamiento', 'TREATMENT_PLANT', 'EXTRACTION', 510, 60],
  ['n5', 'Gasoducto Vaca Muerta Sur', 'PIPELINE', 'TRANSPORTATION', 765, 60],
  ['n6', 'Estación de compresión', 'COMPRESSING_PLANT', 'TRANSPORTATION', 0, 300],
  ['n7', 'Planta de licuefacción', 'GROUND_LIQUEFACTION_PLANT', 'LIQUEFACTION', 255, 300],
  ['n8', 'Terminal portuaria', 'SEAPORT_TERMINAL', 'EXPORT', 510, 300],
  ['n9', 'Buque metanero', 'LNG_CAMER', 'EXPORT', 765, 300],
  ['c1', 'Consumo interno Planta', 'INTERNAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 510, 430],
  ['c2', 'Consumo industrial Sur', 'INDUSTRIAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 765, 430],
].map(([id, name, nodeType, vertical, x, y], i) => ({
  id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical, role: 'INTERMEDIATE' },
  graphData: { graphPosition: { x, y }, geographicalPosition: { longitude: -69 + i * 0.4, latitude: -38.5 + (i % 3) * 0.3 } },
}));

async function open(width, height, { versionName = 'Base 2027', path: start = '/editor' } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole: 'ADMIN' };
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
  }, user);
  await context.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const ok = (body) => route.fulfill({ json: { success: true, data: body, message: 'OK' } });
    if (path === '/auth/refresh') return ok({ user, accessToken: 'test', refreshToken: 'test' });
    if (path === '/projects') return ok([{ id: 'p1', name: 'Vaca Muerta LNG', organizationId: 'o1', organizationName: 'YPF' }, { id: 'p2', name: 'Otro', organizationId: 'o1', organizationName: 'YPF' }]);
    if (path === '/organizations') return ok([{ id: 'o1', name: 'YPF' }]);
    if (path.endsWith('/access')) return ok({ projectId: 'p1', canCreateRootVersions: true, versions: [{ versionId: 'v1', canEdit: true, canEditConnections: true }] });
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: versionName, nodes: [] }]);
    if (path === '/version/v1/diagram') return ok({ versionId: 'v1', nodes: NODES, connections: [] });
    const detail = NODES.find((n) => path === `/version/v1/node/${n.id}`);
    if (detail) return ok({ ...detail, lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} });
    return ok([]);
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP + start);
  if (start === '/editor') await page.locator('.react-flow__node').first().waitFor();
  else await page.getByRole('heading', { level: 1 }).waitFor();
  await page.waitForTimeout(600);
  return { context, page, errors };
}

const box = (locator) => locator.boundingBox();
const overlaps = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const percent = (value) => `${Math.round(value * 100)} %`;
const card = (page, slot) => page.locator(`[data-slot="${slot}"] > .rounded-card`);

const tools = async (page) => ({
  version: await box(card(page, 'top-left')),
  view: await box(card(page, 'top-center')),
  help: await box(card(page, 'top-right')),
  'add node': await box(card(page, 'bottom-center')),
  zoom: await box(page.locator('.react-flow__controls')),
  'minimap button': await box(page.getByRole('button', { name: 'Minimapa', exact: true })),
});
const noneMeet = (label, groups) => {
  const entries = Object.entries(groups).filter(([, b]) => b);
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      assert.ok(!overlaps(entries[i][1], entries[j][1]), `${label}: ${entries[i][0]} meets ${entries[j][0]} ${JSON.stringify([entries[i][1], entries[j][1]])}`);
    }
  }
};
const inside = (inner, outer) => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5
  && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;
const middle = (b) => b.x + b.width / 2;

// Each control in its slot of the canvas: corners within 16px of their edges, middles centred (±1px) when the
// sides leave room, and in every case between the side controls.
function assertSlots(label, t, canvas) {
  const right = canvas.x + canvas.width;
  const bottom = canvas.y + canvas.height;
  for (const name of ['version', 'view', 'help']) assert.ok(t[name].y - canvas.y <= 13, `${label}: ${name} is not at the top`);
  for (const name of ['add node', 'zoom', 'minimap button']) assert.ok(bottom - (t[name].y + t[name].height) <= 16, `${label}: ${name} is not at the bottom`);
  for (const name of ['version', 'zoom']) assert.ok(t[name].x - canvas.x <= 16, `${label}: ${name} is not at the left`);
  for (const name of ['help', 'minimap button']) assert.ok(right - (t[name].x + t[name].width) <= 13, `${label}: ${name} is not at the right`);
  assert.ok(t.view.x > t.version.x + t.version.width && t.view.x + t.view.width < t.help.x, `${label}: the view is not between`);
  assert.ok(t['add node'].x > t.zoom.x + t.zoom.width && t['add node'].x + t['add node'].width < t['minimap button'].x, `${label}: «Agregar nodo» is not between`);
  const centre = canvas.x + canvas.width / 2;
  const viewRoom = Math.min(centre - (t.version.x + t.version.width), t.help.x - centre) - 12 >= t.view.width / 2;
  if (viewRoom) assert.ok(Math.abs(middle(t.view) - centre) <= 1, `${label}: the view is off centre (${middle(t.view)} vs ${centre})`);
  assert.ok(Math.abs(middle(t['add node']) - centre) <= 1, `${label}: «Agregar nodo» is off centre`);
  return viewRoom;
}

try {
  for (const [width, height] of [[1440, 800], [1280, 720], [1024, 768]]) {
    const { context, page, errors } = await open(width, height);
    const label = `${width}×${height}`;
    assert.equal(await page.getByRole('complementary', { name: 'Paleta de nodos' }).count(), 0, `${label}: a palette is left`);
    const canvasClosed = await box(page.locator('.react-flow'));
    const t = await tools(page);
    for (const [name, tool] of Object.entries(t)) assert.ok(tool, `${label}: ${name} not found`);
    for (const name of ['version', 'view', 'help', 'add node']) assert.ok(Math.round(t[name].height) <= 54, `${label}: ${name} wraps (${t[name].height}px)`);
    const centred = assertSlots(label, t, canvasClosed);
    assert.ok(centred, `${label}: the view switch has no room to be centred with the panel closed`);
    // The title is the page's h1, in the 72px header over the canvas; the top bar has none.
    const title = await box(page.getByRole('main').getByRole('heading', { level: 1, name: 'Cadena de valor' }));
    const bar = await box(page.getByRole('banner'));
    assert.ok(title && Math.round(title.y - (bar.y + bar.height)) === 32 && Math.round(title.x - canvasClosed.x) === 24, `${label}: the title is out of place ${JSON.stringify(title)}`);
    assert.equal(Math.round(canvasClosed.y - (bar.y + bar.height)), 72, `${label}: the header is not 72px`);
    assert.equal(await page.getByRole('banner').locator('h1').count(), 0, `${label}: a title in the top bar`);
    const zoomButtons = await page.locator('.react-flow__controls button').evaluateAll((els) => els.map((el) => [Math.round(el.getBoundingClientRect().width), Math.round(el.getBoundingClientRect().height)]));
    assert.deepEqual(zoomButtons, [[32, 32], [32, 32], [32, 32]], `${label}: zoom buttons`);
    const looks = await page.evaluate(() => {
      const of = (selector) => { const style = getComputedStyle(document.querySelector(selector)); return [style.borderRadius, style.borderTopColor, style.boxShadow, style.backgroundColor]; };
      return { zoom: of('.react-flow__controls'), card: of('[data-slot="top-left"] > .rounded-card'), button: getComputedStyle(document.querySelector('.react-flow__controls button')).backgroundColor };
    });
    assert.deepEqual(looks.zoom, looks.card, `${label}: the zoom controls do not look like a tool card`);
    assert.equal(looks.button, looks.card[3], `${label}: zoom button fill`);
    console.log(`${label}: first fit ${(await page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a)).toFixed(4)}`);
    assert.equal(await page.locator('.react-flow__minimap').count(), 0, `${label}: the minimap starts open`);
    noneMeet(label, t);
    const nodes = await page.locator('.react-flow__node').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.dataset.id, x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    assert.equal(nodes.length, NODES.length);
    for (const [name, other] of Object.entries(t)) {
      for (const node of nodes) assert.ok(!overlaps(other, node), `${label}: ${name} covers node ${node.id}`);
    }

    // The open «Agregar nodo» menu: inside the canvas, under the top tool row, clear of every control.
    await page.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
    const menuLocator = page.getByRole('menu', { name: 'Tipo de nodo' });
    const menu = await box(menuLocator);
    assert.ok(menu && inside(menu, canvasClosed), `${label}: the menu leaves the canvas`);
    assert.equal(await menuLocator.getByRole('menuitem').count(), 12);
    noneMeet(`${label} menu`, { ...t, menu });
    const menuScroll = await menuLocator.evaluate((el) => el.scrollHeight - el.clientHeight);
    await page.keyboard.press('Escape');

    // The open help covers none of the controls; it is a popover, nodes may sit under it.
    await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
    const popover = await box(page.getByRole('region', { name: 'Cómo usar el diagrama' }).locator('xpath=..'));
    assert.ok(popover, `${label}: help popover not found`);
    noneMeet(`${label} help`, { ...t, help: undefined, popover });
    await page.keyboard.press('Escape');

    // The node panel: docked, to the right of the canvas, which gets narrower; the selected node stays in view.
    await page.locator('.react-flow__node[data-id="n9"]').click();
    const panelLocator = page.getByRole('complementary', { name: 'Datos del nodo' });
    await panelLocator.waitFor();
    await page.waitForTimeout(400);
    assert.equal(await panelLocator.getAttribute('data-placement'), 'docked', `${label}: the panel is not docked`);
    const panel = await box(panelLocator);
    // Docked, the panel keeps the whole height: the page header is only over the canvas.
    assert.equal(Math.round(panel.y), Math.round(bar.y + bar.height), `${label}: the panel does not start under the bar`);
    const canvasOpen = await box(page.locator('.react-flow'));
    assert.ok(Math.round(canvasOpen.x + canvasOpen.width) <= Math.round(panel.x), `${label}: the panel covers the canvas`);
    assert.ok(panel.width >= 320 && panel.width <= 360, `${label}: panel ${panel.width}px wide`);
    const tOpen = await tools(page);
    for (const [name, tool] of Object.entries(tOpen)) assert.ok(inside(tool, canvasOpen), `${label} panel open: ${name} leaves the canvas`);
    for (const name of ['version', 'view', 'help', 'add node']) assert.ok(Math.round(tOpen[name].height) <= 54, `${label} panel open: ${name} wraps`);
    const centredOpen = assertSlots(`${label} panel open`, tOpen, canvasOpen);
    const selected = await box(page.locator('.react-flow__node[data-id="n9"]'));
    const visible = { x: canvasOpen.x, y: tOpen.version.y + tOpen.version.height, width: canvasOpen.width };
    visible.height = tOpen['add node'].y - visible.y;
    assert.ok(inside(selected, visible), `${label}: the selected node is not fully visible ${JSON.stringify(selected)}`);
    // The connect hint (an alert of the canvas) and the open minimap cover no control, the panel or each other.
    await page.getByRole('button', { name: 'Conectar con otro nodo…', exact: true }).click();
    const hint = await box(page.getByText('Conectando desde', { exact: false }).locator('xpath=..'));
    const minimapButton = page.getByRole('button', { name: 'Minimapa', exact: true });
    await minimapButton.click();
    const minimap = await box(page.locator('.react-flow__minimap'));
    assert.ok(minimap && inside(minimap, canvasOpen), `${label}: the minimap leaves the canvas`);
    noneMeet(`${label} panel open`, { ...tOpen, hint, minimap, panel });
    await page.keyboard.press('Escape');
    await minimapButton.click();

    // The create form: «Agregar nodo» stays in its slot, the actions are fixed inside the panel and the fields scroll.
    await page.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Pozo', exact: true }).click();
    const formPanel = page.getByRole('complementary', { name: 'Agregar nodo' });
    await formPanel.waitFor();
    await page.waitForTimeout(400);
    const formBox = await box(formPanel);
    const formTools = await tools(page);
    noneMeet(`${label} form`, { ...formTools, panel: formBox });
    const scroller = formPanel.locator('form > .overflow-y-auto');
    const before = {};
    for (const name of ['Cerrar', 'Cancelar', 'Crear nodo']) {
      before[name] = await box(formPanel.getByRole('button', { name, exact: true }));
      assert.ok(inside(before[name], formBox), `${label}: ${name} is outside the panel`);
    }
    const sizes = await scroller.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return { content: el.scrollHeight, visible: el.clientHeight, side: el.scrollWidth - el.clientWidth };
    });
    for (const name of Object.keys(before)) assert.deepEqual(await box(formPanel.getByRole('button', { name, exact: true })), before[name], `${label}: ${name} moves`);
    assert.equal(sizes.side, 0, `${label}: the form scrolls sideways`);
    const fields = await formPanel.locator('input:visible, select:visible').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
    assert.deepEqual([...new Set(fields)], [40], `${label}: control heights`);
    const labelHeights = await formPanel.locator('label:visible').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
    assert.deepEqual([...new Set(labelHeights)], [20], `${label}: a label wraps`);
    console.log(`${label}: create well form, section folded: content ${sizes.content}px, visible ${sizes.visible}px, scroll ${sizes.content - sizes.visible}px`);
    const toggle = formPanel.getByRole('button', { name: 'Operación y mantenimiento', exact: true });
    assert.ok((await box(toggle)).height >= 24, `${label}: the section toggle is under 24px`);
    await toggle.click();
    const unfolded = await scroller.evaluate((el) => ({ content: el.scrollHeight, visible: el.clientHeight, side: el.scrollWidth - el.clientWidth }));
    assert.equal(unfolded.side, 0, `${label}: the unfolded form scrolls sideways`);
    for (const name of Object.keys(before)) assert.deepEqual(await box(formPanel.getByRole('button', { name, exact: true })), before[name], `${label}: ${name} moves on unfolding`);
    const labels = await formPanel.locator('label').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
    assert.deepEqual([...new Set(labels)], [20], `${label}: a label wraps in the unfolded section`);
    console.log(`${label}: create well form, section unfolded: content ${unfolded.content}px, visible ${unfolded.visible}px, scroll ${unfolded.content - unfolded.visible}px`);
    await formPanel.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await panelLocator.waitFor();

    // On the map, with the panel still open: the projection takes the bottom middle, MapLibre's zoom the bottom
    // left; nothing meets.
    await page.getByRole('button', { name: 'Mapa', exact: true }).click();
    await page.locator('.maplibregl-ctrl-zoom-in').waitFor();
    await page.waitForTimeout(400);
    const mapCanvas = await box(page.locator('.maplibregl-map'));
    const mapTools = {
      version: await box(card(page, 'top-left')),
      view: await box(card(page, 'top-center')),
      help: await box(card(page, 'top-right')),
      projection: await box(card(page, 'bottom-center')),
      zoom: await box(page.locator('.maplibregl-ctrl-zoom-in').locator('xpath=..')),
      attribution: await box(page.locator('.maplibregl-ctrl-attrib')),
      panel,
    };
    assert.equal(await page.getByRole('button', { name: 'Agregar nodo', exact: true }).count(), 0, `${label}: «Agregar nodo» on the map`);
    assert.equal(await card(page, 'bottom-center').getByRole('group', { name: 'Proyección' }).count(), 1);
    noneMeet(`${label} map`, mapTools);
    assert.ok(mapTools.zoom.x - mapCanvas.x <= 16 && mapCanvas.y + mapCanvas.height - (mapTools.zoom.y + mapTools.zoom.height) <= 16, `${label}: the map zoom is not at the bottom left`);
    assert.ok(Math.abs(middle(mapTools.projection) - (mapCanvas.x + mapCanvas.width / 2)) <= 1, `${label}: the projection is off centre`);
    await page.getByRole('button', { name: 'Diagrama', exact: true }).click();
    await page.locator('.react-flow__node').first().waitFor();

    const viewport = width * height;
    const covered = (list) => list.filter(Boolean).reduce((sum, b) => sum + b.width * b.height, 0);
    const freeClosed = canvasClosed.width * canvasClosed.height - covered(Object.values(t));
    console.log(
      `${label}: canvas ${Math.round(canvasClosed.width)}×${Math.round(canvasClosed.height)} = ${percent((canvasClosed.width * canvasClosed.height) / viewport)} of the window ` +
      `(no palette to subtract), ${percent(freeClosed / viewport)} free of every floating control; ` +
      `panel open: canvas ${percent((canvasOpen.width * canvasOpen.height) / viewport)}; view switch centred with the panel open: ${centredOpen ? 'yes' : 'no, pushed right'}; ` +
      `menu ${Math.round(menu.width)}×${Math.round(menu.height)}, ${menuScroll > 0 ? `scrolls ${menuScroll}px` : 'no scroll'}`,
    );
    assert.deepEqual(errors, []);
    await context.close();
  }
  // Narrower than the three sizes (editor body under 1000px): the panel floats over the canvas, with what
  // floats on the canvas's right side, and the bottom row's middle, moved left of it.
  {
    const { context, page, errors } = await open(960, 700);
    await page.locator('.react-flow__node[data-id="n9"]').click();
    const panelLocator = page.getByRole('complementary', { name: 'Datos del nodo' });
    await panelLocator.waitFor();
    await page.waitForTimeout(400);
    assert.equal(await panelLocator.getAttribute('data-placement'), 'overlay');
    const panel = await box(panelLocator.locator('.rounded-card'));
    await page.getByRole('button', { name: 'Minimapa', exact: true }).click();
    const t = await tools(page);
    noneMeet('960×700 overlay', { ...t, minimap: await box(page.locator('.react-flow__minimap')), panel });
    const flow = await box(page.locator('.react-flow'));
    assert.ok(Math.abs(middle(t['add node']) - (flow.x + (panel.x - 12 - flow.x) / 2)) <= 1, '960×700: «Agregar nodo» is not centred left of the panel');
    const selected = await box(page.locator('.react-flow__node[data-id="n9"]'));
    assert.ok(selected.x + selected.width <= panel.x, `960×700: the panel covers the selected node ${JSON.stringify(selected)}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  // Narrow windows and the two ends of the range: nothing cut off, nothing covering anything, nothing sideways.
  const LONG_VERSION = 'Escenario de ampliación de capacidad con un nombre de versión larguísimo';
  for (const [width, height] of [[320, 700], [375, 700], [768, 900], [1280, 720]]) {
    const home = await open(width, height, { path: '/app' });
    const homeTitle = await box(home.page.getByRole('heading', { level: 1 }));
    await home.context.close();
    for (const versionName of ['Base 2027', LONG_VERSION]) {
      const { context, page, errors } = await open(width, height, { versionName });
      const label = `${width}×${height}, versión «${versionName.slice(0, 12)}»`;
      const window_ = { x: 0, y: 0, width, height };
      const heading = page.getByRole('heading', { level: 1, name: 'Cadena de valor', exact: true });
      const title = await box(heading);
      assert.deepEqual([Math.round(title.x), Math.round(title.y), Math.round(title.height)], [Math.round(homeTitle.x), Math.round(homeTitle.y), 32], `${label}: the h1 is not where Inicio's is`);
      assert.deepEqual(await heading.evaluate((el) => [getComputedStyle(el).fontSize, getComputedStyle(el).fontWeight, el.scrollWidth <= el.clientWidth]), ['24px', '600', true], label);
      assert.equal(await page.locator('h1').count(), 1, `${label}: one h1`);
      assert.equal(await page.locator('main, [role="main"]').count(), 1, `${label}: one main`);
      assert.equal(await page.getByRole('main', { name: 'Cadena de valor', exact: true }).count(), 1, `${label}: the h1 names the main`);
      assert.equal(await page.getByRole('banner').count(), 1, `${label}: one banner`);
      assert.equal(await page.getByRole('contentinfo').count(), 0, label);

      const check = async (step, extra = {}) => {
        const all = { ...(await tools(page)), ...extra };
        for (const [name, tool] of Object.entries(all)) assert.ok(tool && inside(tool, window_), `${label} ${step}: ${name} is cut off ${JSON.stringify(tool)}`);
        noneMeet(`${label} ${step}`, all);
        // `clientWidth` hides a clipped control; the boxes above do not. Nothing scrolls sideways either.
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('main').scrollWidth <= document.querySelector('main').clientWidth), `${label} ${step}: sideways overflow`);
        return all;
      };
      const t = await check('closed');
      // Every control of the two tool rows is at least 36px both ways (the zoom buttons are 32px by design).
      const targets = await page.locator('[data-slot] button, [data-slot] select').or(page.getByRole('button', { name: 'Minimapa', exact: true }))
        .evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { name: el.getAttribute('aria-label') ?? el.textContent.slice(0, 20), w: r.width, h: r.height, spill: el.tagName === 'BUTTON' ? el.scrollWidth - el.clientWidth : 0 }; }));
      assert.ok(targets.length >= 7, `${label}: ${targets.length} targets`);
      for (const target of targets) assert.ok(target.w >= 36 && target.h >= 36 && target.spill <= 0, `${label}: ${JSON.stringify(target)}`);
      // Each control is where a click lands, not under another layer.
      for (const name of ['Diagrama', 'Mapa', 'Ayuda', 'Agregar nodo', 'Minimapa', 'Nueva versión']) {
        const hit = await page.getByRole('button', { name, exact: true }).evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); });
        assert.ok(hit, `${label}: «${name}» is covered`);
      }
      const flow = await box(page.locator('.react-flow'));
      const stacked = flow.width < 600;
      assert.equal(t.help.y > t.version.y + t.version.height - 1, stacked, `${label}: ${stacked ? 'two lines' : 'one line'} of tools`);

      await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
      const popover = await box(page.getByRole('region', { name: 'Cómo usar el diagrama' }).locator('xpath=..'));
      assert.ok(inside(popover, window_), `${label}: the help is cut off ${JSON.stringify(popover)}`);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Agregar nodo', exact: true }).click();
      const menu = await box(page.getByRole('menu', { name: 'Tipo de nodo' }));
      assert.ok(inside(menu, window_), `${label}: the menu is cut off ${JSON.stringify(menu)}`);
      // A popover: in a window this narrow it may lie over the bottom corners while open, never over the top row.
      for (const name of ['version', 'view', 'help']) assert.ok(!overlaps(menu, t[name]), `${label}: the menu covers ${name}`);
      await page.getByRole('menuitem', { name: 'Pozo', exact: true }).click();
      const form = page.getByRole('complementary', { name: 'Agregar nodo' });
      await form.waitFor();
      await page.waitForTimeout(400);
      const formCard = await box(form.locator('.rounded-card').first());
      assert.ok(inside(formCard, window_), `${label}: the node form is cut off ${JSON.stringify(formCard)}`);
      // Open, the panel covers no control of the top row, docked or floating.
      const open_ = await tools(page);
      noneMeet(`${label} form`, { version: open_.version, view: open_.view, help: open_.help, panel: formCard });
      await form.getByRole('button', { name: 'Cancelar', exact: true }).click();
      await form.waitFor({ state: 'detached' });

      await page.getByRole('button', { name: 'Mapa', exact: true }).click();
      await page.locator('.maplibregl-ctrl-zoom-in').waitFor();
      await page.waitForTimeout(400);
      const mapTools = {
        version: await box(card(page, 'top-left')), view: await box(card(page, 'top-center')), help: await box(card(page, 'top-right')),
        projection: await box(card(page, 'bottom-center')), zoom: await box(page.locator('.maplibregl-ctrl-zoom-in').locator('xpath=..')),
      };
      for (const [name, tool] of Object.entries(mapTools)) assert.ok(inside(tool, window_), `${label} map: ${name} is cut off`);
      noneMeet(`${label} map`, mapTools);
      assert.deepEqual(errors, [], label);
      await context.close();
    }
    console.log(`${width}×${height}: no control cut off or covered, no sideways overflow`);
  }
  console.log('PASS: version, view, help, zoom, «Agregar nodo» and «Minimapa» in their slots; no palette; none of them, the open menu, the help, the connect hint, the open minimap and the docked panel meet, at three window sizes, in the diagram and on the map; the selected node stays visible; overlay below them.');
} finally {
  await browser.close();
}
