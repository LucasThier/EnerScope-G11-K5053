package org.enerscope.version.service;

import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** The cost of editing and deleting nodes against real migrations and PostgreSQL. */
@SpringBootTest(properties = {"economic.worker.enabled=false", "spring.flyway.enabled=true", "spring.jpa.hibernate.ddl-auto=validate"})
class VersionEditCostPostgreSqlIT extends VersionEditCostTest {
    /**
     * 89 measured. 60 of them are Hibernate's follow-on locking (HHH000444): refreshing the version with a pessimistic
     * lock joins the parent's connection changes, and this dialect then locks every loaded row with its own
     * {@code SELECT … FOR UPDATE} (2 versions, 29 connection changes, 29 connections). It grows with that history.
     */
    @Override
    long editInheritedBudget() {
        return 105;
    }

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        String url = System.getenv("ECONOMIC_TEST_DATABASE_URL");
        if (url == null || !url.contains("enerscope_economic_test")) throw new IllegalStateException("Disposable ECONOMIC_TEST_DATABASE_URL required");
        // JIT off for this class only (a test setting): its data is never analyzed, so PostgreSQL would spend about a
        // second compiling every node query. Statement counts are the same either way.
        String withoutJit = url + (url.contains("?") ? "&" : "?") + "options=-c%20jit%3Doff";
        registry.add("spring.datasource.url", () -> withoutJit);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("spring.datasource.username", () -> System.getenv().getOrDefault("ECONOMIC_TEST_DATABASE_USER", "postgres"));
        registry.add("spring.datasource.password", () -> System.getenv().getOrDefault("ECONOMIC_TEST_DATABASE_PASSWORD", ""));
    }
}
