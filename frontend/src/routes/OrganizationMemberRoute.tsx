import { Navigate, Outlet } from 'react-router-dom';
import { useMyOrganizations } from '../hooks/useMyOrganizations';
import { LoadingState } from '../components/ui/LoadingState';

export function OrganizationMemberRoute() {
  const { belongsToOrganization, loading, error } = useMyOrganizations();

  if (loading) {
    return <LoadingState what="organizaciones" fullScreen />;
  }
  if (!belongsToOrganization && !error) {
    return <Navigate to="/app" replace />;
  }
  return <Outlet />;
}
