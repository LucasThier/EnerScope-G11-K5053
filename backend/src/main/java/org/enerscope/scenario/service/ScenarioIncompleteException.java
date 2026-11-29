package org.enerscope.scenario.service;

import java.util.List;
import org.enerscope.scenario.dto.ReadinessIssue;

/**
 * A simulation was requested for a scenario whose configuration still misses something that blocks it (HTTP 400 with
 * the stable code {@link #CODE} and {@code data.missing}). Saving never raises it: a save with configuration items missing stays a draft, and one with only node items missing
 * ({@code fixIn: NODE}) is published and reported.
 */
public class ScenarioIncompleteException extends RuntimeException {

    public static final String CODE = "SCENARIO_INCOMPLETE";

    private final transient List<ReadinessIssue> missing;

    public ScenarioIncompleteException(List<ReadinessIssue> missing) {
        super("La configuración del escenario está incompleta: completá los datos faltantes antes de simular.");
        this.missing = List.copyOf(missing);
    }

    public List<ReadinessIssue> getMissing() {
        return missing;
    }
}
