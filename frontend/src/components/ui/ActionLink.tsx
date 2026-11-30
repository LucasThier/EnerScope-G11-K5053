import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ActionChevron } from './ActionChevron';
import { linkFocus } from './focusClasses';

/**
 * A text action that opens another screen, «Ver resultados ›»: the cue of the Escenarios rows as a link of its own.
 * Not underlined; the chevron is decoration, so the accessible name is the text alone.
 */
export function ActionLink({ to, className = '', children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`inline-flex min-h-control-compact items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-brand-800 hover:text-brand-900 ${linkFocus} ${className}`}>
      {children}
      <ActionChevron />
    </Link>
  );
}
