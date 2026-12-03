import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { comparisonsApi } from '../api/comparisons';
import { getErrorMessage } from '../api/errors';
import { ComparisonResults } from '../components/comparison/ComparisonResults';
import { ScenarioStatusChip } from '../components/scenarios/ScenarioStatusChip';
import { Alert } from '../components/ui/Alert';
import { PageHeader } from '../components/ui/PageHeader';
import type { ComparisonResult, SavedComparison } from '../types/comparison';
import { PREVIEW_ID, resultHeader, type ResultHeader, type ScenarioSlots } from '../utils/comparison';
import { actionLinkClasses } from '../components/ui/linkClasses';
import { LoadingState } from '../components/ui/LoadingState';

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
  const header = resultHeader(result, null);
  return <div className="relative space-y-6">
    <PageHeader spaced={false} back={{ to: back, label: '← Comparar otros escenarios' }} title={header.title}>
      <HeaderChips header={header} />
    </PageHeader>
    <ComparisonResults result={result} slots={slots} saved={false} projectId={projectId} comparisonId={null} />
  </div>;
}

/** The comparison's attributes under its title, as plain chips: no sentence. */
function HeaderChips({ header }: { header: ResultHeader }) {
  return <ul aria-label="Datos de la comparación" className="mt-2 flex flex-wrap gap-2">
    {header.chips.map(chip => <li key={chip} className="min-w-0"><ScenarioStatusChip label={chip} tone="neutral" wrap /></li>)}
  </ul>;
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
    <LoadingState what="comparaciones" />
  </div>;
  if (state.status === 'error') return <div className="space-y-6">
    <PageHeader spaced={false} title={RESULT_TITLE} />
    <Alert tone="error">{state.message}</Alert>
    <Link to={back} className={actionLinkClasses}>← Volver a elegir escenarios</Link>
  </div>;

  const { comparison } = state;
  const header = resultHeader(comparison.result, comparison);

  return <div className="relative space-y-6">
    <PageHeader spaced={false} back={{ to: back, label: '← Comparar otros escenarios' }} title={header.title}>
      <HeaderChips header={header} />
    </PageHeader>
    <ComparisonResults result={comparison.result} slots={slots} saved projectId={projectId} comparisonId={comparison.id} />
  </div>;
}
