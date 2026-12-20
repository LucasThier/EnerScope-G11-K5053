import { MarkerType, Position, type Edge, type Node } from '@xyflow/react';
import { FALLBACK_GRID, NODE_SIZE } from '../components/editor/canvasLayout';
import { nodeAriaLabel } from '../components/editor/diagramInteraction';
import type { EnerNodeData } from '../components/editor/EnerNode';
import { CONNECTION_COLORS } from '../components/editor/nodeCatalog';
import type { ResolvedTheme } from '../hooks/useTheme';
import { chain, diagram } from './caseData';

export function boardColumns(width: number) {
  return width >= 680 ? 3 : width >= 410 ? 2 : 1;
}

// Follow the gas in alternating rows so the end of one row feeds the next directly.
export function boardNodes(columns: number): Node<EnerNodeData>[] {
  return chain.map((node, index) => {
    const row = Math.floor(index / columns);
    const offset = index % columns;
    const reverse = row % 2 === 1;
    const column = reverse ? columns - 1 - offset : offset;
    return {
      id: node.id,
      type: 'ener',
      position: {
        x: column * (NODE_SIZE.width + (columns === 3 ? 96 : 56)),
        y: row * (columns === 1 ? NODE_SIZE.height + 24 : FALLBACK_GRID.stepY + 16),
      },
      targetPosition: offset === 0 && (row > 0 || columns === 1)
        ? Position.Top : reverse ? Position.Right : Position.Left,
      sourcePosition: offset === columns - 1 && (index < chain.length - 1 || columns === 1)
        ? Position.Bottom : reverse ? Position.Left : Position.Right,
      data: { name: node.name, state: node.state, vertical: node.type.vertical, nodeType: node.type.nodeType },
      ariaLabel: nodeAriaLabel(node),
      domAttributes: { 'aria-controls': 'node-detail' },
      deletable: false,
    };
  });
}

export function boardEdges(theme: ResolvedTheme): Edge[] {
  const stroke = CONNECTION_COLORS[theme];
  return diagram.connections.map(({ id, fromNodeId, toNodeId }) => ({
    id, source: fromNodeId, target: toNodeId,
    sourceHandle: 'out', targetHandle: 'in', type: 'smoothstep',
    selectable: false, deletable: false, focusable: false,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16, color: stroke },
    style: { stroke, strokeWidth: 2 },
  }));
}
