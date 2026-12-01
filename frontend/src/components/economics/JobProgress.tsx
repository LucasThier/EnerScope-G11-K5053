import { roundsLabel } from '../../utils/rounds';

/**
 * Finished rounds over the total. Drawn by hand so the track shows (light fill and edge, as the recovery bar of the
 * results): at «0 de N rondas» an empty native `<progress>` looked disabled.
 */
export function JobProgress({ completed, total }: { completed: number; total: number }) {
  const fraction = total > 0 ? Math.max(0, Math.min(1, completed / total)) : 0;
  return (
    <div role="progressbar" aria-label="Rondas terminadas" aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}
      aria-valuetext={`${completed} de ${roundsLabel(total)}`}
      className="mt-2 h-4 w-full overflow-hidden rounded-full border border-ink-300 bg-ink-100">
      <div className="h-full bg-brand-800" style={{ width: `${fraction * 100}%` }} />
    </div>
  );
}
