import { useState } from 'react';
import type { ComparisonResult } from '../../types/comparison';
import type { NodeType } from '../../types/diagram';
import { useTheme } from '../../hooks/useTheme';
import {
  CAPACITY, CAPACITY_NO_DATA_HELP, CHAIN_HELP, CHAIN_STAGES, SATURATED, TOP_LOSS, TOP_USE, emptyStageText, nodeTypeLabel, valueChain, type ChainLane, type ChainNode,
} from '../../utils/comparison';
import { specForType, verticalColor } from '../editor/nodeCatalog';
import { NodeIcon } from '../editor/nodeIcons';
import { ScenarioStatusChip } from '../scenarios/ScenarioStatusChip';
import { Card } from '../ui/Card';
import { focusRing } from '../ui/focusClasses';
import { ChevronDownIcon } from '../ui/icons';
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
 * The minimum height of a node box and of an empty stage, fixed per layout and per scenario from what its fullest box holds
 * (name on two lines, one line of data with its bar, caption): all the boxes and empty stages of a scenario are as tall as
 * that. A scenario with capacity shows «Capacidad» and its bar (`capacity`); one without it shows «Pérdida» and its bar (`loss`),
 * plus the «Capacidad» line when some node says «No aplica» or «Sin capacidad» (`lossWithCapacity`).
 * Fullest box measured with no minimum, with capacity: 102px under 768px (a 320px box), 90px from 768px and 134px from 1280px (there
 * «Capacidad» and its value do not fit on one line in the column of eight, so the value goes under the label); with the loss only:
 * 102, 90 and 118px; with the loss and the capacity line: 122, 110 and 154px. The minimum is the next step of 4px: 104, 92 and 136px;
 * 104, 92 and 120px; 124, 112 and 156px.
 * tests/comparisonResult-browser.mjs checks it.
 */
const MIN_HEIGHT = {
  capacity: 'min-h-26 md:min-h-23 xl:min-h-34',
  loss: 'min-h-26 md:min-h-23 xl:min-h-30',
  lossWithCapacity: 'min-h-31 md:min-h-28 xl:min-h-39',
};

/**
 * «Dónde se limita la cadena de valor»: one row per scenario and one column per stage. Each node is a box with the
 * colour and icon of its group of the value chain (the editor's), its name and one line of data: «Capacidad» (the use of
 * its capacity: input over the most it could take in, «No aplica» for types without a throughput limit) with a bar on the
 * common 0–100 % scale. The loss of the node is in the box's tooltip and accessible name. The node that uses the most
 * capacity in its scenario wears «Mayor uso» and a darker border; one that uses 95 % or more, «Saturado» and the warn border
 * and tint. A scenario with no capacity figure (a simulation from before it) keeps the older box: «Pérdida» with its bar
 * and «Mayor pérdida». A stage without nodes keeps its place with a dashed «No tiene …».
 * How to read it is in the «i». The phase 2a decisions are in docs/considerations.md.
 *
 * Collapsed when the screen opens (the state is not kept): the title is a button (`aria-expanded`, `aria-controls`, 44px) that
 * shows it. The body stays in the DOM with `hidden`, so nothing in it changes.
 */
export function ValueChain({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const { resolved } = useTheme();
  const [open, setOpen] = useState(false);
  const lanes = valueChain(result, names);
  const colourOf = (type: string | null) => verticalColor(resolved, type ? specForType(type as NodeType)?.vertical : undefined);

  return <section aria-labelledby="value-chain">
    <Card className="flex flex-col gap-4">
      <div className="relative flex items-start gap-1">
        <h2 id="value-chain" className={'min-w-0 ' + blockHeading}>
          <button type="button" aria-expanded={open} aria-controls="value-chain-body" onClick={() => setOpen(value => !value)}
            className={`flex min-h-11 w-full items-start gap-2 rounded-control text-left ${focusRing}`}>
            <ChevronDownIcon className={`mt-1 h-5 w-5 shrink-0 transition-transform motion-reduce:transition-none ${open ? '' : '-rotate-90'}`} />
            <span className="min-w-0 break-words">Dónde se limita la cadena de valor</span>
          </button>
        </h2>
        <InfoPopover title="Cómo se calculan la pérdida y la capacidad">{CHAIN_HELP}</InfoPopover>
      </div>

      <div id="value-chain-body" hidden={!open} className="flex flex-col gap-4">
      {!result.nodes.length ? <p className="text-sm text-ink-500">Las simulaciones no guardan los flujos por nodo.</p> : <>
        {/* The stage names, once above every row, when the stages are columns; each stage also names itself for a screen reader. */}
        <div aria-hidden="true" className={`hidden ${STAGE_GRID} xl:grid`}>
          {CHAIN_STAGES.map(stage => <p key={stage.id} className={GROUP_LABEL}>{stage.label}</p>)}
        </div>
        <ul className="flex flex-col divide-y divide-ink-100 border-t border-ink-100 xl:border-t-0">
          {lanes.map((lane, index) => {
            const name = names[lane.evaluationId];
            const minHeight = lane.mode === 'capacity' ? MIN_HEIGHT.capacity : lane.capacityHidden ? MIN_HEIGHT.loss : MIN_HEIGHT.lossWithCapacity;
            const nodeBox = (node: ChainNode) => <NodeBox key={node.nodeKey} node={node} colour={colourOf(node.nodeType)} mode={lane.mode}
              showCapacity={!lane.capacityHidden} minHeight={minHeight} />;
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
                {lane.stages.map(stage => <li key={stage.id} className="flex min-w-0 flex-col gap-5">
                  <p className={`${GROUP_LABEL} xl:sr-only`}>{stage.label}</p>
                  {stage.nodes.length ? stage.nodes.map(nodeBox)
                    : <p className={`${minHeight} flex items-center justify-center rounded-control border border-dashed border-ink-200 p-3 text-center text-sm text-ink-500`}>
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
      </div>
    </Card>
  </section>;
}

/**
 * One node: its group's colour and icon (never the only signal: its type is the icon's accessible name and, with the full
 * name, its loss and which scenarios have it, the box's tooltip), its name on up to two lines, one line of data with a bar
 * (its capacity; in a scenario without capacity its loss and, when some node says «No aplica», the capacity line too) and,
 * when it is in some chains only, a short caption right after it.
 *
 * «Mayor uso» (or «Mayor pérdida») and «Saturado» sit on the box's border, out of the flow (the pattern of «Elegido» in the
 * selection cards), so a box with a chip is as tall as one without. In a box too narrow for both side by side (the column
 * of eight) «Mayor uso» takes the top border and «Saturado» the bottom one; from 14rem wide both are on the top border. A chip
 * that still does not fit is cut with an ellipsis and says its whole name in its tooltip. They are real text, so the
 * box's accessible name includes them.
 *
 * The box is as tall as its scenario's minimum whatever its figures say; a label and its value share a line when they fit.
 */
function NodeBox({ node, colour, mode, showCapacity, minHeight }: { node: ChainNode; colour: string; mode: ChainLane['mode']; showCapacity: boolean; minHeight: string }) {
  const type = nodeTypeLabel(node.nodeType);
  const spec = node.nodeType ? specForType(node.nodeType as NodeType) : undefined;
  const byCapacity = mode === 'capacity';
  // With capacity the loss is not on the box: it goes to the tooltip and, for a screen reader, to the box's own text.
  const tooltip = [node.name, type, byCapacity ? node.lossText : null, node.partial].filter(Boolean).join('\n');
  const top = node.topUse ? TOP_USE : node.topLoss ? TOP_LOSS : null;
  // «Saturado» wears the warn border and tint; «Mayor uso» / «Mayor pérdida» alone, the darker border. With both, the warn one (both chips show).
  const state = node.capacity.saturated ? 'border-warn-700 bg-warn-50' : top ? 'border-ink-800 bg-surface' : 'border-ink-200 bg-surface';
  return <div title={tooltip} className={`@container relative ${minHeight} flex min-w-0 flex-col gap-1 rounded-control border px-2 py-2.5 ${state}`}>
    {top && <ScenarioStatusChip label={top} tone="neutral"
      className="absolute -top-2.5 left-1 max-w-[calc(100%-0.5rem)] truncate @max-[11rem]:px-1.5" />}
    {node.capacity.saturated && <ScenarioStatusChip label={SATURATED} tone="warn"
      className="absolute -bottom-2.5 right-1 max-w-[calc(100%-0.5rem)] truncate @max-[11rem]:px-1.5 @min-[14rem]:-top-2.5 @min-[14rem]:bottom-auto" />}
    <div className="flex min-w-0 items-start gap-2">
      <span role="img" aria-label={type ?? 'Nodo'}
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-on-accent" style={{ background: colour }}>
        {spec && <NodeIcon type={spec.type} className="h-3.5 w-3.5" />}
      </span>
      <p className="line-clamp-2 min-w-0 break-words text-xs font-medium text-ink-800 xl:min-h-8">{node.name}</p>
    </div>
    {byCapacity && <p className="sr-only">{node.lossText}.</p>}
    <dl className="flex flex-col gap-1">
      {byCapacity ? <Figure label={CAPACITY} value={node.capacityText} strong={node.capacity.state === 'measured'} bar={node.useBar ?? 0}
        barTone={node.capacity.saturated ? 'bg-warn-700' : 'bg-brand-600'} />
        : <>
          <Figure label="Pérdida" value={node.loss} strong={node.lossRate != null} bar={node.lossBar ?? 0} barTone="bg-brand-600" />
          {showCapacity && <Figure label={CAPACITY} value={node.capacityText} strong={false} />}
        </>}
    </dl>
    {node.presence && <p className="break-words text-xs text-ink-500">{node.presence}</p>}
  </div>;
}

/**
 * A label on the left and its value on the right of one line; when both do not fit in the box (the column of eight) the
 * value goes to the next line, still on the right. A figure with a bar has a 4px one under it (decorative: the value is
 * written), on the comparison's common scale: brand green, warn amber when the node is «Saturado» (the tone of «Al límite»
 * in «Potenciales cuellos de botella»). Never the grey of the track, which at 100 % read as an empty, disabled bar.
 */
function Figure({ label, value, strong, bar, barTone = 'bg-brand-600' }: { label: string; value: string; strong: boolean; bar?: number; barTone?: string }) {
  return <div className="flex flex-wrap items-baseline justify-between gap-x-2">
    <dt className="whitespace-nowrap text-xs text-ink-500">{label}</dt>
    <dd className={`ml-auto whitespace-nowrap text-xs tabular-nums ${strong ? 'font-semibold text-ink-800' : 'text-ink-500'}`}>{value}</dd>
    {bar != null && <dd aria-hidden="true" className="mt-1 h-1 w-full overflow-hidden rounded-full bg-ink-100">
      <div className={`h-full rounded-full ${barTone}`} style={{ width: `${Math.max(0, Math.min(1, bar)) * 100}%` }} />
    </dd>}
  </div>;
}
