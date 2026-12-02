package org.enerscope.seed;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.enerscope.node.model.enums.NodeTypeEnum;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The data file behind {@link DemoNetworkSeeder}: checked without a Spring context or a database. */
class DemoNetworkDefinitionTest {

    private static JsonNode definition;

    @BeforeAll
    static void load() throws IOException {
        try (var in = new ClassPathResource(DemoNetworkSeeder.RESOURCE).getInputStream()) {
            definition = new ObjectMapper().readTree(in);
        }
    }

    @Test
    void everyNodeTypeAppearsAndNamesAreUnique() {
        Set<String> names = new HashSet<>();
        Set<String> types = new HashSet<>();
        for (JsonNode node : definition.path("nodes")) {
            assertTrue(names.add(node.path("name").asText()), "duplicate node name " + node.path("name").asText());
            types.add(node.path("type").path("nodeType").asText());
        }
        Set<String> expected = new HashSet<>();
        for (NodeTypeEnum type : NodeTypeEnum.values()) expected.add(type.name());
        assertEquals(expected, types);
        assertEquals(13, names.size());
    }

    @Test
    void everyNodeHasDiagramAndRealWorldCoordinates() {
        for (JsonNode node : definition.path("nodes")) {
            String name = node.path("name").asText();
            JsonNode graph = node.path("graphData");
            assertTrue(graph.path("graphPosition").path("x").isNumber(), name + " has no diagram x");
            assertTrue(graph.path("graphPosition").path("y").isNumber(), name + " has no diagram y");
            double lon = graph.path("geographicalPosition").path("longitude").asDouble(Double.NaN);
            double lat = graph.path("geographicalPosition").path("latitude").asDouble(Double.NaN);
            assertTrue(lon >= -180 && lon <= 180, name + " longitude out of range");
            assertTrue(lat >= -90 && lat <= 90, name + " latitude out of range");
        }
    }

    @Test
    void everyConnectionJoinsTwoKnownNodes() {
        Set<String> names = new HashSet<>();
        definition.path("nodes").forEach(n -> names.add(n.path("name").asText()));
        assertEquals(12, definition.path("connections").size());
        for (JsonNode pair : definition.path("connections")) {
            assertTrue(names.contains(pair.path(0).asText()), "unknown source " + pair.path(0).asText());
            assertTrue(names.contains(pair.path(1).asText()), "unknown target " + pair.path(1).asText());
        }
    }
}
