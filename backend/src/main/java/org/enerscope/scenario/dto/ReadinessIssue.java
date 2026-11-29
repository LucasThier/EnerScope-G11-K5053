package org.enerscope.scenario.dto;

/**
 * One thing missing or worth noticing in a scenario's economic configuration.
 *
 * @param section  the configuration section it belongs to, with the screen's identifiers: {@code General},
 *                 {@code Inversion}, {@code Ingresos}, {@code Costos}, {@code Impuestos}
 * @param path     where it is, for marking the field: a top-level field ({@code wacc}), {@code rules.<id>.<field>},
 *                 {@code assets.<id>.<field>}, or a whole collection ({@code rules}, {@code assets}, {@code draft},
 *                 {@code configuration})
 * @param message  what to do, in Spanish, for the screen
 * @param severity {@code ERROR} blocks the simulation; {@code WARNING} only informs
 * @param fixIn    where it is corrected: {@code CONFIGURATION} (the scenario's economic configuration; a blocking one
 *                 keeps the save as the draft) or {@code NODE} (a node of the version, e.g. its useful life or start-up
 *                 date; it never keeps the save as a draft, and it stops blocking as soon as the node is corrected)
 */
public record ReadinessIssue(String section, String path, String message, Severity severity, FixIn fixIn) {

    public enum Severity { ERROR, WARNING }

    public enum FixIn { CONFIGURATION, NODE }

    public static ReadinessIssue error(String section, String path, String message) {
        return new ReadinessIssue(section, path, message, Severity.ERROR, FixIn.CONFIGURATION);
    }

    public static ReadinessIssue warning(String section, String path, String message) {
        return new ReadinessIssue(section, path, message, Severity.WARNING, FixIn.CONFIGURATION);
    }

    /** A blocking item that is corrected on a node of the version, not in the scenario's configuration. */
    public static ReadinessIssue nodeError(String section, String path, String message) {
        return new ReadinessIssue(section, path, message, Severity.ERROR, FixIn.NODE);
    }

    public boolean blocking() {
        return severity == Severity.ERROR;
    }

    /** Whether it is corrected on a node of the version (it does not keep a save as the draft). */
    public boolean fixedOnNode() {
        return fixIn == FixIn.NODE;
    }
}
