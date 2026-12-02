package org.enerscope.version.repository;

import org.enerscope.version.dto.VersionNodeRow;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.enerscope.version.model.Version;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface VersionRepository extends JpaRepository<Version, UUID> {

    public List<Version> findByParentVersionId(UUID parentVersion);

    /**
     * The current (not removed) nodes of several versions in one query, as plain columns: what the list of versions
     * shows for each one. Reading them through {@code Version.nodeSnapshot} would load every node entity, with its
     * subtype tables, one version at a time.
     */
    @Query("""
            SELECT new org.enerscope.version.dto.VersionNodeRow(v.id, n.id, n.name, t.nodeType)
            FROM Version v JOIN v.nodeSnapshot n LEFT JOIN n.type t
            WHERE v.id IN :versionIds
              AND n.state <> org.enerscope.node.model.enums.NodeStateEnum.REMOVED
            """)
    List<VersionNodeRow> findCurrentNodeRows(@Param("versionIds") Collection<UUID> versionIds);

}
