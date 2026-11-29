import { useEffect, useId, useRef } from 'react';
import { buttonClasses } from '../ui/buttonClasses';
import { Card } from '../ui/Card';
import { HELP_TITLE, canvasHelpItems, helpFootnote, type HelpContext } from './canvasHelpText';

interface CanvasHelpProps extends HelpContext {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * The «?» button of the canvas tools and its popover. Escape closes it and
 * gives the focus back to the button; a click outside closes it too. It
 * replaces the help card that was always on the canvas.
 */
export function CanvasHelp({ open, onOpenChange, ...context }: CanvasHelpProps) {
  const popoverId = useId();
  const titleId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) onOpenChange(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      onOpenChange(false);
      buttonRef.current?.focus();
    };
    // Capture phase: the canvas's pan handler stops the event before it bubbles up.
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  const footnote = helpFootnote(context);

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        className={`${buttonClasses('outline', 'compact')} w-10 px-0! text-base`}
        aria-label="Ayuda"
        title="Ayuda"
        aria-expanded={open}
        aria-controls={popoverId}
        onClick={() => onOpenChange(!open)}
      >
        ?
      </button>
      <div id={popoverId} hidden={!open}>
        {open && (
          <Card
            padded={false}
            elevation="md"
            className="absolute right-0 top-full z-40 mt-3 max-h-[min(32rem,calc(100vh-10rem))] w-80 overflow-y-auto bg-raised p-4"
          >
            <div role="region" aria-labelledby={titleId}>
              <h2 id={titleId} className="text-sm font-semibold text-ink-800">
                {HELP_TITLE[context.mode]}
              </h2>
              <dl className="mt-2 flex flex-col gap-2 text-sm">
                {canvasHelpItems(context).map((item) => (
                  <div key={item.term}>
                    <dt className="font-semibold text-ink-800">{item.term}</dt>
                    <dd className="text-ink-600">{item.text}</dd>
                  </div>
                ))}
              </dl>
              {footnote && <p className="mt-3 text-xs text-ink-500">{footnote}</p>}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
