package org.enerscope.version.service;

import org.enerscope.node.model.enums.NodeTypeEnum;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.enerscope.node.model.enums.NodeTypeEnum.*;

/**
 * Rules about the diagram's edges that the API only <em>warns</em> about: which pairs of node types the editor lets a
 * person connect, and whether the edges form a cycle. Neither one rejects a write.
 *
 * <p>The pair table is the backend copy of {@code ALLOWED_CONNECTIONS} in
 * {@code frontend/src/components/editor/nodeCatalog.ts}. Both are checked against the same fixture,
 * {@code src/test/resources/connection-rules.json} ({@code ConnectionRulesTest} and
 * {@code connectionRulesParity.test.mjs}), so changing one side alone fails a test.</p>
 */
public final class ConnectionRules {

    private static final Set<NodeTypeEnum> PIPELINE_TARGETS = EnumSet.of(
            PIPELINE, COMPRESSING_PLANT, GROUND_LIQUEFACTION_PLANT, FLNG_UNIT, INTERNAL_CONSUMPTION,
            INDUSTRIAL_CONSUMPTION);

    private ConnectionRules() {
    }

    /** The node types a node of type {@code from} may connect to; empty for a type that starts no connection. */
    public static Set<NodeTypeEnum> allowedTargets(NodeTypeEnum from) {
        return switch (from) {
            case WELL -> EnumSet.of(GATHERING_NETWORK);
            case GATHERING_NETWORK -> EnumSet.of(TREATMENT_PLANT);
            case TREATMENT_PLANT -> EnumSet.of(PIPELINE, COMPRESSING_PLANT, INTERNAL_CONSUMPTION,
                    INDUSTRIAL_CONSUMPTION);
            case PIPELINE -> {
                Set<NodeTypeEnum> targets = EnumSet.copyOf(PIPELINE_TARGETS);
                targets.add(PIPELINE_CONECTION);
                yield targets;
            }
            case PIPELINE_CONECTION -> EnumSet.copyOf(PIPELINE_TARGETS);
            case COMPRESSING_PLANT -> EnumSet.of(PIPELINE, GROUND_LIQUEFACTION_PLANT, FLNG_UNIT, INTERNAL_CONSUMPTION,
                    INDUSTRIAL_CONSUMPTION);
            case GROUND_LIQUEFACTION_PLANT -> EnumSet.of(SEAPORT_TERMINAL, INTERNAL_CONSUMPTION, INDUSTRIAL_CONSUMPTION);
            case FLNG_UNIT -> EnumSet.of(LNG_CAMER, INTERNAL_CONSUMPTION, INDUSTRIAL_CONSUMPTION);
            case SEAPORT_TERMINAL -> EnumSet.of(LNG_CAMER);
            case LNG_CAMER, INTERNAL_CONSUMPTION, INDUSTRIAL_CONSUMPTION -> EnumSet.noneOf(NodeTypeEnum.class);
        };
    }

    public static boolean isAllowed(NodeTypeEnum from, NodeTypeEnum to) {
        return allowedTargets(from).contains(to);
    }

    /** A directed edge between two nodes, by any key that identifies them. */
    public record Edge<K>(K from, K to) {
    }

    /** The position of the first edge that closes a cycle with the ones before it, or -1 when there is no cycle. */
    public static <K> int firstEdgeClosingCycle(List<Edge<K>> edges) {
        Map<K, Set<K>> successors = new HashMap<>();
        for (int index = 0; index < edges.size(); index++) {
            Edge<K> edge = edges.get(index);
            if (reaches(successors, edge.to(), edge.from())) {
                return index;
            }
            successors.computeIfAbsent(edge.from(), key -> new HashSet<>()).add(edge.to());
        }
        return -1;
    }

    private static <K> boolean reaches(Map<K, Set<K>> successors, K start, K target) {
        Deque<K> pending = new ArrayDeque<>(List.of(start));
        Set<K> seen = new HashSet<>();
        while (!pending.isEmpty()) {
            K node = pending.pop();
            if (node.equals(target)) {
                return true;
            }
            if (seen.add(node)) {
                successors.getOrDefault(node, Set.of()).forEach(pending::push);
            }
        }
        return false;
    }
}
