import type { ReactNode } from 'react';
import { Card } from '../ui/Card';

/*
 * The controls that float over the value-chain canvas («Lienzo» layout): the
 * version picker and the Diagrama/Mapa switch at the top left, «Agregar nodo»
 * at the top right. Their geometry is in canvasLayout.ts.
 */

/** A floating card with the look of the cards on Inicio and Escenarios. */
export function ToolCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <Card padded={false} className={`pointer-events-auto flex items-center gap-2 p-1.5 ${className}`}>
      {children}
    </Card>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * A segmented control: a named group of toggle buttons, the current one marked
 * with `aria-pressed`. It is not wrapped in a <label>, so clicking the group's
 * name never presses its first button, and every button is named by its own text.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex h-control-compact overflow-hidden rounded-control border border-control-border"
    >
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={pressed}
            className={
              'min-w-12 px-3 text-sm font-medium transition-colors motion-reduce:transition-none ' +
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ' +
              (pressed
                ? 'bg-brand-800 text-on-accent focus-visible:ring-on-accent'
                : 'bg-surface text-ink-600 hover:bg-ink-50 focus-visible:ring-focus')
            }
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A thin vertical rule between two groups inside a tool card. */
export function ToolDivider() {
  return <span aria-hidden="true" className="h-6 w-px shrink-0 bg-ink-100" />;
}
