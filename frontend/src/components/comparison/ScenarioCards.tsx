import type { ComparisonResult } from '../../types/comparison';
import { scenarioCardLines, simulationStatusLabel, staleEvaluationIds } from '../../utils/comparison';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { Card } from '../ui/Card';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

/**
 * One card per compared scenario, sharing the width in equal parts (the picker's grid: up to four a row, one under the
 * other on a phone): its colour and shape, its name, the version and simulation it was compared through, and whether that
 * simulation was up to date. A saved comparison says what was true when it was saved.
 */
export function ScenarioCards({ result, names, slots, saved }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; saved: boolean;
}) {
  const stale = staleEvaluationIds(result);
  return <section aria-labelledby="compared-scenarios">
    <h2 id="compared-scenarios" className={`${blockHeading} sr-only`}>Escenarios comparados</h2>
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(max(13rem,calc((100%-2.25rem)/4)),1fr))] items-stretch gap-3">
      {result.scenarios.map((s, index) => {
        const slot = slots[index] ?? index;
        const status = simulationStatusLabel(stale.has(s.evaluationId), saved);
        return <li key={s.evaluationId} className="flex min-w-0">
          <Card className="flex min-w-0 flex-1 flex-col gap-3">
            <div className="min-w-0">
              <h3 className={`${subHeading} flex items-start gap-2 break-words`}>
                <SeriesMarker slot={slot} size={12} className="mt-1.5" />
                <span className="min-w-0">{names[s.evaluationId]}</span>
              </h3>
              <ul className="mt-1 text-sm text-ink-700">
                {scenarioCardLines(s).map(line => <li key={line} className="break-words">{line}</li>)}
              </ul>
            </div>
            <ScenarioStatusChip label={status.label} tone={status.tone} hint={status.hint} wrap className="mt-auto w-fit" />
          </Card>
        </li>;
      })}
    </ul>
  </section>;
}
