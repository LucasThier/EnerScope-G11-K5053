package org.enerscope.comparison.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.enerscope.common.BaseEntity;
import org.enerscope.common.EntityNotFoundException;
import org.enerscope.comparison.dto.ComparableScenarioDTO;
import org.enerscope.comparison.dto.ComparableScenarioDTO.SimulationJob;
import org.enerscope.comparison.model.enums.EvaluationMode;
import org.enerscope.comparison.model.enums.ScenarioStatus;
import org.enerscope.economic.dto.EvaluationDTO;
import org.enerscope.economic.model.EconomicEvaluation;
import org.enerscope.economic.model.EconomicJob;
import org.enerscope.economic.model.EconomicConfigurationEntity;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.model.enums.EconomicJobStatus;
import org.enerscope.economic.repository.EconomicConfigurationRepository;
import org.enerscope.economic.repository.EconomicEvaluationRepository;
import org.enerscope.economic.repository.EconomicJobRepository;
import org.enerscope.economic.repository.LatestJob;
import org.enerscope.economic.service.EconomicInputCodec;
import org.enerscope.economic.service.EconomicService;
import org.enerscope.logging.AppLogger;
import org.enerscope.project.model.Project;
import org.enerscope.project.model.enums.ProjectMemberPermission;
import org.enerscope.scenario.dto.ScenarioConfigurationDTO.Readiness;
import org.enerscope.scenario.repository.EconomicDraftRepository;
import org.enerscope.scenario.repository.ScenarioDraftRepository;
import org.enerscope.scenario.service.ScenarioCheckFailures;
import org.enerscope.scenario.service.ScenarioConfigurationService;
import org.enerscope.simulator.InvalidSimulationGraphException;
import org.enerscope.scenario.model.Scenario;
import org.enerscope.scenario.service.ScenarioDefaults;
import org.enerscope.version.service.VersionAccessService;
import org.enerscope.version.model.Version;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Tells, per scenario, whether its latest simulation still matches the scenario.
 *
 * <p>A simulation freezes the economic configuration, the physical nodes and the
 * connections it ran on. The scenario is {@link ScenarioStatus#UP_TO_DATE} only while
 * the current ones are the same; any change (a tariff, a well's capacity, a new node)
 * makes it {@link ScenarioStatus#OUTDATED}. Diagram positions and audit timestamps
 * are ignored: they never reach the simulator. Unpublished drafts do not count either —
 * they are not the scenario yet.</p>
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ScenarioStatusService {

    /** Keys that change without changing what is simulated. */
    private static final Set<String> IGNORED_KEYS = Set.of("createdAt", "lastModified", "graphData");

    private final EconomicService economics;
    private final ScenarioConfigurationService scenarios;
    private final VersionAccessService access;
    private final EconomicInputCodec codec;
    private final EconomicEvaluationRepository evaluations;
    private final EconomicJobRepository jobs;
    private final ScenarioDefaults scenarioDefaults;
    private final org.enerscope.scenario.repository.ScenarioRepository scenarioRepository;
    private final EconomicConfigurationRepository configurations;
    private final ScenarioDraftRepository scenarioDrafts;
    private final EconomicDraftRepository legacyDrafts;
    private final ObjectMapper mapper;
    private final AppLogger logger;

    /**
     * Every active scenario of every active version of a project, grouped by version (versions oldest first, then their
     * scenarios oldest first), each with the status of its own latest simulation. Needs {@code VIEW_PROJECT}; the versions
     * the caller cannot view are left out.
     */
    public List<ComparableScenarioDTO> list(UUID projectId) {
        Project project = economics.authorizeProject(projectId, ProjectMemberPermission.VIEW_PROJECT);
        // The same per-version rule that authorizes submitting a simulation (version roles, then project).
        Map<UUID, Boolean> canSimulate = new HashMap<>();
        Set<UUID> viewable = new HashSet<>();
        access.resolveForProject(projectId).versions().forEach(v -> {
            canSimulate.put(v.versionId(), v.canSimulate());
            if (v.canView()) viewable.add(v.versionId());
        });
        List<Version> versions = project.getVersions().stream()
                .filter(version -> version.isActive() && viewable.contains(version.getId()))
                .sorted(Comparator.comparing(BaseEntity::getCreatedAt, Comparator.nullsLast(Comparator.naturalOrder())))
                .toList();
        Map<UUID, List<Scenario>> byVersion = new HashMap<>();
        if (!versions.isEmpty()) {
            scenarioRepository.findByVersionIdInAndActiveTrueOrderByCreatedAtAscIdAsc(versions.stream().map(Version::getId).toList())
                    .forEach(s -> byVersion.computeIfAbsent(s.getVersion().getId(), id -> new ArrayList<>()).add(s));
        }
        // Everything the scenarios need, read in batches whatever their number.
        Loaded loaded = new Loaded(byVersion.values().stream().flatMap(List::stream).map(Scenario::getId).toList());
        List<ComparableScenarioDTO> result = new ArrayList<>();
        for (Version version : versions) {
            for (Scenario scenario : byVersion.getOrDefault(version.getId(), List.of())) {
                try {
                    result.add(describe(project, version, scenario, readinessOf(loaded, version, scenario),
                            canSimulate.getOrDefault(version.getId(), false), loaded));
                } catch (RuntimeException unexpected) {
                    logUnexpected(unexpected, version, scenario);
                    result.add(unchecked(project, version, scenario, loaded));
                }
            }
        }
        return result;
    }

    /** The status of one scenario's latest simulation and when it was made. */
    public record Standing(ScenarioStatus status, java.time.Instant latestEvaluatedAt) {}

    /** Where a scenario stands and whether it can be simulated, side by side. */
    public record Checked(Standing standing, Readiness readiness) {}

    /**
     * Where each scenario stands (simulating, never simulated, up to date or outdated) and whether it is ready to simulate,
     * for scenarios that may belong to different versions. Outdated means its configuration, or its version's nodes and
     * connections, changed since the simulation: a node edit outdates every scenario of the version. Everything is read in
     * batches, so the cost of a listing does not add a handful of queries and a full history read for each scenario.
     */
    public Map<UUID, Checked> checkAll(List<Scenario> list) {
        if (list.isEmpty()) return Map.of();
        Loaded loaded = new Loaded(list.stream().map(Scenario::getId).toList());
        Map<UUID, Checked> checked = new LinkedHashMap<>();
        for (Scenario scenario : list) {
            Version version = scenario.getVersion();
            checked.put(scenario.getId(), new Checked(standingOf(loaded, version, scenario), readinessOf(loaded, version, scenario)));
        }
        return checked;
    }

    private Readiness readinessOf(Loaded loaded, Version version, Scenario scenario) {
        return scenarios.readinessOf(version, scenario, loaded.pending.contains(scenario.getId()), () -> loaded.configuration(scenario));
    }

    private Standing standingOf(Loaded loaded, Version version, Scenario scenario) {
        try {
            return checkedStandingOf(loaded, version, scenario);
        } catch (RuntimeException unexpected) {
            logUnexpected(unexpected, version, scenario);
            // A result that cannot be checked does not stand for the scenario.
            return Optional.ofNullable(loaded.latestEvaluation.get(scenario.getId())).map(e -> new Standing(ScenarioStatus.OUTDATED, e.getCreatedAt()))
                    .orElseGet(() -> new Standing(ScenarioStatus.NEVER_SIMULATED, null));
        }
    }

    /** Rethrows what is not about this scenario's data; otherwise records the failure, with its stack trace. */
    private void logUnexpected(RuntimeException unexpected, Version version, Scenario scenario) {
        ScenarioCheckFailures.rethrowUnlessScenarioSpecific(unexpected);
        logger.error("Scenario {} of version {} could not be checked", scenario.getId(), version.getId(), unexpected);
    }

    /** The entry of a scenario that could not be checked: not ready, with no result offered and nothing to run. */
    private ComparableScenarioDTO unchecked(Project project, Version version, Scenario scenario, Loaded loaded) {
        Optional<EconomicEvaluation> latest = Optional.ofNullable(loaded.latestEvaluation.get(scenario.getId()));
        return new ComparableScenarioDTO(project.getId(), project.getName(), version.getId(), version.getName(),
                scenario.getId(), scenario.getName(), scenario.isDefaultScenario(),
                latest.isPresent() ? ScenarioStatus.OUTDATED : ScenarioStatus.NEVER_SIMULATED,
                null, latest.map(BaseEntity::getCreatedAt).orElse(null), null, null,
                false, List.of(ScenarioCheckFailures.NOT_CHECKED), false, null, loaded.configured(scenario.getId()),
                loaded.pending.contains(scenario.getId()));
    }

    private Standing checkedStandingOf(Loaded loaded, Version version, Scenario scenario) {
        EconomicEvaluation latest = loaded.latestEvaluation.get(scenario.getId());
        java.time.Instant when = latest == null ? null : latest.getCreatedAt();
        if (loaded.running.contains(scenario.getId())) return new Standing(ScenarioStatus.SIMULATING, when);
        if (latest == null) return new Standing(ScenarioStatus.NEVER_SIMULATED, null);
        EvaluationDTO evaluation = economics.evaluationDto(latest);
        EconomicConfiguration current;
        try {
            current = loaded.configuration(scenario);
        } catch (EntityNotFoundException missing) {
            return new Standing(ScenarioStatus.OUTDATED, when);
        }
        return new Standing(matches(version, current, evaluation.snapshot(), loaded.graphs) ? ScenarioStatus.UP_TO_DATE : ScenarioStatus.OUTDATED, when);
    }

    /**
     * The same evaluations, each saying whether it still matches the scenario, so one of them can be chosen knowing it.
     * The scenario's current inputs are frozen once, however long the history is. {@code upToDate} stays {@code null} when
     * the scenario cannot be checked for a reason that is not about its data: the history is listed either way.
     */
    public List<EvaluationDTO> withStanding(Version version, Scenario scenario, List<EvaluationDTO> list) {
        if (list.isEmpty()) return list;
        try {
            Optional<Current> current = current(version, () -> economics.configuration(scenario), null);
            return list.stream()
                    .map(e -> e.withUpToDate(current.map(now -> matches(now, e.snapshot())).orElse(false)))
                    .toList();
        } catch (RuntimeException unexpected) {
            logUnexpected(unexpected, version, scenario);
            return list;
        }
    }

    /** True when the snapshot was simulated on this scenario's current configuration and its version's physical model. */
    public boolean isUpToDate(Version version, Scenario scenario, EvaluationDTO.Snapshot snapshot) {
        return isUpToDate(version, scenario, snapshot, () -> economics.configuration(scenario), null);
    }

    private boolean isUpToDate(Version version, Scenario scenario, EvaluationDTO.Snapshot snapshot,
                               java.util.function.Supplier<EconomicConfiguration> configuration, Map<UUID, CanonicalGraph> graphs) {
        if (snapshot == null || snapshot.configuration() == null || snapshot.physicalNodes() == null) return false;
        try {
            return matches(version, configuration.get(), snapshot, graphs);
        } catch (EntityNotFoundException invalid) {
            logger.debug("Scenario {} cannot be checked against its latest simulation: {}", scenario.getId(), invalid.getMessage());
            return false;
        } catch (RuntimeException unexpected) {
            logUnexpected(unexpected, version, scenario);
            return false;
        }
    }

    /** True when the snapshot was simulated on the scenario's current configuration and physical model. */
    public boolean isUpToDate(Version version, EvaluationDTO.Snapshot snapshot) {
        if (snapshot == null || snapshot.configuration() == null || snapshot.physicalNodes() == null) return false;
        try {
            return matches(version, economics.configuration(version.getId()), snapshot, null);
        } catch (EntityNotFoundException invalid) {
            // No configuration: the old result cannot stand for the scenario.
            logger.debug("Scenario of version {} cannot be checked against its latest simulation: {}", version.getId(), invalid.getMessage());
            return false;
        }
    }

    /** What a simulation made now would freeze, in the form the snapshots are compared in. */
    private record Current(JsonNode configuration, JsonNode nodes, JsonNode connections) {}

    private boolean matches(Version version, EconomicConfiguration current, EvaluationDTO.Snapshot snapshot, Map<UUID, CanonicalGraph> graphs) {
        if (snapshot == null || snapshot.configuration() == null || snapshot.physicalNodes() == null) return false;
        return current(version, () -> current, graphs).map(now -> matches(now, snapshot)).orElse(false);
    }

    private boolean matches(Current now, EvaluationDTO.Snapshot snapshot) {
        if (snapshot == null || snapshot.configuration() == null || snapshot.physicalNodes() == null) return false;
        return canonical(snapshot.configuration()).equals(now.configuration())
                && canonical(snapshot.physicalNodes()).equals(now.nodes())
                && canonical(snapshot.physicalConnections()).equals(now.connections());
    }

    /** A version's nodes and connections in the form the snapshots are compared in: the same for all its scenarios. */
    private record CanonicalGraph(JsonNode nodes, JsonNode connections) {}

    /**
     * Empty when the current inputs cannot be frozen: no old result can stand for the scenario. {@code graphs}, when given,
     * keeps the canonical nodes and connections of each version so the scenarios of one version do not each rebuild them.
     */
    private Optional<Current> current(Version version, java.util.function.Supplier<EconomicConfiguration> loader,
                                      Map<UUID, CanonicalGraph> graphs) {
        try {
            EconomicConfiguration configuration = loader.get();
            var input = codec.freeze(version, configuration, 1, 0);
            java.util.function.Supplier<CanonicalGraph> graph = () ->
                    new CanonicalGraph(canonical(codec.displayNodes(input)), canonical(input.connections()));
            CanonicalGraph shared = graphs == null ? graph.get() : graphs.computeIfAbsent(version.getId(), id -> graph.get());
            return Optional.of(new Current(canonical(configuration), shared.nodes(), shared.connections()));
        } catch (InvalidSimulationGraphException broken) {
            logger.warn("Version {} cannot be checked against a simulation: {} (cause: {})", version.getId(),
                    broken.getMessage(), broken.getCause() == null ? "none" : broken.getCause().getClass().getSimpleName());
            return Optional.empty();
        } catch (EntityNotFoundException | IllegalArgumentException invalid) {
            // No configuration, or one the simulator rejects: the old result cannot stand for the scenario.
            logger.debug("Version {} cannot be checked against a simulation: {}", version.getId(), invalid.getMessage());
            return Optional.empty();
        }
    }

    private ComparableScenarioDTO describe(Project project, Version version, Scenario scenario, Readiness readiness,
                                           boolean canSimulate, Loaded loaded) {
        Optional<EconomicEvaluation> latest = Optional.ofNullable(loaded.latestEvaluation.get(scenario.getId()));
        Optional<LatestJob> lastJob = Optional.ofNullable(loaded.latestJob.get(scenario.getId()));
        boolean running = lastJob.map(job -> job.status() == EconomicJobStatus.QUEUED
                || job.status() == EconomicJobStatus.RUNNING).orElse(false);

        EvaluationDTO evaluation = latest.map(economics::evaluationDto).orElse(null);
        ScenarioStatus status = running ? ScenarioStatus.SIMULATING
                : evaluation == null ? ScenarioStatus.NEVER_SIMULATED
                : isUpToDate(version, scenario, evaluation.snapshot(), () -> loaded.configuration(scenario), loaded.graphs) ? ScenarioStatus.UP_TO_DATE
                : ScenarioStatus.OUTDATED;

        // Show the job while it runs, or when it failed after the result the comparison would use.
        SimulationJob job = lastJob.filter(j -> running || (j.status() != EconomicJobStatus.COMPLETED
                        && (evaluation == null || j.createdAt() == null || j.createdAt().isAfter(evaluation.createdAt()))))
                .map(j -> new SimulationJob(j.id(), j.status().name(), j.completedRounds(), j.rounds(), j.errorMessage()))
                .orElse(null);

        EvaluationDTO.Snapshot snapshot = evaluation == null ? null : evaluation.snapshot();
        boolean probabilistic = snapshot != null && (snapshot.schemaVersion() >= 3 || snapshot.summary() != null);
        return new ComparableScenarioDTO(project.getId(), project.getName(), version.getId(), version.getName(),
                scenario.getId(), scenario.getName(), scenario.isDefaultScenario(), status,
                evaluation == null ? null : evaluation.id(), evaluation == null ? null : evaluation.createdAt(),
                snapshot == null ? null : probabilistic ? EvaluationMode.PROBABILISTIC : EvaluationMode.DETERMINISTIC,
                snapshot == null || snapshot.simulation() == null ? null : snapshot.simulation().rounds(),
                readiness.ready(), readiness.errors(), canSimulate, job, loaded.configured(scenario.getId()),
                loaded.pending.contains(scenario.getId()));
    }

    /**
     * What checking a set of scenarios reads, loaded once for all of them: their stored configurations (parsed once each),
     * which have a draft or a job in progress, their newest evaluation and job, and the canonical graph of each version.
     */
    private final class Loaded {
        private final Map<UUID, EconomicConfigurationEntity> stored = new HashMap<>();
        private final Map<UUID, EconomicConfiguration> parsed = new HashMap<>();
        final Set<UUID> pending = new HashSet<>();
        final Set<UUID> running = new HashSet<>();
        final Map<UUID, EconomicEvaluation> latestEvaluation = new HashMap<>();
        final Map<UUID, LatestJob> latestJob = new HashMap<>();
        final Map<UUID, CanonicalGraph> graphs = new HashMap<>();

        Loaded(Collection<UUID> ids) {
            if (ids.isEmpty()) return;
            configurations.findByScenarioIdIn(ids).forEach(c -> stored.put(c.getScenario().getId(), c));
            pending.addAll(scenarioDrafts.scenarioIdsWithDraft(ids));
            pending.addAll(legacyDrafts.scenarioIdsWithDraft(ids));
            running.addAll(jobs.scenarioIdsWithJobIn(ids, List.of(EconomicJobStatus.QUEUED, EconomicJobStatus.RUNNING)));
            evaluations.findLatestByScenarioIdIn(ids).forEach(e -> latestEvaluation.putIfAbsent(e.getScenario().getId(), e));
            jobs.findLatestByScenarioIdIn(ids).forEach(j -> latestJob.putIfAbsent(j.scenarioId(), j));
        }

        boolean configured(UUID scenarioId) {
            return stored.containsKey(scenarioId);
        }

        /** The published configuration, as {@code EconomicService.configuration(scenario)} reads it, parsed once. */
        EconomicConfiguration configuration(Scenario scenario) {
            EconomicConfiguration known = parsed.get(scenario.getId());
            if (known != null) return known;
            EconomicConfigurationEntity entity = stored.get(scenario.getId());
            if (entity == null) throw new EntityNotFoundException("Economic configuration not found");
            try {
                known = mapper.readValue(entity.getConfigurationJson(), EconomicConfiguration.class);
            } catch (JsonProcessingException error) {
                throw new IllegalStateException("Cannot read economic snapshot", error);
            }
            parsed.put(scenario.getId(), known);
            return known;
        }
    }

    /** JSON text round trip, then volatile keys dropped and arrays of entities sorted by id. */
    private JsonNode canonical(Object value) {
        try {
            JsonNode tree = mapper.readTree(mapper.writeValueAsString(value));
            return normalize(tree);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Cannot compare scenario inputs", error);
        }
    }

    private JsonNode normalize(JsonNode node) {
        if (node instanceof ObjectNode object) {
            ObjectNode copy = mapper.createObjectNode();
            object.fieldNames().forEachRemaining(name -> {
                if (!IGNORED_KEYS.contains(name)) copy.set(name, normalize(object.get(name)));
            });
            return copy;
        }
        if (node instanceof ArrayNode array) {
            List<JsonNode> items = new ArrayList<>();
            array.forEach(item -> items.add(normalize(item)));
            // Snapshot lists come from bags with no guaranteed order: compare entities as sets.
            if (items.stream().allMatch(item -> item.hasNonNull("id"))) {
                items.sort(Comparator.comparing(item -> item.get("id").asText()));
            }
            ArrayNode copy = mapper.createArrayNode();
            items.forEach(copy::add);
            return copy;
        }
        return node;
    }
}
