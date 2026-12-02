import { useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { ComparableScenario } from '../../types/comparison';
import { scenarioLabel } from '../../utils/comparison';
import { scenarioConfigurationPath, versionOperationPath } from '../../utils/scenarioRoutes';
import { readinessView } from '../../utils/readiness';
import { TONE_CLASSES, scenarioStatusView, seriesColor } from '../../utils/comparison';
import { ScenarioIncompleteAlert } from '../economics/ScenarioIncompleteAlert';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';
import { AlertIcon, CheckIcon, InfoIcon } from '../ui/icons';
import { textLinkClasses } from '../ui/linkClasses';

/** Under 768px the link of the blocked notice is a 44px target; from there on it stays in the line of the text. */
const TOUCH_LINK = 'max-md:inline-flex max-md:min-h-11 max-md:items-center';

interface ScenarioTileProps {
  scenario: ComparableScenario;
  /** The colour slot of the chosen scenario (0–7), or -1 when not selected. */
  slot: number;
  disabled: boolean;
  starting: boolean;
  error: string | null;
  /** What the backend said is missing when it refused to simulate (400 `SCENARIO_INCOMPLETE`). */
  missing?: { section: string; message: string; severity: string }[] | null;
  /** Which saved simulation to compare (`SimulationChoice`), for a selected scenario with a history. */
  choice?: ReactNode;
  onToggle: () => void;
  onSimulate: () => void;
}

/** One scenario in the picker: select it, see whether its latest simulation is usable, simulate it in place. */
export function ScenarioTile({ scenario, slot, disabled, starting, error, missing, choice, onToggle, onSimulate }: ScenarioTileProps) {
  const reasonId = useId();
  const checkboxId = useId();
  const selected = slot >= 0;
  const color = seriesColor(slot);
  const pointer = disabled && !selected ? 'cursor-not-allowed opacity-60' : 'cursor-pointer';
  const view = scenarioStatusView(scenario);
  const simulating = scenario.status === 'SIMULATING' || starting;
  const needsRun = scenario.status === 'OUTDATED' || scenario.status === 'NEVER_SIMULATED';
  const blocked = scenario.ready ? null : readinessView(scenario.readinessErrors);
  const Icon = view.tone === 'good' ? CheckIcon : view.tone === 'bad' ? AlertIcon : InfoIcon;

  return <li className={`relative flex min-w-0 flex-col rounded-card border shadow-raise transition-colors motion-reduce:transition-none ${
    selected ? `${color.border} ${color.tint} ring-2 ${color.ring}` : 'border-ink-100 bg-surface hover:border-ink-300'}`}>
    {/* «Elegido» sits on the card's top border, out of the flow: choosing a box never narrows its name or changes its height. */}
    {selected && <span className="absolute -top-2.5 right-3 flex items-center gap-1.5 rounded-full border border-ink-100 bg-surface px-2 text-sm font-medium leading-5 text-ink-700">
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${color.bg}`} />
      Elegido
    </span>}
    {/* One row: the checkbox (a 44px touch zone) beside the scenario name and, under it, its version. */}
    <label className={`flex min-h-11 flex-1 items-center gap-1 pl-1 pr-3 pt-2 ${pointer}`}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center">
        <input id={checkboxId} type="checkbox" className="h-5 w-5 shrink-0 accent-brand-800" checked={selected}
          aria-label={`Comparar ${scenarioLabel(scenario)}`}
          disabled={disabled && !selected} onChange={onToggle} />
      </span>
      <span className="min-w-0">
        {/* Names are free text: they wrap instead of being cut, also without a space to break at. */}
        <span className="block break-words text-base font-semibold leading-6 text-ink-800">{scenario.scenarioName}</span>
        <span className="block break-words text-sm leading-5 text-ink-600">Versión: {scenario.versionName}</span>
      </span>
    </label>

    {choice}

    {(error || missing || (needsRun && (blocked || !scenario.canSimulate))) && !simulating && <div className="flex flex-col gap-1.5 px-3 pb-1.5">
      {error && <p className="text-xs text-danger-700">{error}</p>}
      {missing && <ScenarioIncompleteAlert missing={missing} />}
      {needsRun && (blocked ? <p id={reasonId} className="break-words text-xs text-ink-600">
          No se puede simular todavía: {blocked.reason}{' '}
          {blocked.fix === 'diagram' && <Link className={`${textLinkClasses()} ${TOUCH_LINK}`} to={versionOperationPath(scenario.versionId)}>
            Revisar el diagrama</Link>}
          {blocked.fix === 'configuration' && <Link className={`${textLinkClasses()} ${TOUCH_LINK}`}
            to={scenarioConfigurationPath(scenario.projectId, scenario.versionId, scenario.scenarioId)}>
            Completar configuración</Link>}
        </p>
        : !scenario.canSimulate && <p id={reasonId} className="text-xs text-ink-600">No tenés permiso para simular en este proyecto.</p>)}
    </div>}

    {/* The foot: the state and, beside it, the way to simulate. A long state sends the button to a second line. */}
    <div className="mt-auto flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 pb-2">
      {/* A second label of the checkbox: a click on the state still selects the card. */}
      <label htmlFor={checkboxId} className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 ${pointer}`}>
        <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold ${
          TONE_CLASSES[simulating ? 'neutral' : view.tone]}`}>
          {simulating ? <Spinner className="h-3.5 w-3.5 shrink-0" /> : <Icon className="h-3.5 w-3.5 shrink-0" />}
          {starting && scenario.status !== 'SIMULATING' ? 'Iniciando simulación…' : view.label}
        </span>
        {view.detail && <span className="text-xs text-ink-500">{view.detail}</span>}
      </label>
      {needsRun && !simulating && <Button size="compact" variant="secondary" className="ml-auto shrink-0" onClick={onSimulate}
        disabled={!!blocked || !scenario.canSimulate} aria-describedby={blocked || !scenario.canSimulate ? reasonId : undefined}>
        {scenario.status === 'OUTDATED' ? 'Volver a simular' : 'Simular ahora'}
      </Button>}
    </div>
  </li>;
}
