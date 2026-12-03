import { Spinner } from './Spinner';
import { loadingText } from './loadingText';

interface LoadingStateProps {
  /** What is loading, in plural and lower case: "versiones" reads "Cargando versiones…". */
  what: string;
  /** The page itself is waiting (session, route guard): centred in the viewport instead of in its block. */
  fullScreen?: boolean;
}

/**
 * The single "still loading" of lists, screens and blocks: the system `Spinner` and "Cargando <what>…" at 14 px in
 * `ink-500`, announced once to screen readers as a polite status (the spinner is hidden from them). A button's own
 * "Guardando…" is an action, not a load, and is not this. Options of a native dropdown and sidebar labels can't hold a
 * block: they take `loadingText(what)`. Nothing else writes "Cargando" by hand (`loadingState.test.mjs`).
 */
export function LoadingState({ what, fullScreen = false }: LoadingStateProps) {
  const status = (
    <p role="status" aria-live="polite" className="flex items-center justify-center gap-2 px-4 py-8 text-center text-sm text-ink-500">
      <Spinner className="h-4 w-4 shrink-0" />
      {loadingText(what)}
    </p>
  );
  return fullScreen ? <div className="flex min-h-screen items-center justify-center bg-page">{status}</div> : status;
}
