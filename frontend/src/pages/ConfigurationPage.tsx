import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { economicsApi } from '../api/economics';
import { getErrorMessage, getErrorStatus } from '../api/errors';
import { VersionScenariosBlock } from '../components/scenarios/VersionScenariosBlock';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { AccessFailureAlert } from '../components/versionRoles/AccessFailureAlert';
import { useActiveProject } from '../hooks/useActiveProject';
import { useGuardedProjectAccess } from '../hooks/useGuardedProjectAccess';
import type { Scenario } from '../types/economics';
import { isProjectAccessLoss } from '../utils/activeProject';
import { emptyIndexReason } from '../utils/configurationIndex';

/** The entry to scenario configuration: every version of the project with its scenarios, one click from the form. */
export function ConfigurationPage() {
  const { projectId = '' } = useParams();
  return <Workspace key={projectId} projectId={projectId} />;
}

function Workspace({ projectId }: { projectId: string }) {
  const { reload: reloadProjects } = useActiveProject();
  const { access, loading: accessLoading, failure: accessFailure, retry: retryAccess } = useGuardedProjectAccess(projectId);
  const [state, setState] = useState<{ versions: Scenario[] | null; error: string }>({ versions: null, error: '' });
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    economicsApi.scenarios(projectId).then(versions => {
      if (!cancelled) setState({ versions, error: '' });
    }).catch(error => {
      if (cancelled) return;
      if (isProjectAccessLoss(getErrorStatus(error))) void reloadProjects();
      setState({ versions: null, error: getErrorMessage(error, 'No se pudieron cargar las versiones.') });
    });
    return () => { cancelled = true; };
  }, [projectId, retry, reloadProjects]);

  const { versions, error } = state;
  const emptyReason = versions ? emptyIndexReason(versions, access) : null;

  return <div className="space-y-6">
    <PageHeader
      spaced={false}
      title="Configuración de escenarios"
      helpText="Cada versión tiene sus escenarios. Abrí uno para configurar su parte económica, o creá, duplicá, renombrá y eliminá escenarios desde acá."
    />
    <AccessFailureAlert message={accessFailure} onRetry={() => void retryAccess()} />
    {error ? (
      <Alert tone="error">{error}{' '}
        <Button variant="secondary" size="compact" onClick={() => { setState({ versions: null, error: '' }); setRetry(n => n + 1); }}>Reintentar</Button>
      </Alert>
    ) : !versions || accessLoading ? <LoadingState>Cargando versiones…</LoadingState>
      : emptyReason ? <Card><EmptyState>{emptyReason}</EmptyState></Card>
      : versions.map(version => <VersionScenariosBlock key={version.id} projectId={projectId} version={version} access={access} />)}
  </div>;
}
