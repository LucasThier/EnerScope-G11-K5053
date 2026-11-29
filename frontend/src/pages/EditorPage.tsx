import { useActiveProject } from '../hooks/useActiveProject';
import { useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { projectsApi } from '../api/projects';
import { getErrorMessage } from '../api/errors';
import { useDiagram } from '../hooks/useDiagram';
import { DiagramCanvas, type NewNodePlacer } from '../components/editor/DiagramCanvas';
import { useAuth } from '../hooks/useAuth';
import { useLocalPreference } from '../hooks/useLocalPreference';
import { MapView } from '../components/editor/MapView';
import { NodeDataPanel } from '../components/editor/NodeDataPanel';
import { NodeFormPanel, type NodeFormInitial } from '../components/editor/NodeFormPanel';
import { NodePalette } from '../components/editor/NodePalette';
import { DeleteElementsDialog } from '../components/editor/DeleteElementsDialog';
import {
  allowedDeletion,
  describeDeletion,
  type DeletionRequest,
} from '../components/editor/diagramInteraction';
import {
  ALERTS_LEFT,
  CANVAS_TOOLS_CLEARANCE,
  CANVAS_TOOLS_INSET,
  paletteCollapsedKey,
  paletteRightEdge,
  paletteState,
} from '../components/editor/canvasLayout';
import {
  SegmentedControl,
  ToolCard,
  ToolDivider,
  type SegmentOption,
} from '../components/editor/CanvasTools';
import {
  FIRST_VERSION_ADMIN_MESSAGE,
  NewVersionModal,
} from '../components/versions/NewVersionModal';
import { useGuardedProjectAccess } from '../hooks/useGuardedProjectAccess';
import { editorGates } from '../utils/editorPermissions';
import { AccessFailureAlert } from '../components/versionRoles/AccessFailureAlert';
import {
  baseValuesFromDetail,
  canConnect,
  nodeTypeLabel,
  type GraphDataInput,
  type NodeBaseValues,
} from '../components/editor/nodeCatalog';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { controlCompact } from '../components/ui/controlClasses';
import { PlusIcon } from '../components/ui/icons';
import { Spinner } from '../components/ui/Spinner';
import type { NodeDetail, NodeType, VersionSummary } from '../types/diagram';

type Mode = 'diagram' | 'map';
type Projection = 'mercator' | 'globe';
type PanelMode = 'data' | 'create' | 'edit';

const MODE_OPTIONS: SegmentOption<Mode>[] = [
  { value: 'diagram', label: 'Diagrama' },
  { value: 'map', label: 'Mapa' },
];
const PROJECTION_OPTIONS: SegmentOption<Projection>[] = [
  { value: 'mercator', label: '2D' },
  { value: 'globe', label: 'Globo' },
];

interface EditState {
  nodeId: string;
  identity: string;
  graphData: GraphDataInput;
  /** `null` while the full detail is still loading (panel shows a spinner). */
  initial: NodeFormInitial | null;
}

/** Builds the edit form's initial values from a loaded node detail. */
function editStateFromDetail(detail: NodeDetail): EditState {
  const base: NodeBaseValues = baseValuesFromDetail(detail);
  return {
    nodeId: detail.id,
    identity: detail.identity,
    graphData: detail.graphData ?? {},
    initial: { type: detail.type.nodeType, base, typeFields: detail.attributes },
  };
}

const PANEL_WIDTH = 320;
/** The node panel's gap to the canvas's right edge (`right: 16`). */
const PANEL_RIGHT = 16;

/** A floating card overlaying the canvas. */
function FloatingPanel({ style, children }: { style: CSSProperties; children: ReactNode }) {
  return (
    <div
      className="absolute z-20 flex w-80 flex-col overflow-hidden rounded-card border border-ink-100 bg-raised shadow-float"
      style={style}
    >
      {children}
    </div>
  );
}

/**
 * The visual editor of the active project (picked in the top bar): choose a version on the
 * canvas, then edit the diagram on a canvas or a map. The canvas fills everything under the
 * top bar; its tools, alerts and hints float over it.
 */
export function EditorPage() {
  const { activeProject, isLoading } = useActiveProject();
  if (isLoading) return <p role="status">Cargando proyectos…</p>;
  return <EditorWorkspace key={activeProject?.id ?? 'empty'} />;
}
function EditorWorkspace() {
  const { activeProject } = useActiveProject();
  const [searchParams] = useSearchParams();
  const preferredVersion = searchParams.get('versionId');
  // Changing project remounts this workspace (see EditorPage), which resets every selection.
  const projectId = activeProject?.id ?? '';
  const versionSelectId = useId();
  const [versionState, setVersionState] = useState<{ project: string; list: VersionSummary[]; selected: string }>({ project: '', list: [], selected: '' });
  const versions = versionState.project === projectId ? versionState.list : [];
  const versionId = versions.some(v => v.id === versionState.selected) ? versionState.selected : '';
  const setVersionId = (id: string) => setVersionState(state => ({ ...state, selected: id }));
  const {
    access,
    loading: accessLoading,
    failure: accessFailure,
    retry: retryAccess,
  } = useGuardedProjectAccess(projectId || undefined);
  const accessFailed = accessFailure !== null;
  // Deny by default: nothing is editable until /access answers for this version.
  const gates = useMemo(
    () => editorGates(access, versionId || null, accessFailed, accessLoading),
    [access, versionId, accessFailed, accessLoading],
  );
  const { canEdit, canEditConnections, canCreateRoot, canBranchFrom } = gates;
  const versionRequest = useRef(0);
  const [selectorError, setSelectorError] = useState<string | null>(null);

  const [mode, setMode] = useState<Mode>('diagram');
  const [projection, setProjection] = useState<Projection>('mercator');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [panelMode, setPanelMode] = useState<PanelMode>('data');
  const [createPos, setCreatePos] = useState<{ x: number; y: number }>({ x: 120, y: 120 });
  const [createAnchor, setCreateAnchor] = useState<{ x: number; y: number } | null>(null);
  const [createType, setCreateType] = useState<NodeType | null>(null);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [isNewVersionModalOpen, setIsNewVersionModalOpen] = useState(false);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<NodeDetail | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<DeletionRequest | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const placerRef = useRef<NewNodePlacer | null>(null);
  const { user } = useAuth();
  const [paletteCollapsed, setPaletteCollapsed] = useLocalPreference<boolean>(paletteCollapsedKey(user?.id), false);
  const selectedIdentityRef = useRef<string | null>(null);

  const {
    diagram,
    loading,
    error,
    busy,
    addNode: addNodeRaw,
    removeNode: removeNodeRaw,
    restoreNode: restoreNodeRaw,
    updateNodeBasics: updateNodeBasicsRaw,
    getNodeDetail,
    editNodeData: editNodeDataRaw,
    addConnection: addConnectionRaw,
    deleteConnection: deleteConnectionRaw,
    moveNodeGraph: moveNodeGraphRaw,
    moveNodeGeo: moveNodeGeoRaw,
  } = useDiagram(versionId || null);

  // Every mutation re-checks its permission here, so no entry point (button,
  // double click, key, drag, drop) can write without it.
  const addNode = useCallback<typeof addNodeRaw>(
    async (...args) => {
      if (!canEdit) return;
      await addNodeRaw(...args);
    },
    [canEdit, addNodeRaw],
  );
  const editNodeData = useCallback<typeof editNodeDataRaw>(
    async (...args) => {
      if (!canEdit) return;
      await editNodeDataRaw(...args);
    },
    [canEdit, editNodeDataRaw],
  );
  const removeNode = useCallback<typeof removeNodeRaw>(
    async (...args) => {
      if (!canEdit) return;
      await removeNodeRaw(...args);
    },
    [canEdit, removeNodeRaw],
  );
  const restoreNode = useCallback<typeof restoreNodeRaw>(
    async (...args) => {
      if (!canEdit) return;
      await restoreNodeRaw(...args);
    },
    [canEdit, restoreNodeRaw],
  );
  const updateNodeBasics = useCallback<typeof updateNodeBasicsRaw>(
    async (...args) => {
      if (!canEdit) return;
      await updateNodeBasicsRaw(...args);
    },
    [canEdit, updateNodeBasicsRaw],
  );
  const moveNodeGraph = useCallback<typeof moveNodeGraphRaw>(
    async (...args) => {
      if (!canEdit) return;
      await moveNodeGraphRaw(...args);
    },
    [canEdit, moveNodeGraphRaw],
  );
  const moveNodeGeo = useCallback<typeof moveNodeGeoRaw>(
    async (...args) => {
      if (!canEdit) return;
      await moveNodeGeoRaw(...args);
    },
    [canEdit, moveNodeGeoRaw],
  );
  const addConnection = useCallback<typeof addConnectionRaw>(
    async (...args) => {
      if (!canEditConnections) return;
      await addConnectionRaw(...args);
    },
    [canEditConnections, addConnectionRaw],
  );
  const deleteConnection = useCallback<typeof deleteConnectionRaw>(
    async (...args) => {
      if (!canEditConnections) return;
      await deleteConnectionRaw(...args);
    },
    [canEditConnections, deleteConnectionRaw],
  );

  // Guards a new connection against the value-chain rules before creating it,
  // surfacing a clear message when the two node types cannot be linked.
  const handleConnect = useCallback(
    (fromNodeId: string, toNodeId: string) => {
      if (!canEditConnections) return;
      const from = diagram?.nodes.find((n) => n.id === fromNodeId);
      const to = diagram?.nodes.find((n) => n.id === toNodeId);
      if (!from || !to) return;
      if (!canConnect(from.type.nodeType, to.type.nodeType)) {
        const fromLabel = nodeTypeLabel(from.type.nodeType);
        const toLabel = nodeTypeLabel(to.type.nodeType);
        setConnectError(`Esta conexión no está permitida: ${fromLabel} → ${toLabel}.`);
        return;
      }
      setConnectError(null);
      void addConnection(fromNodeId, toNodeId);
    },
    [diagram, addConnection, canEditConnections],
  );

  const closePanel = useCallback(() => {
    setPanelMode('data');
    setCreateAnchor(null);
    setCreateType(null);
    setEditState(null);
  }, []);

  // Clears the selected node and every panel derived from it (data panel,
  // edit form, connect mode). Called synchronously alongside the state update
  // that switches organization, project or version, so the node-detail effect
  // never sees a selection that belongs to the context being left.
  const clearNodeSelection = useCallback(() => {
    closePanel();
    setSelectedNodeId(null);
    setSelectedDetail(null);
    setConnectingFrom(null);
    setConnectError(null);
    setPendingDeletion(null);
  }, [closePanel]);

  // Selecting a node shows its data panel — or completes a pending connection.
  const selectNode = useCallback(
    (id: string | null) => {
      if (id === null) {
        setConnectingFrom(null);
        setSelectedNodeId(null);
        return;
      }
      if (connectingFrom && id !== connectingFrom) {
        handleConnect(connectingFrom, id);
        setConnectingFrom(null);
      }
      setSelectedNodeId(id);
      setPanelMode('data');
    },
    [connectingFrom, handleConnect],
  );

  // Checked again at render time, so losing a permission closes the dialog.
  const deletion = allowedDeletion(pendingDeletion, diagram, canEdit, canEditConnections);

  async function confirmDeletion() {
    if (!deletion) return;
    setPendingDeletion(null);
    if (selectedNodeId && deletion.nodeIds.includes(selectedNodeId)) {
      setSelectedNodeId(null);
      closePanel();
    }
    try {
      for (const id of deletion.nodeIds) await removeNode(id);
      for (const id of deletion.connectionIds) await deleteConnection(id);
    } catch {
      // useDiagram already put the reason in `error`, which the page shows.
    }
  }

  const openCreateAt = useCallback(
    (flowX: number, flowY: number, localX: number, localY: number, type?: NodeType | null) => {
      if (!canEdit) return;
      setCreatePos({ x: flowX, y: flowY });
      setCreateAnchor({ x: localX, y: localY });
      setCreateType(type ?? null);
      setPanelMode('create');
    },
    [canEdit],
  );

  // Dropping a palette tile onto the canvas opens the create form at the drop
  // point, pre-selected to the dropped node type (the user still names it).
  const handleDropNode = useCallback(
    (type: NodeType, flowX: number, flowY: number, localX: number, localY: number) => {
      openCreateAt(flowX, flowY, localX, localY, type);
    },
    [openCreateAt],
  );

  const handleEditData = useCallback(
    async (nodeId: string) => {
      if (!canEdit) return;
      // Open the edit panel immediately so there is no perceived delay. If the
      // node's full detail is already loaded (it was selected first), use it
      // straight away; otherwise show a spinner and fill in once it arrives.
      setPanelMode('edit');
      const cached =
        selectedDetail && selectedDetail.id === nodeId ? selectedDetail : null;
      if (cached) {
        setEditState(editStateFromDetail(cached));
        return;
      }
      setEditState({ nodeId, identity: '', graphData: {}, initial: null });
      const detail = await getNodeDetail(nodeId);
      if (!detail) {
        closePanel();
        return;
      }
      setEditState(editStateFromDetail(detail));
    },
    [canEdit, selectedDetail, getNodeDetail, closePanel],
  );

  // Double-clicking a node (or the panel's Edit button) selects it and opens
  // its full editable form.
  const openEditNode = useCallback(
    (nodeId: string) => {
      setSelectedNodeId(nodeId);
      if (canEdit) void handleEditData(nodeId);
    },
    [canEdit, handleEditData],
  );

  const startConnect = useCallback(
    (nodeId: string) => {
      if (!canEditConnections) return;
      setConnectError(null);
      setConnectingFrom(nodeId);
    },
    [canEditConnections],
  );

  // Permissions can be lost while a form or a pending connection is open
  // (access reloaded, version switched): close whatever is no longer allowed.
  useEffect(() => {
    if (!canEdit && (panelMode === 'create' || panelMode === 'edit')) {
      closePanel();
    }
  }, [canEdit, panelMode, closePanel]);
  useEffect(() => {
    if (!canEditConnections) {
      setConnectingFrom(null);
    }
  }, [canEditConnections]);

  // Safety net: reset per-diagram UI state when the open version changes.
  // The actual fix lives where versionId/projectId/orgId are set — see
  // clearNodeSelection — since by the time this effect runs, a sibling
  // effect reading the still-stale selectedNodeId may already have fired.
  useEffect(() => {
    clearNodeSelection();
  }, [versionId, clearNodeSelection]);

  // Load full detail of the selected node so its data shows immediately.
  useEffect(() => {
    let cancelled = false;
    if (!selectedNodeId) {
      setSelectedDetail(null);
      selectedIdentityRef.current = null;
      return;
    }
    const nodes = diagram?.nodes ?? [];
    const current = nodes.find((n) => n.id === selectedNodeId);
    if (current) {
      selectedIdentityRef.current = current.identity;
    } else if (diagram && selectedIdentityRef.current) {
      const replacement = nodes.find((n) => n.identity === selectedIdentityRef.current);
      if (replacement) {
        setSelectedNodeId(replacement.id);
        return;
      }
    }
    void getNodeDetail(selectedNodeId).then((d) => {
      if (!cancelled) setSelectedDetail(d);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedNodeId, diagram, getNodeDetail]);

  // Escape cancels a pending connection.
  useEffect(() => {
    if (!connectingFrom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectingFrom(null);
        setConnectError(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [connectingFrom]);

  const loadVersions = useCallback(async (selectId?: string) => {
    const request = ++versionRequest.current;
    clearNodeSelection();
    setVersionState({ project: projectId, list: [], selected: '' });
    setSelectorError(null);
    if (!projectId) return;
    try {
      const res = await projectsApi.listVersions(projectId);
      if (request !== versionRequest.current) return;
      const list = res.data.data ?? [];
      const preferred = selectId ?? preferredVersion;
      setVersionState({ project: projectId, list, selected: list.find(v => v.id === preferred)?.id ?? list[0]?.id ?? '' });
    } catch (err) {
      if (request === versionRequest.current) setSelectorError(getErrorMessage(err, 'No se pudieron cargar las versiones'));
    }
  }, [projectId, preferredVersion, clearNodeSelection]);
  const invalidateRequest = useCallback(() => { versionRequest.current++; }, []);
  useEffect(() => {
    void loadVersions();
    return invalidateRequest;
  }, [loadVersions, invalidateRequest]);

  const selectedNode = useMemo(
    () => diagram?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [diagram, selectedNodeId],
  );

  const connectingNode = useMemo(
    () => diagram?.nodes.find((n) => n.id === connectingFrom) ?? null,
    [diagram, connectingFrom],
  );

  const palette = paletteState(
    { hasDiagram: Boolean(versionId && diagram), diagramMode: mode === 'diagram', canEdit },
    paletteCollapsed,
  );

  // A node added by click or button goes in the middle of what is visible of the
  // canvas — right of the palette, left of the node panel, under the tool row —
  // clear of every other node. Drops and double clicks keep their own point.
  const newNodePosition = useCallback(() => {
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const fallback = { x: 120, y: 120 };
    if (!rect || !placerRef.current) return fallback;
    let left = rect.left + paletteRightEdge(palette) + CANVAS_TOOLS_INSET;
    let right = rect.right - PANEL_WIDTH - PANEL_RIGHT;
    if (right <= left) {
      left = rect.left;
      right = rect.right;
    }
    const top = Math.min(rect.top + CANVAS_TOOLS_CLEARANCE, rect.bottom);
    return placerRef.current({ x: (left + right) / 2, y: (top + rect.bottom) / 2 }) ?? fallback;
  }, [palette]);

  // Clicking a palette tile (or Enter/space on it) adds that node type in the visible middle.
  const handlePickFromPalette = useCallback(
    (type: NodeType) => {
      if (!canEdit) return;
      setCreatePos(newNodePosition());
      setCreateAnchor(null);
      setCreateType(type);
      setPanelMode('create');
    },
    [canEdit, newNodePosition],
  );

  function panelStyle(): CSSProperties {
    if (panelMode === 'create' && createAnchor) {
      const w = canvasWrapRef.current?.clientWidth ?? 1000;
      const h = canvasWrapRef.current?.clientHeight ?? 700;
      const left = Math.max(8, Math.min(createAnchor.x, w - PANEL_WIDTH - 8));
      // Never above the tool row's bottom edge, which floats over the panel.
      const top = Math.max(CANVAS_TOOLS_CLEARANCE, createAnchor.y);
      const spaceBelow = h - top - 8;
      const spaceAbove = createAnchor.y - CANVAS_TOOLS_CLEARANCE;
      // Anchor to whichever side has more room and cap the height to it, so the
      // panel always stays on-screen (it scrolls internally if it needs to).
      if (spaceBelow >= spaceAbove) {
        return { left, top, maxHeight: Math.max(120, spaceBelow) };
      }
      return { left, bottom: Math.max(8, h - createAnchor.y), maxHeight: Math.max(120, spaceAbove) };
    }
    // Under the tool row, so «Agregar nodo» never covers the help or the node's data.
    return { right: 16, top: CANVAS_TOOLS_CLEARANCE, maxHeight: `calc(100% - ${CANVAS_TOOLS_CLEARANCE + 16}px)` };
  }

  function toggleCreate() {
    if (!canEdit) return;
    if (panelMode === 'create') {
      closePanel();
    } else {
      setCreatePos(newNodePosition());
      setCreateAnchor(null);
      setCreateType(null);
      setPanelMode('create');
    }
  }

  // Same rule as NewVersionModal: a root version, or a branch of some version this person may branch.
  const canCreateVersion = canCreateRoot || versions.some((v) => canBranchFrom(v.id));
  const canAddNode = Boolean(versionId && diagram) && canEdit && mode === 'diagram';
  const showFirstVersionMessage =
    versions.length === 0 && !canCreateRoot && projectId && !accessLoading && !accessFailed;
  const canvasMessage = !projectId
    ? 'Elegí un proyecto en la barra superior para ver su cadena de valor.'
    : versions.length === 0
      ? 'Este proyecto todavía no tiene versiones. Creá una para armar un diagrama nuevo.'
      : 'Elegí una versión para empezar.';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h1 className="sr-only">Cadena de valor</h1>
      {/* Editor body — the canvas/map, with its tools, palette, alerts and hints floating on top.
          In the DOM the tools and the palette come first, so the tab order is tools → palette → canvas. */}
      <div className="relative flex min-h-0 flex-1">
        <div ref={canvasWrapRef} className="relative min-h-0 flex-1">
          {/* Tool row: version and view at the top left, «Agregar nodo» at the top right */}
          <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-3 p-3">
            <ToolCard className="min-w-0 flex-wrap">
              <div className="flex min-w-0 items-center gap-2 pl-1.5">
                <label htmlFor={versionSelectId} className="text-sm text-ink-500">
                  Versión
                </label>
                <select
                  id={versionSelectId}
                  className={`${controlCompact} min-w-0 max-w-48`}
                  value={versionId}
                  onChange={(e) => {
                    clearNodeSelection();
                    setVersionId(e.target.value);
                  }}
                  disabled={versions.length === 0}
                >
                  {versions.length === 0 && <option value="">Sin versiones</option>}
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              {canCreateVersion && (
                <Button
                  variant="ghost"
                  onClick={() => setIsNewVersionModalOpen(true)}
                  disabled={!projectId}
                  size="compact"
                  className="w-10 px-0!"
                  aria-label="Nueva versión"
                  title="Nueva versión"
                >
                  <PlusIcon className="h-4 w-4" />
                </Button>
              )}
              <ToolDivider />
              <SegmentedControl label="Vista" options={MODE_OPTIONS} value={mode} onChange={setMode} />
              {mode === 'map' && (
                <SegmentedControl
                  label="Proyección"
                  options={PROJECTION_OPTIONS}
                  value={projection}
                  onChange={setProjection}
                />
              )}
              {(loading || busy) && (
                <Spinner className="mx-1 h-4 w-4 text-brand-600" />
              )}
            </ToolCard>
            {canAddNode && (
              <ToolCard className="shrink-0">
                <Button size="compact" onClick={toggleCreate} disabled={busy}>
                  {panelMode === 'create' ? (
                    'Cancelar'
                  ) : (
                    <>
                      <PlusIcon className="h-4 w-4" />
                      Agregar nodo
                    </>
                  )}
                </Button>
              </ToolCard>
            )}
          </div>

          {palette !== 'hidden' && (
            <NodePalette
              onPick={handlePickFromPalette}
              disabled={busy}
              collapsed={palette === 'collapsed'}
              onToggle={() => setPaletteCollapsed(!paletteCollapsed)}
            />
          )}

          {/* Alerts and hints, under the tool row, right of the palette and clear of the node panel on the right */}
          <div
            className={
              `pointer-events-none absolute ${ALERTS_LEFT[palette]} top-18 z-30 flex flex-col items-start gap-2 ` +
              (mode === 'diagram' ? 'right-88' : 'right-3')
            }
          >
            {showFirstVersionMessage && (
              <p className="pointer-events-auto rounded-control border border-ink-100 bg-surface px-3 py-2 text-sm text-ink-600 shadow-raise">
                {FIRST_VERSION_ADMIN_MESSAGE}
              </p>
            )}
            {accessFailure && (
              <div className="pointer-events-auto w-full max-w-xl">
                <AccessFailureAlert message={accessFailure} onRetry={() => void retryAccess()} />
              </div>
            )}
            {(error || selectorError) && (
              <div className="pointer-events-auto w-full max-w-xl">
                <Alert tone="error">{error ?? selectorError}</Alert>
              </div>
            )}

            {/* Rejected-connection warning */}
            {connectError && (
              <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-warn-200 bg-warn-50 px-4 py-2 text-sm text-warn-800 shadow-float">
                <span>{connectError}</span>
                <button
                  onClick={() => setConnectError(null)}
                  className="-my-0.5 inline-flex min-h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-semibold text-warn-700 hover:bg-warn-100"
                >
                  Cerrar
                </button>
              </div>
            )}

            {/* Connect-mode hint */}
            {connectingFrom && (
              <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-brand-200 bg-brand-50 px-4 py-2 text-sm text-brand-800 shadow-float">
                <span>
                  Conectando desde <strong>{connectingNode?.name ?? 'nodo'}</strong>: hacé clic en el nodo de
                  destino
                </span>
                <button
                  onClick={() => setConnectingFrom(null)}
                  className="inline-flex min-h-6 items-center rounded-full px-2 text-xs font-semibold text-brand-900 hover:bg-brand-100"
                >
                  Cancelar (Esc)
                </button>
              </div>
            )}
          </div>

          {!versionId ? (
            <div className="flex h-full w-full items-center justify-center p-8 pt-20 text-center text-sm text-ink-500">
              {selectorError ? null : canvasMessage}
            </div>
          ) : !diagram ? (
            <div className="flex h-full w-full items-center justify-center">
              <Spinner className="h-6 w-6 text-brand-600" />
            </div>
          ) : (
            <div className="absolute inset-0">
              {mode === 'diagram' ? (
                <DiagramCanvas
                  key={versionId}
                  diagram={diagram}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={selectNode}
                  onMoveNode={moveNodeGraph}
                  onConnect={handleConnect}
                  onRequestDelete={setPendingDeletion}
                  onCreateAt={openCreateAt}
                  onDropNode={handleDropNode}
                  onEditNode={openEditNode}
                  connecting={!!connectingFrom}
                  canEdit={canEdit}
                  canEditConnections={canEditConnections}
                  palette={palette}
                  placerRef={placerRef}
                />
              ) : (
                <MapView
                  key={versionId}
                  diagram={diagram}
                  projection={projection}
                  selectedNodeId={selectedNodeId}
                  onSelectNode={selectNode}
                  onMoveGeo={moveNodeGeo}
                  canEdit={canEdit}
                />
              )}
            </div>
          )}

          {/* Floating menu */}
          {versionId && diagram && mode === 'diagram' && (
            <FloatingPanel style={panelStyle()}>
              {panelMode === 'create' && canEdit ? (
                <NodeFormPanel
                  mode="create"
                  busy={busy}
                  initialType={createType ?? undefined}
                  onClose={closePanel}
                  onSubmit={(spec, base, typeFields) =>
                    addNode(spec, base, typeFields, createPos.x, createPos.y)
                  }
                />
              ) : panelMode === 'edit' && editState && canEdit ? (
                editState.initial ? (
                  <NodeFormPanel
                    mode="edit"
                    busy={busy}
                    initial={editState.initial}
                    onClose={closePanel}
                    onSubmit={(spec, base, typeFields) =>
                      editNodeData(
                        editState.nodeId,
                        spec,
                        base,
                        typeFields,
                        editState.graphData,
                        editState.identity,
                      )
                    }
                  />
                ) : (
                  <div className="flex items-center justify-center p-8">
                    <Spinner className="h-6 w-6 text-brand-600" />
                  </div>
                )
              ) : selectedNode ? (
                <NodeDataPanel
                  node={selectedNode}
                  detail={selectedDetail}
                  busy={busy}
                  canEdit={canEdit}
                  canEditConnections={canEditConnections}
                  onUpdateBasics={updateNodeBasics}
                  onEditData={handleEditData}
                  onStartConnect={startConnect}
                  onRestore={(id) => {
                    void restoreNode(id);
                  }}
                  onDelete={(id) => setPendingDeletion({ nodeIds: [id], connectionIds: [] })}
                />
              ) : (
                <div className="p-4 text-sm text-ink-500">
                  Hacé doble clic en un espacio vacío del lienzo para agregar un nodo, o hacé clic en un nodo para ver sus datos.
                </div>
              )}
            </FloatingPanel>
          )}
        </div>
      </div>

      <DeleteElementsDialog
        description={deletion && diagram ? describeDeletion(deletion, diagram) : null}
        onConfirm={() => void confirmDeletion()}
        onCancel={() => setPendingDeletion(null)}
      />

      {projectId && (
        <NewVersionModal
          projectId={projectId}
          canCreateRoot={canCreateRoot}
          canBranchFrom={canBranchFrom}
          open={isNewVersionModalOpen}
          onClose={() => setIsNewVersionModalOpen(false)}
          onCreated={(createdId) => {
            loadVersions(createdId);
          }}
          defaultParentId={versionId || undefined}
        />
      )}
    </div>
  );
}
