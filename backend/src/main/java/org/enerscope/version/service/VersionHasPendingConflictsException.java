package org.enerscope.version.service;

/**
 * A merge of a version that still has pending conflicts: merging it would silently overwrite what the parent got from
 * an earlier merge. Nothing is merged. Answered as HTTP 409 with {@link #CODE} in the response's {@code data}.
 */
public class VersionHasPendingConflictsException extends RuntimeException {

    /** Stable error code the clients match on; never translate or rename it. */
    public static final String CODE = "VERSION_HAS_PENDING_CONFLICTS";

    public VersionHasPendingConflictsException() {
        super("La versión tiene conflictos pendientes y no se puede mergear.");
    }
}
