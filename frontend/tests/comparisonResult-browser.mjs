// The result of a comparison, phases 1a, 1b-1, 1b-2 and 1c (docs/considerations.md): the header is the name with attribute chips (no
// sentence, no «Modificar la selección»), one card per scenario sharing the width, «Diferencias contra», «Para leer con
// cuidado» without the stale simulation (its card says it), the conclusion with three equal boxes, the VAN box with its
// ranges (it replaced the ranking card), «Líder por indicador», «Ventajas y desventajas» (one column per scenario), the
// range of each indicator (it replaced «Indicadores clave»), where the value chain loses the most (one row per scenario, one
// column per stage from 1280px), the evolution year by year with its tabs and the names at the end of its lines, «Más
// indicadores económicos» and «Reportes detallados» (four informative cards and one «Ir a Reportes» link to the comparison in
// Reportes, which now holds what «Detalle completo» showed); «Lo más importante» is gone. Phase 2a: each box of the chain shows «Capacidad» («No aplica»,
// «Sin dato» with one line under the scenario, «Sin capacidad») with a 0–100 % bar, «Saturado» and «Mayor uso» (the loss is in
// the box's title); a scenario with no capacity figure keeps «Pérdida», its bar and «Mayor pérdida». The box keeps its size whatever it says. Batch 1d: the conclusion keeps its three boxes in a tie and wears «Mejor por VAN» and the winner's
// colour on the VAN box only (batch 1e: on the whole card, with a 4px bar, and the cards of the scenarios framed in theirs); the reading subtitles are in the «i»; a card leaves out «Versión» when its title says it; the
// chain's cells do not stretch, every box and every empty stage («No tiene …») is one height, the loss has one decimal and a
// bar, and a node of some chains says «En N de M escenarios». With 2, 3 (with and without a tie) and 8 scenarios, saved and unsaved, at 320,
// 768 and 1280px: nothing scrolls sideways, every control of the screen's new top is 44px tall under 768px, the headings
// keep their order and sizes, nothing is shown twice, and choosing a base changes the differences. Like every *-browser.mjs it is NOT part of `npm test`:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- comparisonResult
// SHOT_DIR=/some/dir also saves full-page screenshots (NO_SECTION_SHOTS=1 leaves out the one-per-section ones).
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2026-12-01T12:00:00Z';
const NAMES = ['Planta compresora nueva', 'Ampliación del gasoducto', 'Exportación por FLNG', 'Consumo industrial', 'Escenario E', 'Escenario F', 'Escenario G', 'Escenario H'];
// WCAG contrast of two computed `rgb(…)` colours (a border against the surface: 3:1 for a non-text cue).
const contrast = (a, b) => {
  const lum = (c) => { const [r, g, bl] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => v / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
// The one minimum height of a chain box, per layout (under 768px, from 768px, from 1280px): of a scenario with capacity (one line of data and
// its bar), of one without it (the older box: «Pérdida» and its bar) and of the older box that also has the «Capacidad» line.
// MEASURE_ONLY=1 prints the heights and skips these checks (to measure the boxes with no minimum).
const HEIGHT = { capacity: { 320: 104, 768: 92, 1280: 136 }, loss: { 320: 104, 768: 92, 1280: 120 }, lossWithCapacity: { 320: 124, 768: 112, 1280: 156 } };
const heightsEqual = (at, actual, expected) => {
  if (process.env.MEASURE_ONLY) { console.log(`MEASURE ${at}: ${JSON.stringify(actual)}`); return; }
  assert.deepEqual(actual, expected, at);
};
const shot = (page, name) => (process.env.SHOT_DIR ? page.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }) : null);
// The page scrolls inside <main>, so a full-page shot stops at the fold: the boxes of phases 1b-1 and 1b-2 get a shot of their own.
const SECTIONS = ['npv-ranking', 'indicator-leaders', 'pros-cons', 'indicator-ranges', 'bottlenecks', 'value-chain', 'year-evolution', 'more-economic', 'detailed-reports'];
const sectionShots = async (page, name, ids = SECTIONS) => {
  if (!process.env.SHOT_DIR || process.env.NO_SECTION_SHOTS) return;
  const size = page.viewportSize();
  for (const id of ids) {
    // A section taller than the window would be cut: the window grows to hold it for the shot, at the same width.
    const section = page.locator(`section[aria-labelledby="${id}"]`);
    const height = await section.evaluate((el) => el.getBoundingClientRect().height);
    await page.setViewportSize({ width: size.width, height: Math.max(size.height, Math.ceil(height) + 240) });
    await section.screenshot({ path: `${process.env.SHOT_DIR}/${name}-${id}.png` });
  }
  await page.setViewportSize(size);
};

function resultFor(count, { tie = false, legacy = false, fresh = false } = {}) {
  const ids = Array.from({ length: count }, (_, i) => `e${i}`);
  const scenarios = ids.map((evaluationId, i) => ({
    evaluationId, projectId: 'p1', projectName: 'Demo - Cuenca Neuquina', versionId: `v${i % 2}`, versionName: i % 2 ? 'Versión B' : 'Versión A',
    // In the tie, the first two share a name: their titles carry the version («Versión A · …»).
    scenarioId: `s${i}`, scenarioName: tie && i === 1 ? NAMES[0] : NAMES[i], deleted: false, evaluatedAt: when, mode: i === 2 ? 'DETERMINISTIC' : 'PROBABILISTIC',
    rounds: i === 2 ? 1 : i === 1 ? 5 : 10, seed: null, currency: 'USD', startYear: 2027, years: 20, wacc: 0.1, bestIn: [],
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
  const npv = ids.map((_, i) => (tie ? 1_850_000_000 : 1_850_000_000 - i * 210_000_000));
  const npvRow = ranked('NPV', 'CURRENCY', npv);
  // The same VAN in every scenario: one rank and «TIED» for all, as the backend gives it.
  if (tie) npvRow.values.forEach((cell) => { cell.rank = 1; cell.standing = 'TIED'; });
  if (tie) Object.assign(npvRow, { relevant: false, bestEvaluationIds: [], worstEvaluationIds: [] });
  // The spread of each probabilistic VAN: the lower ones dip below zero; the deterministic one (the third) has none.
  npvRow.values.forEach((cell, i) => {
    const v = npv[i];
    if (scenarios[i].mode === 'PROBABILISTIC') cell.value.distribution = { count: 10, mean: v, min: v - 900_000_000, max: v + 700_000_000,
      p10: v - (600_000_000 + i * 40_000_000), p50: v - 30_000_000, p90: v + 500_000_000 };
  });
  const tied = (metric, unit, v) => ({ metric, label: metric, category: 'PHYSICAL', unit, preference: 'HIGHER_IS_BETTER', relevant: false,
    bestEvaluationIds: [], worstEvaluationIds: [], values: ids.map((evaluationId) => ({ evaluationId, rank: 1, gapToBest: 0, relativeGapToBest: 0,
      standing: 'TIED', value: { value: v, status: 'AVAILABLE', availableRounds: 10, totalRounds: 10, distribution: null } })) });
  // A spread for each probabilistic value; the payback's comes from the rounds that recover (7 of 10 for the first one).
  const spread = (row, low, high) => row.values.forEach((cell, i) => {
    const v = cell.value.value;
    if (v != null && scenarios[i].mode === 'PROBABILISTIC') cell.value.distribution = { count: 10, mean: v, min: v * low, max: v * high, p10: v * low, p50: v, p90: v * high };
  });
  const irr = ranked('IRR', 'FRACTION', ids.map((_, i) => (i === 1 ? null : 0.24 - i * 0.02)), 'HIGHER_IS_BETTER', { 1: 'NON_CONVENTIONAL' });
  const payback = ranked('SIMPLE_PAYBACK', 'YEARS', ids.map((_, i) => (i === 2 ? null : 4 + i)), 'LOWER_IS_BETTER', { 2: 'NOT_RECOVERED_WITHIN_HORIZON' });
  spread(irr, 0.7, 1.25);
  spread(payback, 0.85, 1.3);
  payback.values[0].value.availableRounds = 7;
  const metrics = [
      npvRow,
      // The second one's TIR cannot be worked out; the third one's never recovers.
      irr,
      payback,
      ranked('CAPEX', 'CURRENCY', ids.map((_, i) => 400_000_000 + i * 50_000_000), 'LOWER_IS_BETTER'),
      ranked('PRODUCED_VOLUME', 'SIMULATOR_UNIT', ids.map((_, i) => 48_000_000 - i * 3_000_000)),
      // Every scenario exports the same: no leader.
      tied('EXPORTED_VOLUME', 'SIMULATOR_UNIT', 31_000_000),
      ranked('LOSSES', 'SIMULATOR_UNIT', ids.map((_, i) => 2_000_000 + ((i + 1) % ids.length) * 400_000), 'LOWER_IS_BETTER'),
      ranked('EVENTS', 'COUNT', ids.map((_, i) => 12 + i), 'LOWER_IS_BETTER'),
      // «Más indicadores económicos»; the second one has no investment for its ROE.
      ranked('ROI', 'FRACTION', ids.map((_, i) => 1.6 - i * 0.1)),
      ranked('ROE', 'FRACTION', ids.map((_, i) => (i === 1 ? null : 0.12 - i * 0.005)), 'HIGHER_IS_BETTER', { 1: 'NO_INVESTMENT' }),
      ranked('DISCOUNTED_PAYBACK', 'YEARS', ids.map((_, i) => 6 + i), 'LOWER_IS_BETTER'),
      ranked('OPEX', 'CURRENCY', ids.map((_, i) => 900_000_000 + i * 10_000_000), 'LOWER_IS_BETTER'),
      ranked('REVENUE', 'CURRENCY', ids.map((_, i) => 4_100_000_000 - i * 150_000_000)),
      ranked('NET_CASH_FLOW', 'CURRENCY', ids.map((_, i) => 2_600_000_000 - i * 180_000_000)),
      // Shown only in Reportes («Todos los indicadores»).
      ranked('TAXES', 'CURRENCY', ids.map((_, i) => 300_000_000 + i * 5_000_000), 'LOWER_IS_BETTER'),
      ranked('OPERATING_HOURS', 'HOURS', ids.map((_, i) => 160_000 - i * 1_000)),
  ];
  metrics.forEach((row) => row.relevant && row.bestEvaluationIds.forEach((id) => scenarios[ids.indexOf(id)].bestIn.push(row.metric)));
  // The chain: two gas pipelines stacked in «Transporte»; the even scenarios liquefy on land, the odd ones on an FLNG unit
  // (each node is in some chains only); nothing compresses (an empty stage); the industrial consumption gets no gas (input 0).
  // Capacity (phase 2a), the third figure as the use of it: the first pipeline is «Saturado» in the even scenarios only (90 % in
  // the odd ones), the land plant is «Saturado» and «Mayor pérdida» at once, the treatment plant of the second scenario comes
  // from a simulation older than the field («Sin dato»), the second pipeline has no capacity in the first one; wells,
  // terminal, consumption and carriers have none («No aplica»).
  const node = (nodeKey, name, nodeType, flowOf) => ({ nodeKey, name, nodeType, relevant: true, values: ids.map((evaluationId, i) => {
    // `legacy`: the last scenario is a simulation from before the capacity figure: every node of a type with capacity is «Sin dato».
    const f0 = flowOf(i);
    const f = legacy && i === ids.length - 1 && f0?.[2] !== undefined ? [f0[0], f0[1], null] : f0;
    const capacity = f?.[2] === undefined ? {} : f[2] === 0 ? { capacity: 0, capacityUse: null }
      : { capacity: f[2] == null ? null : f[0] / f[2], capacityUse: f[2] };
    return { evaluationId, present: f != null,
      flows: f && { input: f[0], output: f[0] - f[1], exported: null, losses: f[1], operatingHours: 8000, events: 2, ...capacity } };
  }) });
  const nodes = [
    node('w', 'Pozos Fortín de Piedra', 'WELL', () => [48_000_000, 190_000]),
    node('g', 'Red de recolección Añelo', 'GATHERING_NETWORK', () => [47_800_000, 570_000, 0.6]),
    node('t', 'Planta de tratamiento Tratayén', 'TREATMENT_PLANT', (i) => [47_200_000, 990_000, i === 1 ? null : 0.78]),
    node('p1', 'Gasoducto Perito Moreno', 'PIPELINE', (i) => [30_000_000, 900_000 + i * 120_000, i % 2 ? 0.9 : 0.98]),
    node('p2', 'Gasoducto dedicado a San Antonio Este', 'PIPELINE', (i) => [16_000_000, 350_000, i === 0 ? 0 : 0.4]),
    node('l', 'Planta de licuefacción Bahía Blanca', 'GROUND_LIQUEFACTION_PLANT', (i) => (i % 2 ? null : [40_000_000, 2_400_000, 1])),
    node('f', 'Unidad FLNG Golfo San Matías', 'FLNG_UNIT', (i) => (i % 2 ? [40_000_000, 2_960_000, 0.85] : null)),
    node('s', 'Terminal Puerto Galván', 'SEAPORT_TERMINAL', () => [37_000_000, 400_000]),
    node('i', 'Consumo industrial Bahía Blanca', 'INDUSTRIAL_CONSUMPTION', () => [0, 0]),
    node('b', 'Buques metaneros', 'LNG_CAMER', () => [36_000_000, 210_000]),
  ];
  const partialIds = (index) => ids.filter((_, i) => (i % 2 ? 'f' : 'l') === index);
  const findings = [
    // The backend's own words, which the screen no longer shows.
    { type: 'AVAILABILITY_SPLIT', evaluationIds: ['e1'], metric: 'IRR', nodeKey: null, relativeGap: null, message: 'TIR: flujo no convencional en Ampliación del gasoducto (los demás: entre 20 % y 24 %).' },
    ...(count > 1 ? [{ type: 'NODE_PARTIAL', evaluationIds: partialIds('l'), metric: null, nodeKey: 'l', relativeGap: null, message: 'Nodo «Planta de licuefacción Bahía Blanca»: solo está en Planta compresora nueva.' }] : []),
  ];
  const years = Array.from({ length: 20 }, (_, t) => 2027 + t);
  return {
    relevanceThreshold: 0.05, rateThreshold: 0.01, scenarios, nodes, findings,
    metrics,
    annual: ids.map((evaluationId, i) => {
      let cumulative = 0;
      return { evaluationId, points: years.map((year, t) => {
        const cashFlow = t < 3 ? -(500 + i * 40) * 1e6 : (260 - i * 12) * 1e6 * 0.985 ** t;
        cumulative += cashFlow;
        return { year, cashFlow, cumulativeCashFlow: cumulative, producedVolume: (48 - i * 3) * 1e6 / 20, exportedVolume: (31 - i) * 1e6 / 20 };
      }) };
    }),
    warnings: [
      { code: 'STALE_EVALUATION', message: 'Simulación anterior a un cambio del escenario.', evaluationIds: fresh ? [] : ['e1'] },
      { code: 'DIFFERENT_ROUND_COUNT', message: 'Las simulaciones tienen distinta cantidad de rondas.', evaluationIds: ['e0', 'e1'] },
    ],
  };
}

async function open(width, count, saved, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript((user) => {
    localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
  }, user);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const result = resultFor(count, options);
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
  // «Dónde se limita la cadena de valor» starts collapsed: the tests about the chain open it first, the one about the collapse does not.
  if (!options.collapsed) await page.getByRole('button', { name: 'Dónde se limita la cadena de valor' }).click();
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
          const conclusionSection = main.querySelector('section[aria-labelledby="comparison-conclusion"]');
          const bestChip = [...conclusionSection.querySelectorAll('span')].find((el) => el.textContent === 'Mejor por VAN');
          const conclusion = main.querySelector('section[aria-labelledby="comparison-conclusion"]');
          const figures = [...conclusion.querySelectorAll('dl > div')].map((d) => ({
            label: parseFloat(getComputedStyle(d.querySelector('dt')).fontSize),
            value: [parseFloat(getComputedStyle(d.querySelector('dd')).fontSize), getComputedStyle(d.querySelector('dd')).fontWeight],
            width: Math.round(box(d).width), text: d.innerText, border: getComputedStyle(d).borderTopColor, borderWidth: getComputedStyle(d).borderTopWidth,
            shadow: getComputedStyle(d).boxShadow, image: getComputedStyle(d).backgroundImage }));
          const npvBox = main.querySelector('section[aria-labelledby="npv-ranking"]');
          const leaders = main.querySelector('section[aria-labelledby="indicator-leaders"]');
          const pros = main.querySelector('section[aria-labelledby="pros-cons"]');
          const ranges = main.querySelector('section[aria-labelledby="indicator-ranges"]');
          const more = main.querySelector('section[aria-labelledby="more-economic"]');
          const chain = main.querySelector('section[aria-labelledby="value-chain"]');
          const bottlenecks = main.querySelector('section[aria-labelledby="bottlenecks"]');
          const evolution = main.querySelector('section[aria-labelledby="year-evolution"]');
          const reports = main.querySelector('section[aria-labelledby="detailed-reports"]');
          const details = [...main.querySelectorAll('details')].find((d) => d.querySelector('summary')?.textContent.startsWith('Detalle completo')) ?? null;
          const clean = (text) => text.replace(/\u00a0|\u202f/g, ' ');
          const controls = [...main.querySelectorAll('a, button, select, input, summary')].filter((el) => el.getClientRects().length && box(el).width > 0)
            .filter((el) => box(el).bottom <= box(more).bottom)
            .map((el) => ({ name: el.textContent.trim() || el.getAttribute('aria-label'), height: Math.round(box(el).height) }));
          const select = main.querySelector('select');
          return {
            overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
            spill: Math.max(0, ...[...main.querySelectorAll(['compared-scenarios', 'comparison-conclusion', 'npv-ranking', 'indicator-leaders',
              'pros-cons', 'indicator-ranges', 'bottlenecks', 'value-chain', 'year-evolution', 'more-economic', 'detailed-reports']
              .map((id) => `section[aria-labelledby="${id}"] *`).concat('header *').join(', '))]
              // The sr-only heading and the stage names hidden above 1280px are clipped to 1px on purpose; the tables scroll inside their own region on purpose.
              .filter((el) => el.clientWidth > 0 && !/(^|\s)(xl:)?sr-only(\s|$)/.test(el.className.baseVal ?? el.className) && el.getAttribute('role') !== 'region'
                && getComputedStyle(el).overflow !== 'visible').map((el) => el.scrollWidth - el.clientWidth)),
            spillers: [...main.querySelectorAll('section *')].filter((el) => el.clientWidth > 0 && !/(^|\s)(xl:)?sr-only(\s|$)/.test(el.className.baseVal ?? el.className)
              && el.getAttribute('role') !== 'region' && getComputedStyle(el).overflow !== 'visible' && el.scrollWidth > el.clientWidth)
              .map((el) => `${el.tagName.toLowerCase()}.${el.className.baseVal ?? el.className} «${el.textContent.slice(0, 40)}»`),
            headings, cards, figures, controls,
            bestChip: bestChip ? { icon: !!bestChip.querySelector('svg[aria-hidden="true"]'), top: Math.round(box(bestChip).top),
              kicker: Math.round(box(conclusionSection.querySelector('p')).top), kickerText: conclusionSection.querySelector('p').textContent } : null,
            cardBorder: getComputedStyle(conclusionSection.firstElementChild).borderTopColor,
            strongWeights: [...new Set([...conclusionSection.querySelectorAll('dd strong')].map((e) => getComputedStyle(e).fontWeight))],
            cardBorderWidth: getComputedStyle(conclusionSection.firstElementChild).borderTopWidth,
            cardBar: (() => { const b = getComputedStyle(conclusionSection.firstElementChild, '::before'); const c = conclusionSection.firstElementChild;
              return { width: b.width, left: b.left, position: b.position, color: b.backgroundColor, paddingLeft: getComputedStyle(c).paddingLeft,
                h2Left: Math.round(box(c.querySelector('h2')).left - box(c).left) }; })(),
            scenarioFrames: [...main.querySelectorAll('section[aria-labelledby="compared-scenarios"] > ul > li > div')].map((d) => ({
              border: getComputedStyle(d).borderTopColor, width: getComputedStyle(d).borderTopWidth, bg: getComputedStyle(d).backgroundColor,
              shadow: getComputedStyle(d).boxShadow, image: getComputedStyle(d).backgroundImage, marker: !!d.querySelector('h3 svg'),
              name: d.querySelector('h3').textContent.trim(), chip: !!d.querySelector('[role="img"]'), title: d.title, srText: d.querySelector('.sr-only')?.textContent ?? '',
              height: Math.round(box(d).height) })),
            select: select && { label: select.labels[0]?.textContent, value: select.value, options: [...select.options].map((o) => o.textContent),
              top: box(select).top },
            npvRows: [...npvBox.querySelectorAll('ol > li')].map((li) => ({ text: li.innerText.replace(/\u00a0/g, ' '), width: Math.round(box(li).width),
              plot: li.querySelector('[role="img"]')?.getAttribute('aria-label') ?? null, band: !!li.querySelector('[role="img"] .opacity-40'),
              // The name's column (the grid's second cell), and whether a word of the name is wider than it.
              name: { column: Math.round(box(li.children[1]).width), longestWord: Math.max(...li.querySelector('.break-words').textContent.split(' ').map((w) => {
                const probe = document.createElement('span'); probe.className = 'text-sm font-medium'; probe.textContent = w;
                li.appendChild(probe); const width = probe.getBoundingClientRect().width; probe.remove(); return width; })) } })),
            leadersHeight: Math.round(box(leaders).height), rangesHeight: Math.round(box(ranges).height),
            npvRowStyle: [...npvBox.querySelectorAll('ol > li')].map((li) => `${getComputedStyle(li).borderTopWidth}/${getComputedStyle(li).borderBottomWidth}/${getComputedStyle(li).paddingTop}/${getComputedStyle(li).paddingBottom}`),
            npvTop: box(npvBox).top, leadersTop: box(leaders).top, prosTop: box(pros).top, rangesTop: box(ranges).top, bottlenecksTop: box(bottlenecks).top, moreTop: box(more).top,
            chainTop: box(chain).top, evolutionTop: box(evolution).top, reportsTop: box(reports).top,
            stageHeader: [...chain.querySelectorAll('div[aria-hidden="true"] > p')].filter((p) => p.getClientRects().length).map((p) => p.textContent),
            lanes: [...chain.querySelectorAll(':scope ul > li')].map((li) => {
              const stages = [...li.querySelectorAll('ol > li')];
              const boxes = [...li.querySelectorAll('ol > li > div')];
              // What a box shows: its text without the screen-reader-only line (which carries the loss).
              const visible = (b) => clean([...b.children].filter((c) => !c.classList.contains('sr-only')).map((c) => c.innerText).join('\n'));
              const inner = (b) => { const r = box(b); const cs = getComputedStyle(b); return r.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth); };
              return { name: li.querySelector('h3').textContent, nameSize: parseFloat(getComputedStyle(li.querySelector('h3')).fontSize),
                summary: clean(li.querySelector('h3 + p').textContent),
                notes: [...li.querySelectorAll('h3 ~ p')].slice(1).map((p) => clean(p.textContent)),
                // Chips: out of the flow, on the box's border (they take no height); where each one sits against its box.
                chips: boxes.flatMap((b) => [...b.querySelectorAll(':scope > span.absolute')].map((c) => ({ text: c.textContent, height: Math.round(box(b).height),
                  inside: Math.round(box(c).bottom - box(b).top), above: Math.round(box(b).top - box(c).top), below: Math.round(box(c).bottom - box(b).bottom),
                  left: Math.round(box(c).left - box(b).left), right: Math.round(box(b).right - box(c).right), position: getComputedStyle(c).position,
                  clipped: c.scrollWidth > c.clientWidth }))),
                // «Pérdida» and «Capacidad» and their values: the gap between the label's and the value's bottoms (0 on one line).
                lines: Object.fromEntries(boxes.map((b) => [b.querySelector('p').textContent, [...b.querySelectorAll('dl > div')].map((f) =>
                  Math.round(Math.abs(box(f.querySelector('dt')).bottom - box(f.querySelector('dd')).bottom)))])),
                // The caption right after the figures (no space pushing it down) and the empty space under it.
                captions: boxes.filter((b) => /^En \d+ de \d+ escenarios$/.test(b.lastElementChild.textContent)).map((b) =>
                  ({ gap: Math.round(box(b.lastElementChild).top - box(b.querySelector('dl')).bottom), height: Math.round(box(b).height),
                    content: Math.round(box(b.lastElementChild).bottom - box(b).top) })),
                // A value never pokes out of its box (they do not break, so the generic spill check would not see it).
                figureSpill: Math.max(...boxes.flatMap((b) => [...b.querySelectorAll('dt, dd')].map((el) => box(el).right - inner(b)))),
                byName: Object.fromEntries(boxes.map((b) => [b.querySelector('p').textContent, { height: Math.round(box(b).height),
                  text: visible(b), saturated: [...b.querySelectorAll('span')].some((el) => el.textContent === 'Saturado' && getComputedStyle(el).visibility === 'visible') }])),
                stages: stages.map((st) => ({ label: st.firstElementChild.textContent, labelVisible: st.firstElementChild.getBoundingClientRect().width > 1,
                  labelSize: parseFloat(getComputedStyle(st.firstElementChild).fontSize), y: Math.round(box(st).y), x: Math.round(box(st).x),
                  dash: st.querySelector('p.border-dashed')?.innerText ?? null,
                  dashHeight: st.querySelector('p.border-dashed') ? Math.round(box(st.querySelector('p.border-dashed')).height) : null,
                  height: Math.round(box(st).height),
                  titles: [...st.querySelectorAll(':scope > div')].map((b) => b.getAttribute('title')),
                  boxes: [...st.querySelectorAll(':scope > div')].map(visible) })),
                heights: boxes.map((b) => Math.round(box(b).height)), single: stages.filter((st) => st.querySelectorAll(':scope > div').length === 1)
                  .map((st) => Math.round(box(st.querySelector(':scope > div')).height)),
                top: [...li.querySelectorAll('span')].filter((el) => el.textContent === 'Mayor uso' && getComputedStyle(el).visibility === 'visible').length,
                topLoss: [...li.querySelectorAll('span')].filter((el) => el.textContent === 'Mayor pérdida').length,
                sr: boxes.map((b) => b.querySelector(':scope > p.sr-only')?.textContent ?? null),
                bars: Object.fromEntries(boxes.map((b) => [b.querySelector('p').textContent, [...b.querySelectorAll('dl [aria-hidden="true"]')].map((bar) => ({
                  height: Math.round(box(bar).height), fill: Math.round(box(bar.firstElementChild).width / box(bar).width * 1000) / 10,
                  colour: getComputedStyle(bar.firstElementChild).backgroundColor, track: getComputedStyle(bar).backgroundColor }))])),
                sizes: boxes.map((b) => [...b.querySelectorAll('p:not(.sr-only), dt, dd')].filter((el) => el.getClientRects().length && el.getAttribute('aria-hidden') !== 'true')
                  .map((el) => parseFloat(getComputedStyle(el).fontSize))),
                tiles: boxes.map((b) => b.querySelector('[role="img"]')?.getAttribute('aria-label')) };
            }),
            chainText: clean(chain.innerText),
            evolution: { tabs: [...evolution.querySelectorAll('[role="group"] button')].map((b) => [b.textContent, b.getAttribute('aria-pressed'), Math.round(box(b).height)]),
              legend: [...evolution.querySelectorAll('ul[aria-label="Referencias"] li')].map((li) => li.textContent),
              labels: [...evolution.querySelectorAll('svg g[aria-hidden="true"] text')].map((t) => ({ text: t.textContent, size: parseFloat(getComputedStyle(t).fontSize),
                ...(({ top, bottom, right }) => ({ top, bottom, right }))(t.getBoundingClientRect()) })),
              svg: (({ width, right }) => ({ width, right }))(evolution.querySelector('svg[role="img"]').getBoundingClientRect()),
              ticks: parseFloat(getComputedStyle(evolution.querySelector('svg[role="img"] text')).fontSize),
              text: clean(evolution.innerText) },
            reports: [...reports.querySelectorAll('ul > li')].map((li) => ({ text: clean(li.innerText), links: [...li.querySelectorAll('a, button, [tabindex]')].map((a) => a.getAttribute('href')),
              title: [li.querySelector('h3').textContent, parseFloat(getComputedStyle(li.querySelector('h3')).fontSize)] })),
            reportsLinks: [...reports.querySelectorAll('a')].filter((a) => !a.closest('ul')).map((a) => [a.textContent, a.getAttribute('href')]),
            hasDetails: details !== null,
            prosCols: [...pros.querySelectorAll(':scope > ul > li')].map((li) => ({ x: Math.round(box(li).x), y: Math.round(box(li).y),
              width: Math.round(box(li).width), height: Math.round(box(li).height), text: clean(li.innerText),
              favor: clean(li.querySelector('ul[aria-labelledby$="-pros"]')?.innerText ?? ''), contra: clean(li.querySelector('ul[aria-labelledby$="-cons"]')?.innerText ?? ''),
              labels: [...li.querySelectorAll('p[id^="pros-cons-"]')].map((p) => [p.textContent, parseFloat(getComputedStyle(p).fontSize), getComputedStyle(p).textTransform]) })),
            prosText: clean(pros.innerText),
            prosInfo: !!pros.querySelector('h2 + span button[aria-label="Más información"]'),
            rangeBoxes: [...ranges.querySelectorAll('p[id^="range-"]')].map((p) => {
              const card = p.parentElement;
              return { title: p.textContent, size: parseFloat(getComputedStyle(p).fontSize), weight: getComputedStyle(p).fontWeight,
                rows: card.querySelectorAll('ol > li').length, plots: [...card.querySelectorAll('[role="img"]')].map((i) => i.getAttribute('aria-label')),
                summary: card.querySelector('summary')?.textContent, y: Math.round(box(card).y), height: Math.round(box(card).height), text: clean(card.innerText) };
            }),
            rangeGroups: [...ranges.querySelectorAll('p.uppercase')].map((p) => [p.textContent, parseFloat(getComputedStyle(p).fontSize),
              !!p.parentElement.querySelector('button[aria-label="Más información"]')]),
            rangesText: clean(ranges.innerText),
            moreHeader: [...more.querySelectorAll('thead th')].map((th) => th.textContent),
            // Where each header's text ends: a wrapped label and a one-line one must end on the same line.
            moreHeaderBottoms: [...more.querySelectorAll('thead th')].map((th) => { const r = document.createRange(); r.selectNodeContents(th); return Math.round(r.getBoundingClientRect().bottom); }),
            moreRows: [...more.querySelectorAll('tbody tr')].map((tr) => clean(tr.innerText).replace(/\s+/g, ' ').trim()),
            legend: npvBox.querySelector('ul[aria-label="Referencias del gráfico"]')?.innerText ?? '',
            npvText: npvBox.innerText.replace(/\u00a0/g, ' '),
            leaderRows: [...leaders.querySelectorAll('ul > li')].map((li) => li.innerText.replace(/\s+/g, ' ').trim()),
            leaderLine: [...leaders.querySelectorAll('ul[aria-labelledby^="leaders-"] ~ p')].map((p) => ({ text: p.textContent, color: getComputedStyle(p).color, size: parseFloat(getComputedStyle(p).fontSize) })),
            leaderCols: [...leaders.querySelectorAll('ul[aria-labelledby^="leaders-"]')].map((ul) => ({ width: Math.round(box(ul).width),
              rows: [...ul.children].map((li) => { const c = [...li.children].map((x) => box(x)); const fig = li.children[2];
                return { n: c.length, indicator: Math.round(c[0].left), leader: Math.round(c[1]?.left ?? 0), figLeft: Math.round(c[2]?.left ?? 0), figRight: Math.round(c[2]?.right ?? 0),
                  figAlign: fig ? getComputedStyle(fig).textAlign : '', last: Math.round(Math.max(...c.map((b) => b.right))), first: Math.round(c[0].left), text: li.innerText.replace(/\s+/g, ' ').trim(),
                  padding: getComputedStyle(li).paddingTop }; }) })),
            rangeRowBorders: [...ranges.querySelectorAll('p[id^="range-"]')].flatMap((p) => [...p.parentElement.querySelectorAll('ol > li')].map((li) => getComputedStyle(li).borderTopWidth)),
            rangeRowPadding: [...ranges.querySelectorAll('p[id^="range-"]')].flatMap((p) => [...p.parentElement.querySelectorAll('ol > li')].map((li) => `${getComputedStyle(li).paddingTop}/${getComputedStyle(li).paddingBottom}`)),
            leaderInfo: [...leaders.querySelectorAll('ul > li')].map((li) => !!li.querySelector('button[aria-label="Más información"]')),
            groupInfo: [...leaders.querySelectorAll('p[id^="leaders-"]')].map((p) => !!p.parentElement.querySelector('button[aria-label="Más información"]')),
            groupLabels: [...leaders.querySelectorAll('p[id^="leaders-"]')].map((p) => [p.textContent, parseFloat(getComputedStyle(p).fontSize), getComputedStyle(p).textTransform]),
            chips: [...main.querySelectorAll('ul[aria-label="Datos de la comparación"] li')].map((li) => li.textContent),
            order: [box(main.querySelector('section[aria-labelledby="compared-scenarios"]')).top, box(conclusion).top],
            readingAlert: main.innerText.includes('Para leer con cuidado') || /distinta cantidad de rondas/i.test(main.innerText),
            text: main.innerText,
          };
        });
        // Nothing scrolls sideways, and no text spills out of its box.
        if (process.env.MEASURE) console.log(`MEASURE ${at}: tarjetas ${m.scenarioFrames.map((f) => f.height).join('/')}px; líder ${m.leadersHeight}px; rangos ${m.rangesHeight}px`);
        if (process.env.MEASURE === 'only') { await context.close(); continue; }
        assert.ok(m.overflow <= 0, `${at}: the page scrolls sideways by ${m.overflow}px`);
        assert.ok(m.spill <= 0, `${at}: a box spills by ${m.spill}px: ${m.spillers.join('; ')}`);
        // Header: the name, then only chips; no sentence and no «Modificar la selección».
        assert.equal(m.headings.filter((h) => h.level === 1).length, 1, `${at}: one h1`);
        const h1 = m.headings.find((h) => h.level === 1);
        assert.deepEqual([h1.size, h1.weight], [24, '600']);
        assert.equal(h1.text, saved ? 'Compresora vs gasoducto' : NAMES.slice(0, count).join(' vs '));
        assert.deepEqual(m.chips, [saved ? 'Creada el 1 de dic de 2026' : 'Sin guardar', `${count} escenarios`, '2 versiones', 'Demo - Cuenca Neuquina']);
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
        assert.ok(Math.max(...m.cards.map((c) => c.height)) - Math.min(...m.cards.map((c) => c.height)) <= 1, `${at}: cards differ in height`);
        for (const card of m.cards) {
          assert.match(card.text, /Versión: Versión [AB]\nSimulación del 01\/12\/2026\n((5|10) rondas|Determinista)/, `${at}: card detail`);
          assert.doesNotMatch(card.text, /Demo Admin|demo@/, `${at}: the card names a user`);
        }
        const stale = saved ? 'Anterior a un cambio al guardar' : 'Anterior a un cambio del escenario';
        const fresh = saved ? 'Al día al guardar' : 'Simulación al día';
        assert.match(m.cards[1].text, new RegExp(stale), `${at}: the stale one says so on its card`);
        // A saved comparison shows no chip for an up-to-date simulation (it says it to a screen reader and in the card's title); the unsaved one and the stale one keep theirs.
        assert.deepEqual(m.scenarioFrames.map((f) => f.chip), m.scenarioFrames.map((_, i) => !(saved && i !== 1)), `${at}: which cards wear a chip`);
        if (saved) {
          assert.ok(m.scenarioFrames.filter((_, i) => i !== 1).every((f) => f.title === 'Al día al guardar' && /^Al día al guardar\./.test(f.srText)), `${at}: the words for a screen reader`);
          assert.doesNotMatch(m.cards[0].text.replace(/\s+/g, ' '), /Anterior a un cambio/);
        } else assert.match(m.cards[0].text, new RegExp(fresh), `${at}: an up-to-date one says so`);
        // The «Para leer con cuidado» alert is gone: its warnings (here, different round counts) show nowhere; the cards come right before the conclusion.
        assert.equal(m.readingAlert, false, `${at}: the reading alert is still on the screen`);
        assert.ok(m.order[0] < m.order[1], `${at}: cards, conclusion ${m.order}`);
        // The conclusion: three equal boxes, 14px labels and 24/600 figures; «No se puede calcular» instead of the technical words.
        assert.equal(m.figures.length, 3);
        assert.ok(m.figures.every((f) => f.label === 14 && f.value[0] === 24 && f.value[1] === '600'), `${at}: ${JSON.stringify(m.figures)}`);
        assert.ok(Math.max(...m.figures.map((f) => f.width)) - Math.min(...m.figures.map((f) => f.width)) <= 1, `${at}: unequal boxes`);
        assert.match(m.figures[0].text, /más que el segundo, Ampliación del gasoducto/);
        // «Mejor por VAN» with its check, beside «CONCLUSIÓN»; the winner's colour frames the whole card (1px border and a 4px bar
        // inside the padding, the content not moved) and the VAN box; TIR and recupero stay neutral; no gradient.
        assert.ok(m.bestChip?.icon, `${at}: the «Mejor por VAN» chip and its check`);
        assert.equal(m.bestChip.kickerText, 'Conclusión');
        if (width >= 768) assert.ok(Math.abs(m.bestChip.top - m.bestChip.kicker) <= 4, `${at}: the chip is beside «CONCLUSIÓN»`);
        assert.notEqual(m.figures[0].border, m.figures[1].border, `${at}: the VAN box wears the winner's colour`);
        assert.equal(m.figures[1].border, m.figures[2].border, `${at}: TIR and recupero are neutral`);
        assert.equal(m.figures[0].border, m.cardBorder, `${at}: the card is framed in the winner's colour`);
        assert.equal(m.cardBorderWidth, '1px');
        assert.deepEqual([m.cardBar.width, m.cardBar.left, m.cardBar.position], ['4px', '0px', 'absolute'], `${at}: the 4px side bar ${JSON.stringify(m.cardBar)}`);
        assert.equal(m.cardBar.color, m.cardBorder, `${at}: the bar is the same colour as the frame`);
        assert.equal(m.cardBar.h2Left, 25, `${at}: the bar does not move the content (padding 24 + border 1): ${m.cardBar.h2Left}`);
        assert.ok(m.figures.every((f) => f.borderWidth === '1px' && f.shadow === 'none' && f.image === 'none'), `${at}: ${JSON.stringify(m.figures)}`);
        assert.ok(contrast(m.figures[0].border, 'rgb(255, 255, 255)') >= 3, `${at}: the winner's border is under 3:1 (${m.figures[0].border})`);
        // The detail of the VAN: compact like the figure, the difference in semibold.
        assert.match(m.figures[0].text, /USD[\s\u00a0][\d.,]+([\s\u00a0]M)? más que el segundo/, `${at}: compact difference`);
        assert.doesNotMatch(m.figures[0].text, /,\d\d más que/, `${at}: no cents in the difference`);
        assert.deepEqual(m.strongWeights, ['600'], `${at}: the difference is semibold`);
        // Every scenario card: 1px frame and soft tint of its own colour (all of the up-to-eight pass 3:1), marker and name kept, no shadow change.
        assert.equal(m.scenarioFrames.length, count);
        assert.equal(new Set(m.scenarioFrames.map((f) => f.border)).size, count, `${at}: each card has its own colour`);
        for (const f of m.scenarioFrames) {
          assert.equal(f.width, '1px');
          assert.ok(contrast(f.border, 'rgb(255, 255, 255)') >= 3, `${at}: card border under 3:1 (${f.border})`);
          assert.notEqual(f.bg, 'rgb(255, 255, 255)', `${at}: the card is tinted`);
          assert.ok(f.marker && f.name, `${at}: marker and name stay`);
          assert.equal(f.image, 'none');
        }
        // The second one has no TIR and the third one never recovers: the count is of the scenarios with a value.
        assert.match(m.figures[1].text, count === 2 ? /El único escenario con valor/ : new RegExp(`El mejor de ${count - 1} escenarios con valor`));
        assert.match(m.figures[2].text, count === 2 ? /El mejor de 2 escenarios$/ : new RegExp(`El mejor de ${count - 1} escenarios con valor`));
        assert.match(m.text, /No hay un ganador general: el sistema no pondera un indicador contra otro\./);
        assert.match(m.text, /No se puede calcular/);
        assert.doesNotMatch(m.text, /Flujo no convencional|Sin cambio de signo|Falla numérica/);
        // 44px controls under 768px in the new top of the screen (the «volver» is the only one).
        if (width < 768) assert.ok(m.controls.every((c) => c.height >= 44), `${at}: ${JSON.stringify(m.controls)}`);
        // «Diferencias contra»: under the cards and above the conclusion, the best of each indicator first, then every scenario.
        assert.equal(m.select.label, 'Diferencias contra');
        assert.equal(m.select.value, 'best');
        assert.deepEqual(m.select.options, ['El mejor de cada indicador', ...NAMES.slice(0, count)]);
        assert.ok(Math.max(...m.cards.map((c) => c.y + c.height)) < m.select.top && m.select.top < m.order[1], `${at}: the selector is between the cards and the conclusion`);
        assert.doesNotMatch(m.cards.map((c) => c.text).join('\n'), /\nBase\n|^Base$/m, `${at}: no card is the base at first`);
        // Conclusion, VAN box, leaders, pros and cons, the range of each indicator, the other economic indicators, then what was there.
        const tops = [m.order[1], m.npvTop, m.leadersTop, m.prosTop, m.rangesTop, m.bottlenecksTop, m.chainTop, m.evolutionTop, m.moreTop, m.reportsTop];
        assert.ok(tops.every((top, i) => !i || top > tops[i - 1]), `${at}: section order ${tops}`);
        // Nothing twice: the ranking card is gone, the VAN has one box and no range of its own, the bars are gone, h2s are unique.
        assert.doesNotMatch(m.text, /Ranking por valor generado/);
        assert.deepEqual(m.headings.filter((h) => /^(Indicadores clave|Más indicadores|Lo más importante)$/.test(h.text)), [], `${at}: an old section is still there`);
        // The backend's findings are not shown: no «flujo no convencional», no «datos insuficientes», no second wording of a node.
        assert.doesNotMatch(m.text, /flujo no convencional|datos insuficientes|solo está en/i, `${at}: a finding's text`);
        // One minus sign for the whole screen.
        assert.doesNotMatch(m.text, /(^|\s)-\s?(USD|\d)|USD -/m, `${at}: a hyphen as a minus`);
        for (const title of ['Ventajas y desventajas', 'Rango de cada indicador', 'Potenciales cuellos de botella', 'Dónde se limita la cadena de valor', 'Evolución año por año',
          'Más indicadores económicos', 'Reportes detallados']) {
          assert.deepEqual(m.headings.filter((h) => h.text === title).map((h) => [h.level, h.size]), [[2, 18]], `${at}: ${title}`);
        }
        assert.equal(m.headings.filter((h) => h.text === 'Valor que genera (VAN)').length, 1, `${at}: one VAN heading`);
        assert.equal(m.headings.find((h) => h.text === 'Valor que genera (VAN)').level, 2);
        const h2s = m.headings.filter((h) => h.level === 2).map((h) => h.text);
        assert.equal(new Set(h2s).size, h2s.length, `${at}: a repeated h2 ${h2s}`);
        assert.equal(m.headings.find((h) => h.text === 'Líder por indicador')?.size, 18);
        // The VAN box: one row per scenario by VAN, with position, «Mejor en N», the range and the difference to the best.
        assert.equal(m.npvRows.length, count);
        m.npvRows.forEach((row, i) => assert.match(row.text, new RegExp(`^${i + 1}\\.º\\n${NAMES[i]}\\n`), `${at}: row ${i}`));
        assert.match(m.npvRows[0].text, /Mejor en \d+ indicador/);
        assert.match(m.npvRows[0].text, /El mejor/);
        assert.match(m.npvRows[1].text, /−USD 210 M/);
        assert.ok(m.npvRows.every((r) => r.plot), `${at}: every row has its range`);
        // No line between one scenario and the next: an even 12px above and below each row tells them apart.
        assert.deepEqual([...new Set(m.npvRowStyle)], ['0px/0px/12px/12px'], `${at}: the VAN rows: ${m.npvRowStyle}`);
        if (count >= 3) {
          assert.match(m.npvRows[2].text, /Sin variación: una sola ronda/);
          assert.equal(m.npvRows[2].band, false, `${at}: the deterministic one has no band`);
          assert.match(m.npvRows[2].plot, /sin variación \(una sola ronda\)/);
        }
        assert.ok(m.npvRows[0].band, `${at}: the probabilistic one has a band`);
        assert.match(m.legend, /Banda: de P10 a P90 \(8 de cada 10 rondas\)\nLínea: mediana\nForma del escenario: media\nCero/);
        assert.match(m.npvText, /Ver la tabla de valores/);
        assert.doesNotMatch(m.npvText, /5 % en montos/, `${at}: the thresholds are in the «i», not a subtitle`);
        // The subtitles that only said how to read a block are in its «i».
        assert.doesNotMatch(m.npvText, /Ordenados por VAN medio|Diferencias contra/, `${at}: the VAN box's subtitle`);
        assert.doesNotMatch(m.text, /El mejor en cada indicador y su ventaja|contra el otro extremo|Ordenados del mejor al último|Qué parte de lo que le entra/,
          `${at}: a reading subtitle is still shown`);
        // At 320px a name breaks between words, never inside one, and keeps a readable width.
        assert.ok(m.npvRows.every((r) => r.name.column >= 150 && r.name.longestWord < r.name.column - 20), `${at}: names ${JSON.stringify(m.npvRows.map((r) => r.name))}`);
        // «Líder por indicador»: nine rows in order, neutral names, «Sin diferencia relevante» instead of an invented leader.
        assert.deepEqual(m.groupLabels.map((g) => g[0]), ['Económico', 'Operativo']);
        assert.ok(m.groupLabels.every((g) => g[1] === 12 && g[2] === 'uppercase'));
        const LABELS = ['Valor que genera (VAN)', 'Rentabilidad anual (TIR)', 'Recupero de la inversión', 'Inversión inicial (CAPEX)',
          'VAN en rondas adversas (P10)', 'Volumen producido', 'Volumen exportado', 'Pérdidas', 'Paradas'];
        // Indicators without a relevant difference have no row: they go in ONE line at the end of their group (ink-500, 14px).
        const grouped = m.leaderLine.flatMap((l) => l.text.replace('Sin diferencia relevante: ', '').split(', '));
        assert.ok(m.leaderLine.every((l) => l.text.startsWith('Sin diferencia relevante: ') && l.size === 14), `${at}: ${JSON.stringify(m.leaderLine)}`);
        assert.equal(new Set(m.leaderLine.map((l) => l.color)).size, 1);
        assert.deepEqual([...m.leaderRows.map((r) => LABELS.find((l) => r.startsWith(l + ' '))), ...grouped].sort(), [...LABELS].sort(), `${at}: a row and a line, never both or neither`);
        assert.ok(grouped.includes('Volumen exportado') && !grouped.includes('VAN en rondas adversas (P10)'), `${at}: ${grouped}`);
        assert.deepEqual(grouped, LABELS.filter((l) => grouped.includes(l)), `${at}: the grouped names are in the usual order`);
        assert.ok(m.leaderRows.every((r) => !/Sin diferencia relevante/.test(r)), `${at}: an irrelevant indicator has its own row`);
        // From 1280px the columns are shared by every row of a group: the figures line up, right-aligned, and the content is at most 896px wide.
        if (width >= 1280) for (const col of m.leaderCols) {
          const full = col.rows.filter((r) => r.n === 4);
          assert.equal(new Set(full.map((r) => r.leader)).size, 1, `${at}: leader column ${JSON.stringify(full)}`);
          assert.equal(new Set(full.map((r) => r.figRight)).size, 1, `${at}: figures not aligned ${JSON.stringify(full)}`);
          assert.ok(full.every((r) => r.figAlign === 'right'));
          assert.ok(col.width <= 896 && col.rows.every((r) => r.last - r.first <= 896), `${at}: the rows are wider than 896px ${JSON.stringify(col)}`);
        }
        assert.equal(m.leaderRows.length, LABELS.length - grouped.length);
        const present = m.leaderRows.map((r) => LABELS.indexOf(LABELS.find((l) => r.startsWith(l + ' '))));
        assert.deepEqual(present, [...present].sort((x, y) => x - y), `${at}: rows out of order`);
        assert.match(m.leaderRows[0], new RegExp(`^Valor que genera \\(VAN\\) ${NAMES[0]} USD [\\d.,]+( mil)? M \\+USD 210 M contra el segundo$`));
        // An «i» on the P10 row (what it is) and on the operational group (simulator units), nowhere else.
        const rowOf = (label) => m.leaderRows.find((r) => r.startsWith(label + ' '));
        assert.deepEqual(m.leaderInfo, m.leaderRows.map((r) => r.startsWith('VAN en rondas adversas (P10) ')));
        assert.deepEqual(m.groupInfo, [false, true]);
        assert.doesNotMatch(rowOf('VAN en rondas adversas (P10)') ?? '', /%/, `${at}: the P10 is money, never a percent`);
        if (rowOf('Volumen producido')) assert.match(rowOf('Volumen producido'), /M u\./);
        assert.ok(m.leaderRows.every((r) => !/\b(el de (mayor|menor)|más alto|más bajo)\b/.test(r)), `${at}: a label that judges`);
        // «Ventajas y desventajas»: one column per scenario, as wide and as tall as the others of its row, stacked on a phone.
        assert.equal(m.prosCols.length, count);
        const prosRows = [...m.prosCols.reduce((all, c) => all.set(c.y, [...(all.get(c.y) ?? []), c]), new Map()).values()];
        assert.ok(prosRows.every((r) => Math.max(...r.map((c) => c.width)) - Math.min(...r.map((c) => c.width)) <= 1
          && Math.max(...r.map((c) => c.height)) - Math.min(...r.map((c) => c.height)) <= 1), `${at}: uneven columns`);
        if (width === 320) assert.equal(prosRows.length, count, `${at}: one column a row`);
        if (width === 1280) assert.equal(prosRows[0].length, Math.min(count, 4), `${at}: columns in the first row`);
        assert.ok(m.prosCols.every((c) => JSON.stringify(c.labels) === JSON.stringify([['A favor', 12, 'uppercase'], ['En contra', 12, 'uppercase']])), `${at}: group labels`);
        // The first one leads the VAN against the last; the last one trails it against the best. Neutral names, thresholds in the «i».
        assert.match(m.prosCols[0].favor, /Valor que genera \(VAN\)\nUSD [\d.,]+( mil)? M\n\+USD [\d.,]+ M\ncontra el último/);
        assert.match(m.prosCols[count - 1].contra, /Valor que genera \(VAN\)\n.*\n−USD [\d.,]+ M\ncontra el mejor/);
        assert.doesNotMatch(m.prosText, /\b(más|menos|mayor|menor)\b|5 % en montos/i, `${at}: a judging label or the thresholds as text`);
        assert.ok(m.prosInfo, `${at}: the thresholds' «i»`);
        // Without a value: listed apart, neither for nor against.
        assert.match(m.prosCols[1].text, /Rentabilidad anual \(TIR\): No se puede calcular/);
        assert.doesNotMatch(m.prosCols[1].favor + m.prosCols[1].contra, /Rentabilidad anual/);
        if (count >= 3) assert.match(m.prosCols[2].text, /Recupero de la inversión: No se recupera en el horizonte/);
        if (count === 8) assert.ok(m.prosCols.some((c) => /Sin ventajas relevantes/.test(c.text)) && m.prosCols.some((c) => /Sin desventajas relevantes/.test(c.text)),
          `${at}: a scenario in the middle says it has nothing relevant`);
        // The range of each indicator: every headline indicator but the VAN, once, in two groups that are not headings.
        assert.deepEqual(m.rangeBoxes.map((b) => b.title), ['Rentabilidad anual (TIR)', 'Recupero de la inversión', 'Inversión inicial (CAPEX)',
          'Volumen producido', 'Volumen exportado', 'Pérdidas', 'Paradas']);
        assert.ok(m.rangeBoxes.every((b) => b.size === 14 && b.weight === '600' && b.rows === count && b.plots.length === count
          && b.summary === 'Ver la tabla de valores'), `${at}: ${JSON.stringify(m.rangeBoxes.map((b) => [b.title, b.size, b.rows, b.plots.length]))}`);
        assert.deepEqual(m.rangeGroups, [['Económico', 12, false], ['Operativo', 12, true]]);
        assert.ok(!m.headings.some((h) => /^(Económico|Operativo)$/.test(h.text) || m.rangeBoxes.some((b) => b.title === h.text)), `${at}: a group or a box is a heading`);
        // Boxes side by side are as tall as each other.
        const boxRows = [...m.rangeBoxes.reduce((all, b) => all.set(b.y, [...(all.get(b.y) ?? []), b.height]), new Map()).values()];
        assert.ok(boxRows.every((h) => Math.max(...h) - Math.min(...h) <= 1), `${at}: uneven boxes ${JSON.stringify(boxRows)}`);
        if (width === 1280) assert.ok(boxRows.some((h) => h.length === 2), `${at}: two boxes a row`);
        if (width === 320) assert.ok(boxRows.every((h) => h.length === 1), `${at}: one box a row`);
        // No line between one scenario's row and the next: the rows are told apart by an even vertical spacing.
        assert.ok(m.rangeRowBorders.every((w) => w === '0px'), `${at}: a row has a border ${m.rangeRowBorders}`);
        assert.deepEqual([...new Set(m.rangeRowPadding)], ['12px/12px'], `${at}: the rows' vertical spacing is not uniform`);
        const [irrBox, paybackBox] = m.rangeBoxes;
        assert.match(irrBox.text, /No se puede calcular/);
        assert.match(paybackBox.text, /Media de 7 de 10 rondas/);
        assert.match(paybackBox.text, /salen solo de las rondas que recuperan la inversión/);
        if (count >= 3) {
          assert.match(paybackBox.text, /No se recupera en el horizonte/);
          assert.match(irrBox.plots.find((l) => l.startsWith(NAMES[2])), /sin variación \(una sola ronda\)/, `${at}: the deterministic one has no band`);
        }
        assert.match(m.rangeBoxes[3].text, /M u\./);
        assert.doesNotMatch(m.rangesText, /Diferencias contra/);
        // The payback's band note explains the chart, so it stays under it (asserted above).
        // «Más indicadores económicos»: one row per scenario, one column per indicator, value and difference.
        assert.deepEqual(m.moreHeader, ['Escenario', 'Retorno sobre la inversión (ROI)', 'Retorno anual sobre el capital (ROE)', 'Recupero descontado',
          'Costos operativos (OPEX)', 'Ingresos', 'Flujo de caja neto']);
        assert.ok(Math.max(...m.moreHeaderBottoms) - Math.min(...m.moreHeaderBottoms) <= 1, `${at}: the headers do not share a line ${m.moreHeaderBottoms}`);
        assert.equal(m.moreRows.length, count);
        assert.match(m.moreRows[0], new RegExp(`^${NAMES[0]} .*El mejor`));
        assert.match(m.moreRows[1], /Sin inversión/);
        // «Dónde se limita la cadena de valor»: a row per scenario, the eight stages in order, one column each from 1280px.
        const STAGES = ['Producción', 'Recolección', 'Tratamiento', 'Transporte', 'Compresión', 'Licuefacción', 'Despacho', 'Buques'];
        assert.equal(m.lanes.length, count);
        assert.deepEqual(m.lanes.map((l) => l.name), NAMES.slice(0, count));
        assert.ok(m.lanes.every((l) => l.nameSize === 16), `${at}: the scenario's name is a 16px h3`);
        assert.ok(m.lanes.every((l) => JSON.stringify(l.stages.map((s) => s.label)) === JSON.stringify(STAGES)), `${at}: stages`);
        if (width === 1280) {
          assert.deepEqual(m.stageHeader, STAGES, `${at}: the stage names above the columns`);
          assert.ok(m.lanes.every((l) => new Set(l.stages.map((s) => s.y)).size === 1), `${at}: the stages are not one row`);
          // The columns line up from one scenario to the next.
          assert.ok(m.lanes.every((l) => JSON.stringify(l.stages.map((s) => s.x)) === JSON.stringify(m.lanes[0].stages.map((s) => s.x))), `${at}: columns misaligned`);
          assert.ok(m.lanes.every((l) => l.stages.every((s) => !s.labelVisible)), `${at}: the stage names repeat in every row`);
          // Every single box of a row is as tall as the others (a stacked stage shares the height).
          if (!process.env.MEASURE_ONLY) assert.ok(m.lanes.every((l) => Math.max(...l.single) - Math.min(...l.single) <= 1), `${at}: uneven boxes ${JSON.stringify(m.lanes.map((l) => l.single))}`);
          // No cell stretches to its row: the stage with two pipelines is taller than the one with a single box.
          assert.ok(m.lanes.every((l) => l.stages.find((s) => s.label === 'Transporte').height > l.stages.find((s) => s.label === 'Producción').height + 100),
            `${at}: a cell is stretched`);
        } else {
          assert.deepEqual(m.stageHeader, [], `${at}: no stage row when the stages are stacked`);
          assert.ok(m.lanes.every((l) => l.stages.every((s) => s.labelVisible && s.labelSize === 12)), `${at}: each stage names itself`);
          if (width === 320) assert.ok(m.lanes.every((l) => new Set(l.stages.map((s) => s.x)).size === 1), `${at}: one stage a row`);
        }
        for (const [i, lane] of m.lanes.entries()) {
          const stage = (label) => lane.stages.find((s) => s.label === label);
          assert.equal(stage('Transporte').boxes.length, 2, `${at}: two pipelines stacked`);
          assert.equal(stage('Compresión').dash, 'No tiene compresión', `${at}: an empty stage keeps its place, dashed`);
          assert.equal(stage('Despacho').boxes.length, 2);
          assert.match(stage('Despacho').boxes.find((b) => b.startsWith('Consumo industrial')), /Capacidad\s*No aplica/, `${at}: input 0`);
          assert.match(stage('Despacho').titles.find((t) => t.startsWith('Consumo industrial')), /\nPérdida: No hay dato(\n|$)/, `${at}: the loss with no input is in its title`);
          // Exactly one «Mayor uso» per scenario (the land plant at 100 % in the even ones, the first pipeline at 90 % in the odd ones), and no «Mayor pérdida».
          assert.equal(lane.top, 1, `${at}: lane ${i} has ${lane.top} «Mayor uso»`);
          assert.equal(lane.topLoss, 0, `${at}: lane ${i} still has «Mayor pérdida»`);
          if (i % 2 === 0) {
            assert.match(stage('Licuefacción').boxes[0], /Mayor uso/);
            assert.match(lane.summary, /^Mayor uso de capacidad en Planta de licuefacción Bahía Blanca: 100,0 %\.$/);
          } else {
            assert.match(stage('Transporte').boxes[0], /Mayor uso/);
            assert.match(lane.summary, /^Mayor uso de capacidad en Gasoducto Perito Moreno: 90,0 %\.$/);
          }
          // The loss of each node is in its title and in its accessible name, with the figure the box used to show.
          const loss = `${(3 + i * 0.4).toFixed(1).replace('.', ',')} %`;
          assert.ok(stage('Transporte').titles[0].replace(/[\u00a0\u202f]/g, ' ').split('\n').includes(`Pérdida: ${loss} de lo que le entra`), `${at}: lane ${i} title ${JSON.stringify(stage('Transporte').titles[0])}`);
          assert.ok(lane.sr.every((t) => /^Pérdida: .+\.$/.test(t.replace(/[\u00a0\u202f]/g, ' '))), `${at}: lane ${i} a box without its loss for a screen reader`);
          assert.ok(lane.sr.some((t) => t.replace(/[\u00a0\u202f]/g, ' ') === `Pérdida: ${loss} de lo que le entra.`), `${at}: lane ${i} screen-reader loss`);
          assert.ok(lane.sizes.every((box) => box.every((size) => size === 12)), `${at}: lane ${i} text is not 12px ${JSON.stringify(lane.sizes)}`);
          assert.ok(lane.tiles.every((t) => t && t !== 'Nodo'), `${at}: a box without its type in words`);
          // A node of some chains: a short caption under it, who has it in its tooltip.
          if (count > 1) {
            const partOf = Math.ceil(count / 2) - (i % 2 && count % 2 ? 1 : 0);
            if (partOf === 1) assert.doesNotMatch(stage('Licuefacción').boxes[0], /Solo en este escenario|En \d+ de \d+ escenarios/, `${at}: lane ${i} no caption when only here`);
            else assert.match(stage('Licuefacción').boxes[0], new RegExp(`En ${partOf} de ${count} escenarios`), `${at}: lane ${i} caption`);
            assert.match(stage('Licuefacción').titles[0], /Solo en la cadena de «/, `${at}: who has it, in the tooltip`);
          }
          assert.doesNotMatch(stage('Licuefacción').boxes[0], /Solo en la cadena/, `${at}: the long note is not shown`);
          assert.match(stage('Transporte').boxes[0], /Capacidad\s*\d+,\d %/, `${at}: one decimal`);
          assert.doesNotMatch(lane.byName['Pozos Fortín de Piedra'].text, /Pérdida/, `${at}: the loss is not on the box`);
        }
        // Phase 2a: loss and capacity in every box, «Saturado» where the use reaches 95 %, and a box the same size whatever it says.
        for (const [i, lane] of m.lanes.entries()) {
          const node = (name) => lane.byName[name];
          assert.ok(Object.values(lane.byName).every((b) => !/Pérdida/.test(b.text) && /Capacidad\s*\S/.test(b.text)), `${at}: a box without its capacity line, or with a loss line`);
          // A 4px bar under every capacity line on a 0–100 % scale: empty where there is no measured figure.
          assert.deepEqual(Object.values(lane.bars).map((b) => b.length), Object.values(lane.bars).map(() => 1), `${at}: lane ${i} one bar per box`);
          assert.ok(Object.values(lane.bars).every(([b]) => b.height === 4), `${at}: lane ${i} bars are not 4px`);
          assert.deepEqual([lane.bars['Pozos Fortín de Piedra'][0].fill, lane.bars['Red de recolección Añelo'][0].fill, lane.bars['Gasoducto Perito Moreno'][0].fill],
            [0, 60, i % 2 ? 90 : 98], `${at}: lane ${i} bar fills`);
          // The fill is never the grey of its track: brand green, and the warn amber when the node is «Saturado».
          const fill = (name) => lane.bars[name][0];
          assert.notEqual(fill('Red de recolección Añelo').colour, fill('Red de recolección Añelo').track, `${at}: lane ${i} fill as grey as its track`);
          assert.notEqual(fill('Gasoducto Perito Moreno').colour, fill('Red de recolección Añelo').colour, `${at}: lane ${i} saturated bar not warn`);
          if (i % 2) assert.equal(fill('Gasoducto Perito Moreno').colour, fill('Red de recolección Añelo').colour, `${at}: lane ${i} unsaturated bar not brand`);
          else assert.equal(fill('Gasoducto Perito Moreno').colour, fill('Planta de licuefacción Bahía Blanca').colour, `${at}: lane ${i} saturated bars differ`);
          assert.match(node('Pozos Fortín de Piedra').text, /Capacidad\s*No aplica/);
          assert.match(node('Buques metaneros').text, /Capacidad\s*No aplica/);
          assert.match(node('Red de recolección Añelo').text, /Capacidad\s*60,0 %/);
          assert.match(node('Gasoducto Perito Moreno').text, i % 2 ? /Capacidad\s*90,0 %/ : /Capacidad\s*98,0 %/);
          assert.equal(node('Gasoducto Perito Moreno').saturated, i % 2 === 0, `${at}: lane ${i} «Saturado» from 95 %`);
          assert.match(node('Planta de tratamiento Tratayén').text, i === 1 ? /Capacidad\s*Sin dato/ : /Capacidad\s*78,0 %/);
          assert.match(node('Gasoducto dedicado a San Antonio Este').text, i === 0 ? /Capacidad\s*Sin capacidad/ : /Capacidad\s*40,0 %/);
          if (i % 2 === 0) assert.ok(node('Planta de licuefacción Bahía Blanca').saturated && /Mayor uso/.test(node('Planta de licuefacción Bahía Blanca').text),
            `${at}: both chips on one box`);
          assert.deepEqual(lane.notes, i === 1 ? ['«Sin dato» en capacidad: esta simulación es anterior a este dato. Volvé a simular para verlo.'] : [],
            `${at}: the «Sin dato» help, once and only where it applies`);
          // Same size whatever the box says: the chips' row and the figures are as tall in every box, and nothing pokes out.
          // Chips on the border, out of the flow: they add no height (a box with a chip is as tall as one without) and never cover the name.
          assert.ok(lane.chips.length >= 1, `${at}: lane ${i} has no chip`);
          for (const c of lane.chips) {
            assert.equal(c.position, 'absolute', `${at}: «${c.text}» takes room in the flow`);
            assert.ok(c.above >= 6 && c.above <= 12 || c.below >= 6 && c.below <= 12, `${at}: «${c.text}» is not on the border ${JSON.stringify(c)}`);
            assert.ok(c.left >= 0 && c.right >= 0, `${at}: «${c.text}» pokes out of its box sideways ${JSON.stringify(c)}`);
            assert.ok(!c.clipped, `${at}: «${c.text}» is cut ${JSON.stringify(c)}`);
          }
          if (!process.env.MEASURE_ONLY) assert.deepEqual([...new Set(lane.chips.map((c) => c.height))], [lane.byName['Pozos Fortín de Piedra'].height], `${at}: a box with a chip is taller than one without`);
          // Label left, value right: the single line of data, «Capacidad» and its value, on one line while the box has the room (the column of
          // eight, from 1280px, is too narrow for both: the value goes right under the label, still on the right).
          assert.deepEqual(lane.lines['Red de recolección Añelo'].map((g) => g <= 3), [width < 1280], `${at}: lane ${i} figures on one line ${JSON.stringify(lane.lines['Red de recolección Añelo'])}`);
          // The caption follows the last figure closely and the box keeps its minimum height.
          for (const c of lane.captions) assert.ok(c.gap <= 8, `${at}: the caption is ${c.gap}px under the figures`);
          assert.ok(lane.figureSpill <= 0.5, `${at}: lane ${i}: a figure pokes out of its box by ${lane.figureSpill}px`);
        }
        // Every node box of the screen and every empty stage are one height (the fixed minimum of the layout).
        const boxHeights = new Set(m.lanes.flatMap((l) => l.heights));
        const dashHeights = new Set(m.lanes.flatMap((l) => l.stages.map((s) => s.dashHeight).filter((h) => h != null)));
        heightsEqual(`${at}: box heights`, [...boxHeights], [HEIGHT.capacity[width]]);
        heightsEqual(`${at}: an empty stage is not as tall as a box`, [...dashHeights], [...boxHeights]);
        if (width < 1280 && !process.env.MEASURE_ONLY) for (const name of ['Gasoducto Perito Moreno', 'Gasoducto dedicado a San Antonio Este']) {
          assert.equal(new Set(m.lanes.map((l) => l.byName[name].height)).size, 1, `${at}: «${name}» changes size: ${m.lanes.map((l) => l.byName[name].height)}`);
        }
        // «Evolución año por año»: four tabs, the legend, the names at the end of the lines (from a wide chart) without overlapping.
        assert.deepEqual(m.evolution.tabs.map((t) => t[0]), ['Recupero de la inversión', 'Flujo de caja anual', 'Volumen producido', 'Volumen exportado']);
        assert.deepEqual(m.evolution.tabs.map((t) => t[1]), ['true', 'false', 'false', 'false']);
        if (width < 768) assert.ok(m.evolution.tabs.every((t) => t[2] >= 44), `${at}: tabs ${JSON.stringify(m.evolution.tabs)}`);
        assert.deepEqual(m.evolution.legend, NAMES.slice(0, count));
        assert.match(m.evolution.text, /Donde la línea cruza el cero, se recuperó lo invertido\./);
        assert.equal(m.evolution.ticks, 12, `${at}: the axis text is 12px`);
        if (width === 1280) {
          assert.ok(m.evolution.labels.length >= count, `${at}: names at the end of the lines`);
          assert.ok(m.evolution.labels.every((l) => l.size === 12 && l.right <= m.evolution.svg.right + 1), `${at}: labels ${JSON.stringify(m.evolution.labels)}`);
          const sorted = [...m.evolution.labels].sort((a, b) => a.top - b.top);
          sorted.forEach((l, i) => { if (i) assert.ok(l.top >= sorted[i - 1].bottom - 1, `${at}: «${l.text}» overlaps «${sorted[i - 1].text}»`); });
        }
        if (width === 320) assert.deepEqual(m.evolution.labels, [], `${at}: no room for the names: the legend says who is who`);
        // «Detalle completo» left: Reportes holds its figures.
        assert.equal(m.hasDetails, false, `${at}: «Detalle completo» is still there`);
        // «Reportes detallados»: four informative cards (nothing to click) and one «Ir a Reportes» link next to the title, to this comparison.
        assert.deepEqual(m.reports.map((r) => r.title), [['Todos los indicadores', 16], ['Flujos por nodo', 16], ['Rondas y semillas', 16], ['Año por año', 16]]);
        assert.ok(m.reports.every((r) => !/Próximamente/.test(r.text) && r.links.length === 0), `${at}: ${JSON.stringify(m.reports)}`);
        assert.deepEqual(m.reportsLinks, [['Ir a Reportes', `/projects/p1/reports/comparisons?comparacion=${saved ? 'c1' : 'sin-guardar'}`]], `${at}: ${JSON.stringify(m.reportsLinks)}`);
        console.log(`  ${at}: ${rows.map((r) => r.length).join('+')} tarjetas por fila; cajas de ${m.figures.map((f) => f.width).join('/')}px; controles ${m.controls.map((c) => `${c.name} ${c.height}px`).join(', ') || 'ninguno'}`);
        await shot(page, `resultado-${saved ? 'guardada' : 'sin-guardar'}-${count}-${width}`);
        if (saved) await sectionShots(page, `resultado-${count}-${width}`);
        else if (count !== 2) await sectionShots(page, `resultado-sin-guardar-${count}-${width}`, ['value-chain', 'year-evolution']);
        // Choosing the second scenario as base: its card says «Base», the differences are measured against it.
        await page.getByLabel('Diferencias contra').selectOption({ label: NAMES[1] });
        const after = await page.evaluate(() => {
          const main = document.querySelector('main');
          const cards = [...main.querySelectorAll('section[aria-labelledby="compared-scenarios"] > ul > li')].map((li) => li.innerText);
          const npv = main.querySelector('section[aria-labelledby="npv-ranking"]');
          const leaders = main.querySelector('section[aria-labelledby="indicator-leaders"]');
          const pros = main.querySelector('section[aria-labelledby="pros-cons"]');
          const ranges = main.querySelector('section[aria-labelledby="indicator-ranges"]');
          const more = main.querySelector('section[aria-labelledby="more-economic"]');
          const clean = (text) => text.replace(/\u00a0|\u202f/g, ' ');
          return { cards,
            prosCols: [...pros.querySelectorAll(':scope > ul > li')].map((li) => clean(li.innerText)), rangesText: clean(ranges.innerText),
            irrRows: [...ranges.querySelector('p[id="range-IRR"]').parentElement.querySelectorAll('ol > li')].map((li) => clean(li.innerText)),
            moreRows: [...more.querySelectorAll('tbody tr')].map((tr) => clean(tr.innerText).replace(/\s+/g, ' ').trim()), moreText: clean(more.innerText), npvRows: [...npv.querySelectorAll('ol > li')].map((li) => li.innerText.replace(/\u00a0/g, ' ')), npvText: npv.innerText.replace(/\u00a0/g, ' '),
            leaderRows: [...leaders.querySelectorAll('ul > li')].map((li) => li.innerText.replace(/\s+/g, ' ').trim()), leadersText: leaders.innerText,
            overflow: document.documentElement.scrollWidth - innerWidth };
        });
        assert.deepEqual(after.cards.map((c) => /\nBase\n/.test(c)), NAMES.slice(0, count).map((_, i) => i === 1), `${at}: the base chip`);
        // The base, now in the «i» of each block.
        const info = async (id) => {
          const button = page.locator(`section[aria-labelledby="${id}"] h2 + span button[aria-label="Más información"]`);
          await button.click();
          const text = (await page.locator(`section[aria-labelledby="${id}"] [role="region"]`).first().innerText()).replace(/\u00a0/g, ' ');
          await page.keyboard.press('Escape');
          return text;
        };
        assert.match(await info('npv-ranking'), new RegExp(`del VAN medio más alto al más bajo, y cada diferencia se mide contra ${NAMES[1]}\\. Una diferencia es relevante desde`));
        assert.match(await info('indicator-leaders'), new RegExp(`su ventaja contra ${NAMES[1]}\\.`));
        assert.match(await info('pros-cons'), new RegExp(`Cada diferencia se mide contra ${NAMES[1]}\\.`));
        assert.match(await info('indicator-ranges'), new RegExp(`cada diferencia se mide contra ${NAMES[1]}\\.`));
        assert.match(after.npvRows[0], /\+USD 210 M/);
        assert.match(after.npvRows[1], /\nBase(\n|$)/);
        assert.doesNotMatch(after.npvRows[0], /El mejor/);
        assert.match(after.leaderRows[0], /\+USD 210 M contra la base$/);
        // The new sections follow the same base.
        assert.match(after.prosCols[1], /Es la base/);
        assert.match(after.prosCols[0], /contra la base/);
        assert.doesNotMatch(after.prosCols.join('\n'), /contra el último|contra el mejor/);
        assert.ok(after.irrRows.some((r) => r.startsWith(NAMES[1]) && /\nBase$/.test(r)) || count < 2, `${at}: the base in a range`);
        assert.match(after.moreText, new RegExp(`Diferencias contra ${NAMES[1]}\\.`));
        assert.match(after.moreRows[0], /\+10 p\.p\./);
        assert.match(after.moreRows[1], /Base/);
        assert.ok(after.overflow <= 0, `${at}: sideways scroll after choosing a base`);
        if (count === 8 || count === 3) await shot(page, `resultado-${saved ? 'guardada' : 'sin-guardar'}-${count}-${width}-base`);
        if (saved) await sectionShots(page, `resultado-${count}-${width}-base`);
        // A tab changes the series, its line and its name in the accessible name of the chart.
        await page.getByRole('button', { name: 'Flujo de caja anual' }).click();
        const tab = await page.evaluate(() => {
          const evolution = document.querySelector('section[aria-labelledby="year-evolution"]');
          return { text: evolution.innerText, chart: evolution.querySelector('svg[role="img"]').getAttribute('aria-label'),
            pressed: [...evolution.querySelectorAll('[role="group"] button')].map((b) => b.getAttribute('aria-pressed')) };
        });
        assert.deepEqual(tab.pressed, ['false', 'true', 'false', 'false']);
        assert.match(tab.text, /Lo que entra o sale de caja cada año/);
        assert.match(tab.chart, /^Flujo de caja anual por año/);
        await page.getByRole('button', { name: 'Volumen producido' }).click();
        assert.equal(await page.locator('section[aria-labelledby="year-evolution"] button[aria-label="Más información"]').count(), 1, `${at}: the «i» of the units`);
        assert.deepEqual(errors, [], at);
        await context.close();
      }
    }
  }
  // Saved comparison where no simulation was stale: no card has a chip, all of one height and no taller than the card of a chip-less content.
  for (const count of [2, 3, 8]) {
    for (const width of [320, 768, 1280]) {
      const at = `${width}px, ${count} escenarios, guardada sin simulaciones anteriores`;
      const heights = {};
      for (const fresh of [false, true]) {
        const { context, page, errors } = await open(width, count, true, { fresh });
        heights[fresh] = await page.evaluate(() => [...document.querySelectorAll('section[aria-labelledby="compared-scenarios"] > ul > li > div')].map((d) => ({
          height: Math.round(d.getBoundingClientRect().height), chip: !!d.querySelector('[role="img"]'), title: d.title, sr: d.querySelector('.sr-only')?.textContent ?? '',
          lastBottom: Math.round(d.lastElementChild.getBoundingClientRect().bottom), last: Math.round(d.getBoundingClientRect().bottom) })));
        assert.deepEqual(errors, [], `${at}: page errors`);
        await context.close();
      }
      assert.ok(heights.true.every((c) => !c.chip && c.title === 'Al día al guardar' && /^Al día al guardar\./.test(c.sr)), `${at}: ${JSON.stringify(heights.true)}`);
      assert.equal(heights.false.filter((c) => c.chip).length, 1, `${at}: only the stale one keeps its chip`);
      assert.equal(new Set(heights.true.map((c) => c.height)).size, 1, `${at}: cards of different height without chip`);
      assert.equal(new Set(heights.false.map((c) => c.height)).size, 1, `${at}: cards of different height with a chip`);
      if (width >= 768 && count <= 3) assert.ok(heights.true[0].height < heights.false[0].height, `${at}: the card did not shrink without a chip`);
      console.log(`  ${at}: tarjetas de ${heights.true[0].height}px sin chip, de ${heights.false[0].height}px con un chip en una`);
    }
  }
  // «Potenciales cuellos de botella» before the chain, and the chain collapsed until it is opened (with the keyboard too).
  for (const count of [2, 3, 8]) {
    for (const width of [320, 768, 1280]) {
      const at = `${width}px, ${count} escenarios, cuellos de botella`;
      const { context, page, errors } = await open(width, count, true, { collapsed: true });
      const m = await page.evaluate(() => {
        const main = document.querySelector('main');
        const box = (el) => el.getBoundingClientRect();
        const section = main.querySelector('section[aria-labelledby="bottlenecks"]');
        const chain = main.querySelector('section[aria-labelledby="value-chain"]');
        const button = chain.querySelector('h2 > button');
        const body = document.getElementById(button.getAttribute('aria-controls'));
        const h2s = [...main.querySelectorAll('h2')].map((el) => el.textContent.trim());
        return {
          overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
          h2s, h2Size: parseFloat(getComputedStyle(section.querySelector('h2')).fontSize),
          topBefore: box(section).bottom <= box(chain).top + 1,
          info: !!section.querySelector('h2 + div button, h2 ~ div button, button[aria-label*="información"]') || section.querySelectorAll('button').length,
          help: section.querySelector('button[aria-expanded]')?.getAttribute('aria-label') ?? null,
          button: { expanded: button.getAttribute('aria-expanded'), controls: !!body, hidden: body?.hidden, shown: body ? body.getClientRects().length > 0 : null,
            height: Math.round(box(button).height), tag: button.parentElement.tagName, info: !!chain.querySelector('h2 ~ div button, h2 + * button, button[aria-label*="información"]') },
          lanes: [...section.querySelectorAll(':scope > div > ul > li')].map((li) => {
            const groups = [...li.querySelectorAll('ul[aria-label]')].map((ul) => ({
              label: ul.getAttribute('aria-label'), xs: [...new Set([...ul.children].map((c) => Math.round(box(c).left)))],
              heights: [...new Set([...ul.children].map((c) => Math.round(box(c).height)))], width: Math.round(box(ul).width),
              cards: [...ul.children].map((c) => ({ text: c.innerText.replace(/ /g, ' '), title: c.firstElementChild.title, bar: Math.round(box(c.querySelector('[aria-hidden="true"]')).height),
                fill: Math.round(box(c.querySelector('[aria-hidden="true"] > div')).width / box(c.querySelector('[aria-hidden="true"]')).width * 100),
                border: getComputedStyle(c.firstElementChild).borderTopColor, bg: getComputedStyle(c.firstElementChild).backgroundColor,
                width: Math.round(box(c).width), top: Math.round(box(c).top) })) }));
            return { name: li.querySelector('h3').textContent.trim(), marker: !!li.querySelector('h3 svg'), text: li.innerText.replace(/ /g, ' '), groups,
              labels: [...li.querySelectorAll('p')].filter((p) => /^(Al límite|Cerca del límite)$/.test(p.textContent)).map((p) => [p.textContent, getComputedStyle(p).textTransform, parseFloat(getComputedStyle(p).fontSize)]) };
          }),
          spill: [...section.querySelectorAll('*')].filter((el) => el.clientWidth > 0 && getComputedStyle(el).overflow !== 'visible' && el.scrollWidth > el.clientWidth + 1
            && !el.className?.toString().includes('line-clamp')).length,
        };
      });
      assert.ok(m.overflow <= 0, `${at}: sideways scroll ${m.overflow}px`);
      assert.equal(m.spill, 0, `${at}: something is cut or pokes out`);
      const i = m.h2s.indexOf('Potenciales cuellos de botella');
      assert.ok(i >= 0 && m.h2s[i + 1] === 'Dónde se limita la cadena de valor', `${at}: titles in order ${m.h2s}`);
      assert.ok(m.topBefore, `${at}: the bottlenecks sit before the chain`);
      assert.equal(m.h2Size, 18, `${at}: the title is a 18px h2`);
      assert.ok(m.help, `${at}: the «i» of the title`);
      // The chain starts collapsed: a button (not a link) in the title, 44px, with the body it controls hidden.
      assert.deepEqual([m.button.expanded, m.button.controls, m.button.hidden, m.button.shown, m.button.tag], ['false', true, true, false, 'H2'], `${at}: ${JSON.stringify(m.button)}`);
      assert.ok(m.button.height >= 44, `${at}: the chain's button is ${m.button.height}px tall`);
      assert.equal(m.lanes.length, count);
      assert.deepEqual(m.lanes.map((l) => l.name), NAMES.slice(0, count));
      assert.ok(m.lanes.every((l) => l.marker), `${at}: a colour marker per scenario`);
      m.lanes.forEach((lane, k) => {
        if (k % 2) { // 90 % and 85 %: nothing reaches 95 %
          assert.match(lane.text, /Ningún nodo llega al 95 % de su capacidad/, `${at}: lane ${k}`);
          assert.deepEqual(lane.groups, [], `${at}: lane ${k} has no group`);
          return;
        }
        assert.deepEqual(lane.groups.map((g) => g.label), ['Al límite', 'Cerca del límite'], `${at}: lane ${k} groups`);
        assert.deepEqual(lane.labels.map((l) => l.slice(1)), [['uppercase', 12], ['uppercase', 12]], `${at}: group titles in label-caps`);
        const [atLimit, near] = lane.groups;
        assert.equal(atLimit.cards.length, 1);
        assert.match(atLimit.cards[0].text, /Planta de licuefacción Bahía Blanca\n+Licuefacción\n+Al límite\n+100,0 %/);
        assert.match(atLimit.cards[0].title, /^Planta de licuefacción Bahía Blanca\nPlanta de licuefacción/);
        assert.match(near.cards[0].text, /Gasoducto Perito Moreno\n+Transporte\n+Cerca del límite\n+98,0 %/);
        assert.deepEqual([atLimit.cards[0].bar, atLimit.cards[0].fill, near.cards[0].bar, near.cards[0].fill], [4, 100, 4, 98], `${at}: the bar is 4px on a 0–100 % scale`);
        assert.notEqual(atLimit.cards[0].border, near.cards[0].border, `${at}: strong and soft tones differ`);
        assert.notEqual(atLimit.cards[0].bg, near.cards[0].bg);
        // One column at 320px; the box fills it.
        if (width === 320) assert.ok([...atLimit.cards, ...near.cards].every((c) => c.width >= atLimit.width - 1), `${at}: one column`);
        assert.ok([atLimit, near].every((g) => g.heights.length === 1), `${at}: boxes of one height`);
      });
      if (m.lanes.length > 1) assert.equal(new Set(m.lanes.filter((_, k) => k % 2 === 0).map((l) => l.groups[0].cards[0].text.length)).size, 1);
      if (count === 3 && width === 1280) await sectionShots(page, 'cuellos-de-botella-3-1280', ['bottlenecks', 'value-chain']);
      // The keyboard: Enter opens, Space closes; the chain is the one that was there (its stages show).
      const toggle = page.getByRole('button', { name: 'Dónde se limita la cadena de valor' });
      await toggle.focus();
      await page.keyboard.press('Enter');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'true', `${at}: Enter opens the chain`);
      assert.ok(await page.locator('section[aria-labelledby="value-chain"] ol').first().isVisible(), `${at}: the stages show`);
      assert.match(await page.locator('section[aria-labelledby="value-chain"]').innerText(), /Pérdida/);
      await page.keyboard.press('Space');
      assert.equal(await toggle.getAttribute('aria-expanded'), 'false', `${at}: Space closes the chain`);
      assert.ok(!(await page.locator('section[aria-labelledby="value-chain"] ol').first().isVisible()));
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }
  // A tie at the top (three scenarios, the same VAN; the first two share a name, so their titles carry the version).
  for (const width of [320, 768, 1280]) {
    const at = `${width}px, 3 escenarios con empate`;
    const { context, page, errors } = await open(width, 3, true, { tie: true });
    const t = await page.evaluate(() => {
      const main = document.querySelector('main');
      const box = (el) => el.getBoundingClientRect();
      const conclusion = main.querySelector('section[aria-labelledby="comparison-conclusion"]');
      const ids = ['compared-scenarios', 'comparison-conclusion', 'npv-ranking', 'indicator-leaders', 'pros-cons', 'indicator-ranges', 'bottlenecks', 'value-chain',
        'year-evolution', 'more-economic', 'detailed-reports'];
      return {
        overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
        h2: conclusion.querySelector('h2').textContent.trim(),
        conclusionText: conclusion.innerText.replace(/ /g, ' '),
        figures: [...conclusion.querySelectorAll('dl > div')].map((d) => ({ width: Math.round(box(d).width), border: getComputedStyle(d).borderTopColor,
          value: [parseFloat(getComputedStyle(d.querySelector('dd')).fontSize), getComputedStyle(d.querySelector('dd')).fontWeight], text: d.innerText.replace(/ /g, ' ') })),
        cardBorder: getComputedStyle(conclusion.firstElementChild).borderTopColor,
        cardBarContent: getComputedStyle(conclusion.firstElementChild, '::before').content,
        marker: !!conclusion.querySelector('h2 svg'),
        cards: [...main.querySelectorAll('section[aria-labelledby="compared-scenarios"] > ul > li')].map((li) => ({ text: li.innerText, height: Math.round(box(li).height) })),
        tops: ids.map((id) => Math.round(box(main.querySelector(`section[aria-labelledby="${id}"]`)).top)),
        levels: [...main.querySelectorAll('h1, h2, h3')].map((el) => Number(el.tagName[1])),
        boxes: [...new Set([...main.querySelectorAll('section[aria-labelledby="value-chain"] ol > li > div, section[aria-labelledby="value-chain"] p.border-dashed')]
          .map((el) => Math.round(box(el).height)))],
      };
    });
    assert.ok(t.overflow <= 0, `${at}: sideways scroll ${t.overflow}px`);
    assert.equal(t.h2, 'Empate en el primer lugar por VAN');
    await shot(page, `resultado-empate-3-${width}`);
    assert.ok(!t.marker, `${at}: a tie wears no scenario's shape`);
    assert.ok(t.cardBarContent === 'none' || t.cardBarContent === 'normal', `${at}: a tie's card has no side bar (${t.cardBarContent})`);
    assert.doesNotMatch(t.conclusionText, /Mejor por VAN/, `${at}: a tie has no «Mejor por VAN»`);
    // Three equal boxes, none in a scenario's colour; the VAN shared, TIR and recupero the best of the tied with who has it.
    assert.equal(t.figures.length, 3);
    assert.ok(Math.max(...t.figures.map((f) => f.width)) - Math.min(...t.figures.map((f) => f.width)) <= 1, `${at}: unequal boxes`);
    assert.ok(t.figures.every((f) => f.border === t.cardBorder && f.value[0] === 24 && f.value[1] === '600'), `${at}: ${JSON.stringify(t.figures)}`);
    assert.match(t.figures[0].text, /Versión A · Planta compresora nueva, Versión B · Planta compresora nueva y Exportación por FLNG generan el mismo valor\./);
    assert.match(t.figures[1].text, /Versión A · Planta compresora nueva: el mejor de 2 escenarios con valor/);
    assert.match(t.figures[2].text, /Versión A · Planta compresora nueva: el mejor de 2 escenarios con valor/);
    // The cards: no «Versión» line where the title says it, and one height.
    assert.doesNotMatch(t.cards[0].text, /Versión: /);
    assert.doesNotMatch(t.cards[1].text, /Versión: /);
    assert.match(t.cards[2].text, /Versión: Versión A/);
    assert.ok(Math.max(...t.cards.map((c) => c.height)) - Math.min(...t.cards.map((c) => c.height)) <= 1, `${at}: cards differ in height`);
    // Sections in order, headings never skip a level, chain cells of one height.
    assert.ok(t.tops.every((top, i) => !i || top > t.tops[i - 1]), `${at}: section order ${t.tops}`);
    t.levels.forEach((level, i) => { if (i) assert.ok(level <= t.levels[i - 1] + 1, `${at}: a heading skips a level`); });
    heightsEqual(`${at}: chain cells`, t.boxes, [HEIGHT.capacity[width]]);
    console.log(`  ${at}: cajas de ${t.figures.map((f) => f.width).join('/')}px`);
    await shot(page, `resultado-empate-3-${width}`);
    assert.deepEqual(errors, [], at);
    await context.close();
  }
  // The last scenario is a simulation from before the capacity figure: it keeps the older box («Pérdida», its bar, «Mayor pérdida», «Pierde más en»,
  // no «Capacidad» line), lower than the boxes of the others; they keep the new one (capacity, «Mayor uso»); all of one height inside each
  // scenario (empty stages too), none stretched; the note says it once; the titles stay in order; no sideways scroll.
  for (const count of [2, 3, 8]) {
    for (const width of [320, 768, 1280]) {
      const at = `${width}px, ${count} escenarios, el último sin dato de capacidad`;
      const { context, page, errors } = await open(width, count, true, { legacy: true });
      const m = await page.evaluate(() => {
        const chain = document.querySelector('main section[aria-labelledby="value-chain"]');
        const main = document.querySelector('main');
        const box = (el) => el.getBoundingClientRect();
        return { overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
          h2s: [...main.querySelectorAll('h2')].map((el) => el.textContent.trim()),
          spill: [...chain.querySelectorAll('dt, dd')].filter((el) => el.getClientRects().length && box(el).right > box(el.closest('ol > li > div')).right).length,
          lanes: [...chain.querySelectorAll(':scope ul > li')].map((li) => ({
            heights: [...new Set([...li.querySelectorAll('ol > li > div, ol > li > p.border-dashed')].map((el) => Math.round(box(el).height)))],
            labels: [...new Set([...li.querySelectorAll('ol > li > div dt')].map((dt) => dt.textContent))],
            bars: [...new Set([...li.querySelectorAll('ol > li > div dl [aria-hidden="true"]')].map((bar) => Math.round(box(bar).height)))],
            chips: [...li.querySelectorAll('ol > li > div > span.absolute')].map((c) => c.textContent),
            summary: li.querySelector('h3 + p').textContent.replace(/\u00a0/g, ' '),
            boxes: li.querySelectorAll('ol > li > div').length,
            note: [...li.querySelectorAll('h3 ~ p')].some((p) => /anterior a este dato/.test(p.textContent)) })) };
      });
      assert.ok(m.overflow <= 0, `${at}: sideways scroll ${m.overflow}px`);
      assert.equal(m.spill, 0, `${at}: a figure pokes out of its box`);
      const i = m.h2s.indexOf('Potenciales cuellos de botella');
      assert.ok(i >= 0 && m.h2s[i + 1] === 'Dónde se limita la cadena de valor', `${at}: titles in order ${m.h2s}`);
      m.lanes.forEach((lane, i) => {
        const legacyLane = i === count - 1;
        heightsEqual(`${at}: lane ${i} heights`, lane.heights, [HEIGHT[legacyLane ? 'loss' : 'capacity'][width]]);
        // One line of data per box: «Capacidad» in the new box, «Pérdida» in the older one (which leaves «Capacidad» out), a 4px bar under it.
        assert.deepEqual(lane.labels, [legacyLane ? 'Pérdida' : 'Capacidad'], `${at}: lane ${i} lines of data`);
        assert.deepEqual(lane.bars, [4], `${at}: lane ${i} bars`);
        if (legacyLane) {
          assert.deepEqual(lane.chips.filter((c) => /^Mayor/.test(c)), ['Mayor pérdida'], `${at}: the older box keeps «Mayor pérdida»`);
          assert.match(lane.summary, /^Pierde más en .+: \d+,\d % de lo que (le|les) entra\.$/);
          assert.ok(lane.note, `${at}: the note of the old simulation`);
        } else {
          assert.deepEqual(lane.chips.filter((c) => /^Mayor/.test(c)), ['Mayor uso'], `${at}: lane ${i} «Mayor uso» only`);
          assert.match(lane.summary, /^Mayor uso de capacidad en .+: \d+,\d %\.$/);
        }
      });
      console.log(`  ${at}: alto con capacidad ${m.lanes[0].heights}px, sin ${m.lanes[count - 1].heights}px`);
      if (count === 3 && width === 1280) await sectionShots(page, 'cadena-sin-capacidad-3-1280', ['value-chain']);
      assert.deepEqual(errors, [], at);
      await context.close();
    }
  }
  console.log('PASS: header with chips, one card per scenario, «Diferencias contra», no «Para leer con cuidado» alert, the conclusion with three equal boxes (also in a tie, with no winner colour), the VAN box with its ranges, «Líder por indicador», «Ventajas y desventajas», the range of each indicator, the value chain with capacity (one decimal, a 0–100 % bar), «Mayor uso» and «Saturado», the loss in the title (and «Pérdida» where a simulation has no capacity), in cells of one height that never stretch, the evolution with its tabs, «Más indicadores económicos», «Potenciales cuellos de botella» before the chain, which starts collapsed and opens with the keyboard, no «Detalle completo», and «Reportes detallados» with one «Ir a Reportes» link; choosing a base changes the differences; nothing twice; no sideways scroll at 320, 768 and 1280px with 2, 3 (with and without a tie) and 8 scenarios.');
} finally {
  await browser.close();
}
