import type { ComparisonResult } from '../../types/comparison';
import { NO_OVERALL_WINNER, conclusion, seriesColor, type ConclusionFigure } from '../../utils/comparison';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { CheckIcon } from '../ui/icons';
import { blockHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

const LABEL_CAPS = 'text-xs font-medium uppercase tracking-wide text-ink-500';

/**
 * The first reading of a result: the scenario with the highest VAN and three equal boxes (VAN with the margin over the
 * second, TIR and recupero with their position). The winner wears a «Mejor por VAN» chip and its colour on the border of
 * the VAN box only (the chip and its name say it too: the colour is never the only signal). A tie at the top names no
 * winner and takes no scenario's colour, but keeps the three boxes. No scenario is a reference, and no indicator is
 * weighed against another.
 */
export function ComparisonConclusion({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const view = conclusion(result, names);
  const slotOf = (id: string) => { const i = result.scenarios.findIndex(s => s.evaluationId === id); return slots[i] ?? i; };
  const winner = view.kind === 'winner' ? view.evaluationIds[0] : null;

  return <section aria-labelledby="comparison-conclusion">
    <div className="rounded-card border border-ink-100 bg-surface p-6 shadow-raise">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className={LABEL_CAPS}>Conclusión</p>
        {winner && <ScenarioStatusChip label="Mejor por VAN" tone="good" icon={<CheckIcon className="h-3.5 w-3.5 shrink-0" />} />}
      </div>
      {view.kind === 'none' && <h2 id="comparison-conclusion" className={`${blockHeading} mt-1`}>
        No hay un valor económico (VAN) comparable entre estos escenarios.</h2>}
      {winner && <h2 id="comparison-conclusion" className={`${blockHeading} mt-1 flex items-start gap-2 break-words`}>
        <SeriesMarker slot={slotOf(winner)} size={12} className="mt-2" />
        <span className="min-w-0">{names[winner]}</span>
      </h2>}
      {view.kind === 'tie' && <h2 id="comparison-conclusion" className={`${blockHeading} mt-1 break-words`}>
        Empate en el primer lugar por VAN</h2>}
      {view.npv && <dl className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Figure label="Valor que genera (VAN)" figure={view.npv} border={winner ? seriesColor(slotOf(winner)).border : undefined} />
        {view.irr && <Figure label="Rentabilidad anual (TIR)" figure={view.irr} />}
        {view.payback && <Figure label="Recupera la inversión en" figure={view.payback} />}
      </dl>}
      <p className="mt-4 text-sm text-ink-500">{NO_OVERALL_WINNER}</p>
    </div>
  </section>;
}

/** One box: the same size, surface and 1px border for the three; only the winner's VAN box changes the border's colour. */
function Figure({ label, figure, border = 'border-ink-100' }: { label: string; figure: ConclusionFigure; border?: string }) {
  return <div className={`flex min-w-0 flex-col rounded-control border bg-surface px-4 py-3 ${border}`}>
    <dt className="text-sm text-ink-500">{label}</dt>
    <dd className="break-words text-2xl font-semibold text-ink-800 tabular-nums" title={figure.title ?? undefined}>{figure.value}</dd>
    {figure.detail && <dd className="mt-1 break-words text-sm text-ink-700">{figure.detail}</dd>}
  </div>;
}
