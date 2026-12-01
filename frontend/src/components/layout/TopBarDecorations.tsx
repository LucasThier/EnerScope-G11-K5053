import { BellIcon, HelpIcon, SearchIcon } from '../ui/icons';

/**
 * Search, notifications and help, DECORATIVE on purpose: none of them does anything yet, so they are drawings in a
 * container hidden from screen readers, with nothing to focus, hover or click. When one gains a function it must become
 * a button with an `aria-label`, outside this hidden container. Under `md` they give their room to the trail.
 *
 * The container does not shrink, so the trail's nav, which `useTrailFit` measures, is what is left beside it.
 */
export function TopBarDecorations() {
  return (
    <div aria-hidden="true" data-topbar-decorations className="hidden shrink-0 items-center gap-6 text-ink-500 md:flex">
      <SearchIcon className="h-5 w-5" />
      <BellIcon className="h-5 w-5" />
      <HelpIcon className="h-5 w-5" />
    </div>
  );
}
