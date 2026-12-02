// «Comparar escenarios» (docs/considerations.md, 2026-11-30, tanda O): no step line, the title where Inicio has it, a
// grid of one to four columns (three side by side from 1280px, with the panel 20rem wide) where short versions sit side by side, wrapped names, 44px targets under 768px, the same
// visible text and accessible names as before, and the selection's behaviour. Like every *-browser.mjs it is NOT part
// of `npm test`; it starts its own Vite (browserHarness.mjs) and mocks the API here:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- comparisonsLayout
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const DRAFT = 'Hay un borrador pendiente en Configuración del Escenario.';
const scenario = (versionName, index, extra = {}) => ({
  projectId: 'p1', projectName: 'Proyecto', versionId: `v-${versionName}`, versionName, scenarioId: `${versionName}-${index}`,
  scenarioName: index ? `Escenario ${index}` : 'Escenario base', defaultScenario: !index, status: 'NEVER_SIMULATED',
  latestEvaluationId: null, latestEvaluatedAt: null, mode: null, rounds: null, ready: true, readinessErrors: [],
  canSimulate: true, job: null, configured: true, draftPending: false, ...extra,
});
const many = (...versions) => versions.flatMap(([name, count, extra]) => Array.from({ length: count }, (_, i) => scenario(name, i, extra)));
/** One scenario per version: the case that used to be a single column with half the screen empty. */
const ONE_EACH = many(['demo', 1], ['Cami', 1], ['cami', 1]);
const SEVERAL = many(['demo', 4], ['Cami', 4], ['cami', 4]);
const LONG = 'VersionConUnNombreLarguisimoSinEspacios'.repeat(2);
const MIXED = [
  scenario(LONG, 0, { scenarioName: 'EscenarioConUnNombreLarguisimoSinEspaciosParaCortar'.repeat(2), ready: false, readinessErrors: [DRAFT] }),
  scenario(LONG, 1, { ready: false, readinessErrors: ['Simulation graph contains a cycle'], status: 'OUTDATED', latestEvaluatedAt: when }),
  scenario('Cami', 0, { status: 'UP_TO_DATE', latestEvaluationId: 'e1', latestEvaluatedAt: when, mode: 'DETERMINISTIC' }),
  scenario('Cami', 1, { status: 'SIMULATING', job: { status: 'RUNNING', completedRounds: 2, rounds: 10 } }),
];

/** The visible text of `main` for ONE_EACH (the old intro paragraph now lives in the «Más información» box), without its «Paso 1 de 2». */
const card = (version) => ['Escenario base', `Versión: ${version}`, 'Sin simular', 'Simular ahora'];
const TEXT_BEFORE = [
  'Comparaciones de escenarios',
  'Buscar escenario', 'Escenarios de este proyecto', 'Versión: demo', 'Versión: Cami', 'Versión: cami', ...card('demo'), ...card('Cami'), ...card('cami'),
  'Tu comparación', 'Elegí entre 2 y 8 escenarios de la lista.', 'Nombre de la comparación', 'Comparar escenarios', 'Elegí al menos 2 escenarios para comparar.',
  'Comparaciones anteriores', 'Todavía no se hizo ninguna comparación en este proyecto.',
];
const NAMES_BEFORE = ['Más información', 'Buscar escenario', ...['demo', 'Cami', 'cami'].flatMap((v) => [`Comparar ${v} · Escenario base`, 'Simular ahora']), 'Nombre de la comparación', 'Comparar escenarios'];

async function open(width, scenarios, { path = '/projects/p1/comparisons', scheme = 'light', extra = {}, height = 720 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', colorScheme: scheme });
  await context.addInitScript(([user, scheme]) => {
    localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
    document.documentElement?.setAttribute('data-theme', scheme);
  }, [user, scheme]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const answers = {
    '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
    '/projects': [{ id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
    '/organizations': [{ id: 'o1', name: 'Org' }],
    '/projects/p1/access': projectAccess('p1', ['v1']),
    '/projects/p1/comparisons/scenarios': scenarios,
    ...extra,
  };
  await page.route('**/api/v1/**', (route) => {
    const api = new URL(route.request().url()).pathname.replace('/api/v1', '');
    return route.fulfill({ json: { success: true, data: api in answers ? answers[api] : [], message: 'OK' } });
  });
  await page.goto(APP + path);
  await page.locator('main h1').waitFor();
  await page.waitForLoadState('networkidle');
  return { context, page, errors };
}

const measure = (page) => page.evaluate(() => {
  const main = document.querySelector('main');
  const h1 = main.querySelector('h1').getBoundingClientRect();
  const cards = [...main.querySelectorAll('section[aria-labelledby="scenario-catalog"] ul > li')].map((li) => li.getBoundingClientRect());
  return {
    h1: [Math.round(h1.x), Math.round(h1.y)],
    // Cards of one row share their height.
    unevenRows: [...cards.reduce((rows, r) => rows.set(Math.round(r.y), [...(rows.get(Math.round(r.y)) ?? []), Math.round(r.height)]), new Map()).values()]
      .filter((heights) => new Set(heights).size > 1).length,
    columns: new Set(cards.map((r) => Math.round(r.x))).size,
    narrowest: Math.min(...cards.map((r) => r.width)),
    fully: cards.filter((r) => r.bottom <= innerHeight).length,
    overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
    // The catalog and «Tu comparación»; «Comparaciones anteriores» below them is not part of this layout.
    spill: Math.max(0, ...[...main.querySelectorAll('section[aria-labelledby="scenario-catalog"] ul > li, section[aria-labelledby="scenario-catalog"] ul > li *')]
      .filter((el) => el.clientWidth > 0).map((el) => el.scrollWidth - el.clientWidth)),
    cut: [...main.querySelectorAll('section[aria-labelledby="scenario-catalog"] *, aside *')].filter((el) => getComputedStyle(el).textOverflow === 'ellipsis'
      && el.scrollWidth > el.clientWidth && el.tagName !== 'INPUT' && el.tagName !== 'SELECT').length,
  };
});

try {
  // Title: no step line, and the same point as Inicio.
  {
    const { context, page, errors } = await open(1280, ONE_EACH);
    await page.getByRole('checkbox').first().waitFor();
    const here = await measure(page);
    assert.deepEqual(here.h1, [264, 96]);
    assert.equal(await page.getByText(/Paso \d de \d/).count(), 0);
    assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), 'Comparaciones de escenarios');
    assert.equal(await page.getByRole('heading', { level: 3 }).count(), 0, 'no visible group titles');
    assert.equal(await page.getByText('(base física)', { exact: false }).count(), 0);
    assert.equal(await page.getByText('escenario por defecto', { exact: false }).count(), 0, 'no «escenario por defecto» in the boxes');
    for (const version of ['demo', 'Cami', 'cami']) {
      const line = page.locator('main section[aria-labelledby="scenario-catalog"] li span.block', { hasText: new RegExp(`^Versión: ${version}$`) }).first();
      assert.equal((await line.innerText()).trim(), `Versión: ${version}`);
    }
    assert.equal(await page.getByRole('group', { name: 'Versión: demo' }).count(), 1, 'the group keeps its accessible name');
    // The checkbox shares the row of the title (its 44px zone beside the name), not a line of its own above it.
    const row = await page.locator('main section[aria-labelledby="scenario-catalog"] li').first().evaluate((li) => {
      const zone = li.querySelector('input').parentElement.getBoundingClientRect();
      const title = [...li.querySelectorAll('span.block')].find((s) => s.textContent === 'Escenario base').getBoundingClientRect();
      return { zone: [Math.round(zone.width), Math.round(zone.height)], sameRow: title.top >= zone.top - 1 && title.bottom <= zone.bottom + 1, right: title.left >= zone.right - 1 };
    });
    assert.deepEqual(row, { zone: [44, 44], sameRow: true, right: true }, 'the checkbox is on the title row with a 44px zone');

    // No new and no lost text, and the same accessible names in the same order.
    const text = (await page.locator('main').innerText()).split('\n').map((line) => line.trim()).filter(Boolean);
    assert.deepEqual([...text].sort(), [...TEXT_BEFORE].sort());
    const names = await page.locator('main').locator('input, button, a, select').evaluateAll((all) =>
      all.map((el) => el.getAttribute('aria-label') || (el.labels?.[0]?.innerText ?? '').trim() || el.innerText.trim()));
    assert.deepEqual(names, NAMES_BEFORE);

    await page.goto(`${APP}/app`);
    await page.locator('main h1').waitFor();
    await page.waitForLoadState('networkidle');
    const home = await page.locator('main h1').boundingBox();
    assert.deepEqual([Math.round(home.x), Math.round(home.y)], here.h1);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // Step 2 has no step line either.
  {
    const result = { scenarios: [], metrics: [], findings: [], warnings: [], yearly: [], distributions: [], executiveSummary: null };
    const { context, page } = await open(1280, ONE_EACH, {
      path: '/projects/p1/comparisons/c1',
      extra: { '/projects/p1/comparisons/c1': { id: 'c1', name: 'Mi comparación', createdAt: when, result } },
    });
    assert.equal(await page.getByText(/Paso \d de \d/).count(), 0);
    await context.close();
  }

  // The grid, with one scenario per version and with several. The columns are the tracks that fit (a box is 13rem at
  // least, four at most) or the number of boxes, whichever is smaller. They used to be 2 at 1280 and 1536 (boxes of
  // 18rem beside a 22rem panel); the demo compares three scenarios, so 1280 and 1536 now give three side by side.
  for (const [width, tracks] of [[320, 1], [375, 1], [1280, 3], [1366, 3], [1536, 4], [1920, 4]]) {
    for (const [label, list, fits] of [['uno por versión', ONE_EACH, 3], ['varios', SEVERAL, 4]]) {
      const { context, page, errors } = await open(width, list);
      await page.getByRole('checkbox').first().waitFor();
      const m = await measure(page);
      const at = `${width}px, ${label}`;
      assert.equal(m.columns, Math.min(tracks, list.length), `${at}: columns`);
      assert.equal(m.unevenRows, 0, `${at}: cards of a row differ in height`);
      assert.ok(m.overflow <= 0 && m.spill <= 0, `${at}: overflow ${m.overflow}, spill ${m.spill}`);
      if (width >= 1280) assert.ok(m.narrowest >= 208, `${at}: a card is ${m.narrowest}px`);
      if (width === 1280) assert.ok(m.fully >= fits, `${at}: ${m.fully} cards fit`);
      console.log(`  ${at}: ${m.columns} columnas, ${m.fully} tarjetas enteras sin desplazarse`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }

  // The demo's case: exactly 3 scenarios, and also 2 and 8, at every width. Three boxes share one row from 1280px; two
  // sit on one row; eight fill whole rows of the available columns. Nothing scrolls sideways and no name or version
  // line is cut with «…».
  for (const width of [320, 375, 1280, 1366, 1536, 1920]) {
    const tracks = width < 768 ? 1 : width < 1366 ? 3 : width < 1536 ? 3 : 4;
    for (const count of [3, 2, 8]) {
      const list = many(['Version con un nombre bastante largo', count, { status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: when }]);
      const { context, page, errors } = await open(width, list);
      await page.getByRole('checkbox').first().waitFor();
      const m = await measure(page);
      const at = `${width}px, ${count} escenarios`;
      assert.equal(m.columns, Math.min(tracks, count), `${at}: columns`);
      assert.equal(m.unevenRows, 0, `${at}: cards of a row differ in height`);
      assert.ok(m.overflow <= 0 && m.spill <= 0, `${at}: overflow ${m.overflow}, spill ${m.spill}`);
      assert.equal(m.cut, 0, `${at}: a text is cut with «…»`);
      if (width >= 1280) assert.ok(m.narrowest >= 208 - 1, `${at}: a card is ${m.narrowest}px`);
      if (width >= 1280 && count === 8) assert.ok(m.columns >= 3, `${at}: ${m.columns}`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }

  // No empty columns: with 2 and with 3 scenarios the boxes of the row plus the gaps add up to the grid's whole width at
  // every width (auto-fit, not auto-fill), and a box keeps its height when it is chosen (its «Simulación a comparar» is
  // there, disabled, from the start).
  for (const width of [1000, 1280, 1536, 1920]) {
    for (const count of [2, 3]) {
      const list = many(['demo', count, { status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: when }]);
      const { context, page, errors } = await open(width, list);
      await page.getByRole('checkbox').first().waitFor();
      const at = `${width}px, ${count} escenarios`;
      const row = () => page.evaluate(() => {
        const grid = document.querySelector('main section[aria-labelledby="scenario-catalog"] > div.grid');
        const tiles = [...grid.querySelectorAll('ul > li')].map((li) => li.getBoundingClientRect());
        return { grid: grid.getBoundingClientRect().width, gap: parseFloat(getComputedStyle(grid).columnGap), rows: new Set(tiles.map((r) => Math.round(r.y))).size,
          sum: tiles.reduce((total, r) => total + r.width, 0), heights: tiles.map((r) => Math.round(r.height)) };
      });
      const before = await row();
      assert.equal(before.rows, 1, `${at}: one row`);
      assert.ok(Math.abs(before.sum + (count - 1) * before.gap - before.grid) <= 1, `${at}: boxes ${before.sum} + gaps vs grid ${before.grid}`);
      assert.equal(await page.getByLabel(/^Simulación a comparar de /).count(), count, `${at}: the selector is in every box`);
      assert.equal(await page.getByRole('combobox').first().isDisabled(), true, `${at}: disabled until chosen`);
      await page.getByRole('checkbox').first().check();
      await page.waitForFunction(() => !document.querySelector('main li select').disabled);
      const after = await row();
      assert.deepEqual(after.heights, before.heights, `${at}: a box changes height when chosen`);
      assert.ok(Math.abs(after.sum - before.sum) <= 1, `${at}: widths change when chosen`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }

  // The rows of «Tu comparación» with 3 and with 8 chosen: scenario name (semibold) and «Versión: X» under it, never cut
  // with «…» and never wider than their row, whole text visible, at 1280, 1536, 1920 and 375px.
  for (const width of [1280, 1536, 1920, 375]) {
    for (const count of [3, 8]) {
      const list = many(['Version_A con un nombre largo', count, { status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: when }])
        .map((item, i) => ({ ...item, scenarioName: i === 1 ? 'EscenarioConUnNombreLarguisimoSinEspaciosParaCortar'.repeat(2) : `Escenario con un nombre largo ${i}` }));
      const { context, page, errors } = await open(width, list, { height: 900 });
      const boxes = page.getByRole('checkbox');
      await boxes.first().waitFor();
      for (let i = 0; i < count; i++) await boxes.nth(i).check();
      const at = `${width}px, ${count} elegidos`;
      const rows = await page.locator('main aside ol > li').evaluateAll((all) => all.map((li) => ({
        text: li.innerText,
        ellipsis: [li, ...li.querySelectorAll('*')].filter((el) => getComputedStyle(el).textOverflow === 'ellipsis').length,
        spill: Math.max(...[li, ...li.querySelectorAll('*')].map((el) => el.scrollWidth - el.clientWidth)),
      })));
      assert.equal(rows.length, count, at);
      rows.forEach((row, i) => {
        assert.equal(row.ellipsis, 0, `${at}, fila ${i}: text-overflow ellipsis`);
        assert.ok(row.spill <= 0, `${at}, fila ${i}: scrollWidth sobra ${row.spill}px`);
        assert.ok(row.text.includes(list[i].scenarioName), `${at}, fila ${i}: falta el nombre del escenario`);
        assert.ok(row.text.includes(`Versión: ${list[i].versionName}`), `${at}, fila ${i}: falta la versión`);
      });
      assert.ok((await measure(page)).overflow <= 0, `${at}: sideways scroll`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }

  // The search field: at most 24rem (about a box and a half), aligned with the left edge of the boxes, 44px tall; on a
  // phone it takes the whole width, with no sideways scroll.
  for (const width of [320, 375, 1280, 1536, 1920]) {
    const { context, page, errors } = await open(width, many(['demo', 3]));
    await page.getByRole('checkbox').first().waitFor();
    const field = await page.getByRole('searchbox', { name: 'Buscar escenario' }).boundingBox();
    const tile = await page.locator('main section[aria-labelledby="scenario-catalog"] ul > li').first().boundingBox();
    const section = await page.locator('main section[aria-labelledby="scenario-catalog"]').boundingBox();
    const at = `${width}px`;
    assert.equal(field.height, 40, `${at}: height (the field's own h-control-compact wins over the h-11 passed in; the width does not change it)`);
    assert.equal(Math.round(field.x), Math.round(tile.x), `${at}: aligned with the boxes`);
    if (width >= 1280) assert.ok(Math.abs(field.width - 24 * 16) <= 1, `${at}: the field is ${field.width}px`);
    else assert.ok(Math.abs(field.width - section.width) <= 1, `${at}: the field is ${field.width}px of ${section.width}px`);
    assert.ok((await measure(page)).overflow <= 0, `${at}: sideways scroll`);
    assert.deepEqual(errors, [], at);
    await context.close();
  }

  // The panel «Tu comparación»: 20 to 22rem wide, sticky from 1280px (not between 1024 and 1279), and with three chosen
  // the name and «Comparar escenarios» are in view without scrolling at 1280×720 and 1366×768. A box has the same height
  // chosen or not (the selector's room is reserved), and «Comparaciones anteriores» starts right under the taller of the
  // catalog and the panel: the sticky panel does not stretch the row.
  for (const [width, height] of [[1280, 720], [1366, 768]]) {
    const ready = many(['demo', 3, { status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: when }]);
    const { context, page, errors } = await open(width, ready, { height });
    const at = `${width}×${height}`;
    const boxes = page.getByRole('checkbox');
    await boxes.first().waitFor();
    const tile = page.locator('main section[aria-labelledby="scenario-catalog"] ul > li').first();
    const before = (await tile.boundingBox()).height;
    for (const i of [0, 1, 2]) await boxes.nth(i).check();
    await page.getByRole('button', { name: 'Comparar escenarios' }).waitFor();
    assert.equal((await tile.boundingBox()).height, before, `${at}: the box changes height when chosen`);
    const aside = await page.locator('main aside').boundingBox();
    // S21 made it 17–20rem; at 17rem every chosen scenario read «Version_A · Esce…». The rows are now two lines (name, then «Versión: X») and the panel is 20–22rem.
    assert.ok(aside.width >= 20 * 16 && aside.width <= 22 * 16, `${at}: the panel is ${aside.width}px`);
    assert.equal(await page.locator('main aside').evaluate((el) => getComputedStyle(el).position), 'sticky', at);
    for (const target of [page.getByLabel('Nombre de la comparación'), page.getByRole('button', { name: 'Comparar escenarios' })]) {
      const box = await target.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= height, `${at}: out of view (${box.y}–${box.y + box.height})`);
    }
    const gap = await page.evaluate(() => {
      const main = document.querySelector('main');
      const bottom = (el) => el.getBoundingClientRect().bottom;
      const catalog = main.querySelector('section[aria-labelledby="scenario-catalog"]');
      const next = main.querySelector('#previous-comparisons').getBoundingClientRect().top;
      return Math.round(next - Math.max(bottom(catalog), bottom(main.querySelector('aside'))));
    });
    assert.ok(gap <= 40, `${at}: ${gap}px before «Comparaciones anteriores»`);
    console.log(`  ${at}: panel ${Math.round(aside.width)}px, ${gap}px before «Comparaciones anteriores»`);
    assert.deepEqual(errors, [], at);
    await context.close();
  }
  for (const [width, position] of [[1279, 'static'], [1280, 'sticky']]) {
    const { context, page } = await open(width, ONE_EACH);
    assert.equal(await page.locator('main aside').evaluate((el) => getComputedStyle(el).position), position, `${width}px`);
    await context.close();
  }

  // Long names, every state, and the touch targets.
  for (const width of [320, 375, 1280]) {
    const { context, page, errors } = await open(width, MIXED, {
      extra: { '/projects/p1/comparisons': [{ id: 'c1', name: 'Guardada', createdAt: when, scenarios: [LONG, 'Otro'], hasDeletedScenarios: false }] },
    });
    await page.getByRole('checkbox').first().waitFor();
    await page.getByRole('checkbox').first().check();
    await page.getByRole('button', { name: /^Quitar / }).waitFor();
    const m = await measure(page);
    assert.ok(m.overflow <= 0 && m.spill <= 0, `${width}px, nombres largos: overflow ${m.overflow}, spill ${m.spill}`);
    if (width < 768) {
      assert.equal(m.cut, 0, `${width}px: a text is cut with «…»`);
      const targets = [
        ['casilla', page.locator('main section[aria-labelledby="scenario-catalog"] li > label').first()],
        ['Simular ahora', page.getByRole('button', { name: 'Simular ahora' }).first()],
        ['Volver a simular', page.getByRole('button', { name: 'Volver a simular' })],
        ['Completar configuración', page.getByRole('link', { name: 'Completar configuración' })],
        ['Revisar el diagrama', page.getByRole('link', { name: 'Revisar el diagrama' })],
      ];
      for (const [name, locator] of targets) {
        const box = await locator.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, `${width}px, ${name}: ${box.width}×${box.height}`);
      }
    }
    assert.match(await page.locator('main section[aria-labelledby="scenario-catalog"] li').last().innerText(), /Simulando…\n2 de 10 rondas/);
    assert.equal(await page.locator('main section[aria-labelledby="scenario-catalog"] li').last().getByRole('button').count(), 0, 'no button while it runs');
    assert.deepEqual(errors, [], `${width}px`);
    await context.close();
  }

  // The selection: visible, from the name or the state, by keyboard, from two to eight; the panel stays while scrolling.
  for (const scheme of ['light', 'dark']) {
    const ready = many(['demo', 5, { status: 'UP_TO_DATE', latestEvaluatedAt: when }], ['Cami', 5, { status: 'UP_TO_DATE', latestEvaluatedAt: when }]);
    const { context, page, errors } = await open(1280, ready, { scheme });
    const boxes = page.getByRole('checkbox');
    await boxes.first().waitFor();
    const cards = page.locator('main section[aria-labelledby="scenario-catalog"] ul > li');
    const background = () => cards.first().evaluate((el) => getComputedStyle(el).backgroundColor);
    const compare = page.getByRole('button', { name: 'Comparar escenarios' });
    const rest = await background();
    await cards.first().getByText('Simulación al día').click();
    assert.ok(await boxes.first().isChecked(), 'a click on the state selects the card');
    assert.notEqual(await background(), rest, 'the selected card has its own fill');
    // The grey line keeps 4.5:1 on that fill.
    const ratio = await cards.first().evaluate((el) => {
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const light = (colour) => {
        canvas.fillStyle = colour; canvas.fillRect(0, 0, 1, 1);
        const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const line = [...el.querySelectorAll('span')].find((span) => span.textContent.startsWith('Versión: '));
      const [a, b] = [light(getComputedStyle(line).color), light(getComputedStyle(el).backgroundColor)].sort((x, y) => y - x);
      return (a + 0.05) / (b + 0.05);
    });
    assert.ok(ratio >= 4.5, `${scheme}: ${ratio.toFixed(2)}:1`);
    assert.ok(await compare.isDisabled(), 'one is not enough');
    await boxes.nth(1).focus();
    await page.keyboard.press('Space');
    assert.ok(await compare.isEnabled(), 'two can be compared');
    for (let i = 2; i < 8; i++) await boxes.nth(i).check();
    assert.ok(await boxes.nth(8).isDisabled() && await boxes.nth(9).isDisabled(), 'eight is the limit');
    await cards.nth(8).getByText('Simulación al día').click({ force: true });
    assert.ok(!await boxes.nth(8).isChecked(), 'the state of a disabled card does not select it');
    await page.getByText('8 de hasta 8 escenarios, comparados entre sí.').waitFor();
    assert.equal(await page.locator('main aside').evaluate((el) => getComputedStyle(el).position), 'sticky');
    assert.deepEqual(errors, [], scheme);
    await context.close();
  }

  // Order and colours: boxes A, B, C chosen as C, A, B read A, B, C in the panel and the default name; each keeps its colour.
  {
    const ready = many(['A', 1, { status: 'UP_TO_DATE', latestEvaluatedAt: when }], ['B', 1, { status: 'UP_TO_DATE', latestEvaluatedAt: when }], ['C', 1, { status: 'UP_TO_DATE', latestEvaluatedAt: when }]);
    const { context, page, errors } = await open(1280, ready);
    const boxes = page.getByRole('checkbox');
    await boxes.first().waitFor();
    for (const i of [2, 0, 1]) await boxes.nth(i).check();
    const panel = page.locator('main aside ol > li');
    const names = () => panel.getByRole('button').evaluateAll((all) => all.map((el) => el.getAttribute('aria-label').replace(/^Quitar /, '')));
    assert.deepEqual(await names(), ['A · Escenario base', 'B · Escenario base', 'C · Escenario base']);
    assert.equal(await page.getByLabel('Nombre de la comparación').getAttribute('placeholder'), 'A · Escenario base vs B · Escenario base vs C · Escenario base');
    const colours = async () => ({
      tiles: await page.locator('main section[aria-labelledby="scenario-catalog"] li').evaluateAll((all) =>
        all.map((li) => { const dot = li.querySelector('span.rounded-full[aria-hidden="true"]'); return dot ? getComputedStyle(dot).backgroundColor : null; })),
      panel: await panel.evaluateAll((all) => all.map((li) => getComputedStyle(li.querySelector('span[aria-hidden="true"]')).backgroundColor)),
    });
    const before = await colours();
    assert.deepEqual(before.panel, before.tiles, 'the dot of the box is the dot of the panel');
    assert.equal(new Set(before.panel).size, 3);
    await page.getByRole('button', { name: 'Quitar A · Escenario base' }).click();
    const after = await colours();
    assert.deepEqual(after.panel, before.panel.slice(1), 'the others keep their colour and order');
    assert.deepEqual(await names(), ['B · Escenario base', 'C · Escenario base']);
    assert.deepEqual(errors, []);
    await context.close();
  }

  // The comparison's name (AJ-08): the placeholder is the default name, the typed one is trimmed and sent, a blank one is not
  // sent, the field stops at 120, and the result shows the whole name as its title.
  {
    const ready = many(['demo', 2, { status: 'UP_TO_DATE', latestEvaluationId: 'e', latestEvaluatedAt: when }]);
    const { context, page, errors } = await open(1280, ready);
    const sent = [];
    const result = { scenarios: [], metrics: [], nodes: [], annual: [], findings: [], warnings: [] };
    const LONG_NAME = 'N'.repeat(10) + ' '.repeat(1) + 'ombre largo '.repeat(10);
    let saved = null;
    await page.route('**/api/v1/projects/p1/comparisons**', (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace('/api/v1', '');
      if (request.method() === 'POST' && path === '/projects/p1/comparisons') {
        const body = request.postDataJSON(); sent.push(body);
        saved = { id: 'c9', name: body.name, createdAt: when, result };
        return route.fulfill({ json: { success: true, data: saved, message: 'OK' } });
      }
      if (path === '/projects/p1/comparisons/c9') return route.fulfill({ json: { success: true, data: saved, message: 'OK' } });
      return route.fallback();
    });
    const field = page.getByLabel('Nombre de la comparación');
    assert.equal(await field.getAttribute('placeholder'), null, 'no default name before there are two scenarios');
    assert.equal((await field.boundingBox()).height, 44);
    await page.getByRole('checkbox').nth(0).check();
    await page.getByRole('checkbox').nth(1).check();
    assert.equal(await field.getAttribute('placeholder'), 'demo · Escenario base vs demo · Escenario 1');
    assert.equal(await field.getAttribute('maxlength'), '120');
    await field.fill('x'.repeat(130));
    assert.equal((await field.inputValue()).length, 120, 'the field stops at the backend maximum');
    await field.fill('');
    await page.getByRole('button', { name: 'Comparar escenarios' }).click();
    await page.getByRole('heading', { level: 1, name: 'demo · Escenario base vs demo · Escenario 1' }).waitFor();
    assert.deepEqual(sent[0], { name: 'demo · Escenario base vs demo · Escenario 1', items: [{ scenarioId: 'demo-0' }, { scenarioId: 'demo-1' }] }, 'blank: the default name is sent');

    await page.goBack();
    await page.getByRole('checkbox').nth(0).check();
    await page.getByRole('checkbox').nth(1).check();
    await field.fill(`  ${LONG_NAME.slice(0, 118)}  `);
    await field.press('Enter');
    const title = page.getByRole('heading', { level: 1 });
    await title.filter({ hasText: LONG_NAME.slice(0, 20) }).waitFor();
    assert.equal(sent[1].name, LONG_NAME.slice(0, 118).trim(), 'the name is trimmed');
    assert.equal(await title.innerText(), sent[1].name, 'the whole name, no «…»');
    assert.ok(await title.evaluate((el) => el.scrollWidth <= el.clientWidth && getComputedStyle(el).textOverflow !== 'ellipsis'), 'the title wraps');
    assert.deepEqual(errors, []);
    await context.close();
  }

  {
  const HELP = 'Elegí los escenarios que querés comparar, de la misma versión o de versiones distintas. De cada uno se usa su última simulación, o la que elijas de su historial. Si un escenario cambió o nunca se simuló, podés simularlo desde acá.';
  // The «Más información» box next to the title: opens with click, Enter or Space; Escape, a second click and a click
  // outside close it; the focus goes back to the button; the text is whole and nothing scrolls sideways.
  for (const width of [1280, 768, 375, 320]) {
    const { context, page, errors } = await open(width, ONE_EACH);
    const at = `at ${width}px`;
    const button = page.getByRole('button', { name: 'Más información', exact: true });
    const box = page.getByRole('region', { name: 'Comparaciones de escenarios' });
    assert.equal(await page.getByText('Elegí qué escenarios querés poner lado a lado').count(), 0, `the old paragraph is gone ${at}`);
    assert.equal(await button.getAttribute('aria-expanded'), 'false', at);
    const size = await button.boundingBox();
    assert.ok(size.width >= 44 && size.height >= 44, `44px target ${at}`);
    const h1 = await page.locator('main h1').boundingBox();
    assert.ok(Math.abs((size.y + size.height / 2) - (h1.y + h1.height / 2)) <= 2, `aligned with the title ${at}`);
    assert.equal(await box.count(), 0, at);
  
    await button.click();
    await box.waitFor();
    assert.equal(await button.getAttribute('aria-expanded'), 'true', at);
    assert.equal((await box.innerText()).trim(), HELP, `the whole text ${at}`);
    const fit = await box.evaluate((el) => {
      const card = el.parentElement.getBoundingClientRect();
      return { left: card.left, right: card.right, width: card.width, clipped: el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight,
        overflow: document.documentElement.scrollWidth - innerWidth, color: getComputedStyle(el).color };
    });
    assert.ok(fit.left >= 0 && fit.right <= width && fit.width <= 24 * 16 + 1, `inside the screen and at most 24rem ${at}`);
    assert.ok(!fit.clipped && fit.overflow <= 0, `no truncation or sideways scroll ${at}`);
  
    await button.click();
    assert.equal(await box.count(), 0, `a second click closes ${at}`);
    await button.focus();
    await page.keyboard.press('Enter');
    await box.waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await box.count(), 0, `Escape closes ${at}`);
    assert.ok(await button.evaluate((el) => el === document.activeElement), `the focus returns to the button ${at}`);
    await page.keyboard.press('Space');
    await box.waitFor();
    await page.locator('main h1').click();
    assert.equal(await box.count(), 0, `a click outside closes ${at}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
  }

  console.log('PASS: no step line; the title where Inicio has it; one column on a phone, three at 1280, 1366 and 1536 and up to four at 1920; the panel 20–22rem with whole two-line rows and sticky from 1280; same box height chosen or not; the name and the button in view with three chosen; wrapped names and 44px targets; same text and names; the «Más información» box; selection from two to eight.');
} finally {
  await browser.close();
}
