import type { ButtonHTMLAttributes, Ref } from 'react';
import { iconButtonClasses, type IconButtonSurface, type IconButtonTone } from './iconButtonClasses';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Accessible name: an icon says nothing to a screen reader. */
  label: string;
  /** `danger` reddens the hover, for the trash can. */
  tone?: IconButtonTone;
  /** What the button sits on, so that its hover and open fill can still be seen. */
  surface?: IconButtonSurface;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * The one icon-only button: a 44×44px click area around a smaller icon, with the app's focus ring, a disabled look
 * (`disabled`, or `aria-disabled` for one that must stay focusable so its reason can be read) and, when it carries
 * `aria-expanded`, a fill while what it opens is open. `className` is for placement only (margins, position).
 */
export function IconButton({ label, tone, surface, className = '', type = 'button', children, ...rest }: IconButtonProps) {
  const classes = iconButtonClasses(tone, surface, rest['aria-expanded'] !== undefined);
  return (
    <button type={type} aria-label={label} className={`${classes} ${className}`} {...rest}>
      {children}
    </button>
  );
}
