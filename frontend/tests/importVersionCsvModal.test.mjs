import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createLoader } from './loadModule.mjs';

const nodeRequire = createRequire(import.meta.url);
const { createElement } = nodeRequire('react');
const { renderToStaticMarkup } = nodeRequire('react-dom/server');

// The flow (file reading, request) is replaced by a fixed state: these tests look only at what the window renders.
let flow;
const idle = {
  stage: 'pick', fileName: null, readError: null, analysis: null, blockers: [],
  failure: null, reloadNote: null, scenarioName: null, existingWarning: null, importedCount: null, finishedLate: false, serverWarnings: [], canSubmit: false,
  selectFile() {}, submit() {}, confirmImport() {}, dismissConfirm() {}, cancel() {}, recheck() {}, downloadTemplate() {},
};
const stubs = {
  'react-router-dom': { useNavigate: () => () => {} },
  '../../hooks/useVersionCsvImport': { useVersionCsvImport: () => flow },
};
const load = createLoader((name) => stubs[name] ?? (name === '../api/client' || name === './client' ? { client: {}, default: {} } : undefined));
const root = fileURLToPath(new URL('../src/', import.meta.url));
const { ImportVersionCsvModal } = load(resolve(root, 'components/versions/ImportVersionCsvModal.tsx'));

const access = (over = {}) => ({ canEdit: true, canEditConnections: true, canEditEconomicConfiguration: true, ...over });

function render({ state = {}, as = access() } = {}) {
  flow = { ...idle, ...state };
  return renderToStaticMarkup(
    createElement(ImportVersionCsvModal, {
      projectId: 'p', version: { id: 'v', name: 'V1' }, access: as, onImported() {}, onClose() {},
    }),
  );
}

/** The opening tag of the button whose content includes `text`. */
function buttonTag(html, text) {
  const found = [...html.matchAll(/(<button[^>]*>)(.*?)<\/button>/gs)].find((m) => m[2].includes(text));
  assert.ok(found, `there is a button with "${text}"`);
  return found[1];
}
const isDisabled = (tag) => /\sdisabled=""/.test(tag);

test('the file picker speaks Spanish and leaves no browser-written text on screen', () => {
  const html = render();
  assert.match(html, /Elegir archivo/);
  assert.match(html, /Ningún archivo seleccionado/);
  assert.doesNotMatch(html, /Choose File|No file chosen/i);
  const input = html.match(/<input[^>]*type="file"[^>]*>/)[0];
  assert.match(input, /class="peer sr-only"/, 'the native control is hidden from sight only');
  assert.doesNotMatch(input, /tabindex="-1"|display:\s*none|\shidden/, 'and stays reachable by keyboard and screen reader');
});

test('the hidden file input keeps its label, its status text and a visible focus ring', () => {
  const html = render();
  const input = html.match(/<input[^>]*type="file"[^>]*>/)[0];
  const id = input.match(/\sid="([^"]+)"/)[1];
  assert.ok(html.includes(`<label for="${id}" class="text-sm font-medium text-ink-600">Archivo CSV</label>`));
  const describedBy = input.match(/aria-describedby="([^"]+)"/)[1].split(' ')[0];
  assert.match(html, new RegExp(`<span id="${describedBy}"[^>]*>Ningún archivo seleccionado</span>`));
  assert.match(html, /peer-focus-visible:ring-2/);
});

test('a chosen file shows its name in the picker', () => {
  const html = render({ state: { fileName: 'mi-planta.csv' } });
  assert.match(html, />mi-planta\.csv<\/span>/);
  assert.doesNotMatch(html, /Ningún archivo seleccionado/);
});

test('the window asks for a single file and offers one main template plus two other examples', () => {
  const html = render();
  assert.match(html, /Un archivo <code[^>]*>\.csv<\/code>/);
  assert.equal(html.match(/type="file"/g).length, 1);
  assert.doesNotMatch(html, /multiple/);
  const order = ['Descargar plantilla (nodos y conexiones)', 'Otros ejemplos:', 'solo nodos', 'con economía</button>'];
  const positions = order.map((text) => html.indexOf(text));
  assert.ok(positions.every((at, i) => at >= 0 && (i === 0 || at > positions[i - 1])), String(positions));
});

test('the column help is a closed disclosure that keeps both texts unchanged', () => {
  const { NODE_TYPE_HELP, IDENTITY_HELP } = load(resolve(root, 'utils/versionCsvImport.ts'));
  const html = render().replaceAll('&quot;', '"');
  const details = html.match(/<details([^>]*)>(.*?)<\/details>/s);
  assert.doesNotMatch(details[1], /open/);
  assert.match(details[2], /<summary[^>]*>Ayuda sobre las columnas type e identity<\/summary>/);
  assert.ok(details[2].includes(NODE_TYPE_HELP));
  assert.ok(details[2].includes(IDENTITY_HELP));
});

test('with economic permission the economics example can be downloaded', () => {
  const html = render();
  assert.equal(isDisabled(buttonTag(html, 'con economía')), false);
  assert.doesNotMatch(html, /necesita permiso para editar la economía/);
});

test('without economic permission only the economics example is disabled, and the window says why', () => {
  for (const as of [access({ canEditEconomicConfiguration: false }), null]) {
    const html = render({ as });
    const tag = buttonTag(html, 'con economía');
    assert.equal(isDisabled(tag), true);
    const hintId = tag.match(/aria-describedby="([^"]+)"/)[1];
    assert.ok(html.includes(`id="${hintId}"`));
    assert.match(html, /necesita permiso para editar la economía/);
    assert.equal(isDisabled(buttonTag(html, 'Descargar plantilla (nodos y conexiones)')), false);
    assert.equal(isDisabled(buttonTag(html, 'solo nodos')), false);
  }
});

test('the confirm button carries what the chosen file brings', () => {
  assert.match(render(), />Importar<\/button>/);
  const analysis = {
    problems: [], hiddenProblemCount: 0, nodeCount: 2, connectionCount: 1, scenarioCount: 0,
    hasEconomicProfiles: false, identityCount: 0, verticals: [],
  };
  assert.match(render({ state: { stage: 'review', fileName: 'a.csv', analysis } }), />Importar 2 nodos y 1 conexión<\/button>/);
});

test('a file ready to confirm hides the examples and the help; a blocked one keeps them', () => {
  const analysis = {
    problems: [], hiddenProblemCount: 0, nodeCount: 2, connectionCount: 1, scenarioCount: 1,
    hasEconomicProfiles: true, identityCount: 0, verticals: [],
  };
  const state = { stage: 'review', fileName: 'a.csv', analysis };
  const ready = render({ state });
  assert.doesNotMatch(ready, /Descargar plantilla|Otros ejemplos|<details/);
  assert.match(ready, /Elegir archivo/, 'another file can still be chosen');
  const blocked = render({ state: { ...state, blockers: ['Sin permiso'] } });
  assert.match(blocked, /Descargar plantilla/);
  assert.match(blocked, /<details/);
});

const cleanAnalysis = {
  problems: [], hiddenProblemCount: 0, nodeCount: 2, connectionCount: 1, scenarioCount: 0,
  hasEconomicProfiles: false, identityCount: 0, verticals: [], nodes: [],
};
const warning = {
  title: 'Estos nodos ya están en la versión',
  paragraphs: ['2 nodos del archivo ya existen en «V1» con el mismo nombre y tipo: «Planta de tratamiento 1» y «Gasoducto 1».'],
};

test('the introduction is one short paragraph and the templates help that repeated «solo agrega» is gone', () => {
  const html = render();
  const text = html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');
  assert.ok(
    text.includes('Un archivo .csv (hasta 10 MB y 10.000 filas). Se agrega a esta versión. Si trae una fila SCENARIO, la economía va al escenario por defecto de esta versión.'),
  );
  assert.doesNotMatch(text, /ejemplos alternativos|no se combinan/);
  assert.match(html, /<details class="text-sm">(?![^]*<details[^>]*open)/, 'the type and identity help stays folded');
});

test('while importing the window only says not to close it', () => {
  const html = render({ state: { stage: 'sending', fileName: 'a.csv', analysis: cleanAnalysis } });
  assert.match(html, /Importando… no cierres esta ventana\./);
  assert.doesNotMatch(html, /El servidor valida el archivo completo/);
});

test('repeated nodes stop the import on a warning with «Cancelar» first and «Importar igual»', () => {
  const html = render({ state: { stage: 'confirm', fileName: 'a.csv', analysis: cleanAnalysis, existingWarning: warning } });
  assert.match(html, /role="alert"[^>]*>[\s\S]*Estos nodos ya están en la versión/);
  assert.ok(html.includes('«Planta de tratamiento 1» y «Gasoducto 1»'));
  assert.match(html, /¿Querés importar el archivo igual\?/);
  const buttons = [...html.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  const footer = buttons.slice(-2);
  assert.deepEqual(footer, ['Cancelar', 'Importar igual'], 'Cancelar comes first, so the modal order and the focus start there');
  assert.doesNotMatch(html, /Importar 2 nodos/, 'the usual confirm button is replaced while asking');
  assert.equal(isDisabled(buttonTag(html, 'Importar igual')), false);
  assert.doesNotMatch(html, /type="checkbox"|Antes de importar|Entiendo lo anterior/, 'nothing to acknowledge');
});

test('the confirm step moves the focus to «Cancelar» and wires both buttons to the flow', () => {
  const modal = readFileSync(resolve(root, 'components/versions/ImportVersionCsvModal.tsx'), 'utf8');
  assert.match(modal, /if \(confirming\) \{\s+confirmRef\.current\?\.querySelector<HTMLButtonElement>\('button'\)\?\.focus\(\);/);
  assert.match(modal, /<Button variant="ghost" onClick=\{flow\.dismissConfirm\}>\s+Cancelar/);
  assert.match(modal, /onClick=\{\(\) => void flow\.confirmImport\(\)\}>\s+Importar igual/);
});

test('while the version is being checked the confirm button spins and nothing can be changed', () => {
  const html = render({ state: { stage: 'checking', fileName: 'a.csv', analysis: cleanAnalysis } });
  assert.match(html, /Revisando los nodos que ya tiene la versión…/);
  assert.match(buttonTag(html, 'Importar 2 nodos'), /aria-busy="true"/);
  assert.doesNotMatch(html, /type="checkbox"/);
});

const uncertainFailure = {
  kind: 'uncertain', line: null, detail: null,
  text: 'El servidor no pudo completar la importación. No sabemos si el servidor llegó a importar el archivo. Revisá los nodos de la versión en el editor antes de volver a subirlo: si ya están, subirlo otra vez los duplica.',
};
const footerButtons = (html) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((m) => m[1].replace(/<[^>]+>/g, '')).slice(-2);

test('an uncertain result offers only «Cerrar» and «Comprobar de nuevo», never the import button, and keeps the warning', () => {
  const reloadNote = 'Volvimos a leer la versión durante 60 segundos y todavía no aparecen los nodos del archivo.';
  const html = render({ state: { stage: 'uncertain', fileName: 'a.csv', analysis: cleanAnalysis, failure: uncertainFailure, reloadNote } });
  assert.match(html, /Resultado incierto\./);
  assert.ok(html.indexOf(reloadNote) > html.indexOf('El servidor no pudo completar la importación.'));
  assert.match(html, /si ya están, subirlo otra vez los duplica\./, 'the warning that importing again duplicates stays');
  assert.match(html, /Para volver a importar, cerrá esta ventana y abrila de nuevo\./);
  assert.deepEqual(footerButtons(html), ['Cerrar', 'Comprobar de nuevo']);
  assert.equal(isDisabled(buttonTag(html, 'Comprobar de nuevo')), false);
  assert.doesNotMatch(html, /Importar 2 nodos|Entiendo lo anterior/, 'no import button and no acknowledgement to tick');
  assert.match(html, /<input[^>]*type="file"[^>]*disabled=""/, 'no other file either');
  assert.doesNotMatch(html, /Descargar plantilla/);
});

test('while the version is read again the window says so and «Comprobar de nuevo» spins', () => {
  const html = render({ state: { stage: 'verifying', fileName: 'a.csv', analysis: cleanAnalysis } });
  assert.match(html, /No llegó la respuesta del servidor\. Comprobando si la importación terminó…/);
  assert.deepEqual(footerButtons(html), ['Cerrar', 'Comprobar de nuevo']);
  assert.match(buttonTag(html, 'Comprobar de nuevo'), /aria-busy="true"/);
  assert.doesNotMatch(html, /Importar 2 nodos/);
});

test('the window wires «Comprobar de nuevo» and «Cerrar», and the flow reads the version before each send', () => {
  const modal = readFileSync(resolve(root, 'components/versions/ImportVersionCsvModal.tsx'), 'utf8');
  assert.match(modal, /onClick=\{\(\) => void flow\.recheck\(\)\} disabled=\{verifying\} loading=\{verifying\}>\s+Comprobar de nuevo/);
  const hook = readFileSync(resolve(root, 'hooks/useVersionCsvImport.ts'), 'utf8');
  assert.match(hook, /baselineRef\.current = baseline \?\? \(await readCheck\(analysis\)\);/);
  assert.match(hook, /await send\(false, check\);/, 'the read just made by «Importar» is the baseline');
  assert.match(hook, /onUncertain: \(\) => \{\s+controllerRef\.current = null;\s+setStage\('verifying'\);/);
  assert.match(hook, /useEffect\(\(\) => \(\) => waitControllerRef\.current\?\.abort\(\), \[\]\);/, 'closing the window stops the reads');
  assert.match(hook, /stage === 'verifying' \|\| stage === 'uncertain',/, 'canSubmit stays false meanwhile');
});

test('an import found by reading again shows the usual result and says it finished after the wait', () => {
  const html = render({ state: { stage: 'result', importedCount: 30, finishedLate: true, analysis: cleanAnalysis } });
  assert.match(html, /Se importaron 30 nodos\./);
  assert.match(html, /La importación terminó después de la espera\./);
  assert.doesNotMatch(html, /El archivo traía/);
  assert.doesNotMatch(render({ state: { stage: 'result', importedCount: 2, analysis: cleanAnalysis } }), /después de la espera|El archivo traía/);
});

test('the flow reads the version right before sending, asks when needed, and re-reads it after an uncertain result', () => {
  const hook = readFileSync(resolve(root, 'hooks/useVersionCsvImport.ts'), 'utf8');
  assert.match(hook, /diagramApi\.get\(versionId\)/, 'the existing diagram call, no new endpoint');
  assert.match(
    hook,
    /setStage\('checking'\);[\s\S]*?diagram = await loadDiagram\(\);[\s\S]*?existingNodesWarning\(check, versionName, scenarioName\);[\s\S]*?allowOnConfirmRef\.current = confirmAllowsDuplicates\(check\);[\s\S]*?setStage\('confirm'\);\s+return;\s+\}[\s\S]*?await send\(false, check\);/,
  );
  assert.match(hook, /const confirmImport = useCallback\(async \(\) => \{\s+if \(stage !== 'confirm'\) \{\s+return;\s+\}\s+await send\(allowOnConfirmRef\.current\);/);
  assert.match(hook, /attemptImport\(\{\s+analysis,[\s\S]*?loadDiagram,/);
  assert.match(hook, /const step = importStepAfter\(attempt, versionName\);/);
  assert.match(hook, /setReloadNote\(step\.reloadNote\);/);
});

test('the flow sends allowDuplicates only on «Importar igual», and a 409 for repeats opens that step', () => {
  const hook = readFileSync(resolve(root, 'hooks/useVersionCsvImport.ts'), 'utf8');
  assert.match(hook, /importVersionNodesCsv\(versionId, file, controller\.signal, allowDuplicates\)/);
  assert.equal((hook.match(/await send\(/g) ?? []).length, 2, 'one normal send and one confirmed send');
  assert.match(hook, /duplicates: getDuplicateNodesConflict\(error\),/);
  assert.match(
    hook,
    /if \(step\.stage === 'confirm'\) \{[\s\S]*?allowOnConfirmRef\.current = step\.allowDuplicates;\s+setExistingWarning\(step\.warning\);\s+setStage\('confirm'\);/,
  );
});

const pairWarning = (record) => ({
  code: 'FORBIDDEN_CONNECTION_PAIR', message: `La conexión Gasoducto ${record} → Planta no está permitida en el editor`, record,
});
const cycleWarning = {
  code: 'GRAPH_CYCLE', message: 'Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo', record: 7,
};
const doneWith = (serverWarnings) => render({ state: { stage: 'result', importedCount: 2, serverWarnings } });

test('a finished import lists the server warnings in a polite live region without blocking going on', () => {
  const html = doneWith([pairWarning(4), cycleWarning]);
  assert.match(html, /Se importaron 2 nodos\./);
  assert.match(html, /<div role="status" aria-live="polite">/);
  assert.match(html, /La importación se guardó, con advertencias:/);
  assert.match(html, /La conexión Gasoducto 4 → Planta no está permitida en el editor \(línea 4\)/);
  assert.match(html, /Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo \(línea 7\)/);
  assert.doesNotMatch(html, /role="alert"/, 'warnings of a saved import do not interrupt');
  assert.equal(isDisabled(buttonTag(html, 'Ver en el editor')), false);
});

test('a finished import without warnings shows no warning block', () => {
  assert.doesNotMatch(doneWith([]), /advertencias/);
});

test('a long list of warnings shows ten, keeps the cycle among them and counts the rest', () => {
  const html = doneWith([...Array.from({ length: 12 }, (_, i) => pairWarning(i + 2)), cycleWarning]);
  assert.equal(html.match(/<li>/g).length, 10);
  assert.match(html, /Hay un ciclo en el diagrama/);
  assert.match(html, /Y (<!-- -->)?3(<!-- -->)? advertencias más\./);
});

// The window with an economics file, before and after importing it, with the warning the flow builds from the name.
function economicsTexts(scenarioName) {
  const csv = load(resolve(root, 'utils/versionCsvImport.ts'));
  const analysis = csv.analyzeNodesCsv(csv.buildTemplateCsv('full'));
  const state = { fileName: 'a.csv', analysis, scenarioName };
  const review = render({ state: { ...state, stage: 'review' } });
  const done = render({ state: { ...state, stage: 'result', importedCount: 2 } });
  return { review, done };
}

function assertNames({ review, done }, label) {
  assert.ok(review.includes(`la economía va al ${label}.`), 'the introduction');
  assert.ok(done.includes(`La economía quedó en el ${label}: revisala antes de simular.`), 'the success message');
}

test('the window names the real default scenario in every text, not «Escenario base»', () => {
  const texts = economicsTexts('Demo - Costos altos');
  assertNames(texts, 'escenario «Demo - Costos altos» (el escenario por defecto de esta versión)');
  assert.doesNotMatch(texts.review + texts.done, /Escenario base/);
});

test('a default scenario called «Escenario base» is named like any other', () => {
  assertNames(economicsTexts('Escenario base'), 'escenario «Escenario base» (el escenario por defecto de esta versión)');
});

test('without the name the texts are neutral and the import stays available', () => {
  const texts = economicsTexts(null);
  assertNames(texts, 'escenario por defecto de esta versión');
  assert.doesNotMatch(texts.review + texts.done, /Escenario base|escenario «/);
  const csv = load(resolve(root, 'utils/versionCsvImport.ts'));
  const analysis = csv.analyzeNodesCsv(csv.buildTemplateCsv('full'));
  const ready = render({ state: { stage: 'review', fileName: 'a.csv', analysis, canSubmit: true } });
  assert.equal(isDisabled(buttonTag(ready, 'Importar 2 nodos')), false);
});

test('the name comes from the scenario marked as default, and the confirmation step uses it', () => {
  const csv = load(resolve(root, 'utils/versionCsvImport.ts'));
  const scenario = (name, defaultScenario) => ({ name, defaultScenario });
  assert.equal(csv.defaultScenarioName([scenario('Escenario base', false), scenario('Demo', true)]), 'Demo');
  assert.equal(csv.defaultScenarioName([]), null, 'empty list');
  assert.equal(csv.defaultScenarioName([scenario('Demo', false)]), null, 'no default: no guess');
  const check = { known: true, existingNodeCount: 1, matchCount: 0, matchNames: [], replacesEconomics: true };
  const result = csv.existingNodesWarning(check, 'V1', 'Demo');
  assert.equal(result.title, 'La economía del escenario «Demo» se reemplaza');
  assert.match(result.paragraphs[0], /configuración del escenario «Demo» \(el escenario por defecto de esta versión\), y el nodo/);
});

test('the flow reads the scenarios once, passes the name on and ignores a failed read', () => {
  const hook = readFileSync(resolve(root, 'hooks/useVersionCsvImport.ts'), 'utf8');
  assert.equal(hook.match(/scenariosApi\s*\.list\(projectId, versionId\)/g).length, 1);
  assert.match(hook, /setScenarioName\(defaultScenarioName\(scenarios\)\);[\s\S]*?\.catch\(\(\) => \{\}\);/);
  assert.doesNotMatch(hook, /importWarnings|setConfirmed/, 'no acknowledgement state left');
  assert.match(hook, /existingNodesWarning\(check, versionName, scenarioName\)/);
});

test('a file ready to import shows no «Antes de importar» box and no checkbox: the button alone imports', () => {
  const html = render({ state: { stage: 'review', fileName: 'a.csv', analysis: { ...cleanAnalysis, scenarioCount: 1 }, canSubmit: true } });
  assert.doesNotMatch(html, /Antes de importar|Entiendo lo anterior|type="checkbox"|role="alert"/);
  assert.equal(isDisabled(buttonTag(html, 'Importar 2 nodos')), false);
});
