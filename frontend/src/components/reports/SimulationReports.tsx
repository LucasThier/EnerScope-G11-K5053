import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { comparisonsApi } from '../../api/comparisons';
import { scenariosApi } from '../../api/scenarios';
import { getErrorMessage, getErrorStatus } from '../../api/errors';
import { useActiveProject } from '../../hooks/useActiveProject';
import { useGuardedProjectAccess } from '../../hooks/useGuardedProjectAccess';
import type { ComparableScenario } from '../../types/comparison';
import type { EconomicRound, Evaluation } from '../../types/economics';
import { isProjectAccessLoss } from '../../utils/activeProject';
import { simulationOptions } from '../../utils/comparison';
import { percent } from '../../utils/economicFormat';
import { roundEvaluation } from '../../utils/probabilisticResults';
import {
  isProbabilistic, MEAN_VIEW, meanRawMetrics, parseView, REPORT_QUERY, reportableScenarios, resolveScenario, roundCount,
  viewOptions, withRawMetrics, type ReportTab, type ReportView,
} from '../../utils/reports';
import { roundsLabel } from '../../utils/rounds';
import { scenarioResultsPath } from '../../utils/scenarioRoutes';
import { versionEconomics } from '../../utils/versionAccessRules';
import { AccessFailureAlert } from '../versionRoles/AccessFailureAlert';
import { ActionLink } from '../ui/ActionLink';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { LoadingState } from '../ui/LoadingState';
import { loadingText } from '../ui/loadingText';
import { SelectField } from '../ui/SelectField';
import { CashFlowReport } from './CashFlowReport';
import { OperationsReport } from './OperationsReport';

/** What a simulation report reads: the simulation, how it is viewed, and the round when one is chosen. */
export interface SimulationSource {
  scenario: ComparableScenario;
  evaluation: Evaluation;
  view: ReportView;
  /** The round of `view`, once loaded; null for the mean and for a deterministic simulation. */
  round: EconomicRound | null;
  /** The simulation with the node metrics of the view (the means of the rounds, a round's own, or its single result). */
  operational: Evaluation;
  /** «Simulación del 29/11, 10 rondas», as the picker writes it. */
  simulationLabel: string;
  viewLabel: string;
}

type Catalog = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; scenarios: ComparableScenario[] };
type History = { scenarioId: string; status: 'loading' } | { scenarioId: string; status: 'error'; message: string } | { scenarioId: string; status: 'ready'; evaluations: Evaluation[] };
type RoundState = { key: string; status: 'loading' } | { key: string; status: 'error'; message: string } | { key: string; status: 'ready'; round: EconomicRound };

/**
 * «Flujo de fondos» and «Valores operativos»: choose a scenario, one of its simulations and, for a simulation with
 * rounds, the mean or one round. The choice lives in the address (`escenario`, `simulacion`, `vista`), so switching tab
 * keeps it and a report can be linked. Only the scenarios with a simulation, of versions whose results the caller sees.
 */
export function SimulationReports({ projectId, tab }: { projectId: string; tab: Extract<ReportTab, 'cash-flow' | 'operations'> }) {
  const { reload: reloadProjects } = useActiveProject();
  const { access, loading: accessLoading, failure: accessFailure, retry: retryAccess } = useGuardedProjectAccess(projectId);
  const [search, setSearch] = useSearchParams();
  const [catalog, setCatalog] = useState<Catalog>({ status: 'loading' });
  const [history, setHistory] = useState<History | null>(null);
  const [roundState, setRoundState] = useState<RoundState | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    comparisonsApi.scenarios(projectId)
      .then(scenarios => { if (!cancelled) setCatalog({ status: 'ready', scenarios }); })
      .catch(error => {
        if (cancelled) return;
        if (isProjectAccessLoss(getErrorStatus(error))) void reloadProjects();
        setCatalog({ status: 'error', message: getErrorMessage(error, 'No se pudieron cargar los escenarios.') });
      });
    return () => { cancelled = true; };
  }, [projectId, retry, reloadProjects]);

  const groups = useMemo(() => catalog.status === 'ready'
    ? reportableScenarios(catalog.scenarios, versionId => versionEconomics(access, versionId).canViewResults) : [], [catalog, access]);
  const scenario = resolveScenario(groups, search.get(REPORT_QUERY.scenario));
  const scenarioId = scenario?.scenarioId ?? null;

  useEffect(() => {
    if (!scenarioId) return;
    let cancelled = false;
    setHistory({ scenarioId, status: 'loading' });
    scenariosApi.evaluations(projectId, scenarioId)
      .then(evaluations => { if (!cancelled) setHistory({ scenarioId, status: 'ready', evaluations }); })
      .catch(error => { if (!cancelled) setHistory({ scenarioId, status: 'error', message: getErrorMessage(error, 'No se pudieron cargar las simulaciones del escenario.') }); });
    return () => { cancelled = true; };
  }, [projectId, scenarioId, retry]);

  const evaluations = history?.scenarioId === scenarioId && history.status === 'ready' ? history.evaluations : null;
  const evaluation = evaluations ? evaluations.find(e => e.id === search.get(REPORT_QUERY.simulation)) ?? evaluations[0] ?? null : null;
  const probabilistic = evaluation ? isProbabilistic(evaluation) : false;
  const rounds = evaluation ? roundCount(evaluation) : 1;
  const view: ReportView = probabilistic ? parseView(search.get(REPORT_QUERY.view), rounds) : MEAN_VIEW;
  const roundKey = evaluation && scenarioId && view !== MEAN_VIEW ? `${evaluation.id}|${view}` : null;

  useEffect(() => {
    if (!roundKey || !scenarioId) return;
    const [evaluationId, round] = roundKey.split('|');
    let cancelled = false;
    setRoundState({ key: roundKey, status: 'loading' });
    scenariosApi.round(projectId, scenarioId, evaluationId, Number(round))
      .then(value => { if (!cancelled) setRoundState({ key: roundKey, status: 'ready', round: value }); })
      .catch(error => { if (!cancelled) setRoundState({ key: roundKey, status: 'error', message: getErrorMessage(error, 'No se pudo leer la ronda.') }); });
    return () => { cancelled = true; };
  }, [projectId, scenarioId, roundKey]);

  /** Changes the choice in the address; choosing a scenario or a simulation starts again from its mean. */
  function choose(changes: Partial<Record<'scenario' | 'simulation' | 'view', string | null>>) {
    setSearch(current => {
      const next = new URLSearchParams(current);
      (Object.entries(changes) as [keyof typeof REPORT_QUERY, string | null][]).forEach(([key, value]) => {
        if (value) next.set(REPORT_QUERY[key], value); else next.delete(REPORT_QUERY[key]);
      });
      return next;
    }, { replace: true });
  }

  if (catalog.status === 'error') return <Alert tone="error">{catalog.message}{' '}
    <Button variant="secondary" size="compact" onClick={() => { setCatalog({ status: 'loading' }); setRetry(n => n + 1); }}>Reintentar</Button>
  </Alert>;
  if (catalog.status === 'loading' || accessLoading) return <LoadingState what="escenarios" />;

  const options = evaluations ? simulationOptions(evaluations) : [];
  const simulationLabel = options.find(o => o.id === evaluation?.id)?.label ?? '';
  const viewLabel = view === MEAN_VIEW ? (probabilistic ? `Media de ${roundsLabel(rounds)}` : 'Resultado único (determinista)') : `Ronda ${view}`;
  const round = roundState?.key === roundKey && roundState?.status === 'ready' ? roundState.round : null;
  const configuration = evaluation?.snapshot.configuration;

  return <div className="space-y-6">
    <AccessFailureAlert message={accessFailure} onRetry={() => void retryAccess()} />
    {!scenario ? <Card><EmptyState>
      Todavía no hay simulaciones que puedas consultar en este proyecto. Simulá un escenario desde Simulaciones y su detalle aparece acá.
    </EmptyState></Card> : <>
      <Card>
        <h2 className="sr-only">Simulación del reporte</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <SelectField label="Escenario" value={scenario.scenarioId} onChange={e => choose({ scenario: e.target.value, simulation: null, view: null })}>
            {groups.map(group => <optgroup key={group.versionId} label={`Versión: ${group.versionName}`}>
              {group.scenarios.map(s => <option key={s.scenarioId} value={s.scenarioId}>{s.scenarioName}</option>)}
            </optgroup>)}
          </SelectField>
          <SelectField label="Simulación" value={evaluation?.id ?? ''} disabled={!evaluations?.length}
            onChange={e => choose({ simulation: e.target.value, view: null })}>
            {!evaluations && <option value="">{loadingText('simulaciones')}</option>}
            {options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </SelectField>
          {probabilistic && <SelectField label="Vista" value={String(view)} onChange={e => choose({ view: e.target.value === MEAN_VIEW ? null : e.target.value })}>
            {viewOptions(rounds).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </SelectField>}
        </div>
        {evaluation && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-ink-100 pt-4">
          <p className="text-sm text-ink-600">
            Versión: {scenario.versionName} · {configuration?.currency ?? 'Moneda no disponible'} · WACC {percent(configuration?.wacc)}
            {' '}· Horizonte {configuration?.years ?? '—'} años{configuration?.startYear != null && ` desde ${configuration.startYear}`}
            {evaluation.snapshot.simulation?.seed && <> · Semilla <span className="break-all tabular-nums">{view !== MEAN_VIEW && round ? round.seed : evaluation.snapshot.simulation.seed}</span></>}
          </p>
          <ActionLink to={scenarioResultsPath(projectId, scenario.versionId, scenario.scenarioId, evaluation.id)}>Ver en Simulaciones</ActionLink>
        </div>}
      </Card>
      {history?.status === 'error' && history.scenarioId === scenarioId && <Alert tone="error">{history.message}</Alert>}
      {evaluation?.upToDate === false && <Alert tone="warning">Esta simulación es anterior a un cambio del escenario: sus resultados no reflejan la configuración actual.</Alert>}
      {!evaluations ? history?.status !== 'error' && <LoadingState what="simulaciones" />
        : !evaluation ? <Card><EmptyState>Este escenario todavía no tiene simulaciones guardadas.</EmptyState></Card>
        : view !== MEAN_VIEW && !round ? roundState?.key === roundKey && roundState?.status === 'error'
          ? <Alert tone="error">{roundState.message}</Alert> : <LoadingState what="la ronda" />
        : <SimulationReport tab={tab} source={{
          scenario, evaluation, view, round, simulationLabel, viewLabel,
          operational: round ? roundEvaluation(evaluation, round)
            : probabilistic ? withRawMetrics(evaluation, meanRawMetrics(evaluation.snapshot.summary)) : evaluation,
        }} />}
    </>}
  </div>;
}

function SimulationReport({ tab, source }: { tab: Extract<ReportTab, 'cash-flow' | 'operations'>; source: SimulationSource }) {
  return tab === 'cash-flow' ? <CashFlowReport source={source} /> : <OperationsReport source={source} />;
}
