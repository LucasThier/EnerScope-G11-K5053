// «Comparar escenarios» (docs/considerations.md, 2026-11-30, tanda O): no step line, the title where Inicio has it, a
// grid of one to three columns where short versions sit side by side, wrapped names, 44px targets under 768px, the same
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

async function open(width, scenarios, { path = '/projects/p1/comparisons', scheme = 'light', extra = {} } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 720 }, reducedMotion: 'reduce', colorScheme: scheme });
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

  // The grid, with one scenario per version and with several.
  for (const [width, columns] of [[320, 1], [375, 1], [1280, 2], [1536, 2], [1920, 4]]) {
    for (const [label, list, fits] of [['uno por versión', ONE_EACH, 3], ['varios', SEVERAL, 4]]) {
      const { context, page, errors } = await open(width, list);
      await page.getByRole('checkbox').first().waitFor();
      const m = await measure(page);
      const at = `${width}px, ${label}`;
      assert.equal(m.columns, Math.min(columns, list.length), `${at}: columns`);
      assert.equal(m.unevenRows, 0, `${at}: cards of a row differ in height`);
      assert.ok(m.overflow <= 0 && m.spill <= 0, `${at}: overflow ${m.overflow}, spill ${m.spill}`);
      if (width >= 1280) assert.ok(m.narrowest >= 288, `${at}: a card is ${m.narrowest}px`);
      if (width === 1280) assert.ok(m.fully >= fits, `${at}: ${m.fully} cards fit`);
      console.log(`  ${at}: ${m.columns} columnas, ${m.fully} tarjetas enteras sin desplazarse`);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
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
    const names = () => panel.locator('span.block').evaluateAll((all) => all.map((el) => el.textContent).filter((t) => t.includes(' · ')));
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

  console.log('PASS: no step line; the title where Inicio has it; one column on a phone, two at 1280 and three at 1920; wrapped names and 44px targets; same text and names; the «Más información» box; selection from two to eight.');
} finally {
  await browser.close();
}
