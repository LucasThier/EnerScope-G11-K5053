/*
 * The one clickable chip: a 24px pill with a tint of its tone. What is drawn stays small; an `::after` makes the area
 * 40px tall, and 44px under 768px.
 */
import { focusRing } from './focusClasses';

export type ChipTone = 'danger' | 'warn' | 'brand';

const tones: Record<ChipTone, string> = {
  danger: 'bg-danger-50 text-danger-700 hover:bg-danger-100',
  warn: 'bg-warn-100 text-warn-800 hover:bg-warn-200',
  brand: 'bg-brand-100 text-brand-900 hover:bg-brand-200',
};

/** `wrap` lets a long label break onto a second line (a chip that only informs inside a narrow column) instead of staying on one. */
export const chipClasses = (tone: ChipTone, wrap = false) =>
  `relative inline-flex min-h-6 min-w-6 items-center justify-center gap-1 ${wrap ? 'text-left' : 'whitespace-nowrap'} rounded-full px-2 py-0.5 text-xs ` +
  'font-semibold ' +
  'transition-colors motion-reduce:transition-none after:absolute after:inset-x-0 after:-inset-y-2 ' +
  `max-md:after:-inset-y-2.5 ${focusRing} ${tones[tone]}`;
