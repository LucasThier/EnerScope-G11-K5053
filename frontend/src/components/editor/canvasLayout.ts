/*
 * Geometry of the controls that float over the value-chain canvas («Lienzo»
 * layout). The tool row has a fixed height so everything else on the canvas —
 * the node palette, the node panel, the alerts, the fitted diagram — can start
 * below it.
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

/** A node card on the canvas, in diagram units (EnerNode is `w-[172px]`, 55px tall). */
export const NODE_SIZE = { width: 172, height: 55 } as const;
/** Free space kept around a new node, in diagram units. */
export const NEW_NODE_GAP = 24;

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
