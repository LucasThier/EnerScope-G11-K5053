package org.enerscope.economic.repository;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.enerscope.economic.model.EconomicEvaluation;
import org.enerscope.economic.model.EconomicJob;
import org.enerscope.economic.model.enums.EconomicJobStatus;
import org.enerscope.jwt.JwtService;
import org.enerscope.scenario.ScenarioFixtures;
import org.enerscope.scenario.model.Scenario;
import org.enerscope.version.controller.AccessHttpFixture;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

/**
 * The batch "newest evaluation / newest job of each scenario" reads a listing makes instead of loading every scenario's
 * whole history: they return the newest row per scenario, for several scenarios at once, and the job one carries no input.
 * It declares the same context as {@code ScenarioStatusQueryBudgetTest} so Spring reuses it.
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:scenario-comparison-http;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Transactional
class LatestPerScenarioQueriesTest {

    @Autowired EntityManager em;
    @Autowired JwtService jwt;
    @Autowired EconomicEvaluationRepository evaluations;
    @Autowired EconomicJobRepository jobs;

    private EconomicEvaluation evaluation(Scenario scenario, Instant at) {
        var evaluation = new EconomicEvaluation(scenario.getVersion(), "{}");
        evaluation.assignScenario(scenario);
        em.persist(evaluation);
        em.flush();
        em.createNativeQuery("update economic_evaluation set created_at = :at where id = :id")
                .setParameter("at", at).setParameter("id", evaluation.getId()).executeUpdate();
        return evaluation;
    }

    private EconomicJob job(Scenario scenario, Instant at, EconomicJobStatus status) {
        var job = new EconomicJob(scenario.getVersion(), "{\"big\":\"graph\"}", 10, "1");
        job.assignScenario(scenario);
        em.persist(job);
        em.flush();
        em.createNativeQuery("update economic_job set created_at = :at, status = :status where id = :id")
                .setParameter("at", at).setParameter("status", status.name()).setParameter("id", job.getId()).executeUpdate();
        return job;
    }

    @Test
    void theNewestEvaluationOfEachScenarioComesBackAndNothingElse() {
        var fixture = new AccessHttpFixture(em, jwt);
        var first = ScenarioFixtures.defaultScenario(em, fixture.version());
        var second = new Scenario(fixture.version(), "Segundo", false);
        var neverSimulated = new Scenario(fixture.version(), "Sin simular", false);
        em.persist(second);
        em.persist(neverSimulated);
        Instant t = Instant.parse("2026-12-01T10:00:00Z");
        evaluation(first, t);
        var firstNewest = evaluation(first, t.plusSeconds(60));
        evaluation(first, t.plusSeconds(30));
        var secondOnly = evaluation(second, t.plusSeconds(5));
        em.clear();

        var latest = evaluations.findLatestByScenarioIdIn(List.of(first.getId(), second.getId(), neverSimulated.getId()));

        assertEquals(Set.of(firstNewest.getId(), secondOnly.getId()),
                latest.stream().map(EconomicEvaluation::getId).collect(Collectors.toSet()));
        assertEquals(2, latest.size(), "one row per scenario that has any, none for the others");
        assertEquals(List.of(), evaluations.findLatestByScenarioIdIn(List.of(UUID.randomUUID())));
    }

    @Test
    void theNewestJobOfEachScenarioComesBackWithoutItsInputAndTheRunningOnesAreFound() {
        var fixture = new AccessHttpFixture(em, jwt);
        var first = ScenarioFixtures.defaultScenario(em, fixture.version());
        var second = new Scenario(fixture.version(), "Segundo", false);
        em.persist(second);
        Instant t = Instant.parse("2026-12-01T10:00:00Z");
        job(first, t, EconomicJobStatus.COMPLETED);
        var firstNewest = job(first, t.plusSeconds(60), EconomicJobStatus.FAILED);
        var secondRunning = job(second, t.plusSeconds(5), EconomicJobStatus.RUNNING);
        em.clear();

        var latest = jobs.findLatestByScenarioIdIn(List.of(first.getId(), second.getId()));

        assertEquals(2, latest.size());
        var byScenario = latest.stream().collect(Collectors.toMap(LatestJob::scenarioId, j -> j));
        assertEquals(firstNewest.getId(), byScenario.get(first.getId()).id());
        assertEquals(EconomicJobStatus.FAILED, byScenario.get(first.getId()).status());
        assertEquals(secondRunning.getId(), byScenario.get(second.getId()).id());
        assertEquals(10, byScenario.get(second.getId()).rounds());
        assertEquals(Set.of(second.getId()), Set.copyOf(jobs.scenarioIdsWithJobIn(List.of(first.getId(), second.getId()),
                List.of(EconomicJobStatus.QUEUED, EconomicJobStatus.RUNNING))));
    }
}
