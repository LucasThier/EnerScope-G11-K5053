package org.enerscope.version.service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.enerscope.common.*;
import org.enerscope.logging.AppLogger;
import org.enerscope.project.model.enums.ProjectMemberPermission;
import org.enerscope.project.repository.ProjectMemberRepository;
import org.enerscope.project.repository.ProjectRepository;
import org.enerscope.project.service.ProjectAccessGuard;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.util.AuthUtil;
import org.enerscope.version.dto.VersionListRow;
import org.enerscope.version.dto.VersionNodeRow;
import org.enerscope.version.dto.VersionSummaryDTO;
import org.enerscope.version.repository.VersionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The list of a project's versions ({@code GET /projects/{id}/versions}).
 *
 * <p>Read with two projection queries (the versions, then the current nodes of all of them) instead of walking
 * {@code project.getVersions()} and each {@code getNodeSnapshot()}: that loaded every node entity of every version,
 * one version at a time, on a call several screens make only to show a version's name.</p>
 */
@Service
@RequiredArgsConstructor
public class VersionQueryService {
    private final ProjectRepository projects;
    private final ProjectMemberRepository members;
    private final VersionRepository versions;
    private final AppLogger logger;

    @Transactional(readOnly = true)
    public List<VersionSummaryDTO> list(UUID projectId) {
        var session = AuthUtil.currentSession();
        if (session == null || session.getUser() == null) throw new UnauthorizedException("Authentication required");
        if (!projects.existsById(projectId)) throw new EntityNotFoundException("Project not found");
        var user = session.getUser();
        if (user.getPlatformRole() != PlatformRole.ADMIN) {
            boolean allowed = members.findByProjectIdAndUserId(projectId, user.getId())
                    .filter(m -> ProjectAccessGuard.grants(m, ProjectMemberPermission.VIEW_PROJECT))
                    .isPresent();
            if (!allowed) throw new ForbiddenException("Project permission required: VIEW_PROJECT");
        }
        logger.debug("Listing active versions for project {}", projectId);
        List<VersionListRow> rows = projects.findActiveVersionRows(projectId);
        Map<UUID, List<VersionSummaryDTO.NodeSummary>> nodes = new HashMap<>();
        if (!rows.isEmpty()) {
            for (VersionNodeRow node : versions.findCurrentNodeRows(rows.stream().map(VersionListRow::id).toList())) {
                nodes.computeIfAbsent(node.versionId(), id -> new ArrayList<>())
                        .add(new VersionSummaryDTO.NodeSummary(node.nodeId(), node.name(),
                                node.nodeType() == null ? "UNKNOWN" : node.nodeType().name()));
            }
        }
        return rows.stream()
                .map(v -> new VersionSummaryDTO(v.id(), v.name(), v.lastModified(),
                        List.copyOf(nodes.getOrDefault(v.id(), List.of())), v.parentVersionId(), v.createdAt()))
                .sorted(Comparator.comparing(VersionSummaryDTO::lastModified,
                        Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }
}
