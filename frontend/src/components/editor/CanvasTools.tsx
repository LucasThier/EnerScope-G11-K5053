import type { ReactNode } from 'react';
import { Card } from '../ui/Card';
import { segmentClasses, segmentGroupClasses } from '../ui/segmentClasses';

/*
 * The controls that float over the value-chain canvas («Lienzo» layout): the
 * version picker at the top left, the Diagrama/Mapa switch in the top middle,
 * the «?» at the top right and «Agregar nodo» in the bottom middle. Their
 * geometry and slots are in canvasLayout.ts.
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
      // Under 768px the segments are 44px; the negative margin keeps the tool card from growing with them.
      className={`${segmentGroupClasses()} max-md:-my-[3px]`}
    >
      {options.map((option) => {
        const pressed = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={pressed}
            className={segmentClasses(pressed)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
