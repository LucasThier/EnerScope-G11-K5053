// The user guide (public/guia/index.html) and the top bar's question mark that opens it. The guide is one self-contained
// file: it answers 200 as a static file (not the SPA's index.html), is titled «Guía de uso · EnerScope», logs no error and
// asks for nothing outside the app's own origin. The bar's link points at it from 768px and the layout holds at 1280, 768
// and 375px (under 768px the link is in the DOM but not drawn, like the other icons). The real file served by production
// (Cloudflare Pages) is not reachable from here: only Vite's serving of public/ is.
// Like every *-browser.mjs it is NOT part of `npm test`; it starts its own Vite (browserHarness.mjs):
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- guide
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP: base } = await startBrowserApp();
const origin = new URL(base).origin;
const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const when = '2030-01-01T00:00:00Z';
const project = { id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: when, myRole: 'ADMIN' };

/** What a request leaves the app's origin for: `data:` and `blob:` stay inside the page. */
const external = (url) => !/^(?:data|blob|about):/.test(url) && new URL(url).origin !== origin;

try {
  // The guide itself.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    const errors = [];
    const outside = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    const failed = [];
    page.on('response', (answer) => { if (answer.status() >= 400) failed.push(`${answer.status()} ${answer.url()}`); });
    page.on('request', (request) => { if (external(request.url())) outside.push(request.url()); });
    const response = await page.goto(`${base}/guia/index.html`);
    assert.equal(response.status(), 200);
    assert.match(response.headers()['content-type'], /text\/html/);
    assert.equal(await page.title(), 'Guía de uso · EnerScope');
    assert.equal(await page.locator('h1').count(), 1, 'the guide is its own page, not the SPA shell');
    assert.equal(await page.locator('#root').count(), 0, 'it is not the SPA fallback');
    assert.deepEqual(failed, [], 'no failed request');
    assert.deepEqual(errors, [], 'no console errors');
    assert.deepEqual(outside, [], 'no request to another host');
    console.log('  guía: 200, título, sin errores ni pedidos externos');
    await context.close();
  }

  // The bar's question mark, at three widths.
  for (const width of [1280, 768, 375]) {
    const context = await browser.newContext({ viewport: { width, height: 720 }, reducedMotion: 'reduce' });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't'); localStorage.setItem('authUser', JSON.stringify(user));
    }, user);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      const answers = { '/auth/refresh': { user, accessToken: 't', refreshToken: 't' }, '/projects': [project], '/organizations': [{ id: 'o1', name: 'Org' }], '/projects/p1/access': projectAccess('p1', []) };
      return route.fulfill({ json: { success: true, data: path in answers ? answers[path] : [], message: 'OK' } });
    });
    await page.goto(`${base}/app`);
    const link = page.getByRole('banner').locator('a[data-topbar-guide]');
    await link.waitFor({ state: 'attached' });
    const at = `${width}px`;
    assert.deepEqual(await link.evaluate((el) => ({ href: el.getAttribute('href'), target: el.target, rel: el.rel.split(' ').sort(), name: el.getAttribute('aria-label') })),
      { href: '/guia/index.html', target: '_blank', rel: ['noopener', 'noreferrer'], name: 'Guía de uso' }, at);
    const bar = await page.evaluate(() => {
      const header = document.querySelector('header');
      return { document: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth,
        overflow: header.scrollWidth - header.clientWidth, height: Math.round(header.getBoundingClientRect().height) };
    });
    assert.ok(bar.document <= bar.viewport, `${at}: the page scrolls sideways`);
    assert.ok(bar.overflow <= 0, `${at}: the bar overflows`);
    assert.equal(bar.height, width < 1024 ? 56 : 64, `${at}: bar height`);
    if (width >= 768) {
      await link.waitFor({ state: 'visible' });
      assert.deepEqual(await link.evaluate((el) => [el.offsetWidth, el.offsetHeight]), [44, 44], `${at}: 44px`);
      assert.equal(await page.getByRole('link', { name: 'Guía de uso', exact: true }).count(), 1, `${at}: reachable by its name`);
      // Clicking opens the guide in a new tab, which is the file and not a route of the app.
      const [popup] = await Promise.all([context.waitForEvent('page'), link.click()]);
      await popup.waitForLoadState();
      assert.equal(new URL(popup.url()).pathname, '/guia/index.html', `${at}: the new tab`);
      assert.equal(await popup.title(), 'Guía de uso · EnerScope', `${at}: the new tab's title`);
      assert.equal(page.url(), `${base}/app`, `${at}: the app stays where it was`);
      await popup.close();
    } else {
      assert.equal(await link.isVisible(), false, `${at}: under 768px the bar keeps its room for the trail`);
    }
    assert.deepEqual(errors, [], at);
    console.log(`  ${at}: enlace correcto, barra sin desbordes`);
    await context.close();
  }
  console.log('guide: OK');
} finally {
  await browser.close();
}
