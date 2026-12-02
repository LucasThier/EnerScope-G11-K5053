import type { ComparisonResult } from '../../types/comparison';
import {
  BEST_OF_EACH,
  SIMULATOR_UNIT_HELP,
  TONE_CLASSES,
  compactMetric,
  formatMetric,
  indicatorRanges,
  rangeLabel,
  statusDetail,
  statusText,
  type DifferenceBase,
  type IndicatorRange,
} from '../../utils/comparison';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { disclosureClasses } from '../ui/disclosureClasses';
import { focusRing } from '../ui/focusClasses';
import { blockHeading } from '../ui/headingClasses';
import { tableBodyCellCompact, tableHeaderCellCompact } from '../ui/tableClasses';
import { RangeAxis, RangeLegend, RangePlot } from './RangePlot';
import { SeriesMarker } from './SeriesMarker';

const GROUPS: { group: IndicatorRange['group']; label: string; help: string | null }[] = [
  { group: 'economic', label: 'Económico', help: null },
  { group: 'operational', label: 'Operativo', help: SIMULATOR_UNIT_HELP },
];

/**
 * «Rango de cada indicador»: the indicators of «Líder por indicador» but the VAN (it has its own box), each in a box like
 * the VAN's: one row per scenario, best first, with its range (P10–P90, median and mean) on a scale of that indicator that
 * holds zero, its mean and its difference against the chosen base. The table under each box holds every figure.
 */
export function IndicatorRanges({ result, names, slots, base }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; base: DifferenceBase;
}) {
  const ranges = indicatorRanges(result, base);
  if (!ranges.length) return null;
  const indexOf = (id: string) => result.scenarios.findIndex(s => s.evaluationId === id);
  const slotOf = (id: string) => slots[indexOf(id)] ?? indexOf(id);
  const currencyOf = (id: string) => result.scenarios.find(s => s.evaluationId === id)?.currency;
  const against = base === BEST_OF_EACH ? 'el mejor' : names[base];

  return <section aria-labelledby="indicator-ranges" className="space-y-4">
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div className="relative flex items-start gap-1">
        <h2 id="indicator-ranges" className={blockHeading}>Rango de cada indicador</h2>
        <InfoPopover title="Cómo se lee">
          En cada indicador los escenarios van del mejor al último, y cada diferencia se mide contra {against}.
        </InfoPopover>
      </div>
      <RangeLegend band={ranges.some(r => r.anyBand)} />
    </div>
    {GROUPS.map(({ group, label, help }) => {
      const ofGroup = ranges.filter(r => r.group === group);
      if (!ofGroup.length) return null;
      return <div key={group} className="space-y-3">
        <div className="relative flex items-center gap-1">
          <p className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
          {help && <InfoPopover title="Unidades del simulador">{help}</InfoPopover>}
        </div>
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          {ofGroup.map(range => <RangeBox key={range.metric} range={range} names={names} slotOf={slotOf} currencyOf={currencyOf} />)}
        </div>
      </div>;
    })}
  </section>;
}

function RangeBox({ range, names, slotOf, currencyOf }: {
  range: IndicatorRange; names: Record<string, string>; slotOf: (id: string) => number; currencyOf: (id: string) => string | null | undefined;
}) {
  const titleId = `range-${range.metric}`;
  const figure = (value: number | null | undefined, id: string) => (value == null ? '—' : formatMetric(range.unit, value, currencyOf(id)));
  return <Card className="flex h-full min-w-0 flex-col gap-3">
    <p id={titleId} className="text-sm font-semibold text-ink-800">{range.label}</p>
    <ol aria-labelledby={titleId} className="flex flex-col divide-y divide-ink-100">
      {range.rows.map(row => {
        const currency = currencyOf(row.evaluationId);
        const slot = slotOf(row.evaluationId);
        return <li key={row.evaluationId} className="flex flex-col gap-1 py-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-start gap-2">
              <SeriesMarker slot={slot} size={12} className="mt-1" />
              <span className="min-w-0 break-words text-sm text-ink-700">{names[row.evaluationId]}</span>
            </span>
            <span className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-1">
              <span className={`tabular-nums ${row.value == null ? 'text-sm text-ink-500' : 'text-sm font-semibold text-ink-800'}`}
                title={row.value == null ? statusDetail(row.status) ?? undefined : formatMetric(range.unit, row.value, currency)}>
                {row.value == null ? statusText(row.status) : compactMetric(range.unit, row.value, currency)}
              </span>
              {row.chip && <span className={`rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[row.chip.tone]}`}>{row.chip.text}</span>}
            </span>
          </div>
          {range.scale && <RangePlot range={row.range} scale={range.scale} slot={slot}
            label={rangeLabel(names[row.evaluationId], row.range, range.unit, currency)} />}
          {row.roundsNote && <span className="text-sm text-ink-500">{row.roundsNote}</span>}
        </li>;
      })}
    </ol>
    {range.scale && <RangeAxis scale={range.scale} unit={range.unit} currency={currencyOf(range.rows[0].evaluationId)} />}
    {range.conditionalNote && <p className="text-sm text-ink-500">{range.conditionalNote}</p>}
    {!range.comparable && <p className="text-sm text-ink-500">No comparable: los escenarios usan monedas distintas y sus valores no se ponen en una escala común.</p>}

    <details className="mt-auto border-t border-ink-100 pt-1">
      <summary className={disclosureClasses}>Ver la tabla de valores</summary>
      {/* A phone scrolls the table inside this region, which takes the focus so a keyboard can scroll it too. */}
      <div role="region" aria-label={`Tabla de valores: ${range.label}`} tabIndex={0} className={`mt-2 overflow-x-auto rounded-control ${focusRing}`}>
        <table className="w-full min-w-[34rem] text-left">
          <thead>
            <tr className="border-b border-ink-200">
              {['Escenario', 'P10', 'Mediana (P50)', 'Media', 'P90', 'Rondas'].map(label =>
                <th key={label} scope="col" className={tableHeaderCellCompact}>{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {range.rows.map(row => <tr key={row.evaluationId} className="border-b border-ink-100 align-top">
              <th scope="row" className={`${tableBodyCellCompact} font-medium text-ink-800`}>{names[row.evaluationId]}</th>
              <td className={`${tableBodyCellCompact} tabular-nums`}>{figure(row.range?.low, row.evaluationId)}</td>
              <td className={`${tableBodyCellCompact} tabular-nums`}>{figure(row.range?.median, row.evaluationId)}</td>
              <td className={`${tableBodyCellCompact} tabular-nums`}>{row.value == null ? statusText(row.status) : figure(row.value, row.evaluationId)}</td>
              <td className={`${tableBodyCellCompact} tabular-nums`}>{figure(row.range?.high, row.evaluationId)}</td>
              <td className={`${tableBodyCellCompact} tabular-nums`}>{row.rounds}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
    </details>
  </Card>;
}
