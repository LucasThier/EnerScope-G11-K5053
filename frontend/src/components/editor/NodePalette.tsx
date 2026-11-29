import { useEffect, useId, useRef, useState } from 'react';
import { useTheme } from '../../hooks/useTheme';
import type { NodeType } from '../../types/diagram';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ChevronDownIcon } from '../ui/icons';
import { NODE_PALETTE_GROUPS, verticalColor } from './nodeCatalog';
import { NodeIcon } from './nodeIcons';

/** MIME-ish key carried on the drag so the canvas knows which node was dropped. */
export const NODE_DRAG_TYPE = 'application/enerscope-node';

/** How to use a tile, read after its name by a screen reader. */
export const PALETTE_HINT = 'Arrastrá o hacé clic';

interface NodePaletteProps {
  /** Click a tile (or Enter/space on it) to add that node type; dragging it onto the canvas is the other path. */
  onPick: (type: NodeType) => void;
  disabled?: boolean;
  /** Icons only, each name in a tooltip and as the tile's accessible name. */
  collapsed: boolean;
  onToggle: () => void;
}

/**
 * Every node type, grouped along the value chain, in a card that floats over
 * the canvas at the left, under the tool row (geometry in canvasLayout.ts). It
 * grows with its content and scrolls inside only when the canvas is too short.
 * Shown only to who may edit; the page decides that.
 */
export function NodePalette({ onPick, disabled = false, collapsed, onToggle }: NodePaletteProps) {
  const { resolved } = useTheme();
  const listId = useId();
  const hintId = useId();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [tip, setTip] = useState<{ label: string; top: number } | null>(null);

  // The collapsed tiles name themselves in a tooltip, on hover and on keyboard focus.
  // It lives outside the scrolling list, so the list's overflow never clips it.
  const showTip = (label: string, target: HTMLElement) => {
    if (!collapsed || !cardRef.current) return;
    const card = cardRef.current.getBoundingClientRect();
    const tile = target.getBoundingClientRect();
    setTip({ label, top: tile.top - card.top + tile.height / 2 });
  };
  const hideTip = () => setTip(null);

  useEffect(() => {
    if (!tip) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTip(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tip]);

  const toggleLabel = collapsed ? 'Desplegar paleta de nodos' : 'Plegar paleta de nodos';

  return (
    <aside
      aria-label="Paleta de nodos"
      className="pointer-events-none absolute bottom-3 left-3 top-18 z-30 flex flex-col items-start"
    >
      <div ref={cardRef} className="relative flex min-h-0 flex-col">
        <Card
          padded={false}
          className={`pointer-events-auto flex min-h-0 flex-col ${collapsed ? 'w-14' : 'w-56'}`}
        >
          <div
            className={
              'flex shrink-0 items-center border-b border-ink-100 p-1.5 ' +
              (collapsed ? 'justify-center' : 'justify-between gap-2 pl-3')
            }
          >
            <div className={collapsed ? 'sr-only' : 'min-w-0'}>
              <h2 className="text-sm font-semibold text-ink-800">Nodos</h2>
              <p id={hintId} className="text-xs text-ink-500">
                {PALETTE_HINT}
              </p>
            </div>
            <Button
              variant="ghost"
              size="compact"
              className="w-10 shrink-0 px-0!"
              onClick={() => {
                hideTip();
                onToggle();
              }}
              aria-expanded={!collapsed}
              aria-controls={listId}
              aria-label={toggleLabel}
              title={toggleLabel}
            >
              <ChevronDownIcon className={`h-4 w-4 ${collapsed ? '-rotate-90' : 'rotate-90'}`} />
            </Button>
          </div>
          <div id={listId} className="min-h-0 overflow-y-auto p-1.5" onScroll={hideTip}>
            {NODE_PALETTE_GROUPS.map((group, index) => (
              <div
                key={group.id}
                role="group"
                aria-labelledby={`${listId}-${group.id}`}
                className={
                  collapsed
                    ? `flex flex-col items-center gap-0.5 ${index > 0 ? 'mt-1 border-t border-ink-100 pt-1' : ''}`
                    : 'flex flex-col'
                }
              >
                <h3
                  id={`${listId}-${group.id}`}
                  className={collapsed ? 'sr-only' : 'px-2 pb-0.5 pt-1.5 text-xs font-semibold text-ink-500'}
                >
                  {group.label}
                </h3>
                {group.specs.map((spec) => (
                  <button
                    key={spec.type}
                    type="button"
                    draggable={!disabled}
                    onDragStart={(e) => {
                      hideTip();
                      e.dataTransfer.setData(NODE_DRAG_TYPE, spec.type);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => !disabled && onPick(spec.type)}
                    disabled={disabled}
                    aria-label={collapsed ? spec.label : undefined}
                    aria-describedby={hintId}
                    onMouseEnter={(e) => showTip(spec.label, e.currentTarget)}
                    onMouseLeave={hideTip}
                    onFocus={(e) => showTip(spec.label, e.currentTarget)}
                    onBlur={hideTip}
                    className={
                      'flex shrink-0 cursor-grab items-center rounded-lg text-ink-700 transition-colors ' +
                      'hover:bg-ink-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ' +
                      'focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-60 ' +
                      'motion-reduce:transition-none ' +
                      (collapsed
                        ? 'h-9 w-9 justify-center'
                        : 'min-h-8 w-full gap-2 px-2 py-1 text-left text-sm font-medium leading-tight')
                    }
                  >
                    <span
                      className={
                        'flex shrink-0 items-center justify-center rounded-lg text-on-accent ' +
                        (collapsed ? 'h-7 w-7' : 'h-6 w-6')
                      }
                      style={{ background: verticalColor(resolved, spec.vertical) }}
                    >
                      <NodeIcon type={spec.type} className={collapsed ? 'h-5 w-5' : 'h-4 w-4'} />
                    </span>
                    {!collapsed && <span className="min-w-0 flex-1">{spec.label}</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </Card>
        {collapsed && tip && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-full z-10 ml-2 -translate-y-1/2 whitespace-nowrap rounded-control border border-ink-100 bg-raised px-2.5 py-1.5 text-sm font-medium text-ink-800 shadow-raise"
            style={{ top: tip.top }}
          >
            {tip.label}
          </span>
        )}
      </div>
    </aside>
  );
}
