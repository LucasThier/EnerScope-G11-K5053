package org.enerscope.version.service;

import java.time.Instant;
import java.util.*;
import org.enerscope.common.*;
import org.enerscope.logging.AppLogger;
import org.enerscope.node.model.enums.NodeTypeEnum;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.*;
import org.enerscope.project.model.enums.*;
import org.enerscope.project.repository.ProjectMemberRepository;
import org.enerscope.project.repository.ProjectRepository;
import org.enerscope.session.model.Session;
import org.enerscope.user.model.User;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.version.dto.VersionListRow;
import org.enerscope.version.dto.VersionNodeRow;
import org.enerscope.version.dto.VersionSummaryDTO;
import org.enerscope.version.repository.VersionRepository;
import org.junit.jupiter.api.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyCollection;
import static org.mockito.Mockito.*;

/**
 * Authorization and mapping of the list of versions. The queries themselves (active versions only, removed nodes left
 * out, no other project's versions) run against a database in {@link VersionQueryServiceDatabaseTest}.
 */
class VersionQueryServiceTest {
    final ProjectRepository projects = mock(ProjectRepository.class);
    final ProjectMemberRepository members = mock(ProjectMemberRepository.class);
    final VersionRepository versions = mock(VersionRepository.class);
    final VersionQueryService service = new VersionQueryService(projects, members, versions, mock(AppLogger.class));
    final UUID projectId = UUID.randomUUID();
    Project project;
    User user;
    final List<VersionListRow> rows = new ArrayList<>();

    @BeforeEach void setup() {
        user = User.fromJwtClaims(UUID.randomUUID(), "reader@example.com", "Reader", "User");
        project = new Project("Example", "Example", new Organization("Example"));
        when(projects.existsById(projectId)).thenReturn(true);
        when(projects.findActiveVersionRows(projectId)).thenReturn(rows);
        var auth = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        auth.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(auth);
    }
    @AfterEach void clear() { SecurityContextHolder.clearContext(); }
    ProjectMember grant(ProjectMemberPermission... permissions) {
        var member = new ProjectMember(user, project);
        member.addRole(new ProjectMemberRole("Custom", ProjectMemberType.EDITOR, Set.of(permissions)));
        when(members.findByProjectIdAndUserId(projectId, user.getId())).thenReturn(Optional.of(member));
        return member;
    }
    VersionListRow version(String name, String time) {
        var row = new VersionListRow(UUID.randomUUID(), name, Instant.parse(time), null, null);
        rows.add(row);
        return row;
    }
    @Test void anonymousCannotListVersions() {
        SecurityContextHolder.clearContext();
        assertThrows(UnauthorizedException.class, () -> service.list(projectId));
        verify(projects, never()).existsById(any());
    }
    @Test void outsiderCannotListVersions() {
        assertThrows(ForbiddenException.class, () -> service.list(projectId));
    }
    @Test void editPermissionAloneDoesNotGrantView() {
        grant(ProjectMemberPermission.EDIT_PROJECT);
        assertThrows(ForbiddenException.class, () -> service.list(projectId));
    }
    @Test void inactiveMembershipCannotListVersions() {
        grant(ProjectMemberPermission.VIEW_PROJECT).deactivate();
        assertThrows(ForbiddenException.class, () -> service.list(projectId));
    }
    @Test void inactiveRoleCannotListVersions() {
        grant(ProjectMemberPermission.VIEW_PROJECT).getRoles().forEach(BaseEntity::deactivate);
        assertThrows(ForbiddenException.class, () -> service.list(projectId));
    }
    @Test void viewerGetsTheVersionsNewestFirst() {
        grant(ProjectMemberPermission.VIEW_PROJECT);
        version("Old", "2030-01-01T00:00:00Z");
        version("New", "2031-01-01T00:00:00Z");
        var result = service.list(projectId);
        assertEquals(List.of("New", "Old"), result.stream().map(VersionSummaryDTO::name).toList());
        assertTrue(result.getFirst().nodes().isEmpty());
    }
    @Test void adminCanListWithoutMembershipAndReceivesNodeSummary() {
        user.updatePlatformRole(PlatformRole.ADMIN);
        var row = version("Base", "2030-01-01T00:00:00Z");
        UUID wellId = UUID.randomUUID();
        when(versions.findCurrentNodeRows(anyCollection())).thenReturn(List.of(
                new VersionNodeRow(row.id(), wellId, "Well", NodeTypeEnum.WELL),
                new VersionNodeRow(row.id(), UUID.randomUUID(), "Untyped", null)));
        var result = service.list(projectId);
        assertEquals(1, result.size());
        assertEquals(List.of("WELL", "UNKNOWN"), result.getFirst().nodes().stream().map(VersionSummaryDTO.NodeSummary::type).toList());
        assertEquals(wellId, result.getFirst().nodes().getFirst().id());
        verify(members, never()).findByProjectIdAndUserId(any(), any());
    }
    @Test void summaryIncludesDiagramMetadataAndEconomicNodesTogether() {
        grant(ProjectMemberPermission.VIEW_PROJECT);
        UUID parentId = UUID.randomUUID();
        var created = Instant.parse("2030-06-01T00:00:00Z");
        var child = new VersionListRow(UUID.randomUUID(), "Child", Instant.parse("2031-01-01T00:00:00Z"), parentId, created);
        rows.add(child);
        when(versions.findCurrentNodeRows(anyCollection())).thenReturn(List.of(
                new VersionNodeRow(child.id(), UUID.randomUUID(), "A", NodeTypeEnum.WELL),
                new VersionNodeRow(child.id(), UUID.randomUUID(), "B", NodeTypeEnum.PIPELINE)));
        var summary = service.list(projectId).getFirst();
        assertEquals(parentId, summary.parentVersionId());
        assertEquals(created, summary.createdAt());
        assertEquals(child.lastModified(), summary.lastModified());
        assertEquals(2, summary.nodes().size());
    }
    @Test void theNodesOfAllVersionsAreReadInOneQuery() {
        user.updatePlatformRole(PlatformRole.ADMIN);
        version("One", "2030-01-01T00:00:00Z");
        version("Two", "2031-01-01T00:00:00Z");
        version("Three", "2032-01-01T00:00:00Z");
        service.list(projectId);
        verify(versions, times(1)).findCurrentNodeRows(anyCollection());
    }
    @Test void aProjectWithoutVersionsSkipsTheNodeQuery() {
        user.updatePlatformRole(PlatformRole.ADMIN);
        assertTrue(service.list(projectId).isEmpty());
        verify(versions, never()).findCurrentNodeRows(anyCollection());
    }
    @Test void missingProjectReturnsNotFound() {
        when(projects.existsById(projectId)).thenReturn(false);
        assertThrows(EntityNotFoundException.class, () -> service.list(projectId));
    }
}
