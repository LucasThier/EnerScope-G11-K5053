// Real UI acceptance with isolated fixture responses; never writes to the backend.
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
const source = await readFile(new URL('../src/utils/economicDraft.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { emptyDraft, toConfiguration } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
const configuration = toConfiguration({ ...emptyDraft(), startYear: '2030', years: '5', currency: 'USD', wacc: '10', entityName: 'Operadora de ejemplo', taxRate: '30' });
configuration.conversions = [{ nodeId: 'n2', metric: 'OUTPUT_VOLUME', rawUnit: 'SIMULATOR_UNIT', unit: 'm³', factor: 2, annualQuantity: null }];
const rawMetrics = [1, 2, 3, 4, 5].flatMap((period, i) => [
  { nodeId: 'n1', period, input: 0, output: 120000 - i * 8000, exported: 0, losses: 2000 + i * 100, operatingHours: 8200, events: 2 },
  { nodeId: 'n2', period, input: 100000 - i * 7000, output: 95000 - i * 7000, exported: 90000 - i * 7000, losses: 5000, operatingHours: 7900, events: 3 },
]);
const payback = { status: 'RECOVERED', period: 4, year: 2034, becomesNegativeAgain: false };
const latest = { id: 'e1', createdAt: '2026-10-01T15:30:00Z', snapshot: { schemaVersion: 2, configuration,
  physicalNodes: [{ id: 'n1', name: 'Pozo Norte' }, { id: 'n2', name: 'Terminal de exportación' }], rawMetrics,
  result: { npv: 24184.26, indicators: { irr: { status: 'CALCULATED', rate: 0.2 }, simplePayback: { ...payback, period: 3, year: 2033 }, discountedPayback: payback, origin: 'STORED', calculationVersion: 1 }, pendingBalances: [],
    periods: [-100000, 40000, 36000, 32000, 28000, 24000].map((cashFlow, period) => ({ period, year: 2030 + period, cashFlow, discountedCashFlow: cashFlow / 1.1 ** period, taxableIncome: period ? cashFlow + 10000 : 0, deductibleExpenses: period ? 10000 : 0, taxes: 0, nonCashExpenses: 0, resultBeforeTax: period ? cashFlow : 0, resultAfterTax: period ? cashFlow : 0, nonTaxableIncome: 0, nonTaxableExpenses: period ? 0 : 100000, nonCashAdjustments: 0, cashTimingAdjustment: 0 })) } } };
const historical = structuredClone(latest); historical.id = 'old'; historical.createdAt = '2026-09-25T15:30:00Z'; historical.snapshot.rawMetrics = [rawMetrics[0], { ...rawMetrics[2], output: null }]; historical.snapshot.physicalNodes[0].name = 'Pozo histórico';
const legacy = structuredClone(latest); legacy.id = 'legacy'; delete legacy.snapshot.rawMetrics; delete legacy.snapshot.physicalNodes;
const tenYear = structuredClone(latest); tenYear.id = 'ten-year'; tenYear.snapshot.configuration.years = 10;
tenYear.snapshot.result.periods.push(...Array.from({length:5}, (_,i)=>({...latest.snapshot.result.periods[5],period:i+6,year:2036+i})));
tenYear.snapshot.result.indicators.discountedPayback = {...tenYear.snapshot.result.indicators.simplePayback};
const unavailable = structuredClone(latest); unavailable.id = 'unavailable'; unavailable.snapshot.result.npv = -100000;
unavailable.snapshot.result.indicators.irr = {status:'NO_SIGN_CHANGE',rate:null};
unavailable.snapshot.result.indicators.simplePayback = {status:'NOT_RECOVERED_WITHIN_HORIZON',period:null,year:null};
unavailable.snapshot.result.indicators.discountedPayback = {status:'NOT_APPLICABLE',period:null,year:null};
const zeroNpv = structuredClone(latest); zeroNpv.id = 'zero'; zeroNpv.snapshot.result.npv = 0;
const missingNpv = structuredClone(latest); missingNpv.id = 'missing'; missingNpv.snapshot.result.npv = null;
latest.snapshot.result.entries = [{ id: 'sale', sourceRuleId: 'distribution:normalGas0', nodeId: 'n2',
  concept: 'Venta por distribución', recognitionDate: '2031-01-01', amount: 130 }];
const scenario = scenarioSummary('s1', 'v1', 'Escenario base', { defaultScenario: true });
const user = { id: 'viewer', mail: 'example@example.com', firstName: 'Analista', lastName: 'Demo', platformRole: 'USER' };
const { browser, APP } = await startBrowserApp();
const output = process.env.RESULTS_SCREENSHOTS || fileURLToPath(new URL('../node_modules/.cache/results-ui/', import.meta.url));
await mkdir(output, { recursive: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, locale: 'es-AR' });
  await context.addInitScript(user => { localStorage.setItem('accessToken', 'fixture'); localStorage.setItem('authUser', JSON.stringify(user)); }, user);
  const page = await context.newPage(); const errors = []; let mutations = 0;
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') { mutations++; return route.fulfill({ status: 500 }); }
    const ok = data => route.fulfill({ json: { success: true, data, message: 'OK' } });
  if (path.endsWith('/organizations/owned')) return ok([]);
    if (path.endsWith('/projects')) return ok([{ id: 'p1', name: 'Cadena de GNL · Demostración', organizationId: 'o1', organizationName: 'Demo', memberCount: 1 }]);
    if (path.endsWith('/members')) return ok([{ userId: user.id, active: true, permissions: ['VIEW_PROJECT'] }]);
    if (path.endsWith('/versions')) return ok([{ id: 'v1', name: 'Escenario base · Datos ilustrativos', nodes: [{ id: 'n1', name: 'Nombre actual diferente', type: 'WELL' }], lastModified: latest.createdAt }]);
    if (path.endsWith('/projects/p1/access')) return ok(projectAccess('p1', ['v1'], { canEdit: false }));
    if (path.endsWith('/versions/v1/scenarios')) return ok([scenario]);
    if (path.endsWith('/projects/p1/scenarios/s1')) return ok(scenario);
    if (path.endsWith('/scenarios/s1/simulations')) return ok([]);
    if (path.endsWith('/evaluations')) return ok([latest, historical, legacy]);
    if (path.endsWith('/evaluations/ten-year')) return ok(tenYear);
    if (path.endsWith('/evaluations/unavailable')) return ok(unavailable);
    if (path.endsWith('/evaluations/zero')) return ok(zeroNpv);
    if (path.endsWith('/evaluations/missing')) return ok(missingNpv);
    if (path.endsWith('/evaluations/old')) return ok(historical);
    if (path.endsWith('/evaluations/legacy')) return ok(legacy);
    return route.fulfill({ status: 404 });
  });
  const base = APP + '/projects/p1/versions/v1/scenarios/s1';
  // The version-level bookmark of earlier releases opens the default scenario's results.
  await page.goto(APP + '/projects/p1/versions/v1/economics/results');
  await page.waitForURL(base + '/results');
  await page.getByText('VAN Positivo', { exact: true }).waitFor();
  await page.getByText('USD 24.185', { exact: true }).waitFor();
  await page.getByText('20,00%', { exact: true }).waitFor();
  await page.getByText('3 períodos', { exact: true }).waitFor();
  await page.getByText('Año 2033', { exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Rentabilidad', exact: true }).waitFor();
  const salesSummary = page.locator('summary').filter({ hasText: /^Ingresos por volumen distribuido$/ });
  const sale = page.getByRole('cell', { name: 'Venta por distribución' });
  assert.ok(await sale.isHidden());
  await salesSummary.press('Enter');
  await sale.waitFor();
  assert.ok(await page.getByRole('button', { name: 'Ver desglose contable' }).isHidden());
  await page.getByText('Ver detalle anual', { exact: true }).click();
  await page.getByRole('button', {name:'Ver desglose contable'}).click();
  await page.getByRole('columnheader', {name:'Resultado antes de impuestos'}).waitFor();
  await page.getByRole('button', {name:'Ver resumen'}).click();
  await page.getByText('Ver detalle anual', { exact: true }).click();
  assert.ok(await sale.isVisible());
  await salesSummary.click();
  assert.ok(await sale.isHidden());
  const bars = page.locator('#panel-economic svg rect[tabindex="0"]');
  // A scroll closes what the pointer opened, so a pointer step first brings the bar on screen and lets the scroll end.
  const onScreen = async (bar) => {
    await bar.scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await page.getByRole('tab', {name:'Operativos', exact:true}).click();
  await page.getByRole('tab', {name:'Económicos', exact:true}).click();
  assert.equal(await bars.first().evaluate(el => el.getAnimations().length), 1);
  await bars.first().evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await bars.first().scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const barBounds = await bars.first().boundingBox();
  await page.mouse.move(barBounds.x + 5, barBounds.y + 20);
  const tooltipBefore = await page.getByRole('tooltip').boundingBox();
  await page.mouse.move(barBounds.x + 15, barBounds.y + 50);
  const tooltipAfter = await page.getByRole('tooltip').boundingBox();
  assert.ok(Math.abs(tooltipAfter.x - tooltipBefore.x - 10) < 2);
  assert.ok(Math.abs(tooltipAfter.y - tooltipBefore.y - 30) < 2);
  assert.match(await page.getByRole('tooltip').innerText(), /Año 2030.*-USD\s100\.000,00/);
  await bars.nth(1).hover();
  assert.match(await page.getByRole('tooltip').innerText(), /Año 2031.*USD\s40\.000,00/);
  await page.getByText('VAN Positivo', { exact: true }).hover();
  assert.equal(await page.getByRole('tooltip').count(), 0);
  await onScreen(bars.first());
  await bars.first().focus();
  await bars.first().press('Tab');
  assert.match(await page.getByRole('tooltip').innerText(), /Año 2031/);
  await bars.nth(1).evaluate(el => el.blur());
  assert.equal(await page.getByRole('tooltip').count(), 0);
  await page.screenshot({ path: output + '/02-economic-results.png', fullPage: true });
  await page.getByRole('tab', { name: 'Operativos', exact: true }).click();
  const operationalBars = page.locator('#panel-operational svg rect');
  assert.equal(await operationalBars.first().evaluate(el => el.getAnimations().length), 1);
  await page.getByLabel('Nodo de la evaluación').selectOption('n2');
  assert.equal(await operationalBars.first().evaluate(el => el.getAnimations().length), 1);
  await page.getByText('39.500 h', { exact: true }).waitFor();
  await page.getByText('810.000 m³', { exact: true }).waitFor();
  await operationalBars.first().evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  await operationalBars.first().scrollIntoViewIfNeeded();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const operationalBounds = await operationalBars.first().boundingBox();
  await page.mouse.move(operationalBounds.x + 5, operationalBounds.y + 30);
  assert.match(await page.getByRole('tooltip').innerText(), /2031.*Producción.*190.000 m³/);
  const operationalTipBefore = await page.getByRole('tooltip').boundingBox();
  await page.mouse.move(operationalBounds.x + 10, operationalBounds.y + 40);
  const operationalTipAfter = await page.getByRole('tooltip').boundingBox();
  assert.ok(Math.abs(operationalTipAfter.x - operationalTipBefore.x - 5) < 2);
  await page.getByRole('heading', {name:'Producción y exportación anual',exact:true}).hover();
  assert.equal(await page.getByRole('tooltip').count(), 0);
  await onScreen(operationalBars.nth(1));
  await operationalBars.nth(1).focus();
  assert.match(await page.getByRole('tooltip').innerText(), /2031.*Volumen exportado.*180.000 m³/);
  await operationalBars.nth(1).press('Escape');
  assert.equal(await page.getByRole('tooltip').count(), 0);
  await operationalBars.nth(1).evaluate(el => el.blur());
  assert.equal(await page.getByRole('option', { name: 'Nombre actual diferente' }).count(), 0);
  const operationalDetail = page.locator('#panel-operational details');
  assert.equal(await operationalDetail.getAttribute('open'), null);
  await page.getByText('Detalle anual del nodo', {exact:true}).click();
  await page.getByRole('rowheader', { name: '2031 / 1', exact: true }).waitFor();
  await page.getByText('Detalle anual del nodo', {exact:true}).press('Enter');
  assert.equal(await operationalDetail.getAttribute('open'), null);
  await page.getByText('Detalle anual del nodo', {exact:true}).press('Enter');
  await page.screenshot({ path: output + '/01-operational-results.png', fullPage: true });
  await page.getByRole('tab', { name: 'Operativos', exact: true }).press('ArrowRight');
  assert.equal(await page.getByRole('tab', { name: 'Económicos', exact: true }).getAttribute('aria-selected'), 'true');
  await page.getByRole('tab', { name: 'Económicos', exact: true }).press('Home');
  assert.equal(await page.getByLabel('Nodo de la evaluación').inputValue(), 'n2');
  await page.getByLabel('Nodo de la evaluación').selectOption('n1');
  await page.getByRole('cell', { name: '120.000', exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.documentElement.scrollWidth <= window.innerWidth);
  await page.screenshot({ path: output + '/03-operational-mobile.png', fullPage: true });
  await page.getByRole('tab', { name: 'Económicos', exact: true }).click();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.getByRole('link', { name: 'Historial', exact: true }).click();
  await page.getByRole('link', { name: 'Ver evaluación', exact: true }).nth(1).click();
  await page.getByRole('tab', { name: 'Operativos', exact: true }).click();
  await page.getByRole('option', { name: 'Pozo histórico' }).waitFor({ state: 'attached' });
  await page.getByText('Detalle anual del nodo', {exact:true}).click();
  await page.getByRole('cell', { name: 'No disponible', exact: true }).waitFor();
  await page.goto(base + '/results/legacy');
  await page.getByRole('tab', { name: 'Operativos', exact: true }).click();
  await page.getByRole('heading', { name: 'Sin datos operativos guardados' }).waitFor();
  await page.getByRole('tab', { name: 'Económicos', exact: true }).click();
  await page.getByText('VAN Positivo', { exact: true }).waitFor();
  await page.goto(base + '/results');
  await page.getByText('VAN Positivo', { exact: true }).waitFor();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('tab', { name: 'Operativos', exact: true }).click();
  assert.equal(await operationalBars.first().evaluate(el => el.getAnimations().length), 0);
  await page.getByRole('tab', { name: 'Económicos', exact: true }).click();
  assert.equal(await bars.first().evaluate(el => el.getAnimations().length), 0);
  await page.goto(base + '/results/ten-year');
  await page.getByRole('heading', {name:'Rentabilidad',exact:true}).waitFor();
  assert.equal(await bars.count(),11);
  await page.getByText('Simple y descontada', {exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await page.goto(base + '/results/unavailable');
  await page.getByText('-USD 100.000', {exact:true}).waitFor();
  const negativeBadge = page.getByText('VAN Negativo', { exact: true });
  await negativeBadge.waitFor();
  assert.match(await negativeBadge.getAttribute('class'), /bg-danger-600/);
  await page.getByText('Sin cambio de signo en los flujos', {exact:true}).waitFor();
  await page.getByText('No recuperado dentro del horizonte', {exact:true}).waitFor();
  assert.equal(await page.locator('svg circle.fill-brand-800').count(),0);
  await page.goto(base + '/results/zero');
  await page.getByText('VAN Nulo', { exact: true }).waitFor();
  await page.goto(base + '/results/missing');
  await page.getByText('VAN', { exact: true }).waitFor();
  // Keyboard, bar off screen: focusing it scrolls it into view, and that very scroll must not close its tooltip.
  await page.setViewportSize({ width: 1440, height: 500 });
  const nextFrames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const isFocused = bar => bar.evaluate(el => el === document.activeElement);
  /** Scrolls whatever holds the chart (the page's main area, not the window) by `dy` pixels. */
  const scrollPageBy = async (bar, dy) => {
    await bar.evaluate((el, dy) => {
      let node = el.parentElement;
      while (node && !(node.scrollHeight > node.clientHeight && /auto|scroll/.test(getComputedStyle(node).overflowY))) node = node.parentElement;
      (node ?? document.scrollingElement).scrollTop += dy;
    }, dy);
    await nextFrames();
  };
  const assertTipAtBar = async (bar, step) => {
    const [tip, box] = [await page.getByRole('tooltip').boundingBox(), await bar.boundingBox()];
    assert.ok(Math.abs(tip.x - Math.min(box.x + box.width + 14, 1440 - 296)) < 2, `${step}: x ${JSON.stringify([tip, box])}`);
    assert.ok(tip.y >= 7 && tip.y + tip.height <= 501, `${step}: outside the window ${JSON.stringify(tip)}`);
    if (box.y + 14 >= 8 && box.y + 14 <= 500 - 96) assert.ok(Math.abs(tip.y - box.y - 14) < 2, `${step}: y ${JSON.stringify([tip, box])}`);
  };
  for (const chart of [
    { name: 'operational', tab: 'Operativos', bars: operationalBars, first: /Producción \/ salida: /, second: /Volumen exportado: / },
    { name: 'cash flow', tab: null, bars, first: /Año 2030/, second: /Año 2031/ },
  ]) {
    await page.goto(base + '/results');
    await page.getByText('VAN Positivo', { exact: true }).waitFor();
    if (chart.tab) await page.getByRole('tab', { name: chart.tab, exact: true }).click();
    await page.waitForTimeout(400);
    const [first, second] = [chart.bars.first(), chart.bars.nth(1)];
    // Real Tab presses, so the browser itself does the scrolling and treats the focus as keyboard focus.
    let before;
    for (let i = 0; i < 80 && !(await isFocused(first)); i++) {
      before = (await first.boundingBox()).y;
      await page.keyboard.press('Tab');
    }
    assert.ok(await isFocused(first), chart.name + ': Tab never reached the first bar');
    assert.ok(before > 500, `${chart.name}: setup, the bar starts below the window (${before})`);
    await page.waitForTimeout(400);
    assert.ok((await first.boundingBox()).y < 500, chart.name + ': setup, focusing scrolled the bar into view');
    assert.equal(await page.getByRole('tooltip').count(), 1, chart.name + ': no tooltip for the bar focused off screen');
    assert.match(await page.getByRole('tooltip').innerText(), chart.first);
    await assertTipAtBar(first, chart.name + ' after the focus scroll');
    // It follows its bar on later scrolls, hides while the bar is out of the window and comes back with it.
    await scrollPageBy(first, 30);
    await assertTipAtBar(first, chart.name + ' after scrolling');
    await scrollPageBy(first, -2000);
    assert.ok((await first.boundingBox()).y > 500, chart.name + ': setup, the bar left the window');
    assert.equal(await page.getByRole('tooltip').count(), 0, chart.name + ': a tooltip floats without its bar');
    await first.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await nextFrames();
    await assertTipAtBar(first, chart.name + ' back on screen');
    // Tab moves it to the next bar; Escape closes it and a later scroll does not bring it back; so does leaving.
    await page.keyboard.press('Tab');
    await nextFrames();
    assert.match(await page.getByRole('tooltip').innerText(), chart.second);
    await page.keyboard.press('Escape');
    await scrollPageBy(second, 20);
    assert.equal(await page.getByRole('tooltip').count(), 0, chart.name + ': Escape');
    await page.keyboard.press('Shift+Tab');
    await nextFrames();
    assert.equal(await page.getByRole('tooltip').count(), 1, chart.name);
    await first.evaluate(el => el.blur());
    await scrollPageBy(first, -20);
    assert.equal(await page.getByRole('tooltip').count(), 0, chart.name + ': blur');
    // The mouse is as before: a scroll closes what it opened, also after a click that left the bar focused.
    await first.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await nextFrames();
    const box = await first.boundingBox();
    await page.mouse.click(box.x + box.width / 2, Math.min(box.y + box.height / 2, 480));
    assert.ok(await isFocused(first), chart.name + ': setup, the click focused the bar');
    assert.equal(await page.getByRole('tooltip').count(), 1, chart.name + ': click');
    await scrollPageBy(first, 20);
    assert.equal(await page.getByRole('tooltip').count(), 0, chart.name + ': a scroll after a click');
    await page.mouse.move(2, 2);
  }
  assert.equal(mutations, 0); assert.deepEqual(errors, []);
  console.log('PASS: result tabs and keyboard, chart tooltips with an off-screen bar, saved node names/year, node filtering, historical/missing metrics, legacy economics, viewer read-only, desktop/mobile; zero mutations. Screenshots: ' + output);
} finally { await browser.close(); }
