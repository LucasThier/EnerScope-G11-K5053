import { Spinner } from './Spinner';

/**
 * Full-viewport centered loader, used while the session bootstraps. A page that keeps its header on screen while it
 * loads passes a smaller `height`, so the spinner does not push a scroll under it.
 */
export function PageLoader({ height = 'min-h-screen' }: { height?: string }) {
  return (
    <div className={`flex ${height} items-center justify-center bg-page text-brand-800`}>
      <Spinner className="h-8 w-8" />
    </div>
  );
}
