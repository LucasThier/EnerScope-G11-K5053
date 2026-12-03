/*
 * Geometry of the controls that float over the value-chain canvas («Lienzo»
 * layout, option C of the mock-up). There is no fixed palette: the node types
 * are in the «Agregar nodo» menu. A tool row runs along the top (version at
 * the left, Diagrama/Mapa in the middle, «?» at the right) and another along
 * the bottom (zoom at the left, «Agregar nodo» in the middle, «Minimapa» at
 * the right). On a canvas narrower than `TOOL_ROW_STACK_BELOW` the top row
 * takes two lines (the version, then Diagrama/Mapa and the «?») and «Minimapa»
 * is only its icon. Each row's height is known for a given canvas width, so the alerts, the fitted diagram
 * and new nodes keep clear of them. The node panel is not on the canvas: it is
 * a column docked to its right.
 */

/** The height of the editor's page header over the canvas column: 32px, the 32px title line and 8px (`pt-8 pb-2`). */
export const EDITOR_HEADER_HEIGHT = 72;

/** Inset of the tool rows from the canvas edge, in px (Tailwind `p-3`). */
export const CANVAS_TOOLS_INSET = 12;
/** Height of a tool card: a 40px compact control, `p-1.5` around it and a 1px border. */
export const CANVAS_TOOLS_HEIGHT = 54;
/** Where the space under the top tool row starts, in px (inset + card + a 6px gap; Tailwind `top-18`). */
export const CANVAS_TOOLS_CLEARANCE = CANVAS_TOOLS_INSET + CANVAS_TOOLS_HEIGHT + 6;
/**
 * Below this canvas width (px) the top tool row takes two lines. Over it, one line fits even with the longest version
 * name. The Tailwind classes that stack the row repeat the number (`@min-[600px]`, `@max-[599px]`).
 */
export const TOOL_ROW_STACK_BELOW = 600;
/** The same space under a two-line row: one more card and the gap between them. */
export const CANVAS_TOOLS_STACKED_CLEARANCE = CANVAS_TOOLS_CLEARANCE + CANVAS_TOOLS_HEIGHT + CANVAS_TOOLS_INSET;

/** Whether the tool row is on two lines. A width not measured yet (0) counts as wide. */
export function toolsStacked(canvasWidth: number): boolean {
  return canvasWidth > 0 && canvasWidth < TOOL_ROW_STACK_BELOW;
}

/** Where the space under the top tool row starts on a canvas this wide. */
export function topClearance(canvasWidth: number): number {
  return toolsStacked(canvasWidth) ? CANVAS_TOOLS_STACKED_CLEARANCE : CANVAS_TOOLS_CLEARANCE;
}

/** Where the space above the bottom tool row ends, measured from the canvas's bottom edge (same 72px). */
export const CANVAS_BOTTOM_CLEARANCE = CANVAS_TOOLS_CLEARANCE;

/** The corners and edge midpoints the floating controls sit at. */
export type CanvasSlot = 'top-left' | 'top-center' | 'top-right' | 'bottom-left' | 'bottom-center' | 'bottom-right';

/**
 * Where each floating control goes, as in the mock-up. On the map there is no
 * «Agregar nodo» nor minimap: its projection switch takes the bottom middle and
 * MapLibre's zoom the bottom left, like the diagram's. The page marks every
 * card with `data-slot`, and React Flow and MapLibre take the zoom positions.
 */
export const CANVAS_CONTROL_SLOTS = {
  version: 'top-left',
  view: 'top-center',
  help: 'top-right',
  zoom: 'bottom-left',
  addNode: 'bottom-center',
  minimap: 'bottom-right',
  mapZoom: 'bottom-left',
  projection: 'bottom-center',
} as const satisfies Record<string, CanvasSlot>;

/**
 * The top tool row's columns. From `TOOL_ROW_STACK_BELOW` of canvas, three: the middle one is centred while the sides
 * have room, and pushed aside (never overlapped) when they do not — the side columns never shrink below their content.
 * Narrower, two lines: the version over the whole first one, Diagrama/Mapa and the «?» at the ends of the second.
 * The widths are the canvas's, not the window's: the row's wrapper is the `@container`.
 */
export const TOOL_ROW_GRID =
  'grid grid-cols-[minmax(0,1fr)_auto] gap-3 @min-[600px]:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)]';

/** Where each card of the top row sits in `TOOL_ROW_GRID`, in DOM (and tab) order. */
export const TOOL_ROW_CELLS = {
  /* From `md`, 12px more than the row's inset: the version card starts under the page's title, 24px in. A margin on
     this cell only, so the two side columns stay equal and the middle one stays centred. */
  version: 'col-span-2 flex min-w-0 justify-start md:ml-3 @min-[600px]:col-span-1',
  view: 'flex justify-start @min-[600px]:justify-center',
  help: 'flex justify-end',
} as const;

/** The gap between the «Agregar nodo» button and its menu, in px (Tailwind `mb-3`). */
export const ADD_MENU_GAP = CANVAS_TOOLS_INSET;
/** The menu is never shorter than this (three types and a heading); below it, it scrolls. */
export const ADD_MENU_MIN_HEIGHT = 160;

/**
 * How tall the «Agregar nodo» menu may grow above its button (viewport px):
 * up to the top tool row, so it never covers the version, the view switch or
 * the «?». Past that the menu scrolls inside.
 */
export function addMenuMaxHeight(triggerTop: number, canvasTop: number, canvasWidth = 0): number {
  return Math.max(ADD_MENU_MIN_HEIGHT, Math.floor(triggerTop - ADD_MENU_GAP - (canvasTop + topClearance(canvasWidth))));
}

/** Per person, in this browser: whether the diagram's minimap is open. Closed by default. */
export function minimapOpenKey(userId: string | undefined): string {
  return `valueChainMinimapOpen:${userId ?? 'anonymous'}`;
}

/**
 * The minimap button sits at the bottom right (`right-3 bottom-3`, 40px tall);
 * the open minimap stands above it, 12px apart. These are margins of React
 * Flow's bottom-right panel, which has none of its own once they are set.
 */
export const MINIMAP_MARGIN = { right: CANVAS_TOOLS_INSET, bottom: CANVAS_TOOLS_INSET + 40 + CANVAS_TOOLS_INSET } as const;

/**
 * The node panel: a column docked to the right of the canvas (`w-90`, 360px:
 * a 336px card with a 12px inset all round), so the canvas gets narrower while
 * it is open instead of being covered. Where docking would leave the canvas
 * narrower than `MIN_DOCKED_CANVAS` — too narrow for the tool row on one line —
 * the same column floats over the canvas instead, under the tool row (which
 * keeps the full width), and what floats on the canvas's right side below the
 * tool row (alerts, the bottom row, minimap, empty-state message) moves left of it.
 */
export const NODE_PANEL_COLUMN = 360;
export const MIN_DOCKED_CANVAS = 640;
export type NodePanelPlacement = 'docked' | 'overlay';

/** Docked when the editor body (canvas + panel) is wide enough for both, else over the canvas. */
export function nodePanelPlacement(bodyWidth: number): NodePanelPlacement {
  return bodyWidth - NODE_PANEL_COLUMN >= MIN_DOCKED_CANVAS ? 'docked' : 'overlay';
}

/** How far from the canvas's right edge the things floating on its right must stay (0 unless the panel overlays it). */
export function canvasRightInset(placement: NodePanelPlacement, panelOpen: boolean): number {
  return placement === 'overlay' && panelOpen ? NODE_PANEL_COLUMN : 0;
}

export interface ScreenArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The part of the canvas a node added from the «Agregar nodo» menu should land
 * in, in screen pixels: between the two tool rows and left of the node panel
 * **as it will be once the form opens** — a docked panel that is not open yet
 * will take its column out of `canvas`, an overlaying one covers it.
 */
export function newNodeArea(canvas: ScreenArea, panel: { placement: NodePanelPlacement; open: boolean }): ScreenArea {
  const takesColumn = panel.placement === 'overlay' || !panel.open;
  let left = canvas.left + CANVAS_TOOLS_INSET;
  let right = canvas.right - (takesColumn ? NODE_PANEL_COLUMN : 0) - CANVAS_TOOLS_INSET;
  if (right <= left) {
    left = canvas.left;
    right = canvas.right;
  }
  const top = Math.min(canvas.top + topClearance(canvas.right - canvas.left), canvas.bottom);
  const bottom = Math.max(canvas.bottom - CANVAS_BOTTOM_CLEARANCE, top);
  return { left, right, top, bottom };
}

/** The middle of an area: where the «Agregar nodo» menu asks for the new node to go. */
export function areaCenter(area: ScreenArea): Point {
  return { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
}

/**
 * Where a selected or focused node must stay visible on the canvas, relative
 * to the canvas: between the two tool rows, left of an overlaying panel,
 * `CANVAS_TOOLS_INSET` from the sides.
 */
export function revealArea(size: { width: number; height: number }, rightInset = 0): ScreenArea {
  return {
    left: CANVAS_TOOLS_INSET,
    top: topClearance(size.width),
    right: size.width - rightInset - CANVAS_TOOLS_INSET,
    bottom: size.height - CANVAS_BOTTOM_CLEARANCE,
  };
}

/**
 * The smallest shift, in screen pixels, that brings `target` inside `area`
 * (zero when it already is). When the target is bigger than the area it is
 * aligned to the area's left or top edge. Add it to the view's translation.
 */
export function revealOffset(target: Rect, area: ScreenArea): Point {
  const axis = (start: number, size: number, min: number, max: number) => {
    if (start < min || size > max - min) return min - start;
    if (start + size > max) return max - (start + size);
    return 0;
  };
  return {
    x: axis(target.x, target.width, area.left, area.right),
    y: axis(target.y, target.height, area.top, area.bottom),
  };
}

/**
 * How much of a row's clearance the fit gives back to the diagram: the page header takes 72px of the canvas's height,
 * so the fit keeps only 2px between the tool cards (which end 66px from the edge) and the nearest node.
 */
export const FIT_CLEARANCE_TRIM = 4;

/** Fitting the diagram (on open and with the fit button) leaves both tool rows clear. */
export function fitViewOptions(canvasWidth = 0) {
  return {
    padding: {
      top: `${topClearance(canvasWidth) - FIT_CLEARANCE_TRIM}px`,
      right: '24px',
      bottom: `${CANVAS_BOTTOM_CLEARANCE - FIT_CLEARANCE_TRIM}px`,
      left: '24px',
    },
  } as const;
}

/** Fitting the diagram (on open and with the fit button) leaves the tool rows clear. */
export const FIT_VIEW_OPTIONS = fitViewOptions();

/**
 * The fit when the diagram opens: the same padding, but never below
 * `INITIAL_FIT_MIN_ZOOM`, so the node text is readable from the start. The fit
 * button keeps `fitViewOptions` and can show a whole large network.
 */
export function initialFitViewOptions(canvasWidth = 0) {
  return { ...fitViewOptions(canvasWidth), minZoom: INITIAL_FIT_MIN_ZOOM } as const;
}

/** React Flow's own minimum zoom: small and medium networks keep it. */
export const CANVAS_DEFAULT_MIN_ZOOM = 0.5;
/** The furthest the canvas ever zooms out, however large the network. */
export const CANVAS_FLOOR_MIN_ZOOM = 0.02;
/**
 * How far below the zoom that fits the whole network one can still zoom out
 * (0.5: down to half that size), so a large network is not stuck at its edges.
 */
export const MIN_ZOOM_FIT_SLACK = 0.5;

/** The box around every node (diagram units), or null when there are none. */
export function diagramBounds(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The canvas's minimum zoom for a network this big on a canvas this big: React
 * Flow's 0.5 while the whole network fits at zoom 1 or more; for a larger one, half
 * the zoom that fits it between the tool rows (so the wheel, the zoom-out button
 * and «Ajustar la vista» can show all of it), never below `CANVAS_FLOOR_MIN_ZOOM`.
 * Rounded down to hundredths so a drag does not change it on every frame.
 */
export function canvasMinZoom(bounds: Rect | null, canvas: { width: number; height: number }): number {
  if (!bounds || canvas.width <= 0 || canvas.height <= 0) return CANVAS_DEFAULT_MIN_ZOOM;
  const width = Math.max(canvas.width - 2 * 24, 1);
  const height = Math.max(
    canvas.height - (topClearance(canvas.width) - FIT_CLEARANCE_TRIM) - (CANVAS_BOTTOM_CLEARANCE - FIT_CLEARANCE_TRIM),
    1,
  );
  const fit = Math.min(width / Math.max(bounds.width, 1), height / Math.max(bounds.height, 1));
  const zoom = Math.floor(fit * MIN_ZOOM_FIT_SLACK * 100) / 100;
  return Math.min(CANVAS_DEFAULT_MIN_ZOOM, Math.max(CANVAS_FLOOR_MIN_ZOOM, zoom));
}

/** The smallest text on a node card (type and state, `text-xs`), in px. */
export const NODE_TEXT_MIN_PX = 12;
/**
 * The initial fit never zooms out further than this, so the smallest node
 * text still renders at 9px (12 × 0.75) and the name at 10.5px. A network that
 * does not fit at that scale opens partly off-screen; the zoom-out button, the
 * wheel and the «Ajustar la vista» button still go down to React Flow's 0.5.
 */
export const INITIAL_FIT_MIN_ZOOM = 9 / NODE_TEXT_MIN_PX;

/**
 * A node card on the canvas, in diagram units. EnerNode takes its width and
 * its minimum height from here (`NODE_MIN_HEIGHT`: a name on two lines, type
 * and state on one); `height` is the tallest a card usually gets (95px
 * measured: two-line name, the state label wrapped under a long type), so
 * layout estimates for a node not measured yet never fall short.
 */
export const NODE_MIN_HEIGHT = 78;
export const NODE_SIZE = { width: 218, height: 96 } as const;
/**
 * The pointer area of a connection point, in diagram units: 24px on screen
 * (WCAG 2.5.8) at the smallest initial fit, so 24 / 0.75 = 32 (32px at zoom 1).
 * The visible dot inside stays a 12px dot. It is centred on the card's edge,
 * so half of it (16px) sticks out of the card.
 */
export const HANDLE_HIT_SIZE = Math.ceil(24 / INITIAL_FIT_MIN_ZOOM);
/**
 * Free space kept around a new node, in diagram units: the two half handles
 * that stick out between neighbours side by side (16 + 16) plus 8px, so the
 * pointer areas of nearby nodes never touch and a drop is never ambiguous.
 */
export const NEW_NODE_GAP = HANDLE_HIT_SIZE + 8;

/**
 * Where a node without a saved position is drawn (in diagram units): a grid of
 * four per row, one card plus a gap apart, so those nodes never overlap each
 * other (see `fallbackLayout` for where it starts and in which order). Only for
 * display: nothing is saved until the node is moved.
 */
export const FALLBACK_GRID = {
  perRow: 4,
  origin: 80,
  stepX: NODE_SIZE.width + 48,
  stepY: NODE_SIZE.height + 42,
} as const;

export function fallbackPosition(index: number, origin: Point = { x: FALLBACK_GRID.origin, y: FALLBACK_GRID.origin }): Point {
  return {
    x: origin.x + (index % FALLBACK_GRID.perRow) * FALLBACK_GRID.stepX,
    y: origin.y + Math.floor(index / FALLBACK_GRID.perRow) * FALLBACK_GRID.stepY,
  };
}

/** A node as the fallback grid sees it: its saved position, if any, and its duplicate key (`nodeMatchKey`). */
export interface FallbackInput {
  id: string;
  position: Point | null;
  key: string;
}

/**
 * Where each node WITHOUT a saved position is drawn, so those nodes never look like copies of the placed ones:
 *
 * - The grid starts under the placed nodes (one grid step below the lowest one, aligned with the leftmost), or at
 *   `FALLBACK_GRID.origin` when no node has a position.
 * - The order is stable: the order the server lists the version's nodes (the diagram carries no creation date), with
 *   every repeat of a name and type moved to a later row block. Two equal batches (the same template imported twice)
 *   end up one under the other, each copy below its original, instead of side by side in one row.
 *
 * Saved positions are never read back or changed: the result only has the nodes that have none.
 */
export function fallbackLayout(nodes: FallbackInput[]): Map<string, Point> {
  const placed = nodes.filter((node): node is FallbackInput & { position: Point } => node.position !== null);
  const origin =
    placed.length === 0
      ? { x: FALLBACK_GRID.origin, y: FALLBACK_GRID.origin }
      : {
          x: Math.min(...placed.map((node) => node.position.x)),
          y: Math.max(...placed.map((node) => node.position.y)) + FALLBACK_GRID.stepY,
        };
  const seen = new Map<string, number>();
  const blocks: string[][] = [];
  for (const node of nodes) {
    if (node.position !== null) continue;
    const occurrence = seen.get(node.key) ?? 0;
    seen.set(node.key, occurrence + 1);
    (blocks[occurrence] ??= []).push(node.id);
  }
  const slots = new Map<string, Point>();
  let row = 0;
  for (const block of blocks) {
    block.forEach((id, index) => {
      const point = fallbackPosition(index, origin);
      slots.set(id, { x: point.x, y: point.y + row * FALLBACK_GRID.stepY });
    });
    row += Math.ceil(block.length / FALLBACK_GRID.perRow);
  }
  return slots;
}

/**
 * Keeps the previous slots while the version holds the same nodes (only positions changed): dragging one node out of
 * the grid must not shift the others. A node added, removed or reloaded under another id lays the grid out again.
 */
export function reuseFallbackLayout(
  previous: { ids: string; slots: Map<string, Point> } | null,
  nodes: FallbackInput[],
): { ids: string; slots: Map<string, Point> } {
  const ids = nodes.map((node) => node.id).join('|');
  if (previous && previous.ids === ids) return previous;
  return { ids, slots: fallbackLayout(nodes) };
}

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  width: number;
  height: number;
}

function overlaps(a: Rect, b: Rect, gap: number): boolean {
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

/**
 * Where a node added from the «Agregar nodo» menu goes: centred on `center` (the middle
 * of the visible canvas, in diagram units) or, when that spot is taken, on the
 * nearest free cell of a grid one node plus `NEW_NODE_GAP` apart in each
 * direction, so it never lands on top of another node. Returns the node's top
 * left corner, which is what React Flow and `graphPosition` store. Only for
 * new nodes: saved and imported positions are never moved.
 */
export function placeNewNode(center: Point, occupied: Rect[], size: { width: number; height: number } = NODE_SIZE): Point {
  const origin = { x: Math.round(center.x - size.width / 2), y: Math.round(center.y - size.height / 2) };
  const stepX = size.width + NEW_NODE_GAP;
  const stepY = size.height + NEW_NODE_GAP;
  const free = (p: Point) => occupied.every((r) => !overlaps({ ...p, ...size }, r, NEW_NODE_GAP));
  if (free(origin)) return origin;
  for (let ring = 1; ring <= 30; ring++) {
    const cells: Point[] = [];
    for (let i = -ring; i <= ring; i++) {
      for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === ring) cells.push({ x: i, y: j });
      }
    }
    // Nearest first (in pixels), then left to right, top to bottom.
    cells.sort((a, b) => Math.hypot(a.x * stepX, a.y * stepY) - Math.hypot(b.x * stepX, b.y * stepY) || a.y - b.y || a.x - b.x);
    for (const cell of cells) {
      const candidate = { x: origin.x + cell.x * stepX, y: origin.y + cell.y * stepY };
      if (free(candidate)) return candidate;
    }
  }
  // Every cell nearby is taken: below everything, which is always free.
  const bottom = Math.max(...occupied.map((r) => r.y + r.height));
  return { x: origin.x, y: bottom + NEW_NODE_GAP };
}
