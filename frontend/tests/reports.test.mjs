import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const load = createLoader();
const reports = load(fileURLToPath(new URL('../src/utils/reports.ts', import.meta.url)));
const routes = load(fileURLToPath(new URL('../src/utils/workspaceRoutes.ts', import.meta.url)));
const source = (path) => readFile(new URL('../src/' + path, import.meta.url), 'utf8');
const nbsp = (text) => text.replace(/[  ]/g, ' ');
// Node's ICU may or may not put a (narrow) space before «%».
const pct = (text) => nbsp(text).replace(/\s*%/g, ' %');

const period = (period, cashFlow, extra = {}) => ({
  period, year: 2025 + period, taxableIncome: 100 * period, deductibleExpenses: -40 * period, nonCashExpenses: -10,
  resultBeforeTax: 60 * period - 10, taxes: -5, resultAfterTax: 55 * period - 15, nonTaxableIncome: 0, nonTaxableExpenses: 0,
  nonCashAdjustments: 10, cashTimingAdjustment: 0, cashFlow, discountedCashFlow: cashFlow / 2, ...extra,
});
const stats = (mean, extra = {}) => ({ count: 3, mean, min: mean - 10, max: mean + 10, p10: mean - 5, p50: mean, p90: mean + 5, ...extra });

// ---------------------------------------------------------------- routes

test('the module has three tabs, each a route, and an address that keeps the choice and the section', () => {
  assert.deepEqual(reports.REPORT_TABS.map(t => [t.id, t.label]),
    [['cash-flow', 'Flujo de fondos'], ['operations', 'Valores operativos'], ['comparisons', 'Comparaciones']]);
  assert.equal(reports.DEFAULT_REPORT_TAB, 'cash-flow');
  assert.ok(reports.isReportTab('operations'));
  assert.ok(!reports.isReportTab('detalle') && !reports.isReportTab(undefined));
  assert.equal(reports.reportsPath('p 1'), '/projects/p%201/reports/cash-flow');
  assert.equal(reports.reportsPath('p', 'operations', { escenario: 's', simulacion: null, vista: '' }), '/projects/p/reports/operations?escenario=s');
  assert.equal(reports.reportsPath('p', 'comparisons', { comparacion: 'c' }, 'flujos-por-nodo'), '/projects/p/reports/comparisons?comparacion=c#flujos-por-nodo');
  assert.deepEqual(reports.REPORT_QUERY, { scenario: 'escenario', simulation: 'simulacion', view: 'vista', comparison: 'comparacion' });
});

test('Reportes is a project module: its pattern, and switching project keeps the tab and drops what it showed', () => {
  for (const path of ['/projects/p/reports', '/projects/p/reports/', '/projects/p/reports/operations']) assert.ok(routes.REPORTS_PATTERN.test(path), path);
  assert.ok(!routes.REPORTS_PATTERN.test('/projects/p/reports/operations/x'));
  assert.equal(routes.projectDestination('q', 'reports/operations'), '/projects/q/reports/operations');
  assert.equal(routes.projectDestination('q', 'reports'), '/projects/q/reports');
  assert.equal(routes.projectDestination('q', 'reports/'), '/projects/q/reports');
});

test('a view is the mean by default, or a round within the simulation', () => {
  assert.equal(reports.parseView(null, 10), reports.MEAN_VIEW);
  assert.equal(reports.parseView('media', 10), reports.MEAN_VIEW);
  assert.equal(reports.parseView('3', 10), 3);
  for (const bad of ['0', '11', '-1', '2.5', 'x']) assert.equal(reports.parseView(bad, 10), reports.MEAN_VIEW, bad);
  assert.deepEqual(reports.viewOptions(2), [{ value: 'media', label: 'Media de 2 rondas' }, { value: '1', label: 'Ronda 1' }, { value: '2', label: 'Ronda 2' }]);
});

// ---------------------------------------------------------------- choosing a simulation

test('only scenarios with a simulation, of versions whose results the caller sees, grouped by version', () => {
  const sc = (scenarioId, versionId, latestEvaluationId = 'e-' + scenarioId) => ({ scenarioId, scenarioName: scenarioId.toUpperCase(), versionId, versionName: 'V' + versionId, latestEvaluationId });
  const catalog = [sc('a', '1'), sc('b', '2'), sc('c', '1'), sc('d', '1', null), sc('e', '3')];
  const groups = reports.reportableScenarios(catalog, version => version !== '3');
  assert.deepEqual(groups.map(g => [g.versionId, g.versionName, g.scenarios.map(s => s.scenarioId)]), [['1', 'V1', ['a', 'c']], ['2', 'V2', ['b']]]);
  assert.equal(reports.resolveScenario(groups, 'b').scenarioId, 'b');
  assert.equal(reports.resolveScenario(groups, 'e').scenarioId, 'a', 'a scenario the caller may not see falls back to the first');
  assert.equal(reports.resolveScenario(groups, null).scenarioId, 'a');
  assert.equal(reports.resolveScenario([], 'a'), null);
});

test('a simulation is probabilistic by its schema or its summary, and knows its rounds', () => {
  assert.ok(reports.isProbabilistic({ snapshot: { schemaVersion: 3 } }));
  assert.ok(reports.isProbabilistic({ snapshot: { schemaVersion: 2, summary: { rounds: 4 } } }));
  assert.ok(!reports.isProbabilistic({ snapshot: { schemaVersion: 2 } }));
  assert.equal(reports.roundCount({ snapshot: { schemaVersion: 3, summary: { rounds: 7 } } }), 7);
  assert.equal(reports.roundCount({ snapshot: { schemaVersion: 2 } }), 1);
});

// ---------------------------------------------------------------- the cash-flow statement

test('the cash-flow statement: a column per year (the first is the investment), a row per line, totals and running sums', () => {
  const statement = reports.cashFlowStatement([period(2, 300), period(0, -1000), period(1, 200)]);
  assert.deepEqual(statement.columns.map(c => c.label), ['2025 · Inversión', '2026', '2027']);
  assert.deepEqual(statement.rows.map(r => r.label), [...reports.CASH_FLOW_LINES.map(l => l.label), reports.CUMULATIVE_LABEL, reports.DISCOUNTED_CUMULATIVE_LABEL]);
  const row = (key) => statement.rows.find(r => r.key === key);
  assert.deepEqual(row('cashFlow').values, [-1000, 200, 300]);
  assert.equal(row('cashFlow').total, -500);
  assert.equal(row('cashFlow').emphasis, 'total');
  assert.equal(row('resultBeforeTax').emphasis, 'subtotal');
  assert.equal(row('taxes').total, -15);
  assert.deepEqual(row('cumulativeCashFlow').values, [-1000, -800, -500]);
  assert.equal(row('cumulativeCashFlow').total, null, 'a running sum has no total');
  assert.deepEqual(row('cumulativeDiscountedCashFlow').values, [-500, -400, -250]);
  assert.equal(reports.cashFlowStatement([]), null);
  assert.equal(reports.cashFlowStatement(null), null);
});

test('a missing year is never a zero: no total, and the running sum stops there', () => {
  const statement = reports.cashFlowStatement([period(0, -1000), period(1, null), period(2, 300, { taxes: Number.NaN })]);
  const row = (key) => statement.rows.find(r => r.key === key);
  assert.deepEqual(row('cashFlow').values, [-1000, null, 300]);
  assert.equal(row('cashFlow').total, null);
  assert.equal(row('taxes').values[2], null);
  assert.deepEqual(row('cumulativeCashFlow').values, [-1000, null, null]);
  assert.equal(reports.lineTotal([]), null);
  assert.deepEqual(reports.runningSum([1, 2, undefined, 4]), [1, 3, null, null]);
});

test('a probabilistic simulation as a whole: the statistics of each year, the mean summed and the percentiles not', () => {
  const summary = { cashFlows: [{ period: 1, year: 2026, values: stats(100) }, { period: 0, year: 2025, values: stats(-300) }] };
  const statement = reports.meanCashFlowStatement(summary);
  assert.deepEqual(statement.columns.map(c => c.label), ['2025 · Inversión', '2026']);
  assert.deepEqual(statement.rows.map(r => r.key), ['mean', 'p10', 'p50', 'p90', 'min', 'max', 'cumulativeMean']);
  const row = (key) => statement.rows.find(r => r.key === key);
  assert.deepEqual(row('mean').values, [-300, 100]);
  assert.equal(row('mean').total, -200, 'the mean of a sum is the sum of the means');
  assert.deepEqual(row('p10').values, [-305, 95]);
  assert.equal(row('p10').total, null, 'percentiles do not add up');
  assert.deepEqual(row('cumulativeMean').values, [-300, -200]);
  assert.equal(reports.meanCashFlowStatement({ cashFlows: [] }), null);
  assert.equal(reports.meanCashFlowStatement(null), null);
});

test('the indicators of a result and of the set of rounds, in Spanish and never zero when missing', () => {
  const result = { npv: 1500.5, indicators: { irr: { status: 'CALCULATED', rate: 0.125 },
    simplePayback: { status: 'RECOVERED', period: 3, year: 2028 }, discountedPayback: { status: 'NOT_RECOVERED_WITHIN_HORIZON', period: null, year: null } } };
  assert.deepEqual(reports.resultIndicators(result, 'USD').map(f => [f.label, pct(f.value)]), [
    ['VAN', 'USD 1.500,50'], ['TIR anual', '12,50 %'], ['Payback simple', 'Período 3 · Año 2028'], ['Payback descontado', 'No recuperado dentro del horizonte'],
  ]);
  assert.deepEqual(reports.resultIndicators(null, 'USD').map(f => f.value), ['No disponible', 'Datos insuficientes', 'Datos insuficientes', 'Datos insuficientes']);
  const payback = (p) => ({ recoveredProbability: p, denominator: 4, recoveryPeriods: stats(3), statuses: {}, becomesNegativeAgainCount: 0 });
  const summary = { rounds: 4, npv: stats(-2000, { count: 4 }), positiveNpvProbability: 0.25, irr: stats(0.1, { count: 2 }), irrStatuses: {},
    simplePayback: payback(0.5), discountedPayback: payback(null), cashFlows: [], operational: [] };
  const facts = reports.summaryIndicators(summary, 'USD');
  assert.deepEqual(facts.map(f => f.label), ['VAN medio', 'Rondas con VAN positivo', 'TIR mediana', 'Recupera la inversión (simple)', 'Recupera la inversión (descontado)']);
  assert.match(nbsp(facts[0].value), /^−USD 2\.000,00$/);
  assert.equal(facts[0].note, '4 de 4 rondas con VAN');
  assert.equal(facts[2].note, '2 de 4 rondas con TIR');
  assert.match(nbsp(facts[3].value), /^50,00 ?% de las rondas$/);
  assert.equal(facts[4].value, 'No disponible');
});

// ---------------------------------------------------------------- operating values

test('the operating values of the set of rounds are the means of each node, year and metric', () => {
  const op = (nodeId, period, metric, mean) => ({ nodeId, period, metric, values: stats(mean) });
  const rows = reports.meanRawMetrics({ operational: [op('b', 1, 'output', 5), op('a', 2, 'input', 7), op('a', 1, 'input', 3), op('a', 1, 'losses', 1),
    { nodeId: 'a', period: 1, metric: 'events', values: stats(null) }] });
  assert.deepEqual(rows.map(r => [r.nodeId, r.period, r.input, r.output, r.losses, r.events]),
    [['a', 1, 3, null, 1, null], ['a', 2, 7, null, null, null], ['b', 1, null, 5, null, null]]);
  assert.deepEqual(reports.meanRawMetrics(null), []);
});

test('node totals: the horizon of each node with the simulation’s own conversions, its loss share, and nothing when a year is missing', () => {
  const metric = (nodeId, period, input, losses, events = 1) => ({ nodeId, period, input, output: input - losses, exported: 0, losses, operatingHours: 8760, events });
  const evaluation = { id: 'e', createdAt: '', snapshot: { schemaVersion: 2,
    configuration: { years: 2, startYear: 2025, conversions: [{ nodeId: 'w', metric: 'INPUT_VOLUME', unit: 'm3', factor: 2 }, { nodeId: 'w', metric: 'OUTPUT_VOLUME', unit: 'm3', factor: 3 }] },
    physicalNodes: [{ id: 'w', name: 'Pozo' }, { id: 'p', name: 'Planta' }],
    rawMetrics: [metric('w', 1, 100, 10), metric('w', 2, 100, 10), metric('p', 1, 50, 5)], result: null } };
  const totals = reports.nodeTotals(evaluation);
  assert.deepEqual(totals.map(n => n.name), ['Planta', 'Pozo'], 'sorted by name');
  const well = totals.find(n => n.nodeId === 'w');
  assert.equal(well.totals.input, 400);
  assert.equal(well.units.input, 'm3');
  assert.equal(well.totals.operatingHours, 17520);
  assert.equal(well.units.losses, 'u. sim.', 'no common conversion: losses stay in simulator units');
  assert.equal(well.lossRate, null, 'input in m³ and losses in simulator units are not divided');
  const plant = totals.find(n => n.nodeId === 'p');
  assert.equal(plant.totals.input, null, 'one year of two: no total');
  const sameUnit = reports.nodeTotals({ ...evaluation, snapshot: { ...evaluation.snapshot, configuration: { years: 2, conversions: [] } } }).find(n => n.nodeId === 'w');
  assert.equal(sameUnit.lossRate, 0.1);
  assert.equal(reports.withRawMetrics(evaluation, null).snapshot.rawMetrics, null);
});

test('numbers in a report: separators, the minus sign, and words instead of a zero when missing', () => {
  assert.equal(reports.numberCell(1234.567), '1.234,57');
  assert.equal(reports.numberCell(-2), '−2');
  assert.equal(reports.numberCell(null), 'No disponible');
  assert.equal(reports.moneyCell(-1234.5), '−1.234,50');
  assert.equal(reports.moneyCell(undefined), '—');
  assert.equal(nbsp(reports.formatShare(0.0684)), '6,8 %');
  assert.equal(reports.formatShare(null), 'No hay dato');
});

// ---------------------------------------------------------------- a saved comparison

const sc = (id, extra = {}) => ({ evaluationId: id, versionName: 'V', scenarioName: id.toUpperCase(), scenarioId: 's-' + id, deleted: false, currency: 'USD', mode: 'PROBABILISTIC', rounds: 5, seed: '42', ...extra });
const value = (v, status = 'AVAILABLE', distribution = null, availableRounds = 5) => ({ value: v, status, availableRounds, totalRounds: 5, distribution });
const cell = (id, v, rank, gapToBest, extra = {}) => ({ evaluationId: id, value: value(v), rank, gapToBest, relativeGapToBest: null, standing: 'MIDDLE', ...extra });
const row = (metric, category, unit, preference, values, best) => ({ metric, label: metric, category, unit, preference, bestEvaluationIds: best, worstEvaluationIds: [], relevant: true, values });

test('every indicator, grouped by category in the backend’s order', () => {
  const result = { metrics: [row('LOSSES', 'PHYSICAL', 'SIMULATOR_UNIT', 'LOWER_IS_BETTER', [], []), row('NPV', 'FINANCIAL', 'CURRENCY', 'HIGHER_IS_BETTER', [], []),
    row('TAXES', 'CASH_FLOW', 'CURRENCY', 'NEUTRAL', [], []), row('IRR', 'FINANCIAL', 'FRACTION', 'HIGHER_IS_BETTER', [], [])] };
  assert.deepEqual(reports.indicatorGroups(result).map(g => [g.label, g.rows.map(r => r.metric)]),
    [['Rentabilidad', ['NPV', 'IRR']], ['Ingresos, impuestos y flujo de caja', ['TAXES']], ['Operación física', ['LOSSES']]]);
});

test('a scenario in one indicator: its value, its position and its distance to the best, pointing away from the best', () => {
  const npv = row('NPV', 'FINANCIAL', 'CURRENCY', 'HIGHER_IS_BETTER', [], ['a']);
  assert.deepEqual(reports.indicatorCell(npv, cell('a', 5_000_000, 1, 0), 'USD').gap, 'Mejor');
  const second = reports.indicatorCell(npv, cell('b', 3_000_000, 2, 2_000_000), 'USD');
  assert.equal(second.position, '2.º');
  assert.equal(nbsp(second.gap), '−USD 2 M');
  const irr = row('IRR', 'FINANCIAL', 'FRACTION', 'HIGHER_IS_BETTER', [], ['a']);
  assert.equal(reports.indicatorCell(irr, cell('b', 0.1, 2, 0.015)).gap, '−1,5 p.p.');
  const payback = row('SIMPLE_PAYBACK', 'FINANCIAL', 'YEARS', 'LOWER_IS_BETTER', [], ['a']);
  assert.equal(reports.indicatorCell(payback, cell('b', 6, 2, 2)).gap, '+2 años', 'a longer payback is above the best');
  const missing = reports.indicatorCell(payback, { ...cell('c', null, null, null), value: value(null, 'NOT_RECOVERED_WITHIN_HORIZON') });
  assert.deepEqual(missing, { value: 'No se recupera en el horizonte', position: null, gap: null, best: false });
});

test('flows per node: one group per node, one line per scenario, absent scenarios said so, and the relevant filter', () => {
  const flows = { input: 100, output: 90, exported: 50, losses: 10, operatingHours: 8000, events: 3, capacity: 200, capacityUse: 0.5 };
  const result = { scenarios: [sc('a'), sc('b')], nodes: [
    { nodeKey: 'n1', name: 'Planta', nodeType: 'TREATMENT_PLANT', relevant: true, values: [{ evaluationId: 'a', present: true, flows }, { evaluationId: 'b', present: false, flows: null }] },
    { nodeKey: 'n2', name: 'Pozo', nodeType: 'WELL', relevant: false, values: [{ evaluationId: 'a', present: true, flows: { ...flows, input: 0 } }, { evaluationId: 'b', present: true, flows: null }] },
  ] };
  const groups = reports.nodeFlowGroups(result);
  assert.deepEqual(groups.map(g => [g.name, g.type]), [['Planta', 'Planta de tratamiento'], ['Pozo', 'Pozo']]);
  assert.deepEqual(reports.NODE_FLOW_COLUMNS.map(c => c.label), ['Entrada', 'Salida', 'Exportado', 'Pérdidas', '% de pérdida', 'Horas', 'Paradas', 'Uso de capacidad']);
  const [present, absent] = groups[0].lines;
  assert.deepEqual([present.name, absent.name, absent.present, absent.cells], ['A', 'B', false, []]);
  assert.deepEqual(present.cells.map(pct), ['100 u.', '90 u.', '50 u.', '10 u.', '10,0 %', '8.000 h', '3', '50,00 %']);
  assert.equal(groups[1].lines[0].cells[4], 'No hay dato', 'nothing came in: no loss share');
  assert.equal(groups[1].lines[0].cells[7], 'No aplica', 'a well has no throughput limit');
  assert.ok(groups[1].lines[1].cells.slice(0, 4).every(text => text === 'No disponible'));
  assert.deepEqual(reports.nodeFlowGroups(result, true).map(g => g.nodeKey), ['n1']);
});

test('rounds and seeds: the percentiles of each indicator a simulation measured round by round, and each round with its seed', () => {
  const dist = { count: 5, mean: 10, min: 1, max: 20, p10: 2, p50: 9, p90: 18 };
  const result = { metrics: [
    row('NPV', 'FINANCIAL', 'CURRENCY', 'HIGHER_IS_BETTER', [{ ...cell('a', 10, 1, 0), value: value(10, 'AVAILABLE', dist, 4) }], ['a']),
    row('IRR', 'FINANCIAL', 'FRACTION', 'HIGHER_IS_BETTER', [cell('a', 0.1, 1, 0)], ['a']),
  ] };
  const rows = reports.percentileRows(result, sc('a'));
  assert.equal(rows.length, 1, 'only indicators with a distribution');
  assert.deepEqual([rows[0].label, nbsp(rows[0].p10), nbsp(rows[0].p90), rows[0].rounds], ['NPV', 'USD 2,00', 'USD 18,00', '4 de 5 rondas']);
  const lines = reports.roundLines([
    { round: 2, seed: '-9223372036854775808', npv: -5, indicators: { irr: { status: 'NO_SIGN_CHANGE', rate: null }, simplePayback: { status: 'NOT_APPLICABLE' }, discountedPayback: { status: 'INSUFFICIENT_DATA' } } },
    { round: 1, seed: '7', npv: 12, indicators: { irr: { status: 'CALCULATED', rate: 0.2 }, simplePayback: { status: 'RECOVERED', period: 2, year: 2027 }, discountedPayback: { status: 'RECOVERED', period: 3, year: 2028 } } },
  ], 'USD');
  assert.deepEqual(lines.map(l => [l.round, l.seed]), [[1, '7'], [2, '-9223372036854775808']], 'sorted, and the 64-bit seed kept as text');
  assert.equal(nbsp(lines[1].npv), '−USD 5,00');
  assert.equal(lines[1].irr, 'Sin cambio de signo en los flujos');
  assert.equal(lines[0].simplePayback, 'Período 2 · Año 2027');
});

test('year by year: a row per year of any scenario, a column per scenario, and a gap where a scenario has no such year', () => {
  const result = { scenarios: [sc('a'), sc('b')], annual: [
    { evaluationId: 'b', points: [{ year: 2026, cashFlow: 5 }, { year: 2027, cashFlow: Number.NaN }] },
    { evaluationId: 'a', points: [{ year: 2025, cashFlow: -10 }, { year: 2026, cashFlow: 3 }] },
  ] };
  const table = reports.annualTable(result, 'cashFlow');
  assert.deepEqual(table.years, [2025, 2026, 2027]);
  assert.deepEqual(table.rows.map(r => r.values), [[-10, null], [3, 5], [null, null]]);
});

test('the sections of a comparison report are the four cards of the mockup, with their anchors', () => {
  assert.deepEqual(reports.COMPARISON_REPORT_SECTIONS.map(s => [s.id, s.title]), [
    ['todos-los-indicadores', 'Todos los indicadores'], ['flujos-por-nodo', 'Flujos por nodo'], ['rondas-y-semillas', 'Rondas y semillas'], ['anio-por-anio', 'Año por año'],
  ]);
  assert.ok(reports.COMPARISON_REPORT_SECTIONS.every(s => s.text.endsWith('.')));
});

// ---------------------------------------------------------------- CSV

const rowsOf = (text) => text.replace(/^﻿/, '').trim().split('\r\n');

test('every report downloads as CSV with raw numbers, the same rows as on screen and a header that says what it is', () => {
  const meta = { scenario: 'Base', version: 'V1', simulation: 'Simulación del 01/12', view: 'Ronda 2', currency: 'USD' };
  const statement = reports.cashFlowStatement([period(0, -1000), period(1, 200)]);
  const lines = rowsOf(reports.statementCsv(statement, meta));
  assert.equal(lines[0], '"Versión","V1"');
  assert.equal(lines[4], '"Moneda","USD"');
  assert.equal(lines[6], '"Concepto","2025 · Inversión","2026","Total"');
  assert.ok(lines.includes('"Flujo de caja","-1000","200","-800"'));
  assert.ok(lines.includes('"Flujo de caja acumulado","-1000","-800",'), 'a running sum has an empty total');

  const result = { scenarios: [sc('a'), sc('b')], metrics: [row('NPV', 'FINANCIAL', 'CURRENCY', 'HIGHER_IS_BETTER', [cell('a', 5, 1, 0), cell('b', 3, 2, 2)], ['a'])],
    nodes: [{ nodeKey: 'n', name: 'Planta', nodeType: 'TREATMENT_PLANT', relevant: true, values: [{ evaluationId: 'a', present: true, flows: { input: 100, output: 90, exported: 0, losses: 10, operatingHours: 1, events: 0, capacity: 200, capacityUse: 0.5 } }, { evaluationId: 'b', present: false, flows: null }] }],
    annual: [{ evaluationId: 'a', points: [{ year: 2025, cashFlow: 1, cumulativeCashFlow: 1, producedVolume: 2, exportedVolume: 3 }] }] };
  const indicators = rowsOf(reports.indicatorsCsv(result));
  assert.equal(indicators[0], '"Categoría","Indicador","Escenario","Versión","Valor","Estado","Posición","Distancia al mejor","Rondas con dato","Rondas"');
  assert.equal(indicators[2], '"Rentabilidad","NPV","B","V","3","AVAILABLE","2","2","5","5"');
  const nodes = rowsOf(reports.nodeFlowsCsv(result));
  assert.equal(nodes[1], '"Planta","Planta de tratamiento","A","Sí","100","90","0","10","10","1","0","200","50"');
  assert.equal(nodes[2], '"Planta","Planta de tratamiento","B","No",,,,,,,,,');
  const annual = rowsOf(reports.annualCsv(result));
  assert.equal(annual[0], '"Serie","Año","A","B"');
  assert.equal(annual.length, 5, 'one line per series and year');
  const rounds = rowsOf(reports.roundsCsv('Base', [{ round: 1, seed: '-5', npv: 1, indicators: { irr: { status: 'CALCULATED', rate: 0.1 }, simplePayback: { period: 2 }, discountedPayback: { period: null } } }]));
  assert.equal(rounds[1], '"Base","1","\'-5","1","10","CALCULATED","2",', 'a seed that starts with a minus is kept as text in a spreadsheet');
  assert.equal(reports.fileSlug('Flujo de fondos', 'Escenario «Ñandú» 2', null), 'flujo-de-fondos-escenario-nandu-2');
  assert.equal(reports.fileSlug(''), 'reporte');
});

// ---------------------------------------------------------------- the screens

test('the Reportes route, its tabs and the sidebar entry', async () => {
  const app = await source('App.tsx');
  assert.match(app, /<Route path="\/projects\/:projectId\/reports\/:tab\?" element=\{<ReportsPage \/>\} \/>/);
  const page = await source('pages/ReportsPage.tsx');
  assert.match(page, /if \(!isReportTab\(tab\)\) return <Navigate replace to=\{reportsPath\(projectId, DEFAULT_REPORT_TAB\) \+ location\.search \+ location\.hash\} \/>/);
  assert.match(page, /<RouteTabs label="Reportes"/);
  assert.match(page, /to: reportsPath\(projectId, t\.id\) \+ location\.search/, 'the tabs share the chosen simulation');
  assert.match(page, /<Reports key=\{projectId\}/, 'nothing of one project leaks into another');
  const nav = await source('components/layout/navItems.tsx');
  assert.match(nav, /\{ pattern: REPORTS_PATTERN, title: 'Reportes' \}/);
  assert.match(nav, /scenario-configurations\|simulations\|comparisons\|reports\)/, 'the top bar names the project');
  const tree = await source('hooks/useNavigationTree.ts');
  assert.match(tree, /scenarioReports: 'reports'/);
});

test('the simulation reports read only what the caller may see and keep the choice in the address', async () => {
  const picker = await source('components/reports/SimulationReports.tsx');
  assert.match(picker, /reportableScenarios\(catalog\.scenarios, versionId => versionEconomics\(access, versionId\)\.canViewResults\)/);
  assert.match(picker, /setSearch\(current => \{/);
  assert.match(picker, /\{ replace: true \}/);
  assert.match(picker, /scenariosApi\.round\(projectId, scenarioId, evaluationId, Number\(round\)\)/, 'a round is read only when chosen');
  assert.match(picker, /withRawMetrics\(evaluation, meanRawMetrics\(evaluation\.snapshot\.summary\)\)/);
  assert.doesNotMatch(picker, /localStorage|sessionStorage/);
  const cash = await source('components/reports/CashFlowReport.tsx');
  assert.match(cash, /elegí una ronda en «Vista»/, 'the mean says where the full statement is');
  const statement = await source('components/reports/StatementTable.tsx');
  assert.match(statement, /overflow-x-auto" role="region" aria-labelledby=\{labelledBy\} tabIndex=\{0\}/, 'the years scroll inside the table, reachable by keyboard');
  assert.match(statement, /sticky left-0/);
});

test('the comparison report: a saved comparison by its id, an unsaved one from the navigation state, its four sections', async () => {
  const report = await source('components/reports/ComparisonReport.tsx');
  assert.match(report, /requested === PREVIEW_ID \? \(location\.state as \{ result\?: ComparisonResult \} \| null\)\?\.result \?\? null : null/);
  assert.match(report, /La comparación sin guardar ya no está disponible/);
  assert.match(report, /scrollIntoView\(\{ block: 'start' \}\)/, 'a card of «Reportes detallados» lands on its section');
  for (const section of ['<AllIndicators', '<NodeFlows', '<RoundsAndSeeds', '<YearByYear']) assert.match(report, new RegExp(section));
  const sections = await source('components/reports/ComparisonSections.tsx');
  assert.match(sections, /scenariosApi\.rounds\(projectId, scenario\.scenarioId, scenario\.evaluationId\)/, 'the rounds are read on demand');
  assert.match(sections, /const canReadRounds = probabilistic && !!scenario\.scenarioId && !scenario\.deleted;/);
  assert.match(sections, /scroll-mt-24/, 'a section is not hidden under the top bar');
});
