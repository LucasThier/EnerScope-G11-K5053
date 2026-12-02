package org.enerscope.version.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.enerscope.jwt.JwtService;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.node.model.enums.NodeTypeEnum;
import org.enerscope.project.model.enums.ProjectMemberType;
import org.enerscope.version.controller.AccessHttpFixture;
import org.enerscope.version.model.Version;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * {@code GET /projects/{id}/versions} against a real schema (H2): the projection queries of
 * {@link VersionQueryService} filter what the old in-memory walk over {@code project.getVersions()} filtered, and the
 * number of SQL statements does not grow with the number of versions or nodes.
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:version-query-db;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class VersionQueryServiceDatabaseTest {

    @Autowired MockMvc mvc;
    @Autowired EntityManager em;
    @Autowired JwtService jwt;
    @Autowired TransactionTemplate transaction;
    @Autowired ObjectMapper mapper;

    record Setup(UUID projectId, UUID baseId, UUID childId, UUID removedNodeId, String bearer) {}

    /** A base version (2 wells), a child of it (one well, one removed node), an inactive version and another project. */
    private Setup setup() {
        return transaction.execute(status -> {
            AccessHttpFixture fixture = new AccessHttpFixture(em, jwt);
            BaseNode kept = fixture.newNode(NodeTypeEnum.WELL);
            BaseNode removed = fixture.newNode(NodeTypeEnum.WELL);
            removed.setState(NodeStateEnum.REMOVED);
            Version child = new Version("Child", fixture.version(), new ArrayList<>(List.of(kept, removed)),
                    new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
            em.persist(child);
            fixture.project().addVersion(child);
            Version hidden = new Version("Hidden", null, new ArrayList<>(List.of(fixture.newNode(NodeTypeEnum.WELL))),
                    new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
            hidden.deactivate();
            em.persist(hidden);
            fixture.project().addVersion(hidden);
            fixture.foreignProject();
            em.flush();
            return new Setup(fixture.project().getId(), fixture.version().getId(), child.getId(), removed.getId(),
                    fixture.bearer(fixture.projectMember(ProjectMemberType.EDITOR)));
        });
    }

    private JsonNode list(Setup setup) throws Exception {
        String body = mvc.perform(get("/projects/" + setup.projectId() + "/versions").header("Authorization", setup.bearer()))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("data");
    }

    @Test
    void listsOnlyTheProjectsActiveVersionsWithTheirCurrentNodesAndParent() throws Exception {
        Setup setup = setup();
        Map<String, JsonNode> byName = new HashMap<>();
        list(setup).forEach(version -> byName.put(version.get("name").asText(), version));

        assertEquals(java.util.Set.of("Access fixture", "Child"), byName.keySet());
        JsonNode child = byName.get("Child");
        assertEquals(setup.childId().toString(), child.get("id").asText());
        assertEquals(setup.baseId().toString(), child.get("parentVersionId").asText());
        assertTrue(child.get("createdAt").isTextual());
        assertEquals(1, child.get("nodes").size());
        assertEquals("WELL", child.get("nodes").get(0).get("type").asText());
        assertTrue(child.get("nodes").findValuesAsText("id").stream().noneMatch(setup.removedNodeId().toString()::equals));
        assertTrue(byName.get("Access fixture").get("parentVersionId").isNull());
        assertEquals(2, byName.get("Access fixture").get("nodes").size());
    }

    @Test
    void theNumberOfStatementsDoesNotGrowWithTheVersions() throws Exception {
        Setup setup = setup();
        Statistics statistics = em.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        long before = statementsOf(statistics, setup);

        transaction.executeWithoutResult(status -> {
            AccessHttpFixture more = new AccessHttpFixture(em, jwt);
            var project = em.find(org.enerscope.project.model.Project.class, setup.projectId());
            for (int i = 0; i < 5; i++) {
                Version extra = new Version("Extra " + i, em.find(Version.class, setup.childId()),
                        new ArrayList<>(List.of(more.newNode(NodeTypeEnum.WELL), more.newNode(NodeTypeEnum.PIPELINE))),
                        new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
                em.persist(extra);
                project.addVersion(extra);
            }
            em.flush();
        });
        long after = statementsOf(statistics, setup);

        assertEquals(7, list(setup).size());
        assertEquals(before, after, "statements for 2 versions: " + before + ", for 7 versions: " + after);
    }

    private long statementsOf(Statistics statistics, Setup setup) throws Exception {
        statistics.clear();
        statistics.setStatisticsEnabled(true);
        try {
            list(setup);
            return statistics.getPrepareStatementCount();
        } finally {
            statistics.setStatisticsEnabled(false);
        }
    }
}
