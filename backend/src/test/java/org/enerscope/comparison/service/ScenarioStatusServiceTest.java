package org.enerscope.comparison.service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.enerscope.common.EntityNotFoundException;
import org.enerscope.comparison.model.enums.EvaluationMode;
import org.enerscope.comparison.model.enums.ScenarioStatus;
import org.enerscope.economic.dto.EvaluationDTO;
import org.enerscope.economic.model.EconomicEvaluation;
import org.enerscope.economic.model.EconomicJob;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.model.enums.EconomicJobStatus;
import org.enerscope.economic.repository.EconomicEvaluationRepository;
import org.enerscope.economic.repository.EconomicJobRepository;
import org.enerscope.economic.service.EconomicExample;
import org.enerscope.economic.service.EconomicInputCodec;
import org.enerscope.economic.service.EconomicService;
import org.enerscope.logging.AppLogger;
import org.enerscope.node.model.extraction.Well;
import org.enerscope.project.model.Project;
import org.enerscope.scenario.dto.ScenarioConfigurationDTO.Readiness;
import org.enerscope.scenario.service.ScenarioConfigurationService;
import org.enerscope.version.dto.ProjectAccessDTO;
import org.enerscope.version.dto.VersionAccessDTO;
import org.enerscope.version.service.VersionAccessService;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.enerscope.economic.service.EconomicExample.MAPPER;
import static org.enerscope.economic.service.EconomicExample.configuration;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ScenarioStatusServiceTest {

    final EconomicService economics = mock(EconomicService.class);
    final ScenarioConfigurationService scenarios = mock(ScenarioConfigurationService.class);
    final VersionAccessService access = mock(VersionAccessService.class);
    final EconomicInputCodec codec = new EconomicInputCodec(MAPPER);
    final EconomicEvaluationRepository evaluations = mock(EconomicEvaluationRepository.class);
    final EconomicJobRepository jobs = mock(EconomicJobRepository.class);
    final org.enerscope.scenario.repository.ScenarioRepository scenarioRepository = mock(org.enerscope.scenario.repository.ScenarioRepository.class);
    final org.enerscope.economic.repository.EconomicConfigurationRepository configurations = mock(org.enerscope.economic.repository.EconomicConfigurationRepository.class);
    final ScenarioStatusService service = new ScenarioStatusService(economics, scenarios, access, codec, evaluations, jobs,
            org.enerscope.economic.service.EconomicExample.scenarioDefaults(), scenarioRepository, configurations,
            mock(org.enerscope.scenario.repository.ScenarioDraftRepository.class),
            mock(org.enerscope.scenario.repository.EconomicDraftRepository.class), MAPPER, mock(AppLogger.class));

    /** What a simulation of {@code version} with {@code configuration} freezes, as the economic module stores it. */
    EvaluationDTO.Snapshot simulated(Version version, EconomicConfiguration configuration) throws Exception {
        var input = codec.freeze(version, configuration, 1, 42);
        var snapshot = new EvaluationDTO.Snapshot(2, configuration, codec.displayNodes(input), input.connections(), List.of(), null);
        // Through JSON, like a snapshot read back from the database.
        return MAPPER.readValue(MAPPER.writeValueAsString(snapshot), EvaluationDTO.Snapshot.class);
    }

    Well firstWell(Version version) {
        return (Well) version.getNodeSnapshot().getFirst();
    }

    @Test
    void scenarioUnchangedSinceItsSimulationIsUpToDate() throws Exception {
        var version = EconomicExample.version();
        var snapshot = simulated(version, configuration());
        when(economics.configuration(version.getId())).thenReturn(configuration());

        assertTrue(service.isUpToDate(EconomicExample.version(), snapshot));
    }

    @Test
    void changingTheEconomicConfigurationMakesItOutdated() throws Exception {
        var version = EconomicExample.version();
        var snapshot = simulated(version, configuration());
        when(economics.configuration(version.getId())).thenReturn(EconomicExample.mutate(tree -> tree.put("wacc", 0.12)));

        assertFalse(service.isUpToDate(version, snapshot));
    }

    @Test
    void changingAPhysicalNodeMakesItOutdated() throws Exception {
        var snapshot = simulated(EconomicExample.version(), configuration());
        var changed = EconomicExample.version();
        firstWell(changed).setMaxCollectionCapacity(999);
        when(economics.configuration(changed.getId())).thenReturn(configuration());

        assertFalse(service.isUpToDate(changed, snapshot));
    }

    @Test
    void auditTimestampsDoNotCountAsAChange() throws Exception {
        var snapshot = simulated(EconomicExample.version(), configuration());
        var touched = EconomicExample.version();
        ReflectionTestUtils.setField(firstWell(touched), "lastModified", Instant.parse("2030-01-01T00:00:00Z"));
        when(economics.configuration(touched.getId())).thenReturn(configuration());

        assertTrue(service.isUpToDate(touched, snapshot));
    }

    @Test
    void scenarioWithoutConfigurationOrSnapshotDataIsNotUpToDate() throws Exception {
        var version = EconomicExample.version();
        var snapshot = simulated(version, configuration());
        when(economics.configuration(version.getId())).thenThrow(new EntityNotFoundException("Economic configuration not found"));

        assertFalse(service.isUpToDate(version, snapshot));
        assertFalse(service.isUpToDate(version, null));
        assertFalse(service.isUpToDate(version, new EvaluationDTO.Snapshot(1, null, null, null, null, null)));
    }

    static org.enerscope.scenario.model.Scenario scenario(Version version, String name, boolean isDefault) {
        var scenario = new org.enerscope.scenario.model.Scenario(version, name, isDefault);
        ReflectionTestUtils.setField(scenario, "id", UUID.randomUUID());
        return scenario;
    }

    @Test
    void listReportsEachScenarioItsOwnStatusReadinessAndWhetherTheCallerCanSimulateGroupedByVersion() throws Exception {
        var project = new Project("Proyecto", "", null);
        ReflectionTestUtils.setField(project, "id", UUID.randomUUID());
        var simulated = EconomicExample.version();
        var never = version("Sin simular");
        List.of(simulated, never).forEach(project::addVersion);
        var base = scenario(simulated, "Base", true);
        var running = scenario(simulated, "Simulando", false);          // a second scenario of the same version
        var empty = scenario(never, "Vacío", true);
        when(economics.authorizeProject(project.getId(), org.enerscope.project.model.enums.ProjectMemberPermission.VIEW_PROJECT))
                .thenReturn(project);
        when(scenarioRepository.findByVersionIdInAndActiveTrueOrderByCreatedAtAscIdAsc(any())).thenReturn(List.of(base, running, empty));
        when(scenarios.readinessOf(eq(simulated), eq(base), anyBoolean(), any())).thenReturn(new Readiness(simulated.getId(), true, List.of()));
        when(scenarios.readinessOf(eq(simulated), eq(running), anyBoolean(), any())).thenReturn(new Readiness(simulated.getId(), true, List.of()));
        when(scenarios.readinessOf(eq(never), eq(empty), anyBoolean(), any())).thenReturn(new Readiness(never.getId(), false, List.of("Economic configuration not found")));
        // The stored configuration of the base scenario only: the other two have none.
        var stored = new org.enerscope.economic.model.EconomicConfigurationEntity(simulated, MAPPER.writeValueAsString(configuration()));
        stored.assignScenario(base);
        when(configurations.findByScenarioIdIn(any())).thenReturn(List.of(stored));
        var evaluation = new EconomicEvaluation(simulated, "{}");
        ReflectionTestUtils.setField(evaluation, "id", UUID.randomUUID());
        evaluation.assignScenario(base);
        when(evaluations.findLatestByScenarioIdIn(any())).thenReturn(List.of(evaluation));
        when(economics.evaluationDto(evaluation))
                .thenReturn(new EvaluationDTO(evaluation.getId(), Instant.now(), simulated(simulated, configuration())));
        var job = new org.enerscope.economic.repository.LatestJob(UUID.randomUUID(), running.getId(), EconomicJobStatus.RUNNING, 4, 10, null, Instant.now());
        when(jobs.findLatestByScenarioIdIn(any())).thenReturn(List.of(job));
        when(jobs.scenarioIdsWithJobIn(any(), any())).thenReturn(List.of(running.getId()));
        when(access.resolveForProject(project.getId())).thenReturn(new ProjectAccessDTO(project.getId(), false, null,
                List.of(), false, false, List.of(versionAccess(simulated.getId(), true), versionAccess(never.getId(), false))));

        var statuses = service.list(project.getId());

        assertEquals(3, statuses.size());
        var first = statuses.stream().filter(s -> s.scenarioId().equals(base.getId())).findFirst().orElseThrow();
        assertEquals(ScenarioStatus.UP_TO_DATE, first.status());
        assertEquals(simulated.getId(), first.versionId());
        assertEquals("Base", first.scenarioName());
        assertTrue(first.defaultScenario());
        assertEquals(evaluation.getId(), first.latestEvaluationId());
        assertEquals(EvaluationMode.DETERMINISTIC, first.mode());
        assertEquals("Proyecto", first.projectName());
        assertTrue(first.canSimulate(), "the version access says it can be simulated");
        var simulating = statuses.stream().filter(s -> s.scenarioId().equals(running.getId())).findFirst().orElseThrow();
        assertEquals(ScenarioStatus.SIMULATING, simulating.status(), "another scenario of the same version has its own status");
        assertEquals(simulated.getId(), simulating.versionId());
        assertFalse(simulating.defaultScenario());
        assertEquals(4, simulating.job().completedRounds());
        assertEquals(10, simulating.job().rounds());
        var unsimulated = statuses.stream().filter(s -> s.scenarioId().equals(empty.getId())).findFirst().orElseThrow();
        assertEquals(ScenarioStatus.NEVER_SIMULATED, unsimulated.status());
        assertFalse(unsimulated.ready());
        assertEquals(List.of("Economic configuration not found"), unsimulated.readinessErrors());
        assertFalse(unsimulated.canSimulate(), "no SIMULATE on that version");
        // Grouped by version: the two scenarios of the first version are next to each other.
        assertEquals(simulated.getId(), statuses.get(0).versionId());
        assertEquals(simulated.getId(), statuses.get(1).versionId());
    }

    @Test
    void checkAllReadsEverythingInBatchesWhateverTheNumberOfScenarios() throws Exception {
        var version = EconomicExample.version();
        var simulated = scenario(version, "Simulado", true);
        var changed = scenario(version, "Cambiado", false);
        var never = scenario(version, "Sin simular", false);
        var busy = scenario(version, "Ocupado", false);
        var stale = new org.enerscope.economic.model.EconomicConfigurationEntity(version, MAPPER.writeValueAsString(configuration()));
        stale.assignScenario(simulated);
        var other = new org.enerscope.economic.model.EconomicConfigurationEntity(version,
                MAPPER.writeValueAsString(EconomicExample.mutate(tree -> tree.put("wacc", 0.12))));
        other.assignScenario(changed);
        when(configurations.findByScenarioIdIn(any())).thenReturn(List.of(stale, other));
        var earlier = new EconomicEvaluation(version, "{}");
        ReflectionTestUtils.setField(earlier, "id", UUID.randomUUID());
        earlier.assignScenario(simulated);
        var later = new EconomicEvaluation(version, "{}");
        ReflectionTestUtils.setField(later, "id", UUID.randomUUID());
        later.assignScenario(changed);
        when(evaluations.findLatestByScenarioIdIn(any())).thenReturn(List.of(earlier, later));
        // Both simulations ran on the example configuration: the second scenario has since changed its WACC.
        var snapshot = simulated(version, configuration());
        when(economics.evaluationDto(earlier)).thenReturn(new EvaluationDTO(earlier.getId(), Instant.now(), snapshot));
        when(economics.evaluationDto(later)).thenReturn(new EvaluationDTO(later.getId(), Instant.now(), snapshot));
        when(jobs.scenarioIdsWithJobIn(any(), any())).thenReturn(List.of(busy.getId()));
        when(scenarios.readinessOf(any(), any(), anyBoolean(), any())).thenReturn(new Readiness(version.getId(), true, List.of()));

        var checked = service.checkAll(List.of(simulated, changed, never, busy));

        assertEquals(ScenarioStatus.UP_TO_DATE, checked.get(simulated.getId()).standing().status());
        assertEquals(ScenarioStatus.OUTDATED, checked.get(changed.getId()).standing().status());
        assertEquals(ScenarioStatus.NEVER_SIMULATED, checked.get(never.getId()).standing().status());
        assertNull(checked.get(never.getId()).standing().latestEvaluatedAt());
        assertEquals(ScenarioStatus.SIMULATING, checked.get(busy.getId()).standing().status());
        assertTrue(checked.get(simulated.getId()).readiness().ready());
        // One query of each kind for the four scenarios, and no history read.
        verify(configurations, times(1)).findByScenarioIdIn(any());
        verify(evaluations, times(1)).findLatestByScenarioIdIn(any());
        verify(jobs, times(1)).scenarioIdsWithJobIn(any(), any());
        verify(evaluations, never()).findByScenarioIdOrderByCreatedAtDesc(any());
        verify(jobs, never()).findByScenarioIdOrderByCreatedAtDesc(any());
        verify(economics, never()).configuration(any(org.enerscope.scenario.model.Scenario.class));
        // The readiness check is handed the configuration already read, and the draft flag: it queries neither again.
        verify(scenarios, times(4)).readinessOf(any(), any(), anyBoolean(), any());
        verify(scenarios, never()).readinessOf(any(), any());
    }

    @Test
    void aSimulationThatCannotBeReadIsOutdatedNotAFailureOfTheWholeList() throws Exception {
        var version = EconomicExample.version();
        var scenario = scenario(version, "Roto", true);
        var stored = new org.enerscope.economic.model.EconomicConfigurationEntity(version, MAPPER.writeValueAsString(configuration()));
        stored.assignScenario(scenario);
        when(configurations.findByScenarioIdIn(any())).thenReturn(List.of(stored));
        var evaluation = new EconomicEvaluation(version, "not json");
        ReflectionTestUtils.setField(evaluation, "id", UUID.randomUUID());
        evaluation.assignScenario(scenario);
        when(evaluations.findLatestByScenarioIdIn(any())).thenReturn(List.of(evaluation));
        when(economics.evaluationDto(evaluation)).thenThrow(new IllegalStateException("Cannot read economic snapshot"));
        when(scenarios.readinessOf(any(), any(), anyBoolean(), any())).thenReturn(new Readiness(version.getId(), true, List.of()));

        assertEquals(ScenarioStatus.OUTDATED, service.checkAll(List.of(scenario)).get(scenario.getId()).standing().status(),
                "a result that cannot be checked does not stand for the scenario");

        // A failure of the database, on the other hand, is not about the scenario's data and is not hidden.
        doThrow(new org.springframework.dao.DataAccessResourceFailureException("down")).when(economics).evaluationDto(evaluation);
        assertThrows(org.springframework.dao.DataAccessResourceFailureException.class, () -> service.checkAll(List.of(scenario)));
    }

    @Test
    void theListLeavesOutTheScenariosOfAVersionTheCallerCannotView() {
        var project = new Project("Proyecto", "", null);
        ReflectionTestUtils.setField(project, "id", UUID.randomUUID());
        var visible = version("Visible");
        var hidden = version("Reservada");
        List.of(visible, hidden).forEach(project::addVersion);
        var shown = scenario(visible, "Base", true);
        when(economics.authorizeProject(project.getId(), org.enerscope.project.model.enums.ProjectMemberPermission.VIEW_PROJECT))
                .thenReturn(project);
        when(scenarioRepository.findByVersionIdInAndActiveTrueOrderByCreatedAtAscIdAsc(List.of(visible.getId()))).thenReturn(List.of(shown));
        when(scenarios.readinessOf(eq(visible), eq(shown), anyBoolean(), any())).thenReturn(new Readiness(visible.getId(), false, List.of("x")));
        when(access.resolveForProject(project.getId())).thenReturn(new ProjectAccessDTO(project.getId(), false, null,
                List.of(), false, false, List.of(versionAccess(visible.getId(), false),
                new VersionAccessDTO(hidden.getId(), "v", null, List.of(), null, List.of(),
                        false, false, false, false, false, false, false, false, false))));

        var statuses = service.list(project.getId());

        assertEquals(List.of(shown.getId()), statuses.stream().map(s -> s.scenarioId()).toList());
        // Only the viewable version is even asked for.
        verify(scenarioRepository).findByVersionIdInAndActiveTrueOrderByCreatedAtAscIdAsc(List.of(visible.getId()));
    }

    @Test
    void eachListedEvaluationSaysWhetherItStillMatchesItsScenario() throws Exception {
        var version = EconomicExample.version();
        var scenario = scenario(version, "Base", true);
        when(economics.configuration(scenario)).thenReturn(configuration());
        var current = new EvaluationDTO(UUID.randomUUID(), Instant.now(), simulated(version, configuration()));
        var earlier = new EvaluationDTO(UUID.randomUUID(), Instant.now(),
                simulated(version, EconomicExample.mutate(tree -> tree.put("wacc", 0.12))));

        var listed = service.withStanding(version, scenario, List.of(current, earlier));

        assertEquals(List.of(true, false), listed.stream().map(EvaluationDTO::upToDate).toList());
        verify(economics, times(1)).configuration(scenario);

        when(economics.configuration(scenario)).thenThrow(new EntityNotFoundException("Economic configuration not found"));
        assertEquals(List.of(false, false), service.withStanding(version, scenario, List.of(current, earlier)).stream()
                .map(EvaluationDTO::upToDate).toList());
        assertEquals(List.of(), service.withStanding(version, scenario, List.of()));
    }

    static Version version(String name) {
        var version = new Version(name, null, new ArrayList<>(), new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
        ReflectionTestUtils.setField(version, "id", UUID.randomUUID());
        return version;
    }

    /** Per-version access as {@code VersionAccessService} answers it; only {@code canSimulate} matters here. */
    static VersionAccessDTO versionAccess(UUID versionId, boolean canSimulate) {
        return new VersionAccessDTO(versionId, "v", null, List.of(), null, List.of(),
                true, false, false, canSimulate, false, false, true, true, false);
    }
}
