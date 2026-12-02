import { useEffect, useState } from 'react';
import { scenariosApi } from '../../api/scenarios';
import { getErrorMessage } from '../../api/errors';
import { LATEST_SIMULATION_LABEL, STALE_EVALUATION_NOTICE, simulationOptions, type SimulationOption } from '../../utils/comparison';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/SelectField';

interface Props {
  projectId: string;
  scenarioId: string;
  scenarioName: string;
  /** Changes when the history may have: the latest simulation or the scenario's status. */
  refreshKey: string;
  /** The chosen evaluation; undefined for «Última». */
  value: string | undefined;
  onChange: (evaluationId: string | undefined) => void;
}

/**
 * Which saved simulation of a selected scenario is compared. Its history is read only for the cards that are selected
 * (each entry carries a whole saved result). Without it, «Última» still works.
 */
export function SimulationChoice({ projectId, scenarioId, scenarioName, refreshKey, value, onChange }: Props) {
  const [options, setOptions] = useState<SimulationOption[] | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    scenariosApi.evaluations(projectId, scenarioId)
      .then(evaluations => { if (!cancelled) { setOptions(simulationOptions(evaluations)); setError(''); } })
      .catch(failure => { if (!cancelled) setError(getErrorMessage(failure, 'No se pudo cargar el historial de simulaciones.')); });
    return () => { cancelled = true; };
  }, [projectId, scenarioId, refreshKey, attempt]);

  const chosen = options?.find(option => option.id === value);
  // A choice that came with the link may not be in the history any more: the selector would read «Última» while the
  // comparison still named it. Not while the history is being read again, nor after it failed.
  const gone = !!value && !!options && !chosen && !error;
  useEffect(() => {
    if (gone) onChange(undefined);
  }, [gone, onChange]);
  return <div className="flex flex-col gap-2 px-3 pb-1.5">
    <SelectField density="compact" label="Simulación a comparar" aria-label={`Simulación a comparar de ${scenarioName}`}
      value={chosen ? chosen.id : ''} disabled={!options}
      onChange={event => onChange(event.target.value || undefined)}>
      <option value="">{LATEST_SIMULATION_LABEL}</option>
      {options?.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
    </SelectField>
    {error && <p className="text-xs text-danger-700">{error}{' '}
      <Button variant="secondary" size="compact" onClick={() => setAttempt(n => n + 1)}
        aria-label={`Reintentar el historial de ${scenarioName}`}>Reintentar</Button></p>}
    {chosen?.outdated && <p role="status" className="rounded-control border border-warn-200 bg-warn-50 px-2 py-1 text-xs text-warn-800">
      {STALE_EVALUATION_NOTICE}</p>}
  </div>;
}

/**
 * The selector of a card that is not chosen yet: the same control, disabled and reading «Última», without reading the
 * history (each entry carries a whole saved result, so that stays for the chosen cards). It takes exactly the room of
 * the live one, so a box has the same height chosen or not and has no empty strip where the selector will be.
 */
export function SimulationChoicePreview({ scenarioName }: { scenarioName: string }) {
  return <div className="flex flex-col gap-2 px-3 pb-1.5">
    <SelectField density="compact" label="Simulación a comparar" aria-label={`Simulación a comparar de ${scenarioName}`}
      value="" disabled onChange={() => undefined}>
      <option value="">{LATEST_SIMULATION_LABEL}</option>
    </SelectField>
  </div>;
}
