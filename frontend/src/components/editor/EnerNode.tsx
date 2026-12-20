import { Handle, Position, type NodeProps } from '@xyflow/react';
import { useTheme } from '../../hooks/useTheme';
import type { NodeState, NodeType, Vertical } from '../../types/diagram';
import { NODE_STATE_LABELS, NODE_STATE_STYLES, nodeTypeLabel, verticalColor } from './nodeCatalog';
import { NodeIcon } from './nodeIcons';
import { HANDLE_HIT_SIZE, NODE_MIN_HEIGHT, NODE_SIZE } from './canvasLayout';

export interface EnerNodeData {
  name: string;
  state: NodeState;
  vertical: Vertical;
  nodeType: NodeType;
  [key: string]: unknown;
}

/**
 * A connection point: a HANDLE_HIT_SIZE square pointer area (WCAG 2.5.8) centred on the card's
 * edge, transparent, with the small visible dot in its middle.
 */
const HANDLE_AREA = {
  width: HANDLE_HIT_SIZE,
  height: HANDLE_HIT_SIZE,
  minWidth: 0,
  minHeight: 0,
  background: 'transparent',
  border: 'none',
  borderRadius: '50%',
} as const;

function HandleDot({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-1/2 size-3 -translate-1/2 rounded-full border border-surface"
      style={{ background: color }}
    />
  );
}

/** Custom diagram node: category icon, the name on up to two lines, then type and state. */
export function EnerNode({
  data, selected, draggable, isConnectable = true,
  sourcePosition = Position.Right, targetPosition = Position.Left,
}: NodeProps) {
  const d = data as EnerNodeData;
  const { resolved } = useTheme();
  const color = verticalColor(resolved, d.vertical);
  const st = NODE_STATE_STYLES[resolved][d.state];
  const name = d.name || '(sin nombre)';
  const type = nodeTypeLabel(d.nodeType);
  return (
    <div
      className={
        'flex items-center gap-2.5 rounded-xl border-2 bg-surface px-3 py-2 shadow-raise ' +
        // The keyboard focus is on React Flow's wrapper, which drops its own outline.
        'in-focus-visible:outline-2 in-focus-visible:outline-offset-2 in-focus-visible:outline-focus'
      }
      style={{
        width: NODE_SIZE.width,
        minHeight: NODE_MIN_HEIGHT,
        borderColor: color,
        borderStyle: st.border,
        boxShadow: selected ? `0 0 0 3px ${color}55` : undefined,
        opacity: d.state === 'REMOVED' ? 0.5 : 1,
        // The public board allows dragging unselected nodes without starting a connection.
        cursor: draggable || selected ? 'grab' : isConnectable ? 'crosshair' : 'default',
      }}
    >
      {/* Under the body handle (no z-index): the half inside the card starts a
          connection from this node, as the rest of the body does. */}
      <Handle id="in" type="target" position={targetPosition} style={HANDLE_AREA}>
        <HandleDot color={color} />
      </Handle>
      {/* When not selected, the whole node is a connection source: drag from
          anywhere on it to connect. When selected, it is dragged to move. */}
      {isConnectable && !selected && (
        <Handle
          id="body"
          type="source"
          position={Position.Right}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: '100%',
            height: '100%',
            transform: 'none',
            borderRadius: 12,
            border: 'none',
            background: 'transparent',
            opacity: 0,
            zIndex: 1,
          }}
        />
      )}
      <span
        className="pointer-events-none z-[2] flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-on-accent"
        style={{ background: color }}
      >
        <NodeIcon type={d.nodeType} className="h-5 w-5" />
      </span>
      <div className="pointer-events-none z-[2] min-w-0 flex-1">
        <div className="line-clamp-2 text-sm leading-tight font-semibold break-words text-ink-800" title={name}>
          {name}
        </div>
        {/* Type, then the state label; the label wraps under a long type instead of cutting it. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-4">
          <span className="max-w-full truncate text-ink-500" title={type}>
            {type}
          </span>
          <span className="shrink-0 rounded-md px-1.5 py-px font-semibold" style={{ background: st.bg, color: st.text }}>
            {NODE_STATE_LABELS[d.state]}
          </span>
        </div>
      </div>
      <Handle id="out" type="source" position={sourcePosition} style={{ ...HANDLE_AREA, zIndex: 3 }}>
        <HandleDot color={color} />
      </Handle>
    </div>
  );
}
