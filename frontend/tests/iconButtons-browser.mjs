// The button system's measurements (docs/considerations.md, 2026-11-30): every icon button is at least 44×44px of
// clickable area (its box, and the four edge midpoints hit it) on the value chain, in a dialog, on Versiones, on the
// «⋯» of Configuración de escenarios and in Comparaciones, at 375 and 1280px; the compact button is 44px under 768px and
// 40px from there; the soft destructive and the open minimap toggle paint differently. Like every *-browser.mjs it is
// NOT part of `npm test`; it starts its own Vite (browserHarness.mjs) and mocks the API here:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- iconButtons
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const node = (id, name, nodeType, x) => ({
  id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical: 'EXTRACTION', role: 'INTERMEDIATE' },
  graphData: { graphPosition: { x, y: 120 }, geographicalPosition: null },
});
const nodes = [node('a', 'Pozo Norte', 'WELL', 100), node('b', 'Red Sur', 'GATHERING_NETWORK', 400)];
const summary = scenarioSummary('s1', 'v1', 'Escenario base', { defaultScenario: true });
const comparable = (id, name) => ({
  projectId: 'p1', projectName: 'Proyecto', versionId: 'v1', versionName: 'Base', scenarioId: id, scenarioName: name,
  defaultScenario: false, status: 'UP_TO_DATE', latestEvaluationId: 'e-' + id, latestEvaluatedAt: when, mode: 'DETERMINISTIC',
  rounds: null, ready: true, readinessErrors: [], canSimulate: true, job: null, configured: true, draftPending: false,
});
const answers = {
  '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
  '/projects': [{ id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
  '/organizations': [{ id: 'o1', name: 'Org' }],
  '/projects/p1/access': projectAccess('p1', ['v1', 'v2', 'v3']),
  // Two derived versions, so that a nested row carries its three icon buttons (merge, import and delete).
  '/projects/p1/versions': [['v1', 'Base', null], ['v2', 'Demo - Ampliación máxima', 'v1'], ['v3', 'Demo - Ampliación máxima con compresión', 'v2']]
    .map(([id, name, parentVersionId]) => ({ id, name, parentVersionId, lastModified: when, createdAt: when, nodes: [] })),
  '/projects/p1/versions/v1/scenarios': [summary, scenarioSummary('s2', 'v1', 'Otro escenario')],
  '/projects/p1/comparisons/scenarios': [comparable('s1', 'Escenario base'), comparable('s2', 'Otro escenario')],
  '/projects/p1/comparisons': [{ id: 'c1', name: 'Comparación guardada', createdAt: when, scenarios: ['Escenario base', 'Otro escenario'], hasDeletedScenarios: false }],
  '/version/v1/diagram': { versionId: 'v1', nodes, connections: [] },
  '/version/v1/node/a': { ...nodes[0], lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} },
};

/** The box and what a click on each edge midpoint (2px in, clear of the rounded corners) would reach. */
async function target(locator, label) {
  await locator.waitFor();
  await locator.scrollIntoViewIfNeeded();
  const m = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const missed = [[r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2],
      [r.left + r.width / 2, r.top + 2], [r.left + r.width / 2, r.bottom - 2]]
      .filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).length;
    return { width: r.width, height: r.height, missed, svg: Boolean(el.querySelector('svg')), name: el.getAttribute('aria-label') };
  });
  assert.ok(m.width >= 44 && m.height >= 44, `${label}: ${m.width}×${m.height}`);
  assert.equal(m.missed, 0, `${label}: ${m.missed} edge points are covered`);
  assert.ok(m.svg && m.name, `${label}: an SVG icon and a name`);
  console.log(`  ${label}: ${m.width}×${m.height}`);
}

const sideways = (page) => page.evaluate(() => {
  const main = document.querySelector('main');
  return Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth);
});
const paint = (locator) => locator.evaluate((el) => {
  const s = getComputedStyle(el);
  return { background: s.backgroundColor, color: s.color, border: s.borderTopColor };
});

try {
  for (const width of [320, 375, 768, 1280, 1920]) {
    const context = await browser.newContext({ viewport: { width, height: 720 }, reducedMotion: 'reduce' });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't');
      localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
    }, user);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      return route.fulfill({ json: { success: true, data: path in answers ? answers[path] : [], message: 'OK' } });
    });
    const measured = width === 375 || width === 1280;
    const compact = width < 768 ? 44 : 40;
    const button = (name) => page.getByRole('button', { name, exact: true });
    const open = async (path, ready) => {
      await page.goto(APP + path);
      await ready.waitFor();
      await page.waitForLoadState('networkidle');
    };

    // Versiones: the row's icon buttons keep the row's height and do not widen the page.
    await open('/projects/p1/versions', button('Eliminar Base'));
    assert.ok(await sideways(page) <= 0, `${width}px Versiones: sideways scroll`);
    const spill = await page.evaluate(() => Math.max(...[...document.querySelectorAll('main li > div')].map((row) => row.scrollWidth - row.clientWidth)));
    assert.ok(spill <= 0, `${width}px Versiones: a row spills by ${spill}px`);
    if (measured) await target(button('Eliminar Base'), `${width}px Versiones, papelera`);

    // Comparaciones: «Quitar» in the selection, and the soft destructive «Eliminar» of an earlier comparison.
    await open('/projects/p1/comparisons', page.getByRole('checkbox').first());
    await page.getByRole('checkbox').first().check();
    await button('Quitar Base · Escenario base').or(page.getByRole('button', { name: /^Quitar / })).first().waitFor();
    assert.ok(await sideways(page) <= 0, `${width}px Comparaciones: sideways scroll`);
    const remove = page.getByRole('button', { name: 'Eliminar Comparación guardada' });
    const rest = await paint(remove);
    await remove.hover();
    const hovered = await paint(remove);
    assert.notEqual(hovered.background, rest.background, `${width}px: «Eliminar» fills on hover`);
    assert.equal(hovered.color, rest.color, `${width}px: «Eliminar» stays red on hover`);
    assert.equal(Math.round((await remove.boundingBox()).height), compact, `${width}px: compact button height`);
    if (measured) await target(page.getByRole('button', { name: /^Quitar / }).first(), `${width}px Comparaciones, quitar`);

    // Escenarios: the «⋯» of a row, its open fill and its destructive item.
    await page.goto(`${APP}/projects/p1/scenario-configurations`);
    const more = page.getByRole('button', { name: /^Más acciones de / }).first();
    await more.waitFor();
    await page.waitForLoadState('networkidle');
    if (measured) {
      await target(more, `${width}px Escenarios, «⋯»`);
      await page.mouse.move(0, 0);
      const closed = await paint(more);
      await more.click();
      const item = page.getByRole('menuitem', { name: 'Eliminar' });
      await item.waitFor();
      await page.mouse.move(0, 0);
      assert.notEqual((await paint(more)).background, closed.background, `${width}px: «⋯» looks open`);
      assert.notEqual(await item.locator('span').first().evaluate((el) => getComputedStyle(el).color),
        await page.getByRole('menuitem', { name: 'Renombrar' }).locator('span').first().evaluate((el) => getComputedStyle(el).color),
        `${width}px: «Eliminar» stands apart in the menu`);
      await page.keyboard.press('Escape');
    }

    // Cadena de valor: the tools, a dialog's close button, the node panel and the form.
    await open('/editor', page.locator('.react-flow__node').first());
    assert.ok(await sideways(page) <= 0, `${width}px Cadena de valor: sideways scroll`);
    if (measured) {
      await target(button('Ayuda'), `${width}px Cadena de valor, ayuda`);
      await target(button('Nueva versión'), `${width}px Cadena de valor, nueva versión`);
      if (width < 1280) await target(button('Abrir menú'), `${width}px barra, menú`);
      await button('Nueva versión').click();
      const dialog = page.getByRole('dialog');
      await target(dialog.getByRole('button', { name: 'Cerrar', exact: true }), `${width}px diálogo, cerrar`);
      await dialog.getByRole('button', { name: 'Cerrar', exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      const minimap = page.locator('button[aria-expanded][title$="minimapa"]');
      await page.mouse.move(0, 0);
      const before = await minimap.getAttribute('aria-expanded');
      const first = await paint(minimap);
      await minimap.click();
      await page.mouse.move(0, 0);
      assert.notEqual(await minimap.getAttribute('aria-expanded'), before);
      assert.notDeepEqual(await paint(minimap), first, `${width}px: «Minimapa» looks different when open`);
      if ((await minimap.getAttribute('aria-expanded')) === 'true') await minimap.click();
      await page.locator('.react-flow__node', { hasText: 'Pozo Norte' }).click();
      await target(button('Cerrar panel'), `${width}px panel de nodo, cerrar`);
      assert.equal(Math.round((await button('Editar').boundingBox()).height), compact, `${width}px: «Editar» height`);
      await button('Editar').click();
      await target(page.locator('form').getByRole('button', { name: 'Cerrar', exact: true }), `${width}px formulario de nodo, cerrar`);
      assert.ok(await sideways(page) <= 0, `${width}px formulario de nodo: sideways scroll`);
    }
    assert.deepEqual(errors, [], `${width}px`);
    await context.close();
  }
  console.log('PASS: icon buttons are 44×44 of clickable area at 375 and 1280px; compact buttons are 44px under 768px and 40px from there; no sideways scroll on Versiones, Comparaciones and the value chain from 320 to 1920px.');
} finally {
  await browser.close();
}
