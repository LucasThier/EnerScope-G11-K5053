// Configuración index (and, at the end, the Simulaciones index, which shares its card and row): no horizontal overflow, and no vertical scroll beyond wrapped names, at 1440x800, 1280x720 and 1024x768 (light and dark,
// editable and read-only), the visible text and accessible names, no sideways scroll at 375 and 320px, the row's hover, focus, click area and cue width, the row link and its «⋯» menu (keyboard, last row, dialogs, errors, permissions) and Enter opens the form. Like every *-browser.mjs it is NOT part of `npm test`; it
// starts its own Vite (browserHarness.mjs) and mocks the API here:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node tests/configurationLayout-browser.mjs
// (see docs/testing.md, "Browser scripts"). SHOT_DIR works as in homeLayout-browser.mjs.
import assert from 'node:assert/strict';
import { startBrowserApp } from './browserHarness.mjs';

const { browser, APP: base } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2026-11-28T12:00:00Z';
const LONG = 'Demo - Escenario con un nombre larguísimo para comprobar que se acomoda en varias líneas y no empuja la fecha ni la acción fuera de la fila';
const project = { id: 'p1', name: 'Demo - Cuenca', description: '', organizationId: 'o1', organizationName: 'Demo', memberCount: 1, lastModified: when, myRole: 'ADMIN' };
const versions = ['Demo - Base', 'Demo - Ampliación con un nombre de versión bastante largo para probar el ajuste del encabezado', 'Demo - Vacía']
  .map((name, i) => ({ id: `v${i + 1}`, name, lastModified: when, nodes: [] }));
const scenario = (v, id, name, defaultScenario = false) => ({ id, versionId: v, name, defaultScenario, configured: true, draftPending: false, status: 'UP_TO_DATE', latestEvaluatedAt: null, createdAt: when, lastModified: when });
const lists = {
  v1: [scenario('v1', 's2', 'Demo - Costos altos'), scenario('v1', 's1', 'Escenario base', true), scenario('v1', 's3', LONG), scenario('v1', 's4', 'Demo - Cuarto')],
  v2: [scenario('v2', 's5', 'Escenario base', true), scenario('v2', 's6', 'Demo - Sexto')],
  v3: [],
};
const access = {
  projectId: 'p1', platformAdmin: true, projectRole: null, projectPermissions: [], canManageProject: true, canCreateRootVersions: true,
  versions: versions.map((v) => ({ versionId: v.id, versionName: v.name, source: 'PLATFORM_ADMIN', roles: [], effectiveRole: null, editableVerticals: [],
    canView: true, canEdit: true, canEditConnections: true, canSimulate: true, canManage: true, canManageRoles: true,
    canViewEconomicResults: true, canViewEconomicConfiguration: true, canEditEconomicConfiguration: true })),
};

/** Hover and focus cover the whole row, the whole row follows the link, and «⋯», its menu and the name stay on top. */
async function rowLook(page, rows, at) {
  const paint = (locator) => locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return { background: style.backgroundColor, shadow: style.boxShadow };
  });
  const clear = 'rgba(0, 0, 0, 0)';
  const row = rows.first();
  const link = row.getByRole('link');
  const more = row.getByRole('button', { name: /^Más acciones de / });
  await page.mouse.move(0, 0);
  assert.equal((await paint(row)).background, clear, `${at}: a resting row has no fill`);
  await link.hover();
  const hover = (await paint(row)).background;
  assert.notEqual(hover, clear, `${at}: the row paints the hover`);
  assert.equal((await paint(link)).background, clear, `${at}: the link paints nothing of its own`);
  assert.equal((await paint(more)).background, clear, `${at}: «⋯» shows the row fill`);
  await more.hover();
  assert.equal((await paint(row)).background, hover, `${at}: the row stays filled under «⋯»`);
  assert.notEqual((await paint(more)).background, hover, `${at}: «⋯» has its own tint`);
  // Every point of the row follows the link, except «⋯», the name included: it wraps, so it has no tooltip.
  assert.deepEqual(await row.evaluate((li) => {
    const box = li.getBoundingClientRect();
    const at = (x, y) => document.elementFromPoint(x, y);
    const centre = (el) => { const r = el.getBoundingClientRect(); return at(r.x + r.width / 2, r.y + r.height / 2); };
    const a = li.querySelector('a');
    return { edges: [[box.left + 2, box.top + 3], [box.right - 3, box.top + 3], [box.right - 3, box.bottom - 3]].every(([x, y]) => at(x, y) === a),
      button: li.querySelector('button').contains(centre(li.querySelector('button'))),
      name: centre(a.querySelector('span span')) === a && !a.querySelector('[title]') };
  }), { edges: true, button: true, name: true }, `${at}: click areas`);
  // The first row's menu opens over the later rows: none of their «⋯» or names may paint over it.
  await more.click();
  assert.ok(await page.getByRole('menu').evaluate((el) => {
    const r = el.getBoundingClientRect();
    for (let x = r.left + 4; x < r.right - 4; x += 8) for (let y = r.top + 4; y < r.bottom - 4; y += 4) {
      if (!el.contains(document.elementFromPoint(x, y))) return false;
    }
    return true;
  }), `${at}: nothing paints over the menu`);
  await page.mouse.move(0, 0);
  assert.equal((await paint(row)).background, hover, `${at}: the row stays filled while its menu is open`);
  await page.keyboard.press('Escape');
  // Keyboard focus: the ring goes around the row for the link, around the button alone for «⋯».
  await more.focus();
  await page.keyboard.press('Shift+Tab');
  assert.match((await paint(row)).shadow, /inset/, `${at}: ring around the row`);
  assert.doesNotMatch((await paint(link)).shadow, /inset/, `${at}: no second ring on the link`);
  await page.keyboard.press('Tab');
  assert.doesNotMatch((await paint(row)).shadow, /inset/, `${at}: no row ring on «⋯»`);
  assert.match((await paint(more)).shadow, /0px 0px 0px 2px/, `${at}: ring on «⋯»`);
}

/** The cue column holds its text in one line: the text and chevron are measured against the column. */
async function cueFits(page, text, at) {
  const cues = await page.locator('[data-row-cue]').evaluateAll((all) => all.map((cue) => {
    const range = document.createRange();
    range.selectNodeContents(cue);
    const content = range.getBoundingClientRect();
    return { text: cue.textContent, content: Math.ceil(content.width), column: cue.clientWidth, height: cue.getBoundingClientRect().height,
      decoration: getComputedStyle(cue).textDecorationLine };
  }));
  assert.equal(cues.length, 6, `${at}: one cue per row`);
  for (const cue of cues) {
    assert.equal(cue.text, text, at);
    assert.ok(cue.content <= cue.column && cue.height <= 24, `${at}: «${text} ›» takes ${cue.content}px of ${cue.column}px, ${cue.height}px tall`);
    assert.equal(cue.decoration, 'none', `${at}: no underline`);
  }
  console.log(`  ${at}: «${text} ›» ${cues[0].content}px in a ${cues[0].column}px column`);
}

/** Read-only rows (no «⋯»): the longer cue, no scroll or overflow, and the whole row is the link. */
async function readOnly() {
  const readAccess = { ...access, platformAdmin: false, projectRole: 'EXECUTIVE', projectPermissions: ['VIEW_PROJECT'], canManageProject: false, canCreateRootVersions: false,
    versions: access.versions.map((v) => ({ ...v, source: 'PROJECT_ROLE', canEdit: false, canEditConnections: false, canSimulate: false, canManage: false, canManageRoles: false, canEditEconomicConfiguration: false })) };
  for (const theme of ['light', 'dark']) {
    for (const [width, height] of [[1280, 720], [1024, 768]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      await context.addInitScript(({ user, theme }) => {
        localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
        localStorage.setItem('theme', JSON.stringify(theme));
      }, { user: { ...user, platformRole: 'USER' }, theme });
      const page = await context.newPage();
      await page.route('**/api/v1/**', (route) => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
        const ok = (data) => route.fulfill({ json: { success: true, data, message: 'OK' } });
        if (path === '/auth/refresh') return ok({ user: { ...user, platformRole: 'USER' }, accessToken: 't', refreshToken: 't' });
        if (path === '/projects') return ok([project]);
        if (path === '/projects/p1/access') return ok(readAccess);
        if (path === '/projects/p1/versions') return ok(versions);
        const list = /^\/projects\/p1\/versions\/(v\d)\/scenarios$/.exec(path);
        if (list) return ok(lists[list[1]]);
        return ok([]);
      });
      const at = `read-only ${theme} ${width}x${height}`;
      await page.goto(`${base}/projects/p1/scenario-configurations`);
      await page.waitForFunction(() => document.querySelectorAll('[data-row-cue]').length === 6);
      await page.waitForTimeout(300);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/solo-lectura-${theme}-${width}x${height}.png` });
      await cueFits(page, 'Ver configuración', at);
      await fits(page, at);
      assert.equal(await page.getByRole('button', { name: /^Más acciones/ }).count(), 0);
      const row = page.locator('main ul > li').first();
      const box = await row.boundingBox();
      await page.mouse.click(box.x + box.width - 3, box.y + 3);
      await page.waitForURL('**/scenarios/s1/configuration');
      await context.close();
    }
  }
}

const overflow = (page) => page.evaluate(() => {
  const main = document.querySelector('main');
  return { vertical: main.scrollHeight - main.clientHeight > 1, horizontal: main.scrollWidth - main.clientWidth,
    document: document.documentElement.scrollWidth - document.documentElement.clientWidth };
});

/** What leaves its card, is cut or ends in «…». */
const spilled = (page) => page.evaluate(() => [...document.querySelectorAll('main section')].flatMap((section) => {
  const card = section.getBoundingClientRect();
  return [...section.querySelectorAll('h2, p, a span:not(.contents):not(.sr-only), a, button')].filter((el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && (box.left < card.left - 1 || box.right > card.right + 1
      || (el.tagName !== 'A' && el.scrollWidth > el.clientWidth + 1) || getComputedStyle(el).textOverflow === 'ellipsis');
  }).map((el) => el.textContent);
}));

/**
 * The Simulaciones index, which shares the card and the row: the same wrapping and phone layout. Its header keeps the
 * version's date, which no row shows (a row's date is its last simulation). The visible text is listed whole.
 */
async function simulations() {
  const comparable = (versionId, scenarioId, scenarioName, extra = {}) => ({
    projectId: 'p1', projectName: project.name, versionId, versionName: versions.find((v) => v.id === versionId).name, scenarioId, scenarioName,
    defaultScenario: false, status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: '2026-11-12T12:00:00Z', mode: 'PROBABILISTIC',
    rounds: 5, ready: true, readinessErrors: [], canSimulate: true, job: null, configured: true, draftPending: false, ...extra });
  const short = [comparable('v1', 's1', 'Escenario base', { defaultScenario: true }), comparable('v2', 's5', 'Escenario base', { defaultScenario: true }),
    comparable('v2', 's6', 'Demo - Sexto', { status: 'NOT_SIMULATED', latestEvaluationId: null, latestEvaluatedAt: null, mode: null, rounds: null })];
  const long = [comparable('v1', 's3', LONG, { defaultScenario: true, status: 'OUTDATED', ready: false, readinessErrors: ['Falta un ingreso.'] }),
    comparable('v2', 's7', 'EscenarioSinEspacios'.repeat(5), { defaultScenario: true })];
  for (const [width, data] of [1280, 768, 375, 320].flatMap((width) => [[width, short], [width, long]])) {
    const context = await browser.newContext({ viewport: { width, height: 720 } });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
    }, user);
    const page = await context.newPage();
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      const ok = (value) => route.fulfill({ json: { success: true, data: value, message: 'OK' } });
      if (path === '/auth/refresh') return ok({ user, accessToken: 't', refreshToken: 't' });
      if (path === '/projects') return ok([project]);
      if (path === '/projects/p1/access') return ok(access);
      if (path === '/projects/p1/versions') return ok(versions);
      return ok(path.endsWith('/comparisons/scenarios') ? data : []);
    });
    const at = `simulaciones ${width}px, ${data === long ? 'long names' : 'short names'}`;
    await page.goto(`${base}/projects/p1/simulations`);
    await page.waitForFunction((n) => document.querySelectorAll('main ul > li').length === n, data.length);
    await page.waitForLoadState('networkidle');
    assert.deepEqual(await overflow(page).then(({ horizontal, document }) => ({ horizontal, document })), { horizontal: 0, document: 0 }, `${at}: no sideways scroll`);
    assert.deepEqual(await spilled(page), [], `${at}: everything fits in its card, nothing is cut`);
    assert.equal(await page.locator('main section h2[title], main ul > li > a > span:first-child > span:first-child[title]').count(), 0, `${at}: no name tooltip`);
    for (const { scenarioName } of data) {
      for (const [role, name] of [['button', `Simular ${scenarioName}`], ['link', `Ver resultados de ${scenarioName}`]]) {
        assert.ok(await page.getByRole(role, { name, exact: true }).count() >= 1, `${at}: ${name}`);
      }
      assert.ok(await page.locator('main ul > li > a:first-child').filter({ hasText: scenarioName }).count() >= 1, `${at}: row link of ${scenarioName}`);
    }
    // The row follows its link: to its left edge at every width, and under `md`, with the actions below, to its right one too.
    assert.ok(await page.locator('main ul > li').first().evaluate((li, phone) => {
      li.scrollIntoView({ block: 'center' });
      const box = li.getBoundingClientRect();
      return [[box.left + 2, box.top + 3], ...(phone ? [[box.right - 3, box.top + 3]] : [])]
        .every(([x, y]) => document.elementFromPoint(x, y) === li.querySelector('a'));
    }, width < 768), `${at}: click area`);
    const rows = await page.locator('main ul > li').evaluateAll((items) => items.map((li) => {
      const a = li.querySelector('a');
      const [name, date, button, results] = [a.querySelector('span span'), a.lastElementChild, li.querySelector('button'), li.querySelectorAll(':scope > div a')[0]]
        .map((el) => el.getBoundingClientRect());
      return { dateBelow: date.top >= name.bottom - 1, buttonBelow: button.top >= date.bottom - 1 && results.top >= date.bottom - 1,
        left: Math.round(button.left - name.left), beside: button.left >= date.right };
    }));
    if (width < 768) {
      assert.ok(rows.every((r) => r.dateBelow && r.buttonBelow && Math.abs(r.left) <= 1), `${at}: rows stack ${JSON.stringify(rows)}`);
      assert.ok(await page.locator('main section').first().evaluate((section) =>
        section.querySelector('a').getBoundingClientRect().top >= section.querySelector('h2 + p').getBoundingClientRect().bottom - 1), `${at}: header stacks`);
      const targets = await page.locator('main section a, main section button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height));
      assert.ok(targets.every((height) => height >= 44), `${at}: touch targets ${targets}`);
    } else {
      assert.ok(rows.every((r) => r.beside), `${at}: actions stay beside the link ${JSON.stringify(rows)}`);
    }
    if (data === short) {
      // Without what only a screen reader gets (`sr-only`), which `innerText` would list too.
      await page.locator('main .sr-only').evaluateAll((all) => all.forEach((el) => { el.style.display = 'none'; }));
      const lines = (await page.locator('main').innerText()).split(/[\n\t]/).map((line) => line.replaceAll('›', '').trim()).filter(Boolean);
      const header = (i, count) => [versions[i].name, `Actualizada 28/11/2026 · ${count}`, 'Ver detalle de la versión'];
      const row = (name, status, simulated, byDefault = true) => [name, ...(byDefault ? ['Por defecto'] : []), status, simulated, 'Simular', 'Ver resultados'];
      assert.deepEqual(lines, [
        'Simulación de escenarios', 'Simulá un escenario o abrí sus resultados. Cada versión es la base física de la red de sus escenarios.',
        ...header(0, '1 escenario'), ...row('Escenario base', 'Al día', '12/11/2026 · 5 rondas'),
        ...header(1, '2 escenarios'), ...row('Escenario base', 'Al día', '12/11/2026 · 5 rondas'), ...row('Demo - Sexto', 'Sin simular', 'Sin simulaciones', false),
        ...header(2, '0 escenarios'), 'Esta versión no tiene escenarios visibles.',
      ], `${at}: the visible text, whole`);
    }
    await context.close();
  }
}

/**
 * What the page shows and how it is named, and the phone widths. The visible text is listed whole, so that any new
 * text shows up; each date appears once, on its row.
 */
async function narrow() {
  const dated = { v1: [scenario('v1', 's1', 'Escenario base', true)], v2: lists.v2.map((s, i) => ({ ...s, lastModified: `2026-11-${i + 10}T12:00:00Z` })), v3: [] };
  const LONG_WORD = 'EscenarioSinEspacios'.repeat(5);
  for (const { width, data, editable } of [1280, 375, 320].flatMap((width) => [
    { width, data: dated, editable: true },
    ...(width < 768 ? [{ width, data: { ...lists, v2: [scenario('v2', 's7', LONG_WORD, true)] }, editable: true },
      { width, data: lists, editable: false }] : []),
  ])) {
    const context = await browser.newContext({ viewport: { width, height: 720 } });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
    }, user);
    const page = await context.newPage();
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      const ok = (value) => route.fulfill({ json: { success: true, data: value, message: 'OK' } });
      if (path === '/auth/refresh') return ok({ user, accessToken: 't', refreshToken: 't' });
      if (path === '/projects') return ok([project]);
      if (path === '/projects/p1/access') return ok(editable ? access
        : { ...access, versions: access.versions.map((v) => ({ ...v, canEdit: false, canManage: false })) });
      if (path === '/projects/p1/versions') return ok(versions);
      const list = /^\/projects\/p1\/versions\/(v\d)\/scenarios$/.exec(path);
      return ok(list ? data[list[1]] : []);
    });
    const rowCount = Object.values(data).flat().length;
    const at = `${width}px, ${rowCount} rows${editable ? '' : ', read-only'}`;
    await page.goto(`${base}/projects/p1/scenario-configurations`);
    await page.waitForFunction((n) => document.querySelectorAll('main ul > li').length === n, rowCount);
    await page.getByText('Esta versión no tiene escenarios visibles.').waitFor();
    await page.waitForLoadState('networkidle');
    assert.deepEqual(await overflow(page).then(({ horizontal, document }) => ({ horizontal, document })), { horizontal: 0, document: 0 }, `${at}: no sideways scroll`);
    // Nothing spills out of its card either, and no name is cut.
    assert.deepEqual(await spilled(page), [], `${at}: everything fits in its card, nothing is cut`);
    const verb = editable ? 'Configurar' : 'Ver configuración';
    for (const item of Object.values(data).flat()) {
      assert.ok(await page.getByRole('link', { name: `${verb} ${item.name}`, exact: true }).count() >= 1, `${at}: link named after ${item.name}`);
      assert.equal(await page.getByRole('button', { name: `Más acciones de ${item.name}`, exact: true }).count() >= 1, editable, `${at}: menu of ${item.name}`);
    }
    assert.match(await page.getByRole('link').filter({ hasText: verb }).first()
      .evaluate((a) => document.getElementById(a.getAttribute('aria-describedby')).textContent), /^Actualizado \d\d\/\d\d\/2026$/, `${at}: the date is still read`);
    if (width < 768) {
      const targets = await page.locator('main section a, main section button').evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height));
      assert.ok(targets.every((height) => height >= 44), `${at}: touch targets ${targets}`);
      // The date goes under the name, and the cue under the date, against the right edge of the link.
      assert.ok(await page.locator('main ul > li > a').evaluateAll((links) => links.every((a) => {
        const [name, date, cue] = [a.querySelector('span span'), ...[...a.children].slice(1)].map((el) => el.getBoundingClientRect());
        return date.top >= name.bottom - 1 && cue.top >= date.bottom - 1 && Math.abs(cue.right - (a.getBoundingClientRect().right - parseFloat(getComputedStyle(a).paddingRight))) <= 1;
      })), `${at}: rows stack`);
    }
    if (data === dated) {
      const lines = (await page.locator('main').innerText()).split('\n').map((line) => line.trim()).filter(Boolean);
      const row = (name, day) => [name, `Actualizado ${day}/11/2026`, 'Configurar'];
      assert.deepEqual(lines, [
        'Configuración de escenarios',
        versions[0].name, '1 escenario', 'Nuevo escenario', ...row('Escenario base', '28'),
        versions[1].name, '2 escenarios', 'Nuevo escenario', ...row('Escenario base', '10'), ...row('Demo - Sexto', '11'),
        versions[2].name, '0 escenarios', 'Nuevo escenario', 'Esta versión no tiene escenarios visibles.',
      ], `${at}: the visible text, whole`);
    }
    await context.close();
  }
}

/**
 * No sideways scroll, and no vertical one beyond what wrapped names add: a name is never cut, so a long one takes a
 * second line. With every name in one line, the index fits.
 */
async function fits(page, at) {
  const { extra, wrapped, horizontal, wide } = await page.evaluate(() => {
    const main = document.querySelector('main');
    const added = (selector) => [...main.querySelectorAll(selector)]
      .reduce((sum, el) => sum + Math.max(0, el.getBoundingClientRect().height - parseFloat(getComputedStyle(el).lineHeight)), 0);
    return { extra: main.scrollHeight - main.clientHeight, wrapped: added('h2') + added('li > a span.min-w-0'),
      horizontal: main.scrollWidth - main.clientWidth, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  assert.deepEqual([horizontal, wide], [0, 0], `${at}: no sideways scroll`);
  assert.ok(extra <= Math.max(1, wrapped), `${at}: scrolls ${extra}px, wrapped names add ${wrapped}px`);
}

/** The three actions against a stateful mock, plus the 20-scenario limit and the roles. */
async function actions() {
  const open = async ({ flags = {}, accessExtra = {}, v1 }) => {
    const state = { v1: [...v1], v2: [...lists.v2], v3: [] };
    const calls = [];
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
    }, { ...user, platformRole: 'USER' });
    const page = await context.newPage();
    await page.route('**/api/v1/**', (route) => {
      const request = route.request();
      const method = request.method();
      const path = new URL(request.url()).pathname.replace('/api/v1', '');
      const ok = (data) => route.fulfill({ json: { success: true, data, message: 'OK' } });
      const fail = (status, message) => route.fulfill({ status, json: { success: false, data: null, message } });
      if (path === '/auth/refresh') return ok({ user, accessToken: 't', refreshToken: 't' });
      if (path === '/projects') return ok([project]);
      if (path === '/projects/p1/access') {
        return ok({ ...access, platformAdmin: false, projectRole: 'EDITOR', projectPermissions: ['VIEW_PROJECT', 'EDIT_PROJECT'], ...accessExtra,
          versions: access.versions.map((v) => ({ ...v, ...flags })) });
      }
      if (path === '/projects/p1/versions') return ok(versions);
      const list = /^\/projects\/p1\/versions\/(v\d)\/scenarios$/.exec(path);
      if (list) { calls.push(`GET ${list[1]}`); return ok(state[list[1]]); }
      const one = /^\/projects\/p1\/scenarios\/(\w+)(\/duplicate)?$/.exec(path);
      if (one) {
        calls.push(`${method} ${one[1]}${one[2] ?? ''}`);
        const target = state.v1.find((s) => s.id === one[1]);
        if (method === 'POST') { state.v1.push(scenario('v1', 'copy', request.postDataJSON().name)); return ok(state.v1.at(-1)); }
        if (method === 'PATCH') {
          const { name } = request.postDataJSON();
          if (name === 'Tomado') return fail(409, 'Ya existe un escenario llamado «Tomado»');
          state.v1 = state.v1.map((s) => (s === target ? { ...s, name } : s));
          return ok(target);
        }
        if (method === 'DELETE') {
          if (state.v1.length === 1) return fail(409, 'No se puede eliminar el único escenario de la versión.');
          state.v1 = state.v1.filter((s) => s !== target);
          return ok(null);
        }
      }
      return ok([]);
    });
    await page.goto(`${base}/projects/p1/scenario-configurations`);
    await page.getByText('Esta versión no tiene escenarios visibles.').waitFor();
    await page.getByRole('link', { name: /Sexto/ }).waitFor();
    await page.getByRole('link', { name: new RegExp(v1[0].name) }).first().waitFor();
    const pick = async (name, item) => {
      await page.getByRole('button', { name: `Más acciones de ${name}`, exact: true }).first().click();
      await page.getByRole('menuitem', { name: item }).click();
    };
    return { context, page, calls, pick };
  };
  const focusedLabel = (page) => page.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent);

  {
    const { context, page, calls, pick } = await open({ v1: lists.v1 });
    const dialog = page.getByRole('dialog');
    const field = dialog.getByLabel('Nombre del escenario');
    calls.length = 0;

    await pick('Demo - Costos altos', 'Duplicar');
    await dialog.getByRole('button', { name: 'Duplicar', exact: true }).click();
    await dialog.getByText('Escribí un nombre para el escenario.').waitFor();
    await field.fill('escenario BASE');
    await dialog.getByRole('button', { name: 'Duplicar', exact: true }).click();
    await dialog.getByText(/Ya hay un escenario con ese nombre/).waitFor();
    assert.deepEqual(calls, []);
    await field.fill('Copia');
    await dialog.getByRole('button', { name: 'Duplicar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.getByRole('link', { name: /Copia/ }).waitFor();
    assert.deepEqual(calls, ['POST s2/duplicate', 'GET v1']);

    calls.length = 0;
    await pick('Copia', 'Renombrar');
    await field.fill('Tomado');
    await dialog.getByRole('button', { name: 'Guardar nombre' }).click();
    await dialog.getByRole('alert').getByText(/Ya hay un escenario con ese nombre/).waitFor();
    assert.equal(await page.locator('main ul > li').count(), 7, 'the blocks stay while a dialog shows an error');
    await field.fill('Renombrado');
    await dialog.getByRole('button', { name: 'Guardar nombre' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.getByRole('link', { name: /Renombrado/ }).waitFor();
    assert.deepEqual(calls, ['PATCH copy', 'PATCH copy', 'GET v1']);
    await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Más acciones de Renombrado');

    calls.length = 0;
    await pick('Escenario base', 'Eliminar');
    // The first card with this name is in v1.
    await dialog.getByText(/Es el escenario por defecto de la versión/).waitFor();
    await dialog.getByRole('button', { name: 'Cancelar' }).click();
    assert.deepEqual(calls, []);
    await pick('Renombrado', 'Eliminar');
    await dialog.getByRole('button', { name: 'Eliminar', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.getByRole('link', { name: /Renombrado/ }).waitFor({ state: 'detached' });
    assert.deepEqual(calls, ['DELETE copy', 'GET v1']);
    await page.waitForFunction(() => document.activeElement.tagName === 'H2');
    assert.equal(await focusedLabel(page), 'Demo - Base');
    assert.match(page.url(), /scenario-configurations$/);
    await context.close();
  }
  {
    const { context, page, pick } = await open({ v1: [scenario('v1', 's1', 'Único', true)] });
    await pick('Único', 'Eliminar');
    await page.getByRole('dialog').getByRole('button', { name: 'Eliminar', exact: true }).click();
    await page.getByRole('dialog').getByText(/una versión siempre conserva al menos uno/).waitFor();
    await context.close();
  }
  {
    const full = Array.from({ length: 20 }, (_, i) => scenario('v1', `f${i}`, `Lleno ${i + 1}`, i === 0));
    const { context, page, calls } = await open({ v1: full, flags: { canManage: false } });
    await page.getByRole('button', { name: 'Más acciones de Lleno 20', exact: true }).click();
    const duplicate = page.getByRole('menuitem', { name: 'Duplicar' });
    const remove = page.getByRole('menuitem', { name: 'Eliminar' });
    assert.equal(await duplicate.getAttribute('aria-disabled'), 'true');
    assert.equal(await remove.getAttribute('aria-disabled'), 'true');
    assert.match(await duplicate.innerText(), /máximo de 20/);
    assert.match(await remove.innerText(), /administra la versión/);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/menu-disabled-last-row.png` });
    const m = await page.getByRole('menu').boundingBox();
    assert.ok(m.y >= 0 && m.y + m.height <= 720, 'the taller menu of the last row stays in the viewport');
    // Scrolling the page afterwards moves the row away from a fixed menu: it closes.
    await page.evaluate(() => document.querySelector('main').scrollBy(0, -100));
    await page.getByRole('menu').waitFor({ state: 'detached' });
    // With the last row against the bottom edge, the menu opens above it.
    const last = page.getByRole('button', { name: 'Más acciones de Lleno 20', exact: true });
    await last.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(100);
    await last.click();
    const above = await page.getByRole('menu').boundingBox();
    const trigger = await last.boundingBox();
    assert.ok(above.y >= 0 && above.y + above.height <= trigger.y, 'the menu flips above a row at the bottom edge');
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/menu-flipped.png` });
    calls.length = 0;
    await duplicate.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.deepEqual(calls, []);
    await context.close();
  }
  for (const role of [{ flags: { canEdit: false, canManage: false } }, { accessExtra: { projectRole: 'EXECUTIVE', projectPermissions: ['VIEW_PROJECT'] } }]) {
    const { context, page } = await open({ v1: lists.v1, ...role });
    await page.getByText('Ver configuración').first().waitFor();
    assert.equal(await page.getByRole('button', { name: /^Más acciones/ }).count(), 0);
    await context.close();
  }
}

try {
  for (const theme of ['light', 'dark']) {
    for (const [width, height] of [[1440, 800], [1280, 720], [1024, 768]]) {
      const context = await browser.newContext({ viewport: { width, height } });
      await context.addInitScript(({ user, theme }) => {
        localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
        localStorage.setItem('theme', JSON.stringify(theme));
      }, { user, theme });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/api/v1/**', (route) => {
        const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
        const ok = (data) => route.fulfill({ json: { success: true, data, message: 'OK' } });
        if (path === '/auth/refresh') return ok({ user, accessToken: 't', refreshToken: 't' });
        if (path === '/projects') return ok([project]);
        if (path === '/projects/p1/access') return ok(access);
        if (path === '/projects/p1/versions') return ok(versions);
        const list = /^\/projects\/p1\/versions\/(v\d)\/scenarios$/.exec(path);
        if (list) return ok(lists[list[1]]);
        return ok([]);
      });
      const at = `${theme} ${width}x${height}`;
      await page.goto(`${base}/projects/p1/scenario-configurations`);
      await page.getByRole('heading', { name: 'Configuración de escenarios', exact: true }).waitFor();
      await page.getByText('Esta versión no tiene escenarios visibles.').waitFor();
      await page.waitForFunction(() => document.querySelectorAll('main ul > li').length === 6);
      await page.waitForTimeout(300);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/configuracion-${theme}-${width}x${height}.png` });
      await fits(page, at);
      await cueFits(page, 'Configurar', at);
      const rows = page.locator('main ul > li');
      assert.match(await rows.first().innerText(), /Escenario base/, `${at}: default scenario first`);
      const perRow = await rows.evaluateAll((items) => items.map((item) => ({
        stops: item.querySelectorAll('a, button, [tabindex]').length, height: item.getBoundingClientRect().height,
      })));
      assert.ok(perRow.every((r) => r.stops === 2 && r.height >= 24), `${at}: the link and its menu button per row`);
      assert.equal(await page.locator('main a a, main a button').count(), 0, `${at}: nothing nested in a link`);

      await rowLook(page, rows, at);

      // The menu of the last row: inside the viewport, no new scroll, driven by keyboard.
      const more = rows.last().getByRole('button', { name: /^Más acciones de / });
      const box = await more.boundingBox();
      assert.ok(box.width >= 24 && box.height >= 24, `${at}: «⋯» target size`);
      const scrollSize = () => page.evaluate(() => { const m = document.querySelector('main'); return [m.scrollHeight, m.scrollWidth, m.scrollTop]; });
      await more.focus();
      for (const key of ['Enter', ' ']) {
        const before = await scrollSize();
        await page.keyboard.press(key);
        const menu = page.getByRole('menu');
        await menu.waitFor();
        const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'));
        assert.equal(await focused(), 'Duplicar', `${at}: opening focuses the first item`);
        assert.deepEqual(await menu.getByRole('menuitem').evaluateAll((all) => all.map((i) => i.getAttribute('aria-label'))), ['Duplicar', 'Renombrar', 'Eliminar']);
        const m = await menu.boundingBox();
        assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= width && m.y + m.height <= height, `${at}: menu inside the viewport`);
        assert.ok(await menu.evaluate((el) => [...el.querySelectorAll('[role=menuitem]')].every((i) => { const r = i.getBoundingClientRect(); return i.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })), `${at}: menu not covered or clipped`);
        assert.deepEqual(await scrollSize(), before, `${at}: the menu adds no scroll`);
        if (process.env.SHOT_DIR && key === 'Enter') await page.screenshot({ path: `${process.env.SHOT_DIR}/menu-${theme}-${width}x${height}.png` });
        await page.keyboard.press('ArrowDown');
        assert.equal(await focused(), 'Renombrar');
        await page.keyboard.press('ArrowUp');
        await page.keyboard.press('ArrowUp');
        assert.equal(await focused(), 'Eliminar');
        await page.keyboard.press('Escape');
        assert.equal(await menu.count(), 0);
        assert.match(await focused(), /^Más acciones de /, `${at}: Esc gives the focus back`);
      }
      // Cancelling a dialog (the name one autofocuses its field) gives the focus back to «⋯».
      for (const [item, title] of [['Duplicar', 'Duplicar escenario'], ['Eliminar', 'Eliminar escenario']]) {
        await more.click();
        await page.getByRole('menuitem', { name: item }).click();
        await page.getByRole('dialog', { name: title }).waitFor();
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => /^Más acciones de /.test(document.activeElement.getAttribute('aria-label') ?? ''));
      }
      assert.match(page.url(), /scenario-configurations$/, `${at}: the menu never follows the row link`);
      await rows.first().getByRole('link').focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      assert.match(await page.evaluate(() => document.activeElement.textContent), /Costos altos/, `${at}: Tab goes to the next row`);
      await page.keyboard.press('Enter');
      await page.waitForURL('**/projects/p1/versions/v1/scenarios/s2/configuration');
      assert.deepEqual(errors, []);
      await context.close();
    }
  }
  await readOnly();
  await narrow();
  await simulations();
  await actions();
  console.log('PASS: Configuración fits at 1440x800, 1280x720 and 1024x768 (light and dark, and read-only at the last two); rows paint, focus and click as one; the «⋯» menu works by keyboard, is not clipped, runs its three actions and follows permissions; Enter opens the form.');
} finally {
  await browser.close();
}
