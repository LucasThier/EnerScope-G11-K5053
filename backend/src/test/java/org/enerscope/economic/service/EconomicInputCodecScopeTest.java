package org.enerscope.economic.service;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import java.util.stream.Collectors;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.NodeConnection;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/**
 * AJ-03: the simulation only sees the nodes of the version being simulated. What is frozen (and later simulated) is
 * the version's own node snapshot without REMOVED nodes, one row per node, and the connections between those nodes.
 */
class EconomicInputCodecScopeTest {
    private final EconomicInputCodec codec = new EconomicInputCodec(EconomicExample.MAPPER);

    private static BaseNode node(NodeStateEnum state) {
        var well = EconomicExample.well(UUID.randomUUID(), 50, "2031-01-01T00:00:00Z");
        well.setState(state);
        return well;
    }

    private static Version version(String name, BaseNode... nodes) {
        var version = new Version(name, null, new ArrayList<>(List.of(nodes)), new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
        ReflectionTestUtils.setField(version, "id", UUID.randomUUID());
        return version;
    }

    private static NodeConnection edge(BaseNode from, BaseNode to) {
        return new NodeConnection(UUID.randomUUID(), from.getId(), to.getId());
    }

    private Set<UUID> frozenIds(Version version) {
        var thawed = codec.thaw(codec.freeze(version, EconomicExample.configuration(), 1, 7));
        return thawed.getNodeSnapshot().stream().map(BaseNode::getId).collect(Collectors.toSet());
    }

    @Test
    void freezesExactlyTheVersionNodesOnceEachWithoutRemovedOnes() {
        var inherited = node(NodeStateEnum.RUNNING);
        var own = node(NodeStateEnum.RUNNING);
        var removed = node(NodeStateEnum.REMOVED);
        var version = version("Child", inherited, own, removed);
        version.getConnectionSnapshot().add(edge(inherited, removed));
        var input = codec.freeze(version, EconomicExample.configuration(), 1, 7);
        var thawed = codec.thaw(input);
        assertEquals(Set.of(inherited.getId(), own.getId()),
                thawed.getNodeSnapshot().stream().map(BaseNode::getId).collect(Collectors.toSet()));
        assertEquals(2, thawed.getNodeSnapshot().size());
        assertTrue(thawed.getConnectionSnapshot().isEmpty(), "an edge to a REMOVED node leaves with it");
        assertEquals(2, input.nodes().size());
    }

    @Test
    void nodesOfOtherVersionsNeverEnterTheFrozenInput() {
        var mine = node(NodeStateEnum.RUNNING);
        var lateInParent = node(NodeStateEnum.RUNNING);
        var foreign = node(NodeStateEnum.RUNNING);
        var child = version("Child", mine);
        var parent = version("Parent", node(NodeStateEnum.RUNNING), lateInParent);
        var other = version("Other project", foreign);
        assertEquals(Set.of(mine.getId()), frozenIds(child));
        // Freezing the others afterwards does not change what the first one froze.
        assertTrue(frozenIds(parent).contains(lateInParent.getId()));
        assertEquals(Set.of(foreign.getId()), frozenIds(other));
        assertEquals(Set.of(mine.getId()), frozenIds(child));
        assertFalse(frozenIds(child).contains(lateInParent.getId()));
        assertFalse(frozenIds(child).contains(foreign.getId()));
    }

    @Test
    void connectionToANodeOutsideTheVersionIsRefusedNotSilentlyIncluded() {
        var mine = node(NodeStateEnum.RUNNING);
        var foreign = node(NodeStateEnum.RUNNING);
        var version = version("Child", mine);
        version.getConnectionSnapshot().add(edge(mine, foreign));
        var error = assertThrows(IllegalArgumentException.class,
                () -> codec.freeze(version, EconomicExample.configuration(), 1, 7));
        assertEquals("Invalid or duplicate connection", error.getMessage());
    }

    @Test
    void proposedAndPendingNodesAreSimulatedLikeRunningOnes() {
        var running = node(NodeStateEnum.RUNNING);
        var proposed = node(NodeStateEnum.PROPOSED);
        var pending = node(NodeStateEnum.PENDING);
        assertEquals(Set.of(running.getId(), proposed.getId(), pending.getId()),
                frozenIds(version("States", running, proposed, pending)));
    }

    @Test
    void nodesWithoutEconomicConfigurationAreStillFrozenAndSimulated() {
        // The example configuration only refers to the two example wells; the third node has no rules at all.
        var unconfigured = node(NodeStateEnum.RUNNING);
        var first = EconomicExample.well(EconomicExample.FIRST, 100, "2031-01-01T00:00:00Z");
        var second = EconomicExample.well(EconomicExample.SECOND, 500, "2032-01-01T00:00:00Z");
        assertEquals(Set.of(first.getId(), second.getId(), unconfigured.getId()),
                frozenIds(version("Partial", first, second, unconfigured)));
    }

    @Test
    void duplicatedNodeInTheSnapshotIsRejected() {
        var repeated = node(NodeStateEnum.RUNNING);
        var version = version("Dup", repeated, repeated);
        assertThrows(IllegalArgumentException.class, () -> codec.freeze(version, EconomicExample.configuration(), 1, 7));
    }

    @Test
    void thawingAnInputFrozenWithAnotherCalculationVersionExplainsToRunAgain() {
        var input = codec.freeze(version("Old", node(NodeStateEnum.RUNNING)), EconomicExample.configuration(), 1, 7);
        var old = new org.enerscope.economic.dto.FrozenEconomicInput(input.configuration(), input.name(), input.nodes(),
                input.connections(), new org.enerscope.economic.model.results.SimulationMetadata(1, "7",
                        input.simulation().algorithm(), input.simulation().calculationVersion() - 1));
        var failure = assertThrows(IllegalArgumentException.class, () -> codec.thaw(old));
        assertEquals("El cálculo de la simulación cambió desde que se encoló este trabajo. Volvé a simular el escenario.",
                failure.getMessage());
    }
}
