import { useEffect, useRef, useState } from 'react';
import { scenariosApi } from '../../api/scenarios';
import { getErrorMessage, translateBackendMessage } from '../../api/errors';
import type { EconomicJob } from '../../types/economics';
import { jobLabels, jobPending, jobsSettled } from '../../utils/probabilisticResults';
import { roundsLabel } from '../../utils/rounds';
import { dateTime } from '../../utils/economicFormat';
import { scenarioResultsPath } from '../../utils/scenarioRoutes';
import { ActionLink } from '../ui/ActionLink';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { Alert } from '../ui/Alert';
import { blockHeading } from '../ui/headingClasses';
import { JobProgress } from './JobProgress';
import { JobSeed } from './JobSeed';

export function EconomicJobs({ projectId, versionId, scenarioId, canEdit, refreshToken, onJobSettled }: {
  projectId: string; versionId: string; scenarioId: string; canEdit: boolean; refreshToken: number;
  /** A run that was queued or running has ended: what the page shows besides this card is stale. */
  onJobSettled?: () => void;
}) {
  const [jobs, setJobs] = useState<EconomicJob[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [retrying, setRetrying] = useState<string | null>(null);
  /** The last list read, kept across the restarts of the polling effect, to see which runs ended. */
  const lastJobs = useRef<EconomicJob[]>([]);
  /** In a ref so a new callback does not restart the polling. */
  const settledCallback = useRef(onJobSettled);
  useEffect(() => { settledCallback.current = onJobSettled; });
  useEffect(() => {
    let cancelled = false, loading = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      if (cancelled || loading || document.visibilityState === 'hidden') return;
      loading = true;
      try {
        const next = await scenariosApi.jobs(projectId, scenarioId);
        if (!cancelled) {
          const settled = jobsSettled(lastJobs.current, next);
          lastJobs.current = next;
          setJobs(next); setError('');
          if (settled) settledCallback.current?.();
          if (next.some(jobPending)) timer = setTimeout(() => { void load(); }, 2000);
        }
      } catch (e) { if (!cancelled) setError(getErrorMessage(e, 'No se pudo consultar el avance.')); }
      finally { loading = false; }
    }
    function visibility() { clearTimeout(timer); if (document.visibilityState === 'visible') void load(); }
    void load(); document.addEventListener('visibilitychange', visibility);
    return () => { cancelled = true; clearTimeout(timer); document.removeEventListener('visibilitychange', visibility); };
  }, [projectId, scenarioId, refreshToken, refresh]);
  async function repeat(job: EconomicJob) {
    setRetrying(job.id); setError('');
    try { await scenariosApi.retryJob(projectId, scenarioId, job.id); setRefresh(n => n + 1); }
    catch (e) { setError(getErrorMessage(e, 'No se pudo repetir la ejecución.')); }
    finally { setRetrying(null); }
  }
  if (!jobs.length && !error) return null;
  const inProgress = jobs.filter(jobPending).length;
  return <Card padded={false}>
    <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
      <h2 className={blockHeading}>Ejecuciones de simulación</h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="compact" onClick={() => setRefresh(n => n + 1)}>Actualizar avance</Button>
        <Button variant="secondary" size="compact" aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? 'Mostrar' : 'Ocultar'}</Button>
      </div>
    </div>
    {error && <div className="border-t border-ink-100 px-6 py-3"><Alert tone="error">{error}</Alert></div>}
    {collapsed ? <p className="border-t border-ink-100 px-6 py-3 text-sm text-ink-600">{jobs.length} {jobs.length === 1 ? 'ejecución' : 'ejecuciones'} · {inProgress} en curso</p> : <>
      <p className="border-t border-ink-100 px-6 py-3 text-sm text-ink-600">Podés navegar mientras se simula. Repetir conserva las entradas y la semilla originales.</p>
      <ul className="divide-y divide-ink-100 border-t border-ink-100">{jobs.map(job => <li key={job.id} className="px-6 py-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="tabular-nums text-ink-500">{dateTime(job.createdAt)}</span>
          <strong className="font-medium text-ink-800">{jobLabels[job.status]}</strong>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-700">
          <span role={jobPending(job) ? 'status' : undefined}>{job.completedRounds} de {roundsLabel(job.rounds)}</span>
          <JobSeed seed={job.seed} runLabel={dateTime(job.createdAt)} />
        </div>
        {jobPending(job) && <JobProgress completed={job.completedRounds} total={job.rounds} />}
        {job.errorMessage && <p className="mt-2 text-danger-700">{translateBackendMessage(job.errorMessage)}</p>}
        {job.evaluationId && <ActionLink className="mt-1" to={scenarioResultsPath(projectId, versionId, scenarioId, job.evaluationId)}>Ver resultados</ActionLink>}
        {canEdit && ['FAILED','INTERRUPTED'].includes(job.status) && <Button className="mt-2" variant="secondary" size="compact" disabled={retrying !== null} onClick={() => { void repeat(job); }}>Repetir desde el inicio</Button>}
      </li>)}</ul>
    </>}
  </Card>;
}
