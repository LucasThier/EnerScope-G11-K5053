import type { ComparisonResult } from '../../types/comparison';
import {
  BEST_OF_EACH,
  TONE_CLASSES,
  prosConsByScenario,
  relevanceRuleText,
  type DifferenceBase,
  type ProsConsItem,
} from '../../utils/comparison';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

/** The grid of the scenario cards: up to four a row in equal parts, one under the other on a phone. */
const GRID = 'grid grid-cols-[repeat(auto-fit,minmax(max(13rem,calc((100%-2.25rem)/4)),1fr))] items-stretch gap-3';
const GROUP_LABEL = 'text-xs font-medium uppercase tracking-wide text-ink-500';

/**
 * «Ventajas y desventajas»: one column per scenario, as wide and as tall as the others, with the indicators where it is
 * better (a favor) or worse (en contra) by a relevant difference against the chosen base, or, without one, where it is the
 * best or the last. Each item is the neutral name of the indicator, the scenario's value and the signed difference; the
 * thresholds of relevance are in the «i». Indicators without a value or in different currencies are listed apart.
 */
export function ScenarioProsCons({ result, names, slots, base }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; base: DifferenceBase;
}) {
  const all = prosConsByScenario(result, base);
  if (!all.length) return null;
  const against = base === BEST_OF_EACH ? null : names[base];

  return <section aria-labelledby="pros-cons" className="space-y-4">
    <div>
      <div className="relative flex items-start gap-1">
        <h2 id="pros-cons" className={blockHeading}>Ventajas y desventajas</h2>
        <InfoPopover title="Cuándo una diferencia es relevante">{relevanceRuleText(result)}</InfoPopover>
      </div>
      <p className="mt-1 text-sm text-ink-500">
        {against ? `Diferencias contra ${against}.` : 'El mejor y el último de cada indicador, contra el otro extremo.'}
      </p>
    </div>
    <ul className={GRID}>
      {all.map((entry, index) => {
        const id = `pros-cons-${index}`;
        return <li key={entry.evaluationId} className="flex min-w-0">
          <Card className="flex min-w-0 flex-1 flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
              <h3 className={`${subHeading} flex min-w-0 items-start gap-2 break-words`}>
                <SeriesMarker slot={slots[index] ?? index} size={12} className="mt-1.5" />
                <span className="min-w-0">{names[entry.evaluationId]}</span>
              </h3>
              {entry.isBase && <span className={`mt-0.5 shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${TONE_CLASSES.muted}`}>Base</span>}
            </div>
            {entry.isBase ? <p className="text-sm text-ink-500">Es la base: las ventajas y desventajas de los demás se miden contra este escenario.</p> : <>
              <Group id={`${id}-pros`} label="A favor" items={entry.pros} empty="Sin ventajas relevantes" />
              <Group id={`${id}-cons`} label="En contra" items={entry.cons} empty="Sin desventajas relevantes" />
              {entry.notCounted.length > 0 && <ul aria-label="Indicadores que no cuentan" className="mt-auto flex flex-col gap-1 border-t border-ink-100 pt-3">
                {entry.notCounted.map(note => <li key={note.key} className="text-sm text-ink-500">{note.label}: {note.text}</li>)}
              </ul>}
            </>}
          </Card>
        </li>;
      })}
    </ul>
  </section>;
}

function Group({ id, label, items, empty }: { id: string; label: string; items: ProsConsItem[]; empty: string }) {
  return <div>
    <p id={id} className={GROUP_LABEL}>{label}</p>
    {!items.length ? <p className="mt-1 text-sm text-ink-500">{empty}</p>
      : <ul aria-labelledby={id} className="mt-1 flex flex-col divide-y divide-ink-100">
        {items.map(item => <li key={item.key} className="flex flex-col gap-1 py-2">
          <span className="text-sm text-ink-700">{item.label}</span>
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-sm font-semibold text-ink-800 tabular-nums" title={item.valueTitle}>{item.value}</span>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[item.difference.tone]}`}>{item.difference.text}</span>
            <span className="text-sm text-ink-500">{item.against}</span>
          </span>
        </li>)}
      </ul>}
  </div>;
}
