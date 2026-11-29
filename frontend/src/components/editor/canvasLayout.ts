/*
 * Geometry of the controls that float over the value-chain canvas («Lienzo»
 * layout). The tool row has a fixed height so everything else on the canvas —
 * the node panel, the alerts, the fitted diagram — can start below it.
 */

/** Inset of the tool row from the canvas edge, in px (Tailwind `p-3`). */
export const CANVAS_TOOLS_INSET = 12;
/** Height of a tool card: a 40px compact control, `p-1.5` around it and a 1px border. */
export const CANVAS_TOOLS_HEIGHT = 54;
/** Where the space under the tool row starts, in px (inset + card + a 6px gap; Tailwind `top-18`). */
export const CANVAS_TOOLS_CLEARANCE = CANVAS_TOOLS_INSET + CANVAS_TOOLS_HEIGHT + 6;

/** Fitting the diagram (on open and with the fit button) leaves the tool row clear. */
export const FIT_VIEW_OPTIONS = {
  padding: { top: `${CANVAS_TOOLS_CLEARANCE}px`, right: '24px', bottom: '24px', left: '24px' },
} as const;
