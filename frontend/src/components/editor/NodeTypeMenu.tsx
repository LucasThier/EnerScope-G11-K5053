import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { useTheme } from '../../hooks/useTheme';
import type { NodeType } from '../../types/diagram';
import { buttonClasses } from '../ui/buttonClasses';
import { PlusIcon } from '../ui/icons';
import { addMenuMaxHeight } from './canvasLayout';
import { NODE_TYPE_GROUPS, verticalColor } from './nodeCatalog';
import { NodeIcon } from './nodeIcons';
import { menuItemClasses } from '../ui/menuItemClasses';

/** The menu's accessible name. */
export const NODE_TYPE_MENU_LABEL = 'Tipo de nodo';

/** Marks the element whose top edge (plus the top tool row) the open menu must not pass. */
export const CANVAS_BOUNDS_ATTRIBUTE = 'data-canvas-bounds';

/** The menu's items in DOM order, which is the order the arrow keys walk. */
function menuItems(menu: HTMLUListElement | null): HTMLButtonElement[] {
  return menu ? [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')] : [];
}

interface NodeTypeMenuProps {
  /** A type was chosen: the menu has closed; the page opens the form for it. */
  onPick: (type: NodeType) => void;
  disabled?: boolean;
  /** On a narrow canvas only the «+» shows; the name stays for assistive technology and as a tooltip. */
  iconOnly?: boolean;
}

/**
 * «Agregar nodo»: a menu button at the bottom middle of the canvas whose menu
 * lists the twelve node types, grouped along the value chain, each with its
 * icon, colour and full name. It opens upwards and scrolls inside when the
 * canvas is too short. Enter, space or a click open it on the first type;
 * the arrows, Home and End walk it; Escape closes it and gives the focus back
 * to the button; Tab or a click outside close it. Choosing a type closes it
 * and hands the type to the page, whose form then takes the focus.
 * Shown only to who may edit; the page decides that.
 */
export function NodeTypeMenu({ onPick, disabled = false, iconOnly = false }: NodeTypeMenuProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [maxHeight, setMaxHeight] = useState<number | undefined>(undefined);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLUListElement | null>(null);
  // Which item takes the focus when the menu opens: the first, or the last (ArrowUp on the button).
  const openAtRef = useRef<'first' | 'last'>('first');

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  // Before paint: as tall as the canvas allows above the button, under the top tool row.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const bounds = wrapRef.current?.closest(`[${CANVAS_BOUNDS_ATTRIBUTE}]`)?.getBoundingClientRect();
    setMaxHeight(addMenuMaxHeight(triggerRef.current.getBoundingClientRect().top, bounds?.top ?? 0, bounds?.width));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const items = menuItems(menuRef.current);
    items[openAtRef.current === 'last' ? items.length - 1 : 0]?.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    // Capture phase: the canvas's pan handler stops the event before it bubbles up.
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open]);

  // Losing the permission or starting a save while open closes it.
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function focusItem(index: number) {
    const items = menuItems(menuRef.current);
    const count = items.length;
    items[((index % count) + count) % count]?.focus();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    openAtRef.current = event.key === 'ArrowUp' ? 'last' : 'first';
    setOpen(true);
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const current = menuItems(menuRef.current).indexOf(document.activeElement as HTMLButtonElement);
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
        // The canvas's own Escape (clear the selection, cancel a connection) must not run as well.
        event.stopPropagation();
        close(true);
        break;
      case 'Tab':
        close(false);
        break;
      default:
        break;
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        className={buttonClasses('primary', 'compact')}
        disabled={disabled}
        onClick={() => {
          openAtRef.current = 'first';
          setOpen(!open);
        }}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title={iconOnly ? 'Agregar nodo' : undefined}
      >
        <PlusIcon className="h-4 w-4" />
        {iconOnly ? <span className="sr-only">Agregar nodo</span> : 'Agregar nodo'}
      </button>
      {open && (
        <NodeTypeMenuList
          id={menuId}
          listRef={menuRef}
          maxHeight={maxHeight}
          onKeyDown={handleMenuKeyDown}
          onPick={(type) => {
            close(false);
            onPick(type);
          }}
        />
      )}
    </div>
  );
}

interface NodeTypeMenuListProps {
  id: string;
  onPick: (type: NodeType) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLUListElement>) => void;
  listRef?: Ref<HTMLUListElement>;
  maxHeight?: number;
}

/**
 * The open menu: one `group` per stretch of the value chain, named by its
 * heading, with a `menuitem` per node type (icon in its category colour and
 * the full name, never cut). Items are 40px tall (44px under 768px); it
 * scrolls inside past `maxHeight`.
 */
export function NodeTypeMenuList({ id, onPick, onKeyDown, listRef, maxHeight }: NodeTypeMenuListProps) {
  const { resolved } = useTheme();
  return (
    <ul
      ref={listRef}
      id={id}
      role="menu"
      aria-label={NODE_TYPE_MENU_LABEL}
      onKeyDown={onKeyDown}
      style={maxHeight === undefined ? undefined : { maxHeight }}
      className={
        'absolute bottom-full left-1/2 z-40 mb-3 w-72 max-w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto ' +
        'overscroll-contain rounded-xl border border-ink-100 bg-raised py-1 shadow-float'
      }
    >
      {NODE_TYPE_GROUPS.map((group) => {
        const headingId = `${id}-${group.id}`;
        return (
          <li key={group.id} role="none" className="border-t border-ink-100 first:border-t-0">
            <p id={headingId} className="px-3 pb-0.5 pt-1.5 text-xs font-semibold text-ink-500">
              {group.label}
            </p>
            <ul role="group" aria-labelledby={headingId} className="px-1 pb-1">
              {group.specs.map((spec) => (
                <li key={spec.type} role="none">
                  <button
                    type="button"
                    role="menuitem"
                    data-node-type={spec.type}
                    className={menuItemClasses()}
                    onClick={() => onPick(spec.type)}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-on-accent"
                      style={{ background: verticalColor(resolved, spec.vertical) }}
                    >
                      <NodeIcon type={spec.type} className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">{spec.label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}
