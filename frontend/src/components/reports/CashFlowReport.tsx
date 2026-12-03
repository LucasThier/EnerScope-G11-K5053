import { downloadCsv } from '../../utils/resultsCsv';
import {
  cashFlowStatement, fileSlug, MEAN_VIEW, meanCashFlowStatement, resultIndicators, statementCsv, summaryIndicators,
  type IndicatorFact,
} from '../../utils/reports';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { blockHeading } from '../ui/headingClasses';
import type { SimulationSource } from './SimulationReports';
import { StatementTable } from './StatementTable';

/**
 * «Flujo de fondos»: the headline indicators of the simulation and its cash-flow statement, a column per year and a row
 * per line, with the totals of the horizon. A simulation with rounds keeps only the statistics of each year's cash flow
 * for the whole set; each round has the full statement.
 */
export function CashFlowReport({ source }: { source: SimulationSource }) {
  const { evaluation, round, view, scenario } = source;
  const currency = evaluation.snapshot.configuration?.currency ?? null;
  const summary = evaluation.snapshot.summary;
  const mean = view === MEAN_VIEW && !!summary;
  const result = round ? round.result : evaluation.snapshot.result;
  const statement = mean ? meanCashFlowStatement(summary, evaluation.snapshot.configuration?.startYear) : cashFlowStatement(result?.periods);
  const facts = mean ? summaryIndicators(summary, currency) : resultIndicators(result, currency);
  const meta = { scenario: scenario.scenarioName, version: scenario.versionName, simulation: source.simulationLabel, view: source.viewLabel, currency };

  return <div className="space-y-6">
    <section aria-labelledby="report-indicators">
      <h2 id="report-indicators" className={`${blockHeading} mb-3`}>Indicadores</h2>
      <Facts facts={facts} />
    </section>

    {mean && <Alert tone="info">
      Para el conjunto de {source.viewLabel.replace('Media de ', '')} se guardan las estadísticas del flujo de caja de cada año.
      Para ver todas las líneas del flujo de fondos (ingresos, egresos, impuestos, ajustes), elegí una ronda en «Vista».
    </Alert>}

    <Card padded={false}>
      <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-6">
        <div>
          <h2 id="cash-flow-statement" className={blockHeading}>Flujo de fondos · {currency ?? 'moneda no disponible'}</h2>
          <p className="mt-1 text-sm text-ink-500">{source.viewLabel}. El primer año es el de la inversión; los siguientes, los años operativos.</p>
        </div>
        <Button variant="secondary" disabled={!statement}
          onClick={() => statement && downloadCsv(fileSlug('flujo-de-fondos', scenario.scenarioName, view === MEAN_VIEW ? 'media' : 'ronda-' + view), statementCsv(statement, meta))}>
          Descargar CSV
        </Button>
      </div>
      {statement ? <StatementTable statement={statement} labelledBy="cash-flow-statement" /> : <EmptyState>Esta simulación no guarda flujos anuales.</EmptyState>}
      <p className="px-6 pb-6 pt-4 text-xs text-ink-500">
        Importes como los calcula el modelo económico, sin redondear. «Total» suma los años del horizonte; queda vacío cuando falta
        algún año o cuando la fila no se suma (acumulados y percentiles). El VAN descuenta el flujo de caja al WACC de la simulación.
      </p>
    </Card>
  </div>;
}

/** The headline figures as a row of small boxes (a description list). */
export function Facts({ facts }: { facts: IndicatorFact[] }) {
  return <dl className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3">
    {facts.map(fact => <div key={fact.label} className="rounded-card border border-ink-100 bg-surface p-4 shadow-raise">
      <dt className="text-sm text-ink-500">{fact.label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums text-ink-800">{fact.value}</dd>
      {fact.note && <dd className="mt-1 text-xs text-ink-500">{fact.note}</dd>}
    </div>)}
  </dl>;
}
