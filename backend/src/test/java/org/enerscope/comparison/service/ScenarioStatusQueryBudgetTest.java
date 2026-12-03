package org.enerscope.comparison.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.EntityManager;
import org.enerscope.economic.model.EconomicConfigurationEntity;
import org.enerscope.economic.model.EconomicEvaluation;
import org.enerscope.economic.repository.EconomicEvaluationRepository;
import org.enerscope.economic.service.EconomicExample;
import org.enerscope.jwt.JwtService;
import org.enerscope.logging.AppLogger;
import org.enerscope.project.model.enums.ProjectMemberType;
import org.enerscope.scenario.ScenarioFixtures;
import org.enerscope.scenario.model.Scenario;
import org.enerscope.user.model.User;
import org.enerscope.version.controller.AccessHttpFixture;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

/**
 * How many SQL statements {@code GET /projects/{p}/comparisons/scenarios} runs, now that the Simulaciones index reads it:
 * one version with simulated scenarios, measured with Hibernate {@link Statistics} at two sizes to tell the fixed part
 * from what each scenario adds. The whole HTTP request is counted (authentication included). Runs on H2 and, through
 * {@code ScenarioStatusQueryBudgetPostgreSqlIT}, on PostgreSQL. Measured on H2: 19 statements with 2 scenarios and 19 with 8
 * (none per scenario: the configurations, drafts, running jobs, newest evaluations and newest jobs are read in batches; before
 * 2026-12-03 it was 30 and 72, 7 per scenario, and each scenario's whole history was loaded). It declares the same context as {@code ScenarioComparisonHttpTest}, so Spring reuses it:
 * with a context of its own the suite evicted another one, whose shutdown dropped tables other contexts still used.
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:scenario-comparison-http;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Transactional
class ScenarioStatusQueryBudgetTest {

    static final int FEW = 2;
    static final int MANY = 8;
    /** Statements each additional simulated scenario may add. Losing a batch or adding a query per scenario fails it. */
    static final long PER_SCENARIO_BUDGET = 1;
    /** The whole request with {@value #MANY} scenarios in one version. */
    static final long TOTAL_BUDGET = 25;

    @Autowired MockMvc mvc;
    @Autowired EntityManager em;
    @Autowired JwtService jwt;
    @Autowired ObjectMapper mapper;
    @Autowired EconomicEvaluationRepository evaluations;
    @Autowired AppLogger logger;

    AccessHttpFixture fixture;
    User admin;
    Scenario base;

    @Test
    void theListStaysWithinItsStatementBudgetPerScenario() throws Exception {
        fixture = new AccessHttpFixture(em, jwt);
        base = ScenarioFixtures.defaultScenario(em, fixture.version());
        var stored = new EconomicConfigurationEntity(fixture.version(),
                fixture.remapNodeIds(mapper.writeValueAsString(EconomicExample.configuration())));
        stored.assignScenario(base);
        em.persist(stored);
        em.flush();
        admin = fixture.projectMember(ProjectMemberType.ADMIN);
        String project = "/projects/" + fixture.project().getId();
        mvc.perform(post(project + "/versions/" + fixture.version().getId() + "/economics/evaluations")
                .header("Authorization", fixture.bearer(admin))).andReturn();
        em.flush();

        addSimulatedScenarios(FEW - 1, 1);
        long few = measure(project, FEW);
        addSimulatedScenarios(MANY - FEW, FEW);
        long many = measure(project, MANY);

        long perScenario = (many - few + (MANY - FEW) - 1) / (MANY - FEW);
        logger.info("Aggregated scenario list: {} statements with {} scenarios, {} with {} ({} per added scenario)",
                few, FEW, many, MANY, perScenario);
        assertTrue(perScenario <= PER_SCENARIO_BUDGET,
                "each added scenario ran %d statements; the budget is %d".formatted(perScenario, PER_SCENARIO_BUDGET));
        assertTrue(many <= TOTAL_BUDGET, "the list ran %d statements for %d scenarios; the budget is %d"
                .formatted(many, MANY, TOTAL_BUDGET));
    }

    /** Copies of the base scenario, each with the same configuration and its own saved, up-to-date simulation. */
    private void addSimulatedScenarios(int count, int from) throws Exception {
        var original = evaluations.findByScenarioIdOrderByCreatedAtDesc(base.getId()).getFirst();
        String project = "/projects/" + fixture.project().getId();
        for (int i = from; i < from + count; i++) {
            var body = mvc.perform(post(project + "/scenarios/" + base.getId() + "/duplicate")
                    .header("Authorization", fixture.bearer(admin))
                    .contentType("application/json").content("{\"name\":\"Copia " + i + "\"}")).andReturn();
            var copy = em.find(Scenario.class, java.util.UUID.fromString(
                    mapper.readTree(body.getResponse().getContentAsString()).path("data").path("id").asText()));
            var evaluation = new EconomicEvaluation(copy.getVersion(), original.getSnapshotJson());
            evaluation.assignScenario(copy);
            em.persist(evaluation);
        }
        em.flush();
    }

    private long measure(String project, int expected) throws Exception {
        String bearer = fixture.bearer(admin);
        em.flush();
        em.clear();
        Statistics statistics = em.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        statistics.clear();
        statistics.setStatisticsEnabled(true);
        long started = System.nanoTime();
        var response = mvc.perform(get(project + "/comparisons/scenarios").header("Authorization", bearer)).andReturn();
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        statistics.setStatisticsEnabled(false);
        var data = mapper.readTree(response.getResponse().getContentAsString()).path("data");
        assertEquals(expected, data.size());
        data.forEach(scenario -> assertEquals("UP_TO_DATE", scenario.path("status").asText()));
        logger.info("{} scenarios: {} statements ({} queries, {} entity loads, {} collection loads) in {} ms", expected,
                statistics.getPrepareStatementCount(), statistics.getQueryExecutionCount(), statistics.getEntityLoadCount(),
                statistics.getCollectionLoadCount(), elapsedMs);
        long statements = statistics.getPrepareStatementCount();
        // The detached fixture entities are read again by the next round.
        base = em.find(Scenario.class, base.getId());
        admin = em.find(User.class, admin.getId());
        return statements;
    }
}
