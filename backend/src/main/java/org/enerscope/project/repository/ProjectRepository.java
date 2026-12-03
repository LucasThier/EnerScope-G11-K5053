package org.enerscope.project.repository;

import org.enerscope.project.dto.ProjectSummaryDTO;
import org.enerscope.project.model.Project;
import org.springframework.data.jpa.repository.JpaRepository;
import org.enerscope.project.dto.ProjectVersionRef;
import org.enerscope.version.dto.VersionListRow;
import org.enerscope.version.model.Version;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID> {

    /**
     * Every project, newest activity first. Projects a platform ADMIN can see.
     *
     * <p>Returns the projection rather than entities: {@code Project.organization}
     * and {@code Project.members} are both lazy, so mapping entities outside a
     * transaction would fail and counting members per row would be an N+1. A
     * null {@code organizationId} disables the organization filter.</p>
     */
    @Query("""
            SELECT new org.enerscope.project.dto.ProjectSummaryDTO(
                    p.id, p.name, p.description, o.id, o.name,
                    (SELECT COUNT(pm) FROM ProjectMember pm WHERE pm.project = p AND pm.active = true),
                    p.lastModified,
                    CASE
                        WHEN EXISTS (SELECT 1 FROM ProjectMember pa JOIN pa.roles ra
                                     WHERE pa.project = p AND pa.user.id = :userId AND pa.active = true
                                       AND ra.memberType = org.enerscope.project.model.enums.ProjectMemberType.ADMIN)
                            THEN org.enerscope.project.model.enums.ProjectMemberType.ADMIN
                        WHEN EXISTS (SELECT 1 FROM ProjectMember pe JOIN pe.roles re
                                     WHERE pe.project = p AND pe.user.id = :userId AND pe.active = true
                                       AND re.memberType = org.enerscope.project.model.enums.ProjectMemberType.EDITOR)
                            THEN org.enerscope.project.model.enums.ProjectMemberType.EDITOR
                        WHEN EXISTS (SELECT 1 FROM ProjectMember px JOIN px.roles rx
                                     WHERE px.project = p AND px.user.id = :userId AND px.active = true
                                       AND rx.memberType = org.enerscope.project.model.enums.ProjectMemberType.EXECUTIVE)
                            THEN org.enerscope.project.model.enums.ProjectMemberType.EXECUTIVE
                        ELSE NULL
                    END)
            FROM Project p
            JOIN p.organization o
            WHERE p.active = true
              AND o.active = true
              AND (:organizationId IS NULL OR o.id = :organizationId)
            ORDER BY p.lastModified DESC
            """)
    List<ProjectSummaryDTO> findSummaries(@Param("userId") UUID userId,
                                          @Param("organizationId") UUID organizationId);

    /** As {@link #findSummaries(UUID, UUID)}, restricted to projects the user is a member of. */
    @Query("""
            SELECT new org.enerscope.project.dto.ProjectSummaryDTO(
                    p.id, p.name, p.description, o.id, o.name,
                    (SELECT COUNT(pm) FROM ProjectMember pm WHERE pm.project = p AND pm.active = true),
                    p.lastModified,
                    CASE
                        WHEN EXISTS (SELECT 1 FROM ProjectMember pa JOIN pa.roles ra
                                     WHERE pa.project = p AND pa.user.id = :userId AND pa.active = true
                                       AND ra.memberType = org.enerscope.project.model.enums.ProjectMemberType.ADMIN)
                            THEN org.enerscope.project.model.enums.ProjectMemberType.ADMIN
                        WHEN EXISTS (SELECT 1 FROM ProjectMember pe JOIN pe.roles re
                                     WHERE pe.project = p AND pe.user.id = :userId AND pe.active = true
                                       AND re.memberType = org.enerscope.project.model.enums.ProjectMemberType.EDITOR)
                            THEN org.enerscope.project.model.enums.ProjectMemberType.EDITOR
                        WHEN EXISTS (SELECT 1 FROM ProjectMember px JOIN px.roles rx
                                     WHERE px.project = p AND px.user.id = :userId AND px.active = true
                                       AND rx.memberType = org.enerscope.project.model.enums.ProjectMemberType.EXECUTIVE)
                            THEN org.enerscope.project.model.enums.ProjectMemberType.EXECUTIVE
                        ELSE NULL
                    END)
            FROM Project p
            JOIN p.organization o
            JOIN p.members m
            WHERE p.active = true
              AND o.active = true
              AND m.user.id = :userId
              AND (:organizationId IS NULL OR o.id = :organizationId)
            ORDER BY p.lastModified DESC
            """)
    List<ProjectSummaryDTO> findSummariesForMember(@Param("userId") UUID userId,
                                                   @Param("organizationId") UUID organizationId);

    /**
     * The id of the project a version hangs off, empty when it hangs off none.
     *
     * <p>{@code Project.versions} is a unidirectional {@code @OneToMany}: the
     * foreign key lives on the {@code version} table, but {@code Version} has no
     * field pointing back, so a version cannot reach its project on its own.
     * Returning the id rather than the entity keeps the lazy
     * {@code organization} and {@code members} out of it — callers only need the
     * id to run an authorization check.</p>
     */
    @Query("""
            SELECT p.id FROM Project p JOIN p.versions v
            WHERE v.id = :versionId AND v.active = true AND p.active = true
            """)
    Optional<UUID> findIdByVersionId(@Param("versionId") UUID versionId);

    @Query("""
            SELECT p.id FROM Project p JOIN p.versions v
            WHERE v.id = :versionId
            """)
    Optional<UUID> findOwnerIdByVersionId(@Param("versionId") UUID versionId);

    /** The project's active versions, oldest first, without loading their node snapshots. */
    @Query("""
            SELECT new org.enerscope.project.dto.ProjectVersionRef(v.id, v.name)
            FROM Project p JOIN p.versions v
            WHERE p.id = :projectId AND v.active = true
            ORDER BY v.createdAt, v.id
            """)
    List<ProjectVersionRef> findActiveVersionRefs(@Param("projectId") UUID projectId);

    /**
     * One active version of the project, or empty when the version is inactive or belongs to another project.
     *
     * <p>Replaces {@code project.getVersions().stream().filter(...)}, which loaded every version of the project, each
     * with its parent (eager), to find one.</p>
     */
    @Query("""
            SELECT v FROM Project p JOIN p.versions v
            WHERE p.id = :projectId AND v.id = :versionId AND v.active = true
            """)
    Optional<Version> findActiveVersion(@Param("projectId") UUID projectId, @Param("versionId") UUID versionId);

    /** The project's active versions as the list of versions shows them: no snapshot, the parent by id only. */
    @Query("""
            SELECT new org.enerscope.version.dto.VersionListRow(v.id, v.name, v.lastModified, pv.id, v.createdAt)
            FROM Project p JOIN p.versions v LEFT JOIN v.parentVersion pv
            WHERE p.id = :projectId AND v.active = true
            """)
    List<VersionListRow> findActiveVersionRows(@Param("projectId") UUID projectId);

    boolean existsByIdAndActiveTrue(UUID id);

    Optional<Project> findByIdAndActiveTrue(UUID id);
}
