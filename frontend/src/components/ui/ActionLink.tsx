import { Link, type LinkProps } from 'react-router-dom';
import { ActionChevron } from './ActionChevron';
import { actionLinkClasses } from './linkClasses';

/**
 * A text action that opens another screen, «Ver resultados ›»: the cue of the Escenarios rows as a link of its own.
 * Not underlined; the chevron is decoration, so the accessible name is the text alone. `className` is for placement.
 */
export function ActionLink({ className = '', children, ...rest }: LinkProps) {
  return (
    <Link className={`whitespace-nowrap ${actionLinkClasses} ${className}`} {...rest}>
      {children}
      <ActionChevron />
    </Link>
  );
}
