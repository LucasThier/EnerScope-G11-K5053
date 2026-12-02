import type { InputHTMLAttributes, ReactNode } from 'react';
import { Field } from './Field';
import { useField, type FieldMessages } from './useField';
import { controlCompact, controlDense, controlField } from './controlClasses';

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement>, FieldMessages {
  label: string;
  endAdornment?: ReactNode;
  /** `compact` is the 40px control, for dense panels; `dense` the 44px one of the economic form; the rest keep the 48px one. */
  density?: 'md' | 'compact' | 'dense';
  /** Marks the field as required: an asterisk beside the label and `aria-required` on the input. */
  requiredMark?: boolean;
}

export function TextField({
  label,
  hint,
  error,
  id,
  className = '',
  endAdornment,
  density = 'md',
  requiredMark = false,
  ...rest
}: TextFieldProps) {
  const { fieldId, hintId, errorId, controlProps } = useField(id, { hint, error });
  const box = density === 'dense' ? controlDense : density === 'compact' ? controlCompact : controlField;
  return (
    <Field
      label={label}
      hint={hint}
      error={error}
      fieldId={fieldId}
      hintId={hintId}
      errorId={errorId}
      requiredMark={requiredMark}
      tight={density === 'dense'}
    >
      <div className="relative">
        <input
          {...controlProps}
          aria-required={requiredMark || undefined}
          className={`${box} w-full ${endAdornment ? 'pr-12' : ''} ${className}`}
          {...rest}
        />
        {endAdornment && (
          <span className="absolute inset-y-0 right-2 flex items-center">{endAdornment}</span>
        )}
      </div>
    </Field>
  );
}
