import { MergeIcon, TrashIcon, UploadIcon } from '../ui/icons';
import { Card } from '../ui/Card';
import { IconButton } from '../ui/IconButton';
import { formatDate } from '../../utils/date';
import { isMergeBlocked, MERGE_BLOCKED_MESSAGE } from '../../utils/versionMerge';
import type { VersionSummary } from '../../types/diagram';
import type { VersionTreeNode } from '../../utils/versionTree';
import { chipClasses } from '../ui/chipClasses';

interface VersionTreeProps {
  nodes: VersionTreeNode[];
  canEdit: boolean;
  canMergeInto: (parentVersionId: string) => boolean;
  /** Whether the caller may import a CSV into this very version (deny by default). */
  canImportInto: (versionId: string) => boolean;
  unresolvedConflicts: Record<string, number>;
  onDelete: (version: VersionSummary, isRoot: boolean) => void;
  onImport: (version: VersionSummary) => void;
  onMerge: (version: VersionSummary) => void;
  onResolveConflicts: (version: VersionSummary) => void;
}

/** The roots come oldest first: the first is the project's base; any other was created without a parent. */
const FIRST_ROOT_BADGE = 'Base';
const OTHER_ROOT_BADGE = 'Sin versión padre';

/*
 * The connector of a nested row: a vertical line down the left of its item (`before`, cut at the elbow on the last
 * sibling) and a short elbow to the row (`after`). The elbow sits at half the row's height: 34px for the 68px row,
 * 20px for the name's line once the row stacks under `md`.
 */
const CONNECTOR =
  "relative before:absolute before:left-0 before:top-0 before:bottom-0 before:border-l before:border-ink-200 before:content-[''] " +
  'last:before:bottom-auto last:before:h-[2.125rem] max-md:last:before:h-5 ' +
  "after:absolute after:left-0 after:top-[2.125rem] after:border-t after:border-ink-200 after:content-[''] max-md:after:top-5";

/**
 * How far a nested level is indented. From `md` every level takes the same. Under it, a deep family would leave no
 * room for the actions: the first two levels take 20px, the next three 8px and the rest none (without connectors).
 * The nesting of the lists, which is what a screen reader reads, never changes.
 */
function indentClasses(depth: number): { list: string; item: string } {
  const wide = { list: 'ml-[1.375rem]', item: 'pl-5 after:w-[1.125rem]' };
  if (depth <= 2) {
    return { list: `${wide.list} max-md:ml-2`, item: `${wide.item} max-md:pl-3 max-md:after:w-2.5` };
  }
  if (depth <= 5) {
    return { list: `${wide.list} max-md:ml-0`, item: `${wide.item} max-md:pl-2 max-md:after:w-1.5` };
  }
  return {
    list: `${wide.list} max-md:ml-0`,
    item: `${wide.item} max-md:pl-0 max-md:before:hidden max-md:after:hidden`,
  };
}

function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The row's secondary line: only data the list of versions already brings. */
function versionDetails({ version, children }: VersionTreeNode): string[] {
  const details = [`Creada ${formatDate(version.createdAt)}`];
  if (version.nodes) {
    details.push(countLabel(version.nodes.length, 'nodo', 'nodos'));
  }
  if (children.length > 0) {
    details.push(countLabel(children.length, 'versión hija', 'versiones hijas'));
  }
  return details;
}

type VersionTreeActions = Omit<VersionTreeProps, 'nodes'>;

interface VersionTreeRowProps extends VersionTreeActions {
  node: VersionTreeNode;
  /** The label of a root row; nested rows have none. */
  rootBadge?: string;
  depth: number;
}

/** One card per family: a root and everything below it, as nested lists. */
export function VersionTree({ nodes, ...actions }: VersionTreeProps) {
  return (
    <ul className="flex flex-col gap-4">
      {nodes.map((node, index) => (
        <li key={node.version.id}>
          <Card padded={false} className="px-3 py-2 max-md:px-1 max-md:py-1">
            <VersionRow
              rootBadge={index === 0 ? FIRST_ROOT_BADGE : OTHER_ROOT_BADGE}
              node={node}
              depth={0}
              {...actions}
            />
            <VersionChildren node={node} depth={1} {...actions} />
          </Card>
        </li>
      ))}
    </ul>
  );
}

/** The versions below `node`, which sit at `depth`. */
function VersionChildren({ node, depth, ...actions }: VersionTreeActions & { node: VersionTreeNode; depth: number }) {
  if (node.children.length === 0) {
    return null;
  }
  const indent = indentClasses(depth);
  return (
    <ul className={indent.list}>
      {node.children.map((child) => (
        <li key={child.version.id} className={`${CONNECTOR} ${indent.item}`}>
          <VersionRow node={child} depth={depth} {...actions} />
          <VersionChildren node={child} depth={depth + 1} {...actions} />
        </li>
      ))}
    </ul>
  );
}

function VersionRow({
  node,
  rootBadge,
  depth,
  canEdit,
  canMergeInto,
  canImportInto,
  unresolvedConflicts,
  onDelete,
  onImport,
  onMerge,
  onResolveConflicts,
}: VersionTreeRowProps) {
  const isRoot = depth === 0;
  const isBase = rootBadge === FIRST_ROOT_BADGE;
  const { version } = node;
  const conflictCount = unresolvedConflicts[version.id] ?? 0;
  const mergeBlocked = isMergeBlocked(conflictCount);
  const canMerge =
    canEdit && !isRoot && version.parentVersionId !== null && canMergeInto(version.parentVersionId);

  return (
    <div
      data-version-row={version.id}
      className={
        'flex items-center gap-3 rounded-control p-3 transition-colors hover:bg-ink-50 motion-reduce:transition-none ' +
        'max-md:flex-col max-md:items-stretch max-md:gap-0.5 max-md:px-2 max-md:py-2.5' +
        (isBase ? ' pl-4 shadow-[inset_4px_0_0_var(--color-brand-800)] max-md:pl-3.5' : '')
      }
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {/* Names are free text and are never cut: one without spaces breaks inside the word. */}
          <span
            className={`min-w-0 font-semibold text-ink-800 [overflow-wrap:anywhere] ${isRoot ? 'text-base' : 'text-sm'}`}
          >
            {version.name}
          </span>
          {isRoot && (
            <span className="inline-flex items-center rounded-full bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-900">
              {rootBadge}
            </span>
          )}
          {conflictCount > 0 && (
            <button
              type="button"
              aria-label={`Resolver conflictos de ${version.name}`}
              title="Resolver conflictos"
              onClick={() => onResolveConflicts(version)}
              className={chipClasses('danger')}
            >
              {conflictCount === 1 ? '1 conflicto' : `${conflictCount} conflictos`}
            </button>
          )}
        </div>
        <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-sm text-ink-500">
          {versionDetails(node).map((detail) => (
            <span key={detail} className="not-last:after:ml-1.5 not-last:after:content-['·']">
              {detail}
            </span>
          ))}
        </p>
      </div>
      <div className="flex shrink-0 justify-end gap-1 empty:hidden">
        {canMerge && (
          <IconButton
            label={`Mergear ${version.name}`}
            title={mergeBlocked ? MERGE_BLOCKED_MESSAGE : 'Mergear'}
            surface="tinted"
            aria-disabled={mergeBlocked}
            onClick={() => {
              if (!mergeBlocked) {
                onMerge(version);
              }
            }}
          >
            <MergeIcon className="h-4 w-4" />
          </IconButton>
        )}
        {canImportInto(version.id) && (
          <IconButton
            label={`Importar CSV a ${version.name}`}
            title="Importar CSV"
            surface="tinted"
            onClick={() => onImport(version)}
          >
            <UploadIcon className="h-4 w-4" />
          </IconButton>
        )}
        {canEdit && (
          <IconButton
            label={`Eliminar ${version.name}`}
            title="Eliminar"
            tone="danger"
            onClick={() => onDelete(version, isRoot)}
          >
            <TrashIcon className="h-4 w-4" />
          </IconButton>
        )}
      </div>
    </div>
  );
}
