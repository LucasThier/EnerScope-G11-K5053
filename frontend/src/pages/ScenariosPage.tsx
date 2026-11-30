import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { comparisonsApi } from '../api/comparisons';
import { economicsApi } from '../api/economics';
import { getErrorMessage, getErrorStatus } from '../api/errors';
import { SimulationDialog } from '../components/economics/SimulationDialog';
import { SimulationVersionBlock } from '../components/scenarios/SimulationVersionBlock';
import { Alert } from '../components/ui/Alert';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { SearchField } from '../components/ui/SearchField';
import { AccessFailureAlert } from '../components/versionRoles/AccessFailureAlert';
import { useActiveProject } from '../hooks/useActiveProject';
import { useGuardedProjectAccess } from '../hooks/useGuardedProjectAccess';
import type { ComparableScenario } from '../types/comparison';
import type { Scenario } from '../types/economics';
import { isProjectAccessLoss } from '../utils/activeProject';
import { emptyIndexReason } from '../utils/configurationIndex';
import { filterVersions } from '../utils/simulationIndex';

/**
 * The entry to simulation: every version of the project with its scenarios, each simulated or opened from here.
 * (Configuration has its own index, `ConfigurationPage`; a version's own list, `VersionScenariosPage`, is its detail.)
 */
export function ScenariosPage() {
  const { projectId = '' } = useParams();
  return <VersionsWorkspace key={projectId} projectId={projectId} />;
}

interface Index { versions: Scenario[]; scenarios: ComparableScenario[] }

function VersionsWorkspace({ projectId }: { projectId: string }) {
  const { reload: reloadProjects } = useActiveProject();
  const { access, loading: accessLoading, failure: accessFailure, retry: retryAccess } = useGuardedProjectAccess(projectId);
  const [state, setState] = useState<{ index: Index | null; error: string }>({ index: null, error: '' });
  const [search, setSearch] = useState('');
  const [retry, setRetry] = useState(0);
  const [simulating, setSimulating] = useState<ComparableScenario | null>(null);

  // Read once per visit: this index does not poll (a running simulation is followed in the scenario's history).
  useEffect(() => {
    let cancelled = false;
    Promise.all([economicsApi.scenarios(projectId), comparisonsApi.scenarios(projectId)]).then(([versions, scenarios]) => {
      if (!cancelled) setState({ index: { versions, scenarios }, error: '' });
    }).catch(error => {
      if (cancelled) return;
      if (isProjectAccessLoss(getErrorStatus(error))) void reloadProjects();
      setState({ index: null, error: getErrorMessage(error, 'No se pudieron cargar los escenarios.') });
    });
    return () => { cancelled = true; };
  }, [projectId, retry, reloadProjects]);

  const { index, error } = state;
  const emptyReason = index ? emptyIndexReason(index.versions, access) : null;
  const filtered = index ? filterVersions(index.versions, search) : [];

  return <div className="space-y-6">
    <PageHeader
      spaced={false}
      title="Simulación de escenarios"
      description="Simulá un escenario o abrí sus resultados. Cada versión es la base física de la red de sus escenarios."
    />
    <AccessFailureAlert message={accessFailure} onRetry={() => void retryAccess()} />
    {error ? (
      <Alert tone="error">{error}{' '}
        <Button variant="secondary" size="compact" onClick={() => { setState({ index: null, error: '' }); setRetry(n => n + 1); }}>Reintentar</Button>
      </Alert>
    ) : !index || accessLoading ? <LoadingState>Cargando versiones…</LoadingState>
      : emptyReason ? <Card><EmptyState>{emptyReason}</EmptyState></Card>
      : <>
        <SearchField label="Buscar versión" placeholder="Buscar versión" value={search} onChange={e => setSearch(e.target.value)} />
        {!filtered.length && <Card><EmptyState>No hay versiones que coincidan con la búsqueda.</EmptyState></Card>}
        {filtered.map(version => <SimulationVersionBlock key={version.id} projectId={projectId} version={version} access={access}
          scenarios={index.scenarios} onSimulate={setSimulating} />)}
      </>}
    {simulating && <SimulationDialog projectId={projectId} versionId={simulating.versionId} scenarioId={simulating.scenarioId}
      name={simulating.scenarioName} onClose={() => setSimulating(null)} />}
  </div>;
}
