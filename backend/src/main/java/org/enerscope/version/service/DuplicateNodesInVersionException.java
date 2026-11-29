package org.enerscope.version.service;

import java.util.List;

/**
 * A node CSV import whose NODE rows repeat nodes the version already shows (same name, ignoring case and extra
 * spaces, and same type), sent without {@code allowDuplicates=true}. Nothing is imported. Answered as HTTP 409 with
 * {@link #CODE} and the repeats in the response's {@code data}, so a client can ask and resend.
 */
public class DuplicateNodesInVersionException extends RuntimeException {

    /** Stable error code the clients match on; never translate or rename it. */
    public static final String CODE = "DUPLICATE_NODES_IN_VERSION";
    /** How many names the response lists. */
    public static final int MAX_LISTED_NAMES = 5;

    private final int duplicateCount;
    private final List<String> duplicateNames;

    /**
     * @param duplicateCount NODE rows of the file that repeat a visible node of the version
     * @param names          those rows' names as the file writes them, without repeats, in file order (any length)
     */
    public DuplicateNodesInVersionException(int duplicateCount, List<String> names) {
        super(message(duplicateCount, names));
        this.duplicateCount = duplicateCount;
        this.duplicateNames = List.copyOf(names.subList(0, Math.min(names.size(), MAX_LISTED_NAMES)));
    }

    public int getDuplicateCount() {
        return duplicateCount;
    }

    /** At most {@link #MAX_LISTED_NAMES} names. */
    public List<String> getDuplicateNames() {
        return duplicateNames;
    }

    private static String message(int count, List<String> names) {
        List<String> shown = names.subList(0, Math.min(names.size(), MAX_LISTED_NAMES)).stream()
                .map(name -> "«" + name + "»")
                .toList();
        String listed = String.join(", ", shown);
        if (names.size() > shown.size()) {
            listed += " y " + (names.size() - shown.size()) + " más";
        }
        String rows = count == 1
                ? "1 nodo del archivo ya existe"
                : count + " nodos del archivo ya existen";
        return rows + " en la versión con el mismo nombre y tipo: " + listed + ". No se importó nada. "
                + "Para importarlos igual y dejar copias, repetí el pedido con allowDuplicates=true.";
    }
}
