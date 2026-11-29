package org.enerscope.version.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

/**
 * Something a CSV import saved but the user should know about. {@code code} is stable (clients match on it);
 * {@code record} is the CSV record number (the header is 1) of the row it refers to, when there is one.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record ImportWarningDTO(String code, String message, Integer record) {

    /** A CONNECTION row joins two node types the editor does not let a person connect. */
    public static final String FORBIDDEN_CONNECTION_PAIR = "FORBIDDEN_CONNECTION_PAIR";
    /** The imported connections form a cycle, which the simulator rejects. */
    public static final String GRAPH_CYCLE = "GRAPH_CYCLE";
}
