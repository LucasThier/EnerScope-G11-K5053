import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type Connection,
  type NodeMouseHandler,
  type EdgeMouseHandler,
  type ReactFlowInstance,
} from '@xyflow/react';
import { useTheme } from '../../hooks/useTheme';
import type { Diagram, DiagramNode } from '../../types/diagram';
import { CONNECTION_COLORS, verticalColor } from './nodeCatalog';
import { EnerNode, type EnerNodeData } from './EnerNode';
import {
  DELETE_KEYS,
  deletionRequest,
  flowAriaLabels,
  nodeAriaLabel,
  type DeletionRequest,
} from './diagramInteraction';
import {
  CANVAS_CONTROL_SLOTS,
  canvasMinZoom,
  diagramBounds,
  fitViewOptions,
  MINIMAP_MARGIN,
  NODE_SIZE,
  initialFitViewOptions,
  placeNewNode,
  revealArea,
  revealOffset,
  reuseFallbackLayout,
  toolsStacked,
  type FallbackInput,
  type Point,
} from './canvasLayout';
import { nodeMatchKey } from '../../utils/nodeMatch';
import { LayersIcon } from '../ui/icons';

/** Turns a point on screen into where a new node should go, clear of the others (diagram units). */
export type NewNodePlacer = (screenPoint: Point) => Point | null;

interface DiagramCanvasProps {
  diagram: Diagram;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onConnect: (fromNodeId: string, toNodeId: string) => void;
  /** Delete keys or a double click on a connection. Nothing is removed here: the owner confirms first. */
  onRequestDelete: (request: DeletionRequest) => void;
  /**
   * Double-click on empty canvas: create a node. `flowX/flowY` is the diagram
   * position for the new node; `localX/localY` is the click, relative to the canvas.
   */
  onCreateAt: (flowX: number, flowY: number, localX: number, localY: number) => void;
  /** Double-click a node: open its editable form. */
  onEditNode: (nodeId: string) => void;
  /** A connection is being drawn (click-to-connect); shows a crosshair cursor. */
  connecting?: boolean;
  /** Create, move and delete nodes. Deny by default. */
  canEdit?: boolean;
  /** Create and delete connections. Deny by default. */
  canEditConnections?: boolean;
  /** Filled with a {@link NewNodePlacer} while the canvas is mounted. */
  placerRef?: MutableRefObject<NewNodePlacer | null>;
  /** The minimap is folded behind a button; the page remembers the choice. */
  minimapOpen?: boolean;
  onToggleMinimap?: () => void;
  /** Width covered at the right by a node panel floating over the canvas (0 when it is docked or closed). */
  rightInset?: number;
  /** Changes when the page refused a selection change, so the canvas shows the page's selection again. */
  selectionEpoch?: number;
}

const nodeTypes = { ener: EnerNode };

/*
 * React Flow's zoom controls dressed as the floating tool cards (card radius, surface, ink-100 edge, raise shadow),
 * with 32px buttons. The `!` beats React Flow's stylesheet. The focus ring is inside the button: the card clips.
 */
const ZOOM_CONTROLS_CLASSES =
  'overflow-hidden rounded-card border border-ink-100 bg-surface shadow-raise! ' +
  '[&>button]:size-8! [&>button]:border-ink-100! [&>button]:bg-surface! [&>button]:text-ink-700! ' +
  '[&>button:hover]:bg-ink-50! [&>button:focus-visible]:rounded-full [&>button:focus-visible]:outline-2 ' +
  '[&>button:focus-visible]:-outline-offset-4 [&>button:focus-visible]:outline-focus';

/** The node's saved diagram position, or null when it has none (it is drawn on the fallback grid). */
function savedPosition(node: DiagramNode): Point | null {
  const pos = node.graphData?.graphPosition;
  return pos && pos.x != null && pos.y != null ? { x: pos.x, y: pos.y } : null;
}

function fallbackInputs(nodes: DiagramNode[]): FallbackInput[] {
  return nodes.map((node) => ({ id: node.id, position: savedPosition(node), key: nodeMatchKey(node.name, node.type.nodeType) }));
}

function toRfNode(node: DiagramNode, fallback: Point | undefined, selected: boolean, canEdit: boolean): Node {
  const position = savedPosition(node) ?? fallback ?? { x: 0, y: 0 };
  const data: EnerNodeData = {
    name: node.name,
    state: node.state,
    vertical: node.type.vertical,
    nodeType: node.type.nodeType,
  };
  return {
    id: node.id,
    type: 'ener',
    position,
    selected,
    // Only the selected node can be dragged (select first, then move).
    draggable: selected && canEdit,
    deletable: canEdit,
    ariaLabel: nodeAriaLabel(node),
    data,
  };
}

function toRfEdge(
  fromNodeId: string,
  toNodeId: string,
  id: string,
  stroke: string,
  canEditConnections: boolean,
): Edge {
  return {
    id,
    source: fromNodeId,
    target: toNodeId,
    type: 'smoothstep',
    deletable: canEditConnections,
    markerEnd: { type: MarkerType.ArrowClosed, width: 20, height: 20, color: stroke },
    // `cursor: pointer` signals the edge is clickable (double-click asks to remove it).
    style: { stroke, strokeWidth: 1.75, cursor: 'pointer' },
  };
}

/**
 * The "diagram" view. Nodes must be selected (click, Enter or space) before they
 * can be dragged or moved with the arrows; double-clicking empty canvas creates a
 * node there; double-clicking a connection asks to remove it; dragging from one
 * node's handle to another connects them.
 */
export function DiagramCanvas({
  diagram,
  selectedNodeId,
  onSelectNode,
  onMoveNode,
  onConnect,
  onRequestDelete,
  onCreateAt,
  onEditNode,
  connecting = false,
  canEdit = false,
  canEditConnections = false,
  placerRef,
  minimapOpen = false,
  onToggleMinimap,
  rightInset = 0,
  selectionEpoch = 0,
}: DiagramCanvasProps) {
  const { resolved } = useTheme();
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const instanceRef = useRef<ReactFlowInstance<Node, Edge> | null>(null);
  // Track a drag-connection so a drag that doesn't reach another node counts as
  // a plain click (select), not a failed connection.
  const connectStartNodeRef = useRef<string | null>(null);
  const connectionMadeRef = useRef(false);
  // Where a node stood before the arrow keys started moving it.
  const keyboardMoveRef = useRef<{ nodeId: string; x: number; y: number } | null>(null);
  // The canvas's width decides how deep the top tool row is (one line or two).
  const [canvasWidth, setCanvasWidth] = useState(0);
  // With the height, it decides how far a large network can be zoomed out (canvasMinZoom).
  const [canvasHeight, setCanvasHeight] = useState(0);
  // On open, never below INITIAL_FIT_MIN_ZOOM so node text is readable; the fit button (buttonFitOptions) can go further.
  const initialFitOptions = useMemo(() => initialFitViewOptions(canvasWidth), [canvasWidth]);
  const buttonFitOptions = useMemo(() => fitViewOptions(canvasWidth), [canvasWidth]);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  // Keeps a node inside the part of the canvas nothing floats over, moving the
  // view as little as needed: when it is selected, when it gets the keyboard
  // focus and when the canvas changes size (the node panel opening or closing).
  const reveal = useCallback(
    (nodeId: string | null) => {
      const instance = instanceRef.current;
      const wrap = wrapRef.current;
      const node = nodeId ? instance?.getInternalNode(nodeId) : undefined;
      if (!instance || !wrap || !node) return;
      const { x, y, zoom } = instance.getViewport();
      const target = {
        x: node.internals.positionAbsolute.x * zoom + x,
        y: node.internals.positionAbsolute.y * zoom + y,
        width: (node.measured.width ?? NODE_SIZE.width) * zoom,
        height: (node.measured.height ?? NODE_SIZE.height) * zoom,
      };
      const area = revealArea({ width: wrap.clientWidth, height: wrap.clientHeight }, rightInset);
      const offset = revealOffset(target, area);
      if (offset.x || offset.y) void instance.setViewport({ x: x + offset.x, y: y + offset.y, zoom });
    },
    [rightInset],
  );
  const revealRef = useRef(reveal);
  const selectedRef = useRef(selectedNodeId);
  revealRef.current = reveal;
  selectedRef.current = selectedNodeId;

  useEffect(() => {
    reveal(selectedNodeId);
  }, [selectedNodeId, reveal]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    let width = wrap.clientWidth;
    setCanvasWidth(width);
    setCanvasHeight(wrap.clientHeight);
    const observer = new ResizeObserver(() => {
      setCanvasHeight(wrap.clientHeight);
      if (wrap.clientWidth === width) return;
      width = wrap.clientWidth;
      setCanvasWidth(width);
      revealRef.current(selectedRef.current);
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!placerRef) return;
    placerRef.current = (screenPoint) => {
      const instance = instanceRef.current;
      if (!instance) return null;
      const occupied = instance.getNodes().map((node) => ({
        x: node.position.x,
        y: node.position.y,
        width: node.measured?.width ?? NODE_SIZE.width,
        height: node.measured?.height ?? NODE_SIZE.height,
      }));
      return placeNewNode(instance.screenToFlowPosition(screenPoint), occupied);
    };
    return () => {
      placerRef.current = null;
    };
  }, [placerRef]);

  const ariaLabels = useMemo(
    () => flowAriaLabels(canEdit, canEditConnections),
    [canEdit, canEditConnections],
  );

  // Nodes without a saved position go on a grid under the placed ones; the grid keeps its slots while only positions change.
  const fallbackRef = useRef<ReturnType<typeof reuseFallbackLayout> | null>(null);
  const fallbackSlots = useMemo(() => {
    fallbackRef.current = reuseFallbackLayout(fallbackRef.current, fallbackInputs(diagram.nodes));
    return fallbackRef.current.slots;
  }, [diagram.nodes]);

  // A large network can be zoomed out until all of it shows (React Flow alone stops at 0.5).
  const minZoom = useMemo(() => {
    const rects = diagram.nodes.map((n) => ({
      ...(savedPosition(n) ?? fallbackSlots.get(n.id) ?? { x: 0, y: 0 }),
      ...NODE_SIZE,
    }));
    return canvasMinZoom(diagramBounds(rects), { width: canvasWidth, height: canvasHeight });
  }, [diagram.nodes, fallbackSlots, canvasWidth, canvasHeight]);

  // `selectionEpoch` re-applies the page's selection when it refused a change React Flow had already shown.
  useEffect(() => {
    setNodes(diagram.nodes.map((n) => toRfNode(n, fallbackSlots.get(n.id), n.id === selectedNodeId, canEdit)));
  }, [diagram.nodes, fallbackSlots, selectedNodeId, canEdit, setNodes, selectionEpoch]);

  useEffect(() => {
    setEdges(
      diagram.connections.map((c) =>
        toRfEdge(c.fromNodeId, c.toNodeId, c.id, CONNECTION_COLORS[resolved], canEditConnections),
      ),
    );
  }, [diagram.connections, resolved, canEditConnections, setEdges]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!canEditConnections) return;
      if (connection.source && connection.target && connection.source !== connection.target) {
        connectionMadeRef.current = true;
        onConnect(connection.source, connection.target);
      }
    },
    [onConnect, canEditConnections],
  );

  const handleNodeClick: NodeMouseHandler<Node> = useCallback(
    (_event, node) => onSelectNode(node.id),
    [onSelectNode],
  );

  const handleNodeDoubleClick: NodeMouseHandler<Node> = useCallback(
    (_event, node) => {
      if (canEdit) onEditNode(node.id);
    },
    [onEditNode, canEdit],
  );

  const handleEdgeDoubleClick: EdgeMouseHandler<Edge> = useCallback(
    (_event, edge) => {
      if (canEditConnections) onRequestDelete({ nodeIds: [], connectionIds: [edge.id] });
    },
    [onRequestDelete, canEditConnections],
  );

  /** The id of the node that has the focus itself, if that is what the event is about. */
  const focusedNodeId = (target: EventTarget) => {
    const element = target as HTMLElement;
    return element.classList.contains('react-flow__node') ? element.getAttribute('data-id') : null;
  };

  // Capture phase: runs before React Flow moves the node.
  const rememberPosition = (event: React.KeyboardEvent) => {
    const nodeId = focusedNodeId(event.target);
    if (!canEdit || !nodeId || !event.key.startsWith('Arrow') || keyboardMoveRef.current) return;
    const position = instanceRef.current?.getInternalNode(nodeId)?.position;
    if (position) keyboardMoveRef.current = { nodeId, x: position.x, y: position.y };
  };

  // Like a drag, a keyboard move is saved once it ends: on key release, so a held
  // arrow does not send a request per repetition, or when the node loses focus.
  const saveKeyboardMove = () => {
    const start = keyboardMoveRef.current;
    if (!start) return;
    keyboardMoveRef.current = null;
    const position = instanceRef.current?.getInternalNode(start.nodeId)?.position;
    if (canEdit && position && (position.x !== start.x || position.y !== start.y)) {
      onMoveNode(start.nodeId, position.x, position.y);
    }
  };

  // React Flow selects a node on Enter or space without calling onNodeClick, so the app is told here.
  const handleNodeKeyDown = (event: React.KeyboardEvent) => {
    const nodeId = focusedNodeId(event.target);
    if (!nodeId || event.repeat) return;
    if (event.key === 'Enter' || event.key === ' ') onSelectNode(nodeId);
    else if (event.key === 'Escape') onSelectNode(null);
  };

  const handleWrapperDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      if (!canEdit) return;
      const target = event.target as HTMLElement;
      // Ignore double-clicks on a node or an edge; only empty canvas creates.
      if (target.closest('.react-flow__node') || target.closest('.react-flow__edge')) return;
      const instance = instanceRef.current;
      if (!instance) return;
      const flow = instance.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      const rect = event.currentTarget.getBoundingClientRect();
      onCreateAt(flow.x, flow.y, event.clientX - rect.left, event.clientY - rect.top);
    },
    [onCreateAt, canEdit],
  );

  return (
    <div
      ref={wrapRef}
      className={
        'relative h-full w-full ' +
        (connecting ? '[&_.react-flow__pane]:!cursor-crosshair' : '')
      }
      onDoubleClick={handleWrapperDoubleClick}
      onKeyDownCapture={rememberPosition}
      onKeyDown={handleNodeKeyDown}
      onKeyUp={(event) => {
        if (event.key.startsWith('Arrow')) saveKeyboardMove();
      }}
      onBlur={saveKeyboardMove}
      onFocus={(event) => {
        // Keyboard focus only: a click selects, and selecting already reveals the node.
        const nodeId = focusedNodeId(event.target);
        if (nodeId && (event.target as HTMLElement).matches(':focus-visible')) {
          requestAnimationFrame(() => revealRef.current(nodeId));
        }
      }}
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        onInit={(instance) => {
          instanceRef.current = instance;
        }}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onConnectStart={(_event, params) => {
          connectStartNodeRef.current = params.nodeId ?? null;
          connectionMadeRef.current = false;
        }}
        onConnectEnd={() => {
          // Dragging from the node body but not onto another node = a select.
          if (!connectionMadeRef.current && connectStartNodeRef.current) {
            onSelectNode(connectStartNodeRef.current);
          }
          connectStartNodeRef.current = null;
        }}
        connectionRadius={45}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        onNodeDragStop={(_e, node) => {
          if (canEdit) onMoveNode(node.id, node.position.x, node.position.y);
        }}
        deleteKeyCode={DELETE_KEYS}
        onBeforeDelete={async ({ nodes: doomedNodes, edges: doomedEdges }) => {
          // React Flow has already left out what is not `deletable` for this person.
          const request = deletionRequest(doomedNodes, doomedEdges);
          if (request) onRequestDelete(request);
          return false;
        }}
        nodesDraggable={canEdit}
        nodesConnectable={canEditConnections}
        onEdgeDoubleClick={handleEdgeDoubleClick}
        onPaneClick={() => onSelectNode(null)}
        zoomOnDoubleClick={false}
        colorMode={resolved}
        minZoom={minZoom}
        fitView
        fitViewOptions={initialFitOptions}
        proOptions={{ hideAttribution: true }}
        ariaLabelConfig={ariaLabels}
      >
        <Background />
        {/* Zoom in, zoom out and fit only: no lock, so nothing switches the editing off from here. */}
        <Controls fitViewOptions={buttonFitOptions} showInteractive={false} position={CANVAS_CONTROL_SLOTS.zoom} className={ZOOM_CONTROLS_CLASSES} />
        {minimapOpen && (
          <MiniMap
            pannable
            zoomable
            className="overflow-hidden rounded-control border border-ink-100 shadow-raise"
            style={{ margin: 0, right: MINIMAP_MARGIN.right + rightInset, bottom: MINIMAP_MARGIN.bottom }}
            nodeColor={(n) => verticalColor(resolved, (n.data as EnerNodeData).vertical)}
          />
        )}
      </ReactFlow>
      {onToggleMinimap && (
        <button
          type="button"
          onClick={onToggleMinimap}
          aria-expanded={minimapOpen}
          title={minimapOpen ? 'Ocultar minimapa' : 'Mostrar minimapa'}
          style={{ right: MINIMAP_MARGIN.right + rightInset }}
          className={
            'absolute bottom-3 z-10 inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-control border ' +
            'border-ink-100 bg-surface px-3 text-sm font-semibold text-ink-700 shadow-raise transition-colors hover:bg-ink-50 ' +
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none ' +
            // While the minimap is open the toggle is filled and edged.
            'aria-expanded:border-control-border aria-expanded:bg-ink-100 aria-expanded:text-ink-800 aria-expanded:hover:bg-ink-100'
          }
        >
          <LayersIcon className="h-4 w-4" />
          <span className={toolsStacked(canvasWidth) ? 'sr-only' : undefined}>Minimapa</span>
        </button>
      )}
    </div>
  );
}
