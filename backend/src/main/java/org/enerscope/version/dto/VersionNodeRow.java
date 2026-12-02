package org.enerscope.version.dto;

import org.enerscope.node.model.enums.NodeTypeEnum;

import java.util.UUID;

/** One current (not removed) node of a version's snapshot, read as plain columns for the list of versions. */
public record VersionNodeRow(UUID versionId, UUID nodeId, String name, NodeTypeEnum nodeType) {
}
