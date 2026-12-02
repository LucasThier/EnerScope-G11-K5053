import type { ComparisonResult } from '../../types/comparison';
import {
  BEST_OF_EACH,
  NPV_P10,
  NPV_P10_HELP,
  SIMULATOR_UNIT_HELP,
  TONE_CLASSES,
  leaderRows,
  relevanceRuleText,
  type DifferenceBase,
  type LeaderRow,
} from '../../utils/comparison';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { blockHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

const GROUPS: { group: LeaderRow['group']; label: string; help: string | null }[] = [
  { group: 'economic', label: 'Económico', help: null },
  { group: 'operational', label: 'Operativo', help: SIMULATOR_UNIT_HELP },
];

/**
 * «Líder por indicador»: one row per indicator with who is the best, its value and its lead over the base (or over the
 * second). A winner is named only when the difference is relevant; a tie names every winner. The names of the indicators
 * are neutral: the value says who leads.
 */
export function IndicatorLeaders({ result, names, slots, base }: {
  result: ComparisonResult; names: Record<string, string>; slots: number[]; base: DifferenceBase;
}) {
  const rows = leaderRows(result, base);
  if (!rows.length) return null;
  const slotOf = (id: string) => { const i = result.scenarios.findIndex(s => s.evaluationId === id); return slots[i] ?? i; };
  const against = base === BEST_OF_EACH ? 'el segundo' : names[base];

  return <section aria-labelledby="indicator-leaders">
    <Card className="flex flex-col gap-4">
      <div>
        <div className="relative flex items-start gap-1">
          <h2 id="indicator-leaders" className={blockHeading}>Líder por indicador</h2>
          <InfoPopover title="Cuándo una diferencia es relevante">{relevanceRuleText(result)}</InfoPopover>
        </div>
        <p className="mt-1 text-sm text-ink-500">El mejor en cada indicador y su ventaja contra {against}.</p>
      </div>
      {GROUPS.map(({ group, label, help }) => {
        const ofGroup = rows.filter(r => r.group === group);
        if (!ofGroup.length) return null;
        const id = `leaders-${group}`;
        return <div key={group}>
          <div className="relative flex items-center gap-1">
            <p id={id} className="text-xs font-medium uppercase tracking-wide text-ink-500">{label}</p>
            {help && <InfoPopover title="Unidades del simulador">{help}</InfoPopover>}
          </div>
          <ul aria-labelledby={id} className="flex flex-col divide-y divide-ink-100">
            {ofGroup.map(row => <LeaderItem key={row.key} row={row} names={names} slotOf={slotOf} />)}
          </ul>
        </div>;
      })}
    </Card>
  </section>;
}

function LeaderItem({ row, names, slotOf }: { row: LeaderRow; names: Record<string, string>; slotOf: (id: string) => number }) {
  return <li className="grid grid-cols-1 gap-x-4 gap-y-1 py-3 md:grid-cols-[11rem_minmax(0,1fr)_7rem_13rem] lg:grid-cols-[13rem_minmax(0,1fr)_8rem_16rem] md:items-baseline">
    <span className="relative flex items-center gap-1 text-sm font-medium text-ink-700">
      {row.label}
      {row.key === NPV_P10 && <InfoPopover title="VAN en rondas adversas">{NPV_P10_HELP}</InfoPopover>}
    </span>
    {row.kind === 'leader' ? <>
      <span className="flex min-w-0 flex-col gap-1">
        {row.leaders.map(id => <span key={id} className="flex min-w-0 items-start gap-2 text-sm text-ink-800">
          <SeriesMarker slot={slotOf(id)} size={12} className="mt-1" />
          <span className="min-w-0 break-words">{names[id]}</span>
        </span>)}
        {row.leaders.length > 1 && <span className="text-sm text-ink-500">Empatan en el primer lugar</span>}
      </span>
      <span className="text-sm font-semibold text-ink-800 tabular-nums md:text-right" title={row.valueTitle ?? undefined}>{row.value}</span>
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {row.advantage && <>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums ${TONE_CLASSES[row.advantage.tone]}`}>{row.advantage.text}</span>
          {row.advantage.against && <span className="text-sm text-ink-500">{row.advantage.against}</span>}
        </>}
      </span>
    </> : <span className="text-sm text-ink-500 md:col-span-3">{row.text}</span>}
  </li>;
}
