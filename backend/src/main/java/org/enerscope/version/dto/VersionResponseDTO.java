package org.enerscope.version.dto;

import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.ConnectionChange;
import org.enerscope.node.model.NodeChange;
import org.enerscope.node.model.NodeConnection;
import org.enerscope.simulator.results.FinalResult;
import org.enerscope.version.model.Version;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * What {@code GET /version/{id}} returns: the version's own fields, its snapshots and its change history, with the
 * parent <b>by id</b> ({@code parentVersionId}).
 *
 * <p>It used to be the {@code Version} entity itself, whose {@code parentVersion} was serialized as a full object —
 * with that parent's snapshots, history and own parent, up to the root — so one request read the graph of every
 * ancestor. The rest of the shape is unchanged. Built inside the read transaction, so it works with
 * {@code spring.jpa.open-in-view=false}.</p>
 */
public record VersionResponseDTO(UUID id,
                                 boolean active,
                                 Instant createdAt,
                                 Instant lastModified,
                                 String name,
                                 UUID parentVersionId,
                                 List<BaseNode> nodeSnapshot,
                                 List<NodeConnection> connectionSnapshot,
                                 List<ConnectionChange> connectionChanges,
                                 List<NodeChange> nodeChanges,
                                 List<FinalResult> finalResults) {

    public static VersionResponseDTO from(Version version) {
        return new VersionResponseDTO(
                version.getId(),
                version.isActive(),
                version.getCreatedAt(),
                version.getLastModified(),
                version.getName(),
                version.getParentVersion() == null ? null : version.getParentVersion().getId(),
                orEmpty(version.getNodeSnapshot()),
                orEmpty(version.getConnectionSnapshot()),
                orEmpty(version.getConnectionChanges()),
                orEmpty(version.getNodeChanges()),
                orEmpty(version.getFinalResults()));
    }

    private static <T> List<T> orEmpty(List<T> values) {
        return values == null ? List.of() : values;
    }
}
