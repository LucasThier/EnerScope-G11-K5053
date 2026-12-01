import type { ProjectSummary } from '../../types/project';
import { BranchIcon, EyeIcon, PencilIcon, TeamIcon, TrashIcon } from '../ui/icons';
import { tableBodyCell, tableHeaderCell } from '../ui/tableClasses';
import { RowButton } from '../ui/RowButton';
import { formatDate } from '../../utils/date';
import { canManageProject } from '../../utils/projectPermissions';

interface ProjectsTableProps {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  isPlatformAdmin: boolean;
  onView: (project: ProjectSummary) => void;
  onEdit: (project: ProjectSummary) => void;
  onDelete: (project: ProjectSummary) => void;
  onManageMembers: (project: ProjectSummary) => void;
  onViewTeam: (project: ProjectSummary) => void;
  onViewVersions: (project: ProjectSummary) => void;
}

const bodyCell = `${tableBodyCell} h-14 align-middle`;

export function ProjectsTable({
  projects,
  activeProjectId,
  isPlatformAdmin,
  onView,
  onEdit,
  onDelete,
  onManageMembers,
  onViewTeam,
  onViewVersions,
}: ProjectsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse">
        <thead>
          <tr className="border-b border-ink-100">
            <th scope="col" className={tableHeaderCell}>
              Proyecto
            </th>
            <th scope="col" className={tableHeaderCell}>
              Organización
            </th>
            <th scope="col" className={tableHeaderCell}>
              Descripción
            </th>
            <th scope="col" className={`${tableHeaderCell} text-center`}>
              Integrantes
            </th>
            <th scope="col" className={`${tableHeaderCell} whitespace-nowrap`}>
              Actualizado
            </th>
            <th scope="col" className={`${tableHeaderCell} text-right`}>
              Acciones
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {projects.map((project) => (
            <tr key={project.id}>
              <td
                className={`${bodyCell} max-w-[14rem] truncate font-semibold text-ink-800`}
                title={project.name}
              >
                <span className="flex items-center gap-2">
                  <span className="truncate">{project.name}</span>
                  {project.id === activeProjectId && (
                    <span className="shrink-0 rounded-full border border-ink-200 px-2 py-0.5 text-[11px] font-medium text-ink-500">
                      Activo
                    </span>
                  )}
                </span>
              </td>
              <td className={`${bodyCell} max-w-[12rem] truncate`} title={project.organizationName}>
                {project.organizationName}
              </td>
              <td className={`${bodyCell} max-w-[20rem] truncate`} title={project.description}>
                {project.description}
              </td>
              <td className={`${bodyCell} text-center tabular-nums`}>{project.memberCount}</td>
              <td className={`${bodyCell} whitespace-nowrap`}>{formatDate(project.lastModified)}</td>
              <td className={`${bodyCell} text-right`}>
                <div className="flex justify-end gap-1">
                  <RowButton
                    label={`Ver integrantes de ${project.name}`}
                    onClick={() => onView(project)}
                  >
                    <EyeIcon className="h-4 w-4" />
                  </RowButton>
                  <RowButton
                    label={`Ver versiones del proyecto ${project.name}`}
                    title="Ver versiones"
                    onClick={() => onViewVersions(project)}
                  >
                    <BranchIcon className="h-4 w-4" />
                  </RowButton>
                  {canManageProject(project.myRole, isPlatformAdmin) ? (
                    <RowButton
                      label={`Administrar los integrantes de ${project.name}`}
                      title="Administrar integrantes"
                      onClick={() => onManageMembers(project)}
                    >
                      <TeamIcon className="h-4 w-4" />
                    </RowButton>
                  ) : (
                    <RowButton
                      label={`Ver equipo de ${project.name}`}
                      title="Ver equipo"
                      onClick={() => onViewTeam(project)}
                    >
                      <TeamIcon className="h-4 w-4" />
                    </RowButton>
                  )}
                  <RowButton
                    label={`Editar ${project.name}`}
                    onClick={() => onEdit(project)}
                  >
                    <PencilIcon className="h-4 w-4" />
                  </RowButton>
                  <RowButton
                    tone="danger"
                    label={`Eliminar ${project.name}`}
                    onClick={() => onDelete(project)}
                  >
                    <TrashIcon className="h-4 w-4" />
                  </RowButton>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
