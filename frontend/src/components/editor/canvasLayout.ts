/*
 * Geometry of the controls that float over the value-chain canvas («Lienzo»
 * layout). The tool row has a fixed height so everything else on the canvas —
 * the node palette, the alerts, the fitted diagram — can start below it. The
 * node panel is not on the canvas: it is a column docked to its right.
 */

/** Inset of the tool row from the canvas edge, in px (Tailwind `p-3`). */
export const CANVAS_TOOLS_INSET = 12;
/** Height of a tool card: a 40px compact control, `p-1.5` around it and a 1px border. */
export const CANVAS_TOOLS_HEIGHT = 54;
/** Where the space under the tool row starts, in px (inset + card + a 6px gap; Tailwind `top-18`). */
export const CANVAS_TOOLS_CLEARANCE = CANVAS_TOOLS_INSET + CANVAS_TOOLS_HEIGHT + 6;

/**
 * The node palette floats at the left, under the tool row (`left-3 top-18`).
 * Its width is fixed per state so whatever sits beside it can be placed with
 * plain classes: open `w-56` (224px), collapsed to icons `w-14` (56px).
 */
export const PALETTE_WIDTH = { open: 224, collapsed: 56 } as const;
export type PaletteState = keyof typeof PALETTE_WIDTH | 'hidden';

/** Per person, in this browser: whether the node palette is folded to icons. */
export function paletteCollapsedKey(userId: string | undefined): string {
  return `valueChainPaletteCollapsed:${userId ?? 'anonymous'}`;
}

/**
 * Whether the floating palette shows, and how. Only who may edit sees it, and
 * `canEdit` is false while the permissions load, so it never flashes in.
 */
export function paletteState(shown: { hasDiagram: boolean; diagramMode: boolean; canEdit: boolean }, collapsed: boolean): PaletteState {
  if (!shown.hasDiagram || !shown.diagramMode || !shown.canEdit) return 'hidden';
  return collapsed ? 'collapsed' : 'open';
}

/** The palette's right edge from the canvas's left edge, in px (0 when it is not shown). */
export function paletteRightEdge(state: PaletteState): number {
  return state === 'hidden' ? 0 : CANVAS_TOOLS_INSET + PALETTE_WIDTH[state];
}

/**
 * Where the alerts and hints start, clear of the palette: its right edge plus
 * the same 12px gap (`left-62` = 248px, `left-20` = 80px, else `left-3`).
 */
export const ALERTS_LEFT: Record<PaletteState, string> = {
  open: 'left-62',
  collapsed: 'left-20',
  hidden: 'left-3',
};

/**
 * React Flow's zoom controls sit at the bottom left with a 15px margin of
 * their own. With the palette shown they move to its right (`left-59` = 236px,
 * `left-17` = 68px, the palette's right edge), so the palette can run down to
 * the bottom of the canvas without covering them. `!` beats React Flow's own
 * unlayered `left: 0`.
 */
export const ZOOM_CONTROLS_CLASS: Record<PaletteState, string> = {
  open: 'left-59!',
  collapsed: 'left-17!',
  hidden: '',
};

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
 * tool row (alerts, minimap, empty-state message) moves left of it.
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
 * The part of the canvas a node added by click or button should land in, in
 * screen pixels: right of the palette, under the tool row and left of the node
 * panel **as it will be once the form opens** — a docked panel that is not open
 * yet will take its column out of `canvas`, an overlaying one covers it.
 */
export function newNodeArea(
  canvas: ScreenArea,
  palette: PaletteState,
  panel: { placement: NodePanelPlacement; open: boolean },
): ScreenArea {
  const takesColumn = panel.placement === 'overlay' || !panel.open;
  let left = canvas.left + paletteRightEdge(palette) + CANVAS_TOOLS_INSET;
  let right = canvas.right - (takesColumn ? NODE_PANEL_COLUMN : 0);
  if (right <= left) {
    left = canvas.left;
    right = canvas.right;
  }
  return { left, right, top: Math.min(canvas.top + CANVAS_TOOLS_CLEARANCE, canvas.bottom), bottom: canvas.bottom };
}

/**
 * Where a selected or focused node must stay visible on the canvas, relative
 * to the canvas: under the tool row, right of the palette, left of an
 * overlaying panel, `CANVAS_TOOLS_INSET` from the other edges.
 */
export function revealArea(size: { width: number; height: number }, palette: PaletteState, rightInset = 0): ScreenArea {
  return {
    left: paletteRightEdge(palette) + CANVAS_TOOLS_INSET,
    top: CANVAS_TOOLS_CLEARANCE,
    right: size.width - rightInset - CANVAS_TOOLS_INSET,
    bottom: size.height - CANVAS_TOOLS_INSET,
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

/** Fitting the diagram leaves the tool row clear, and the palette when it is shown. */
export function fitViewOptions(palette: PaletteState = 'hidden') {
  return {
    padding: {
      top: `${CANVAS_TOOLS_CLEARANCE}px`,
      right: '24px',
      bottom: '24px',
      left: `${paletteRightEdge(palette) + 24}px`,
    },
  } as const;
}

/** Fitting the diagram (on open and with the fit button) leaves the tool row clear. */
export const FIT_VIEW_OPTIONS = fitViewOptions();

/**
 * The fit when the diagram opens: the same padding, but never below
 * `INITIAL_FIT_MIN_ZOOM`, so the node text is readable from the start. The fit
 * button keeps `fitViewOptions` and can show a whole large network.
 */
export function initialFitViewOptions(palette: PaletteState = 'hidden') {
  return { ...fitViewOptions(palette), minZoom: INITIAL_FIT_MIN_ZOOM } as const;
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
 * other. Only for display: nothing is saved until the node is moved.
 */
export const FALLBACK_GRID = {
  perRow: 4,
  origin: 80,
  stepX: NODE_SIZE.width + 48,
  stepY: NODE_SIZE.height + 42,
} as const;

export function fallbackPosition(index: number): Point {
  return {
    x: FALLBACK_GRID.origin + (index % FALLBACK_GRID.perRow) * FALLBACK_GRID.stepX,
    y: FALLBACK_GRID.origin + Math.floor(index / FALLBACK_GRID.perRow) * FALLBACK_GRID.stepY,
  };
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
 * Where a node added by click or button goes: centred on `center` (the middle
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
