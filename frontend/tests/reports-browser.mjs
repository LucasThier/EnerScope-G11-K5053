// Reportes (docs/considerations.md, 2026-12-02): the three tabs of the module with a mocked API. «Flujo de fondos» shows the
// statement of a probabilistic simulation as a whole (the statistics of each year's cash flow) and, choosing a round, its full
// statement with every line, a column per year and the totals; «Valores operativos» the totals of every node and one node
// year by year; «Comparaciones» the four sections of a saved comparison (every indicator, the flows per node, rounds and seeds,
// year by year), with the rounds read on demand. The choice lives in the address and survives switching tabs. At 320, 768 and
// 1280px the page never scrolls sideways (the tables scroll inside their own region). Like every *-browser.mjs it is NOT
// part of `npm test`:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- reports
// SHOT_DIR=/some/dir also saves full-page screenshots.
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2026-12-01T12:00:00Z';
const YEARS = 6;
const START = 2027;
const shot = async (page, name) => {
  if (!process.env.SHOT_DIR) return;
  // The page scrolls inside <main>: the window grows to hold it all for the shot.
  const size = page.viewportSize();
  const height = await page.evaluate(() => document.querySelector('main').scrollHeight + 120);
  await page.setViewportSize({ width: size.width, height: Math.max(size.height, height) });
  await page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` });
  await page.setViewportSize(size);
};

const stats = (mean, spread) => ({ count: 10, mean, min: mean - 2 * spread, max: mean + 2 * spread, p10: mean - spread, p50: mean, p90: mean + spread });
const period = (p, scale = 1) => {
  const income = p === 0 ? 0 : 900e6 * scale;
  const costs = p === 0 ? 0 : -380e6 * scale;
  const depreciation = p === 0 ? 0 : -120e6;
  const before = income + costs + depreciation;
  const taxes = p === 0 ? 0 : -0.35 * before;
  const cashFlow = p === 0 ? -1450e6 : before + taxes - depreciation;
  return { period: p, year: START + p, taxableIncome: income, deductibleExpenses: costs, nonCashExpenses: depreciation, resultBeforeTax: before,
    taxes, resultAfterTax: before + taxes, nonTaxableIncome: 0, nonTaxableExpenses: p === 0 ? -1450e6 : 0, nonCashAdjustments: -depreciation,
    cashTimingAdjustment: 0, cashFlow, discountedCashFlow: cashFlow / 1.1 ** p };
};
const periods = (scale) => Array.from({ length: YEARS + 1 }, (_, p) => period(p, scale));
const nodes = [{ id: 'n1', name: 'Pozo Norte' }, { id: 'n2', name: 'Planta de tratamiento Añelo' }, { id: 'n3', name: 'Gasoducto troncal' }];
const raw = (scale) => nodes.flatMap((n, i) => Array.from({ length: YEARS }, (_, k) => {
  const input = i === 0 ? null : (1200 - i * 100) * scale * 1e3;
  const output = (1180 - i * 120) * scale * 1e3;
  return { nodeId: n.id, period: k + 1, input: input ?? 0, output, exported: i === 2 ? output * 0.6 : 0, losses: i === 0 ? 0 : input - output, operatingHours: 8700 - i * 40, events: i + 1 };
}));
const operational = nodes.flatMap(n => Array.from({ length: YEARS }, (_, k) => ['input', 'output', 'exported', 'losses', 'operatingHours', 'events'].map(metric => {
  const value = raw(1).find(r => r.nodeId === n.id && r.period === k + 1)[metric];
  return { nodeId: n.id, period: k + 1, metric, values: stats(value, value * 0.05) };
})).flat());
const indicators = { irr: { status: 'CALCULATED', rate: 0.183 }, simplePayback: { status: 'RECOVERED', period: 4, year: 2031, becomesNegativeAgain: false },
  discountedPayback: { status: 'RECOVERED', period: 5, year: 2032, becomesNegativeAgain: false }, origin: 'STORED', calculationVersion: 3 };
const configuration = { startYear: START, years: YEARS, currency: 'USD', wacc: 0.1, conversions: [], taxEntities: [], boundary: [], nodeProfiles: [], adjustments: [], contracts: [], assets: [], taxTreatments: [] };
const payback = (p) => ({ denominator: 10, recoveredProbability: p, recoveryPeriods: stats(4, 1), statuses: { RECOVERED: 9 }, becomesNegativeAgainCount: 0 });
const evaluation = {
  id: 'e1', createdAt: when, upToDate: true,
  snapshot: { schemaVersion: 3, configuration, physicalNodes: nodes, rawMetrics: null, result: null,
    simulation: { rounds: 10, seed: '9223372036854775807', algorithm: 'MC', calculationVersion: 3 },
    summary: { rounds: 10, npv: stats(812e6, 120e6), positiveNpvProbability: 0.9, irr: stats(0.18, 0.03), irrStatuses: { CALCULATED: 10 },
      simplePayback: payback(0.9), discountedPayback: payback(0.8),
      cashFlows: periods(1).map(p => ({ period: p.period, year: p.year, values: stats(p.cashFlow, Math.abs(p.cashFlow) * 0.1) })), operational } },
};
const round = (n) => ({ round: n, seed: String(1000 + n), rawMetrics: raw(1 + n / 100), result: { npv: 800e6 + n * 1e6, indicators, periods: periods(1 + n / 100), pendingBalances: [] } });
const roundSummaries = Array.from({ length: 10 }, (_, i) => ({ round: i + 1, seed: String(-1000 - i), npv: 700e6 + i * 30e6, indicators }));

const scenario = (scenarioId, name, versionId, versionName, latestEvaluationId) => ({ projectId: 'p1', projectName: 'Demo', versionId, versionName, scenarioId,
  scenarioName: name, defaultScenario: false, status: 'UP_TO_DATE', latestEvaluationId, latestEvaluatedAt: when, mode: 'PROBABILISTIC', rounds: 10,
  ready: true, readinessErrors: [], canSimulate: true, job: null, configured: true, draftPending: false });

// A comparison of two scenarios, one of them deterministic.
const scenarioNames = ['Planta compresora nueva', 'Ampliación del gasoducto'];
const METRICS = [['NPV', 'FINANCIAL', 'CURRENCY', 'HIGHER_IS_BETTER', [812e6, 640e6]], ['IRR', 'FINANCIAL', 'FRACTION', 'HIGHER_IS_BETTER', [0.183, 0.151]],
  ['SIMPLE_PAYBACK', 'FINANCIAL', 'YEARS', 'LOWER_IS_BETTER', [4, 5]], ['CAPEX', 'COST', 'CURRENCY', 'LOWER_IS_BETTER', [1450e6, 1300e6]],
  ['TAXES', 'CASH_FLOW', 'CURRENCY', 'NEUTRAL', [310e6, 270e6]], ['OPERATING_HOURS', 'PHYSICAL', 'HOURS', 'NEUTRAL', [52000, 51000]],
  ['EVENTS', 'PHYSICAL', 'COUNT', 'LOWER_IS_BETTER', [6, 9]]];
const comparisonResult = {
  relevanceThreshold: 0.05, rateThreshold: 0.01,
  scenarios: scenarioNames.map((name, i) => ({ evaluationId: `ce${i}`, projectId: 'p1', projectName: 'Demo', versionId: 'v1', versionName: 'Versión A', scenarioId: `s${i + 1}`,
    scenarioName: name, deleted: false, evaluatedAt: when, mode: i ? 'DETERMINISTIC' : 'PROBABILISTIC', rounds: i ? 1 : 10, seed: i ? null : '9223372036854775807',
    currency: 'USD', startYear: START, years: YEARS, wacc: 0.1, bestIn: [] })),
  metrics: METRICS.map(([metric, category, unit, preference, values]) => {
    const best = preference === 'LOWER_IS_BETTER' ? Math.min(...values) : Math.max(...values);
    return { metric, label: metric, category, unit, preference, relevant: true, bestEvaluationIds: values.map((v, i) => v === best ? `ce${i}` : null).filter(Boolean),
      worstEvaluationIds: [], values: values.map((v, i) => ({ evaluationId: `ce${i}`, rank: v === best ? 1 : 2, gapToBest: Math.abs(best - v), relativeGapToBest: null, standing: 'MIDDLE',
        value: { value: v, status: 'AVAILABLE', availableRounds: i ? 1 : 10, totalRounds: i ? 1 : 10, distribution: i ? null : stats(v, Math.abs(v) * 0.1) } })) };
  }),
  nodes: nodes.map((n, k) => ({ nodeKey: n.id, name: n.name, nodeType: ['WELL', 'TREATMENT_PLANT', 'PIPELINE'][k], relevant: k !== 0,
    values: [0, 1].map(i => ({ evaluationId: `ce${i}`, present: !(i === 1 && k === 2),
      flows: { input: k ? 7e6 - i * 4e5 : 0, output: 6.6e6 - i * 4e5, exported: k === 2 ? 4e6 : 0, losses: k ? 4e5 : 0, operatingHours: 52000, events: k + 1 + i, capacity: k ? 8e6 : null, capacityUse: k ? 0.97 - i * 0.2 : null } })) })),
  annual: [0, 1].map(i => ({ evaluationId: `ce${i}`, points: periods(1 - i * 0.1).map(p => ({ year: p.year, cashFlow: p.cashFlow, cumulativeCashFlow: null, producedVolume: 1.1e6, exportedVolume: 0.7e6 })) })),
  warnings: [], findings: [],
};

async function open(width, path) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
  }, user);
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const answers = {
    '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
    '/projects': [{ id: 'p1', name: 'Demo - Cuenca Neuquina', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
    '/organizations': [{ id: 'o1', name: 'Org' }],
    '/projects/p1/access': projectAccess('p1', ['v1', 'v2']),
    '/projects/p1/comparisons/scenarios': [scenario('s1', scenarioNames[0], 'v1', 'Versión A', 'e1'), scenario('s2', scenarioNames[1], 'v1', 'Versión A', null),
      scenario('s3', 'Exportación por FLNG', 'v2', 'Versión B', 'e1')],
    '/projects/p1/scenarios/s1/evaluations': [evaluation],
    '/projects/p1/scenarios/s3/evaluations': [evaluation],
    '/projects/p1/comparisons': [{ id: 'c1', name: 'Compresora vs gasoducto', description: null, scenarios: scenarioNames, hasDeletedScenarios: false, createdAt: when }],
    '/projects/p1/comparisons/c1': { id: 'c1', name: 'Compresora vs gasoducto', description: null, relevanceThreshold: 0.05, rateThreshold: 0.01, createdAt: when, items: [], result: comparisonResult },
    '/projects/p1/scenarios/s1/evaluations/ce0/rounds': roundSummaries,
  };
  await page.route('**/api/v1/**', (route) => {
    const api = new URL(route.request().url()).pathname.replace('/api/v1', '');
    requests.push(api);
    const roundMatch = /\/evaluations\/e1\/rounds\/(\d+)$/.exec(api);
    if (roundMatch) return route.fulfill({ json: { success: true, data: round(Number(roundMatch[1])), message: 'OK' } });
    return route.fulfill({ json: { success: true, data: api in answers ? answers[api] : [], message: 'OK' } });
  });
  await page.goto(APP + path);
  return { context, page, errors, requests };
}

const overflow = (page) => page.evaluate(() => {
  const main = document.querySelector('main');
  return Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth);
});
const clean = (text) => text.replace(/ | /g, ' ');

try {
  for (const width of [320, 768, 1280]) {
    const at = `${width}px`;
    // «Reportes» without a tab opens «Flujo de fondos».
    const { context, page, errors, requests } = await open(width, '/projects/p1/reports');
    await page.waitForURL('**/projects/p1/reports/cash-flow');
    await page.getByRole('heading', { level: 1, name: 'Reportes' }).waitFor();
    await page.getByRole('heading', { level: 2, name: /^Flujo de fondos · USD/ }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'Flujo de fondos' }).getAttribute('aria-current'), 'page');
    // Only scenarios with a simulation; grouped by version.
    const options = await page.getByLabel('Escenario', { exact: true }).locator('option').allTextContents();
    assert.deepEqual(options, ['Planta compresora nueva', 'Exportación por FLNG'], `${at}: ${options}`);
    // The mean of the rounds: the statistics of each year, and where the full statement is.
    let text = clean(await page.locator('main').innerText());
    assert.match(text, /VAN medio\nUSD 812\.000\.000,00/);
    assert.match(text, /elegí una ronda en «Vista»/);
    assert.match(text, /Flujo de caja · media/);
    assert.match(text, /P10 \(desfavorable\)/);
    assert.match(text, /2027 · Inversión/i);
    assert.equal(await overflow(page), 0, `${at}: sideways scroll on the mean`);
    await shot(page, `reports-cash-flow-mean-${width}`);

    // A round: its full statement, read only now.
    assert.ok(!requests.some(r => /\/rounds\/\d+$/.test(r)), 'no round read before one is chosen');
    await page.getByLabel('Vista', { exact: true }).selectOption('3');
    await page.waitForURL(/vista=3/);
    await page.getByRole('heading', { level: 2, name: /^Flujo de fondos · USD/ }).waitFor();
    await page.getByRole('rowheader', { name: 'Resultado antes de impuestos' }).waitFor();
    assert.ok(requests.includes('/projects/p1/scenarios/s1/evaluations/e1/rounds/3'));
    text = clean(await page.locator('main').innerText());
    for (const line of ['Ingresos gravados', 'Egresos deducibles', 'Gastos sin desembolso (amortizaciones)', 'Impuestos', 'Flujo de caja', 'Flujo de caja descontado',
      'Flujo de caja acumulado', 'Flujo descontado acumulado']) assert.match(text, new RegExp(line.replace(/[()]/g, '\\$&')), `${at}: ${line}`);
    assert.match(text, /Semilla 1003/, `${at}: the round's own seed`);
    assert.match(text, /TIR anual\n18,30 ?%/);
    assert.match(text, /−1\.450\.000\.000,00/, `${at}: the minus sign`);
    const header = await page.locator('thead th').allTextContents();
    assert.deepEqual(header.map(h => h.toUpperCase()), ['CONCEPTO', '2027 · INVERSIÓN', ...Array.from({ length: YEARS }, (_, i) => String(START + 1 + i)), 'TOTAL']);
    assert.equal(await overflow(page), 0, `${at}: sideways scroll on a round`);
    // The first column stays while the years scroll inside the table.
    if (width < 1280) {
      const region = page.locator('[role=region][aria-labelledby="cash-flow-statement"]');
      assert.ok(await region.evaluate(el => el.scrollWidth > el.clientWidth), `${at}: the statement does not scroll inside its region`);
    }
    await shot(page, `reports-cash-flow-round-${width}`);

    // «Valores operativos» keeps the choice.
    await page.getByRole('link', { name: 'Valores operativos' }).click();
    await page.waitForURL(/\/reports\/operations\?.*vista=3/);
    await page.getByRole('heading', { level: 2, name: 'Totales del horizonte por nodo' }).waitFor();
    text = clean(await page.locator('main').innerText());
    assert.match(text, /Pozo Norte/);
    assert.match(text, /Planta de tratamiento Añelo/);
    assert.match(text, /Ronda 3\./);
    assert.equal(await page.getByLabel('Nodo', { exact: true }).locator('option').count(), 3);
    await page.getByLabel('Nodo', { exact: true }).selectOption('n3');
    const yearRows = await page.locator('section, div').getByRole('rowheader', { name: /^20\d\d \/ \d$/ }).count();
    assert.equal(yearRows, YEARS, `${at}: one row per operating year`);
    // Every header of «Año por año de un nodo» is one line with its unit beside the label, so they all share a line.
    const yearHeaders = await page.getByRole('region', { name: 'Año por año de un nodo' }).locator('thead th').evaluateAll(ths => ths.map(th => {
      const r = document.createRange(); r.selectNodeContents(th);
      const box = r.getBoundingClientRect();
      return { text: th.textContent, top: Math.round(box.top), height: box.height, line: parseFloat(getComputedStyle(th).lineHeight) };
    }));
    assert.equal(yearHeaders[0].text, 'Año / período');
    assert.match(yearHeaders[1].text, /^Entrada \(.+\)$/, `${at}: the unit beside the label`);
    assert.ok(yearHeaders.every(h => h.height < h.line * 1.5), `${at}: a header takes two lines ${JSON.stringify(yearHeaders)}`);
    assert.equal(new Set(yearHeaders.map(h => h.top)).size, 1, `${at}: the headers do not share a line ${JSON.stringify(yearHeaders)}`);
    assert.equal(await overflow(page), 0, `${at}: sideways scroll on operations`);
    await shot(page, `reports-operations-${width}`);
    // Back to the mean: the means of the rounds.
    await page.getByLabel('Vista', { exact: true }).selectOption('media');
    await page.waitForURL((url) => !url.search.includes('vista='));
    await page.getByText('Cada valor es la media de las rondas', { exact: false }).waitFor();
    await page.getByRole('cell', { name: '1.000.000' }).first().waitFor();

    // «Comparaciones»: a saved comparison and its four sections.
    await page.getByRole('link', { name: 'Comparaciones', exact: true }).last().click();
    await page.getByRole('heading', { level: 2, name: 'Todos los indicadores' }).waitFor();
    for (const title of ['Todos los indicadores', 'Flujos por nodo', 'Rondas y semillas', 'Año por año']) {
      assert.equal(await page.getByRole('heading', { level: 2, name: title, exact: true }).count(), 1, `${at}: ${title}`);
    }
    text = clean(await page.locator('main').innerText());
    assert.match(text, /Rentabilidad/i);
    assert.match(text, new RegExp(scenarioNames[0]), `${at}: a scenario's name as written, not in capitals`);
    assert.match(text, /2\.º · −USD 172 M/, `${at}: the distance to the best`);
    assert.match(text, /1\.º · Mejor/);
    assert.match(text, /No está en la cadena de este escenario/);
    assert.match(text, /Determinista: un único resultado, sin rondas/);
    assert.match(text, /Semilla principal: 9223372036854775807/);
    // The rounds are read on demand.
    assert.ok(!requests.includes('/projects/p1/scenarios/s1/evaluations/ce0/rounds'));
    await page.getByRole('button', { name: 'Ver el resultado de cada ronda' }).click();
    await page.getByText('Resultado de cada ronda', { exact: true }).waitFor();
    assert.equal(await page.getByRole('region', { name: `Rondas de ${scenarioNames[0]}` }).locator('tbody tr').count(), 10);
    // Year by year, one series at a time.
    await page.getByRole('button', { name: 'Volumen exportado' }).click();
    assert.equal(await page.getByRole('button', { name: 'Volumen exportado' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await overflow(page), 0, `${at}: sideways scroll on the comparison`);
    await shot(page, `reports-comparison-${width}`);
    assert.deepEqual(errors, [], `${at}: page errors`);
    await context.close();

    // A card of «Reportes detallados» lands on its section.
    const linked = await open(width, '/projects/p1/reports/comparisons?comparacion=c1#rondas-y-semillas');
    await linked.page.getByRole('heading', { level: 2, name: 'Rondas y semillas' }).waitFor();
    await linked.page.waitForFunction(() => {
      const top = document.getElementById('rondas-y-semillas').getBoundingClientRect().top;
      return top >= 0 && top < innerHeight / 2;
    });
    assert.deepEqual(linked.errors, []);
    await linked.context.close();

    // An unsaved comparison that is no longer in the navigation state says so and offers the saved ones.
    const lost = await open(width, '/projects/p1/reports/comparisons?comparacion=sin-guardar');
    await lost.page.getByText('La comparación sin guardar ya no está disponible', { exact: false }).waitFor();
    await lost.context.close();
  }
  console.log('PASS: Reportes — «Flujo de fondos» (mean of the rounds and a round, read on demand), «Valores operativos» (totals per node and a node year by year), «Comparaciones» (four sections, rounds on demand, a section linked by its anchor); the choice survives switching tabs; no sideways scroll at 320, 768 and 1280px.');
} finally {
  await browser.close();
}
