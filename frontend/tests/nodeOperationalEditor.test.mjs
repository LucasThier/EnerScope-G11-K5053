import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import ts from 'typescript';
import React from 'react';
import { renderToStaticMarkup as renderMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const resolve = name => {
    if (!name.startsWith('.')) return require(name);
    const base = path.resolve(path.dirname(file), name);
    const target = [base, base + '.ts', base + '.tsx'].find(existsSync);
    return load(target);
  };
  new Function('require', 'module', 'exports', code)(resolve, module, module.exports);
  cache.set(file, module.exports);
  return module.exports;
}
const directory = fileURLToPath(new URL('../src/components/editor/', import.meta.url));
const { NODE_TYPE_SPECS, defaultBaseValues, buildNodePayload, baseValuesFromDetail } = load(path.join(directory, 'nodeCatalog.ts'));
const { NodeFormPanel } = load(path.join(directory, 'NodeFormPanel.tsx'));
const { NodeDataPanel } = load(path.join(directory, 'NodeDataPanel.tsx'));
const { ThemeContext } = load(path.resolve(directory, '../../hooks/useTheme.ts'));
const renderToStaticMarkup = element => renderMarkup(React.createElement(ThemeContext.Provider, { value: { resolved: 'light', preference: 'light', system: 'light', setPreference: () => {} } }, element));
const costs = /Upkeep cost|Operating cost|DTM cost|Treatment cost|Hiring cost|Costo de mantenimiento|Costo operativo|Costo DTM|Costo de tratamiento|Costo de contratación/;
const noop = () => {};

test('node create and edit forms expose operational fields only for every node type', () => {
  for (const spec of NODE_TYPE_SPECS) {
    for (const mode of ['create', 'edit']) {
      const markup = renderToStaticMarkup(React.createElement(NodeFormPanel, {
        mode, busy: false, initialType: spec.type,
        ...(mode === 'edit' ? { initial: { type: spec.type, base: defaultBaseValues(), typeFields: {} } } : {}),
        onSubmit: noop, onClose: noop,
      }));
      assert.doesNotMatch(markup, costs);
      assert.match(markup, /Vida útil \(meses\)/);
      assert.match(markup, /se edita en Escenarios\./);
      for (const field of spec.fields.filter(f => !f.economic)) assert.ok(markup.includes(field.label));
    }
  }
});
test('node detail panels omit legacy monetary fields while retaining physical data', () => {
  for (const spec of NODE_TYPE_SPECS) {
    const node = { id: 'n1', name: 'Node', state: 'RUNNING', type: { nodeType: spec.type, vertical: spec.vertical } };
    const detail = { ...node, ...defaultBaseValues(), attributes: Object.fromEntries(spec.fields.map(f => [f.key, 12])) };
    const markup = renderToStaticMarkup(React.createElement(NodeDataPanel, {
      node, detail, busy: false, onUpdateBasics: noop, onEditData: noop, onStartConnect: noop, onRestore: noop, onDelete: noop,
    }));
    assert.doesNotMatch(markup, costs);
    assert.match(markup, /Vida útil \(meses\)/);
  }
});
test('operational saves retain hidden legacy costs and complete subtype payloads', () => {
  for (const spec of NODE_TYPE_SPECS) {
    const base = { ...defaultBaseValues(), upkeepCosts: 123, operatingCosts: 456 };
    const fields = Object.fromEntries(spec.fields.map((f, i) => [f.key, i + 10]));
    const original = structuredClone({ base, fields });
    const payload = buildNodePayload(spec, { ...base, name: 'Renamed' }, fields, {}, 'identity');
    assert.equal(payload.upkeepCosts, 123);
    assert.equal(payload.operatingCosts, 456);
    for (const field of spec.fields) { if(field.key === 'declineCurve') assert.deepEqual(payload[field.key],{type:'CONSTANT',val_a:fields[field.key],val_b:null}); else assert.equal(payload[field.key], fields[field.key]); }
    assert.deepEqual({ base, fields }, original);
  }
});


test('new node numeric fields start blank except the maintenance default',()=>{
 for(const spec of NODE_TYPE_SPECS){
  const markup=renderToStaticMarkup(React.createElement(NodeFormPanel,{mode:'create',busy:false,initialType:spec.type,onSubmit:noop,onClose:noop}));
  const inputs=[...markup.matchAll(/<input[^>]*type="number"[^>]*>/g)].map(m=>m[0]);
  assert.ok(inputs.length>=2);assert.ok(inputs.every(input=>/value="(?:|30|0\.2)"/.test(input)));
  assert.equal(inputs.filter(input=>/value="0\.2"/.test(input)).length, spec.type === 'WELL' ? 1 : 0);
 }
});
test('editing a node preserves saved zero and nonzero numeric values',()=>{
 const markup=renderToStaticMarkup(React.createElement(NodeFormPanel,{mode:'edit',busy:false,initial:{type:'WELL',base:{...defaultBaseValues(),lifespanInMonths:120},typeFields:{maxCollectionCapacity:0,gasRichness:.25}},onSubmit:noop,onClose:noop}));
 assert.match(markup,/value="120"/);assert.match(markup,/value="0"/);assert.match(markup,/value="0.25"/);
});


test('distribution edits preserve parameters and hidden fields in the well payload',()=>{
 const spec=NODE_TYPE_SPECS.find(s=>s.type==='WELL');
 for(const distribution of [{type:'CONSTANT',val_a:1.45,val_b:null},{type:'NORMAL',val_a:2,val_b:.5},{type:'UNIFORM',val_a:1,val_b:3}]){
  const base={...defaultBaseValues(),declineCurve:distribution};
  const payload=buildNodePayload(spec,base,{dtmCost:17},{},'identity');
  assert.deepEqual(payload.declineCurve,distribution);assert.equal(payload.dtmCost,17);assert.equal(payload.identity,'identity');
  const markup=renderToStaticMarkup(React.createElement(NodeFormPanel,{mode:'edit',busy:false,initial:{type:'WELL',base,typeFields:{}},onSubmit:noop,onClose:noop}));
  assert.match(markup,new RegExp('value="'+distribution.type+'" selected=""'));assert.ok(markup.includes('value="'+distribution.val_a+'"'));
 }
});


test('consumers accept normal gas and surplus routes and remain terminal nodes', () => {
  const { canConnect } = load(path.join(directory, 'nodeCatalog.ts'));
  for (const type of ['INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION']) {
    const spec = NODE_TYPE_SPECS.find(s => s.type === type);
    assert.equal(spec.role, 'SINK');
    assert.equal(spec.vertical, 'INTERNAL_CONSUMPTION');
    const values = Object.fromEntries(spec.fields.map((f, i) => [f.key, i + 0.5]));
    const payload = buildNodePayload(spec, defaultBaseValues(), values, {});
    for (const [key, value] of Object.entries(values)) assert.equal(payload[key], value);
    for (const candidate of NODE_TYPE_SPECS) {
      assert.equal(canConnect(candidate.type, type), ['TREATMENT_PLANT', 'PIPELINE', 'PIPELINE_CONECTION', 'COMPRESSING_PLANT', 'GROUND_LIQUEFACTION_PLANT', 'FLNG_UNIT'].includes(candidate.type));
      assert.equal(canConnect(type, candidate.type), false);
    }
  }
});


test('PIPELINE_CONECTION is in the catalog with backend vertical, role and fields', () => {
  const spec = NODE_TYPE_SPECS.find(s => s.type === 'PIPELINE_CONECTION');
  assert.equal(spec.vertical, 'TRANSPORTATION');
  assert.equal(spec.role, 'INTERMEDIATE');
  assert.deepEqual(spec.fields.map(f => [f.key, f.label]), [['transferCapacity', 'Capacidad de transferencia'], ['outputPriority', 'Prioridad de salida']]);
  const payload = buildNodePayload(spec, defaultBaseValues(), { transferCapacity: 5, outputPriority: 2 }, {});
  assert.equal(payload.transferCapacity, 5);
  assert.equal(payload.outputPriority, 2);
  assert.deepEqual(payload.type, { vertical: 'TRANSPORTATION', role: 'INTERMEDIATE', nodeType: 'PIPELINE_CONECTION' });
});

test('PIPELINE_CONECTION only receives from PIPELINE and leaves like a PIPELINE', () => {
  const { canConnect, allowedTargetTypes } = load(path.join(directory, 'nodeCatalog.ts'));
  for (const candidate of NODE_TYPE_SPECS) {
    assert.equal(canConnect(candidate.type, 'PIPELINE_CONECTION'), candidate.type === 'PIPELINE', candidate.type);
  }
  const pipelineTargets = allowedTargetTypes('PIPELINE').filter(t => t !== 'PIPELINE_CONECTION');
  assert.deepEqual([...allowedTargetTypes('PIPELINE_CONECTION')].sort(), [...pipelineTargets].sort());
  for (const candidate of NODE_TYPE_SPECS) {
    assert.equal(canConnect('PIPELINE_CONECTION', candidate.type), pipelineTargets.includes(candidate.type), candidate.type);
  }
});

test('FLNG_UNIT exposes shipCapacity (integer) and gasConsumption in the payload', () => {
  const spec = NODE_TYPE_SPECS.find(s => s.type === 'FLNG_UNIT');
  assert.equal(spec.fields.find(f => f.key === 'shipCapacity').integer, true);
  assert.equal(spec.fields.find(f => f.key === 'gasConsumption').label, 'Consumo de gas');
  const payload = buildNodePayload(spec, defaultBaseValues(), { shipCapacity: 170000, gasConsumption: 1.5 }, {});
  assert.equal(payload.shipCapacity, 170000);
  assert.equal(payload.gasConsumption, 1.5);
});

test('FLNG_UNIT and PIPELINE_CONECTION payloads always carry numeric 0 for untouched fields', () => {
  const cases = { FLNG_UNIT: ['shipCapacity', 'gasConsumption'], PIPELINE_CONECTION: ['transferCapacity', 'outputPriority'] };
  for (const [type, keys] of Object.entries(cases)) {
    const spec = NODE_TYPE_SPECS.find(s => s.type === type);
    for (const typeFields of [{}, { [keys[0]]: 4 }]) {
      const payload = buildNodePayload(spec, defaultBaseValues(), typeFields, {});
      for (const key of keys) assert.equal(typeof payload[key], 'number', type + '.' + key);
      assert.equal(payload[keys[1]], typeFields[keys[1]] ?? 0);
    }
  }
});

test('consumer nodes mirror the backend DTOs, type and labels', () => {
  const internal = NODE_TYPE_SPECS.find(s => s.type === 'INTERNAL_CONSUMPTION');
  const industrial = NODE_TYPE_SPECS.find(s => s.type === 'INDUSTRIAL_CONSUMPTION');
  assert.deepEqual(internal.fields.map(f => f.key), ['consumptionSummer', 'consumptionAutumn', 'consumptionWinter', 'consumptionSpring']);
  assert.deepEqual(industrial.fields.map(f => f.key), ['consumption']);
  assert.deepEqual([internal.label, industrial.label], ['Consumo interno', 'Consumo industrial']);
  assert.ok([...internal.fields, ...industrial.fields].every(f => !f.integer && !f.economic));
});

test('scenario consumer fields use Spanish labels and retain zero demand', () => {
 const { ScenarioOperationsEditor } = load(path.resolve(directory, '../economics/ScenarioOperationsEditor.tsx'));
 const labels = {consumptionSummer:'Consumo de verano',consumptionAutumn:'Consumo de otoño',consumptionWinter:'Consumo de invierno',consumptionSpring:'Consumo de primavera',consumption:'Consumo constante'};
 for (const type of ['INTERNAL_CONSUMPTION','INDUSTRIAL_CONSUMPTION']) {
  const spec=NODE_TYPE_SPECS.find(s=>s.type===type);
  const values=Object.fromEntries(spec.fields.map(f=>[f.key,0]));
  const markup=renderToStaticMarkup(React.createElement(ScenarioOperationsEditor, {
   nodes:[{id:'consumer',name:'Consumer',type,fields:spec.fields.map(f=>({name:f.key,type:'number'})),values}],
   values:{consumer:values},onChange:noop,disabled:false,
  }));
  for(const f of spec.fields) assert.ok(markup.includes(labels[f.key]));
  assert.ok(markup.includes('value="0"'));
 }
});

test('editor display labels cover every backend value and show no English copy', () => {
 const { NODE_STATE_LABELS, VERTICAL_LABELS, ROLE_LABELS, DECLINE_LABELS, nodeTypeLabel } = load(path.join(directory, 'nodeCatalog.ts'));
 const english = /\b(Well|Pipeline|Plant|Network|Unit|Terminal carrier|Consumption|Running|Proposed|Pending|Removed|Capacity|Length|Loss|Storage|Cost|Time|Depth|Frequency)\b/;
 const maps = [
  [NODE_STATE_LABELS, ['RUNNING', 'PROPOSED', 'PENDING', 'REMOVED']],
  [VERTICAL_LABELS, ['EXTRACTION', 'TRANSPORTATION', 'LIQUEFACTION', 'EXPORT', 'INTERNAL_CONSUMPTION']],
  [ROLE_LABELS, ['GENERATOR', 'INTERMEDIATE', 'SINK']],
  [DECLINE_LABELS, ['CONSTANT', 'NORMAL', 'UNIFORM']],
 ];
 for (const [labels, values] of maps) {
  assert.deepEqual(Object.keys(labels).sort(), [...values].sort());
  for (const value of values) { assert.ok(labels[value]); assert.notEqual(labels[value], value); assert.doesNotMatch(labels[value], english); }
 }
 for (const spec of NODE_TYPE_SPECS) {
  assert.equal(nodeTypeLabel(spec.type), spec.label);
  assert.doesNotMatch(spec.label, english);
  for (const field of spec.fields) assert.doesNotMatch(field.label, english);
 }
 assert.equal(nodeTypeLabel('PIPELINE_CONECTION'), 'Conexión de gasoducto');
});
test('node panels render Spanish state, type, vertical and role labels while keeping stored values', () => {
 const spec = NODE_TYPE_SPECS.find(s => s.type === 'LNG_CAMER');
 const node = { id: 'n1', name: 'Carrier', state: 'RUNNING', type: { nodeType: spec.type, vertical: spec.vertical, role: spec.role } };
 const panel = renderToStaticMarkup(React.createElement(NodeDataPanel, {
  node, detail: null, busy: false, onUpdateBasics: noop, onEditData: noop, onStartConnect: noop, onRestore: noop, onDelete: noop,
 }));
 for (const text of ['Buque metanero', 'Exportación', 'Destino', 'En operación', 'Datos del nodo', 'Eliminar nodo']) assert.ok(panel.includes(text), text);
 assert.match(panel, /value="RUNNING"/);
 assert.doesNotMatch(panel, />(LNG_CAMER|EXPORT|SINK|RUNNING)</);
 assert.doesNotMatch(panel, /â€/);
 const form = renderToStaticMarkup(React.createElement(NodeFormPanel, { mode: 'create', busy: false, initialType: 'WELL', onSubmit: noop, onClose: noop }));
 for (const text of ['Agregar nodo', 'Crear nodo', 'Propuesto', 'Parámetros de Pozo', 'Curva de declinación']) assert.ok(form.includes(text), text);
 assert.match(form, /value="WELL"/);
 assert.match(form, /value="PROPOSED"/);
});

const detail = { id: 'n', identity: 'i', name: 'Pozo', state: 'RUNNING', type: { vertical: 'EXTRACTION', role: 'GENERATOR', nodeType: 'WELL' },
  graphData: null, upkeepCosts: 1, operatingCosts: 2, lifespanInMonths: 120, maintenanceIntervalInDays: 30, wastePercentage: 2.5,
  startupDate: '2030-01-01T00:00:00Z', maintenanceDuration: 7, attributes: {} };
test('a loaded node round-trips its start-up date and maintenance duration into the edit payload', () => {
  const spec = NODE_TYPE_SPECS.find(s => s.type === 'WELL');
  const base = baseValuesFromDetail(detail);
  assert.equal(base.startupDate, '2030-01-01T00:00:00Z');
  assert.equal(base.maintenanceDuration, 7);
  assert.equal(base.wastePercentage, 2.5);
  const payload = buildNodePayload(spec, base, {}, {}, 'i');
  assert.equal(payload.startupDate, '2030-01-01T00:00:00Z');
  assert.equal(payload.maintenanceDuration, 7);
  assert.equal(payload.wastePercentage, 2.5);
});
test('a node without a start-up date sends none (never null), so the backend keeps whatever is stored', () => {
  const spec = NODE_TYPE_SPECS.find(s => s.type === 'WELL');
  for (const stored of [undefined, null]) {
    const base = baseValuesFromDetail({ ...detail, startupDate: stored, maintenanceDuration: null });
    assert.equal(base.maintenanceDuration, 0);
    const payload = buildNodePayload(spec, base, {}, {});
    assert.ok(!('startupDate' in payload));
  }
  assert.ok(!('startupDate' in buildNodePayload(spec, defaultBaseValues(), {}, {})));
});
test('the edit form shows start-up date, maintenance duration in hours and losses, and states that a date cannot be cleared', () => {
  const markup = renderToStaticMarkup(React.createElement(NodeFormPanel, { mode: 'edit', busy: false,
    initial: { type: 'WELL', base: baseValuesFromDetail(detail), typeFields: {} }, onSubmit: noop, onClose: noop }));
  assert.match(markup, /Puesta en marcha/);
  assert.match(markup, /type="date"[^>]*value="2030-01-01"|value="2030-01-01"[^>]*type="date"/);
  assert.match(markup, /Duración del mantenimiento \(horas\)/);
  assert.match(markup, /value="7"/);
  assert.match(markup, /Pérdidas \(%\)/);
  assert.match(markup, /value="2.5"/);
  assert.match(markup, /no borrar/);
});
