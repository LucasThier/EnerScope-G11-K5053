import { iconButtonClasses } from '../ui/iconButtonClasses';
import { HelpIcon } from '../ui/icons';

/** The user guide, a static file of `public/guia/`. The file is named so that the router never takes the address. */
export const GUIDE_HREF = '/guia/index.html';

/** An `<a>` is never `:enabled`, so the hover of the icon button (written for `enabled:` controls) is repeated for it. */
const LINK_HOVER = 'hover:bg-nav-hover hover:text-ink-800';

/**
 * The top bar's one icon: the question mark, a real link to the user guide, named «Guía de uso», which opens in a new tab
 * and has the 44px area and focus ring of an icon button. It is drawn from `md` up; under `md` it gives its room to the trail.
 * (The component keeps its old name: the search and notification drawings that were decoration beside it are gone.)
 *
 * The container does not shrink, so the trail's nav, which `useTrailFit` measures, is what is left beside it.
 */
export function TopBarDecorations() {
  return (
    <div data-topbar-icons className="hidden shrink-0 items-center md:flex">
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
