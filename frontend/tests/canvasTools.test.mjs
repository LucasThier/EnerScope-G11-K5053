import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLoader } from './loadModule.mjs';

/*
 * The value-chain editor's «Lienzo» layout: no control row above the canvas,
 * its tools floating over it, and the project picked in a single place — the
 * top bar's switcher, grouped by organization. The overlap checks at real
 * window sizes are in valueChainEditor-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const source = (name) => readFileSync(resolve(root, name), 'utf8');
const editor = source('pages/EditorPage.tsx');

const state = { active: {}, organizations: [], open: false, groups: null };
const load = createLoader((name) => {
  if (name.endsWith('/useActiveProject')) return { NO_PROJECTS_IN_ORGANIZATION, useActiveProject: () => state.active };
  if (name.endsWith('/useMyOrganizations')) return { useMyOrganizations: () => ({ organizations: state.organizations }) };
  if (name.endsWith('/useDismissable')) {
    return { useDismissable: () => ({ isOpen: state.open, ref: null, close() {}, toggle() {} }) };
  }
  if (name.endsWith('/projectSwitcherGroups')) {
    // The real grouping, unless a case hands the menu its own groups.
    return {
      projectSwitcherGroups: (...args) => state.groups ?? projectSwitcherGroups(...args),
      switcherHasMenu,
    };
  }
  return undefined;
});
const { NO_PROJECTS_IN_ORGANIZATION } = createLoader()(resolve(root, 'hooks/useActiveProject.ts'));
const { projectSwitcherGroups, switcherHasMenu } = createLoader()(resolve(root, 'utils/projectSwitcherGroups.ts'));
const { ProjectSwitcher } = load(resolve(root, 'components/layout/ProjectSwitcher.tsx'));
const { SegmentedControl, ToolCard } = load(resolve(root, 'components/editor/CanvasTools.tsx'));
const { CANVAS_TOOLS_CLEARANCE, FIT_VIEW_OPTIONS } = load(resolve(root, 'components/editor/canvasLayout.ts'));

const project = (id, name, organizationId, organizationName) => ({ id, name, organizationId, organizationName });
const demo = project('p1', 'Demo', 'o1', 'YPF');
const other = project('p2', 'Otro', 'o1', 'YPF');
const acme = project('p3', 'Planta', 'o3', 'Acme');

function renderSwitcher({ projects, active = projects[0] ?? null, organizations = [], open = false, groups = null }) {
  Object.assign(state, {
    open,
    organizations,
    groups,
    active: { projects, activeProject: active, isLoading: false, error: null, selectProject() {} },
  });
  return renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(ProjectSwitcher)));
}

test('the switcher groups projects by organization, alphabetically, and lists empty organizations', () => {
  const groups = projectSwitcherGroups([demo, acme, other], [{ id: 'o1', name: 'YPF' }, { id: 'o2', name: 'Bermejo' }]);
  assert.deepEqual(
    groups.map((g) => [g.organizationName, g.projects.map((p) => p.name), g.canCreateProject]),
    [
      ['Acme', ['Planta'], false],
      ['Bermejo', [], true],
      ['YPF', ['Demo', 'Otro'], true],
    ],
  );
});

test('the switcher only opens a menu when it has something to offer', () => {
  assert.equal(switcherHasMenu(projectSwitcherGroups([demo], [{ id: 'o1', name: 'YPF' }]), 'p1'), false);
  assert.equal(switcherHasMenu(projectSwitcherGroups([demo, other], []), 'p1'), true);
  assert.equal(switcherHasMenu(projectSwitcherGroups([demo], [{ id: 'o2', name: 'Vacía' }]), 'p1'), true);
  assert.equal(switcherHasMenu(projectSwitcherGroups([], []), null), false);
});

test('the trigger names the organization and the project', () => {
  const single = renderSwitcher({ projects: [demo] });
  assert.doesNotMatch(single, /<button/);
  assert.match(single, /YPF \/ <\/span><span[^>]*>Demo</);
  const menu = renderSwitcher({ projects: [demo, other] });
  assert.match(menu, /aria-label="Proyecto activo: Demo, de YPF"/);
  assert.match(menu, /aria-haspopup="menu"/);
});

test('the trigger is a quiet pill, with the folder and the chevron: organization in grey, project in bold ink', () => {
  const markup = renderSwitcher({ projects: [demo, other] });
  const [, classes, inside] = markup.match(/<button type="button"[^>]*class="([^"]*)">(.*?)<\/button>/);
  const names = classes.split(' ');
  for (const wanted of ['bg-nav', 'hover:bg-nav-hover', 'rounded-control', 'min-h-10', 'sm:px-3', 'focus-visible:ring-2', 'focus-visible:ring-focus']) {
    assert.ok(names.includes(wanted), wanted);
  }
  assert.doesNotMatch(classes, /bg-brand|text-on-accent|(?<![\w-])border|max-w-/);
  assert.match(inside, /^<svg [^>]*max-\[400px\]:group-data-\[fit=wrap\]\/trail:hidden[^>]*><path d="M3 7a2/);
  assert.match(inside, /<span class="text-ink-500 [^"]*">YPF \/ <\/span><span class="font-semibold text-ink-800">Demo<\/span>/);
  assert.match(inside, /<\/span><svg [^>]*><path d="m6 9 6 6 6-6"><\/path><\/svg>$/);
  const open = renderSwitcher({ projects: [demo, other], open: true }).match(/<button type="button"[^>]*aria-expanded="true"[^>]*class="([^"]*)">(.*?)<\/button>/);
  assert.ok(open[1].split(' ').includes('bg-nav-hover') && !open[1].split(' ').includes('bg-nav'));
  assert.match(open[2], /rotate-180/);
});

test('with no project the pill invites to pick one, with the same icons and no organization', () => {
  const markup = renderSwitcher({ projects: [demo, other], active: null });
  const [, attributes, inside] = markup.match(/<button ([^>]*)>(.*?)<\/button>/);
  assert.match(attributes, /aria-label="Elegí un proyecto"/);
  assert.match(attributes, /class="[^"]*\bbg-nav\b/);
  assert.equal(inside.replace(/<[^>]*>/g, ''), 'Elegí un proyecto');
  assert.equal(inside.match(/<svg /g).length, 2);
});

test('an organization without projects says so and links to Proyectos for who may create one', () => {
  const markup = renderSwitcher({
    projects: [demo, acme],
    organizations: [{ id: 'o1', name: 'YPF' }, { id: 'o2', name: 'Vacía' }],
    open: true,
  });
  assert.match(markup, /role="menu"/);
  assert.equal((markup.match(/role="group"/g) ?? []).length, 3);
  assert.ok(markup.includes(NO_PROJECTS_IN_ORGANIZATION));
  const links = markup.match(/<a [^>]*>[^<]*<\/a>/g) ?? [];
  assert.equal(links.length, 1);
  assert.match(links[0], />Ir a Proyectos<\/a>$/);
  assert.match(links[0], /href="\/projects"/);
  assert.match(links[0], /role="menuitem"/);
  assert.match(links[0], /focus-visible:ring-focus/);
  // Described by its organization's heading.
  const heading = links[0].match(/aria-describedby="([^"]+)"/)[1];
  assert.ok(markup.includes(`id="${heading}" class="break-words px-3 pb-1 pt-2 text-sm font-semibold text-ink-500">Vacía</p>`));
  assert.doesNotMatch(markup, /Crear proyecto|Nuevo proyecto/);
  assert.match(markup, /role="menuitemradio" aria-checked="true"[^>]*>.*Demo/);
});

test('without permission to create, an organization without projects only says so', () => {
  const markup = renderSwitcher({
    projects: [demo],
    open: true,
    groups: [
      { organizationId: 'o1', organizationName: 'YPF', projects: [demo], canCreateProject: false },
      { organizationId: 'o2', organizationName: 'Vacía', projects: [], canCreateProject: false },
    ],
  });
  assert.ok(markup.includes(NO_PROJECTS_IN_ORGANIZATION));
  assert.doesNotMatch(markup, /<a |Ir a Proyectos|Crear proyecto/);
});

test('the switcher only picks: it creates no projects or organizations, and its link is a keyboard menu item', () => {
  const switcher = source('components/layout/ProjectSwitcher.tsx');
  assert.doesNotMatch(switcher, /NewProjectModal|createPortal|projectsApi|reload/);
  // The arrows, Home and End walk links too, and the space bar activates the one in focus.
  assert.match(switcher, /querySelectorAll<HTMLElement>\('\[role="menuitem"\], \[role="menuitemradio"\]'\)/);
  assert.match(switcher, /case ' ':[\s\S]*?instanceof HTMLAnchorElement[\s\S]*?\.click\(\)/);
  assert.doesNotMatch(switcher + editor, /window\.prompt|\bprompt\(/);
  // Organizations are created in Administración › Organizaciones (AdminOrganizationsPage).
  assert.doesNotMatch(switcher + editor, /NewOrganizationModal|createOrganization|Nueva organización/);
  assert.match(source('pages/AdminOrganizationsPage.tsx'), /<NewOrganizationModal/);
});

test('Proyectos creates projects and reloads the list the switcher reads', () => {
  const page = source('pages/ProjectsPage.tsx');
  assert.match(page, /\breload\b[^;]*= useActiveProject\(\);/);
  assert.match(page, /<NewProjectModal[\s\S]*?onCreated=\{reload\}/);
});

test('a reload of the project list keeps the editor mounted', () => {
  // useGuardedProjectAccess reloads the list on a 403; unmounting here would repeat that forever.
  assert.match(editor, /if \(isLoading && !activeProject\) return/);
});

test('the editor has no control row: organization and project selectors are gone', () => {
  assert.doesNotMatch(editor, /Organización|Nuevo proyecto|selectOrganization|emptyOrganization/);
  assert.doesNotMatch(editor, /text-\[10px\]|uppercase/);
  assert.doesNotMatch(editor, /border-b border-ink-100 bg-surface px-4 py-2\.5/);
  assert.doesNotMatch(editor, /<div className="px-4 pt-2">/);
  assert.doesNotMatch(source('hooks/useActiveProject.ts'), /emptyOrganizationId|showEmptyOrganization/);
});

test('the view switch is a named group of pressed buttons, not wrapped in a label', () => {
  const markup = renderToStaticMarkup(
    React.createElement(SegmentedControl, {
      label: 'Vista',
      options: [{ value: 'diagram', label: 'Diagrama' }, { value: 'map', label: 'Mapa' }],
      value: 'diagram',
      onChange() {},
    }),
  );
  assert.match(markup, /^<div role="group" aria-label="Vista"/);
  assert.match(markup, /aria-pressed="true"[^>]*>Diagrama<\/button>/);
  assert.match(markup, /aria-pressed="false"[^>]*>Mapa<\/button>/);
  // 38px inside the 1px border (40px of control), 44px under 768px.
  assert.match(markup, /min-h-\[2\.375rem\] max-md:min-h-11/);
  assert.match(markup, /text-sm/);
  assert.doesNotMatch(markup, /<label/);
  assert.match(editor, /<SegmentedControl label="Vista"/);
  assert.match(editor, /label="Proyección"/);
});

test('a tool card has the look of the home cards and receives clicks over a click-through row', () => {
  const markup = renderToStaticMarkup(React.createElement(ToolCard, null, 'x'));
  for (const token of ['rounded-card', 'border-ink-100', 'bg-surface', 'shadow-raise', 'pointer-events-auto']) {
    assert.ok(markup.includes(token), token);
  }
  assert.match(editor, /<div className="@container pointer-events-none absolute inset-x-0 top-0 z-30">\s+<div className=\{`items-start p-3 \$\{TOOL_ROW_GRID\}`\}>/);
  assert.match(editor, /pointer-events-none absolute bottom-0 left-0 z-30 flex justify-center gap-2 p-3/);
});

test('«Agregar nodo» is a 40px button shown only to who may edit, in the diagram and on the map', () => {
  assert.match(editor, /const canAddNode = Boolean\(versionId && diagram\) && canEdit;/);
  // Paso 2e: the bottom tool card holds «Agregar nodo» (a menu button, only with permission); on the map it sits
  // beside the 2D/3D switch. The «?» help has a card of its own at the top right.
  assert.match(editor, /\{canAddNode && \(\s+<ToolCard>\s+<NodeTypeMenu onPick=\{handlePickType\} disabled=\{busy\} iconOnly=\{mode === 'map' && mapToolsNarrow\} \/>\s+<\/ToolCard>/);
  assert.match(source('components/editor/NodeTypeMenu.tsx'), /className=\{buttonClasses\('primary', 'compact'\)\}/);
  assert.doesNotMatch(editor, /\+ Agregar nodo/);
});

test('«Nueva versión» is offered only with permission to create one', () => {
  assert.match(editor, /const canCreateVersion = canCreateRoot \|\| versions\.some\(\(v\) => canBranchFrom\(v\.id\)\);/);
  assert.match(editor, /\{canCreateVersion && \(\s*<IconButton\s+label="Nueva versión"/);
  assert.match(editor, /<NewVersionModal/);
});

test('the first fit of the diagram and the alerts start below the tool row; the node panel is beside the canvas', () => {
  assert.equal(CANVAS_TOOLS_CLEARANCE, 72);
  // The fit gives 4px of that clearance back (FIT_CLEARANCE_TRIM): still under the cards, which end at 66px.
  assert.equal(FIT_VIEW_OPTIONS.padding.top, '68px');
  // Paso 2c: the node panel no longer floats under the row; it is a column after the canvas (canvasPanel.test.mjs).
  assert.doesNotMatch(editor, /FloatingPanel|panelStyle|createAnchor/);
  // Alerts and hints float under the row (72px, or 138px under a two-line row) at the left (no palette since paso 2e), clear of the
  // open help and of a panel floating over the canvas.
  assert.match(editor, /pointer-events-none absolute left-3 z-30/);
  assert.match(editor, /style=\{\{ top: toolsClearance, right: rightInset \+ \(helpOpen \? HELP_POPOVER_CLEARANCE : CANVAS_TOOLS_INSET\) \}\}/);
  const canvas = source('components/editor/DiagramCanvas.tsx');
  // Paso 2d: on open the fit stops at INITIAL_FIT_MIN_ZOOM (nodeCard.test.mjs); the fit button uses the plain options.
  assert.match(canvas, /const initialFitOptions = useMemo\(\(\) => initialFitViewOptions\(canvasWidth\), \[canvasWidth\]\);/);
  assert.match(canvas, /const buttonFitOptions = useMemo\(\(\) => fitViewOptions\(canvasWidth\), \[canvasWidth\]\);/);
  assert.match(canvas, /fitView\s+fitViewOptions=\{initialFitOptions\}/);
  assert.match(canvas, /<Controls fitViewOptions=\{buttonFitOptions\} showInteractive=\{false\} position=\{CANVAS_CONTROL_SLOTS\.zoom\} className=\{ZOOM_CONTROLS_CLASSES\} \/>/);
});

test('the screen\'s h1 is in the page, not in the top bar, and the rejected-connection hint has a 24px close target', () => {
  // The editor titles itself with PageHeader, like every other screen (editorHeadings.test.mjs); it writes no h1 of
  // its own and the top bar has none.
  assert.doesNotMatch(editor, /<h1\b/);
  assert.match(editor, /<PageHeader spaced=\{false\} title="Cadena de valor" titleId=\{titleId\}/);
  assert.doesNotMatch(source('components/layout/TopBar.tsx'), /<h1\b/);
  assert.match(editor, /setConnectError\(null\)\}\s*className=\{chipClasses\('warn'\)\}\s*>\s*Cerrar/);
  assert.match(editor, /setConnectingFrom\(null\)\}\s*className=\{chipClasses\('brand'\)\}/);
  // The chip classes are a template: `wrap` swaps whitespace-nowrap for text-left, and nowrap stays the default.
  const chips = source('components/ui/chipClasses.ts');
  assert.match(chips, /`relative inline-flex min-h-6 min-w-6 items-center justify-center gap-1 \$\{wrap \? 'text-left' : 'whitespace-nowrap'\} rounded-full /);
  assert.match(chips, /wrap = false/);
});
