import { createBrowserRouter, createRoutesFromElements, RouterProvider, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './hooks/AuthProvider';
import { ThemeProvider } from './hooks/ThemeProvider';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { RoleRoute } from './routes/RoleRoute';
import { DashboardRedirect } from './routes/DashboardRedirect';
import { ProjectRouteGuard } from './routes/ProjectRouteGuard';
import { AppLayout } from './components/layout/AppLayout';
import { PaddedMain } from './components/layout/PaddedMain';
import { LoginPage } from './pages/LoginPage';
import { AdminUsersPage } from './pages/AdminUsersPage';
import { AdminOrganizationsPage } from './pages/AdminOrganizationsPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ScenarioConfigurationPage } from './pages/ScenarioConfigurationPage';
import { ScenariosPage } from './pages/ScenariosPage';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { EconomicsPage } from './pages/EconomicsPage';
import { ComparisonsPage } from './pages/ComparisonsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ComparisonResultPage } from './pages/ComparisonResultPage';
import { EditorPage } from './pages/EditorPage';
import { ProfilePage } from './pages/ProfilePage';
import { OrganizationTeamPage } from './pages/OrganizationTeamPage';
import { ProjectTeamPage } from './pages/ProjectTeamPage';
import { VersionsPage } from './pages/VersionsPage';
import { VersionsIndexPage } from './pages/VersionsIndexPage';
import { VersionScenariosPage } from './pages/VersionScenariosPage';
import { LegacyEconomicsRedirect } from './pages/LegacyEconomicsRedirect';
import { OrganizationMemberRoute } from './routes/OrganizationMemberRoute';
import { OrganizationOwnerRoute } from './routes/OrganizationOwnerRoute';
import { MyOrganizationsPage } from './pages/MyOrganizationsPage';
import { MessiEnano } from './components/ui/MessiEnano';

const router = createBrowserRouter(createRoutesFromElements(<>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                {/* Full-bleed pages */}
                <Route path="/editor" element={<EditorPage />} />
                {/* Regular padded pages */}
                <Route element={<PaddedMain />}>
                  <Route path="/" element={<DashboardRedirect />} />
                  <Route path="/app" element={<WorkspacePage />} />
                  <Route path="/projects" element={<ProjectsPage />} />
                  <Route element={<ProjectRouteGuard />}>
                    <Route path="/projects/:projectId/team" element={<ProjectTeamPage />} />
                    <Route path="/projects/:projectId/scenario-configurations" element={<ConfigurationPage />} />
                    <Route path="/projects/:projectId/simulations" element={<ScenariosPage />} />
                    <Route path="/projects/:projectId/versions" element={<VersionsPage />} />
                    <Route path="/projects/:projectId/comparisons" element={<ComparisonsPage />} />
                    <Route path="/projects/:projectId/comparisons/:comparisonId" element={<ComparisonResultPage />} />
                    <Route path="/projects/:projectId/reports/:tab?" element={<ReportsPage />} />
                    {/* Scenario flow: version -> its scenarios -> one scenario (configuration, history, results). */}
                    <Route path="/projects/:projectId/versions/:versionId/scenarios" element={<VersionScenariosPage mode="configuration" />} />
                    <Route path="/projects/:projectId/versions/:versionId/simulations" element={<VersionScenariosPage mode="simulation" />} />
                    <Route path="/projects/:projectId/versions/:versionId/scenarios/:scenarioId/configuration" element={<ScenarioConfigurationPage />} />
                    <Route path="/projects/:projectId/versions/:versionId/scenarios/:scenarioId/:tab/:evaluationId?" element={<EconomicsPage />} />
                    {/* Earlier version-level economics routes lead to the version's default scenario. */}
                    <Route path="/projects/:projectId/versions/:versionId/economics/*" element={<LegacyEconomicsRedirect />} />
                  </Route>
                  <Route path="/versions" element={<VersionsIndexPage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route
                    path="/settings"
                    element={<Navigate to="/profile#configuracion" replace />}
                  />
                  <Route element={<OrganizationMemberRoute />}>
                    <Route path="/organizations" element={<MyOrganizationsPage />} />
                  </Route>
                  <Route element={<OrganizationOwnerRoute />}>
                    <Route
                      path="/organizations/:organizationId"
                      element={<OrganizationTeamPage />}
                    />
                  </Route>
                  <Route element={<RoleRoute role="ADMIN" />}>
                    <Route path="/admin/users" element={<AdminUsersPage />} />
                    <Route path="/admin/organizations" element={<AdminOrganizationsPage />} />
                  </Route>
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
</>));

export default function App() {
  return <ThemeProvider><AuthProvider><RouterProvider router={router} /><MessiEnano /></AuthProvider></ThemeProvider>;
}
