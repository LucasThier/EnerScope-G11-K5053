import type { ComparisonResult } from '../../types/comparison';
import type { NodeType } from '../../types/diagram';
import { useTheme } from '../../hooks/useTheme';
import {
  CAPACITY, CAPACITY_NO_DATA_HELP, CHAIN_HELP, CHAIN_STAGES, SATURATED, TOP_LOSS, emptyStageText, nodeTypeLabel, valueChain, type ChainNode,
} from '../../utils/comparison';
import { specForType, verticalColor } from '../editor/nodeCatalog';
import { NodeIcon } from '../editor/nodeIcons';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { Card } from '../ui/Card';
import { InfoPopover } from '../ui/InfoPopover';
import { blockHeading, subHeading } from '../ui/headingClasses';
import { SeriesMarker } from './SeriesMarker';

const GROUP_LABEL = 'text-xs font-medium uppercase tracking-wide text-ink-500';

/**
 * From 1280px the eight stages are eight columns, aligned in every scenario (their names on one row above); below it each
 * scenario lists its stages one under the other (two a row from 768px), each with its name. Nothing scrolls sideways.
 * Every cell is only as tall as what it holds (`items-start`): nothing stretches to the tallest cell of its row.
 */
const STAGE_GRID = 'grid grid-cols-1 items-start gap-2 md:grid-cols-2 xl:grid-cols-8';

/**
 * The one minimum height of a node box and of an empty stage, fixed per layout: below 1280px the box is wide and its
 * figures sit beside their labels (178px measured, 180px); from 1280px, a column of eight, the chips, the figures and
 * the caption take two lines each (274px measured at 1280px, 276px). Every box and every empty stage of a layout is this tall.
 * tests/comparisonResult-browser.mjs checks it.
 */
const NODE_MIN_HEIGHT = 'min-h-45 xl:min-h-69';

/**
 * «Dónde se limita la cadena de valor»: one row per scenario and one column per stage. Each node is a box with the
 * colour and icon of its group of the value chain (the editor's), its name, «Pérdida» (losses over input, the mean
 * of the rounds, with a bar on one scale for the whole comparison) and «Capacidad» (input over the most it could take
 * in; «No aplica» for types without a throughput limit, «Sin dato» for simulations saved before it existed). The one
 * that loses the most in its scenario wears «Mayor pérdida» and a darker border; one that uses 95 % or more of its
 * capacity, «Saturado» and the warn border and tint. A stage without nodes keeps its place with a dashed «No tiene …».
 * How to read it is in the «i». The phase 2a decisions are in docs/considerations.md.
 */
export function ValueChain({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const { resolved } = useTheme();
  const lanes = valueChain(result, names);
  const colourOf = (type: string | null) => verticalColor(resolved, type ? specForType(type as NodeType)?.vertical : undefined);

  return <section aria-labelledby="value-chain">
    <Card className="flex flex-col gap-4">
      <div className="relative flex items-start gap-1">
        <h2 id="value-chain" className={blockHeading}>Dónde se limita la cadena de valor</h2>
        <InfoPopover title="Cómo se calculan la pérdida y la capacidad">{CHAIN_HELP}</InfoPopover>
      </div>

      {!result.nodes.length ? <p className="text-sm text-ink-500">Las simulaciones no guardan los flujos por nodo.</p> : <>
        {/* The stage names, once above every row, when the stages are columns; each stage also names itself for a screen reader. */}
        <div aria-hidden="true" className={`hidden ${STAGE_GRID} xl:grid`}>
          {CHAIN_STAGES.map(stage => <p key={stage.id} className={GROUP_LABEL}>{stage.label}</p>)}
        </div>
        <ul className="flex flex-col divide-y divide-ink-100 border-t border-ink-100 xl:border-t-0">
          {lanes.map((lane, index) => {
            const name = names[lane.evaluationId];
            const nodeBox = (node: ChainNode) => <NodeBox key={node.nodeKey} node={node} colour={colourOf(node.nodeType)} />;
            return <li key={lane.evaluationId} className="flex flex-col gap-3 py-4 xl:first:pt-0">
              <div>
                <h3 className={`${subHeading} flex min-w-0 items-start gap-2 break-words`}>
                  <SeriesMarker slot={slots[index] ?? index} size={12} className="mt-1.5" />
                  <span className="min-w-0">{name}</span>
                </h3>
                <p className="mt-1 text-sm text-ink-500">{lane.summary}</p>
                {lane.capacityNoData && <p className="mt-1 text-sm text-ink-500">{CAPACITY_NO_DATA_HELP}</p>}
              </div>
              <ol aria-label={`Etapas de ${name}`} className={STAGE_GRID}>
                {lane.stages.map(stage => <li key={stage.id} className="flex min-w-0 flex-col gap-2">
                  <p className={`${GROUP_LABEL} xl:sr-only`}>{stage.label}</p>
                  {stage.nodes.length ? stage.nodes.map(nodeBox)
                    : <p className={`${NODE_MIN_HEIGHT} flex items-center justify-center rounded-control border border-dashed border-ink-200 p-3 text-center text-sm text-ink-500`}>
                      {emptyStageText(stage.label)}
                    </p>}
                </li>)}
              </ol>
              {lane.unstaged.length > 0 && <div className="flex flex-col gap-2">
                <p className={GROUP_LABEL}>Otros nodos</p>
                <div className={STAGE_GRID}>{lane.unstaged.map(nodeBox)}</div>
              </div>}
            </li>;
          })}
        </ul>
      </>}
    </Card>
  </section>;
}

/**
 * One node: its group's colour and icon (never the only signal: its type is the icon's accessible name and, with the full
 * name and which scenarios have it, the box's tooltip), its name on up to two lines, its loss with a bar and its capacity,
 * and, when it is in some chains only, a short caption.
 *
 * The box is the same size whatever its figures say: both chips always take their place (the one that does not apply
 * is invisible, so it is neither seen nor read), the name keeps two lines, the caption one, and the figures sit beside
 * their label or under it depending only on the width of the box (a container query), never on the length of the value.
 */
function NodeBox({ node, colour }: { node: ChainNode; colour: string }) {
  const type = nodeTypeLabel(node.nodeType);
  const spec = node.nodeType ? specForType(node.nodeType as NodeType) : undefined;
  const tooltip = [node.name, type, node.partial].filter(Boolean).join('\n');
  // «Saturado» wears the warn border and tint; «Mayor pérdida» alone, the darker border. With both, the warn one (both chips show).
  const state = node.capacity.saturated ? 'border-warn-700 bg-warn-50' : node.topLoss ? 'border-ink-800 bg-surface' : 'border-ink-200 bg-surface';
  return <div title={tooltip} className={`@container ${NODE_MIN_HEIGHT} flex min-w-0 flex-col gap-2 rounded-control border p-3 ${state}`}>
    <div className="flex flex-wrap items-start gap-1">
      <ScenarioStatusChip label={TOP_LOSS} tone="neutral" wrap className={node.topLoss ? '' : 'invisible'} />
      <ScenarioStatusChip label={SATURATED} tone="warn" wrap className={node.capacity.saturated ? '' : 'invisible'} />
    </div>
    <div className="flex min-w-0 items-start gap-2">
      <span role="img" aria-label={type ?? 'Nodo'}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-on-accent" style={{ background: colour }}>
        {spec && <NodeIcon type={spec.type} className="h-3.5 w-3.5" />}
      </span>
      <p className="line-clamp-2 min-h-10 min-w-0 break-words text-sm font-medium text-ink-800">{node.name}</p>
    </div>
    <dl className="flex flex-col gap-1">
      <Figure label="Pérdida" value={node.loss} strong={node.lossRate != null} bar={node.lossBar ?? 0} />
      <Figure label={CAPACITY} value={node.capacity.text} strong={node.capacity.state === 'measured'} />
    </dl>
    <p className="mt-auto min-h-4 break-words text-xs text-ink-500 xl:min-h-8">{node.presence}</p>
  </div>;
}

/**
 * A label and its value: on one line from a box 11rem wide inside (176px), the value under the label below that. The loss
 * also has a 4px bar under it (decorative: the value is written), on the comparison's common scale.
 */
function Figure({ label, value, strong, bar }: { label: string; value: string; strong: boolean; bar?: number }) {
  return <div className="flex flex-col @min-[11rem]:flex-row @min-[11rem]:flex-wrap @min-[11rem]:items-baseline @min-[11rem]:justify-between @min-[11rem]:gap-x-2">
    <dt className="whitespace-nowrap text-sm text-ink-500">{label}</dt>
    <dd className={`whitespace-nowrap text-sm tabular-nums ${strong ? 'font-semibold text-ink-800' : 'text-ink-500'}`}>{value}</dd>
    {bar != null && <dd aria-hidden="true" className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink-100 @min-[11rem]:basis-full">
      <div className="h-full rounded-full bg-ink-500" style={{ width: `${Math.max(0, Math.min(1, bar)) * 100}%` }} />
    </dd>}
  </div>;
}
