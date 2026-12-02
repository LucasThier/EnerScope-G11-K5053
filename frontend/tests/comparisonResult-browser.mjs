// The result of a comparison, phase 1a (docs/considerations.md): the header is the name with attribute chips (no sentence,
// no «Modificar la selección»), one card per scenario sharing the width, «Para leer con cuidado» without the stale
// simulation (its card says it), and the conclusion with three equal boxes. With 2, 3 and 8 scenarios, saved and unsaved,
// at 320, 768 and 1280px: nothing scrolls sideways, every control of the screen's new top is 44px tall under 768px, and
// the headings keep their order and sizes. Like every *-browser.mjs it is NOT part of `npm test`:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- comparisonResult
// SHOT_DIR=/some/dir also saves full-page screenshots.
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2026-12-01T12:00:00Z';
const NAMES = ['Planta compresora nueva', 'Ampliación del gasoducto', 'Exportación por FLNG', 'Consumo industrial', 'Escenario E', 'Escenario F', 'Escenario G', 'Escenario H'];
const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }) : null);

function resultFor(count) {
  const ids = Array.from({ length: count }, (_, i) => `e${i}`);
  const scenarios = ids.map((evaluationId, i) => ({
    evaluationId, projectId: 'p1', projectName: 'Demo - Cuenca Neuquina', versionId: `v${i % 2}`, versionName: i % 2 ? 'Versión B' : 'Versión A',
    scenarioId: `s${i}`, scenarioName: NAMES[i], deleted: false, evaluatedAt: when, mode: 'PROBABILISTIC', rounds: i === 1 ? 5 : 10, seed: null,
    currency: 'USD', startYear: 2027, years: 20, wacc: 0.1, bestIn: i ? [] : ['NPV'],
  }));
  const ranked = (metric, unit, values, preference = 'HIGHER_IS_BETTER', status = {}) => {
    const present = values.map((v, i) => ({ v, i })).filter(({ v }) => v != null)
      .sort((a, b) => (preference === 'LOWER_IS_BETTER' ? a.v - b.v : b.v - a.v));
    const rank = Object.fromEntries(present.map(({ i }, k) => [i, k + 1]));
    return { metric, label: metric, category: 'FINANCIAL', unit, preference, relevant: true,
      bestEvaluationIds: present.length ? [ids[present[0].i]] : [], worstEvaluationIds: present.length > 1 ? [ids[present.at(-1).i]] : [],
      values: values.map((v, i) => ({ evaluationId: ids[i], rank: rank[i] ?? null, gapToBest: null, relativeGapToBest: null,
        standing: v == null ? 'UNRANKED' : rank[i] === 1 ? 'BEST' : rank[i] === present.length ? 'WORST' : 'MIDDLE',
        value: { value: v, status: v == null ? status[i] ?? 'NOT_AVAILABLE' : 'AVAILABLE', availableRounds: 10, totalRounds: 10, distribution: null } })) };
  };
  const npv = ids.map((_, i) => 1_850_000_000 - i * 210_000_000);
  return {
    relevanceThreshold: 0.05, rateThreshold: 0.01, scenarios, nodes: [], findings: [],
    metrics: [
      ranked('NPV', 'CURRENCY', npv),
      // The second one's TIR cannot be worked out; the third one's never recovers.
      ranked('IRR', 'FRACTION', ids.map((_, i) => (i === 1 ? null : 0.24 - i * 0.02)), 'HIGHER_IS_BETTER', { 1: 'NON_CONVENTIONAL' }),
      ranked('SIMPLE_PAYBACK', 'YEARS', ids.map((_, i) => (i === 2 ? null : 4 + i)), 'LOWER_IS_BETTER', { 2: 'NOT_RECOVERED_WITHIN_HORIZON' }),
      ranked('CAPEX', 'CURRENCY', ids.map((_, i) => 400_000_000 + i * 50_000_000), 'LOWER_IS_BETTER'),
    ],
    annual: ids.map((evaluationId, i) => ({ evaluationId, points: [2027, 2028, 2029].map((year, t) => ({
      year, cashFlow: t * 10, cumulativeCashFlow: (t - 1) * 25 * (i + 1), producedVolume: 1, exportedVolume: 1 })) })),
    warnings: [
      { code: 'STALE_EVALUATION', message: 'Simulación anterior a un cambio del escenario.', evaluationIds: ['e1'] },
      { code: 'DIFFERENT_ROUND_COUNT', message: 'Las simulaciones tienen distinta cantidad de rondas.', evaluationIds: ['e0', 'e1'] },
    ],
  };
}

async function open(width, count, saved) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
  }, user);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const result = resultFor(count);
  const answers = {
    '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
    '/projects': [{ id: 'p1', name: 'Demo - Cuenca Neuquina', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' }],
    '/organizations': [{ id: 'o1', name: 'Org' }],
    '/projects/p1/access': projectAccess('p1', ['v0', 'v1']),
    '/projects/p1/comparisons/c1': { id: 'c1', name: 'Compresora vs gasoducto', description: null, relevanceThreshold: 0.05, rateThreshold: 0.01, createdAt: when, items: [], result },
  };
  await page.route('**/api/v1/**', (route) => {
    const api = new URL(route.request().url()).pathname.replace('/api/v1', '');
    return route.fulfill({ json: { success: true, data: api in answers ? answers[api] : [], message: 'OK' } });
  });
  const path = `${APP}/projects/p1/comparisons/${saved ? 'c1' : 'sin-guardar'}`;
  await page.goto(path);
  if (!saved) {
    // The unsaved result travels in the navigation state (React Router's `usr`), which survives a reload.
    await page.evaluate((result) => history.replaceState({ usr: { result }, key: 'k', idx: 0 }, '', location.href), result);
    await page.reload();
  }
  await page.getByRole('heading', { level: 2, name: 'Escenarios comparados' }).waitFor({ state: 'attached' });
  await page.waitForLoadState('networkidle');
  return { context, page, errors };
}

try {
  for (const saved of [true, false]) {
    for (const count of [2, 3, 8]) {
      for (const width of [320, 768, 1280]) {
        const at = `${width}px, ${count} escenarios, ${saved ? 'guardada' : 'sin guardar'}`;
        const { context, page, errors } = await open(width, count, saved);
        const m = await page.evaluate(() => {
          const main = document.querySelector('main');
          const box = (el) => el.getBoundingClientRect();
          const headings = [...main.querySelectorAll('h1, h2, h3')].map((el) => ({ level: Number(el.tagName[1]), text: el.textContent.trim(),
            size: parseFloat(getComputedStyle(el).fontSize), weight: getComputedStyle(el).fontWeight }));
          const cards = [...main.querySelectorAll('section[aria-labelledby="compared-scenarios"] > ul > li')].map((li) => ({ ...box(li).toJSON(), text: li.innerText }));
          const conclusion = main.querySelector('section[aria-labelledby="comparison-conclusion"]');
          const warning = [...main.querySelectorAll('div, section')].find((el) => el.firstElementChild?.textContent === 'Para leer con cuidado');
          const figures = [...conclusion.querySelectorAll('dl > div')].map((d) => ({
            label: parseFloat(getComputedStyle(d.querySelector('dt')).fontSize),
            value: [parseFloat(getComputedStyle(d.querySelector('dd')).fontSize), getComputedStyle(d.querySelector('dd')).fontWeight],
            width: Math.round(box(d).width), text: d.innerText }));
          const controls = [...main.querySelectorAll('a, button, select, input, summary')].filter((el) => el.getClientRects().length && box(el).width > 0)
            .filter((el) => box(el).bottom <= box(conclusion).bottom)
            .map((el) => ({ name: el.textContent.trim() || el.getAttribute('aria-label'), height: Math.round(box(el).height) }));
          return {
            overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
            spill: Math.max(0, ...[...main.querySelectorAll('section[aria-labelledby="compared-scenarios"] *, section[aria-labelledby="comparison-conclusion"] *, header *')]
              // The sr-only heading is clipped to 1px on purpose.
              .filter((el) => el.clientWidth > 0 && !el.classList.contains('sr-only') && getComputedStyle(el).overflow !== 'visible').map((el) => el.scrollWidth - el.clientWidth)),
            headings, cards, figures, controls,
            chips: [...main.querySelectorAll('ul[aria-label="Datos de la comparación"] li')].map((li) => li.textContent),
            order: [box(main.querySelector('section[aria-labelledby="compared-scenarios"]')).top, warning ? box(warning).top : null, box(conclusion).top],
            warningText: warning?.innerText ?? '',
            text: main.innerText,
          };
        });
        // Nothing scrolls sideways, and no text spills out of its box.
        assert.ok(m.overflow <= 0, `${at}: the page scrolls sideways by ${m.overflow}px`);
        assert.ok(m.spill <= 0, `${at}: a box spills by ${m.spill}px`);
        // Header: the name, then only chips; no sentence and no «Modificar la selección».
        assert.equal(m.headings.filter((h) => h.level === 1).length, 1, `${at}: one h1`);
        const h1 = m.headings.find((h) => h.level === 1);
        assert.deepEqual([h1.size, h1.weight], [24, '600']);
        assert.equal(h1.text, saved ? 'Compresora vs gasoducto' : NAMES.slice(0, count).join(' vs '));
        assert.deepEqual(m.chips, [saved ? 'Hecha el 1 de dic de 2026' : 'Sin guardar', `${count} escenarios`, '2 versiones', 'Demo - Cuenca Neuquina']);
        assert.doesNotMatch(m.text, /Modificar la selección|Comparación hecha el|Tu rol en el proyecto|Simulaciones usadas/);
        // Headings: never a level skipped, none bigger than the h1, the conclusion's h2 at 18px and the cards' h3 at 16px.
        m.headings.forEach((h, i) => { if (i) assert.ok(h.level <= m.headings[i - 1].level + 1, `${at}: ${h.text} skips a level`); });
        assert.deepEqual(m.headings.filter((h) => h.size > 24), [], `${at}: a heading bigger than the h1`);
        assert.equal(m.headings.find((h) => h.text === NAMES[0] && h.level === 2)?.size, 18, `${at}: the winner's name is an 18px h2`);
        assert.deepEqual([...new Set(m.headings.filter((h) => h.level === 3 && NAMES.includes(h.text)).map((h) => h.size))], [16]);
        // One card per scenario, equal widths per row, stacked on a phone; the version, date and rounds, never the user.
        assert.equal(m.cards.length, count);
        const rows = [...m.cards.reduce((all, c) => all.set(Math.round(c.y), [...(all.get(Math.round(c.y)) ?? []), Math.round(c.width)]), new Map()).values()];
        assert.ok(rows.every((widths) => Math.max(...widths) - Math.min(...widths) <= 1), `${at}: cards of a row differ in width ${JSON.stringify(rows)}`);
        if (width === 320) assert.equal(rows.length, count, `${at}: one card a row`);
        if (width === 1280) assert.equal(rows[0].length, Math.min(count, 4), `${at}: cards in the first row`);
        for (const card of m.cards) {
          assert.match(card.text, /Versión: Versión [AB]\nSimulación del 01\/12\/2026\n(5|10) rondas/, `${at}: card detail`);
          assert.doesNotMatch(card.text, /Demo Admin|demo@/, `${at}: the card names a user`);
        }
        const stale = saved ? 'Anterior a un cambio al guardar' : 'Anterior a un cambio del escenario';
        const fresh = saved ? 'Al día al guardar' : 'Simulación al día';
        assert.match(m.cards[1].text, new RegExp(stale), `${at}: the stale one says so on its card`);
        assert.match(m.cards[0].text, new RegExp(fresh), `${at}: an up-to-date one says so`);
        // «Para leer con cuidado» keeps the other warnings, without the stale simulation, between the cards and the conclusion.
        assert.match(m.warningText, /distinta cantidad de rondas/);
        assert.doesNotMatch(m.warningText, /anterior a un cambio/i, `${at}: the stale simulation is still in the alert`);
        assert.ok(m.order[0] < m.order[1] && m.order[1] < m.order[2], `${at}: cards, alert, conclusion ${m.order}`);
        // The conclusion: three equal boxes, 14px labels and 24/600 figures; «No se puede calcular» instead of the technical words.
        assert.equal(m.figures.length, 3);
        assert.ok(m.figures.every((f) => f.label === 14 && f.value[0] === 24 && f.value[1] === '600'), `${at}: ${JSON.stringify(m.figures)}`);
        assert.ok(Math.max(...m.figures.map((f) => f.width)) - Math.min(...m.figures.map((f) => f.width)) <= 1, `${at}: unequal boxes`);
        assert.match(m.figures[0].text, /más que el segundo, Ampliación del gasoducto/);
        // The second one has no TIR and the third one never recovers: the count is of the scenarios with a value.
        assert.match(m.figures[1].text, count === 2 ? /El único escenario con valor/ : new RegExp(`El mejor de ${count - 1} escenarios con valor`));
        assert.match(m.figures[2].text, count === 2 ? /El mejor de 2 escenarios$/ : new RegExp(`El mejor de ${count - 1} escenarios con valor`));
        assert.match(m.text, /No hay un ganador general: el sistema no pondera un indicador contra otro\./);
        assert.match(m.text, /No se puede calcular/);
        assert.doesNotMatch(m.text, /Flujo no convencional|Sin cambio de signo|Falla numérica/);
        // 44px controls under 768px in the new top of the screen (the «volver» is the only one).
        if (width < 768) assert.ok(m.controls.every((c) => c.height >= 44), `${at}: ${JSON.stringify(m.controls)}`);
        console.log(`  ${at}: ${rows.map((r) => r.length).join('+')} tarjetas por fila; cajas de ${m.figures.map((f) => f.width).join('/')}px; controles ${m.controls.map((c) => `${c.name} ${c.height}px`).join(', ') || 'ninguno'}`);
        await shot(page, `resultado-${saved ? 'guardada' : 'sin-guardar'}-${count}-${width}`);
        assert.deepEqual(errors, [], at);
        await context.close();
      }
    }
  }
  console.log('PASS: header with chips, one card per scenario, the alert without the stale simulation, the conclusion with three equal boxes; no sideways scroll at 320, 768 and 1280px with 2, 3 and 8 scenarios.');
} finally {
  await browser.close();
}
