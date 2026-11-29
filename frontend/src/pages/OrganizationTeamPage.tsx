import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../components/ui/Alert';
import { EmptyState } from '../components/ui/EmptyState';
import { LoadingState } from '../components/ui/LoadingState';
import { PageHeader } from '../components/ui/PageHeader';
import { MY_ORGANIZATIONS } from '../components/layout/navItems';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { FilterSelect } from '../components/ui/FilterSelect';
import { UploadIcon } from '../components/ui/icons';
import { ImportUsersCsvFlow } from '../components/import/ImportUsersCsvFlow';
import { MembersTable } from '../components/members/MembersTable';
import { AddOrganizationMemberCard } from '../components/organizations/AddOrganizationMemberCard';
import { MEMBER_TYPE_LABELS } from '../components/organizations/memberTypeLabels';
import { OrganizationRoleChangeConfirmation } from '../components/organizations/OrganizationRoleChangeConfirmation';
import { RemoveOrganizationMemberDialog } from '../components/organizations/RemoveOrganizationMemberDialog';
import { organizationsApi } from '../api/organizations';
import { getErrorMessage } from '../api/errors';
import { useAuth } from '../hooks/useAuth';
import { useCsvUserImport } from '../hooks/useCsvUserImport';
import { useMemberRoleChange } from '../hooks/useMemberRoleChange';
import { useOwnedOrganizations } from '../hooks/useOwnedOrganizations';
import { canManageOrganizationUsers, lastOwnerReason } from '../utils/membershipGuards';
import type { OrganizationMemberSummary, OrganizationMemberType } from '../types/auth';

export function OrganizationTeamPage() {
  const { organizationId } = useParams();
  const navigate = useNavigate();
  const { user: caller } = useAuth();
  const { owned, reload: reloadOwned } = useOwnedOrganizations();
  const [members, setMembers] = useState<OrganizationMemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<OrganizationMemberSummary | null>(null);
  const [importing, setImporting] = useState(false);

  const organization = owned.find((candidate) => candidate.id === organizationId);

  const reloadMembers = useCallback(async () => {
    if (!organizationId) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await organizationsApi.members(organizationId);
      setMembers(res.data.data ?? []);
    } catch (err) {
      setError(getErrorMessage(err, 'No se pudieron cargar los integrantes'));
    } finally {
      setLoading(false);
    }
  }, [organizationId]);

  useEffect(() => {
    void reloadMembers();
  }, [reloadMembers]);

  async function handleRemoved(removedSelf: boolean) {
    if (removedSelf) {
      await reloadOwned();
      navigate('/app', { replace: true });
      return;
    }
    await reloadMembers();
  }

  const handleRoleUpdated = useCallback((updated: OrganizationMemberSummary) => {
    setMembers((current) =>
      current.map((member) => (member.id === updated.id ? updated : member)),
    );
  }, []);

  const handleSelfDemoted = useCallback(async () => {
    await reloadOwned();
    navigate('/app', { replace: true });
  }, [navigate, reloadOwned]);

  const updateRole = useCallback(
    async (member: OrganizationMemberSummary, memberType: OrganizationMemberType) => {
      const res = await organizationsApi.changeMemberRole(organizationId ?? '', member.id, {
        memberType,
      });
      return res.data.data ?? { ...member, memberType };
    },
    [organizationId],
  );

  const importFlow = useCsvUserImport({
    organizationId: organizationId ?? '',
    onImported: reloadMembers,
    onClose: () => setImporting(false),
  });

  const roleChange = useMemberRoleChange({
    members,
    adminRole: 'OWNER',
    updateRole,
    onUpdated: handleRoleUpdated,
    onSelfDemoted: handleSelfDemoted,
  });

  if (!organizationId) {
    return null;
  }

  return (
    <div>
      <PageHeader
        back={{ to: MY_ORGANIZATIONS.to, label: `← ${MY_ORGANIZATIONS.label}` }}
        title={organization?.name ?? 'Equipo'}
        description="Quiénes integran tu organización. Podés agregar y quitar personas; el nombre y el estado de la organización los administra la plataforma."
        actions={
          <>
            {canManageOrganizationUsers(caller, members) && (
              <Button
                variant="secondary"
                onClick={() => {
                  importFlow.reset();
                  setImporting(true);
                }}
              >
                <UploadIcon className="h-4 w-4" />
                Importar CSV
              </Button>
            )}
            {owned.length > 1 && (
              <FilterSelect
                label="Elegir organización"
                value={organizationId ?? ''}
                options={owned.map((candidate) => ({
                  value: candidate.id,
                  label: candidate.name,
                }))}
                onChange={(next) => navigate(`/organizations/${next}`)}
              />
            )}
          </>
        }
      />

      <Card padded={false} className="overflow-hidden">
        {loading ? (
          <LoadingState>Cargando integrantes…</LoadingState>
        ) : error ? (
          <div className="px-4 py-6">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : members.length === 0 ? (
          <EmptyState>Esta organización todavía no tiene integrantes.</EmptyState>
        ) : (
          <MembersTable
            members={members}
            roleLabels={MEMBER_TYPE_LABELS}
            onRemove={setRemoving}
            onChangeRole={roleChange.requestChange}
            disabledReason={(member) => lastOwnerReason(members, member)}
            busyMemberId={roleChange.busyMemberId}
            roleError={roleChange.pending ? null : roleChange.error}
          />
        )}
      </Card>

      <AddOrganizationMemberCard organizationId={organizationId} onAdded={reloadMembers} />

      <Modal
        open={roleChange.pending !== null}
        onClose={roleChange.cancel}
        title="Cambiar el rol"
      >
        {roleChange.pending && (
          <OrganizationRoleChangeConfirmation
            change={roleChange.pending}
            organizationName={organization?.name ?? ''}
            error={roleChange.error}
            submitting={roleChange.busyMemberId !== null}
            onCancel={roleChange.cancel}
            onConfirm={() => void roleChange.confirm()}
          />
        )}
      </Modal>

      <Modal
        open={importing}
        onClose={importFlow.requestClose}
        title="Importar usuarios por CSV"
        subtitle={organization?.name}
        size="lg"
      >
        <ImportUsersCsvFlow flow={importFlow} organizationName={organization?.name ?? ''} />
      </Modal>

      <RemoveOrganizationMemberDialog
        organizationId={organizationId}
        organizationName={organization?.name ?? ''}
        member={removing}
        onClose={() => setRemoving(null)}
        onRemoved={handleRemoved}
      />
    </div>
  );
}
