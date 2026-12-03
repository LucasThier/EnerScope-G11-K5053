import type { ComparisonResult } from '../../types/comparison';
import { TONE_CLASSES, scenarioCardLines, seriesColor, simulationStatusLabel, staleEvaluationIds, type DifferenceBase } from '../../utils/comparison';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

/**
 * One card per compared scenario, each framed (1px border) and softly tinted in its scenario's colour, sharing the width in equal parts (the picker's grid: up to four a row, one under the
 * other on a phone) and all of one height (every row as tall as the tallest card): its colour and shape, its name, the
 * version (unless the name already says it) and simulation it was compared through, and whether that
 * simulation was up to date (a saved comparison whose simulation was up to date shows no chip, only the words for a screen reader, and the stale one keeps its warning). A saved comparison says what was true when it was saved. The scenario chosen in «Diferencias
 * contra» wears a neutral «Base» chip.
 */
export function ScenarioCards({ result, names, slots, saved, base }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; saved: boolean; base?: DifferenceBase;
}) {
  const stale = staleEvaluationIds(result);
  return <section aria-labelledby="compared-scenarios">
    <h2 id="compared-scenarios" className={`${blockHeading} sr-only`}>Escenarios comparados</h2>
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(max(13rem,calc((100%-2.25rem)/4)),1fr))] auto-rows-fr items-stretch gap-3">
      {result.scenarios.map((s, index) => {
        const slot = slots[index] ?? index;
        const color = seriesColor(slot);
        const status = simulationStatusLabel(stale.has(s.evaluationId), saved);
        return <li key={s.evaluationId} className="flex min-w-0">
          <div title={status.visible ? undefined : status.label} className={`flex min-w-0 flex-1 flex-col gap-3 rounded-card border p-6 shadow-raise ${color.border} ${color.tint}`}>
            <div className="min-w-0">
              <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
                <h3 className={`${subHeading} flex min-w-0 items-start gap-2 break-words`}>
                  <SeriesMarker slot={slot} size={12} className="mt-1.5" />
                  <span className="min-w-0">{names[s.evaluationId]}</span>
                </h3>
                {base === s.evaluationId && <span className={`mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES.muted}`}>Base</span>}
              </div>
              <ul className="mt-1 text-sm text-ink-700">
                {scenarioCardLines(s, names[s.evaluationId]).map(line => <li key={line} className="break-words">{line}</li>)}
              </ul>
            </div>
            {status.visible
              ? <ScenarioStatusChip label={status.label} tone={status.tone} hint={status.hint} wrap className="mt-auto w-fit" />
              : <span className="sr-only">{status.label}. {status.hint}</span>}
          </div>
        </li>;
      })}
    </ul>
  </section>;
}
