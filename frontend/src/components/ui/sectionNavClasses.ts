/** A link or button of the navigation between the sections of one screen; the current one carries `aria-current`. */
export const sectionNavClasses = (active: boolean) =>
  'inline-flex min-h-control-compact max-md:min-h-11 shrink-0 items-center rounded-lg px-3 text-left text-sm ' +
  'transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-focus ' +
  // The hover is ink-100: these sit on the page, which is itself ink-50.
  (active ? 'bg-brand-50 font-semibold text-brand-800' : 'font-medium text-ink-500 hover:bg-ink-100 hover:text-ink-700');
