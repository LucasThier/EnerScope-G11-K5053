import { useCallback, useEffect, useRef, useState } from 'react';
import { visibleDiagram } from '../utils/visibleDiagram';
import { diagramApi } from '../api/diagram';
import { getErrorMessage } from '../api/errors';
import {
  buildCreatePayload,
  buildNodePayload,
  type GraphDataInput,
  type NodeBaseValues,
  type NodeTypeSpec,
} from '../components/editor/nodeCatalog';
import type { Diagram, DiagramNode, NodeDetail, NodeState } from '../types/diagram';

interface UseDiagram {
  diagram: Diagram | null;
  loading: boolean;
  error: string | null;
  busy: boolean;
  /** `silent` leaves `loading` alone: used after a write, while `busy` already says something is going on. */
  reload: (options?: ReloadOptions) => Promise<void>;
  /** Changes when the diagram arrives after a node's data was edited: what was read of that node is out of date. */
  detailRevision: number;
  /** Shows a message in the alert over the canvas. */
  reportError: (message: string) => void;
  /** A failed `addNode` or `editNodeData` only rejects: the node form shows why. */
  addNode: (
    spec: NodeTypeSpec,
    base: NodeBaseValues,
    typeFields: Record<string, number>,
    x: number,
    y: number,
    /** `[longitude, latitude]` of a node created on the map; without it the node gets a default spot. */
    geo?: [number, number],
  ) => Promise<void>;
  /**
   * Deletes what was selected, one write after another and a single reload at the end. A node is soft-deleted: it is
   * marked `REMOVED` (state set on delete, never by hand). It stops at the first failure.
   */
  removeElements: (nodeIds: string[], connectionIds: string[]) => Promise<void>;
  /** Brings a `REMOVED` node back into the plan as `PROPOSED`. */
  restoreNode: (nodeId: string) => Promise<void>;
  updateNodeBasics: (nodeId: string, basics: { name?: string; state?: NodeState }) => Promise<void>;
  getNodeDetail: (nodeId: string) => Promise<NodeDetail | null>;
  editNodeData: (
    nodeId: string,
    spec: NodeTypeSpec,
    base: NodeBaseValues,
    typeFields: Record<string, number>,
    graphData: GraphDataInput,
    identity: string,
  ) => Promise<void>;
  addConnection: (fromNodeId: string, toNodeId: string) => Promise<void>;
  moveNodeGraph: (nodeId: string, x: number, y: number) => Promise<void>;
  moveNodeGeo: (nodeId: string, longitude: number, latitude: number) => Promise<void>;
}

interface ReloadOptions {
  silent?: boolean;
  /** Runs in the same tick as the new diagram, so both reach the screen in one render. */
  onApplied?: () => void;
}

/**
 * Loads and mutates the diagram of a single version. Structural changes (add /
 * delete node, connections) reload the diagram from the server to stay
 * consistent; position moves update local state and persist in the background so
 * dragging stays smooth and connections keep following their nodes.
 */
export function useDiagram(versionId: string | null): UseDiagram {
  const [diagram, setDiagram] = useState<Diagram | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentVersionIdRef = useRef(versionId);
  useEffect(() => {
    currentVersionIdRef.current = versionId;
  }, [versionId]);

  const [detailRevision, setDetailRevision] = useState(0);
  const requestId = useRef(0);
  const reload = useCallback(async ({ silent = false, onApplied }: ReloadOptions = {}) => {
    const request = ++requestId.current;
    if (!versionId) {
      setDiagram(null);
      setLoading(false);
      setError(null);
      return;
    }
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await diagramApi.get(versionId);
      if (request !== requestId.current) return;
      setDiagram(visibleDiagram(res.data.data ?? { versionId, nodes: [], connections: [] }));
      onApplied?.();
    } catch (err) {
      if (request === requestId.current) setError(getErrorMessage(err, 'No se pudo cargar el diagrama'));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [versionId]);

  const invalidateRequest = useCallback(() => { requestId.current++; }, []);
  useEffect(() => {
    void reload();
    return invalidateRequest;
  }, [reload, invalidateRequest]);

  const addNode = useCallback(
    async (
      spec: NodeTypeSpec,
      base: NodeBaseValues,
      typeFields: Record<string, number>,
      x: number,
      y: number,
      geo?: [number, number],
    ) => {
      if (!versionId) return;
      setBusy(true);
      setError(null);
      try {
        const payload = buildCreatePayload(spec, base, typeFields, x, y, geo);
        await diagramApi.addNode(versionId, payload);
        await reload({ silent: true });
      } finally {
        setBusy(false);
      }
    },
    [versionId, reload],
  );

  const setNodeState = useCallback(
    async (nodeId: string, state: NodeState, failure: string) => {
      if (!versionId) return;
      setBusy(true);
      setError(null);
      try {
        await diagramApi.updateBasics(versionId, nodeId, { state });
        await reload({ silent: true });
      } catch (err) {
        setError(getErrorMessage(err, failure));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [versionId, reload],
  );

  // "Deleting" a node marks it REMOVED rather than dropping it: the REMOVED
  // state is only ever set as the consequence of a delete, and the node stays in
  // the version's history so it can be restored.
  const removeElements = useCallback(
    async (nodeIds: string[], connectionIds: string[]) => {
      if (!versionId || nodeIds.length + connectionIds.length === 0) return;
      setBusy(true);
      setError(null);
      let written = 0;
      let failure = 'No se pudo eliminar el nodo';
      try {
        for (const id of nodeIds) {
          await diagramApi.updateBasics(versionId, id, { state: 'REMOVED' });
          written++;
        }
        failure = 'No se pudo eliminar la conexión';
        for (const id of connectionIds) {
          await diagramApi.deleteConnection(versionId, id);
          written++;
        }
        await reload({ silent: true });
      } catch (err) {
        // What was deleted before the failure must show as deleted. The reload clears the alert, so it goes first.
        if (written) await reload({ silent: true });
        setError(getErrorMessage(err, failure));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [versionId, reload],
  );

  const restoreNode = useCallback(
    (nodeId: string) => setNodeState(nodeId, 'PROPOSED', 'No se pudo restaurar el nodo'),
    [setNodeState],
  );

  const updateNodeBasics = useCallback(
    async (nodeId: string, basics: { name?: string; state?: NodeState }) => {
      if (!versionId) return;
      setBusy(true);
      setError(null);
      try {
        await diagramApi.updateBasics(versionId, nodeId, basics);
        await reload({ silent: true });
      } catch (err) {
        setError(getErrorMessage(err, 'No se pudo actualizar el nodo'));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [versionId, reload],
  );

  const getNodeDetail = useCallback(
    async (nodeId: string): Promise<NodeDetail | null> => {
      if (!versionId) return null;
      const requestedVersionId = versionId;
      try {
        const res = await diagramApi.getNodeDetail(versionId, nodeId);
        if (currentVersionIdRef.current !== requestedVersionId) return null;
        return res.data.data ?? null;
      } catch (err) {
        if (currentVersionIdRef.current !== requestedVersionId) return null;
        setError(getErrorMessage(err, 'No se pudieron cargar los datos del nodo'));
        return null;
      }
    },
    [versionId],
  );

  const editNodeData = useCallback(
    async (
      nodeId: string,
      spec: NodeTypeSpec,
      base: NodeBaseValues,
      typeFields: Record<string, number>,
      graphData: GraphDataInput,
      identity: string,
    ) => {
      if (!versionId) return;
      setBusy(true);
      setError(null);
      try {
        const payload = buildNodePayload(spec, base, typeFields, graphData, identity);
        await diagramApi.editNode(versionId, nodeId, payload);
        await reload({ silent: true, onApplied: () => setDetailRevision((revision) => revision + 1) });
      } finally {
        setBusy(false);
      }
    },
    [versionId, reload],
  );

  const addConnection = useCallback(
    async (fromNodeId: string, toNodeId: string) => {
      if (!versionId) return;
      setBusy(true);
      setError(null);
      try {
        await diagramApi.addConnection(versionId, { fromNodeId, toNodeId });
        await reload({ silent: true });
      } catch (err) {
        setError(getErrorMessage(err, 'No se pudo crear la conexión'));
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [versionId, reload],
  );

  const patchNodeLocally = useCallback((nodeId: string, updater: (n: DiagramNode) => DiagramNode) => {
    setDiagram((prev) =>
      prev
        ? { ...prev, nodes: prev.nodes.map((n) => (n.id === nodeId ? updater(n) : n)) }
        : prev,
    );
  }, []);

  const moveNodeGraph = useCallback(
    async (nodeId: string, x: number, y: number) => {
      if (!versionId) return;
      patchNodeLocally(nodeId, (n) => ({
        ...n,
        graphData: {
          graphPosition: { x, y },
          geographicalPosition: n.graphData?.geographicalPosition ?? null,
        },
      }));
      try {
        await diagramApi.updatePosition(versionId, nodeId, {
          graphPosition: { x, y },
          geographicalPosition: null,
        });
      } catch (err) {
        setError(getErrorMessage(err, 'No se pudo guardar la nueva posición'));
      }
    },
    [versionId, patchNodeLocally],
  );

  const moveNodeGeo = useCallback(
    async (nodeId: string, longitude: number, latitude: number) => {
      if (!versionId) return;
      patchNodeLocally(nodeId, (n) => ({
        ...n,
        graphData: {
          graphPosition: n.graphData?.graphPosition ?? null,
          geographicalPosition: { longitude, latitude },
        },
      }));
      try {
        await diagramApi.updatePosition(versionId, nodeId, {
          graphPosition: null,
          geographicalPosition: { longitude, latitude },
        });
      } catch (err) {
        setError(getErrorMessage(err, 'No se pudo guardar la nueva posición'));
      }
    },
    [versionId, patchNodeLocally],
  );

  return {
    diagram: diagram?.versionId === versionId ? diagram : null,
    loading,
    error,
    busy,
    reload,
    detailRevision,
    reportError: setError,
    addNode,
    removeElements,
    restoreNode,
    updateNodeBasics,
    getNodeDetail,
    editNodeData,
    addConnection,
    moveNodeGraph,
    moveNodeGeo,
  };
}
