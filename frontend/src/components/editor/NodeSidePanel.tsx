import type { ReactNode } from 'react';
import { Card } from '../ui/Card';
import { CANVAS_TOOLS_CLEARANCE, CANVAS_TOOLS_INSET, EDITOR_HEADER_HEIGHT, type NodePanelPlacement } from './canvasLayout';
import { NODE_PANEL_LABEL, type NodePanelContent } from './nodePanel';

/**
 * The column at the right of the canvas that holds the node's data or its
 * form: a card as tall as the editor, scrolling inside. Docked, it takes its
 * width out of the canvas; where that would leave too little canvas it floats
 * over it instead, under the tool row (`placement`, see canvasLayout.ts). It comes after the canvas
 * in the DOM, so the tab order is tools → canvas → panel.
 */
export function NodeSidePanel({
  content,
  placement,
  toolsClearance = CANVAS_TOOLS_CLEARANCE,
  children,
}: {
  content: Exclude<NodePanelContent, null>;
  placement: NodePanelPlacement;
  /** How deep the canvas's top tool row is (one line or two): a floating panel starts under it. */
  toolsClearance?: number;
  children: ReactNode;
}) {
  return (
    <aside
      aria-label={NODE_PANEL_LABEL[content]}
      data-placement={placement}
      className={
        'flex w-90 max-w-full shrink-0 flex-col p-3 ' +
        (placement === 'overlay' ? 'pointer-events-none absolute bottom-0 right-0 z-20' : 'relative')
      }
      // Floating, it starts under the page header and the tool row, which keeps the canvas's full width. z-20: under the tool row
      // (and its help popover) and under the sidebar drawer's scrim (z-30), above the canvas.
      style={placement === 'overlay' ? { top: EDITOR_HEADER_HEIGHT + toolsClearance - CANVAS_TOOLS_INSET } : undefined}
    >
      <Card
        padded={false}
        elevation={placement === 'overlay' ? 'md' : 'sm'}
        className="pointer-events-auto flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
      </Card>
    </aside>
  );
}
