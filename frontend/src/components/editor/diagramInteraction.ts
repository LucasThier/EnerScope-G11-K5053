import type { AriaLabelConfig } from '@xyflow/react';
import type { Diagram, DiagramNode } from '../../types/diagram';
import { NODE_STATE_LABELS, nodeTypeLabel } from './nodeCatalog';

/** React Flow only listens to Backspace by default. Constant so its listener is not re-bound on every render. */
export const DELETE_KEYS = ['Backspace', 'Delete'];

/** Diagram units per arrow key press: React Flow's own step, multiplied by 4 with Shift. */
export const KEYBOARD_STEP = 5;
export const KEYBOARD_STEP_SHIFT = KEYBOARD_STEP * 4;

export interface DeletionRequest {
  nodeIds: string[];
  /** Connections to delete in their own right, not the ones that go with a deleted node. */
  connectionIds: string[];
}

/**
 * Turns what React Flow is about to delete into what the person asked to delete.
 * React Flow adds the edges of every deleted node to the list; those are left out,
 * because deleting a node only marks it as removed and keeps its connections.
 */
export function deletionRequest(
  nodes: { id: string }[],
  edges: { id: string; source: string; target: string }[],
): DeletionRequest | null {
  const nodeIds = nodes.map((node) => node.id);
  const removed = new Set(nodeIds);
  const connectionIds = edges
    .filter((edge) => !removed.has(edge.source) && !removed.has(edge.target))
    .map((edge) => edge.id);
  return nodeIds.length || connectionIds.length ? { nodeIds, connectionIds } : null;
}

/** Drops what the person may not delete, or what is no longer in the diagram. */
export function allowedDeletion(
  request: DeletionRequest | null,
  diagram: Diagram | null,
  canEdit: boolean,
  canEditConnections: boolean,
): DeletionRequest | null {
  if (!request || !diagram) return null;
  const nodeIds = canEdit
    ? request.nodeIds.filter((id) => diagram.nodes.some((node) => node.id === id))
    : [];
  const connectionIds = canEditConnections
    ? request.connectionIds.filter((id) => diagram.connections.some((c) => c.id === id))
    : [];
  return nodeIds.length || connectionIds.length ? { nodeIds, connectionIds } : null;
}

function count(amount: number, singular: string, plural: string): string {
  return `${amount} ${amount === 1 ? singular : plural}`;
}

export function describeDeletion(
  { nodeIds, connectionIds }: DeletionRequest,
  diagram: Diagram,
): { title: string; message: string } {
  const nameOf = (id: string) =>
    diagram.nodes.find((node) => node.id === id)?.name || '(sin nombre)';
  const touchesRemoved = diagram.connections.some(
    (c) => nodeIds.includes(c.fromNodeId) || nodeIds.includes(c.toNodeId),
  );

  if (nodeIds.length === 1 && connectionIds.length === 0) {
    return {
      title: 'Eliminar nodo',
      message:
        `¿Eliminar el nodo «${nameOf(nodeIds[0])}»?` +
        (touchesRemoved ? ' Sus conexiones también dejarán de verse en el diagrama.' : ''),
    };
  }
  if (nodeIds.length === 0 && connectionIds.length === 1) {
    const connection = diagram.connections.find((c) => c.id === connectionIds[0]);
    return {
      title: 'Eliminar conexión',
      message: connection
        ? `¿Eliminar la conexión entre «${nameOf(connection.fromNodeId)}» y «${nameOf(connection.toNodeId)}»?`
        : '¿Eliminar la conexión?',
    };
  }
  const parts = [
    ...(nodeIds.length ? [count(nodeIds.length, 'nodo', 'nodos')] : []),
    ...(connectionIds.length ? [count(connectionIds.length, 'conexión', 'conexiones')] : []),
  ];
  return {
    title: 'Eliminar selección',
    message:
      `¿Eliminar ${parts.join(' y ')}?` +
      (nodeIds.length ? ` Nodos: ${nodeIds.map(nameOf).join(', ')}.` : '') +
      (touchesRemoved ? ' Las conexiones de esos nodos también dejarán de verse en el diagrama.' : ''),
  };
}

export function nodeAriaLabel(node: DiagramNode): string {
  return [
    node.name || '(sin nombre)',
    nodeTypeLabel(node.type.nodeType),
    NODE_STATE_LABELS[node.state],
  ].join(', ');
}

const MOVE_DIRECTIONS: Record<string, string> = {
  up: 'arriba',
  down: 'abajo',
  left: 'la izquierda',
  right: 'la derecha',
};

/** The canvas' screen reader texts. They only promise what the person's permissions allow. */
export function flowAriaLabels(
  canEdit: boolean,
  canEditConnections: boolean,
): Partial<AriaLabelConfig> {
  const node = canEdit
    ? 'Presioná Enter o la barra espaciadora para abrir los datos del nodo. Con el nodo seleccionado, ' +
      `podés moverlo con las flechas (${KEYBOARD_STEP} unidades por pulsación, ${KEYBOARD_STEP_SHIFT} con Mayús) ` +
      'o eliminarlo con Suprimir o Retroceso; antes se pide confirmación. Escape quita la selección.'
    : 'Presioná Enter o la barra espaciadora para abrir los datos del nodo. Escape quita la selección.';
  const edge = canEditConnections
    ? 'Presioná Enter o la barra espaciadora para seleccionar una conexión. Después podés eliminarla con ' +
      'Suprimir o Retroceso; antes se pide confirmación. Escape quita la selección.'
    : 'Presioná Enter o la barra espaciadora para seleccionar una conexión. Escape quita la selección.';
  return {
    // React Flow reads `keyboardDisabled` while keyboard support is ON, so both carry the same text.
    'node.a11yDescription.default': node,
    'node.a11yDescription.keyboardDisabled': node,
    'node.a11yDescription.ariaLiveMessage': ({ direction, x, y }) =>
      `Se movió el nodo seleccionado hacia ${MOVE_DIRECTIONS[direction] ?? direction}. Nueva posición: x ${x}, y ${y}.`,
    'edge.a11yDescription.default': edge,
    'controls.ariaLabel': 'Panel de controles',
    'controls.zoomIn.ariaLabel': 'Acercar',
    'controls.zoomOut.ariaLabel': 'Alejar',
    'controls.fitView.ariaLabel': 'Ajustar la vista',
    'controls.interactive.ariaLabel': 'Activar o desactivar la edición',
    'minimap.ariaLabel': 'Minimapa',
    'handle.ariaLabel': 'Punto de conexión',
  };
}
