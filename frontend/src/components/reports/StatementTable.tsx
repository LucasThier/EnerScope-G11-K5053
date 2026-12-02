import type { RowEmphasis, Statement } from '../../utils/reports';
import { moneyCell } from '../../utils/reports';
import { tableHeaderCellCompact } from '../ui/tableClasses';

/** The weight and fill of each kind of line; the first cell repeats the fill because it stays fixed over the others. */
const ROW_CLASSES: Record<RowEmphasis, { row: string; sticky: string }> = {
  normal: { row: 'text-ink-700', sticky: 'bg-surface font-normal' },
  subtotal: { row: 'bg-ink-50 font-medium text-ink-800', sticky: 'bg-ink-50 font-medium' },
  total: { row: 'border-t-2 border-t-ink-300 bg-brand-50 font-semibold text-ink-800', sticky: 'bg-brand-50 font-semibold' },
  derived: { row: 'text-ink-600', sticky: 'bg-surface font-normal' },
};

const CELL = 'px-3 py-2 text-sm';

/**
 * A statement: one row per line and one column per year, with the line's name fixed on the left while the years scroll
 * inside the table (never the page). Missing values read «—», never zero.
 */
export function StatementTable({ statement, labelledBy }: { statement: Statement; labelledBy: string }) {
  return <div className="mt-4 overflow-x-auto" role="region" aria-labelledby={labelledBy} tabIndex={0}>
    <table className="w-full border-collapse text-right text-sm">
      <thead>
        <tr className="border-y border-ink-200 bg-ink-50">
          <th scope="col" className={`${tableHeaderCellCompact} sticky left-0 z-10 min-w-48 bg-ink-50 pl-6`}>Concepto</th>
          {statement.columns.map(c => <th key={c.period} scope="col" className={`${tableHeaderCellCompact} whitespace-nowrap text-right`}>{c.label}</th>)}
          <th scope="col" className={`${tableHeaderCellCompact} whitespace-nowrap pr-6 text-right`}>Total</th>
        </tr>
      </thead>
      <tbody>
        {statement.rows.map(row => <tr key={row.key} className={`border-b border-ink-100 ${ROW_CLASSES[row.emphasis].row}`}>
          <th scope="row" className={`${CELL} sticky left-0 z-10 pl-6 text-left md:whitespace-nowrap ${ROW_CLASSES[row.emphasis].sticky}`}>{row.label}</th>
          {row.values.map((value, i) => <td key={statement.columns[i].period} className={`${CELL} whitespace-nowrap tabular-nums`}>{moneyCell(value)}</td>)}
          <td className={`${CELL} whitespace-nowrap pr-6 tabular-nums`}>{row.total == null ? '' : moneyCell(row.total)}</td>
        </tr>)}
      </tbody>
    </table>
  </div>;
}
