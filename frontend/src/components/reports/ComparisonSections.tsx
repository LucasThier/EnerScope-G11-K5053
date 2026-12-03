import { useState, type ReactNode } from 'react';
import { scenariosApi } from '../../api/scenarios';
import { getErrorMessage } from '../../api/errors';
import type { ComparedScenario, ComparisonResult } from '../../types/comparison';
import type { EconomicRoundSummary } from '../../types/economics';
import { formatMetric, roundsNote, SERIES_FIELDS, statusDetail, type SeriesField } from '../../utils/comparison';
import { downloadCsv } from '../../utils/resultsCsv';
import {
  annualCsv, annualTable, COMPARISON_REPORT_SECTIONS, fileSlug, indicatorCell, indicatorGroups, indicatorsCsv, NODE_FLOW_COLUMNS,
  nodeFlowGroups, nodeFlowsCsv, percentileRows, roundLines, roundsCsv, type ComparisonReportSection,
} from '../../utils/reports';
import { roundsLabel } from '../../utils/rounds';
import { LoadingState } from '../ui/LoadingState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { segmentClasses, segmentGroupClasses } from '../ui/segmentClasses';
import { tableHeaderCellCompact } from '../ui/tableClasses';
import { SeriesMarker } from '../comparison/SeriesMarker';

interface SectionProps { result: ComparisonResult; names: Record<string, string>; slots: number[] }

const CELL = 'px-3 py-2 text-sm text-ink-700';
const HEAD = `${tableHeaderCellCompact} whitespace-nowrap`;
/** A column named after a scenario: its name as written (not the uppercase label of the other headers). */
const SCENARIO_HEAD = 'whitespace-nowrap px-3 py-2 text-sm font-semibold text-ink-700';

/** A section of the report: its anchor, title, line under it, download and content. */
function Section({ id, actions, children }: { id: ComparisonReportSection; actions?: ReactNode; children: ReactNode }) {
  const section = COMPARISON_REPORT_SECTIONS.find(s => s.id === id)!;
  return <section id={id} aria-labelledby={id + '-title'} className="scroll-mt-24">
    <Card padded={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-6">
        <div className="min-w-0">
          <h2 id={id + '-title'} className={blockHeading}>{section.title}</h2>
          <p className="mt-1 text-sm text-ink-500">{section.text}</p>
        </div>
        {actions}
      </div>
      {children}
    </Card>
  </section>;
}

/** A scenario's name with its colour and shape, as in the comparison's charts. */
function ScenarioName({ name, slot }: { name: string; slot: number }) {
  return <span className="inline-flex items-center gap-2"><SeriesMarker slot={slot} />{name}</span>;
}

function TableRegion({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  return <div className="mt-4 overflow-x-auto" role="region" aria-labelledby={labelledBy} tabIndex={0}>{children}</div>;
}

// ---------------------------------------------------------------- every indicator

export function AllIndicators({ result, names, slots }: SectionProps) {
  const currencyOf = (id: string) => result.scenarios.find(s => s.evaluationId === id)?.currency;
  const columns = result.scenarios.length + 1;
  return <Section id="todos-los-indicadores" actions={<Button variant="secondary"
    onClick={() => downloadCsv('comparacion-todos-los-indicadores', indicatorsCsv(result))}>Descargar CSV</Button>}>
    <TableRegion labelledBy="todos-los-indicadores-title">
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead><tr className="border-y border-ink-200 bg-ink-50">
          <th scope="col" className={`${HEAD} sticky left-0 z-10 bg-ink-50 pl-6`}>Indicador</th>
          {result.scenarios.map((s, i) => <th key={s.evaluationId} scope="col" className={`${SCENARIO_HEAD} text-left last:pr-6`}>
            <ScenarioName name={names[s.evaluationId]} slot={slots[i] ?? i} />
          </th>)}
        </tr></thead>
        {indicatorGroups(result).map(group => <tbody key={group.category}>
          <tr className="border-b border-ink-100 bg-ink-50">
            <th scope="colgroup" colSpan={columns} className="px-6 py-2 text-left text-xs font-semibold uppercase tracking-wide text-ink-600">{group.label}</th>
          </tr>
          {group.rows.map(row => <tr key={row.metric} className="border-b border-ink-100 align-top">
            <th scope="row" className={`${CELL} sticky left-0 z-10 bg-surface pl-6 font-medium text-ink-800`}>{row.label}</th>
            {row.values.map(cell => {
              const view = indicatorCell(row, cell, currencyOf(cell.evaluationId));
              const note = roundsNote(cell);
              return <td key={cell.evaluationId} className={`${CELL} last:pr-6`}>
                <span className={`block whitespace-nowrap tabular-nums ${view.best ? 'font-semibold text-ink-800' : ''}`}
                  title={statusDetail(cell.value.status) ?? undefined}>{view.value}</span>
                {view.position && <span className="block whitespace-nowrap text-xs text-ink-500">
                  {view.position}{view.gap && <> · <span className={view.best ? 'font-semibold text-brand-800' : ''}>{view.gap}</span></>}
                </span>}
                {note && <span className="block text-xs text-ink-500">{note}</span>}
              </td>;
            })}
          </tr>)}
        </tbody>)}
      </table>
    </TableRegion>
    <p className="px-6 py-4 text-xs text-ink-500">
      Debajo de cada valor, su posición entre los escenarios y la distancia al mejor (las tasas, en puntos porcentuales). Impuestos y
      horas de operación son neutrales: se ordenan, pero ninguno es mejor por tener más o menos.
    </p>
  </Section>;
}

// ---------------------------------------------------------------- flows per node

export function NodeFlows({ result, slots }: SectionProps) {
  const [relevantOnly, setRelevantOnly] = useState(false);
  const groups = nodeFlowGroups(result, relevantOnly);
  const slotOf = (id: string) => { const i = result.scenarios.findIndex(s => s.evaluationId === id); return slots[i] ?? i; };
  return <Section id="flujos-por-nodo" actions={<Button variant="secondary" disabled={!result.nodes.length}
    onClick={() => downloadCsv('comparacion-flujos-por-nodo', nodeFlowsCsv(result))}>Descargar CSV</Button>}>
    {result.nodes.length > 0 && <label className="mt-4 flex items-center gap-2 px-6 text-sm text-ink-700">
      <input type="checkbox" className="h-4 w-4 accent-brand-800" checked={relevantOnly} onChange={e => setRelevantOnly(e.target.checked)} />
      Solo nodos con diferencias relevantes
    </label>}
    {!groups.length ? <p className="px-6 py-6 text-sm text-ink-600">
      {result.nodes.length ? 'Ningún nodo tiene diferencias relevantes.' : 'Las simulaciones no guardan flujos por nodo.'}
    </p> : <TableRegion labelledBy="flujos-por-nodo-title">
      <table className="w-full min-w-[960px] border-collapse text-right text-sm">
        <thead><tr className="border-y border-ink-200 bg-ink-50">
          <th scope="col" className={`${HEAD} sticky left-0 z-10 bg-ink-50 pl-6 text-left`}>Nodo / escenario</th>
          {NODE_FLOW_COLUMNS.map(c => <th key={c.key} scope="col" className={`${HEAD} text-right last:pr-6`}>{c.label}</th>)}
        </tr></thead>
        {groups.map(group => <tbody key={group.nodeKey}>
          <tr className="border-b border-ink-100 bg-ink-50">
            <th scope="colgroup" colSpan={NODE_FLOW_COLUMNS.length + 1} className="px-6 py-2 text-left text-sm font-semibold text-ink-800">
              {group.name}{group.type && <span className="ml-2 text-xs font-normal text-ink-500">{group.type}</span>}
            </th>
          </tr>
          {group.lines.map(line => <tr key={line.evaluationId} className="border-b border-ink-100">
            <th scope="row" className={`${CELL} sticky left-0 z-10 bg-surface pl-6 text-left font-normal`}>
              <ScenarioName name={line.name} slot={slotOf(line.evaluationId)} />
            </th>
            {line.present ? line.cells.map((text, i) => <td key={NODE_FLOW_COLUMNS[i].key} className={`${CELL} whitespace-nowrap tabular-nums last:pr-6`}>{text}</td>)
              : <td colSpan={NODE_FLOW_COLUMNS.length} className={`${CELL} pr-6 text-left text-ink-500`}>No está en la cadena de este escenario</td>}
          </tr>)}
        </tbody>)}
      </table>
    </TableRegion>}
    <p className="px-6 py-4 text-xs text-ink-500">
      Volúmenes y pérdidas en unidades del simulador (u.), totales del horizonte; en una simulación con rondas, la media de las rondas.
      Paradas son los eventos de mantenimiento o falla. El uso de capacidad es la entrada sobre lo que el nodo podía tomar.
    </p>
  </Section>;
}

// ---------------------------------------------------------------- rounds and seeds

export function RoundsAndSeeds({ projectId, result, names, slots }: SectionProps & { projectId: string }) {
  return <Section id="rondas-y-semillas">
    <div className="mt-4 divide-y divide-ink-100 border-t border-ink-100">
      {result.scenarios.map((scenario, i) => <ScenarioRounds key={scenario.evaluationId} projectId={projectId} result={result}
        scenario={scenario} name={names[scenario.evaluationId]} slot={slots[i] ?? i} />)}
    </div>
  </Section>;
}

type RoundsState = { status: 'idle' } | { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; rounds: EconomicRoundSummary[] };

function ScenarioRounds({ projectId, result, scenario, name, slot }: {
  projectId: string; result: ComparisonResult; scenario: ComparedScenario; name: string; slot: number;
}) {
  const [state, setState] = useState<RoundsState>({ status: 'idle' });
  const probabilistic = scenario.mode === 'PROBABILISTIC';
  const percentiles = percentileRows(result, scenario);
  const titleId = `rondas-${scenario.evaluationId}`;
  // The rounds are read from the scenario's simulation, which needs the scenario to still exist.
  const canReadRounds = probabilistic && !!scenario.scenarioId && !scenario.deleted;

  function load() {
    if (!scenario.scenarioId) return;
    setState({ status: 'loading' });
    scenariosApi.rounds(projectId, scenario.scenarioId, scenario.evaluationId)
      .then(rounds => setState({ status: 'ready', rounds }))
      .catch(error => setState({ status: 'error', message: getErrorMessage(error, 'No se pudieron leer las rondas.') }));
  }

  return <div className="space-y-3 py-5">
    <div className="px-6">
      <h3 id={titleId} className={subHeading}><ScenarioName name={name} slot={slot} /></h3>
      <p className="mt-1 text-sm text-ink-600">
        {probabilistic ? `Probabilística, ${roundsLabel(scenario.rounds)}` : 'Determinista: un único resultado, sin rondas'}
        {' '}· Semilla principal: <span className="break-all tabular-nums">{scenario.seed ?? 'No guardada'}</span>
      </p>
    </div>
    {percentiles.length > 0 && <TableRegion labelledBy={titleId}>
      <table className="w-full min-w-[720px] border-collapse text-right text-sm">
        <caption className="sr-only">Percentiles por indicador de {name}</caption>
        <thead><tr className="border-y border-ink-200 bg-ink-50">
          {['Indicador', 'Media', 'Mínimo', 'P10', 'P50', 'P90', 'Máximo', 'Rondas con dato'].map((h, i) =>
            <th key={h} scope="col" className={`${HEAD} ${i === 0 ? 'sticky left-0 z-10 bg-ink-50 pl-6 text-left' : 'text-right'} last:pr-6`}>{h}</th>)}
        </tr></thead>
        <tbody>{percentiles.map(row => <tr key={row.label} className="border-b border-ink-100">
          <th scope="row" className={`${CELL} sticky left-0 z-10 bg-surface pl-6 text-left font-medium text-ink-800`}>{row.label}</th>
          {[row.mean, row.min, row.p10, row.p50, row.p90, row.max, row.rounds].map((text, i) =>
            <td key={i} className={`${CELL} whitespace-nowrap tabular-nums last:pr-6`}>{text}</td>)}
        </tr>)}</tbody>
      </table>
    </TableRegion>}
    {probabilistic && <div className="space-y-3 px-6">
      {!canReadRounds ? <p className="text-sm text-ink-500">El resultado de cada ronda no está disponible: se eliminó el escenario o su versión.</p>
        : state.status === 'idle' ? <Button variant="secondary" size="compact" onClick={load}>Ver el resultado de cada ronda</Button>
        : state.status === 'loading' ? <LoadingState what="las rondas" />
        : state.status === 'error' ? <Alert tone="error">{state.message}{' '}
          <Button variant="secondary" size="compact" onClick={load}>Reintentar</Button></Alert>
        : <RoundsTable name={name} currency={scenario.currency} rounds={state.rounds} />}
    </div>}
  </div>;
}

function RoundsTable({ name, currency, rounds }: { name: string; currency: string | null; rounds: EconomicRoundSummary[] }) {
  const lines = roundLines(rounds, currency);
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm font-medium text-ink-800">Resultado de cada ronda</p>
      <Button variant="secondary" size="compact" onClick={() => downloadCsv(fileSlug('rondas', name), roundsCsv(name, rounds))}>Descargar CSV</Button>
    </div>
    <div className="overflow-x-auto rounded-control border border-ink-100" role="region" aria-label={`Rondas de ${name}`} tabIndex={0}>
      <table className="w-full min-w-[720px] border-collapse text-right text-sm">
        <thead><tr className="border-b border-ink-200 bg-ink-50">
          {['Ronda', 'Semilla', 'VAN', 'TIR anual', 'Payback simple', 'Payback descontado'].map((h, i) =>
            <th key={h} scope="col" className={`${HEAD} ${i < 2 ? 'text-left' : 'text-right'}`}>{h}</th>)}
        </tr></thead>
        <tbody>{lines.map(line => <tr key={line.round} className="border-b border-ink-100 last:border-b-0">
          <th scope="row" className={`${CELL} text-left font-medium text-ink-800`}>{line.round}</th>
          <td className={`${CELL} break-all text-left tabular-nums`}>{line.seed}</td>
          <td className={`${CELL} whitespace-nowrap tabular-nums`}>{line.npv}</td>
          <td className={`${CELL} tabular-nums`}>{line.irr}</td>
          <td className={`${CELL} tabular-nums`}>{line.simplePayback}</td>
          <td className={`${CELL} tabular-nums`}>{line.discountedPayback}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs text-ink-500">La semilla de cada ronda reproduce exactamente ese resultado.</p>
  </div>;
}

// ---------------------------------------------------------------- year by year

export function YearByYear({ result, names, slots }: SectionProps) {
  const [field, setField] = useState<SeriesField>('cashFlow');
  const series = SERIES_FIELDS.find(f => f.field === field)!;
  const table = annualTable(result, field);
  return <Section id="anio-por-anio" actions={<Button variant="secondary" disabled={!table.years.length && !result.annual.length}
    onClick={() => downloadCsv('comparacion-anio-por-anio', annualCsv(result))}>Descargar CSV</Button>}>
    <div className="mt-4 px-6">
      <div role="group" aria-label="Serie" className={`${segmentGroupClasses()} max-w-full flex-wrap`}>
        {SERIES_FIELDS.map(f => <button key={f.field} type="button" aria-pressed={field === f.field}
          className={segmentClasses(field === f.field)} onClick={() => setField(f.field)}>{f.label}</button>)}
      </div>
      <p className="mt-2 text-sm text-ink-500">{series.description}</p>
    </div>
    {!table.years.length ? <p className="px-6 py-6 text-sm text-ink-600">Las simulaciones no guardan datos año por año.</p>
      : <TableRegion labelledBy="anio-por-anio-title">
        <table className="w-full min-w-[480px] border-collapse text-right text-sm">
          <caption className="sr-only">{series.label} por año</caption>
          <thead><tr className="border-y border-ink-200 bg-ink-50">
            <th scope="col" className={`${HEAD} sticky left-0 z-10 bg-ink-50 pl-6 text-left`}>Año</th>
            {result.scenarios.map((s, i) => <th key={s.evaluationId} scope="col" className={`${SCENARIO_HEAD} text-right last:pr-6`}>
              <span className="inline-flex justify-end"><ScenarioName name={names[s.evaluationId]} slot={slots[i] ?? i} /></span>
            </th>)}
          </tr></thead>
          <tbody>{table.rows.map(row => <tr key={row.year} className="border-b border-ink-100">
            <th scope="row" className={`${CELL} sticky left-0 z-10 bg-surface pl-6 text-left font-medium text-ink-800`}>{row.year}</th>
            {row.values.map((value, i) => <td key={result.scenarios[i].evaluationId} className={`${CELL} whitespace-nowrap tabular-nums last:pr-6`}>
              {formatMetric(series.unit, value, result.scenarios[i].currency)}
            </td>)}
          </tr>)}</tbody>
        </table>
      </TableRegion>}
    <p className="px-6 py-4 text-xs text-ink-500">En una simulación con rondas, cada año es la media de las rondas. Los volúmenes, en unidades del simulador (u.).</p>
  </Section>;
}
