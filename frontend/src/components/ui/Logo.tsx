import markUrl from '../../assets/logo-mark.png';
import markInverseUrl from '../../assets/logo-mark-inverse.png';
import fullUrl from '../../assets/logo-full.png';
import fullInverseUrl from '../../assets/logo-full-inverse.png';
import markSidebarUrl from '../../assets/logo-mark-sidebar.png';
import fullSidebarUrl from '../../assets/logo-full-sidebar.png';

interface LogoProps {
  /** `mark` is the "ES" monogram alone, for tight spots like the top bar.
   * `full` adds the wordmark beneath it, for the sign-in page. */
  variant?: 'mark' | 'full';
  /** `xl` is the green sidebar's logo: 128px wide (about 53% of the 240px rail), height
   * follows the artwork. `md` (36px high) is no longer used by the rail. */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Names the artwork, not the surface: `dark` is the charcoal original for
   * light backgrounds, `light` is the white cut for dark ones (the ink turns
   * white, the greens are untouched). `sidebar` is the white cut with its dark
   * greens lifted so every graphic colour clears 3:1 on the green sidebar
   * (#114636), where the swoosh and the node of `light` fall to 1.6-1.9:1. */
  tone?: 'dark' | 'light' | 'sidebar';
  className?: string;
}

/** Intrinsic size of each file, declared on the element so the browser reserves
 * the right box before the image loads and the header does not shift. */
const ART = {
  mark: { dark: markUrl, light: markInverseUrl, sidebar: markSidebarUrl, width: 640, height: 332 },
  full: { dark: fullUrl, light: fullInverseUrl, sidebar: fullSidebarUrl, width: 640, height: 465 },
};

const HEIGHTS = {
  mark: { sm: 'h-8 w-auto', md: 'h-9 w-auto', lg: 'h-12 w-auto', xl: 'w-32 h-auto' },
  full: { sm: 'h-14 w-auto', md: 'h-16 w-auto', lg: 'h-20 w-auto', xl: 'w-32 h-auto' }, // md: between the two, unused so far
};

/**
 * EnerScope brand mark. Sized by height (or, for `xl`, by width) only — the other side follows the artwork's
 * own proportion, so it can never be squashed. Both files are keyed to
 * transparency, so they sit on the white chrome and on the ink-50 page alike;
 * `tone="light"` is the cut for the ink-900 surfaces and `tone="sidebar"` the
 * cut for the green rail.
 */
export function Logo({
  variant = 'mark',
  size = 'sm',
  tone = 'dark',
  className = '',
}: LogoProps) {
  const art = ART[variant];

  return (
    <img
      src={art[tone]}
      width={art.width}
      height={art.height}
      alt="EnerScope"
      className={`${HEIGHTS[variant][size]} object-contain ${className}`}
    />
  );
}
