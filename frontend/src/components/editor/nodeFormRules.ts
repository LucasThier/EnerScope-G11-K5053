import type { DeclineDistribution } from '../../types/diagram';

/*
 * The rules of the node form, kept pure so they can be tested without a browser. Only what the code or the domain
 * already defines is validated here: the ranges of the simulator's `SimulationParameters`, the gas richness of the
 * `Well` entity and what a node needs to operate at all. `wastePercentage` has no range anywhere, so it has none here.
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
export const REQUIRED_FIELD = 'Completá este campo.';
export const NEGATIVE_VALUE = 'Tiene que ser 0 o más.';
export const PERCENT_RANGE = 'Tiene que estar entre 0 y 100.';
export const LIFESPAN_NOT_POSITIVE = 'Tiene que ser mayor que 0: con 0 el nodo nunca opera.';
export const LIFESPAN_NOT_WHOLE = 'Ingresá un número entero de meses.';
export const PIPELINE_LOSS_RANGE = 'Pérdidas por kilómetro × longitud no puede superar 100.';
export const NETWORK_LOSS_RANGE = 'Pérdidas por metro × longitud no puede superar 100.';
export const PLANT_LOSS_RANGE = 'Pérdidas del proceso más consumo de gas no puede superar 100.';

/** Capacities, storage, lengths, losses and consumptions: zero or more. */
const NON_NEGATIVE_KEYS = new Set([
  'maxCollectionCapacity', 'maxTransportCapacity', 'maxTreatmentCapacity', 'maxFlowCapacity', 'transferCapacity',
  'maxCompressionCapacity', 'maxProcessingCapacity', 'mtpaRatio', 'treatedGasStorage', 'intermediateStorage', 'shipCapacity', 'length',
  'lossPerMeter', 'lossPerKm', 'consumption', 'consumptionSummer', 'consumptionAutumn', 'consumptionWinter',
  'consumptionSpring',
]);
/** Percentages of the gas that passes. */
const PERCENT_KEYS = new Set(['processWaste', 'gasConsumption', 'maintenanceDeclinePercent']);

/** Whether an empty input is accepted; anything typed has to be a finite number. */
export function isNotANumber({ text, badInput }: NumberText): boolean {
  return Boolean(badInput) || (text.trim() !== '' && !Number.isFinite(Number(text)));
}

const isEmpty = ({ text, badInput }: NumberText) => !badInput && text.trim() === '';

/** The error of one type parameter on its own; the limits two of them share are in `combinedErrors`. */
export function typeFieldError(key: string, value: NumberText, required = false): string | null {
  if (isNotANumber(value)) return NOT_A_NUMBER;
  if (isEmpty(value)) return required ? REQUIRED_FIELD : null;
  const number = Number(value.text);
  // `@DecimalMin/@DecimalMax` of `Well`.
  if (key === 'gasRichness') return number >= 0 && number <= 1 ? null : GAS_RICHNESS_RANGE;
  if (PERCENT_KEYS.has(key)) return percentage(number) ? null : PERCENT_RANGE;
  return NON_NEGATIVE_KEYS.has(key) && number < 0 ? NEGATIVE_VALUE : null;
}

/**
 * The limits two parameters share, each on one of their inputs: the loss of a length of pipe or network and what a
 * compressing plant loses and burns, none above 100. In single precision, as the simulator multiplies and adds them.
 */
function combinedErrors(fields: (NumberText & { key: string })[]): Record<string, string> {
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const errors: Record<string, string> = {};
  const check = (first: string, second: string, join: (a: number, b: number) => number, message: string) => {
    const a = byKey.get(first);
    const b = byKey.get(second);
    if (!a || !b || isEmpty(a) || isEmpty(b) || typeFieldError(first, a) || typeFieldError(second, b)) return;
    if (Math.fround(join(Math.fround(Number(a.text)), Math.fround(Number(b.text)))) > 100) errors[second] = message;
  };
  check('length', 'lossPerKm', (a, b) => a * b, PIPELINE_LOSS_RANGE);
  check('length', 'lossPerMeter', (a, b) => a * b, NETWORK_LOSS_RANGE);
  check('processWaste', 'gasConsumption', (a, b) => a + b, PLANT_LOSS_RANGE);
  return errors;
}

/** The column counts characters, not UTF-16 units: an emoji is one. */
export function nameError(name: string): string | null {
  if (!name.trim()) return NAME_REQUIRED;
  return [...name].length > NAME_MAX_LENGTH ? NAME_TOO_LONG : null;
}

/**
 * «Operación y mantenimiento». The useful life is required, whole (the backend keeps whole months) and above 0, or
 * the node never operates; the duration cannot be negative (`NodeService.applyMaintenanceDuration`).
 */
export function operationFieldError(key: string, value: NumberText): string | null {
  if (isNotANumber(value)) return NOT_A_NUMBER;
  if (key === 'lifespanInMonths') {
    if (isEmpty(value)) return REQUIRED_FIELD;
    if (!(Number(value.text) > 0)) return LIFESPAN_NOT_POSITIVE;
    return Number.isInteger(Number(value.text)) ? null : LIFESPAN_NOT_WHOLE;
  }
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
  typeFields: (NumberText & { key: string; required?: boolean })[];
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
    const error = typeFieldError(field.key, field, field.required);
    if (error) errors[`type.${field.key}`] = error;
  }
  for (const [key, message] of Object.entries(combinedErrors(typeFields))) errors[`type.${key}`] = message;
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
  { key: 'lifespanInMonths', label: 'Vida útil (meses)', required: true },
  { key: 'wastePercentage', label: 'Pérdidas (%)', required: false },
  { key: 'maintenanceIntervalInDays', label: 'Intervalo de mantenimiento (días)', required: false },
  { key: 'maintenanceDuration', label: 'Duración del mantenimiento (horas)', required: false },
] as const;

export type OperationNumberKey = (typeof OPERATION_NUMBER_FIELDS)[number]['key'];
export type OperationTexts = Record<OperationNumberKey, string>;

export const STARTUP_LABEL = 'Puesta en marcha';

/** Said on the form: the backend has no «no value» for these numbers. */
export const PARAMETERS_HINT =
  'Capacidades y almacenamiento van en unidades del simulador. Un campo opcional vacío se guarda como 0.';

/**
 * The type parameters to send: an empty input is left out rather than turned into a number here. The required ones
 * cannot be empty when the form is sent; for an optional one the payload writes 0, as the form says.
 */
export function filledNumbers(texts: Record<string, string>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(texts).filter(([, text]) => text.trim() !== '').map(([key, text]) => [key, Number(text)]),
  );
}

/** An optional number of «Operación y mantenimiento»: empty is sent as 0, as the form says. */
export function optionalNumber(text: string): number {
  return text.trim() === '' ? 0 : Number(text);
}
