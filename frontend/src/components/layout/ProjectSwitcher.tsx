import { useEffect, useId, useMemo, useRef, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { NO_PROJECTS_IN_ORGANIZATION, useActiveProject } from '../../hooks/useActiveProject';
import { useDismissable } from '../../hooks/useDismissable';
import { useMyOrganizations } from '../../hooks/useMyOrganizations';
import { projectSwitcherGroups, switcherHasMenu } from '../../utils/projectSwitcherGroups';
import { CheckIcon, ChevronDownIcon, FolderIcon } from '../ui/icons';

/** The plain labels (loading, failed, nothing to show): one line that gives way, with the whole text as tooltip. */
const statusClass = 'min-w-0 truncate text-sm text-ink-500';

const itemClass =
  'flex w-full items-center gap-2 px-3 py-2 text-left transition-colors ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus';

/** The menu's items in DOM order, which is the order the arrow keys walk. */
function menuItems(menu: HTMLUListElement | null): HTMLElement[] {
  return menu ? [...menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')] : [];
}

/**
 * Picks the project the app is working on, the one place the whole app shows
 * it. The trigger names the organization and the project; the menu groups the
 * projects by organization and lists the organizations without projects, with a
 * link to Proyectos for who may create one there. It only picks: neither
 * projects nor organizations are created here.
 *
 * It renders a plain label instead of a menu whenever there is nothing to offer
 * — while the list loads, when it failed, or with a single project and no empty
 * organization — so the chevron only ever appears next to a menu that opens.
 *
 * The trigger is set in ink, not brand green: it names the current context
 * rather than offering an action. Green marks the selected row inside the menu.
 */
export function ProjectSwitcher() {
  const { projects, activeProject, isLoading, error, selectProject } = useActiveProject();
  const { organizations } = useMyOrganizations();
  const { isOpen, ref, close, toggle } = useDismissable<HTMLDivElement>();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLUListElement>(null);

  const groups = useMemo(() => projectSwitcherGroups(projects, organizations), [projects, organizations]);
  const activeId = activeProject?.id ?? null;

  useEffect(() => {
    if (!isOpen) return;
    const items = menuItems(menuRef.current);
    const current = items.findIndex((item) => item.dataset.projectId === activeId);
    items[current < 0 ? 0 : current]?.focus();
  }, [isOpen, activeId]);

  if (isLoading) {
    return <span className={statusClass} title="Cargando proyectos…">Cargando proyectos…</span>;
  }
  if (error) {
    return <span className={statusClass} title="Proyectos no disponibles">Proyectos no disponibles</span>;
  }

  if (!switcherHasMenu(groups, activeId)) {
    if (!activeProject) return <span className={statusClass} title="Sin proyectos">Sin proyectos</span>;
    return (
      <span className="flex h-10 min-w-0 max-w-[7.5rem] items-center gap-2 px-1 sm:max-w-[12rem] lg:max-w-[22rem]">
        <FolderIcon className="h-4 w-4 shrink-0 text-ink-500" />
        <span className="truncate text-sm" title={`${activeProject.organizationName} / ${activeProject.name}`}>
          {/* Below sm the organization is not drawn, but a screen reader still hears it. */}
          <span className="sr-only sm:hidden">{activeProject.organizationName} / </span>
          <span className="hidden text-ink-500 sm:inline">{activeProject.organizationName} / </span>
          <span className="font-medium text-ink-800">{activeProject.name}</span>
        </span>
      </span>
    );
  }

  function focusItem(index: number) {
    const items = menuItems(menuRef.current);
    const count = items.length;
    items[((index % count) + count) % count]?.focus();
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const current = menuItems(menuRef.current).indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        focusItem(current + 1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem(current - 1);
        break;
      case 'Home':
        event.preventDefault();
        focusItem(0);
        break;
      case 'End':
        event.preventDefault();
        focusItem(-1);
        break;
      case 'Escape':
        event.preventDefault();
        close();
        triggerRef.current?.focus();
        break;
      case 'Tab':
        close();
        break;
      case ' ':
        // Unlike a button, a link is not activated by the space bar on its own.
        if (document.activeElement instanceof HTMLAnchorElement) {
          event.preventDefault();
          document.activeElement.click();
        }
        break;
      default:
        break;
    }
  }

  const triggerLabel = activeProject
    ? `Proyecto activo: ${activeProject.name}, de ${activeProject.organizationName}`
    : 'Elegí un proyecto';

  return (
    // Below sm the wrapper is not positioned, so the menu hangs from the header's right edge: anchored to this narrow
    // button it would start off screen.
    <div ref={ref} className="flex min-w-0 sm:relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={isOpen ? menuId : undefined}
        aria-label={triggerLabel}
        title={activeProject ? `${activeProject.organizationName} / ${activeProject.name}` : undefined}
        className={
          'flex h-control-compact min-w-0 max-w-[7.5rem] items-center gap-2 rounded-control border border-control-border bg-nav px-2.5 ' +
          'transition-colors hover:bg-nav-hover focus:outline-none focus-visible:ring-2 ' +
          'focus-visible:ring-focus sm:max-w-[12rem] lg:max-w-[22rem]'
        }
      >
        <FolderIcon className="h-4 w-4 shrink-0 text-ink-500" />
        <span className="truncate text-sm">
          {activeProject ? (
            <>
              <span className="hidden text-ink-500 sm:inline">{activeProject.organizationName} / </span>
              <span className="font-medium text-ink-800">{activeProject.name}</span>
            </>
          ) : (
            <span className="text-ink-500">Elegí un proyecto</span>
          )}
        </span>
        <ChevronDownIcon
          className={`h-4 w-4 shrink-0 text-ink-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && (
        <ul
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Cambiar de proyecto"
          onKeyDown={handleMenuKeyDown}
          className={
            'absolute right-4 top-full z-20 mt-2 max-h-96 sm:right-0 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto ' +
            'rounded-xl border border-ink-100 bg-raised py-1 shadow-float'
          }
        >
          {groups.map((group) => {
            const headingId = `${menuId}-${group.organizationId}`;
            return (
              <li key={group.organizationId} role="none" className="border-t border-ink-100 first:border-t-0">
                <p id={headingId} className="break-words px-3 pb-1 pt-2 text-sm font-semibold text-ink-500">
                  {group.organizationName}
                </p>
                <ul role="group" aria-labelledby={headingId}>
                  {group.projects.map((project) => {
                    const isActive = project.id === activeId;
                    return (
                      <li key={project.id} role="none">
                        <button
                          data-project-id={project.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={isActive}
                          onClick={() => {
                            selectProject(project.id);
                            close();
                            triggerRef.current?.focus();
                          }}
                          className={itemClass + ' ' + (isActive ? 'bg-nav-active' : 'hover:bg-nav-hover')}
                        >
                          <span
                            className={
                              'min-w-0 flex-1 truncate text-sm ' +
                              (isActive ? 'font-semibold text-brand-900' : 'text-ink-700')
                            }
                          >
                            {project.name}
                          </span>
                          {isActive && <CheckIcon className="h-4 w-4 shrink-0 text-brand-900" />}
                        </button>
                      </li>
                    );
                  })}
                  {group.projects.length === 0 && (
                    <>
                      <li role="none">
                        <button
                          type="button"
                          role="menuitem"
                          aria-disabled="true"
                          className={itemClass + ' cursor-default text-sm text-ink-500'}
                        >
                          {NO_PROJECTS_IN_ORGANIZATION}
                        </button>
                      </li>
                      {group.canCreateProject && (
                        <li role="none">
                          <Link
                            to="/projects"
                            role="menuitem"
                            aria-describedby={headingId}
                            onClick={() => {
                              close();
                              triggerRef.current?.focus();
                            }}
                            className={itemClass + ' text-sm font-semibold text-brand-800 underline underline-offset-2 hover:bg-nav-hover'}
                          >
                            Ir a Proyectos
                          </Link>
                        </li>
                      )}
                    </>
                  )}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
