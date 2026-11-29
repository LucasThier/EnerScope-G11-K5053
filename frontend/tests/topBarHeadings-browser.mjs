// Top bar and page headings, with an organization and a project whose names are very long and have no spaces. At 320px
// and 640px (what a 1280px window is at 200% zoom): the bar does not overflow and keeps the menu button and the user
// menu whole, in every state of the project switcher; every screen has exactly one h1 inside the screen; and a nested
// screen has its «volver» as the page's first line. At 768px and 1280px the bar links to the levels above a nested
// screen instead, and the «volver» is gone; 767px is still the narrow side. Like every *-browser.mjs it is NOT part of `npm test`; it starts its own Vite
// (browserHarness.mjs) and mocks the API here:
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

/** The bar's own width, the document's, and the boxes of what must stay on screen. */
const measureBar = (page) => page.evaluate(() => {
  const header = document.querySelector('header');
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) }; };
  const right = header.lastElementChild;
  return {
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    header: { scroll: header.scrollWidth, client: header.clientWidth, height: Math.round(header.getBoundingClientRect().height) },
    menu: box(header.querySelector('button[aria-label$="menú"]')),
    switcher: box(right.firstElementChild),
    user: box(header.querySelector('button[aria-label$="Menú de usuario"]')),
  };
});

async function checkBar(page, width, at) {
  const bar = await measureBar(page);
  assert.equal(bar.viewport, width, at);
  assert.ok(bar.document <= width, `${at}: the document is ${bar.document}px wide`);
  assert.ok(bar.header.scroll <= bar.header.client, `${at}: the bar overflows (${bar.header.scroll} > ${bar.header.client})`);
  assert.equal(bar.header.height, 56, `${at}: bar height`);
  for (const part of ['menu', 'switcher', 'user']) {
    assert.ok(bar[part] && bar[part].left >= 0 && bar[part].right <= width, `${at}: «${part}» is off screen ${JSON.stringify(bar[part])}`);
  }
  assert.deepEqual([bar.menu.width, bar.menu.height, bar.user.height], [44, 44, 44], `${at}: menu button and user menu keep their size`);
  assert.ok(bar.user.width >= 44, `${at}: the avatar is not squeezed (${bar.user.width}px)`);
  assert.ok(bar.switcher.right <= bar.user.left, `${at}: the switcher does not cover the user menu`);
  console.log(`  ${at}: barra ${bar.header.scroll}/${bar.header.client}px, documento ${bar.document}px; menú ${bar.menu.left}–${bar.menu.right}, selector ${bar.switcher.left}–${bar.switcher.right} (${bar.switcher.width}px), usuario ${bar.user.left}–${bar.user.right} (${bar.user.width}px)`);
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

const PROJECTS_UP = [['Proyectos', '/projects']];
const CONFIGURATION_UP = [['Escenarios', `${base1}/scenario-configurations`]];
const SIMULATION_UP = [['Simulaciones', `${base1}/simulations`]];
const EVALUATION_UP = [...SIMULATION_UP, ['Escenarios de la versión', `${base1}/versions/v1/simulations`]];
const COMPARISON_UP = [['Comparaciones', `${base1}/comparisons`]];
const ORGANIZATION_UP = [['Mis organizaciones', '/organizations']];

// The «volver» of the narrow screens: its text and the level it goes to (the last one of the bar).
const backTo = (label, levels) => [label, levels.at(-1)[1]];
const BACK_CONFIGURATION = backTo('← Escenarios', CONFIGURATION_UP);
const BACK_EVALUATION = backTo('← Escenarios de la versión', EVALUATION_UP);
const BACK_COMPARISON = backTo('← Comparar otros escenarios', COMPARISON_UP);
const BACK_PROJECTS = backTo('← Proyectos', PROJECTS_UP);

/** Nested screens. `back: null` is a state whose way back is the link under its message, at every width. */
const NESTED = [
  { name: 'configuración, carga', path: configurationPath, overrides: { '/projects/p1/scenarios/s1/configuration': never }, title: 'Configuración de escenario', status: 'Cargando configuración…', levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'configuración, error', path: configurationPath, overrides: { '/projects/p1/scenarios/s1/configuration': broken }, title: 'Configuración de escenario', levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'configuración, cargada', path: configurationPath, title: `Configuración de escenario: ${NAME}`, levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'escenarios de la versión', path: `${base1}/versions/v1/scenarios`, title: `Escenarios de la versión: ${NAME}`, levels: CONFIGURATION_UP, back: BACK_CONFIGURATION },
  { name: 'simulación de la versión', path: `${base1}/versions/v1/simulations`, title: `Simulación de escenarios: ${NAME}`, levels: SIMULATION_UP, back: backTo('← Simulaciones', SIMULATION_UP) },
  { name: 'historial', path: `${scenarioPath}/history`, title: `Evaluación del escenario: ${NAME}`, levels: EVALUATION_UP, back: BACK_EVALUATION },
  { name: 'resultados', path: `${scenarioPath}/results`, title: `Evaluación del escenario: ${NAME}`, levels: EVALUATION_UP, back: BACK_EVALUATION },
  { name: 'comparación, carga', path: `${base1}/comparisons/c1`, overrides: { '/projects/p1/comparisons/c1': never }, title: 'Resultado de la comparación', status: 'Cargando la comparación…', levels: COMPARISON_UP, back: BACK_COMPARISON },
  { name: 'comparación, error', path: `${base1}/comparisons/c1`, overrides: { '/projects/p1/comparisons/c1': broken }, title: 'Resultado de la comparación', levels: COMPARISON_UP, back: null },
  { name: 'comparación, cargada', path: `${base1}/comparisons/c1`, title: NAME, levels: COMPARISON_UP, back: BACK_COMPARISON },
  { name: 'versionado, carga', path: `${base1}/versions`, overrides: { '/projects/p1/versions': never }, title: 'Versionado', levels: PROJECTS_UP, back: BACK_PROJECTS },
  { name: 'versionado, error', path: `${base1}/versions`, overrides: { '/projects/p1/versions': broken }, title: 'Versionado', levels: PROJECTS_UP, back: BACK_PROJECTS },
  { name: 'versionado, cargado', path: `${base1}/versions`, title: 'Versionado', levels: PROJECTS_UP, back: BACK_PROJECTS },
  // The title is the screen's; the project's name, known from the switcher's list, is under it from the start.
  { name: 'equipo, carga', path: `${base1}/team`, overrides: { '/projects/p1/members': never }, title: TEAM, subtitle: NAME, levels: PROJECTS_UP, back: BACK_PROJECTS },
  { name: 'equipo, error', path: `${base1}/team`, overrides: { '/projects/p1/members': broken }, title: TEAM, subtitle: NAME, levels: PROJECTS_UP, back: BACK_PROJECTS },
  { name: 'equipo, cargado', path: `${base1}/team`, title: TEAM, subtitle: NAME, levels: PROJECTS_UP, back: BACK_PROJECTS },
  { name: 'equipo de la organización', path: '/organizations/o1', overrides: ORGANIZATION, title: ORG, levels: ORGANIZATION_UP, back: backTo('← Mis organizaciones', ORGANIZATION_UP) },
];

/** First-level screens: nothing in the middle of the bar. */
const FIRST_LEVEL = [
  ['/app', null], ['/projects', 'Proyectos'], ['/versions', 'Versionado'], ['/profile', 'Mi perfil'],
  ['/organizations', 'Mis organizaciones'], [`${base1}/scenario-configurations`, 'Configuración de escenarios'],
  [`${base1}/simulations`, null], [`${base1}/comparisons`, 'Comparar escenarios'],
];

const levelsNav = (page) => page.locator('header nav[aria-label="Ubicación"]');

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
  assert.equal(await levelsNav(page).isVisible(), false, `${at}: levels in the bar`);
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

/** From 768px: the bar links to the levels, whole and clear of the switcher, and the page has no «volver». */
async function checkWide(page, width, screen, at) {
  const nav = levelsNav(page);
  await nav.waitFor();
  const links = await nav.getByRole('link').evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute('href')]));
  assert.deepEqual(links, screen.levels, `${at}: levels`);
  // Only the levels and their separators: not the page, not the project.
  assert.equal(await nav.innerText().then((text) => text.replace(/\s+/g, '')), screen.levels.map(([label]) => `${label}/`.replace(/\s+/g, '')).join(''), `${at}: text of the levels`);
  assert.equal(await page.getByRole('banner').locator('[aria-current], h1').count(), 0, `${at}: no current page in the bar`);
  if (screen.back) assert.equal(await page.locator('main').getByRole('link', { name: screen.back[0], exact: true }).count(), 0, `${at}: the «volver» is hidden`);
  const bar = await page.evaluate(() => {
    const header = document.querySelector('header');
    const nav = header.querySelector('nav');
    const right = header.lastElementChild.getBoundingClientRect();
    const last = nav.querySelector('ol').getBoundingClientRect();
    const user = header.querySelector('button[aria-label$="Menú de usuario"]').getBoundingClientRect();
    return {
      overflow: header.scrollWidth - header.clientWidth, document: document.documentElement.scrollWidth,
      height: Math.round(header.getBoundingClientRect().height), levelsEnd: last.right, rightStart: right.left, userEnd: user.right,
      cut: [...nav.querySelectorAll('a')].some((a) => a.scrollWidth > a.clientWidth + 1 || a.getBoundingClientRect().height > 24),
    };
  });
  assert.ok(bar.overflow <= 0 && bar.document <= width, `${at}: the bar overflows ${JSON.stringify(bar)}`);
  assert.equal(bar.height, width < 1024 ? 56 : 64, `${at}: bar height`);
  assert.ok(bar.levelsEnd <= bar.rightStart && bar.userEnd <= width, `${at}: levels and right block collide ${JSON.stringify(bar)}`);
  assert.ok(!bar.cut, `${at}: a level is cut or wraps`);
  await checkFocusRing(page, nav.getByRole('link').first(), at);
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
  if (screen.subtitle) assert.equal(await page.locator('h1 + p').innerText(), screen.subtitle, `${at}: subtitle`);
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
      else if (wait) await header.getByTitle(wait).waitFor();
      else await header.getByTitle(`${ORG} / ${NAME}`, { exact: true }).waitFor();
      await checkBar(page, width, at);
      await shot(page, `barra-${width}-${state.replaceAll(' ', '-')}`);
      if (state === 'un solo proyecto') {
        // The organization is not drawn under 640px, but it is still part of what a screen reader reads.
        assert.match(await header.ariaSnapshot(), new RegExp(`${ORG} / ${NAME}`), `${at}: whole name in the accessibility tree`);
      }
      if (state === 'selector con menú') {
        const trigger = header.getByRole('button', { name: wait, exact: true });
        assert.equal(await trigger.getAttribute('title'), `${ORG} / ${NAME}`, `${at}: whole name as tooltip`);
        assert.ok(await trigger.locator('.truncate').evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis'), `${at}: ellipsis`);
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
      assert.equal(await levelsNav(page).count(), 0, `${at}: nothing links up from a first-level screen`);
      assert.equal(await page.getByRole('banner').locator('h1').count(), 0, `${at}: no screen has its title in the bar`);
      assert.ok(await page.evaluate(() => { const header = document.querySelector('header'); return header.scrollWidth <= header.clientWidth; }), `${at}: the bar overflows`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }
  console.log('PASS: the top bar does not overflow (320 and 640px, with the menu and user buttons whole); one h1 per screen; levels in the bar from 768px, «volver» as the first line under it, both with their targets and focus ring; nothing in the middle of the bar on first-level screens.');
} finally {
  await browser.close();
}
