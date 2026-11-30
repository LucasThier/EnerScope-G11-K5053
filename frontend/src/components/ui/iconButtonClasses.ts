/* The look of an icon-only button (see IconButton), written once like buttonClasses.ts. */
export type IconButtonTone = 'neutral' | 'danger';
/**
 * `default`: a white or page surface. `tinted`: a row that is itself filled with ink-50 on hover, so the button
 * steps to ink-100. `bar`: the top bar's menu button, with the radius and hover of the navigation.
 */
export type IconButtonSurface = 'default' | 'tinted' | 'bar';

const base =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink-500 transition-colors ' +
  'motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ' +
  'disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60';

/*
 * A disabled button, natively or by aria-disabled, does not answer to the pointer. The classes are written out whole:
 * Tailwind only generates what it can read in the source.
 */
const OPEN =
  'aria-expanded:bg-ink-100 aria-expanded:text-ink-800 aria-expanded:enabled:not-aria-disabled:hover:bg-ink-100';

const surfaces: Record<IconButtonSurface, { box: string; hover: string; open: string }> = {
  default: { box: 'rounded-control', hover: 'enabled:not-aria-disabled:hover:bg-ink-50', open: OPEN },
  tinted: { box: 'rounded-control', hover: 'enabled:not-aria-disabled:hover:bg-ink-100', open: OPEN },
  /* Its icon already changes (menu / close) while the drawer is open. */
  bar: { box: 'rounded-xl', hover: 'enabled:not-aria-disabled:hover:bg-nav-hover', open: '' },
};

const NEUTRAL_INK = 'enabled:not-aria-disabled:hover:text-ink-800';
const DANGER = 'enabled:not-aria-disabled:hover:bg-danger-50 enabled:not-aria-disabled:hover:text-danger-700';

/** `opens`: the button carries `aria-expanded`, so it also gets the look of «open». */
export function iconButtonClasses(
  tone: IconButtonTone = 'neutral',
  surface: IconButtonSurface = 'default',
  opens = false,
): string {
  const { box, hover, open } = surfaces[surface];
  return `${base} ${box} ${opens ? open : ''} ${tone === 'danger' ? DANGER : `${hover} ${NEUTRAL_INK}`}`;
}
