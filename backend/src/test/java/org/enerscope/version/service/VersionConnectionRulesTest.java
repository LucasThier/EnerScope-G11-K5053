package org.enerscope.version.service;

import static org.enerscope.version.service.InvalidConnectionException.Reason.CONNECTION_DUPLICATE;
import static org.enerscope.version.service.InvalidConnectionException.Reason.CONNECTION_NODE_NOT_IN_VERSION;
import static org.enerscope.version.service.InvalidConnectionException.Reason.CONNECTION_SELF_LOOP;
import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.enerscope.common.CsvUtil;
import org.enerscope.node.dto.ConnectionDTO;
import org.enerscope.node.dto.NodeBasicsDTO;
import org.enerscope.node.dto.PipelineDTO;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.NodeConnection;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.project.service.ProjectService;
import org.enerscope.session.model.Session;
import org.enerscope.user.model.User;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.version.dto.ImportWarningDTO;
import org.enerscope.version.dto.VersionDTO;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The connections a version refuses (self-loop, repeated edge, endpoint that is not one of its nodes) when adding,
 * editing and importing; and the warnings, which never stop an import, about forbidden type pairs and cycles.
 *
 * <p>Deliberately NOT {@code @Transactional}: every call commits or rolls back on its own, as in production, and the
 * state is read back from the database afterwards. Runs on H2 and, through
 * {@code VersionConnectionRulesPostgreSqlIT}, on PostgreSQL.</p>
 */
// Same configuration as VersionConnectionIdentityTest so Spring reuses its cached context (see the note in
// VersionNodeCsvImportDuplicatesTest).
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:connection-identity;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
class VersionConnectionRulesTest {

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
        var user = User.fromJwtClaims(UUID.randomUUID(), "connection-rules@example.com", "Connection", "Rules",
                PlatformRole.ADMIN);
        var authentication = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        authentication.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        projectId = tx.execute(status -> {
            var organization = new Organization("Connection rules " + UUID.randomUUID());
            em.persist(organization);
            var project = new Project("Connection rules " + UUID.randomUUID(), "Test", organization);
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
     * test's own project is deleted, children first, with native SQL. This class creates pipelines and treatment
     * plants; their investment costs have no components, but those are deleted too.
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

    // ---- CSV helpers

    private static Map<String, String> node(String id) {
        var row = new LinkedHashMap<String, String>();
        row.put("recordType", "NODE");
        row.put("id", id);
        row.put("nodeKind", "PIPELINE");
        row.put("name", id);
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

    /** A treatment plant: PIPELINE -> TREATMENT_PLANT is a pair the editor does not allow. */
    private static Map<String, String> plant(String id) {
        var row = node(id);
        List.of("maxFlowCapacity", "length", "lossPerKm").forEach(row::remove);
        row.put("nodeKind", "TREATMENT_PLANT");
        row.put("type", "{\"vertical\":\"EXTRACTION\",\"role\":\"INTERMEDIATE\",\"nodeType\":\"TREATMENT_PLANT\"}");
        row.put("maxTreatmentCapacity", "900000");
        row.put("contaminantWaste", "0.01");
        row.put("intermediateStorage", "1000");
        row.put("treatmentCost", "10");
        return row;
    }

    private static Map<String, String> edge(String from, String to) {
        return Map.of("recordType", "CONNECTION", "fromNodeId", from, "toNodeId", to);
    }

    @SafeVarargs
    private static byte[] csv(Map<String, String>... records) {
        List<String> header = new ArrayList<>(List.of("recordType", "id", "fromNodeId", "toNodeId"));
        for (var record : records) record.keySet().stream().filter(k -> !header.contains(k)).forEach(header::add);
        List<List<String>> rows = new ArrayList<>();
        rows.add(header);
        for (var record : records) rows.add(header.stream().map(h -> record.getOrDefault(h, "")).toList());
        return CsvUtil.write(rows).getBytes(StandardCharsets.UTF_8);
    }

    private UUID newVersion(UUID parent) {
        return projects.saveVersion(projectId, new VersionDTO("v-" + UUID.randomUUID(), parent)).getId();
    }

    /** A version with pipelines A, B and C and the connection A -> B. */
    private UUID versionWithEdge() {
        UUID version = newVersion(null);
        csvImport.importNodes(version, csv(node("A"), node("B"), node("C"), edge("A", "B")));
        return version;
    }

    private Map<String, UUID> nodeIds(UUID versionId) {
        return tx.execute(status -> em.find(Version.class, versionId).getNodeSnapshot().stream()
                .collect(java.util.stream.Collectors.toMap(BaseNode::getName, BaseNode::getId)));
    }

    /** The version's edges as "from>to" by node name; an endpoint that is not one of its nodes shows as "?". */
    private List<String> edges(UUID versionId) {
        return tx.execute(status -> {
            Version v = em.find(Version.class, versionId);
            var names = v.getNodeSnapshot().stream()
                    .collect(java.util.stream.Collectors.toMap(BaseNode::getId, BaseNode::getName));
            return v.getConnectionSnapshot().stream()
                    .map(c -> names.getOrDefault(c.getFromNodeId(), "?") + ">" + names.getOrDefault(c.getToNodeId(), "?"))
                    .sorted().toList();
        });
    }

    private NodeConnection onlyConnection(UUID versionId) {
        return tx.execute(status -> em.find(Version.class, versionId).getConnectionSnapshot().get(0));
    }

    private static ConnectionDTO dto(UUID from, UUID to) {
        var dto = new ConnectionDTO();
        dto.setFromNodeId(from);
        dto.setToNodeId(to);
        return dto;
    }

    /** Everything a refused write could have touched, as comparable text, plus the table-wide row counts. */
    private String state(UUID versionId) {
        return tx.execute(status -> {
            Version v = em.find(Version.class, versionId);
            var nodes = v.getNodeSnapshot().stream().map(n -> n.getName() + ":" + n.getId()).sorted().toList();
            var connections = v.getConnectionSnapshot().stream()
                    .map(c -> c.getId() + ":" + c.getFromNodeId() + ">" + c.getToNodeId()).sorted().toList();
            var changes = v.getConnectionChanges().stream().map(c -> c.getId().toString()).sorted().toList();
            return "nodes=" + nodes + "\nconnections=" + connections + "\nconnectionChanges=" + changes
                    + "\nnodeRows=" + count("BaseNode") + " connectionRows=" + count("NodeConnection")
                    + " connectionChangeRows=" + count("ConnectionChange");
        });
    }

    private long count(String entity) {
        return em.createQuery("select count(e) from " + entity + " e", Long.class).getSingleResult();
    }

    // ---- refused on add and on edit

    private enum Refused {
        SELF_LOOP(CONNECTION_SELF_LOOP),
        REPEATED_EDGE(CONNECTION_DUPLICATE),
        NODE_OF_ANOTHER_VERSION(CONNECTION_NODE_NOT_IN_VERSION),
        PARENT_ID_USED_IN_A_BRANCH(CONNECTION_NODE_NOT_IN_VERSION),
        SOFT_REMOVED_NODE(CONNECTION_NODE_NOT_IN_VERSION),
        DELETED_NODE(CONNECTION_NODE_NOT_IN_VERSION),
        UNKNOWN_NODE(CONNECTION_NODE_NOT_IN_VERSION),
        MISSING_ENDPOINT(CONNECTION_NODE_NOT_IN_VERSION);

        final InvalidConnectionException.Reason reason;

        Refused(InvalidConnectionException.Reason reason) {
            this.reason = reason;
        }
    }

    private record Attempt(UUID version, ConnectionDTO dto) {
    }

    /** A version holding A -> B and the endpoints that make the next connection invalid for {@code refused}. */
    private Attempt attempt(Refused refused) {
        UUID version = versionWithEdge();
        var ids = nodeIds(version);
        return switch (refused) {
            case SELF_LOOP -> new Attempt(version, dto(ids.get("C"), ids.get("C")));
            case REPEATED_EDGE -> new Attempt(version, dto(ids.get("A"), ids.get("B")));
            case NODE_OF_ANOTHER_VERSION -> new Attempt(version, dto(ids.get("C"), nodeIds(versionWithEdge()).get("A")));
            case PARENT_ID_USED_IN_A_BRANCH -> {
                UUID branch = newVersion(version);
                yield new Attempt(branch, dto(nodeIds(branch).get("C"), ids.get("A")));
            }
            case SOFT_REMOVED_NODE -> {
                versions.updateNodeBasics(version, ids.get("C"), new NodeBasicsDTO(null, NodeStateEnum.REMOVED));
                yield new Attempt(version, dto(ids.get("B"), ids.get("C")));
            }
            case DELETED_NODE -> {
                versions.deleteNodeFromVersion(version, ids.get("C"));
                yield new Attempt(version, dto(ids.get("B"), ids.get("C")));
            }
            case UNKNOWN_NODE -> new Attempt(version, dto(ids.get("C"), UUID.randomUUID()));
            case MISSING_ENDPOINT -> new Attempt(version, dto(ids.get("C"), null));
        };
    }

    @ParameterizedTest
    @EnumSource(Refused.class)
    void addingAnInvalidConnectionIsRefusedAndWritesNothing(Refused refused) {
        Attempt attempt = attempt(refused);
        String before = state(attempt.version());

        var error = assertThrows(InvalidConnectionException.class,
                () -> versions.addConnectionToVersion(attempt.version(), attempt.dto()));

        assertEquals(refused.reason, error.getReason());
        assertEquals(refused.reason.message(), error.getMessage());
        assertNull(error.getRecord());
        assertEquals(before, state(attempt.version()));
    }

    @ParameterizedTest
    @EnumSource(Refused.class)
    void editingAConnectionIntoAnInvalidOneIsRefusedAndWritesNothing(Refused refused) {
        Attempt attempt = attempt(refused);
        UUID version = attempt.version();
        // The connection to edit: another one, B -> A, so that REPEATED_EDGE turns it into a copy of A -> B.
        var ids = nodeIds(version);
        var edited = versions.addConnectionToVersion(version, dto(ids.get("B"), ids.get("A")));
        String before = state(version);

        var error = assertThrows(InvalidConnectionException.class,
                () -> versions.editConnectionInVersion(version, edited.getId(), attempt.dto()));

        assertEquals(refused.reason, error.getReason());
        assertEquals(before, state(version));
    }

    /** The clone-on-write path: a refused edit of an inherited connection must not clone or drop it. */
    @Test
    void refusingTheEditOfAnInheritedConnectionLeavesTheBranchUntouched() {
        UUID branch = newVersion(versionWithEdge());
        var ids = nodeIds(branch);
        UUID inherited = onlyConnection(branch).getId();
        String before = state(branch);

        assertThrows(InvalidConnectionException.class,
                () -> versions.editConnectionInVersion(branch, inherited, dto(ids.get("A"), ids.get("A"))));

        assertEquals(before, state(branch));
    }

    @Test
    void aConnectionMayKeepItsOwnEndpointsWhenEdited() {
        UUID version = versionWithEdge();
        var ids = nodeIds(version);

        versions.editConnectionInVersion(version, onlyConnection(version).getId(), dto(ids.get("A"), ids.get("B")));

        assertEquals(List.of("A>B"), edges(version));
    }

    @Test
    void theReverseEdgeIsNotADuplicateAndADeletedEdgeCanBeAddedAgain() {
        UUID version = versionWithEdge();
        var ids = nodeIds(version);

        versions.addConnectionToVersion(version, dto(ids.get("B"), ids.get("A")));
        versions.deleteConnectionFromVersion(version, tx.execute(status -> em.find(Version.class, version)
                .getConnectionSnapshot().stream().filter(c -> c.getFromNodeId().equals(ids.get("A")))
                .findFirst().orElseThrow().getId()));
        versions.addConnectionToVersion(version, dto(ids.get("A"), ids.get("B")));

        assertEquals(List.of("A>B", "B>A"), edges(version));
    }

    // ---- cloned nodes, branches and merges

    @Test
    void aBranchCopiesTheEdgesOntoItsOwnNodesAndChecksDuplicatesAgainstThem() {
        UUID parent = versionWithEdge();
        UUID branch = newVersion(parent);
        var ids = nodeIds(branch);

        assertEquals(List.of("A>B"), edges(branch));
        var error = assertThrows(InvalidConnectionException.class,
                () -> versions.addConnectionToVersion(branch, dto(ids.get("A"), ids.get("B"))));
        assertEquals(CONNECTION_DUPLICATE, error.getReason());
        versions.addConnectionToVersion(branch, dto(ids.get("B"), ids.get("C")));

        assertEquals(List.of("A>B", "B>C"), edges(branch));
        assertEquals(List.of("A>B"), edges(parent));
    }

    @Test
    void afterEditingAnInheritedNodeItsOldIdIsRefusedAndItsEdgesFollowTheNewOne() {
        UUID branch = newVersion(versionWithEdge());
        var before = nodeIds(branch);
        var detail = versions.getNodeDetail(branch, before.get("A"));
        var edit = new PipelineDTO();
        edit.setName("A");
        edit.setState(NodeStateEnum.RUNNING);
        edit.setIdentity(detail.getIdentity());
        edit.setMaxFlowCapacity(1f);
        edit.setLength(1f);
        edit.setLossPerKm(0f);
        edit.setLifespanInMonths(240);
        edit.setUpkeepCosts(1f);
        edit.setMaintenanceIntervalInDays(30);
        edit.setOperatingCosts(1f);
        edit.setWastePercentage(0f);
        // A branch has no NodeChange for its copied rows yet, so this edit takes the clone-on-write path: a new id.
        UUID edited = versions.editNodeInVersion(branch, before.get("A"), edit).getId();
        var after = nodeIds(branch);

        assertNotEquals(before.get("A"), edited);
        assertEquals(List.of("A>B"), edges(branch));
        var stale = assertThrows(InvalidConnectionException.class,
                () -> versions.addConnectionToVersion(branch, dto(before.get("A"), after.get("C"))));
        assertEquals(CONNECTION_NODE_NOT_IN_VERSION, stale.getReason());
        var repeated = assertThrows(InvalidConnectionException.class,
                () -> versions.addConnectionToVersion(branch, dto(edited, after.get("B"))));
        assertEquals(CONNECTION_DUPLICATE, repeated.getReason());
    }

    @Test
    void mergingABranchThatAddedAConnectionStillWorks() {
        UUID parent = versionWithEdge();
        UUID branch = newVersion(parent);
        var ids = nodeIds(branch);
        var added = versions.addConnectionToVersion(branch, dto(ids.get("B"), ids.get("C")));

        versions.mergeSubVersionIntoParent(branch);

        List<UUID> merged = tx.execute(status -> em.find(Version.class, parent).getConnectionSnapshot().stream()
                .map(NodeConnection::getIdentityId).toList());
        assertEquals(2, merged.size());
        assertTrue(merged.contains(added.getIdentityId()));
    }

    // ---- CSV import: rejections name the row

    private InvalidConnectionException refusedImport(byte[] file) {
        UUID version = newVersion(null);
        String before = state(version);
        var error = assertThrows(InvalidConnectionException.class, () -> csvImport.importNodes(version, file));
        assertEquals(before, state(version), "nothing was imported");
        return error;
    }

    @Test
    void aCsvSelfLoopIsRefusedNamingItsRecordAndNothingIsImported() {
        var error = refusedImport(csv(node("A"), node("B"), edge("A", "B"), edge("B", "B")));

        assertEquals(CONNECTION_SELF_LOOP, error.getReason());
        assertEquals(5, error.getRecord());
        assertEquals("Invalid CSV record 5 (CONNECTION): Un nodo no puede conectarse consigo mismo.", error.getMessage());
    }

    @Test
    void aRepeatedCsvEdgeIsRefusedNamingTheSecondRecordAndNothingIsImported() {
        var error = refusedImport(csv(node("A"), node("B"), edge("A", "B"), edge("A", "B")));

        assertEquals(CONNECTION_DUPLICATE, error.getReason());
        assertEquals("Invalid CSV record 5 (CONNECTION): Esa conexión ya existe.", error.getMessage());
    }

    /** The one way a file can name a node the version does not offer: a NODE row that is born soft-removed. */
    @Test
    void aCsvEdgeToARemovedNodeIsRefusedNamingItsRecordAndNothingIsImported() {
        var removed = node("B");
        removed.put("state", "REMOVED");

        var error = refusedImport(csv(node("A"), removed, edge("A", "B")));

        assertEquals(CONNECTION_NODE_NOT_IN_VERSION, error.getReason());
        assertEquals("Invalid CSV record 4 (CONNECTION): Los dos nodos de la conexión deben pertenecer a esta versión.",
                error.getMessage());
    }

    // ---- CSV import: warnings, the import is saved

    private VersionNodeCsvImportService.ImportResult importWithWarnings(UUID version, byte[] file) {
        return csvImport.importNodesWithWarnings(version, file, false);
    }

    @Test
    void aForbiddenTypePairIsImportedWithAWarningNamingBothNodesAndTheRecord() {
        UUID version = newVersion(null);

        var result = importWithWarnings(version, csv(node("Gasoducto"), plant("Planta"), edge("Gasoducto", "Planta")));

        assertEquals(2, result.importedCount());
        assertEquals(List.of(new ImportWarningDTO("FORBIDDEN_CONNECTION_PAIR",
                "La conexión Gasoducto → Planta no está permitida en el editor", 4)), result.warnings());
        assertEquals(List.of("Gasoducto>Planta"), edges(version));
    }

    @Test
    void aCycleIsImportedWithOneWarningAtTheRecordThatClosesIt() {
        UUID version = newVersion(null);

        var result = importWithWarnings(version, csv(node("A"), node("B"), node("C"),
                edge("A", "B"), edge("B", "C"), edge("C", "A"), edge("B", "A")));

        assertEquals(List.of(new ImportWarningDTO("GRAPH_CYCLE",
                "Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo", 7)),
                result.warnings());
        assertEquals(List.of("A>B", "B>A", "B>C", "C>A"), edges(version));
    }

    @Test
    void forbiddenPairsComeInFileOrderBeforeTheCycleWarning() {
        var result = importWithWarnings(newVersion(null), csv(node("G"), plant("P"), edge("P", "G"), edge("G", "P")));

        assertEquals(List.of("FORBIDDEN_CONNECTION_PAIR:5", "GRAPH_CYCLE:5"),
                result.warnings().stream().map(w -> w.code() + ":" + w.record()).toList());
    }

    @Test
    void allowedPairsWithoutACycleCarryNoWarning() {
        var result = importWithWarnings(newVersion(null),
                csv(plant("P"), node("G"), node("H"), edge("P", "G"), edge("G", "H")));

        assertEquals(List.of(), result.warnings());
    }

    // ---- ';' as separator

    @Test
    void aSemicolonSeparatedFileIsRefusedWithAClearMessageAndWritesNothing() {
        UUID version = newVersion(null);
        String before = state(version);
        String header = "\uFEFFnodeKind;name;state;type";
        // The quoted JSON cell would otherwise fail first with a quoting error.
        byte[] file = (header + "\r\nPIPELINE;A;RUNNING;\"{\"\"vertical\"\":1}\"\r\n").getBytes(StandardCharsets.UTF_8);

        var error = assertThrows(IllegalArgumentException.class, () -> csvImport.importNodes(version, file));

        assertEquals("El archivo parece usar ';' como separador. Guardalo con comas (,) y volvé a intentar.",
                error.getMessage());
        assertEquals(before, state(version));
    }

    @Test
    void semicolonsInsideACommaSeparatedFileAreOrdinaryText() {
        var named = node("A");
        named.put("name", "Tramo norte; ramal 2");

        assertEquals(1, csvImport.importNodes(newVersion(null), csv(named)));
    }
}
