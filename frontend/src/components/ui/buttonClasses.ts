/*
 * The look of a button, written once so that what is not a <button> but must
 * look like one (see ButtonLink) cannot drift from the real thing, in the same
 * way controlClasses.ts holds the form controls.
 */
import { textLinkClasses } from './linkClasses';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'danger-soft' | 'ghost' | 'link' | 'on-dark';
export type ButtonSize = 'md' | 'compact';
type Variant = ButtonVariant;
type Size = ButtonSize;


const base =
  'inline-flex items-center justify-center gap-2 rounded-control text-sm font-semibold ' +
  'transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ' +
  'focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60 ' +
  'motion-reduce:transition-none';

const sizes: Record<Size, string> = {
  md: 'h-control px-5',
  /* 40px on a wide window; under 768px it grows to the 44px touch target. */
  compact: 'h-control-compact max-md:h-11 px-4',
};

const variants: Record<Exclude<Variant, 'link'>, string> = {
  primary: 'bg-brand-800 text-on-accent hover:bg-brand-900 focus-visible:ring-focus',
  /* The one secondary: an edge and no fill, so it never outweighs the primary action on its screen. */
  secondary:
    'border border-control-border bg-transparent text-ink-700 hover:bg-ink-50 hover:text-ink-800 focus-visible:ring-focus',
  danger: 'bg-danger-600 text-on-accent hover:bg-danger-700 focus-visible:ring-danger-700',
  /* A destructive action that opens a confirmation, or sits among ordinary ones: red text, filled only on hover. */
  'danger-soft': 'bg-transparent text-danger-700 hover:bg-danger-50 focus-visible:ring-danger-700',
  ghost: 'bg-transparent text-ink-600 hover:bg-ink-50 hover:text-ink-800 focus-visible:ring-focus',
  'on-dark':
    'bg-spotlight-action text-spotlight-action-text hover:bg-spotlight-action/90 ' +
    'focus-visible:ring-white focus-visible:ring-offset-spotlight!',
};

/** The colours and edge of a variant alone, for a control with its own box (the quick accesses of Inicio). */
export const buttonLook = (variant: Exclude<Variant, 'link'>) => variants[variant];

/** The classes of a button, for what looks like one but is not a `<button>` (see `ButtonLink`). */
export function buttonClasses(variant: Variant = 'primary', size: Size = 'md'): string {
  // A «link» button is a standalone text link: it has no box and no size.
  if (variant === 'link') {
    return `${textLinkClasses('brand', true)} text-sm disabled:cursor-not-allowed disabled:opacity-60`;
  }
  return `${base} ${sizes[size]} ${variants[variant]}`;
}
