// Versiones (docs/considerations.md, 2026-11-30, M): one card per family, nested lists, the base accent and the exact
// visible text; at 320 and 375px no sideways scroll, names never cut and 44×44px actions, also seven levels deep.
// Like every *-browser.mjs it is NOT part of `npm test`; it starts its own Vite (browserHarness.mjs) and mocks the API:
//   PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs npm run test:browser -- versionTree
import assert from 'node:assert/strict';
import { projectAccess, startBrowserApp } from './browserHarness.mjs';

const { browser, APP } = await startBrowserApp();

const user = { id: 'u1', mail: 'demo@enerscope.test', firstName: 'Demo', lastName: 'Admin', platformRole: 'ADMIN' };
const LONG = 'Ampliación de licuefacción con segundo gasoducto y terminal flotante en el Golfo San Matías';
const UNBROKEN = 'Escenario_de_ampliacion_sin_ningun_espacio_para_cortar_la_linea_2030';
const version = (id, name, parentVersionId, day, count) => ({
  id, name, parentVersionId, createdAt: `2026-11-${day}T12:00:00Z`, lastModified: '2031-05-05T12:00:00Z',
  nodes: Array.from({ length: count }, (_, i) => ({ id: `${id}-${i}`, name: 'Nodo', type: 'WELL' })),
});
// A chain of seven levels under the base, a sibling, and a second family.
const versions = [
  version('v1', 'demo', null, '01', 12), version('v2', 'Ampliación', 'v1', '02', 14), version('v3', LONG, 'v2', '03', 1),
  version('v4', UNBROKEN, 'v3', '04', 0), version('v5', 'Nivel cinco', 'v4', '05', 2), version('v6', 'Nivel seis', 'v5', '06', 2),
  version('v7', 'Nivel siete', 'v6', '07', 2), version('v8', 'Nivel ocho', 'v7', '08', 2),
  version('v9', 'Demanda alta', 'v1', '09', 3), version('v10', 'Cami', null, '10', 5), version('v11', 'Tercera raíz', null, '11', 3),
];
const conflict = (id) => ({
  id, mergedVersionId: 'v1', sourceVersionId: 'v9', conflictingVersionId: 'v3', conflictingVersionName: LONG,
  entityType: 'NODE', identityId: id, mergedDescription: null, conflictingDescription: null, sourceChangeType: 'EDIT',
  conflictingChangeType: 'EDIT', mergedAt: '2026-11-10T00:00:00Z', resolved: false, resolvedAt: null,
});
const answers = {
  '/auth/refresh': { user, accessToken: 't', refreshToken: 't' },
  '/projects': [{ id: 'p1', name: 'Proyecto', organizationId: 'o1', organizationName: 'Org', memberCount: 1, lastModified: '2026-11-10T00:00:00Z', myRole: 'ADMIN' }],
  '/organizations': [{ id: 'o1', name: 'Org' }],
  '/projects/p1/access': projectAccess('p1', versions.map((v) => v.id)),
  '/projects/p1/versions': versions,
  '/version/v3/conflicts': [conflict('c1'), conflict('c2')],
};

const day = (d) => `Creada ${d}/11/2026`;
/** What each row reads, in the order of the tree: name, labels and the secondary line. */
const EXPECTED_ROWS = [
  ['demo', 'Base', day('01'), '12 nodos', '2 versiones hijas'],
  ['Ampliación', day('02'), '14 nodos', '1 versión hija'],
  [LONG, '2 conflictos', day('03'), '1 nodo', '1 versión hija'],
  [UNBROKEN, day('04'), '0 nodos', '1 versión hija'],
  ['Nivel cinco', day('05'), '2 nodos', '1 versión hija'],
  ['Nivel seis', day('06'), '2 nodos', '1 versión hija'],
  ['Nivel siete', day('07'), '2 nodos', '1 versión hija'],
  ['Nivel ocho', day('08'), '2 nodos'],
  ['Demanda alta', day('09'), '3 nodos'],
  ['Cami', 'Base', day('10'), '5 nodos'],
  ['Tercera raíz', 'Base', day('11'), '3 nodos'],
];

try {
  for (const width of [320, 375, 767, 768, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 800 }, reducedMotion: 'reduce' });
    await context.addInitScript((user) => {
      localStorage.setItem('accessToken', 't'); localStorage.setItem('refreshToken', 't');
      localStorage.setItem('authUser', JSON.stringify(user)); localStorage.setItem('lastProjectId', JSON.stringify('p1'));
    }, user);
    const page = await context.newPage();
    const errors = [];
    const asked = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/api/v1/**', (route) => {
      const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
      asked.push(path);
      return route.fulfill({ json: { success: true, data: path in answers ? answers[path] : [], message: 'OK' } });
    });
    await page.goto(`${APP}/projects/p1/versions`);
    await page.getByRole('button', { name: `Resolver conflictos de ${LONG}` }).waitFor();
    await page.waitForLoadState('networkidle');

    // No new requests: nothing per version but the conflicts of those with a parent.
    assert.deepEqual(asked.filter((path) => /scenarios/.test(path)), [], `${width}px: scenarios were asked for`);

    // The whole visible text of the tree, row by row: any text that was not planned shows up here. The «·» between the
    // items of the secondary line is drawn by CSS and is not part of the text.
    const rows = await page.locator('main [data-version-row]').evaluateAll((all) => all.map((row) =>
      row.innerText.split('\n').map((line) => line.trim()).filter(Boolean)));
    assert.deepEqual(rows, EXPECTED_ROWS, `${width}px: visible text`);
    const outside = await page.evaluate(() => {
      const list = document.querySelector('main [data-version-row]').closest('ul');
      const count = (text) => text.replace(/\s+/g, '').length;
      return count(list.innerText) - [...list.querySelectorAll('[data-version-row]')].reduce((sum, row) => sum + count(row.innerText), 0);
    });
    assert.equal(outside, 0, `${width}px: text outside the rows`);

    // Two families, two cards; the hierarchy is nested lists.
    const families = await page.evaluate(() => [...document.querySelector('main [data-version-row]').closest('.rounded-card').parentElement.parentElement.children]
      .map((li) => li.querySelectorAll('[data-version-row]').length));
    assert.deepEqual(families, [9, 1, 1], `${width}px: families`);
    const depth = await page.locator('main [data-version-row="v8"]').evaluate((row) => {
      let lists = 0;
      for (let el = row; el && el.tagName !== 'MAIN'; el = el.parentElement) if (el.tagName === 'UL') lists += 1;
      return lists;
    });
    assert.equal(depth, 8, `${width}px: the eighth level is eight lists deep`);

    // Every version without a parent is accented (a 4px bar drawn in the padding, no shadow); the nested ones are not.
    const accented = await page.locator('main [data-version-row]').evaluateAll((all) => all
      .filter((row) => getComputedStyle(row, '::before').backgroundColor !== 'rgba(0, 0, 0, 0)'
        && getComputedStyle(row, '::before').position === 'absolute').map((row) => row.dataset.versionRow));
    assert.deepEqual(accented, ['v1', 'v10', 'v11'], `${width}px: base accent`);
    const shadows = await page.locator('main [data-version-row]').evaluateAll((all) => all.filter((row) => getComputedStyle(row).boxShadow !== 'none').length);
    assert.equal(shadows, 0, `${width}px: no shadow on the rows`);

    // The three roots are the same box: same height and their text starts at the same x, whatever the accent.
    if (width === 1280) {
      const roots = await page.locator('main [data-version-row="v1"], main [data-version-row="v10"], main [data-version-row="v11"]').evaluateAll((all) => all.map((row) => {
        const box = row.getBoundingClientRect();
        const name = row.querySelector('span').getBoundingClientRect();
        return { height: box.height, left: box.left, textX: name.left };
      }));
      assert.equal(new Set(roots.map((r) => r.textX)).size, 1, `1280px: roots text x ${JSON.stringify(roots)}`);
      assert.equal(new Set(roots.map((r) => r.left)).size, 1, `1280px: roots box x`);
      assert.equal(new Set(roots.map((r) => r.height)).size, 1, `1280px: roots height ${JSON.stringify(roots)}`);
      if (process.env.VERSION_SHOT) await page.screenshot({ path: process.env.VERSION_SHOT, fullPage: true });
    }

    const sideways = await page.evaluate(() => {
      const main = document.querySelector('main');
      return Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth);
    });
    assert.ok(sideways <= 0, `${width}px: ${sideways}px of sideways scroll`);

    // Every row and its buttons stay inside its card, and no text is clipped or ends in an ellipsis.
    const broken = await page.locator('main [data-version-row]').evaluateAll((all) => all.flatMap((row) => {
      const card = row.closest('.rounded-card').getBoundingClientRect();
      const out = [...row.querySelectorAll('span, p, button')].filter((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.right > card.right + 0.5 || box.left < card.left - 0.5 || style.textOverflow === 'ellipsis'
          || (style.overflow !== 'visible' && el.scrollWidth > el.clientWidth);
      }).map((el) => `${row.dataset.versionRow}: ${el.getAttribute('aria-label') ?? el.textContent}`);
      return row.scrollWidth > row.clientWidth ? [...out, `${row.dataset.versionRow} spills`] : out;
    }));
    assert.deepEqual(broken, [], `${width}px: clipped or outside the card`);
    for (const name of [LONG, UNBROKEN]) {
      const box = await page.getByText(name, { exact: true }).evaluate((el) => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }));
      if (width <= 375) assert.ok(box.height > 24 && box.width >= 90, `${width}px: «${name.slice(0, 20)}…» wraps (${box.width}×${box.height})`);
    }

    // The actions: 44×44, none covered by a neighbour, reached by Tab in reading order.
    const actions = page.locator('main [data-version-row] button[aria-label^="Mergear"], main [data-version-row] button[aria-label^="Importar"], main [data-version-row] button[aria-label^="Eliminar"]');
    assert.equal(await actions.count(), 8 * 3 + 3 * 2, `${width}px: actions`);
    for (const button of await actions.all()) {
      await button.scrollIntoViewIfNeeded();
      const m = await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const missed = [[r.left + 2, r.top + r.height / 2], [r.right - 2, r.top + r.height / 2], [r.left + r.width / 2, r.top + 2], [r.left + r.width / 2, r.bottom - 2]]
          .filter(([x, y]) => !el.contains(document.elementFromPoint(x, y))).length;
        return { width: r.width, height: r.height, missed, name: el.getAttribute('aria-label') };
      });
      assert.ok(m.width >= 44 && m.height >= 44 && m.missed === 0, `${width}px ${m.name}: ${m.width}×${m.height}, ${m.missed} covered`);
    }
    await page.getByRole('button', { name: 'Importar CSV a demo', exact: true }).focus();
    const order = [];
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => document.activeElement.getAttribute('aria-label')));
    }
    assert.deepEqual(order, ['Eliminar demo', 'Mergear Ampliación', 'Importar CSV a Ampliación', 'Eliminar Ampliación'], `${width}px: tab order`);
    const ring = await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
    assert.notEqual(ring, 'none', `${width}px: visible focus`);

    // Blocked by its conflicts: «Mergear» is focusable, says why and opens nothing.
    const blocked = page.getByRole('button', { name: `Mergear ${LONG}`, exact: true });
    assert.equal(await blocked.getAttribute('aria-disabled'), 'true');
    assert.equal(await blocked.getAttribute('title'), 'Resolvé los conflictos pendientes antes de mergear');
    await blocked.click({ force: true });
    assert.equal(await page.getByRole('dialog').count(), 0, `${width}px: a blocked merge opens nothing`);

    assert.deepEqual(errors, [], `${width}px: page errors`);
    console.log(`  ${width}px: OK`);
    await context.close();
  }
} finally {
  await browser.close();
}
