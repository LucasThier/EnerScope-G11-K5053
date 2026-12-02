import type { DiagramNode } from '../../types/diagram';
import { NodeIcon } from './nodeIcons';
import { markerShape } from './mapModel';

export interface MapMarkerProps {
  node: DiagramNode;
  /** The node's group colour. */
  color: string;
  selected: boolean;
  /** Its name is written under it (selected, or the map is zoomed in enough). */
  showLabel: boolean;
  /** `flat`: a badge on the 2D map. `model`: the 3D view, where the model is the picture and this only marks its base. */
  variant: 'flat' | 'model';
  /** Ring colour of a selected marker. */
  ringColor: string;
}

/**
 * What a node's marker shows on the map (rendered through a portal into the MapLibre marker element).
 *
 * - On the 2D map, a badge with the node type's icon in its group colour: **round** for a facility (well, plant,
 *   terminal, consumption…) and a **diamond** for the pipeline network (pipeline, pipeline junction), so pipeline
 *   nodes stand out from the rest at a glance. A deleted node is faded and dashed, like in the diagram.
 * - In 3D the model is drawn by `NodeModelsLayer`: the marker is an invisible area over it with a ring at its base,
 *   which is what takes clicks, drags and the keyboard focus.
 */
export function MapMarker({ node, color, selected, showLabel, variant, ringColor }: MapMarkerProps) {
  const removed = node.state === 'REMOVED';
  const label = showLabel ? (
    <span
      className={`pointer-events-none absolute left-1/2 top-full mt-1 max-w-48 -translate-x-1/2 truncate whitespace-nowrap rounded-control border border-ink-100 bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-800 shadow-raise ${removed ? 'line-through' : ''}`}
    >
      {node.name}
    </span>
  ) : null;

  if (variant === 'model') {
    return (
      <span className="pointer-events-none absolute inset-x-0 bottom-0 block h-1/3">
        <span
          className="absolute inset-0 rounded-[50%] border-2"
          style={{
            borderColor: selected ? ringColor : color,
            borderStyle: removed ? 'dashed' : 'solid',
            opacity: selected ? 1 : 0.7,
            boxShadow: selected ? `0 0 0 2px ${ringColor}` : undefined,
          }}
        />
        {label}
      </span>
    );
  }

  const shape = markerShape(node.type.nodeType);
  const outline = selected ? { boxShadow: `0 0 0 3px ${ringColor}` } : undefined;
  return (
    <span className={`pointer-events-none relative flex h-8 w-8 items-center justify-center ${removed ? 'opacity-50' : ''}`}>
      {shape === 'pipeline' ? (
        <span
          className="absolute inset-1 rotate-45 rounded-[4px] border-2 border-surface shadow-raise"
          style={{ backgroundColor: color, borderStyle: removed ? 'dashed' : 'solid', ...outline }}
        />
      ) : (
        <span
          className="absolute inset-0 rounded-full border-2 border-surface shadow-raise"
          style={{ backgroundColor: color, borderStyle: removed ? 'dashed' : 'solid', ...outline }}
        />
      )}
      <NodeIcon type={node.type.nodeType} className="relative h-4 w-4 text-on-accent" />
      {label}
    </span>
  );
}
