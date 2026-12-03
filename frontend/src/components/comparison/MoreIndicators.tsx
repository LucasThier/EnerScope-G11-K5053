import type { ComparisonResult } from '../../types/comparison';
import { BEST_OF_EACH, TONE_CLASSES, moreIndicators, type DifferenceBase } from '../../utils/comparison';
import { Card } from '../ui/Card';
import { focusRing } from '../ui/focusClasses';
import { blockHeading } from '../ui/headingClasses';
import { tableBodyCellCompact, tableHeaderCellCompact } from '../ui/tableClasses';
import { SeriesMarker } from './SeriesMarker';

/**
 * «Más indicadores económicos»: ROI, ROE, recupero descontado, OPEX, ingresos y flujo neto in one compact table, one row per
 * scenario (eight scenarios grow down, not sideways), with each value and its difference against the chosen base.
 */
export function MoreIndicators({ result, names, slots, base }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; base: DifferenceBase;
}) {
  const table = moreIndicators(result, base);
  if (!table.columns.length) return null;
  const against = base === BEST_OF_EACH ? 'el mejor' : names[base];

  return <section aria-labelledby="more-economic">
    <Card className="flex flex-col gap-4">
      <div>
        <h2 id="more-economic" className={blockHeading}>Más indicadores económicos</h2>
        <p className="mt-1 text-sm text-ink-500">Diferencias contra {against}.</p>
      </div>
      {/* A narrow screen scrolls the table inside this region, which takes the focus so a keyboard can scroll it too. */}
      <div role="region" aria-label="Tabla de más indicadores económicos" tabIndex={0} className={`overflow-x-auto rounded-control ${focusRing}`}>
        <table className="w-full min-w-[52rem] text-left">
          <thead>
            <tr className="border-b border-ink-200">
              <th scope="col" className={`${tableHeaderCellCompact} align-bottom`}>Escenario</th>
              {table.columns.map(column => <th key={column.metric} scope="col" className={`${tableHeaderCellCompact} align-bottom`}>{column.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => <tr key={row.evaluationId} className="border-b border-ink-100 align-top">
              <th scope="row" className={`${tableBodyCellCompact} font-medium text-ink-800`}>
                <span className="flex items-start gap-2">
                  <SeriesMarker slot={slots[index] ?? index} size={12} className="mt-1" />
                  <span className="min-w-0 break-words">{names[row.evaluationId]}</span>
                </span>
              </th>
              {row.cells.map(cell => <td key={cell.metric} className={tableBodyCellCompact}>
                <span className="flex flex-col items-start gap-1">
                  <span className={`whitespace-nowrap tabular-nums ${cell.missing ? 'text-ink-500' : 'font-semibold text-ink-800'}`} title={cell.title ?? undefined}>{cell.text}</span>
                  {cell.chip && <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[cell.chip.tone]}`}>{cell.chip.text}</span>}
                  {cell.note && <span className="text-ink-500">{cell.note}</span>}
                </span>
              </td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
    </Card>
  </section>;
}
