package org.enerscope.version.service;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.enerscope.node.model.enums.NodeTypeEnum;
import org.enerscope.version.service.ConnectionRules.Edge;
import org.junit.jupiter.api.Test;

class ConnectionRulesTest {

    /** The fixture is shared with the frontend's {@code connectionRulesParity.test.mjs}. */
    @Test
    void theAllowedPairsAreExactlyThoseOfTheSharedFixture() throws IOException {
        Map<String, List<String>> fixture;
        try (var stream = getClass().getResourceAsStream("/connection-rules.json")) {
            assertNotNull(stream);
            fixture = new ObjectMapper().readValue(stream, new TypeReference<LinkedHashMap<String, List<String>>>() {
            });
        }

        Map<String, List<String>> rules = Arrays.stream(NodeTypeEnum.values()).collect(Collectors.toMap(
                Enum::name, from -> ConnectionRules.allowedTargets(from).stream().map(Enum::name).sorted().toList()));

        assertEquals(fixture, rules);
    }

    @Test
    void aPairIsAllowedOnlyInItsDirection() {
        assertTrue(ConnectionRules.isAllowed(NodeTypeEnum.TREATMENT_PLANT, NodeTypeEnum.PIPELINE));
        assertFalse(ConnectionRules.isAllowed(NodeTypeEnum.PIPELINE, NodeTypeEnum.TREATMENT_PLANT));
    }

    @Test
    void aChainAndADiamondHaveNoCycle() {
        assertEquals(-1, ConnectionRules.<String>firstEdgeClosingCycle(List.of()));
        assertEquals(-1, ConnectionRules.firstEdgeClosingCycle(List.of(
                new Edge<>("a", "b"), new Edge<>("a", "c"), new Edge<>("b", "d"), new Edge<>("c", "d"))));
    }

    @Test
    void theFirstEdgeThatClosesACycleIsReported() {
        assertEquals(2, ConnectionRules.firstEdgeClosingCycle(List.of(
                new Edge<>("a", "b"), new Edge<>("b", "c"), new Edge<>("c", "a"), new Edge<>("b", "a"))));
        assertEquals(0, ConnectionRules.firstEdgeClosingCycle(List.of(new Edge<>("a", "a"))));
    }

    @Test
    void aVeryLongChainIsWalkedWithoutRecursion() {
        var edges = java.util.stream.IntStream.range(0, 5_000).mapToObj(i -> new Edge<>(i + 1, i + 2))
                .collect(Collectors.toList());
        edges.add(new Edge<>(5_001, 1));

        assertEquals(5_000, ConnectionRules.firstEdgeClosingCycle(edges));
    }
}
