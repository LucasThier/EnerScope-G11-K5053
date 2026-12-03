import { useCallback, useState } from 'react';
import { useSecretChord } from '../../hooks/useSecretChord';
import messiEnano from '../../assets/messi-enano.jpg';
import { Modal } from './Modal';

/** Easter egg: Ctrl + Alt + 6 + 9 shows a tiny Messi. Mounted once, at the root of the app. */
export function MessiEnano() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useSecretChord(useCallback(() => setOpen(true), []));

  return (
    <Modal open={open} onClose={close} title="Messi enano">
      <figure className="flex flex-col items-center gap-3">
        <img src={messiEnano} alt="Messi enano" className="h-28 w-auto rounded-card" />
        <figcaption className="text-center text-xs text-ink-500">
          Foto: Hossein Zohrevand, vía Wikimedia Commons (CC BY 4.0).
        </figcaption>
      </figure>
    </Modal>
  );
}
