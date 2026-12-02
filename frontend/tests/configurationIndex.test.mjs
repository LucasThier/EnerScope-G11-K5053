import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader();
// The same axios the loaded sources use, so that their `instanceof AxiosError` holds.
const { AxiosError } = createRequire(import.meta.url)('axios');
const index = load(resolve(root, 'utils/configurationIndex.ts'));
const rules = load(resolve(root, 'utils/scenarioRules.ts'));
const routes = load(resolve(root, 'utils/scenarioRoutes.ts'));

const scenario = (id, extra = {}) => ({ id, name: id, defaultScenario: false, ...extra });
const entry = (versionId, flags = {}) => ({ versionId, canView: true, canEdit: true, canManage: false, canSimulate: false, ...flags });
const access = (versions, extra = {}) => ({ projectId: 'p1', platformAdmin: false, projectRole: 'EDITOR',
  projectPermissions: ['VIEW_PROJECT', 'EDIT_PROJECT'], versions, ...extra });

test('the default scenario goes first and the rest keep the API order, without touching the input', () => {
  const input = [scenario('c'), scenario('a'), scenario('base', { defaultScenario: true }), scenario('b')];
  assert.deepEqual(index.orderScenarios(input).map(s => s.id), ['base', 'c', 'a', 'b']);
  assert.deepEqual(input.map(s => s.id), ['c', 'a', 'base', 'b']);
  assert.deepEqual(index.orderScenarios([]), []);
});

test('each version gets its own scenarios, asked for by project and version', async () => {
  const asked = [];
  const list = async (p, v) => { asked.push([p, v]); return [scenario(v + '-2'), scenario(v + '-1', { defaultScenario: true })]; };
  const results = await Promise.all(['v1', 'v2'].map(v => index.loadVersionScenarios(list, 'p1', v)));
  assert.deepEqual(asked, [['p1', 'v1'], ['p1', 'v2']]);
  assert.deepEqual(results.map(r => r.scenarios.map(s => s.id)), [['v1-1', 'v1-2'], ['v2-1', 'v2-2']]);
});

test('a version that fails keeps its own error and the others still load', async () => {
  const list = async (_p, v) => { if (v === 'v2') throw new Error('boom'); return [scenario(v)]; };
  const results = await Promise.all(['v1', 'v2', 'v3'].map(v => index.loadVersionScenarios(list, 'p1', v)));
  assert.deepEqual(results.map(r => r.status), ['ready', 'error', 'ready']);
  assert.ok(results[1].message);
  assert.equal(results[1].httpStatus, null);
});

test('the index says why it is empty: no versions, or none the person may view', () => {
  const versions = [{ id: 'v1' }, { id: 'v2' }];
  const none = access([entry('v1', { canView: false }), entry('v2', { canView: false })], { projectPermissions: [] });
  assert.equal(index.emptyIndexReason([], none), index.NO_VERSIONS_REASON);
  assert.equal(index.emptyIndexReason(versions, none), index.NO_VISIBLE_VERSIONS_REASON);
  const one = access([entry('v1', { canView: false }), entry('v2')]);
  assert.equal(index.emptyIndexReason(versions, one), null);
  assert.deepEqual(versions.map(v => index.showsScenarios(one, v.id)), [false, true]);
});

test('without access data the lists are still asked for, and nothing can be created', () => {
  assert.equal(index.emptyIndexReason([{ id: 'v1' }], null), null);
  assert.equal(index.showsScenarios(null, 'v1'), true);
  assert.equal(index.newScenarioControl(rules.scenarioPermissions(null, 'v1'), 1).visible, false);
});

test('Nuevo escenario is offered only to who may edit that version', () => {
  const mixed = access([entry('v1'), entry('v2', { canEdit: false })]);
  const control = (a, v) => index.newScenarioControl(rules.scenarioPermissions(a, v), 1);
  assert.deepEqual(control(mixed, 'v1'), { visible: true, disabled: false, reason: null });
  assert.equal(control(mixed, 'v2').visible, false);
  const executive = access([entry('v1')], { projectRole: 'EXECUTIVE', projectPermissions: ['VIEW_PROJECT'] });
  assert.equal(control(executive, 'v1').visible, false);
});

test('at 20 scenarios Nuevo escenario is disabled with the reason, and it waits for the list', () => {
  const editor = rules.scenarioPermissions(access([entry('v1')]), 'v1');
  assert.equal(index.newScenarioControl(editor, 19).disabled, false);
  const full = index.newScenarioControl(editor, 20);
  assert.equal(full.disabled, true);
  assert.match(full.reason, /máximo de 20/);
  assert.deepEqual(index.newScenarioControl(editor, null), { visible: true, disabled: true, reason: null });
});

test('the scenario count reads in singular and plural', () => {
  assert.deepEqual([0, 1, 4].map(index.scenarioCountLabel), ['0 escenarios', '1 escenario', '4 escenarios']);
});

test('the index is titled Configuración de escenarios', () => {
  const page = readFileSync(resolve(root, 'pages/ConfigurationPage.tsx'), 'utf8');
  assert.match(page, /<PageHeader\s+spaced=\{false\}\s+title="Configuración de escenarios"(?:\s+helpText=(?:"[^"]*"|\{[^}]*\}))?\s*\/>/);
});

test('the form is titled after its scenario and goes back to the index by name', () => {
  assert.equal(routes.projectVersionsPath('p1'), '/projects/p1/scenario-configurations');
  const form = readFileSync(resolve(root, 'pages/ScenarioConfigurationPage.tsx'), 'utf8');
  assert.match(form, /back=\{\{to:projectVersionsPath\(projectId\),label:'← Escenarios'\}\}/);
  assert.match(form, /title="Configuración de escenario"\/>/);
  assert.doesNotMatch(form, /Acá se configura la parte económica/);
});

// The classes are read from the source: the components are not rendered here (the layout script measures them).
test('the row paints hover and focus, stretches its one link and keeps «⋯» above it', () => {
  const block = readFileSync(resolve(root, 'components/scenarios/VersionScenariosBlock.tsx'), 'utf8');
  const menu = readFileSync(resolve(root, 'components/scenarios/ScenarioRowMenu.tsx'), 'utf8');
  const row = block.slice(block.indexOf('export function ScenarioRow('));
  assert.match(row, /<li className="relative [^"]*hover:bg-ink-50 has-\[\[aria-expanded=true\]\]:bg-ink-50 has-\[>a:focus-visible\]:ring-2/);
  const link = row.match(/<Link to=\{to\}[\s\S]*?>\r?\n/)[0];
  assert.match(link, /after:absolute after:inset-0 focus:outline-none/);
  assert.doesNotMatch(row, /underline/);
  assert.doesNotMatch(link, /hover:bg|ring-|relative/);
  // In both indexes the name wraps: it is never cut, so it has no tooltip and stays under the row's click area.
  assert.match(row, /text-ink-800 \[overflow-wrap:anywhere\]/);
  assert.doesNotMatch(block, /truncate|wrapName|title=\{/);
  // The Escenarios index draws its cue inside the row's link.
  assert.match(block, /const cue = permissions\.canEdit \? 'Configurar' : 'Ver configuración';/);
  assert.match(block, /font-semibold text-brand-800 md:w-40">\s*\{cue\}\s*<ActionChevron \/>/);
  assert.match(readFileSync(resolve(root, 'components/ui/ActionChevron.tsx'), 'utf8'), /<svg [^>]*aria-hidden="true">/);
  assert.match(menu, /<IconButton ref=\{buttonRef\} label=\{label\} surface="tinted"[\s\S]*?className="relative z-10 -mx-1\.5 -my-0\.5"/);
});

test('the row cue clears AA on the card and on the row hover, in both themes', () => {
  const css = readFileSync(resolve(root, 'index.css'), 'utf8');
  const split = css.indexOf("html[data-theme='dark'] {");
  const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (const theme of [css.slice(0, split), css.slice(split)]) {
    const token = name => theme.match(new RegExp(`--color-${name}: (#[0-9a-f]{6});`))[1];
    const cue = luminance(token('brand-800'));
    for (const background of ['surface', 'ink-50']) {
      const [high, low] = [cue, luminance(token(background))].sort((a, b) => b - a);
      assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `brand-800 on ${background}`);
    }
  }
});

const perms = (flags = {}, extra = {}) => rules.scenarioPermissions(access([entry('v1', flags)], extra), 'v1');
const reasons = (items) => items.map(item => item.disabledReason);
const httpError = (status) => Object.assign(new AxiosError('failed'), { response: { status, data: {} } });

test('the menu offers Duplicar, Renombrar and Eliminar, all usable by who administers the version', () => {
  const items = index.scenarioMenuItems(perms({ canManage: true }), 3);
  assert.deepEqual(items.map(i => [i.action, i.label]),
    [['duplicate', 'Duplicar'], ['rename', 'Renombrar'], ['delete', 'Eliminar']]);
  assert.deepEqual(reasons(items), [null, null, null]);
});

test('there is no menu for who cannot edit the version', () => {
  assert.equal(index.scenarioMenuItems(perms({ canEdit: false }), 3), null);
  assert.equal(index.scenarioMenuItems(perms({}, { projectRole: 'EXECUTIVE', projectPermissions: ['VIEW_PROJECT'] }), 3), null);
  assert.equal(index.scenarioMenuItems(rules.scenarioPermissions(null, 'v1'), 3), null);
});

test('an editor who does not administer the version sees Eliminar disabled with the reason', () => {
  const editor = perms();
  const items = index.scenarioMenuItems(editor, 3);
  assert.deepEqual(reasons(items), [null, null, editor.reasons.delete]);
  assert.match(items[2].disabledReason, /administra la versión/);
});

test('at 20 scenarios only Duplicar is disabled, with the limit as reason', () => {
  const admin = perms({ canManage: true });
  assert.deepEqual(reasons(index.scenarioMenuItems(admin, 19)), [null, null, null]);
  const full = index.scenarioMenuItems(admin, 20);
  assert.match(full[0].disabledReason, /máximo de 20/);
  assert.deepEqual(reasons(full).slice(1), [null, null]);
});

test('the only scenario of a version keeps Eliminar enabled, as in the version list: the backend refuses it', () => {
  assert.equal(index.scenarioMenuItems(perms({ canManage: true }), 1)[2].disabledReason, null);
});

test('deleting counts a scenario that is already gone as deleted, and passes any other failure on', async () => {
  const asked = [];
  await index.removeScenario(async (p, s) => { asked.push([p, s]); }, 'p1', 's1');
  assert.deepEqual(asked, [['p1', 's1']]);
  await index.removeScenario(async () => { throw httpError(404); }, 'p1', 's1');
  for (const status of [403, 409, 500]) {
    const failure = httpError(status);
    await assert.rejects(index.removeScenario(async () => { throw failure; }, 'p1', 's1'), e => e === failure);
  }
});

test('arrows, Home and End move through the menu and wrap around', () => {
  const move = (key, from) => index.menuFocusIndex(key, from, 3);
  assert.deepEqual([move('ArrowDown', 0), move('ArrowDown', 2), move('ArrowUp', 2), move('ArrowUp', 0)], [1, 0, 1, 2]);
  assert.deepEqual([move('Home', 2), move('End', 0), move('Enter', 1), move('a', 1)], [0, 2, null, null]);
});

test('the menu opens under its button, and above it when it would not fit below', () => {
  const viewport = { width: 1280, height: 720 };
  assert.deepEqual(index.menuPosition({ top: 100, bottom: 132, right: 1240 }, 120, viewport), { top: 136, right: 40 });
  assert.deepEqual(index.menuPosition({ top: 660, bottom: 692, right: 1240 }, 120, viewport), { top: 536, right: 40 });
  assert.deepEqual(index.menuPosition({ top: 40, bottom: 72, right: 1279 }, 700, viewport), { top: 4, right: 4 });
});

test('the scenario form: «Guardar» waits for changes, «Descartar» asks with the app dialog and the focus goes to the section title', () => {
  const form = readFileSync(resolve(root, 'pages/ScenarioConfigurationPage.tsx'), 'utf8');
  const editor = readFileSync(resolve(root, 'components/economics/EconomicEditor.tsx'), 'utf8');
  assert.doesNotMatch(form, /window\.confirm/);
  assert.match(form, /<DiscardChangesDialog open=\{discardOpen\}/);
  assert.match(form, /beforeunload/);
  assert.match(form, /useBlocker\(/);
  assert.match(editor, /Descartar cambios<\/Button>/);
  assert.match(editor, /disabled=\{disabled \|\| !dirty \|\| busy\} onClick=\{discard\}/);
  assert.match(editor, /variant=\{saveOnly \? 'primary' : 'secondary'\} disabled=\{disabled \|\| busy \|\| !dirty\}/);
  assert.match(editor, /<h2 ref=\{titleRef\} tabIndex=\{-1\}/);
});
