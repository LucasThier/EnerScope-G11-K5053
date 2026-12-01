package org.enerscope.scenario.dto;

import java.time.Instant;
import org.enerscope.comparison.model.enums.ScenarioStatus;
import java.util.List;
import java.util.UUID;

/**
 * A scenario of a version: its economic and simulation configuration.
 *
 * @param defaultScenario the one the old {@code /versions/{id}/...} endpoints act on
 * @param configured      a published economic configuration exists
 * @param draftPending    an unpublished draft exists; the scenario cannot be simulated until it is completed or discarded
 * @param status          where its latest simulation stands: {@code UP_TO_DATE}, {@code OUTDATED} (its configuration, or the
 *                        nodes of its version, changed since), {@code NEVER_SIMULATED} or {@code SIMULATING}
 * @param latestEvaluatedAt when its latest simulation was saved; null if it never was
 * @param lastModified      when the scenario last changed: its own data (name, default mark) or its economic
 *                          configuration (published, saved as a draft, or a draft discarded). Display only: neither
 *                          {@code status} nor {@code ready} is derived from it. Node edits do not move it
 * @param ready             its configuration can be simulated now: no {@code ERROR} in {@code readinessErrors}. This is
 *                          the state of the CONFIGURATION, independent of {@code status} (the state of the simulation):
 *                          a scenario can be {@code UP_TO_DATE} and not ready (it no longer meets the rules)
 * @param readinessErrors   what blocks the simulation ({@code severity = ERROR}), with section, path and message
 * @param readinessWarnings what does not block it but is worth noticing ({@code severity = WARNING}), same shape
 */
public record ScenarioDTO(UUID id, UUID versionId, String name, boolean defaultScenario, boolean configured,
                          boolean draftPending, ScenarioStatus status, Instant latestEvaluatedAt,
                          Instant createdAt, Instant lastModified, boolean ready,
                          List<ReadinessIssue> readinessErrors, List<ReadinessIssue> readinessWarnings) {

    /** Compatibility constructor for callers that predate readiness: ready, with nothing reported. */
    public ScenarioDTO(UUID id, UUID versionId, String name, boolean defaultScenario, boolean configured,
                       boolean draftPending, ScenarioStatus status, Instant latestEvaluatedAt,
                       Instant createdAt, Instant lastModified) {
        this(id, versionId, name, defaultScenario, configured, draftPending, status, latestEvaluatedAt, createdAt, lastModified,
                true, List.of(), List.of());
    }
}
