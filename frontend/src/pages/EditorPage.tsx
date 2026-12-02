import { useActiveProject } from '../hooks/useActiveProject';
import { useBlocker, useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { projectsApi } from '../api/projects';
import { getErrorMessage } from '../api/errors';
import { useDiagram } from '../hooks/useDiagram';
import { useSelectedNodeDetail } from '../hooks/useSelectedNodeDetail';
import { DiagramCanvas, type NewNodePlacer } from '../components/editor/DiagramCanvas';
import { useAuth } from '../hooks/useAuth';
import { useLocalPreference } from '../hooks/useLocalPreference';
import { MapView } from '../components/editor/MapView';
import { NodeDataPanel } from '../components/editor/NodeDataPanel';
import { NodeFormPanel, type NodeFormInitial } from '../components/editor/NodeFormPanel';
import { NodeTypeMenu } from '../components/editor/NodeTypeMenu';
import { DeleteElementsDialog } from '../components/editor/DeleteElementsDialog';
import { DiscardChangesDialog } from '../components/editor/DiscardChangesDialog';
import { NodeSidePanel } from '../components/editor/NodeSidePanel';
import { findCreatedNode, nodePanelContent } from '../components/editor/nodePanel';
import { shouldBlockNavigation, warnBeforeUnload } from '../components/editor/unsavedChanges';
import { CanvasHelp } from '../components/editor/CanvasHelp';
import { emptyDiagramMessage } from '../components/editor/canvasHelpText';
import {
  allowedDeletion,
  describeDeletion,
  type DeletionRequest,
} from '../components/editor/diagramInteraction';
import {
  CANVAS_BOTTOM_CLEARANCE,
  CANVAS_CONTROL_SLOTS,
  CANVAS_TOOLS_INSET,
  NODE_PANEL_COLUMN,
  TOOL_ROW_CELLS,
  TOOL_ROW_GRID,
  topClearance,
  toolsStacked,
  areaCenter,
  canvasRightInset,
  minimapOpenKey,
  newNodeArea,
  nodePanelPlacement,
} from '../components/editor/canvasLayout';
import {
  SegmentedControl,
  ToolCard,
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
import { diagramPositionForMapNode, MAP_PROJECTION_LABELS, type LngLat, type MapProjection } from '../components/editor/mapModel';
import { wouldCloseCycle } from '../utils/graphCycle';
import { GRAPH_CYCLE_MESSAGE } from '../utils/versionCsvImport';
import { Alert } from '../components/ui/Alert';
import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { PlusIcon } from '../components/ui/icons';
import { Spinner } from '../components/ui/Spinner';
import { IconButton } from '../components/ui/IconButton';
import type { NodeDetail, NodeType, VersionSummary } from '../types/diagram';
import { chipClasses } from '../components/ui/chipClasses';
import { selectCompact } from '../components/ui/controlClasses';

type Mode = 'diagram' | 'map';
type Projection = MapProjection;
type PanelMode = 'data' | 'create' | 'edit';

const MODE_OPTIONS: SegmentOption<Mode>[] = [
  { value: 'diagram', label: 'Diagrama' },
  { value: 'map', label: 'Mapa' },
];
// 2D: the flat map with a badge per node. 3D: the tilted globe with a small 3D model per node.
const PROJECTION_OPTIONS: SegmentOption<Projection>[] = [
  { value: 'mercator', label: MAP_PROJECTION_LABELS.mercator },
  { value: 'globe', label: MAP_PROJECTION_LABELS.globe },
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

/** Only the latest focus request is alive: an older one must not take the focus back from it. */
let latestFocusRequest = 0;

/**
 * Focuses what `find` returns as soon as it can take the focus: closing the node form changes the panel and the
 * canvas over the next frames, and a node just drawn is not focusable at once. It keeps watching for a few frames,
 * because a saved node may come back from the server under another id and replace the element just focused. It
 * focuses again only if the focus was lost that way, and stops as soon as the person moves it somewhere else.
 */
function focusWhenReady(find: () => HTMLElement | null | undefined) {
  const request = ++latestFocusRequest;
  let placed: HTMLElement | null = null;
  const attempt = (frames: number) => {
    if (request !== latestFocusRequest) return;
    const active = document.activeElement;
    const lost = active === null || active === document.body;
    if (placed && !lost && active !== placed) return;
    if (!placed || lost) {
      const element = find();
      element?.focus();
      if (element && document.activeElement === element) placed = element;
    }
    if (frames > 0) requestAnimationFrame(() => attempt(frames - 1));
  };
  requestAnimationFrame(() => attempt(60));
}

/** The help popover's width (`w-80`) plus the 12px gaps either side: alerts keep clear of it while it is open. */
const HELP_POPOVER_CLEARANCE = 320 + 2 * CANVAS_TOOLS_INSET;

/**
 * The visual editor of the active project (picked in the top bar): choose a version on the
 * canvas, then edit the diagram on a canvas or a map. Like Inicio, the page names itself in
 * its own `h1` (a `PageHeader` over the canvas column, inside `main`), not in the top bar;
 * the canvas fills the rest, and its tools, alerts and hints float over it. The node panel is a column docked to
 * its right, open only while a node is selected or a node form is open.
 */
export function EditorPage() {
  const { activeProject, isLoading } = useActiveProject();
  // A reload of the list keeps the workspace, and what is typed in it, mounted. One is asked for from here when the
  // project's access answers 403: unmounting would ask again on every remount, in a loop.
  if (isLoading && !activeProject) return <p role="status">Cargando proyectos…</p>;
  return <EditorWorkspace key={activeProject?.id ?? 'empty'} />;
}
function EditorWorkspace() {
  const { activeProject, registerLeaveGuard } = useActiveProject();
  const [searchParams] = useSearchParams();
  const preferredVersion = searchParams.get('versionId');
  // Changing project remounts this workspace (see EditorPage), which resets every selection.
  const projectId = activeProject?.id ?? '';
  const scenariosPath = projectId
    ? `/projects/${encodeURIComponent(projectId)}/scenario-configurations`
    : undefined;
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
  // Where a node created on the map goes on the Earth; `null` for one created in the diagram (it gets a default spot).
  const [createGeo, setCreateGeo] = useState<LngLat | null>(null);
  const [createType, setCreateType] = useState<NodeType | null>(null);
  // Bumped every time a create form is asked for, so it starts again even if one was already open.
  const [createRequest, setCreateRequest] = useState(0);
  const [editState, setEditState] = useState<EditState | null>(null);
  const [isNewVersionModalOpen, setIsNewVersionModalOpen] = useState(false);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [pendingDeletion, setPendingDeletion] = useState<DeletionRequest | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const bottomRowRef = useRef<HTMLDivElement | null>(null);
  const placerRef = useRef<NewNodePlacer | null>(null);
  const mapCenterRef = useRef<(() => LngLat | null) | null>(null);
  const { user } = useAuth();
  const [minimapOpen, setMinimapOpen] = useLocalPreference<boolean>(minimapOpenKey(user?.id), false);
  const [helpOpen, setHelpOpen] = useState(false);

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
  // Leaving the screen (links, back button) is held by the router; a change of project, which does not navigate
  // here, by the provider; reloading or closing the tab, by the browser's own warning.
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    shouldBlockNavigation(panelDirtyRef.current, currentLocation, nextLocation));
  useEffect(() => registerLeaveGuard(guardPanel), [registerLeaveGuard, guardPanel]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => warnBeforeUnload(panelDirtyRef.current, event);
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  const discardAndContinue = () => {
    const action = pendingDiscard;
    panelDirtyRef.current = false;
    setPendingDiscard(null);
    if (blocker.state === 'blocked') blocker.proceed();
    else action?.();
  };
  const keepEditing = () => {
    setPendingDiscard(null);
    if (blocker.state === 'blocked') blocker.reset();
    setSelectionEpoch((epoch) => epoch + 1);
  };

  const {
    diagram,
    loading,
    error,
    busy,
    reportError,
    addNode: addNodeRaw,
    removeElements: removeElementsRaw,
    restoreNode: restoreNodeRaw,
    updateNodeBasics: updateNodeBasicsRaw,
    getNodeDetail,
    editNodeData: editNodeDataRaw,
    detailRevision,
    addConnection: addConnectionRaw,
    moveNodeGraph: moveNodeGraphRaw,
    moveNodeGeo: moveNodeGeoRaw,
  } = useDiagram(versionId || null);
  const { selectedDetail, clearSelectedDetail } = useSelectedNodeDetail(
    diagram,
    selectedNodeId,
    setSelectedNodeId,
    detailRevision,
    getNodeDetail,
  );
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  // The create request in flight: its node is selected once the reloaded diagram shows it.
  const pendingCreatedRef = useRef<Parameters<typeof findCreatedNode>[1] | null>(null);

  // Every mutation re-checks its permission here, so no entry point (button,
  // double click, key, drag, drop) can write without it.
  const addNode = useCallback<typeof addNodeRaw>(
    async (...args) => {
      if (!canEdit) return;
      const [spec, base] = args;
      pendingCreatedRef.current = {
        knownIds: new Set(diagramRef.current?.nodes.map((n) => n.id)),
        name: base.name,
        nodeType: spec.type,
      };
      try {
        await addNodeRaw(...args);
      } catch (err) {
        pendingCreatedRef.current = null;
        throw err;
      }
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
  const removeElements = useCallback<typeof removeElementsRaw>(
    async (nodeIds, connectionIds) => {
      await removeElementsRaw(canEdit ? nodeIds : [], canEditConnections ? connectionIds : []);
    },
    [canEdit, canEditConnections, removeElementsRaw],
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
      // Warned, not blocked: the connection is saved, and the simulator is the one that refuses a cycle.
      const closesCycle = wouldCloseCycle(diagram?.connections ?? [], fromNodeId, toNodeId);
      addConnection(fromNodeId, toNodeId).then(
        () => {
          if (closesCycle) setConnectError(GRAPH_CYCLE_MESSAGE);
        },
        () => {
          /* useDiagram already shows why the connection was not created */
        },
      );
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
    pendingCreatedRef.current = null;
    closePanel();
    setSelectedNodeId(null);
    clearSelectedDetail();
    setConnectingFrom(null);
    setConnectError(null);
    setPendingDeletion(null);
  }, [closePanel, clearSelectedDetail]);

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
      await removeElements(deletion.nodeIds, deletion.connectionIds);
    } catch {
      // useDiagram already put the reason in `error`, which the page shows.
    }
  }

  // A double click on empty canvas opens the create form (in the node panel) for a node at that point.
  // No type was chosen yet: the form's first field, which takes the focus, is the type selector.
  const openCreateAt = useCallback(
    (flowX: number, flowY: number) => {
      if (!canEdit) return;
      guardPanel(() => {
        setCreatePos({ x: flowX, y: flowY });
        setCreateGeo(null);
        setCreateType(null);
        setPanelMode('create');
        setCreateRequest((request) => request + 1);
      });
    },
    [canEdit, guardPanel],
  );

  // A double click on the empty map does the same at that point of the Earth; in the diagram the node goes under the
  // others, on the first free spot.
  const openCreateAtGeo = useCallback(
    (longitude: number, latitude: number) => {
      if (!canEdit) return;
      guardPanel(() => {
        setCreatePos(diagramPositionForMapNode(diagramRef.current?.nodes ?? []));
        setCreateGeo([longitude, latitude]);
        setCreateType(null);
        setPanelMode('create');
        setCreateRequest((request) => request + 1);
      });
    },
    [canEdit, guardPanel],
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
  // A docked panel takes its column out of the canvas; a floating one does not. The width says how deep the tool row is.
  const canvasWidth = bodyWidth - (panelOpen && panelPlacement === 'docked' ? NODE_PANEL_COLUMN : 0);
  const toolsClearance = topClearance(canvasWidth);
  // On a narrow map the bottom row holds 2D/3D and «Agregar nodo» between the zoom and «Referencias»: only its «+».
  const mapToolsNarrow = toolsStacked(canvasWidth);
  const titleId = useId();

  // A node added from the «Agregar nodo» menu goes in the middle of what is visible of the
  // canvas — between the two tool rows, left of the node panel as it will be once the
  // form opens — clear of every other node. A double click keeps its own point.
  const newNodePosition = useCallback(() => {
    const rect = canvasWrapRef.current?.getBoundingClientRect();
    const fallback = { x: 120, y: 120 };
    if (!rect || !placerRef.current) return fallback;
    const area = newNodeArea(rect, { placement: panelPlacement, open: panelOpen });
    return placerRef.current(areaCenter(area)) ?? fallback;
  }, [panelPlacement, panelOpen]);

  // Choosing a type in the «Agregar nodo» menu opens the create form on that type; the node
  // is created only when the form is sent.
  const handlePickType = useCallback(
    (type: NodeType) => {
      if (!canEdit) return;
      guardPanel(() => {
        if (mode === 'map') {
          // On the map the node goes in the middle of what is visible, and under the others in the diagram.
          setCreatePos(diagramPositionForMapNode(diagramRef.current?.nodes ?? []));
          setCreateGeo(mapCenterRef.current?.() ?? null);
        } else {
          setCreatePos(newNodePosition());
          setCreateGeo(null);
        }
        setCreateType(type);
        setPanelMode('create');
        setCreateRequest((request) => request + 1);
      });
    },
    [canEdit, mode, newNodePosition, guardPanel],
  );

  // The node just created is selected as soon as the diagram brings it; the canvas then keeps it in view.
  useEffect(() => {
    const pending = pendingCreatedRef.current;
    if (!pending || !diagram) return;
    const created = findCreatedNode(diagram.nodes, pending);
    if (!created) return;
    pendingCreatedRef.current = null;
    setConnectingFrom(null);
    setSelectedNodeId(created.id);
  }, [diagram]);

  // The node form's ✕, «Cancelar», Escape and a successful save. The focus goes back to what the form came from:
  // «Agregar nodo» after creating (or not), the node after editing. Asks first if something would be lost.
  function closeForm() {
    const from = panelMode;
    const edited = editState;
    guardPanel(() => {
      closePanel();
      if (from === 'create') {
        // «Agregar nodo» takes the focus back, in the diagram and on the map; it is waited for, since it stays
        // disabled until the save is over. Without it (the permission was lost), the current view takes it.
        focusWhenReady(() =>
          bottomRowRef.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]:not(:disabled)') ??
          canvasWrapRef.current?.querySelector<HTMLElement>(
            `[data-slot="${CANVAS_CONTROL_SLOTS.view}"] button[aria-pressed="true"]`,
          ),
        );
        return;
      }
      focusWhenReady(() => {
        const nodes = diagramRef.current?.nodes;
        const node = nodes?.find((n) => n.id === edited?.nodeId) ?? nodes?.find((n) => n.identity === edited?.identity);
        if (!node) return null;
        const id = CSS.escape(node.id);
        return canvasWrapRef.current?.querySelector<HTMLElement>(
          `.react-flow__node[data-id="${id}"], [data-node-id="${id}"]`,
        );
      });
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
  const canAddNode = Boolean(versionId && diagram) && canEdit;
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
      {/* Editor body: the canvas column (the page's title, then the canvas/map with its tools, alerts and hints
          floating on top) and the node panel beside it. In the DOM the top tools come first and the bottom ones
          next, before the canvas, so the tab order is top row → «Agregar nodo» → canvas → panel. */}
      <div ref={bodyRef} className="relative flex min-h-0 flex-1">
        <main aria-labelledby={titleId} className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* The same header and place as Inicio's: 24px from the left and 32px under the top bar. */}
          <PageHeader spaced={false} title="Cadena de valor" titleId={titleId} className="shrink-0 px-6 pt-8 pb-2" />
          <div ref={canvasWrapRef} data-canvas-bounds="" className="relative min-h-0 min-w-0 flex-1">
            {/* Top tool row: the version at the left, the view in the middle, the help at the right; on a narrow
                canvas, two lines (TOOL_ROW_GRID) */}
            <div className="@container pointer-events-none absolute inset-x-0 top-0 z-30">
              <div className={`items-start p-3 ${TOOL_ROW_GRID}`}>
                <div data-slot={CANVAS_CONTROL_SLOTS.version} className={TOOL_ROW_CELLS.version}>
                  <ToolCard className="min-w-0 max-w-full">
                    <div className="flex min-w-0 items-center gap-2 pl-1.5">
                      <label htmlFor={versionSelectId} className="text-sm text-ink-500">
                        Versión
                      </label>
                      <select
                        id={versionSelectId}
                        className={`${selectCompact} min-w-0 max-w-48 max-md:-my-0.5`}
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
                      <IconButton
                        label="Nueva versión"
                        title="Nueva versión"
                        onClick={() => setIsNewVersionModalOpen(true)}
                        disabled={!projectId}
                        className="-my-0.5"
                      >
                        <PlusIcon className="h-4 w-4" />
                      </IconButton>
                    )}
                    {(loading || busy) && (
                      <Spinner className="mx-1 h-4 w-4 text-brand-600" />
                    )}
                  </ToolCard>
                </div>
                <div data-slot={CANVAS_CONTROL_SLOTS.view} className={TOOL_ROW_CELLS.view}>
                  <ToolCard>
                    <SegmentedControl label="Vista" options={MODE_OPTIONS} value={mode} onChange={setMode} />
                  </ToolCard>
                </div>
                <div data-slot={CANVAS_CONTROL_SLOTS.help} className={TOOL_ROW_CELLS.help}>
                  {versionId && diagram && (
                    <ToolCard>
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
              </div>
            </div>

            {/* Bottom tool row, in the middle of the visible canvas: «Agregar nodo» in the diagram, the projection
                on the map. Zoom (bottom left) and «Minimapa» (bottom right) belong to the diagram and the map. */}
            {versionId && diagram && (
              <div
                ref={bottomRowRef}
                data-slot={mode === 'diagram' ? CANVAS_CONTROL_SLOTS.addNode : CANVAS_CONTROL_SLOTS.projection}
                className="pointer-events-none absolute bottom-0 left-0 z-30 flex justify-center gap-2 p-3"
                style={{ right: rightInset }}
              >
                {mode === 'map' && (
                  <ToolCard>
                    <SegmentedControl
                      label="Proyección"
                      options={PROJECTION_OPTIONS}
                      value={projection}
                      onChange={setProjection}
                    />
                  </ToolCard>
                )}
                {canAddNode && (
                  <ToolCard>
                    <NodeTypeMenu onPick={handlePickType} disabled={busy} iconOnly={mode === 'map' && mapToolsNarrow} />
                  </ToolCard>
                )}
              </div>
            )}

            {/* Alerts and hints, under the top tool row, clear of the open help and of a node panel floating
                over the canvas */}
            <div
              className="pointer-events-none absolute left-3 z-30 flex flex-col items-start gap-2 md:left-6"
              style={{ top: toolsClearance, right: rightInset + (helpOpen ? HELP_POPOVER_CLEARANCE : CANVAS_TOOLS_INSET) }}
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

              {/* Rejected-connection warning, or the notice that the new connection closed a cycle */}
              {connectError && (
                <div role="status" aria-live="polite" className="pointer-events-auto flex items-center gap-3 rounded-full border border-warn-200 bg-warn-50 px-4 py-2 text-sm text-warn-800 shadow-float">
                  <span>{connectError}</span>
                  <button
                    onClick={() => setConnectError(null)}
                    className={chipClasses('warn')}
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
                    className={chipClasses('brand')}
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
                    onEditNode={openEditNode}
                    connecting={!!connectingFrom}
                    canEdit={canEdit}
                    canEditConnections={canEditConnections}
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
                    onEditNode={openEditNode}
                    onRequestDelete={setPendingDeletion}
                    onCreateAt={openCreateAtGeo}
                    connecting={!!connectingFrom}
                    canEdit={canEdit}
                    canEditConnections={canEditConnections}
                    rightInset={rightInset}
                    centerRef={mapCenterRef}
                  />
                )}
              </div>
            )}

            {/* An empty diagram says so in the free part of the canvas; who may edit is pointed to «Agregar nodo». */}
            {empty && (
              <div
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-3"
                style={{
                  paddingLeft: CANVAS_TOOLS_INSET,
                  paddingTop: toolsClearance,
                  paddingBottom: CANVAS_BOTTOM_CLEARANCE,
                  paddingRight: rightInset + CANVAS_TOOLS_INSET,
                }}
              >
                <Card className="pointer-events-auto flex max-w-sm flex-col items-center gap-3 text-center">
                  <p className="text-sm font-semibold text-ink-800">{empty.title}</p>
                  {empty.hint && <p className="text-sm text-ink-600">{empty.hint}</p>}
                </Card>
              </div>
            )}

          </div>
        </main>

        {/* The node panel: docked to the right of the canvas, in the diagram and on the map alike. */}
        {panelContent && (
          <NodeSidePanel content={panelContent} placement={panelPlacement} toolsClearance={toolsClearance}>
            {panelContent === 'create' ? (
              <NodeFormPanel
                key={createRequest}
                mode="create"
                busy={busy}
                initialType={createType ?? undefined}
                onClose={closeForm}
                onDirtyChange={setPanelDirty}
                scenariosPath={scenariosPath}
                onDetachedError={reportError}
                onSubmit={(spec, base, typeFields) =>
                  addNode(spec, base, typeFields, createPos.x, createPos.y, createGeo ?? undefined)
                }
              />
            ) : panelContent === 'edit' && editState ? (
              editState.initial ? (
                <NodeFormPanel
                  mode="edit"
                  busy={busy}
                  initial={editState.initial}
                  onClose={closeForm}
                  onDirtyChange={setPanelDirty}
                  scenariosPath={scenariosPath}
                  onDetachedError={reportError}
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

      <DiscardChangesDialog
        open={pendingDiscard !== null || blocker.state === 'blocked'}
        onKeepEditing={keepEditing}
        onDiscard={discardAndContinue}
      />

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
