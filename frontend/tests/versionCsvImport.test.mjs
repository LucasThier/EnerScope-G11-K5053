import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createLoader } from './loadModule.mjs';

const load = createLoader();
const root = fileURLToPath(new URL('../src/', import.meta.url));
const csv = load(resolve(root, 'utils/versionCsvImport.ts'));
const errors = load(resolve(root, 'api/errors.ts'));

const UUID = '6f1c2a9e-0b7d-4c1e-9a52-3d8f7e4b1a10';
const OTHER_UUID = '0a8e5c1d-3f42-4b6a-8d17-9c2e4f6a8b01';

// ---- error mapping -------------------------------------------------------------------------------------------------

test('an identity that already exists in the version is translated with its line and uuid', () => {
  const message = `Invalid CSV record 7 (NODE): identity ${UUID} already exists in this version`;
  const expected =
    `Línea 7: la identidad ${UUID} ya existe en esta versión. Este importador solo agrega nodos nuevos: ` +
    'quitá esa fila o dejá la columna identity vacía.';
  assert.equal(errors.translateCsvImportMessage(message), expected);
  assert.equal(errors.csvImportErrorLine(message), 7);
  assert.deepEqual(errors.describeCsvImportError(message), { line: 7, text: expected, detail: null });
  assert.equal(errors.translateBackendMessage(message), expected, 'the shared translator knows it too');
});

test('an identity repeated in the file is translated with its line and uuid', () => {
  const message = `Invalid CSV record 3 (NODE): identity ${UUID} is repeated in the file`;
  const expected = `Línea 3: la identidad ${UUID} aparece repetida en el archivo. Cada nodo debe tener una identidad única.`;
  assert.equal(errors.translateCsvImportMessage(message), expected);
  assert.equal(errors.describeCsvImportError(message).line, 3);
  assert.equal(errors.translateBackendMessage(message), expected);
});

test('the identity messages are recognised for any record number and for an upper-case uuid', () => {
  const upper = UUID.toUpperCase();
  assert.match(errors.translateCsvImportMessage(`Invalid CSV record 10002 (NODE): identity ${upper} is repeated in the file`), /^Línea 10002: la identidad 6F1C2A9E/);
  assert.match(errors.translateCsvImportMessage(`Invalid CSV record 2 (NODE): identity ${OTHER_UUID} already exists in this version`), /^Línea 2: la identidad 0a8e5c1d/);
});

test('the identity messages without a record number are not guessed: generic text and the original as detail', () => {
  const message = `Invalid CSV record (NODE): identity ${UUID} already exists in this version`;
  assert.equal(errors.translateCsvImportMessage(message), null);
  assert.equal(errors.csvImportErrorLine(message), null);
  assert.deepEqual(errors.describeCsvImportError(message), {
    line: null,
    text: 'El importador rechazó el archivo.',
    detail: message,
  });
  assert.equal(errors.translateBackendMessage(message), message, 'the shared translator leaves it alone');
});

test('a malformed uuid is not taken for the identity rule: it falls to the row-cause wrapper', () => {
  const message = 'Invalid CSV record 4 (NODE): identity not-a-uuid already exists in this version';
  assert.equal(errors.translateCsvImportMessage(message), 'Línea 4 (nodo): identity not-a-uuid already exists in this version');
});

test('a failed row of the saved node keeps its cause, translated when the cause is known', () => {
  assert.equal(
    errors.translateCsvImportMessage('Invalid CSV record 5 (NODE): La duración del mantenimiento no puede ser negativa'),
    'Línea 5 (nodo): La duración del mantenimiento no puede ser negativa',
  );
  assert.equal(
    errors.translateCsvImportMessage("Invalid CSV record 6 (CONNECTION): Node not found with id: abc"),
    'Línea 6 (conexión): El nodo no existe o ya fue eliminado.',
  );
});

test('the other importer messages are translated by pattern', () => {
  const t = errors.translateCsvImportMessage;
  assert.equal(t('CSV record 4 has 3 fields; expected 12'), 'Línea 4: tiene 3 campos y el encabezado define 12. Revisá las comas y las comillas.');
  assert.equal(t("CSV record 2 (NODE) is missing required field 'name'"), 'Línea 2: a la fila de nodo le falta el campo obligatorio «name».');
  assert.equal(t("CSV record 3 (WELL) has a value in unsupported column 'length'"), 'Línea 3: la columna «length» no corresponde a un WELL. Dejala vacía en esa fila.');
  assert.equal(t("Unsupported nodeKind 'POZO' in CSV record 2. Supported values: WELL, PIPELINE"), 'Línea 2: el tipo de nodo «POZO» no existe. Valores admitidos: WELL, PIPELINE.');
  assert.equal(t('CSV record 9 has invalid JSON in column \'type\''), 'Línea 9: la columna «type» no contiene un JSON válido.');
  assert.equal(t("CSV record 5 column 'identity' must contain a UUID"), 'Línea 5: la columna identity debe contener un UUID válido o quedar vacía.');
  assert.equal(t("CSV record 3 (CONNECTION) references unknown node id 'x' in 'toNodeId'"), 'Línea 3: la conexión usa «x» en toNodeId, pero ningún nodo del archivo tiene ese id.');
  assert.equal(t('CSV file must be 10 MB or smaller'), 'El archivo supera el máximo de 10 MB.');
  assert.equal(t('CSV file must be valid UTF-8'), 'El archivo tiene que estar guardado como CSV UTF-8.');
  assert.equal(t('Unknown CSV header(s): foo, bar'), 'El encabezado tiene columnas que el importador no conoce: foo, bar.');
  assert.equal(t('CSV exceeds the maximum of 10000 rows'), 'El archivo supera el máximo de 10000 filas de datos.');
  assert.equal(t('CSV can contain only one SCENARIO record'), 'El archivo puede tener una sola fila SCENARIO.');
});

test('a row message that is not known keeps its line and shows the original as detail; a file one does not invent a line', () => {
  const row = "CSV record 8 (NODE) has something new 'x'";
  assert.deepEqual(errors.describeCsvImportError(row), { line: 8, text: 'Línea 8: la fila no es válida.', detail: row });
  const file = 'Something else entirely';
  assert.deepEqual(errors.describeCsvImportError(file), { line: null, text: 'El importador rechazó el archivo.', detail: file });
});

test('the previous translations and passthroughs are unchanged', () => {
  assert.equal(errors.translateBackendMessage('Version name cannot be null'), 'El nombre de la versión es obligatorio.');
  assert.equal(errors.translateBackendMessage('You are not allowed to edit this version'), 'No tenés permiso para editar esta versión.');
  assert.equal(errors.translateBackendMessage('Una versión admite como máximo 20'), 'Esta versión ya tiene el máximo de 20 escenarios. Eliminá alguno para crear otro.');
  assert.equal(errors.translateBackendMessage('CSV header is missing required column(s): mail'), 'Al archivo le faltan columnas obligatorias. Descargá la plantilla para ver los nombres que acepta.');
  assert.equal(errors.translateBackendMessage('The CSV file is empty'), 'El archivo no tiene filas.');
  assert.equal(errors.translateBackendMessage('Some unknown backend text'), 'Some unknown backend text');
});

// ---- parsing and analysis ------------------------------------------------------------------------------------------

const HEAD = 'nodeKind,name,state,lifespanInMonths,upkeepCosts,maintenanceIntervalInDays,operatingCosts,wastePercentage,type,investmentCost,identity';
const typeCell = (vertical, role, nodeType) => `"{""vertical"":""${vertical}"",""role"":""${role}"",""nodeType"":""${nodeType}""}"`;
const well = (identity = '') => `WELL,Pozo,RUNNING,240,1,30,2,0.1,${typeCell('EXTRACTION', 'GENERATOR', 'WELL')},"{""components"":[]}",${identity}`;
const row = (kind, typeText) => `${kind},N,RUNNING,240,1,30,2,0.1,${typeText},"{""components"":[]}",`;
const rawCell = (text) => `"${text.replace(/"/g, '""')}"`;

test('the parser reads quotes, escaped quotes, embedded line breaks, CRLF and a BOM like the backend', () => {
  const { records, error } = csv.parseCsvRecords('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n"two\nlines", z \r\n');
  assert.equal(error, null);
  assert.deepEqual(records, [['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', 'z']]);
});

test('malformed quoting is reported', () => {
  assert.match(csv.parseCsvRecords('a,b\n"x"y,1').error, /después de unas comillas/);
  assert.match(csv.parseCsvRecords('a,b\nx"y,1').error, /dentro de un campo/);
  assert.match(csv.parseCsvRecords('a,b\n"x,1').error, /nunca se cierra/);
});

test('a clean file is summarised: nodes, verticals, no problems', () => {
  const analysis = csv.analyzeNodesCsv(`${HEAD}\n${well()}\n${well(UUID)}\n`);
  assert.deepEqual(analysis.problems, []);
  assert.equal(analysis.nodeCount, 2);
  assert.equal(analysis.identityCount, 1);
  assert.deepEqual(analysis.verticals, ['EXTRACTION']);
  assert.equal(csv.importSummary(analysis), '2 nodos');
});

test('records are numbered with the header as 1 and blank lines skipped, so the first data row is line 2', () => {
  const analysis = csv.analyzeNodesCsv(`${HEAD}\n\n${well(UUID)}\n\n${well(UUID)}\n`);
  assert.deepEqual(analysis.problems, [
    { line: 3, message: `la identidad ${UUID} aparece repetida en el archivo. Cada nodo debe tener una identidad única.` },
  ]);
  assert.equal(csv.formatProblem(analysis.problems[0]), `Línea 3: la identidad ${UUID} aparece repetida en el archivo. Cada nodo debe tener una identidad única.`);
});

test('identity must be a uuid when present and may be empty', () => {
  const analysis = csv.analyzeNodesCsv(`${HEAD}\n${well('abc')}\n${well()}\n`);
  assert.equal(analysis.problems.length, 1);
  assert.equal(analysis.problems[0].line, 2);
  assert.match(analysis.problems[0].message, /identity debe contener un UUID/);
  assert.deepEqual(csv.analyzeNodesCsv(`${HEAD.replace(',identity', '')}\n${well().replace(/,$/, '')}\n`).problems, []);
});

test('file level problems stop the analysis with one message', () => {
  const only = (raw) => csv.analyzeNodesCsv(raw).problems.map((p) => p.message);
  assert.deepEqual(only('   '), ['El archivo está vacío.']);
  assert.deepEqual(only(HEAD), ['El archivo necesita un encabezado y al menos una fila de datos.']);
  assert.deepEqual(only('name,state\nx,y'), ['Al encabezado le falta la columna nodeKind.']);
  assert.deepEqual(only('nodeKind,nodeKind\nWELL,WELL'), ['El encabezado repite el nombre de una columna.']);
  assert.deepEqual(only('nodeKind,\nWELL,'), ['El encabezado tiene una columna sin nombre.']);
  assert.match(only('nodeKind,name\nWELL,�')[0], /UTF-8/);
  assert.match(only(`nodeKind\n${'WELL\n'.repeat(10001)}`)[0], /10001 filas de datos y el máximo es 10000/);
});

test('rows with the wrong number of fields, an unknown kind or recordType are reported with their line', () => {
  const analysis = csv.analyzeNodesCsv('recordType,nodeKind,name\nNODE,WELL,a\nNODE,POZO,b\nFOO,WELL,c\nNODE,WELL\n');
  assert.deepEqual(analysis.problems.map((p) => p.line), [3, 4, 5]);
  assert.match(analysis.problems[0].message, /«POZO» no existe/);
  assert.match(analysis.problems[1].message, /«FOO» no existe/);
  assert.match(analysis.problems[2].message, /tiene 2 campos y el encabezado define 3/);
});

test('connections and the scenario row are counted, and a second scenario row is a problem', () => {
  const head = 'recordType,nodeKind,name,fromNodeId,toNodeId,economicScenario';
  const ok = csv.analyzeNodesCsv(`${head}\nNODE,WELL,a,,,\nCONNECTION,,,a,b,\nSCENARIO,,,,,{}\n`);
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.connectionCount, 1);
  assert.equal(ok.scenarioCount, 1);
  assert.equal(csv.importSummary(ok), '1 nodo, 1 conexión, configuración económica');
  const twice = csv.analyzeNodesCsv(`${head}\nNODE,WELL,a,,,\nSCENARIO,,,,,{}\nSCENARIO,,,,,{}\n`);
  assert.deepEqual(twice.problems.map((p) => p.line), [4]);
});

test('a file with no node rows, or economic profiles without a scenario row, is flagged', () => {
  assert.deepEqual(csv.analyzeNodesCsv('recordType,nodeKind\nCONNECTION,\n').problems.map((p) => p.message), ['El archivo necesita al menos una fila de nodo (NODE).']);
  const profile = csv.analyzeNodesCsv('nodeKind,name,economicProfile\nWELL,a,"{}"\n');
  assert.equal(profile.hasEconomicProfiles, true);
  assert.deepEqual(profile.problems.map((p) => p.message), ['Hay nodos con economicProfile, pero falta la fila SCENARIO con economicScenario.']);
});

test('a refused connection identity is translated with its line and uuid, from the file and from the version', () => {
  const repeated = `Invalid CSV record 6 (CONNECTION): identity ${UUID} is repeated in the file`;
  const repeatedText = `Línea 6: la identidad ${UUID} aparece en más de una conexión del archivo. Cada conexión debe tener una identidad única.`;
  assert.deepEqual(errors.describeCsvImportError(repeated), { line: 6, text: repeatedText, detail: null });

  const existing = `Invalid CSV record 4 (CONNECTION): identity ${OTHER_UUID} already exists in this version`;
  const existingText =
    `Línea 4: la identidad ${OTHER_UUID} ya la tiene una conexión de esta versión. El importador no reemplaza ` +
    'conexiones: quitá esa fila o dejá la columna identity vacía.';
  assert.deepEqual(errors.describeCsvImportError(existing), { line: 4, text: existingText, detail: null });
  const failure = csv.classifyImportFailure({ status: 400, canceled: false, message: existing, fallback: 'fallback' });
  assert.deepEqual([failure.kind, failure.line, failure.text], ['rejected', 4, existingText]);
});

test('the editor call that repeats a connection identity is translated too', () => {
  assert.equal(
    errors.translateBackendMessage(`Connection identity ${UUID} already exists in this version`),
    `Ya hay una conexión con la identidad ${UUID} en esta versión. No se guardó nada.`,
  );
});

// ---- templates ------------------------------------------------------------------------------------------------------

test('the example files analyse clean and carry no identity column that could collide', () => {
  const operational = csv.buildTemplateCsv('operational');
  const full = csv.buildTemplateCsv('full');
  for (const text of [operational, full]) {
    assert.ok(!csv.parseCsvRecords(text).records[0].includes('identity'));
    assert.deepEqual(csv.analyzeNodesCsv(text).problems, []);
  }
  assert.equal(csv.analyzeNodesCsv(operational).nodeCount, 1);
  const analysis = csv.analyzeNodesCsv(full);
  assert.deepEqual([analysis.nodeCount, analysis.connectionCount, analysis.scenarioCount, analysis.hasEconomicProfiles], [2, 1, 1, true]);
  assert.deepEqual(analysis.verticals, ['EXTRACTION', 'TRANSPORTATION']);
});

test('the JSON cells of the example files survive the CSV round trip', () => {
  const { records } = csv.parseCsvRecords(csv.buildTemplateCsv('full'));
  const header = records[0];
  const scenario = records.find((row) => row[header.indexOf('recordType')] === 'SCENARIO');
  const parsed = JSON.parse(scenario[header.indexOf('economicScenario')]);
  assert.deepEqual(parsed.boundary, ['empresa-1']);
  assert.equal(parsed.taxEntities[0].id, 'empresa-1');
  const node = records[1];
  assert.equal(JSON.parse(node[header.indexOf('type')]).nodeType, 'TREATMENT_PLANT');
  assert.deepEqual(JSON.parse(node[header.indexOf('economicProfile')]).ownership, [{ taxEntityId: 'empresa-1', share: 1 }]);
  assert.equal(csv.templateFileName('operational'), 'plantilla-nodos.csv');
  assert.equal(csv.templateFileName('connections'), 'plantilla-nodos-y-conexiones.csv');
  assert.equal(csv.templateFileName('full'), 'plantilla-nodos-con-economia.csv');
});

test('the help text states that identity is optional and what it may not be', () => {
  assert.match(csv.IDENTITY_HELP, /opcional/);
  assert.match(csv.IDENTITY_HELP, /no exista ya en esta versión/);
  assert.match(csv.IDENTITY_HELP, /no se repita en el archivo/);
});

const TEMPLATE_KINDS = ['operational', 'connections', 'full'];
const { canConnect } = load(resolve(root, 'components/editor/nodeCatalog.ts'));

/** The CONNECTION rows of a template as [source nodeType, target nodeType], in the spelling of `NodeTypeEnum`. */
function templateConnections(kind) {
  const { records } = csv.parseCsvRecords(csv.buildTemplateCsv(kind));
  const [header, ...rows] = records;
  const cell = (record, name) => record[header.indexOf(name)];
  const typeById = new Map(
    rows
      .filter((r) => cell(r, 'recordType') === 'NODE')
      .map((r) => [cell(r, 'id'), csv.NODE_TYPE_RULES[cell(r, 'nodeKind')].nodeType]),
  );
  return rows
    .filter((r) => cell(r, 'recordType') === 'CONNECTION')
    .map((r) => [typeById.get(cell(r, 'fromNodeId')), typeById.get(cell(r, 'toNodeId'))]);
}

test('every connection of every example file is one the editor allows', () => {
  for (const kind of TEMPLATE_KINDS) {
    const connections = templateConnections(kind);
    assert.equal(connections.length, kind === 'operational' ? 0 : 1, kind);
    for (const [from, to] of connections) {
      assert.ok(from && to, `${kind}: both ends are nodes of the file`);
      assert.equal(canConnect(from, to), true, `${kind}: ${from} -> ${to}`);
    }
  }
});

test('the nodes-and-connections example has no economics and needs no economic permission', () => {
  const text = csv.buildTemplateCsv('connections');
  const { records } = csv.parseCsvRecords(text);
  assert.ok(!records[0].includes('economicProfile'));
  assert.ok(!records[0].includes('economicScenario'));
  assert.ok(!records[0].includes('identity'));
  assert.ok(!records.some((record) => record.includes('SCENARIO')));
  const analysis = csv.analyzeNodesCsv(text);
  assert.deepEqual(analysis.problems, []);
  assert.deepEqual([analysis.nodeCount, analysis.connectionCount, analysis.scenarioCount, analysis.hasEconomicProfiles], [2, 1, 0, false]);
  assert.deepEqual(csv.importPermissionBlockers(analysis, version({ canEditEconomicConfiguration: false })), []);
});

test('the copies the backend imports are byte for byte what the screen downloads', () => {
  const { withBom } = load(resolve(root, 'utils/csvImport.ts'));
  for (const kind of TEMPLATE_KINDS) {
    const copy = readFileSync(
      new URL(`../../backend/src/test/resources/csv-templates/${csv.templateFileName(kind)}`, import.meta.url),
      'utf8',
    );
    assert.equal(copy, withBom(csv.buildTemplateCsv(kind)), kind);
  }
});

// ---- permissions ---------------------------------------------------------------------------------------------------

const version = (over = {}) => ({
  versionId: 'v1',
  canEdit: true,
  canEditConnections: true,
  canEditEconomicConfiguration: true,
  editableVerticals: ['EXTRACTION', 'TRANSPORTATION', 'LIQUEFACTION', 'EXPORT', 'INTERNAL_CONSUMPTION'],
  ...over,
});
const access = (...versions) => ({ projectId: 'p', versions });

test('importing is denied by default: no access data, an unknown version or no edit right', () => {
  assert.equal(csv.canImportInto(null, 'v1'), false);
  assert.equal(csv.canImportInto(undefined, 'v1'), false);
  assert.equal(csv.canImportInto(access(version()), null), false);
  assert.equal(csv.canImportInto(access(version()), 'other'), false);
  assert.equal(csv.canImportInto(access(version({ canEdit: false })), 'v1'), false);
  assert.equal(csv.canImportInto(access(version()), 'v1'), true);
});

test('what the file needs is checked against the caller: verticals, connections and economics', () => {
  const full = csv.analyzeNodesCsv(csv.buildTemplateCsv('full'));
  assert.deepEqual(csv.importPermissionBlockers(full, version()), []);
  assert.deepEqual(csv.importPermissionBlockers(full, null), [csv.NO_IMPORT_PERMISSION_MESSAGE]);
  assert.deepEqual(csv.importPermissionBlockers(full, version({ canEdit: false })), [csv.NO_IMPORT_PERMISSION_MESSAGE]);
  const noTransport = csv.importPermissionBlockers(full, version({ editableVerticals: ['EXTRACTION'] }));
  assert.equal(noTransport.length, 1);
  assert.match(noTransport[0], /Transporte/);
  assert.match(csv.importPermissionBlockers(full, version({ canEditConnections: false }))[0], /conexiones/);
  assert.match(csv.importPermissionBlockers(full, version({ canEditEconomicConfiguration: false }))[0], /configuración económica/);
  const operational = csv.analyzeNodesCsv(csv.buildTemplateCsv('operational'));
  assert.deepEqual(csv.importPermissionBlockers(operational, version({ canEditConnections: false, canEditEconomicConfiguration: false })), []);
});

// ---- warnings, start and results -----------------------------------------------------------------------------------

test('the warnings say in one line that the import only adds and cannot be undone; the scenario row adds the economics one', () => {
  const operational = csv.importWarnings(csv.analyzeNodesCsv(csv.buildTemplateCsv('operational')), 'V2');
  assert.deepEqual(operational.map((w) => w.id), ['adds-only']);
  assert.equal(
    operational[0].text,
    'Solo agrega nodos a «V2» (los que ya están quedan duplicados) y no hay deshacer: los nodos importados se borran uno por uno desde el editor.',
  );
  const full = csv.importWarnings(csv.analyzeNodesCsv(csv.buildTemplateCsv('full')), 'V2');
  assert.deepEqual(full.map((w) => w.id), ['adds-only', 'replaces-base-economics']);
  assert.equal(
    full[1].text,
    'La fila SCENARIO reemplaza toda la configuración económica del escenario por defecto de esta versión. ' +
      'Los demás escenarios no se modifican, pero quedan desactualizados si usan los nodos nuevos.',
  );
});

test('the import starts only with a clean file, no blockers and the warnings confirmed', () => {
  const clean = csv.analyzeNodesCsv(csv.buildTemplateCsv('operational'));
  const dirty = csv.analyzeNodesCsv('x');
  const ok = { analysis: clean, blockers: [], confirmed: true, sending: false };
  assert.equal(csv.canStartImport(ok), true);
  assert.equal(csv.canStartImport({ ...ok, analysis: null }), false);
  assert.equal(csv.canStartImport({ ...ok, analysis: dirty }), false);
  assert.equal(csv.canStartImport({ ...ok, blockers: ['x'] }), false);
  assert.equal(csv.canStartImport({ ...ok, confirmed: false }), false);
  assert.equal(csv.canStartImport({ ...ok, sending: true }), false);
});

test('failures are classified: a rejected file imported nothing, no answer means uncertain', () => {
  const classify = (over) => csv.classifyImportFailure({ status: 400, canceled: false, message: null, fallback: 'fallback', ...over });
  const identity = classify({ message: `Invalid CSV record 7 (NODE): identity ${UUID} already exists in this version` });
  assert.equal(identity.kind, 'rejected');
  assert.equal(identity.line, 7);
  assert.match(identity.text, /^Línea 7: la identidad/);
  assert.equal(identity.detail, null);
  const unknown = classify({ message: 'Something odd' });
  assert.deepEqual([unknown.kind, unknown.text, unknown.detail], ['rejected', 'El importador rechazó el archivo.', 'Something odd']);
  assert.equal(classify({ status: 413 }).text, 'El archivo supera el máximo de 10 MB.');
  assert.deepEqual([classify({ status: 403 }).kind, classify({ status: 403 }).text], ['rejected', 'fallback']);
  assert.equal(classify({ status: 400, message: null }).text, 'fallback');
  for (const over of [{ status: null }, { status: 502 }, { status: 500 }, { status: null, canceled: true }]) {
    const failure = classify(over);
    assert.equal(failure.kind, 'uncertain');
    assert.match(failure.text, /Revisá los nodos de la versión en el editor/);
  }
  assert.match(classify({ status: null, canceled: true }).text, /^Cancelaste la importación\./);
});

test('the result messages and where the buttons lead', () => {
  assert.equal(csv.importedNodesMessage(1), 'Se importó 1 nodo.');
  assert.equal(csv.importedNodesMessage(12), 'Se importaron 12 nodos.');
  assert.deepEqual(csv.importDestinations('p 1', 'v/2'), {
    editor: '/editor?versionId=v%2F2',
    scenarios: '/projects/p%201/versions/v%2F2/scenarios',
  });
});

// ---- type / role / vertical coherence --------------------------------------------------------------------------------

// Written by hand from backend NodeTypeEnum.java: [nodeKind, vertical, role, type.nodeType]. The nodeType column keeps
// the enum's own spelling (PIPELINE_CONECTION, GROUND_LIQUEFACTION_PLANT, LNG_CAMER), not nodeKind's.
const EXPECTED = [
  ['WELL', 'EXTRACTION', 'GENERATOR', 'WELL'],
  ['GATHERING_NETWORK', 'EXTRACTION', 'INTERMEDIATE', 'GATHERING_NETWORK'],
  ['TREATMENT_PLANT', 'EXTRACTION', 'INTERMEDIATE', 'TREATMENT_PLANT'],
  ['PIPELINE', 'TRANSPORTATION', 'INTERMEDIATE', 'PIPELINE'],
  ['PIPELINE_CONNECTION', 'TRANSPORTATION', 'INTERMEDIATE', 'PIPELINE_CONECTION'],
  ['COMPRESSING_PLANT', 'TRANSPORTATION', 'INTERMEDIATE', 'COMPRESSING_PLANT'],
  ['GROUND_BASED_LIQUEFACTION_PLANT', 'LIQUEFACTION', 'INTERMEDIATE', 'GROUND_LIQUEFACTION_PLANT'],
  ['FLNG_UNIT', 'LIQUEFACTION', 'INTERMEDIATE', 'FLNG_UNIT'],
  ['LNG_CARRIER', 'EXPORT', 'SINK', 'LNG_CAMER'],
  ['SEAPORT_TERMINAL', 'EXPORT', 'SINK', 'SEAPORT_TERMINAL'],
  ['INTERNAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 'SINK', 'INTERNAL_CONSUMPTION'],
  ['INDUSTRIAL_CONSUMPTION', 'INTERNAL_CONSUMPTION', 'SINK', 'INDUSTRIAL_CONSUMPTION'],
];
const ROLES = ['GENERATOR', 'INTERMEDIATE', 'SINK'];
const VERTICALS = ['EXTRACTION', 'TRANSPORTATION', 'LIQUEFACTION', 'EXPORT', 'INTERNAL_CONSUMPTION'];
const messages = (raw) => csv.analyzeNodesCsv(raw).problems.map((p) => `Línea ${p.line}: ${p.message}`);

test('the type rules match the hand-written NodeTypeEnum matrix, one rule per supported nodeKind', () => {
  assert.deepEqual(
    Object.entries(csv.NODE_TYPE_RULES).map(([kind, r]) => [kind, r.vertical, r.role, r.nodeType]),
    EXPECTED,
  );
  assert.deepEqual(Object.keys(csv.NODE_TYPE_RULES).sort(), Object.keys(csv.NODE_KIND_VERTICAL).sort());
});

test('the vertical used for the edit permission is the NodeTypeEnum one for every kind, INDUSTRIAL_CONSUMPTION included', () => {
  for (const [kind, vertical] of EXPECTED) {
    assert.equal(csv.NODE_KIND_VERTICAL[kind], vertical, kind);
  }
  assert.equal(csv.NODE_KIND_VERTICAL.INDUSTRIAL_CONSUMPTION, 'INTERNAL_CONSUMPTION');
});

test('a file with an INDUSTRIAL_CONSUMPTION node needs the Consumo interno vertical, not Exportación', () => {
  const analysis = csv.analyzeNodesCsv(`${HEAD}\n${row('INDUSTRIAL_CONSUMPTION', typeCell('INTERNAL_CONSUMPTION', 'SINK', 'INDUSTRIAL_CONSUMPTION'))}\n`);
  assert.deepEqual(analysis.problems, []);
  assert.deepEqual(analysis.verticals, ['INTERNAL_CONSUMPTION']);
  assert.deepEqual(csv.importPermissionBlockers(analysis, version({ editableVerticals: ['INTERNAL_CONSUMPTION'] })), []);
  const onlyExport = csv.importPermissionBlockers(analysis, version({ editableVerticals: ['EXPORT'] }));
  assert.equal(onlyExport.length, 1);
  assert.match(onlyExport[0], /Consumo interno/);
});

test('a row whose type says what its nodeKind implies is clean, for every kind', () => {
  for (const [kind, vertical, role, nodeType] of EXPECTED) {
    assert.deepEqual(messages(`${HEAD}\n${row(kind, typeCell(vertical, role, nodeType))}\n`), [], kind);
  }
});

test('every wrong role is reported with the expected one and the line, for every kind', () => {
  for (const [kind, vertical, role, nodeType] of EXPECTED) {
    for (const wrong of ROLES.filter((r) => r !== role)) {
      assert.deepEqual(
        messages(`${HEAD}\n${row(kind, typeCell(vertical, wrong, nodeType))}\n`),
        [`Línea 2: ${kind} debe tener el rol ${role} (el archivo dice ${wrong})`],
        `${kind} with ${wrong}`,
      );
    }
  }
});

test('every wrong vertical is reported with the expected one and the line, for every kind', () => {
  for (const [kind, vertical, role, nodeType] of EXPECTED) {
    for (const wrong of VERTICALS.filter((v) => v !== vertical)) {
      assert.deepEqual(
        messages(`${HEAD}\n${row(kind, typeCell(wrong, role, nodeType))}\n`),
        [`Línea 2: ${kind} debe tener la vertical ${vertical} (el archivo dice ${wrong})`],
        `${kind} with ${wrong}`,
      );
    }
  }
});

test('the message of the screenshot: a SEAPORT_TERMINAL as INTERMEDIATE on line 9', () => {
  const good = row('WELL', typeCell('EXTRACTION', 'GENERATOR', 'WELL'));
  const bad = row('SEAPORT_TERMINAL', typeCell('EXPORT', 'INTERMEDIATE', 'SEAPORT_TERMINAL'));
  const raw = [HEAD, ...Array(7).fill(good), bad].join('\n');
  const analysis = csv.analyzeNodesCsv(raw);
  assert.equal(analysis.problems.length, 1);
  assert.equal(csv.formatProblem(analysis.problems[0]), 'Línea 9: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice INTERMEDIATE)');
});

test('type.nodeType uses the enum spelling, and the message explains it when it differs from nodeKind', () => {
  assert.deepEqual(messages(`${HEAD}\n${row('LNG_CARRIER', typeCell('EXPORT', 'SINK', 'LNG_CARRIER'))}\n`), [
    'Línea 2: LNG_CARRIER debe tener type.nodeType LNG_CAMER (el archivo dice LNG_CARRIER). Se escribe así aunque nodeKind use la ortografía LNG_CARRIER',
  ]);
  assert.deepEqual(messages(`${HEAD}\n${row('PIPELINE', typeCell('TRANSPORTATION', 'INTERMEDIATE', 'WELL'))}\n`), [
    'Línea 2: PIPELINE debe tener type.nodeType PIPELINE (el archivo dice WELL)',
  ]);
});

test('several errors in one file are all reported, in order, with the header counted as line 1', () => {
  const raw = [
    HEAD,
    well(),
    row('SEAPORT_TERMINAL', typeCell('EXPORT', 'INTERMEDIATE', 'SEAPORT_TERMINAL')),
    row('PIPELINE', typeCell('EXTRACTION', 'SINK', 'PIPELINE')),
    '',
    row('LNG_CARRIER', typeCell('EXPORT', 'SINK', 'LNG_CAMER')),
    row('FLNG_UNIT', typeCell('LIQUEFACTION', 'GENERATOR', 'FLNG_UNIT')),
  ].join('\n');
  const analysis = csv.analyzeNodesCsv(raw);
  assert.deepEqual(messages(raw), [
    'Línea 3: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice INTERMEDIATE)',
    'Línea 4: PIPELINE debe tener la vertical TRANSPORTATION (el archivo dice EXTRACTION)',
    'Línea 4: PIPELINE debe tener el rol INTERMEDIATE (el archivo dice SINK)',
    'Línea 6: FLNG_UNIT debe tener el rol INTERMEDIATE (el archivo dice GENERATOR)',
  ]);
  assert.equal(analysis.hiddenProblemCount, 0);
  assert.equal(analysis.nodeCount, 5);
});

test('a type cell that is empty, not JSON, not an object or missing keys is an error with its line and the right value', () => {
  const example = '{"vertical":"EXPORT","role":"SINK","nodeType":"SEAPORT_TERMINAL"}';
  assert.deepEqual(messages(`${HEAD}\n${row('SEAPORT_TERMINAL', '')}\n`), [`Línea 2: falta el valor de type. Para SEAPORT_TERMINAL es ${example}`]);
  assert.deepEqual(messages(`${HEAD}\n${row('SEAPORT_TERMINAL', rawCell('{"vertical": EXPORT}'))}\n`), [
    `Línea 2: la columna type no contiene un JSON válido. Para SEAPORT_TERMINAL tiene que ser ${example}`,
  ]);
  for (const text of ['[1,2]', '"SINK"', 'null', '7']) {
    assert.deepEqual(messages(`${HEAD}\n${row('SEAPORT_TERMINAL', rawCell(text))}\n`), [
      `Línea 2: la columna type debe ser un objeto JSON. Para SEAPORT_TERMINAL es ${example}`,
    ], text);
  }
  assert.deepEqual(messages(`${HEAD}\n${row('SEAPORT_TERMINAL', rawCell('{"vertical":"EXPORT"}'))}\n`), [
    'Línea 2: SEAPORT_TERMINAL debe tener el rol SINK (el archivo no lo indica)',
    'Línea 2: SEAPORT_TERMINAL debe tener type.nodeType SEAPORT_TERMINAL (el archivo no lo indica)',
  ]);
  assert.deepEqual(messages(`${HEAD}\n${row('SEAPORT_TERMINAL', rawCell('{"vertical":"EXPORT","role":5,"nodeType":"SEAPORT_TERMINAL"}'))}\n`), [
    'Línea 2: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice 5)',
  ]);
});

test('the kind is read case-insensitively, a wrong type is not checked when the kind is unknown, nor without a type column', () => {
  assert.deepEqual(messages(`${HEAD}\n${row('seaport_terminal', typeCell('EXPORT', 'INTERMEDIATE', 'SEAPORT_TERMINAL'))}\n`), [
    'Línea 2: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice INTERMEDIATE)',
  ]);
  const unknown = messages(`${HEAD}\n${row('POZO', typeCell('EXPORT', 'SINK', 'X'))}\n`);
  assert.equal(unknown.length, 1);
  assert.match(unknown[0], /«POZO» no existe/);
  assert.deepEqual(messages('nodeKind,name\nSEAPORT_TERMINAL,a\n'), []);
});

test('rows that are not NODE rows are not checked against the type rules', () => {
  const head = 'recordType,nodeKind,name,type,fromNodeId,toNodeId';
  assert.deepEqual(messages(`${head}\nNODE,WELL,a,${typeCell('EXTRACTION', 'GENERATOR', 'WELL')},,\nCONNECTION,,,,a,a\n`), []);
});

test('only the first 50 problems are listed and the rest are counted', () => {
  const bad = row('SEAPORT_TERMINAL', typeCell('EXPORT', 'INTERMEDIATE', 'SEAPORT_TERMINAL'));
  const analysis = csv.analyzeNodesCsv([HEAD, ...Array(60).fill(bad)].join('\n'));
  assert.equal(csv.MAX_PROBLEMS, 50);
  assert.equal(analysis.problems.length, 50);
  assert.equal(analysis.hiddenProblemCount, 10);
  assert.deepEqual([analysis.problems[0].line, analysis.problems[49].line], [2, 51]);
  assert.equal(csv.hiddenProblemsMessage(10), 'Y 10 problemas más.');
  assert.equal(csv.hiddenProblemsMessage(1), 'Y 1 problema más.');
  assert.equal(csv.analyzeNodesCsv([HEAD, ...Array(50).fill(bad)].join('\n')).hiddenProblemCount, 0);
});

test('a file with problems cannot start the import, whichever the problem', () => {
  const analysis = csv.analyzeNodesCsv(`${HEAD}\n${row('SEAPORT_TERMINAL', typeCell('EXPORT', 'INTERMEDIATE', 'SEAPORT_TERMINAL'))}\n`);
  assert.equal(csv.canStartImport({ analysis, blockers: [], confirmed: true, sending: false }), false);
});

test('the help text says the role and the vertical come from the node type', () => {
  assert.match(csv.NODE_TYPE_HELP, /rol y la vertical se deducen del tipo de nodo/);
  assert.match(csv.NODE_TYPE_HELP, /plantillas/);
});

test('the example files agree with the type rules', () => {
  const { records } = csv.parseCsvRecords(csv.buildTemplateCsv('full'));
  const header = records[0];
  for (const record of records.filter((r) => r[header.indexOf('recordType')] === 'NODE')) {
    const rule = csv.NODE_TYPE_RULES[record[header.indexOf('nodeKind')]];
    assert.deepEqual(JSON.parse(record[header.indexOf('type')]), { vertical: rule.vertical, role: rule.role, nodeType: rule.nodeType });
  }
});

// ---- the confirm button --------------------------------------------------------------------------------------------

const counted = (nodeCount, connectionCount, problems = []) => ({ nodeCount, connectionCount, problems });

test('the button says plain "Importar" without a file, with problems or with no nodes', () => {
  assert.equal(csv.importButtonLabel(null), 'Importar');
  assert.equal(csv.importButtonLabel(counted(2, 1, [{ line: 2, message: 'x' }])), 'Importar');
  assert.equal(csv.importButtonLabel(counted(0, 0)), 'Importar');
  assert.equal(csv.importButtonLabel(counted(0, 3)), 'Importar');
});

test('the button counts nodes and mentions connections only when the file has them', () => {
  assert.equal(csv.importButtonLabel(counted(1, 0)), 'Importar 1 nodo');
  assert.equal(csv.importButtonLabel(counted(5, 0)), 'Importar 5 nodos');
  assert.equal(csv.importButtonLabel(counted(1, 1)), 'Importar 1 nodo y 1 conexión');
  assert.equal(csv.importButtonLabel(counted(1, 4)), 'Importar 1 nodo y 4 conexiones');
  assert.equal(csv.importButtonLabel(counted(7, 1)), 'Importar 7 nodos y 1 conexión');
  assert.equal(csv.importButtonLabel(counted(12, 30)), 'Importar 12 nodos y 30 conexiones');
});

test('the button writes large counts the Argentine way', () => {
  const big = (n) => n.toLocaleString('es-AR');
  assert.equal(csv.importButtonLabel(counted(10000, 9999)), `Importar ${big(10000)} nodos y ${big(9999)} conexiones`);
});

// ---- the backend's own messages for the same rule -----------------------------------------------------------------

test('the backend role and vertical messages are translated, with their line when the row is named', () => {
  const t = errors.translateCsvImportMessage;
  assert.equal(
    t('Invalid CSV record 9 (SEAPORT_TERMINAL): Node role does not match its type: SEAPORT_TERMINAL is SINK, not INTERMEDIATE'),
    'Línea 9: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice INTERMEDIATE)',
  );
  assert.equal(
    t('Invalid CSV record 4 (NODE): Node vertical does not match its type: PIPELINE belongs to TRANSPORTATION, not EXTRACTION'),
    'Línea 4: PIPELINE debe tener la vertical TRANSPORTATION (el archivo dice EXTRACTION)',
  );
  assert.equal(t('Node role does not match its type: WELL is GENERATOR, not SINK'), 'WELL debe tener el rol GENERATOR (el archivo dice SINK)');
  assert.equal(
    t('Node vertical does not match its type: LNG_CAMER belongs to EXPORT, not LIQUEFACTION'),
    'LNG_CAMER debe tener la vertical EXPORT (el archivo dice LIQUEFACTION)',
  );
});

test('the translated role message reaches the screen with its line and no original detail', () => {
  const message = 'Invalid CSV record 9 (SEAPORT_TERMINAL): Node role does not match its type: SEAPORT_TERMINAL is SINK, not INTERMEDIATE';
  assert.deepEqual(errors.describeCsvImportError(message), {
    line: 9,
    text: 'Línea 9: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice INTERMEDIATE)',
    detail: null,
  });
  const failure = csv.classifyImportFailure({ status: 400, canceled: false, message, fallback: 'fallback' });
  assert.deepEqual([failure.kind, failure.line, failure.detail], ['rejected', 9, null]);
  assert.equal(errors.translateBackendMessage(message), 'Línea 9: SEAPORT_TERMINAL debe tener el rol SINK (el archivo dice INTERMEDIATE)');
});

test('a mismatch message that does not fit the known shape is left alone', () => {
  const odd = 'Node role does not match its type: something unexpected';
  assert.equal(errors.translateCsvImportMessage(odd), null);
  assert.equal(errors.translateBackendMessage(odd), odd);
});

// ---- nodes the version already has (duplicate warning, economics, reload after an uncertain result) ---------------

const diagramOf = (...nodes) => ({
  versionId: 'v',
  connections: [],
  nodes: nodes.map(([name, nodeType, state = 'PROPOSED'], i) => ({
    id: `n${i}`, identity: `i${i}`, name, state, type: { vertical: 'EXTRACTION', role: 'INTERMEDIATE', nodeType }, graphData: null,
  })),
});
const connectionsTemplate = () => csv.analyzeNodesCsv(csv.buildTemplateCsv('connections'));
const fullTemplate = () => csv.analyzeNodesCsv(csv.buildTemplateCsv('full'));

test('the analysis keeps each NODE row with its name and the backend spelling of its type', () => {
  assert.deepEqual(connectionsTemplate().nodes, [
    { name: 'Planta de tratamiento 1', nodeType: 'TREATMENT_PLANT' },
    { name: 'Gasoducto 1', nodeType: 'PIPELINE' },
  ]);
  const carrier = csv.analyzeNodesCsv('nodeKind,name\nLNG_CARRIER,Buque 1\nNOPE,Raro\n');
  assert.deepEqual(carrier.nodes, [{ name: 'Buque 1', nodeType: 'LNG_CAMER' }, { name: 'Raro', nodeType: null }]);
});

test('names match without regard to case or extra spaces, and only with the same type', () => {
  assert.equal(csv.normalizeNodeName('  Planta   de  Tratamiento 1 '), 'planta de tratamiento 1');
  assert.equal(csv.nodeMatchKey('GASODUCTO  1', 'PIPELINE'), csv.nodeMatchKey(' gasoducto 1', 'PIPELINE'));
  assert.notEqual(csv.nodeMatchKey('Gasoducto 1', 'PIPELINE'), csv.nodeMatchKey('Gasoducto 1', 'COMPRESSING_PLANT'));
  const check = csv.checkExistingNodes(
    connectionsTemplate(),
    diagramOf(['  PLANTA de tratamiento   1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'COMPRESSING_PLANT']),
  );
  assert.equal(check.matchCount, 1);
  assert.deepEqual(check.matchNames, ['Planta de tratamiento 1']);
});

test('REMOVED nodes do not count as existing nor as nodes the economics would leave without a profile', () => {
  const removed = diagramOf(['Planta de tratamiento 1', 'TREATMENT_PLANT', 'REMOVED'], ['Gasoducto 1', 'PIPELINE', 'REMOVED']);
  const check = csv.checkExistingNodes(fullTemplate(), removed);
  assert.deepEqual(check, { known: true, existingNodeCount: 0, matchCount: 0, matchNames: [], replacesEconomics: false });
  assert.equal(csv.needsExistingNodesConfirmation(check), false);
  assert.equal(csv.existingNodesWarning(check, 'V1'), null, 'no match: the flow goes on as before');
});

test('the duplicate warning says how many already exist, lists the first five names and that copies are added', () => {
  const twice = csv.checkExistingNodes(connectionsTemplate(), diagramOf(['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE']));
  assert.deepEqual(csv.existingNodesWarning(twice, 'V1'), {
    title: 'Estos nodos ya están en la versión',
    paragraphs: [
      '2 nodos del archivo ya existen en «V1» con el mismo nombre y tipo: «Planta de tratamiento 1» y «Gasoducto 1». ' +
        'El importador solo agrega nodos: si seguís, quedan copias en la versión.',
    ],
  });
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const file = csv.analyzeNodesCsv(`nodeKind,name\n${names.map((n) => `WELL,Pozo ${n}`).join('\n')}\nWELL,pozo a\n`);
  const seven = csv.checkExistingNodes(file, diagramOf(...names.map((n) => [`Pozo ${n}`, 'WELL'])));
  assert.equal(seven.matchCount, 8, 'every row counts, a repeated one too');
  assert.equal(seven.matchNames.length, 7, 'names are listed once');
  assert.match(csv.existingNodesWarning(seven, 'V1').paragraphs[0], /^8 nodos del archivo ya existen en «V1» con el mismo nombre y tipo: «Pozo A», «Pozo B», «Pozo C», «Pozo D», «Pozo E» y 2 más\. /);
  const one = csv.checkExistingNodes(csv.analyzeNodesCsv('nodeKind,name\nWELL,Pozo Norte\n'), diagramOf(['Pozo Norte', 'WELL']));
  assert.match(csv.existingNodesWarning(one, 'V1').paragraphs[0], /^1 nodo del archivo ya existe en «V1» con el mismo nombre y tipo: «Pozo Norte»\./);
});

test('a file with a SCENARIO row over a version with nodes also warns that the base economics is replaced', () => {
  const other = diagramOf(['Pozo Norte', 'WELL'], ['Pozo Sur', 'WELL']);
  const economicsOnly = csv.existingNodesWarning(csv.checkExistingNodes(fullTemplate(), other), 'V1');
  assert.deepEqual(economicsOnly, {
    title: 'La economía del escenario por defecto se reemplaza',
    paragraphs: [
      'El archivo trae configuración económica (fila SCENARIO): reemplaza entera la configuración del escenario por defecto de esta versión, ' +
        'y los 2 nodos que la versión ya tiene pierden su perfil económico en ese escenario, si lo tenían. Los demás escenarios no cambian.',
    ],
  });
  // With repeats, one paragraph: the economics replacement is already said in «Antes de importar».
  const both = csv.existingNodesWarning(csv.checkExistingNodes(fullTemplate(), diagramOf(['Gasoducto 1', 'PIPELINE'])), 'V1');
  assert.equal(both.title, 'Estos nodos ya están en la versión');
  assert.equal(both.paragraphs.length, 1);
  assert.match(both.paragraphs[0], /^1 nodo del archivo ya existe en «V1»/);
  // Without a SCENARIO row, or on an empty version, there is nothing about economics.
  assert.equal(csv.checkExistingNodes(connectionsTemplate(), other).replacesEconomics, false);
  assert.equal(csv.checkExistingNodes(fullTemplate(), diagramOf()).replacesEconomics, false);
});

test('when the version could not be read, the import still asks before sending', () => {
  const check = csv.checkExistingNodes(connectionsTemplate(), null);
  assert.equal(check.known, false);
  assert.equal(csv.needsExistingNodesConfirmation(check), true);
  assert.deepEqual(csv.existingNodesWarning(check, 'V1'), {
    title: 'No pudimos revisar los nodos de la versión',
    paragraphs: [
      'No se pudieron leer los nodos actuales de «V1» para buscar repetidos. ' +
        'El importador solo agrega: si este archivo ya se importó antes, importarlo otra vez duplica sus nodos.',
    ],
  });
});

const failing = (failure) => async () => { throw failure; };
const classifyAs = (kind) => () => ({ kind, text: 't', line: null, detail: null });

test('a canceled or lost import reads the version again and says whether the nodes are already there', async () => {
  let reloads = 0;
  const landed = await csv.attemptImport({
    analysis: connectionsTemplate(),
    send: failing(new Error('canceled')),
    loadDiagram: async () => { reloads += 1; return diagramOf(['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE']); },
    classify: classifyAs('uncertain'),
  });
  assert.equal(reloads, 1);
  assert.equal(landed.ok, false);
  assert.equal(landed.reload.matchCount, 2);
  assert.equal(
    csv.uncertainReloadMessage(landed.reload),
    'Volvimos a leer la versión y ya tiene 2 nodos con el mismo nombre y tipo que el archivo: ' +
      'es probable que la importación se haya completado. Revisala en el editor antes de reintentar.',
  );
  const notYet = await csv.attemptImport({
    analysis: connectionsTemplate(), send: failing(new Error('net')), loadDiagram: async () => diagramOf(), classify: classifyAs('uncertain'),
  });
  assert.match(csv.uncertainReloadMessage(notYet.reload), /todavía no aparecen los nodos del archivo, pero el servidor puede terminar después/);
  const unreadable = await csv.attemptImport({
    analysis: connectionsTemplate(), send: failing(new Error('net')), loadDiagram: failing(new Error('down')), classify: classifyAs('uncertain'),
  });
  assert.equal(unreadable.reload.known, false);
  assert.match(csv.uncertainReloadMessage(unreadable.reload), /Tampoco pudimos volver a leer la versión/);
});

test('a rejected file is not re-read, and a finished import returns the server count', async () => {
  let reloads = 0;
  const loadDiagram = async () => { reloads += 1; return diagramOf(); };
  const rejected = await csv.attemptImport({ analysis: connectionsTemplate(), send: failing(new Error('400')), loadDiagram, classify: classifyAs('rejected') });
  assert.deepEqual({ ok: rejected.ok, reload: rejected.reload }, { ok: false, reload: null });
  const done = await csv.attemptImport({ analysis: connectionsTemplate(), send: async () => 2, loadDiagram, classify: classifyAs('rejected') });
  assert.deepEqual(done, { ok: true, importedCount: 2 });
  assert.equal(reloads, 0);
});

test('cancel and network failures are the uncertain ones that trigger the reload', () => {
  const kind = (input) => csv.classifyImportFailure({ status: null, canceled: false, message: null, fallback: 'x', ...input }).kind;
  assert.equal(kind({ canceled: true }), 'uncertain');
  assert.equal(kind({ status: null }), 'uncertain');
  assert.equal(kind({ status: 504 }), 'uncertain');
  assert.equal(kind({ status: 400, message: 'bad' }), 'rejected');
});

test('the templates help is gone: it repeated what «Antes de importar» says about adding only', () => {
  assert.equal(csv.TEMPLATES_HELP, undefined);
});

// ---- the server's refusal of repeated nodes (409 DUPLICATE_NODES_IN_VERSION) and allowDuplicates ------------------

const { AxiosError } = createRequire(import.meta.url)('axios');
const conflict409 = (data) =>
  new AxiosError('Request failed with status code 409', 'ERR_BAD_REQUEST', {}, {}, {
    status: 409, data: { success: false, message: 'Ya existen…', data },
  });
const serverRepeats = (count = 2, names = ['Planta de tratamiento 1', 'Gasoducto 1']) =>
  conflict409({ code: 'DUPLICATE_NODES_IN_VERSION', duplicateCount: count, duplicateNames: names });
const classifyReal = (error) =>
  csv.classifyImportFailure({
    status: errors.getErrorStatus(error),
    canceled: errors.isRequestCanceled(error),
    message: errors.getBackendMessage(error),
    fallback: 'x',
    duplicates: errors.getDuplicateNodesConflict(error),
  });

test('errors.ts reads the repeats only from a 409 that carries the importer code', () => {
  assert.equal(errors.DUPLICATE_NODES_CODE, 'DUPLICATE_NODES_IN_VERSION');
  assert.deepEqual(errors.getDuplicateNodesConflict(serverRepeats()), { count: 2, names: ['Planta de tratamiento 1', 'Gasoducto 1'] });
  assert.equal(errors.getDuplicateNodesConflict(conflict409({ code: 'OTHER' })), null, 'another 409 is not this one');
  assert.equal(errors.getDuplicateNodesConflict(conflict409(null)), null);
  const badRequest = new AxiosError('x', 'ERR_BAD_REQUEST', {}, {}, { status: 400, data: { data: { code: 'DUPLICATE_NODES_IN_VERSION' } } });
  assert.equal(errors.getDuplicateNodesConflict(badRequest), null);
  assert.equal(errors.getDuplicateNodesConflict(new Error('plain')), null);
  assert.deepEqual(errors.getDuplicateNodesConflict(conflict409({ code: 'DUPLICATE_NODES_IN_VERSION', duplicateNames: ['A', 3] })), { count: 1, names: ['A'] });
});

test('the 409 is its own failure kind, never a generic error', () => {
  const failure = classifyReal(serverRepeats());
  assert.equal(failure.kind, 'duplicates');
  assert.deepEqual(failure.duplicates, { count: 2, names: ['Planta de tratamiento 1', 'Gasoducto 1'] });
  assert.equal(classifyReal(conflict409({ code: 'OTHER' })).kind, 'rejected');
});

test('the server repeats open the same «Importar igual» step, and confirming it resends with allowDuplicates', () => {
  const step = csv.importStepAfter({ ok: false, failure: classifyReal(serverRepeats()), reload: null }, 'V1');
  assert.deepEqual(step, {
    stage: 'confirm',
    allowDuplicates: true,
    warning: {
      title: 'Estos nodos ya están en la versión',
      paragraphs: [
        '2 nodos del archivo ya existen en «V1» con el mismo nombre y tipo: «Planta de tratamiento 1» y «Gasoducto 1». ' +
          'El importador solo agrega nodos: si seguís, quedan copias en la versión.',
      ],
    },
  });
  // The same words as the screen's own check for the same repeats.
  const own = csv.existingNodesWarning(
    csv.checkExistingNodes(connectionsTemplate(), diagramOf(['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE'])), 'V1');
  assert.deepEqual(step.warning, own);
});

test('the server list says "entre otros" only when it may have cut names', () => {
  const seven = csv.serverDuplicatesWarning({ count: 7, names: ['A', 'B', 'C', 'D', 'E'] }, 'V1');
  assert.match(seven.paragraphs[0], /^7 nodos del archivo ya existen en «V1» con el mismo nombre y tipo: «A», «B», «C», «D», «E», entre otros\. /);
  const repeatedRows = csv.serverDuplicatesWarning({ count: 3, names: ['A', 'B'] }, 'V1');
  assert.match(repeatedRows.paragraphs[0], /^3 nodos del archivo ya existen en «V1» con el mismo nombre y tipo: «A» y «B»\. /);
  const nameless = csv.serverDuplicatesWarning({ count: 1, names: [] }, 'V1');
  assert.match(nameless.paragraphs[0], /^1 nodo del archivo ya existe en «V1» con el mismo nombre y tipo\. El importador/);
});

test('«Importar igual» carries allowDuplicates only when the step was about repeated nodes', () => {
  const economicsOnly = csv.checkExistingNodes(fullTemplate(), diagramOf(['Pozo Norte', 'WELL']));
  assert.equal(csv.confirmAllowsDuplicates(economicsOnly), false, 'the server still guards repeats nobody was warned about');
  const repeats = csv.checkExistingNodes(connectionsTemplate(), diagramOf(['Gasoducto 1', 'PIPELINE']));
  assert.equal(csv.confirmAllowsDuplicates(repeats), true);
  assert.equal(csv.confirmAllowsDuplicates(csv.checkExistingNodes(connectionsTemplate(), null)), true);
});

test('after an import, a success maps to the result, an uncertain one to its own step and a rejected one to the review', () => {
  assert.deepEqual(csv.importStepAfter({ ok: true, importedCount: 2 }, 'V1'), { stage: 'result', importedCount: 2 });
  const failure = { kind: 'uncertain', text: 't', line: null, detail: null };
  const check = csv.checkExistingNodes(connectionsTemplate(), diagramOf());
  assert.deepEqual(csv.importStepAfter({ ok: false, failure, reload: check }, 'V1'), {
    stage: 'uncertain', failure, reloadNote: csv.uncertainReloadMessage(check),
  });
  const rejected = { kind: 'rejected', text: 'r', line: 3, detail: null };
  assert.deepEqual(csv.importStepAfter({ ok: false, failure: rejected, reload: null }, 'V1'), { stage: 'review', failure: rejected, reloadNote: null });
});

test('a retry after a canceled import that did finish gets the 409 and the confirmation, then imports with allowDuplicates', async () => {
  // A fake server: the first import lands although the browser canceled it; later ones refuse repeats unless allowed.
  const server = { nodes: [], calls: [] };
  const importOnServer = (allowDuplicates) => {
    server.calls.push(allowDuplicates);
    const repeats = server.nodes.filter((n) => ['Planta de tratamiento 1', 'Gasoducto 1'].includes(n[0]));
    if (repeats.length > 0 && !allowDuplicates) throw serverRepeats(2);
    server.nodes.push(['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE']);
    return 2;
  };
  const attempt = (allowDuplicates, { cancel = false, readSoon = true } = {}) =>
    csv.attemptImport({
      analysis: connectionsTemplate(),
      send: async () => {
        importOnServer(allowDuplicates);
        if (cancel) throw new AxiosError('canceled', AxiosError.ERR_CANCELED);
        return 2;
      },
      // Read right after the cancel: the commit may not be visible yet.
      loadDiagram: async () => (readSoon ? diagramOf() : diagramOf(...server.nodes)),
      classify: classifyReal,
    });

  const canceled = csv.importStepAfter(await attempt(false, { cancel: true }), 'V1');
  assert.equal(canceled.stage, 'uncertain', 'no import button: a retry needs a new window');
  assert.equal(canceled.failure.kind, 'uncertain');
  assert.match(canceled.reloadNote, /todavía no aparecen/);

  const retry = csv.importStepAfter(await attempt(false), 'V1');
  assert.equal(retry.stage, 'confirm', 'the retry does not add copies silently');
  assert.equal(retry.allowDuplicates, true);
  assert.match(retry.warning.paragraphs[0], /^2 nodos del archivo ya existen en «V1»/);
  assert.equal(server.nodes.length, 2, 'nothing was added by the refused retry');

  const confirmed = csv.importStepAfter(await attempt(retry.allowDuplicates), 'V1');
  assert.deepEqual(confirmed, { stage: 'result', importedCount: 2 });
  assert.deepEqual(server.calls, [false, false, true], 'allowDuplicates only on the confirmed resend');
  assert.equal(server.nodes.length, 4);
});

// ---- ';' as separator ---------------------------------------------------------------------------------------------

const SEMICOLON = "El archivo parece usar ';' como separador. Guardalo con comas (,) y volvé a intentar.";

test('a file saved with semicolons is stopped before sending with one clear message', () => {
  const analysis = csv.analyzeNodesCsv('\uFEFF\r\nnodeKind;name;type\r\nWELL;Pozo;"{""vertical"":1}"\r\n');
  assert.deepEqual(analysis.problems, [{ line: null, message: SEMICOLON }]);
  assert.equal(csv.canStartImport({ analysis, blockers: [], confirmed: true, sending: false }), false);
});

test('only a header with semicolons and no comma counts as semicolon separated', () => {
  assert.equal(csv.looksSemicolonSeparated('nodeKind;name\nWELL;a,b'), true);
  assert.equal(csv.looksSemicolonSeparated('nodeKind,name\nWELL,a;b'), false);
  assert.equal(csv.looksSemicolonSeparated('nodeKind,na;me\n'), false);
  assert.equal(csv.looksSemicolonSeparated('nodeKind\nWELL;x'), false);
  assert.equal(csv.looksSemicolonSeparated(''), false);
});

test('the server answer for a semicolon file is shown as it is', () => {
  assert.deepEqual(errors.describeCsvImportError(SEMICOLON), { line: null, text: SEMICOLON, detail: null });
});

test('a refused connection row is shown with its line and the server sentence', () => {
  for (const sentence of [
    'Un nodo no puede conectarse consigo mismo.',
    'Esa conexión ya existe.',
    'Los dos nodos de la conexión deben pertenecer a esta versión.',
  ]) {
    const described = errors.describeCsvImportError(`Invalid CSV record 6 (CONNECTION): ${sentence}`);
    assert.deepEqual(described, { line: 6, text: `Línea 6 (conexión): ${sentence}`, detail: null });
    assert.equal(errors.translateBackendMessage(sentence), sentence, 'the editor shows it as it is');
  }
});

// ---- warnings of a finished import --------------------------------------------------------------------------------

test('the warnings of the answer travel from the attempt to the result step', async () => {
  const warnings = [{ code: 'GRAPH_CYCLE', message: 'x', record: 4 }];
  const attempt = await csv.attemptImport({
    analysis: connectionsTemplate(), send: async () => ({ importedCount: 2, warnings }),
    loadDiagram: async () => null, classify: () => assert.fail('it did not fail'),
  });
  assert.deepEqual(attempt, { ok: true, importedCount: 2, warnings });
  assert.deepEqual(csv.importStepAfter(attempt, 'V1'), { stage: 'result', importedCount: 2, warnings });
});

test('an answer without warnings, or with an empty list, adds nothing to the result', async () => {
  for (const sent of [2, { importedCount: 2 }, { importedCount: 2, warnings: [] }]) {
    const attempt = await csv.attemptImport({
      analysis: connectionsTemplate(), send: async () => sent, loadDiagram: async () => null, classify: () => null,
    });
    assert.deepEqual(attempt, { ok: true, importedCount: 2 });
  }
});

test('a warning reads with its line, and a cycle always uses the fixed sentence', () => {
  assert.equal(
    csv.serverWarningText({ code: 'FORBIDDEN_CONNECTION_PAIR', message: 'La conexión A → B no está permitida en el editor', record: 5 }),
    'La conexión A → B no está permitida en el editor (línea 5)',
  );
  assert.equal(
    csv.serverWarningText({ code: 'GRAPH_CYCLE', message: 'other wording' }),
    'Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo',
  );
});

test('the flow hands the response warnings to the window', () => {
  const hook = readFileSync(resolve(root, 'hooks/useVersionCsvImport.ts'), 'utf8');
  assert.match(hook, /warnings: response\.data\.warnings \};/);
  assert.match(hook, /setServerWarnings\(step\.warnings \?\? \[\]\);/);
});

// ---- uncertain result: reading the version again for a while ------------------------------------------------------

const twoNodes = () => diagramOf(['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE']);
const emptyBaseline = () => csv.checkExistingNodes(connectionsTemplate(), diagramOf());
const settle = () => new Promise((done) => setImmediate(done));

test('the import counts as landed only with a baseline, the new nodes and every row of the file found', () => {
  const analysis = connectionsTemplate();
  const after = csv.checkExistingNodes(analysis, twoNodes());
  assert.equal(csv.importLanded(analysis, emptyBaseline(), after), true);
  assert.equal(csv.importLanded(analysis, null, after), false, 'no baseline: nothing to compare with');
  assert.equal(csv.importLanded(analysis, csv.checkExistingNodes(analysis, null), after), false, 'unreadable baseline');
  assert.equal(csv.importLanded(analysis, emptyBaseline(), csv.checkExistingNodes(analysis, null)), false, 'unreadable read');
  // The version already had both nodes (an «Importar igual»): two more are needed, not only the names.
  const had = csv.checkExistingNodes(analysis, twoNodes());
  assert.equal(csv.importLanded(analysis, had, had), false);
  const doubled = diagramOf(
    ['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE'],
    ['Planta de tratamiento 1', 'TREATMENT_PLANT'], ['Gasoducto 1', 'PIPELINE'],
  );
  assert.equal(csv.importLanded(analysis, had, csv.checkExistingNodes(analysis, doubled)), true);
  // Two other nodes added meanwhile by someone else are not the file's.
  const others = diagramOf(['Pozo', 'WELL'], ['Pozo 2', 'WELL']);
  assert.equal(csv.importLanded(analysis, emptyBaseline(), csv.checkExistingNodes(analysis, others)), false);
});

test('after no answer the version is read every 3 s, and the nodes showing up at 9 s make it a late success', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let reads = 0;
  let uncertain = 0;
  const pending = csv.attemptImport({
    analysis: connectionsTemplate(),
    send: failing(new Error('504')),
    loadDiagram: async () => { reads += 1; return reads >= 4 ? twoNodes() : diagramOf(); },
    classify: classifyAs('uncertain'),
    baseline: emptyBaseline(),
    onUncertain: () => { uncertain += 1; },
  });
  for (let i = 0; i < 3; i += 1) {
    await settle();
    assert.equal(reads, i + 1, `read ${i + 1} happens before the timer at ${3 * (i + 1)} s`);
    t.mock.timers.tick(csv.UNCERTAIN_POLL_INTERVAL_MS - 1);
    await settle();
    assert.equal(reads, i + 1, 'nothing is read before the 3 s are up');
    t.mock.timers.tick(1);
  }
  const attempt = await pending;
  assert.equal(reads, 4, 'right away, then at 3, 6 and 9 s');
  assert.equal(uncertain, 1);
  assert.deepEqual(attempt, { ok: true, importedCount: 2, finishedLate: true });
  assert.deepEqual(csv.importStepAfter(attempt, 'V1'), { stage: 'result', importedCount: 2, finishedLate: true });
  assert.equal(
    csv.FINISHED_LATE_MESSAGE,
    'La importación terminó después de la espera. No recibimos las advertencias del servidor: revisá las conexiones en el editor.',
  );
});

test('when the nodes never show up it reads for 60 s (21 reads) and stays uncertain, saying how long it waited', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let reads = 0;
  const pending = csv.attemptImport({
    analysis: connectionsTemplate(),
    send: failing(new Error('net')),
    loadDiagram: async () => {
      reads += 1;
      if (reads === 5) throw new Error('down');
      return diagramOf();
    },
    classify: classifyAs('uncertain'),
    baseline: emptyBaseline(),
  });
  for (let i = 0; i < 20; i += 1) {
    await settle();
    t.mock.timers.tick(csv.UNCERTAIN_POLL_INTERVAL_MS);
  }
  const attempt = await pending;
  assert.equal(reads, 1 + csv.UNCERTAIN_POLL_TIMEOUT_MS / csv.UNCERTAIN_POLL_INTERVAL_MS, 'a failed read does not stop the wait');
  assert.equal(reads, 21);
  assert.equal(attempt.ok, false);
  assert.equal(attempt.waitedMs, 60_000);
  const step = csv.importStepAfter(attempt, 'V1');
  assert.equal(step.stage, 'uncertain');
  assert.equal(
    step.reloadNote,
    'Volvimos a leer la versión durante 60 segundos y todavía no aparecen los nodos del archivo, pero el servidor puede ' +
      'terminar después. Revisá la versión en el editor antes de volver a importar.',
  );
});

test('without a baseline the version is read once, and closing the window stops the reads', async (t) => {
  let reads = 0;
  const once = await csv.waitForImport({
    analysis: connectionsTemplate(), baseline: null, loadDiagram: async () => { reads += 1; return twoNodes(); },
  });
  assert.deepEqual({ landed: once.landed, waitedMs: once.waitedMs, reads }, { landed: false, waitedMs: 0, reads: 1 });

  t.mock.timers.enable({ apis: ['setTimeout'] });
  const controller = new AbortController();
  reads = 0;
  const pending = csv.waitForImport({
    analysis: connectionsTemplate(), baseline: emptyBaseline(), loadDiagram: async () => { reads += 1; return diagramOf(); },
    signal: controller.signal,
  });
  await settle();
  controller.abort();
  t.mock.timers.tick(csv.UNCERTAIN_POLL_INTERVAL_MS);
  const stopped = await pending;
  assert.equal(stopped.landed, false);
  assert.equal(reads, 1, 'no read after the window closed');
});

test('a rejected file is never re-read for a while and goes back to the review', async () => {
  let reads = 0;
  const attempt = await csv.attemptImport({
    analysis: connectionsTemplate(), send: failing(new Error('400')), loadDiagram: async () => { reads += 1; return diagramOf(); },
    classify: classifyAs('rejected'), baseline: emptyBaseline(), onUncertain: () => assert.fail('not uncertain'),
  });
  assert.deepEqual({ ok: attempt.ok, reload: attempt.reload, reads }, { ok: false, reload: null, reads: 0 });
  assert.equal(csv.importStepAfter(attempt, 'V1').stage, 'review');
});
