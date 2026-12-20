import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

/*
 * K2 (docs/considerations.md, 2026-11-30): the one look of each link, segment, section navigation, menu item, chip and
 * <summary>, who uses it, and what must not come back. The keyboard and the rendered sizes are in menus-browser.mjs.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader(() => undefined);
const from = (name) => load(path.resolve(root, `components/ui/${name}.ts`));
const { menuItemClasses } = from('menuItemClasses');
const { segmentClasses, segmentGroupClasses } = from('segmentClasses');
const { sectionNavClasses } = from('sectionNavClasses');
const { actionLinkClasses, textLinkClasses } = from('linkClasses');
const { chipClasses } = from('chipClasses');
const { disclosureClasses } = from('disclosureClasses');
const { selectCompact, controlField } = from('controlClasses');
const { buttonClasses, buttonLook } = from('buttonClasses');

const tokens = (value) => value.split(/\s+/).filter(Boolean);
const has = (value, ...wanted) => {
  const found = tokens(value);
  for (const token of wanted) assert.ok(found.includes(token), `${token} not in «${value}»`);
};
const TOUCH = ['min-h-control-compact', 'max-md:min-h-11'];
const RING = ['focus-visible:ring-2', 'focus-visible:ring-focus'];

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}
// AdvancedEconomicEditor is not imported from anywhere (see the catalogue).
const files = walk(root)
  .map((file) => ({ name: path.relative(root, file).split(path.sep).join('/'), source: readFileSync(file, 'utf8') }))
  .filter((file) => !file.name.endsWith('AdvancedEconomicEditor.tsx'));
const source = (name) => files.find((file) => file.name === name).source;
/** How many times each file matches, for the files that match at all. */
const uses = (pattern) => Object.fromEntries(files
  .filter((file) => file.name.endsWith('.tsx'))
  .map((file) => [file.name.split('/').pop().replace('.tsx', ''), (file.source.match(pattern) ?? []).length])
  .filter(([, count]) => count > 0)
  .sort(([a], [b]) => a.localeCompare(b)));

test('the action link is not underlined and the text link always is; both ring and the standalone ones reach 40/44px', () => {
  has(actionLinkClasses, ...TOUCH, ...RING, 'font-semibold', 'text-brand-800', 'hover:text-brand-900');
  assert.doesNotMatch(actionLinkClasses, /underline/);
  has(textLinkClasses(), 'underline', 'text-brand-800', ...RING);
  assert.ok(!tokens(textLinkClasses()).includes('min-h-control-compact'), 'a link inside a sentence keeps its line');
  has(textLinkClasses('brand', true), 'underline', ...TOUCH);
  assert.doesNotMatch(textLinkClasses('inherit'), /text-/);
  // The «link» button is the standalone text link, with a disabled look and no button box.
  has(buttonClasses('link', 'compact'), 'underline', ...TOUCH, 'disabled:opacity-60');
  assert.doesNotMatch(buttonClasses('link', 'compact'), /(?<![\w-])(?:h-control|px-4)/);
});

test('no link writes its own underline: only the kept sign-in disclosure and the untouched project switcher', () => {
  assert.deepEqual(uses(/hover:underline/g), {});
  assert.deepEqual(uses(/className=[^\n>]*(?<![\w-])underline(?![\w-])/g), { LoginForm: 1, ProjectSwitcher: 1 });
});

test('Inicio’s card links are action links with the «›», and its quick accesses wear the secondary look', () => {
  assert.deepEqual(['ScenariosPanel', 'RecentProjectsList', 'PlatformIndicators', 'ProjectsCounter']
    .map((name) => (source(`components/dashboard/${name}.tsx`).match(/<ActionLink\b/g) ?? []).length), [2, 1, 1, 1]);
  assert.deepEqual(uses(/<ArrowRightIcon\b[^>]*h-3\.5/g), {});
  const quick = source('components/dashboard/QuickActions.tsx');
  assert.match(quick, /\$\{buttonLook\('secondary'\)\}/);
  assert.doesNotMatch(quick, /border-ink-100 px-2/);
  has(buttonLook('secondary'), 'border-control-border', 'bg-transparent');
});

test('every «Reintentar» is the secondary button', () => {
  let found = 0;
  for (const file of files.filter((f) => f.name.endsWith('.tsx'))) {
    for (const match of file.source.matchAll(/>\s*Reintentar\s*<\/Button>/g)) {
      const tag = file.source.slice(file.source.lastIndexOf('<Button', match.index), match.index);
      assert.match(tag, /variant="secondary"/, file.name);
      found += 1;
    }
    assert.doesNotMatch(file.source, /<button\b[^<]*>\s*Reintentar\s*<\/button>/, file.name);
  }
  assert.equal(found, 19);
});

test('one segmented control, in the canvas, the chart series and the theme choice', () => {
  has(segmentGroupClasses(), 'inline-flex', 'border-control-border');
  has(segmentGroupClasses(true), 'flex');
  for (const selected of [true, false]) {
    has(segmentClasses(selected), 'min-h-[2.375rem]', 'max-md:min-h-11', 'focus-visible:ring-inset', 'min-w-12');
  }
  has(segmentClasses(true), 'bg-brand-800', 'text-on-accent');
  has(segmentClasses(false), 'bg-surface', 'hover:bg-ink-50');
  has(segmentClasses(false, true), 'flex-1');
  assert.deepEqual(uses(/segmentClasses\(/g), { CanvasTools: 1, ComparisonChart: 1, ComparisonSections: 1, UserMenu: 1 });
});

test('both rows of tabs and the result types take the underlined tabs', () => {
  assert.deepEqual(uses(/className=\{tabClasses\(/g), { RouteTabs: 1, ScenarioResults: 1, Tabs: 1 });
  const results = source('components/economics/ScenarioResults.tsx');
  assert.match(results, /role="tablist" aria-label="Tipo de resultados" className=\{tabListClasses\}/);
  // Its keyboard did not change.
  assert.match(results, /\['ArrowLeft', 'ArrowRight', 'Home', 'End'\]\.includes\(e\.key\)/);
});

test('one section navigation, with a hover that shows on the page', () => {
  has(sectionNavClasses(false), ...TOUCH, ...RING, 'hover:bg-ink-100');
  has(sectionNavClasses(true), 'bg-brand-50', 'text-brand-800');
  assert.deepEqual(uses(/sectionNavClasses\(/g), { EconomicEditor: 1, ProfilePage: 1 });
});

test('one menu item, with its tones and states; the project switcher keeps its own', () => {
  for (const state of [{}, { tone: 'danger' }, { selected: true }, { highlighted: true }, { disabled: true }]) {
    has(menuItemClasses(state), ...TOUCH, ...RING, 'focus-visible:ring-inset', 'w-full', 'rounded-control');
    assert.equal(tokens(menuItemClasses(state)).filter((t) => /^font-(?:medium|semibold)$/.test(t)).length, 1, 'one weight');
  }
  has(menuItemClasses(), 'text-ink-700', 'hover:bg-nav-hover', 'focus:bg-nav-hover');
  has(menuItemClasses({ tone: 'danger' }), 'text-danger-700', 'hover:bg-danger-50');
  has(menuItemClasses({ disabled: true }), 'cursor-not-allowed', 'text-ink-500');
  assert.doesNotMatch(menuItemClasses({ disabled: true, tone: 'danger' }), /hover:|text-danger/);
  assert.deepEqual(uses(/menuItemClasses\(/g),
    { AddOrganizationMemberCard: 1, NodeTypeMenu: 1, ScenarioRowMenu: 1, UserMenu: 2, VersionPicker: 1 });
  // Every file with a menu item or an option uses it, except ProjectSwitcher, left as H5b built it.
  assert.deepEqual(files.filter((f) => /\srole="(?:menuitem|option)"/.test(f.source) && !f.source.includes('menuItemClasses('))
    .map((f) => f.name), ['components/layout/ProjectSwitcher.tsx']);
});

test('Escape on the open suggestions stops there, so the dialog around them stays open', () => {
  assert.match(source('components/organizations/AddOrganizationMemberCard.tsx'),
    /event\.key === 'Escape' && open\) \{\s+event\.preventDefault\(\);\s+(?:\/\/[^\n]*\s+)?event\.stopPropagation\(\);\s+setOpen\(false\);/);
});

test('one clickable chip: 24px drawn, 40px of area and 44px under 768px', () => {
  for (const tone of ['danger', 'warn', 'brand']) {
    has(chipClasses(tone), 'min-h-6', 'py-0.5', 'rounded-full', 'relative', 'after:absolute', 'after:-inset-y-2',
      'max-md:after:-inset-y-2.5', 'whitespace-nowrap', ...RING);
  }
  assert.equal(24 + 2 * 8, 40);
  assert.equal(24 + 2 * 10, 44);
  assert.deepEqual(uses(/chipClasses\(/g), { EconomicEditor: 1, EditorPage: 2, ScenarioConfigurationPage: 2, VersionTree: 1 });
  // A chip that only informs inside a narrow column may wrap instead of staying on one line.
  assert.match(chipClasses('brand', true), /text-left/);
  assert.doesNotMatch(chipClasses('brand', true), /whitespace-nowrap/);
});

test('one <summary>: every one but the sign-in’s, with its marker and no `flex`', () => {
  has(disclosureClasses, ...TOUCH, ...RING, 'text-sm', 'font-semibold', 'text-ink-800');
  assert.doesNotMatch(disclosureClasses, /(?<![\w-])(?:flex|list-none)(?![\w-])/);
  assert.deepEqual(uses(/<summary\b/g), { ComparisonChart: 1, EconomicResults: 4,
    ImportVersionCsvModal: 1, IndicatorRanges: 1, InvestmentCase: 1, Offer: 1, LoginForm: 1, NpvRanking: 1, OperationalResults: 1, ProbabilisticResults: 1, SummaryVisuals: 1 });
  assert.deepEqual(uses(/<summary className=(?:\{disclosureClasses\}|\{`(?:[\w-]+ )?\$\{disclosureClasses\}`\})/g), {
    ComparisonChart: 1, EconomicResults: 4, ImportVersionCsvModal: 1, IndicatorRanges: 1, InvestmentCase: 1, Offer: 1, NpvRanking: 1, OperationalResults: 1,
    ProbabilisticResults: 1, SummaryVisuals: 1 });
});

test('every <select> wears the shared control, and the 40px one is 44px under 768px', () => {
  has(selectCompact, 'h-control-compact', 'max-md:h-11', 'focus-visible:ring-2');
  has(controlField, 'h-control');
  for (const file of files.filter((f) => /<select\b/.test(f.source) && f.name.endsWith('.tsx'))) {
    assert.match(file.source, /controlField|selectCompact/, file.name);
    assert.doesNotMatch(file.source, /\bcontrolCompact\b[^\n]*<select|<select[^>]*controlCompact/, file.name);
  }
});

test('the shared looks force nothing with `!`', () => {
  for (const name of ['linkClasses', 'segmentClasses', 'sectionNavClasses', 'menuItemClasses', 'chipClasses', 'disclosureClasses']) {
    const classes = [...source(`components/ui/${name}.ts`).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').matchAll(/'([^']*)'|`([^`]*)`/g)]
      .flatMap((m) => tokens(m[1] ?? m[2]));
    assert.deepEqual(classes.filter((t) => /^![a-z]|[\w\]]!$/.test(t)), [], name);
  }
});
