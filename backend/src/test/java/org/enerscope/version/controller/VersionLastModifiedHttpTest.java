package org.enerscope.version.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.enerscope.jwt.JwtService;
import org.enerscope.user.model.enums.PlatformRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Which operations move a version's {@code lastModified}, and the merge refused while the version has pending conflicts.
 * Every request commits its own transaction, as in production, so a refresh or a lock that overwrote the new value
 * would show. Instead of waiting for the clock, each case first writes a fixed old date on every version it watches and
 * then reads the column back: unchanged means exactly that date. Runs on H2 and, through
 * {@code VersionLastModifiedPostgreSqlIT}, on PostgreSQL.
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:version-last-modified;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class VersionLastModifiedHttpTest {

    private static final Instant OLD = Instant.parse("2000-01-01T00:00:00Z");

    @Autowired MockMvc mvc;
    @Autowired EntityManager em;
    @Autowired JwtService jwt;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;

    private final ObjectMapper json = new ObjectMapper();
    private String bearer;
    private UUID project;
    private UUID root;

    private record Response(int status, JsonNode body) {
        JsonNode data() {
            return body.get("data");
        }
    }

    private interface Operation {
        void run() throws Exception;
    }

    /** A root with three nodes (N1, N2, N3) and the connections N1 → N2 → N3. */
    @BeforeEach
    void setUp() throws Exception {
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var fixture = new AccessHttpFixture(em, jwt);
            bearer = fixture.bearer(fixture.user(PlatformRole.ADMIN));
            project = fixture.project().getId();
            root = fixture.version().getId();
        });
        UUID first = addNode(root, "N1");
        UUID second = addNode(root, "N2");
        UUID third = addNode(root, "N3");
        addConnection(root, first, second);
        addConnection(root, second, third);
    }

    // ---- nodes

    @Test
    void addingANodeUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        assertUpdates(version, () -> addNode(version, "Added"));
    }

    @Test
    void editingAnInheritedNodeAndThenItsOwnCopyUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID inherited = nodeIn(version, "N1");
        UUID[] own = new UUID[1];
        assertUpdates(version, () -> own[0] = editNode(version, inherited, "N1", 111));
        // In place: only the node row changes, nothing of the version's own collections.
        assertUpdates(version, () -> editNode(version, own[0], "N1", 112));
    }

    @Test
    void renamingANodeUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID node = nodeIn(version, "N1");
        assertUpdates(version, () -> basics(version, node, "{\"name\":\"N1 renamed\"}"));
    }

    @Test
    void softDeletingANodeThroughItsStateUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID node = nodeIn(version, "N1");
        assertUpdates(version, () -> basics(version, node, "{\"state\":\"REMOVED\"}"));
    }

    @Test
    void basicsThatChangeNothingDoNotUpdateTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID node = nodeIn(version, "N1");
        assertKeeps(version, () -> basics(version, node, "{\"name\":\"N1\",\"state\":\"RUNNING\"}"));
    }

    @Test
    void movingANodeDoesNotUpdateTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID node = nodeIn(version, "N1");
        assertKeeps(version, () -> ok(body(patch("/version/" + version + "/node/" + node + "/position"),
                "{\"graphPosition\":{\"x\":50,\"y\":60}}")));
    }

    @Test
    void deletingAnInheritedNodeAndAnAddedOneUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID inherited = nodeIn(version, "N3");
        UUID added = addNode(version, "Added");
        assertUpdates(version, () -> ok(delete("/version/" + version + "/node/" + inherited)));
        assertUpdates(version, () -> ok(delete("/version/" + version + "/node/" + added)));
    }

    // ---- connections

    @Test
    void addingEditingAndDeletingAnOwnConnectionUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        UUID first = nodeIn(version, "N1");
        UUID third = nodeIn(version, "N3");
        UUID[] added = new UUID[1];
        assertUpdates(version, () -> added[0] = addConnection(version, first, third));
        // In place: only the connection row changes.
        assertUpdates(version, () -> ok(body(patch("/version/" + version + "/connection/" + added[0]),
                connection(third, first))));
        assertUpdates(version, () -> ok(delete("/version/" + version + "/connection/" + added[0])));
    }

    @Test
    void editingAndDeletingInheritedConnectionsUpdatesTheVersion() throws Exception {
        UUID version = createVersion("Child", root);
        JsonNode connections = diagram(version).get("connections");
        UUID edited = uuid(connections.get(0).get("id"));
        UUID deleted = uuid(connections.get(1).get("id"));
        UUID first = nodeIn(version, "N1");
        UUID third = nodeIn(version, "N3");
        assertUpdates(version, () -> ok(body(patch("/version/" + version + "/connection/" + edited),
                connection(first, third))));
        assertUpdates(version, () -> ok(delete("/version/" + version + "/connection/" + deleted)));
    }

    // ---- CSV import

    /** The second file also stores economics, which locks the version again after the nodes were added. */
    @ParameterizedTest
    @ValueSource(strings = {"plantilla-nodos-y-conexiones.csv", "plantilla-nodos-con-economia.csv"})
    void importingACsvFileUpdatesTheVersion(String template) throws Exception {
        UUID version = createVersion("Imported", null);
        byte[] csv = template(template);
        assertUpdates(version, () -> ok(multipart("/version/" + version + "/nodes/import")
                .file(new MockMultipartFile("file", "nodes.csv", "text/csv", csv))));
    }

    // ---- merge

    @Test
    void mergingUpdatesTheParentAndNotTheMergedVersion() throws Exception {
        UUID child = createVersion("Child", root);
        editNode(child, nodeIn(child, "N1"), "N1", 200);
        stampOld(root, child);

        merge(child);

        assertUpdated(root);
        assertKept(child);
    }

    @Test
    void mergingAVersionWithoutChangesStillUpdatesTheParent() throws Exception {
        UUID child = createVersion("Child", root);
        stampOld(root, child);

        merge(child);

        assertUpdated(root);
        assertKept(child);
    }

    // ---- conflict resolution

    @ParameterizedTest
    @CsvSource({"NODE, ACCEPT", "NODE, REJECT", "CONNECTION, ACCEPT", "CONNECTION, REJECT"})
    void resolvingAConflictUpdatesOnlyTheSibling(String kind, String decision) throws Exception {
        UUID source = createVersion("Source", root);
        UUID sibling = createVersion("Sibling", root);
        change(source, kind);
        merge(source);
        UUID conflict = pendingConflict(sibling, kind);
        stampOld(root, source, sibling);

        resolve(conflict, decision);

        assertUpdated(sibling);
        assertKept(root);
        assertKept(source);
    }

    @ParameterizedTest
    @ValueSource(strings = {"ACCEPT", "REJECT"})
    void resolvingAConflictWhoseElementNeitherVersionHasDoesNotUpdateTheSibling(String decision) throws Exception {
        UUID source = createVersion("Source", root);
        UUID sibling = createVersion("Sibling", root);
        editNode(source, nodeIn(source, "N1"), "N1", 200);
        merge(source);
        UUID conflict = pendingConflict(sibling, "NODE");
        ok(delete("/version/" + sibling + "/node/" + nodeIn(sibling, "N1")));
        ok(delete("/version/" + root + "/node/" + nodeIn(root, "N1")));
        stampOld(root, sibling);

        resolve(conflict, decision);

        assertKept(sibling);
        assertKept(root);
        assertFalse(pendingConflicts(sibling).contains(conflict), "the conflict is resolved");
    }

    // ---- merge refused while there are pending conflicts

    @ParameterizedTest
    @ValueSource(strings = {"NODE", "CONNECTION"})
    void mergingAVersionWithAPendingConflictIsRefusedAndTheParentKeepsItsData(String kind) throws Exception {
        UUID source = createVersion("Source", root);
        UUID sibling = createVersion("Sibling", root);
        change(source, kind);
        // The sibling's own work, which its merge would copy over the parent.
        editNode(sibling, nodeIn(sibling, "N1"), "N1", 300);
        merge(source);
        pendingConflict(sibling, kind);
        String parentBefore = state(root);
        stampOld(root, sibling);

        Response refused = call(patch("/version/merge/" + sibling));

        assertEquals(409, refused.status());
        assertEquals("VERSION_HAS_PENDING_CONFLICTS", refused.data().get("code").asText());
        assertEquals("La versión tiene conflictos pendientes y no se puede mergear.",
                refused.body().get("message").asText());
        assertEquals(parentBefore, state(root));
        assertKept(root);
        assertKept(sibling);
    }

    @Test
    void mergingWorksOnceEveryConflictIsResolved() throws Exception {
        UUID source = createVersion("Source", root);
        UUID sibling = createVersion("Sibling", root);
        editNode(source, nodeIn(source, "N1"), "N1", 200);
        editNode(sibling, nodeIn(sibling, "N1"), "N1", 300);
        merge(source);
        assertEquals(409, call(patch("/version/merge/" + sibling)).status());
        for (UUID conflict : pendingConflicts(sibling)) {
            resolve(conflict, "REJECT");
        }

        merge(sibling);

        assertEquals(300, consumption(root, nodeIn(root, "N1")));
    }

    // ---- order of the version list

    @Test
    void editingTheContentOfAnOlderVersionPutsItFirstInTheList() throws Exception {
        UUID older = createVersion("Older", root);
        UUID newer = createVersion("Newer", root);
        stamp(root, OLD);
        stamp(older, OLD.plusSeconds(60));
        stamp(newer, OLD.plusSeconds(120));
        assertEquals(newer, listedVersions().getFirst());

        UUID node = nodeIn(older, "N1");
        editNode(older, node, "N1", 555);

        assertEquals(List.of(older, newer, root), listedVersions());
    }

    // ---- helpers

    /** Changes N1's data, or points the first connection somewhere else. */
    private void change(UUID version, String kind) throws Exception {
        if (kind.equals("NODE")) {
            editNode(version, nodeIn(version, "N1"), "N1", 200);
        } else {
            UUID edited = uuid(diagram(version).get("connections").get(0).get("id"));
            ok(body(patch("/version/" + version + "/connection/" + edited),
                    connection(nodeIn(version, "N1"), nodeIn(version, "N3"))));
        }
    }

    private void assertUpdates(UUID version, Operation operation) throws Exception {
        stampOld(version);
        operation.run();
        assertUpdated(version);
    }

    private void assertKeeps(UUID version, Operation operation) throws Exception {
        stampOld(version);
        operation.run();
        assertKept(version);
    }

    private void stampOld(UUID... versions) {
        for (UUID version : versions) {
            stamp(version, OLD);
        }
    }

    private void stamp(UUID version, Instant when) {
        assertEquals(1, jdbc.update("update version set last_modified = ? where id = ?", Timestamp.from(when), version));
    }

    private Instant lastModified(UUID version) {
        return jdbc.queryForObject("select last_modified from version where id = ?", Timestamp.class, version)
                .toInstant();
    }

    private void assertUpdated(UUID version) {
        Instant stored = lastModified(version);
        assertTrue(stored.isAfter(Instant.now().minusSeconds(300)), "lastModified did not change: " + stored);
    }

    private void assertKept(UUID version) {
        assertEquals(OLD, lastModified(version));
    }

    private Response call(MockHttpServletRequestBuilder request) throws Exception {
        var response = mvc.perform(request.header("Authorization", bearer)).andReturn().getResponse();
        String text = response.getContentAsString(StandardCharsets.UTF_8);
        return new Response(response.getStatus(), text.isBlank() ? null : json.readTree(text));
    }

    private Response ok(MockHttpServletRequestBuilder request) throws Exception {
        Response response = call(request);
        assertTrue(response.status() == 200 || response.status() == 201,
                response.status() + " " + response.body());
        return response;
    }

    private static MockHttpServletRequestBuilder body(MockHttpServletRequestBuilder request, String content) {
        return request.contentType(MediaType.APPLICATION_JSON).content(content);
    }

    private static UUID uuid(JsonNode value) {
        return UUID.fromString(value.asText());
    }

    private static String node(String name, int consumption) {
        return """
                {"name":"%s","state":"RUNNING","lifespanInMonths":120,"upkeepCosts":1,"operatingCosts":1,
                 "maintenanceIntervalInDays":30,"wastePercentage":0,"startupDate":"2031-01-01T00:00:00Z",
                 "type":{"vertical":"INTERNAL_CONSUMPTION","role":"SINK","nodeType":"INDUSTRIAL_CONSUMPTION"},
                 "investmentCost":{"components":[]},"graphData":{"graphPosition":{"x":1,"y":1}},"consumption":%d}
                """.formatted(name, consumption);
    }

    private static String connection(UUID from, UUID to) {
        return "{\"fromNodeId\":\"" + from + "\",\"toNodeId\":\"" + to + "\"}";
    }

    private UUID addNode(UUID version, String name) throws Exception {
        return uuid(ok(body(post("/version/" + version + "/node"), node(name, 100))).data().get("id"));
    }

    private UUID editNode(UUID version, UUID node, String name, int consumption) throws Exception {
        return uuid(ok(body(patch("/version/" + version + "/node/" + node), node(name, consumption))).data().get("id"));
    }

    private void basics(UUID version, UUID node, String content) throws Exception {
        ok(body(patch("/version/" + version + "/node/" + node + "/basics"), content));
    }

    private UUID addConnection(UUID version, UUID from, UUID to) throws Exception {
        return uuid(ok(body(post("/version/" + version + "/connection"), connection(from, to))).data().get("id"));
    }

    private UUID createVersion(String name, UUID parent) throws Exception {
        String parentField = parent == null ? "" : ",\"parentVersion\":\"" + parent + "\"";
        return uuid(ok(body(post("/projects/" + project + "/version"),
                "{\"name\":\"" + name + "\"" + parentField + "}")).data().get("id"));
    }

    private void merge(UUID version) throws Exception {
        ok(patch("/version/merge/" + version));
    }

    private void resolve(UUID conflict, String decision) throws Exception {
        ok(patch("/version/conflicts/" + conflict + "/resolve/" + decision));
    }

    private List<UUID> pendingConflicts(UUID version) throws Exception {
        List<UUID> pending = new ArrayList<>();
        for (JsonNode conflict : ok(get("/version/" + version + "/conflicts")).data()) {
            if (!conflict.get("resolved").asBoolean()) {
                pending.add(uuid(conflict.get("id")));
            }
        }
        return pending;
    }

    private UUID pendingConflict(UUID version, String kind) throws Exception {
        for (JsonNode conflict : ok(get("/version/" + version + "/conflicts")).data()) {
            if (!conflict.get("resolved").asBoolean() && conflict.get("entityType").asText().equals(kind)) {
                return uuid(conflict.get("id"));
            }
        }
        throw new AssertionError("No pending " + kind + " conflict in version " + version);
    }

    private JsonNode diagram(UUID version) throws Exception {
        return ok(get("/version/" + version + "/diagram")).data();
    }

    private UUID nodeIn(UUID version, String name) throws Exception {
        for (JsonNode node : diagram(version).get("nodes")) {
            if (node.get("name").asText().equals(name)) {
                return uuid(node.get("id"));
            }
        }
        throw new AssertionError("No node " + name + " in version " + version);
    }

    private int consumption(UUID version, UUID node) throws Exception {
        return ok(get("/version/" + version + "/node/" + node)).data().findValue("consumption").asInt();
    }

    /** What the version shows: node rows with their consumption, and connection rows, in a stable order. */
    private String state(UUID version) throws Exception {
        List<String> rows = new ArrayList<>();
        JsonNode diagram = diagram(version);
        for (JsonNode node : diagram.get("nodes")) {
            if (node.get("name").asText().startsWith("N")) {
                UUID id = uuid(node.get("id"));
                rows.add(id + "=" + consumption(version, id));
            }
        }
        for (JsonNode connection : diagram.get("connections")) {
            rows.add(connection.get("id").asText() + ":" + connection.get("fromNodeId").asText()
                    + ">" + connection.get("toNodeId").asText());
        }
        return String.join("\n", rows.stream().sorted().toList());
    }

    private List<UUID> listedVersions() throws Exception {
        List<UUID> listed = new ArrayList<>();
        for (JsonNode version : ok(get("/projects/" + project + "/versions")).data()) {
            listed.add(uuid(version.get("id")));
        }
        return listed;
    }

    private byte[] template(String name) throws IOException {
        try (var stream = getClass().getResourceAsStream("/csv-templates/" + name)) {
            return stream.readAllBytes();
        }
    }
}
