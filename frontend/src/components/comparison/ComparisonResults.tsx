import type { ComparisonResult } from '../../types/comparison';
import {
  differenceBaseOptions,
  DELETED_NOTE,
  deletedCount,
  scenarioNames,
  readingWarnings,
  resultSlots,
  type ScenarioSlots,
} from '../../utils/comparison';
import { Alert } from '../ui/Alert';
import { ComparisonChart } from './ComparisonChart';
import { ComparisonConclusion } from './ComparisonConclusion';
import { DetailedReports } from './DetailedReports';
import { IndicatorLeaders } from './IndicatorLeaders';
import { IndicatorRanges } from './IndicatorRanges';
import { MoreIndicators } from './MoreIndicators';
import { NpvRanking } from './NpvRanking';
import { ScenarioCards } from './ScenarioCards';
import { ScenarioProsCons } from './ScenarioProsCons';
import { ValueChain } from './ValueChain';
import { SelectField } from '../ui/SelectField';
import { useDifferenceBase } from '../../hooks/useDifferenceBase';

/**
 * A comparison result, densest at the bottom (the order of the mockup's proposal A): the compared scenarios, «Diferencias
 * contra», what to read with care, the conclusion, the VAN of each scenario with its range, the leader of each indicator,
 * the pros and cons of each scenario, the range of every other headline indicator, where the value chain loses the most,
 * the yearly evolution, the other economic indicators in a table and the detailed reports (links to the Reportes module,
 * which holds every indicator, the flows of every node, the rounds and the yearly values in tables).
 * Scenarios are compared with each other; «Diferencias contra» only changes what the differences are measured against
 * (screen state: never saved, never in the address). `saved`: the result belongs to a saved comparison (its simulations'
 * state is the one it had when saved). `comparisonId`: the saved comparison the reports open; null for an unsaved result.
 */
export function ComparisonResults({ result, slots: carried, saved, projectId, comparisonId }: {
  result: ComparisonResult; slots?: ScenarioSlots | null; saved: boolean; projectId: string; comparisonId: string | null;
}) {
  const names = scenarioNames(result);
  // The colour of each scenario: the slot it had on the selection screen, or one derived from the order of the comparison.
  const slots = resultSlots(result.scenarios, carried);
  const gone = deletedCount(result);
  // The stale simulation is said on its scenario's card, not here.
  const warnings = readingWarnings(result.warnings);
  const { base, setBase } = useDifferenceBase(result);
  return <div className="space-y-6">
    {gone > 0 && <Alert tone="info">
      <p className="font-semibold">{gone === 1 ? '1 escenario eliminado' : `${gone} escenarios eliminados`}</p>
      <p className="mt-1">Se {DELETED_NOTE} Los marcados «(eliminado)» ya no existen, pero la comparación conserva su simulación.</p>
    </Alert>}

    <ScenarioCards result={result} names={names} slots={slots} saved={saved} base={base} />

    <div className="sm:max-w-xs">
      <SelectField label="Diferencias contra" density="compact" value={base} onChange={event => setBase(event.target.value)}>
        {differenceBaseOptions(result).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </SelectField>
    </div>

    {warnings.length > 0 && <Alert tone="warning">
      <p className="font-semibold">Para leer con cuidado</p>
      <ul className="mt-1 list-disc pl-5">
        {warnings.map(w => <li key={w.code + w.evaluationIds.join()}>{w.message} <span className="text-warn-700">({w.evaluationIds.map(id => names[id]).join(', ')})</span></li>)}
      </ul>
    </Alert>}

    <ComparisonConclusion result={result} names={names} slots={slots} />

    <NpvRanking result={result} names={names} slots={slots} base={base} />

    <IndicatorLeaders result={result} names={names} slots={slots} base={base} />

    <ScenarioProsCons result={result} names={names} slots={slots} base={base} />

    <IndicatorRanges result={result} names={names} slots={slots} base={base} />

    <ValueChain result={result} names={names} slots={slots} />

    <ComparisonChart result={result} names={names} slots={slots} />

    <MoreIndicators result={result} names={names} slots={slots} base={base} />

    <DetailedReports projectId={projectId} comparisonId={comparisonId} result={result} />
  </div>;
}
