/*
 * Block headings, as on the cards of Inicio. Both stay under the page's `h1` (24/32px). Layout classes (margins,
 * truncation) are added at the call site; size, weight and colour are not.
 */

/** A block's `h2`: 18/28px. */
export const blockHeading = 'text-lg font-semibold text-ink-800';

/** An `h3` inside a block: 16/24px. */
export const subHeading = 'text-base font-semibold text-ink-800';

/** The `h2` of a small popover (the canvas help): 14/20px, so that it does not outweigh what it holds. */
export const popoverHeading = 'text-sm font-semibold text-ink-800';
