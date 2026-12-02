import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { comparisonsApi } from '../api/comparisons';
import { scenariosApi } from '../api/scenarios';
import { getErrorMessage, getErrorStatus, getScenarioIncomplete } from '../api/errors';
import { PreviousComparisons } from '../components/comparison/PreviousComparisons';
import { ScenarioTile } from '../components/comparison/ScenarioTile';
import { SelectionPanel } from '../components/comparison/SelectionPanel';
import { SimulationChoice } from '../components/comparison/SimulationChoice';
import { Alert } from '../components/ui/Alert';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Modal, ModalFooter } from '../components/ui/Modal';
import { SearchField } from '../components/ui/SearchField';
import { useGuardedProjectAccess } from '../hooks/useGuardedProjectAccess';
import type { ComparableScenario, ComparisonSummary } from '../types/comparison';
import {
  MAX_SCENARIOS, PREVIEW_ID, assignSlot, releaseSlot, slotsInOrder, type ScenarioSlots, filterScenarios, groupByVersion, resolveSelection, restoredChoices, selectionFromQuery, selectionNotice,
  simulationsFromQuery, toRequest, type SelectionRef, type SimulationChoices,
} from '../utils/comparison';
import { subHeading } from '../components/ui/headingClasses';

/** Rounds used when a scenario is simulated from the comparison screen. */
const ROUNDS = 10;
const POLL_MS = 2500;

/**
 * The picker is one grid of one, two or three columns (a card is never under 300px; the breakpoints are the width of
 * the list itself). A version takes as many columns as it has scenarios, so versions with few of them sit side by side.
 */
function groupLayout(count: number) {
  if (count < 2) return { span: '', columns: '' };
  if (count === 2) return { span: '@[38.25rem]:col-span-2', columns: '@[38.25rem]:grid-cols-2' };
  return { span: '@[38.25rem]:col-span-2 @[57.75rem]:col-span-3', columns: '@[38.25rem]:grid-cols-2 @[57.75rem]:grid-cols-3' };
}

type Catalog = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; scenarios: ComparableScenario[] };

/** The explanation behind the «i» next to the title. */
const COMPARISONS_HELP =
  'Elegí los escenarios que querés comparar, de la misma versión o de versiones distintas. De cada uno se usa su última simulación, o la que elijas de su historial. Si un escenario cambió o nunca se simuló, podés simularlo desde acá.';

export function ComparisonsPage() {
  const { projectId = '' } = useParams();
  // Remount per project so nothing of one project leaks into another.
  return <ComparisonSelection key={projectId} projectId={projectId} />;
}

/**
 * Step 1 of a comparison: pick the scenarios of this project, make
 * sure each one has an up-to-date simulation — simulating it here if needed — and
 * compare. The result opens in its own screen. Earlier comparisons are listed below.
 */
function ComparisonSelection({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const [search] = useSearchParams();
  // Saving and deleting runs needs EDIT_PROJECT (from /access, like every project screen); a read-only
  // member (e.g. Ejecutivo) still compares, and sees the result without it being saved.
  const { access } = useGuardedProjectAccess(projectId);
  const canEdit = !!access && (access.platformAdmin || access.projectPermissions.includes('EDIT_PROJECT'));

  const [filter, setFilter] = useState('');
  const [catalogs, setCatalogs] = useState<Record<string, Catalog>>({});
  const [selection, setSelection] = useState<SelectionRef[]>(() => selectionFromQuery(search.get('escenarios'), projectId));
  // The colour slot of each chosen scenario: the first free one when it is chosen, kept until it is removed.
  const [slots, setSlots] = useState<ScenarioSlots>(() => slotsInOrder(selection.map(s => s.scenarioId)));
  const [selectionNote, setSelectionNote] = useState<string | null>(null);
  const [selectionChecked, setSelectionChecked] = useState(false);
  const [starting, setStarting] = useState<Record<string, boolean>>({});
  const [simulationErrors, setSimulationErrors] = useState<Record<string, string>>({});
  const [refusals, setRefusals] = useState<Record<string, NonNullable<ReturnType<typeof getScenarioIncomplete>>>>({});
  const [choices, setChoices] = useState<SimulationChoices>({});
  const [comparing, setComparing] = useState(false);
  const [name, setName] = useState('');
  const [compareError, setCompareError] = useState('');
  const [history, setHistory] = useState<ComparisonSummary[] | null>(null);
  const [deleting, setDeleting] = useState<ComparisonSummary | null>(null);

  const loadCatalog = useCallback(async (project: string, quiet = false) => {
    if (!quiet) setCatalogs(current => current[project]?.status === 'ready' ? current : { ...current, [project]: { status: 'loading' } });
    try {
      const scenarios = await comparisonsApi.scenarios(project);
      setCatalogs(current => ({ ...current, [project]: { status: 'ready', scenarios } }));
    } catch (error) {
      if (!quiet) setCatalogs(current => ({ ...current, [project]: { status: 'error', message: getErrorMessage(error, 'No se pudieron cargar los escenarios.') } }));
    }
  }, []);

  const reloadHistory = useCallback(() => comparisonsApi.list(projectId).then(setHistory).catch(() => setHistory([])), [projectId]);

  // A comparison only holds scenarios of the project in the URL.
  useEffect(() => {
    if (!catalogs[projectId]) void loadCatalog(projectId);
  }, [projectId, catalogs, loadCatalog]);
  useEffect(() => { void reloadHistory(); }, [reloadHistory]);

  const known = useMemo(() => {
    const map = new Map<string, ComparableScenario>();
    Object.values(catalogs).forEach(catalog => { if (catalog.status === 'ready') catalog.scenarios.forEach(s => map.set(s.scenarioId, s)); });
    return map;
  }, [catalogs]);
  const selected = selection.map(ref => known.get(ref.scenarioId)).filter((s): s is ComparableScenario => !!s);

  // The selection that arrives in the URL is checked once against the project's scenarios: an old link that names a version
  // means that version's default scenario, and an id that no longer exists is dropped, saying so.
  const readyCatalog = catalogs[projectId]?.status === 'ready' ? catalogs[projectId] : null;
  useEffect(() => {
    if (selectionChecked || !readyCatalog || readyCatalog.status !== 'ready') return;
    const resolved = resolveSelection(selection, readyCatalog.scenarios);
    setSelection(resolved.refs);
    setSlots(slotsInOrder(resolved.refs.map(ref => ref.scenarioId)));
    setChoices(restoredChoices(simulationsFromQuery(search.get('simulaciones')), resolved.refs, readyCatalog.scenarios));
    setSelectionNote(selectionNotice(resolved));
    setSelectionChecked(true);
  }, [selectionChecked, readyCatalog, selection, search]);

  // While anything is simulating, refresh the project's scenarios until it finishes.
  const busy = useMemo(() => [...known.values()].some(s => s.status === 'SIMULATING' || starting[s.scenarioId]), [known, starting]);
  const timer = useRef<number | null>(null);
  useEffect(() => {
    if (!busy) return;
    timer.current = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadCatalog(projectId, true);
    }, POLL_MS);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [busy, projectId, loadCatalog]);

  function choose(scenarioId: string, evaluationId: string | undefined) {
    setCompareError('');
    setChoices(current => {
      const next = { ...current };
      if (evaluationId) next[scenarioId] = evaluationId; else delete next[scenarioId];
      return next;
    });
  }

  /** Leaving the selection also forgets the chosen simulation: picking it again starts from «Última». */
  function remove(scenarioId: string) {
    setSelection(current => current.filter(s => s.scenarioId !== scenarioId));
    setSlots(current => releaseSlot(current, scenarioId));
    choose(scenarioId, undefined);
  }

  function toggle(scenario: ComparableScenario) {
    setCompareError('');
    if (selection.some(s => s.scenarioId === scenario.scenarioId)) { remove(scenario.scenarioId); return; }
    if (selection.length >= MAX_SCENARIOS) return;
    setSelection(current => [...current, { projectId: scenario.projectId, scenarioId: scenario.scenarioId }]);
    setSlots(current => assignSlot(current, scenario.scenarioId));
  }

  async function simulate(scenario: ComparableScenario) {
    setStarting(current => ({ ...current, [scenario.scenarioId]: true }));
    setSimulationErrors(current => { const next = { ...current }; delete next[scenario.scenarioId]; return next; });
    setRefusals(current => { const next = { ...current }; delete next[scenario.scenarioId]; return next; });
    try {
      await scenariosApi.simulate(scenario.projectId, scenario.scenarioId, ROUNDS, '');
      await loadCatalog(scenario.projectId, true);
    } catch (error) {
      // The scenario stopped being ready since the list was read: say what is missing, and read the list again.
      const missing = getScenarioIncomplete(error);
      if (missing) {
        setRefusals(current => ({ ...current, [scenario.scenarioId]: missing }));
        await loadCatalog(scenario.projectId, true);
      } else {
        setSimulationErrors(current => ({ ...current, [scenario.scenarioId]: getErrorMessage(error, 'No se pudo iniciar la simulación.') }));
      }
    } finally {
      setStarting(current => { const next = { ...current }; delete next[scenario.scenarioId]; return next; });
    }
  }

  async function compare() {
    setComparing(true); setCompareError('');
    try {
      const request = toRequest(selection.map(s => s.scenarioId), choices, canEdit ? name : '');
      if (canEdit) {
        const run = await comparisonsApi.save(projectId, request);
        navigate(`/projects/${projectId}/comparisons/${run.id}`, { state: { slots } });
      } else {
        const result = await comparisonsApi.preview(projectId, request);
        navigate(`/projects/${projectId}/comparisons/${PREVIEW_ID}`, { state: { result, selection, slots } });
      }
    } catch (error) {
      setCompareError(getErrorMessage(error, 'No se pudieron comparar los escenarios.'));
      void loadCatalog(projectId, true);
    } finally {
      setComparing(false);
    }
  }

  const catalog = catalogs[projectId];
  const visible = catalog?.status === 'ready' ? filterScenarios(catalog.scenarios, filter) : [];
  const groups = groupByVersion(visible);

  return <div className="relative space-y-6">
    <PageHeader
      spaced={false}
      className="max-w-3xl"
      title="Comparar escenarios"
      helpText={COMPARISONS_HELP}
    />

    {selectionNote && <Alert tone="info">{selectionNote}</Alert>}

    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <section aria-labelledby="scenario-catalog" className="flex min-w-0 flex-col gap-4">
        <SearchField label="Buscar escenario" value={filter} onChange={event => setFilter(event.target.value)} />
        <h2 id="scenario-catalog" className="sr-only">Escenarios de este proyecto</h2>

        {!catalog || catalog.status === 'loading' ? <p role="status" className="text-sm text-ink-500">Cargando escenarios…</p>
          : catalog.status === 'error' ? <Alert tone="error">{catalog.message}{' '}
              <Button variant="secondary" size="compact" onClick={() => loadCatalog(projectId)}>Reintentar</Button></Alert>
          : !catalog.scenarios.length ? <Card><p className="text-sm text-ink-500">Este proyecto todavía no tiene escenarios.</p></Card>
          : !visible.length ? <p className="text-sm text-ink-500">Ningún escenario coincide con la búsqueda.</p>
          : <div className="@container">
            <div className="grid grid-cols-1 gap-x-3 gap-y-4 @[38.25rem]:grid-cols-2 @[57.75rem]:grid-cols-3">
              {groups.map(group => {
                const layout = groupLayout(group.scenarios.length);
                return <div key={group.versionId} className={`flex min-w-0 flex-col gap-2 ${layout.span}`}>
                  <h3 className={`${subHeading} break-words`}>Versión (base física): {group.versionName}</h3>
                  <ul className={`grid flex-1 grid-cols-1 gap-3 ${layout.columns}`}>
                    {group.scenarios.map(scenario => {
                      const position = selection.findIndex(s => s.scenarioId === scenario.scenarioId);
                      return <ScenarioTile key={scenario.scenarioId} scenario={scenario} slot={position >= 0 ? slots[scenario.scenarioId] ?? position : -1}
                        disabled={selection.length >= MAX_SCENARIOS} starting={!!starting[scenario.scenarioId]}
                        error={simulationErrors[scenario.scenarioId] ?? null} missing={refusals[scenario.scenarioId] ?? null}
                        choice={position >= 0 && scenario.latestEvaluationId && <SimulationChoice projectId={scenario.projectId}
                          scenarioId={scenario.scenarioId} scenarioName={scenario.scenarioName}
                          refreshKey={`${scenario.latestEvaluationId} ${scenario.status}`}
                          value={choices[scenario.scenarioId]} onChange={id => choose(scenario.scenarioId, id)} />}
                        onToggle={() => toggle(scenario)} onSimulate={() => simulate(scenario)} />;
                    })}
                  </ul>
                </div>;
              })}
            </div>
          </div>}
      </section>

      <aside className="lg:sticky lg:top-4">
        <SelectionPanel selected={selected} slots={slots} starting={starting} choices={choices} comparing={comparing}
          name={name} onNameChange={setName} nameable={canEdit}
          onRemove={remove}
          onSimulatePending={pending => pending.forEach(scenario => { void simulate(scenario); })}
          onCompare={compare} />
        {compareError && <Alert className="mt-3" tone="error">{compareError}</Alert>}
      </aside>
    </div>

    {history && <PreviousComparisons projectId={projectId} comparisons={history} canDelete={canEdit} onDelete={setDeleting} />}

    <DeleteComparisonDialog comparison={deleting} onClose={() => setDeleting(null)} onDelete={async id => {
      try {
        await comparisonsApi.remove(projectId, id);
      } catch (error) {
        if (getErrorStatus(error) !== 404) throw error;
      }
      await reloadHistory();
      setDeleting(null);
    }} />
  </div>;
}

function DeleteComparisonDialog({ comparison, onClose, onDelete }: {
  comparison: ComparisonSummary | null; onClose: () => void; onDelete: (id: string) => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (comparison) setError(''); }, [comparison]);

  async function confirm() {
    if (!comparison) return;
    setBusy(true); setError('');
    try {
      await onDelete(comparison.id);
    } catch (failure) {
      setError(getErrorMessage(failure, 'No se pudo eliminar la comparación.'));
    } finally {
      setBusy(false);
    }
  }

  return <Modal open={comparison !== null} onClose={onClose} title="Eliminar comparación">
    <div className="flex flex-col gap-4">
      {error && <Alert tone="error">{error}</Alert>}
      <p className="text-sm text-ink-700">Se va a eliminar la comparación <span className="font-semibold text-ink-800">{comparison?.name}</span>.
        Los escenarios y sus simulaciones no se modifican.</p>
      <ModalFooter>
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button variant="danger" onClick={confirm} loading={busy}>Eliminar</Button>
      </ModalFooter>
    </div>
  </Modal>;
}
