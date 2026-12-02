import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Card } from './Card';
import { IconButton } from './IconButton';
import { InfoIcon } from './icons';

interface InfoPopoverProps {
  /** Accessible name of the box (a `region`). It is not shown. */
  title?: string;
  /** Instead of `title`: the id of the element that names the box (a page's `h1`). */
  labelledBy?: string;
  /** The text of the box, shown whole. */
  children: ReactNode;
}

/**
 * An «i» button that opens a small non-modal box with a longer explanation (the same behaviour as the canvas help:
 * click, Enter or Space toggle it; Escape closes it and gives the focus back to the button; a click outside closes
 * it). The box is not a focus trap and sits right after the button in the tab order. It is placed against the nearest
 * positioned ancestor (`PageHeader` makes its header one), at most 24rem wide and never wider than that ancestor.
 */
export function InfoPopover({ title, labelledBy, children }: InfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const boxId = useId();
  const wrapRef = useRef<HTMLSpanElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // -my-1.5: the 44px target counts as 32px in the title's row, so the title does not move (also when it wraps).
  return (
    <span ref={wrapRef} className="-my-1.5 inline-flex">
      <IconButton
        ref={buttonRef}
        label="Más información"
        aria-expanded={open}
        aria-controls={boxId}
        onClick={() => setOpen((value) => !value)}
      >
        <InfoIcon className="h-5 w-5" />
      </IconButton>
      <span id={boxId} hidden={!open}>
        {open && (
          <Card
            elevation="md"
            padded={false}
            className="absolute left-0 top-full z-30 mt-1 w-full max-w-sm bg-raised p-4"
          >
            <div role="region" aria-label={title} aria-labelledby={title ? undefined : labelledBy} className="break-words text-sm text-ink-700">
              {children}
            </div>
          </Card>
        )}
      </span>
    </span>
  );
}
