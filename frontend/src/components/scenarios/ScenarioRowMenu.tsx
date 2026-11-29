import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { useDismissable } from '../../hooks/useDismissable';
import {
  menuFocusIndex, menuPosition, type ScenarioMenuAction, type ScenarioMenuItem,
} from '../../utils/configurationIndex';

interface Props {
  /** The accessible name of the «⋯» button and of its menu. */
  label: string;
  items: ScenarioMenuItem[];
  /** Gets the «⋯» button too, so the caller can give it the focus back. */
  onSelect: (action: ScenarioMenuAction, button: HTMLButtonElement) => void;
}

/** The «⋯» button of a scenario row and its menu. An unavailable item stays reachable, so its reason can be read. */
export function ScenarioRowMenu({ label, items, onSelect }: Props) {
  const { isOpen, ref, close, toggle } = useDismissable<HTMLDivElement>();
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** Where the button was when the menu was placed. */
  const placedAt = useRef(0);

  useLayoutEffect(() => {
    const menu = menuRef.current;
    const button = buttonRef.current;
    if (!isOpen || !menu || !button) return;
    const box = button.getBoundingClientRect();
    placedAt.current = box.top;
    const { top, right } = menuPosition(box, menu.offsetHeight,
      { width: document.documentElement.clientWidth, height: window.innerHeight });
    menu.style.top = `${top}px`;
    menu.style.right = `${right}px`;
    itemRefs.current[0]?.focus({ preventScroll: true });
  }, [isOpen]);

  // A fixed menu does not follow its row: close it when the page moves under it.
  useEffect(() => {
    if (!isOpen) return;
    function onScroll() {
      // The scroll that brought a row into view reports after the menu opened: only a button that moved closes it.
      const top = buttonRef.current?.getBoundingClientRect().top;
      if (top !== undefined && Math.abs(top - placedAt.current) > 1) close();
    }
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [isOpen, close]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      buttonRef.current?.focus();
      return;
    }
    if (event.key === 'Tab') {
      // Not prevented: the focus moves on from the «⋯» button.
      buttonRef.current?.focus();
      close();
      return;
    }
    const current = itemRefs.current.indexOf(document.activeElement as HTMLButtonElement);
    const next = menuFocusIndex(event.key, current, items.length);
    if (next === null) return;
    event.preventDefault();
    itemRefs.current[next]?.focus();
  }

  return (
    <div ref={ref}>
      <button ref={buttonRef} type="button" onClick={toggle}
        onKeyDown={event => {
          if (!isOpen && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            toggle();
          }
        }}
        aria-label={label} aria-haspopup="menu" aria-expanded={isOpen} aria-controls={isOpen ? id : undefined}
        className="relative z-10 flex h-control-compact w-8 items-center justify-center rounded-control text-lg font-semibold leading-none text-ink-600 hover:bg-ink-100 hover:text-ink-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <span aria-hidden="true">⋯</span>
      </button>
      {isOpen && (
        <div ref={menuRef} id={id} role="menu" aria-label={label} onKeyDown={onKeyDown}
          className="fixed z-20 w-64 rounded-xl border border-ink-100 bg-raised py-1 shadow-float">
          {items.map((item, index) => {
            const reasonId = `${id}-${item.action}`;
            const disabled = item.disabledReason !== null;
            return (
              <button key={item.action} ref={element => { itemRefs.current[index] = element; }}
                type="button" role="menuitem" tabIndex={-1} aria-disabled={disabled || undefined}
                aria-label={item.label} aria-describedby={disabled ? reasonId : undefined}
                onClick={() => {
                  if (disabled || !buttonRef.current) return;
                  close();
                  onSelect(item.action, buttonRef.current);
                }}
                className={`block w-full px-3 py-2 text-left text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus ${disabled ? 'cursor-not-allowed' : 'hover:bg-nav-hover focus:bg-nav-hover'}`}>
                <span className={`block font-medium ${disabled ? 'text-ink-500' : 'text-ink-800'}`}>{item.label}</span>
                {disabled && <span id={reasonId} className="block text-xs text-ink-500">{item.disabledReason}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
