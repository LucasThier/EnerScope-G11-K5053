import type { ComparableScenario } from '../../types/comparison';
import { COMPARISON_NAME_MAX, MAX_SCENARIOS, MIN_SCENARIOS, defaultComparisonName, scenarioLabel, selectionCheck, seriesColor, type ScenarioSlots, type SimulationChoices } from '../../utils/comparison';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { TextField } from '../ui/TextField';
import { CloseIcon } from '../ui/icons';
import { IconButton } from '../ui/IconButton';
import { blockHeading } from '../ui/headingClasses';

interface SelectionPanelProps {
  selected: ComparableScenario[];
  /** The colour slot of each chosen scenario (the same map the result reads). */
  slots: ScenarioSlots;
  /** Scenarios whose simulation is being submitted right now. */
  starting: Record<string, boolean>;
  /** The simulation chosen per scenario; the rest are compared through their latest one. */
  choices: SimulationChoices;
  comparing: boolean;
  /** The name typed for the comparison; blank means the backend's default. Only saved comparisons are named. */
  name: string;
  onNameChange: (name: string) => void;
  nameable: boolean;
  onRemove: (scenarioId: string) => void;
  onSimulatePending: (scenarios: ComparableScenario[]) => void;
  onCompare: () => void;
}

/** "Tu comparación": the chosen scenarios in order, what is still missing and the Compare button. */
export function SelectionPanel({ selected, slots, starting, choices, comparing, name, onNameChange, nameable, onRemove, onSimulatePending, onCompare }: SelectionPanelProps) {
  const check = selectionCheck(selected.map(s => starting[s.scenarioId] ? { ...s, status: 'SIMULATING' as const } : s), choices);
  return <Card className="flex flex-col gap-4">
    <div>
      <h2 className={blockHeading}>Tu comparación</h2>
      <p className="mt-1 text-sm text-ink-500">
        {selected.length ? `${selected.length} de hasta ${MAX_SCENARIOS} escenarios, comparados entre sí.`
          : `Elegí entre ${MIN_SCENARIOS} y ${MAX_SCENARIOS} escenarios de la lista.`}
      </p>
    </div>

    {selected.length > 0 && <ol className="flex flex-col gap-2">
      {selected.map((scenario, index) => <li key={scenario.scenarioId}
        className="flex items-center gap-3 rounded-control border border-ink-100 bg-surface px-3 py-2">
        <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-full ${seriesColor(slots[scenario.scenarioId] ?? index).bg}`} />
        <span className="min-w-0 flex-1">
          {/* Names are free text: they wrap, also without a space to break at, and are never cut with «…». */}
          <span className="block wrap-anywhere text-sm font-semibold text-ink-800">{scenario.scenarioName}</span>
          <span className="block wrap-anywhere text-sm leading-5 text-ink-600">Versión: {scenario.versionName}</span>
          {scenario.status === 'SIMULATING' || starting[scenario.scenarioId]
            ? <span className="block wrap-anywhere text-xs text-danger-700">Simulando</span>
            : choices[scenario.scenarioId] ? <span className="block wrap-anywhere text-xs text-ink-500">Con una simulación del historial</span>
            : scenario.status !== 'UP_TO_DATE' && <span className="block wrap-anywhere text-xs text-danger-700">Falta simular</span>}
        </span>
        <IconButton label={`Quitar ${scenarioLabel(scenario)}`} onClick={() => onRemove(scenario.scenarioId)}
          className="-my-1.5 -mr-2">
          <CloseIcon className="h-4 w-4" />
        </IconButton>
      </li>)}
    </ol>}

    {check.toSimulate.length > 0 && <Button variant="secondary" onClick={() => onSimulatePending(check.toSimulate)}>
      Simular {check.toSimulate.length === 1 ? 'el escenario pendiente' : `los ${check.toSimulate.length} escenarios pendientes`}
    </Button>}
    {check.blocked.length > 0 && <p className="break-words text-xs text-ink-600">
      {check.blocked.map(scenarioLabel).join(', ')} no se {check.blocked.length === 1 ? 'puede' : 'pueden'} simular
      desde acá: revisá el motivo en cada escenario o tus permisos.
    </p>}

    {nameable && <TextField label="Nombre de la comparación" value={name} maxLength={COMPARISON_NAME_MAX} density="dense"
      placeholder={selected.length >= MIN_SCENARIOS ? defaultComparisonName(selected) : undefined}
      onChange={event => onNameChange(event.target.value)}
      onKeyDown={event => { if (event.key === 'Enter' && check.canCompare && !comparing) { event.preventDefault(); onCompare(); } }} />}

    <div className="flex flex-col gap-2">
      <Button className="w-full" onClick={onCompare} loading={comparing} disabled={!check.canCompare}>Comparar escenarios</Button>
      {check.reason && <p className="text-center text-xs text-ink-500" role="status">{check.reason}</p>}
    </div>
  </Card>;
}
