import type { OrganizationSummary } from '../../types/auth';
import { EyeIcon, PencilIcon, TrashIcon, UndoIcon, UserPlusIcon } from '../ui/icons';
import { tableBodyCell, tableHeaderCell } from '../ui/tableClasses';
import { RowButton } from '../ui/RowButton';
import { formatDate } from '../../utils/date';

interface OrganizationsTableProps {
  organizations: OrganizationSummary[];
  onViewMembers: (organization: OrganizationSummary) => void;
  onAddMembers: (organization: OrganizationSummary) => void;
  onRename: (organization: OrganizationSummary) => void;
  onDeactivate: (organization: OrganizationSummary) => void;
  onReactivate: (organization: OrganizationSummary) => Promise<void>;
}

const bodyCell = `${tableBodyCell} align-top`;

export function OrganizationsTable({
  organizations,
  onViewMembers,
  onAddMembers,
  onRename,
  onDeactivate,
  onReactivate,
}: OrganizationsTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[40rem] border-collapse">
        <thead>
          <tr className="border-b border-ink-100">
            <th scope="col" className={tableHeaderCell}>
              Organización
            </th>
            <th scope="col" className={`${tableHeaderCell} text-right`}>
              Integrantes
            </th>
            <th scope="col" className={tableHeaderCell}>
              Creada
            </th>
            <th scope="col" className={tableHeaderCell}>
              Estado
            </th>
            <th scope="col" className={`${tableHeaderCell} text-right`}>
              Acciones
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {organizations.map((organization) => (
            <tr key={organization.id}>
              <td className={`${bodyCell} font-semibold text-ink-800`}>{organization.name}</td>
              <td className={`${bodyCell} text-right tabular-nums`}>
                {organization.memberCount === 0 ? (
                  <span className="text-ink-500">Sin integrantes</span>
                ) : (
                  organization.memberCount
                )}
              </td>
              <td className={`${bodyCell} whitespace-nowrap`}>
                {formatDate(organization.createdAt)}
              </td>
              <td className={`${bodyCell} whitespace-nowrap`}>
                {organization.active ? (
                  <span className="text-ink-700">Activa</span>
                ) : (
                  <span className="text-ink-500">Inactiva</span>
                )}
              </td>
              <td className={`${bodyCell} text-right`}>
                <div className="flex justify-end gap-1">
                  <RowButton
                    label={`Ver integrantes de ${organization.name}`}
                    onClick={() => onViewMembers(organization)}
                  >
                    <EyeIcon className="h-4 w-4" />
                  </RowButton>
                  {organization.active && (
                    <RowButton
                      label={`Agregar integrantes a ${organization.name}`}
                      onClick={() => onAddMembers(organization)}
                    >
                      <UserPlusIcon className="h-4 w-4" />
                    </RowButton>
                  )}
                  <RowButton
                    label={`Renombrar ${organization.name}`}
                    onClick={() => onRename(organization)}
                  >
                    <PencilIcon className="h-4 w-4" />
                  </RowButton>
                  {organization.active ? (
                    <RowButton
                      tone="danger"
                      label={`Dar de baja ${organization.name}`}
                      onClick={() => onDeactivate(organization)}
                    >
                      <TrashIcon className="h-4 w-4" />
                    </RowButton>
                  ) : (
                    <RowButton
                      label={`Reactivar ${organization.name}`}
                      onClick={() => void onReactivate(organization)}
                    >
                      <UndoIcon className="h-4 w-4" />
                    </RowButton>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
