import type { DeclineDistribution } from '../../types/diagram';

/*
 * The rules of the node form, kept pure so they can be tested without a browser. Only what the code or the domain
 * already defines is validated here: no other ranges or units.
 */

/** What the person has typed in the curve, and which of its inputs they have already left. */
export interface DeclineInput {
  type: DeclineDistribution['type'];
  a: string;
  b: string;
}

const filled = (text: string) => text.trim() !== '' && Number.isFinite(Number(text));
const percentage = (value: number) => value >= 0 && value <= 100;

/** The first parameter on its own: constant value, mean or minimum. */
export function declineFirstValid({ type, a }: DeclineInput): boolean {
  return filled(a) && (type === 'NORMAL' || percentage(Number(a)));
}

/** What one numeric input holds. `badInput`: the browser holds text it cannot read as a number (`value` is then ""). */
export interface NumberText {
  text: string;
  badInput?: boolean;
}

export const NOT_A_NUMBER = 'Ingresá un número válido.';
export const NAME_REQUIRED = 'Escribí un nombre.';
export const GAS_RICHNESS_RANGE = 'Tiene que estar entre 0 y 1.';
/** The length of the `name` column of `BaseNode`. */
export const NAME_MAX_LENGTH = 320;
export const NAME_TOO_LONG = `El nombre admite hasta ${NAME_MAX_LENGTH} caracteres`;
export const NEGATIVE_DURATION = 'La duración del mantenimiento no puede ser negativa';

/** Empty is accepted (it is sent as 0); anything else has to be a finite number. */
export function isNotANumber({ text, badInput }: NumberText): boolean {
  return Boolean(badInput) || (text.trim() !== '' && !Number.isFinite(Number(text)));
}

/** The error of a type parameter. Gas richness is the only one with a range: `@DecimalMin/@DecimalMax` of `Well`. */
export function typeFieldError(key: string, value: NumberText): string | null {
  if (isNotANumber(value)) return NOT_A_NUMBER;
  if (key !== 'gasRichness' || value.text.trim() === '') return null;
  const richness = Number(value.text);
  return richness >= 0 && richness <= 1 ? null : GAS_RICHNESS_RANGE;
}

/** The column counts characters, not UTF-16 units: an emoji is one. */
export function nameError(name: string): string | null {
  if (!name.trim()) return NAME_REQUIRED;
  return [...name].length > NAME_MAX_LENGTH ? NAME_TOO_LONG : null;
}

/** «Operación y mantenimiento»: only the duration has a range, `NodeService.applyMaintenanceDuration`. */
export function operationFieldError(key: string, value: NumberText): string | null {
  if (isNotANumber(value)) return NOT_A_NUMBER;
  return key === 'maintenanceDuration' && Number(value.text) < 0 ? NEGATIVE_DURATION : null;
}

/**
 * The curve's errors, each on the input to fix. Constant: between 0 and 100. Uniform: minimum below maximum, both
 * between 0 and 100. Normal: any mean and a standard deviation above zero.
 */
export function declineErrors(input: DeclineInput, bad: { first?: boolean; second?: boolean } = {}) {
  const errors: { first?: string; second?: string } = {};
  if (bad.first) errors.first = NOT_A_NUMBER;
  else if (!declineFirstValid(input)) {
    errors.first =
      input.type === 'NORMAL'
        ? 'Ingresá la media (un número).'
        : input.type === 'UNIFORM'
          ? 'Ingresá un mínimo entre 0 y 100.'
          : 'Ingresá un valor entre 0 y 100.';
  }
  if (input.type === 'CONSTANT') return errors;
  const b = Number(input.b);
  if (bad.second) errors.second = NOT_A_NUMBER;
  else if (input.type === 'NORMAL') {
    if (!(filled(input.b) && b > 0)) errors.second = 'La desviación estándar tiene que ser mayor que 0.';
  } else if (!filled(input.b) || b < 0 || b > 100 || (!errors.first && b <= Number(input.a))) {
    // Without a good minimum the maximum is only checked on its own.
    errors.second = 'El máximo tiene que ser mayor que el mínimo y de hasta 100.';
  }
  return errors;
}

export interface NodeFormValues {
  name: string;
  /** The parameters of the chosen type, in the order the form shows them. */
  typeFields: (NumberText & { key: string })[];
  /** Only for a well. */
  decline: (DeclineInput & { badFirst?: boolean; badSecond?: boolean }) | null;
  /** «Operación y mantenimiento», in the order the form shows them. */
  operations: (NumberText & { key: string })[];
}

/** Field keys are `name`, `type.<key>`, `decline.first`, `decline.second` and `base.<key>`. */
export type FieldErrors = Record<string, string>;

export function nodeFormErrors({ name, typeFields, decline, operations }: NodeFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const invalidName = nameError(name);
  if (invalidName) errors.name = invalidName;
  for (const field of typeFields) {
    const error = typeFieldError(field.key, field);
    if (error) errors[`type.${field.key}`] = error;
  }
  if (decline) {
    const curve = declineErrors(decline, { first: decline.badFirst, second: decline.badSecond });
    if (curve.first) errors['decline.first'] = curve.first;
    if (curve.second) errors['decline.second'] = curve.second;
  }
  for (const field of operations) {
    const error = operationFieldError(field.key, field);
    if (error) errors[`base.${field.key}`] = error;
  }
  return errors;
}

/**
 * What the form shows: a client error only once the person has left that field or tried to send the form, and what
 * the server said about a field until they change it.
 */
export function visibleErrors(
  errors: FieldErrors,
  interaction: { touched: Readonly<Record<string, boolean>>; attempted: boolean },
  server: FieldErrors = {},
): FieldErrors {
  const shown: FieldErrors = { ...server };
  for (const [key, message] of Object.entries(errors)) {
    if (interaction.attempted || interaction.touched[key]) shown[key] = message;
  }
  return shown;
}

export function reviewSummary(count: number): string {
  return count === 1 ? 'Revisá 1 campo' : `Revisá ${count} campos`;
}

export const OPERATION_NUMBER_FIELDS = [
  { key: 'lifespanInMonths', label: 'Vida útil (meses)' },
  { key: 'wastePercentage', label: 'Pérdidas (%)' },
  { key: 'maintenanceIntervalInDays', label: 'Intervalo de mantenimiento (días)' },
  { key: 'maintenanceDuration', label: 'Duración del mantenimiento (horas)' },
] as const;

export type OperationNumberKey = (typeof OPERATION_NUMBER_FIELDS)[number]['key'];
export type OperationTexts = Record<OperationNumberKey, string>;

export const STARTUP_LABEL = 'Puesta en marcha';

/** Whether «Operación y mantenimiento» holds anything besides empty and default values: then it opens unfolded. */
export function operationsHaveData(texts: OperationTexts, startupDay: string, defaults: Record<OperationNumberKey, number>): boolean {
  return startupDay !== '' || OPERATION_NUMBER_FIELDS.some(
    ({ key }) => texts[key].trim() !== '' && Number(texts[key]) !== defaults[key],
  );
}

/**
 * The line under the folded section: every field with a value, by its full name. A 0 where the default is 0 is what
 * an empty field sends, so it does not count as a value.
 */
export function operationsSummary(texts: OperationTexts, startupDay: string, defaults: Record<OperationNumberKey, number>): string {
  const parts: string[] = OPERATION_NUMBER_FIELDS.filter(
    ({ key }) => texts[key].trim() !== '' && !(defaults[key] === 0 && Number(texts[key]) === 0),
  ).map(({ key, label }) => `${label}: ${texts[key]}`);
  if (startupDay) parts.push(`${STARTUP_LABEL}: ${startupDay.split('-').reverse().join('/')}`);
  return parts.length > 0 ? parts.join(' · ') : 'Sin datos cargados';
}
