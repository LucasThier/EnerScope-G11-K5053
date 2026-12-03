import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const load = createLoader();
const {
  formatMetric, cellText, roundsNote, rankLabel, byRank, scenarioNames,
  lineSegments, chartScale, toRequest, nodeTypeLabel, compactMetric, headline, seriesColor,
  scenarioStatusView, selectionCheck, selectionToQuery, selectionFromQuery, MAX_SCENARIOS,
  deletedCount, chainNodeCounts, scenarioLabel, DELETED_NOTE, COMPARISON_NAME_MAX, defaultComparisonName, groupByVersion, inScreenOrder, filterScenarios, resolveSelection, selectionNotice,
} = load(fileURLToPath(new URL('../src/utils/comparison.ts', import.meta.url)));

const value = (v, status = 'AVAILABLE', availableRounds = 1, totalRounds = 1) => ({ value: v, status, availableRounds, totalRounds, distribution: null });
const nbsp = text => text.replace(/ /g, ' ');

test('values are formatted by unit and missing values are never shown as zero', () => {
  assert.match(nbsp(formatMetric('FRACTION', 0.1234)), /^12,34 ?%$/);
  assert.equal(formatMetric('YEARS', 1), '1 año');
  assert.equal(formatMetric('YEARS', 3), '3 años');
  assert.equal(formatMetric('HOURS', 8760), '8.760 h');
  assert.match(nbsp(formatMetric('CURRENCY', 1500.5, 'USD')), /USD 1\.500,50/);
  assert.equal(formatMetric('CURRENCY', 1500.5, null), '1.500,50');
  assert.equal(formatMetric('CURRENCY', null, 'USD'), 'No disponible');
  assert.equal(formatMetric('SIMULATOR_UNIT', Number.NaN), 'No disponible');
  // Every negative on the screen uses the minus sign (U+2212), never the hyphen Intl writes.
  assert.match(nbsp(formatMetric('CURRENCY', -1234.5, 'USD')), /^−USD 1\.234,50$/);
  assert.match(nbsp(formatMetric('FRACTION', -0.05)), /^−5,00 ?%$/);
  assert.equal(formatMetric('YEARS', -1.5), '−1,5 años');
  assert.ok(['CURRENCY', 'FRACTION', 'YEARS', 'HOURS', 'COUNT', 'SIMULATOR_UNIT'].every(unit => !formatMetric(unit, -3, 'USD').includes('-')));
  assert.equal(cellText({ unit: 'YEARS' }, { value: value(null, 'NOT_RECOVERED_WITHIN_HORIZON') }), 'No se recupera en el horizonte');
  assert.equal(cellText({ unit: 'FRACTION' }, { value: value(null, 'NO_INVESTMENT') }), 'Sin inversión');
  assert.equal(cellText({ unit: 'FRACTION' }, { value: value(null, 'SOMETHING_NEW') }), 'No disponible');
});

test('probabilistic means say how many rounds they cover', () => {
  assert.equal(roundsNote({ value: value(5) }), null);
  assert.equal(roundsNote({ value: value(5, 'AVAILABLE', 10, 10) }), 'Media de 10 rondas');
  assert.equal(roundsNote({ value: value(5, 'AVAILABLE', 7, 10) }), 'Media de 7 de 10 rondas');
  assert.equal(roundsNote({ value: value(null, 'NO_SIGN_CHANGE', 0, 10) }), null);
});

test('ranks read as ordinals and cells sort best first, unranked last', () => {
  assert.equal(rankLabel(1), '1.º');
  assert.equal(rankLabel(null), null);
  const cells = [{ id: 'a', rank: 3 }, { id: 'b', rank: null }, { id: 'c', rank: 1 }, { id: 'd', rank: 1 }];
  assert.deepEqual(byRank(cells).map(c => c.id), ['c', 'd', 'a', 'b']);
});

test('two evaluations of the same version get distinguishable names', () => {
  const names = scenarioNames({ scenarios: [
    { evaluationId: 'a', versionName: 'Base', projectId: 'p' }, { evaluationId: 'b', versionName: 'Base', projectId: 'p' },
    { evaluationId: 'c', versionName: 'GNL', projectId: 'p' },
  ] });
  assert.deepEqual(names, { a: 'Base #1', b: 'Base #2', c: 'GNL' });
});

test('scenarios are named by their scenario name, and by version · scenario when the names repeat', () => {
  // Default scenarios of different versions share a name: the version tells them apart.
  assert.deepEqual(scenarioNames({ scenarios: [
    { evaluationId: 'a', versionName: 'Neuquina', scenarioName: 'Escenario base', deleted: false },
    { evaluationId: 'b', versionName: 'Austral', scenarioName: 'Escenario base', deleted: false },
  ] }), { a: 'Neuquina · Escenario base', b: 'Austral · Escenario base' });
  // Distinct names read as just the scenario, also when both rest on the same version.
  assert.deepEqual(scenarioNames({ scenarios: [
    { evaluationId: 'a', versionName: 'Neuquina', scenarioName: 'Conservador', deleted: false },
    { evaluationId: 'b', versionName: 'Neuquina', scenarioName: 'Ambicioso', deleted: false },
  ] }), { a: 'Conservador', b: 'Ambicioso' });
});

test('a deleted scenario of a saved comparison is marked and counted, and the label shows version and scenario', () => {
  const result = { scenarios: [
    { evaluationId: 'a', versionName: 'Neuquina', scenarioName: 'Conservador', deleted: false },
    { evaluationId: 'b', versionName: 'Neuquina', scenarioName: 'Ambicioso', deleted: true },
  ] };
  assert.deepEqual(scenarioNames(result), { a: 'Conservador', b: 'Ambicioso (eliminado)' });
  assert.equal(deletedCount(result), 1);
  assert.equal(scenarioLabel({ versionName: 'Neuquina', scenarioName: 'Conservador' }), 'Neuquina · Conservador');
  assert.equal(scenarioLabel({ versionName: 'Neuquina', scenarioName: null }), 'Neuquina', 'a result saved before scenarios existed');
  assert.match(DELETED_NOTE, /datos que tenía guardados/);
});

test('chart lines break at missing years instead of drawing zero', () => {
  const points = [
    { year: 2030, cashFlow: -100 }, { year: 2031, cashFlow: null }, { year: 2032, cashFlow: 50 },
    { year: 2033, cashFlow: 60 }, { year: 2035, cashFlow: 80 },
  ];
  assert.deepEqual(lineSegments(points, 'cashFlow').map(s => s.map(p => p.year)), [[2030], [2032, 2033], [2035]]);
  assert.deepEqual(lineSegments([{ year: 2030, cashFlow: null }], 'cashFlow'), []);
});

test('chart scale includes zero and every series, and is null without data', () => {
  const scale = chartScale([[{ year: 2030, cumulativeCashFlow: -1000 }], [{ year: 2032, cumulativeCashFlow: 450 }]], 'cumulativeCashFlow');
  assert.equal(scale.minYear, 2030);
  assert.equal(scale.maxYear, 2032);
  assert.ok(scale.min <= -1000 && scale.max >= 450);
  assert.ok(scale.ticks.includes(0));
  assert.equal(chartScale([[{ year: 2030, cumulativeCashFlow: null }]], 'cumulativeCashFlow'), null);
  const flat = chartScale([[{ year: 2030, producedVolume: 0 }]], 'producedVolume');
  assert.ok(flat.max > flat.min);
});



test('node types are shown in Spanish and unknown ones as they come', () => {
  assert.equal(nodeTypeLabel('WELL'), 'Pozo');
  assert.equal(nodeTypeLabel('LNG_CAMER'), 'Buque metanero');
  assert.equal(nodeTypeLabel('NEW_TYPE'), 'NEW_TYPE');
  assert.equal(nodeTypeLabel(null), null);
});

const cell = (evaluationId, value, standing = 'MIDDLE', status = 'AVAILABLE') =>
  ({ evaluationId, value: { value, status, availableRounds: 1, totalRounds: 1, distribution: null }, standing });

test('the headline is the highest comparable NPV and its margin over the second one', () => {
  const result = { metrics: [{ metric: 'NPV', values: [
    cell('austral', 300.8), cell('expansion', 815, 'BEST'), cell('conservative', -418, 'WORST'), cell('foreign', 9000, 'NOT_COMPARABLE')] }] };
  const best = headline(result);
  assert.equal(best.evaluationId, 'expansion');
  assert.equal(best.runnerUpId, 'austral');
  assert.ok(Math.abs(best.margin - 514.2) < 1e-9);
  assert.ok(Math.abs(best.relative - 514.2 / 300.8) < 1e-9);
  assert.equal(best.tied, false);
  assert.equal(best.allNegative, false);
});

test('the headline says when two scenarios tie, when every NPV is negative, and when there is none', () => {
  const tie = headline({ metrics: [{ metric: 'NPV', values: [cell('a', 500, 'BEST'), cell('b', 500, 'BEST')] }] });
  assert.equal(tie.tied, true);
  const losing = headline({ metrics: [{ metric: 'NPV', values: [cell('a', -50), cell('b', -10)] }] });
  assert.equal(losing.evaluationId, 'b');
  assert.equal(losing.allNegative, true);
  const alone = headline({ metrics: [{ metric: 'NPV', values: [cell('a', 10), cell('b', null, 'UNRANKED', 'NOT_AVAILABLE')] }] });
  assert.equal(alone.runnerUpId, null);
  assert.equal(alone.margin, null);
  assert.equal(headline({ metrics: [{ metric: 'NPV', values: [cell('a', null, 'UNRANKED', 'NOT_AVAILABLE')] }] }), null);
});

test('headline numbers are compact but rates and years keep their full form', () => {
  assert.match(nbsp(compactMetric('CURRENCY', 1250000, 'USD')), /^USD 1,3\s?M/);
  assert.equal(compactMetric('CURRENCY', 1233.03, 'USD'), 'USD 1.233');
  // Negatives start with the minus sign (U+2212), before the currency: as formatMetric and signedDifference.
  assert.equal(compactMetric('CURRENCY', -418.03, 'USD'), '−USD 418');
  assert.match(nbsp(compactMetric('CURRENCY', -500_000_000, 'USD')), /^−USD 500 M$/);
  assert.match(nbsp(compactMetric('SIMULATOR_UNIT', -12_300_000)), /^−12,3 M u\.$/);
  assert.equal(compactMetric('CURRENCY', 42.5, 'USD'), 'USD 42,5');
  assert.equal(compactMetric('YEARS', 3), '3 años');
  assert.match(nbsp(compactMetric('FRACTION', 0.2356)), /^23,56 ?%$/);
  assert.equal(compactMetric('CURRENCY', null, 'USD'), 'No disponible');
});

test('scenario colours follow the slot and never cycle past the palette', () => {
  assert.equal(seriesColor(0).bg, 'bg-series-1');
  assert.equal(seriesColor(7).stroke, 'stroke-series-8');
  assert.equal(seriesColor(12).bg, 'bg-series-8');
  assert.equal(MAX_SCENARIOS, 8);
});

const scenario = (versionId, status, extra = {}) => ({ projectId: 'p', projectName: 'P', versionId, versionName: versionId, status,
  latestEvaluationId: null, latestEvaluatedAt: null, mode: null, rounds: null, ready: true, readinessErrors: [], canSimulate: true, job: null, ...extra });

test('comparing needs two to eight scenarios, all simulated and up to date', () => {
  assert.equal(selectionCheck([scenario('a', 'UP_TO_DATE'), scenario('b', 'UP_TO_DATE')]).canCompare, true);
  assert.match(selectionCheck([scenario('a', 'UP_TO_DATE')]).reason, /al menos 2/);
  const pending = selectionCheck([scenario('a', 'UP_TO_DATE'), scenario('b', 'OUTDATED'), scenario('c', 'NEVER_SIMULATED', { ready: false }),
    scenario('d', 'NEVER_SIMULATED', { canSimulate: false })]);
  assert.equal(pending.canCompare, false);
  assert.match(pending.reason, /3 escenarios necesitan simularse/);
  assert.deepEqual(pending.toSimulate.map(s => s.versionId), ['b']);
  assert.deepEqual(pending.blocked.map(s => s.versionId), ['c', 'd']);
  assert.match(selectionCheck([scenario('a', 'UP_TO_DATE'), scenario('b', 'SIMULATING')]).reason, /simulación en curso/);
});

test('scenario status reads in plain words, with progress and failed runs', () => {
  assert.equal(scenarioStatusView(scenario('a', 'UP_TO_DATE', { latestEvaluatedAt: '2026-11-12T10:00:00Z', mode: 'PROBABILISTIC', rounds: 10 })).label, 'Simulación al día');
  assert.match(scenarioStatusView(scenario('a', 'UP_TO_DATE', { latestEvaluatedAt: '2026-11-12T10:00:00Z', mode: 'PROBABILISTIC', rounds: 10 })).detail, /10 rondas/);
  assert.equal(scenarioStatusView(scenario('a', 'OUTDATED')).tone, 'bad');
  assert.equal(scenarioStatusView(scenario('a', 'NEVER_SIMULATED')).label, 'Sin simular');
  assert.equal(scenarioStatusView(scenario('a', 'SIMULATING', { job: { id: 'j', status: 'RUNNING', completedRounds: 4, rounds: 10, errorMessage: null } })).detail, '4 de 10 rondas');
  assert.match(scenarioStatusView(scenario('a', 'NEVER_SIMULATED', { job: { id: 'j', status: 'FAILED', completedRounds: 0, rounds: 10, errorMessage: 'x' } })).detail, /falló/);
});

const pick = (scenarioId, versionId, extra = {}) => scenario(versionId, 'UP_TO_DATE', { scenarioId, scenarioName: scenarioId.toUpperCase(), defaultScenario: false, ...extra });

test('the selection round-trips through the URL and the request keeps its order', () => {
  const refs = [{ projectId: 'p1', scenarioId: 'a' }, { projectId: 'p2', scenarioId: 'b' }];
  assert.deepEqual(selectionFromQuery(selectionToQuery(refs)), refs);
  assert.deepEqual(selectionFromQuery('p1:a,p1:a,broken,:x,p2:b'), refs);
  assert.deepEqual(selectionFromQuery(null), []);
  // A comparison never crosses projects: scenarios of any other project are dropped.
  assert.deepEqual(selectionFromQuery('p1:a,p2:b,p1:c', 'p1'), [{ projectId: 'p1', scenarioId: 'a' }, { projectId: 'p1', scenarioId: 'c' }]);
  assert.deepEqual(toRequest(['b', 'a']), { items: [{ scenarioId: 'b' }, { scenarioId: 'a' }] });
});

test('the picker groups scenarios by version in the server order and searches scenario and version names', () => {
  const catalog = [pick('s1', 'v1', { versionName: 'Neuquina', scenarioName: 'Base' }), pick('s2', 'v1', { versionName: 'Neuquina', scenarioName: 'Conservador' }),
    pick('s3', 'v2', { versionName: 'Austral', scenarioName: 'Base' })];
  const groups = groupByVersion(catalog);
  assert.deepEqual(groups.map(g => [g.versionName, g.scenarios.map(s => s.scenarioName)]), [['Neuquina', ['Base', 'Conservador']], ['Austral', ['Base']]]);
  assert.deepEqual(filterScenarios(catalog, 'conserv').map(s => s.scenarioId), ['s2']);
  assert.deepEqual(filterScenarios(catalog, 'austral').map(s => s.scenarioId), ['s3'], 'a version name finds its scenarios');
  assert.equal(filterScenarios(catalog, '  ').length, 3);
  assert.equal(filterScenarios(catalog, 'nada').length, 0);
});

test('a selection that arrives in the URL keeps scenario ids, turns old version ids into the default scenario and drops the rest', () => {
  const catalog = [pick('s1', 'v1', { defaultScenario: true }), pick('s2', 'v1'), pick('s3', 'v2', { defaultScenario: true })];
  const resolved = resolveSelection([
    { projectId: 'p', scenarioId: 's2' },        // a scenario: kept
    { projectId: 'p', scenarioId: 'v1' },        // an old-format version id: its default scenario (s1)
    { projectId: 'p', scenarioId: 'v2' },        // another version: s3
    { projectId: 'p', scenarioId: 'gone' },      // matches nothing: dropped
    { projectId: 'p', scenarioId: 's1' },        // already chosen through v1: not twice
  ], catalog);
  assert.deepEqual(resolved.refs.map(r => r.scenarioId), ['s2', 's1', 's3']);
  assert.equal(resolved.migrated, 2);
  assert.equal(resolved.discarded, 1);
  assert.match(selectionNotice(resolved), /2 enlaces apuntaban a una versión/);
  assert.match(selectionNotice(resolved), /1 escenario ya no existe/);
  assert.equal(selectionNotice({ migrated: 0, discarded: 0 }), null);
  // A version with no default marked still resolves (to its first scenario).
  assert.deepEqual(resolveSelection([{ projectId: 'p', scenarioId: 'v9' }], [pick('x1', 'v9')]).refs.map(r => r.scenarioId), ['x1']);
  assert.deepEqual(resolveSelection([], catalog), { refs: [], migrated: 0, discarded: 0 });
});

test('each scenario chain is told apart by how many nodes it has in the node table', () => {
  const cell = (evaluationId, present) => ({ evaluationId, present, flows: null });
  const result = {
    scenarios: [{ evaluationId: 'a' }, { evaluationId: 'b' }, { evaluationId: 'c' }],
    nodes: [
      { values: [cell('a', true), cell('b', true), cell('c', false)] },
      { values: [cell('a', true), cell('b', false), cell('c', false)] },
      { values: [cell('a', false), cell('b', true), cell('c', false)] },
    ],
  };
  assert.deepEqual(chainNodeCounts(result), { a: 2, b: 2, c: 0 });
  assert.deepEqual(chainNodeCounts({ scenarios: [{ evaluationId: 'a' }], nodes: [] }), { a: 0 });
});

test('the comparison name is trimmed, left out when blank and defaults to the scenario names joined by vs', () => {
  assert.equal(COMPARISON_NAME_MAX, 120);
  assert.deepEqual(toRequest(['a', 'b'], {}, '  Mi comparación  '), { name: 'Mi comparación', items: [{ scenarioId: 'a' }, { scenarioId: 'b' }] });
  assert.deepEqual(toRequest(['a'], {}, '   '), { items: [{ scenarioId: 'a' }] });
  assert.deepEqual(toRequest(['a']), { items: [{ scenarioId: 'a' }] });
  assert.equal(defaultComparisonName([{ scenarioName: 'Base', versionName: 'V1' }, { scenarioName: null, versionName: 'V2' }]), 'V1 · Base vs V2');
  assert.equal(defaultComparisonName([{ scenarioName: 'Escenario base', versionName: 'Version_A' }, { scenarioName: 'Escenario base', versionName: 'Version_B' }]),
    'Version_A · Escenario base vs Version_B · Escenario base');
  const long = Array.from({ length: 8 }, (_, i) => ({ scenarioName: 'Escenario base', versionName: `Version_${i}` }));
  assert.equal(defaultComparisonName(long).length, COMPARISON_NAME_MAX, 'cut to 120, no «…»');
  assert.ok(!defaultComparisonName(long).includes('…'));
});

test('the chosen scenarios read in the order of the boxes, whatever the order of choosing', () => {
  const sc = (versionId, scenarioId) => ({ versionId, versionName: versionId, scenarioId, scenarioName: 'Escenario base' });
  const catalog = [sc('Version_A', 'a'), sc('Version_B', 'b'), sc('Version_C', 'c'), sc('Version_C', 'c2')];
  const chosen = inScreenOrder(catalog, ['c', 'a', 'b']);
  assert.deepEqual(chosen.map(s => s.scenarioId), ['a', 'b', 'c']);
  assert.equal(defaultComparisonName(chosen), 'Version_A · Escenario base vs Version_B · Escenario base vs Version_C · Escenario base');
  assert.deepEqual(inScreenOrder(catalog, ['c', 'a']).map(s => s.scenarioId), ['a', 'c'], 'removing one keeps the relative order');
});

// ---- Result screen, phase 1a: header, scenario cards, conclusion, «No se puede calcular», warnings, «Diferencias contra»

const resultApi = load(fileURLToPath(new URL('../src/utils/comparison.ts', import.meta.url)));
const sc = (evaluationId, extra = {}) => ({ evaluationId, projectId: 'p', projectName: 'Demo - Cuenca Neuquina', versionId: 'v1', versionName: 'V1',
  scenarioId: evaluationId, scenarioName: evaluationId.toUpperCase(), deleted: false, evaluatedAt: '2026-11-29T15:30:00', mode: 'PROBABILISTIC',
  rounds: 10, seed: null, currency: 'USD', startYear: 2026, years: 20, wacc: 0.1, bestIn: [], ...extra });
const cellOf = (evaluationId, v, rank, standing, status = 'AVAILABLE') => ({ evaluationId, value: value(v, v == null ? status : 'AVAILABLE'), rank, gapToBest: null, relativeGapToBest: null, standing });
const rowOf = (metric, unit, cells, preference = 'HIGHER_IS_BETTER') => ({ metric, label: metric, category: 'FINANCIAL', unit, preference,
  bestEvaluationIds: cells.filter(c => c.rank === 1).map(c => c.evaluationId), worstEvaluationIds: [], relevant: true, values: cells });

test('the header is the saved name with its date, or the scenarios joined with «vs» and «Sin guardar»; then scenarios, versions and project', () => {
  const result = { scenarios: [sc('a'), sc('b', { versionId: 'v2', versionName: 'V2' }), sc('c')] };
  const saved = resultApi.resultHeader(result, { name: 'Mi comparación', createdAt: '2026-12-01T12:00:00' });
  assert.equal(saved.title, 'Mi comparación');
  assert.deepEqual(saved.chips, ['Creada el 1 de dic de 2026', '3 escenarios', '2 versiones', 'Demo - Cuenca Neuquina']);
  const unsaved = resultApi.resultHeader(result, null);
  assert.equal(unsaved.title, 'A vs B vs C');
  assert.deepEqual(unsaved.chips, ['Sin guardar', '3 escenarios', '2 versiones', 'Demo - Cuenca Neuquina']);
  assert.equal(resultApi.UNSAVED_CHIP, 'Sin guardar');
  assert.deepEqual(resultApi.resultHeader({ scenarios: [sc('a'), sc('b')] }, null).chips, ['Sin guardar', '2 escenarios', '1 versión', 'Demo - Cuenca Neuquina']);
  // Two scenarios with the same name read as «versión · escenario», as everywhere else in the result.
  assert.equal(resultApi.resultHeader({ scenarios: [sc('a', { scenarioName: 'Base' }), sc('b', { scenarioName: 'Base', versionName: 'V2' })] }, null).title,
    'V1 · Base vs V2 · Base');
});

test('a scenario card says whether its simulation was up to date: when saved for a saved comparison, now for the unsaved one', () => {
  const label = (stale, saved) => resultApi.simulationStatusLabel(stale, saved);
  assert.deepEqual([label(false, true).label, label(false, true).tone], ['Al día al guardar', 'good']);
  // Only the up-to-date saved one needs no chip: the stale one when saved is a warning, and the unsaved view keeps both.
  assert.deepEqual([label(false, true).visible, label(true, true).visible, label(false, false).visible, label(true, false).visible], [false, true, true, true]);
  assert.deepEqual([label(true, true).label, label(true, true).tone], ['Anterior a un cambio al guardar', 'warn']);
  assert.deepEqual([label(false, false).label, label(false, false).tone], ['Simulación al día', 'good']);
  assert.deepEqual([label(true, false).label, label(true, false).tone], ['Anterior a un cambio del escenario', 'warn']);
  for (const stale of [true, false]) for (const saved of [true, false]) assert.ok(label(stale, saved).hint.length > 0);
  assert.deepEqual(resultApi.scenarioCardLines(sc('a')), ['Versión: V1', 'Simulación del 29/11/2026', '10 rondas']);
  assert.deepEqual(resultApi.scenarioCardLines(sc('a', { mode: 'DETERMINISTIC', rounds: 1 })), ['Versión: V1', 'Simulación del 29/11/2026', 'Determinista']);
  // No user is named on the card.
  assert.ok(resultApi.scenarioCardLines(sc('a')).every(line => !/usuario|por /i.test(line)));
});

test('a scenario card leaves out «Versión» when its title already says the version, and keeps it otherwise', () => {
  const { scenarioCardLines, nameShowsVersion } = resultApi;
  const twins = { scenarios: [sc('a', { scenarioName: 'Base' }), sc('b', { scenarioName: 'Base', versionName: 'V2' }), sc('c', { scenarioName: 'Otro' })] };
  const names = scenarioNames(twins);
  assert.deepEqual(names, { a: 'V1 · Base', b: 'V2 · Base', c: 'Otro' });
  assert.deepEqual(scenarioCardLines(twins.scenarios[0], names.a), ['Simulación del 29/11/2026', '10 rondas']);
  assert.deepEqual(scenarioCardLines(twins.scenarios[1], names.b), ['Simulación del 29/11/2026', '10 rondas']);
  assert.deepEqual(scenarioCardLines(twins.scenarios[2], names.c), ['Versión: V1', 'Simulación del 29/11/2026', '10 rondas']);
  // A result saved before scenarios existed shows the version as its name; two runs of one scenario carry «#n»; a deleted one «(eliminado)».
  assert.equal(nameShowsVersion('V1', 'V1'), true);
  assert.equal(nameShowsVersion('V1', 'V1 · Base #2'), true);
  assert.equal(nameShowsVersion('V1', 'V1 (eliminado)'), true);
  assert.equal(nameShowsVersion('V1', 'V10 · Base'), false, 'another version that starts alike');
  assert.equal(nameShowsVersion('V1', 'Base'), false);
  assert.equal(nameShowsVersion('V1', undefined), false);
  assert.equal(scenarioCardLines(sc('a')).length, 3, 'without a name the line stays');
});

test('the stale simulation is read from the warnings only by its scenario card', () => {
  const warnings = [{ code: 'STALE_EVALUATION', evaluationIds: ['a'] }, { code: 'DIFFERENT_CURRENCY', evaluationIds: ['a', 'b'] }];
  assert.deepEqual([...resultApi.staleEvaluationIds({ warnings })], ['a'], 'the card still reads it');
  assert.equal(resultApi.readingWarnings, undefined, 'no «Para leer con cuidado» alert any more');
});

test('a TIR or a payback that cannot be worked out reads «No se puede calcular»; not recovering stays a result of its own', () => {
  for (const status of ['NO_SIGN_CHANGE', 'NON_CONVENTIONAL', 'NUMERICAL_FAILURE', 'INSUFFICIENT_DATA']) {
    assert.equal(resultApi.statusText(status), 'No se puede calcular', status);
    assert.equal(cellText({ unit: 'FRACTION' }, { value: value(null, status) }), 'No se puede calcular');
    assert.ok(resultApi.statusDetail(status), `${status}: the reason goes to the tooltip`);
  }
  assert.equal(resultApi.statusText('NOT_RECOVERED_WITHIN_HORIZON'), 'No se recupera en el horizonte');
  assert.equal(resultApi.statusDetail('NOT_RECOVERED_WITHIN_HORIZON'), null);
  assert.equal(resultApi.statusDetail(null), null);
  assert.equal(resultApi.NOT_COMPUTABLE, 'No se puede calcular');
});

test('the position reads in plain words, with ties, a single value and scenarios without one', () => {
  const pos = resultApi.positionText;
  const three = rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'BEST'), cellOf('b', 0.1, 2, 'MIDDLE'), cellOf('c', 0.05, 3, 'WORST')]);
  assert.equal(pos(three, 'a'), 'El mejor de 3 escenarios');
  assert.equal(pos(three, 'b'), '2.º de 3 escenarios');
  assert.equal(pos(three, 'c'), '3.º de 3 escenarios');
  const tiedFirst = rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'BEST'), cellOf('b', 0.2, 1, 'BEST'), cellOf('c', 0.05, 3, 'WORST')]);
  assert.equal(pos(tiedFirst, 'a'), 'Empata en el primer lugar de 3 escenarios');
  const tiedSecond = rowOf('IRR', 'FRACTION', [cellOf('a', 0.3, 1, 'BEST'), cellOf('b', 0.2, 2, 'MIDDLE'), cellOf('c', 0.2, 2, 'MIDDLE')]);
  assert.equal(pos(tiedSecond, 'b'), 'Empata en el 2.º lugar de 3 escenarios');
  const allEqual = rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'TIED'), cellOf('b', 0.2, 1, 'TIED')]);
  assert.equal(pos(allEqual, 'a'), 'Igual en los 2 escenarios');
  const missing = rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'BEST'), cellOf('b', null, null, 'UNRANKED', 'NO_SIGN_CHANGE'), cellOf('c', 0.1, 2, 'WORST')]);
  assert.equal(pos(missing, 'c'), '2.º de 2 escenarios con valor');
  assert.equal(pos(missing, 'b'), null, 'no value, no position');
  const single = rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'BEST'), cellOf('b', null, null, 'UNRANKED', 'NUMERICAL_FAILURE')]);
  assert.equal(pos(single, 'a'), 'El único escenario con valor');
  assert.equal(pos(undefined, 'a'), null);
  assert.equal(pos(three, 'zzz'), null);
});

test('the conclusion names the highest VAN, its margin over the second, and the TIR and payback with their position', () => {
  const result = {
    scenarios: [sc('a'), sc('b'), sc('c')],
    metrics: [
      rowOf('NPV', 'CURRENCY', [cellOf('a', 1_300_000, 1, 'BEST'), cellOf('b', 1_000_000, 2, 'MIDDLE'), cellOf('c', 500_000, 3, 'WORST')]),
      rowOf('IRR', 'FRACTION', [cellOf('a', 0.15, 2, 'MIDDLE'), cellOf('b', 0.2, 1, 'BEST'), cellOf('c', 0.1, 3, 'WORST')]),
      rowOf('SIMPLE_PAYBACK', 'YEARS', [cellOf('a', null, null, 'UNRANKED', 'NOT_RECOVERED_WITHIN_HORIZON'), cellOf('b', 4, 1, 'BEST'), cellOf('c', 6, 2, 'WORST')], 'LOWER_IS_BETTER'),
    ],
  };
  const names = scenarioNames(result);
  const view = resultApi.conclusion(result, names);
  assert.equal(view.kind, 'winner');
  assert.deepEqual(view.evaluationIds, ['a']);
  assert.equal(nbsp(view.npv.value), 'USD 1,3 M');
  assert.equal(nbsp(view.npv.title), 'USD 1.300.000,00');
  assert.equal(nbsp(view.npv.detail), 'USD 300.000 más que el segundo, B (30% más).');
  assert.equal(nbsp(view.npv.strong), 'USD 300.000', 'the difference is the part shown in bold');
  // Over a million the difference takes the same compact form as the figure, never «USD 42.103.409,18».
  const big = { ...result, metrics: [rowOf('NPV', 'CURRENCY', [cellOf('a', 50_000_000, 1, 'BEST'), cellOf('b', 7_896_590.82, 2, 'MIDDLE'), cellOf('c', 500_000, 3, 'WORST')]), ...result.metrics.slice(1)] };
  const bigView = resultApi.conclusion(big, scenarioNames(big));
  assert.match(nbsp(bigView.npv.detail), /^USD 42,1 M más que el segundo, B/, nbsp(bigView.npv.detail));
  assert.equal(view.irr.detail, '2.º de 3 escenarios');
  assert.equal(view.payback.value, 'No se recupera en el horizonte');
  assert.equal(view.payback.detail, null);
  assert.match(resultApi.NO_OVERALL_WINNER, /^No hay un ganador general: el sistema no pondera un indicador contra otro\.$/);

  // A TIR that cannot be worked out says so, and why only in the tooltip.
  const noIrr = { ...result, metrics: [result.metrics[0], rowOf('IRR', 'FRACTION', [cellOf('a', null, null, 'UNRANKED', 'NON_CONVENTIONAL'), cellOf('b', 0.2, 1, 'BEST'), cellOf('c', 0.1, 2, 'WORST')])] };
  const noIrrView = resultApi.conclusion(noIrr, names);
  assert.equal(noIrrView.irr.value, 'No se puede calcular');
  assert.equal(noIrrView.irr.title, resultApi.statusDetail('NON_CONVENTIONAL'));
  assert.equal(noIrrView.payback.value, 'No se puede calcular', 'a missing row has no value');
});

test('equal VANs at the top are a tie with no winner; all-negative VANs say who loses least; no VAN means no conclusion', () => {
  const tie = { scenarios: [sc('a'), sc('b'), sc('c')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 900, 1, 'BEST'), cellOf('b', 500, 3, 'WORST'), cellOf('c', 900, 1, 'BEST')])] };
  const tied = resultApi.conclusion(tie, scenarioNames(tie));
  assert.equal(tied.kind, 'tie');
  assert.deepEqual(tied.evaluationIds, ['a', 'c']);
  assert.equal(tied.npv.detail, 'A y C generan el mismo valor.');
  // The three boxes stay: without the rows there is no value.
  assert.deepEqual([tied.irr.value, tied.payback.value], ['No se puede calcular', 'No se puede calcular']);

  const negative = { scenarios: [sc('a'), sc('b')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', -100, 1, 'BEST'), cellOf('b', -400, 2, 'WORST')])] };
  assert.equal(nbsp(resultApi.conclusion(negative, scenarioNames(negative)).npv.detail), 'Es el que menos valor pierde: USD 300 menos que el segundo, B.');

  const alone = { scenarios: [sc('a'), sc('b')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 100, 1, 'BEST'), cellOf('b', null, null, 'UNRANKED', 'NOT_AVAILABLE')])] };
  assert.equal(resultApi.conclusion(alone, scenarioNames(alone)).npv.detail, 'El único escenario con valor');

  const none = { scenarios: [sc('a'), sc('b')], metrics: [] };
  assert.deepEqual(resultApi.conclusion(none, scenarioNames(none)), { kind: 'none', evaluationIds: [], npv: null, irr: null, payback: null });
});

test('a tie keeps the three boxes: the shared VAN, and the TIR and recupero equal in all, or the best of the tied with who has it', () => {
  // Three scenarios with the same VAN, TIR and recupero.
  const three = { scenarios: [sc('a'), sc('b'), sc('c')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 900, 1, 'TIED'), cellOf('b', 900, 1, 'TIED'), cellOf('c', 900, 1, 'TIED')]),
    rowOf('IRR', 'FRACTION', [cellOf('a', 0.12, 1, 'TIED'), cellOf('b', 0.12, 1, 'TIED'), cellOf('c', 0.12, 1, 'TIED')]),
    rowOf('SIMPLE_PAYBACK', 'YEARS', [cellOf('a', 5, 1, 'TIED'), cellOf('b', 5, 1, 'TIED'), cellOf('c', 5, 1, 'TIED')], 'LOWER_IS_BETTER'),
  ] };
  const all = resultApi.conclusion(three, scenarioNames(three));
  assert.equal(all.kind, 'tie');
  assert.deepEqual(all.evaluationIds, ['a', 'b', 'c']);
  assert.equal(nbsp(all.npv.value), 'USD 900');
  assert.equal(all.npv.detail, 'A, B y C generan el mismo valor.');
  assert.match(nbsp(all.irr.value), /^12,00 ?%$/);
  assert.equal(all.irr.detail, 'Igual en los 3 escenarios');
  assert.deepEqual([all.payback.value, all.payback.detail], ['5 años', 'Igual en los 3 escenarios']);

  // Two scenarios with the same VAN but a different TIR, and a recupero only one of them has.
  const two = { scenarios: [sc('a'), sc('b')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 900, 1, 'TIED'), cellOf('b', 900, 1, 'TIED')]),
    rowOf('IRR', 'FRACTION', [cellOf('a', 0.1, 2, 'WORST'), cellOf('b', 0.2, 1, 'BEST')]),
    rowOf('SIMPLE_PAYBACK', 'YEARS', [cellOf('a', 6, 1, 'BEST'), cellOf('b', null, null, 'UNRANKED', 'NOT_RECOVERED_WITHIN_HORIZON')], 'LOWER_IS_BETTER'),
  ] };
  const pair = resultApi.conclusion(two, scenarioNames(two));
  assert.equal(pair.kind, 'tie');
  assert.equal(pair.npv.detail, 'A y B generan el mismo valor.');
  assert.match(nbsp(pair.irr.value), /^20,00 ?%$/);
  assert.equal(pair.irr.detail, 'B: el mejor de 2 escenarios');
  assert.deepEqual([pair.payback.value, pair.payback.detail], ['6 años', 'A: el único escenario con valor']);

  // Neither recovers: the shared reason, with its own words.
  const never = { ...two, metrics: [two.metrics[0], two.metrics[1], rowOf('SIMPLE_PAYBACK', 'YEARS', [
    cellOf('a', null, null, 'UNRANKED', 'NOT_RECOVERED_WITHIN_HORIZON'), cellOf('b', null, null, 'UNRANKED', 'NOT_RECOVERED_WITHIN_HORIZON')], 'LOWER_IS_BETTER')] };
  assert.deepEqual(Object.values(resultApi.conclusion(never, scenarioNames(never)).payback), ['No se recupera en el horizonte', null, null]);
  // A tie at the top of three, the third one lower: the tied share their TIR.
  const top2 = { scenarios: [sc('a'), sc('b'), sc('c')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 900, 1, 'BEST'), cellOf('b', 900, 1, 'BEST'), cellOf('c', 100, 3, 'WORST')]),
    rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'BEST'), cellOf('b', 0.2, 1, 'BEST'), cellOf('c', 0.05, 3, 'WORST')]),
  ] };
  assert.equal(resultApi.conclusion(top2, scenarioNames(top2)).irr.detail, 'Empata en el primer lugar de 3 escenarios');
});

test('the conclusion source: «Mejor por VAN» with a check, the winner\'s colour frames the card (border + 4px side bar) and the VAN box, three equal boxes', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/comparison/ComparisonConclusion.tsx', import.meta.url), 'utf8');
  assert.match(source, /<ScenarioStatusChip label="Mejor por VAN" tone="good" icon=\{<CheckIcon /);
  assert.match(source, /seriesColor\(slotOf\(winner\)\)/);
  assert.match(source, /border=\{color\?\.border\}/, 'the VAN box keeps the winner\'s border; TIR and recupero get none');
  assert.match(source, /\$\{color\.border\} \$\{color\.bar\} before:absolute before:inset-y-0 before:left-0 before:w-1 before:rounded-l-card/, 'the card: 1px border and a 4px bar inside the padding');
  assert.match(source, /: 'border-ink-100'/, 'a tie (no winner) leaves the card neutral');
  assert.doesNotMatch(source, /\.tint|gradient|border-2|shadow-(md|lg)/, 'no tint, gradient, 2px border or new shadow');
  assert.match(source, /text-2xl font-semibold/);
  assert.match(source, /<strong className="font-semibold/, 'the difference is bold');
});

test('the scenario cards wear the frame and soft tint of their scenario colour, like the picker\'s tile', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../src/components/comparison/ScenarioCards.tsx', import.meta.url), 'utf8');
  assert.match(source, /border p-6 shadow-raise \$\{color\.border\} \$\{color\.tint\}/);
  assert.match(source, /<SeriesMarker slot=\{slot\}/, 'the marker stays: the colour is never the only signal');
  assert.doesNotMatch(source, /gradient|ring-|border-2/);
  for (let i = 1; i <= 8; i++) assert.equal(resultApi.seriesColor(i - 1).bar, `before:bg-series-${i}`);
});


test('«Diferencias contra» starts at the best of each indicator and measures against a chosen scenario', () => {
  const { differencesAgainst, BEST_OF_EACH, resolveDifferenceBase, differenceBaseOptions } = resultApi;
  const npv = rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 800, 2, 'MIDDLE'), cellOf('c', null, null, 'UNRANKED')]);
  assert.equal(BEST_OF_EACH, 'best');
  assert.deepEqual(differencesAgainst(npv, BEST_OF_EACH), [
    { evaluationId: 'a', difference: 0, relative: 0, reference: true, better: null },
    { evaluationId: 'b', difference: -200, relative: -0.2, reference: false, better: false },
    { evaluationId: 'c', difference: null, relative: null, reference: false, better: null },
  ]);
  assert.deepEqual(differencesAgainst(npv, 'b').map(d => [d.difference, d.reference, d.better]), [[200, false, true], [0, true, null], [null, false, null]]);
  // Lower is better: a shorter payback is the better one.
  const payback = rowOf('SIMPLE_PAYBACK', 'YEARS', [cellOf('a', 6, 2, 'WORST'), cellOf('b', 4, 1, 'BEST')], 'LOWER_IS_BETTER');
  assert.deepEqual(differencesAgainst(payback, 'b').map(d => d.better), [false, null]);
  assert.deepEqual(differencesAgainst(payback, BEST_OF_EACH).map(d => d.difference), [2, 0]);
  // A base without a value, and an indicator with no preference against the best: no differences.
  assert.ok(differencesAgainst(npv, 'c').every(d => d.difference === null));
  const neutral = rowOf('PRODUCED_VOLUME', 'SIMULATOR_UNIT', [cellOf('a', 5, null, 'UNRANKED'), cellOf('b', 7, null, 'UNRANKED')], 'NEUTRAL');
  assert.ok(differencesAgainst(neutral, BEST_OF_EACH).every(d => d.difference === null));
  assert.deepEqual(differencesAgainst(neutral, 'a').map(d => [d.difference, d.better]), [[0, null], [2, null]]);
  // A tie at the top: every tied scenario is a reference.
  const tied = rowOf('NPV', 'CURRENCY', [cellOf('a', 9, 1, 'BEST'), cellOf('b', 9, 1, 'BEST')]);
  assert.deepEqual(differencesAgainst(tied, BEST_OF_EACH).map(d => d.reference), [true, true]);

  const result = { scenarios: [sc('a'), sc('b')] };
  assert.equal(resolveDifferenceBase(result, 'b'), 'b');
  assert.equal(resolveDifferenceBase(result, 'gone'), BEST_OF_EACH, 'a base that is not in the result falls back');
  assert.deepEqual(differenceBaseOptions(result), [{ value: 'best', label: 'El mejor de cada indicador' }, { value: 'a', label: 'A' }, { value: 'b', label: 'B' }]);
});

test('the «Diferencias contra» state starts at the best of each indicator, changes with the choice and is not saved anywhere', async () => {
  const { createHookRuntime } = await import('./hookRuntime.mjs');
  const runtime = createHookRuntime();
  const hookLoad = createLoader((name) => (name === 'react' ? runtime.react : undefined));
  const { useDifferenceBase } = hookLoad(fileURLToPath(new URL('../src/hooks/useDifferenceBase.ts', import.meta.url)));
  const result = { scenarios: [sc('a'), sc('b')], metrics: [rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 800, 2, 'WORST')])] };
  await runtime.mount(() => useDifferenceBase(result));
  assert.equal(runtime.result.base, 'best');
  assert.deepEqual(runtime.result.differencesOf('NPV').map(d => d.difference), [0, -200]);
  assert.deepEqual(runtime.result.differencesOf('IRR'), [], 'an indicator the result lacks');
  runtime.result.setBase('b');
  await runtime.settle();
  assert.equal(runtime.result.base, 'b');
  assert.deepEqual(runtime.result.differencesOf('NPV').map(d => d.difference), [200, 0]);
  runtime.result.setBase('gone');
  await runtime.settle();
  assert.equal(runtime.result.base, 'best');
  assert.equal(runtime.result.options.length, 3);
});

// ---- Result screen, phase 1b-1: «Diferencias contra» mounted, the VAN box with its range, «Líder por indicador»

const dist = (p10, p50, p90, mean) => ({ count: 10, mean, min: p10, max: p90, p10, p50, p90 });
const probCell = (evaluationId, mean, rank, standing, d) => ({ ...cellOf(evaluationId, mean, rank, standing),
  value: { value: mean, status: mean == null ? 'NOT_AVAILABLE' : 'AVAILABLE', availableRounds: 10, totalRounds: 10, distribution: d } });
const thresholds = { relevanceThreshold: 0.05, rateThreshold: 0.01 };

test('a gap is relevant by the backend rule: 5 % of the reference, 1 p.p. in rates, 1 year in paybacks, any gap from zero', () => {
  const { gapRelevant, relevanceRuleText } = resultApi;
  assert.equal(gapRelevant('CURRENCY', 50, 1000, thresholds), true);
  assert.equal(gapRelevant('CURRENCY', 49, 1000, thresholds), false);
  assert.equal(gapRelevant('CURRENCY', -60, -1000, thresholds), true, 'a negative reference is measured by its size');
  assert.equal(gapRelevant('SIMULATOR_UNIT', 1, 0, thresholds), true);
  assert.equal(gapRelevant('SIMULATOR_UNIT', 0, 0, thresholds), false);
  assert.equal(gapRelevant('FRACTION', 0.01, 0.2, thresholds), true);
  assert.equal(gapRelevant('FRACTION', 0.009, 0.2, thresholds), false);
  assert.equal(gapRelevant('YEARS', 1, 4, thresholds), true);
  assert.equal(gapRelevant('YEARS', 0.9, 4, thresholds), false);
  assert.equal(relevanceRuleText(thresholds),
    'Una diferencia es relevante desde el 5 % en montos y volúmenes, 1 p.p. en tasas y 1 año en el recupero. Las diferencias menores se muestran, pero no cuentan.');
  assert.match(relevanceRuleText({ relevanceThreshold: 0.1, rateThreshold: 0.005 }), /desde el 10 % .* 0,5 p\.p\. en tasas/);
});

test('a difference reads with its sign and unit; rates in percentage points; zero reads «Igual»', () => {
  const { signedDifference } = resultApi;
  assert.equal(nbsp(signedDifference('CURRENCY', 210_000_000, 'USD')), '+USD 210 M');
  assert.equal(nbsp(signedDifference('CURRENCY', -300, 'USD')), '−USD 300');
  assert.equal(signedDifference('FRACTION', -0.015), '−1,5 p.p.');
  assert.equal(signedDifference('YEARS', 2), '+2 años');
  assert.equal(signedDifference('YEARS', -1), '−1 año');
  assert.equal(nbsp(signedDifference('SIMULATOR_UNIT', -12_300_000)), '−12,3 M u.');
  assert.equal(signedDifference('COUNT', 3), '+3');
  assert.equal(signedDifference('CURRENCY', 0, 'USD'), 'Igual');
});

test('«Mejor en N» counts only the indicators where the scenario is the best with a relevant difference', () => {
  const { relevantBestCount, bestCountText } = resultApi;
  const notRelevant = (row) => ({ ...row, relevant: false });
  const result = {
    scenarios: [sc('a', { bestIn: ['NPV', 'IRR', 'LOSSES'] }), sc('b', { bestIn: ['CAPEX', 'LOSSES'] }), sc('c')],
    metrics: [
      rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 800, 2, 'MIDDLE'), cellOf('c', 500, 3, 'WORST')]),
      // The best in IRR, but by less than 1 p.p.: it does not count.
      notRelevant(rowOf('IRR', 'FRACTION', [cellOf('a', 0.205, 1, 'BEST'), cellOf('b', 0.2, 2, 'WORST'), cellOf('c', 0.2, 2, 'WORST')])),
      rowOf('CAPEX', 'CURRENCY', [cellOf('a', 900, 3, 'WORST'), cellOf('b', 500, 1, 'BEST'), cellOf('c', 700, 2, 'MIDDLE')], 'LOWER_IS_BETTER'),
      // Shared first place with a relevant gap to the third: both are the best.
      rowOf('LOSSES', 'SIMULATOR_UNIT', [cellOf('a', 10, 1, 'BEST'), cellOf('b', 10, 1, 'BEST'), cellOf('c', 40, 3, 'WORST')], 'LOWER_IS_BETTER'),
      // All equal: nobody is the best, whatever a stale `bestIn` says.
      { ...rowOf('EVENTS', 'COUNT', [cellOf('a', 2, 1, 'TIED'), cellOf('b', 2, 1, 'TIED')], 'LOWER_IS_BETTER'), bestEvaluationIds: [] },
    ],
  };
  result.scenarios[2].bestIn = ['EVENTS'];
  assert.equal(relevantBestCount(result, 'a'), 2);
  assert.equal(relevantBestCount(result, 'b'), 2);
  assert.equal(relevantBestCount(result, 'c'), 0);
  assert.equal(relevantBestCount(result, 'gone'), 0);
  assert.equal(bestCountText(0), 'No es el mejor en ningún indicador');
  assert.equal(bestCountText(1), 'Mejor en 1 indicador');
  assert.equal(bestCountText(3), 'Mejor en 3 indicadores');
});

test('the range keeps the band, the median and the mean; a deterministic simulation is a single point; the scale always holds zero', () => {
  const { npvRange, rangeScale } = resultApi;
  assert.deepEqual(npvRange(probCell('a', 120, 1, 'BEST', dist(80, 115, 160, 120))), { low: 80, median: 115, high: 160, mean: 120 });
  assert.deepEqual(npvRange(cellOf('a', 120, 1, 'BEST')), { low: null, median: null, high: null, mean: 120 }, 'no distribution: one round');
  assert.equal(npvRange(cellOf('a', null, null, 'UNRANKED', 'NO_SIGN_CHANGE')), null);

  // Negative and positive values on one scale: zero sits where it belongs.
  const mixed = rangeScale([{ low: -100, median: 0, high: 300, mean: 50 }, { low: null, median: null, high: null, mean: -50 }, null]);
  assert.deepEqual([mixed.min, mixed.max, mixed.zero], [-100, 300, 0.25]);
  assert.equal(mixed.position(300), 1);
  assert.equal(mixed.position(-100), 0);
  // Only positive values: zero is still drawn, at the left end.
  const positive = rangeScale([{ low: 200, median: 250, high: 300, mean: 260 }]);
  assert.deepEqual([positive.min, positive.zero], [0, 0]);
  // Only negative values: zero at the right end.
  assert.equal(rangeScale([{ low: null, median: null, high: null, mean: -10 }]).zero, 1);
  // A single zero still makes a scale; nothing at all makes none.
  assert.equal(rangeScale([{ low: null, median: null, high: null, mean: 0 }]).position(0), 0);
  assert.equal(rangeScale([null, null]), null);
});

test('the VAN box orders by mean VAN with shared positions, the relevant count and the difference against the best or the base', () => {
  const { npvRanking, BEST_OF_EACH, npvRangeLabel } = resultApi;
  const result = { ...thresholds,
    scenarios: [sc('a'), sc('b', { bestIn: ['NPV'] }), sc('c', { bestIn: ['NPV'] }), sc('d', { mode: 'DETERMINISTIC', rounds: 1 }), sc('e')],
    metrics: [{ ...rowOf('NPV', 'CURRENCY', [
      probCell('a', 960, 3, 'MIDDLE', dist(-200, 900, 2000, 960)),
      probCell('b', 1000, 1, 'BEST', dist(500, 990, 1500, 1000)),
      probCell('c', 1000, 1, 'BEST', dist(600, 1000, 1400, 1000)),
      cellOf('d', -400, 4, 'WORST'),
      cellOf('e', null, null, 'UNRANKED', 'NON_CONVENTIONAL'),
    ]) }],
  };
  const best = npvRanking(result, BEST_OF_EACH);
  assert.deepEqual(best.rows.map(r => [r.evaluationId, r.position]), [['b', '1.º'], ['c', '1.º'], ['a', '3.º'], ['d', '4.º'], ['e', null]]);
  assert.deepEqual(best.rows.map(r => r.bestCount), [1, 1, 0, 0, 0]);
  assert.deepEqual(best.rows.map(r => r.chip && [nbsp(r.chip.text), r.chip.tone]),
    // a is 40 under the best: 4 %, not relevant, grey. d is far below: red. e has no value: no chip.
    [['El mejor', 'good'], ['El mejor', 'good'], ['−USD 40', 'muted'], ['−USD 1.400', 'bad'], null]);
  assert.deepEqual(best.rows.map(r => r.singleRound), [false, false, false, true, false]);
  assert.equal(best.rows[4].status, 'NON_CONVENTIONAL');
  assert.deepEqual([best.scale.min, best.scale.max], [-400, 2000]);
  assert.equal(best.comparable, true);
  assert.equal(best.anyBand, true);

  // Against the deterministic one: the others are above it (green); it is the base.
  const againstD = npvRanking(result, 'd');
  assert.deepEqual(againstD.rows.map(r => r.chip && nbsp(r.chip.text)), ['+USD 1.400', '+USD 1.400', '+USD 1.360', 'Base', null]);
  assert.deepEqual(againstD.rows.slice(0, 3).map(r => r.chip.tone), ['good', 'good', 'good']);

  assert.equal(nbsp(npvRangeLabel('A', best.rows[2].range, 'USD')),
    'A: media USD 960,00; 8 de cada 10 rondas entre −USD 200,00 y USD 2.000,00; mediana USD 900,00');
  assert.equal(nbsp(npvRangeLabel('D', best.rows[3].range, 'USD')), 'D: −USD 400,00, sin variación (una sola ronda)');
  assert.equal(npvRangeLabel('E', null, 'USD'), 'E: sin valor');
});

test('the VAN box with one scenario with a value, only deterministic simulations, all ties and different currencies', () => {
  const { npvRanking, BEST_OF_EACH } = resultApi;
  const alone = { ...thresholds, scenarios: [sc('a'), sc('b')], metrics: [{ ...rowOf('NPV', 'CURRENCY', [cellOf('a', 100, null, 'UNRANKED'), cellOf('b', null, null, 'UNRANKED')]), bestEvaluationIds: [], relevant: false }] };
  const one = npvRanking(alone, BEST_OF_EACH);
  assert.equal(one.rows.length, 2);
  assert.deepEqual(one.rows.map(r => r.chip), [null, null], 'nothing to measure against');
  assert.equal(one.anyBand, false);
  assert.deepEqual([one.scale.min, one.scale.max], [0, 100]);

  const tied = { ...thresholds, scenarios: [sc('a'), sc('b')], metrics: [{ ...rowOf('NPV', 'CURRENCY', [cellOf('a', 5, 1, 'TIED'), cellOf('b', 5, 1, 'TIED')]), bestEvaluationIds: [] }] };
  assert.deepEqual(npvRanking(tied, BEST_OF_EACH).rows.map(r => r.chip.text), ['Igual en todos', 'Igual en todos']);

  const currencies = { ...thresholds, scenarios: [sc('a'), sc('b', { currency: 'ARS' })],
    metrics: [{ ...rowOf('NPV', 'CURRENCY', [cellOf('a', 5, null, 'NOT_COMPARABLE'), cellOf('b', 7, null, 'NOT_COMPARABLE')]), bestEvaluationIds: [] }] };
  const mixed = npvRanking(currencies, 'a');
  assert.equal(mixed.comparable, false);
  assert.equal(mixed.scale, null, 'no common scale across currencies');
  assert.deepEqual(mixed.rows.map(r => [r.position, r.chip]), [[null, null], [null, null]]);

  assert.deepEqual(npvRanking({ ...thresholds, scenarios: [sc('a')], metrics: [] }, BEST_OF_EACH), { rows: [], scale: null, comparable: true, anyBand: false });
});

test('the VAN P10 is ranked in the front with the backend rule; deterministic simulations have none', () => {
  const { npvP10Row } = resultApi;
  const npv = (cells) => ({ ...thresholds, metrics: [rowOf('NPV', 'CURRENCY', cells)] });
  const row = npvP10Row(npv([probCell('a', 900, 2, 'MIDDLE', dist(100, 800, 1500, 900)), probCell('b', 1000, 1, 'BEST', dist(-50, 900, 2100, 1000)),
    cellOf('c', 700, 3, 'WORST')]));
  assert.deepEqual(row.values.map(c => [c.evaluationId, c.value.value, c.rank, c.standing]), [['a', 100, 1, 'BEST'], ['b', -50, 2, 'WORST'], ['c', null, null, 'UNRANKED']]);
  assert.deepEqual(row.bestEvaluationIds, ['a']);
  assert.equal(row.relevant, true);
  assert.equal(row.preference, 'HIGHER_IS_BETTER');
  // 104 against 100: a gap of under 5 % of the highest is not relevant.
  assert.equal(npvP10Row(npv([probCell('a', 9, 1, 'BEST', dist(104, 0, 0, 9)), probCell('b', 9, 1, 'BEST', dist(100, 0, 0, 9))])).relevant, false);
  // Fewer than two with a P10: nothing is ranked.
  const single = npvP10Row(npv([probCell('a', 9, 1, 'BEST', dist(5, 6, 7, 9)), cellOf('b', 7, 2, 'WORST')]));
  assert.deepEqual([single.relevant, single.bestEvaluationIds], [false, []]);
  // Equal P10s: a tie with no winner.
  const tie = npvP10Row(npv([probCell('a', 9, 1, 'BEST', dist(5, 6, 7, 9)), probCell('b', 8, 2, 'WORST', dist(5, 6, 7, 8))]));
  assert.deepEqual([tie.relevant, tie.bestEvaluationIds, tie.values.map(c => c.standing)], [false, [], ['TIED', 'TIED']]);
  assert.equal(npvP10Row({ ...thresholds, metrics: [] }), null);
});

test('«Líder por indicador» names the winner only with a relevant difference, every winner in a tie, and its lead', () => {
  const { leaderRows, LEADER_INDICATORS, NPV_P10, BEST_OF_EACH } = resultApi;
  const notRelevant = (row) => ({ ...row, relevant: false });
  const result = { ...thresholds,
    scenarios: [sc('a'), sc('b'), sc('c')],
    metrics: [
      rowOf('NPV', 'CURRENCY', [probCell('a', 1000, 1, 'BEST', dist(300, 950, 1700, 1000)), probCell('b', 800, 2, 'MIDDLE', dist(200, 790, 1400, 800)),
        probCell('c', 500, 3, 'WORST', dist(-100, 480, 1100, 500))]),
      notRelevant(rowOf('IRR', 'FRACTION', [cellOf('a', 0.205, 1, 'BEST'), cellOf('b', 0.2, 2, 'MIDDLE'), cellOf('c', 0.199, 3, 'WORST')])),
      rowOf('SIMPLE_PAYBACK', 'YEARS', ['a', 'b', 'c'].map(id => cellOf(id, null, null, 'UNRANKED', 'NOT_RECOVERED_WITHIN_HORIZON')), 'LOWER_IS_BETTER'),
      rowOf('CAPEX', 'CURRENCY', [cellOf('a', 900, 3, 'WORST'), cellOf('b', 500, 1, 'BEST'), cellOf('c', 500, 1, 'BEST')], 'LOWER_IS_BETTER'),
      rowOf('PRODUCED_VOLUME', 'SIMULATOR_UNIT', [cellOf('a', 12_000_000, 1, 'BEST'), cellOf('b', 10_000_000, 2, 'WORST'), cellOf('c', 11_000_000, 2, 'MIDDLE')]),
      notRelevant({ ...rowOf('EXPORTED_VOLUME', 'SIMULATOR_UNIT', [cellOf('a', 7, 1, 'TIED'), cellOf('b', 7, 1, 'TIED'), cellOf('c', 7, 1, 'TIED')]), bestEvaluationIds: [] }),
      rowOf('LOSSES', 'SIMULATOR_UNIT', [cellOf('a', 50, 2, 'MIDDLE'), cellOf('b', 80, 3, 'WORST'), cellOf('c', 20, 1, 'BEST')], 'LOWER_IS_BETTER'),
      rowOf('EVENTS', 'COUNT', ['a', 'b', 'c'].map(id => cellOf(id, null, null, 'UNRANKED', 'NON_CONVENTIONAL')), 'LOWER_IS_BETTER'),
    ],
  };
  // The order, and neutral names: no «más» or «menos».
  assert.deepEqual(LEADER_INDICATORS.map(i => i.key),
    ['NPV', 'IRR', 'SIMPLE_PAYBACK', 'CAPEX', NPV_P10, 'PRODUCED_VOLUME', 'EXPORTED_VOLUME', 'LOSSES', 'EVENTS']);
  assert.ok(LEADER_INDICATORS.every(i => !/\b(más|menos|mayor|menor|mejor|peor)\b/i.test(i.label)), 'a label that judges');
  assert.equal(LEADER_INDICATORS.find(i => i.key === NPV_P10).label, 'VAN en rondas adversas (P10)');
  assert.doesNotMatch(resultApi.NPV_P10_HELP, /probabilidad de|%\s*de probabilidad/);
  assert.match(resultApi.NPV_P10_HELP, /no una probabilidad/);
  assert.match(resultApi.SIMULATOR_UNIT_HELP, /unidades del simulador/);

  const rows = Object.fromEntries(leaderRows(result, BEST_OF_EACH).map(r => [r.key, r]));
  assert.deepEqual(Object.keys(rows), LEADER_INDICATORS.map(i => i.key));
  // A winner, its value and its lead over the second.
  assert.deepEqual([rows.NPV.kind, rows.NPV.leaders, nbsp(rows.NPV.value), nbsp(rows.NPV.valueTitle)], ['leader', ['a'], 'USD 1.000', 'USD 1.000,00']);
  assert.deepEqual([nbsp(rows.NPV.advantage.text), rows.NPV.advantage.tone, rows.NPV.advantage.against], ['+USD 200', 'good', 'contra el segundo']);
  // Not relevant: no leader is invented.
  assert.deepEqual([rows.IRR.kind, rows.IRR.text, rows.IRR.leaders, rows.IRR.value], ['none', 'Sin diferencia relevante', [], null]);
  assert.deepEqual([rows.EXPORTED_VOLUME.kind, rows.EXPORTED_VOLUME.text], ['none', 'Sin diferencia relevante']);
  // No value at all: why, in plain words.
  assert.deepEqual([rows.SIMPLE_PAYBACK.kind, rows.SIMPLE_PAYBACK.text], ['missing', 'No se recupera en el horizonte']);
  assert.deepEqual([rows.EVENTS.kind, rows.EVENTS.text], ['missing', 'No se puede calcular']);
  // A tie at the top names both, in the result's order; the lead is over the next value (lower is better: a lead is negative).
  assert.deepEqual([rows.CAPEX.leaders, nbsp(rows.CAPEX.advantage.text), rows.CAPEX.advantage.tone], [['b', 'c'], '−USD 400', 'good']);
  // The P10: a leader from the distribution, in money, never a percent.
  assert.deepEqual([rows[NPV_P10].kind, rows[NPV_P10].leaders, nbsp(rows[NPV_P10].value), rows[NPV_P10].unit], ['leader', ['a'], 'USD 300', 'CURRENCY']);
  assert.doesNotMatch(rows[NPV_P10].value, /%/);
  // Volumes in simulator units.
  assert.deepEqual([nbsp(rows.PRODUCED_VOLUME.value), nbsp(rows.PRODUCED_VOLUME.advantage.text)], ['12 M u.', '+1 M u.']);
  assert.deepEqual([rows.LOSSES.leaders, rows.LOSSES.advantage.text], [['c'], '−30 u.']);

  // Against a chosen base: the lead over it; the base itself leading says so; a base without a value says why.
  const vsB = Object.fromEntries(leaderRows(result, 'b').map(r => [r.key, r]));
  assert.deepEqual([nbsp(vsB.NPV.advantage.text), vsB.NPV.advantage.against], ['+USD 200', 'contra la base']);
  assert.deepEqual([vsB.CAPEX.advantage.text, vsB.CAPEX.advantage.tone], ['La base es la mejor', 'muted']);
  assert.deepEqual([nbsp(vsB.LOSSES.advantage.text), vsB.LOSSES.advantage.tone], ['−60 u.', 'good']);
  const vsC = Object.fromEntries(leaderRows(result, 'c').map(r => [r.key, r]));
  assert.equal(nbsp(vsC.PRODUCED_VOLUME.advantage.text), '+1 M u.');
  assert.equal(vsC.PRODUCED_VOLUME.advantage.tone, 'good', '12 M against 11 M is 9 %: relevant');
  // A small lead over the base is grey.
  const close = { ...result, metrics: [rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 980, 2, 'WORST')])], scenarios: [sc('a'), sc('b')] };
  assert.equal(leaderRows(close, 'b')[0].advantage.tone, 'muted');
  // A base that is gone reads as the best of each indicator.
  assert.equal(leaderRows(result, 'gone')[0].advantage.against, 'contra el segundo');
  const noBaseValue = { ...result, metrics: [rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 100, 2, 'WORST'), cellOf('c', null, null, 'UNRANKED', 'NOT_AVAILABLE')])] };
  assert.equal(leaderRows(noBaseValue, 'c')[0].advantage.text, 'Base: Sin datos');
});

test('«Líder por indicador» with deterministic simulations, a single scenario with a value and different currencies', () => {
  const { leaderRows, NPV_P10, BEST_OF_EACH } = resultApi;
  const deterministic = { ...thresholds, scenarios: [sc('a'), sc('b')],
    metrics: [rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 500, 2, 'WORST')])] };
  const p10 = leaderRows(deterministic, BEST_OF_EACH).find(r => r.key === NPV_P10);
  assert.deepEqual([p10.kind, p10.text], ['missing', 'Sin variación: simulaciones de una sola ronda']);

  // One value and one missing for no reason: the backend ranks nothing, so no leader.
  const alone = { ...thresholds, scenarios: [sc('a'), sc('b')],
    metrics: [{ ...rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, null, 'UNRANKED'), cellOf('b', null, null, 'UNRANKED', 'NOT_AVAILABLE')]), bestEvaluationIds: [], relevant: false }] };
  assert.deepEqual(leaderRows(alone, BEST_OF_EACH).map(r => [r.key, r.kind]), [['IRR', 'none']]);

  const currencies = { ...thresholds, scenarios: [sc('a'), sc('b', { currency: 'ARS' })],
    metrics: [{ ...rowOf('NPV', 'CURRENCY', [cellOf('a', 5, null, 'NOT_COMPARABLE'), cellOf('b', 7, null, 'NOT_COMPARABLE')]), bestEvaluationIds: [], relevant: false }] };
  assert.deepEqual(leaderRows(currencies, BEST_OF_EACH).map(r => [r.key, r.kind]), [['NPV', 'notComparable'], [NPV_P10, 'notComparable']]);
});

test('the result screen mounts «Diferencias contra» as screen state and the sections in the order of the mockup', async () => {
  const { readFile, access } = await import('node:fs/promises');
  const dir = new URL('../src/components/comparison/', import.meta.url);
  const results = await readFile(new URL('ComparisonResults.tsx', dir), 'utf8');
  assert.match(results, /useDifferenceBase\(result\)/);
  assert.match(results, /<SelectField label="Diferencias contra" density="compact"/);
  assert.match(results, /differenceBaseOptions\(result\)/);
  assert.doesNotMatch(results, /useSearchParams|localStorage|sessionStorage|navigate\(/, 'the base is never saved nor put in the address');
  // Phase 1c: the value chain and the evolution after the ranges, then «Más indicadores económicos» and the reports.
  const order = ['<ScenarioCards', 'label="Diferencias contra"', '<ComparisonConclusion', '<NpvRanking', '<IndicatorLeaders',
    '<ScenarioProsCons', '<IndicatorRanges', '<ValueChain', '<ComparisonChart', '<MoreIndicators', '<DetailedReports']
    .map(mark => results.indexOf(mark));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), `order ${order}`);
  for (const section of ['ScenarioProsCons', 'IndicatorRanges', 'MoreIndicators']) {
    assert.match(results, new RegExp(`<${section} result=\\{result\\} names=\\{names\\} slots=\\{slots\\} base=\\{base\\} />`), section);
  }
  await assert.rejects(access(new URL('MetricBars.tsx', dir)), 'the bars were replaced by the ranges');
  assert.doesNotMatch(results, /MetricBars|key-indicators|Indicadores clave|more-indicators|KEY_METRICS|SECONDARY_METRICS/);
  await assert.rejects(access(new URL('ExecutiveSummary.tsx', dir)), 'the ranking card was replaced');
  assert.doesNotMatch(results, /ExecutiveSummary/);
  // «Lo más importante» left: the leaders, the pros and cons and the chain say all it said. The evolution has its own card.
  await assert.rejects(access(new URL('KeyFindings.tsx', dir)), '«Lo más importante» was removed');
  assert.doesNotMatch(results, /KeyFindings|Lo más importante|findings/);
  assert.doesNotMatch(results, /xl:grid-cols-\[minmax\(0,1fr\)_minmax\(0,1\.6fr\)\]/, 'the evolution no longer shares a row');
  // «Detalle completo» left once the Reportes module held its figures (taxes, operating hours, the flows per node).
  assert.doesNotMatch(results, /ComparisonDetails|DETAIL_METRICS|Detalle completo|StandingChip|gapText|groupMetrics|que el mejor/);
  assert.match(results, /<DetailedReports projectId=\{projectId\} comparisonId=\{comparisonId\} result=\{result\} \/>/);
  // The scenario chosen as base wears a neutral chip on its card.
  assert.match(await readFile(new URL('ScenarioCards.tsx', dir), 'utf8'), /base === s\.evaluationId && <span className=\{`[^`]*\$\{TONE_CLASSES\.muted\}`\}>Base<\/span>/);
});

// ---------------------------------------------------------------- phase 1b-2

// Node's ICU may or may not put a (narrow) space before «%».
const pct = (text) => nbsp(text).replace(/\s*%/g, ' %');
const withWorst = (row) => ({ ...row, worstEvaluationIds: row.values.filter(c => c.standing === 'WORST').map(c => c.evaluationId) });
const partial = (cell, availableRounds) => ({ ...cell, value: { ...cell.value, availableRounds } });
const itemsOf = (entry) => ({
  pros: entry.pros.map(i => [i.key, nbsp(i.difference.text), i.difference.tone, i.against]),
  cons: entry.cons.map(i => [i.key, nbsp(i.difference.text), i.difference.tone, i.against]),
  notCounted: entry.notCounted.map(n => [n.key, n.text]),
});
const prosConsResult = () => ({ ...thresholds,
  scenarios: [sc('a'), sc('b'), sc('c')],
  metrics: [
    withWorst(rowOf('NPV', 'CURRENCY', [probCell('a', 1000, 1, 'BEST', dist(300, 950, 1700, 1000)), probCell('b', 800, 2, 'MIDDLE', dist(200, 790, 1400, 800)),
      probCell('c', 500, 3, 'WORST', dist(-100, 480, 1100, 500))])),
    // 0,6 p.p. between the best and the last: not relevant, on no side.
    withWorst(rowOf('IRR', 'FRACTION', [cellOf('a', 0.205, 1, 'BEST'), cellOf('b', 0.2, 2, 'MIDDLE'), cellOf('c', 0.199, 3, 'WORST')])),
    withWorst(rowOf('SIMPLE_PAYBACK', 'YEARS', [cellOf('a', 5, 1, 'BEST'), cellOf('b', 7, 2, 'WORST'), cellOf('c', null, null, 'UNRANKED', 'NOT_RECOVERED_WITHIN_HORIZON')], 'LOWER_IS_BETTER')),
    // A tie at the top: both are the best.
    withWorst(rowOf('CAPEX', 'CURRENCY', [cellOf('a', 900, 3, 'WORST'), cellOf('b', 500, 1, 'BEST'), cellOf('c', 500, 1, 'BEST')], 'LOWER_IS_BETTER')),
    { ...rowOf('EXPORTED_VOLUME', 'SIMULATOR_UNIT', ['a', 'b', 'c'].map(id => cellOf(id, 7, 1, 'TIED'))), bestEvaluationIds: ['a', 'b', 'c'], relevant: false },
    rowOf('EVENTS', 'COUNT', ['a', 'b', 'c'].map(id => cellOf(id, null, null, 'UNRANKED', 'NON_CONVENTIONAL')), 'LOWER_IS_BETTER'),
  ],
});

test('«Ventajas y desventajas» without a base: the best (against the last) and the last (against the best), only with a relevant gap', () => {
  const { prosCons, prosConsByScenario, BEST_OF_EACH, NPV_P10, LEADER_INDICATORS } = resultApi;
  const result = prosConsResult();
  const [a, b, c] = prosConsByScenario(result, BEST_OF_EACH);
  assert.deepEqual([a, b, c].map(e => [e.evaluationId, e.isBase]), [['a', false], ['b', false], ['c', false]]);
  assert.deepEqual(itemsOf(a), {
    pros: [['NPV', '+USD 500', 'good', 'contra el último'], ['SIMPLE_PAYBACK', '−2 años', 'good', 'contra el último'], [NPV_P10, '+USD 400', 'good', 'contra el último']],
    cons: [['CAPEX', '+USD 400', 'bad', 'contra el mejor']],
    notCounted: [['EVENTS', 'No se puede calcular']],
  });
  // In the middle of the VAN: nothing; tied at the top of the CAPEX: an advantage, like the other winner.
  assert.deepEqual(itemsOf(b), {
    pros: [['CAPEX', '−USD 400', 'good', 'contra el último']],
    cons: [['SIMPLE_PAYBACK', '+2 años', 'bad', 'contra el mejor']],
    notCounted: [['EVENTS', 'No se puede calcular']],
  });
  // Without a payback: it counts neither for nor against, and says why («No se recupera» stays a result of its own).
  assert.deepEqual(itemsOf(c), {
    pros: [['CAPEX', '−USD 400', 'good', 'contra el último']],
    cons: [['NPV', '−USD 500', 'bad', 'contra el mejor'], [NPV_P10, '−USD 400', 'bad', 'contra el mejor']],
    notCounted: [['SIMPLE_PAYBACK', 'No se recupera en el horizonte'], ['EVENTS', 'No se puede calcular']],
  });
  // The item: the neutral name, the value (compact, with the full figure) and the group.
  assert.deepEqual([a.pros[0].label, nbsp(a.pros[0].value), nbsp(a.pros[0].valueTitle), a.pros[0].group], ['Valor que genera (VAN)', 'USD 1.000', 'USD 1.000,00', 'economic']);
  for (const entry of [a, b, c]) for (const item of [...entry.pros, ...entry.cons]) {
    assert.equal(item.label, LEADER_INDICATORS.find(i => i.key === item.key).label);
    assert.doesNotMatch(item.label + item.against, /\b(más|menos|mayor|menor)\b/i, 'a label that judges');
  }
  // A base that is gone reads as the best of each indicator.
  assert.deepEqual(itemsOf(prosCons(result, 'a', 'gone')), itemsOf(a));
});

test('«Ventajas y desventajas» against a chosen base: relevant differences against its value; the base has no list', () => {
  const { prosConsByScenario, NPV_P10 } = resultApi;
  const result = prosConsResult();
  const [a, b, c] = prosConsByScenario(result, 'b');
  assert.deepEqual([b.isBase, b.pros, b.cons, b.notCounted], [true, [], [], []]);
  // 0,5 p.p. of TIR is not relevant; 2 years of payback are; a CAPEX 80 % higher is against.
  assert.deepEqual(itemsOf(a), {
    pros: [['NPV', '+USD 200', 'good', 'contra la base'], ['SIMPLE_PAYBACK', '−2 años', 'good', 'contra la base'], [NPV_P10, '+USD 100', 'good', 'contra la base']],
    cons: [['CAPEX', '+USD 400', 'bad', 'contra la base']],
    notCounted: [['EVENTS', 'No se puede calcular']],
  });
  // Equal CAPEX: neither side.
  assert.deepEqual(itemsOf(c), {
    pros: [],
    cons: [['NPV', '−USD 300', 'bad', 'contra la base'], [NPV_P10, '−USD 300', 'bad', 'contra la base']],
    notCounted: [['SIMPLE_PAYBACK', 'No se recupera en el horizonte'], ['EVENTS', 'No se puede calcular']],
  });
  // A base without a value: nothing to measure against, and it is not the scenario's fault.
  const vsC = prosConsByScenario(result, 'c');
  assert.ok(!vsC[0].pros.concat(vsC[0].cons).some(i => i.key === 'SIMPLE_PAYBACK'));
  assert.ok(!vsC[0].notCounted.some(n => n.key === 'SIMPLE_PAYBACK'));
  // A small gap against the base (2 %) is left out.
  const close = { ...thresholds, scenarios: [sc('a'), sc('b')], metrics: [withWorst(rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 980, 2, 'WORST')]))] };
  assert.deepEqual(prosConsByScenario(close, 'b').map(itemsOf), [{ pros: [], cons: [], notCounted: [] }, { pros: [], cons: [], notCounted: [] }]);
  assert.deepEqual(prosConsByScenario(close, 'best').map(itemsOf), [{ pros: [], cons: [], notCounted: [] }, { pros: [], cons: [], notCounted: [] }]);
});

test('«Ventajas y desventajas» with two deterministic scenarios, all ties and different currencies', () => {
  const { prosConsByScenario, BEST_OF_EACH, NPV_P10 } = resultApi;
  // Two scenarios: one side each. A deterministic simulation has no P10, and does not list it as missing.
  const two = { ...thresholds, scenarios: [sc('a', { mode: 'DETERMINISTIC', rounds: 1 }), sc('b', { mode: 'DETERMINISTIC', rounds: 1 })],
    metrics: [withWorst(rowOf('NPV', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 500, 2, 'WORST')]))] };
  assert.deepEqual(prosConsByScenario(two, BEST_OF_EACH).map(itemsOf), [
    { pros: [['NPV', '+USD 500', 'good', 'contra el último']], cons: [], notCounted: [] },
    { pros: [], cons: [['NPV', '−USD 500', 'bad', 'contra el mejor']], notCounted: [] },
  ]);
  // Every scenario equal: no side at all.
  const tied = { ...thresholds, scenarios: [sc('a'), sc('b')],
    metrics: [{ ...rowOf('NPV', 'CURRENCY', [cellOf('a', 5, 1, 'TIED'), cellOf('b', 5, 1, 'TIED')]), relevant: false }] };
  assert.deepEqual(prosConsByScenario(tied, BEST_OF_EACH).map(itemsOf), [{ pros: [], cons: [], notCounted: [] }, { pros: [], cons: [], notCounted: [] }]);
  // Different currencies: the amounts do not count, the rates still do.
  const currencies = { ...thresholds, scenarios: [sc('a'), sc('b', { currency: 'ARS' })],
    metrics: [{ ...rowOf('NPV', 'CURRENCY', [cellOf('a', 5, null, 'NOT_COMPARABLE'), cellOf('b', 7, null, 'NOT_COMPARABLE')]), bestEvaluationIds: [], relevant: false },
      withWorst(rowOf('IRR', 'FRACTION', [cellOf('a', 0.2, 1, 'BEST'), cellOf('b', 0.1, 2, 'WORST')]))] };
  for (const base of [BEST_OF_EACH, 'b']) {
    const [a] = prosConsByScenario(currencies, base);
    assert.deepEqual(a.notCounted.map(n => [n.key, n.text]), [['NPV', 'No comparable'], [NPV_P10, 'No comparable']], base);
    assert.deepEqual(a.pros.map(i => [i.key, nbsp(i.difference.text)]), [['IRR', '+10 p.p.']], base);
  }
});

const rangesResult = () => ({ ...thresholds,
  scenarios: [sc('a'), sc('b'), sc('c', { mode: 'DETERMINISTIC', rounds: 1 })],
  metrics: [
    withWorst(rowOf('NPV', 'CURRENCY', [cellOf('a', 9, 1, 'BEST'), cellOf('b', 5, 2, 'MIDDLE'), cellOf('c', 1, 3, 'WORST')])),
    withWorst(rowOf('IRR', 'FRACTION', [probCell('a', 0.1, 2, 'WORST', dist(0.05, 0.1, 0.16, 0.1)), probCell('b', 0.2, 1, 'BEST', dist(0.12, 0.2, 0.3, 0.2)),
      cellOf('c', null, null, 'UNRANKED', 'NON_CONVENTIONAL')])),
    // The payback of the first one: 7 of its 10 rounds recover.
    withWorst(rowOf('SIMPLE_PAYBACK', 'YEARS', [partial(probCell('a', 6, 3, 'WORST', dist(5, 6, 8, 6)), 7), probCell('b', 4, 1, 'BEST', dist(3, 4, 5, 4)),
      cellOf('c', 5, 2, 'MIDDLE')], 'LOWER_IS_BETTER')),
    withWorst(rowOf('PRODUCED_VOLUME', 'SIMULATOR_UNIT', [cellOf('a', 12_000_000, 1, 'BEST'), cellOf('b', 10_000_000, 2, 'WORST'), cellOf('c', 11_000_000, 2, 'MIDDLE')])),
  ],
});

test('the range of each indicator: every indicator of the leaders but the VAN, best first, its scale with zero and its difference', () => {
  const { RANGE_INDICATORS, indicatorRanges, PAYBACK_BAND_NOTE, BEST_OF_EACH, rangeLabel, npvRanking } = resultApi;
  assert.deepEqual(RANGE_INDICATORS.map(i => [i.metric, i.group]), [['IRR', 'economic'], ['SIMPLE_PAYBACK', 'economic'], ['CAPEX', 'economic'],
    ['PRODUCED_VOLUME', 'operational'], ['EXPORTED_VOLUME', 'operational'], ['LOSSES', 'operational'], ['EVENTS', 'operational']]);
  assert.ok(RANGE_INDICATORS.every(i => !/\b(más|menos|mayor|menor)\b/i.test(i.label)));

  const ranges = indicatorRanges(rangesResult(), BEST_OF_EACH);
  // The VAN has its own box; indicators the result lacks are left out.
  assert.deepEqual(ranges.map(r => r.metric), ['IRR', 'SIMPLE_PAYBACK', 'PRODUCED_VOLUME']);
  const [irr, payback, produced] = ranges;
  assert.deepEqual([irr.label, irr.group, irr.unit, irr.comparable, irr.anyBand], ['Rentabilidad anual (TIR)', 'economic', 'FRACTION', true, true]);
  // Best first; the one without a TIR last, with why, and no range.
  assert.deepEqual(irr.rows.map(r => [r.evaluationId, r.value, r.status, r.range && r.range.low]), [['b', 0.2, 'AVAILABLE', 0.12], ['a', 0.1, 'AVAILABLE', 0.05], ['c', null, 'NON_CONVENTIONAL', null]]);
  assert.deepEqual(irr.rows.map(r => r.chip && [nbsp(r.chip.text), r.chip.tone]), [['El mejor', 'good'], ['−10 p.p.', 'bad'], null]);
  // The scale holds zero and every value drawn.
  assert.deepEqual([irr.scale.min, irr.scale.max], [0, 0.3]);
  assert.equal(irr.conditionalNote, null);
  // The payback's band comes from the rounds that recover only; the deterministic one has a single point.
  assert.equal(payback.conditionalNote, PAYBACK_BAND_NOTE);
  assert.deepEqual(payback.rows.map(r => [r.evaluationId, r.roundsNote, r.rounds, r.singleRound]),
    [['b', null, '10', false], ['c', null, '1 (sin variación)', true], ['a', 'Media de 7 de 10 rondas', '7 de 10', false]]);
  // Volumes: no band (deterministic cells), still one scale with zero.
  assert.deepEqual([produced.group, produced.anyBand, produced.scale.min, produced.scale.max], ['operational', false, 0, 12_000_000]);
  // Against a chosen base.
  const vsA = indicatorRanges(rangesResult(), 'a');
  assert.deepEqual(vsA[0].rows.map(r => r.chip && [nbsp(r.chip.text), r.chip.tone]), [['+10 p.p.', 'good'], ['Base', 'muted'], null]);
  assert.deepEqual(vsA[1].rows.map(r => r.chip && [nbsp(r.chip.text), r.chip.tone]), [['−2 años', 'good'], ['−1 año', 'good'], ['Base', 'muted']]);
  // The label of a range, in the indicator's unit; the VAN's rows say their rounds too.
  assert.equal(pct(rangeLabel('B', irr.rows[0].range, 'FRACTION')), 'B: media 20,00 %; 8 de cada 10 rondas entre 12,00 % y 30,00 %; mediana 20,00 %');
  assert.equal(nbsp(rangeLabel('C', payback.rows[1].range, 'YEARS')), 'C: 5 años, sin variación (una sola ronda)');
  // The VAN box shares the rows: a deterministic VAN says so in its rounds.
  assert.deepEqual(npvRanking(rangesResult(), BEST_OF_EACH).rows.map(r => [r.position, r.rounds]),
    [['1.º', '1 (sin variación)'], ['2.º', '1 (sin variación)'], ['3.º', '1 (sin variación)']]);
});

test('the range of an amount in different currencies has no common scale and no differences', () => {
  const { indicatorRanges } = resultApi;
  const result = { ...thresholds, scenarios: [sc('a'), sc('b', { currency: 'ARS' })],
    metrics: [{ ...rowOf('CAPEX', 'CURRENCY', [probCell('a', 5, null, 'NOT_COMPARABLE', dist(4, 5, 6, 5)), probCell('b', 7, null, 'NOT_COMPARABLE', dist(6, 7, 8, 7))], 'LOWER_IS_BETTER'), bestEvaluationIds: [] }] };
  for (const base of ['best', 'a']) {
    const [capex] = indicatorRanges(result, base);
    assert.deepEqual([capex.metric, capex.comparable, capex.scale], ['CAPEX', false, null]);
    assert.deepEqual(capex.rows.map(r => [r.evaluationId, r.value, r.chip]), [['a', 5, null], ['b', 7, null]], 'in the result order, without chips');
  }
});

test('«Más indicadores económicos»: ROI, ROE, recupero descontado, OPEX, ingresos y flujo neto, one row per scenario', () => {
  const { MORE_ECONOMIC_METRICS, moreIndicators, BEST_OF_EACH } = resultApi;
  assert.deepEqual(MORE_ECONOMIC_METRICS, ['ROI', 'ROE', 'DISCOUNTED_PAYBACK', 'OPEX', 'REVENUE', 'NET_CASH_FLOW']);
  const result = { ...thresholds, scenarios: [sc('a'), sc('b')],
    metrics: [
      withWorst(rowOf('ROI', 'FRACTION', [cellOf('a', 1.5, 1, 'BEST'), cellOf('b', 1.2, 2, 'WORST')])),
      rowOf('ROE', 'FRACTION', [cellOf('a', null, null, 'UNRANKED', 'NO_INVESTMENT'), cellOf('b', 0.1, null, 'UNRANKED')]),
      withWorst(rowOf('DISCOUNTED_PAYBACK', 'YEARS', [partial(probCell('a', 9, 2, 'WORST', dist(8, 9, 11, 9)), 6), probCell('b', 6, 1, 'BEST', dist(5, 6, 7, 6))], 'LOWER_IS_BETTER')),
      withWorst(rowOf('OPEX', 'CURRENCY', [cellOf('a', 1000, 1, 'BEST'), cellOf('b', 1020, 2, 'WORST')], 'LOWER_IS_BETTER')),
      { ...rowOf('NET_CASH_FLOW', 'CURRENCY', [cellOf('a', 50, null, 'NOT_COMPARABLE'), cellOf('b', 60, null, 'NOT_COMPARABLE')]), bestEvaluationIds: [] },
    ] };
  const table = moreIndicators(result, BEST_OF_EACH);
  // Only the indicators the result has, with their plain titles.
  assert.deepEqual(table.columns.map(c => c.label), ['Retorno sobre la inversión (ROI)', 'Retorno anual sobre el capital (ROE)', 'Recupero descontado',
    'Costos operativos (OPEX)', 'Flujo de caja neto']);
  assert.deepEqual(table.rows.map(r => r.evaluationId), ['a', 'b']);
  const cells = (row) => row.cells.map(c => [c.metric, pct(c.text), c.missing, c.chip && [nbsp(c.chip.text), c.chip.tone], c.note]);
  assert.deepEqual(cells(table.rows[0]), [
    ['ROI', '150,00 %', false, ['El mejor', 'good'], null],
    ['ROE', 'Sin inversión', true, null, null],
    ['DISCOUNTED_PAYBACK', '9 años', false, ['+3 años', 'bad'], 'Media de 6 de 10 rondas'],
    ['OPEX', 'USD 1.000', false, ['El mejor', 'good'], null],
    ['NET_CASH_FLOW', 'USD 50', false, null, 'No comparable'],
  ]);
  // A 2 % OPEX gap is grey; a ROI 30 p.p. lower is red.
  assert.deepEqual(cells(table.rows[1]).map(c => c[3]), [['−30 p.p.', 'bad'], null, ['El mejor', 'good'], ['+USD 20', 'muted'], null]);
  // Against a chosen base: the base reads «Base», the others their signed difference.
  const vsB = moreIndicators(result, 'b');
  assert.deepEqual(cells(vsB.rows[0]).map(c => c[3]), [['+30 p.p.', 'good'], null, ['+3 años', 'bad'], ['−USD 20', 'muted'], null]);
  // The base's own ROE is «Base»; the amounts in different currencies have no chip.
  assert.deepEqual(cells(vsB.rows[1]).map(c => c[3]), [['Base', 'muted'], ['Base', 'muted'], ['Base', 'muted'], ['Base', 'muted'], null]);
  // A ROE that cannot be worked out keeps its reason for the tooltip.
  const irrLike = moreIndicators({ ...result, metrics: [rowOf('ROE', 'FRACTION', [cellOf('a', null, null, 'UNRANKED', 'NUMERICAL_FAILURE'), cellOf('b', 0.1, null, 'UNRANKED')])] }, BEST_OF_EACH);
  assert.deepEqual([irrLike.rows[0].cells[0].text, irrLike.rows[0].cells[0].title], ['No se puede calcular', 'El cálculo numérico no llegó a un resultado.']);
  assert.deepEqual(moreIndicators({ ...result, metrics: [] }, BEST_OF_EACH).columns, []);
});

// ---------------------------------------------------------------- phase 1c

const flows = (input, losses) => ({ input, output: input == null ? null : input - (losses ?? 0), exported: null, losses, operatingHours: 8000, events: 1 });
const nodeRow = (nodeKey, nodeType, cells, name = nodeKey) => ({ nodeKey, name, nodeType, relevant: true,
  values: Object.entries(cells).map(([evaluationId, f]) => ({ evaluationId, present: f !== undefined, flows: f ?? null })) });
const chainResult = (nodes, findings = []) => ({ scenarios: [sc('a'), sc('b'), sc('c')], nodes, findings });
const NAMES_ABC = { a: 'Alfa', b: 'Beta', c: 'Gama' };
const laneOf = (lanes, id) => lanes.find(l => l.evaluationId === id);
const stageNodes = (lane, stage) => lane.stages.find(s => s.id === stage).nodes;

test('every node type of the catalogue has a chain stage, in the order the gas goes through them', async () => {
  const { CHAIN_STAGES, NODE_STAGES } = resultApi;
  assert.deepEqual(CHAIN_STAGES.map(s => s.label), ['Producción', 'Recolección', 'Tratamiento', 'Transporte', 'Compresión', 'Licuefacción', 'Despacho', 'Buques']);
  const { readFile } = await import('node:fs/promises');
  const types = [...(await readFile(new URL('../src/types/diagram.ts', import.meta.url), 'utf8'))
    .match(/export type NodeType =([^;]+);/)[1].matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
  assert.equal(types.length, 12);
  assert.deepEqual(types.filter(type => !NODE_STAGES[type]), [], 'a node type without a stage');
  assert.deepEqual([NODE_STAGES.PIPELINE, NODE_STAGES.PIPELINE_CONECTION], ['transport', 'transport']);
  assert.deepEqual([NODE_STAGES.GROUND_LIQUEFACTION_PLANT, NODE_STAGES.FLNG_UNIT], ['liquefaction', 'liquefaction']);
  assert.deepEqual([NODE_STAGES.SEAPORT_TERMINAL, NODE_STAGES.INDUSTRIAL_CONSUMPTION, NODE_STAGES.INTERNAL_CONSUMPTION], ['dispatch', 'dispatch', 'dispatch']);
  assert.equal(NODE_STAGES.LNG_CAMER, 'carriers');
});

test('a node loses its losses over its input; no input, no flows or no losses read «No hay dato», never zero', () => {
  const { lossRate, NO_DATA } = resultApi;
  assert.equal(lossRate(flows(200, 5)), 0.025);
  assert.equal(lossRate(flows(200, 0)), 0);
  assert.equal(lossRate(flows(0, 0)), null, 'nothing comes in');
  assert.equal(lossRate(flows(0, 3)), null);
  assert.equal(lossRate(flows(null, 3)), null);
  assert.equal(lossRate(flows(100, null)), null);
  assert.equal(lossRate(null), null);
  const [lane] = resultApi.valueChain({ scenarios: [sc('a')], nodes: [nodeRow('i', 'INDUSTRIAL_CONSUMPTION', { a: flows(0, 0) })], findings: [] }, NAMES_ABC);
  assert.equal(stageNodes(lane, 'dispatch')[0].loss, NO_DATA, 'a node that receives gas and got none');
  assert.equal(stageNodes(lane, 'dispatch')[0].topLoss, false);
  assert.equal(lane.summary, 'No hay dato de pérdidas en este escenario.');
});

test('the chain: one lane per scenario, every stage kept (empty ones too), nodes of a stage stacked in the result order', () => {
  const lanes = resultApi.valueChain(chainResult([
    nodeRow('w', 'WELL', { a: flows(1000, 4), b: flows(1000, 4), c: flows(1000, 4) }, 'Pozos'),
    nodeRow('p1', 'PIPELINE', { a: flows(900, 30), b: flows(900, 30), c: flows(900, 30) }, 'Gasoducto 1'),
    nodeRow('p2', 'PIPELINE_CONECTION', { a: flows(400, 8), b: flows(400, 8), c: flows(400, 8) }, 'Conexión'),
    nodeRow('ship', 'LNG_CAMER', { a: flows(300, 2), b: flows(300, 2), c: flows(300, 2) }, 'Buques'),
  ]), NAMES_ABC);
  assert.deepEqual(lanes.map(l => l.evaluationId), ['a', 'b', 'c']);
  const a = laneOf(lanes, 'a');
  assert.equal(a.stages.length, 8, 'a stage without nodes keeps its column');
  assert.deepEqual(a.stages.map(s => s.nodes.length), [1, 0, 0, 2, 0, 0, 0, 1]);
  assert.deepEqual(stageNodes(a, 'transport').map(n => n.name), ['Gasoducto 1', 'Conexión'], 'stacked in their stage');
  assert.equal(stageNodes(a, 'transport')[0].loss, '3,3\u00a0%', 'one decimal and a no-break space');
  assert.deepEqual(a.unstaged, []);
  // Only the largest share wears «Mayor pérdida», and the line under the name says where.
  assert.deepEqual(a.stages.flatMap(s => s.nodes).filter(n => n.topLoss).map(n => n.name), ['Gasoducto 1']);
  assert.equal(nbsp(a.summary), 'Pierde más en Gasoducto 1: 3,3 % de lo que le entra.');
});

test('«Mayor pérdida»: every node in a tie at the top, none when nothing is lost', () => {
  const tied = laneOf(resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [
    nodeRow('t', 'TREATMENT_PLANT', { a: flows(100, 2) }, 'Planta'),
    nodeRow('c', 'COMPRESSING_PLANT', { a: flows(50, 1) }, 'Compresora'),
    nodeRow('w', 'WELL', { a: flows(100, 1) }, 'Pozos'),
  ] }, NAMES_ABC), 'a');
  assert.deepEqual(tied.stages.flatMap(s => s.nodes).filter(n => n.topLoss).map(n => n.name), ['Planta', 'Compresora']);
  assert.equal(nbsp(tied.summary), 'Pierde más en Planta y Compresora: 2,0 % de lo que les entra.');
  const none = laneOf(resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [
    nodeRow('w', 'WELL', { a: flows(100, 0) }), nodeRow('g', 'GATHERING_NETWORK', { a: flows(100, 0) }),
  ] }, NAMES_ABC), 'a');
  assert.deepEqual(none.stages.flatMap(s => s.nodes).filter(n => n.topLoss), [], 'a loss of 0 is never the largest');
  assert.equal(none.summary, 'Ningún nodo pierde gas.');
});

test('a node in some chains only appears in those lanes, says which in plain words and never counts as zero', () => {
  const finding = { type: 'NODE_PARTIAL', evaluationIds: ['a', 'c'], metric: null, nodeKey: 'flng', relativeGap: null, message: 'Nodo «FLNG»: solo está en Alfa y Gama.' };
  const lanes = resultApi.valueChain(chainResult([
    nodeRow('w', 'WELL', { a: flows(100, 1), b: flows(100, 1), c: flows(100, 1) }),
    nodeRow('flng', 'FLNG_UNIT', { a: flows(80, 6), b: undefined, c: flows(80, 6) }, 'FLNG'),
    // No finding for this one: the presence of its cells tells.
    nodeRow('ship', 'LNG_CAMER', { a: undefined, b: flows(50, 1), c: undefined }, 'Buque'),
  ], [finding]), NAMES_ABC);
  assert.deepEqual(stageNodes(laneOf(lanes, 'a'), 'liquefaction').map(n => n.partial), ['Solo en la cadena de «Alfa» y «Gama»']);
  assert.deepEqual(stageNodes(laneOf(lanes, 'b'), 'liquefaction'), [], 'absent: not a node at zero');
  assert.deepEqual(stageNodes(laneOf(lanes, 'b'), 'carriers').map(n => n.partial), ['Solo en la cadena de «Beta»']);
  assert.equal(stageNodes(laneOf(lanes, 'a'), 'production')[0].partial, null, 'in every chain: no note');
  assert.equal(resultApi.partialNodeNote(['A', 'B', 'C']), 'Solo en la cadena de «A», «B» y «C»');
  // Under the box, short: in how many chains it is (`present` decides it when there is no finding); who has it goes to the tooltip.
  assert.deepEqual(stageNodes(laneOf(lanes, 'a'), 'liquefaction').map(n => n.presence), ['En 2 de 3 escenarios']);
  assert.deepEqual(stageNodes(laneOf(lanes, 'b'), 'carriers').map(n => n.presence), [null], 'in one chain only: no caption');
  assert.equal(stageNodes(laneOf(lanes, 'a'), 'production')[0].presence, null);
});

test('the presence caption, the empty stage and the loss of a node that never receives gas', async () => {
  const { presenceCaption, emptyStageText, NO_INPUT_NODE_TYPES, LOSS_NOT_APPLICABLE, NO_DATA, CHAIN_STAGES } = resultApi;
  assert.equal(presenceCaption(2, 3), 'En 2 de 3 escenarios');
  assert.equal(presenceCaption(7, 8), 'En 7 de 8 escenarios');
  assert.equal(presenceCaption(1, 3), null, 'in one scenario only: no «Solo en este escenario»');
  assert.doesNotMatch(resultApi.CHAIN_HELP, /Solo en este escenario/);
  assert.equal(presenceCaption(3, 3), null);
  assert.equal(presenceCaption(1, 1), null, 'one scenario: nothing to compare');
  assert.deepEqual(CHAIN_STAGES.map(s => emptyStageText(s.label)), ['No tiene producción', 'No tiene recolección', 'No tiene tratamiento',
    'No tiene transporte', 'No tiene compresión', 'No tiene licuefacción', 'No tiene despacho', 'No tiene buques']);
  // The types that never receive gas are those no connection of the editor's catalogue ends at: today only the well.
  const { readFile } = await import('node:fs/promises');
  const catalog = await readFile(new URL('../src/components/editor/nodeCatalog.ts', import.meta.url), 'utf8');
  const block = catalog.slice(catalog.indexOf('const PIPELINE_TARGETS'), catalog.indexOf('};', catalog.indexOf('export const ALLOWED_CONNECTIONS')));
  const targets = new Set([...block.matchAll(/'([A-Z_]+)'/g)].map(m => m[1]));
  const types = [...(await readFile(new URL('../src/types/diagram.ts', import.meta.url), 'utf8'))
    .match(/export type NodeType =([^;]+);/)[1].matchAll(/'([A-Z_]+)'/g)].map(m => m[1]);
  assert.equal(types.length, 12);
  assert.ok(types.every(t => catalog.includes(`type: '${t}'`)), 'every type is in the catalogue');
  assert.deepEqual([...NO_INPUT_NODE_TYPES], types.filter(t => !targets.has(t)));
  assert.deepEqual([...NO_INPUT_NODE_TYPES], ['WELL']);
  // Without an input a well «No aplica»; every other type «No hay dato»; with an input a well shows its loss.
  const [lane] = resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [
    nodeRow('w0', 'WELL', { a: flows(0, 0) }, 'Pozo sin entrada'), nodeRow('w1', 'WELL', { a: null }, 'Pozo sin flujos'),
    nodeRow('w2', 'WELL', { a: flows(200, 2) }, 'Pozo'), nodeRow('t', 'TREATMENT_PLANT', { a: flows(0, 0) }, 'Planta'),
    nodeRow('x', null, { a: null }, 'Viejo'),
  ] }, NAMES_ABC);
  assert.deepEqual(stageNodes(lane, 'production').map(n => n.loss), [LOSS_NOT_APPLICABLE, LOSS_NOT_APPLICABLE, '1,0\u00a0%']);
  assert.equal(stageNodes(lane, 'treatment')[0].loss, NO_DATA);
  assert.equal(lane.unstaged[0].loss, NO_DATA, 'an unknown type is not assumed to receive no gas');
  assert.equal(LOSS_NOT_APPLICABLE, 'No aplica');
});

test('a loss reads with one decimal and a no-break space, and its bar uses one scale for the whole comparison', () => {
  const { percentOneDecimal } = resultApi;
  assert.equal(percentOneDecimal(0.0679), '6,8\u00a0%');
  assert.equal(percentOneDecimal(0.1), '10,0\u00a0%');
  assert.equal(percentOneDecimal(0), '0,0\u00a0%');
  assert.equal(percentOneDecimal(0.00049), '0,0\u00a0%');
  assert.equal(percentOneDecimal(1), '100,0\u00a0%');
  assert.equal(percentOneDecimal(-0.015), '−1,5\u00a0%');
  assert.equal(percentOneDecimal(null), 'No disponible');
  // 10 % in «a» is the largest of the comparison: it fills the bar; 5 % in «b» is half of it, though it is the largest of «b».
  const lanes = resultApi.valueChain(chainResult([
    nodeRow('t', 'TREATMENT_PLANT', { a: flows(100, 10), b: flows(100, 5), c: flows(100, 2) }, 'Planta'),
    nodeRow('p', 'PIPELINE', { a: flows(100, 1), b: flows(100, 0), c: flows(0, 0) }, 'Gasoducto'),
  ]), NAMES_ABC);
  const bar = (id, stage) => stageNodes(laneOf(lanes, id), stage)[0].lossBar;
  const round = v => (v == null ? v : Math.round(v * 1000) / 1000);
  assert.deepEqual([bar('a', 'treatment'), bar('b', 'treatment'), bar('c', 'treatment')].map(round), [1, 0.5, 0.2]);
  assert.deepEqual([bar('a', 'transport'), bar('b', 'transport'), bar('c', 'transport')].map(round), [0.1, 0, null], 'no loss figure, no bar');
  assert.equal(stageNodes(laneOf(lanes, 'b'), 'treatment')[0].topLoss, true, '«Mayor pérdida» is still per scenario');
  // Nothing lost anywhere: every bar empty, never divided by zero.
  const none = resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [nodeRow('t', 'TREATMENT_PLANT', { a: flows(100, 0) })] }, NAMES_ABC);
  assert.equal(stageNodes(none[0], 'treatment')[0].lossBar, 0);
});

test('a node of an unknown or missing type is listed apart, never dropped; no nodes at all is said plainly', () => {
  const [lane] = resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [nodeRow('x', null, { a: flows(10, 1) }, 'Viejo'), nodeRow('y', 'NEW_TYPE', { a: flows(10, 0) }, 'Nuevo')] }, NAMES_ABC);
  assert.deepEqual(lane.unstaged.map(n => n.name), ['Viejo', 'Nuevo']);
  assert.ok(lane.stages.every(s => !s.nodes.length));
  const [empty] = resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [] }, NAMES_ABC);
  assert.equal(empty.summary, 'La simulación no guarda los nodos de este escenario.');
});

test('the chain box: compact cells of one height, chips on the border, label and value on one line, capacity with a bar, a dashed empty stage and the «i»', async () => {
  const { readFile } = await import('node:fs/promises');
  const chain = await readFile(new URL('../src/components/comparison/ValueChain.tsx', import.meta.url), 'utf8');
  assert.match(chain, /<h2 id="value-chain" className=\{'min-w-0 ' \+ blockHeading\}>/);
  assert.match(chain, /<span className="min-w-0 break-words">Dónde se limita la cadena de valor<\/span>/, 'the title is inside the toggle button');
  assert.match(chain, /<InfoPopover title="Cómo se calculan la pérdida y la capacidad">\{CHAIN_HELP\}<\/InfoPopover>/);
  assert.doesNotMatch(chain, /Qué parte de lo que le entra pierde cada nodo/, 'the reading subtitle went to the «i»');
  assert.match(resultApi.CHAIN_HELP, /^Cuánto de su capacidad usa cada nodo, etapa por etapa\. /);
  assert.match(resultApi.CHAIN_HELP, /Cada caja muestra el uso de capacidad de ese nodo: lo que procesa sobre lo máximo que podría procesar/);
  assert.match(resultApi.CHAIN_HELP, /una sola escala para toda la comparación, de 0 a 100 %/);
  assert.match(resultApi.CHAIN_HELP, /«Mayor uso» marca el nodo que más capacidad usa de cada escenario/);
  assert.match(resultApi.CHAIN_HELP, /La pérdida de cada nodo .* está en el texto que aparece al pasar el cursor por la caja/);
  assert.match(chain, /<h3 className=\{`\$\{subHeading\}/);
  assert.match(chain, /<SeriesMarker slot=/);
  assert.match(chain, /verticalColor\(resolved, /, 'the colour of the group (palette B), as the editor');
  assert.match(chain, /<NodeIcon type=/, 'a shape besides the colour');
  assert.match(chain, /role="img" aria-label=\{type \?\? 'Nodo'\}/, 'the type in words for a screen reader');
  assert.match(chain, /const tooltip = \[node\.name, type, byCapacity \? node\.lossText : null, node\.partial\]/, 'full name, type, loss and which scenarios in the tooltip');
  assert.match(chain, /\{byCapacity && <p className="sr-only">\{node\.lossText\}\.<\/p>\}/, 'the loss is also in the box\'s accessible name');
  // The grid: eight columns from 1280px, two from 768px, nothing stretched.
  assert.match(chain, /const STAGE_GRID = 'grid grid-cols-1 items-start gap-2 md:grid-cols-2 xl:grid-cols-8';/);
  assert.doesNotMatch(chain, /items-stretch|flex-1/, 'no cell stretches');
  assert.equal(chain.match(/h-full/g).length, 1, 'only the fill of the bar is as tall as its track');
  assert.match(chain, /xl:sr-only/, 'each stage names itself when the columns do not');
  // One minimum height for a box and an empty stage, per layout; the name on up to two lines; the caption right after the last figure.
  assert.match(chain, /capacity: 'min-h-\d+ md:min-h-\d+ xl:min-h-\d+',\s+loss: 'min-h-26 md:min-h-23 xl:min-h-30',\s+lossWithCapacity: 'min-h-31 md:min-h-28 xl:min-h-39',/, 'a minimum per kind of scenario: with capacity, loss only, loss and capacity');
  assert.match(chain, /const minHeight = lane\.mode === 'capacity' \? MIN_HEIGHT\.capacity : lane\.capacityHidden \? MIN_HEIGHT\.loss : MIN_HEIGHT\.lossWithCapacity;/);
  assert.doesNotMatch(chain, /NODE_MIN_HEIGHT/, 'no minimum shared by every scenario');
  assert.match(chain, /\$\{minHeight\} flex items-center justify-center rounded-control border border-dashed border-ink-200/);
  assert.match(chain, /\{emptyStageText\(stage\.label\)\}/);
  assert.match(chain, /line-clamp-2 min-w-0 break-words text-xs font-medium text-ink-800 xl:min-h-8/);
  assert.match(chain, /\{node\.presence && <p className="break-words text-xs text-ink-500">\{node\.presence\}<\/p>\}/, 'the caption follows the figures');
  assert.doesNotMatch(chain, /mt-auto|flex-grow|grow\b/, 'nothing pushes the caption to the bottom');
  assert.doesNotMatch(chain, /invisible/, 'no band reserved for the chips');
  // The chips sit on the border, out of the flow, only when they apply; «Saturado» on the bottom border of a narrow box.
  assert.match(chain, /const top = node\.topUse \? TOP_USE : node\.topLoss \? TOP_LOSS : null;/);
  assert.match(chain, /\{top && <ScenarioStatusChip label=\{top\} tone="neutral"\s+className="absolute -top-2\.5 left-1 /);
  assert.match(chain, /\{node\.capacity\.saturated && <ScenarioStatusChip label=\{SATURATED\} tone="warn"\s+className="absolute -bottom-2\.5 right-1 [^"]*@min-\[14rem\]:-top-2\.5 @min-\[14rem\]:bottom-auto"/);
  assert.match(chain, /max-w-\[calc\(100%-0\.5rem\)\] truncate/, 'a chip that does not fit is cut, never overflows');
  assert.match(chain, /node\.capacity\.saturated \? 'border-warn-700 bg-warn-50' : top \? 'border-ink-800 bg-surface' : 'border-ink-200 bg-surface'/);
  assert.match(chain, /rounded-control border px-2 py-2\.5/, 'smaller padding');
  assert.match(chain, /li key=\{stage\.id\} className="flex min-w-0 flex-col gap-5"/, 'the chips of stacked boxes do not touch');
  // The figures, and a 4px decorative bar under the loss; the capacity left out of a lane without any capacity figure.
  assert.match(chain, /\{byCapacity \? <Figure label=\{CAPACITY\} value=\{node\.capacityText\} strong=\{node\.capacity\.state === 'measured'\} bar=\{node\.useBar \?\? 0\}\s+barTone=\{node\.capacity\.saturated \? 'bg-warn-700' : 'bg-brand-600'\} \/>/, 'one line of data: capacity and its bar, amber when saturated');
  assert.match(chain, /<Figure label="Pérdida" value=\{node\.loss\} strong=\{node\.lossRate != null\} bar=\{node\.lossBar \?\? 0\} barTone="bg-brand-600" \/>/, 'a scenario without capacity keeps the loss');
  // The fill is never the grey of a disabled bar (it was `bg-ink-500`, which at 100 % read as an empty track).
  assert.match(chain, /className=\{`h-full rounded-full \$\{barTone\}`\}/);
  assert.doesNotMatch(chain, /rounded-full bg-ink-500/);
  assert.match(chain, /\{showCapacity && <Figure label=\{CAPACITY\} value=\{node\.capacityText\}/);
  assert.match(chain, /showCapacity=\{!lane\.capacityHidden\}/);
  assert.equal(chain.match(/label="Pérdida"/g).length, 1, 'the loss line exists only in the older box');
  assert.match(chain, /aria-hidden="true" className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink-100/);
  assert.match(chain, /flex flex-wrap items-baseline justify-between gap-x-2/, 'label left, value right, one line when it fits');
  assert.match(chain, /@container relative /);
  assert.match(chain, /<dd className=\{`ml-auto whitespace-nowrap /, 'a value never breaks');
  assert.match(chain, /\{lane\.capacityNoData && <p className="mt-1 text-sm text-ink-500">\{CAPACITY_NO_DATA_HELP\}<\/p>\}/);
  assert.match(chain, /Otros nodos/);
  assert.doesNotMatch(chain, /text-\[(10|11|13|15|17)px\]|text-(xl|2xl)/, 'sizes outside the scale');
});

test('capacity: input over capacity for the types with a throughput limit; «No aplica», «Sin dato» and «Sin capacidad» otherwise', () => {
  const { capacityUsage, SATURATION_THRESHOLD, CAPACITY_NODE_TYPES, CHAIN_HELP } = resultApi;
  const limited = (capacity, capacityUse) => ({ ...flows(100, 1), capacity, capacityUse });
  assert.equal(SATURATION_THRESHOLD, 0.95);
  assert.deepEqual([...CAPACITY_NODE_TYPES].sort(), ['COMPRESSING_PLANT', 'FLNG_UNIT', 'GATHERING_NETWORK', 'GROUND_LIQUEFACTION_PLANT',
    'PIPELINE', 'PIPELINE_CONECTION', 'TREATMENT_PLANT']);
  const measured = capacityUsage('PIPELINE', limited(120, 0.83));
  assert.deepEqual([measured.state, measured.use, measured.saturated], ['measured', 0.83, false]);
  assert.match(nbsp(measured.text), /^83,00 ?%$/);
  // The threshold itself is «Saturado»; just under it is not.
  assert.equal(capacityUsage('FLNG_UNIT', limited(100, 0.95)).saturated, true);
  assert.equal(capacityUsage('TREATMENT_PLANT', limited(100, 0.9499)).saturated, false);
  assert.equal(capacityUsage('GATHERING_NETWORK', limited(100, 1)).saturated, true);
  // Wells, carriers, terminals and consumptions: their «maximum» is not a capacity.
  for (const type of ['WELL', 'LNG_CAMER', 'SEAPORT_TERMINAL', 'INDUSTRIAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', null, 'NEW_TYPE']) {
    assert.deepEqual(capacityUsage(type, limited(100, 0.99)), { state: 'notApplicable', use: null, text: 'No aplica', saturated: false }, String(type));
  }
  // A simulation saved before the field: null or absent, never zero.
  for (const old of [flows(100, 1), limited(null, null), null]) {
    assert.deepEqual(capacityUsage('COMPRESSING_PLANT', old), { state: 'noData', use: null, text: 'Sin dato', saturated: false });
  }
  assert.deepEqual(capacityUsage('PIPELINE', limited(0, null)), { state: 'none', use: null, text: 'Sin capacidad', saturated: false });
  assert.match(CHAIN_HELP, /lo que procesa sobre lo máximo que podría procesar/);
  assert.match(CHAIN_HELP, /recolección, tratamiento, compresión, gasoductos y sus conexiones, y licuefacción/);
  assert.match(CHAIN_HELP, /«Saturado» marca los que usan 95 % o más/);
});

test('the chain carries each node\'s capacity and says once per lane when a simulation predates it', () => {
  const lanes = resultApi.valueChain(chainResult([
    nodeRow('w', 'WELL', { a: flows(200, 1), b: flows(200, 1), c: flows(200, 1) }, 'Pozos'),
    nodeRow('p', 'PIPELINE', { a: { ...flows(100, 1), capacity: 100, capacityUse: 0.97 }, b: { ...flows(100, 1), capacity: 200, capacityUse: 0.5 },
      c: flows(100, 1) }, 'Gasoducto'),
  ]), NAMES_ABC);
  const pipe = id => stageNodes(laneOf(lanes, id), 'transport')[0].capacity;
  assert.deepEqual([pipe('a').saturated, pipe('b').saturated, pipe('c').state], [true, false, 'noData']);
  assert.equal(stageNodes(laneOf(lanes, 'a'), 'production')[0].capacity.text, 'No aplica');
  assert.deepEqual(lanes.map(l => l.capacityNoData), [false, false, true]);
  // The «Capacidad» line is left out only where no node has a figure and some are «Sin dato» (here «c»: the well is «No aplica»).
  assert.deepEqual(lanes.map(l => l.capacityHidden), [false, false, true]);
  const old = resultApi.valueChain(chainResult([nodeRow('p', 'PIPELINE', { a: flows(100, 1), b: flows(100, 1), c: flows(100, 1) }, 'Gasoducto')]), NAMES_ABC);
  assert.deepEqual(old.map(l => l.capacityHidden), [true, true, true]);
  const fresh = resultApi.valueChain(chainResult([nodeRow('w', 'WELL', { a: flows(100, 1), b: flows(100, 1), c: flows(100, 1) }, 'Pozos')]), NAMES_ABC);
  assert.deepEqual(fresh.map(l => [l.capacityNoData, l.capacityHidden]), [[false, false], [false, false], [false, false]], 'only «No aplica»: nothing to explain');
  assert.equal(resultApi.CAPACITY_NO_DATA_HELP, '«Sin dato» en capacidad: esta simulación es anterior a este dato. Volvé a simular para verlo.');
  // A lane with a measured use shows capacity (no «Mayor pérdida»); the one with none keeps the loss.
  assert.deepEqual(lanes.map(l => l.mode), ['capacity', 'capacity', 'loss']);
  assert.deepEqual(lanes.map(l => l.stages.flatMap(s => s.nodes).filter(n => n.topLoss).map(n => n.name)), [[], [], ['Gasoducto']]);
  assert.deepEqual(lanes.map(l => l.stages.flatMap(s => s.nodes).filter(n => n.topUse).map(n => n.name)), [['Gasoducto'], ['Gasoducto'], []]);
});

const withCapacity = (input, losses, capacity, use) => ({ ...flows(input, losses), capacity, capacityUse: use });
const usesOf = lane => [...lane.stages.flatMap(s => s.nodes), ...lane.unstaged];

test('the box shows the capacity with one decimal and a bar on the 0–100 % scale; the loss goes to the title; «No aplica» has no figure', () => {
  const lanes = resultApi.valueChain(chainResult([
    nodeRow('w', 'WELL', { a: flows(1000, 4), b: flows(1000, 4), c: flows(1000, 4) }, 'Pozos'),
    nodeRow('p', 'PIPELINE', { a: withCapacity(100, 8, 200, 0.445), b: withCapacity(100, 8, 100, 1.2), c: withCapacity(100, 8, 100, 0.3) }, 'Gasoducto'),
    nodeRow('i', 'INDUSTRIAL_CONSUMPTION', { a: flows(0, 0), b: flows(0, 0), c: flows(0, 0) }, 'Consumo'),
  ]), NAMES_ABC);
  const [pipe] = stageNodes(laneOf(lanes, 'a'), 'transport');
  assert.equal(pipe.capacityText, '44,5\u00a0%', 'one decimal and a no-break space, the screen\'s formatter');
  assert.equal(pipe.useBar, 0.445);
  assert.equal(stageNodes(laneOf(lanes, 'b'), 'transport')[0].useBar, 1, 'past 100 % the bar is full');
  assert.equal(stageNodes(laneOf(lanes, 'b'), 'transport')[0].capacityText, '120,0\u00a0%', 'the number is not cut');
  const [well] = stageNodes(laneOf(lanes, 'a'), 'production');
  assert.deepEqual([well.capacityText, well.useBar], ['No aplica', null]);
  // The loss: in the title, with «de lo que le entra»; «No hay dato» and «No aplica» keep their word.
  assert.equal(pipe.lossText.replace(/\u00a0/g, ' '), 'Pérdida: 8,0 % de lo que le entra');
  assert.equal(well.lossText.replace(/\u00a0/g, ' '), 'Pérdida: 0,4 % de lo que le entra');
  assert.equal(stageNodes(laneOf(lanes, 'a'), 'dispatch')[0].lossText, 'Pérdida: No hay dato');
  const noInput = resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes: [nodeRow('w', 'WELL', { a: flows(0, 0) }, 'Pozo')] }, NAMES_ABC);
  assert.equal(stageNodes(noInput[0], 'production')[0].lossText, 'Pérdida: No aplica');
  // The loss bar belongs to the older box only.
  assert.equal(pipe.lossBar, null);
});

test('«Mayor uso»: the largest use of capacity of each scenario, decided on the use as shown; a tie or no measured node highlights none', () => {
  const laneA = nodes => laneOf(resultApi.valueChain({ scenarios: [sc('a')], findings: [], nodes }, NAMES_ABC), 'a');
  const topNames = lane => usesOf(lane).filter(n => n.topUse).map(n => n.name);
  const one = laneA([
    nodeRow('g', 'GATHERING_NETWORK', { a: withCapacity(100, 1, 100, 0.6) }, 'Recolección'),
    nodeRow('t', 'TREATMENT_PLANT', { a: withCapacity(100, 9, 100, 0.78) }, 'Planta'),
    nodeRow('w', 'WELL', { a: flows(100, 20) }, 'Pozos'),
  ]);
  assert.equal(one.mode, 'capacity');
  assert.deepEqual(topNames(one), ['Planta'], 'the largest use, not the largest loss');
  assert.equal(nbsp(one.summary), 'Mayor uso de capacidad en Planta: 78,0 %.');
  assert.deepEqual(usesOf(one).filter(n => n.topLoss), [], '«Mayor pérdida» does not exist where the capacity is shown');
  // Two nodes that read the same with one decimal (78,04 % and 77,96 % are both «78,0 %») tie: none is highlighted.
  const tied = laneA([
    nodeRow('t', 'TREATMENT_PLANT', { a: withCapacity(100, 1, 100, 0.7804) }, 'Planta'),
    nodeRow('c', 'COMPRESSING_PLANT', { a: withCapacity(100, 1, 100, 0.7796) }, 'Compresora'),
  ]);
  assert.deepEqual(topNames(tied), []);
  assert.equal(nbsp(tied.summary), 'Mayor uso de capacidad en Planta y Compresora: 78,0 %.');
  // One that reads differently wins even by a hair of the shown figure.
  assert.deepEqual(topNames(laneA([
    nodeRow('t', 'TREATMENT_PLANT', { a: withCapacity(100, 1, 100, 0.781) }, 'Planta'),
    nodeRow('c', 'COMPRESSING_PLANT', { a: withCapacity(100, 1, 100, 0.779) }, 'Compresora'),
  ])), ['Planta']);
  // Only nodes with a measured figure: «No aplica», «Sin dato» and «Sin capacidad» never compete.
  const mixed = laneA([
    nodeRow('g', 'GATHERING_NETWORK', { a: withCapacity(100, 1, 100, 0.2) }, 'Recolección'),
    nodeRow('t', 'TREATMENT_PLANT', { a: flows(100, 1) }, 'Planta sin dato'),
    nodeRow('p', 'PIPELINE', { a: withCapacity(100, 1, 0, null) }, 'Gasoducto sin capacidad'),
    nodeRow('s', 'SEAPORT_TERMINAL', { a: flows(100, 1) }, 'Terminal'),
  ]);
  assert.deepEqual(topNames(mixed), ['Recolección']);
  // A use of 0 is never the largest.
  const idle = laneA([nodeRow('g', 'GATHERING_NETWORK', { a: withCapacity(100, 1, 100, 0) }, 'Recolección')]);
  assert.equal(idle.mode, 'capacity');
  assert.deepEqual(topNames(idle), []);
  assert.equal(idle.summary, 'Ningún nodo usa su capacidad.');
  // «Saturado» keeps its threshold and its own chip, apart from «Mayor uso»; one node can wear both.
  const both = laneA([nodeRow('p', 'PIPELINE', { a: withCapacity(100, 1, 100, 0.97) }, 'Gasoducto')]);
  assert.deepEqual([both.stages.find(s => s.id === 'transport').nodes[0].topUse, both.stages.find(s => s.id === 'transport').nodes[0].capacity.saturated], [true, true]);
  assert.equal(resultApi.TOP_USE, 'Mayor uso');
});

test('a scenario without any capacity figure keeps the older box: «Pérdida» with its bar, «Mayor pérdida» and «Pierde más en», next to ones with capacity', () => {
  const lanes = resultApi.valueChain(chainResult([
    nodeRow('t', 'TREATMENT_PLANT', { a: withCapacity(100, 10, 100, 0.5), b: withCapacity(100, 10, 100, 0.6), c: flows(100, 10) }, 'Planta'),
    nodeRow('p', 'PIPELINE', { a: withCapacity(100, 2, 100, 0.9), b: withCapacity(100, 2, 100, 0.8), c: flows(100, 2) }, 'Gasoducto'),
  ]), NAMES_ABC);
  assert.deepEqual(lanes.map(l => l.mode), ['capacity', 'capacity', 'loss']);
  assert.equal(nbsp(laneOf(lanes, 'a').summary), 'Mayor uso de capacidad en Gasoducto: 90,0 %.');
  assert.equal(nbsp(laneOf(lanes, 'c').summary), 'Pierde más en Planta: 10,0 % de lo que le entra.');
  const old = usesOf(laneOf(lanes, 'c'));
  assert.deepEqual(old.filter(n => n.topLoss).map(n => n.name), ['Planta']);
  assert.deepEqual(old.filter(n => n.topUse), []);
  assert.deepEqual(old.map(n => n.useBar), [null, null]);
  // Its loss bars use their own scale: the loss of the lanes with capacity (not shown) does not shrink them.
  assert.deepEqual(old.map(n => Math.round(n.lossBar * 1000) / 1000), [1, 0.2]);
  assert.deepEqual(usesOf(laneOf(lanes, 'a')).map(n => n.lossBar), [null, null]);
  assert.deepEqual(lanes.map(l => l.capacityNoData), [false, false, true]);
});

test('«Evolución año por año»: four tabs, the cumulative cash flow first, an empty state without yearly data', () => {
  const { SERIES_FIELDS, hasAnnualData } = resultApi;
  assert.deepEqual(SERIES_FIELDS.map(f => [f.field, f.tab, f.unit]), [
    ['cumulativeCashFlow', 'Recupero de la inversión', 'CURRENCY'], ['cashFlow', 'Flujo de caja anual', 'CURRENCY'],
    ['producedVolume', 'Volumen producido', 'SIMULATOR_UNIT'], ['exportedVolume', 'Volumen exportado', 'SIMULATOR_UNIT']]);
  assert.match(SERIES_FIELDS[0].description, /Donde la línea cruza el cero, se recuperó lo invertido\./);
  assert.equal(hasAnnualData([]), false);
  assert.equal(hasAnnualData([{ points: [] }, { points: [{ year: 2027, cashFlow: null, cumulativeCashFlow: null, producedVolume: null, exportedVolume: null }] }]), false);
  assert.equal(hasAnnualData([{ points: [{ year: 2027, cashFlow: null, cumulativeCashFlow: null, producedVolume: 3, exportedVolume: null }] }]), true);
});

test('the names at the end of the lines never overlap, stay near their line and inside the chart', () => {
  const { placeEndLabels, wrapName } = resultApi;
  // Apart enough: each one where its line ends (centred on it).
  assert.deepEqual(placeEndLabels([{ id: 'a', y: 50, lines: 1 }, { id: 'b', y: 200, lines: 1 }], 0, 300, 16), { a: 42, b: 192 });
  // Eight lines ending at the same value: stacked, 2px apart, in order, none above the top nor under the bottom.
  const eight = Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, y: 280, lines: i % 2 ? 2 : 1 }));
  const tops = placeEndLabels(eight, 0, 300, 16);
  const boxes = eight.map(l => ({ top: tops[l.id], bottom: tops[l.id] + l.lines * 16 })).sort((x, y) => x.top - y.top);
  boxes.forEach((box, i) => { if (i) assert.ok(box.top >= boxes[i - 1].bottom, `overlap ${JSON.stringify(boxes)}`); });
  assert.ok(boxes[0].top >= 0 && boxes.at(-1).bottom <= 300, JSON.stringify(boxes));
  assert.deepEqual(placeEndLabels([], 0, 300, 16), {});
  // Names break between words, never inside one.
  assert.deepEqual(wrapName('Ampliación del gasoducto', 20), ['Ampliación del', 'gasoducto']);
  assert.deepEqual(wrapName('Supercalifragilísticoespialidoso', 20), ['Supercalifragilísticoespialidoso']);
});

test('the evolution chart: one card with its tabs, names at the end of the lines in 12px ink, the legend and the table of values', async () => {
  const { readFile } = await import('node:fs/promises');
  const chart = await readFile(new URL('../src/components/comparison/ComparisonChart.tsx', import.meta.url), 'utf8');
  assert.match(chart, /<h2 id="year-evolution" className=\{blockHeading\}>Evolución año por año<\/h2>/);
  assert.match(chart, /segmentGroupClasses\(\)/);
  assert.match(chart, /segmentClasses\(field === f\.field\)\}>\{f\.tab\}/);
  assert.match(chart, /className="fill-ink-700 text-xs"/, 'the names at the end: 12px, an ink fill');
  assert.match(chart, /placeEndLabels\(/);
  assert.match(chart, /aria-label="Referencias"/, 'the legend with the shapes stays');
  assert.match(chart, /Ver la tabla de valores/);
  assert.match(chart, /Las simulaciones no guardan datos año por año\./);
  assert.match(chart, /volume && <InfoPopover title="Unidades del simulador">\{SIMULATOR_UNIT_HELP\}<\/InfoPopover>/);
  // Drawn at its real width: no viewBox stretched over the page, so 12px is 12px.
  assert.match(chart, /viewBox=\{`0 0 \$\{width\} \$\{height\}`\}/);
  assert.doesNotMatch(chart, /text-\[(10|11|13|15|17)px\]|font-size/);
});

test('«Reportes detallados»: the four reports of the mockup as informative cards, and one «Ir a Reportes» link next to the title', async () => {
  assert.equal(resultApi.DETAILED_REPORTS, undefined, 'the cards are the sections of the Reportes module (utils/reports.ts)');
  assert.equal(resultApi.COMING_SOON, undefined);
  const { readFile } = await import('node:fs/promises');
  const reports = await readFile(new URL('../src/components/comparison/DetailedReports.tsx', import.meta.url), 'utf8');
  assert.match(reports, /<h2 id="detailed-reports" className=\{blockHeading\}>Reportes detallados<\/h2>/);
  assert.match(reports, /COMPARISON_REPORT_SECTIONS\.map\(/);
  // One link for the block, next to its title: a saved comparison by its id; an unsaved one by the preview id, carried in the navigation state.
  assert.equal(reports.match(/<ActionLink\b/g)?.length, 1, 'one link, not one per card');
  assert.match(reports, /<ActionLink to=\{reportsPath\(projectId, 'comparisons', \{ \[REPORT_QUERY\.comparison\]: comparisonId \?\? PREVIEW_ID \}\)\}\s+state=\{comparisonId \? undefined : \{ result \}\}>\s+Ir a Reportes\s+<\/ActionLink>/);
  // The cards stay informative: nothing to click inside them.
  const cards = reports.slice(reports.indexOf('<ul'));
  assert.match(cards, /<h3 className=\{subHeading\}>\{report\.title\}<\/h3>/);
  assert.doesNotMatch(cards, /<Link|<ActionLink|href=|tabIndex|onClick/, 'not clickable, not focusable');
  assert.doesNotMatch(reports, /Próximamente|COMING_SOON|ScenarioStatusChip/);
  const nav = await readFile(new URL('../src/components/layout/navItems.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(nav, /availability: 'soon'/, 'Reportes has its route');
  assert.match(nav, /label: 'Reportes',\s+icon: <ReportIcon \/>,\s+matchPattern: REPORTS_PATTERN,\s+requires: 'scenarioReports',/);
});

test('a difference and every figure of the screen write negatives with the minus sign, never a hyphen', () => {
  const { signedDifference, MINUS } = resultApi;
  assert.equal(MINUS, '−');
  assert.equal(signedDifference('FRACTION', -0.015), `${MINUS}1,5 p.p.`);
  assert.ok(!nbsp(resultApi.compactMetric('CURRENCY', -2_000_000, 'USD')).includes('-'));
});

// ---------------------------------------------------------------- potential bottlenecks

const used = (use, input = 100) => ({ ...flows(input, 1), capacity: use == null ? null : input / use, capacityUse: use });
const bottlenecksOf = (nodes, names = NAMES_ABC) => resultApi.bottlenecks(resultApi.valueChain(chainResult(nodes), names));
const bottleneckOf = (list, id) => list.find(l => l.evaluationId === id);

test('bottlenecks: «Al límite» lists every node at 100 % or more, «Cerca del límite» the ones from 95 % to under 100 %, highest first, none twice', () => {
  const list = bottlenecksOf([
    nodeRow('g', 'GATHERING_NETWORK', { a: used(1.0), b: used(0.5), c: used(0.96) }, 'Recolección'),
    nodeRow('t', 'TREATMENT_PLANT', { a: used(1.2), b: used(0.95), c: used(0.99) }, 'Tratamiento'),
    nodeRow('p', 'PIPELINE', { a: used(0.97), b: used(0.9499), c: used(1.0) }, 'Gasoducto'),
  ]);
  const a = bottleneckOf(list, 'a');
  assert.equal(a.state, 'groups');
  assert.deepEqual(a.atLimit.map(n => n.name), ['Tratamiento', 'Recolección'], 'highest use first');
  assert.deepEqual(a.nearLimit.map(n => n.name), ['Gasoducto']);
  assert.deepEqual(a.atLimit.map(n => [n.stage, nbsp(n.text)]), [['Tratamiento', '120,0 %'], ['Recolección', '100,0 %']], 'stage from the type, one decimal');
  assert.deepEqual(bottleneckOf(list, 'b').nearLimit.map(n => nbsp(n.text)), ['95,0 %'], 'the threshold itself is «Cerca del límite»; 94,99 % is not');
  assert.deepEqual(bottleneckOf(list, 'b').atLimit, []);
  const c = bottleneckOf(list, 'c');
  assert.deepEqual(c.nearLimit.map(n => n.name), ['Tratamiento', 'Recolección'], 'highest first');
  assert.deepEqual(c.atLimit.map(n => n.name), ['Gasoducto']);
  assert.ok(a.atLimit.every(n => !a.nearLimit.some(m => m.nodeKey === n.nodeKey)), 'no node in both groups');
});

test('bottlenecks: a use that is written 100,0 % is «Al límite», never «Cerca del límite»', () => {
  const [a] = bottlenecksOf([nodeRow('p', 'PIPELINE', { a: used(0.99996) }, 'Gasoducto')]);
  assert.deepEqual([a.atLimit.length, a.nearLimit.length], [1, 0]);
  assert.equal(nbsp(a.atLimit[0].text), '100,0 %');
});

test('bottlenecks: «Cerca del límite» keeps the 7 highest; «Al límite» has no cap', () => {
  const near = Array.from({ length: 10 }, (_, i) => nodeRow(`n${i}`, 'PIPELINE', { a: used(0.95 + i * 0.004) }, `Tramo ${i}`));
  const full = Array.from({ length: 9 }, (_, i) => nodeRow(`f${i}`, 'COMPRESSING_PLANT', { a: used(1 + i * 0.1) }, `Compresora ${i}`));
  const [a] = bottlenecksOf([...near, ...full]);
  assert.equal(a.nearLimit.length, 7);
  assert.deepEqual(a.nearLimit.map(n => n.name), ['Tramo 9', 'Tramo 8', 'Tramo 7', 'Tramo 6', 'Tramo 5', 'Tramo 4', 'Tramo 3']);
  assert.equal(a.atLimit.length, 9);
  assert.equal(resultApi.NEAR_LIMIT_MAX, 7);
});

test('bottlenecks: no node reaches 95 % says so; «No aplica», «Sin capacidad» and «Sin dato» nodes never enter a group', () => {
  const list = bottlenecksOf([
    nodeRow('w', 'WELL', { a: used(1.5), b: used(0.4), c: used(0.4) }, 'Pozos'),
    nodeRow('s', 'SEAPORT_TERMINAL', { a: used(2), b: used(0.4), c: used(0.4) }, 'Terminal'),
    nodeRow('p', 'PIPELINE', { a: { ...flows(100, 1), capacity: 0, capacityUse: null }, b: used(0.4), c: used(null) }, 'Gasoducto'),
  ]);
  const a = bottleneckOf(list, 'a');
  assert.deepEqual([a.state, a.atLimit, a.nearLimit], ['none', [], []], '«No aplica» (a well, a terminal) and «Sin capacidad» are left out');
  assert.equal(bottleneckOf(list, 'b').state, 'none');
  assert.equal(bottleneckOf(list, 'c').state, 'noData', 'a simulation from before the figure');
  assert.equal(resultApi.BOTTLENECKS_NONE, 'Ningún nodo llega al 95 % de su capacidad');
  assert.equal(resultApi.BOTTLENECKS_NO_DATA, 'Sin dato: esta simulación es anterior a este dato. Volvé a simular para verlo.');
});

test('bottlenecks: one entry per scenario in the chain\'s order; a scenario without nodes says so; a node in some chains only counts where it is', () => {
  const list = bottlenecksOf([nodeRow('p', 'PIPELINE', { a: used(1.1), b: undefined, c: used(0.5) }, 'Gasoducto')]);
  assert.deepEqual(list.map(l => l.evaluationId), ['a', 'b', 'c']);
  assert.equal(bottleneckOf(list, 'b').state, 'noNodes');
  assert.equal(bottleneckOf(list, 'a').atLimit.length, 1);
  const [unknown] = bottlenecksOf([nodeRow('x', 'NEW_TYPE', { a: used(1.0) }, 'Nuevo')]);
  assert.equal(unknown.state, 'none', 'a type with no capacity is «No aplica»');
});

test('bottlenecks: the block sits before the chain, which starts collapsed', async () => {
  const { readFile } = await import('node:fs/promises');
  const results = await readFile(new URL('../src/components/comparison/ComparisonResults.tsx', import.meta.url), 'utf8');
  assert.ok(results.indexOf('<Bottlenecks ') < results.indexOf('<ValueChain '));
  const chain = await readFile(new URL('../src/components/comparison/ValueChain.tsx', import.meta.url), 'utf8');
  assert.match(chain, /useState\(false\)/);
  assert.match(chain, /aria-expanded=\{open\} aria-controls="value-chain-body"/);
  assert.match(chain, /id="value-chain-body" hidden=\{!open\}/);
});

test('«Líder por indicador» gathers the indicators without a relevant difference in one line, keeps the rest as rows and never touches the P10 row', () => {
  const { splitLeaderRows, irrelevantLeadersLine, NPV_P10 } = resultApi;
  const row = (key, label, kind) => ({ key, label, kind });
  const rows = [row('NPV', 'Valor que genera (VAN)', 'leader'), row('IRR', 'Rentabilidad anual (TIR)', 'none'), row('PAYBACK', 'Recupero de la inversión', 'missing'),
    row('CAPEX', 'Inversión inicial (CAPEX)', 'none'), row(NPV_P10, 'VAN en rondas adversas (P10)', 'none'), row('EXPORTED_VOLUME', 'Volumen exportado', 'none'),
    row('LOSSES', 'Pérdidas', 'notComparable')];
  const split = splitLeaderRows(rows);
  assert.deepEqual(split.rows.map(r => r.key), ['NPV', 'PAYBACK', NPV_P10, 'LOSSES']);
  assert.deepEqual(split.irrelevant, ['Rentabilidad anual (TIR)', 'Inversión inicial (CAPEX)', 'Volumen exportado']);
  assert.equal(irrelevantLeadersLine(split.irrelevant), 'Sin diferencia relevante: Rentabilidad anual (TIR), Inversión inicial (CAPEX), Volumen exportado');
  // A group where everything is irrelevant has no rows, only the line; one with none has no line.
  const all = splitLeaderRows([row('IRR', 'A', 'none'), row('CAPEX', 'B', 'none')]);
  assert.deepEqual([all.rows.length, irrelevantLeadersLine(all.irrelevant)], [0, 'Sin diferencia relevante: A, B']);
  assert.equal(irrelevantLeadersLine(splitLeaderRows([row('NPV', 'A', 'leader')]).irrelevant), null);
});
