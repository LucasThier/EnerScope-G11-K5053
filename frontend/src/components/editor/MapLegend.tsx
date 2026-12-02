import { useId } from 'react';
import type { ResolvedTheme } from '../../hooks/useTheme';
import type { DiagramNode } from '../../types/diagram';
import { NODE_TYPE_GROUPS, groupColor, nodeTypeLabel } from './nodeCatalog';
import { MAP_PALETTE } from './mapModel';
import { InfoIcon } from '../ui/icons';

interface MapLegendProps {
  theme: ResolvedTheme;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Nodes with no position yet: listed so they can be selected and placed with a click on the map. */
  unplaced: DiagramNode[];
  canEdit: boolean;
  onSelectNode: (nodeId: string) => void;
  selectedNodeId: string | null;
  /** On a narrow map the button shows only its icon. */
  iconOnly?: boolean;
}

/** A short pipe: casing, group fill and sheen, the way pipelines are drawn on the map. */
function PipeSample({ theme }: { theme: ResolvedTheme }) {
  const palette = MAP_PALETTE[theme];
  return (
    <svg viewBox="0 0 32 12" className="h-3 w-8 shrink-0" aria-hidden="true">
      <path d="M2 6h28" stroke={palette.pipeCasing} strokeWidth={9} strokeLinecap="round" />
      <path d="M2 6h28" stroke={groupColor(theme, 'transport')} strokeWidth={5} strokeLinecap="round" />
      <path d="M3 4.6h26" stroke={palette.pipeSheen} strokeWidth={1} strokeOpacity={0.6} />
    </svg>
  );
}

/** A dashed link with its flow arrow. */
function LinkSample({ theme }: { theme: ResolvedTheme }) {
  const color = MAP_PALETTE[theme].link;
  return (
    <svg viewBox="0 0 32 12" className="h-3 w-8 shrink-0" aria-hidden="true">
      <path d="M2 6h24" stroke={color} strokeWidth={2} strokeDasharray="4 3" />
      <path d="M23 2.5 28.5 6 23 9.5" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The map's key, folded behind a «Referencias» button at the bottom right: what a round badge, a diamond, a thick
 * pipe and a dashed line mean, the colour of each group, and the nodes that are not on the map yet.
 */
export function MapLegend({ theme, open, onOpenChange, unplaced, canEdit, onSelectNode, selectedNodeId, iconOnly = false }: MapLegendProps) {
  const panelId = useId();
  const neutral = groupColor(theme, 'extraction');
  return (
    <div className="pointer-events-auto flex max-h-full flex-col items-end gap-2">
      {open && (
        <div
          id={panelId}
          className="w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-card border border-ink-100 bg-surface p-3 text-sm text-ink-700 shadow-float"
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">Elementos</p>
          <ul className="mt-2 space-y-2">
            <li className="flex items-center gap-2">
              <span className="flex w-8 shrink-0 justify-center" aria-hidden="true">
                <span className="h-4 w-4 rounded-full border-2 border-surface shadow-raise" style={{ backgroundColor: neutral }} />
              </span>
              Nodo (instalación)
            </li>
            <li className="flex items-center gap-2">
              <span className="flex w-8 shrink-0 justify-center" aria-hidden="true">
                <span className="h-3.5 w-3.5 rotate-45 rounded-[3px] border-2 border-surface shadow-raise" style={{ backgroundColor: groupColor(theme, 'transport') }} />
              </span>
              Nodo de gasoducto
            </li>
            <li className="flex items-center gap-2">
              <PipeSample theme={theme} />
              Gasoducto (tramo)
            </li>
            <li className="flex items-center gap-2">
              <LinkSample theme={theme} />
              Conexión (sentido del flujo)
            </li>
          </ul>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-500">Etapas</p>
          <ul className="mt-2 space-y-1.5">
            {NODE_TYPE_GROUPS.map((group) => (
              <li key={group.id} className="flex items-center gap-2">
                <span className="flex w-8 shrink-0 justify-center" aria-hidden="true">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: groupColor(theme, group.id) }} />
                </span>
                {group.label}
              </li>
            ))}
          </ul>
          {unplaced.length > 0 && (
            <>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-ink-500">
                Sin ubicación ({unplaced.length})
              </p>
              {canEdit && (
                <p className="mt-1 text-xs text-ink-500">Elegí uno y hacé clic en el mapa para ubicarlo.</p>
              )}
              <ul className="mt-2 space-y-1">
                {unplaced.map((node) => (
                  <li key={node.id}>
                    <button
                      type="button"
                      onClick={() => onSelectNode(node.id)}
                      aria-pressed={node.id === selectedNodeId}
                      className={`w-full truncate rounded-control px-2 py-1 text-left text-sm hover:bg-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${node.id === selectedNodeId ? 'bg-ink-50 font-semibold text-ink-800' : 'text-ink-700'}`}
                    >
                      {node.name} <span className="text-ink-500">· {nodeTypeLabel(node.type.nodeType)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onOpenChange(!open)}
        title={iconOnly ? 'Referencias' : undefined}
        className={
          'inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-control border ' +
          'border-ink-100 bg-surface px-3 text-sm font-semibold text-ink-700 shadow-raise transition-colors hover:bg-ink-50 ' +
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-focus motion-reduce:transition-none ' +
          'aria-expanded:border-control-border aria-expanded:bg-ink-100 aria-expanded:text-ink-800 aria-expanded:hover:bg-ink-100'
        }
      >
        <InfoIcon className="h-4 w-4" />
        <span className={iconOnly ? 'sr-only' : undefined}>Referencias</span>
        {unplaced.length > 0 && (
          <span className="rounded-full bg-warn-50 px-1.5 text-xs font-semibold text-warn-800" title="Nodos sin ubicación">
            {unplaced.length}
          </span>
        )}
      </button>
    </div>
  );
}
