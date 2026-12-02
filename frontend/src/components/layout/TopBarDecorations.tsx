import { iconButtonClasses } from '../ui/iconButtonClasses';
import { BellIcon, HelpIcon, SearchIcon } from '../ui/icons';

/** The user guide, a static file of `public/guia/`. The file is named so that the router never takes the address. */
export const GUIDE_HREF = '/guia/index.html';

/** An `<a>` is never `:enabled`, so the hover of the icon button (written for `enabled:` controls) is repeated for it. */
const LINK_HOVER = 'hover:bg-nav-hover hover:text-ink-800';

/**
 * Search and notifications, DECORATIVE on purpose: neither does anything yet, so they are drawings in a container hidden
 * from screen readers, with nothing to focus, hover or click. When one gains a function it must become a
 * button with an `aria-label`, outside this hidden container. The question mark is the exception: it is a real link to the user guide,
 * named «Guía de uso», which opens in a new tab and has the 44px area and focus ring of an icon button. Under `md` all
 * three give their room to the trail.
 *
 * The container does not shrink, so the trail's nav, which `useTrailFit` measures, is what is left beside it.
 */
export function TopBarDecorations() {
  return (
    <div data-topbar-icons className="hidden shrink-0 items-center gap-3 md:flex">
      <div aria-hidden="true" data-topbar-decorations className="flex items-center gap-6 text-ink-500">
        <SearchIcon className="h-5 w-5" />
        <BellIcon className="h-5 w-5" />
      </div>
      <a
        href={GUIDE_HREF}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Guía de uso"
        data-topbar-guide
        className={`${iconButtonClasses('neutral', 'bar')} ${LINK_HOVER}`}
      >
        <HelpIcon className="h-5 w-5" />
      </a>
    </div>
  );
}
