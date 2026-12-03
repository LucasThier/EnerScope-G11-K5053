import { useState } from 'react';
import { operationalColumns, operationalDisplay, operationalNodes, operationalYear } from '../../utils/operationalResults';
import { downloadCsv } from '../../utils/resultsCsv';
import { fileSlug, formatShare, MEAN_VIEW, nodeTotals, nodeTotalsCsv, nodeYearsCsv, numberCell } from '../../utils/reports';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { blockHeading } from '../ui/headingClasses';
import { SelectField } from '../ui/SelectField';
import { tableHeaderCellCompact } from '../ui/tableClasses';
import type { SimulationSource } from './SimulationReports';

const CELL = 'px-3 py-2 text-sm text-ink-700';

/**
 * «Valores operativos»: what each node took in, put out, exported and lost, its operating hours and its stops (events of
 * maintenance or failure), first as totals of the horizon for every node and then year by year for one node. Volumes use
 * the simulation's own conversion factors; without one they stay in simulator units.
 */
export function OperationsReport({ source }: { source: SimulationSource }) {
  const { operational, scenario, view } = source;
  const nodes = operationalNodes(operational);
  const totals = nodeTotals(operational);
  const [selection, setSelection] = useState('');
  const nodeId = nodes.some(n => n.id === selection) ? selection : nodes[0]?.id ?? '';
  const meta = { scenario: scenario.scenarioName, version: scenario.versionName, simulation: source.simulationLabel, view: source.viewLabel,
    currency: operational.snapshot.configuration?.currency };
  const viewSlug = view === MEAN_VIEW ? 'media' : 'ronda-' + view;
  const meanNote = view === MEAN_VIEW && operational.snapshot.summary ? ' Cada valor es la media de las rondas.' : '';

  if (!nodes.length) return <Card><EmptyState>
    Esta simulación no guarda valores operativos por nodo. Sus resultados económicos siguen en «Flujo de fondos».
  </EmptyState></Card>;

  const { rows, units } = operationalDisplay(operational, nodeId);
  const nodeName = nodes.find(n => n.id === nodeId)?.name ?? nodeId;

  return <div className="space-y-6">
    <Card padded={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-6">
        <div>
          <h2 id="node-totals" className={blockHeading}>Totales del horizonte por nodo</h2>
          <p className="mt-1 text-sm text-ink-500">{source.viewLabel}.{meanNote} Cada nodo por separado: no se suman entre sí para no contar dos veces el gas que recorre la cadena.</p>
        </div>
        <Button variant="secondary" onClick={() => downloadCsv(fileSlug('valores-operativos', scenario.scenarioName, viewSlug), nodeTotalsCsv(totals, meta))}>
          Descargar CSV
        </Button>
      </div>
      <div className="mt-4 overflow-x-auto" role="region" aria-labelledby="node-totals" tabIndex={0}>
        <table className="w-full border-collapse text-right text-sm">
          <thead>
            <tr className="border-y border-ink-200 bg-ink-50">
              <th scope="col" className={`${tableHeaderCellCompact} sticky left-0 z-10 min-w-40 bg-ink-50 pl-6`}>Nodo</th>
              {operationalColumns.map(([field, label]) => <th key={field} scope="col" className={`${tableHeaderCellCompact} whitespace-nowrap text-right`}>{field === 'events' ? 'Paradas' : label}</th>)}
              <th scope="col" className={`${tableHeaderCellCompact} whitespace-nowrap pr-6 text-right`}>% de pérdida</th>
            </tr>
          </thead>
          <tbody>{totals.map(node => <tr key={node.nodeId} className="border-b border-ink-100">
            <th scope="row" className={`${CELL} sticky left-0 z-10 bg-surface pl-6 text-left font-medium text-ink-800`}>{node.name}</th>
            {operationalColumns.map(([field]) => <td key={field} className={`${CELL} whitespace-nowrap tabular-nums`}>
              {numberCell(node.totals[field])}{node.totals[field] != null && <span className="ml-1 text-xs text-ink-500">{node.units[field]}</span>}
            </td>)}
            <td className={`${CELL} whitespace-nowrap pr-6 tabular-nums`}>{formatShare(node.lossRate)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="px-6 py-4 text-xs text-ink-500">
        «No disponible»: falta el dato de algún año, así que no hay un total del horizonte que mostrar. Paradas son los eventos de
        mantenimiento o falla del nodo. El % de pérdida es pérdidas sobre entrada.
      </p>
    </Card>

    <Card padded={false}>
      <div className="flex flex-wrap items-end justify-between gap-3 px-6 pt-6">
        <div className="min-w-0">
          <h2 id="node-years" className={blockHeading}>Año por año de un nodo</h2>
          <p className="mt-1 text-sm text-ink-500">{source.viewLabel}. El período 1 es el primer año de operación.</p>
        </div>
        <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
          <div className="w-full sm:w-64">
            <SelectField label="Nodo" density="compact" value={nodeId} onChange={e => setSelection(e.target.value)}>
              {nodes.map(n => <option key={n.id} value={n.id}>{n.name}</option>)}
            </SelectField>
          </div>
          <Button variant="secondary" onClick={() => downloadCsv(fileSlug('valores-operativos', scenario.scenarioName, nodeName, viewSlug), nodeYearsCsv(operational, nodeId, meta))}>
            Descargar CSV
          </Button>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto" role="region" aria-labelledby="node-years" tabIndex={0}>
        <table className="w-full border-collapse text-right text-sm">
          <thead>
            <tr className="border-y border-ink-200 bg-ink-50">
              <th scope="col" className={`${tableHeaderCellCompact} sticky left-0 z-10 whitespace-nowrap bg-ink-50 pl-6`}>Año / período</th>
              {/* The unit rides on the label's own line, so every header is one line and they all share a baseline. */}
              {operationalColumns.map(([field, label]) => <th key={field} scope="col" className={`${tableHeaderCellCompact} whitespace-nowrap text-right last:pr-6`}>
                {field === 'events' ? 'Paradas' : label}
                {units[field] && <span className="ml-1 font-normal normal-case tracking-normal">({units[field]})</span>}
              </th>)}
            </tr>
          </thead>
          <tbody>{rows.map(r => <tr key={r.period} className="border-b border-ink-100">
            <th scope="row" className={`${CELL} sticky left-0 z-10 whitespace-nowrap bg-surface pl-6 text-left font-medium text-ink-800`}>{operationalYear(operational, r.period)} / {r.period}</th>
            {operationalColumns.map(([field]) => <td key={field} className={`${CELL} whitespace-nowrap tabular-nums last:pr-6`}>{numberCell(r[field])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
      <div className="h-6" />
    </Card>
  </div>;
}
