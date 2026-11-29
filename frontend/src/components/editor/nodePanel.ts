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

export const NODE_PANEL_LABEL: Record<Exclude<NodePanelContent, null>, string> = {
  data: 'Datos del nodo',
  create: 'Agregar nodo',
  edit: 'Editar nodo',
};
