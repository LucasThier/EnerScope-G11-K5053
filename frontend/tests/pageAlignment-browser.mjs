// Every module's title starts at the same left edge: 24px from the fixed sidebar (x=264) from 1280px up, and 24px from
// the window under it, with the subtitle and the content under the title on that edge too, and nothing scrolling
// sideways. Regular pages are capped at 1600px and never centred; the editor's canvas keeps the full width, its header
// and top tool row on the same edge. Like every *-browser.mjs it is NOT part of `npm test`; it starts its own Vite
// (browserHarness.mjs) and mocks the API here:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- pageAlignment
import assert from 'node:assert/strict';
import { projectAccess, scenarioSummary, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const ORG = 'DemoA - Consorcio GNL Neuquina';
const projects = [['p1', 'Demo - Ampliación máxima'], ['p2', 'Otro proyecto']].map(([id, name]) => ({ id, name, organizationId: 'o1', organizationName: ORG, memberCount: 1, lastModified: when, myRole: 'ADMIN' }));
const summary = scenarioSummary('s1', 'v1', 'Escenario base');
const answers = {
  '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
  '/projects': projects,
  '/organizations': [{ id: 'o1', name: ORG }],
  '/projects/p1/access': projectAccess('p1', ['v1']),
  '/projects/p1/versions': [{ id: 'v1', name: 'Base', parentVersionId: null, lastModified: when, createdAt: when, nodes: [] }],
  '/projects/p1/versions/v1/scenarios': [summary],
  '/projects/p1/scenarios/s1': summary,
  '/projects/p1/scenarios/s1/configuration': { token: '1', sourceToken: '1', configuration: null, nodes: [], draft: null, legacyDraft: null, errors: [] },
};

const base = '/projects/p1';
const scenario = `${base}/versions/v1/scenarios/s1`;
const EDITOR = '/editor';
// Reportes has no screen yet (the sidebar lists it as «próximamente»).
const SCREENS = [
  '/app', EDITOR, `${base}/versions`, `${base}/scenario-configurations`, `${base}/simulations`, `${base}/comparisons`,
  `${base}/team`, '/organizations', '/admin/organizations', '/admin/users', '/projects',
  `${scenario}/configuration`, `${scenario}/history`, `${scenario}/results`,
];
const DESKTOP = [1280, 1440, 1512, 1680, 1920];
const OVERFLOW = [320, 375, 768];
/**
 * Known sideways scroll inside a page's own content, as it was before this rule and outside it: the screen is named so
 * that a new one, or this one fixed, shows up.
 */
const KNOWN_OVERFLOW = new Set([`375 ${base}/scenario-configurations`, `320 ${base}/scenario-configurations`]);

const measure = (page) => page.evaluate(() => {
  const h1 = document.querySelector('h1');
  const main = h1.closest('main');
  const header = h1.closest('header');
  const x = (el) => (el ? el.getBoundingClientRect().x : null);
  let block = header.nextElementSibling;
  while (block && block.getBoundingClientRect().width <= 1) block = block.nextElementSibling;
  const editor = Boolean(main.querySelector('[data-canvas-bounds]'));
  const content = editor ? null : main.firstElementChild;
  return {
    h1: x(h1), y: h1.getBoundingClientRect().y,
    subtitle: x(h1.parentElement.querySelector(':scope > h1 ~ p')),
    block: x(editor ? document.querySelector('[data-slot="top-left"] > *') : block),
    editor,
    canvas: editor ? [x(main.querySelector('[data-canvas-bounds]')), main.querySelector('[data-canvas-bounds]').getBoundingClientRect().right] : null,
    content: content && {
      left: x(content), width: content.getBoundingClientRect().width, padding: [getComputedStyle(main).paddingLeft, getComputedStyle(main).paddingRight],
      available: main.clientWidth - 48,
    },
    overflow: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
  };
});

const near = (actual, expected, label) => assert.ok(actual !== null && Math.abs(actual - expected) <= 1, `${label}: x=${actual}, expected ${expected}`);

try {
  for (const width of [...OVERFLOW, ...DESKTOP]) {
    const context = await browser.newContext({ viewport: { width, height: 720 }, reducedMotion: 'reduce' });
    await context.addInitScript((user) => { localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user)); }, user);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      return route.fulfill({ json: { success: true, data: path in answers ? answers[path] : [], message: 'OK' } });
    });
    const edge = width >= 1280 ? 264 : 24;
    const xs = [];
    for (const path of SCREENS) {
      const at = `${width}px, ${path}`;
      await page.goto(APP + path);
      await page.locator('main h1').waitFor();
      await page.getByRole('banner').getByRole('button', { name: /^Proyecto activo:/ }).waitFor();
      await page.waitForLoadState('networkidle');
      assert.equal(new URL(page.url()).pathname, path, `${at}: redirected`);
      const m = await measure(page);
      near(m.h1, edge, `${at}: h1`);
      if (m.subtitle !== null) near(m.subtitle, edge, `${at}: subtitle`);
      // The editor's tool row only moves in from `md`; under it the canvas keeps its 12px inset.
      near(m.block, m.editor && width < 768 ? 12 : edge, `${at}: first block under the title`);
      if (m.editor) {
        assert.deepEqual(m.canvas.map(Math.round), [width >= 1280 ? 240 : 0, width], `${at}: the canvas keeps the full width`);
      } else {
        assert.deepEqual(m.content.padding, ['24px', '24px'], `${at}: padding`);
        near(m.content.left, edge, `${at}: content`);
        near(m.content.width, Math.min(1600, m.content.available), `${at}: content width`);
      }
      if (KNOWN_OVERFLOW.has(`${width} ${path}`)) assert.ok(m.overflow > 0, `${at}: no longer overflows, remove it from KNOWN_OVERFLOW`);
      else assert.ok(m.overflow <= 0, `${at}: scrolls sideways by ${m.overflow}px`);
      if (width === 1280 && path === '/app') assert.deepEqual([Math.round(m.h1), Math.round(m.y)], [264, 96], at);
      xs.push(m.h1);
    }
    assert.ok(Math.max(...xs) - Math.min(...xs) <= 1, `${width}px: the titles do not share one edge ${JSON.stringify(xs)}`);
    console.log(`  ${width}px: h1 en x=${[...new Set(xs.map(Math.round))].join(',')} en ${xs.length} pantallas`);
    assert.deepEqual(errors, [], `${width}px`);
    await context.close();
  }
  console.log('PASS: one left edge for the titles, subtitles and first blocks of every module; content capped at 1600px and not centred; the editor\'s canvas at full width.');
} finally {
  await browser.close();
}
