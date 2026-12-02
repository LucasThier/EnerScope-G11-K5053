import type { ComparisonResult } from '../../types/comparison';
import {
  AT_LIMIT, BOTTLENECKS_HELP, BOTTLENECKS_NONE, BOTTLENECKS_NO_DATA, BOTTLENECKS_NO_NODES, NEAR_LIMIT, bottlenecks, nodeTypeLabel, valueChain,
  type BottleneckNode, type ScenarioBottlenecks,
} from '../../utils/comparison';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

const GROUP_LABEL = 'text-xs font-medium uppercase tracking-wide text-ink-500';

/** Stacked under 1280px like the chain (two a row from 768px, one at 320px); four a row from 1280px. Nothing stretches to a taller neighbour. */
const GRID = 'grid grid-cols-1 items-start gap-2 md:grid-cols-2 xl:grid-cols-4';

/** «Al límite» wears the strong warn tone (border and tint of «Saturado»); «Cerca del límite» the soft one (lighter border, no tint). */
const GROUPS = {
  atLimit: { label: AT_LIMIT, box: 'border-warn-700 bg-warn-50', bar: 'bg-warn-700' },
  nearLimit: { label: NEAR_LIMIT, box: 'border-warn-200 bg-surface', bar: 'bg-warn-700/50' },
};

/**
 * «Potenciales cuellos de botella»: per scenario (same order and colour marker as the chain below), the nodes at 100 % of their
 * capacity or more («Al límite») and the closest ones from 95 % («Cerca del límite»). Plain facts, no advice; what the use of
 * capacity is, and that it is a hint and not a verdict, is in the «i».
 */
export function Bottlenecks({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  if (!result.nodes.length) return null;
  const lanes = bottlenecks(valueChain(result, names));
  return <section aria-labelledby="bottlenecks">
    <Card className="flex flex-col gap-4">
      <div className="relative flex items-start gap-1">
        <h2 id="bottlenecks" className={blockHeading}>Potenciales cuellos de botella</h2>
        <InfoPopover title="Qué es el uso de capacidad">{BOTTLENECKS_HELP}</InfoPopover>
      </div>
      <ul className="flex flex-col divide-y divide-ink-100 border-t border-ink-100">
        {lanes.map((lane, index) => <li key={lane.evaluationId} className="flex flex-col gap-3 py-4 last:pb-0">
          <h3 className={`${subHeading} flex min-w-0 items-start gap-2 break-words`}>
            <SeriesMarker slot={slots[index] ?? index} size={12} className="mt-1.5" />
            <span className="min-w-0">{names[lane.evaluationId]}</span>
          </h3>
          <LaneBody lane={lane} />
        </li>)}
      </ul>
    </Card>
  </section>;
}

function LaneBody({ lane }: { lane: ScenarioBottlenecks }) {
  if (lane.state === 'noData') return <p className="text-sm text-ink-500">{BOTTLENECKS_NO_DATA}</p>;
  if (lane.state === 'noNodes') return <p className="text-sm text-ink-500">{BOTTLENECKS_NO_NODES}</p>;
  if (lane.state === 'none') return <p className="text-sm text-ink-500">{BOTTLENECKS_NONE}</p>;
  return <div className="flex flex-col gap-3">
    {(['atLimit', 'nearLimit'] as const).filter(group => lane[group].length).map(group => <div key={group} className="flex flex-col gap-2">
      <p className={GROUP_LABEL}>{GROUPS[group].label}</p>
      <ul aria-label={GROUPS[group].label} className={GRID}>
        {lane[group].map(node => <li key={node.nodeKey} className="min-w-0"><NodeCard node={node} group={group} /></li>)}
      </ul>
    </div>)}
  </div>;
}

/**
 * One node: its name on up to two lines (whole in the tooltip, with its type), its stage, and its use of capacity with a 4px bar on
 * a 0–100 % scale. The state is written in a chip, so the tone is never the only signal. Every card keeps its name's two lines.
 */
function NodeCard({ node, group }: { node: BottleneckNode; group: keyof typeof GROUPS }) {
  const tone = GROUPS[group];
  const type = node.nodeType ? nodeTypeLabel(node.nodeType) : null;
  return <div title={[node.name, type].filter(Boolean).join('\n')} className={`flex min-w-0 flex-col gap-1 rounded-control border px-2 py-2.5 ${tone.box}`}>
    <p className="line-clamp-2 min-w-0 break-words min-h-8 text-xs font-medium text-ink-800">{node.name}</p>
    <p className="text-xs text-ink-500">{node.stage}</p>
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
      <ScenarioStatusChip label={tone.label} tone="warn" />
      <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-ink-800">{node.text}</span>
    </div>
    <div aria-hidden="true" className="h-1 w-full overflow-hidden rounded-full bg-ink-100">
      <div className={`h-full rounded-full ${tone.bar}`} style={{ width: `${Math.max(0, Math.min(1, node.use)) * 100}%` }} />
    </div>
  </div>;
}
