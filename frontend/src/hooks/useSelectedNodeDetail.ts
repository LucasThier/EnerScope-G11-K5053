import { useCallback, useEffect, useRef, useState } from 'react';
import type { Diagram, NodeDetail } from '../types/diagram';

/**
 * The full detail of the selected node. It is read again only when it can have changed: another node is selected, what
 * the diagram shows of this one is different (name, state, position), or a node's data was edited
 * (`detailRevision`). A reload that leaves the node as it was, such as after deleting another one or connecting two,
 * reads nothing. An edit can give the node a new id: the selection then moves to the node with the same identity.
 */
export function useSelectedNodeDetail(
  diagram: Diagram | null,
  selectedNodeId: string | null,
  selectNodeId: (id: string) => void,
  detailRevision: number,
  getNodeDetail: (nodeId: string) => Promise<NodeDetail | null>,
) {
  const [selectedDetail, setSelectedDetail] = useState<NodeDetail | null>(null);
  const identityRef = useRef<string | null>(null);
  const diagramRef = useRef(diagram);
  diagramRef.current = diagram;
  const current = diagram?.nodes.find((n) => n.id === selectedNodeId);
  const shown = !diagram
    ? 'no diagram'
    : current
      ? JSON.stringify([current.name, current.state, current.graphData])
      : 'missing';

  useEffect(() => {
    let cancelled = false;
    if (!selectedNodeId) {
      setSelectedDetail(null);
      identityRef.current = null;
      return;
    }
    const latest = diagramRef.current;
    const node = latest?.nodes.find((n) => n.id === selectedNodeId);
    if (node) {
      identityRef.current = node.identity;
    } else if (latest && identityRef.current) {
      const replacement = latest.nodes.find((n) => n.identity === identityRef.current);
      if (replacement) {
        selectNodeId(replacement.id);
        return;
      }
    }
    void getNodeDetail(selectedNodeId).then((d) => {
      if (!cancelled) setSelectedDetail(d);
    });
    return () => {
      cancelled = true;
    };
    // `shown` and `detailRevision` are not read inside: they say when the node must be read again.
  }, [selectedNodeId, shown, detailRevision, selectNodeId, getNodeDetail]);

  const clearSelectedDetail = useCallback(() => setSelectedDetail(null), []);
  return { selectedDetail, clearSelectedDetail };
}
