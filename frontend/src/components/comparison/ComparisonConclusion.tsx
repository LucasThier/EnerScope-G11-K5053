import type { ComparisonResult } from '../../types/comparison';
import { NO_OVERALL_WINNER, conclusion, seriesColor, type ConclusionFigure } from '../../utils/comparison';
import { blockHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

/**
 * The first reading of a result: the scenario with the highest VAN, on its own colour, with three equal boxes (VAN with the
 * margin over the second, TIR and recupero with their position). A tie at the top names no winner. No scenario is a
 * reference, and no indicator is weighed against another.
 */
export function ComparisonConclusion({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const view = conclusion(result, names);
  const slotOf = (id: string) => { const i = result.scenarios.findIndex(s => s.evaluationId === id); return slots[i] ?? i; };
  const winner = view.kind === 'winner' ? view.evaluationIds[0] : null;
  // The winner's card wears its colour as a chosen box of the picker does (ScenarioTile): border and tint, nothing else.
  const surface = winner ? `${seriesColor(slotOf(winner)).border} ${seriesColor(slotOf(winner)).tint}` : 'border-ink-100 bg-surface';

  return <section aria-labelledby="comparison-conclusion">
    <div className={`rounded-card border p-6 shadow-raise ${surface}`}>
      <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Conclusión</p>
      {view.kind === 'none' && <h2 id="comparison-conclusion" className={`${blockHeading} mt-1`}>
        No hay un valor económico (VAN) comparable entre estos escenarios.</h2>}
      {winner && <h2 id="comparison-conclusion" className={`${blockHeading} mt-1 flex items-start gap-2 break-words`}>
        <SeriesMarker slot={slotOf(winner)} size={12} className="mt-2" />
        <span className="min-w-0">{names[winner]}</span>
      </h2>}
      {view.kind === 'tie' && <h2 id="comparison-conclusion" className={`${blockHeading} mt-1 break-words`}>
        Empate en el primer lugar por VAN</h2>}
      {view.npv && <dl className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Figure label="Valor que genera (VAN)" figure={view.npv} />
        {view.irr && <Figure label="Rentabilidad anual (TIR)" figure={view.irr} />}
        {view.payback && <Figure label="Recupera la inversión en" figure={view.payback} />}
      </dl>}
      <p className="mt-4 text-sm text-ink-500">{NO_OVERALL_WINNER}</p>
    </div>
  </section>;
}

function Figure({ label, figure }: { label: string; figure: ConclusionFigure }) {
  return <div className="flex min-w-0 flex-col rounded-control bg-ink-50 px-4 py-3">
    <dt className="text-sm text-ink-500">{label}</dt>
    <dd className="break-words text-2xl font-semibold text-ink-800 tabular-nums" title={figure.title ?? undefined}>{figure.value}</dd>
    {figure.detail && <dd className="mt-1 break-words text-sm text-ink-700">{figure.detail}</dd>}
  </div>;
}
