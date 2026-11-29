import { useActiveProject } from '../hooks/useActiveProject';
import { useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { DiscardChangesDialog } from '../components/editor/DiscardChangesDialog';
import { NodeSidePanel } from '../components/editor/NodeSidePanel';
import { nodePanelContent } from '../components/editor/nodePanel';
import { CanvasHelp } from '../components/editor/CanvasHelp';
import { emptyDiagramMessage } from '../components/editor/canvasHelpText';
import {
  allowedDeletion,
  describeDeletion,
  type DeletionRequest,
} from '../components/editor/diagramInteraction';
import {
  ALERTS_LEFT,
  CANVAS_TOOLS_CLEARANCE,
  CANVAS_TOOLS_INSET,
  canvasRightInset,
  minimapOpenKey,
  newNodeArea,
  nodePanelPlacement,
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
import { Card } from '../components/ui/Card';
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

/** The help popover's width (`w-80`) plus the 12px gaps either side: alerts keep clear of it while it is open. */
const HELP_POPOVER_CLEARANCE = 320 + 2 * CANVAS_TOOLS_INSET;

/**
 * The visual editor of the active project (picked in the top bar): choose a version on the
 * canvas, then edit the diagram on a canvas or a map. The canvas fills everything under the
 * top bar; its tools, alerts and hints float over it. The node panel is a column docked to
 * its right, open only while a node is selected or a node form is open.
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
  const [minimapOpen, setMinimapOpen] = useLocalPreference<boolean>(minimapOpenKey(user?.id), false);
  const [helpOpen, setHelpOpen] = useState(false);
  const selectedIdentityRef = useRef<string | null>(null);

  // The editor body's width decides whether the node panel docks beside the canvas or floats over it.
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [bodyWidth, setBodyWidth] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth));
  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const update = () => setBodyWidth(body.clientWidth);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);
  const panelPlacement = nodePanelPlacement(bodyWidth);

  // Unsaved edits in the node panel: the panels report them, and whatever would
  // drop them (another node, no selection, closing, another form) asks first.
  const panelDirtyRef = useRef(false);
  const setPanelDirty = useCallback((dirty: boolean) => {
    panelDirtyRef.current = dirty;
  }, []);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
  // Bumped when a selection change is refused, so the canvas shows the kept selection again.
  const [selectionEpoch, setSelectionEpoch] = useState(0);
  const guardPanel = useCallback((action: () => void) => {
    if (!panelDirtyRef.current) {
      action();
      return;
    }
    setPendingDiscard(() => action);
  }, []);
  const discardAndContinue = () => {
    const action = pendingDiscard;
    panelDirtyRef.current = false;
    setPendingDiscard(null);
    action?.();
  };
  const keepEditing = () => {
    setPendingDiscard(null);
    setSelectionEpoch((epoch) => epoch + 1);
  };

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
  const selectNodeNow = useCallback(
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
  // What the canvas and the map call: asks first when the change would drop unsaved panel edits.
  const selectNode = useCallback(
    (id: string | null) => {
      const dropsPanel =
        id === null ? panelMode === 'data' && selectedNodeId !== null : id !== selectedNodeId || panelMode !== 'data';
      if (dropsPanel) guardPanel(() => selectNodeNow(id));
      else selectNodeNow(id);
    },
    [panelMode, selectedNodeId, guardPanel, selectNodeNow],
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

  // A double click on empty canvas opens the create form (in the node panel) for a node at that point.
  const openCreateAt = useCallback(
    (flowX: number, flowY: number, type?: NodeType | null) => {
      if (!canEdit) return;
      guardPanel(() => {
        setCreatePos({ x: flowX, y: flowY });
        setCreateType(type ?? null);
        setPanelMode('create');
      });
    },
    [canEdit, guardPanel],
  );

  // Dropping a palette tile onto the canvas opens the create form for the drop
  // point, pre-selected to the dropped node type (the user still names it).
  const handleDropNode = useCallback(
    (type: NodeType, flowX: number, flowY: number) => {
      openCreateAt(flowX, flowY, type);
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
      if (panelMode === 'edit' && editState?.nodeId === nodeId) return;
      guardPanel(() => {
        setSelectedNodeId(nodeId);
        if (canEdit) void handleEditData(nodeId);
      });
    },
    [canEdit, handleEditData, guardPanel, panelMode, editState],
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

  const panelContent = nodePanelContent({
    hasDiagram: Boolean(versionId && diagram),
    panelMode,
    canEdit,
    hasEditState: editState !== null,
    hasSelectedNode: selectedNode !== null,
  });
  const panelOpen = panelContent !== null;
  // Only a panel floating over the canvas (under the tool row) pushes what floats on the canvas's right side below the row.
  const rightInset = canvasRightInset(panelPlacement, panelOpen);

  // A node added by click or button goes in the middle of what is visible of the
  // canvas — right of the palette, left of the node panel as it will be once the
  // form opens, under the tool row — clear of every other node. Drops and double
  // clicks keep their own point.
  const newNodePosition = useCallback(() => {
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const fallback = { x: 120, y: 120 };
    if (!rect || !placerRef.current) return fallback;
    const area = newNodeArea(rect, palette, { placement: panelPlacement, open: panelOpen });
    return placerRef.current({ x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 }) ?? fallback;
  }, [palette, panelPlacement, panelOpen]);

  // Clicking a palette tile (or Enter/space on it) adds that node type in the visible middle.
  const handlePickFromPalette = useCallback(
    (type: NodeType) => {
      if (!canEdit) return;
      guardPanel(() => {
        setCreatePos(newNodePosition());
        setCreateType(type);
        setPanelMode('create');
      });
    },
    [canEdit, newNodePosition, guardPanel],
  );

  function toggleCreate() {
    if (!canEdit) return;
    guardPanel(() => {
      if (panelMode === 'create') {
        closePanel();
      } else {
        setCreatePos(newNodePosition());
        setCreateType(null);
        setPanelMode('create');
      }
    });
  }

  // The data panel's close button clears the selection; the focus goes back to the node.
  function closeDataPanel() {
    const nodeId = selectedNodeId;
    guardPanel(() => {
      selectNodeNow(null);
      if (nodeId && mode === 'diagram') {
        requestAnimationFrame(() => {
          canvasWrapRef.current
            ?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)
            ?.focus();
        });
      }
    });
  }

  // Same rule as NewVersionModal: a root version, or a branch of some version this person may branch.
  const canCreateVersion = canCreateRoot || versions.some((v) => canBranchFrom(v.id));
  const canAddNode = Boolean(versionId && diagram) && canEdit && mode === 'diagram';
  const empty = mode === 'diagram' && diagram !== null && Boolean(versionId) && diagram.nodes.length === 0
    ? emptyDiagramMessage(canEdit)
    : null;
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
      <div ref={bodyRef} className="relative flex min-h-0 flex-1">
        <div ref={canvasWrapRef} className="relative min-h-0 min-w-0 flex-1">
          {/* Tool row: version and view at the top left, «Agregar nodo» and the help at the top right */}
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
                    const next = e.target.value;
                    guardPanel(() => {
                      clearNodeSelection();
                      setVersionId(next);
                    });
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
            {versionId && diagram && (
              <ToolCard className="shrink-0">
                {canAddNode && (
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
                )}
                <CanvasHelp
                  open={helpOpen}
                  onOpenChange={setHelpOpen}
                  mode={mode}
                  canEdit={canEdit}
                  canEditConnections={canEditConnections}
                />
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

          {/* Alerts and hints, under the tool row, right of the palette, clear of the open help and of a
              node panel floating over the canvas */}
          <div
            className={`pointer-events-none absolute ${ALERTS_LEFT[palette]} top-18 z-30 flex flex-col items-start gap-2`}
            style={{ right: rightInset + (helpOpen ? HELP_POPOVER_CLEARANCE : CANVAS_TOOLS_INSET) }}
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
                  onCreateAt={(flowX, flowY) => openCreateAt(flowX, flowY)}
                  onDropNode={handleDropNode}
                  onEditNode={openEditNode}
                  connecting={!!connectingFrom}
                  canEdit={canEdit}
                  canEditConnections={canEditConnections}
                  palette={palette}
                  placerRef={placerRef}
                  minimapOpen={minimapOpen}
                  onToggleMinimap={() => setMinimapOpen(!minimapOpen)}
                  rightInset={rightInset}
                  selectionEpoch={selectionEpoch}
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
                  rightInset={rightInset}
                />
              )}
            </div>
          )}

          {/* An empty diagram says so in the free part of the canvas, with the main action for who may edit. */}
          {empty && (
            <div
              className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-3"
              style={{ paddingLeft: paletteRightEdge(palette) + CANVAS_TOOLS_INSET, paddingTop: CANVAS_TOOLS_CLEARANCE, paddingRight: rightInset + CANVAS_TOOLS_INSET }}
            >
              <Card className="pointer-events-auto flex max-w-sm flex-col items-center gap-3 text-center">
                <p className="text-sm font-semibold text-ink-800">{empty.title}</p>
                {empty.hint && (
                  <>
                    <p className="text-sm text-ink-600">{empty.hint}</p>
                    <Button size="compact" onClick={toggleCreate} disabled={busy || panelMode === 'create'}>
                      <PlusIcon className="h-4 w-4" />
                      Agregar el primer nodo
                    </Button>
                  </>
                )}
              </Card>
            </div>
          )}

        </div>

        {/* The node panel: docked to the right of the canvas, in the diagram and on the map alike. */}
        {panelContent && (
          <NodeSidePanel content={panelContent} placement={panelPlacement}>
            {panelContent === 'create' ? (
              <NodeFormPanel
                mode="create"
                busy={busy}
                initialType={createType ?? undefined}
                onClose={() => guardPanel(closePanel)}
                onDirtyChange={setPanelDirty}
                onSubmit={(spec, base, typeFields) =>
                  addNode(spec, base, typeFields, createPos.x, createPos.y)
                }
              />
            ) : panelContent === 'edit' && editState ? (
              editState.initial ? (
                <NodeFormPanel
                  mode="edit"
                  busy={busy}
                  initial={editState.initial}
                  onClose={() => guardPanel(closePanel)}
                  onDirtyChange={setPanelDirty}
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
                key={selectedNode.id}
                node={selectedNode}
                detail={selectedDetail}
                busy={busy}
                canEdit={canEdit}
                canEditConnections={canEditConnections}
                onUpdateBasics={updateNodeBasics}
                onEditData={(id) => guardPanel(() => void handleEditData(id))}
                onStartConnect={startConnect}
                onRestore={(id) => {
                  void restoreNode(id);
                }}
                onDelete={(id) => setPendingDeletion({ nodeIds: [id], connectionIds: [] })}
                onClose={closeDataPanel}
                onDirtyChange={setPanelDirty}
              />
            ) : null}
          </NodeSidePanel>
        )}
      </div>

      <DiscardChangesDialog open={pendingDiscard !== null} onKeepEditing={keepEditing} onDiscard={discardAndContinue} />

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
