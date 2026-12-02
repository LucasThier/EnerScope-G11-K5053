package org.enerscope.version.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * One active version of a project as the list of versions needs it: no node snapshot and the parent by id only, so
 * listing a project's versions never loads their graphs or their ancestors.
 */
public record VersionListRow(UUID id, String name, Instant lastModified, UUID parentVersionId, Instant createdAt) {
}
