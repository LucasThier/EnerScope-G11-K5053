import type { ComparisonResult } from '../../types/comparison';
import { byRank, compactMetric, metricRow, rankLabel, seriesColor, statusDetail, statusText } from '../../utils/comparison';
import { Card } from '../ui/Card';

/**
 * Every scenario ranked by the value it creates (VAN). The conclusion above it names the leader; the version, rounds and
 * date of each simulation are on the scenario cards. No scenario is a reference.
 */
export function ExecutiveSummary({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const indexOf = (id: string) => { const i = result.scenarios.findIndex(s => s.evaluationId === id); return slots[i] ?? i; };
  const npvRow = metricRow(result, 'NPV');

  return <Card className="flex flex-col gap-3">
    <p className="text-sm font-semibold text-ink-700">Ranking por valor generado</p>
    <ol className="flex flex-col gap-3">
      {(npvRow ? byRank(npvRow.values) : []).map(cell => {
        const s = result.scenarios.find(x => x.evaluationId === cell.evaluationId)!;
        return <li key={s.evaluationId} className="flex items-start gap-3">
          <span className="w-7 shrink-0 pt-0.5 text-sm font-semibold text-ink-500 tabular-nums">{rankLabel(cell.rank) ?? '—'}</span>
          <span aria-hidden="true" className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${seriesColor(indexOf(s.evaluationId)).bg}`} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="font-medium text-ink-800">{names[s.evaluationId] ?? s.versionName}</span>
              <span className="text-sm font-semibold text-ink-800 tabular-nums" title={cell.value.value == null ? statusDetail(cell.value.status) ?? undefined : undefined}>
                {cell.value.value != null ? compactMetric('CURRENCY', cell.value.value, s.currency) : statusText(cell.value.status)}</span>
            </span>
            {s.bestIn.length > 0 && <span className="block text-xs text-ink-600">Mejor en {s.bestIn.length} indicador{s.bestIn.length === 1 ? '' : 'es'}</span>}
          </span>
        </li>;
      })}
    </ol>
  </Card>;
}
