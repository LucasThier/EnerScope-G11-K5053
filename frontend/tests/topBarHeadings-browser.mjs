// Top bar and page headings. The bar's trail is the project switcher and the levels above a nested screen; no name is ever
// cut. With very long names without spaces, at 320px and 640px (what a 1280px window is at 200% zoom): the bar does not
// overflow sideways, keeps its height and the menu and user buttons whole, in every state of the project switcher; every
// screen has exactly one h1 inside the screen; and a nested screen has its «volver» as the page's first line. At 768px
// and 1280px the bar links to the levels above, and the «volver» is gone; 767px is still the narrow side. From 320px to
// 1920px, with everyday names and with long ones: the organization gives way first, then the trail takes a second line.
// The switcher is a pill (resting, hover, open, with no project), and, beside the user menu, the magnifier and the bell (decoration, out of the tab order) and the
// question mark (a link to the user guide, 44px, a stop of the tab order) are drawn from 768px.
// Like every *-browser.mjs it is NOT part of `npm test`; it starts its own Vite (browserHarness.mjs) and mocks the API
// here:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- topBarHeadings
// SHOT_DIR=/some/dir also saves screenshots.
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';

const { browser, APP: base } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const ORG = 'OrganizacionConUnNombreLarguisimoSinEspacios'.repeat(2);
const NAME = 'ProyectoConUnNombreLarguisimoSinEspaciosParaDesbordar'.repeat(2);
const project = (id, name) => ({ id, name, organizationId: 'o1', organizationName: ORG, memberCount: 1, lastModified: when, myRole: 'ADMIN' });
const TWO = [project('p1', NAME), project('p2', 'Otro proyecto')];
const ONE = [TWO[0]];
const summary = scenarioSummary('s1', 'v1', NAME);
const configuration = { token: '1', sourceToken: '1', configuration: null, nodes: [], draft: null, legacyDraft: null, errors: [] };
const comparison = { id: 'c1', name: NAME, description: null, relevanceThreshold: 0.1, rateThreshold: 0.01, createdAt: when, items: [],
  result: { relevanceThreshold: 0.1, rateThreshold: 0.01, scenarios: [], metrics: [], nodes: [], annual: [], warnings: [], findings: [] } };

const never = Symbol('never answers');
const broken = Symbol('answers 500');

/** The organization and project of an everyday trail: whole, on one line, where there is room. */
const DEMO_ORG = 'DemoA - Consorcio GNL Neuquina';
const DEMO_NAME = 'Demo - Ampliación máxima';
const named = (organizationName, name) => [{ ...project('p1', name), organizationName }, { ...project('p2', 'Otro proyecto'), organizationName }];

/** `overrides` maps an API path to its data, to `never` (the screen stays loading) or to `broken`. */
async function open(width, { projects = TWO, overrides = {}, colorScheme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 720 }, reducedMotion: 'reduce', colorScheme });
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
  }, user);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const answers = {
      '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
      '/projects': projects,
      '/organizations': [{ id: 'o1', name: ORG }],
      '/projects/p1/access': projectAccess('p1', ['v1']),
      '/projects/p1/versions': [{ id: 'v1', name: NAME, parentVersionId: null, lastModified: when, createdAt: when, nodes: [] }],
      '/projects/p1/versions/v1/scenarios': [summary],
      '/projects/p1/scenarios/s1': summary,
      '/projects/p1/scenarios/s1/configuration': configuration,
      '/projects/p1/scenarios/s1/evaluations': [],
      '/projects/p1/scenarios/s1/evaluation-jobs': [],
      '/projects/p1/comparisons/c1': comparison,
      ...overrides,
    };
    const data = path in answers ? answers[path] : [];
    if (data === never) return undefined;
    if (data === broken) return route.fulfill({ status: 500, json: { success: false } });
    return route.fulfill({ json: { success: true, data, message: 'OK' } });
  });
  return { context, page, errors };
}

const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png` }) : null);

const barHeight = (width) => (width < 1024 ? 56 : 64);
const trailNav = (page) => page.getByRole('banner').getByRole('navigation', { name: 'Ruta de navegación', exact: true });

/** The bar's own width, the document's, and the boxes of what must stay on screen. */
const measureBar = (page) => page.evaluate(() => {
  const header = document.querySelector('header');
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
  const nav = header.querySelector('nav');
  const list = nav.querySelector('ol');
  // Everything that writes a name in the trail: the switcher's (or its plain label) and each level.
  const names = [...list.querySelectorAll(':scope > li')].flatMap((li) => [...li.querySelectorAll('span, a')])
    .filter((el) => !el.closest('[role="menu"]') && el.getClientRects().length && getComputedStyle(el).position !== 'absolute');
  return {
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    header: { scroll: header.scrollWidth, client: header.clientWidth, height: Math.round(header.getBoundingClientRect().height) },
    menu: box(header.querySelector('button[aria-label$="menú"]')),
    trail: box(nav),
    switcher: box(list.firstElementChild.firstElementChild),
    user: box(header.querySelector('button[aria-label$="Menú de usuario"]')),
    fit: nav.dataset.fit,
    // The two decorative icons and the guide link (none where they are not drawn), the folder of the switcher and how its pill sits in the bar.
    icons: [...header.querySelectorAll('[data-topbar-decorations] > svg, [data-topbar-guide]')].filter((el) => el.getClientRects().length).map(box),
    folder: [...list.querySelectorAll(':scope > li:first-child svg.max-\\[400px\\]\\:group-data-\\[fit\\=wrap\\]\\/trail\\:hidden')].some((el) => el.getClientRects().length > 0),
    offCentre: (() => {
      const middle = (el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
      const pill = list.firstElementChild.firstElementChild;
      return [pill, header.querySelector('button[aria-label$="Menú de usuario"]'), ...[...header.querySelectorAll('[data-topbar-decorations] > svg, [data-topbar-guide]')].filter((el) => el.getClientRects().length)]
        .map((el) => Math.abs(middle(el) - middle(nav)));
    })(),
    list: { scrollWidth: list.scrollWidth, clientWidth: list.clientWidth, scrollHeight: list.scrollHeight, clientHeight: list.clientHeight },
    // An inline box reports 0 for both widths, so its own box is also held against the nav's.
    cut: names.filter((el) => el.scrollWidth > el.clientWidth + (el.clientWidth ? 1 : Infinity) || el.getBoundingClientRect().right > nav.getBoundingClientRect().right + 0.5)
      .map((el) => el.textContent),
    ellipsis: [...header.querySelectorAll('nav ol > li *')].filter((el) => !el.closest('[role="menu"]') && getComputedStyle(el).textOverflow === 'ellipsis').length,
    titled: header.querySelectorAll('nav [title]').length,
  };
});

async function checkBar(page, width, at) {
  const bar = await measureBar(page);
  assert.equal(bar.viewport, width, at);
  assert.ok(bar.document <= width, `${at}: the document is ${bar.document}px wide`);
  assert.ok(bar.header.scroll <= bar.header.client, `${at}: the bar overflows (${bar.header.scroll} > ${bar.header.client})`);
  assert.equal(bar.header.height, barHeight(width), `${at}: bar height`);
  for (const part of [...(width < 1280 ? ['menu'] : []), 'trail', 'switcher', 'user']) {
    assert.ok(bar[part] && bar[part].left >= 0 && bar[part].right <= width, `${at}: «${part}» is off screen ${JSON.stringify(bar[part])}`);
  }
  if (width < 1280) assert.deepEqual([bar.menu.width, bar.menu.height], [44, 44], `${at}: the menu button keeps its size`);
  assert.equal(bar.user.height, 44, `${at}: user menu height`);
  assert.ok(bar.user.width >= 44, `${at}: the avatar is not squeezed (${bar.user.width}px)`);
  assert.ok(bar.switcher.right <= bar.user.left && bar.trail.right <= bar.user.left, `${at}: the trail covers the user menu`);
  assert.equal(bar.icons.length, width >= 768 ? 3 : 0, `${at}: decorative icons`);
  if (bar.icons.length) {
    const row = [bar.trail, ...bar.icons, bar.user];
    assert.ok(row.every((part, i) => i === 0 || row[i - 1].right <= part.left), `${at}: trail, icons and user menu overlap ${JSON.stringify(row)}`);
    assert.ok(bar.switcher.right <= bar.icons[0].left, `${at}: the pill covers the icons`);
  }
  assert.deepEqual([bar.cut, bar.ellipsis, bar.titled], [[], 0, 0], `${at}: a name of the trail is cut ${JSON.stringify(bar)}`);
  assert.ok(bar.list.scrollWidth <= bar.list.clientWidth, `${at}: the trail scrolls sideways ${JSON.stringify(bar.list)}`);
  console.log(`  ${at}: barra ${bar.header.scroll}/${bar.header.client}px, documento ${bar.document}px, ajuste ${bar.fit}; selector ${bar.switcher.left}–${bar.switcher.right} (${bar.switcher.width}×${bar.switcher.height}px, carpeta ${bar.folder ? 'sí' : 'no'}), usuario ${bar.user.left}–${bar.user.right} (${bar.user.width}px)`);
  return bar;
}

/** Exactly one h1 with that text, whole inside the screen, and nothing making the page scroll sideways. */
async function checkHeading(page, width, title, at) {
  await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
  assert.equal(await page.locator('h1').count(), 1, `${at}: one h1`);
  const info = await page.locator('h1').evaluate((h1) => {
    const main = document.querySelector('main');
    const r = h1.getBoundingClientRect();
    return { left: r.left, right: r.right, scroll: h1.scrollWidth, client: h1.clientWidth, main: main.scrollWidth - main.clientWidth };
  });
  assert.ok(info.left >= 0 && info.right <= width && info.scroll <= info.client, `${at}: the h1 overflows ${JSON.stringify(info)}`);
  assert.equal(info.main, 0, `${at}: the page scrolls sideways by ${info.main}px`);
}

const base1 = '/projects/p1';
const scenarioPath = `${base1}/versions/v1/scenarios/s1`;
const configurationPath = `${scenarioPath}/configuration`;
const TEAM = 'Equipo del proyecto';
const ORGANIZATION = { '/organizations/owned': [{ id: 'o1', name: ORG }], '/organizations/o1/members': [] };

const CONFIGURATION_UP = [['Escenarios', `${base1}/scenario-configurations`]];
const SIMULATION_UP = [['Simulaciones', `${base1}/simulations`]];
// The version's name comes from the project's access, which the screen asks for (`projectAccess` names it as its id).
const EVALUATION_UP = [...SIMULATION_UP, ['Escenarios de la versión: v1', `${base1}/versions/v1/simulations`]];
const COMPARISON_UP = [['Comparaciones', `${base1}/comparisons`]];
const ORGANIZATION_UP = [['Mis organizaciones', '/organizations']];

// The «volver» of the narrow screens: its text and the level it goes to (the last one of the bar).
const backTo = (label, levels) => [label, levels.at(-1)[1]];
const BACK_CONFIGURATION = backTo('← Escenarios', CONFIGURATION_UP);
const BACK_EVALUATION = backTo('← Escenarios de la versión', EVALUATION_UP);
const BACK_COMPARISON = backTo('← Comparar otros escenarios', COMPARISON_UP);
// Versionado and the team have no level in the bar (the switcher is there); narrow screens keep their «volver».
const BACK_PROJECTS = ['← Proyectos', '/projects'];

/** Nested screens. `back: null` is a state whose way back is the link under its message, at every width. */
const NESTED = [
  { name: 'configuración, carga', path: configurationPath, overrides: { '/projects/p1/scenarios/s1/configuration': never }, title: 'Configuración de escenario', status: 'Cargando configuración…', levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'configuración, error', path: configurationPath, overrides: { '/projects/p1/scenarios/s1/configuration': broken }, title: 'Configuración de escenario', levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'configuración, cargada', path: configurationPath, title: 'Configuración de escenario', levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'escenarios de la versión', path: `${base1}/versions/v1/scenarios`, title: `Escenarios de la versión: ${NAME}`, levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'simulación de la versión', path: `${base1}/versions/v1/simulations`, title: `Simulación de escenarios: ${NAME}`, levels: SIMULATION_UP, back: backTo('← Simulaciones', SIMULATION_UP) },
  { name: 'historial', path: `${scenarioPath}/history`, title: NAME, subtitle: `Versión: ${NAME}`, levels: EVALUATION_UP, back: BACK_EVALUATION },
  { name: 'resultados', path: `${scenarioPath}/results`, title: NAME, subtitle: `Versión: ${NAME}`, levels: EVALUATION_UP, back: BACK_EVALUATION },
  { name: 'comparación, carga', path: `${base1}/comparisons/c1`, overrides: { '/projects/p1/comparisons/c1': never }, title: 'Resultado de la comparación', status: 'Cargando la comparación…', levels: COMPARISON_UP, back: BACK_COMPARISON },
  { name: 'comparación, error', path: `${base1}/comparisons/c1`, overrides: { '/projects/p1/comparisons/c1': broken }, title: 'Resultado de la comparación', levels: COMPARISON_UP, back: null },
  { name: 'comparación, cargada', path: `${base1}/comparisons/c1`, title: NAME, levels: COMPARISON_UP, back: BACK_COMPARISON },
  { name: 'versionado, carga', path: `${base1}/versions`, overrides: { '/projects/p1/versions': never }, title: 'Versionado', levels: [], back: BACK_PROJECTS },
  { name: 'versionado, error', path: `${base1}/versions`, overrides: { '/projects/p1/versions': broken }, title: 'Versionado', levels: [], back: BACK_PROJECTS },
  { name: 'versionado, cargado', path: `${base1}/versions`, title: 'Versionado', levels: [], back: BACK_PROJECTS },
  // The title is the screen's; the project's name, known from the switcher's list, is under it from the start.
  { name: 'equipo, carga', path: `${base1}/team`, overrides: { '/projects/p1/members': never }, title: TEAM, subtitle: NAME, levels: [], back: BACK_PROJECTS },
  { name: 'equipo, error', path: `${base1}/team`, overrides: { '/projects/p1/members': broken }, title: TEAM, subtitle: NAME, levels: [], back: BACK_PROJECTS },
  { name: 'equipo, cargado', path: `${base1}/team`, title: TEAM, subtitle: NAME, levels: [], back: BACK_PROJECTS },
  { name: 'equipo de la organización', path: '/organizations/o1', overrides: ORGANIZATION, title: ORG, levels: ORGANIZATION_UP, back: backTo('← Mis organizaciones', ORGANIZATION_UP) },
];

/** First-level screens: the trail is the project switcher alone. */
const FIRST_LEVEL = [
  ['/app', null], ['/projects', 'Proyectos'], ['/versions', 'Versionado'], ['/profile', 'Mi perfil'],
  ['/organizations', 'Mis organizaciones'], [`${base1}/scenario-configurations`, 'Configuración de escenarios'],
  [`${base1}/simulations`, null], [`${base1}/comparisons`, 'Comparaciones de escenarios'],
];

/** The links of the trail that are drawn: the levels (the switcher's menu is closed). */
const levelLinks = (page) => trailNav(page).locator('ol > li > a');

/** Keyboard focus shows the app's ring, not the browser's outline. */
async function checkFocusRing(page, link, at) {
  await link.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  const focus = await link.evaluate((el) => ({ active: document.activeElement === el, shadow: getComputedStyle(el).boxShadow, outline: getComputedStyle(el).outlineStyle }));
  assert.ok(focus.active && /0px 0px 0px 2px/.test(focus.shadow) && focus.outline === 'none', `${at}: focus ring ${JSON.stringify(focus)}`);
}

/** Under 768px: no levels in the bar, and the «volver» is the first line of the page. */
async function checkNarrow(page, screen, at) {
  assert.equal(await levelLinks(page).filter({ visible: true }).count(), 0, `${at}: levels in the bar`);
  if (!screen.back) {
    const way = page.locator('main').getByRole('link', { name: '← Volver a elegir escenarios', exact: true });
    assert.equal(await way.getAttribute('href'), screen.levels.at(-1)[1], `${at}: way back under the message`);
    return;
  }
  const [label, to] = screen.back;
  const back = page.locator('main').getByRole('link', { name: label, exact: true });
  await back.waitFor();
  assert.equal(await back.getAttribute('href'), to, `${at}: «volver» target`);
  const above = await back.evaluate((el) => {
    const top = el.getBoundingClientRect().top;
    const others = [...document.querySelector('main').querySelectorAll('h1, p, a, button')].filter((other) => other !== el && other.getClientRects().length);
    // From `sm` the actions sit beside it, on the same line: above means ending before it starts.
    return others.filter((other) => other.getBoundingClientRect().bottom <= top).map((other) => other.textContent);
  });
  assert.deepEqual(above, [], `${at}: something sits above the «volver»`);
  await checkFocusRing(page, back, at);
}

/** From 768px: the bar links to the levels, whole and clear of the user menu, and the page has no «volver». */
async function checkWide(page, width, screen, at) {
  const nav = trailNav(page);
  await nav.waitFor();
  // The levels arrive with the route; the version's name, with the project's access.
  if (screen.levels.length) await nav.getByRole('link', { name: screen.levels.at(-1)[0], exact: true }).waitFor();
  const links = await levelLinks(page).evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href')]));
  assert.deepEqual(links, screen.levels, `${at}: levels`);
  // Separators only between items: a chevron leads each level, nothing follows the last one, and there is no «/» after any.
  const items = await nav.locator('ol > li').evaluateAll((all) => all.map((li) => [li.firstElementChild.tagName.toLowerCase(), li.lastElementChild.tagName.toLowerCase()]));
  assert.deepEqual(items.slice(1), screen.levels.map(() => ['svg', 'a']), `${at}: separators ${JSON.stringify(items)}`);
  assert.equal(await page.getByRole('banner').locator('[aria-current], h1').count(), 0, `${at}: no current page in the bar`);
  assert.equal(await nav.getByRole('link', { name: 'Proyectos', exact: true }).count(), 0, `${at}: no «Proyectos» level`);
  if (screen.back) assert.equal(await page.locator('main').getByRole('link', { name: screen.back[0], exact: true }).count(), 0, `${at}: the «volver» is hidden`);
  const bar = await checkBar(page, width, at);
  assert.ok(bar.switcher.left >= (width >= 1280 ? 240 : 0), `${at}: the switcher is over the sidebar`);
  if (screen.levels.length) await checkFocusRing(page, levelLinks(page).first(), at);
}

/**
 * `systemColorScheme` only emulates the system's preference. The app takes its theme from localStorage, so a visit with
 * it is still drawn in light: it does NOT test the dark theme (pending, docs/considerations.md).
 */
async function visit(width, screen, check, systemColorScheme) {
  const { context, page, errors } = await open(width, { overrides: screen.overrides, colorScheme: systemColorScheme });
  const at = `${width}px, ${screen.name}`;
  await page.goto(base + screen.path);
  await checkHeading(page, width, screen.title, at);
  if (screen.status) await page.getByText(screen.status, { exact: true }).waitFor();
  if (screen.name.endsWith('error')) await page.getByRole('alert').first().waitFor();
  await checkHeading(page, width, screen.title, at);
  if (screen.subtitle) assert.equal(await page.locator(':is(h1, div:has(> h1)) + p').innerText(), screen.subtitle, `${at}: subtitle`);
  await check(page, at);
  await shot(page, `${width}${systemColorScheme ? `-sistema-${systemColorScheme}` : ''}-${screen.name.replaceAll(/[ ,]+/g, '-')}`);
  assert.deepEqual(errors, [], at);
  await context.close();
}

try {
  for (const width of [320, 640]) {
    // The switcher with a menu, then each of its plain labels.
    for (const [state, options, wait] of [
      ['selector con menú', {}, `Proyecto activo: ${NAME}, de ${ORG}`],
      ['un solo proyecto', { projects: ONE }, null],
      ['cargando proyectos', { overrides: { '/projects': never } }, 'Cargando proyectos…'],
      ['proyectos no disponibles', { overrides: { '/projects': broken } }, 'Proyectos no disponibles'],
      // Without an organization either: an empty one gives the switcher a menu, and the label only shows while they load.
      ['sin proyectos', { projects: [], overrides: { '/organizations': [] } }, 'Sin proyectos'],
    ]) {
      const { context, page, errors } = await open(width, options);
      const at = `${width}px, ${state}`;
      await page.goto(`${base}/app`);
      const header = page.getByRole('banner');
      if (state === 'selector con menú') await header.getByRole('button', { name: wait, exact: true }).waitFor();
      else if (wait) await header.getByText(wait, { exact: true }).waitFor();
      else await trailNav(page).getByText(NAME, { exact: true }).waitFor();
      await checkBar(page, width, at);
      await shot(page, `barra-${width}-${state.replaceAll(' ', '-')}`);
      if (state === 'un solo proyecto') {
        // The organization is not drawn under 640px, but it is still part of what a screen reader reads.
        assert.match(await header.ariaSnapshot(), new RegExp(`${ORG} / ${NAME}`), `${at}: whole name in the accessibility tree`);
      }
      if (state === 'selector con menú') {
        const trigger = header.getByRole('button', { name: wait, exact: true });
        assert.equal(await trigger.getAttribute('title'), null, `${at}: no tooltip standing in for the name`);
        assert.ok((await trigger.innerText()).includes(NAME), `${at}: the whole project name`);
        for (const [opener, menu] of [[trigger, 'Cambiar de proyecto'], [header.getByRole('button', { name: /Menú de usuario$/ }), 'Menú de usuario']]) {
          await opener.click();
          const box = await page.getByRole('menu', { name: menu }).boundingBox();
          assert.ok(box.x >= 0 && box.x + box.width <= width, `${at}: menu «${menu}» is off screen (${box.x}–${box.x + box.width})`);
          assert.ok(box.y >= 55, `${at}: menu «${menu}» opens under the bar (${box.y})`);
          await shot(page, `menu-${width}-${menu.replaceAll(' ', '-')}`);
          assert.equal(await page.getByRole('menu', { name: menu }).evaluate((el) => el.scrollWidth - el.clientWidth), 0, `${at}: nothing in menu «${menu}» is cut off sideways`);
          await page.keyboard.press('Escape');
        }
        await header.getByRole('button', { name: 'Abrir menú' }).click();
        await page.locator('aside').getByRole('link').first().waitFor();
        await header.getByRole('button', { name: 'Cerrar menú' }).click();
      }
      assert.deepEqual(errors, [], at);
      await context.close();
    }

    for (const screen of NESTED) {
      await visit(width, screen, async (page, at) => {
        await checkBar(page, width, at);
        await checkNarrow(page, screen, at);
      });
    }
  }

  // Comparison result: no h2 or h3 is bigger than the page's h1, and every one is ink-800 like it.
  for (const width of [320, 1280]) {
    for (const colorScheme of ['light', 'dark']) {
      const { context, page, errors } = await open(width, { colorScheme });
      // The app's theme is the stored preference, not the system's.
      await context.addInitScript((theme) => localStorage.setItem('theme', JSON.stringify(theme)), colorScheme);
      await page.goto(`${base}${base1}/comparisons/c1`);
      await page.getByRole('heading', { level: 2, name: 'Indicadores clave', exact: true }).waitFor();
      const sizes = await page.locator('main').evaluate((main) => [...main.querySelectorAll('h1, h2, h3')].map((el) => ({
        tag: el.tagName, text: el.textContent, size: parseFloat(getComputedStyle(el).fontSize), color: getComputedStyle(el).color,
      })));
      const [h1] = sizes.filter((h) => h.tag === 'H1');
      const others = sizes.filter((h) => h.tag !== 'H1');
      assert.ok(others.length >= 3, `${width}px: headings of the result`);
      assert.deepEqual(others.filter((h) => h.size > h1.size), [], `${width}px ${colorScheme}: a heading is bigger than the h1`);
      assert.equal(Math.max(...others.filter((h) => h.tag === 'H2').map((h) => h.size)), 18, `${width}px: the biggest h2`);
      assert.deepEqual(others.filter((h) => h.color !== h1.color), [], `${width}px ${colorScheme}: heading colour`);
      assert.equal(h1.color === 'rgb(35, 43, 51)', colorScheme === 'light', `${colorScheme}: the theme applied (${h1.color})`);
      await shot(page, `t3-comparacion-${width}-${colorScheme}`);
      // Historial and Resultados: links with aria-current, the active one underlined, the app's ring, in both themes.
      await page.goto(`${base}${base1}/versions/v1/scenarios/s1/history`);
      const tabs = page.getByRole('navigation', { name: 'Evaluaciones' });
      await tabs.waitFor();
      assert.equal(await tabs.getByRole('tab').count(), 0);
      assert.deepEqual(await tabs.getByRole('link').evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('aria-current'), getComputedStyle(a).borderBottomColor !== 'rgba(0, 0, 0, 0)'])),
        [['Historial', 'page', true], ['Resultados', null, false]], `${width}px ${colorScheme}: tabs`);
      await checkFocusRing(page, tabs.getByRole('link').last(), `${width}px ${colorScheme}: tabs`);
      await shot(page, `t3-pestanas-${width}-${colorScheme}`);
      assert.deepEqual(errors, []);
      await context.close();
    }
  }

  // The edge of the breakpoint, on the longest trail.
  const longest = NESTED.find((screen) => screen.name === 'resultados');
  await visit(767, longest, (page, at) => checkNarrow(page, longest, at));

  for (const width of [768, 1280]) {
    for (const screen of NESTED) await visit(width, screen, (page, at) => checkWide(page, width, screen, at));
  }
  // The system asking for a dark scheme does not break the layout. Drawn in light: see `visit`.
  await visit(1280, longest, (page, at) => checkWide(page, 1280, longest, at), 'dark');

  // The trail's geometry. Everyday names, on the longest route, from a phone to a wide screen.
  const demo = { projects: named(DEMO_ORG, DEMO_NAME), overrides: { '/organizations': [{ id: 'o1', name: DEMO_ORG }] } };
  for (const width of [320, 375, 768, 1280, 1440, 1680, 1920]) {
    for (const path of ['/app', `${scenarioPath}/results`]) {
      const { context, page, errors } = await open(width, demo);
      const at = `${width}px, nombres de la demo, ${path}`;
      await page.goto(base + path);
      await trailNav(page).getByRole('button', { name: `Proyecto activo: ${DEMO_NAME}, de ${DEMO_ORG}`, exact: true }).waitFor();
      if (path !== '/app' && width >= 768) await trailNav(page).getByRole('link', { name: EVALUATION_UP[1][0], exact: true }).waitFor();
      const bar = await checkBar(page, width, at);
      // Whole inside the bar: nothing has to be scrolled to.
      assert.ok(bar.list.scrollHeight <= bar.list.clientHeight, `${at}: the trail is taller than the bar ${JSON.stringify(bar.list)}`);
      // From a common phone the demo's names take two lines at most: the folder gives up its room before a third one.
      if (width === 375) assert.ok(bar.switcher.height <= 34 && !bar.folder, `${at}: ${bar.switcher.height}px, folder ${bar.folder}`);
      if (width >= 768) assert.ok(bar.switcher.height >= 24 && bar.folder, `${at}: the pill is not squashed (${bar.switcher.height}px)`);
      if (width === 1920) {
        assert.equal(bar.fit, 'full', `${at}: one line with the organization`);
        assert.ok(bar.switcher.height === 40, `${at}: one line ${bar.switcher.height}`);
        const organization = trailNav(page).getByText(`${DEMO_ORG} /`);
        assert.ok((await organization.boundingBox()).width > 100, `${at}: the organization is drawn`);
      }
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }

  // Long names with spaces, on one screen that is made narrower: full, then without the organization, then two lines.
  const longOrg = 'Consorcio Internacional de Gas Natural Licuado de la Cuenca Neuquina';
  const longName = 'Ampliación máxima de la planta de licuefacción con dos trenes adicionales';
  {
    const { context, page, errors } = await open(1920, { projects: named(longOrg, longName), overrides: { '/organizations': [{ id: 'o1', name: longOrg }] } });
    await page.goto(`${base}${scenarioPath}/results`);
    await trailNav(page).getByRole('link', { name: EVALUATION_UP[1][0], exact: true }).waitFor();
    const seen = [];
    for (let width = 1920; width >= 768; width -= 16) {
      await page.setViewportSize({ width, height: 720 });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const bar = await measureBar(page);
      const at = `${width}px, nombres largos`;
      assert.ok(bar.document <= width && bar.header.scroll <= bar.header.client, `${at}: overflow`);
      assert.equal(bar.header.height, barHeight(width), `${at}: bar height`);
      assert.deepEqual([bar.cut, bar.ellipsis], [[], 0], `${at}: cut`);
      assert.ok(bar.trail.right <= bar.user.left, `${at}: the trail covers the user menu`);
      assert.ok(bar.list.scrollHeight <= bar.list.clientHeight, `${at}: taller than the bar ${JSON.stringify(bar.list)}`);
      const drawn = await trailNav(page).evaluate((nav) => {
        const button = nav.querySelector('button');
        const [organization, name] = button.querySelectorAll(':scope > span > span');
        const tops = [...nav.querySelectorAll('ol > li')].filter((li) => li.getClientRects().length).map((li) => li.getBoundingClientRect().top);
        return { organization: organization.getBoundingClientRect().width, name: name.textContent, rows: new Set(tops.map(Math.round)).size, lines: name.getClientRects().length, label: button.getAttribute('aria-label'), text: button.textContent };
      });
      assert.equal(drawn.name, longName, `${at}: the project's name is there`);
      assert.ok(drawn.label.includes(longOrg) && drawn.text.includes(longOrg), `${at}: the organization stays in the accessible name`);
      assert.equal(drawn.organization > 1, bar.fit === 'full', `${at}: the organization is drawn only in full (${drawn.organization}px, ${bar.fit})`);
      seen.push([width, bar.fit]);
    }
    // 1280 is where the sidebar becomes fixed and takes 240px from the bar, so the order is held on each side of it.
    for (const side of [seen.filter(([width]) => width >= 1280), seen.filter(([width]) => width < 1280)]) {
      const order = side.map(([, fit]) => ['full', 'compact', 'wrap'].indexOf(fit));
      assert.ok(order.every((value, i) => i === 0 || value >= order[i - 1]), `the trail gives way out of order: ${JSON.stringify(side)}`);
    }
    for (const fit of ['full', 'compact', 'wrap']) assert.ok(seen.some(([, other]) => other === fit), `never «${fit}»: ${JSON.stringify(seen)}`);
    console.log(`  nombres largos: ${['full', 'compact', 'wrap'].map((fit) => `${fit} ${seen.filter(([, other]) => other === fit).map(([width]) => width).join(',')}`).join(' | ')}`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // The pill, the two decorative icons and the guide link: not controls, not in the tab order, and the pill's states.
  for (const width of [320, 375, 768, 1280, 1440, 1920]) {
    const { context, page, errors } = await open(width, demo);
    const at = `${width}px, pastilla e íconos`;
    await page.goto(`${base}/app`);
    const header = page.getByRole('banner');
    const trigger = header.getByRole('button', { name: `Proyecto activo: ${DEMO_NAME}, de ${DEMO_ORG}`, exact: true });
    await trigger.waitFor();
    const bar = await checkBar(page, width, at);
    if (width >= 400) assert.ok(bar.folder, `${at}: the folder is drawn`);
    // Centred on the bar, as the user menu is.
    assert.ok(bar.offCentre.every((distance) => distance <= 1), `${at}: not centred in the bar ${bar.offCentre}`);
    if (width >= 1280) assert.equal(bar.switcher.left, 264, `${at}: the pill starts on the pages' left edge`);
    // Under md the menu and the logo come first; the trail's only stop is the switcher either way.
    await trigger.focus();
    await page.keyboard.press('Tab');
    // Changed with the guide link: from 768px it is the stop between the switcher and the user menu; under it, the link is not drawn.
    const guide = header.locator('[data-topbar-guide]');
    if (width >= 768) {
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Guía de uso', `${at}: Tab goes from the switcher to the guide link`);
      assert.match(await guide.evaluate((el) => getComputedStyle(el).boxShadow), /0px 0px 0px 2px/, `${at}: the guide link has a focus ring`);
      await page.keyboard.press('Tab');
    }
    assert.match(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), /Menú de usuario$/, `${at}: Tab goes on to the user menu`);
    if (width >= 768) await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await trigger.evaluate((el) => el === document.activeElement), `${at}: and back`);
    assert.match(await trigger.evaluate((el) => getComputedStyle(el).boxShadow), /0px 0px 0px 2px/, `${at}: focus ring`);
    const decorations = await header.locator('[data-topbar-decorations]').evaluate((el) => ({
      hidden: el.getAttribute('aria-hidden'),
      controls: el.querySelectorAll('button, a, input, [role], [tabindex], [onclick], [title]').length,
      cursors: [...new Set([el, ...el.querySelectorAll('*')].map((node) => getComputedStyle(node).cursor))],
    }));
    assert.deepEqual(decorations, { hidden: 'true', controls: 0, cursors: ['auto'] }, `${at}: decoration only`);
    // The question mark is the one real control among the icons: a link to the guide, 44px, in the DOM at every width but
    // drawn only from 768px, where the bar has room for it (under it the trail keeps the room).
    assert.deepEqual(await guide.evaluate((el) => ({ href: el.getAttribute('href'), target: el.target, rel: el.rel.split(' ').sort(), name: el.getAttribute('aria-label') })),
      { href: '/guia/index.html', target: '_blank', rel: ['noopener', 'noreferrer'], name: 'Guía de uso' }, `${at}: the guide link`);
    assert.equal(await guide.evaluate((el) => el.getClientRects().length > 0), width >= 768, `${at}: the guide link is drawn from 768px`);
    if (width >= 768) assert.deepEqual(await guide.evaluate((el) => [el.offsetWidth, el.offsetHeight]), [44, 44], `${at}: the guide link is 44px`);
    assert.equal(await header.getByRole('button').count(), width < 1280 ? 3 : 2, `${at}: no button besides the menu, the switcher and the user`);
    await trigger.evaluate((el) => el.blur());
    await page.mouse.move(0, 700);
    const fill = () => trigger.evaluate((el) => getComputedStyle(el).backgroundColor);
    const rest = await fill();
    await trigger.hover();
    await page.waitForFunction((el) => getComputedStyle(el).backgroundColor === 'rgb(224, 231, 238)', await trigger.elementHandle());
    assert.equal(rest, 'rgb(236, 240, 245)', `${at}: resting fill`);
    await trigger.click();
    await page.mouse.move(0, 700);
    await page.waitForFunction((el) => getComputedStyle(el).backgroundColor === 'rgb(224, 231, 238)', await trigger.elementHandle());
    assert.notEqual(await trigger.locator(':scope > svg').last().evaluate((el) => getComputedStyle(el).rotate), 'none', `${at}: the chevron turns`);
    assert.deepEqual(errors, [], at);
    await context.close();
  }

  // No project picked: the same pill, inviting to pick one.
  for (const width of [320, 375, 768, 1280, 1440, 1920]) {
    const { context, page, errors } = await open(width, { projects: [] });
    const at = `${width}px, sin proyecto`;
    await page.goto(`${base}/app`);
    const trigger = page.getByRole('banner').getByRole('button', { name: 'Elegí un proyecto', exact: true });
    await trigger.waitFor();
    assert.equal(await trigger.innerText(), 'Elegí un proyecto', at);
    assert.equal(await trigger.locator('svg').count(), 2, `${at}: folder and chevron`);
    assert.equal(await trigger.evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(236, 240, 245)', at);
    const bar = await checkBar(page, width, at);
    if (width >= 400) assert.ok(bar.folder, `${at}: the folder is drawn`);
    assert.deepEqual(errors, [], at);
    await context.close();
  }

  // The extreme case, two names of ~100 characters without a space: no overflow and the bar's height, at every width.
  for (const width of [320, 375, 768, 1280, 1440, 1920]) {
    const { context, page, errors } = await open(width);
    await page.goto(`${base}${scenarioPath}/results`);
    await trailNav(page).getByRole('button', { name: `Proyecto activo: ${NAME}, de ${ORG}`, exact: true }).waitFor();
    await checkBar(page, width, `${width}px, nombres sin espacios`);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // The switcher's menu hangs under the bar, whole, also when the list under it is the one that scrolls.
  for (const width of [320, 768, 1280, 1920]) {
    for (const options of [demo, {}]) {
      const { context, page, errors } = await open(width, options);
      const at = `${width}px, menú del selector`;
      await page.goto(`${base}${scenarioPath}/results`);
      const trigger = trailNav(page).getByRole('button', { name: /^Proyecto activo:/ });
      await trigger.click();
      const menu = page.getByRole('menu', { name: 'Cambiar de proyecto' });
      const box = await menu.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= barHeight(width) - 1, `${at}: ${JSON.stringify(box)}`);
      const item = menu.getByRole('menuitemradio').first();
      assert.ok(await item.evaluate((el) => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), `${at}: the menu is clipped`);
      assert.equal(await menu.evaluate((el) => [...el.querySelectorAll('span, p')].filter((s) => getComputedStyle(s).textOverflow === 'ellipsis').length), 0, `${at}: ellipsis in the menu`);
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'detached' });
      assert.ok(await trigger.evaluate((el) => el === document.activeElement), `${at}: focus back on the switcher`);
      await page.keyboard.press('Tab');
      const next = await page.evaluate(() => document.activeElement.textContent || document.activeElement.getAttribute('aria-label'));
      assert.equal(next, width >= 768 ? 'Simulaciones' : await page.getByRole('button', { name: /Menú de usuario$/ }).evaluate((el) => el.textContent || el.getAttribute('aria-label')), `${at}: tab order`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }

  // The editor's top bar is Inicio's: no title in it, at any width. Its h1 is in the page, 24px and visible, in the
  // same place as Inicio's (the canvas under it: canvasLayout-browser.mjs).
  for (const width of [320, 640, 767, 768, 900, 1024, 1280]) {
    const measures = [];
    for (const [path, title] of [['/app', null], ['/editor', 'Cadena de valor']]) {
      const { context, page, errors } = await open(width);
      const at = `${width}px, ${path}`;
      await page.goto(base + path);
      const h1 = title ? page.getByRole('heading', { level: 1, name: title, exact: true }) : page.locator('h1');
      await h1.waitFor();
      await page.getByRole('banner').getByRole('button', { name: /^Proyecto activo:/ }).waitFor();
      measures.push(await page.evaluate(() => {
        const header = document.querySelector('header');
        const heading = document.querySelector('h1');
        const box = heading.getBoundingClientRect();
        const style = getComputedStyle(heading);
        return {
          barTitles: header.querySelectorAll('h1, h2').length, barHeight: header.getBoundingClientRect().height,
          overflow: header.scrollWidth > header.clientWidth || document.documentElement.scrollWidth > innerWidth,
          inMain: Boolean(heading.closest('main')), volver: Boolean(document.querySelector('main a[class*="md:hidden"]')),
          x: Math.round(box.x), y: Math.round(box.y), size: style.fontSize, weight: style.fontWeight,
        };
      }));
      assert.deepEqual(errors, [], at);
      await context.close();
    }
    const [home, editor] = measures;
    assert.ok(editor.barTitles === 0 && !editor.overflow && editor.inMain && !editor.volver, `${width}px: ${JSON.stringify(editor)}`);
    assert.deepEqual(
      [editor.barHeight, editor.x, editor.y, editor.size, editor.weight],
      [home.barHeight, home.x, home.y, '24px', '600'],
      `${width}px: the editor's bar and h1 as Inicio's`,
    );
    if (width === 1280) assert.deepEqual([editor.x, editor.y], [264, 96]);
  }

  // A comparison whose name is 100 characters without a space: the name wraps inside its column and «Modificar la
  // selección» keeps its size, on one line. With a short name the button measures the same.
  const unbroken = 'ComparacionConUnNombreLarguisimoSinEspacios'.repeat(3).slice(0, 100);
  for (const width of [320, 1280]) {
    const measures = [];
    for (const name of ['Base vs alternativa', unbroken]) {
      const { context, page, errors } = await open(width, { overrides: { '/projects/p1/comparisons/c1': { ...comparison, name } } });
      const at = `${width}px, comparación «${name.slice(0, 20)}»`;
      await page.goto(`${base}${base1}/comparisons/c1`);
      await checkHeading(page, width, name, at);
      const button = page.getByRole('link', { name: 'Modificar la selección', exact: true });
      const measure = await button.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const h1 = document.querySelector('h1').getBoundingClientRect();
        return {
          width: box.width, height: box.height, left: box.left, right: box.right, spill: el.scrollWidth - el.clientWidth,
          overlap: !(h1.right <= box.left || h1.bottom <= box.top || box.bottom <= h1.top),
        };
      });
      assert.ok(measure.left >= 0 && measure.right <= width, `${at}: the button is off screen ${JSON.stringify(measure)}`);
      assert.ok(measure.spill <= 0 && measure.height === 48 && !measure.overlap, `${at}: the button is squeezed ${JSON.stringify(measure)}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth) <= width, `${at}: the document scrolls sideways`);
      measures.push(measure.width);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
    assert.equal(measures[1], measures[0], `${width}px: the long name changes the button's width`);
  }

  for (const width of [320, 640, 1280]) {
    for (const [path, title] of [...FIRST_LEVEL, ['/editor', 'Cadena de valor']]) {
      // The index of Versionado sends on to the active project's versions: it only stays without one.
      const { context, page, errors } = await open(width, path === '/versions' ? { projects: [], overrides: { '/organizations': [] } } : {});
      const at = `${width}px, ${path}`;
      await page.goto(base + path);
      if (title) await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
      else await page.locator('h1').first().waitFor();
      assert.equal(await page.locator('h1').count(), 1, `${at}: one h1`);
      assert.equal(await levelLinks(page).count(), 0, `${at}: nothing links up from a first-level screen`);
      assert.equal(await page.getByRole('banner').locator('h1').count(), 0, `${at}: no screen has its title in the bar`);
      assert.ok(await page.evaluate(() => { const header = document.querySelector('header'); return header.scrollWidth <= header.clientWidth; }), `${at}: the bar overflows`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }
  console.log('PASS: the top bar does not overflow nor cut a name (320 to 1920px), keeps its height, and gives way organization first, then a second line; one h1 per screen; levels in the bar from 768px, «volver» as the first line under it, both with their targets and focus ring; the switcher alone on first-level screens.');
} finally {
  await browser.close();
}
