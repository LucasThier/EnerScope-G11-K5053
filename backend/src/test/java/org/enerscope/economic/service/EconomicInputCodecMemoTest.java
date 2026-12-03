package org.enerscope.economic.service;

import static org.junit.jupiter.api.Assertions.*;

import java.util.UUID;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * {@code freeze} remembers its answer for the rest of a read-only transaction (a listing checks many scenarios of the same
 * version, and each one froze the whole graph twice) and never shares anything in a write transaction.
 */
class EconomicInputCodecMemoTest {
    private final EconomicInputCodec codec = new EconomicInputCodec(EconomicExample.MAPPER);

    @AfterEach
    void closeTransaction() {
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(0));
            TransactionSynchronizationManager.clearSynchronization();
        }
        TransactionSynchronizationManager.setCurrentTransactionReadOnly(false);
    }

    private static void open(boolean readOnly) {
        TransactionSynchronizationManager.initSynchronization();
        TransactionSynchronizationManager.setCurrentTransactionReadOnly(readOnly);
    }

    @Test
    void outsideATransactionEveryFreezeIsMadeAgain() {
        var version = EconomicExample.version();
        assertNotSame(codec.freeze(version, EconomicExample.configuration(), 1, 0), codec.freeze(version, EconomicExample.configuration(), 1, 0));
    }

    @Test
    void aWriteTransactionNeverSharesAFreeze() {
        open(false);
        var version = EconomicExample.version();
        assertNotSame(codec.freeze(version, EconomicExample.configuration(), 1, 0), codec.freeze(version, EconomicExample.configuration(), 1, 0));
    }

    @Test
    void aReadOnlyTransactionFreezesTheSameVersionAndConfigurationOnce() {
        open(true);
        var version = EconomicExample.version();
        var first = codec.freeze(version, EconomicExample.configuration(), 1, 0);
        assertSame(first, codec.freeze(version, EconomicExample.configuration(), 1, 0), "an equal configuration is the same freeze");
    }

    @Test
    void anotherConfigurationOrSeedIsAnotherFreezeButTheVersionGraphIsBuiltOnce() {
        open(true);
        var version = EconomicExample.version();
        var first = codec.freeze(version, EconomicExample.configuration(), 1, 0);
        var otherWacc = codec.freeze(version, EconomicExample.mutate(tree -> tree.put("wacc", 0.12)), 1, 0);
        var otherSeed = codec.freeze(version, EconomicExample.configuration(), 1, 5);
        assertNotSame(first, otherWacc);
        assertNotSame(first, otherSeed);
        assertEquals(0.12, otherWacc.configuration().wacc().doubleValue(), 1e-12);
        assertSame(first.nodes(), otherWacc.nodes(), "the nodes do not depend on the configuration");
        assertSame(first.connections(), otherSeed.connections());
    }

    @Test
    void twoVersionsNeverShareAGraph() {
        open(true);
        var one = EconomicExample.version();
        var two = EconomicExample.version();
        ReflectionTestUtils.setField(two, "id", UUID.randomUUID());
        assertNotSame(codec.freeze(one, EconomicExample.configuration(), 1, 0).nodes(),
                codec.freeze(two, EconomicExample.configuration(), 1, 0).nodes());
    }

    @Test
    void aFailureIsRememberedToo() {
        open(true);
        // A connection to a node outside the version is refused when the input is rebuilt.
        var mine = EconomicExample.well(EconomicExample.FIRST, 100, "2031-01-01T00:00:00Z");
        var foreign = EconomicExample.well(UUID.randomUUID(), 100, "2031-01-01T00:00:00Z");
        var version = new Version("Broken", null, new java.util.ArrayList<>(java.util.List.of(mine)),
                new java.util.ArrayList<>(java.util.List.of(new org.enerscope.node.model.NodeConnection(UUID.randomUUID(), mine.getId(), foreign.getId()))),
                new java.util.ArrayList<>(), new java.util.ArrayList<>());
        ReflectionTestUtils.setField(version, "id", UUID.randomUUID());
        var configuration = EconomicExample.configuration();
        RuntimeException first = assertThrows(IllegalArgumentException.class, () -> codec.freeze(version, configuration, 1, 0));
        RuntimeException second = assertThrows(IllegalArgumentException.class, () -> codec.freeze(version, configuration, 1, 0));
        assertSame(first, second, "the same rejection, without freezing again");
    }

    @Test
    void anUnsavedVersionIsNeverRemembered() {
        open(true);
        var unsaved = EconomicExample.version();
        ReflectionTestUtils.setField(unsaved, "id", null);
        assertNotSame(codec.freeze(unsaved, EconomicExample.configuration(), 1, 0), codec.freeze(unsaved, EconomicExample.configuration(), 1, 0));
    }

    @Test
    void whenTheTransactionEndsNothingIsKept() {
        open(true);
        var version = EconomicExample.version();
        var inside = codec.freeze(version, EconomicExample.configuration(), 1, 0);
        TransactionSynchronizationManager.getSynchronizations().forEach(s -> s.afterCompletion(0));
        TransactionSynchronizationManager.clearSynchronization();
        open(true);
        assertNotSame(inside, codec.freeze(version, EconomicExample.configuration(), 1, 0));
    }
}
