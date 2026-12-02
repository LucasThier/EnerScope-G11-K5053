package org.enerscope.testsupport;

import org.enerscope.project.model.Project;
import org.enerscope.project.repository.ProjectRepository;
import org.enerscope.version.model.Version;

import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;

/**
 * For unit tests that build a project in memory: answers {@code ProjectRepository.findActiveVersion} the way the query
 * does (an active version of that project, otherwise empty). The query itself is covered against a database by
 * {@code VersionQueryServiceDatabaseTest} and the HTTP tests.
 */
public final class ProjectVersions {

    private ProjectVersions() {
    }

    /** The active version {@code versionId} of {@code project}, as {@code findActiveVersion} would return it. */
    public static Optional<Version> activeVersionIn(Project project, UUID versionId) {
        if (project == null || versionId == null) return Optional.empty();
        return project.getVersions().stream()
                .filter(version -> versionId.equals(version.getId()) && version.isActive())
                .findFirst();
    }

    /** Makes the mock answer {@code findActiveVersion} from whatever its {@code findById} returns. */
    public static void answerActiveVersionFromFindById(ProjectRepository projects) {
        lenient().when(projects.findActiveVersion(any(), any())).thenAnswer(call -> projects
                .findById(call.<UUID>getArgument(0))
                .flatMap(project -> activeVersionIn(project, call.getArgument(1))));
    }
}
