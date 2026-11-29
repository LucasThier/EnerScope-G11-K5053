/*
 * Duplicate nodes from the CSV importer, in a real browser with a fully mocked API:
 * - the import window reads the version before sending; when the file repeats nodes it asks («Cancelar» focused,
 *   «Importar igual»), «Cancelar» sends nothing, «Importar igual» sends once; with no repeats it sends right away;
 * - a SCENARIO file over a version with nodes warns that the «Escenario base» economics is replaced;
 * - canceling an import in flight reads the version again and says the result is uncertain;
 * - allowDuplicates=true is sent only by «Importar igual»; when the server refuses repeats the window did not see
 *   (409 DUPLICATE_NODES_IN_VERSION: another import meanwhile, or a retry of a canceled import that did finish), it
 *   shows the same «Importar igual» step with the server's data and resends with allowDuplicates=true;
 * - in the editor, nodes without a position are drawn under the placed ones, each copy in a row of its own.
 *   APP_URL=http://127.0.0.1:5199 PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/csvImportDuplicates-browser.mjs
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const loaded = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const chromium = loaded.chromium ?? loaded.default.chromium;
const APP = process.env.APP_URL || 'http://localhost:5173';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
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

async function open(path, nodes, { importDelay = 0, server = false, landed = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const user = { id: 'u1', mail: 'test@example.com', firstName: 'Test', lastName: 'User', platformRole: 'ADMIN' };
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 'test'); localStorage.setItem('refreshToken', 'test');
    localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
  }, user);
  // `server`: the import behaves like the backend: once the file landed, a resend without allowDuplicates gets the 409.
  const calls = { diagram: 0, imports: 0, allow: [], landed };
  const page = await context.newPage();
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
    if (url === '/version/v1/diagram') { calls.diagram += 1; return ok({ versionId: 'v1', nodes, connections: [] }); }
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

  // 3. Economics over a version with other nodes: the «Escenario base» warning.
  {
    const other = [node('w', 'Pozo Norte', 'WELL', { x: 0, y: 0 })];
    const { context, page } = await open('/projects/p1/versions', other);
    const dialog = await chooseFile(page, 'plantilla-nodos-con-economia.csv');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('La economía del escenario base se reemplaza').waitFor();
    assert.match(await dialog.textContent(), /reemplaza entera la configuración del «Escenario base», y el nodo que la versión ya tiene pierde su perfil económico en ese escenario, si lo tenían/);
    await context.close();
  }

  // 4. Canceling an import in flight: the version is read again and the result is called uncertain.
  {
    const { context, page, calls } = await open('/projects/p1/versions', [], { importDelay: 4000 });
    const dialog = await chooseFile(page, 'plantilla-nodos.csv');
    await dialog.getByRole('button', { name: /^Importar 1 nodo$/ }).click();
    await dialog.getByRole('button', { name: 'Cancelar importación' }).click();
    await dialog.getByText('Resultado incierto.').waitFor();
    const reads = calls.diagram;
    await dialog.getByText(/Volvimos a leer la versión y todavía no aparecen los nodos del archivo/).waitFor();
    assert.ok(reads >= 2, `read before sending and again after the cancel (${reads})`);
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

  // 6. Retry after a cancel: the canceled import did land; the retry gets the 409 and asks before adding copies.
  {
    const { context, page, calls } = await open('/projects/p1/versions', [], { server: true, importDelay: 3000 });
    const dialog = await chooseFile(page, 'plantilla-nodos-y-conexiones.csv');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByRole('button', { name: 'Cancelar importación' }).click();
    await dialog.getByText('Resultado incierto.').waitFor();
    await dialog.getByText('Entiendo lo anterior y quiero importar este archivo.').click();
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).click();
    await dialog.getByText('Estos nodos ya están en la versión').waitFor();
    assert.deepEqual(calls.allow, [null, null], 'the retry went out without allowDuplicates and was refused');
    await page.keyboard.press('Enter');
    await dialog.getByRole('button', { name: /^Importar 2 nodos y 1 conexión$/ }).waitFor();
    assert.equal(calls.imports, 2, '«Cancelar» on the step sends nothing more');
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

  console.log('PASS: import asks before repeating nodes («Cancelar» focused sends nothing, «Importar igual» sends once), sends right away without repeats (REMOVED ignored), warns about the base economics, re-reads the version after a cancel; allowDuplicates only on «Importar igual»; the 409 from the server opens the same step (also on a retry after a cancel that landed); nodes without a position go under the placed ones, one batch per row.');
} finally {
  await browser.close();
}
