package org.enerscope.scenario.service;

import static org.junit.jupiter.api.Assertions.*;

import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.EnumSet;
import java.util.List;
import java.util.UUID;
import org.enerscope.common.CsvUtil;
import org.enerscope.common.ForbiddenException;
import org.enerscope.comparison.model.enums.ScenarioStatus;
import org.enerscope.node.dto.GraphPositionDTO;
import org.enerscope.node.dto.InvestmentCostDTO;
import org.enerscope.node.dto.NodeTypeDataDTO;
import org.enerscope.node.dto.ProbabilisticDistributionDTO;
import org.enerscope.node.dto.NodeGraphDataDTO;
import org.enerscope.node.dto.WellDTO;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.node.model.enums.NodeTypeEnum;
import org.enerscope.node.model.enums.StructuralRoleEnum;
import org.enerscope.node.model.enums.VerticalEnum;
import org.enerscope.project.model.ProjectMember;
import org.enerscope.project.model.ProjectMemberRole;
import org.enerscope.project.model.enums.ProjectMemberType;
import org.enerscope.comparison.service.ScenarioStatusService;
import org.enerscope.economic.model.EconomicConfigurationEntity;
import org.enerscope.economic.repository.EconomicConfigurationRepository;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.project.service.ProjectService;
import org.enerscope.scenario.dto.ScenarioNameRequest;
import org.enerscope.scenario.model.Scenario;
import org.enerscope.scenario.repository.ScenarioRepository;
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
 * Every active version has, from the moment it is created, exactly one default scenario "Escenario <version name>", empty: a root
 * version, a branch (which does NOT inherit its parent's scenarios or economics) and a detached version. Runs on H2, and on
 * PostgreSQL through {@code VersionDefaultScenarioPostgreSqlIT}, where the unique index on the default is real.
 */
@SpringBootTest(properties = {"economic.worker.enabled=false",
        "spring.datasource.url=jdbc:h2:mem:version-default-scenario;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test")
@Transactional
class VersionDefaultScenarioTest {
    @Autowired EntityManager em;
    @Autowired ProjectService projects;
    @Autowired org.enerscope.version.service.VersionService versions;
    @Autowired ScenarioService scenarioService;
    @Autowired ScenarioStatusService statuses;
    @Autowired ScenarioRepository scenarios;
    @Autowired EconomicConfigurationRepository configurations;
    @Autowired org.enerscope.version.service.VersionAccessService access;
    @Autowired org.enerscope.version.service.VersionNodeCsvImportService csvImport;
    @Autowired org.enerscope.version.service.VersionQueryService versionList;
    @Autowired org.enerscope.version.repository.VersionMemberRepository versionMembers;

    Project project;

    @BeforeEach
    void setUp() {
        var user = User.fromJwtClaims(UUID.randomUUID(), "creation@example.com", "Version", "Creator", PlatformRole.ADMIN);
        var authentication = new UsernamePasswordAuthenticationToken(user.getId(), null, List.of());
        authentication.setDetails(new Session("test", user, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
        var organization = new Organization("Version default scenario");
        em.persist(organization);
        project = new Project("Version default scenario", "Test", organization);
        em.persist(project);
        em.flush();
    }

    @AfterEach
    void clear() {
        SecurityContextHolder.clearContext();
    }

    List<Scenario> scenariosOf(UUID versionId) {
        em.flush();
        return scenarios.findByVersionIdAndActiveTrueOrderByCreatedAtAscIdAsc(versionId);
    }

    void assertExactlyTheEmptyBaseScenario(UUID versionId) {
        var found = scenariosOf(versionId);
        assertEquals(1, found.size(), "exactly one scenario");
        assertEquals("Escenario " + em.find(Version.class, versionId).getName(), found.getFirst().getName());
        assertTrue(found.getFirst().isDefaultScenario());
        assertTrue(found.getFirst().isActive());
        assertTrue(configurations.scenarioIdsWithConfiguration(List.of(found.getFirst().getId())).isEmpty(), "and it is empty");
    }

    @Test
    void aLongVersionNameCutsTheScenarioNameToTheMaximumAndStaysValid() {
        String longName = "V".repeat(Scenario.NAME_MAX);
        Version version = projects.saveVersion(project.getId(), new VersionDTO(longName, null));

        var name = scenariosOf(version.getId()).getFirst().getName();
        assertEquals(Scenario.NAME_MAX, name.length());
        assertEquals(("Escenario " + longName).substring(0, Scenario.NAME_MAX), name);
    }

    @Test
    void renamingTheVersionAfterwardsDoesNotRenameItsScenario() {
        Version version = projects.saveVersion(project.getId(), new VersionDTO("Version_A", null));
        assertEquals("Escenario Version_A", scenariosOf(version.getId()).getFirst().getName());

        version.setName("Version_Z");
        em.flush();

        assertEquals("Escenario Version_A", scenariosOf(version.getId()).getFirst().getName());
    }

    @Test
    void creatingARootVersionCreatesExactlyOneEmptyDefaultScenario() {
        Version root = projects.saveVersion(project.getId(), new VersionDTO("Raíz", null));

        assertExactlyTheEmptyBaseScenario(root.getId());
    }

    @Test
    void branchingCreatesItsOwnEmptyBaseScenarioAndInheritsNothingFromTheParent() {
        Version parent = projects.saveVersion(project.getId(), new VersionDTO("Padre", null));
        // The parent gets a second scenario and an economic configuration of its own.
        var extra = scenarioService.create(project.getId(), parent.getId(), new ScenarioNameRequest("Ampliación"));
        var parentBase = scenariosOf(parent.getId()).getFirst();
        var configuration = new EconomicConfigurationEntity(parent, "{}");
        configuration.assignScenario(parentBase);
        em.persist(configuration);
        em.flush();

        Version child = projects.saveVersion(project.getId(), new VersionDTO("Hija", parent.getId()));

        assertExactlyTheEmptyBaseScenario(child.getId());
        assertNotEquals(parentBase.getId(), scenariosOf(child.getId()).getFirst().getId(), "its own scenario, not the parent's");
        assertEquals(2, scenariosOf(parent.getId()).size(), "the parent keeps its two scenarios");
        assertTrue(scenariosOf(parent.getId()).stream().anyMatch(s -> s.getId().equals(extra.id())));
        assertEquals(1, configurations.scenarioIdsWithConfiguration(scenariosOf(parent.getId()).stream().map(Scenario::getId).toList()).size(),
                "and its configuration; the child has none");
    }

    @Test
    void aDetachedVersionAlsoGetsItsBaseScenario() {
        Version detached = versions.saveOrphanVersion(new VersionDTO("Suelta", null));

        assertExactlyTheEmptyBaseScenario(detached.getId());
    }

    @Test
    void severalVersionsEachGetTheirOwnSingleScenario() {
        // The PostgreSQL run shares its database with other ITs, so only what this test adds can be counted.
        long before = scenarios.count();

        Version first = projects.saveVersion(project.getId(), new VersionDTO("Primera", null));
        Version second = projects.saveVersion(project.getId(), new VersionDTO("Segunda", null));
        Version branch = projects.saveVersion(project.getId(), new VersionDTO("Rama", first.getId()));

        for (Version created : List.of(first, second, branch)) assertExactlyTheEmptyBaseScenario(created.getId());
        assertEquals(before + 3, scenarios.count());
    }

    @Test
    void deletingAVersionRowAlsoRemovesItsScenariosAndLeavesTheOthersAlone() {
        // DELETE of a version is a physical delete today (VersionService.deleteVersion): its scenarios go with it.
        Version keep = projects.saveVersion(project.getId(), new VersionDTO("Queda", null));
        Version gone = projects.saveVersion(project.getId(), new VersionDTO("Se va", null));
        em.flush();
        em.clear();   // as in a real request: the project that lists the version is not managed while it is deleted

        versions.deleteVersion(gone.getId());
        em.flush();
        em.clear();

        assertTrue(scenarios.findByVersionIdAndActiveTrueOrderByCreatedAtAscIdAsc(gone.getId()).isEmpty());
        assertEquals(1, scenarios.findByVersionIdAndActiveTrueOrderByCreatedAtAscIdAsc(keep.getId()).size());
    }

    /** Signs in a person of the platform role USER who is a member of the project with {@code type}'s default permissions. */
    void actAsProjectMember(ProjectMemberType type) {
        var person = new User("member-" + UUID.randomUUID() + "@example.com", "Project", "Member", "hashed");
        em.persist(person);
        var member = new ProjectMember(person, project);
        member.addRole(new ProjectMemberRole(type.name(), type, EnumSet.copyOf(ProjectMember.defaultPermissionsFor(type))));
        project.addMember(member);
        em.persist(member);
        em.flush();
        var caller = User.fromJwtClaims(person.getId(), person.getMail(), "Project", "Member", PlatformRole.USER);
        var authentication = new UsernamePasswordAuthenticationToken(caller.getId(), null, List.of());
        authentication.setDetails(new Session("test", caller, Instant.now().plusSeconds(3600)));
        SecurityContextHolder.getContext().setAuthentication(authentication);
    }

    static WellDTO well(String name) {
        var dto = new WellDTO();
        dto.setName(name);
        dto.setType(new NodeTypeDataDTO(VerticalEnum.EXTRACTION, StructuralRoleEnum.GENERATOR, NodeTypeEnum.WELL));
        dto.setGraphData(new NodeGraphDataDTO(new GraphPositionDTO(0d, 0d), null));
        dto.setState(NodeStateEnum.RUNNING);
        dto.setStartupDate(Instant.parse("2026-01-01T00:00:00Z"));
        dto.setLifespanInMonths(240);
        dto.setUpkeepCosts(1f);
        dto.setOperatingCosts(1f);
        dto.setMaintenanceIntervalInDays(30);
        dto.setWastePercentage(0f);
        dto.setMaxCollectionCapacity(100f);
        dto.setGasRichness(0.2f);
        dto.setDeclineCurve(new ProbabilisticDistributionDTO("CONSTANT", 0f, null));
        var investment = new InvestmentCostDTO();
        investment.setComponents(List.of());
        dto.setInvestmentCost(investment);
        dto.setDTMCost(1f);
        dto.setSurface(1f);
        return dto;
    }

    static byte[] oneWellCsv() {
        return CsvUtil.write(List.of(
                List.of("nodeKind", "name", "state", "lifespanInMonths", "upkeepCosts", "maintenanceIntervalInDays",
                        "operatingCosts", "wastePercentage", "type", "investmentCost", "identity", "maxCollectionCapacity",
                        "declineCurve", "gasRichness", "dtmTime", "dtmCost", "surface"),
                List.of("WELL", "Importado", "RUNNING", "240", "10", "30", "20", "0.1",
                        "{\"vertical\":\"EXTRACTION\",\"role\":\"GENERATOR\",\"nodeType\":\"WELL\"}",
                        "{\"components\":[]}", UUID.randomUUID().toString(), "100",
                        "{\"type\":\"CONSTANT\",\"val_a\":0.25}", "0.2", "1", "50", "50")))
                .getBytes(java.nio.charset.StandardCharsets.UTF_8);
    }

    @Test
    void aProjectAdminWhoAddsARootToAProjectThatHasVersionsCanOperateOnIt() {
        projects.saveVersion(project.getId(), new VersionDTO("Primera", null));
        actAsProjectMember(ProjectMemberType.ADMIN);

        Version empty = projects.saveVersion(project.getId(), new VersionDTO("Vacía", null));
        em.flush();

        assertNull(empty.getParentVersion());
        assertTrue(empty.getNodeSnapshot().isEmpty());
        assertTrue(empty.getConnectionSnapshot().isEmpty());
        assertExactlyTheEmptyBaseScenario(empty.getId());
        // No version role is stored, as for the first version of an empty project: MANAGE_PROJECT covers every version.
        assertTrue(versionMembers.findByVersionIdWithUser(empty.getId()).isEmpty());
        var entry = access.resolveForProject(project.getId()).versions().stream()
                .filter(v -> v.versionId().equals(empty.getId())).findFirst().orElseThrow();
        assertTrue(entry.canEdit());
        assertTrue(entry.canEditConnections());
        assertTrue(entry.canSimulate());
        assertTrue(entry.canManage());

        var node = versions.addNodeToVersion(empty.getId(), well("Pozo nuevo"));
        assertNotNull(node.getId());
        assertEquals(1, csvImport.importNodes(empty.getId(), oneWellCsv()));
        var created = scenarioService.create(project.getId(), empty.getId(), new ScenarioNameRequest("Ampliación"));
        assertEquals(empty.getId(), created.versionId());
        assertEquals(2, scenariosOf(empty.getId()).size());
    }

    @Test
    void aProjectEditorCannotAddARootVersion() {
        projects.saveVersion(project.getId(), new VersionDTO("Primera", null));
        actAsProjectMember(ProjectMemberType.EDITOR);

        assertThrows(ForbiddenException.class, () -> projects.saveVersion(project.getId(), new VersionDTO("Vacía", null)));
        assertFalse(access.resolveForProject(project.getId()).canCreateRootVersions());
    }

    @Test
    void theVersionListReportsBothRootsWithoutAParent() {
        Version first = projects.saveVersion(project.getId(), new VersionDTO("Primera", null));
        Version second = projects.saveVersion(project.getId(), new VersionDTO("Vacía", null));
        em.flush();
        em.refresh(project);

        var listed = versionList.list(project.getId());

        assertEquals(java.util.Set.of(first.getId(), second.getId()),
                listed.stream().map(v -> v.id()).collect(java.util.stream.Collectors.toSet()));
        assertTrue(listed.stream().allMatch(v -> v.parentVersionId() == null));
    }

    @Test
    void theComparisonPickerListsTheNewVersionsScenario() {
        Version root = projects.saveVersion(project.getId(), new VersionDTO("Raíz", null));
        Version branch = projects.saveVersion(project.getId(), new VersionDTO("Hija", root.getId()));
        em.flush();
        em.refresh(project);

        var listed = statuses.list(project.getId());

        assertEquals(2, listed.size());
        assertEquals(List.of("Raíz", "Hija"), listed.stream().map(s -> s.versionName()).toList());
        for (var entry : listed) {
            assertEquals("Escenario " + entry.versionName(), entry.scenarioName());
            assertTrue(entry.defaultScenario());
            assertEquals(ScenarioStatus.NEVER_SIMULATED, entry.status());
            assertFalse(entry.ready(), "an empty scenario cannot be simulated yet");
        }
        assertEquals(branch.getId(), listed.get(1).versionId());
    }
}
