import type {
  ComparableScenario,
  ComparisonMetric,
  ComparisonRequest,
  ComparisonResult,
  ComparedScenario,
  MetricCell,
  MetricRow,
  MetricUnit,
  NodeFlow,
  EvaluationMode,
  SeriesPoint,
  Standing,
} from '../types/comparison';
import type { Evaluation } from '../types/economics';
import { roundsLabel } from './rounds';

/*
 * Pure helpers for the scenario comparison screens. No React and no API client
 * (the only runtime import is another pure helper), so they run under the Node test runner.
 * Missing values are always shown as missing — never as zero.
 */

export const MIN_SCENARIOS = 2;
/** Route id of a result that was not saved (read-only members compare without saving). */
export const PREVIEW_ID = 'sin-guardar';
/** The categorical palette identifies eight scenarios; the backend enforces the same cap. */
export const MAX_SCENARIOS = 8;

export const STANDING_LABELS: Record<Standing, string> = {
  BEST: 'El mejor',
  MIDDLE: 'Intermedio',
  WORST: 'El más bajo',
  TIED: 'Igual en todos',
  UNRANKED: 'Sin posición',
  NOT_COMPARABLE: 'No comparable',
};

/** Plain-language titles and one-line meanings for readers without a finance background. */
export const METRIC_COPY: Partial<Record<ComparisonMetric, { title: string; meaning: string }>> = {
  NPV: { title: 'Valor que genera (VAN)', meaning: 'Ganancia del proyecto llevada a hoy. Más alto es mejor; negativo significa que pierde valor.' },
  IRR: { title: 'Rentabilidad anual (TIR)', meaning: 'Rendimiento anual de lo invertido. Más alto es mejor.' },
  SIMPLE_PAYBACK: { title: 'Recupero de la inversión', meaning: 'Años hasta recuperar lo invertido. Menos es mejor.' },
  CAPEX: { title: 'Inversión inicial (CAPEX)', meaning: 'Cuánto hay que invertir en equipos e instalaciones. Menos es mejor.' },
  ROI: { title: 'Retorno sobre la inversión (ROI)', meaning: 'Flujo neto obtenido por cada peso invertido.' },
  ROE: { title: 'Retorno anual sobre el capital (ROE)', meaning: 'Resultado anual promedio sobre el capital invertido.' },
  DISCOUNTED_PAYBACK: { title: 'Recupero descontado', meaning: 'Años hasta recuperar la inversión, contando el costo del dinero.' },
  OPEX: { title: 'Costos operativos (OPEX)', meaning: 'Gastos de operación en todo el horizonte.' },
  REVENUE: { title: 'Ingresos', meaning: 'Ventas cobradas en todo el horizonte.' },
  NET_CASH_FLOW: { title: 'Flujo de caja neto', meaning: 'Lo que entra menos lo que sale, en todo el horizonte.' },
  PRODUCED_VOLUME: { title: 'Volumen producido', meaning: 'Producción total en origen (unidades del simulador).' },
  EXPORTED_VOLUME: { title: 'Volumen exportado', meaning: 'Volumen total exportado (unidades del simulador).' },
};

/** What the result screen says when an indicator (TIR, recupero) could not be worked out; the reason goes to `statusDetail`. */
export const NOT_COMPUTABLE = 'No se puede calcular';

const STATUS_LABELS: Record<string, string> = {
  NOT_AVAILABLE: 'Sin datos',
  // A real outcome, not a failure: it keeps its own words.
  NOT_RECOVERED_WITHIN_HORIZON: 'No se recupera en el horizonte',
  NOT_APPLICABLE: 'No aplica',
  NO_INVESTMENT: 'Sin inversión',
  NO_SIGN_CHANGE: NOT_COMPUTABLE,
  NON_CONVENTIONAL: NOT_COMPUTABLE,
  NUMERICAL_FAILURE: NOT_COMPUTABLE,
  INSUFFICIENT_DATA: NOT_COMPUTABLE,
};

/** Why an indicator reads «No se puede calcular», for a tooltip or an «i» box; never the main text. */
const STATUS_DETAILS: Record<string, string> = {
  NO_SIGN_CHANGE: 'El flujo de caja no cambia de signo: ninguna tasa lo lleva a cero.',
  NON_CONVENTIONAL: 'El flujo de caja cambia de signo más de una vez: no hay una única tasa.',
  NUMERICAL_FAILURE: 'El cálculo numérico no llegó a un resultado.',
  INSUFFICIENT_DATA: 'Faltan datos de la simulación para calcularlo.',
};

const NODE_TYPE_LABELS: Record<string, string> = {
  WELL: 'Pozo',
  GATHERING_NETWORK: 'Red de recolección',
  TREATMENT_PLANT: 'Planta de tratamiento',
  PIPELINE: 'Gasoducto',
  PIPELINE_CONECTION: 'Conexión de gasoducto',
  COMPRESSING_PLANT: 'Planta compresora',
  GROUND_LIQUEFACTION_PLANT: 'Planta de licuefacción en tierra',
  FLNG_UNIT: 'Unidad FLNG',
  SEAPORT_TERMINAL: 'Terminal portuaria',
  LNG_CAMER: 'Buque metanero',
  INTERNAL_CONSUMPTION: 'Consumo interno',
  INDUSTRIAL_CONSUMPTION: 'Consumo industrial',
};

/** Spanish name of a backend node type; unknown types are shown as they come. */
export function nodeTypeLabel(type: string | null | undefined): string | null {
  return type ? NODE_TYPE_LABELS[type] ?? type : null;
}

const NUMBER = (digits: number) =>
  new Intl.NumberFormat('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: digits });

function finite(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value);
}

export function statusText(status: string): string {
  return STATUS_LABELS[status] ?? 'No disponible';
}

/** The technical reason behind «No se puede calcular»; null for every other status. */
export function statusDetail(status: string | null | undefined): string | null {
  return (status && STATUS_DETAILS[status]) || null;
}

/** The minus sign of the result screen: U+2212, never the hyphen Intl writes («−USD 500 M», «−1,5 p.p.», «−3,40 %»). */
export const MINUS = '\u2212';

/** Intl writes a negative number with a hyphen; the screen writes every negative with {@link MINUS}. */
function withMinus(text: string): string {
  return text.replace('-', MINUS);
}

export function formatMetric(unit: MetricUnit, value: number | null | undefined, currency?: string | null): string {
  if (!finite(value)) return 'No disponible';
  return withMinus(formatFinite(unit, value, currency));
}

function formatFinite(unit: MetricUnit, value: number, currency?: string | null): string {
  switch (unit) {
    case 'CURRENCY':
      if (currency) {
        try {
          return new Intl.NumberFormat('es-AR', { style: 'currency', currency, currencyDisplay: 'code', maximumFractionDigits: 2 }).format(value);
        } catch {
          // An unknown currency code falls through to a plain number.
        }
      }
      return new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    case 'FRACTION':
      return new Intl.NumberFormat('es-AR', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
    case 'YEARS':
      return NUMBER(1).format(value) + (value === 1 ? ' año' : ' años');
    case 'HOURS':
      return NUMBER(0).format(value) + ' h';
    case 'COUNT':
      return NUMBER(1).format(value);
    default:
      return NUMBER(2).format(value) + ' u.';
  }
}

/**
 * A share with one decimal and a no-break space before the sign, the same in every browser: «6,8 %», «0,0 %», «−1,5 %».
 * Intl's own percent style writes the space in some runtimes and not in others, so it is not used here.
 */
export function percentOneDecimal(value: number | null | undefined): string {
  if (!finite(value)) return 'No disponible';
  return withMinus(new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value * 100)) + '\u00a0%';
}

/**
 * Short form for headline numbers and axes: whole units with separators below a million
 * ("USD 1.233", "USD 815"; cents only under 100) and "M" from a million up ("USD 1,3 M",
 * "45,6 M u."). Spanish has no natural short form for thousands, so "1,2 K" is avoided.
 * A negative one starts with the minus sign, before the currency: "−USD 418".
 */
export function compactMetric(unit: MetricUnit, value: number | null | undefined, currency?: string | null): string {
  if (!finite(value)) return 'No disponible';
  if (unit === 'FRACTION' || unit === 'YEARS') return formatMetric(unit, value, currency);
  // The sign goes first, before the currency too, as in formatMetric and signedDifference: «−USD 500 M».
  const sign = value < 0 ? MINUS : '';
  const size = Math.abs(value);
  const compact = size >= 1_000_000
    ? new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(size)
    : NUMBER(size >= 100 ? 0 : 2).format(size);
  if (unit === 'CURRENCY') return sign + (currency ? currency + ' ' : '') + compact;
  if (unit === 'HOURS') return sign + compact + ' h';
  if (unit === 'COUNT') return sign + compact;
  return sign + compact + ' u.';
}

/** The cell's value, or why there is none. */
export function cellText(row: Pick<MetricRow, 'unit'>, cell: Pick<MetricCell, 'value'>, currency?: string | null): string {
  return finite(cell.value.value) ? formatMetric(row.unit, cell.value.value, currency) : statusText(cell.value.status);
}

/** Probabilistic values are means; say over how many rounds when some rounds lack the indicator. */
export function roundsNote(cell: Pick<MetricCell, 'value'>): string | null {
  const { availableRounds, totalRounds, value } = cell.value;
  if (totalRounds <= 1 || !finite(value)) return null;
  return availableRounds === totalRounds ? `Media de ${roundsLabel(totalRounds)}` : `Media de ${availableRounds} de ${roundsLabel(totalRounds)}`;
}

/** "1.º", "2.º"… for ranked values. */
export function rankLabel(rank: number | null | undefined): string | null {
  return rank == null ? null : `${rank}.º`;
}

export type Tone = 'good' | 'bad' | 'neutral' | 'muted';

export const TONE_CLASSES: Record<Tone, string> = {
  good: 'border-brand-200 bg-brand-50 text-brand-800',
  bad: 'border-danger-200 bg-danger-50 text-danger-700',
  neutral: 'border-warn-200 bg-warn-50 text-warn-800',
  muted: 'border-ink-200 bg-ink-50 text-ink-600',
};

/** Stroke pattern per slot (SVG `stroke-dasharray`): the line charts do not tell scenarios by colour alone. */
export const DASHES: (string | undefined)[] = [undefined, '7 4', '2 3', '9 3 2 3', '12 5', '4 2', '1 4', '6 2 2 2 2 2'];

/**
 * Scenario identity colours, one per slot (0–7). Spelled out in full so Tailwind generates them. Identity only: text stays in
 * ink tokens. `tint` is the chosen card's ground, `bar` the 4px side bar of the conclusion (a `before:` layer), `dash` is the non-colour signal of the line charts.
 */
const SERIES = [
  { bg: 'bg-series-1', fill: 'fill-series-1', stroke: 'stroke-series-1', border: 'border-series-1', ring: 'ring-series-1', tint: 'bg-series-1-tint', bar: 'before:bg-series-1', dash: DASHES[0] },
  { bg: 'bg-series-2', fill: 'fill-series-2', stroke: 'stroke-series-2', border: 'border-series-2', ring: 'ring-series-2', tint: 'bg-series-2-tint', bar: 'before:bg-series-2', dash: DASHES[1] },
  { bg: 'bg-series-3', fill: 'fill-series-3', stroke: 'stroke-series-3', border: 'border-series-3', ring: 'ring-series-3', tint: 'bg-series-3-tint', bar: 'before:bg-series-3', dash: DASHES[2] },
  { bg: 'bg-series-4', fill: 'fill-series-4', stroke: 'stroke-series-4', border: 'border-series-4', ring: 'ring-series-4', tint: 'bg-series-4-tint', bar: 'before:bg-series-4', dash: DASHES[3] },
  { bg: 'bg-series-5', fill: 'fill-series-5', stroke: 'stroke-series-5', border: 'border-series-5', ring: 'ring-series-5', tint: 'bg-series-5-tint', bar: 'before:bg-series-5', dash: DASHES[4] },
  { bg: 'bg-series-6', fill: 'fill-series-6', stroke: 'stroke-series-6', border: 'border-series-6', ring: 'ring-series-6', tint: 'bg-series-6-tint', bar: 'before:bg-series-6', dash: DASHES[5] },
  { bg: 'bg-series-7', fill: 'fill-series-7', stroke: 'stroke-series-7', border: 'border-series-7', ring: 'ring-series-7', tint: 'bg-series-7-tint', bar: 'before:bg-series-7', dash: DASHES[6] },
  { bg: 'bg-series-8', fill: 'fill-series-8', stroke: 'stroke-series-8', border: 'border-series-8', ring: 'ring-series-8', tint: 'bg-series-8-tint', bar: 'before:bg-series-8', dash: DASHES[7] },
];

/** The colour (and chart signals) of the scenario in `slot` (0–7). Never cycled: the cap is eight. */
export function seriesColor(slot: number) {
  return SERIES[Math.min(Math.max(slot, 0), SERIES.length - 1)];
}

const SHAPES: string[] = [
  'M6 .5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11Z',
  'M.5 .5h11v11h-11Z',
  'M6 .5 11.5 11.5H.5Z',
  'M6 .5 11.5 6 6 11.5.5 6Z',
  'M4.3 .5h3.4v3.8h3.8v3.4H7.7v3.8H4.3V7.7H.5V4.3h3.8Z',
  'M2.4.5 6 4.6 9.6.5 11.5 2.4 7.4 6l4.1 3.6-1.9 1.9L6 7.4l-3.6 4.1L.5 9.6 4.6 6 .5 2.4Z',
  'M.5.5h11L6 11.5Z',
  'M3 .5h6l2.5 5.5L9 11.5H3L.5 6Z',
];

/** The outline of the shape of `slot`, in a 12×12 box (for charts that place it themselves). */
export function seriesShapePath(slot: number): string {
  return SHAPES[Math.min(Math.max(slot, 0), SHAPES.length - 1)];
}

/** Which of the eight slots (colours) each chosen scenario holds, by scenario id. */
export type ScenarioSlots = Record<string, number>;

/** The first free slot, or -1 when all eight are taken. */
export function firstFreeSlot(taken: Iterable<number>): number {
  const used = new Set(taken);
  for (let slot = 0; slot < MAX_SCENARIOS; slot++) if (!used.has(slot)) return slot;
  return -1;
}

/** The scenario takes the first free slot when it is chosen, and keeps it; a scenario that already has one, or no free slot, changes nothing. */
export function assignSlot(slots: ScenarioSlots, scenarioId: string): ScenarioSlots {
  if (scenarioId in slots) return slots;
  const slot = firstFreeSlot(Object.values(slots));
  return slot < 0 ? slots : { ...slots, [scenarioId]: slot };
}

/** Deselecting frees the slot; the others keep theirs. */
export function releaseSlot(slots: ScenarioSlots, scenarioId: string): ScenarioSlots {
  if (!(scenarioId in slots)) return slots;
  const next = { ...slots };
  delete next[scenarioId];
  return next;
}

/** Slots given in order: the derived, stable map for a selection that arrives without one (a link, a saved comparison). */
export function slotsInOrder(scenarioIds: string[]): ScenarioSlots {
  return scenarioIds.slice(0, MAX_SCENARIOS).reduce<ScenarioSlots>((slots, id) => assignSlot(slots, id), {});
}

/**
 * The slot of each scenario of a result, in the result's order. The slots the selection screen carried over are kept
 * (when valid and not repeated), so a scenario has the same colour in both screens; the rest take the first free slot
 * in the order of the comparison.
 */
export function resultSlots(scenarios: { scenarioId: string | null }[], carried?: ScenarioSlots | null): number[] {
  const result: number[] = scenarios.map(() => -1);
  const used = new Set<number>();
  scenarios.forEach((s, i) => {
    const slot = s.scenarioId && carried ? carried[s.scenarioId] : undefined;
    if (Number.isInteger(slot) && slot! >= 0 && slot! < MAX_SCENARIOS && !used.has(slot!)) { result[i] = slot!; used.add(slot!); }
  });
  return result.map(slot => {
    if (slot >= 0) return slot;
    const free = firstFreeSlot(used);
    const next = free < 0 ? MAX_SCENARIOS - 1 : free;
    used.add(next);
    return next;
  });
}

/** The label of a deleted scenario in a saved comparison. */
export const DELETED_SUFFIX = ' (eliminado)';
export const DELETED_NOTE = 'se eliminó el escenario o su versión después de guardar esta comparación; se muestran los datos que tenía guardados.';

/** "Versión · Escenario", or just the version for results saved before scenarios existed. */
export function scenarioLabel(scenario: { versionName: string; scenarioName?: string | null }): string {
  return scenario.scenarioName ? `${scenario.versionName} · ${scenario.scenarioName}` : scenario.versionName;
}

/**
 * The names a result shows, as the backend writes them in its findings: the scenario name when it is distinct among the
 * compared scenarios, otherwise "versión · escenario" (default scenarios of different versions share a name), the version
 * name for results saved before scenarios existed, and the position when two evaluations of one scenario are compared.
 * A scenario deleted since the comparison was saved carries "(eliminado)".
 */
export function scenarioNames(result: { scenarios: Pick<ComparedScenario, 'evaluationId' | 'versionName' | 'scenarioName' | 'deleted'>[] }): Record<string, string> {
  const nameCounts = new Map<string, number>();
  result.scenarios.forEach(s => nameCounts.set(String(s.scenarioName), (nameCounts.get(String(s.scenarioName)) ?? 0) + 1));
  const base = result.scenarios.map(s => {
    if (!s.scenarioName) return s.versionName;
    return (nameCounts.get(s.scenarioName) ?? 0) > 1 ? `${s.versionName} · ${s.scenarioName}` : s.scenarioName;
  });
  const counts = new Map<string, number>();
  base.forEach(name => counts.set(name, (counts.get(name) ?? 0) + 1));
  return Object.fromEntries(result.scenarios.map((s, index) => {
    const name = (counts.get(base[index]) ?? 0) > 1 ? `${base[index]} #${index + 1}` : base[index];
    return [s.evaluationId, s.deleted ? name + DELETED_SUFFIX : name];
  }));
}

/**
 * How many nodes each scenario's chain has: the rows of the node table where that scenario is present. The table
 * lists the union of the nodes (matched by identity), so this tells each column apart without another request.
 */
export function chainNodeCounts(result: {
  scenarios: { evaluationId: string }[];
  nodes: { values: { evaluationId: string; present: boolean }[] }[];
}): Record<string, number> {
  const counts: Record<string, number> = Object.fromEntries(result.scenarios.map(s => [s.evaluationId, 0]));
  result.nodes.forEach(node => node.values.forEach(cell => {
    if (cell.present && cell.evaluationId in counts) counts[cell.evaluationId] += 1;
  }));
  return counts;
}

/** How many of the compared scenarios were deleted after the comparison was saved. */
export function deletedCount(result: { scenarios: Pick<ComparedScenario, 'deleted'>[] }): number {
  return result.scenarios.filter(s => s.deleted).length;
}

export interface VersionGroup { versionId: string; versionName: string; scenarios: ComparableScenario[] }

/** The picker's scenarios grouped by version, in the order the server lists them (versions oldest first). */
export function groupByVersion(scenarios: ComparableScenario[]): VersionGroup[] {
  const groups = new Map<string, VersionGroup>();
  for (const scenario of scenarios) {
    const group = groups.get(scenario.versionId) ?? { versionId: scenario.versionId, versionName: scenario.versionName, scenarios: [] };
    group.scenarios.push(scenario);
    groups.set(scenario.versionId, group);
  }
  return [...groups.values()];
}

/**
 * The chosen scenarios in the order the picker shows them (version, then scenario), not the order they were chosen in.
 * Colours do not depend on it (they live in the slots), so «Tu comparación», the default name and the request all follow the screen.
 */
export function inScreenOrder(catalog: ComparableScenario[], chosenIds: string[]): ComparableScenario[] {
  const chosen = new Set(chosenIds);
  return groupByVersion(catalog).flatMap(group => group.scenarios).filter(s => chosen.has(s.scenarioId));
}

/** The picker's search: matches the scenario name or its version's name. */
export function filterScenarios(scenarios: ComparableScenario[], query: string): ComparableScenario[] {
  const text = query.trim().toLocaleLowerCase('es');
  if (!text) return scenarios;
  return scenarios.filter(s => s.scenarioName.toLocaleLowerCase('es').includes(text) || s.versionName.toLocaleLowerCase('es').includes(text));
}

export function metricRow(result: Pick<ComparisonResult, 'metrics'>, metric: ComparisonMetric): MetricRow | undefined {
  return result.metrics.find(row => row.metric === metric);
}

// ---------------------------------------------------------------- headline

export interface Headline {
  evaluationId: string;
  npv: number;
  /** The second highest NPV, if any, and how far behind it is. */
  runnerUpId: string | null;
  margin: number | null;
  relative: number | null;
  /** Another scenario has exactly the same NPV. */
  tied: boolean;
  /** Every NPV is negative: the best one only loses the least. */
  allNegative: boolean;
}

/** The scenario with the highest comparable NPV and its margin over the second one. No scenario is a reference. */
export function headline(result: Pick<ComparisonResult, 'metrics'>): Headline | null {
  const row = metricRow(result, 'NPV');
  if (!row) return null;
  const comparable = row.values.filter(cell => finite(cell.value.value) && cell.standing !== 'NOT_COMPARABLE')
    .sort((a, b) => b.value.value! - a.value.value!);
  if (!comparable.length) return null;
  const [best, second] = comparable;
  const margin = second ? best.value.value! - second.value.value! : null;
  return {
    evaluationId: best.evaluationId,
    npv: best.value.value!,
    runnerUpId: second?.evaluationId ?? null,
    margin,
    relative: margin == null || !second.value.value ? null : margin / Math.abs(second.value.value),
    tied: margin === 0,
    allNegative: comparable.every(cell => cell.value.value! < 0),
  };
}

/** Cells ordered best first (by rank); unranked ones keep their order at the end. */
export function byRank<T extends Pick<MetricCell, 'rank'>>(cells: T[]): T[] {
  return cells.map((cell, index) => ({ cell, index }))
    .sort((a, b) => (a.cell.rank ?? Infinity) - (b.cell.rank ?? Infinity) || a.index - b.index)
    .map(entry => entry.cell);
}

// ---------------------------------------------------------------- chart

export type SeriesField = 'cumulativeCashFlow' | 'cashFlow' | 'producedVolume' | 'exportedVolume';

/**
 * The tabs of «Evolución año por año»: the tab's name, the series it draws (for the chart's accessible name and the
 * table), its unit and the line under the title. The cumulative cash flow is the running sum of the yearly one.
 */
export const SERIES_FIELDS: { field: SeriesField; tab: string; label: string; unit: MetricUnit; description: string }[] = [
  { field: 'cumulativeCashFlow', tab: 'Recupero de la inversión', label: 'Flujo de caja acumulado', unit: 'CURRENCY',
    description: 'Flujo de caja acumulado, media de las rondas. Donde la línea cruza el cero, se recuperó lo invertido.' },
  { field: 'cashFlow', tab: 'Flujo de caja anual', label: 'Flujo de caja anual', unit: 'CURRENCY',
    description: 'Lo que entra o sale de caja cada año. Negativo: se invierte o se pierde; positivo: se gana.' },
  { field: 'producedVolume', tab: 'Volumen producido', label: 'Volumen producido', unit: 'SIMULATOR_UNIT',
    description: 'Gas que produce el escenario cada año, en unidades del simulador.' },
  { field: 'exportedVolume', tab: 'Volumen exportado', label: 'Volumen exportado', unit: 'SIMULATOR_UNIT',
    description: 'Gas que se exporta cada año, en unidades del simulador.' },
];

/** Whether any scenario has at least one year with a value in any series: without one, the evolution is an empty state. */
export function hasAnnualData(annual: { points: SeriesPoint[] }[]): boolean {
  return annual.some(series => series.points.some(point => SERIES_FIELDS.some(({ field }) => finite(point[field]))));
}

/** One label at the end of a line: its anchor (the line's last value, in px) and how many text lines the name takes. */
export interface EndLabel { id: string; y: number; lines: number }

/**
 * Where the name at the end of each line goes: as close to its line as it can, without two names overlapping. Names
 * are placed top to bottom; one that would overlap the one above moves down, and when the last one would leave the
 * chart they all move up together (never above `top`). `lineHeight` is the height of one text line, in px.
 */
export function placeEndLabels(labels: EndLabel[], top: number, bottom: number, lineHeight: number): Record<string, number> {
  const sorted = [...labels].sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
  const placed: { id: string; y: number; height: number }[] = [];
  for (const label of sorted) {
    const height = label.lines * lineHeight;
    const above = placed[placed.length - 1];
    const y = Math.max(top, label.y - height / 2, above ? above.y + above.height + 2 : top);
    placed.push({ id: label.id, y, height });
  }
  const last = placed[placed.length - 1];
  const excess = last ? last.y + last.height - bottom : 0;
  if (excess > 0) {
    // Move every name up by the excess, but none above `top`; the stack keeps its order and gaps.
    const shift = Math.min(excess, placed[0].y - top);
    placed.forEach(label => { label.y -= shift; });
  }
  return Object.fromEntries(placed.map(label => [label.id, label.y]));
}

/** A name broken into lines of at most `width` characters, between words; a word is never cut. */
export function wrapName(name: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of name.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last != null && (last + ' ' + word).length <= width) lines[lines.length - 1] = last + ' ' + word;
    else lines.push(word);
  }
  return lines.length ? lines : [name];
}

export interface ChartPoint { year: number; value: number }

/** Consecutive runs of present values: a missing year breaks the line instead of reading as zero. */
export function lineSegments(points: SeriesPoint[], field: SeriesField): ChartPoint[][] {
  const segments: ChartPoint[][] = [];
  let current: ChartPoint[] = [];
  let previousYear: number | null = null;
  for (const point of [...points].sort((a, b) => a.year - b.year)) {
    const value = point[field];
    const contiguous = previousYear !== null && point.year === previousYear + 1;
    if (!finite(value)) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      if (current.length && !contiguous) {
        segments.push(current);
        current = [];
      }
      current.push({ year: point.year, value });
    }
    previousYear = point.year;
  }
  if (current.length) segments.push(current);
  return segments;
}

export interface ChartScale { minYear: number; maxYear: number; min: number; max: number; ticks: number[] }

/** Axis covering every present value and zero; null when there is nothing to draw. */
export function chartScale(series: SeriesPoint[][], field: SeriesField): ChartScale | null {
  const values: number[] = [];
  const years: number[] = [];
  for (const points of series) for (const point of points) {
    const value = point[field];
    if (finite(value)) { values.push(value); years.push(point.year); }
  }
  if (!values.length) return null;
  let min = Math.min(0, ...values);
  let max = Math.max(0, ...values);
  if (min === max) { max = min + 1; }
  const step = niceStep((max - min) / 4);
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let tick = min; tick <= max + step / 2; tick += step) ticks.push(Number(tick.toPrecision(12)));
  return { minYear: Math.min(...years), maxYear: Math.max(...years), min, max, ticks };
}

function niceStep(raw: number): number {
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

// ---------------------------------------------------------------- which simulation

/** The selector's default: no simulation is named, and the backend takes the latest one, which must be up to date. */
export const LATEST_SIMULATION_LABEL = 'Última';
export const STALE_EVALUATION_NOTICE = 'Simulación anterior a un cambio del escenario.';

/** «5 rondas», or «determinista» for a simulation with a single fixed result. */
export function simulationKind(mode: EvaluationMode | null, rounds: number | null | undefined): string {
  if (mode === 'DETERMINISTIC') return 'determinista';
  return rounds == null ? '? rondas' : roundsLabel(rounds);
}

export interface SimulationOption { id: string; label: string; outdated: boolean }

/**
 * A scenario's saved simulations, in the order given (newest first): «Simulación del 29/11, 5 rondas». The time is added
 * only to those whose day would otherwise read the same. One known to predate a change of the scenario says so.
 */
export function simulationOptions(evaluations: Pick<Evaluation, 'id' | 'createdAt' | 'snapshot' | 'upToDate'>[]): SimulationOption[] {
  // Built by hand: with only day and month, es-AR drops the leading zeros.
  const pad = (value: number) => String(value).padStart(2, '0');
  const day = (iso: string) => `${pad(new Date(iso).getDate())}/${pad(new Date(iso).getMonth() + 1)}`;
  const time = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const perDay = new Map<string, number>();
  evaluations.forEach(e => perDay.set(day(e.createdAt), (perDay.get(day(e.createdAt)) ?? 0) + 1));
  return evaluations.map(e => {
    const probabilistic = e.snapshot.schemaVersion >= 3 || !!e.snapshot.summary;
    const kind = simulationKind(probabilistic ? 'PROBABILISTIC' : 'DETERMINISTIC', e.snapshot.simulation?.rounds);
    const when = day(e.createdAt) + ((perDay.get(day(e.createdAt)) ?? 0) > 1 ? ` ${time(e.createdAt)}` : '');
    const outdated = e.upToDate === false;
    return { id: e.id, outdated, label: `Simulación del ${when}, ${kind}${outdated ? ' (anterior a un cambio)' : ''}` };
  });
}

/** The evaluations a result flags as older than a change of their scenario. */
export function staleEvaluationIds(result: Pick<ComparisonResult, 'warnings'>): Set<string> {
  return new Set(result.warnings.filter(w => w.code === 'STALE_EVALUATION').flatMap(w => w.evaluationIds));
}

// ---------------------------------------------------------------- result screen

/** Saved comparisons and the unsaved one (a read-only member's) show the same result under a different header. */
export interface SavedHeaderSource { name: string; createdAt: string }

export interface ResultHeader {
  /** The page's `h1`: the comparison's name, or the scenarios joined with « vs » when it was not saved. */
  title: string;
  /** The attributes under the title, in order: when (or «Sin guardar»), how many scenarios, how many versions, the project. */
  chips: string[];
}

/** «1 de dic de 2026», as the picker writes a simulation's day (`scenarioStatusView`). */
function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const UNSAVED_CHIP = 'Sin guardar';

/** The header of a result: `saved` is null for the unsaved view. */
export function resultHeader(result: { scenarios: Pick<ComparedScenario, 'evaluationId' | 'versionId' | 'versionName' | 'scenarioName' | 'deleted' | 'projectName'>[] },
                             saved: SavedHeaderSource | null): ResultHeader {
  const names = scenarioNames(result);
  const scenarios = result.scenarios.length;
  const versions = new Set(result.scenarios.map(s => s.versionId)).size;
  const projects = [...new Set(result.scenarios.map(s => s.projectName).filter(Boolean))];
  return {
    title: saved ? saved.name : result.scenarios.map(s => names[s.evaluationId]).join(' vs '),
    chips: [
      saved ? `Creada el ${shortDate(saved.createdAt)}` : UNSAVED_CHIP,
      ...(scenarios ? [`${scenarios} ${scenarios === 1 ? 'escenario' : 'escenarios'}`] : []),
      ...(versions ? [`${versions} ${versions === 1 ? 'versión' : 'versiones'}`] : []),
      ...projects,
    ],
  };
}

/** `visible` is false for the one state that needs no chip: a saved comparison whose simulation was up to date (the card says it to a screen reader only). */
export interface SimulationStatusLabel { label: string; tone: 'good' | 'warn'; hint: string; visible: boolean }

/**
 * The state of the simulation a scenario was compared through. A saved comparison says what was true when it was saved
 * (the flag is frozen then: `stale_when_saved`); the unsaved one says what is true now.
 */
export function simulationStatusLabel(stale: boolean, saved: boolean): SimulationStatusLabel {
  if (saved) return stale
    ? { label: 'Anterior a un cambio al guardar', tone: 'warn', hint: 'Cuando se guardó la comparación, el escenario ya había cambiado después de esta simulación.', visible: true }
    : { label: 'Al día al guardar', tone: 'good', hint: 'Cuando se guardó la comparación, era la simulación vigente del escenario.', visible: false };
  return stale
    ? { label: 'Anterior a un cambio del escenario', tone: 'warn', hint: STALE_EVALUATION_NOTICE, visible: true }
    : { label: 'Simulación al día', tone: 'good', hint: 'Es la simulación vigente del escenario.', visible: true };
}

/** Whether the name a result shows (`scenarioNames`) already carries the version: «V1 · Base», or the version alone. */
export function nameShowsVersion(versionName: string, name: string | null | undefined): boolean {
  if (!name) return false;
  return name === versionName || name.startsWith(`${versionName} · `) || name.startsWith(`${versionName} #`)
    || name.startsWith(`${versionName}${DELETED_SUFFIX}`);
}

/**
 * «Versión: …», «Simulación del 29/11/2026» and «5 rondas» (or «determinista»): the detail of a scenario card. When the
 * card's title (`name`, from `scenarioNames`) already says the version, the «Versión» line is left out.
 */
export function scenarioCardLines(scenario: Pick<ComparedScenario, 'versionName' | 'evaluatedAt' | 'mode' | 'rounds'>, name?: string): string[] {
  const day = new Date(scenario.evaluatedAt).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const kind = simulationKind(scenario.mode, scenario.rounds);
  const version = nameShowsVersion(scenario.versionName, name) ? [] : [`Versión: ${scenario.versionName}`];
  return [...version, `Simulación del ${day}`, kind.charAt(0).toUpperCase() + kind.slice(1)];
}

function ranked(row: Pick<MetricRow, 'values'>) {
  return row.values.filter(cell => finite(cell.value.value) && cell.standing !== 'NOT_COMPARABLE' && cell.rank != null);
}

/**
 * Where a scenario stands in one indicator, in plain words: «El mejor de 3 escenarios», «2.º de 3 escenarios»,
 * «Empata en el primer lugar de 3 escenarios», «Igual en los 3 escenarios», «El único escenario con valor». The count is
 * of the scenarios that have a value; when some have none it says so («… de 2 escenarios con valor»). Null when the
 * scenario has no value, or the row is missing.
 */
export function positionText(row: Pick<MetricRow, 'values'> | undefined, evaluationId: string): string | null {
  if (!row) return null;
  const cell = row.values.find(c => c.evaluationId === evaluationId);
  const withValue = ranked(row);
  if (!cell || !withValue.includes(cell)) return null;
  const n = withValue.length;
  if (n === 1) return row.values.length > 1 ? 'El único escenario con valor' : null;
  const of = `${n} escenarios${n < row.values.length ? ' con valor' : ''}`;
  if (withValue.every(c => c.value.value === withValue[0].value.value)) return `Igual en los ${of}`;
  const shared = withValue.filter(c => c.rank === cell.rank).length > 1;
  if (cell.rank === 1) return shared ? `Empata en el primer lugar de ${of}` : `El mejor de ${of}`;
  return shared ? `Empata en el ${rankLabel(cell.rank)} lugar de ${of}` : `${rankLabel(cell.rank)} de ${of}`;
}

export interface ConclusionFigure {
  /** The figure, or why there is none («No se puede calcular», «No se recupera en el horizonte»). */
  value: string;
  /** The full figure, or the technical reason it is missing: the tooltip. */
  title: string | null;
  /** Under the figure: the margin over the second (VAN) or the position (TIR, recupero). */
  detail: string | null;
  /** The part of `detail` shown in bold (the VAN margin over the second), spelled the way it appears in it. */
  strong?: string;
}

export interface Conclusion {
  /** `tie`: two or more scenarios share the highest NPV and none is named the winner; `none`: no comparable NPV. */
  kind: 'winner' | 'tie' | 'none';
  /** The winner, or the scenarios that share the first place, in the result's order. */
  evaluationIds: string[];
  npv: ConclusionFigure | null;
  /** The winner's; in a tie, the tied scenarios' shared figure, or the best of them with who has it. */
  irr: ConclusionFigure | null;
  payback: ConclusionFigure | null;
}

export const NO_OVERALL_WINNER = 'No hay un ganador general: el sistema no pondera un indicador contra otro.';

/** Why a conclusion box has no figure: «No se recupera en el horizonte» (and every other real outcome) keeps its words; a missing one cannot be worked out. */
function missingText(status: string): string {
  return status === 'NOT_AVAILABLE' || !(status in STATUS_LABELS) ? NOT_COMPUTABLE : statusText(status);
}

function figure(row: MetricRow | undefined, evaluationId: string, unit: MetricUnit, currency?: string | null): ConclusionFigure {
  const cell = row?.values.find(c => c.evaluationId === evaluationId);
  const value = cell?.value.value;
  if (!finite(value)) {
    const status = cell?.value.status ?? 'NOT_AVAILABLE';
    return { value: missingText(status), title: statusDetail(status), detail: null };
  }
  return { value: formatMetric(unit, value, currency), title: null, detail: positionText(row, evaluationId) };
}

/**
 * The TIR or recupero box of a tie, which names no winner. When the tied scenarios share the figure (or the reason there
 * is none), the box shows it with its usual position («Igual en los 3 escenarios» when every scenario has it). When they
 * differ, it shows the best of them, with who has it and its usual position («B: el mejor de 3 escenarios»).
 */
function tieFigure(row: MetricRow | undefined, tied: string[], names: Record<string, string>, unit: MetricUnit, currency?: string | null): ConclusionFigure {
  const figures = tied.map(id => ({ id, figure: figure(row, id, unit, currency), cell: row?.values.find(c => c.evaluationId === id) }));
  const same = figures.every(f => f.cell?.value.value === figures[0].cell?.value.value && f.figure.value === figures[0].figure.value);
  if (same) return figures[0].figure;
  const withValue = figures.filter(f => f.cell && finite(f.cell.value.value) && f.cell.rank != null)
    .sort((a, b) => (a.cell!.rank ?? 0) - (b.cell!.rank ?? 0));
  const best = withValue[0] ?? figures[0];
  const position = best.figure.detail;
  return { ...best.figure, detail: position ? `${names[best.id]}: ${position.charAt(0).toLowerCase()}${position.slice(1)}` : names[best.id] };
}

/**
 * The conclusion of a result: the scenario with the highest VAN, by how much it leads the second one, and its TIR and
 * recupero with their position. Equal VANs at the top are a tie, with no winner. `names` are those of `scenarioNames`.
 */
export function conclusion(result: Pick<ComparisonResult, 'metrics' | 'scenarios'>, names: Record<string, string>): Conclusion {
  const best = headline(result);
  if (!best) return { kind: 'none', evaluationIds: [], npv: null, irr: null, payback: null };
  const npvRow = metricRow(result, 'NPV')!;
  const currency = result.scenarios.find(s => s.evaluationId === best.evaluationId)?.currency;
  const top = npvRow.values.filter(c => finite(c.value.value) && c.standing !== 'NOT_COMPARABLE' && c.value.value === best.npv)
    .map(c => c.evaluationId);
  const npvValue = { value: compactMetric('CURRENCY', best.npv, currency), title: formatMetric('CURRENCY', best.npv, currency) };
  if (top.length > 1) {
    const order = result.scenarios.map(s => s.evaluationId).filter(id => top.includes(id));
    const list = order.map(id => names[id]);
    const together = list.length === 2 ? list.join(' y ') : `${list.slice(0, -1).join(', ')} y ${list[list.length - 1]}`;
    return { kind: 'tie', evaluationIds: order,
      npv: { ...npvValue, detail: `${together} generan el mismo valor.` },
      irr: tieFigure(metricRow(result, 'IRR'), order, names, 'FRACTION'),
      payback: tieFigure(metricRow(result, 'SIMPLE_PAYBACK'), order, names, 'YEARS') };
  }
  let detail: string | null = null;
  let strong: string | undefined;
  if (best.runnerUpId && best.margin != null) {
    const margin = compactMetric('CURRENCY', best.margin, currency);
    const percent = best.relative != null && best.relative > 0 && !best.allNegative
      ? ` (${new Intl.NumberFormat('es-AR', { style: 'percent', maximumFractionDigits: 0 }).format(best.relative)} más)` : '';
    strong = margin;
    detail = best.allNegative
      ? `Es el que menos valor pierde: ${margin} menos que el segundo, ${names[best.runnerUpId]}.`
      : `${margin} más que el segundo, ${names[best.runnerUpId]}${percent}.`;
  } else if (npvRow.values.length > 1) detail = 'El único escenario con valor';
  return {
    kind: 'winner', evaluationIds: [best.evaluationId],
    npv: { ...npvValue, detail, strong },
    irr: figure(metricRow(result, 'IRR'), best.evaluationId, 'FRACTION'),
    payback: figure(metricRow(result, 'SIMPLE_PAYBACK'), best.evaluationId, 'YEARS'),
  };
}

// ---------------------------------------------------------------- differences against a base

/** «Diferencias contra»: the best of each indicator (the start), or one of the compared scenarios by its evaluation id. */
export const BEST_OF_EACH = 'best';
export type DifferenceBase = typeof BEST_OF_EACH | string;

export interface Difference {
  evaluationId: string;
  /** Value minus the reference, in the indicator's unit; null when either is missing. */
  difference: number | null;
  /** `difference` over the size of the reference; null when the reference is zero or missing. */
  relative: number | null;
  /** It is the reference itself (the base, or the best of the indicator). */
  reference: boolean;
  /** The difference favours this scenario (by the indicator's preference); null when there is none or no preference. */
  better: boolean | null;
}

/** The options of «Diferencias contra», the best of each indicator first. */
export function differenceBaseOptions(result: { scenarios: Pick<ComparedScenario, 'evaluationId' | 'versionName' | 'scenarioName' | 'deleted'>[] }): { value: DifferenceBase; label: string }[] {
  const names = scenarioNames(result);
  return [{ value: BEST_OF_EACH, label: 'El mejor de cada indicador' }, ...result.scenarios.map(s => ({ value: s.evaluationId, label: names[s.evaluationId] }))];
}

/** A base that is not one of the result's scenarios falls back to the best of each indicator. */
export function resolveDifferenceBase(result: { scenarios: Pick<ComparedScenario, 'evaluationId'>[] }, base: DifferenceBase): DifferenceBase {
  return base !== BEST_OF_EACH && result.scenarios.some(s => s.evaluationId === base) ? base : BEST_OF_EACH;
}

/**
 * Each scenario against the chosen base in one indicator. Against the best of each indicator the reference is the best
 * value (an indicator with no preference has none, so no difference); against a scenario it is that scenario's value.
 */
export function differencesAgainst(row: Pick<MetricRow, 'values' | 'preference' | 'bestEvaluationIds'>, base: DifferenceBase): Difference[] {
  const valueOf = (id: string) => row.values.find(c => c.evaluationId === id)?.value.value;
  const refId = base === BEST_OF_EACH
    ? (row.preference === 'NEUTRAL' ? undefined : row.bestEvaluationIds.find(id => finite(valueOf(id))))
    : base;
  const reference = refId == null ? null : valueOf(refId);
  return row.values.map(cell => {
    const value = cell.value.value;
    const isReference = refId != null && (cell.evaluationId === refId || (base === BEST_OF_EACH && row.bestEvaluationIds.includes(cell.evaluationId)));
    if (!finite(value) || !finite(reference)) return { evaluationId: cell.evaluationId, difference: null, relative: null, reference: isReference, better: null };
    const difference = value - reference;
    const better = row.preference === 'NEUTRAL' || difference === 0 ? null
      : row.preference === 'HIGHER_IS_BETTER' ? difference > 0 : difference < 0;
    return { evaluationId: cell.evaluationId, difference, relative: reference === 0 ? null : difference / Math.abs(reference), reference: isReference, better };
  });
}

/** The thresholds a result was compared with (`relevanceThreshold`, `rateThreshold`). */
export type Thresholds = Pick<ComparisonResult, 'relevanceThreshold' | 'rateThreshold'>;

/**
 * Whether a gap between two values matters, by the backend's rule (`ScenarioComparisonCalculator.exceeds`): a rate from
 * `rateThreshold` (fraction points), a payback from one year, anything else from `relevanceThreshold` of the reference
 * (any gap when the reference is zero).
 */
export function gapRelevant(unit: MetricUnit, gap: number, reference: number, thresholds: Thresholds): boolean {
  const size = Math.abs(gap);
  if (unit === 'FRACTION') return size >= thresholds.rateThreshold;
  if (unit === 'YEARS') return size >= 1;
  return reference === 0 ? size !== 0 : size / Math.abs(reference) >= thresholds.relevanceThreshold;
}

/** The «i» text of the relevance rule, with the thresholds of this result. */
export function relevanceRuleText(thresholds: Thresholds): string {
  const percent = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });
  return `Una diferencia es relevante desde el ${percent.format(thresholds.relevanceThreshold * 100)} % en montos y volúmenes, `
    + `${percent.format(thresholds.rateThreshold * 100)} p.p. en tasas y 1 año en el recupero. Las diferencias menores se muestran, pero no cuentan.`;
}

/**
 * A difference with its sign and unit: «+USD 210 M», «−1,5 p.p.», «+2 años», «−12,3 M u.». Zero reads «Igual».
 * Rates are in percentage points, not percent.
 */
export function signedDifference(unit: MetricUnit, difference: number, currency?: string | null): string {
  if (difference === 0) return 'Igual';
  const sign = difference > 0 ? '+' : MINUS;
  const size = Math.abs(difference);
  const amount = unit === 'FRACTION' ? NUMBER(2).format(size * 100) + ' p.p.'
    : unit === 'YEARS' ? NUMBER(1).format(size) + (size === 1 ? ' año' : ' años')
    : compactMetric(unit, size, currency);
  return sign + amount;
}

/** The chip under a value: its difference against the reference, the reference itself, or nothing. */
export interface DifferenceChip { text: string; tone: Tone }

/**
 * The chip of one scenario's difference. The reference reads «El mejor» (against the best of each indicator) or «Base»;
 * a difference is green or red only when it is relevant (`gapRelevant` against the reference), grey otherwise.
 */
export function differenceChip(row: Pick<MetricRow, 'unit' | 'values' | 'preference' | 'bestEvaluationIds'>, difference: Difference,
                               base: DifferenceBase, thresholds: Thresholds, currency?: string | null): DifferenceChip | null {
  if (row.values.some(c => c.standing === 'NOT_COMPARABLE')) return null;
  if (difference.reference) return base === BEST_OF_EACH ? { text: 'El mejor', tone: 'good' } : { text: 'Base', tone: 'muted' };
  const standing = row.values.find(c => c.evaluationId === difference.evaluationId)?.standing;
  if (base === BEST_OF_EACH && standing === 'TIED') return { text: STANDING_LABELS.TIED, tone: 'muted' };
  if (difference.difference == null) return null;
  const own = row.values.find(c => c.evaluationId === difference.evaluationId)?.value.value;
  const reference = finite(own) ? own - difference.difference : null;
  const relevant = reference != null && gapRelevant(row.unit, difference.difference, reference, thresholds);
  const tone: Tone = !relevant || difference.better == null ? 'muted' : difference.better ? 'good' : 'bad';
  return { text: signedDifference(row.unit, difference.difference, currency), tone };
}

/**
 * How many indicators a scenario is the best in, counting only those where the scenarios differ relevantly: its
 * `bestIn`, crossed with the rows that are `relevant` and where it stands `BEST` (never a tie, never a small gap).
 */
export function relevantBestCount(result: Pick<ComparisonResult, 'metrics' | 'scenarios'>, evaluationId: string): number {
  const scenario = result.scenarios.find(s => s.evaluationId === evaluationId);
  if (!scenario) return 0;
  return scenario.bestIn.filter(metric => {
    const row = metricRow(result, metric);
    return !!row && row.relevant && row.bestEvaluationIds.includes(evaluationId)
      && row.values.find(c => c.evaluationId === evaluationId)?.standing === 'BEST';
  }).length;
}

/** «Mejor en 2 indicadores», «Mejor en 1 indicador», «No es el mejor en ningún indicador». */
export function bestCountText(count: number): string {
  if (count === 0) return 'No es el mejor en ningún indicador';
  return `Mejor en ${count} ${count === 1 ? 'indicador' : 'indicadores'}`;
}

// ---------------------------------------------------------------- VAN ranking with its range

/** What a range plot needs of one scenario: the band (P10–P90), the median and the mean. Values, not positions. */
export interface NpvRange {
  /** Null for a deterministic simulation (a single round): only the mean is drawn. */
  low: number | null;
  median: number | null;
  high: number | null;
  mean: number;
}

/** The range of one cell: its distribution, or the value alone when there is none (one round). Null with no value. */
export function npvRange(cell: Pick<MetricCell, 'value'>): NpvRange | null {
  const { value, distribution } = cell.value;
  if (!finite(value)) return null;
  const d = distribution;
  if (!d || !finite(d.p10) || !finite(d.p90)) return { low: null, median: null, high: null, mean: value };
  return { low: d.p10, median: finite(d.p50) ? d.p50 : null, high: d.p90, mean: value };
}

export interface RangeScale {
  min: number;
  max: number;
  /** Where zero sits, 0..1 from the left; always inside the scale. */
  zero: number;
  position: (value: number) => number;
}

/** One scale for every range of a box: from the lowest to the highest value drawn, always with zero. Null with nothing to draw. */
export function rangeScale(ranges: (NpvRange | null)[]): RangeScale | null {
  const values = ranges.flatMap(r => (r ? [r.low, r.median, r.high, r.mean] : [])).filter(finite);
  if (!values.length) return null;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const span = max - min || 1;
  return { min, max, zero: (0 - min) / span, position: value => (value - min) / span };
}

/** A row of the VAN box: a range row (`RangeRow`) with its position and how many indicators it is the best in. */
export interface NpvRankingRow extends RangeRow {
  /** «1.º», shared by equal values; null without a position. */
  position: string | null;
  bestCount: number;
}

export interface NpvRanking {
  rows: NpvRankingRow[];
  /** Null when there is nothing to draw, or the values are in different currencies. */
  scale: RangeScale | null;
  comparable: boolean;
  /** Some row draws a band (the legend names the band and the median only then). */
  anyBand: boolean;
}

/**
 * The «Valor que genera (VAN)» box: every scenario by its mean VAN (best first, by rank), with how many indicators it is
 * relevantly the best in, its range on a shared scale and its difference against the chosen base (or the best).
 */
export function npvRanking(result: Pick<ComparisonResult, 'metrics' | 'scenarios' | 'relevanceThreshold' | 'rateThreshold'>,
                           base: DifferenceBase): NpvRanking {
  const row = metricRow(result, 'NPV');
  if (!row) return { rows: [], scale: null, comparable: true, anyBand: false };
  const view = rangeView(result, row, base);
  return {
    ...view,
    rows: view.rows.map(r => ({ ...r, position: view.comparable ? rankLabel(r.rank) : null, bestCount: relevantBestCount(result, r.evaluationId) })),
  };
}

/** One scenario's row of a range box: its value (or why there is none), its range, its chip and its rounds. */
export interface RangeRow {
  evaluationId: string;
  rank: number | null;
  value: number | null;
  status: string;
  range: NpvRange | null;
  singleRound: boolean;
  chip: DifferenceChip | null;
  /** Over how many rounds the mean is, only when some rounds lack the indicator. */
  roundsNote: string | null;
  /** The «Rondas» cell of the table: «10», «7 de 10» or «1 (sin variación)». */
  rounds: string;
}

/**
 * The rows of one indicator's range box, best first (by rank; in the result's order when the values are in different
 * currencies), with a scale shared by every row and holding zero; no scale across currencies.
 */
function rangeView(result: Pick<ComparisonResult, 'scenarios' | 'relevanceThreshold' | 'rateThreshold'>, row: MetricRow, base: DifferenceBase) {
  const comparable = !row.values.some(c => c.standing === 'NOT_COMPARABLE');
  const differences = new Map(differencesAgainst(row, base).map(d => [d.evaluationId, d]));
  const currencyOf = (id: string) => result.scenarios.find(s => s.evaluationId === id)?.currency;
  const ordered = comparable ? byRank(row.values) : row.values;
  const rows: RangeRow[] = ordered.map(cell => {
    const range = npvRange(cell);
    const singleRound = !!range && range.low == null;
    const { availableRounds, totalRounds } = cell.value;
    return {
      evaluationId: cell.evaluationId,
      rank: cell.rank,
      value: finite(cell.value.value) ? cell.value.value : null,
      status: cell.value.status,
      range,
      singleRound,
      chip: differenceChip(row, differences.get(cell.evaluationId)!, base, result, currencyOf(cell.evaluationId)),
      roundsNote: availableRounds < totalRounds ? roundsNote(cell) : null,
      rounds: singleRound ? '1 (sin variación)' : availableRounds < totalRounds ? `${availableRounds} de ${totalRounds}` : String(totalRounds),
    };
  });
  return {
    rows,
    scale: comparable ? rangeScale(rows.map(r => r.range)) : null,
    comparable,
    anyBand: rows.some(r => r.range && r.range.low != null),
  };
}

/** The `aria-label` of one range: what the picture says, in words, in the indicator's unit. */
export function rangeLabel(name: string, range: NpvRange | null, unit: MetricUnit, currency?: string | null): string {
  if (!range) return `${name}: sin valor`;
  const text = (v: number) => formatMetric(unit, v, currency);
  if (range.low == null) return `${name}: ${text(range.mean)}, sin variación (una sola ronda)`;
  return `${name}: media ${text(range.mean)}; 8 de cada 10 rondas entre ${text(range.low)} y ${text(range.high!)}`
    + (range.median != null ? `; mediana ${text(range.median)}` : '');
}

/** The `aria-label` of one VAN range. */
export function npvRangeLabel(name: string, range: NpvRange | null, currency?: string | null): string {
  return rangeLabel(name, range, 'CURRENCY', currency);
}

// ---------------------------------------------------------------- leader per indicator

/** The VAN of the 10 % worst rounds: not a `MetricRow`, it comes from the VAN's distribution. */
export const NPV_P10 = 'NPV_P10';
export type LeaderKey = ComparisonMetric | typeof NPV_P10;

/** «Líder por indicador»: which indicators, in which order, in which group, and their neutral names. */
export const LEADER_INDICATORS: { key: LeaderKey; label: string; group: 'economic' | 'operational' }[] = [
  { key: 'NPV', label: 'Valor que genera (VAN)', group: 'economic' },
  { key: 'IRR', label: 'Rentabilidad anual (TIR)', group: 'economic' },
  { key: 'SIMPLE_PAYBACK', label: 'Recupero de la inversión', group: 'economic' },
  { key: 'CAPEX', label: 'Inversión inicial (CAPEX)', group: 'economic' },
  { key: NPV_P10, label: 'VAN en rondas adversas (P10)', group: 'economic' },
  { key: 'PRODUCED_VOLUME', label: 'Volumen producido', group: 'operational' },
  { key: 'EXPORTED_VOLUME', label: 'Volumen exportado', group: 'operational' },
  { key: 'LOSSES', label: 'Pérdidas', group: 'operational' },
  { key: 'EVENTS', label: 'Paradas', group: 'operational' },
];

export const NPV_P10_HELP = 'Es el VAN que deja el 10 % de las rondas con peor resultado: 9 de cada 10 rondas dan este monto o más. '
  + 'Es un monto en dinero, no una probabilidad. Las simulaciones deterministas tienen una sola ronda y no lo tienen.';
export const SIMULATOR_UNIT_HELP = 'Los volúmenes y las pérdidas están en unidades del simulador (u.); «M u.» son millones de unidades.';

/** The row the leader logic reads, for a metric or for the VAN P10. */
type LeaderSource = Pick<MetricRow, 'unit' | 'preference' | 'relevant' | 'bestEvaluationIds' | 'worstEvaluationIds' | 'values'>;

/**
 * The VAN P10 as a row, with the backend's rule: the highest P10 is the best; the scenarios differ relevantly when the
 * gap between the highest and the lowest reaches `relevanceThreshold` of the highest (any gap when it is zero). Only
 * probabilistic simulations have it; with fewer than two, nothing is ranked. Amounts in different currencies are not.
 */
export function npvP10Row(result: Pick<ComparisonResult, 'metrics' | 'relevanceThreshold' | 'rateThreshold'>): LeaderSource | null {
  const npv = metricRow(result, 'NPV');
  if (!npv) return null;
  const notComparable = npv.values.some(c => c.standing === 'NOT_COMPARABLE');
  const p10 = (cell: MetricCell) => cell.value.distribution?.p10;
  const values: MetricCell[] = npv.values.map(cell => {
    const v = p10(cell);
    return {
      evaluationId: cell.evaluationId, rank: null, gapToBest: null, relativeGapToBest: null,
      standing: notComparable ? 'NOT_COMPARABLE' : 'UNRANKED',
      value: { value: finite(v) ? v : null, status: finite(v) ? 'AVAILABLE' : 'NOT_AVAILABLE',
        availableRounds: cell.value.availableRounds, totalRounds: cell.value.totalRounds, distribution: null },
    };
  });
  const base = { unit: 'CURRENCY' as const, preference: 'HIGHER_IS_BETTER' as const };
  const present = values.filter(c => finite(c.value.value));
  if (notComparable || present.length < 2) return { ...base, relevant: false, bestEvaluationIds: [], worstEvaluationIds: [], values };
  const sorted = present.map(c => c.value.value!).sort((a, b) => b - a);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const tied = best === worst;
  for (const cell of present) {
    const own = cell.value.value!;
    cell.rank = 1 + present.filter(c => c.value.value! > own).length;
    cell.gapToBest = best - own;
    cell.standing = tied ? 'TIED' : own === best ? 'BEST' : own === worst ? 'WORST' : 'MIDDLE';
  }
  return {
    ...base,
    relevant: !tied && gapRelevant('CURRENCY', best - worst, best, result),
    bestEvaluationIds: tied ? [] : present.filter(c => c.value.value === best).map(c => c.evaluationId),
    worstEvaluationIds: tied ? [] : present.filter(c => c.value.value === worst).map(c => c.evaluationId),
    values,
  };
}

export interface LeaderRow {
  key: LeaderKey;
  label: string;
  group: 'economic' | 'operational';
  unit: MetricUnit;
  /**
   * `leader`: one or more scenarios are the best with a relevant difference. `none`: no relevant difference.
   * `missing`: no scenario has a value (`text` says why). `notComparable`: amounts in different currencies.
   */
  kind: 'leader' | 'none' | 'missing' | 'notComparable';
  /** The winners, more than one in a tie, in the result's order. */
  leaders: string[];
  /** The winners' value (compact), with the full figure in `valueTitle`. */
  value: string | null;
  valueTitle: string | null;
  /** The plain sentence of the row when there is no leader. */
  text: string | null;
  /** The lead over the base, or over the second when the base is the best of each indicator. */
  advantage: (DifferenceChip & { against: string }) | null;
}

/**
 * One row of «Líder por indicador». The winner is `bestEvaluationIds`, named only when the row is `relevant`; a tie at the
 * top names every winner. The advantage is the difference to the base (when one is chosen and is not a winner) or to the
 * second best value.
 */
export function leaderRow(result: Pick<ComparisonResult, 'metrics' | 'scenarios' | 'relevanceThreshold' | 'rateThreshold'>,
                          indicator: (typeof LEADER_INDICATORS)[number], base: DifferenceBase): LeaderRow | null {
  const row = indicator.key === NPV_P10 ? npvP10Row(result) : metricRow(result, indicator.key);
  if (!row) return null;
  const empty = { key: indicator.key, label: indicator.label, group: indicator.group, unit: row.unit,
    leaders: [], value: null, valueTitle: null, advantage: null };
  if (row.values.some(c => c.standing === 'NOT_COMPARABLE')) {
    return { ...empty, kind: 'notComparable', text: 'No comparable: los escenarios usan monedas distintas' };
  }
  const present = row.values.filter(c => finite(c.value.value));
  if (!present.length) {
    const reason = indicator.key === NPV_P10 ? 'Sin variación: simulaciones de una sola ronda'
      : statusText(row.values.find(c => c.value.status !== 'NOT_AVAILABLE')?.value.status ?? 'NOT_AVAILABLE');
    return { ...empty, kind: 'missing', text: reason };
  }
  const winners = result.scenarios.map(s => s.evaluationId)
    .filter(id => row.bestEvaluationIds.includes(id) && finite(row.values.find(c => c.evaluationId === id)?.value.value));
  if (!row.relevant || !winners.length) return { ...empty, kind: 'none', text: 'Sin diferencia relevante' };

  const currencyOf = (id: string) => result.scenarios.find(s => s.evaluationId === id)?.currency;
  const lead = row.values.find(c => c.evaluationId === winners[0])!.value.value!;
  const currency = currencyOf(winners[0]);
  const against = (other: number, label: string): LeaderRow['advantage'] => {
    const difference = lead - other;
    const tone: Tone = gapRelevant(row.unit, difference, other, result) ? 'good' : 'muted';
    return { text: signedDifference(row.unit, difference, currency), tone, against: label };
  };
  let advantage: LeaderRow['advantage'] = null;
  if (base !== BEST_OF_EACH && result.scenarios.some(s => s.evaluationId === base)) {
    const baseValue = row.values.find(c => c.evaluationId === base)?.value;
    advantage = winners.includes(base) ? { text: 'La base es la mejor', tone: 'muted', against: '' }
      : baseValue && finite(baseValue.value) ? against(baseValue.value, 'contra la base')
      : { text: `Base: ${statusText(baseValue?.status ?? 'NOT_AVAILABLE')}`, tone: 'muted', against: '' };
  } else {
    const rest = present.filter(c => c.value.value !== lead).map(c => c.value.value!);
    if (rest.length) advantage = against(row.preference === 'LOWER_IS_BETTER' ? Math.min(...rest) : Math.max(...rest), 'contra el segundo');
  }
  return {
    ...empty, kind: 'leader', leaders: winners, text: null, advantage,
    value: compactMetric(row.unit, lead, currency), valueTitle: formatMetric(row.unit, lead, currency),
  };
}

/**
 * The rows of one group of «Líder por indicador» split in two: the ones that keep their own row (a leader, a tie, no value,
 * not comparable, and the P10 row, which a later change replaces) and the labels of the indicators without a relevant
 * difference, in the usual order, which are said in one line at the end of the group.
 */
export function splitLeaderRows(rows: LeaderRow[]): { rows: LeaderRow[]; irrelevant: string[] } {
  const grouped = (r: LeaderRow) => r.kind === 'none' && r.key !== NPV_P10;
  return { rows: rows.filter(r => !grouped(r)), irrelevant: rows.filter(grouped).map(r => r.label) };
}

/** The line that gathers the indicators of a group without a relevant difference, or null when there are none. */
export function irrelevantLeadersLine(labels: string[]): string | null {
  return labels.length ? `Sin diferencia relevante: ${labels.join(', ')}` : null;
}

/** Every row of «Líder por indicador», in the order of `LEADER_INDICATORS`; indicators the result lacks are left out. */
export function leaderRows(result: Pick<ComparisonResult, 'metrics' | 'scenarios' | 'relevanceThreshold' | 'rateThreshold'>,
                           base: DifferenceBase): LeaderRow[] {
  const resolved = resolveDifferenceBase(result, base);
  return LEADER_INDICATORS.map(indicator => leaderRow(result, indicator, resolved)).filter((r): r is LeaderRow => r != null);
}

// ---------------------------------------------------------------- pros and cons of each scenario

type ResultForDifferences = Pick<ComparisonResult, 'metrics' | 'scenarios' | 'relevanceThreshold' | 'rateThreshold'>;

/** One indicator where a scenario is better (a favor) or worse (en contra) than the reference, with a relevant difference. */
export interface ProsConsItem {
  key: LeaderKey;
  /** The neutral name of the indicator (`LEADER_INDICATORS`): the sign of the difference says the rest. */
  label: string;
  group: 'economic' | 'operational';
  /** The scenario's value (compact), with the full figure in `valueTitle`. */
  value: string;
  valueTitle: string;
  difference: DifferenceChip;
  /** «contra la base», «contra el último» (an advantage, without a base) or «contra el mejor» (a disadvantage, without a base). */
  against: string;
}

/** An indicator that counts neither for nor against: no value (and why), or amounts in different currencies. */
export interface ProsConsNote { key: LeaderKey; label: string; text: string }

export interface ProsCons {
  evaluationId: string;
  /** It is the chosen base: the others are measured against it, and it has no list of its own. */
  isBase: boolean;
  pros: ProsConsItem[];
  cons: ProsConsItem[];
  notCounted: ProsConsNote[];
}

export const NOT_COMPARABLE_TEXT = 'No comparable';

/**
 * «Ventajas y desventajas» of one scenario, over the indicators of «Líder por indicador» and in their order. Against a
 * chosen base: every indicator where the scenario differs from the base by a relevant gap (`gapRelevant` against the
 * base's value), on the side its preference says. Without a base: the indicators where the scenarios differ relevantly
 * (the gap between the best and the last) and this one is among the best (`bestEvaluationIds`: a favor, with its gap to
 * the last) or among the last (`worstEvaluationIds`: en contra, with its gap to the best); a tie at the top lists every
 * winner, and a scenario in the middle has nothing. An indicator without a value, or in different currencies, does not
 * count and is listed apart; the VAN P10 of a deterministic simulation does not exist, so it is not listed at all.
 */
export function prosCons(result: ResultForDifferences, evaluationId: string, base: DifferenceBase): ProsCons {
  const resolved = resolveDifferenceBase(result, base);
  const out: ProsCons = { evaluationId, isBase: resolved !== BEST_OF_EACH && resolved === evaluationId, pros: [], cons: [], notCounted: [] };
  if (out.isBase) return out;
  const currency = result.scenarios.find(s => s.evaluationId === evaluationId)?.currency;
  for (const indicator of LEADER_INDICATORS) {
    const row = indicator.key === NPV_P10 ? npvP10Row(result) : metricRow(result, indicator.key);
    if (!row || row.preference === 'NEUTRAL') continue;
    const cell = row.values.find(c => c.evaluationId === evaluationId);
    if (!cell) continue;
    const { key, label, group } = indicator;
    if (row.values.some(c => c.standing === 'NOT_COMPARABLE')) { out.notCounted.push({ key, label, text: NOT_COMPARABLE_TEXT }); continue; }
    const own = cell.value.value;
    if (!finite(own)) {
      if (key !== NPV_P10) out.notCounted.push({ key, label, text: statusText(cell.value.status) });
      continue;
    }
    const item = (difference: DifferenceChip, against: string): ProsConsItem => ({ key, label, group, difference, against,
      value: compactMetric(row.unit, own, currency), valueTitle: formatMetric(row.unit, own, currency) });

    if (resolved !== BEST_OF_EACH) {
      const difference = differencesAgainst(row, resolved).find(d => d.evaluationId === evaluationId);
      if (!difference || difference.difference == null || difference.better == null) continue;
      if (!gapRelevant(row.unit, difference.difference, own - difference.difference, result)) continue;
      const chip = differenceChip(row, difference, resolved, result, currency);
      if (chip) (difference.better ? out.pros : out.cons).push(item(chip, 'contra la base'));
      continue;
    }

    const present = row.values.map(c => c.value.value).filter(finite);
    if (present.length < 2) continue;
    const higher = row.preference === 'HIGHER_IS_BETTER';
    const best = higher ? Math.max(...present) : Math.min(...present);
    const last = higher ? Math.min(...present) : Math.max(...present);
    if (best === last || !gapRelevant(row.unit, best - last, best, result)) continue;
    if (row.bestEvaluationIds.includes(evaluationId)) {
      out.pros.push(item({ text: signedDifference(row.unit, own - last, currency), tone: 'good' }, 'contra el último'));
    } else if (row.worstEvaluationIds.includes(evaluationId)) {
      out.cons.push(item({ text: signedDifference(row.unit, own - best, currency), tone: 'bad' }, 'contra el mejor'));
    }
  }
  return out;
}

/** «Ventajas y desventajas» of every scenario, in the result's order. */
export function prosConsByScenario(result: ResultForDifferences, base: DifferenceBase): ProsCons[] {
  return result.scenarios.map(s => prosCons(result, s.evaluationId, base));
}

// ---------------------------------------------------------------- the range of each indicator

/**
 * The indicators with a range box of their own, in their group: those of «Líder por indicador» but the VAN (it has its
 * own box) and its P10 (a figure of the VAN's range, not an indicator with a range).
 */
export const RANGE_INDICATORS = LEADER_INDICATORS
  .filter((i): i is (typeof LEADER_INDICATORS)[number] & { key: ComparisonMetric } => i.key !== 'NPV' && i.key !== NPV_P10)
  .map(({ key, label, group }) => ({ metric: key, label, group }));

/** The payback of a probabilistic simulation only exists in the rounds that recover the investment. */
export const PAYBACK_BAND_NOTE = 'La media y la banda salen solo de las rondas que recuperan la inversión.';

export interface IndicatorRange extends Omit<ReturnType<typeof rangeView>, 'rows'> {
  metric: ComparisonMetric;
  label: string;
  group: 'economic' | 'operational';
  unit: MetricUnit;
  rows: RangeRow[];
  /** Why the band is conditional (the payback); null for every other indicator, or without a band. */
  conditionalNote: string | null;
}

/** The range box of every indicator of `RANGE_INDICATORS` the result has, with the differences against the chosen base. */
export function indicatorRanges(result: ResultForDifferences, base: DifferenceBase): IndicatorRange[] {
  const resolved = resolveDifferenceBase(result, base);
  return RANGE_INDICATORS.flatMap(({ metric, label, group }) => {
    const row = metricRow(result, metric);
    if (!row) return [];
    const view = rangeView(result, row, resolved);
    return [{ ...view, metric, label, group, unit: row.unit,
      conditionalNote: metric === 'SIMPLE_PAYBACK' && view.anyBand ? PAYBACK_BAND_NOTE : null }];
  });
}

// ---------------------------------------------------------------- more economic indicators

/** «Más indicadores económicos»: the economic indicators without a box of their own. */
export const MORE_ECONOMIC_METRICS: ComparisonMetric[] = ['ROI', 'ROE', 'DISCOUNTED_PAYBACK', 'OPEX', 'REVENUE', 'NET_CASH_FLOW'];

export interface MoreIndicatorCell {
  metric: ComparisonMetric;
  /** The value (compact), or why there is none («No se puede calcular», «No se recupera en el horizonte»). */
  text: string;
  /** The full figure, or the technical reason it is missing. */
  title: string | null;
  missing: boolean;
  chip: DifferenceChip | null;
  /** «No comparable» across currencies, or over how many rounds the mean is when some lack the indicator. */
  note: string | null;
}

export interface MoreIndicators {
  columns: { metric: ComparisonMetric; label: string }[];
  /** One row per scenario, in the result's order: eight scenarios grow down, not sideways. */
  rows: { evaluationId: string; cells: MoreIndicatorCell[] }[];
}

/** The table of «Más indicadores económicos»: each scenario's value and its difference against the chosen base. */
export function moreIndicators(result: ResultForDifferences, base: DifferenceBase): MoreIndicators {
  const resolved = resolveDifferenceBase(result, base);
  const rows = MORE_ECONOMIC_METRICS.map(metric => metricRow(result, metric)).filter((r): r is MetricRow => r != null);
  const currencyOf = (id: string) => result.scenarios.find(s => s.evaluationId === id)?.currency;
  const differences = rows.map(row => new Map(differencesAgainst(row, resolved).map(d => [d.evaluationId, d])));
  return {
    columns: rows.map(row => ({ metric: row.metric, label: METRIC_COPY[row.metric]?.title ?? row.label })),
    rows: result.scenarios.map(({ evaluationId }) => ({
      evaluationId,
      cells: rows.map((row, i) => {
        const cell = row.values.find(c => c.evaluationId === evaluationId);
        const value = cell?.value.value;
        const currency = currencyOf(evaluationId);
        const comparable = !row.values.some(c => c.standing === 'NOT_COMPARABLE');
        if (!cell || !finite(value)) {
          const status = cell?.value.status ?? 'NOT_AVAILABLE';
          return { metric: row.metric, text: statusText(status), title: statusDetail(status), missing: true, chip: null, note: null };
        }
        const difference = differences[i].get(evaluationId);
        return {
          metric: row.metric, text: compactMetric(row.unit, value, currency), title: formatMetric(row.unit, value, currency), missing: false,
          chip: difference ? differenceChip(row, difference, resolved, result, currency) : null,
          note: !comparable ? NOT_COMPARABLE_TEXT : cell.value.availableRounds < cell.value.totalRounds ? roundsNote(cell) : null,
        };
      }),
    })),
  };
}

// ---------------------------------------------------------------- where the value chain is limited

export type ChainStageId = 'production' | 'gathering' | 'treatment' | 'transport' | 'compression' | 'liquefaction' | 'dispatch' | 'carriers';

/** The stages of «Dónde se limita la cadena de valor», in the order the gas goes through them: one column each. */
export const CHAIN_STAGES: { id: ChainStageId; label: string }[] = [
  { id: 'production', label: 'Producción' },
  { id: 'gathering', label: 'Recolección' },
  { id: 'treatment', label: 'Tratamiento' },
  { id: 'transport', label: 'Transporte' },
  { id: 'compression', label: 'Compresión' },
  { id: 'liquefaction', label: 'Licuefacción' },
  { id: 'dispatch', label: 'Despacho' },
  { id: 'carriers', label: 'Buques' },
];

/** The stage of each node type: a fixed map in the front (the backend sends the type, not the stage). */
export const NODE_STAGES: Record<string, ChainStageId> = {
  WELL: 'production',
  GATHERING_NETWORK: 'gathering',
  TREATMENT_PLANT: 'treatment',
  PIPELINE: 'transport',
  PIPELINE_CONECTION: 'transport',
  COMPRESSING_PLANT: 'compression',
  GROUND_LIQUEFACTION_PLANT: 'liquefaction',
  FLNG_UNIT: 'liquefaction',
  SEAPORT_TERMINAL: 'dispatch',
  INDUSTRIAL_CONSUMPTION: 'dispatch',
  INTERNAL_CONSUMPTION: 'dispatch',
  LNG_CAMER: 'carriers',
};

/** What a node box says when there is no loss to show: nothing came in, or the simulation did not keep the flows. */
export const NO_DATA = 'No hay dato';

/**
 * The node types that never receive gas: the ones no connection of the editor's catalogue may end at
 * (`ALLOWED_CONNECTIONS` in nodeCatalog.ts), today only the well. Without an input their loss «No aplica» instead of
 * «No hay dato», which stays for a node that should have the figure and does not.
 */
export const NO_INPUT_NODE_TYPES: ReadonlySet<string> = new Set(['WELL']);
export const LOSS_NOT_APPLICABLE = 'No aplica';

/** The short line of a node that is in some of the compared chains only; who has it goes to the box's tooltip. */
export function presenceCaption(present: number, total: number): string | null {
  if (total <= 1 || present >= total) return null;
  return present === 1 ? 'Solo en este escenario' : `En ${present} de ${total} escenarios`;
}

/** What a stage without nodes says in a scenario: «No tiene compresión». */
export function emptyStageText(label: string): string {
  return `No tiene ${label.toLowerCase()}`;
}

export const TOP_LOSS = 'Mayor pérdida';
/** The chip of the node that uses the largest share of its capacity in its scenario (the scenarios that have the figure). */
export const TOP_USE = 'Mayor uso';

/**
 * The use of its capacity from which a node is «Saturado»: 95 %. Measured on the demo chains (docs/considerations.md,
 * 2026-12-02): a node that really limits the chain gives 99.99–100 % (only the first hours, while gas is still on its
 * way, are lost), every other one stayed under 45 %; 95 % still marks a node that is full 19 years out of 20.
 */
export const SATURATION_THRESHOLD = 0.95;

/**
 * The node types with a real throughput limit, the only ones whose use of capacity means something: gathering,
 * treatment, compression, pipelines and their connections, and liquefaction. The rest «No aplica»: a well's maximum is
 * its production potential, a carrier's what it loaded, a terminal's its storage and a consumption's what it asked for.
 */
export const CAPACITY_NODE_TYPES: ReadonlySet<string> = new Set([
  'GATHERING_NETWORK', 'TREATMENT_PLANT', 'COMPRESSING_PLANT', 'PIPELINE', 'PIPELINE_CONECTION',
  'GROUND_LIQUEFACTION_PLANT', 'FLNG_UNIT',
]);

export const CAPACITY = 'Capacidad';
export const SATURATED = 'Saturado';
export const CAPACITY_NOT_APPLICABLE = 'No aplica';
/** A simulation saved before the capacity was recorded. */
export const CAPACITY_NO_DATA = 'Sin dato';
/** The node had no capacity to use over the horizon: it never operated, or its capacity is 0. */
export const CAPACITY_NONE = 'Sin capacidad';
export const CAPACITY_NO_DATA_HELP = '«Sin dato» en capacidad: esta simulación es anterior a este dato. Volvé a simular para verlo.';

export const CHAIN_HELP = 'Cuánto de su capacidad usa cada nodo, etapa por etapa. '
  + 'Cada caja muestra el uso de capacidad de ese nodo: lo que procesa sobre lo máximo que podría procesar en las horas '
  + 'que opera, con la media de las rondas. Aplica a recolección, tratamiento, compresión, gasoductos y sus '
  + 'conexiones, y licuefacción; el resto dice «No aplica». La barra bajo el porcentaje usa una sola escala para toda la comparación, '
  + `de 0 a 100 %. «Saturado» marca los que usan ${Math.round(SATURATION_THRESHOLD * 100)} % o más. `
  + '«Mayor uso» marca el nodo que más capacidad usa de cada escenario, el primer lugar para mirar. '
  + 'La pérdida de cada nodo (sus pérdidas sobre lo que le entra, con la media de las rondas) está en el texto que aparece al pasar el cursor por la caja. '
  + 'Un escenario de una simulación anterior a este dato no tiene capacidad: sus cajas muestran la pérdida (con su barra y «Mayor pérdida'
  + '», el nodo que más pierde). '
  + '«En 2 de 3 escenarios» o «Solo en este escenario» dicen en cuántas de las cadenas comparadas está el nodo.';

export type CapacityState = 'measured' | 'notApplicable' | 'noData' | 'none';

export interface CapacityUsage {
  state: CapacityState;
  /** Input over capacity, or null when there is no figure. */
  use: number | null;
  /** What the box shows: a percent, «No aplica», «Sin dato» or «Sin capacidad». */
  text: string;
  /** At or above {@link SATURATION_THRESHOLD}. */
  saturated: boolean;
}

/**
 * How much of its capacity a node used, as the value chain shows it. A type without a throughput limit «No aplica»;
 * a limited one without the figure is a simulation saved before it existed («Sin dato», never zero); a capacity of 0
 * is «Sin capacidad». Otherwise the backend's `capacityUse` (mean input over mean capacity, like the loss share).
 */
export function capacityUsage(nodeType: string | null | undefined, flows: NodeFlow | null | undefined): CapacityUsage {
  if (!nodeType || !CAPACITY_NODE_TYPES.has(nodeType)) return { state: 'notApplicable', use: null, text: CAPACITY_NOT_APPLICABLE, saturated: false };
  if (!flows || !finite(flows.capacity)) return { state: 'noData', use: null, text: CAPACITY_NO_DATA, saturated: false };
  if (flows.capacity <= 0 || !finite(flows.capacityUse)) return { state: 'none', use: null, text: CAPACITY_NONE, saturated: false };
  const use = flows.capacityUse;
  return { state: 'measured', use, text: formatMetric('FRACTION', use), saturated: use >= SATURATION_THRESHOLD };
}

/**
 * The share of what comes into a node that it loses: losses over input, both the mean of the rounds. Null (shown as
 * «No hay dato», never as zero) without flows, without losses or when nothing comes in.
 */
export function lossRate(flows: { input: number | null; losses: number | null } | null | undefined): number | null {
  if (!flows || !finite(flows.input) || !finite(flows.losses) || flows.input <= 0) return null;
  return flows.losses / flows.input;
}

/** «Solo en la cadena de «A» y «B»»: a node that is in some of the compared chains only. */
export function partialNodeNote(names: string[]): string {
  const quoted = names.map(name => `«${name}»`);
  const list = quoted.length <= 1 ? quoted.join('') : quoted.slice(0, -1).join(', ') + ' y ' + quoted[quoted.length - 1];
  return `Solo en la cadena de ${list}`;
}

export interface ChainNode {
  nodeKey: string;
  name: string;
  nodeType: string | null;
  /** Losses over input, or null when there is no figure. */
  lossRate: number | null;
  /** The loss as the box shows it: a percent with one decimal, «No aplica» (a type that receives no gas) or «No hay dato». */
  loss: string;
  /** The loss on the scale shared by the whole comparison (0–1: the largest loss of every scenario is 1); null without a loss. */
  lossBar: number | null;
  /** The node that loses the largest share in its scenario (every one of them in a tie), only when it loses something. */
  topLoss: boolean;
  /**
   * The node with the largest use of capacity in its scenario, decided on the use as shown (one decimal) and only among nodes
   * with a measured figure; none when two or more share the top, or when the top is 0.
   */
  topUse: boolean;
  /** The use of capacity on the common 0–1 scale (100 % fills the bar; above it is cut); null without a measured figure. */
  useBar: number | null;
  /** «Pérdida: 8,0 % de lo que le entra» (or «Pérdida: No hay dato»): the loss, which the box shows only in a scenario without capacity. */
  lossText: string;
  /** How much of its capacity it used, with the text the box shows and whether it is «Saturado». */
  capacity: CapacityUsage;
  /** The capacity as the box shows it: the use with one decimal («44,5 %», no-break space) or «No aplica», «Sin dato», «Sin capacidad». */
  capacityText: string;
  /** Present in only some of the compared chains: which ones, in plain words (the box's tooltip); null when it is in all of them. */
  partial: string | null;
  /** The same, short, under the box: «En 2 de 3 escenarios» or «Solo en este escenario»; null when it is in all of them. */
  presence: string | null;
}

export interface ChainLane {
  evaluationId: string;
  /** Every stage, in order; a stage without nodes has an empty list (the box shows a dash, so the rows stay aligned). */
  stages: { id: ChainStageId; label: string; nodes: ChainNode[] }[];
  /** Nodes whose type has no stage (an unknown or missing type): listed after the stages, never dropped. */
  unstaged: ChainNode[];
  /** The line under the scenario's name: where it uses the most capacity («Mayor uso de capacidad en X: N %.») or, without capacity, where it loses the most. */
  summary: string;
  /**
   * What the boxes show as their main figure: `capacity` when some node has a measured use of capacity, `loss` when none has
   * (a simulation from before the figure): the boxes then keep the «Pérdida» line, its bar and «Mayor pérdida».
   */
  mode: 'capacity' | 'loss';
  /** Some node of a type with capacity has no figure: the simulation predates it (the lane says how to get it). */
  capacityNoData: boolean;
  /**
   * No node of the lane has a capacity figure and some are «Sin dato» (a simulation from before the figure): the boxes leave
   * the «Capacidad» line out instead of repeating «Sin dato», and the note of the lane says it once.
   */
  capacityHidden: boolean;
}

/**
 * «Dónde se limita la cadena de valor»: one lane per scenario, one column per stage, its nodes stacked in their stage
 * in the result's order. A node only appears in the lanes of the scenarios that have it (`NodeCell.present`); one that
 * is in some chains only says so (from the NODE_PARTIAL finding when there is one), and it never counts as zero.
 */
export function valueChain(result: Pick<ComparisonResult, 'scenarios' | 'nodes' | 'findings'>, names: Record<string, string>): ChainLane[] {
  const presentIn = (row: ComparisonResult['nodes'][number]): string[] => {
    const finding = result.findings.find(f => f.type === 'NODE_PARTIAL' && f.nodeKey === row.nodeKey);
    const present = finding?.evaluationIds.length ? finding.evaluationIds : row.values.filter(c => c.present).map(c => c.evaluationId);
    return result.scenarios.map(s => s.evaluationId).filter(id => present.includes(id));
  };
  const partialOf = (order: string[]): string | null =>
    order.length < result.scenarios.length ? partialNodeNote(order.map(id => names[id] ?? id)) : null;
  const lanes = result.scenarios.map(scenario => {
    const nodes: ChainNode[] = result.nodes.flatMap(row => {
      const cell = row.values.find(c => c.evaluationId === scenario.evaluationId);
      if (!cell?.present) return [];
      const rate = lossRate(cell.flows);
      const order = presentIn(row);
      const capacity = capacityUsage(row.nodeType, cell.flows);
      const missing = row.nodeType && NO_INPUT_NODE_TYPES.has(row.nodeType) ? LOSS_NOT_APPLICABLE : NO_DATA;
      return [{ nodeKey: row.nodeKey, name: row.name, nodeType: row.nodeType, lossRate: rate,
        loss: rate == null ? missing : percentOneDecimal(rate), lossBar: null, topLoss: false, topUse: false,
        useBar: null, lossText: rate == null ? `Pérdida: ${missing}` : `Pérdida: ${percentOneDecimal(rate)} de lo que le entra`,
        capacity, capacityText: capacity.state === 'measured' ? percentOneDecimal(capacity.use) : capacity.text, partial: partialOf(order),
        presence: presenceCaption(order.length, result.scenarios.length) }];
    });
    const measured = nodes.filter(n => n.capacity.state === 'measured' && n.capacity.use != null);
    const mode: ChainLane['mode'] = measured.length ? 'capacity' : 'loss';
    measured.forEach(node => { node.useBar = Math.max(0, Math.min(1, node.capacity.use ?? 0)); });
    // «Mayor uso»: compared on the use as shown (one decimal, like «Potenciales cuellos de botella» decides «Al límite»); a tie highlights none.
    const shownUse = (node: ChainNode) => Math.round((node.capacity.use ?? 0) * 1000) / 1000;
    const highestUse = Math.max(0, ...measured.map(shownUse));
    const topUse = highestUse > 0 ? measured.filter(n => shownUse(n) === highestUse) : [];
    if (mode === 'capacity' && topUse.length === 1) topUse[0].topUse = true;
    const highest = Math.max(0, ...nodes.map(n => n.lossRate ?? 0));
    // The loss is the main figure only in a scenario without capacity: «Mayor pérdida» exists there only.
    const top = mode === 'loss' && highest > 0 ? nodes.filter(n => n.lossRate === highest) : [];
    top.forEach(node => { node.topLoss = true; });
    const stageOf = (node: ChainNode) => (node.nodeType ? NODE_STAGES[node.nodeType] : undefined);
    const summary = !nodes.length ? 'La simulación no guarda los nodos de este escenario.'
      : mode === 'capacity' ? (topUse.length ? `Mayor uso de capacidad en ${topUse.map(n => n.name).join(' y ')}: ${percentOneDecimal(topUse[0].capacity.use)}.`
        : 'Ningún nodo usa su capacidad.')
      : top.length ? `Pierde más en ${top.map(n => n.name).join(' y ')}: ${top[0].loss} de lo que ${top.length === 1 ? 'le' : 'les'} entra.`
      : nodes.some(n => n.lossRate != null) ? 'Ningún nodo pierde gas.' : 'No hay dato de pérdidas en este escenario.';
    return {
      evaluationId: scenario.evaluationId,
      stages: CHAIN_STAGES.map(stage => ({ ...stage, nodes: nodes.filter(n => stageOf(n) === stage.id) })),
      unstaged: nodes.filter(n => !stageOf(n)),
      summary,
      mode,
      capacityNoData: nodes.some(n => n.capacity.state === 'noData'),
      capacityHidden: nodes.some(n => n.capacity.state === 'noData') && nodes.every(n => n.capacity.state === 'noData' || n.capacity.state === 'notApplicable'),
    };
  });
  // One scale for every loss bar of the comparison: the largest loss of all the scenarios that show it fills it (the ones with
  // capacity show the use of it instead, on its own 0–100 % scale, and their loss only in the tooltip).
  const all = lanes.filter(lane => lane.mode === 'loss').flatMap(lane => [...lane.stages.flatMap(s => s.nodes), ...lane.unstaged]);
  const largest = Math.max(0, ...all.map(n => n.lossRate ?? 0));
  all.forEach(node => { node.lossBar = node.lossRate == null ? null : largest > 0 ? node.lossRate / largest : 0; });
  return lanes;
}

// ---------------------------------------------------------------- potential bottlenecks

/** How many «Cerca del límite» nodes a scenario lists; «Al límite» has no cap. */
export const NEAR_LIMIT_MAX = 7;
export const AT_LIMIT = 'Al límite';
export const NEAR_LIMIT = 'Cerca del límite';
export const BOTTLENECKS_NONE = `Ningún nodo llega al ${Math.round(SATURATION_THRESHOLD * 100)} % de su capacidad`;
export const BOTTLENECKS_NO_DATA = 'Sin dato: esta simulación es anterior a este dato. Volvé a simular para verlo.';
export const BOTTLENECKS_NO_NODES = 'La simulación no guarda los nodos de este escenario.';

export const BOTTLENECKS_HELP = 'El uso de capacidad es lo que procesa un nodo sobre lo máximo que podría procesar. '
  + `100 % significa que usa todo lo que puede («${AT_LIMIT}»); desde el ${Math.round(SATURATION_THRESHOLD * 100)} % ya queda poco margen («${NEAR_LIMIT}»). `
  + 'Es un indicio de dónde podría limitarse la cadena, no un resultado definitivo.';

export interface BottleneckNode {
  nodeKey: string;
  name: string;
  nodeType: string | null;
  /** The stage's name, or «Otros nodos» for a type without a stage. */
  stage: string;
  /** Input over capacity (0 or more; can pass 1). */
  use: number;
  /** The use as the box shows it: a percent with one decimal. */
  text: string;
}

export interface ScenarioBottlenecks {
  evaluationId: string;
  /** `groups`: some node is at or near its limit; `none`: no node reaches the threshold; `noData`: a simulation from before the figure; `noNodes`: the lane has no nodes. */
  state: 'groups' | 'none' | 'noData' | 'noNodes';
  /** Every node using 100 % or more of its capacity, the highest use first. */
  atLimit: BottleneckNode[];
  /** The {@link NEAR_LIMIT_MAX} nodes with the highest use from the threshold up to under 100 %, the highest first; none repeats `atLimit`. */
  nearLimit: BottleneckNode[];
}

/**
 * «Potenciales cuellos de botella»: per scenario (the lanes of the chain, same order), the nodes that use their capacity at
 * or past the limit and the ones close to it. A node whose use is «No aplica», «Sin dato» or «Sin capacidad» is in neither
 * group. «Al límite» is decided on the use as shown (one decimal), so a node written «100,0 %» is never «Cerca del límite».
 */
export function bottlenecks(lanes: ChainLane[]): ScenarioBottlenecks[] {
  return lanes.map(lane => {
    const staged = lane.stages.flatMap(stage => stage.nodes.map(node => ({ node, stage: stage.label })));
    const all = [...staged, ...lane.unstaged.map(node => ({ node, stage: 'Otros nodos' }))];
    const measured = all.flatMap(({ node, stage }): BottleneckNode[] => node.capacity.state === 'measured' && node.capacity.use != null
      ? [{ nodeKey: node.nodeKey, name: node.name, nodeType: node.nodeType, stage, use: node.capacity.use, text: percentOneDecimal(node.capacity.use) }] : []);
    const byUse = (a: BottleneckNode, b: BottleneckNode) => b.use - a.use;
    const atLimit = measured.filter(n => Math.round(n.use * 1000) / 1000 >= 1).sort(byUse);
    const nearLimit = measured.filter(n => Math.round(n.use * 1000) / 1000 < 1 && n.use >= SATURATION_THRESHOLD).sort(byUse).slice(0, NEAR_LIMIT_MAX);
    const state = !all.length ? 'noNodes' : atLimit.length || nearLimit.length ? 'groups' : !measured.length && lane.capacityNoData ? 'noData' : 'none';
    return { evaluationId: lane.evaluationId, state, atLimit, nearLimit };
  });
}

// ---------------------------------------------------------------- detailed reports

/**
 * What each report holds. `to` is the route of the report in the Reportes module: null while that module is «Próximamente»
 * (navItems.tsx), so the card is plain text with a «Próximamente» chip and never a link that leads nowhere. Giving it a route
 * turns its title into a link and drops the chip.
 */
export const DETAILED_REPORTS: { title: string; text: string; to: string | null }[] = [
  { title: 'Todos los indicadores', text: 'Los 16, con la posición de cada escenario y su distancia al mejor (incluye impuestos y horas de operación).', to: null },
  { title: 'Flujos por nodo', text: 'Entrada, salida, pérdidas, horas y paradas de cada nodo, en todos los escenarios.', to: null },
  { title: 'Rondas y semillas', text: 'El resultado de cada ronda, su semilla y los percentiles por indicador.', to: null },
  { title: 'Año por año', text: 'Flujo de caja, producción y exportación de cada año, en tabla.', to: null },
];

export const COMING_SOON = 'Próximamente';

// ---------------------------------------------------------------- selection

export interface StatusView { label: string; tone: Tone; detail: string | null }

/** How the picker describes a scenario's latest simulation. */
export function scenarioStatusView(scenario: Pick<ComparableScenario, 'status' | 'latestEvaluatedAt' | 'mode' | 'rounds' | 'job'>): StatusView {
  const when = scenario.latestEvaluatedAt
    ? new Date(scenario.latestEvaluatedAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;
  const kind = scenario.mode === 'PROBABILISTIC' ? (scenario.rounds == null ? '? rondas' : roundsLabel(scenario.rounds)) : scenario.mode === 'DETERMINISTIC' ? 'determinista' : null;
  const failed = scenario.job && (scenario.job.status === 'FAILED' || scenario.job.status === 'INTERRUPTED');
  switch (scenario.status) {
    case 'SIMULATING':
      return { label: 'Simulando…', tone: 'neutral',
        detail: scenario.job ? `${scenario.job.completedRounds} de ${roundsLabel(scenario.job.rounds)}` : null };
    case 'UP_TO_DATE':
      return { label: 'Simulación al día', tone: 'good', detail: [when && `Simulado el ${when}`, kind].filter(Boolean).join(' · ') || null };
    case 'OUTDATED':
      return { label: 'Cambió desde la última simulación', tone: 'bad',
        detail: failed ? 'La última simulación falló. Volvé a intentarlo.' : when ? `Última simulación: ${when}` : null };
    default:
      return { label: 'Sin simular', tone: 'muted', detail: failed ? 'La última simulación falló. Volvé a intentarlo.' : null };
  }
}

export interface SelectionCheck {
  canCompare: boolean;
  /** Why "Comparar" is disabled, in plain words; null when it is enabled. */
  reason: string | null;
  /** Selected scenarios that must be simulated and can be from here. */
  toSimulate: ComparableScenario[];
  /** Selected scenarios that must be simulated but cannot be from here (incomplete configuration, no permission). */
  blocked: ComparableScenario[];
}

/** `choices`: the simulation picked per scenario; without an entry the scenario is compared through its latest one. */
export type SimulationChoices = Record<string, string>;

export function selectionCheck(selected: ComparableScenario[], choices: SimulationChoices = {}): SelectionCheck {
  // A chosen simulation is compared even if the scenario changed since; a run in progress is still waited for.
  const pending = selected.filter(s => s.status !== 'UP_TO_DATE' && !(s.status === 'OUTDATED' && choices[s.scenarioId]));
  const running = pending.filter(s => s.status === 'SIMULATING');
  const needing = pending.filter(s => s.status !== 'SIMULATING');
  const toSimulate = needing.filter(s => s.ready && s.canSimulate);
  const blocked = needing.filter(s => !s.ready || !s.canSimulate);
  let reason: string | null = null;
  if (selected.length < MIN_SCENARIOS) reason = `Elegí al menos ${MIN_SCENARIOS} escenarios para comparar.`;
  else if (selected.length > MAX_SCENARIOS) reason = `Se pueden comparar hasta ${MAX_SCENARIOS} escenarios a la vez.`;
  else if (running.length) reason = running.length === 1 ? 'Esperá a que termine la simulación en curso.' : `Esperá a que terminen ${running.length} simulaciones en curso.`;
  else if (needing.length) reason = needing.length === 1 ? 'Un escenario necesita simularse antes de comparar.' : `${needing.length} escenarios necesitan simularse antes de comparar.`;
  return { canCompare: reason === null, reason, toSimulate, blocked };
}

/** Longest comparison name the backend accepts (`scenario_comparison.name`, 120). */
export const COMPARISON_NAME_MAX = 120;

/**
 * The name a comparison gets when none is typed: the labels of «Tu comparación» («Version_A · Escenario base») joined with
 * « vs », cut to the 120 characters the name allows (no «…»). Every scenario is often called «Escenario base», so the
 * scenario name alone would not tell them apart.
 */
export function defaultComparisonName(scenarios: { scenarioName?: string | null; versionName: string }[]): string {
  return scenarios.map(scenarioLabel).join(' vs ').slice(0, COMPARISON_NAME_MAX);
}

/** The request for the selected scenarios; their order only decides their colours. A blank name is left out (the backend names it). */
export function toRequest(scenarioIds: string[], choices: SimulationChoices = {}, name = ''): ComparisonRequest {
  const items = scenarioIds.map(scenarioId => choices[scenarioId] ? { scenarioId, evaluationId: choices[scenarioId] } : { scenarioId });
  const trimmed = name.trim();
  return trimmed ? { name: trimmed, items } : { items };
}

export interface SelectionRef { projectId: string; scenarioId: string }

/** `?escenarios=project:scenario,…` so "Elegir otros escenarios" reopens the picker with the same ones. */
export function selectionToQuery(selection: SelectionRef[]): string {
  return selection.map(s => `${s.projectId}:${s.scenarioId}`).join(',');
}

/** With `projectId`, scenarios of any other project are dropped: a comparison never crosses projects. */
export function selectionFromQuery(value: string | null, projectId?: string): SelectionRef[] {
  if (!value) return [];
  const seen = new Set<string>();
  const refs: SelectionRef[] = [];
  for (const part of value.split(',')) {
    const [ref, scenarioId] = part.trim().split(':');
    if (!ref || !scenarioId || seen.has(scenarioId) || (projectId && ref !== projectId)) continue;
    seen.add(scenarioId);
    refs.push({ projectId: ref, scenarioId });
  }
  return refs.slice(0, MAX_SCENARIOS);
}

/** The `simulaciones` parameter: the evaluation each scenario arrives with. Broken entries are left out. */
export function simulationsFromQuery(value: string | null): SimulationChoices {
  const choices: SimulationChoices = {};
  for (const part of (value ?? '').split(',')) {
    const [scenarioId, evaluationId] = part.trim().split(':');
    if (scenarioId && evaluationId) choices[scenarioId] = evaluationId;
  }
  return choices;
}

/**
 * Which of the simulations the picker arrives with are choices from the history: only those of scenarios that are still
 * selected. The latest simulation of an up-to-date scenario is what «Última» already means, so it stays «Última»; the
 * latest of an outdated one has to stay chosen, or it could not be compared again.
 */
export function restoredChoices(arrived: SimulationChoices, refs: SelectionRef[], catalog: ComparableScenario[]): SimulationChoices {
  const byScenario = new Map(catalog.map(s => [s.scenarioId, s]));
  const choices: SimulationChoices = {};
  for (const { scenarioId } of refs) {
    const evaluationId = arrived[scenarioId];
    const scenario = byScenario.get(scenarioId);
    if (!evaluationId || !scenario?.latestEvaluationId) continue;
    if (evaluationId === scenario.latestEvaluationId && scenario.status === 'UP_TO_DATE') continue;
    choices[scenarioId] = evaluationId;
  }
  return choices;
}

export interface ResolvedSelection {
  refs: SelectionRef[];
  /** Entries in the old `project:version` format that were turned into their version's default scenario. */
  migrated: number;
  /** Entries that match no scenario of the project (deleted, or from another project) and were dropped. */
  discarded: number;
}

/**
 * Checks a selection against the project's scenarios. An id that is a scenario stays; an id that is a **version** (the format
 * used before scenarios existed) becomes that version's default scenario; anything else is dropped, and the caller says so.
 */
export function resolveSelection(refs: SelectionRef[], catalog: ComparableScenario[]): ResolvedSelection {
  const byScenario = new Map(catalog.map(s => [s.scenarioId, s]));
  const resolved: SelectionRef[] = [];
  const seen = new Set<string>();
  let migrated = 0;
  let discarded = 0;
  for (const ref of refs) {
    let scenario = byScenario.get(ref.scenarioId);
    let wasVersion = false;
    if (!scenario) {
      const ofVersion = catalog.filter(s => s.versionId === ref.scenarioId);
      scenario = ofVersion.find(s => s.defaultScenario) ?? ofVersion[0];
      wasVersion = !!scenario;
    }
    if (!scenario || seen.has(scenario.scenarioId)) {
      if (!scenario) discarded += 1;
      continue;
    }
    seen.add(scenario.scenarioId);
    if (wasVersion) migrated += 1;
    resolved.push({ projectId: scenario.projectId, scenarioId: scenario.scenarioId });
  }
  return { refs: resolved.slice(0, MAX_SCENARIOS), migrated, discarded };
}

/** The sentence that tells the person what happened to the selection they arrived with; null when nothing changed. */
export function selectionNotice(resolved: Pick<ResolvedSelection, 'migrated' | 'discarded'>): string | null {
  const parts: string[] = [];
  if (resolved.migrated) parts.push(`${resolved.migrated} ${resolved.migrated === 1 ? 'enlace apuntaba' : 'enlaces apuntaban'} a una versión: se eligió su escenario por defecto`);
  if (resolved.discarded) parts.push(`${resolved.discarded} ${resolved.discarded === 1 ? 'escenario ya no existe' : 'escenarios ya no existen'} y se quitó de la selección`);
  return parts.length ? parts.join('; ') + '.' : null;
}
