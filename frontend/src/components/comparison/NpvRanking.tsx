import type { ComparisonResult } from '../../types/comparison';
import {
  BEST_OF_EACH,
  TONE_CLASSES,
  bestCountText,
  compactMetric,
  formatMetric,
  npvRangeLabel,
  npvRanking,
  relevanceRuleText,
  seriesShapePath,
  statusDetail,
  statusText,
  type DifferenceBase,
  type RangeScale,
} from '../../utils/comparison';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { disclosureClasses } from '../ui/disclosureClasses';
import { focusRing } from '../ui/focusClasses';
import { blockHeading } from '../ui/headingClasses';
import { tableBodyCellCompact, tableHeaderCellCompact } from '../ui/tableClasses';
import { RangePlot } from './RangePlot';
import { SeriesMarker } from './SeriesMarker';

/**
 * Position, name, range and value share these columns on a wide screen; on a phone the range and the value go under the
 * name. Every column but the range has a fixed width, so the ranges of all rows (and the axis) line up on one scale.
 */
const ROW_GRID = 'grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 md:grid-cols-[2rem_11rem_minmax(0,1fr)_10rem] lg:grid-cols-[2rem_13rem_minmax(0,1fr)_11rem]';
const PLOT_CELL = 'col-span-2 md:col-span-1 md:col-start-3';

/**
 * «Valor que genera (VAN)»: every scenario by its mean VAN, best first. Each row has its position, how many indicators it
 * is relevantly the best in, its range (P10–P90, median and mean) on a scale shared by all and with zero, and its mean
 * with the difference against the chosen base (the best, when none is chosen). The table under it holds every figure.
 */
export function NpvRanking({ result, names, slots, base }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; base: DifferenceBase;
}) {
  const view = npvRanking(result, base);
  if (!view.rows.length) return null;
  const indexOf = (id: string) => result.scenarios.findIndex(s => s.evaluationId === id);
  const slotOf = (id: string) => slots[indexOf(id)] ?? indexOf(id);
  const currencyOf = (id: string) => result.scenarios.find(s => s.evaluationId === id)?.currency;
  const against = base === BEST_OF_EACH ? 'el mejor' : names[base];

  return <section aria-labelledby="npv-ranking">
    <Card className="flex flex-col gap-4">
      <div>
        <div className="relative flex items-start gap-1">
          <h2 id="npv-ranking" className={blockHeading}>Valor que genera (VAN)</h2>
          <InfoPopover title="Cuándo una diferencia es relevante">{relevanceRuleText(result)}</InfoPopover>
        </div>
        <p className="mt-1 text-sm text-ink-500">Ordenados por VAN medio. Diferencias contra {against}.</p>
      </div>

      <ol className="flex flex-col divide-y divide-ink-100">
        {view.rows.map(row => {
          const slot = slotOf(row.evaluationId);
          const currency = currencyOf(row.evaluationId);
          return <li key={row.evaluationId} className={`${ROW_GRID} gap-y-2 py-3 md:items-center`}>
            <span className="pt-0.5 text-sm font-semibold text-ink-500 tabular-nums md:pt-0">{row.position ?? '—'}</span>
            <span className="flex min-w-0 items-start gap-2">
              <SeriesMarker slot={slot} size={12} className="mt-1" />
              <span className="min-w-0">
                <span className="block break-words text-sm font-medium text-ink-800">{names[row.evaluationId]}</span>
                <span className="block text-sm text-ink-500">{bestCountText(row.bestCount)}</span>
              </span>
            </span>
            {view.scale && <div className={PLOT_CELL}>
              <RangePlot range={row.range} scale={view.scale} slot={slot} label={npvRangeLabel(names[row.evaluationId], row.range, currency)} />
            </div>}
            <span className="col-span-2 flex flex-wrap items-baseline gap-x-2 gap-y-1 md:col-span-1 md:flex-col md:items-end md:text-right">
              <span className={`tabular-nums ${row.value == null ? 'text-sm text-ink-500' : 'text-lg font-semibold text-ink-800'}`}
                title={row.value == null ? statusDetail(row.status) ?? undefined : formatMetric('CURRENCY', row.value, currency)}>
                {row.value == null ? statusText(row.status) : compactMetric('CURRENCY', row.value, currency)}
              </span>
              {row.chip && <span className={`rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[row.chip.tone]}`}>{row.chip.text}</span>}
              {row.singleRound && <span className="text-sm text-ink-500">Sin variación: una sola ronda</span>}
              {row.roundsNote && <span className="text-sm text-ink-500">{row.roundsNote}</span>}
            </span>
          </li>;
        })}
      </ol>

      {view.scale && <Axis scale={view.scale} currency={currencyOf(view.rows[0].evaluationId)} />}
      {!view.comparable && <p className="text-sm text-ink-500">Los escenarios usan monedas distintas: sus valores no se ponen en una escala común.</p>}
      {view.scale && <Legend band={view.anyBand} />}

      <details className="border-t border-ink-100 pt-1">
        <summary className={disclosureClasses}>Ver la tabla de valores</summary>
        {/* A phone scrolls the table inside this region, which takes the focus so a keyboard can scroll it too. */}
        <div role="region" aria-label="Tabla de valores del VAN" tabIndex={0} className={`mt-2 overflow-x-auto rounded-control ${focusRing}`}>
          <table className="w-full min-w-[34rem] text-left">
            <thead>
              <tr className="border-b border-ink-200">
                {['Escenario', 'P10', 'Mediana (P50)', 'Media', 'P90', 'Rondas'].map(label =>
                  <th key={label} scope="col" className={tableHeaderCellCompact}>{label}</th>)}
              </tr>
            </thead>
            <tbody>
              {view.rows.map(row => {
                const currency = currencyOf(row.evaluationId);
                const cell = result.metrics.find(m => m.metric === 'NPV')!.values.find(c => c.evaluationId === row.evaluationId)!;
                const money = (value: number | null | undefined) => (value == null ? '—' : formatMetric('CURRENCY', value, currency));
                return <tr key={row.evaluationId} className="border-b border-ink-100 align-top">
                  <th scope="row" className={`${tableBodyCellCompact} font-medium text-ink-800`}>{names[row.evaluationId]}</th>
                  <td className={`${tableBodyCellCompact} tabular-nums`}>{money(row.range?.low)}</td>
                  <td className={`${tableBodyCellCompact} tabular-nums`}>{money(row.range?.median)}</td>
                  <td className={`${tableBodyCellCompact} tabular-nums`}>{row.value == null ? statusText(row.status) : money(row.value)}</td>
                  <td className={`${tableBodyCellCompact} tabular-nums`}>{money(row.range?.high)}</td>
                  <td className={`${tableBodyCellCompact} tabular-nums`}>{row.singleRound ? '1 (sin variación)'
                    : cell.value.availableRounds < cell.value.totalRounds ? `${cell.value.availableRounds} de ${cell.value.totalRounds}` : cell.value.totalRounds}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  </section>;
}

/** The ends of the shared scale and its zero, under the ranges' column. The zero's label is left out near an end. */
function Axis({ scale, currency }: { scale: RangeScale; currency?: string | null }) {
  const showZero = scale.min < 0 && scale.max > 0 && scale.zero > 0.2 && scale.zero < 0.8;
  return <div aria-hidden="true" className={`${ROW_GRID} -mt-2`}>
    <div className={`${PLOT_CELL} relative mx-2 h-4 text-xs text-ink-500 tabular-nums`}>
      <span className="absolute left-0">{compactMetric('CURRENCY', scale.min, currency)}</span>
      {showZero && <span className="absolute -translate-x-1/2" style={{ left: `${scale.zero * 100}%` }}>0</span>}
      <span className="absolute right-0">{compactMetric('CURRENCY', scale.max, currency)}</span>
    </div>
  </div>;
}

/** What each mark means. The band and the median are named only when some scenario has them. */
function Legend({ band }: { band: boolean }) {
  return <ul aria-label="Referencias del gráfico" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-500">
    {band && <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2.5 w-5 rounded-full bg-ink-500 opacity-40" />Banda: de P10 a P90 (8 de cada 10 rondas)</li>}
    {band && <li className="flex items-center gap-1.5">
      <span aria-hidden="true" className="h-3.5 w-0.5 rounded-full bg-ink-800" />Línea: mediana</li>}
    <li className="flex items-center gap-1.5">
      <svg aria-hidden="true" width={12} height={12} viewBox="0 0 12 12" className="fill-ink-500"><path d={seriesShapePath(0)} /></svg>
      Forma del escenario: media</li>
    <li className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3.5 w-px bg-ink-400" />Cero</li>
  </ul>;
}
