import { useEffect, useState } from 'react';
import { shortSeed } from '../../utils/probabilisticResults';
import { Button } from '../ui/Button';

const CONFIRMATION_MS = 2000;

/** A run's seed: its end on screen, whole in the tooltip and in what «Copiar» puts on the clipboard. */
export function JobSeed({ seed, runLabel }: { seed: string; runLabel: string }) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''), CONFIRMATION_MS);
    return () => clearTimeout(timer);
  }, [feedback]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(seed);
      setFeedback('Copiada');
    } catch {
      // No clipboard (an insecure origin) or no permission for it.
      setFeedback('No se pudo copiar');
    }
  }
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2">
      <span className="min-w-0 break-all">Semilla: <span className="tabular-nums" title={seed}>{shortSeed(seed)}</span></span>
      <Button variant="ghost" size="compact" aria-label={`Copiar semilla de la ejecución del ${runLabel}`} onClick={() => { void copy(); }}>Copiar</Button>
      {/* Always there, so that what appears in it is announced. */}
      <span role="status" className="text-xs text-ink-600">{feedback}</span>
    </span>
  );
}
