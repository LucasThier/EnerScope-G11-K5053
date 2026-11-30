/*
 * The one segmented control: a bordered group, the chosen segment filled green. The segments are 38px inside the 1px
 * border (40px of control) and 44px under 768px. `fill` shares the whole width among them.
 */
export const segmentGroupClasses = (fill = false) =>
  `${fill ? 'flex' : 'inline-flex'} overflow-hidden rounded-control border border-control-border bg-surface`;

export const segmentClasses = (selected: boolean, fill = false) =>
  'inline-flex min-h-[2.375rem] max-md:min-h-11 items-center justify-center gap-1.5 text-sm font-medium ' +
  'transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ' +
  `${fill ? 'flex-1 px-1 ' : 'min-w-12 px-3 '}` +
  (selected
    ? 'bg-brand-800 text-on-accent focus-visible:ring-on-accent'
    : 'bg-surface text-ink-600 hover:bg-ink-50 focus-visible:ring-focus');
