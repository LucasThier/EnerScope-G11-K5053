import { Alert } from '../ui/Alert';
import { Card } from '../ui/Card';
import { FolderIcon } from '../ui/icons';
import { useActiveProject } from '../../hooks/useActiveProject';
import { ActionLink } from '../ui/ActionLink';
import { loadingText } from '../ui/loadingText';

/** The one indicator Inicio keeps: how many projects the person can open, and the way to the full list. */
export function ProjectsCounter() {
  const { projects, isLoading, error } = useActiveProject();

  return (
    <Card padded={false} className="flex h-full items-center gap-4 p-5 [@media(max-height:760px)]:p-4">
      <span
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-800"
        aria-hidden="true"
      >
        <FolderIcon className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-ink-700">Proyectos</p>
        {isLoading ? (
          <div role="status" className="my-1 h-8 w-12 rounded-control bg-ink-100 motion-safe:animate-pulse">
            <span className="sr-only">{loadingText('proyectos')}</span>
          </div>
        ) : error ? (
          <Alert tone="error" className="mt-1">
            {error}
          </Alert>
        ) : (
          <p className="text-3xl font-bold leading-tight text-ink-800">{projects.length}</p>
        )}
        <ActionLink
          to="/projects"
          className="shrink-0 self-start -my-2.5 max-md:-my-3"
        >
          Ver todos los proyectos
        </ActionLink>
      </div>
    </Card>
  );
}
