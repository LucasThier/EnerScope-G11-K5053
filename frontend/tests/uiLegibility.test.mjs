import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Static guards for what a reader can and cannot read or hit:
 *   - ink-300 and ink-400 are never a text colour (3.44:1 or less on white),
 *   - the tabs have a 44px touch target and the row buttons a 44×44 one,
 *   - sections are 24px apart (space-y-6), never space-y-5 or space-y-10,
 *   - a section heading is text-lg, never text-xl,
 *   - nothing sets a colour on a <Button> that its variant already sets, not even to override it with `!`,
 *   - arbitrary pixel font sizes live only where the type scale documents them.
 * The ratios and the scale are in index.css and in frontend/README.md.
 */
const root = fileURLToPath(new URL('../src/', import.meta.url));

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
const countByFile = (pattern, only = () => true) =>
  Object.fromEntries(
    files
      .filter((file) => only(file))
      .map((file) => [file.name, (file.source.match(pattern) ?? []).length])
      .filter(([, count]) => count > 0),
  );

test('the scan reaches the app', () => {
  assert.ok(files.length > 150, `${files.length} files`);
});

/**
 * `text-ink-300` / `text-ink-400` where the colour is not a reading colour. A
 * prefixed one (`placeholder:`, `disabled:`) is allowed by the contract in
 * index.css and is not matched. The count per file is exact.
 */
const INK_TEXT_EXCEPTIONS = {
  'components/ui/SearchField.tsx': 1, // the magnifier icon, drawn with currentColor
  'components/dashboard/RecentProjectsList.tsx': 1, // a chevron icon
  'components/layout/TopBar.tsx': 1, // an aria-hidden separator glyph
};

test('ink-300 and ink-400 are not a text colour, apart from the documented decorative uses', () => {
  const found = countByFile(/(?<![\w:-])text-ink-(?:300|400)\b/g);
  assert.deepEqual(found, INK_TEXT_EXCEPTIONS);
});

test('the tabs are a 44px touch target without being wider or looking different', () => {
  // Both kinds of tabs take their classes from one place.
  for (const file of ['components/ui/Tabs.tsx', 'components/ui/RouteTabs.tsx']) {
    assert.match(source(file), /className=\{tabClasses\((?:selected|tab\.active)\)\}/, file);
  }
  const tabs = source('components/ui/tabClasses.ts');
  const classes = tabs.match(/'-mb-px border-b-2[\s\S]*?'relative after:[^']*'/);
  assert.ok(classes, 'the tab button classes were not found');
  const tokens = classes[0].replace(/\/\/[^\n]*/g, '').match(/[\w:\-\[\]]+/g);
  const px = (token) => Number(token.match(/(\d+)$/)[1]) * 4;
  const padding = px(tokens.find((token) => /^py-\d+$/.test(token)));
  const extension = px(tokens.find((token) => /^after:-inset-y-\d+$/.test(token)));
  const textSmLineHeight = 20; // text-sm: 1.25rem
  assert.ok(tokens.includes('text-sm') && tokens.includes('relative') && tokens.includes('after:absolute'));
  assert.ok(tokens.includes('after:inset-x-0'), 'the area must not widen past the tab');
  assert.equal(padding * 2 + textSmLineHeight + extension * 2, 44);
});

test('no <Button> carries a colour, border or radius its variant already sets, not even with `!`', () => {
  const offenders = files
    .filter((file) => file.name.endsWith('.tsx'))
    .flatMap((file) =>
      [...file.source.matchAll(/<(?:Button|ButtonLink|IconButton)\b((?:=>|[^>])*?)>/g)].flatMap((tag) => {
        const className = tag[1].match(/className="([^"]*)"/);
        if (!className) return [];
        return className[1]
          .split(/\s+/)
          .filter((token) => /^!?(?:hover:|focus|bg-|text-(?:ink|brand|danger|warn|on|white)|border|ring|rounded)/.test(token))
          .map((token) => `${file.name}: ${token}`);
      }),
    );
  assert.deepEqual(offenders, []);
});

/**
 * Arbitrary pixel sizes, with the step of the type scale each one is. The
 * count per file is exact. 11px is the "micro" step (badges, small captions,
 * the sidebar's section titles). Nothing goes below it: the value-chain node
 * card, which had the one 10px size, uses `text-xs` (12px) since paso 2d.
 */
const PIXEL_SIZES = {
  'components/layout/Sidebar.tsx': 1, // micro: section title of the rail
  'components/projects/ProjectsTable.tsx': 1, // micro: "Activo" badge
  'pages/VersionsIndexPage.tsx': 1, // micro: badge
};

test('arbitrary pixel font sizes appear only where the scale documents them', () => {
  assert.deepEqual(countByFile(/\btext-\[\d+(?:\.\d+)?px\]/g, (file) => file.name.endsWith('.tsx')), PIXEL_SIZES);
});

test('a row button is the 44px icon button, and its negative margin stays inside the row padding', () => {
  const row = source('components/ui/RowButton.tsx');
  assert.match(row, /<IconButton\b/);
  const margin = Number(row.match(/className="-my-([\d.]+)"/)[1]) * 4;
  assert.match(source('components/ui/iconButtonClasses.ts'), /\bh-11 w-11 shrink-0\b/);
  // It takes 24px of a row's height. A standard table cell pads 12px (py-3) around it and a project row is h-14, so
  // the 44px area never reaches the next row.
  assert.equal(44 - margin * 2, 24);
  assert.ok(margin <= 12, `${margin}px of overhang vs 12px of cell padding`);
  assert.match(source('components/ui/tableClasses.ts'), /tableBodyCell = 'px-4 py-3/);
  assert.match(source('components/projects/ProjectsTable.tsx'), /h-14/);
  // The version tree draws its icon buttons at their own 44px, with no negative margin: they cannot reach another row.
  assert.doesNotMatch(source('components/versions/VersionTree.tsx'), /(?<![\w-])-m[xytblr]?-/);
});

test('sections are 24px apart: no space-y-5 and no space-y-10 anywhere', () => {
  assert.deepEqual(countByFile(/\bspace-y-(?:5|10)\b/g, (file) => file.name.endsWith('.tsx')), {});
});

test('a section heading (h2) is text-lg, never text-xl', () => {
  assert.deepEqual(countByFile(/<h2\b[^>]*\btext-xl\b/g, (file) => file.name.endsWith('.tsx')), {});
});
