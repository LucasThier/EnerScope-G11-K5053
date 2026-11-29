/* What the node panel beside the value-chain canvas shows, kept pure so it can be tested without a browser. */

/** What the node panel is showing. `null` keeps it closed. */
export type NodePanelContent = 'data' | 'create' | 'edit' | null;

/**
 * The panel opens only with something to show: a create or edit form (only
 * with permission to edit), else the selected node's data. Nothing selected,
 * nothing open: the canvas gets its full width back.
 */
export function nodePanelContent(state: {
  hasDiagram: boolean;
  panelMode: 'data' | 'create' | 'edit';
  canEdit: boolean;
  hasEditState: boolean;
  hasSelectedNode: boolean;
}): NodePanelContent {
  if (!state.hasDiagram) return null;
  if (state.panelMode === 'create' && state.canEdit) return 'create';
  if (state.panelMode === 'edit' && state.hasEditState && state.canEdit) return 'edit';
  return state.hasSelectedNode ? 'data' : null;
}

/**
 * The node a create request just added, found in the reloaded diagram: one that was not there before, of that type,
 * preferably with the name that was sent. `null` while the diagram does not show it yet.
 */
export function findCreatedNode<T extends { id: string; name: string; type: { nodeType: string } }>(
  nodes: T[],
  created: { knownIds: ReadonlySet<string>; name: string; nodeType: string },
): T | null {
  const added = nodes.filter((node) => !created.knownIds.has(node.id) && node.type.nodeType === created.nodeType);
  return added.find((node) => node.name === created.name) ?? (added.length === 1 ? added[0] : null);
}

export const NODE_PANEL_LABEL: Record<Exclude<NodePanelContent, null>, string> = {
  data: 'Datos del nodo',
  create: 'Agregar nodo',
  edit: 'Editar nodo',
};
