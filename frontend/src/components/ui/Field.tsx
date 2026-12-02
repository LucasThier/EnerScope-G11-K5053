import type { ReactNode } from 'react';
import { AlertIcon } from './icons';
import type { FieldMessages, FieldWiring } from './useField';

interface FieldProps extends FieldMessages, Omit<FieldWiring, 'controlProps'> {
  label: string;
  /**
   * Draws the required asterisk beside the label. It stays outside the <label> and is hidden from assistive
   * technology, so the control's accessible name is still exactly `label`; the control says it is required itself.
   */
  requiredMark?: boolean;
  /** The label sits closer to its control (4px instead of 8px), for a dense form. */
  tight?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  hint,
  error,
  fieldId,
  hintId,
  errorId,
  requiredMark = false,
  tight = false,
  className = '',
  children,
}: FieldProps) {
  const labelElement = (
    <label htmlFor={fieldId} className="text-sm font-medium text-ink-600">
      {label}
    </label>
  );
  return (
    <div className={`flex flex-col ${tight ? 'gap-1' : 'gap-2'} ${className}`}>
      {requiredMark ? (
        <div className="flex items-baseline gap-1">
          {labelElement}
          <span aria-hidden="true" className="text-sm font-medium text-ink-600">
            *
          </span>
        </div>
      ) : (
        labelElement
      )}
      {children}
      {hint && (
        <p id={hintId} className="text-xs text-ink-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="flex items-start gap-1.5 text-xs font-medium text-danger-600">
          <AlertIcon className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
