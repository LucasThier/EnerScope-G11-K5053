// The menus' keyboard and the K2 touch targets (docs/considerations.md, 2026-11-30): «⋯», the user menu and «Agregar
// nodo» walk with the arrows, Home and End, give the focus back to their button on Escape and let Tab leave; Escape on
// the open account suggestions closes the list and not the dialog around it. At 375px the migrated controls are 44px
// targets, from 768px 40px ones. Like every *-browser.mjs it is NOT part of `npm test`; it starts its own Vite
// (browserHarness.mjs) and mocks the API here:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- menus
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const node = (id, name, nodeType, x) => ({
  id, identity: 'i-' + id, name, state: 'RUNNING', type: { nodeType, vertical: 'EXTRACTION', role: 'INTERMEDIATE' },
  graphData: { graphPosition: { x, y: 120 }, geographicalPosition: null },
});
const nodes = [node('a', 'Pozo Norte', 'WELL', 100), node('b', 'Red Sur', 'GATHERING_NETWORK', 400)];
const account = (id, firstName) => ({ id, firstName, lastName: 'Pérez', mail: `${id}@enerscope.test`, active: true, platformRole: 'USER' });
const answers = {
  '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
  '/projects': [{ id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
  '/organizations': [{ id: 'o1', name: 'Org', active: true, memberCount: 0, projectCount: 1, createdAt: when, lastModified: when }],
  '/organizations/o1/members': [],
  '/users': [account('u2', 'Ana'), account('u3', 'Bruno'), account('u4', 'Carla')],
  '/projects/p1/access': projectAccess('p1', ['v1']),
  '/projects/p1/versions': [{ id: 'v1', name: 'Base', parentVersionId: null, lastModified: when, createdAt: when, nodes: [] }],
  '/projects/p1/versions/v1/scenarios': [scenarioSummary('s1', 'v1', 'Escenario base', { defaultScenario: true }), scenarioSummary('s2', 'v1', 'Otro escenario')],
  '/version/v1/diagram': { versionId: 'v1', nodes, connections: [] },
  '/version/v1/node/a': { ...nodes[0], lifespanInMonths: 12, maintenanceIntervalInDays: 30, wastePercentage: 0, maintenanceDuration: 0, attributes: {} },
};

/** What has the focus: its accessible name or text, and whether it is the page itself. */
const focused = (page) => page.evaluate(() => {
  const el = document.activeElement;
  return !el || el === document.body ? '(body)' : (el.getAttribute('aria-label') || el.textContent || el.tagName).trim();
});
const height = async (locator) => Math.round((await locator.boundingBox()).height);
async function atLeast(locator, target, label) {
  await locator.waitFor();
  const h = await height(locator);
  assert.ok(h >= target, `${label}: ${h}px < ${target}px`);
}

/** Escape gives the focus back to `trigger`; Tab closes the menu and the focus goes on from there, never to the page. */
async function leaves(page, trigger, openMenu, menu, label) {
  const name = (await trigger.getAttribute('aria-label')) || (await trigger.innerText()).trim();
  await openMenu();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'detached' });
  assert.equal(await focused(page), name, `${label}: Escape gives the focus back`);
  await openMenu();
  await page.keyboard.press('Tab');
  await menu.waitFor({ state: 'detached' });
  const after = await focused(page);
  assert.notEqual(after, '(body)', `${label}: Tab loses the focus`);
  assert.notEqual(after, name, `${label}: Tab stays on the button`);
}

try {
  for (const width of [375, 1280]) {
    const target = width < 768 ? 44 : 40;
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't');
      localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
    }, user);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      return route.fulfill({ json: { success: true, data: path in answers ? answers[path] : [], message: 'OK' } });
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const walk = async (steps, label) => {
      for (const [key, expected] of steps) {
        await page.keyboard.press(key);
        assert.match(await focused(page), expected, `${label}: ${key}`);
      }
    };

    // The user menu, with its theme segment, and the section navigation of Perfil.
    await page.goto(`${APP}/profile`);
    const userButton = page.getByRole('button', { name: /Menú de usuario$/ });
    await userButton.waitFor();
    await page.waitForLoadState('networkidle');
    await atLeast(page.getByRole('navigation', { name: 'Secciones del perfil' }).getByRole('link').first(), target, `${width}px section nav`);
    const userMenu = page.getByRole('menu', { name: 'Menú de usuario' });
    const openUser = async () => { await userButton.focus(); await page.keyboard.press('Enter'); await userMenu.waitFor(); };
    await openUser();
    assert.match(await focused(page), /^Mi perfil$/);
    await walk([['End', /^Cerrar sesión$/], ['Home', /^Mi perfil$/], ['ArrowUp', /^Cerrar sesión$/], ['ArrowDown', /^Mi perfil$/],
      ['ArrowDown', /^(Claro|Oscuro|Sistema)$/], ['ArrowDown', /^Cerrar sesión$/]], `${width}px user menu`);
    for (const item of await userMenu.getByRole('menuitem').all()) await atLeast(item, target, `${width}px user menu item`);
    for (const item of await userMenu.getByRole('menuitemradio').all()) await atLeast(item, width < 768 ? 44 : 38, `${width}px theme segment`);
    assert.ok(await userMenu.evaluate((el) => [...el.querySelectorAll('[role=menuitemradio]')].every((i) => i.scrollWidth <= i.clientWidth)), `${width}px: a theme segment is cut`);
    await leaves(page, userButton, async () => {
      if (await userMenu.count()) await page.keyboard.press('Escape');
      await openUser();
    }, userMenu, `${width}px user menu`);

    // «⋯» of a scenario.
    await page.goto(`${APP}/projects/p1/scenario-configurations`);
    const more = page.getByRole('button', { name: /^Más acciones de / }).first();
    await more.waitFor();
    await page.waitForLoadState('networkidle');
    const rowMenu = page.getByRole('menu');
    const openMore = async () => { await more.focus(); await page.keyboard.press('Enter'); await rowMenu.waitFor(); };
    await openMore();
    await walk([['End', /^Eliminar$/], ['Home', /^Duplicar$/], ['ArrowUp', /^Eliminar$/], ['ArrowDown', /^Duplicar$/],
      ['ArrowDown', /^Renombrar$/]], `${width}px «⋯»`);
    for (const item of await rowMenu.getByRole('menuitem').all()) await atLeast(item, target, `${width}px «⋯» item`);
    await page.keyboard.press('Escape');
    await leaves(page, more, openMore, rowMenu, `${width}px «⋯»`);

    // «Agregar nodo», the view segments and the «Cancelar (Esc)» chip of the connect notice.
    await page.goto(`${APP}/editor`);
    await page.locator('.react-flow__node').first().waitFor();
    await page.waitForLoadState('networkidle');
    const add = button('Agregar nodo');
    const addMenu = page.getByRole('menu', { name: 'Tipo de nodo' });
    const openAdd = async () => { await add.focus(); await page.keyboard.press('Enter'); await addMenu.waitFor(); };
    await openAdd();
    assert.equal(await focused(page), 'Pozo');
    await walk([['End', /^Consumo industrial$/], ['Home', /^Pozo$/], ['ArrowUp', /^Consumo industrial$/], ['ArrowDown', /^Pozo$/]], `${width}px «Agregar nodo»`);
    await atLeast(addMenu.getByRole('menuitem').first(), target, `${width}px «Agregar nodo» item`);
    await page.keyboard.press('Escape');
    await leaves(page, add, openAdd, addMenu, `${width}px «Agregar nodo»`);
    await atLeast(button('Mapa'), width < 768 ? 44 : 38, `${width}px view segment`);
    assert.equal(await height(page.getByRole('group', { name: 'Vista' })), width < 768 ? 46 : 40, `${width}px segmented control`);
    await page.locator('.react-flow__node', { hasText: 'Pozo Norte' }).click();
    await button('Conectar con otro nodo…').click();
    const chip = button('Cancelar (Esc)');
    await chip.waitFor();
    // 24px drawn; the area above and below it also clicks it.
    assert.equal(await height(chip), 24, `${width}px chip`);
    assert.ok(await chip.evaluate((el, reach) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const middle = r.top + r.height / 2;
      return [middle - reach, middle + reach].every((y) => el.contains(document.elementFromPoint(x, y)));
    }, target / 2 - 1), `${width}px: the chip's area is not ${target}px tall`);

    // Versiones › Importar CSV: the standalone text link and the disclosure.
    await page.goto(`${APP}/projects/p1/versions`);
    await page.getByRole('button', { name: 'Importar CSV a Base' }).click();
    const dialog = page.getByRole('dialog');
    await atLeast(dialog.getByRole('button', { name: /^Descargar plantilla/ }), target, `${width}px link button`);
    await atLeast(dialog.locator('summary').first(), target, `${width}px summary`);
    assert.equal(await dialog.locator('summary').first().evaluate((el) => getComputedStyle(el).display), 'list-item', `${width}px: the summary lost its marker`);

    // Organizaciones › Agregar integrante: the suggestions, inside a dialog.
    await page.goto(`${APP}/admin/organizations`);
    await page.getByRole('button', { name: 'Ver integrantes de Org' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Agregar integrante' }).click();
    const field = page.getByRole('combobox', { name: 'Buscar una cuenta' });
    await field.focus();
    const list = page.getByRole('listbox');
    await list.getByRole('option').first().waitFor();
    const active = () => page.evaluate(() => document.getElementById(document.activeElement.getAttribute('aria-activedescendant'))?.textContent);
    assert.match(await active(), /^Ana/);
    await page.keyboard.press('ArrowDown');
    assert.match(await active(), /^Bruno/, `${width}px suggestions: ArrowDown`);
    await page.keyboard.press('ArrowUp');
    assert.match(await active(), /^Ana/, `${width}px suggestions: ArrowUp`);
    await atLeast(list.getByRole('option').first(), target, `${width}px suggestion`);
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'detached' });
    assert.equal(await page.getByRole('dialog').count(), 1, `${width}px: Escape on the open suggestions closed the dialog`);
    assert.equal(await field.evaluate((el) => el === document.activeElement), true, `${width}px: the focus stays in the field`);
    // With the list closed, Escape is the dialog's again: it leaves the «Agregar» step, and then closes.
    await page.keyboard.press('Escape');
    await field.waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });

    // Inicio: the action links.
    await page.goto(`${APP}/app`);
    await atLeast(page.getByRole('link', { name: 'Ver todos', exact: true }).first(), target, `${width}px action link`);

    assert.deepEqual(errors, [], `${width}px`);
    console.log(`  ${width}px: menús por teclado y objetivos de ${target}px`);
    await context.close();
  }
  console.log('PASS: «⋯», the user menu and «Agregar nodo» by keyboard; Escape on the suggestions keeps the dialog; 44px targets at 375px and 40px at 1280px.');
} finally {
  await browser.close();
}
