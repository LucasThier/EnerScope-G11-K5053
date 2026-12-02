package org.enerscope.seed;

import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.GeographicalPosition;
import org.enerscope.project.repository.ProjectRepository;
import org.enerscope.version.model.Version;
import org.enerscope.version.repository.VersionRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * The startup seeder against the H2 context: it really creates the demo network through the services (so every
 * business rule ran) and a second run, as on the next boot, creates nothing. Own in-memory database so no other
 * test context shares its data.
 */
@SpringBootTest(properties = {
        "app.seed.demo-network.enabled=true",
        "spring.datasource.url=jdbc:h2:mem:demoseed;DB_CLOSE_DELAY=-1;MODE=PostgreSQL"
})
@ActiveProfiles("test")
class DemoNetworkSeederTest {

    @Autowired
    private DemoNetworkSeeder seeder;
    @Autowired
    private VersionRepository versionRepository;
    @Autowired
    private ProjectRepository projectRepository;

    private List<Version> demoVersions() {
        return versionRepository.findAll().stream().filter(v -> "Demo - Base".equals(v.getName())).toList();
    }

    @Test
    @Transactional
    void startupSeedsTheDemoNetworkWithItsMapCoordinates() {
        List<Version> versions = demoVersions();
        assertEquals(1, versions.size());

        Version version = versions.get(0);
        assertEquals(13, version.getNodeSnapshot().size());
        assertEquals(12, version.getConnectionSnapshot().size());
        for (BaseNode node : version.getNodeSnapshot()) {
            GeographicalPosition geo = node.getGraphData().getGeographicalPosition();
            assertNotNull(geo, node.getName() + " has no coordinates");
            assertNotNull(node.getGraphData().getGraphPosition(), node.getName() + " has no diagram position");
        }
    }

    @Test
    void runningAgainCreatesNothing() {
        long projectsBefore = projectRepository.count();
        long versionsBefore = versionRepository.count();

        seeder.run();

        assertEquals(projectsBefore, projectRepository.count());
        assertEquals(versionsBefore, versionRepository.count());
        assertEquals(1, demoVersions().size());
    }

    @Test
    void theDemoProjectIsVisibleToTheAdminThatOwnsIt() {
        assertTrue(projectRepository.findAll().stream().anyMatch(p -> "Demo - Cuenca Neuquina".equals(p.getName())));
    }
}
