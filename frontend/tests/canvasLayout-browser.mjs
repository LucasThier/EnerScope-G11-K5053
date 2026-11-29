/*
 * Value chain editor, «Lienzo» layout, in a real browser with a fully mocked
 * API: at 1440×800, 1280×720 and 1024×768, with the palette open and folded,
 * the floating tools («?» included), the palette, the zoom controls, the
 * minimap button, the open minimap, the open help and the connect hint never
 * cover each other nor a node of the first fit; the palette needs no scroll of
 * its own; the node panel docks beside the canvas (never over it), keeps the
 * selected node in view and fits its tools on one row. Prints how much of the
 * window the canvas gets, and how much of it is free of the palette, with the
 * node panel closed and open.
 *   APP_URL=http://localhost:5199 PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/canvasLayout-browser.mjs
 */
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const loaded = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const chromium = loaded.chromium ?? loaded.default.chromium;
const APP = process.env.APP_URL || 'http://localhost:5173';
const browser = await chromium.launch({ channel: 'chrome', headless: true });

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
].map(([id, name, nodeType, vertical, x, y]) => ({
  id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical, role: 'INTERMEDIATE' },
  graphData: { graphPosition: { x, y }, geographicalPosition: null },
}));

async function open(width, height, collapsed = false) {
  const context = await browser.newContext({ viewport: { width, height } });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole: 'ADMIN' };
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
    localStorage.setItem('valueChainPaletteCollapsed:' + user.id, JSON.stringify(user.collapsed));
  }, { ...user, collapsed });
  await context.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const ok = (body) => route.fulfill({ json: { success: true, data: body, message: 'OK' } });
    if (path === '/auth/refresh') return ok({ user, accessToken: 'test', refreshToken: 'test' });
    if (path === '/projects') return ok([{ id: 'p1', name: 'Vaca Muerta LNG', organizationId: 'o1', organizationName: 'YPF' }, { id: 'p2', name: 'Otro', organizationId: 'o1', organizationName: 'YPF' }]);
    if (path === '/organizations') return ok([{ id: 'o1', name: 'YPF' }]);
    if (path.endsWith('/access')) return ok({ projectId: 'p1', canCreateRootVersions: true, versions: [{ versionId: 'v1', canEdit: true, canEditConnections: true }] });
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: 'Base 2027', nodes: [] }]);
    if (path === '/version/v1/diagram') return ok({ versionId: 'v1', nodes: NODES, connections: [] });
    const detail = NODES.find((n) => path === `/version/v1/node/${n.id}`);
    if (detail) return ok({ ...detail, lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} });
    return ok([]);
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP + '/editor');
  await page.locator('.react-flow__node').first().waitFor();
  await page.waitForTimeout(600);
  return { context, page, errors };
}

const box = (locator) => locator.boundingBox();
const overlaps = (a, b) => a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const percent = (value) => `${Math.round(value * 100)} %`;

const paletteCard = (page) => page.getByRole('complementary', { name: 'Paleta de nodos' }).locator('.rounded-card');

const toolCards = async (page) => ({
  'version and view': await box(page.getByLabel('Versión', { exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-card")][1]')),
  'Agregar nodo and help': await box(page.getByRole('button', { name: 'Ayuda', exact: true }).locator('xpath=ancestor::div[contains(@class,"rounded-card")][1]')),
});
const noneMeet = (label, groups) => {
  const entries = Object.entries(groups).filter(([, b]) => b);
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      assert.ok(!overlaps(entries[i][1], entries[j][1]), `${label}: ${entries[i][0]} meets ${entries[j][0]}`);
    }
  }
};
const inside = (inner, outer) => inner.x >= outer.x - 0.5 && inner.y >= outer.y - 0.5
  && inner.x + inner.width <= outer.x + outer.width + 0.5 && inner.y + inner.height <= outer.y + outer.height + 0.5;

try {
  for (const [width, height] of [[1440, 800], [1280, 720], [1024, 768]]) {
    for (const collapsed of [false, true]) {
      const { context, page, errors } = await open(width, height, collapsed);
      const label = `${width}×${height} ${collapsed ? 'collapsed' : 'open'}`;
      const tools = await toolCards(page);
      for (const [name, tool] of Object.entries(tools)) {
        assert.ok(tool, `${label}: ${name} not found`);
        assert.ok(Math.round(tool.height) <= 54, `${label}: ${name} wraps (${tool.height}px)`);
      }
      const palette = await box(paletteCard(page));
      assert.ok(palette, `${label}: palette not found`);
      // Closed by default: no minimap, only its button; no help card.
      assert.equal(await page.locator('.react-flow__minimap').count(), 0, `${label}: the minimap starts open`);
      assert.equal(await page.getByText('Hacé doble clic en un espacio vacío', { exact: false }).count(), 0);
      assert.equal(await page.getByRole('complementary', { name: 'Datos del nodo' }).count(), 0, `${label}: the panel opens with nothing selected`);
      const minimapButton = page.getByRole('button', { name: 'Minimapa', exact: true });
      const floating = {
        ...tools,
        palette,
        zoom: await box(page.locator('.react-flow__controls')),
        'minimap button': await box(minimapButton),
      };
      noneMeet(label, floating);
      const nodes = await page.locator('.react-flow__node').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.dataset.id, x: r.x, y: r.y, width: r.width, height: r.height };
      }));
      assert.equal(nodes.length, NODES.length);
      for (const [name, other] of Object.entries(floating)) {
        for (const node of nodes) assert.ok(!overlaps(other, node), `${label}: ${name} covers node ${node.id}`);
      }
      // Everything fits: no scroll inside the palette.
      const scroll = await paletteCard(page).locator('.overflow-y-auto').evaluate((el) => el.scrollHeight - el.clientHeight);
      assert.ok(scroll <= 0, `${label}: the palette scrolls ${scroll}px`);

      // The open help covers none of the tools, the palette or the zoom; it is a popover, nodes may sit under it.
      await page.getByRole('button', { name: 'Ayuda', exact: true }).click();
      const popover = await box(page.getByRole('region', { name: 'Cómo usar el diagrama' }).locator('xpath=..'));
      assert.ok(popover, `${label}: help popover not found`);
      noneMeet(`${label} help`, { 'version and view': tools['version and view'], palette, zoom: floating.zoom, 'minimap button': floating['minimap button'], help: popover });
      await page.keyboard.press('Escape');

      const canvasClosed = await box(page.locator('.react-flow'));
      // The node panel: docked, to the right of the canvas, which gets narrower; the selected node stays in view.
      await page.locator('.react-flow__node[data-id="n9"]').click();
      const panelLocator = page.getByRole('complementary', { name: 'Datos del nodo' });
      await panelLocator.waitFor();
      await page.waitForTimeout(400);
      assert.equal(await panelLocator.getAttribute('data-placement'), 'docked', `${label}: the panel is not docked`);
      const panel = await box(panelLocator);
      const canvasOpen = await box(page.locator('.react-flow'));
      assert.ok(Math.round(canvasOpen.x + canvasOpen.width) <= Math.round(panel.x), `${label}: the panel covers the canvas`);
      assert.ok(panel.width >= 320 && panel.width <= 360, `${label}: panel ${panel.width}px wide`);
      assert.ok(Math.round(panel.height) >= Math.round(canvasOpen.height), `${label}: the panel is not full height`);
      const toolsOpen = await toolCards(page);
      for (const [name, tool] of Object.entries(toolsOpen)) {
        assert.ok(Math.round(tool.height) <= 54, `${label} panel open: ${name} wraps (${tool.height}px)`);
        assert.ok(inside(tool, canvasOpen), `${label} panel open: ${name} leaves the canvas`);
      }
      const selected = await box(page.locator('.react-flow__node[data-id="n9"]'));
      const visible = { x: palette.x + palette.width, y: toolsOpen['version and view'].y + toolsOpen['version and view'].height, width: 0, height: 0 };
      visible.width = canvasOpen.x + canvasOpen.width - visible.x;
      visible.height = canvasOpen.y + canvasOpen.height - visible.y;
      assert.ok(inside(selected, visible), `${label}: the selected node is not fully visible ${JSON.stringify(selected)}`);
      // The connect hint (an alert of the canvas) and the open minimap cover no tool, the palette or each other.
      await page.getByRole('button', { name: 'Conectar con otro nodo…', exact: true }).click();
      const hint = await box(page.getByText('Conectando desde', { exact: false }).locator('xpath=..'));
      await minimapButton.click();
      assert.equal(await minimapButton.getAttribute('aria-expanded'), 'true');
      const minimap = await box(page.locator('.react-flow__minimap'));
      assert.ok(minimap && inside(minimap, canvasOpen), `${label}: the minimap leaves the canvas`);
      noneMeet(`${label} panel open`, {
        ...toolsOpen, palette, hint, minimap,
        zoom: await box(page.locator('.react-flow__controls')),
        'minimap button': await box(minimapButton),
        panel,
      });
      await page.keyboard.press('Escape');

      const viewport = width * height;
      const free = (c) => c.width * c.height - palette.width * palette.height;
      console.log(
        `${label}: canvas ${Math.round(canvasClosed.width)}×${Math.round(canvasClosed.height)} = ${percent((canvasClosed.width * canvasClosed.height) / viewport)} of the window, ` +
        `${percent(free(canvasClosed) / viewport)} free of the palette (${Math.round(palette.width)}×${Math.round(palette.height)}); ` +
        `panel open: canvas ${Math.round(canvasOpen.width)}×${Math.round(canvasOpen.height)} = ${percent((canvasOpen.width * canvasOpen.height) / viewport)}, ` +
        `${percent(free(canvasOpen) / viewport)} free; panel ${Math.round(panel.width)}px`,
      );
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  // Narrower than the three sizes (editor body under 1000px): the panel floats over the canvas, with what
  // floats on the canvas's right side moved left of it.
  {
    const { context, page, errors } = await open(960, 700, false);
    await page.locator('.react-flow__node[data-id="n9"]').click();
    const panelLocator = page.getByRole('complementary', { name: 'Datos del nodo' });
    await panelLocator.waitFor();
    await page.waitForTimeout(400);
    assert.equal(await panelLocator.getAttribute('data-placement'), 'overlay');
    const panel = await box(panelLocator.locator('.rounded-card'));
    await page.getByRole('button', { name: 'Minimapa', exact: true }).click();
    noneMeet('960×700 overlay', {
      ...(await toolCards(page)),
      palette: await box(paletteCard(page)),
      zoom: await box(page.locator('.react-flow__controls')),
      minimap: await box(page.locator('.react-flow__minimap')),
      'minimap button': await box(page.getByRole('button', { name: 'Minimapa', exact: true })),
      panel,
    });
    const selected = await box(page.locator('.react-flow__node[data-id="n9"]'));
    assert.ok(selected.x + selected.width <= panel.x, `960×700: the panel covers the selected node ${JSON.stringify(selected)}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('PASS: tools, help, palette (open and folded), zoom, minimap and its button, the connect hint and the docked node panel never meet, the selected node stays visible, the palette does not scroll, at three window sizes; overlay below them.');
} finally {
  await browser.close();
}
