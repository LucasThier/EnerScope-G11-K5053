import { sectionLabels, sections, type Section } from '../../utils/economicDraft';
import { Alert } from '../ui/Alert';

interface Missing { section: string; message: string; severity: string }

/** What a simulation refused with 400 `SCENARIO_INCOMPLETE` is missing (`getScenarioIncomplete`): only what blocks it. */
export function ScenarioIncompleteAlert({ missing }: { missing: Missing[] }) {
  return <Alert tone="warning"><p className="font-semibold">No se puede simular: la configuración está incompleta.</p>
    <ul className="mt-1 list-disc space-y-1 pl-5">{missing.filter(m => m.severity === 'ERROR').map((m, i) => <li key={i}>
      {(sections as readonly string[]).includes(m.section) ? sectionLabels[m.section as Section] + ': ' : ''}{m.message}</li>)}</ul>
    <p className="mt-1">Completala en Configuración del escenario y volvé a intentar.</p></Alert>;
}
