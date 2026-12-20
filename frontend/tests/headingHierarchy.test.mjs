// Block headings (h2 18px, h3 16px, both under the 24px h1), the VAN badge that is not a heading, and the tabs that are
// routes. The first part reads the sources; EconomicSummary and RouteTabs are run with a stubbed JSX runtime.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const jsx = (type, props) => (typeof type === 'function' ? type(props) : { type, props });
const load = createLoader((name) => {
  if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' };
  if (name === 'react-router-dom') return { Link: ({ to, ...props }) => ({ type: 'a', props: { href: to, ...props } }) };
  return undefined;
});
const { blockHeading, subHeading, popoverHeading } = load(resolve(root, 'components/ui/headingClasses.ts'));

const files = readdirSync(root, { recursive: true })
  .filter((file) => file.endsWith('.tsx'))
  .map((file) => ({ name: relative(root, resolve(root, file)).split(sep).join('/'), source: readFileSync(resolve(root, file), 'utf8') }));
const headings = files.flatMap(({ name, source }) =>
  [...source.matchAll(/<h([23])\b[^>]*?className=(\{[^}]*\}[^}>]*\}|\{[^}]*\}|"[^"]*")/g)].map((m) => ({ name, level: m[1], classes: m[2] })),
);
const shared = ({ name, level, classes }) => {
  // The compact h2 is only for the canvas help's popover.
  if (name === 'components/editor/CanvasHelp.tsx' && level === '2') return classes === '{popoverHeading}';
  const constant = level === '2' ? 'blockHeading' : 'subHeading';
  // The shared class alone, first in a template, or concatenated after layout classes: {'min-w-0 flex-1 ' + subHeading}.
  return classes === `{${constant}}` || classes.startsWith(`{\`\${${constant}}`)
    || new RegExp(`^\\{'[^']*' \\+ ${constant}\\}$`).test(classes);
};

/** Headings with a look of their own, as an exact count per file. */
const OWN_STYLE = {
  // The public landing has its own marketing scale, as does sign-in.
  'landing/InvestmentCase.tsx': 2,
  'landing/Product.tsx': 9,
  'landing/Offer.tsx': 6,
  'components/dashboard/RecentProjectHero.tsx': 1, // the project's name, the hero of Inicio
  'components/economics/OperationalResults.tsx': 1, // the label of a figure card
  'components/economics/SummaryVisuals.tsx': 1, // the label of a figure card
  'components/reports/ComparisonReport.tsx': 1, // sr-only: names the picker's card
  'components/reports/SimulationReports.tsx': 1, // sr-only: names the picker's card
  'components/users/UserDetailModal.tsx': 1, // an uppercase overline inside a dialog
  'pages/ComparisonsPage.tsx': 1, // sr-only
  'pages/LoginPage.tsx': 2, // the sign-in screen has its own type scale
};

test('the shared heading classes are 18px and 16px, and 14px in a popover, all semibold and ink-800', () => {
  assert.equal(blockHeading, 'text-lg font-semibold text-ink-800');
  assert.equal(subHeading, 'text-base font-semibold text-ink-800');
  assert.equal(popoverHeading, 'text-sm font-semibold text-ink-800');
});

test('every h2 and h3 uses its shared class, apart from the listed ones', () => {
  const own = {};
  for (const heading of headings.filter((h) => !shared(h))) own[heading.name] = (own[heading.name] ?? 0) + 1;
  assert.deepEqual(own, OWN_STYLE);
  // None is written without a class, which the scan above would not see.
  const total = files.reduce((n, file) => n + (file.source.match(/<h[23]\b/g) ?? []).length, 0);
  const unclassed = files.filter((file) => /<h[23](?![^>]*className=)[\s>]/.test(file.source)).map((file) => file.name);
  assert.deepEqual(unclassed, []);
  assert.equal(headings.length, total);
});

test('a shared heading adds only layout classes: no size, weight or colour of its own', () => {
  for (const { name, classes } of headings.filter(shared)) {
    assert.doesNotMatch(classes, /\b(text-(xs|sm|base|lg|xl|\dxl)|font-(medium|semibold|bold)|text-ink-\d+)\b/, name);
  }
});

test('on the regular screens no h2 or h3 is bigger than the 24px h1', () => {
  const excluded = new Set(['pages/LoginPage.tsx', 'components/dashboard/RecentProjectHero.tsx']);
  for (const { name, classes } of headings.filter((h) => !excluded.has(h.name))) {
    assert.doesNotMatch(classes, /text-(\dxl|\[)/, name);
  }
});

function all(node, found = []) {
  if (Array.isArray(node)) node.forEach((child) => all(child, found));
  else if (node && typeof node === 'object') {
    found.push(node);
    all(node.props?.children, found);
  }
  return found;
}

test('the VAN badge and the TIR label are not headings and look as before', () => {
  const { EconomicSummary } = load(resolve(root, 'components/economics/EconomicSummary.tsx'));
  for (const [npv, label] of [[10, 'VAN Positivo'], [-10, 'VAN Negativo'], [0, 'VAN Nulo'], [null, 'VAN']]) {
    const nodes = all(EconomicSummary({ npv, indicators: null, configuration: null, heading: null }));
    const badge = nodes.find((node) => node.props?.children === label);
    assert.equal(badge.type, 'p', label);
    assert.match(badge.props.className, /^inline-flex rounded-full px-3 py-1 text-sm font-medium /);
    assert.equal(nodes.find((node) => node.props?.children === 'TIR anual').type, 'p');
    assert.equal(nodes.filter((node) => node.type === 'h3').length, 0);
  }
});

test('route tabs are a nav of links: aria-current on the active one, no tab roles, the app focus ring', () => {
  const { RouteTabs } = load(resolve(root, 'components/ui/RouteTabs.tsx'));
  for (const active of [0, 1]) {
    const tabs = [['/history', 'Historial'], ['/results', 'Resultados']].map(([to, label], i) => ({ to, label, active: i === active }));
    const nav = RouteTabs({ label: 'Evaluaciones', tabs });
    assert.equal(nav.type, 'nav');
    assert.equal(nav.props['aria-label'], 'Evaluaciones');
    const links = all(nav).filter((node) => node.type === 'a');
    assert.deepEqual(links.map((a) => a.props.href), ['/history', '/results']);
    assert.deepEqual(links.map((a) => a.props['aria-current']), tabs.map((tab) => (tab.active ? 'page' : undefined)));
    assert.ok(all(nav).every((node) => !node.props.role));
    for (const link of links) assert.match(link.props.className, /focus-visible:ring-2 focus-visible:ring-focus/);
  }
});

test('Historial and Resultados use the route tabs, with the same routes and active state', () => {
  const page = files.find((file) => file.name === 'pages/EconomicsPage.tsx').source;
  assert.match(page, /<RouteTabs label="Evaluaciones"/);
  assert.match(page, /to:scenarioHistoryPath\(projectId,versionId,scenarioId\),label:'Historial',active:tab==='history'/);
  assert.match(page, /to:scenarioResultsPath\(projectId,versionId,scenarioId\),label:'Resultados',active:tab==='results'/);
});
