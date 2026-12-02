import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { isProjectAccessLoss } from '../utils/activeProject';
import { Alert } from '../components/ui/Alert';
import { EmptyState } from '../components/ui/EmptyState';
import { PageHeader } from '../components/ui/PageHeader';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PlusIcon } from '../components/ui/icons';
import { DeleteVersionDialog } from '../components/versions/DeleteVersionDialog';
import { MergeVersionDialog } from '../components/versions/MergeVersionDialog';
import {
  FIRST_VERSION_ADMIN_MESSAGE,
  NewVersionModal,
} from '../components/versions/NewVersionModal';
import { ResolveConflictsDialog } from '../components/versions/ResolveConflictsDialog';
import { ImportVersionCsvModal } from '../components/versions/ImportVersionCsvModal';
import { VersionTree } from '../components/versions/VersionTree';
import { useActiveProject } from '../hooks/useActiveProject';
import { useGuardedProjectAccess } from '../hooks/useGuardedProjectAccess';
import { AccessFailureAlert } from '../components/versionRoles/AccessFailureAlert';
import { canImportInto as canImportIntoVersion } from '../utils/versionCsvImport';
import {
  canBranchFromParent,
  findVersionAccess,
  canMergeIntoParent,
  projectVersioning,
} from '../utils/versionAccessRules';
import { useVersionConflicts } from '../hooks/useVersionConflicts';
import { useVersions } from '../hooks/useVersions';
import { buildVersionTree, getDescendants } from '../utils/versionTree';
import type { VersionSummary } from '../types/diagram';
import { LoadingState } from '../components/ui/LoadingState';

interface PendingDeletion {
  version: VersionSummary;
  isRoot: boolean;
}

export function VersionsPage() {
  const { projectId } = useParams();
  return <VersionsWorkspace key={projectId} projectId={projectId} />;
}

function VersionsWorkspace({ projectId }: { projectId?: string }) {
  const { projects, reload: reloadProjects } = useActiveProject();
  const { versions, loading, error, errorStatus, reload, deleteVersion, mergeVersion } = useVersions(
    projectId ?? null,
  );
  const { unresolvedByVersion, reload: reloadConflicts, reloadVersion } =
    useVersionConflicts(versions);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleting, setDeleting] = useState<PendingDeletion | null>(null);
  const [merging, setMerging] = useState<VersionSummary | null>(null);
  const [resolving, setResolving] = useState<VersionSummary | null>(null);
  const [importing, setImporting] = useState<VersionSummary | null>(null);

  const project = projects.find((candidate) => candidate.id === projectId);
  const { access, failure: accessFailure, retry: retryAccess } = useGuardedProjectAccess(projectId);
  const { canEdit, canCreateRoot, canCreateVersion } = projectVersioning(
    access,
    versions.length,
  );
  const canMergeInto = useCallback(
    (parentVersionId: string) => canMergeIntoParent(access, parentVersionId),
    [access],
  );
  const canBranchFrom = useCallback(
    (parentVersionId: string) => canBranchFromParent(access, parentVersionId),
    [access],
  );

  const canImportInto = useCallback(
    (versionId: string) => canImportIntoVersion(access, versionId),
    [access],
  );

  const tree = useMemo(() => buildVersionTree(versions), [versions]);
  const descendants = useMemo(
    () => (deleting ? getDescendants(versions, deleting.version.id) : []),
    [deleting, versions],
  );
  const parentOf = useCallback(
    (version: VersionSummary | null) =>
      versions.find((candidate) => candidate.id === version?.parentVersionId) ?? null,
    [versions],
  );
  const mergeParent = useMemo(() => parentOf(merging), [parentOf, merging]);
  const resolveParent = useMemo(() => parentOf(resolving), [parentOf, resolving]);
  const mergeSiblings = useMemo(
    () =>
      merging
        ? versions.filter(
            (candidate) =>
              candidate.parentVersionId === merging.parentVersionId &&
              candidate.id !== merging.id,
          )
        : [],
    [versions, merging],
  );

  const handleMerge = useCallback(
    async (subId: string) => {
      await mergeVersion(subId);
      await reloadConflicts();
    },
    [mergeVersion, reloadConflicts],
  );

  const openResolve = useCallback(
    (versionId: string) => {
      setMerging(null);
      setResolving(versions.find((candidate) => candidate.id === versionId) ?? null);
    },
    [versions],
  );

  const handleMergeNow = useCallback((version: VersionSummary) => {
    setResolving(null);
    setMerging(version);
  }, []);

  useEffect(() => {
    setDeleting(null);
    setMerging(null);
    setResolving(null);
    setImporting(null);
  }, [projectId]);

  useEffect(() => {
    if (isProjectAccessLoss(errorStatus)) {
      void reloadProjects();
    }
  }, [errorStatus, reloadProjects]);

  if (!projectId) {
    return null;
  }
  if (loading) {
    return (
      <div>
        <PageHeader
          back={{ to: '/projects', label: '← Proyectos' }}
          title="Versionado"
          description={project?.name}
        />
        <LoadingState what="versiones" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        back={{ to: '/projects', label: '← Proyectos' }}
        title="Versionado"
        description={project?.name ?? 'el proyecto'}
        helpText="Cada versión puede partir de otra y guarda sus propios cambios. Desde acá creás versiones, las mergeás en su versión padre, resolvés conflictos e importás datos por CSV."
        actions={
          !error &&
          canCreateVersion && (
            <Button onClick={() => setIsModalOpen(true)}>
              <PlusIcon className="h-4 w-4" />
              Nueva versión
            </Button>
          )
        }
      />

      <AccessFailureAlert message={accessFailure} onRetry={() => void retryAccess()} />

      {error ? (
        <Card padded={false}>
          <div className="px-4 py-6">
            <Alert tone="error">{error}</Alert>
          </div>
        </Card>
      ) : versions.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            action={
              canCreateRoot && (
                <Button onClick={() => setIsModalOpen(true)}>
                  <PlusIcon className="h-4 w-4" />
                  Nueva versión
                </Button>
              )
            }
          >
            Este proyecto todavía no tiene versiones.
            {canEdit && !canCreateRoot && (
              <p className="mt-2 text-sm text-ink-500">{FIRST_VERSION_ADMIN_MESSAGE}</p>
            )}
          </EmptyState>
        </Card>
      ) : (
        <VersionTree
          nodes={tree}
          canEdit={canEdit}
          canMergeInto={canMergeInto}
          canImportInto={canImportInto}
          unresolvedConflicts={unresolvedByVersion}
          onDelete={(version, isRoot) => setDeleting({ version, isRoot })}
          onImport={setImporting}
          onMerge={setMerging}
          onResolveConflicts={setResolving}
        />
      )}

      <ResolveConflictsDialog
        version={resolving}
        parent={resolveParent}
        canEdit={canEdit}
        onResolved={reloadVersion}
        onMergeNow={handleMergeNow}
        onClose={() => setResolving(null)}
      />

      {importing && (
        <ImportVersionCsvModal
          key={importing.id}
          projectId={projectId}
          version={importing}
          access={findVersionAccess(access, importing.id)}
          onImported={reload}
          onClose={() => setImporting(null)}
        />
      )}

      {canEdit && (
        <>
          <NewVersionModal
            projectId={projectId}
            canCreateRoot={canCreateRoot}
            canBranchFrom={canBranchFrom}
            open={isModalOpen}
            onClose={() => setIsModalOpen(false)}
            onCreated={reload}
          />

          <DeleteVersionDialog
            version={deleting?.version ?? null}
            descendants={descendants}
            isRoot={deleting?.isRoot ?? false}
            remainingCount={Math.max(0, versions.length - descendants.length - 1)}
            onDelete={deleteVersion}
            onRefresh={reload}
            onClose={() => setDeleting(null)}
          />

          <MergeVersionDialog
            version={merging}
            parent={mergeParent}
            siblings={mergeSiblings}
            onMerge={handleMerge}
            onRefresh={reload}
            onResolveConflicts={openResolve}
            onClose={() => setMerging(null)}
          />
        </>
      )}
    </div>
  );
}
