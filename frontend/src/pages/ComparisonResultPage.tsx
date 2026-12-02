import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { comparisonsApi } from '../api/comparisons';
import { getErrorMessage } from '../api/errors';
import { ComparisonResults } from '../components/comparison/ComparisonResults';
import { Alert } from '../components/ui/Alert';
import { ButtonLink } from '../components/ui/ButtonLink';
import { PageHeader } from '../components/ui/PageHeader';
import type { ComparisonResult, SavedComparison } from '../types/comparison';
import { PREVIEW_ID, reselectQuery, scenarioNames, type ScenarioSlots } from '../utils/comparison';
import { actionLinkClasses } from '../components/ui/linkClasses';

/** The title while there is no comparison whose name or scenarios could be it. */
const RESULT_TITLE = 'Resultado de la comparación';

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; comparison: SavedComparison };

export function ComparisonResultPage() {
  const { projectId = '', comparisonId = '' } = useParams();
  const location = useLocation();
  // The colour slots the selection screen carried over (absent when the result is opened from a link or the history).
  const slots = (location.state as { slots?: ScenarioSlots } | null)?.slots ?? null;
  if (comparisonId === PREVIEW_ID) {
    const result = (location.state as { result?: ComparisonResult } | null)?.result ?? null;
    return <UnsavedResultView projectId={projectId} result={result} slots={slots} />;
  }
  return <ComparisonResultView key={projectId + comparisonId} projectId={projectId} comparisonId={comparisonId} slots={slots} />;
}

/** A result compared by a read-only member: shown from navigation state, never saved. */
function UnsavedResultView({ projectId, result, slots }: { projectId: string; result: ComparisonResult | null; slots: ScenarioSlots | null }) {
  const back = `/projects/${projectId}/comparisons`;
  if (!result) return <div className="space-y-6">
    <PageHeader spaced={false} title={RESULT_TITLE} />
    <Alert tone="info">Esta comparación no se guardó y ya no está disponible. Volvé a elegir los escenarios.</Alert>
    <Link to={back} className={actionLinkClasses}>← Volver a elegir escenarios</Link>
  </div>;
  const again = back + reselectQuery(projectId, result.scenarios);
  const names = scenarioNames(result);
  return <div className="relative space-y-6">
    <PageHeader
      spaced={false}
      back={{ to: back, label: '← Comparar otros escenarios' }}
      title={result.scenarios.map(s => names[s.evaluationId]).join(' vs ')}
      description="Tu rol en el proyecto es de solo lectura: esta comparación no se guarda."
      actions={
        <ButtonLink to={again} variant="secondary" className="shrink-0 whitespace-nowrap">
          Modificar la selección
        </ButtonLink>
      }
    />
    <ComparisonResults result={result} slots={slots} />
  </div>;
}

/** Step 2: the result of one comparison run, with the simulations it was made with. */
function ComparisonResultView({ projectId, comparisonId, slots }: { projectId: string; comparisonId: string; slots: ScenarioSlots | null }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    comparisonsApi.get(projectId, comparisonId)
      .then(comparison => { if (!cancelled) setState({ status: 'ready', comparison }); })
      .catch(error => { if (!cancelled) setState({ status: 'error', message: getErrorMessage(error, 'No se pudo abrir la comparación.') }); });
    return () => { cancelled = true; };
  }, [projectId, comparisonId]);

  const back = `/projects/${projectId}/comparisons`;
  if (state.status === 'loading') return <div className="space-y-6">
    <PageHeader spaced={false} back={{ to: back, label: '← Comparar otros escenarios' }} title={RESULT_TITLE} />
    <p role="status" className="text-sm text-ink-500">Cargando la comparación…</p>
  </div>;
  if (state.status === 'error') return <div className="space-y-6">
    <PageHeader spaced={false} title={RESULT_TITLE} />
    <Alert tone="error">{state.message}</Alert>
    <Link to={back} className={actionLinkClasses}>← Volver a elegir escenarios</Link>
  </div>;

  const { comparison } = state;
  // Deleted scenarios cannot be chosen again, so they are left out of "Modificar la selección".
  const again = back + reselectQuery(projectId, comparison.result.scenarios);

  return <div className="relative space-y-6">
    <PageHeader
      spaced={false}
      back={{ to: back, label: '← Comparar otros escenarios' }}
      title={comparison.name}
      description={<>
          Comparación hecha el {new Date(comparison.createdAt).toLocaleString('es-AR', { dateStyle: 'long', timeStyle: 'short' })},
          con las simulaciones que se detallan abajo.
        </>}
      actions={
        <ButtonLink to={again} variant="secondary" className="shrink-0 whitespace-nowrap">
          Modificar la selección
        </ButtonLink>
      }
    />
    <ComparisonResults result={comparison.result} slots={slots} />
  </div>;
}
