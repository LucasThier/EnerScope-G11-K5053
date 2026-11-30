import { Link, useLocation } from 'react-router-dom';
import { useProjectAccessCache } from '../../hooks/useProjectAccessCache';
import { useSidebar } from '../../hooks/useSidebar';
import { useTheme } from '../../hooks/useTheme';
import { useTrailFit } from '../../hooks/useTrailFit';
import { projectAccessView } from '../../utils/projectAccessState';
import { linkFocus } from '../ui/focusClasses';
import { ChevronRightIcon, CloseIcon, MenuIcon } from '../ui/icons';
import { Logo } from '../ui/Logo';
import { upperLevelsFor, type UpperLevel } from './navItems';
import { ProjectSwitcher } from './ProjectSwitcher';
import { TopBarDecorations } from './TopBarDecorations';
import { UserMenu } from './UserMenu';

/**
 * The levels of the route, with the version's name on its own level when the project's access, which the screen under
 * the bar already asks for, is at hand. The bar asks for nothing itself.
 */
function useTrailLevels(pathname: string): UpperLevel[] {
  const { state } = useProjectAccessCache();
  const { access } = projectAccessView(state, /^\/projects\/([^/]+)/.exec(pathname)?.[1]);
  return upperLevelsFor(pathname).map((level) => {
    const name = access?.versions.find((version) => version.versionId === level.versionId)?.versionName;
    return name ? { ...level, label: `Escenarios de la versión: ${name}` } : level;
  });
}

/**
 * The application header: the menu button and brand, then the trail (the project switcher and the levels above a nested
 * screen) and, at the right, three decorative icons (`TopBarDecorations`) and the signed-in user. It never carries a screen's title: every screen, the editor included,
 * has its h1 in the page. It spans the full width and sits above the sidebar, so the project the trail starts with
 * reads as scoping the whole app rather than one section.
 *
 * The horizontal padding is 24px, and the menu button pulls 8px back into it so its 44px hit area is optically flush
 * with the edge rather than indented. With the sidebar fixed, the switcher's pill starts on the pages' left edge.
 *
 * Names are never cut: see `useTrailFit` for the order in which the trail gives way. The bar keeps its height; only a
 * name too long even for the wrapped lines makes the list scroll.
 */
export function TopBar() {
  const { isFixed, isVisible, menuId, menuButtonRef, toggle } = useSidebar();
  const { resolved } = useTheme();
  const { pathname } = useLocation();
  const levels = useTrailLevels(pathname);
  const trailRef = useTrailFit();
  const action = isVisible ? 'Cerrar menú' : 'Abrir menú';

  return (
    <header
      className={
        'relative z-50 flex h-14 shrink-0 items-center border-b border-ink-100 bg-surface ' +
        'supports-[backdrop-filter]:bg-surface/92 supports-[backdrop-filter]:backdrop-blur-md lg:h-16'
      }
    >
      <div
        className={
          'flex h-full shrink-0 items-center gap-2 sm:gap-3 ' +
          (isFixed ? 'w-60' : 'pl-4 pr-1 sm:pr-2 lg:pl-6')
        }
      >
        {!isFixed && (
          <button
            ref={menuButtonRef}
            type="button"
            onClick={toggle}
            aria-label={action}
            aria-expanded={isVisible}
            aria-controls={menuId}
            title={`${action} (Ctrl/⌘ B)`}
            className={
              '-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-ink-500 ' +
              'transition-colors hover:bg-nav-hover hover:text-ink-700 focus:outline-none ' +
              'focus-visible:ring-2 focus-visible:ring-focus'
            }
          >
            {isVisible ? <CloseIcon /> : <MenuIcon />}
          </button>
        )}
        {/* Fixed, the green sidebar runs the full height and carries the logo
            over this cell, which stays as an empty 240px spacer so the trail
            starts to the rail's right. */}
        {!isFixed && (
          <Link
            to="/app"
            aria-label="EnerScope, ir al inicio"
            className="flex shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            <Logo variant="mark" tone={resolved === 'dark' ? 'light' : 'dark'} />
          </Link>
        )}
      </div>

      {/* Where one is working and where one comes from: the project, then the levels above a nested screen, never the
          screen itself. Separators go only between them. Under md the levels give way to the page's «volver». From sm
          the switcher's menu hangs from this nav; the list inside it is what scrolls in the extreme case. */}
      <nav
        ref={trailRef}
        aria-label="Ruta de navegación"
        className={'group/trail flex h-full min-w-0 flex-1 items-center sm:relative ' + (isFixed ? 'ml-5' : 'ml-1')}
      >
        <ol
          className={
            'flex w-max items-center gap-x-1.5 px-1 py-0.5 group-data-[fit=wrap]/trail:max-h-full ' +
            'group-data-[fit=wrap]/trail:w-full group-data-[fit=wrap]/trail:flex-wrap ' +
            'group-data-[fit=wrap]/trail:overflow-y-auto'
          }
        >
          <li className="flex shrink-0 items-center group-data-[fit=wrap]/trail:min-w-0 group-data-[fit=wrap]/trail:max-w-full group-data-[fit=wrap]/trail:shrink">
            <ProjectSwitcher />
          </li>
          {levels.map((level) => (
            <li
              key={level.to}
              className="hidden shrink-0 items-center gap-1.5 group-data-[fit=wrap]/trail:min-w-0 group-data-[fit=wrap]/trail:max-w-full group-data-[fit=wrap]/trail:shrink md:flex"
            >
              <ChevronRightIcon className="h-3.5 w-3.5 shrink-0 text-ink-400" />
              <Link
                to={level.to}
                className={`min-w-0 whitespace-nowrap text-sm text-ink-500 transition-colors hover:text-ink-700 group-data-[fit=wrap]/trail:whitespace-normal group-data-[fit=wrap]/trail:leading-4 group-data-[fit=wrap]/trail:[overflow-wrap:anywhere] ${linkFocus}`}
              >
                {level.label}
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex shrink-0 items-center gap-4 pl-1 pr-4 sm:pl-4 lg:pr-6">
        <TopBarDecorations />
        <UserMenu />
      </div>
    </header>
  );
}
