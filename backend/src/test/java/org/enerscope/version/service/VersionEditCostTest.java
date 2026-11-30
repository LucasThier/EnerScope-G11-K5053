package org.enerscope.version.service;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.enerscope.economic.model.EconomicConfigurationEntity;
import org.enerscope.economic.repository.EconomicConfigurationRepository;
import org.enerscope.logging.AppLogger;
import org.enerscope.node.dto.NodeBasicsDTO;
import org.enerscope.node.dto.PipelineDTO;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.project.service.ProjectService;
import org.enerscope.scenario.dto.ScenarioNameRequest;
import org.enerscope.scenario.model.ScenarioDraft;
import org.enerscope.scenario.repository.ScenarioDraftRepository;
import org.enerscope.scenario.repository.ScenarioRepository;
import org.enerscope.scenario.service.ScenarioService;
import org.enerscope.session.model.Session;
import org.enerscope.user.model.User;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.version.dto.VersionDTO;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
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
 * What editing and deleting a node of the value chain costs, in SQL statements (Hibernate {@link Statistics}; a JDBC
 * batch counts as one) and time, on the reference graph of the CSV budget test (30 nodes, 29 connections) with three
 * scenarios that have a stored configuration and two with a draft. "Own" nodes are the ones of the imported version;
 * "inherited" ones are those of a branch that has not touched them yet, which are cloned on the first edit.
 *
 * <p>Every repetition builds its fixture, measures one operation (flush included, as in its own request) and rolls
 * back, so each one starts from the same state. Runs on H2 and, through {@code VersionEditCostPostgreSqlIT}, on
 * PostgreSQL. Same context as {@link VersionNodeCsvImportTemplatesTest}, so Spring reuses it. The budgets leave margin
 * over what was measured; the time is only logged.</p>
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:csv-templates;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
class VersionEditCostTest {

    private static final int REPETITIONS = 7;
    /** The first repetitions are left out of the time. */
    private static final int WARM_UP = 2;
    /** 3 measured. A query per node would add 30. */
    static final long DIAGRAM_BUDGET = 8;
    /** 8 measured on H2, 9 on PostgreSQL. */
    static final long EDIT_OWN_BUDGET = 20;
    /** 7 (soft delete) and 10 ({@code DELETE}) measured on H2; 8 and 11 on PostgreSQL. */
    static final long DELETE_BUDGET = 18;

    /** 29 measured on H2; PostgreSQL has its own, see {@code VersionEditCostPostgreSqlIT}. */
    long editInheritedBudget() {
        return 40;
    }

    @Autowired AppLogger logger;
    @Autowired EntityManager em;
    @Autowired ProjectService projects;
    @Autowired VersionService versions;
    @Autowired VersionNodeCsvImportService csvImport;
    @Autowired ScenarioService scenarioService;
    @Autowired ScenarioRepository scenarios;
    @Autowired EconomicConfigurationRepository configurations;
    @Autowired ScenarioDraftRepository drafts;
    @Autowired PlatformTransactionManager transactions;

    private Statistics statistics;

    @BeforeEach
    void setUp() {
        var user = User.fromJwtClaims(UUID.randomUUID(), "edit-cost@example.com", "Edit", "Cost", PlatformRole.ADMIN);
        var authentication = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        authentication.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        statistics = em.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
    }

    @AfterEach
    void clear() {
        statistics.setStatisticsEnabled(false);
        SecurityContextHolder.clearContext();
    }

    /** The version under test, its node ids by name, and the project that owns it. */
    private record Graph(UUID projectId, UUID versionId, Map<String, UUID> nodes) {
        UUID node(String name) {
            return nodes.get(name);
        }
    }

    private record Cost(long statements, long entityLoads, long collectionRewrites, double millis) { }

    private Graph graph(boolean branch) {
        var organization = new Organization("Edit cost " + UUID.randomUUID());
        em.persist(organization);
        var project = new Project("Edit cost " + UUID.randomUUID(), "Test", organization);
        em.persist(project);
        em.flush();
        UUID versionId = projects.saveVersion(project.getId(), new VersionDTO("Base", null)).getId();
        try (var template = getClass().getResourceAsStream("/csv-templates/plantilla-nodos-con-economia.csv")) {
            csvImport.importNodesWithWarnings(versionId,
                    VersionNodeCsvImportQueryBudgetTest.referenceCsv(template.readAllBytes()), false);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        em.flush();
        if (branch) {
            versionId = projects.saveVersion(project.getId(), new VersionDTO("Rama", versionId)).getId();
            em.flush();
        }
        em.clear();
        var nodes = versions.getDiagram(versionId).getNodes().stream()
                .collect(Collectors.toMap(n -> n.getName(), n -> n.getId()));
        addScenarios(project.getId(), versionId, nodes);
        em.flush();
        em.clear();
        return new Graph(project.getId(), versionId, nodes);
    }

    /**
     * Two scenarios besides the base one. Each of the three has a configuration that points at one node; only the first
     * one points at «Gasoducto 2», the node the measurements edit and delete. The two added ones also have a draft.
     */
    private void addScenarios(UUID projectId, UUID versionId, Map<String, UUID> nodes) {
        scenarioService.create(projectId, versionId, new ScenarioNameRequest("Alto"));
        scenarioService.create(projectId, versionId, new ScenarioNameRequest("Bajo"));
        em.flush();
        var version = em.find(org.enerscope.version.model.Version.class, versionId);
        var all = scenarios.findAll().stream().filter(s -> s.getVersion().getId().equals(versionId))
                .sorted(java.util.Comparator.comparing(org.enerscope.scenario.model.Scenario::getName)).toList();
        assertEquals(3, all.size());
        var referenced = List.of("Gasoducto 2", "Gasoducto 7", "Gasoducto 9");
        for (int i = 0; i < all.size(); i++) {
            var scenario = all.get(i);
            String json = "{\"nodes\":[{\"nodeId\":\"" + nodes.get(referenced.get(i)) + "\"}]}";
            var stored = configurations.findByScenarioId(scenario.getId()).orElse(null);
            if (stored == null) {
                stored = new EconomicConfigurationEntity(version, json);
                stored.assignScenario(scenario);
                em.persist(stored);
            } else {
                stored.replace(json);
            }
            if (i > 0) {
                var draft = new ScenarioDraft(version, json);
                draft.assignScenario(scenario);
                drafts.save(draft);
            }
        }
    }

    private Cost measure(String label, boolean branch, Function<Graph, ?> operation) {
        var tx = new TransactionTemplate(transactions);
        var costs = new ArrayList<Cost>();
        for (int i = 0; i < REPETITIONS; i++) {
            costs.add(tx.execute(status -> {
                status.setRollbackOnly();
                Graph graph = graph(branch);
                statistics.clear();
                statistics.setStatisticsEnabled(true);
                long started = System.nanoTime();
                operation.apply(graph);
                em.flush();
                double millis = (System.nanoTime() - started) / 1_000_000.0;
                statistics.setStatisticsEnabled(false);
                return new Cost(statistics.getPrepareStatementCount(), statistics.getEntityLoadCount(),
                        statistics.getCollectionRecreateCount() + statistics.getCollectionRemoveCount()
                                + statistics.getCollectionUpdateCount(), millis);
            }));
        }
        var times = costs.stream().skip(WARM_UP).mapToDouble(Cost::millis).sorted().toArray();
        double median = times[times.length / 2];
        var last = costs.get(costs.size() - 1);
        logger.info("EDIT COST {}: {} statements, {} entity loads, {} collection writes, median {} ms (sorted: {})",
                label, last.statements(), last.entityLoads(),
                last.collectionRewrites(), "%.1f".formatted(median), Arrays.toString(times));
        return last;
    }

    static PipelineDTO pipelineEdit(String name) {
        var edit = new PipelineDTO();
        edit.setName(name);
        edit.setState(NodeStateEnum.RUNNING);
        edit.setMaxFlowCapacity(123f);
        edit.setLength(12f);
        edit.setLossPerKm(0f);
        edit.setLifespanInMonths(240);
        edit.setUpkeepCosts(1f);
        edit.setMaintenanceIntervalInDays(30);
        edit.setOperatingCosts(1f);
        edit.setWastePercentage(0f);
        return edit;
    }

    private Cost measureEdit(String label, boolean branch) {
        return measure(label, branch, graph -> versions.editNodeInVersion(
                graph.versionId(), graph.node("Gasoducto 2"), pipelineEdit("Gasoducto 2")));
    }

    @Test
    void readingTheDiagramStaysWithinTheStatementBudget() {
        var cost = measure("(a) getDiagram", false, graph -> {
            var diagram = versions.getDiagram(graph.versionId());
            assertEquals(30, diagram.getNodes().size());
            assertEquals(29, diagram.getConnections().size());
            return diagram;
        });
        assertWithin(DIAGRAM_BUDGET, cost, "getDiagram");
    }

    @Test
    void editingAnOwnNodeStaysWithinTheStatementBudget() {
        var cost = measureEdit("(b) edit own node", false);
        assertWithin(EDIT_OWN_BUDGET, cost, "editing an own node");
    }

    @Test
    void editingAnInheritedNodeStaysWithinTheStatementBudget() {
        var cost = measureEdit("(c) edit inherited node", true);
        assertWithin(editInheritedBudget(), cost, "editing an inherited node");
    }

    @Test
    void deletingANodeWithThreeConnectionsStaysWithinTheStatementBudget() {
        var soft = measure("(d) soft delete (what the editor does)", false, graph -> versions.updateNodeBasics(
                graph.versionId(), graph.node("Gasoducto 2"), new NodeBasicsDTO(null, NodeStateEnum.REMOVED)));
        assertWithin(DELETE_BUDGET, soft, "soft-deleting a node with 3 connections");
        var hard = measure("(d) DELETE node endpoint", false, graph -> {
            versions.deleteNodeFromVersion(graph.versionId(), graph.node("Gasoducto 2"));
            return null;
        });
        assertWithin(DELETE_BUDGET, hard, "DELETE of a node with 3 connections");
    }

    private static void assertWithin(long budget, Cost cost, String what) {
        assertTrue(cost.statements() <= budget,
                "%s ran %d statements; the budget is %d".formatted(what, cost.statements(), budget));
    }
}
