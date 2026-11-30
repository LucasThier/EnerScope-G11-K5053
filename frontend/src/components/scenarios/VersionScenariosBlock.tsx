import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { scenariosApi } from '../../api/scenarios';
import { useActiveProject } from '../../hooks/useActiveProject';
import type { Scenario } from '../../types/economics';
import type { ScenarioSummary } from '../../types/scenario';
import type { ProjectAccess } from '../../types/versionAccess';
import { isProjectAccessLoss } from '../../utils/activeProject';
import {
  loadVersionScenarios, newScenarioControl, removeScenario, scenarioCountLabel, scenarioMenuItems, showsScenarios,
  type ScenarioMenuAction, type VersionScenarios,
} from '../../utils/configurationIndex';
import { formatDate } from '../../utils/date';
import { scenarioPermissions } from '../../utils/scenarioRules';
import { scenarioConfigurationPath } from '../../utils/scenarioRoutes';
import { ActionChevron } from '../ui/ActionChevron';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { LoadingState } from '../ui/LoadingState';
import { PlusIcon } from '../ui/icons';
import { DeleteScenarioDialog, ScenarioNameDialog } from './ScenarioDialogs';
import { ScenarioRowMenu } from './ScenarioRowMenu';
import { blockHeading } from '../ui/headingClasses';

interface BlockProps {
  projectId: string;
  version: Scenario;
  access: ProjectAccess | null;
}

/** One version of the Configuración index: its header and, unless it cannot be viewed, its scenarios. */
export function VersionScenariosBlock({ projectId, version, access }: BlockProps) {
  return (
    <VersionCard version={version} access={access} dated={false}>
      {titleId => <VisibleVersion projectId={projectId} version={version} access={access} titleId={titleId} />}
    </VersionCard>
  );
}

interface HeaderLook {
  /** Off where the rows already carry their own dates (the Escenarios index): the header keeps only the count. */
  dated?: boolean;
}

/** The card of one version in an index of scenarios: what `children` draws, or that the person cannot view it. */
export function VersionCard({ version, access, children, ...look }: HeaderLook & {
  version: Scenario; access: ProjectAccess | null; children: (titleId: string) => ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <Card padded={false}>
        {showsScenarios(access, version.id)
          ? children(titleId)
          : <VersionHeader {...look} version={version} titleId={titleId}
              aside={<p className="text-sm text-ink-500">Sin acceso a esta versión</p>} />}
      </Card>
    </section>
  );
}

/** The name wraps and is never cut; under `md` what goes beside it moves below. */
export function VersionHeader({ version, titleId, count, aside, dated = true }: HeaderLook & {
  version: Scenario; titleId: string; count?: number; aside?: ReactNode;
}) {
  const details = [
    dated ? `Actualizada ${formatDate(version.lastModified)}` : null,
    count === undefined ? null : scenarioCountLabel(count),
  ].filter(Boolean).join(' · ');
  // On short screens the header gives up some padding, so the index of a few versions still fits without scrolling.
  return (
    <div className="flex items-center justify-between gap-4 px-6 py-3 [@media(max-height:760px)]:py-1.5 max-md:flex-col max-md:items-start max-md:gap-2">
      <div className="min-w-0 max-w-full">
        <h2 id={titleId} tabIndex={-1} className={`${blockHeading} [overflow-wrap:anywhere]`}>{version.name}</h2>
        {details && <p className="text-xs text-ink-500">{details}</p>}
      </div>
      {aside && <div className="shrink-0">{aside}</div>}
    </div>
  );
}

/** Loads on its own: its wait and its failure never touch the other versions. */
function VisibleVersion({ projectId, version, access, titleId }: BlockProps & { titleId: string }) {
  const { reload: reloadProjects } = useActiveProject();
  const reasonId = useId();
  const [result, setResult] = useState<VersionScenarios>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<{ action: ScenarioMenuAction; scenario: ScenarioSummary } | null>(null);
  /** The «⋯» that opened the current dialog: focus goes back there once it closes. */
  const returnFocus = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const button = returnFocus.current;
    if (dialog || !button) return;
    returnFocus.current = null;
    // A deleted row takes its button with it: the version's title is the nearest thing left.
    if (button.isConnected) button.focus();
    else document.getElementById(titleId)?.focus();
  }, [dialog, titleId]);

  /** Asks for this version's list again, keeping the rows on screen meanwhile. It never rejects. */
  async function refresh() {
    const next = await loadVersionScenarios(scenariosApi.list, projectId, version.id);
    setResult(next);
    if (next.status === 'error' && isProjectAccessLoss(next.httpStatus)) void reloadProjects();
  }

  useEffect(() => {
    let cancelled = false;
    void loadVersionScenarios(scenariosApi.list, projectId, version.id).then(next => {
      if (cancelled) return;
      setResult(next);
      if (next.status === 'error' && isProjectAccessLoss(next.httpStatus)) void reloadProjects();
    });
    return () => { cancelled = true; };
  }, [projectId, version.id, attempt, reloadProjects]);

  const scenarios = result.status === 'ready' ? result.scenarios : null;
  const permissions = scenarioPermissions(access, version.id);
  const create = newScenarioControl(permissions, scenarios?.length ?? null);

  return (
    <>
      <VersionHeader version={version} titleId={titleId} count={scenarios?.length} dated={false}
        aside={create.visible && (
          <Button variant="secondary" size="compact" disabled={create.disabled} onClick={() => setCreating(true)}
            aria-label={`Nuevo escenario en ${version.name}`} aria-describedby={create.reason ? reasonId : undefined}>
            <PlusIcon className="h-4 w-4" />
            Nuevo escenario
          </Button>
        )} />
      {create.reason && (
        <p id={reasonId} role="note" className="border-t border-ink-100 bg-warn-50 px-6 py-2 text-sm text-warn-800">{create.reason}</p>
      )}
      {/* At least one row tall in every state, so a block does not jump when its list arrives. */}
      <div className="flex min-h-11 flex-col justify-center border-t border-ink-100">
        {result.status === 'loading' ? <LoadingState className="py-3!">Cargando escenarios…</LoadingState>
          : result.status === 'error' ? (
            <div className="px-6 py-2">
              <Alert tone="error">
                {result.message}{' '}
                <Button variant="secondary" size="compact" aria-label={`Reintentar la carga de ${version.name}`}
                  onClick={() => { setResult({ status: 'loading' }); setAttempt(n => n + 1); }}>Reintentar</Button>
              </Alert>
            </div>
          ) : !result.scenarios.length ? <EmptyState className="py-3!">Esta versión no tiene escenarios visibles.</EmptyState>
          : (
            <ul aria-labelledby={titleId} className="divide-y divide-ink-100">
              {result.scenarios.map(scenario => {
                const menu = scenarioMenuItems(permissions, result.scenarios.length);
                const cue = permissions.canEdit ? 'Configurar' : 'Ver configuración';
                const dateId = `${titleId}-${scenario.id}-date`;
                return (
                  <ScenarioRow key={scenario.id} name={scenario.name}
                    label={`${cue} ${scenario.name}`} describedBy={dateId}
                    to={scenarioConfigurationPath(projectId, version.id, scenario.id)}
                    aside={menu && (
                      <div className="shrink-0 pl-1 pr-4">
                        <ScenarioRowMenu label={`Más acciones de ${scenario.name}`} items={menu}
                          onSelect={(action, button) => { returnFocus.current = button; setDialog({ action, scenario }); }} />
                      </div>
                    )}>
                    <span id={dateId} className="shrink-0 whitespace-nowrap tabular-nums text-ink-500">Actualizado {formatDate(scenario.lastModified)}</span>
                    <span data-row-cue className="flex shrink-0 items-center justify-end gap-1.5 whitespace-nowrap font-semibold text-brand-800 md:w-40">
                      {cue}
                      <ActionChevron />
                    </span>
                  </ScenarioRow>
                );
              })}
            </ul>
          )}
      </div>
      <ScenarioNameDialog open={creating} title="Nuevo escenario" submitLabel="Crear escenario"
        description="Se crea vacío, sobre esta versión. Después lo configurás."
        scenarios={scenarios ?? []} onClose={() => setCreating(false)}
        onSubmit={async name => {
          await scenariosApi.create(projectId, version.id, name);
          // The rows stay on screen while the list is asked for again.
          setAttempt(n => n + 1);
        }} />
      <ScenarioNameDialog open={dialog?.action === 'duplicate'} title="Duplicar escenario" submitLabel="Duplicar"
        description={dialog?.action === 'duplicate' ? `Se copia solo la configuración económica de «${dialog.scenario.name}». Los resultados y borradores no se copian.` : undefined}
        scenarios={scenarios ?? []} onClose={() => setDialog(null)}
        onSubmit={async name => {
          if (dialog?.action !== 'duplicate') return;
          await scenariosApi.duplicate(projectId, dialog.scenario.id, name);
          await refresh();
        }} />
      <ScenarioNameDialog open={dialog?.action === 'rename'} title="Renombrar escenario" submitLabel="Guardar nombre"
        initialName={dialog?.action === 'rename' ? dialog.scenario.name : ''} selfId={dialog?.action === 'rename' ? dialog.scenario.id : undefined}
        scenarios={scenarios ?? []} onClose={() => setDialog(null)}
        onSubmit={async name => {
          if (dialog?.action !== 'rename') return;
          await scenariosApi.rename(projectId, dialog.scenario.id, name);
          await refresh();
        }} />
      <DeleteScenarioDialog scenario={dialog?.action === 'delete' ? dialog.scenario : null} onClose={() => setDialog(null)}
        onConfirm={async scenario => {
          await removeScenario(scenariosApi.remove, projectId, scenario.id);
          await refresh();
        }} />
    </>
  );
}

interface RowProps {
  name: string;
  /** Where the row goes. */
  to: string;
  /** Beside the name, above the row's click area so their tooltips work (chips). */
  badges?: ReactNode;
  /** The link's accessible name, instead of all of its content. */
  label?: string;
  /** What `label` leaves out and is still read, such as the row's date. */
  describedBy?: string;
  /** The rest of the link's content. */
  children: ReactNode;
  /** The row's own actions, beside the link, never inside it; falsy when it has none. */
  aside?: ReactNode;
  /** Under `md` the actions go below the link instead of beside it: for actions with text, which leave the name no room. */
  asideBelow?: boolean;
  /** A line under the row, such as why an action is unavailable. */
  note?: ReactNode;
}

/**
 * The row is the one link to the scenario. The `li` paints the hover and the link's focus ring, so both cover the whole
 * row, and the link's `::after` stretches its click area to match (so the link itself must stay unpositioned). The
 * actions («⋯», «Simular») sit beside the link, never inside it, and above that area. The name wraps and is never cut;
 * under `md` the link's content stacks.
 */
export function ScenarioRow({ name, to, badges, children, aside, asideBelow = false, note, label, describedBy }: RowProps) {
  return (
    <li className="relative flex flex-wrap items-center last:rounded-b-card hover:bg-ink-50 has-[[aria-expanded=true]]:bg-ink-50 has-[>a:focus-visible]:ring-2 has-[>a:focus-visible]:ring-inset has-[>a:focus-visible]:ring-focus">
      <Link to={to} aria-label={label} aria-describedby={describedBy}
        className={`flex min-h-11 min-w-0 flex-1 items-center gap-4 py-2 pl-6 text-sm after:absolute after:inset-0 focus:outline-none max-md:flex-col max-md:items-stretch max-md:gap-1 ${aside ? 'pr-3' : 'pr-6'} ${asideBelow ? 'max-md:basis-full' : ''}`}>
        <span className={badges ? 'flex min-w-0 flex-1 flex-wrap items-center gap-2' : 'contents'}>
          <span className={`min-w-0 font-medium text-ink-800 [overflow-wrap:anywhere] ${badges ? 'max-w-full' : 'flex-1'}`}>{name}</span>
          {badges && <span className="relative z-[1] flex flex-wrap items-center gap-1.5">{badges}</span>}
        </span>
        {children}
      </Link>
      {aside}
      {note && <div className="basis-full px-6 pb-2">{note}</div>}
    </li>
  );
}
