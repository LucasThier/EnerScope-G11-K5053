import { useId } from 'react';
import type { ComparableScenario } from '../../types/comparison';
import type { Scenario } from '../../types/economics';
import type { ProjectAccess } from '../../types/versionAccess';
import {
  SCENARIO_STATUS_HINTS, configurationStatusView, scenarioPermissions, scenarioStatusView, simulateBlockedReason,
  type ScenarioPermissions,
} from '../../utils/scenarioRules';
import { scenarioHistoryPath, scenarioResultsPath, versionSimulationsPath } from '../../utils/scenarioRoutes';
import { lastSimulationText, simulable, versionRows } from '../../utils/simulationIndex';
import { ActionLink } from '../ui/ActionLink';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { ScenarioStatusChip } from './ScenarioStatusChip';
import { ScenarioRow, VersionCard, VersionHeader } from './VersionScenariosBlock';

interface Props {
  projectId: string;
  version: Scenario;
  access: ProjectAccess | null;
  /** The whole project's list; the block takes its version's rows. */
  scenarios: ComparableScenario[];
  onSimulate: (scenario: ComparableScenario) => void;
}

/** One version of the Simulaciones index: the same card as in Escenarios, with simulating and results per row. */
export function SimulationVersionBlock({ projectId, version, access, scenarios, onSimulate }: Props) {
  const rows = versionRows(scenarios, version.id);
  const permissions = scenarioPermissions(access, version.id);
  return (
    <VersionCard version={version} access={access}>
      {titleId => <>
        <VersionHeader version={version} titleId={titleId} count={rows.length}
          aside={
            <ActionLink to={versionSimulationsPath(projectId, version.id)}>
              Ver detalle de la versión<span className="sr-only"> {version.name}</span>
            </ActionLink>
          } />
        <div className="flex min-h-11 flex-col justify-center border-t border-ink-100">
          {!rows.length ? <EmptyState className="py-3!">Esta versión no tiene escenarios visibles.</EmptyState> : (
            <ul aria-labelledby={titleId} className="divide-y divide-ink-100">
              {rows.map(scenario => <SimulationRow key={scenario.scenarioId} projectId={projectId} scenario={scenario}
                permissions={permissions} onSimulate={() => onSimulate(scenario)} />)}
            </ul>
          )}
        </div>
      </>}
    </VersionCard>
  );
}

/** The row opens the scenario's history; «Simular» and «Ver resultados» are its own actions. */
function SimulationRow({ projectId, scenario, permissions, onSimulate }: {
  projectId: string; scenario: ComparableScenario; permissions: ScenarioPermissions; onSimulate: () => void;
}) {
  const reasonId = useId();
  const { versionId, scenarioId, scenarioName } = scenario;
  const status = scenarioStatusView(scenario.status);
  const configuration = configurationStatusView(scenario);
  const blocked = simulateBlockedReason(permissions, simulable(scenario));
  return (
    <ScenarioRow name={scenarioName} to={scenarioHistoryPath(projectId, versionId, scenarioId)} asideBelow
      badges={<>
        {scenario.defaultScenario && <span className="rounded-full bg-ink-50 px-2 py-0.5 text-xs font-medium text-ink-600">Por defecto</span>}
        <ScenarioStatusChip label={status.label} tone={status.tone} hint={SCENARIO_STATUS_HINTS[scenario.status]} />
        {configuration?.label === 'Configuración incompleta' &&
          <ScenarioStatusChip label={configuration.label} tone={configuration.tone} hint={configuration.hint} />}
      </>}
      aside={
        <div className="relative z-10 flex shrink-0 flex-wrap items-center gap-x-3 py-1 pl-1 pr-6 max-md:max-w-full max-md:pl-6">
          <Button size="compact" disabled={blocked !== null} title={blocked ?? undefined} onClick={onSimulate}
            aria-label={`Simular ${scenarioName}`} aria-describedby={blocked ? reasonId : undefined}>Simular</Button>
          <ActionLink to={scenarioResultsPath(projectId, versionId, scenarioId)}>
            Ver resultados<span className="sr-only"> de {scenarioName}</span>
          </ActionLink>
        </div>
      }
      note={blocked && <p id={reasonId} className="text-xs text-ink-500">{blocked}</p>}>
      <span className="shrink-0 tabular-nums text-ink-500">
        <span className="sr-only">Última simulación: </span>{lastSimulationText(scenario)}
      </span>
    </ScenarioRow>
  );
}
