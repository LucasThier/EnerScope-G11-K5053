import type { ReactNode } from 'react';
import { IconButton } from './IconButton';
import type { IconButtonTone } from './iconButtonClasses';

interface RowButtonProps {
  /** Accessible name, read by screen readers — kept specific to the row (e.g. "Cambiar el rol de Jane Doe"). */
  label: string;
  /** Visual tooltip. Defaults to `label` when omitted; pass a short action name to keep the tooltip generic while `label` stays descriptive. */
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  /** `danger` for the actions that delete or deactivate. */
  tone?: IconButtonTone;
  children: ReactNode;
}

export function RowButton({ label, title, onClick, disabled = false, tone, children }: RowButtonProps) {
  return (
    <IconButton
      label={label}
      title={title ?? label}
      tone={tone}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled) {
          onClick();
        }
      }}
      // The box is 44×44; the negative margin lets it use the row's own 12px of padding, so rows keep their height.
      className="-my-2.5"
    >
      {children}
    </IconButton>
  );
}
