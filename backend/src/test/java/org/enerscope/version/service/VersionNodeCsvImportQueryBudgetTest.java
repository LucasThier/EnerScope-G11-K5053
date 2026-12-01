package org.enerscope.version.service;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.enerscope.economic.repository.EconomicConfigurationRepository;
import org.enerscope.logging.AppLogger;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.project.service.ProjectService;
import org.enerscope.scenario.repository.ScenarioRepository;
import org.enerscope.session.model.Session;
import org.enerscope.user.model.User;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.version.dto.VersionDTO;
import org.enerscope.version.model.Version;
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
import org.springframework.transaction.annotation.Transactional;

/**
 * How many SQL statements the CSV importer runs for the reference file of the «Resultado incierto» report: 30 NODE
 * rows, 29 CONNECTION rows and one SCENARIO row with economics, into an empty version. Built from the economics
 * template the frontend offers (15 treatment plants, 15 pipelines). Counted with Hibernate {@link Statistics}, writes
 * included (the import is flushed inside the measured window); the test transaction rolls everything back.
 *
 * <p>The budget is {@link #STATEMENT_BUDGET}: measured at 29 with JDBC batching (371 without it: one
 * round trip per inserted row), so losing the batching or adding a query per row fails it. Runs on H2 and, through
 * {@code VersionNodeCsvImportQueryBudgetPostgreSqlIT}, on PostgreSQL. Same context as
 * {@link VersionNodeCsvImportTemplatesTest}, so Spring reuses it.</p>
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:csv-templates;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@Transactional
class VersionNodeCsvImportQueryBudgetTest {

    static final int NODE_PAIRS = 15;
    /** Statements the import may run for the reference file. 29 measured with batching; 371 without. */
    static final long STATEMENT_BUDGET = 50;

    @Autowired AppLogger logger;
    @Autowired EntityManager em;
    @Autowired ProjectService projects;
    @Autowired VersionNodeCsvImportService csvImport;
    @Autowired EconomicConfigurationRepository configurations;
    @Autowired ScenarioRepository scenarios;

    Project project;
    Statistics statistics;

    @BeforeEach
    void setUp() {
        var user = User.fromJwtClaims(UUID.randomUUID(), "csv-budget@example.com", "Csv", "Budget", PlatformRole.ADMIN);
        var authentication = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        authentication.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        var organization = new Organization("Csv budget " + UUID.randomUUID());
        em.persist(organization);
        project = new Project("Csv budget " + UUID.randomUUID(), "Test", organization);
        em.persist(project);
        em.flush();
        statistics = em.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
    }

    @AfterEach
    void clear() {
        statistics.setStatisticsEnabled(false);
        SecurityContextHolder.clearContext();
    }

    /** 15 plants and 15 pipelines; plant i feeds pipeline i, pipeline i feeds pipeline i+1; the template's SCENARIO row. */
    static byte[] referenceCsv(byte[] economicsTemplate) {
        String text = new String(economicsTemplate, StandardCharsets.UTF_8);
        if (text.startsWith("﻿")) {
            text = text.substring(1);
        }
        List<String> lines = text.lines().toList();
        String header = lines.get(0);
        String plant = lines.stream().filter(line -> line.startsWith("NODE,planta-1,")).findFirst().orElseThrow();
        String pipeline = lines.stream().filter(line -> line.startsWith("NODE,gasoducto-1,")).findFirst().orElseThrow();
        String connection = lines.stream().filter(line -> line.startsWith("CONNECTION,")).findFirst().orElseThrow();
        String scenario = lines.stream().filter(line -> line.startsWith("SCENARIO,")).findFirst().orElseThrow();

        List<String> out = new ArrayList<>();
        out.add(header);
        for (int i = 1; i <= NODE_PAIRS; i++) {
            out.add(plant.replace("planta-1,", "planta-" + i + ",")
                    .replace("Planta de tratamiento 1,", "Planta de tratamiento " + i + ","));
            out.add(pipeline.replace("gasoducto-1,", "gasoducto-" + i + ",").replace("Gasoducto 1,", "Gasoducto " + i + ","));
        }
        for (int i = 1; i <= NODE_PAIRS; i++) {
            out.add(connection.replace("planta-1,gasoducto-1,", "planta-" + i + ",gasoducto-" + i + ","));
        }
        for (int i = 1; i < NODE_PAIRS; i++) {
            out.add(connection.replace("planta-1,gasoducto-1,", "gasoducto-" + i + ",gasoducto-" + (i + 1) + ","));
        }
        out.add(scenario);
        return (String.join("\n", out) + "\n").getBytes(StandardCharsets.UTF_8);
    }

    private byte[] template() throws IOException {
        try (var stream = getClass().getResourceAsStream("/csv-templates/plantilla-nodos-con-economia.csv")) {
            assertNotNull(stream, "plantilla-nodos-con-economia.csv is missing from src/test/resources/csv-templates");
            return stream.readAllBytes();
        }
    }

    @Test
    void importingTheReferenceFileStaysWithinTheStatementBudget() throws IOException {
        byte[] csv = referenceCsv(template());
        Version version = projects.saveVersion(project.getId(), new VersionDTO("Presupuesto de consultas", null));
        em.flush();
        em.clear();

        statistics.clear();
        statistics.setStatisticsEnabled(true);
        long started = System.nanoTime();
        var result = csvImport.importNodesWithWarnings(version.getId(), csv, false);
        em.flush();
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;
        statistics.setStatisticsEnabled(false);

        long statements = statistics.getPrepareStatementCount();
        logger.info("CSV import of the reference file: {} statements ({} entity loads, {} inserts, {} updates, "
                        + "{} deletes, {} collection loads, {} collection recreates, {} collection updates, "
                        + "{} queries, {} flushes) in {} ms",
                statements, statistics.getEntityLoadCount(), statistics.getEntityInsertCount(),
                statistics.getEntityUpdateCount(), statistics.getEntityDeleteCount(),
                statistics.getCollectionLoadCount(), statistics.getCollectionRecreateCount(),
                statistics.getCollectionUpdateCount(), statistics.getQueryExecutionCount(),
                statistics.getFlushCount(), elapsedMs);

        assertEquals(2 * NODE_PAIRS, result.importedCount());
        em.clear();
        Version after = em.find(Version.class, version.getId());
        assertEquals(2 * NODE_PAIRS, after.getNodeSnapshot().size());
        assertEquals(2 * NODE_PAIRS - 1, after.getConnectionSnapshot().size());
        assertEquals(2 * NODE_PAIRS, after.getNodeChanges().size());
        assertEquals(2 * NODE_PAIRS - 1, after.getConnectionChanges().size());
        var base = scenarios.findByVersionIdAndDefaultScenarioTrueAndActiveTrue(version.getId()).orElseThrow();
        assertTrue(configurations.findByScenarioId(base.getId()).isPresent(), "the economics landed in the base scenario");

        assertTrue(statements <= STATEMENT_BUDGET,
                "the import ran %d statements for 30 nodes and 29 connections; the budget is %d"
                        .formatted(statements, STATEMENT_BUDGET));
    }
}
