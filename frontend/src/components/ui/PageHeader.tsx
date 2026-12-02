import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { InfoPopover } from './InfoPopover';
import { actionLinkClasses } from './linkClasses';

interface PageHeaderProps {
  /** The page's only `h1`. */
  title: ReactNode;
  /** Next to the title, on its row (an `InfoPopover`). The header becomes its positioning context. */
  titleAccessory?: ReactNode;
  /**
   * A longer explanation of the screen, in an «i» box next to the title (`InfoPopover`) instead of a paragraph under
   * it. The box is named after the title (its text, or `titleId` when the title is not a string). Not with
   * `titleAccessory`, which wins.
   */
  helpText?: ReactNode;
  /** The `h1`'s id, for a landmark that the title names (`aria-labelledby`). */
  titleId?: string;
  /** One line under the title (`text-sm text-ink-500`). */
  description?: ReactNode;
  /**
   * The "← volver" link to the level above, the page's first line. Only under `md`: from there on the top bar links to
   * that level (`upperLevelsFor` in navItems), so `to` must be the last one of the route. The exception is
   * «← Proyectos» (Versionado and the project's team): from `md` the bar starts with the project switcher instead of a
   * «Proyectos» level. `label` keeps its own arrow.
   */
  back?: { to: string; label: ReactNode };
  /** A short line above the title. */
  eyebrow?: ReactNode;
  /** Buttons or links on the right; below the title under `sm`. */
  actions?: ReactNode;
  /** Anything that belongs under the description (a note, a status line). */
  children?: ReactNode;
  /**
   * Off when the parent already spaces its children (`flex gap-*` or
   * `space-y-*`), so the header does not add its own bottom margin on top.
   */
  spaced?: boolean;
  className?: string;
}

/** The header of a regular page: back link (narrow screens), eyebrow, title, description and actions. */
export function PageHeader({
  title,
  titleId,
  titleAccessory: accessory,
  helpText,
  description,
  back,
  eyebrow,
  actions,
  children,
  spaced = true,
  className = '',
}: PageHeaderProps) {
  const titleAccessory =
    accessory ??
    (helpText ? (
      <InfoPopover title={typeof title === 'string' ? title : undefined} labelledBy={titleId}>
        {helpText}
      </InfoPopover>
    ) : undefined);
  // The gaps under the «volver» go away with it from `md`.
  const titleGap = eyebrow ? 'mt-1' : back ? 'mt-2 md:mt-0' : '';
  return (
    <header
      className={
        `${titleAccessory ? 'relative ' : ''}flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between ` +
        `${spaced ? 'mb-6' : ''} ${className}`
      }
    >
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className={`-my-2.5 max-md:-my-3 ${actionLinkClasses} md:hidden`}>
            {back.label}
          </Link>
        )}
        {eyebrow && (
          <p className={`${back ? 'mt-3 md:mt-0' : ''} text-sm font-semibold text-brand-800`}>{eyebrow}</p>
        )}
        {/* Names are free text: one without spaces breaks instead of overflowing the column (`min-w-0` above). */}
        {titleAccessory ? (
          <div className={`flex items-center gap-1 ${titleGap}`}>
            <h1 id={titleId} className="min-w-0 break-words text-2xl font-semibold text-ink-800">{title}</h1>
            {titleAccessory}
          </div>
        ) : (
          <h1 id={titleId} className={`${titleGap} break-words text-2xl font-semibold text-ink-800`}>{title}</h1>
        )}
        {description && <p className="mt-1 break-words text-sm text-ink-500">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}
