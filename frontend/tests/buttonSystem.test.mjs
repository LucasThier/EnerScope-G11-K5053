import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLoader } from './loadModule.mjs';

/*
 * The button system (docs/considerations.md, 2026-11-30): the variants of the shared button and of the icon button,
 * what must not come back (the dark fill as a secondary), and the names and focus rings that K1 added.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));
const load = createLoader(() => undefined);
const { buttonClasses } = load(path.resolve(root, 'components/ui/buttonClasses.ts'));
const { iconButtonClasses } = load(path.resolve(root, 'components/ui/iconButtonClasses.ts'));
const tokens = (value) => value.split(/\s+/).filter(Boolean);

function walk(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}
const files = walk(root).map((file) => ({
  name: path.relative(root, file).split(path.sep).join('/'),
  source: readFileSync(file, 'utf8'),
}));
const source = (name) => files.find((file) => file.name === name).source;

/** The opening tags of `<name …>`, whole: braces and strings are skipped, so a `>` inside them does not end one. */
function openingTags(text, name) {
  const found = [];
  for (const match of text.matchAll(new RegExp(`<${name}(?=[\\s/>])`, 'g'))) {
    let depth = 0;
    let quote = '';
    let end = match.index;
    for (; end < text.length; end += 1) {
      const char = text[end];
      if (quote) { if (char === quote) quote = ''; continue; }
      if (char === '"' || char === "'" || char === '`') quote = char;
      else if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (char === '>' && depth === 0) break;
    }
    found.push(text.slice(match.index, end + 1));
  }
  return found;
}

test('the secondary button is an edge with no fill, and there is no second «outline» variant', () => {
  const secondary = tokens(buttonClasses('secondary'));
  for (const token of ['border', 'border-control-border', 'bg-transparent', 'text-ink-700', 'hover:bg-ink-50']) {
    assert.ok(secondary.includes(token), token);
  }
  assert.doesNotMatch(source('components/ui/buttonClasses.ts'), /'outline'|\boutline:/);
});

test('the soft destructive button is red text that fills only on hover', () => {
  const soft = tokens(buttonClasses('danger-soft', 'compact'));
  for (const token of ['bg-transparent', 'text-danger-700', 'hover:bg-danger-50', 'focus-visible:ring-danger-700']) {
    assert.ok(soft.includes(token), token);
  }
  assert.ok(!soft.some((token) => token.startsWith('hover:text-') || token.endsWith('!')), 'nothing to override');
});

test('a compact button is 40px on a wide window and 44px under 768px; the 48px one does not change', () => {
  for (const variant of ['primary', 'secondary', 'ghost', 'danger-soft']) {
    const compact = tokens(buttonClasses(variant, 'compact'));
    assert.ok(compact.includes('h-control-compact') && compact.includes('max-md:h-11'), variant);
    assert.ok(!tokens(buttonClasses(variant, 'md')).includes('max-md:h-11'), variant);
  }
});

test('the icon button is a 44×44 box with a focus ring, a disabled look and the optional tones', () => {
  const plain = tokens(iconButtonClasses());
  for (const token of ['h-11', 'w-11', 'shrink-0', 'rounded-control', 'focus-visible:ring-2', 'focus-visible:ring-focus',
    'disabled:opacity-60', 'aria-disabled:opacity-60', 'enabled:not-aria-disabled:hover:bg-ink-50']) {
    assert.ok(plain.includes(token), token);
  }
  const danger = tokens(iconButtonClasses('danger'));
  assert.ok(danger.includes('enabled:not-aria-disabled:hover:text-danger-700'));
  assert.ok(danger.includes('enabled:not-aria-disabled:hover:bg-danger-50'));
  assert.ok(!danger.includes('enabled:not-aria-disabled:hover:bg-ink-50'), 'one hover fill only');
  assert.ok(tokens(iconButtonClasses('neutral', 'default', true)).includes('aria-expanded:bg-ink-100'));
  assert.ok(!iconButtonClasses().includes('aria-expanded'));
  assert.ok(tokens(iconButtonClasses('neutral', 'tinted')).includes('enabled:not-aria-disabled:hover:bg-ink-100'));
  assert.ok(tokens(iconButtonClasses('neutral', 'bar')).includes('rounded-xl'));
});

test('no button wears the dark neutral fill: only the avatar and the chart and map tooltips use it', () => {
  const users = Object.fromEntries(files
    .map((file) => [file.name, (file.source.match(/bg-fill-neutral(?:-strong)?\b/g) ?? []).length])
    .filter(([, count]) => count > 0));
  assert.deepEqual(users, {
    'components/economics/CashFlowChart.tsx': 1,
    'components/economics/OperationalResults.tsx': 1,
    'components/editor/MapView.tsx': 1,
    'components/ui/Avatar.tsx': 1,
  });
  assert.deepEqual(files.filter((file) => /variant=(?:"outline"|\{'outline'\})|buttonClasses\('outline'/.test(file.source)).map((f) => f.name), []);
});

test('every icon button has a name, and the icon-only controls go through the shared component', () => {
  let uses = 0;
  for (const file of files.filter((f) => f.name.endsWith('.tsx'))) {
    for (const tag of openingTags(file.source, 'IconButton')) {
      uses += 1;
      assert.match(tag, /\slabel=(?:"[^"]+"|\{)/, `${file.name}: ${tag}`);
    }
    for (const tag of openingTags(file.source, 'RowButton')) assert.match(tag, /\slabel=(?:"[^"]+"|\{)/, `${file.name}: ${tag}`);
  }
  assert.equal(uses, 15, 'RowButton, modal, selection, version role, «⋯», menu, password, help, info popover, two panels, new version, three in the version tree');
  assert.match(source('components/ui/IconButton.tsx'), /<button type=\{type\} aria-label=\{label\}/);
  // The information icon's button (InfoPopover, in every page header) is named for assistive technology.
  assert.match(openingTags(source('components/ui/InfoPopover.tsx'), 'IconButton')[0], /\slabel="Más información"/);
});

test('the trash row buttons are the ones with the destructive hover', () => {
  for (const file of files.filter((f) => f.name.endsWith('.tsx') && f.source.includes('<RowButton'))) {
    for (const [block] of file.source.matchAll(/<RowButton\b(?:(?!<\/RowButton>)[\s\S])*<\/RowButton>/g)) {
      assert.equal(/tone="danger"/.test(block), block.includes('<TrashIcon'), `${file.name}: ${block}`);
    }
  }
});

/*
 * The text links, notice actions and <summary> that had only the browser's focus: how many tags of each file carry
 * the app's ring (`linkFocus` or `focusRing`). A new one in these files has to carry it too.
 */
const FOCUS_RINGS = {
  'components/comparison/ComparisonChart.tsx': { summary: 1 },
  'components/comparison/ComparisonResults.tsx': { summary: 1 },
  'components/comparison/DetailedReports.tsx': { Link: 1 },
  'components/comparison/PreviousComparisons.tsx': { Link: 1 },
  'components/comparison/ScenarioTile.tsx': { Link: 2 },
  'components/economics/CollapsibleBlock.tsx': { button: 1 },
  'components/economics/EconomicEditor.tsx': { button: 3 },
  'components/economics/EconomicResults.tsx': { summary: 4 },
  'components/economics/OperationalResults.tsx': { summary: 1 },
  'components/versionRoles/VersionRolesTab.tsx': { Link: 1 },
  'pages/ComparisonResultPage.tsx': { Link: 2 },
  'pages/LegacyEconomicsRedirect.tsx': { Link: 1 },
  'pages/ScenarioConfigurationPage.tsx': { Link: 1 },
  'pages/VersionScenariosPage.tsx': { Link: 3 },
};
/* A ring of its own or one of the shared looks that carries it (see linkAndMenuSystem.test.mjs). */
const RING = /\$\{(?:linkFocus|focusRing)\}|actionLinkClasses|textLinkClasses\(|disclosureClasses|sectionNavClasses\(/;

test('the links and summaries that had no focus ring of their own now carry the app one', () => {
  for (const [name, expected] of Object.entries(FOCUS_RINGS)) {
    for (const [element, count] of Object.entries(expected)) {
      const ringed = openingTags(source(name), element).filter((tag) => RING.test(tag));
      assert.equal(ringed.length, count, `${name} <${element}>`);
      if (element !== 'button') assert.equal(openingTags(source(name), element).length, count, `${name}: a <${element}> without it`);
    }
  }
  // The two actions of the editor's floating notices are chips, which carry `focusRing`.
  const editor = source('pages/EditorPage.tsx');
  for (const [handler, tone] of [['setConnectError\\(null\\)', 'warn'], ['setConnectingFrom\\(null\\)', 'brand']]) {
    assert.match(editor, new RegExp(`<button\\s+onClick=\\{\\(\\) => ${handler}\\}\\s+className=\\{chipClasses\\('${tone}'\\)\\}`), handler);
  }
  assert.match(source('components/ui/chipClasses.ts'), /\$\{focusRing\}/);
});

test('every <summary> in use shows keyboard focus', () => {
  // AdvancedEconomicEditor is not imported from anywhere (see the catalogue).
  for (const file of files.filter((f) => f.name.endsWith('.tsx') && !f.name.endsWith('AdvancedEconomicEditor.tsx'))) {
    for (const tag of openingTags(file.source, 'summary')) {
      assert.match(tag, /disclosureClasses|\$\{(?:linkFocus|focusRing)\}|focus-visible:/, `${file.name}: ${tag}`);
    }
  }
  assert.match(source('components/ui/disclosureClasses.ts'), /\$\{focusRing\}/);
});

/** WCAG contrast of two `oklch(L% C H)` or `#rrggbb` colours. */
function luminance(colour) {
  let rgb;
  const hex = colour.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    rgb = [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16) / 255)
      .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  } else {
    const [l, c, h] = colour.match(/oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)/).slice(1).map(Number);
    const a = c * Math.cos((h * Math.PI) / 180);
    const b = c * Math.sin((h * Math.PI) / 180);
    const L = l / 100;
    const [x, y, z] = [L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b,
      L - 0.0894841775 * a - 1.291485548 * b].map((v) => v ** 3);
    rgb = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z,
      -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z].map((v) => Math.min(1, Math.max(0, v)));
  }
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}
const contrast = (a, b) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

test('red text and every chip tone keep 4.5:1, at rest and on hover, in both themes', () => {
  const css = readFileSync(path.resolve(root, 'index.css'), 'utf8');
  const dark = css.indexOf("html[data-theme='dark'] {");
  const { chipClasses } = load(path.resolve(root, 'components/ui/chipClasses.ts'));
  // The soft destructive button's pair, and for each chip its text over its resting fill and over its hover.
  const pairs = [['danger-700', 'danger-50']];
  for (const tone of ['danger', 'warn', 'brand']) {
    const classes = tokens(chipClasses(tone));
    const ink = classes.find((token) => token.startsWith(`text-${tone}-`)).slice('text-'.length);
    for (const prefix of ['bg-', 'hover:bg-']) {
      pairs.push([ink, classes.find((token) => token.startsWith(`${prefix}${tone}-`)).slice(prefix.length)]);
    }
  }
  assert.equal(pairs.length, 7);
  for (const [theme, block] of [['light', css.slice(0, dark)], ['dark', css.slice(dark)]]) {
    const token = (name) => block.match(new RegExp(`--color-${name}: ([^;]+);`))[1].trim();
    for (const [ink, fill] of pairs) {
      const ratio = contrast(token(ink), token(fill));
      assert.ok(ratio >= 4.5, `${theme}: ${ink} on ${fill} is ${ratio.toFixed(2)}:1`);
    }
  }
  assert.match(source('components/versions/VersionTree.tsx'), /className=\{chipClasses\('danger'\)\}/);
});

test('the minimap toggle looks different while the minimap is open', () => {
  const canvas = source('components/editor/DiagramCanvas.tsx');
  assert.match(canvas, /aria-expanded=\{minimapOpen\}/);
  assert.match(canvas, /aria-expanded:border-control-border aria-expanded:bg-ink-100/);
});
