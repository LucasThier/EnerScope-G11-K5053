import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { comparisonsApi } from '../../api/comparisons';
import { getErrorMessage, getErrorStatus } from '../../api/errors';
import { useActiveProject } from '../../hooks/useActiveProject';
import type { ComparisonResult, ComparisonSummary, SavedComparison } from '../../types/comparison';
import { isProjectAccessLoss } from '../../utils/activeProject';
import { DELETED_NOTE, deletedCount, PREVIEW_ID, readingWarnings, resultSlots, scenarioNames, UNSAVED_CHIP } from '../../utils/comparison';
import { COMPARISON_REPORT_SECTIONS, REPORT_QUERY } from '../../utils/reports';
import { ActionLink } from '../ui/ActionLink';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { LoadingState } from '../ui/LoadingState';
import { SelectField } from '../ui/SelectField';
import { actionLinkClasses } from '../ui/linkClasses';
import { AllIndicators, NodeFlows, RoundsAndSeeds, YearByYear } from './ComparisonSections';

type List = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; comparisons: ComparisonSummary[] };
type Detail = { id: string; status: 'loading' } | { id: string; status: 'error'; message: string } | { id: string; status: 'ready'; comparison: SavedComparison };

const savedAt = (iso: string) => new Date(iso).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * «Comparaciones»: the full detail of a saved comparison, in the four sections the comparison's «Reportes detallados»
 * links to (every indicator, the flows per node, rounds and seeds, year by year). The comparison is chosen in the address
 * (`comparacion`); an unsaved result arrives in the navigation state and is shown until the page is reloaded.
 */
export function ComparisonReport({ projectId }: { projectId: string }) {
  const { reload: reloadProjects } = useActiveProject();
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const [list, setList] = useState<List>({ status: 'loading' });
  const [detail, setDetail] = useState<Detail | null>(null);
  const [retry, setRetry] = useState(0);
  const requested = search.get(REPORT_QUERY.comparison);
  const preview = requested === PREVIEW_ID ? (location.state as { result?: ComparisonResult } | null)?.result ?? null : null;

  useEffect(() => {
    let cancelled = false;
    comparisonsApi.list(projectId)
      .then(comparisons => { if (!cancelled) setList({ status: 'ready', comparisons }); })
      .catch(error => {
        if (cancelled) return;
        if (isProjectAccessLoss(getErrorStatus(error))) void reloadProjects();
        setList({ status: 'error', message: getErrorMessage(error, 'No se pudieron cargar las comparaciones.') });
      });
    return () => { cancelled = true; };
  }, [projectId, retry, reloadProjects]);

  const comparisons = list.status === 'ready' ? list.comparisons : [];
  const selectedId = requested === PREVIEW_ID ? null
    : comparisons.find(c => c.id === requested)?.id ?? (list.status === 'ready' ? comparisons[0]?.id ?? null : null);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    setDetail({ id: selectedId, status: 'loading' });
    comparisonsApi.get(projectId, selectedId)
      .then(comparison => { if (!cancelled) setDetail({ id: selectedId, status: 'ready', comparison }); })
      .catch(error => { if (!cancelled) setDetail({ id: selectedId, status: 'error', message: getErrorMessage(error, 'No se pudo abrir la comparación.') }); });
    return () => { cancelled = true; };
  }, [projectId, selectedId, retry]);

  const current = detail?.id === selectedId ? detail : null;
  const result = preview ?? (current?.status === 'ready' ? current.comparison.result : null);

  // The cards of «Reportes detallados» point at a section: once its table is on screen, bring it into view.
  const hash = location.hash.slice(1);
  useEffect(() => {
    if (!result || !hash) return;
    document.getElementById(hash)?.scrollIntoView({ block: 'start' });
  }, [result, hash]);

  function choose(id: string) {
    setSearch(current => { const next = new URLSearchParams(current); next.set(REPORT_QUERY.comparison, id); return next; }, { replace: true });
  }

  if (list.status === 'error') return <Alert tone="error">{list.message}{' '}
    <Button variant="secondary" size="compact" onClick={() => { setList({ status: 'loading' }); setRetry(n => n + 1); }}>Reintentar</Button>
  </Alert>;
  if (list.status === 'loading') return <LoadingState>Cargando comparaciones…</LoadingState>;

  const lostPreview = requested === PREVIEW_ID && !preview;
  if (!comparisons.length && !preview) return <div className="space-y-6">
    {lostPreview && <Alert tone="info">La comparación sin guardar ya no está disponible. Volvé a compararla para ver su detalle.</Alert>}
    <Card><EmptyState action={<Link to={`/projects/${projectId}/comparisons`} className={actionLinkClasses}>Ir a Comparaciones</Link>}>
      Todavía no hay comparaciones guardadas en este proyecto.
    </EmptyState></Card>
  </div>;

  return <div className="space-y-6">
    {lostPreview && <Alert tone="info">La comparación sin guardar ya no está disponible. Elegí una comparación guardada o volvé a comparar.</Alert>}
    <Card>
      <h2 className="sr-only">Comparación del reporte</h2>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="w-full md:max-w-md">
          <SelectField label="Comparación" value={preview ? PREVIEW_ID : selectedId ?? ''} onChange={e => choose(e.target.value)}>
            {preview && <option value={PREVIEW_ID}>{UNSAVED_CHIP}: la que acabás de comparar</option>}
            {comparisons.map(c => <option key={c.id} value={c.id}>{c.name} · {savedAt(c.createdAt)}</option>)}
          </SelectField>
        </div>
        {selectedId && !preview && <ActionLink to={`/projects/${projectId}/comparisons/${selectedId}`}>Ver el resultado de la comparación</ActionLink>}
      </div>
      {result && <nav aria-label="Secciones del reporte" className="mt-4 border-t border-ink-100 pt-4">
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {COMPARISON_REPORT_SECTIONS.map(section => <li key={section.id}>
            <a href={'#' + section.id} className={actionLinkClasses}>{section.title}</a>
          </li>)}
        </ul>
      </nav>}
    </Card>

    {current?.status === 'error' && !preview ? <Alert tone="error">{current.message}</Alert>
      : !result ? <LoadingState>Cargando la comparación…</LoadingState>
      : <ComparisonReportBody projectId={projectId} result={result} />}
  </div>;
}

function ComparisonReportBody({ projectId, result }: { projectId: string; result: ComparisonResult }) {
  const names = scenarioNames(result);
  const slots = resultSlots(result.scenarios, null);
  const gone = deletedCount(result);
  const warnings = readingWarnings(result.warnings);
  return <div className="space-y-8">
    {gone > 0 && <Alert tone="info">Se {DELETED_NOTE}</Alert>}
    {warnings.length > 0 && <Alert tone="warning">
      <p className="font-semibold">Para leer con cuidado</p>
      <ul className="mt-1 list-disc pl-5">
        {warnings.map(w => <li key={w.code + w.evaluationIds.join()}>{w.message} ({w.evaluationIds.map(id => names[id]).join(', ')})</li>)}
      </ul>
    </Alert>}
    <AllIndicators result={result} names={names} slots={slots} />
    <NodeFlows result={result} names={names} slots={slots} />
    <RoundsAndSeeds projectId={projectId} result={result} names={names} slots={slots} />
    <YearByYear result={result} names={names} slots={slots} />
  </div>;
}
