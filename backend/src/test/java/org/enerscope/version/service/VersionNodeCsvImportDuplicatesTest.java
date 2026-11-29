package org.enerscope.version.service;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.enerscope.common.CsvUtil;
import org.enerscope.node.dto.NodeBasicsDTO;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.project.service.ProjectService;
import org.enerscope.session.model.Session;
import org.enerscope.user.model.User;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.version.dto.VersionDTO;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The CSV importer refuses NODE rows that repeat, by name (ignoring case and extra spaces) and type, a node the version
 * shows, unless {@code allowDuplicates} is true; a refused import writes nothing.
 *
 * <p>Deliberately NOT {@code @Transactional}: every import commits or rolls back on its own, as in production, and the
 * state is read back from the database afterwards. Runs on H2 and, through
 * {@code VersionNodeCsvImportDuplicatesPostgreSqlIT}, on PostgreSQL; every row hanging from the test's own project is
 * deleted after each test.</p>
 */
// The same configuration as VersionConnectionIdentityTest on purpose: Spring reuses that cached context instead of
// starting one more, which would push another context sharing the default H2 database out of the cache (its
// create-drop shutdown drops the tables other cached contexts still use). Each class deletes only its own project.
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:connection-identity;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
class VersionNodeCsvImportDuplicatesTest {

    @Autowired EntityManager em;
    @Autowired ProjectService projects;
    @Autowired VersionService versions;
    @Autowired VersionNodeCsvImportService csvImport;
    @Autowired PlatformTransactionManager transactions;

    private TransactionTemplate tx;
    private UUID projectId;

    @BeforeEach
    void setUp() {
        tx = new TransactionTemplate(transactions);
        var user = User.fromJwtClaims(UUID.randomUUID(), "csv-duplicates@example.com", "Csv", "Duplicates",
                PlatformRole.ADMIN);
        var authentication = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        authentication.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        projectId = tx.execute(status -> {
            var organization = new Organization("Csv duplicates " + UUID.randomUUID());
            em.persist(organization);
            var project = new Project("Csv duplicates " + UUID.randomUUID(), "Test", organization);
            em.persist(project);
            return project.getId();
        });
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
        deleteCreatedData();
    }

    /**
     * Nothing rolls back here and the PostgreSQL run shares its database with other ITs, so every row hanging from this
     * test's own project is deleted, children first, with native SQL. This class creates pipelines and, through the
     * template, a treatment plant; their investment costs have no components, but those are deleted too.
     */
    private void deleteCreatedData() {
        tx.executeWithoutResult(status -> {
            String versionIds = "(select id from version where versions_id = :project)";
            List<?> connections = ids("select connection_id from versionxconnection where version_id in " + versionIds
                    + " union select changed_connection_id from connection_change where connection_changes_id in " + versionIds
                    + " union select result_connection_id from connection_change where connection_changes_id in " + versionIds);
            List<?> nodes = ids("select node_id from versionxnode where version_id in " + versionIds
                    + " union select changed_node_id from node_change where node_changes_id in " + versionIds
                    + " union select result_node_id from node_change where node_changes_id in " + versionIds);
            List<?> organizations = ids("select organization_id from project where id = :project");

            for (String sql : List.of(
                    "delete from connection_change where connection_changes_id in " + versionIds,
                    "delete from node_change where node_changes_id in " + versionIds,
                    "delete from versionxconnection where version_id in " + versionIds,
                    "delete from versionxnode where version_id in " + versionIds,
                    "delete from scenario where version_id in " + versionIds,
                    "update version set parent_version_id = null where versions_id = :project",
                    "delete from version where versions_id = :project",
                    "delete from project where id = :project")) {
                em.createNativeQuery(sql).setParameter("project", projectId).executeUpdate();
            }

            delete("delete from node_connection where id in (:ids)", connections);
            if (!nodes.isEmpty()) {
                // Read before the nodes go: each node points at its own type, investment cost and graph data rows.
                var owned = new LinkedHashMap<String, List<?>>();
                owned.put("node_type_data", ownedBy("type_id", nodes));
                owned.put("investment_cost", ownedBy("investment_cost_id", nodes));
                owned.put("node_graph_data", ownedBy("graph_data_id", nodes));
                delete("delete from pipeline where id in (:ids)", nodes);
                delete("delete from treatment_plant where id in (:ids)", nodes);
                delete("delete from base_node where id in (:ids)", nodes);
                delete("delete from investment_cost_component where components_id in (:ids)", owned.get("investment_cost"));
                owned.forEach((table, rows) -> delete("delete from " + table + " where id in (:ids)", rows));
            }
            delete("delete from organization where id in (:ids)", organizations);
        });
    }

    private List<?> ids(String sql) {
        return em.createNativeQuery(sql, UUID.class).setParameter("project", projectId).getResultList()
                .stream().filter(java.util.Objects::nonNull).toList();
    }

    private List<?> ownedBy(String column, List<?> nodes) {
        return em.createNativeQuery("select " + column + " from base_node where id in (:ids)", UUID.class)
                .setParameter("ids", nodes).getResultList().stream().filter(java.util.Objects::nonNull).toList();
    }

    private void delete(String sql, List<?> ids) {
        if (!ids.isEmpty()) em.createNativeQuery(sql).setParameter("ids", ids).executeUpdate();
    }

    // ---- CSV helpers: pipelines with a name and, optionally, an identity

    private static Map<String, String> pipeline(String id, String name, UUID identity) {
        var row = new LinkedHashMap<String, String>();
        row.put("recordType", "NODE");
        row.put("id", id);
        row.put("identity", identity == null ? "" : identity.toString());
        row.put("nodeKind", "PIPELINE");
        row.put("name", name);
        row.put("state", "RUNNING");
        row.put("lifespanInMonths", "240");
        row.put("upkeepCosts", "1000");
        row.put("maintenanceIntervalInDays", "30");
        row.put("operatingCosts", "5000");
        row.put("wastePercentage", "0.02");
        row.put("type", "{\"vertical\":\"TRANSPORTATION\",\"role\":\"INTERMEDIATE\",\"nodeType\":\"PIPELINE\"}");
        row.put("investmentCost", "{\"components\":[]}");
        row.put("maxFlowCapacity", "800000");
        row.put("length", "120");
        row.put("lossPerKm", "0.001");
        return row;
    }

    private static Map<String, String> pipeline(String name) {
        return pipeline(name.strip().replace(' ', '-'), name, null);
    }

    @SafeVarargs
    private static byte[] csv(Map<String, String>... records) {
        List<String> header = new ArrayList<>(List.of("recordType", "id", "identity"));
        for (var record : records) record.keySet().stream().filter(k -> !header.contains(k)).forEach(header::add);
        List<List<String>> rows = new ArrayList<>();
        rows.add(header);
        for (var record : records) rows.add(header.stream().map(h -> record.getOrDefault(h, "")).toList());
        return CsvUtil.write(rows).getBytes(StandardCharsets.UTF_8);
    }

    private byte[] template(String name) throws IOException {
        try (var stream = getClass().getResourceAsStream("/csv-templates/" + name)) {
            assertNotNull(stream, name + " is missing from src/test/resources/csv-templates");
            return stream.readAllBytes();
        }
    }

    private UUID newVersion() {
        return projects.saveVersion(projectId, new VersionDTO("v-" + UUID.randomUUID(), null)).getId();
    }

    /** A version that already holds pipelines «Gasoducto Norte» and «Gasoducto Sur». */
    private UUID versionWithTwoPipelines() {
        UUID version = newVersion();
        csvImport.importNodes(version, csv(pipeline("Gasoducto Norte"), pipeline("Gasoducto Sur")));
        return version;
    }

    /** Everything a refused import could have touched, as comparable text, plus the table-wide row counts. */
    private String state(UUID versionId) {
        return tx.execute(status -> {
            Version v = em.find(Version.class, versionId);
            var nodes = v.getNodeSnapshot().stream().map(n -> n.getName() + ":" + n.getId()).sorted().toList();
            var connections = v.getConnectionSnapshot().stream().map(c -> c.getId().toString()).sorted().toList();
            var nodeChanges = v.getNodeChanges().stream().map(c -> c.getId().toString()).sorted().toList();
            return "nodes=" + nodes + "\nconnections=" + connections + "\nnodeChanges=" + nodeChanges
                    + "\nnodeRows=" + count("BaseNode") + " connectionRows=" + count("NodeConnection")
                    + " nodeChangeRows=" + count("NodeChange");
        });
    }

    private long count(String entity) {
        return em.createQuery("select count(e) from " + entity + " e", Long.class).getSingleResult();
    }

    private List<String> names(UUID versionId) {
        return tx.execute(status -> em.find(Version.class, versionId).getNodeSnapshot().stream()
                .map(BaseNode::getName).sorted().toList());
    }

    private UUID nodeId(UUID versionId, String name) {
        return tx.execute(status -> em.find(Version.class, versionId).getNodeSnapshot().stream()
                .filter(n -> n.getName().equals(name)).findFirst().orElseThrow().getId());
    }

    private UUID identityOf(UUID versionId, String name) {
        return tx.execute(status -> em.find(Version.class, versionId).getNodeSnapshot().stream()
                .filter(n -> n.getName().equals(name)).findFirst().orElseThrow().getIdentityId());
    }

    // ---- cases

    @Test
    void rowsRepeatingVisibleNodesRefuseTheWholeImportWithTheirCountAndNamesAndWriteNothing() {
        UUID version = versionWithTwoPipelines();
        String before = state(version);

        var error = assertThrows(DuplicateNodesInVersionException.class, () -> csvImport.importNodes(version,
                csv(pipeline("Gasoducto Este"), pipeline("Gasoducto Norte"), pipeline("Gasoducto Sur"))));

        assertEquals(2, error.getDuplicateCount());
        assertEquals(List.of("Gasoducto Norte", "Gasoducto Sur"), error.getDuplicateNames());
        assertEquals("2 nodos del archivo ya existen en la versión con el mismo nombre y tipo: «Gasoducto Norte», "
                + "«Gasoducto Sur». No se importó nada. Para importarlos igual y dejar copias, repetí el pedido con "
                + "allowDuplicates=true.", error.getMessage());
        assertEquals(before, state(version), "not even «Gasoducto Este», the row that did not repeat, was saved");
    }

    @Test
    void namesAreComparedIgnoringCaseAndExtraSpaces() {
        UUID version = versionWithTwoPipelines();
        String before = state(version);

        var error = assertThrows(DuplicateNodesInVersionException.class, () -> csvImport.importNodes(version,
                csv(pipeline("a", "  GASODUCTO   norte ", null), pipeline("b", "gasoducto\tsur", null))));

        assertEquals(2, error.getDuplicateCount());
        assertEquals(List.of("GASODUCTO norte", "gasoducto sur"), error.getDuplicateNames(),
                "listed as the file writes them, spaces collapsed");
        assertEquals(before, state(version));
    }

    @Test
    void withoutRepeatsTheImportGoesOnAsBefore() {
        UUID version = versionWithTwoPipelines();

        int imported = csvImport.importNodes(version, csv(pipeline("Gasoducto Este"), pipeline("Gasoducto Norte 2")));

        assertEquals(2, imported);
        assertEquals(List.of("Gasoducto Este", "Gasoducto Norte", "Gasoducto Norte 2", "Gasoducto Sur"), names(version));
    }

    @Test
    void allowDuplicatesTrueImportsTheCopiesAsBefore() {
        UUID version = versionWithTwoPipelines();

        int imported = csvImport.importNodes(version, csv(pipeline("Gasoducto Norte")), true);

        assertEquals(1, imported);
        assertEquals(List.of("Gasoducto Norte", "Gasoducto Norte", "Gasoducto Sur"), names(version));
    }

    @Test
    void removedNodesDoNotCountAsRepeats() {
        UUID version = versionWithTwoPipelines();
        versions.updateNodeBasics(version, nodeId(version, "Gasoducto Norte"), new NodeBasicsDTO(null, NodeStateEnum.REMOVED));

        int imported = csvImport.importNodes(version, csv(pipeline("Gasoducto Norte")));

        assertEquals(1, imported);
        assertEquals(List.of("Gasoducto Norte", "Gasoducto Norte", "Gasoducto Sur"), names(version));
    }

    @Test
    void anIdentityAlreadyInTheVersionIsStillRefusedByTheIdentityCheckNotCountedAsARepeat() {
        UUID version = versionWithTwoPipelines();
        UUID identity = identityOf(version, "Gasoducto Norte");
        String before = state(version);

        // Same name, type and identity: the identity check answers first (400), with or without allowDuplicates.
        for (boolean allowDuplicates : List.of(false, true)) {
            var error = assertThrows(IllegalArgumentException.class, () -> csvImport.importNodes(version,
                    csv(pipeline("n", "Gasoducto Norte", identity)), allowDuplicates));
            assertEquals("Invalid CSV record 2 (NODE): identity " + identity + " already exists in this version",
                    error.getMessage());
        }
        // A new identity on a repeated name and type is a new node: a repeat like any other.
        var repeat = assertThrows(DuplicateNodesInVersionException.class, () -> csvImport.importNodes(version,
                csv(pipeline("n", "Gasoducto Norte", UUID.randomUUID()))));
        assertEquals(1, repeat.getDuplicateCount());
        assertEquals(before, state(version));
    }

    @Test
    void theTemplateImportsIntoAnEmptyVersionWithoutTheParameterAndAnImmediateRetryIsRefused() throws IOException {
        UUID version = newVersion();
        byte[] file = template("plantilla-nodos-y-conexiones.csv");

        assertEquals(2, csvImport.importNodes(version, file));
        String afterFirst = state(version);

        // A retry after an import that did complete (canceled in the browser, lost answer) is caught here.
        var error = assertThrows(DuplicateNodesInVersionException.class, () -> csvImport.importNodes(version, file));
        assertEquals(2, error.getDuplicateCount());
        assertEquals(List.of("Planta de tratamiento 1", "Gasoducto 1"), error.getDuplicateNames());
        assertEquals(afterFirst, state(version), "the refused retry added neither nodes nor the connection");

        assertEquals(2, csvImport.importNodes(version, file, true));
        assertEquals(List.of("Gasoducto 1", "Gasoducto 1", "Planta de tratamiento 1", "Planta de tratamiento 1"),
                names(version));
    }
}
