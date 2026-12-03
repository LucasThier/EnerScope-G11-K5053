import { Navigate, Outlet, useParams } from 'react-router-dom';
import { useOwnedOrganizations } from '../hooks/useOwnedOrganizations';
import { LoadingState } from '../components/ui/LoadingState';

export function OrganizationOwnerRoute() {
  const { organizationId } = useParams();
  const { owned, loading } = useOwnedOrganizations();

  if (loading) {
    return <LoadingState what="organizaciones" fullScreen />;
  }
  if (!owned.some((organization) => organization.id === organizationId)) {
    return <Navigate to="/app" replace />;
  }
  return <Outlet />;
}
