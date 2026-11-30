package org.enerscope.version.service;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.enerscope.economic.model.EconomicConfigurationEntity;
import org.enerscope.economic.repository.EconomicConfigurationRepository;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.NodeChange;
import org.enerscope.node.model.enums.ChangeTypeEnum;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.project.service.ProjectService;
import org.enerscope.scenario.dto.ScenarioNameRequest;
import org.enerscope.scenario.model.EconomicDraftEntity;
import org.enerscope.scenario.model.ScenarioDraft;
import org.enerscope.scenario.repository.EconomicDraftRepository;
import org.enerscope.scenario.repository.ScenarioDraftRepository;
import org.enerscope.scenario.repository.ScenarioRepository;
import org.enerscope.scenario.service.ScenarioService;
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
import org.springframework.transaction.annotation.Transactional;

/**
 * Editing and deleting nodes of a version: which change records are left, what the {@code DELETE} of a node does with
 * its connections, and which stored scenario documents an edit rewrites. On the reference graph of the CSV budget test.
 * Runs on H2 and, through {@code VersionNodeEditAndDeletePostgreSqlIT}, on PostgreSQL. Same context as
 * {@link VersionNodeCsvImportTemplatesTest}, so Spring reuses it.
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:csv-templates;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@Transactional
class VersionNodeEditAndDeleteTest {

    private static final String NODE = "Gasoducto 2";

    @Autowired EntityManager em;
    @Autowired ProjectService projects;
    @Autowired VersionService versions;
    @Autowired VersionNodeCsvImportService csvImport;
    @Autowired ScenarioService scenarioService;
    @Autowired ScenarioRepository scenarios;
    @Autowired EconomicConfigurationRepository configurations;
    @Autowired ScenarioDraftRepository scenarioDrafts;
    @Autowired EconomicDraftRepository economicDrafts;

    private UUID projectId;
    private UUID root;

    @BeforeEach
    void setUp() throws IOException {
        var user = User.fromJwtClaims(UUID.randomUUID(), "edit-delete@example.com", "Edit", "Delete", PlatformRole.ADMIN);
        var authentication = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        authentication.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        var organization = new Organization("Edit and delete " + UUID.randomUUID());
        em.persist(organization);
        var project = new Project("Edit and delete " + UUID.randomUUID(), "Test", organization);
        em.persist(project);
        em.flush();
        projectId = project.getId();
        root = projects.saveVersion(projectId, new VersionDTO("Base", null)).getId();
        try (var template = getClass().getResourceAsStream("/csv-templates/plantilla-nodos-con-economia.csv")) {
            csvImport.importNodesWithWarnings(root,
                    VersionNodeCsvImportQueryBudgetTest.referenceCsv(template.readAllBytes()), false);
        }
        detach();
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    private void detach() {
        em.flush();
        em.clear();
    }

    private UUID branch() {
        UUID id = projects.saveVersion(projectId, new VersionDTO("Rama", root)).getId();
        detach();
        return id;
    }

    private Map<String, UUID> nodes(UUID version) {
        var ids = versions.getDiagram(version).getNodes().stream()
                .collect(Collectors.toMap(n -> n.getName(), n -> n.getId()));
        detach();
        return ids;
    }

    private BaseNode edit(UUID version, UUID node) {
        var edited = versions.editNodeInVersion(version, node, VersionEditCostTest.pipelineEdit(NODE));
        detach();
        return edited;
    }

    private void delete(UUID version, UUID node) {
        versions.deleteNodeFromVersion(version, node);
        detach();
    }

    private List<NodeChange> changesOf(UUID version, UUID identity) {
        return em.find(Version.class, version).getNodeChanges().stream()
                .filter(c -> identity.equals((c.getResultNode() != null ? c.getResultNode() : c.getChangedNode())
                        .getIdentityId()))
                .toList();
    }

    private UUID identityOf(UUID node) {
        return em.find(BaseNode.class, node).getIdentityId();
    }

    @Test
    void deletingAnEditedNodeLeavesOnlyADeleteOfTheInheritedRow() {
        UUID branch = branch();
        UUID inherited = nodes(branch).get(NODE);
        UUID identity = identityOf(inherited);
        UUID clone = edit(branch, inherited).getId();
        assertNotEquals(inherited, clone);

        delete(branch, clone);

        var changes = changesOf(branch, identity);
        assertEquals(List.of(ChangeTypeEnum.DELETE), changes.stream().map(NodeChange::getChangeType).toList());
        assertEquals(inherited, changes.get(0).getChangedNode().getId());
        assertFalse(nodes(branch).containsKey(NODE));
        // The edited row stays: the version's connections still point at it.
        assertNotNull(em.find(BaseNode.class, clone));
    }

    @Test
    void mergingAfterEditingAndDeletingANodeRemovesItFromTheParent() {
        UUID branch = branch();
        UUID clone = edit(branch, nodes(branch).get(NODE)).getId();
        delete(branch, clone);
        // The branch copies the rows but not their history, so the parent still holds its own rows of every identity.
        versions.mergeSubVersionIntoParent(branch);
        detach();

        assertFalse(nodes(root).containsKey(NODE));
    }

    @Test
    void deletingANodeWithConnectionsIsAcceptedAndLeavesTheConnections() {
        var ids = nodes(root);
        UUID node = ids.get(NODE);
        assertEquals(3, versions.getDiagram(root).getConnections().stream()
                .filter(c -> node.equals(c.getFromNodeId()) || node.equals(c.getToNodeId())).count());
        detach();

        delete(root, node);

        var diagram = versions.getDiagram(root);
        assertEquals(29, diagram.getNodes().size());
        assertEquals(29, diagram.getConnections().size());
    }

    @Test
    void editingAnInheritedNodeRewritesOnlyTheScenarioDocumentsThatPointAtIt() {
        UUID branch = branch();
        var ids = nodes(branch);
        UUID inherited = ids.get(NODE);
        scenarioService.create(projectId, branch, new ScenarioNameRequest("Alto"));
        detach();
        var version = em.find(Version.class, branch);
        var all = scenarios.findAll().stream().filter(s -> s.getVersion().getId().equals(branch))
                .sorted(java.util.Comparator.comparing(org.enerscope.scenario.model.Scenario::getName)).toList();
        // Spaces the application's own mapper would not write: a rewrite, even an equivalent one, would show.
        String pointing = "{ \"nodes\" : [ { \"nodeId\" : \"" + inherited + "\" } ] }";
        String elsewhere = "{ \"nodes\" : [ { \"nodeId\" : \"" + ids.get("Gasoducto 9") + "\" } ] }";
        for (int i = 0; i < 2; i++) {
            String json = i == 0 ? pointing : elsewhere;
            var configuration = new EconomicConfigurationEntity(version, json);
            configuration.assignScenario(all.get(i));
            em.persist(configuration);
            var draft = new ScenarioDraft(version, json);
            draft.assignScenario(all.get(i));
            scenarioDrafts.save(draft);
            var legacy = new EconomicDraftEntity(version, json);
            legacy.assignScenario(all.get(i));
            economicDrafts.save(legacy);
        }
        detach();

        UUID clone = edit(branch, inherited).getId();

        String rewritten = "{\"nodes\":[{\"nodeId\":\"" + clone + "\"}]}";
        var expected = List.of(rewritten, elsewhere).stream().sorted().toList();
        assertEquals(expected, configurations.findAllByVersionId(branch).stream()
                .map(EconomicConfigurationEntity::getConfigurationJson).sorted().toList());
        assertEquals(expected, scenarioDrafts.findAllByVersionId(branch).stream()
                .map(ScenarioDraft::getDraftJson).sorted().toList());
        assertEquals(expected, economicDrafts.findAllByVersionId(branch).stream()
                .map(EconomicDraftEntity::getDraftJson).sorted().toList());
    }
}
