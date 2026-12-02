// Tanda Q (AJ-06 y AJ-07): the colours of the value chain (one per GROUP) and of the scenario comparisons (one slot per
// chosen scenario, kept until it is removed, the same on the selection screen and in the result). Fully mocked API; no screenshots.
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- colors
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const SLOTS = ['#298e5c', '#2020b6', '#1c879c', '#828217', '#302277', '#206bb6', '#523d5c', '#774d22'];
const GROUPS = { extraction: '#3c7c27', transport: '#3b86b8', export: '#2f2a8c', consumption: '#7a3a6a' };
const rgb = (hex) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';

async function newContext(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: 'light' });
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
    localStorage.setItem('lastProjectId', JSON.stringify('p1')); localStorage.setItem('theme', JSON.stringify('light'));
  }, user);
  return context;
}
const common = (path, extra = {}) => ({
  '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
  '/projects': [{ id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
  '/organizations': [{ id: 'o1', name: 'Org' }],
  '/projects/p1/access': projectAccess('p1', ['v1']),
  ...extra,
}[path]);

// ---------------------------------------------------------------- comparisons
const NAMES = ['Alfa', 'Beta', 'Gama', 'Delta'];
const scenarios = NAMES.map((name, i) => ({
  projectId: 'p1', projectName: 'Proyecto', versionId: 'v1', versionName: 'Base', scenarioId: `s${i}`, scenarioName: name, defaultScenario: !i,
  status: 'UP_TO_DATE', latestEvaluationId: `e${i}`, latestEvaluatedAt: when, mode: 'DETERMINISTIC', rounds: 1, ready: true,
  readinessErrors: [], canSimulate: true, job: null, configured: true, draftPending: false,
}));
const compared = (ids) => ids.map((id) => {
  const i = Number(id.slice(1));
  return { evaluationId: `e${i}`, projectId: 'p1', projectName: 'Proyecto', versionId: 'v1', versionName: 'Base', scenarioId: id, scenarioName: NAMES[i],
    deleted: false, evaluatedAt: when, mode: 'DETERMINISTIC', rounds: 1, seed: null, currency: 'USD', startYear: 2030, years: 3, wacc: 0.1, bestIn: [] };
});
const resultFor = (ids) => ({
  relevanceThreshold: 0.05, rateThreshold: 0.01, scenarios: compared(ids), nodes: [], warnings: [], findings: [],
  // Taxes are shown only in «Detalle completo», whose column headers carry each scenario's colour.
  metrics: [{ metric: 'TAXES', label: 'Impuestos', category: 'CASH_FLOW', unit: 'CURRENCY', preference: 'NEUTRAL', bestEvaluationIds: [],
    worstEvaluationIds: [], relevant: false, values: ids.map((id) => ({ evaluationId: `e${id.slice(1)}`, rank: null, gapToBest: null,
      relativeGapToBest: null, standing: 'UNRANKED', value: { value: 100, status: 'AVAILABLE', availableRounds: 1, totalRounds: 1, distribution: null } })) }],
  annual: ids.map((id) => ({ evaluationId: `e${id.slice(1)}`, points: [2030, 2031, 2032, 2033].map((year, t) => ({
    year, cashFlow: t * 10, cumulativeCashFlow: t * 25 * (Number(id.slice(1)) + 1), producedVolume: 1, exportedVolume: 1 })) })),
});

async function openComparisons(width) {
  const context = await newContext(width, 900);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const saved = [];
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const api = new URL(request.url()).pathname.replace('/api/v1', '');
    const ok = (data) => route.fulfill({ json: { success: true, data, message: 'OK' } });
    if (api === '/projects/p1/comparisons/scenarios') return ok(scenarios);
    if (api === '/projects/p1/comparisons' && request.method() === 'POST') {
      const ids = request.postDataJSON().items.map((item) => item.scenarioId);
      saved.push(ids);
      return ok({ id: 'c1', name: 'Mi comparación', createdAt: when, result: resultFor(ids) });
    }
    if (api === '/projects/p1/comparisons/c1') return ok({ id: 'c1', name: 'Mi comparación', createdAt: when, result: resultFor(saved.at(-1)) });
    return ok(common(api) ?? []);
  });
  await page.goto(APP + '/projects/p1/comparisons');
  await page.locator('main h1').waitFor();
  await page.getByRole('checkbox').first().waitFor();
  await page.waitForLoadState('networkidle');
  return { context, page, errors, saved };
}

/** The colour of each scenario card (its border) and of each dot in «Tu comparación», by scenario name. */
const cardColours = (page) => page.evaluate((names) => Object.fromEntries(names.map((name) => {
  const li = document.querySelector(`input[aria-label$="· ${name}"], input[aria-label="Comparar Base · ${name}"]`)?.closest('li');
  const checked = li?.querySelector('input')?.checked;
  return [name, checked ? getComputedStyle(li).borderTopColor : null];
})), NAMES);
const panelDots = (page) => page.evaluate(() => [...document.querySelectorAll('aside ol > li')].map((li) => ({
  name: li.querySelector('.text-sm.font-medium')?.textContent, colour: getComputedStyle(li.querySelector('span[aria-hidden]')).backgroundColor })));
const check = (page, name) => page.getByRole('checkbox', { name: `Comparar Base · ${name}` });

try {
  for (const width of [1280, 375]) {
    const { context, page, errors, saved } = await openComparisons(width);
    const at = `${width}px`;
    // Unselected cards stay neutral.
    assert.deepEqual(Object.values(await cardColours(page)), [null, null, null, null], `${at}: nothing chosen`);

    for (const name of NAMES.slice(0, 3)) await check(page, name).check();
    let colours = await cardColours(page);
    assert.deepEqual([colours.Alfa, colours.Beta, colours.Gama], SLOTS.slice(0, 3).map(rgb), `${at}: three chosen scenarios, three colours`);
    assert.equal(colours.Delta, null);
    assert.equal(new Set([colours.Alfa, colours.Beta, colours.Gama]).size, 3);
    assert.deepEqual((await panelDots(page)).map((d) => d.colour), SLOTS.slice(0, 3).map(rgb), `${at}: the panel shows the same colours`);

    // Removing the second one leaves the others as they were.
    await check(page, 'Beta').uncheck();
    colours = await cardColours(page);
    assert.equal(colours.Alfa, rgb(SLOTS[0]));
    assert.equal(colours.Gama, rgb(SLOTS[2]), `${at}: the third keeps its colour`);
    assert.equal(colours.Beta, null);
    // The freed slot goes to the next one chosen.
    await check(page, 'Delta').check();
    colours = await cardColours(page);
    assert.equal(colours.Delta, rgb(SLOTS[1]), `${at}: the freed slot is reused`);
    assert.equal(colours.Gama, rgb(SLOTS[2]));

    // The result reads the same map: the order of the comparison is Alfa, Gama, Delta → slots 1, 3, 2.
    await page.getByRole('button', { name: 'Comparar escenarios' }).click();
    await page.waitForURL('**/comparisons/c1');
    await page.getByRole('heading', { name: 'Escenarios comparados' }).waitFor();
    // The scenario cards wear each scenario's marker, in its colour.
    const dots = await page.evaluate(() => [...document.querySelectorAll('section[aria-labelledby="compared-scenarios"] > ul > li')].map((li) =>
      [li.textContent, getComputedStyle(li.querySelector('h3 svg')).fill]));
    assert.deepEqual(dots.map((d) => d[1]), [0, 2, 1].map((i) => rgb(SLOTS[i])), `${at}: the result keeps the colours of the selection`);
    await page.locator('details > summary', { hasText: 'Detalle completo' }).click();
    const headers = await page.evaluate(() => [...document.querySelectorAll('details thead')].flatMap((thead) =>
      [...thead.querySelectorAll('th span[aria-hidden]')].map((dot) => getComputedStyle(dot).backgroundColor)));
    assert.ok(headers.length >= 3, `${at}: column headers carry the colour`);
    for (let i = 0; i < headers.length; i += 3) assert.deepEqual(headers.slice(i, i + 3), [0, 2, 1].map((s) => rgb(SLOTS[s])));
    // Charts and legends: a stroke pattern and a marker shape per scenario, besides the colour.
    const legend = await page.evaluate(() => [...document.querySelectorAll('ul[aria-label="Referencias"] li')].map((li) => ({
      dash: li.querySelector('line')?.getAttribute('stroke-dasharray'), shape: li.querySelector('path')?.getAttribute('d'),
      stroke: getComputedStyle(li.querySelector('line')).stroke })));
    assert.equal(legend.length, 3);
    assert.equal(new Set(legend.map((l) => l.shape)).size, 3, `${at}: a distinct marker shape each`);
    assert.equal(new Set(legend.map((l) => l.dash ?? 'solid')).size, 3, `${at}: a distinct stroke pattern each`);
    assert.deepEqual(legend.map((l) => l.stroke), [0, 2, 1].map((i) => rgb(SLOTS[i])));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(overflow <= 0, `${at}: overflow ${overflow}`);
    assert.deepEqual(errors, []);
    console.log(`  ${at}: selección y resultado usan los mismos colores (${saved.length} comparación enviada)`);
    await context.close();
  }

  // Eight scenarios take eight different colours.
  {
    const many = Array.from({ length: 9 }, (_, i) => ({ ...scenarios[0], scenarioId: `m${i}`, scenarioName: `Escenario ${i}`, latestEvaluationId: `em${i}` }));
    const context = await newContext(1280, 900);
    const page = await context.newPage();
    await page.route('**/api/v1/**', (route) => {
      const api = new URL(route.request().url()).pathname.replace('/api/v1', '');
      return route.fulfill({ json: { success: true, data: api === '/projects/p1/comparisons/scenarios' ? many : common(api) ?? [], message: 'OK' } });
    });
    await page.goto(APP + '/projects/p1/comparisons');
    await page.getByRole('checkbox').first().waitFor();
    for (let i = 0; i < 8; i++) await page.getByRole('checkbox', { name: `Comparar Base · Escenario ${i}` }).check();
    const found = (await panelDots(page)).map((d) => d.colour);
    assert.deepEqual(found, SLOTS.map(rgb), 'eight scenarios, eight colours');
    assert.ok(await page.getByRole('checkbox', { name: 'Comparar Base · Escenario 8' }).isDisabled(), 'the ninth cannot be chosen');
    console.log('  8 escenarios: 8 colores distintos, el noveno no se puede elegir');
    await context.close();
  }

  // ------------------------------------------------------------ value chain
  {
    const node = ([id, name, nodeType, vertical, x, y]) => ({ id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical, role: 'INTERMEDIATE' },
      graphData: { graphPosition: { x, y }, geographicalPosition: null } });
    const nodes = [
      ['w', 'Pozo', 'WELL', 'EXTRACTION', 0, 0], ['t', 'Tratamiento', 'TREATMENT_PLANT', 'EXTRACTION', 0, 150],
      ['p', 'Gasoducto', 'PIPELINE', 'TRANSPORTATION', 300, 0], ['c', 'Compresora', 'COMPRESSING_PLANT', 'TRANSPORTATION', 300, 150],
      ['l', 'Licuefacción', 'GROUND_LIQUEFACTION_PLANT', 'LIQUEFACTION', 600, 0], ['s', 'Terminal', 'SEAPORT_TERMINAL', 'EXPORT', 600, 150],
      ['i', 'Consumo', 'INTERNAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 900, 0], ['d', 'Industria', 'INDUSTRIAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 900, 150],
    ].map(node);
    nodes[1].state = 'PENDING'; // a REMOVED node is not drawn on the canvas, so its 0.5 opacity (EnerNode, unchanged) is not checked here
    const context = await newContext(1440, 800);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const api = new URL(route.request().url()).pathname.replace('/api/v1', '');
      const data = api === '/version/v1/diagram' ? { versionId: 'v1', nodes, connections: [] }
        : api.endsWith('/versions') ? [{ id: 'v1', name: 'Base 2027', nodes: [] }] : common(api) ?? [];
      return route.fulfill({ json: { success: true, data, message: 'OK' } });
    });
    await page.goto(APP + '/editor');
    await page.locator('.react-flow__node').first().waitFor();
    await page.waitForTimeout(500);
    const byNode = await page.locator('.react-flow__node').evaluateAll((els) => Object.fromEntries(els.map((el) => {
      const card = el.querySelector('[style*="border-color"]');
      const style = getComputedStyle(card);
      return [el.getAttribute('data-id'), { border: style.borderTopColor, dashed: style.borderTopStyle, opacity: style.opacity }];
    })));
    const group = { w: 'extraction', t: 'extraction', p: 'transport', c: 'transport', l: 'export', s: 'export', i: 'consumption', d: 'consumption' };
    for (const [id, expected] of Object.entries(group)) assert.equal(byNode[id].border, rgb(GROUPS[expected]), `${id} takes the colour of ${expected}`);
    assert.equal(new Set(Object.values(byNode).map((n) => n.border)).size, 4, 'four groups, four colours');
    assert.equal(byNode.t.dashed, 'dashed', 'a pending node keeps its dashed border');
    assert.equal(byNode.w.opacity, '1');
    assert.deepEqual(errors, []);
    console.log('  cadena de valor: 8 nodos de 4 grupos, un color por grupo; pendiente sigue punteado');
    await context.close();
  }
  console.log('PASS: colores de la cadena de valor por grupo y de las comparaciones por puesto.');
} finally {
  await browser.close();
}
