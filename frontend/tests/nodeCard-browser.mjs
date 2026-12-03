/*
 * The value-chain diagram node card, in a real browser with a fully mocked API
 * (no backend, no database). On the demo diagram of the «Lienzo» mock-up, at
 * 1440×800 and 1280×720, light and dark: every card is 218px wide and between
 * its minimum (78px) and NODE_SIZE (96px) tall, no two cards meet, no card
 * text is under 12px, a long name shows on up to two lines with the full name
 * in its title and in the node's accessible name, the first fit is at 0.75 or
 * more, each connection point offers a pointer area of at least 24×24 on
 * screen, the keyboard focus outlines that one card and the open minimap draws
 * the nodes at their real size. Then nodes NEW_NODE_GAP apart connect by mouse
 * (to the neighbour actually aimed at) and with «Conectar con otro nodo…» and a
 * click (no drag), a 48-node network opens at 0.75, zooms out below 0.5 and in
 * to 2 with the buttons, and «Ajustar la vista» goes below 0.75; a 600-node
 * network fits whole on screen with «Ajustar la vista» and the wheel zooms out
 * further still. Prints the measures.
 *   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/nodeCard-browser.mjs   (port: BROWSER_PORT or --port, default 5231)
 */
import assert from 'node:assert/strict';
import { startBrowserApp } from './browserHarness.mjs';
const { browser, APP } = await startBrowserApp();

const WIDTH = 218;
const MIN_HEIGHT = 78;
const MAX_HEIGHT = 96;
const GAP = 40; // NEW_NODE_GAP
const LONG = 'Planta de tratamiento y acondicionamiento de gas natural Añelo Norte';
const STATES = ['RUNNING', 'PROPOSED', 'PENDING'];

const node = ([id, name, nodeType, vertical, x, y], i) => ({
  id, identity: 'i-' + id, name, state: STATES[i % 3], type: { nodeType, vertical, role: 'INTERMEDIATE' },
  graphData: { graphPosition: { x, y }, geographicalPosition: null },
});
// The demo layout of the mock-up (as in canvasLayout-browser.mjs), with one very long name.
const DEMO = [
  ['n1', 'Pozo Norte', 'WELL', 'EXTRACTION', 0, 0], ['n2', 'Pozo Sur', 'WELL', 'EXTRACTION', 0, 120],
  ['n3', 'Red de recolección Añelo', 'GATHERING_NETWORK', 'EXTRACTION', 255, 60],
  ['n4', LONG, 'TREATMENT_PLANT', 'EXTRACTION', 510, 60],
  ['n5', 'Gasoducto Vaca Muerta Sur', 'PIPELINE', 'TRANSPORTATION', 765, 60],
  ['n6', 'Estación de compresión', 'COMPRESSING_PLANT', 'TRANSPORTATION', 0, 300],
  ['n7', 'Planta de licuefacción', 'GROUND_LIQUEFACTION_PLANT', 'LIQUEFACTION', 255, 300],
  ['n8', 'Terminal portuaria', 'SEAPORT_TERMINAL', 'EXPORT', 510, 300],
  ['n9', 'Buque metanero', 'LNG_CAMER', 'EXPORT', 765, 300],
  ['c1', 'Consumo interno Planta', 'INTERNAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 510, 430],
  ['c2', 'Consumo industrial Sur', 'INDUSTRIAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 765, 430],
].map(node);
// Three nodes as close as a new node may land: side by side and one below, NEW_NODE_GAP apart.
const CLOSE = [
  ['a', 'Pozo A', 'WELL', 'EXTRACTION', 0, 0],
  ['b', 'Red B', 'GATHERING_NETWORK', 'EXTRACTION', WIDTH + GAP, 0],
  ['c', 'Planta C', 'TREATMENT_PLANT', 'EXTRACTION', WIDTH + GAP, MAX_HEIGHT + GAP],
  ['d', 'Red D', 'GATHERING_NETWORK', 'EXTRACTION', 2 * (WIDTH + GAP), 0],
].map(node);
const BIG = Array.from({ length: 48 }, (_, i) => node([`g${i}`, `Pozo ${i + 1}`, 'WELL', 'EXTRACTION', (i % 8) * 300, Math.floor(i / 8) * 160], i));
// 30 × 20 nodes: about 8900 × 3100 diagram units, far beyond what fits at React Flow's 0.5.
const HUGE = Array.from({ length: 600 }, (_, i) => node([`h${i}`, `Pozo ${i + 1}`, 'WELL', 'EXTRACTION', (i % 30) * 300, Math.floor(i / 30) * 160], i));

async function open(width, height, { nodes, theme = 'light' }) {
  const context = await browser.newContext({ viewport: { width, height } });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole: 'ADMIN' };
  await context.addInitScript(({ user, theme }) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
    localStorage.setItem('theme', JSON.stringify(theme));
  }, { user, theme });
  const writes = [];
  const connections = [];
  await context.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const ok = (body) => route.fulfill({ json: { success: true, data: body, message: 'OK' } });
    if (request.method() !== 'GET' && path !== '/auth/refresh') {
      writes.push({ method: request.method(), path, body: request.postDataJSON() });
      if (path === '/version/v1/connection') {
        const created = { id: 'k' + connections.length, identity: 'ik' + connections.length, ...request.postDataJSON() };
        connections.push(created);
        return ok(created);
      }
      return ok(null);
    }
    if (path === '/auth/refresh') return ok({ user, accessToken: 'test', refreshToken: 'test' });
    if (path === '/projects') return ok([{ id: 'p1', name: 'Vaca Muerta LNG', organizationId: 'o1', organizationName: 'YPF' }]);
    if (path === '/organizations') return ok([{ id: 'o1', name: 'YPF' }]);
    if (path.endsWith('/access')) return ok({ projectId: 'p1', canCreateRootVersions: true, versions: [{ versionId: 'v1', canEdit: true, canEditConnections: true }] });
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: 'Base 2027', nodes: [] }]);
    if (path === '/version/v1/diagram') return ok({ versionId: 'v1', nodes, connections });
    const detail = nodes.find((n) => path === `/version/v1/node/${n.id}`);
    if (detail) return ok({ ...detail, lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} });
    return ok([]);
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(APP + '/editor');
  await page.locator('.react-flow__node').first().waitFor();
  await page.waitForTimeout(600);
  return { context, page, errors, writes };
}

const zoomOf = (page) => page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const centre = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
const handle = (page, id, which) => page.locator(`.react-flow__node[data-id="${id}"] .react-flow__handle[data-handleid="${which}"]`);

try {
  // 1. The demo diagram: size, overlaps, text, first fit, handles, focus, minimap.
  for (const theme of ['light', 'dark']) {
    for (const [width, height] of [[1440, 800], [1280, 720]]) {
      const label = `${width}×${height} ${theme}`;
      const { context, page, errors } = await open(width, height, { nodes: DEMO, theme });
      const zoom = await zoomOf(page);
      assert.ok(zoom >= 0.75 - 1e-6, `${label}: first fit at ${zoom}`);
      const cards = await page.locator('.react-flow__node').evaluateAll((els) => els.map((el) => {
        const r = el.getBoundingClientRect();
        const leaves = [...el.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent.trim());
        return {
          id: el.dataset.id, w: el.offsetWidth, h: el.offsetHeight, rect: { x: r.x, y: r.y, width: r.width, height: r.height },
          fonts: leaves.map((e) => parseFloat(getComputedStyle(e).fontSize)),
          upper: leaves.some((e) => getComputedStyle(e).textTransform === 'uppercase'),
        };
      }));
      assert.equal(cards.length, DEMO.length);
      for (const card of cards) {
        assert.equal(card.w, WIDTH, `${label}: ${card.id} is ${card.w}px wide`);
        assert.ok(card.h >= MIN_HEIGHT && card.h <= MAX_HEIGHT, `${label}: ${card.id} is ${card.h}px tall`);
        assert.ok(Math.min(...card.fonts) >= 12, `${label}: ${card.id} has text under 12px (${card.fonts})`);
        assert.equal(card.upper, false, `${label}: ${card.id} has upper-case text`);
      }
      let pairs = 0;
      for (let i = 0; i < cards.length; i++) {
        for (let j = i + 1; j < cards.length; j++) if (overlaps(cards[i].rect, cards[j].rect)) pairs++;
      }
      assert.equal(pairs, 0, `${label}: ${pairs} pairs of nodes meet`);

      // The long name: two lines at most, cut with an ellipsis, full in title and in the accessible name.
      const long = page.locator('.react-flow__node[data-id="n4"]');
      const name = long.locator(`[title="${LONG}"]`);
      const lines = await name.evaluate((el) => Math.round(el.clientHeight / parseFloat(getComputedStyle(el).lineHeight)));
      assert.equal(lines, 2, `${label}: the long name takes ${lines} lines`);
      assert.match(await long.getAttribute('aria-label'), new RegExp(`^${LONG}, Planta de tratamiento, En operación$`));
      const fits = await name.evaluate((el, text) => {
        const original = el.textContent;
        let n = 0;
        for (let i = 1; i <= text.length; i++) {
          el.textContent = text.slice(0, i);
          if (el.scrollHeight > el.clientHeight + 1) break;
          n = i;
        }
        el.textContent = original;
        return n;
      }, LONG);

      // Connection points: at least 24×24 on screen, the visible dot stays small.
      const pointer = await handle(page, 'n1', 'out').boundingBox();
      const target = await handle(page, 'n3', 'in').boundingBox();
      for (const box of [pointer, target]) assert.ok(box.width >= 24 && box.height >= 24, `${label}: handle ${JSON.stringify(box)}`);
      // 12 diagram units: 12px at zoom 1. Without the palette (paso 2e) the first fit can zoom past 1.
      const dot = await handle(page, 'n1', 'out').locator('span').boundingBox();
      const dotZoom = await page.locator('.react-flow__viewport').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
      assert.ok(dot.width <= 12 * dotZoom + 0.5, `${label}: the dot is ${dot.width}px at zoom ${dotZoom}`);

      // The keyboard focus outlines that card and no other.
      await page.locator('.react-flow__node[data-id="n5"]').focus();
      await page.keyboard.press('Shift');
      const outlined = await page.locator('.react-flow__node > div').evaluateAll((els) =>
        els.filter((el) => getComputedStyle(el).outlineStyle !== 'none').map((el) => el.parentElement.dataset.id));
      assert.deepEqual(outlined, ['n5'], `${label}: focus outline on ${outlined}`);

      // The minimap draws each node at its measured size.
      await page.getByRole('button', { name: 'Minimapa', exact: true }).click();
      const mini = await page.locator('.react-flow__minimap-node').evaluateAll((els) => els.map((el) => [Number(el.getAttribute('width')), Number(el.getAttribute('height'))]));
      assert.equal(mini.length, DEMO.length);
      for (const [w, h] of mini) assert.ok(w === WIDTH && h >= MIN_HEIGHT && h <= MAX_HEIGHT, `${label}: minimap node ${w}×${h}`);

      const heights = [...new Set(cards.map((c) => c.h))].sort((x, y) => x - y);
      console.log(`${label}: first fit ${zoom.toFixed(3)}; node ${WIDTH}×{${heights.join(', ')}}; ${pairs} overlapping pairs; ` +
        `long name ${fits} of ${LONG.length} characters before the ellipsis; handle ${Math.round(pointer.width)}×${Math.round(pointer.height)} on screen; text ≥ ${Math.min(...cards.flatMap((c) => c.fonts))}px`);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }

  // 2. Nodes NEW_NODE_GAP apart: the pointer areas of neighbours never meet; mouse and no-drag connections.
  {
    const { context, page, errors, writes } = await open(1440, 800, { nodes: CLOSE });
    const aOut = await handle(page, 'a', 'out').boundingBox();
    const bIn = await handle(page, 'b', 'in').boundingBox();
    const bOut = await handle(page, 'b', 'out').boundingBox();
    const dIn = await handle(page, 'd', 'in').boundingBox();
    assert.ok(!overlaps(aOut, bIn) && !overlaps(bOut, dIn), 'the pointer areas of neighbours meet');
    // Drag from a's dot to b's: a → b, not b's neighbour d.
    const from = centre(aOut);
    const to = centre(bIn);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x - 20, to.y, { steps: 8 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    assert.deepEqual(writes.map((w) => [w.path, w.body]), [['/version/v1/connection', { fromNodeId: 'a', toNodeId: 'b' }]]);
    writes.length = 0;
    // No drag: select b, «Conectar con otro nodo…», then click c (just below b).
    await page.locator('.react-flow__node[data-id="b"]').click();
    await page.getByRole('button', { name: 'Conectar con otro nodo…', exact: true }).click();
    await page.locator('.react-flow__node[data-id="c"]').click();
    await page.waitForTimeout(400);
    assert.deepEqual(writes.map((w) => [w.path, w.body]), [['/version/v1/connection', { fromNodeId: 'b', toNodeId: 'c' }]]);
    console.log(`close nodes (${GAP}px apart): a→b by mouse and b→c without dragging; handles ${Math.round(aOut.width)}px, ${Math.round(bIn.x - (aOut.x + aOut.width))}px between neighbours on screen`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 3. A large network: the first fit stops at 0.75; the buttons zoom out below 0.5 (canvasMinZoom), and the fit button below 0.75.
  {
    const { context, page, errors } = await open(1280, 720, { nodes: BIG });
    const first = await zoomOf(page);
    assert.ok(Math.abs(first - 0.75) < 1e-3, `large network opens at ${first}`);
    // Each button turns disabled at its limit.
    const press = async (name) => {
      const button = page.getByRole('button', { name, exact: true });
      for (let i = 0; i < 20 && await button.isEnabled(); i++) { await button.click(); await page.waitForTimeout(150); }
      assert.equal(await button.isEnabled(), false, `${name} never stops`);
    };
    await press('Alejar');
    await page.waitForTimeout(400);
    const out = await zoomOf(page);
    assert.ok(out < 0.5 - 1e-3 && out >= 0.02, `zoom out stops at ${out}`);
    await press('Acercar');
    await page.waitForTimeout(400);
    const max = await zoomOf(page);
    assert.ok(Math.abs(max - 2) < 1e-3, `zoom in stops at ${max}`);
    await page.getByRole('button', { name: 'Ajustar la vista', exact: true }).click();
    await page.waitForTimeout(600);
    const fit = await zoomOf(page);
    assert.ok(fit < 0.75, `the fit button keeps the large network at ${fit}`);
    console.log(`48 nodes at 1280×720: opens at ${first.toFixed(3)}, zoom out to ${out.toFixed(3)}, zoom in to ${max.toFixed(3)}, «Ajustar la vista» ${fit.toFixed(3)}`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 4. A very large network (600 nodes): «Ajustar la vista» shows every node inside the canvas, and the wheel zooms out further.
  {
    const { context, page, errors } = await open(1280, 720, { nodes: HUGE });
    await page.getByRole('button', { name: 'Ajustar la vista', exact: true }).click();
    await page.waitForTimeout(600);
    const fit = await zoomOf(page);
    const pane = await page.locator('.react-flow').boundingBox();
    const cards = await page.locator('.react-flow__node').evaluateAll((els) => els.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    }));
    assert.equal(cards.length, HUGE.length);
    const outside = cards.filter((c) => c.x < pane.x - 1 || c.y < pane.y - 1
      || c.x + c.width > pane.x + pane.width + 1 || c.y + c.height > pane.y + pane.height + 1);
    assert.equal(outside.length, 0, `${outside.length} nodes left outside the canvas at ${fit}`);
    assert.ok(fit < 0.2, `the fit button shows the whole network at ${fit}`);
    await page.mouse.move(pane.x + pane.width / 2, pane.y + pane.height / 2);
    for (let i = 0; i < 15; i++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(50); }
    await page.waitForTimeout(400);
    const wheel = await zoomOf(page);
    assert.ok(wheel < fit - 1e-3 && wheel >= 0.02 - 1e-6, `the wheel zooms out to ${wheel} (fit ${fit})`);
    console.log(`${HUGE.length} nodes at 1280×720: «Ajustar la vista» ${fit.toFixed(3)} with every node on screen, wheel down to ${wheel.toFixed(3)}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  console.log('PASS: node card size, text, long names, overlaps, first fit, handles, focus, minimap, close-node connections (mouse and no drag) and zoom limits.');
} finally {
  await browser.close();
}
