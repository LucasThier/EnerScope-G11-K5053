import { Link, useLocation } from 'react-router-dom';
import { useSidebar } from '../../hooks/useSidebar';
import { useTheme } from '../../hooks/useTheme';
import { linkFocus } from '../ui/focusClasses';
import { CloseIcon, MenuIcon } from '../ui/icons';
import { Logo } from '../ui/Logo';
import { topBarTitleFor, upperLevelsFor } from './navItems';
import { ProjectSwitcher } from './ProjectSwitcher';
import { UserMenu } from './UserMenu';

/**
 * The application header: the menu button and brand on the left, links to the
 * levels above a nested screen next to them, and the active project and
 * signed-in user on the right (a full-height screen such as the editor shows
 * its title, its h1, in place of the links). It spans the full width and sits above the sidebar, so the
 * project shown here reads as scoping the whole app rather than one section.
 *
 * The horizontal padding is 24px, and the menu button pulls 8px back into it so
 * its 44px hit area is optically flush with the edge rather than indented.
 */
export function TopBar() {
  const { isFixed, isVisible, menuId, menuButtonRef, toggle } = useSidebar();
  const { resolved } = useTheme();
  const { pathname } = useLocation();
  const levels = upperLevelsFor(pathname);
  const title = topBarTitleFor(pathname);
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
          'flex h-full shrink-0 items-center gap-2 px-4 sm:gap-3 lg:px-6 ' + (isFixed ? 'w-60' : '')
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
            over this cell, which stays as an empty 240px spacer so the levels
            still start to the rail's right. */}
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

      {/* A full-height screen's title (the editor): its h1, where the upper levels would go. Below md those
          are hidden and so is the title, which stays for screen readers. */}
      {title && (
        <div className="min-w-0 flex-1 lg:pl-6">
          <h1 className="sr-only text-sm font-medium text-ink-800 md:not-sr-only">
            {title}
          </h1>
        </div>
      )}

      {/* Where one comes from: the levels above a nested screen, never the screen itself (its h1 is in the page) nor
          the project (the switcher names it). Under md the page's «volver» takes their place. It does not shrink, so a
          long project name cannot squeeze it out: the switcher gives way. */}
      {!title && levels.length > 0 && (
        <nav aria-label="Ubicación" className="hidden shrink-0 grow items-center md:flex lg:pl-6">
          <ol className="flex items-center gap-1.5">
            {levels.map((level) => (
              <li key={level.to} className="flex items-center gap-1.5">
                <Link
                  to={level.to}
                  className={`whitespace-nowrap text-sm text-ink-500 transition-colors hover:text-ink-700 ${linkFocus}`}
                >
                  {level.label}
                </Link>
                <span aria-hidden="true" className="text-sm text-ink-400">
                  /
                </span>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {/* The one block that gives way on a narrow screen: the project's name truncates, while the menu button, the
          brand and the user menu keep their size. Below sm it has no left padding (the left block's is enough). */}
      <div className="ml-auto flex min-w-0 items-center gap-1 pr-4 sm:gap-2 sm:pl-4 lg:px-6">
        <ProjectSwitcher />
        <div className="hidden h-8 w-px shrink-0 bg-ink-100 sm:block" aria-hidden="true" />
        <div className="shrink-0">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
