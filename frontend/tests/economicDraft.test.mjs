import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function sourceModule(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  return import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'));
}
const { emptyDraft, toConfiguration, fromConfiguration, validateDraft, nodesForDriver, unlistedAssetNodeId, assetNodeFilterValue, MISSING_NODE_OPTION, changeRuleDriver, draftIssues, draftFieldIssues, draftReadinessIssues, issuesReady, sectionState, fieldIssue, missingSummary, NO_INCOME, NO_EXPENSES, NO_ASSETS, DEFAULT_COMMERCIAL_UNIT, fixedOnNode, configurationReady, nodeIssues, configurationSaveNotice, NODE_ISSUES_NOTICE } = await sourceModule('../src/utils/economicDraft.ts');
const { irrText, money, percent, paybackText } = await sourceModule('../src/utils/economicFormat.ts');
const nodes = [{ id: 'node-1', name: 'Well', type: 'WELL' }];
function draft() {
  return { ...emptyDraft(), startYear: '2030', years: '5', wacc: '7', entityName: 'Example', taxRate: '30',
    rules: [{ id: 'r1', concept: 'Sale', direction: 'INCOME', driver: 'OUTPUT_VOLUME', nodeId: 'node-1',
      value: '10,5', unit: 'UNIT', factor: '0,01', from: '2031', to: '2035' }],
    assets: [{ id: 'a1', concept: 'Plant', nodeId: '', cost: '1000', residual: '100',
      purchase: '2030-12-31', service: '2031-01-01', life: '60' }] };
}
test('maps percentage and comma decimals into annual occurrences and explicit conversion', () => {
  const c = toConfiguration(draft());
  assert.equal(c.wacc, 0.07);
  assert.equal(c.taxEntities[0].taxRate, 0.3);
  assert.equal(c.nodeProfiles[0].rules[0].unitValue, 10.5);
  assert.equal(c.nodeProfiles[0].rules[0].occurrences.length, 5);
  assert.deepEqual(c.nodeProfiles[0].rules[0].occurrences[0], { recognitionDate: '2031-12-31', cashDate: '2031-12-31' });
  assert.equal(c.conversions[0].factor, 0.01);
  assert.equal(c.conversions[0].annualQuantity, null);
});
test('capitalizes purchase separately from deductible depreciation', () => {
  const c = toConfiguration(draft());
  assert.equal(c.assets[0].paymentDate, c.assets[0].purchaseDate);
  assert.equal(c.taxTreatments.find(t => t.concept === 'Plant').classification, 'CAPITALIZABLE');
  assert.equal(c.taxTreatments.find(t => t.concept === 'Plant.depreciation').classification, 'DEDUCTIBLE');
  assert.equal(c.adjustments.length, 0);
});
test('shares one conversion for income and expense on the same node and metric', () => {
  const d = draft(); d.rules.push({ ...d.rules[0], id: 'r2', concept: 'Cost', direction: 'EXPENSE' });
  assert.equal(toConfiguration(d).conversions.length, 1);
  assert.ok(Object.values(validateDraft(d, nodes)).every(e => !e.length));
});
test('rejects inconsistent shared conversions and foreign nodes', () => {
  const d = draft(); d.rules.push({ ...d.rules[0], id: 'r2', concept: 'Cost', direction: 'EXPENSE', factor: '2' });
  assert.ok(validateDraft(d, nodes).Costos.length);
  assert.ok(validateDraft(d, []).Ingresos.length);
});
test('rejects invalid dates, horizon, rates and residual above cost', () => {
  const d = draft(); d.assets[0].purchase = '2030-02-30'; d.assets[0].residual = '2000'; d.years = '101'; d.taxRate = '101'; d.wacc = '';
  const e = validateDraft(d, nodes);
  assert.ok(e.General.length && e.Inversion.length && e.Impuestos.length);
});
test('simple configuration round trips without changing amounts or policies', () => {
  const c = toConfiguration(draft());
  assert.deepEqual(toConfiguration(fromConfiguration(c)), c);
});
test('advanced tax policy cannot be overwritten by simple editor', () => {
  const c = toConfiguration(draft()); c.taxEntities[0].carryLosses = true;
  assert.equal(fromConfiguration(c), null);
});
test('delayed payment cannot be overwritten by simple editor', () => {
  const c = toConfiguration(draft()); c.nodeProfiles[0].rules[0].occurrences[0].cashDate = '2032-12-31';
  assert.equal(fromConfiguration(c), null);
});
test('unknown fields and internal counterparts force read only mode', () => {
  const c = toConfiguration(draft()); c.futurePolicy = true;
  assert.equal(fromConfiguration(c), null);
  delete c.futurePolicy; c.nodeProfiles[0].rules[0].counterpartyId = 'other';
  assert.equal(fromConfiguration(c), null);
});
test('zero IRR is a calculated result while unavailable statuses never display zero', () => {
  assert.match(irrText({ status: 'CALCULATED', rate: 0 }), /0/);
  for (const status of ['NO_SIGN_CHANGE','NON_CONVENTIONAL','NUMERICAL_FAILURE','INSUFFICIENT_DATA'])
    assert.ok(irrText({ status, rate: null }) && !irrText({ status, rate: null }).includes('0'));
  assert.equal(money(null), 'No disponible');
  assert.equal(percent(null), 'No disponible');
});
test('changing horizon cannot silently truncate rule occurrences', () => {
  const d = draft(); d.years = '2';
  assert.ok(validateDraft(d, nodes).Ingresos.length);
});
test('depreciation concepts cannot collide with operating expenses', () => {
  const d = draft(); d.rules[0].concept = 'Plant.depreciation';
  assert.ok(validateDraft(d, nodes).Ingresos.length);
});


test('payback statuses distinguish no recovery, not applicable, insufficient data and failure', () => {
  for (const status of ['NOT_RECOVERED_WITHIN_HORIZON', 'NOT_APPLICABLE', 'INSUFFICIENT_DATA', 'NUMERICAL_FAILURE'])
    assert.ok(paybackText({ status, period: null, year: null, becomesNegativeAgain: false }).length);
  assert.equal(paybackText({ status: 'RECOVERED', period: 2, year: 2032, becomesNegativeAgain: true }), 'Período 2 · Año 2032');
});
test('unsupported drivers remain read only and missing currency is never assumed', () => {
  const c = toConfiguration(draft());
  c.nodeProfiles[0].rules[0].driver = 'INPUT_VOLUME';
  c.conversions[0].metric = 'INPUT_VOLUME';
  assert.equal(fromConfiguration(c), null);
  assert.match(money(100), /moneda no disponible/);
});

test('export selection includes only scenario carriers and production keeps other nodes', () => {
  const list = [...nodes, { id: 'ship', name: 'Ship', type: 'LNG_CAMER' }, { id: 'port', name: 'Port', type: 'SEAPORT_TERMINAL' }];
  assert.deepEqual(nodesForDriver(list, 'EXPORTED_VOLUME').map(n => n.id), ['ship']);
  assert.equal(nodesForDriver(list, 'OUTPUT_VOLUME').length, 3);
  assert.deepEqual(nodesForDriver(nodes, 'EXPORTED_VOLUME'), []);
});
test('switching to exports clears incompatible node and factor, resets the unit to Mt, and preserves eligible carrier', () => {
  const r = draft().rules[0];
  const changed = changeRuleDriver(r, 'EXPORTED_VOLUME', nodes);
  assert.equal(changed.nodeId, ''); assert.equal(changed.unit, 'Mt'); assert.equal(changed.factor, '');
  assert.equal(changeRuleDriver(r, 'FIXED', nodes).unit, '', 'a fixed amount has no commercial unit');
  const ships = [{ ...nodes[0], type: 'LNG_CAMER' }];
  assert.equal(changeRuleDriver(r, 'EXPORTED_VOLUME', ships).nodeId, r.nodeId);
});
test('saved export rules on noncarriers cannot be saved while carrier rules remain valid', () => {
  const d = draft(); d.rules[0].driver = 'EXPORTED_VOLUME';
  assert.ok(validateDraft(d, nodes).Ingresos.includes('El volumen exportado requiere un buque del escenario.'));
  assert.deepEqual(validateDraft(d, [{ ...nodes[0], type: 'LNG_CAMER' }]).Ingresos, []);
});

test('asset validation identifies purchase range and service date independently', () => {
  const d = draft(); d.assets[0].purchase = '2029-12-31'; d.assets[0].service = '2029-01-01';
  const errors = validateDraft(d, nodes).Inversion;
  assert.ok(errors.some(e => e.includes('Plant: compra y pago') && e.includes('2030 y 2035')));
  assert.ok(errors.some(e => e.includes('Plant: la puesta en servicio')));
});

test('NPV display rounds upward without changing cash flow precision', () => {
  const plain = value => value.replace(/\s/g, ' ');
  assert.equal(plain(money(953935.24, 'USD', true)), 'USD 953.936');
  assert.equal(plain(money(-953935.24, 'USD', true)), '-USD 953.935');
  assert.equal(plain(money(12, 'USD', true)), 'USD 12');
  assert.equal(plain(money(12.24, 'USD')), 'USD 12,24');
  assert.equal(money(null, 'USD', true), 'No disponible');
  assert.equal(money(Infinity, 'USD', true), 'No disponible');
});
test('calculated annual IRR displays exactly two percentage decimals', () => {
  assert.equal(irrText({ status: 'CALCULATED', rate: 0.325727 }), '32,57%');
  assert.equal(irrText({ status: 'CALCULATED', rate: 0 }), '0,00%');
  assert.equal(irrText({ status: 'CALCULATED', rate: -0.123456 }), '-12,35%');
  assert.equal(irrText({ status: 'CALCULATED', rate: null }), 'No disponible');
});

// ---- readiness (2026-11-29): every missing item, the section states and the rules shared with the backend
const blank = () => ({ ...emptyDraft(), startYear: '2030', years: '5' });
test('draftIssues reports every missing field with section and path, not only the first', () => {
  const d = draft(); d.wacc = ''; d.entityName = ''; d.rules[0].value = ''; d.assets[0].life = '0';
  const fields = draftFieldIssues(d, nodes);
  assert.deepEqual(fields.map(i => i.path), ['wacc', 'entityName', 'assets.a1.life', 'rules.r1.value']);
  assert.deepEqual(fields.map(i => i.section), ['General', 'Impuestos', 'Inversion', 'Ingresos']);
  assert.ok(fields.every(i => i.severity === 'ERROR'));
  assert.equal(fieldIssue(fields, 'wacc'), 'Ingresá un WACC no negativo.');
  assert.equal(fieldIssue(fields, 'currency'), undefined);
  assert.deepEqual(validateDraft(d, nodes).General, ['Ingresá un WACC no negativo.'], 'validateDraft keeps grouping messages by section');
});
test('no income blocks; no costs and no assets only warn', () => {
  const d = blank();
  assert.deepEqual(draftReadinessIssues(d, []), [
    { section: 'Ingresos', path: 'rules', message: NO_INCOME, severity: 'ERROR' },
    { section: 'Costos', path: 'rules', message: NO_EXPENSES, severity: 'WARNING' },
    { section: 'Inversion', path: 'assets', message: NO_ASSETS, severity: 'WARNING' },
  ]);
  const onlyIncome = draft(); onlyIncome.assets = [];
  const issues = draftIssues(onlyIncome, nodes);
  assert.equal(issuesReady(issues), true, 'warnings never block');
  assert.deepEqual(issues.map(i => i.severity), ['WARNING', 'WARNING']);
});
test('a volume rule on a node with zero useful life, or starting after the horizon, blocks', () => {
  const zero = draftReadinessIssues(draft(), [{ ...nodes[0], lifespanInMonths: 0, startupDate: '2031-01-01T00:00:00Z' }]);
  assert.equal(zero[0].path, 'rules.r1.nodeId'); assert.equal(zero[0].severity, 'ERROR');
  assert.match(zero[0].message, /«Well» tiene vida útil 0/);
  const late = draftReadinessIssues(draft(), [{ ...nodes[0], lifespanInMonths: 120, startupDate: '2036-01-01T00:00:00Z' }]);
  assert.match(late[0].message, /se pone en marcha el 01\/01\/2036, después del fin del horizonte \(2035\)/);
  assert.equal(issuesReady(draftReadinessIssues(draft(), [{ ...nodes[0], lifespanInMonths: 120, startupDate: '2035-12-31T23:00:00Z' }])), true);
  const fixed = draft(); fixed.rules[0].driver = 'FIXED';
  assert.equal(issuesReady(draftReadinessIssues(fixed, [{ ...nodes[0], lifespanInMonths: 0 }])), true, 'a node no rule uses never blocks');
});
test('A2: the node items are corrected on the node and do not make the configuration a draft', () => {
  const zero = draftReadinessIssues(draft(), [{ ...nodes[0], lifespanInMonths: 0 }]);
  assert.equal(zero[0].fixIn, 'NODE'); assert.equal(fixedOnNode(zero[0]), true);
  const late = draftReadinessIssues(draft(), [{ ...nodes[0], lifespanInMonths: 120, startupDate: '2036-01-01T00:00:00Z' }]);
  assert.equal(late[0].fixIn, 'NODE');
  assert.equal(issuesReady(zero), false, 'it still blocks the simulation');
  assert.equal(configurationReady(zero), true, 'but not the publication');
  const empty = blank();
  assert.equal(draftIssues(empty, nodes).some(fixedOnNode), false, 'every other item belongs to the configuration');
  assert.equal(configurationReady(draftIssues(empty, nodes)), false);
  assert.equal(configurationReady([{ section: 'Costos', path: 'rules', message: NO_EXPENSES, severity: 'WARNING' }]), true);
  const twice = [...zero, ...zero, { section: 'Ingresos', path: 'rules', message: NO_INCOME, severity: 'ERROR', fixIn: 'CONFIGURATION' }];
  assert.deepEqual(nodeIssues(twice).map(i => i.message), [zero[0].message], 'only node errors, without repeats');
  assert.match(NODE_ISSUES_NOTICE, /se corrigen en el nodo, en Cadena de valor/);
  assert.match(NODE_ISSUES_NOTICE, /sin volver a guardarlo/);
});
test('A2: «Guardado como borrador» only for the configuration\'s own items; node items are published with their own notice', () => {
  const node = { section: 'Ingresos', path: 'rules.r1.nodeId', message: 'Venta: el nodo «Pozo» tiene vida útil 0.', severity: 'ERROR', fixIn: 'NODE' };
  const wacc = { section: 'General', path: 'wacc', message: 'Ingresá un WACC no negativo.', severity: 'ERROR', fixIn: 'CONFIGURATION' };
  const warning = { section: 'Inversion', path: 'assets', message: NO_ASSETS, severity: 'WARNING', fixIn: 'CONFIGURATION' };
  assert.deepEqual(configurationSaveNotice({ draft: {}, errors: [], missing: [wacc, node, warning] }),
    { tone: 'warning', text: 'Guardado como borrador. Falta completar: General (1).' }, 'the node item is not counted in the draft notice');
  assert.deepEqual(configurationSaveNotice({ draft: null, errors: [node.message], missing: [node, warning] }),
    { tone: 'warning', text: 'Configuración económica guardada. Para simular, falta corregir 1 dato en los nodos de la versión (Cadena de valor).' });
  assert.equal(configurationSaveNotice({ draft: null, errors: [], missing: [node, { ...node, path: 'rules.r2.nodeId', message: 'Otra.' }] }).text,
    'Configuración económica guardada. Para simular, falta corregir 2 datos en los nodos de la versión (Cadena de valor).');
  assert.deepEqual(configurationSaveNotice({ draft: null, errors: [], missing: [warning] }),
    { tone: 'success', text: 'Configuración económica guardada. El escenario está listo para simular.' });
  assert.equal(configurationSaveNotice({ draft: {}, errors: ['Sin detalle.'] }).text, 'Guardado como borrador. Falta completar: Sin detalle.',
    'an older answer without missing still names the reason');
});
test('sectionState: Vacío, Incompleto and Completo, with the count of missing items per section', () => {
  const empty = blank();
  const issues = draftIssues(empty, nodes);
  assert.deepEqual(sectionState('Ingresos', empty, issues), { state: 'Vacío', blocking: true, missing: 1, warnings: 0 });
  assert.deepEqual(sectionState('Inversion', empty, issues), { state: 'Vacío', blocking: false, missing: 0, warnings: 1 });
  assert.deepEqual(sectionState('Costos', empty, issues), { state: 'Vacío', blocking: false, missing: 0, warnings: 1 });
  assert.deepEqual(sectionState('General', empty, issues), { state: 'Incompleto', blocking: true, missing: 1, warnings: 0 }, 'WACC is still missing');
  assert.equal(sectionState('Impuestos', empty, issues).state, 'Vacío');
  const full = draft(); const ok = draftIssues(full, nodes);
  for (const s of ['General', 'Inversion', 'Ingresos', 'Impuestos']) assert.equal(sectionState(s, full, ok).state, 'Completo', s);
  full.rules[0].value = '';
  assert.deepEqual(sectionState('Ingresos', full, draftIssues(full, nodes)), { state: 'Incompleto', blocking: true, missing: 1, warnings: 0 });
  assert.equal(missingSummary(draftIssues(empty, nodes)), 'General (1), Ingresos (1), Impuestos (2)');
});
test('the default commercial unit of a new volume rule is Mt', () => {
  assert.equal(DEFAULT_COMMERCIAL_UNIT, 'Mt');
  const r = { ...draft().rules[0], driver: 'FIXED', nodeId: '', unit: '', factor: '' };
  assert.equal(changeRuleDriver(r, 'OUTPUT_VOLUME', nodes).unit, 'Mt');
});


test('distributed tariffs and plant quotas round trip with inherited and explicitly free deliveries', () => {
  const d = draft();
  const nodes = [{ id: 'node-1', name: 'Home', type: 'INTERNAL_CONSUMPTION' }];
  d.surplusRoutes = [{ plantId: 'plant', consumptionId: 'node-1', normalQuota: 50 }];
  d.rules[0] = { ...d.rules[0], driver: 'DISTRIBUTED_VOLUME', value: '2', unit: 'gas', factor: '1',
    tariffs: ['1', '', '0', '1'].map(surplus => ({ normal: '2', surplus })) };
  assert.deepEqual(validateDraft(d, nodes).Ingresos, []);
  const c = toConfiguration(d);
  assert.deepEqual(c.nodeProfiles[0].rules[0].distributionTariffs.map(t => t.surplus), [1,null,0,1]);
  assert.deepEqual(toConfiguration(fromConfiguration(c)), c);
  assert.deepEqual(nodesForDriver([...nodes, {id:'p',type:'WELL'}], 'DISTRIBUTED_VOLUME'), nodes);
  d.rules[0].tariffs[1].normal = '';
  assert.ok(validateDraft(d,nodes).Ingresos.length);
});

test('an investment on a node outside the version keeps its node; listed nodes and general ones need no extra option', () => {
  const nodes = [{ id: 'own', name: 'Propio', type: 'WELL' }, { id: 'inherited', name: 'Heredado', type: 'LNG_CAMER' }];
  assert.equal(unlistedAssetNodeId(nodes, 'own'), '');
  assert.equal(unlistedAssetNodeId(nodes, 'inherited'), '');
  assert.equal(unlistedAssetNodeId(nodes, ''), '');
  // Removed later, or from another version/project: not in the list, but kept.
  assert.equal(unlistedAssetNodeId(nodes, 'removed'), 'removed');
  const d = draft(); d.assets[0].nodeId = 'removed';
  assert.ok(draftIssues(d, nodes).some(i => i.message === 'Un activo referencia un nodo que ya no existe.'));
});

test('the missing-node option has its own text, and the filter falls back to all nodes', () => {
  const nodes = [{ id: 'own', name: 'Propio', type: 'WELL' }];
  assert.equal(MISSING_NODE_OPTION, 'Nodo que ya no existe');
  assert.equal(assetNodeFilterValue(nodes, 'own'), 'own');
  assert.equal(assetNodeFilterValue(nodes, '*'), '*');
  assert.equal(assetNodeFilterValue(nodes, ''), '');
  assert.equal(assetNodeFilterValue(nodes, 'removed'), '*');
});

test('saving keeps the node of an investment that is no longer in the version', () => {
  const nodes = [{ id: 'own', name: 'Propio', type: 'WELL' }];
  const d = draft(); d.assets[0].nodeId = 'removed';
  // The draft (what is saved) is untouched by the selector; only a real choice replaces it.
  assert.equal(fromConfiguration(toConfiguration(d)).assets[0].nodeId, 'removed');
  assert.ok(draftIssues(d, nodes).some(i => i.message === 'Un activo referencia un nodo que ya no existe.' && i.severity === 'ERROR'));
  d.assets[0].nodeId = 'own';
  assert.ok(!draftIssues(d, nodes).some(i => i.message === 'Un activo referencia un nodo que ya no existe.'));
});
const { initialExpandedRules, ruleIssues, assetIssues, initialExpandedAssets, initialExpandedBlocks } = await sourceModule('../src/utils/economicDraft.ts');
test('income blocks start collapsed unless they carry an error or notice; collapsing never touches the draft', () => {
  const d = draft();
  d.rules.push({ ...d.rules[0], id: 'r2', concept: '' });
  const issues = draftIssues(d, nodes);
  assert.deepEqual(ruleIssues(issues, 'r1'), []);
  assert.ok(ruleIssues(issues, 'r2').length > 0);
  assert.deepEqual(initialExpandedRules(d.rules, issues), { r2: true });
  assert.deepEqual(initialExpandedRules(d.rules, []), {});
  const before = JSON.stringify(d);
  initialExpandedRules(d.rules, issues);
  assert.equal(JSON.stringify(d), before);
  assert.deepEqual(draftIssues(d, nodes), issues);
});

test('investment blocks start collapsed unless they carry an error or notice, in the same map as incomes and costs; collapsing never touches the draft', () => {
  const d = draft();
  d.assets.push({ ...d.assets[0], id: 'a2', concept: 'Planta B', nodeId: 'gone' });
  const issues = draftIssues(d, nodes);
  assert.ok(assetIssues(issues, 'a2').some(i => i.message === 'Un activo referencia un nodo que ya no existe.'));
  assert.deepEqual(initialExpandedAssets(d.assets, []), {});
  const expanded = initialExpandedAssets(d.assets, issues);
  assert.equal(expanded.a2, true);
  assert.deepEqual(initialExpandedBlocks(d, []), {});
  assert.deepEqual(initialExpandedBlocks(d, issues), { ...initialExpandedRules(d.rules, issues), ...expanded });
  const before = JSON.stringify(d);
  initialExpandedBlocks(d, issues);
  assert.equal(JSON.stringify(d), before);
  assert.deepEqual(draftIssues(d, nodes), issues);
});

test('the whole configuration takes the worst tone of the summary sections (the same one each row shows)', async () => {
  const { sectionTone, configurationTone, configurationChipView } = await sourceModule('../src/utils/economicDraft.ts');
  const complete = { state: 'Completo', blocking: false, missing: 0, warnings: 0 };
  const optionalEmpty = { state: 'Vacío', blocking: false, missing: 0, warnings: 0 };
  const requiredEmpty = { state: 'Vacío', blocking: true, missing: 1, warnings: 0 };
  const incomplete = { state: 'Incompleto', blocking: true, missing: 2, warnings: 0 };
  assert.deepEqual([complete, optionalEmpty, requiredEmpty, incomplete].map(sectionTone), ['brand', 'warn', 'danger', 'danger']);
  assert.equal(configurationTone([complete, complete]), 'brand');
  assert.equal(configurationTone([complete, optionalEmpty]), 'warn');
  assert.equal(configurationTone([optionalEmpty, incomplete, complete]), 'danger');
  assert.deepEqual(configurationChipView('danger', true), { tone: 'danger', complete: false });
  assert.deepEqual(configurationChipView('brand', false), { tone: 'brand', complete: true });
  assert.deepEqual(configurationChipView('warn', true), { tone: 'warn', complete: true });
  assert.deepEqual(configurationChipView('warn', false), { tone: 'warn', complete: false });
});
