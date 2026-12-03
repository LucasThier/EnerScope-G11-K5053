import type { ComparableScenario, ComparedScenario, ComparisonResult, MetricCategory, MetricCell, MetricRow, NodeFlow } from '../types/comparison';
import type { AnnualNodeMetrics, EconomicPeriod, EconomicRoundSummary, Evaluation, ProbabilisticSummary } from '../types/economics';
import { capacityUsage, formatMetric, lossRate, MINUS, NO_DATA, nodeTypeLabel, percentOneDecimal, rankLabel, scenarioNames, SERIES_FIELDS, signedDifference, statusText, type SeriesField } from './comparison';
import { irrText, paybackText } from './economicFormat';
import { operationalColumns, operationalDisplay, operationalTotal, type OperationalField } from './operationalResults';
import { csv } from './resultsCsv';
import { roundsLabel } from './rounds';

/*
 * The Reportes module: the full detail of a simulation (its cash-flow statement and its operating values) and of a saved
 * comparison (every indicator, the flows of every node, rounds and seeds, year by year), as tables that can be downloaded.
 * Everything here is pure (no React, no API client) so that it is unit-tested.
 */

// ---------------------------------------------------------------- routes

export type ReportTab = 'cash-flow' | 'operations' | 'comparisons';

/** The tabs of the module, in order. Each one is a route: `/projects/{id}/reports/{tab}`. */
export const REPORT_TABS: { id: ReportTab; label: string; description: string }[] = [
  { id: 'cash-flow', label: 'Flujo de fondos', description: 'El flujo de fondos de una simulación, año por año, con sus indicadores.' },
  { id: 'operations', label: 'Valores operativos', description: 'Entrada, salida, exportación, pérdidas, horas y paradas de cada nodo de una simulación.' },
  { id: 'comparisons', label: 'Comparaciones', description: 'El detalle completo de una comparación guardada.' },
];

export const DEFAULT_REPORT_TAB: ReportTab = 'cash-flow';

export function isReportTab(value: string | undefined): value is ReportTab {
  return REPORT_TABS.some(tab => tab.id === value);
}

/** The query keys of the module (Spanish, like the comparison's `escenarios`). */
export const REPORT_QUERY = { scenario: 'escenario', simulation: 'simulacion', view: 'vista', comparison: 'comparacion' } as const;

/** The value of `vista` for the mean of the rounds; a round is its number. */
export const MEAN_VIEW = 'media';
export type ReportView = typeof MEAN_VIEW | number;

/** A report's address. The simulation tabs share their query, so switching tab keeps the chosen simulation. */
export function reportsPath(projectId: string, tab: ReportTab = DEFAULT_REPORT_TAB, query: Record<string, string | null | undefined> = {}, hash = ''): string {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => { if (value) params.set(key, value); });
  const search = params.toString();
  return `/projects/${encodeURIComponent(projectId)}/reports/${tab}${search ? '?' + search : ''}${hash ? '#' + hash : ''}`;
}

/** `vista` read from the address: the mean (default) or a round between 1 and `rounds`. */
export function parseView(value: string | null, rounds: number): ReportView {
  if (!value || value === MEAN_VIEW || !/^\d+$/.test(value)) return MEAN_VIEW;
  const round = Number(value);
  return round >= 1 && round <= rounds ? round : MEAN_VIEW;
}

// ---------------------------------------------------------------- choosing a simulation

export interface ReportVersionGroup { versionId: string; versionName: string; scenarios: ComparableScenario[] }

/**
 * The scenarios that have something to report (at least one simulation), grouped by their version in the order the API
 * gives them, and only for the versions whose results the caller may see.
 */
export function reportableScenarios(catalog: ComparableScenario[], canViewResults: (versionId: string) => boolean): ReportVersionGroup[] {
  const groups = new Map<string, ReportVersionGroup>();
  for (const scenario of catalog) {
    if (!scenario.latestEvaluationId || !canViewResults(scenario.versionId)) continue;
    const group = groups.get(scenario.versionId) ?? { versionId: scenario.versionId, versionName: scenario.versionName, scenarios: [] };
    group.scenarios.push(scenario);
    groups.set(scenario.versionId, group);
  }
  return [...groups.values()];
}

/** The scenario named in the address when it is reportable, else the first reportable one. */
export function resolveScenario(groups: ReportVersionGroup[], scenarioId: string | null): ComparableScenario | null {
  const all = groups.flatMap(group => group.scenarios);
  return all.find(s => s.scenarioId === scenarioId) ?? all[0] ?? null;
}

/** A simulation keeps its rounds in its summary (probabilistic) or is a single fixed result (deterministic, older ones). */
export function isProbabilistic(evaluation: Pick<Evaluation, 'snapshot'>): boolean {
  return evaluation.snapshot.schemaVersion >= 3 || !!evaluation.snapshot.summary;
}

export function roundCount(evaluation: Pick<Evaluation, 'snapshot'>): number {
  return evaluation.snapshot.summary?.rounds ?? evaluation.snapshot.simulation?.rounds ?? 1;
}

/** The options of «Vista»: the mean of the rounds, then each round. */
export function viewOptions(rounds: number): { value: string; label: string }[] {
  return [{ value: MEAN_VIEW, label: `Media de ${roundsLabel(rounds)}` },
    ...Array.from({ length: rounds }, (_, i) => ({ value: String(i + 1), label: `Ronda ${i + 1}` }))];
}

// ---------------------------------------------------------------- the cash-flow statement

export interface StatementColumn { period: number; year: number; label: string }
export type RowEmphasis = 'normal' | 'subtotal' | 'total' | 'derived';
export interface StatementRow { key: string; label: string; emphasis: RowEmphasis; values: (number | null)[]; total: number | null }
export interface Statement { columns: StatementColumn[]; rows: StatementRow[] }

/**
 * The lines of the cash-flow statement, top to bottom, as the economic engine computes each year: the accounting result
 * (income, deductible costs, non-cash costs such as depreciation, taxes) and the adjustments that turn it into cash.
 */
export const CASH_FLOW_LINES: { key: keyof EconomicPeriod; label: string; emphasis: RowEmphasis }[] = [
  { key: 'taxableIncome', label: 'Ingresos gravados', emphasis: 'normal' },
  { key: 'deductibleExpenses', label: 'Egresos deducibles', emphasis: 'normal' },
  { key: 'nonCashExpenses', label: 'Gastos sin desembolso (amortizaciones)', emphasis: 'normal' },
  { key: 'resultBeforeTax', label: 'Resultado antes de impuestos', emphasis: 'subtotal' },
  { key: 'taxes', label: 'Impuestos', emphasis: 'normal' },
  { key: 'resultAfterTax', label: 'Resultado después de impuestos', emphasis: 'subtotal' },
  { key: 'nonTaxableIncome', label: 'Ingresos no gravados', emphasis: 'normal' },
  { key: 'nonTaxableExpenses', label: 'Egresos no deducibles', emphasis: 'normal' },
  { key: 'nonCashAdjustments', label: 'Ajustes sin desembolso', emphasis: 'normal' },
  { key: 'cashTimingAdjustment', label: 'Ajuste por momento de cobro o pago', emphasis: 'normal' },
  { key: 'cashFlow', label: 'Flujo de caja', emphasis: 'total' },
  { key: 'discountedCashFlow', label: 'Flujo de caja descontado', emphasis: 'normal' },
];

export const CUMULATIVE_LABEL = 'Flujo de caja acumulado';
export const DISCOUNTED_CUMULATIVE_LABEL = 'Flujo descontado acumulado';

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The sum of a line, or null when a year is missing: a partial total would read as the whole horizon. */
export function lineTotal(values: (number | null | undefined)[]): number | null {
  if (!values.length || values.some(value => !finite(value))) return null;
  return (values as number[]).reduce((sum, value) => sum + value, 0);
}

/** The running sum; from the first missing year on, nothing (a cumulative figure cannot skip a year). */
export function runningSum(values: (number | null | undefined)[]): (number | null)[] {
  let sum: number | null = 0;
  return values.map(value => {
    sum = sum == null || !finite(value) ? null : sum + value;
    return sum;
  });
}

/** «2026 · Inversión» for period 0, «2027» for the others. */
export function periodLabel(period: number, year: number): string {
  return period === 0 ? `${year} · Inversión` : String(year);
}

/** The statement of one result (a deterministic simulation or one round): one column per year, one row per line. */
export function cashFlowStatement(periods: EconomicPeriod[] | null | undefined): Statement | null {
  if (!periods?.length) return null;
  const sorted = [...periods].sort((a, b) => a.period - b.period);
  const columns = sorted.map(p => ({ period: p.period, year: p.year, label: periodLabel(p.period, p.year) }));
  const rows: StatementRow[] = CASH_FLOW_LINES.map(line => {
    const values = sorted.map(p => finite(p[line.key]) ? p[line.key] : null);
    return { key: line.key, label: line.label, emphasis: line.emphasis, values, total: lineTotal(values) };
  });
  rows.push({ key: 'cumulativeCashFlow', label: CUMULATIVE_LABEL, emphasis: 'derived', values: runningSum(sorted.map(p => p.cashFlow)), total: null });
  rows.push({ key: 'cumulativeDiscountedCashFlow', label: DISCOUNTED_CUMULATIVE_LABEL, emphasis: 'derived', values: runningSum(sorted.map(p => p.discountedCashFlow)), total: null });
  return { columns, rows };
}

/**
 * The statement of a probabilistic simulation as a whole: the simulation keeps only the statistics of each year's cash
 * flow, not the other lines (those are in each round). The mean sums over the years (the mean of a sum is the sum of the
 * means); a percentile does not, so its total is empty.
 */
export function meanCashFlowStatement(summary: Pick<ProbabilisticSummary, 'cashFlows'> | null | undefined, startYear?: number | null): Statement | null {
  if (!summary?.cashFlows.length) return null;
  const sorted = [...summary.cashFlows].sort((a, b) => a.period - b.period);
  const columns = sorted.map(p => {
    const year = finite(p.year) ? p.year : finite(startYear) ? startYear + p.period : p.period;
    return { period: p.period, year, label: periodLabel(p.period, year) };
  });
  const line = (key: 'mean' | 'p10' | 'p50' | 'p90' | 'min' | 'max') => sorted.map(p => finite(p.values[key]) ? p.values[key] : null);
  const mean = line('mean');
  return { columns, rows: [
    { key: 'mean', label: 'Flujo de caja · media', emphasis: 'total', values: mean, total: lineTotal(mean) },
    { key: 'p10', label: 'P10 (desfavorable)', emphasis: 'normal', values: line('p10'), total: null },
    { key: 'p50', label: 'P50 (mediana)', emphasis: 'normal', values: line('p50'), total: null },
    { key: 'p90', label: 'P90 (favorable)', emphasis: 'normal', values: line('p90'), total: null },
    { key: 'min', label: 'Mínimo', emphasis: 'normal', values: line('min'), total: null },
    { key: 'max', label: 'Máximo', emphasis: 'normal', values: line('max'), total: null },
    { key: 'cumulativeMean', label: `${CUMULATIVE_LABEL} · media`, emphasis: 'derived', values: runningSum(mean), total: null },
  ] };
}

export interface IndicatorFact { label: string; value: string; note?: string }

/** The headline of one result: VAN, TIR and both paybacks, in the words of the simulation screen. */
export function resultIndicators(result: Evaluation['snapshot']['result'] | null | undefined, currency?: string | null): IndicatorFact[] {
  const indicators = result?.indicators;
  return [
    { label: 'VAN', value: formatMetric('CURRENCY', result?.npv, currency) },
    { label: 'TIR anual', value: irrText(indicators?.irr) },
    { label: 'Payback simple', value: paybackText(indicators?.simplePayback) },
    { label: 'Payback descontado', value: paybackText(indicators?.discountedPayback) },
  ];
}

/** The headline of a probabilistic simulation: means and the share of rounds, with how many rounds each one covers. */
export function summaryIndicators(summary: ProbabilisticSummary, currency?: string | null): IndicatorFact[] {
  const of = (count: number) => `${count} de ${roundsLabel(summary.rounds)}`;
  const recovered = (p: ProbabilisticSummary['simplePayback']) => p.recoveredProbability == null ? 'No disponible'
    : `${formatMetric('FRACTION', p.recoveredProbability)} de las rondas`;
  return [
    { label: 'VAN medio', value: formatMetric('CURRENCY', summary.npv.count ? summary.npv.mean : null, currency), note: `${of(summary.npv.count)} con VAN` },
    { label: 'Rondas con VAN positivo', value: formatMetric('FRACTION', summary.positiveNpvProbability) },
    { label: 'TIR mediana', value: formatMetric('FRACTION', summary.irr.count ? summary.irr.p50 : null), note: `${of(summary.irr.count)} con TIR` },
    { label: 'Recupera la inversión (simple)', value: recovered(summary.simplePayback) },
    { label: 'Recupera la inversión (descontado)', value: recovered(summary.discountedPayback) },
  ];
}

// ---------------------------------------------------------------- operating values

/**
 * The yearly node metrics of a probabilistic simulation as a whole: the mean of each node, year and metric. A total over
 * the years of these means is the mean of the totals.
 */
export function meanRawMetrics(summary: Pick<ProbabilisticSummary, 'operational'> | null | undefined): AnnualNodeMetrics[] {
  const rows = new Map<string, AnnualNodeMetrics>();
  for (const entry of summary?.operational ?? []) {
    const key = entry.nodeId + '|' + entry.period;
    const row = rows.get(key) ?? { nodeId: entry.nodeId, period: entry.period, input: null, output: null, exported: null, losses: null, operatingHours: null, events: null };
    row[entry.metric] = finite(entry.values.mean) ? entry.values.mean : null;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.nodeId.localeCompare(b.nodeId) || a.period - b.period);
}

export interface NodeTotals {
  nodeId: string;
  name: string;
  totals: Record<OperationalField, number | null>;
  units: Record<OperationalField, string>;
  /** Losses over input, when both are in the same unit and something came in. */
  lossRate: number | null;
}

/** The operating values of every node over the whole horizon, converted with the simulation's own factors. */
export function nodeTotals(evaluation: Evaluation): NodeTotals[] {
  const names = new Map((evaluation.snapshot.physicalNodes ?? []).map(n => [n.id, n.name || n.id]));
  const ids = [...new Set((evaluation.snapshot.rawMetrics ?? []).map(m => m.nodeId))];
  const years = evaluation.snapshot.configuration?.years;
  return ids.map(nodeId => {
    const { rows, units } = operationalDisplay(evaluation, nodeId);
    const totals = Object.fromEntries(operationalColumns.map(([field]) => [field, operationalTotal(rows, field, years)])) as Record<OperationalField, number | null>;
    const rate = units.input === units.losses ? lossRate({ input: totals.input, losses: totals.losses }) : null;
    return { nodeId, name: names.get(nodeId) ?? 'Nodo ' + nodeId, totals, units, lossRate: rate };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** The simulation with the node metrics a view reads: the mean of the rounds, or one round's own. */
export function withRawMetrics(evaluation: Evaluation, rawMetrics: AnnualNodeMetrics[] | null | undefined): Evaluation {
  return { ...evaluation, snapshot: { ...evaluation.snapshot, rawMetrics: rawMetrics ?? null } };
}

/** «12.345,6» for a table cell; nothing reads as zero. */
export function numberCell(value: number | null | undefined, digits = 2): string {
  if (!finite(value)) return 'No disponible';
  return new Intl.NumberFormat('es-AR', { maximumFractionDigits: digits }).format(value).replace('-', MINUS);
}

/** A share with one decimal («6,8 %»), or «No hay dato» (never zero) when it cannot be worked out. */
export function formatShare(value: number | null | undefined): string {
  return finite(value) ? percentOneDecimal(value) : NO_DATA;
}

/** A money figure for a statement cell: the currency is in the table's title, so only the number. */
export function moneyCell(value: number | null | undefined): string {
  if (!finite(value)) return '—';
  return new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value).replace('-', MINUS);
}

// ---------------------------------------------------------------- a saved comparison

/** The groups of «Todos los indicadores», in the order of the backend's categories. */
export const CATEGORY_LABELS: Record<MetricCategory, string> = {
  FINANCIAL: 'Rentabilidad',
  COST: 'Costos',
  CASH_FLOW: 'Ingresos, impuestos y flujo de caja',
  PHYSICAL: 'Operación física',
};

export interface IndicatorGroup { category: MetricCategory; label: string; rows: MetricRow[] }

/** Every indicator of a comparison, grouped by category, keeping the backend's order inside each group. */
export function indicatorGroups(result: Pick<ComparisonResult, 'metrics'>): IndicatorGroup[] {
  return (Object.keys(CATEGORY_LABELS) as MetricCategory[])
    .map(category => ({ category, label: CATEGORY_LABELS[category], rows: result.metrics.filter(row => row.category === category) }))
    .filter(group => group.rows.length > 0);
}

export interface IndicatorCellView { value: string; position: string | null; gap: string | null; best: boolean }

/**
 * One scenario in one indicator: its value (or why there is none), its position («1.º») and its distance to the best
 * («Mejor», «−USD 2 M», «−1,5 p.p.»; for a neutral indicator only the distance, without a better side).
 */
export function indicatorCell(row: Pick<MetricRow, 'unit' | 'preference' | 'bestEvaluationIds'>, cell: MetricCell, currency?: string | null): IndicatorCellView {
  const hasValue = finite(cell.value.value);
  const value = hasValue ? formatMetric(row.unit, cell.value.value, currency) : statusText(cell.value.status);
  const best = row.bestEvaluationIds.includes(cell.evaluationId);
  if (!hasValue || cell.rank == null) return { value, position: null, gap: null, best: false };
  const position = rankLabel(cell.rank);
  if (best) return { value, position, gap: 'Mejor', best: true };
  if (!finite(cell.gapToBest)) return { value, position, gap: null, best: false };
  // The distance points away from the best: below it when higher is better, above it when lower is better.
  const signed = row.preference === 'LOWER_IS_BETTER' ? cell.gapToBest : -cell.gapToBest;
  return { value, position, gap: signedDifference(row.unit, signed, currency), best: false };
}

export const NODE_FLOW_COLUMNS: { key: keyof NodeFlow | 'lossRate' | 'capacityUse'; label: string }[] = [
  { key: 'input', label: 'Entrada' },
  { key: 'output', label: 'Salida' },
  { key: 'exported', label: 'Exportado' },
  { key: 'losses', label: 'Pérdidas' },
  { key: 'lossRate', label: '% de pérdida' },
  { key: 'operatingHours', label: 'Horas' },
  { key: 'events', label: 'Paradas' },
  { key: 'capacityUse', label: 'Uso de capacidad' },
];

export interface NodeFlowLine { evaluationId: string; name: string; present: boolean; cells: string[] }
export interface NodeFlowGroup { nodeKey: string; name: string; type: string | null; relevant: boolean; lines: NodeFlowLine[] }

/** The flows of every node in every compared scenario, one group per node and one line per scenario. */
export function nodeFlowGroups(result: Pick<ComparisonResult, 'nodes' | 'scenarios'>, relevantOnly = false): NodeFlowGroup[] {
  const names = scenarioNames(result);
  return result.nodes.filter(node => !relevantOnly || node.relevant).map(node => ({
    nodeKey: node.nodeKey,
    name: node.name,
    type: nodeTypeLabel(node.nodeType),
    relevant: node.relevant,
    lines: node.values.map(cell => {
      const flows = cell.flows;
      const cells = !cell.present ? [] : [
        formatMetric('SIMULATOR_UNIT', flows?.input),
        formatMetric('SIMULATOR_UNIT', flows?.output),
        formatMetric('SIMULATOR_UNIT', flows?.exported),
        formatMetric('SIMULATOR_UNIT', flows?.losses),
        formatShare(lossRate(flows)),
        formatMetric('HOURS', flows?.operatingHours),
        formatMetric('COUNT', flows?.events),
        capacityUsage(node.nodeType, flows).text,
      ];
      return { evaluationId: cell.evaluationId, name: names[cell.evaluationId] ?? cell.evaluationId, present: cell.present, cells };
    }),
  }));
}

export interface PercentileRow { label: string; unit: MetricRow['unit']; mean: string; min: string; p10: string; p50: string; p90: string; max: string; rounds: string }

/** The percentiles of each indicator of one compared scenario (only those its simulation measured round by round). */
export function percentileRows(result: Pick<ComparisonResult, 'metrics'>, scenario: Pick<ComparedScenario, 'evaluationId' | 'currency'>): PercentileRow[] {
  return result.metrics.flatMap(row => {
    const cell = row.values.find(c => c.evaluationId === scenario.evaluationId);
    const d = cell?.value.distribution;
    if (!cell || !d) return [];
    const f = (value: number | null) => formatMetric(row.unit, value, scenario.currency);
    return [{ label: row.label, unit: row.unit, mean: f(d.mean), min: f(d.min), p10: f(d.p10), p50: f(d.p50), p90: f(d.p90), max: f(d.max),
      rounds: `${cell.value.availableRounds} de ${roundsLabel(cell.value.totalRounds)}` }];
  });
}

export interface RoundLine { round: number; seed: string; npv: string; irr: string; simplePayback: string; discountedPayback: string }

/** The result of each round of a simulation, with the seed that reproduces it. */
export function roundLines(rounds: EconomicRoundSummary[], currency?: string | null): RoundLine[] {
  return [...rounds].sort((a, b) => a.round - b.round).map(r => ({
    round: r.round,
    seed: r.seed,
    npv: formatMetric('CURRENCY', r.npv, currency),
    irr: irrText(r.indicators?.irr),
    simplePayback: paybackText(r.indicators?.simplePayback),
    discountedPayback: paybackText(r.indicators?.discountedPayback),
  }));
}

export interface AnnualTable { years: number[]; rows: { year: number; values: (number | null)[] }[] }

/** One series of the comparison as a table: a row per year, a column per scenario (in the comparison's order). */
export function annualTable(result: Pick<ComparisonResult, 'annual' | 'scenarios'>, field: SeriesField): AnnualTable {
  const byScenario = result.scenarios.map(s => new Map((result.annual.find(a => a.evaluationId === s.evaluationId)?.points ?? []).map(p => [p.year, p[field]])));
  const years = [...new Set(byScenario.flatMap(map => [...map.keys()]))].sort((a, b) => a - b);
  return { years, rows: years.map(year => ({ year, values: byScenario.map(map => { const v = map.get(year); return finite(v) ? v : null; }) })) };
}

/**
 * The sections of a comparison's report, with their anchors: also the four cards of «Reportes detallados» on the
 * comparison's result screen, each one a link to its section here.
 */
export const COMPARISON_REPORT_SECTIONS = [
  { id: 'todos-los-indicadores', title: 'Todos los indicadores',
    text: 'Los 16, con la posición de cada escenario y su distancia al mejor (incluye impuestos y horas de operación).' },
  { id: 'flujos-por-nodo', title: 'Flujos por nodo',
    text: 'Entrada, salida, pérdidas, horas y paradas de cada nodo, en todos los escenarios.' },
  { id: 'rondas-y-semillas', title: 'Rondas y semillas',
    text: 'El resultado de cada ronda, su semilla y los percentiles por indicador.' },
  { id: 'anio-por-anio', title: 'Año por año',
    text: 'Flujo de caja, producción y exportación de cada año, en tabla.' },
] as const;
export type ComparisonReportSection = typeof COMPARISON_REPORT_SECTIONS[number]['id'];

// ---------------------------------------------------------------- CSV

export interface CsvMeta { scenario: string; version: string; simulation: string; view: string; currency?: string | null }

const metaRows = (meta: CsvMeta) => [['Versión', meta.version], ['Escenario', meta.scenario], ['Simulación', meta.simulation], ['Vista', meta.view],
  ['Moneda', meta.currency ?? 'No disponible'], []];

/** A statement as CSV: the same rows and columns as on screen, raw numbers (no thousands separators). */
export function statementCsv(statement: Statement, meta: CsvMeta): string {
  return csv([...metaRows(meta), ['Concepto', ...statement.columns.map(c => c.label), 'Total'],
    ...statement.rows.map(row => [row.label, ...row.values, row.total])]);
}

export function nodeTotalsCsv(nodes: NodeTotals[], meta: CsvMeta): string {
  return csv([...metaRows(meta), ['Nodo', ...operationalColumns.map(([, label]) => label), 'Unidad de volumen', '% de pérdida'],
    ...nodes.map(n => [n.name, ...operationalColumns.map(([field]) => n.totals[field]), n.units.output, n.lossRate == null ? null : n.lossRate * 100])]);
}

export function nodeYearsCsv(evaluation: Evaluation, nodeId: string, meta: CsvMeta): string {
  const { rows, units } = operationalDisplay(evaluation, nodeId);
  const start = evaluation.snapshot.configuration?.startYear;
  const name = evaluation.snapshot.physicalNodes?.find(n => n.id === nodeId)?.name ?? nodeId;
  return csv([...metaRows(meta), ['Nodo', 'Año', 'Período', ...operationalColumns.map(([field, label]) => `${label} (${units[field]})`)],
    ...rows.map(r => [name, finite(start) ? start + r.period : null, r.period, ...operationalColumns.map(([field]) => r[field])])]);
}

/** Every indicator of a comparison: one line per indicator and scenario, with the raw value, rank and gap. */
export function indicatorsCsv(result: ComparisonResult): string {
  const names = scenarioNames(result);
  return csv([['Categoría', 'Indicador', 'Escenario', 'Versión', 'Valor', 'Estado', 'Posición', 'Distancia al mejor', 'Rondas con dato', 'Rondas'],
    ...result.metrics.flatMap(row => row.values.map(cell => {
      const scenario = result.scenarios.find(s => s.evaluationId === cell.evaluationId);
      return [CATEGORY_LABELS[row.category], row.label, names[cell.evaluationId], scenario?.versionName, cell.value.value, cell.value.status,
        cell.rank, cell.gapToBest, cell.value.availableRounds, cell.value.totalRounds];
    }))]);
}

export function nodeFlowsCsv(result: ComparisonResult): string {
  const names = scenarioNames(result);
  return csv([['Nodo', 'Tipo', 'Escenario', 'En la cadena', 'Entrada', 'Salida', 'Exportado', 'Pérdidas', '% de pérdida', 'Horas', 'Paradas', 'Capacidad', 'Uso de capacidad (%)'],
    ...result.nodes.flatMap(node => node.values.map(cell => {
      const f = cell.flows;
      const rate = lossRate(f);
      return [node.name, nodeTypeLabel(node.nodeType), names[cell.evaluationId], cell.present ? 'Sí' : 'No', f?.input, f?.output, f?.exported, f?.losses,
        rate == null ? null : rate * 100, f?.operatingHours, f?.events, f?.capacity, f?.capacityUse == null ? null : f.capacityUse * 100];
    }))]);
}

export function annualCsv(result: ComparisonResult): string {
  const names = scenarioNames(result);
  return csv([['Serie', 'Año', ...result.scenarios.map(s => names[s.evaluationId])],
    ...SERIES_FIELDS.flatMap(({ field, label }) => annualTable(result, field).rows.map(row => [label, row.year, ...row.values]))]);
}

export function roundsCsv(scenarioName: string, rounds: EconomicRoundSummary[]): string {
  return csv([['Escenario', 'Ronda', 'Semilla', 'VAN', 'TIR anual (%)', 'Estado TIR', 'Payback simple (período)', 'Payback descontado (período)'],
    ...[...rounds].sort((a, b) => a.round - b.round).map(r => [scenarioName, r.round, r.seed, r.npv,
      r.indicators?.irr.rate == null ? null : r.indicators.irr.rate * 100, r.indicators?.irr.status,
      r.indicators?.simplePayback.period, r.indicators?.discountedPayback.period])]);
}

/** A file name from free text: «flujo-de-fondos-escenario-base». */
export function fileSlug(...parts: (string | null | undefined)[]): string {
  return parts.filter(Boolean).join('-').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'reporte';
}
