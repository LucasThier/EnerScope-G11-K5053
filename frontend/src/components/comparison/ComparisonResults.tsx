import { useState } from 'react';
import type { ComparisonResult, MetricCell, MetricRow, NodeCell } from '../../types/comparison';
import {
  KEY_METRICS,
  SECONDARY_METRICS,
  STANDING_LABELS,
  TONE_CLASSES,
  DELETED_NOTE,
  STALE_EVALUATION_NOTICE,
  cellText,
  deletedCount,
  formatMetric,
  gapText,
  rankLabel,
  groupMetrics,
  nodeTypeLabel,
  roundsNote,
  scenarioNames,
  chainNodeCounts,
  seriesColor,
  resultSlots,
  type ScenarioSlots,
  standingTone,
  staleEvaluationIds,
  usedSimulationText,
} from '../../utils/comparison';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { Alert } from '../ui/Alert';
import { Card } from '../ui/Card';
import { ComparisonChart } from './ComparisonChart';
import { ExecutiveSummary } from './ExecutiveSummary';
import { KeyFindings } from './KeyFindings';
import { MetricBars } from './MetricBars';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { disclosureClasses } from '../ui/disclosureClasses';

/**
 * A comparison result, densest at the bottom: the conclusion, the four headline
 * indicators, what matters most in words, the yearly evolution, the second layer of
 * indicators, and finally every number in tables. Scenarios are compared with each
 * other; none is a reference.
 */
export function ComparisonResults({ result, slots: carried }: { result: ComparisonResult; slots?: ScenarioSlots | null }) {
  const names = scenarioNames(result);
  // The colour of each scenario: the slot it had on the selection screen, or one derived from the order of the comparison.
  const slots = resultSlots(result.scenarios, carried);
  const gone = deletedCount(result);
  return <div className="space-y-6">
    {gone > 0 && <Alert tone="info">
      <p className="font-semibold">{gone === 1 ? '1 escenario eliminado' : `${gone} escenarios eliminados`}</p>
      <p className="mt-1">Se {DELETED_NOTE} Los marcados «(eliminado)» ya no existen, pero la comparación conserva su simulación.</p>
    </Alert>}
    {result.warnings.length > 0 && <Alert tone="warning">
      <p className="font-semibold">Para leer con cuidado</p>
      <ul className="mt-1 list-disc pl-5">
        {result.warnings.map(w => <li key={w.code + w.evaluationIds.join()}>{w.message} <span className="text-warn-700">({w.evaluationIds.map(id => names[id]).join(', ')})</span></li>)}
      </ul>
    </Alert>}

    <UsedSimulations result={result} names={names} slots={slots} />

    <ExecutiveSummary result={result} names={names} slots={slots} />

    <section aria-labelledby="key-indicators" className="space-y-4">
      <h2 id="key-indicators" className={blockHeading}>Indicadores clave</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {KEY_METRICS.map(metric => <MetricBars key={metric} result={result} metric={metric} names={names} slots={slots} />)}
      </div>
    </section>

    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] xl:items-start">
      <KeyFindings findings={result.findings} />
      <ComparisonChart result={result} names={names} slots={slots} />
    </div>

    <section aria-labelledby="more-indicators" className="space-y-4">
      <h2 id="more-indicators" className={blockHeading}>Más indicadores</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SECONDARY_METRICS.map(metric => <MetricBars key={metric} result={result} metric={metric} names={names} slots={slots} size="sm" />)}
      </div>
    </section>

    <ComparisonDetails result={result} names={names} slots={slots} />
  </div>;
}

/** Which saved simulation each scenario was compared through. */
function UsedSimulations({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const stale = staleEvaluationIds(result);
  return <section aria-labelledby="used-simulations" className="space-y-3">
    <h2 id="used-simulations" className={blockHeading}>Simulaciones usadas</h2>
    <Card padded={false}>
      <ul className="divide-y divide-ink-100">
        {result.scenarios.map((s, index) => <li key={s.evaluationId} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2 text-sm">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${seriesColor(slots[index] ?? index).bg}`} />
            <span className="truncate font-medium text-ink-800">{names[s.evaluationId]}</span>
          </span>
          {stale.has(s.evaluationId) && <ScenarioStatusChip label="Anterior a un cambio" tone="warn" hint={STALE_EVALUATION_NOTICE} />}
          <span className="tabular-nums text-ink-600">{usedSimulationText(s)}</span>
        </li>)}
      </ul>
    </Card>
  </section>;
}

function StandingChip({ row, cell, currency }: { row: MetricRow; cell: MetricCell; currency?: string | null }) {
  if (cell.standing === 'UNRANKED' || cell.standing === 'NOT_COMPARABLE') return null;
  const text = gapText(row, cell, currency) ?? STANDING_LABELS[cell.standing];
  return <span className={`relative inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES[standingTone(cell.standing)]}`}>
    {rankLabel(cell.rank) && cell.standing !== 'TIED' && <span className="tabular-nums">{rankLabel(cell.rank)} ·</span>}{text}
  </span>;
}

/** Every indicator and every node, for whoever needs the exact figures. Collapsed by default. */
function ComparisonDetails({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const [relevantNodesOnly, setRelevantNodesOnly] = useState(false);
  const currencyOf = (evaluationId: string) => result.scenarios.find(s => s.evaluationId === evaluationId)?.currency;
  const groups = groupMetrics(result.metrics);
  const nodes = relevantNodesOnly ? result.nodes.filter(n => n.relevant) : result.nodes;
  const chainCounts = chainNodeCounts(result);
  const nodeHeader = <tr className="border-y border-ink-200 bg-ink-50">
    <th scope="col" className="p-3 font-semibold text-ink-700">&nbsp;</th>
    {result.scenarios.map((s, index) => <th key={s.evaluationId} scope="col" className="p-3 font-semibold text-ink-700">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${seriesColor(slots[index] ?? index).bg}`} />{names[s.evaluationId]}
      </span>
      <span className="block text-xs font-normal text-ink-500">Versión: {s.versionName} · {chainCounts[s.evaluationId]} {chainCounts[s.evaluationId] === 1 ? 'nodo' : 'nodos'}</span>
    </th>)}
  </tr>;
  const header = <tr className="border-y border-ink-200 bg-ink-50">
    <th scope="col" className="p-3 font-semibold text-ink-700">&nbsp;</th>
    {result.scenarios.map((s, index) => <th key={s.evaluationId} scope="col" className="p-3 font-semibold text-ink-700">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${seriesColor(slots[index] ?? index).bg}`} />{names[s.evaluationId]}
      </span>
    </th>)}
  </tr>;

  return <details className="rounded-card border border-ink-100 bg-surface py-3 shadow-raise">
    <summary className={`px-6 ${disclosureClasses}`}>
      Detalle completo
      <span className="block pb-1 font-normal text-ink-500">Todos los indicadores con la posición de cada escenario y los flujos de cada nodo.</span>
    </summary>
    <div className="mt-3 space-y-6 border-t border-ink-100 pb-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>{header}</thead>
          {groups.map(group => <tbody key={group.category}>
            <tr><th colSpan={result.scenarios.length + 1} scope="colgroup"
              className="px-3 pt-5 pb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">{group.label}</th></tr>
            {group.rows.map(row => <tr key={row.metric} className="border-b border-ink-100 align-top">
              <th scope="row" className="p-3 font-medium text-ink-800">{row.label}</th>
              {row.values.map(cell => {
                const best = row.bestEvaluationIds.includes(cell.evaluationId);
                const note = roundsNote(cell);
                return <td key={cell.evaluationId} className="p-3">
                  <div className="flex flex-col items-start gap-1">
                    <span className={`tabular-nums ${cell.value.value == null ? 'text-ink-500' : 'text-ink-800'} ${best ? 'font-semibold' : ''}`}>
                      {cellText(row, cell, currencyOf(cell.evaluationId))}
                    </span>
                    <StandingChip row={row} cell={cell} currency={currencyOf(cell.evaluationId)} />
                    {note && <span className="text-xs text-ink-500">{note}</span>}
                  </div>
                </td>;
              })}
            </tr>)}
          </tbody>)}
        </table>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6">
          <h3 className={subHeading}>Flujos por nodo</h3>
          <label className="flex items-center gap-2 text-sm text-ink-700">
            <input type="checkbox" className="h-4 w-4 accent-brand-800" checked={relevantNodesOnly}
              onChange={event => setRelevantNodesOnly(event.target.checked)} />
            Solo nodos con diferencias relevantes
          </label>
        </div>
        {!nodes.length ? <p className="px-6 text-sm text-ink-600">
          {result.nodes.length ? 'Ningún nodo tiene diferencias relevantes.' : 'Las simulaciones no guardan flujos por nodo.'}
        </p> : <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>{nodeHeader}</thead>
            <tbody>{nodes.map(node => <tr key={node.nodeKey} className="border-b border-ink-100 align-top">
              <th scope="row" className="p-3 font-medium text-ink-800">{node.name}
                {node.nodeType && <span className="block text-xs font-normal text-ink-500">{nodeTypeLabel(node.nodeType)}</span>}</th>
              {node.values.map(cell => <NodeValue key={cell.evaluationId} cell={cell} />)}
            </tr>)}</tbody>
          </table>
        </div>}
      </div>
    </div>
  </details>;
}

function NodeValue({ cell }: { cell: NodeCell }) {
  if (!cell.present) return <td className="p-3 text-ink-500">No está en este escenario</td>;
  return <td className="p-3">
    <div className="flex flex-col items-start gap-1">
      <span className="tabular-nums text-ink-800">{formatMetric('SIMULATOR_UNIT', cell.flows?.output)}</span>
      {cell.flows && <span className="text-xs text-ink-500">Pérdidas {formatMetric('SIMULATOR_UNIT', cell.flows.losses)} · {formatMetric('HOURS', cell.flows.operatingHours)}</span>}
    </div>
  </td>;
}
