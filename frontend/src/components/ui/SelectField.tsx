import type { ReactNode, SelectHTMLAttributes } from 'react';
import { Field } from './Field';
import { useField, type FieldMessages } from './useField';
import { selectCompact, controlDense, controlField } from './controlClasses';

interface SelectFieldProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'>,
    FieldMessages {
  label: string;
  density?: 'md' | 'compact' | 'dense';
  children: ReactNode;
}

export function SelectField({
  label,
  hint,
  error,
  id,
  className = '',
  density = 'md',
  children,
  ...rest
}: SelectFieldProps) {
  const { fieldId, hintId, errorId, controlProps } = useField(id, { hint, error });
  const box = density === 'dense' ? controlDense : density === 'compact' ? selectCompact : controlField;
  return (
    <Field label={label} hint={hint} error={error} fieldId={fieldId} hintId={hintId} errorId={errorId} tight={density === 'dense'}>
      <select {...controlProps} className={`${box} w-full ${className}`} {...rest}>
        {children}
      </select>
    </Field>
  );
}
