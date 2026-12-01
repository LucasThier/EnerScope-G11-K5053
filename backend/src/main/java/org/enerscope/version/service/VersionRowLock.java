package org.enerscope.version.service;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import org.enerscope.version.model.Version;

/** Tells whether the current transaction already holds the write lock of a version's row. */
public final class VersionRowLock {

    private VersionRowLock() {
    }

    /**
     * True after a {@code PESSIMISTIC_WRITE} lock, and also once this transaction has written the row: Hibernate then
     * reports its own {@code WRITE} mode, which JPA exposes as {@code PESSIMISTIC_FORCE_INCREMENT}, and the database
     * keeps the row locked until commit. Taking the lock again there would only {@code refresh} the version and reload
     * its whole history, one query per change (it happens after {@link Version#markModified()} is flushed).
     */
    public static boolean isHeld(EntityManager entityManager, Version version) {
        LockModeType mode = entityManager.getLockMode(version);
        return mode == LockModeType.PESSIMISTIC_WRITE || mode == LockModeType.PESSIMISTIC_FORCE_INCREMENT;
    }
}
