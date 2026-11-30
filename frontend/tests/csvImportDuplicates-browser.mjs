/*
 * Duplicate nodes from the CSV importer, in a real browser with a fully mocked API:
 * - the import window reads the version before sending; when the file repeats nodes it asks («Cancelar» focused,
 *   «Importar igual»), «Cancelar» sends nothing, «Importar igual» sends once; with no repeats it sends right away;
 * - a SCENARIO file over a version with nodes warns that the economics of the default scenario is replaced, with its
 *   real name; when the scenario list cannot be read the texts stay neutral and the import goes on;
 * - canceling an import in flight reads the version every 3 s for 60 s (fake clock) and, with nothing there, says the
 *   result is uncertain, offering only «Comprobar de nuevo» and «Cerrar»; a 504 whose import did land is found by
 *   those reads and shown as the usual result, «después de la espera»;
 * - allowDuplicates=true is sent only by «Importar igual»; when the server refuses repeats the window did not see
 *   (409 DUPLICATE_NODES_IN_VERSION: another import meanwhile, or a retry of a canceled import that did finish), it
 *   shows the same «Importar igual» step with the server's data and resends with allowDuplicates=true;
 * - in the editor, nodes without a position are drawn under the placed ones, each copy in a row of its own.
 *   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/csvImportDuplicates-browser.mjs   (port: BROWSER_PORT or --port, default 5231)
 */
import assert from 'node:assert/strict';
import { startBrowserApp } from './browserHarness.mjs';
import { readFileSync } from 'node:fs';
const { browser, APP } = await startBrowserApp();
const template = (name) => readFileSync(new URL(`../../backend/src/test/resources/csv-templates/${name}`, import.meta.url));

const node = (id, name, nodeType, position = null, state = 'PROPOSED') => ({
  id, identity: 'i-' + id, name, state, type: { nodeType, vertical: 'EXTRACTION', role: 'INTERMEDIATE' },
  graphData: position ? { graphPosition: position, geographicalPosition: null } : null,
});
const versionAccess = {
  versionId: 'v1', versionName: 'Versión A', source: 'PROJECT', roles: [], effectiveRole: 'EDITOR',
  editableVerticals: ['EXTRACTION', 'TRANSPORTATION', 'LIQUEFACTION', 'EXPORT', 'INTERNAL_CONSUMPTION'],
  canView: true, canEdit: true, canEditConnections: true, canSimulate: true, canManage: true, canManageRoles: true,
  canViewEconomicResults: true, canViewEconomicConfiguration: true, canEditEconomicConfiguration: true,
};

// `scenarios: null`: the list of scenarios fails.
const defaultScenarios = [
  { id: 's0', name: 'Otro escenario', defaultScenario: false },
  { id: 's1', name: 'Demo - Costos altos', defaultScenario: true },
];

// `clock`: Playwright's fake clock, to run the 60 s of reads after an uncertain result in no time.
// `gatewayTimeout`: the import answers 504 (a proxy's limit) but is saved; the diagram shows it from the second read on.
async function open(path, nodes, { importDelay = 0, server = false, landed = false, scenarios = defaultScenarios, clock = false, gatewayTimeout = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole: 'ADMIN' };
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
  }, user);
  // `server`: the import behaves like the backend: once the file landed, a resend without allowDuplicates gets the 409.
  const calls = { diagram: 0, imports: 0, allow: [], landed, landedAt: null };
  const page = await context.newPage();
  if (clock) await page.clock.install();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await context.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url()).pathname.replace('/api/v1', '');
    const ok = (body) => route.fulfill({ json: { success: true, data: body, message: 'OK' } }).catch(() => {});
    if (url === '/auth/refresh') return ok({ user, accessToken: 'test', refreshToken: 'test' });
    if (url === '/projects') return ok([{ id: 'p1', name: 'Proyecto p1', organizationId: 'o1', organizationName: 'Org' }]);
    if (url === '/organizations') return ok([{ id: 'o1', name: 'Org' }]);
    if (url.endsWith('/access')) return ok({ projectId: 'p1', canCreateRootVersions: true, versions: [versionAccess] });
    if (url.endsWith('/versions')) return ok([{ id: 'v1', name: 'Versión A', parentVersionId: null, nodes: [] }]);
    if (url === '/projects/p1/versions/v1/scenarios') {
      return scenarios ? ok(scenarios) : route.fulfill({ status: 500, json: { success: false, message: 'Error' } });
    }
    if (url === '/version/v1/diagram') {
      calls.diagram += 1;
      const saved = gatewayTimeout && calls.landedAt !== null && calls.diagram > calls.landedAt + 1
        ? [node('n1', 'Planta de tratamiento 1', 'TREATMENT_PLANT'), node('n2', 'Gasoducto 1', 'PIPELINE')] : [];
      return ok({ versionId: 'v1', nodes: [...nodes, ...saved], connections: [] });
    }
    if (url === '/version/v1/nodes/import') {
      calls.imports += 1;
      const allow = new URL(request.url()).searchParams.get('allowDuplicates');
      calls.allow.push(allow);
      if (server && calls.landed && allow !== 'true') {
        return route.fulfill({ status: 409, json: {
          success: false, message: '2 nodos del archivo ya existen en la versión…',
          data: { code: 'DUPLICATE_NODES_IN_VERSION', duplicateCount: 2, duplicateNames: ['Planta de tratamiento 1', 'Gasoducto 1'] },
        } });
      }
      calls.landed = true;
      if (gatewayTimeout) {
        calls.landedAt = calls.diagram;
        return route.fulfill({ status: 504, contentType: 'text/plain', body: 'Gateway Timeout' });
      }
      if (importDelay) await new Promise((done) => setTimeout(done, importDelay));
      return ok(2);
    }
    return ok([]);
  });
  await page.goto(APP + path);
  return { context, page, calls, errors };
}

async function chooseFile(page, file) {
  await page.getByRole('button', { name: 'Importar CSV en Versión A' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="file"]').setInputFiles({ name: file, mimeType: 'text/csv', buffer: template(file) });
  await dialog.getByText('Entiendo lo anterior y quiero importar este archivo.').click();
  return dialog;
}
const focusedText = (page) => page.evaluate(() => document.activeElement?.textContent?.trim());

try {
  // 1. Repeats: the window asks, «Cancelar» first and focused, sends nothing; «Importar igual» sends once.
  {
    const existing = [node('a', 'Planta de tratamiento 1', 'TREATMENT_PLANT', { x: 0, y: 0 }), node('b', ' gasoducto  1', 'PIPELINE', { x: 300, y: 0 })];
    const { context, page, calls, errors } = await open('/projects/p1/versions', existing);
    const dialog = await chooseFile(page, 'plantilla-nodos-y-conexiones.csv');
    const before = calls.diagram;
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('Estos nodos ya están en la versión').waitFor();
    assert.ok(calls.diagram > before, 'the version is read right before sending');
    assert.match(await dialog.textContent(), /2 nodos del archivo ya existen en «Versión A» con el mismo nombre y tipo: «Planta de tratamiento 1» y «Gasoducto 1»\. El importador solo agrega nodos: si seguís, quedan copias en la versión\./);
    assert.equal(await focusedText(page), 'Cancelar', 'the focus starts on «Cancelar»');
    assert.match(await page.evaluate(() => document.activeElement.className), /focus-visible:ring-2/, 'with a visible focus ring');
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).waitFor();
    assert.equal(calls.imports, 0, '«Cancelar» sends nothing');
    // The acknowledgement stays ticked: asking again only needs the import button.
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByRole('button', { name: 'Importar igual' }).click();
    await dialog.getByText('Se importaron 2 nodos.').waitFor();
    assert.equal(calls.imports, 1, '«Importar igual» sends once');
    assert.deepEqual(calls.allow, ['true'], 'and it is the one request that carries allowDuplicates=true');
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 2. No repeats (REMOVED nodes do not count): it sends right away, without the extra question.
  {
    const removed = [node('a', 'Planta de tratamiento 1', 'TREATMENT_PLANT', { x: 0, y: 0 }, 'REMOVED')];
    const { context, page, calls } = await open('/projects/p1/versions', removed);
    const dialog = await chooseFile(page, 'plantilla-nodos-y-conexiones.csv');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('Se importaron 2 nodos.').waitFor();
    assert.equal(calls.imports, 1);
    assert.deepEqual(calls.allow, [null], 'a normal send has no allowDuplicates');
    await context.close();
  }

  // 3. Economics over a version with other nodes: every text names the real default scenario, or stays neutral.
  for (const [scenarios, label, title] of [
    [defaultScenarios, 'escenario «Demo - Costos altos» (el escenario por defecto de esta versión)', 'La economía del escenario «Demo - Costos altos» se reemplaza'],
    [null, 'escenario por defecto de esta versión', 'La economía del escenario por defecto se reemplaza'],
  ]) {
    const other = [node('w', 'Pozo Norte', 'WELL', { x: 0, y: 0 })];
    const { context, page, calls, errors } = await open('/projects/p1/versions', other, { scenarios });
    const dialog = await chooseFile(page, 'plantilla-nodos-con-economia.csv');
    await dialog.getByText(`La fila SCENARIO reemplaza toda la configuración económica del ${label}.`).waitFor();
    assert.ok((await dialog.textContent()).includes(`la economía va al ${label}.`), 'the introduction');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText(title).waitFor();
    assert.ok((await dialog.textContent()).includes(`reemplaza entera la configuración del ${label}, y el nodo que la versión ya tiene pierde su perfil económico en ese escenario, si lo tenían`));
    await dialog.getByRole('button', { name: 'Importar igual' }).click();
    await dialog.getByText('Se importaron 2 nodos.').waitFor();
    assert.ok((await dialog.textContent()).includes(`La economía quedó en el ${label}: revisala antes de simular.`), 'the success message');
    assert.doesNotMatch(await dialog.textContent(), /Escenario base/);
    assert.equal(calls.imports, 1);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 3b. Server warnings: listed after the import, politely, without blocking going on. A ';' file is stopped unsent.
  {
    const { context, page, calls, errors } = await open('/projects/p1/versions', []);
    await context.route('**/api/v1/version/v1/nodes/import', (route) => route.fulfill({ json: {
      success: true, data: 2, message: 'OK', warnings: [
        { code: 'FORBIDDEN_CONNECTION_PAIR', message: 'La conexión Gasoducto 1 → Planta de tratamiento 1 no está permitida en el editor', record: 4 },
        { code: 'GRAPH_CYCLE', message: 'Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo', record: 5 },
      ],
    } }));
    await page.getByRole('button', { name: 'Importar CSV en Versión A' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'excel.csv', mimeType: 'text/csv', buffer: Buffer.from('nodeKind;name\r\nWELL;Pozo\r\n') });
    await dialog.getByText("El archivo parece usar ';' como separador. Guardalo con comas (,) y volvé a intentar.").waitFor();
    assert.equal(await dialog.getByRole('button', { name: 'Importar', exact: true }).isDisabled(), true);
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'ok.csv', mimeType: 'text/csv', buffer: template('plantilla-nodos-y-conexiones.csv') });
    await dialog.getByText('Entiendo lo anterior y quiero importar este archivo.').click();
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('La importación se guardó, con advertencias:').waitFor();
    const live = dialog.locator('[role="status"][aria-live="polite"]').filter({ hasText: 'con advertencias' });
    assert.equal(await live.count(), 1);
    assert.deepEqual(await live.locator('li').allTextContents(), [
      'Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo (línea 5)',
      'La conexión Gasoducto 1 → Planta de tratamiento 1 no está permitida en el editor (línea 4)',
    ]);
    assert.equal(await dialog.getByRole('button', { name: 'Ver en el editor' }).isEnabled(), true);
    assert.equal(calls.imports, 0, 'only the route of this case answered the import');
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 4. Canceling an import in flight: the version is read every 3 s for 60 s (fake clock); the nodes never show up, so
  //    the result is uncertain and the window offers only «Cerrar» and «Comprobar de nuevo», never the import button.
  {
    const { context, page, calls, errors } = await open('/projects/p1/versions', [], { importDelay: 4000, clock: true });
    const dialog = await chooseFile(page, 'plantilla-nodos.csv');
    const before = calls.diagram;
    await dialog.getByRole('button', { name: /^Importar 1 nodo$/ }).click();
    await dialog.getByRole('button', { name: 'Cancelar importación' }).click();
    await dialog.getByText('No llegó la respuesta del servidor. Comprobando si la importación terminó…').waitFor();
    assert.equal(await dialog.getByRole('button', { name: /^Importar 1 nodo$/ }).count(), 0, 'no import button while reading');
    for (let i = 0; i < 30 && (await dialog.getByText('Resultado incierto.').count()) === 0; i += 1) {
      await page.clock.runFor(3000);
      await new Promise((done) => setTimeout(done, 50));
    }
    await dialog.getByText('Resultado incierto.').waitFor();
    await dialog.getByText(/Volvimos a leer la versión durante 60 segundos y todavía no aparecen los nodos del archivo/).waitFor();
    assert.equal(calls.diagram - before, 1 + 21, `once before sending, then right away and every 3 s for 60 s (${calls.diagram - before})`);
    assert.match(await dialog.textContent(), /si ya están, subirlo otra vez los duplica\./);
    assert.match(await dialog.textContent(), /Para volver a importar, cerrá esta ventana y abrila de nuevo\./);
    assert.equal(await dialog.getByRole('button', { name: /^Importar/ }).count(), 0, 'the import button is gone');
    assert.equal(await dialog.locator('input[type="file"]').isDisabled(), true);
    await dialog.getByRole('button', { name: 'Comprobar de nuevo' }).click();
    await dialog.getByRole('button', { name: 'Comprobar de nuevo' }).and(page.locator(':not([aria-busy])')).waitFor();
    assert.equal(calls.diagram - before, 1 + 21 + 1, '«Comprobar de nuevo» reads once more');
    assert.equal(calls.imports, 1, 'nothing was sent again');
    // «Cerrar» in the footer (the header has its own «Cerrar» icon button).
    await dialog.getByRole('button', { name: 'Cerrar', exact: true }).last().click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 5. The server refuses repeats the window could not see (its read of the version came back empty): same step,
  //    with the server's names; «Cancelar» sends nothing more, «Importar igual» resends with allowDuplicates=true.
  {
    const { context, page, calls, errors } = await open('/projects/p1/versions', [], { server: true, landed: true });
    const dialog = await chooseFile(page, 'plantilla-nodos-y-conexiones.csv');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('Estos nodos ya están en la versión').waitFor();
    assert.match(await dialog.textContent(), /2 nodos del archivo ya existen en «Versión A» con el mismo nombre y tipo: «Planta de tratamiento 1» y «Gasoducto 1»/);
    assert.equal(await dialog.getByRole('alert').filter({ hasText: /No se pudo importar|Algo salió mal/ }).count(), 0, 'no generic error');
    assert.equal(await focusedText(page), 'Cancelar');
    await dialog.getByRole('button', { name: 'Importar igual' }).click();
    await dialog.getByText('Se importaron 2 nodos.').waitFor();
    assert.deepEqual(calls.allow, [null, 'true']);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 6. A 504 from the proxy while the server goes on and saves: the window reads the version again, finds the nodes on
  //    the second read (3 s later) and shows the usual result, saying it finished after the wait. Nothing is resent.
  {
    const { context, page, calls, errors } = await open('/projects/p1/versions', [], { gatewayTimeout: true });
    const dialog = await chooseFile(page, 'plantilla-nodos-y-conexiones.csv');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('No llegó la respuesta del servidor. Comprobando si la importación terminó…').waitFor();
    await dialog.getByText('Se importaron 2 nodos.').waitFor({ timeout: 15000 });
    assert.match(await dialog.textContent(), /La importación terminó después de la espera\./);
    assert.doesNotMatch(await dialog.textContent(), /Resultado incierto/);
    assert.equal(calls.imports, 1, 'the file went out once');
    assert.equal(calls.diagram - calls.landedAt, 2, 'found on the second read after the 504');
    assert.equal(await dialog.getByRole('button', { name: 'Ver en el editor' }).isEnabled(), true);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // 7. Editor: nodes without a position go under the placed ones; the second batch sits a row below the first.
  {
    const nodes = [
      node('p1', 'Pozo Norte', 'WELL', { x: 100, y: 120 }),
      node('p2', 'Pozo Sur', 'WELL', { x: 400, y: 300 }),
      node('a1', 'Planta de tratamiento 1', 'TREATMENT_PLANT'), node('b1', 'Gasoducto 1', 'PIPELINE'),
      node('a2', 'Planta de tratamiento 1', 'TREATMENT_PLANT'), node('b2', 'Gasoducto 1', 'PIPELINE'),
    ];
    const { context, page, errors } = await open('/editor', nodes);
    await page.locator('.react-flow__node[data-id="b2"]').waitFor();
    const at = (id) => page.locator(`.react-flow__node[data-id="${id}"]`).evaluate((el) => {
      const m = el.style.transform.match(/translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/);
      return { x: Number(m[1]), y: Number(m[2]) };
    });
    const [p1, p2, a1, b1, a2, b2] = await Promise.all(['p1', 'p2', 'a1', 'b1', 'a2', 'b2'].map(at));
    assert.deepEqual(p1, { x: 100, y: 120 }, 'saved positions are untouched');
    assert.deepEqual(p2, { x: 400, y: 300 });
    const bottom = 300 + 96;
    for (const point of [a1, b1, a2, b2]) assert.ok(point.y > bottom, `below the placed diagram (${point.y})`);
    assert.equal(a1.x, 100, 'aligned with the leftmost placed node');
    assert.equal(a1.y, b1.y, 'the first batch shares a row');
    assert.equal(a2.y, b2.y, 'the second batch shares a row');
    assert.ok(a2.y > a1.y, 'each copy is in a row of its own, under its original');
    assert.equal(a2.x, a1.x);
    assert.deepEqual(errors, []);
    console.log(`editor: placed bottom ${bottom}; batch 1 at y=${a1.y}, batch 2 at y=${a2.y}`);
    await context.close();
  }

  console.log('PASS: import asks before repeating nodes («Cancelar» focused sends nothing, «Importar igual» sends once), sends right away without repeats (REMOVED ignored), names the default scenario (or stays neutral) when its economics is replaced, reads the version for 60 s after a cancel and then offers only «Comprobar de nuevo» and «Cerrar»; a 504 that landed is shown as done after the wait; allowDuplicates only on «Importar igual»; the 409 from the server opens the same step; nodes without a position go under the placed ones, one batch per row; semicolon files are stopped before sending and server warnings are listed politely.');
} finally {
  await browser.close();
}
