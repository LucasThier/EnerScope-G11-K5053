import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const load = createLoader();
const {
  formatMetric, cellText, roundsNote, gapText, rankLabel, standingTone, byRank, findingTone, groupMetrics, scenarioNames,
  lineSegments, chartScale, toRequest, nodeTypeLabel, compactMetric, headline, barScale, seriesColor,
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

test('the distance to the best reads in plain words and in the indicator unit', () => {
  const higher = { unit: 'CURRENCY', preference: 'HIGHER_IS_BETTER' };
  assert.equal(nbsp(gapText(higher, { standing: 'WORST', gapToBest: 514 }, 'USD')), 'USD 514 menos que el mejor');
  assert.equal(gapText(higher, { standing: 'BEST', gapToBest: 0 }, 'USD'), 'El mejor');
  assert.equal(gapText(higher, { standing: 'TIED', gapToBest: 0 }, 'USD'), 'Igual en todos');
  assert.equal(gapText({ unit: 'YEARS', preference: 'LOWER_IS_BETTER' }, { standing: 'MIDDLE', gapToBest: 1 }), '1 año más que el mejor');
  assert.equal(gapText({ unit: 'FRACTION', preference: 'HIGHER_IS_BETTER' }, { standing: 'WORST', gapToBest: 0.0873 }), '8,73 p.p. menos que el mejor');
  assert.match(nbsp(gapText({ unit: 'CURRENCY', preference: 'LOWER_IS_BETTER' }, { standing: 'WORST', gapToBest: 800 }, 'USD')), /^USD 800 más que el mejor$/);
  assert.equal(gapText(higher, { standing: 'UNRANKED', gapToBest: null }), null);
  assert.equal(gapText(higher, { standing: 'NOT_COMPARABLE', gapToBest: null }), null);
});

test('ranks read as ordinals and cells sort best first, unranked last', () => {
  assert.equal(rankLabel(1), '1.º');
  assert.equal(rankLabel(null), null);
  const cells = [{ id: 'a', rank: 3 }, { id: 'b', rank: null }, { id: 'c', rank: 1 }, { id: 'd', rank: 1 }];
  assert.deepEqual(byRank(cells).map(c => c.id), ['c', 'd', 'a', 'b']);
});

test('positions and findings map to tones', () => {
  assert.equal(standingTone('BEST'), 'good');
  assert.equal(standingTone('WORST'), 'bad');
  assert.equal(standingTone('MIDDLE'), 'muted');
  assert.equal(findingTone('NPV_SIGN_SPLIT'), 'bad');
  assert.equal(findingTone('AVAILABILITY_SPLIT'), 'bad');
  assert.equal(findingTone('LARGE_GAP'), 'neutral');
  assert.equal(findingTone('NODE_PARTIAL'), 'muted');
});

test('indicators are grouped in a fixed category order and can be limited to relevant ones', () => {
  const rows = [
    { metric: 'LOSSES', category: 'PHYSICAL', relevant: false },
    { metric: 'CAPEX', category: 'COST', relevant: true },
    { metric: 'NPV', category: 'FINANCIAL', relevant: true },
    { metric: 'IRR', category: 'FINANCIAL', relevant: false },
  ];
  assert.deepEqual(groupMetrics(rows).map(g => g.category), ['FINANCIAL', 'COST', 'PHYSICAL']);
  const relevant = groupMetrics(rows, true);
  assert.deepEqual(relevant.map(g => g.category), ['FINANCIAL', 'COST']);
  assert.deepEqual(relevant[0].rows.map(r => r.metric), ['NPV']);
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

test('bar scales always include zero so negative values grow to the left', () => {
  const mixed = barScale([-400, 600, null]);
  assert.equal(mixed.zero, 0.4);
  assert.equal(mixed.position(600), 1);
  assert.equal(mixed.position(-400), 0);
  const positive = barScale([50, 100]);
  assert.equal(positive.zero, 0);
  assert.equal(positive.position(50), 0.5);
  assert.equal(barScale([null, undefined]), null);
  assert.ok(barScale([0]).position(0) >= 0);
});

test('headline numbers are compact but rates and years keep their full form', () => {
  assert.match(nbsp(compactMetric('CURRENCY', 1250000, 'USD')), /^USD 1,3\s?M/);
  assert.equal(compactMetric('CURRENCY', 1233.03, 'USD'), 'USD 1.233');
  assert.equal(compactMetric('CURRENCY', -418.03, 'USD'), 'USD -418');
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
  assert.deepEqual(saved.chips, ['Hecha el 1 de dic de 2026', '3 escenarios', '2 versiones', 'Demo - Cuenca Neuquina']);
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
  assert.deepEqual([label(true, true).label, label(true, true).tone], ['Anterior a un cambio al guardar', 'warn']);
  assert.deepEqual([label(false, false).label, label(false, false).tone], ['Simulación al día', 'good']);
  assert.deepEqual([label(true, false).label, label(true, false).tone], ['Anterior a un cambio del escenario', 'warn']);
  for (const stale of [true, false]) for (const saved of [true, false]) assert.ok(label(stale, saved).hint.length > 0);
  assert.deepEqual(resultApi.scenarioCardLines(sc('a')), ['Versión: V1', 'Simulación del 29/11/2026', '10 rondas']);
  assert.deepEqual(resultApi.scenarioCardLines(sc('a', { mode: 'DETERMINISTIC', rounds: 1 })), ['Versión: V1', 'Simulación del 29/11/2026', 'Determinista']);
  // No user is named on the card.
  assert.ok(resultApi.scenarioCardLines(sc('a')).every(line => !/usuario|por /i.test(line)));
});

test('the stale simulation leaves «Para leer con cuidado» for its card; the other warnings stay', () => {
  const warnings = [{ code: 'STALE_EVALUATION', evaluationIds: ['a'] }, { code: 'DIFFERENT_CURRENCY', evaluationIds: ['a', 'b'] },
    { code: 'DIFFERENT_WACC', evaluationIds: ['b'] }, { code: 'DIFFERENT_ROUND_COUNT', evaluationIds: ['a'] }];
  assert.deepEqual(resultApi.readingWarnings(warnings).map(w => w.code), ['DIFFERENT_CURRENCY', 'DIFFERENT_WACC', 'DIFFERENT_ROUND_COUNT']);
  assert.deepEqual(resultApi.readingWarnings([warnings[0]]), [], 'nothing left: no alert');
  assert.deepEqual([...resultApi.staleEvaluationIds({ warnings })], ['a'], 'the card still reads it');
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
  assert.equal(nbsp(view.npv.detail), 'USD 300.000,00 más que el segundo, B (30% más).');
  assert.equal(view.irr.detail, '2.º de 3 escenarios');
  assert.equal(view.payback.value, 'No se recupera en el horizonte');
  assert.equal(view.payback.detail, null);
  assert.match(resultApi.NO_OVERALL_WINNER, /^No hay un ganador general: el sistema no pondera un indicador contra otro\.$/);

  // A TIR that cannot be worked out says so, and why only in the tooltip.
  const noIrr = { ...result, metrics: [result.metrics[0], rowOf('IRR', 'FRACTION', [cellOf('a', null, null, 'UNRANKED', 'NON_CONVENTIONAL'), cellOf('b', 0.2, 1, 'BEST'), cellOf('c', 0.1, 2, 'WORST')])] };
  const noIrrView = resultApi.conclusion(noIrr, names);
  assert.equal(noIrrView.irr.value, 'No se puede calcular');
  assert.equal(noIrrView.irr.title, resultApi.statusDetail('NON_CONVENTIONAL'));
  assert.equal(noIrrView.payback.value, 'Sin datos', 'a missing row is no data');
});

test('equal VANs at the top are a tie with no winner; all-negative VANs say who loses least; no VAN means no conclusion', () => {
  const tie = { scenarios: [sc('a'), sc('b'), sc('c')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 900, 1, 'BEST'), cellOf('b', 500, 3, 'WORST'), cellOf('c', 900, 1, 'BEST')])] };
  const tied = resultApi.conclusion(tie, scenarioNames(tie));
  assert.equal(tied.kind, 'tie');
  assert.deepEqual(tied.evaluationIds, ['a', 'c']);
  assert.equal(tied.npv.detail, 'A y C generan el mismo valor.');
  assert.equal(tied.irr, null);
  assert.equal(tied.payback, null);

  const negative = { scenarios: [sc('a'), sc('b')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', -100, 1, 'BEST'), cellOf('b', -400, 2, 'WORST')])] };
  assert.equal(nbsp(resultApi.conclusion(negative, scenarioNames(negative)).npv.detail), 'Es el que menos valor pierde: USD 300,00 menos que el segundo, B.');

  const alone = { scenarios: [sc('a'), sc('b')], metrics: [
    rowOf('NPV', 'CURRENCY', [cellOf('a', 100, 1, 'BEST'), cellOf('b', null, null, 'UNRANKED', 'NOT_AVAILABLE')])] };
  assert.equal(resultApi.conclusion(alone, scenarioNames(alone)).npv.detail, 'El único escenario con valor');

  const none = { scenarios: [sc('a'), sc('b')], metrics: [] };
  assert.deepEqual(resultApi.conclusion(none, scenarioNames(none)), { kind: 'none', evaluationIds: [], npv: null, irr: null, payback: null });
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
