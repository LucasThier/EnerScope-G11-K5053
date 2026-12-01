/*
 * The one menu item: «⋯», the user menu, «Agregar nodo», the version picker's rows and the account suggestions. Only
 * the look: each menu keeps its own keyboard handling. 40px tall at least, 44px under 768px; the ring is inset because
 * most lists scroll and would clip it.
 */
import { focusRing } from './focusClasses';

interface MenuItemState {
  /** `danger` for what deletes or ends the session. */
  tone?: 'default' | 'danger';
  /** The current choice of a list that stays on screen. */
  selected?: boolean;
  /** The suggestion the arrows are on while the focus stays in the field. */
  highlighted?: boolean;
  /** Blocked: it stays reachable, with its reason under the label. */
  disabled?: boolean;
}

export function menuItemClasses({ tone = 'default', selected, highlighted, disabled }: MenuItemState = {}): string {
  const state = disabled
    ? 'cursor-not-allowed font-medium text-ink-500'
    : selected
      ? 'bg-brand-50 font-semibold text-brand-900'
      : highlighted
        ? 'bg-nav-hover font-medium text-ink-800'
        : tone === 'danger'
          ? 'font-medium text-danger-700 hover:bg-danger-50 focus:bg-danger-50'
          : 'font-medium text-ink-700 hover:bg-nav-hover focus:bg-nav-hover';
  return (
    'flex w-full min-h-control-compact max-md:min-h-11 items-center gap-3 rounded-control px-3 py-1.5 text-left ' +
    `text-sm transition-colors motion-reduce:transition-none ${focusRing} focus-visible:ring-inset ${state}`
  );
}
