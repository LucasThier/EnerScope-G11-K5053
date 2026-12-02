import type { ComponentProps } from 'react';
import { SelectField as BaseSelectField } from '../ui/SelectField';
import { TextField as BaseTextField } from '../ui/TextField';

/** The fields of the economic form: the shared ones in their 44px dense density, so no two sizes live in one form. */
export function TextField(props: Omit<ComponentProps<typeof BaseTextField>, 'density'>) {
  return <BaseTextField {...props} density="dense" />;
}
export function SelectField(props: Omit<ComponentProps<typeof BaseSelectField>, 'density'>) {
  return <BaseSelectField {...props} density="dense" />;
}
