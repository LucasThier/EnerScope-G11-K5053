import type { ComparisonResult } from '../../types/comparison';
import type { NodeType } from '../../types/diagram';
import { useTheme } from '../../hooks/useTheme';
import { CHAIN_HELP, CHAIN_STAGES, TOP_LOSS, nodeTypeLabel, valueChain, type ChainNode } from '../../utils/comparison';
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
 * scenario lists its stages one under the other (two a row from 768px), each with its name and only as tall as its nodes.
 * Nothing scrolls sideways. In the columns, the boxes of a row stretch to one height.
 */
const STAGE_GRID = 'grid grid-cols-1 gap-2 md:grid-cols-2 md:items-start xl:grid-cols-8 xl:items-stretch';

/**
 * «Dónde se limita la cadena de valor»: one row per scenario and one column per stage. Each node is a box with the
 * colour and icon of its group of the value chain (the editor's), its name and «Pérdida» (losses over input, the mean
 * of the rounds); the one that loses the most in its scenario wears «Mayor pérdida». A stage without nodes keeps its
 * place with a dash. Capacity and «Saturado» arrive in phase 2 (docs/considerations.md): the box keeps room for them.
 */
export function ValueChain({ result, names, slots }: { result: ComparisonResult; names: Record<string, string>; slots: number[] }) {
  const { resolved } = useTheme();
  const lanes = valueChain(result, names);
  const colourOf = (type: string | null) => verticalColor(resolved, type ? specForType(type as NodeType)?.vertical : undefined);

  return <section aria-labelledby="value-chain">
    <Card className="flex flex-col gap-4">
      <div>
        <div className="relative flex items-start gap-1">
          <h2 id="value-chain" className={blockHeading}>Dónde se limita la cadena de valor</h2>
          <InfoPopover title="Cómo se calcula la pérdida">{CHAIN_HELP}</InfoPopover>
        </div>
        <p className="mt-1 text-sm text-ink-500">Qué parte de lo que le entra pierde cada nodo, etapa por etapa.</p>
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
              </div>
              <ol aria-label={`Etapas de ${name}`} className={STAGE_GRID}>
                {lane.stages.map(stage => <li key={stage.id} className="flex min-w-0 flex-col gap-2">
                  <p className={`${GROUP_LABEL} xl:sr-only`}>{stage.label}</p>
                  {stage.nodes.length ? stage.nodes.map(nodeBox)
                    : <p className="flex min-h-12 flex-1 items-center justify-center rounded-control border border-dashed border-ink-200 text-sm text-ink-500">
                      <span aria-hidden="true">—</span><span className="sr-only">Sin nodos en esta etapa</span>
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
 * One node: its group's colour and icon (never the only signal: its stage and type are written too), its name, its loss
 * and, when it is in some chains only, which ones. The figures sit in a block two lines tall so that capacity can join
 * the loss in phase 2 without changing the size of the box.
 */
function NodeBox({ node, colour }: { node: ChainNode; colour: string }) {
  const type = nodeTypeLabel(node.nodeType);
  const spec = node.nodeType ? specForType(node.nodeType as NodeType) : undefined;
  return <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-control border border-ink-200 bg-surface p-3">
    <div className="flex min-h-6 flex-wrap items-start justify-between gap-1">
      <span role="img" aria-label={type ?? 'Nodo'} title={type ?? undefined}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-on-accent" style={{ background: colour }}>
        {spec && <NodeIcon type={spec.type} className="h-4 w-4" />}
      </span>
      {node.topLoss && <ScenarioStatusChip label={TOP_LOSS} tone="warn" wrap />}
    </div>
    <p className="break-words text-sm font-medium text-ink-800">{node.name}</p>
    <dl className="mt-auto flex min-h-10 flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <dt className="text-sm text-ink-500">Pérdida</dt>
        <dd className={`text-sm tabular-nums ${node.lossRate == null ? 'text-ink-500' : 'font-semibold text-ink-800'}`}>{node.loss}</dd>
      </div>
    </dl>
    {node.partial && <p className="text-sm text-ink-500">{node.partial}</p>}
  </div>;
}
