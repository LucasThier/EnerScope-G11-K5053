/*
 * The two looks of a link (docs/considerations.md, 2026-11-30, K2). A link that must look like a button is
 * `ButtonLink`, with the variants of buttonClasses.ts.
 */
import { linkFocus } from './focusClasses';

/**
 * An action of its own, «Ver resultados ›»: semibold green, no underline, 40px tall and 44px under 768px. `ActionLink`
 * adds the «›»; a back link, a toggle or a title takes the classes without it.
 */
export const actionLinkClasses =
  'inline-flex min-h-control-compact max-md:min-h-11 items-center gap-1.5 text-sm font-semibold text-brand-800 ' +
  `hover:text-brand-900 ${linkFocus}`;

/**
 * A link in a text: always underlined, in the size of the text around it. `inherit` takes the colour of that text (an
 * alert, a state). `standalone` is for one that is not inside a sentence: it gets the 40px (44px under 768px) target
 * that a word in a running line cannot have without breaking the line spacing.
 */
export function textLinkClasses(tone: 'brand' | 'inherit' = 'brand', standalone = false): string {
  const colour = tone === 'brand' ? 'text-brand-800 hover:text-brand-900 ' : '';
  const box = standalone ? 'inline-flex min-h-control-compact max-md:min-h-11 items-center gap-2 ' : '';
  return `font-semibold underline underline-offset-2 ${colour}${box}${linkFocus}`;
}
