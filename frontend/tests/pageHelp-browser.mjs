// The long explanations of the screens sit in the «Más información» box next to the title (PageHeader's `helpText`),
// not under it; the one-line descriptions stay where they are. Like every *-browser.mjs it is NOT part of `npm test`:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- pageHelp
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const summary = scenarioSummary('s1', 'v1', 'Escenario base');
const answers = {
  '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
  '/projects': [{ id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
  '/organizations': [{ id: 'o1', name: 'Org' }],
  '/organizations/owned': [{ id: 'o1', name: 'Org' }],
  '/organizations/o1/members': [{ id: 'm1', userId: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', role: 'OWNER', memberType: 'OWNER', status: 'ACTIVE' }],
  '/projects/p1/access': projectAccess('p1', ['v1']),
  '/projects/p1/versions': [{ id: 'v1', name: 'Base', parentVersionId: null, lastModified: when, createdAt: when, nodes: [] }],
  '/projects/p1/versions/v1/scenarios': [summary],
  '/projects/p1/scenarios/s1': summary,
  '/projects/p1/scenarios/s1/configuration': { token: '1', sourceToken: '1', configuration: null, nodes: [], draft: null, legacyDraft: null, errors: [] },
};
const base = '/projects/p1';
const MIGRATED = [
  { path: `${base}/versions/v1/scenarios/s1/configuration`, h1: 'Configuración de escenario', text: 'Acá configurás la parte económica del escenario: inversión, ingresos, costos e impuestos. Los valores de operación de los nodos (capacidades, pérdidas, fechas de puesta en marcha, mantenimiento…) pertenecen a la versión, no al escenario: se editan en cada nodo.', actions: ['Guardar', 'Descartar cambios'] },
  { path: `${base}/versions`, h1: 'Versionado', text: 'Cada versión puede partir de otra y guarda sus propios cambios. Desde acá creás versiones, las mergeás en su versión padre, resolvés conflictos e importás datos por CSV.', data: 'Proyecto' },
  { path: `${base}/scenario-configurations`, h1: 'Configuración de escenarios', text: 'Cada versión tiene sus escenarios. Abrí uno para configurar su parte económica, o creá, duplicá, renombrá y eliminá escenarios desde acá.' },
  { path: '/app', h1: 'Tu espacio de trabajo', text: 'Accesos directos a la actividad reciente.' },
  { path: '/projects', h1: 'Proyectos', text: 'Los proyectos de los que formás parte, con su organización y su equipo.' },
  { path: '/organizations', h1: 'Mis organizaciones', text: 'Las organizaciones a las que pertenecés.' },
  { path: '/admin/organizations', h1: 'Gestión de organizaciones', text: 'Las organizaciones de la plataforma y quiénes las integran.' },
  { path: `${base}/team`, h1: 'Equipo del proyecto', text: 'Quiénes integran el proyecto y qué puede hacer cada persona en cada versión. Los Administradores del proyecto gestionan el equipo, asignan los roles de cada versión y administran todas las versiones.' },
  { path: '/admin/users', h1: 'Gestión de usuarios', text: 'Todas las cuentas de la plataforma, incluidas las inactivas y las que no pertenecen a ninguna organización.' },
  { path: `${base}/simulations`, h1: 'Simulación de escenarios', text: 'Simulá un escenario o abrí sus resultados. Cada versión es la base física de la red de sus escenarios.' },
  { path: `${base}/versions/v1/scenarios`, h1: 'Escenarios de la versión: Base', text: 'Un escenario es la configuración económica y de simulación que se apoya en esta versión. Los valores de operación de los nodos pertenecen a la versión.' },
  { path: `${base}/versions/v1/simulations`, h1: 'Simulación de escenarios: Base', text: 'Elegí un escenario para simularlo o ver sus resultados. Cada escenario tiene su propio historial.' },
  { path: '/organizations/o1', h1: 'Org', text: 'Quiénes integran tu organización. Podés agregar y quitar personas; el nombre y el estado de la organización los administra la plataforma.' },
];

try {
  for (const width of [1280, 768, 375, 320]) {
    const context = await browser.newContext({ viewport: { width, height: 720 }, reducedMotion: 'reduce' });
    await context.addInitScript((user) => { localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user)); }, user);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      return route.fulfill({ json: { success: true, data: path in answers ? answers[path] : [], message: 'OK' } });
    });
    const go = async (path) => {
      await page.goto(APP + path);
      await page.locator('main h1').waitFor();
      await page.waitForLoadState('networkidle');
    };

    for (const { path, h1, text, data, actions } of MIGRATED) {
      const at = `${width}px, ${path}`;
      await go(path);
      const title = page.locator('main h1');
      if (path !== '/organizations/o1') assert.equal((await title.innerText()).trim(), h1, `${at}: the h1 keeps its name`);
      assert.equal(await page.locator('main').getByText(text).count(), 0, `${at}: the paragraph is not on the page`);
      if (data) assert.ok(await page.locator('main header p').filter({ hasText: data }).first().isVisible(), `${at}: the name of the project stays under the title`);
      const button = page.getByRole('button', { name: 'Más información', exact: true });
      assert.equal(await button.count(), 1, `${at}: the «Más información» button is missing`);
      const size = await button.boundingBox();
      assert.ok(size.width >= 44 && size.height >= 44, `${at}: 44px target`);
      assert.equal(await button.getAttribute('aria-expanded'), 'false', at);
      for (const name of actions ?? []) {
        // The page's own buttons arrive through a portal into the header: still there, to the right of the «i», after it in Tab order.
        const action = page.getByRole('button', { name, exact: true });
        assert.equal(await action.count(), 1, `${at}: «${name}» is in the page`);
        const order = await action.evaluate((el, icon) => ({
          inHeader: Boolean(el.closest('header')),
          after: Boolean(document.querySelector('main h1').compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING) && Boolean(icon.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
          beside: el.getBoundingClientRect().left >= icon.getBoundingClientRect().right - 1,
          below: el.getBoundingClientRect().top >= icon.getBoundingClientRect().bottom - 1,
        }), await button.elementHandle());
        assert.ok(order.inHeader && order.after, `${at}: «${name}» is in the header, after the title and the «i»`);
        assert.ok(order.beside || order.below, `${at}: «${name}» is to the right of the «i» or under it`);
        if (width >= 768) assert.ok(order.beside, `${at}: «${name}» stays on the right`);
      }
      const box = page.getByRole('region').filter({ hasText: text });
      await button.click();
      await box.waitFor();
      assert.equal((await box.innerText()).trim(), text, `${at}: the exact whole text`);
      assert.equal(await button.getAttribute('aria-expanded'), 'true', at);
      const fit = await box.evaluate((el) => {
        const card = el.parentElement.getBoundingClientRect();
        return { left: card.left, right: card.right, width: card.width, clipped: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
          overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert.ok(fit.left >= 0 && fit.right <= width && fit.width <= 24 * 16 + 1, `${at}: inside the screen, at most 24rem`);
      assert.ok(!fit.clipped && fit.overflow <= 0, `${at}: not truncated, no sideways scroll`);
      assert.ok(!(await title.innerText()).includes('Más información') && !(await title.innerText()).includes(text.slice(0, 20)), `${at}: the h1 has no help text`);
      await page.keyboard.press('Escape');
      assert.equal(await box.count(), 0, `${at}: Escape closes`);
      assert.ok(await button.evaluate((el) => el === document.activeElement), `${at}: the focus returns to the button`);
      await page.keyboard.press('Enter');
      await box.waitFor();
      await button.click();
      assert.equal(await box.count(), 0, `${at}: a second click closes`);
      await button.click();
      await box.waitFor();
      await title.click();
      assert.equal(await box.count(), 0, `${at}: a click outside closes`);
    }

    assert.deepEqual(errors, [], `${width}px`);
    await context.close();
  }
  console.log('PASS: the long explanations are in the «Más información» box (exact text, 44px, Escape, click outside, no overflow from 1280 to 320px); the name of the project under a title stays visible.');
} finally {
  await browser.close();
}
