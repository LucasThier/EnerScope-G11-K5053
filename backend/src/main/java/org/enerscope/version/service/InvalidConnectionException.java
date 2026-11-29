package org.enerscope.version.service;

/**
 * A connection that cannot be saved in a version: a node connected to itself, an edge the version already has, or an
 * endpoint that is not one of the version's nodes. Answered as HTTP 400 with the Spanish message and, in the
 * response's {@code data}, the stable {@code code} (plus {@code record} when a CSV import raised it). It is an
 * {@link IllegalArgumentException}, so every caller that already treats one as a rejected write keeps doing so.
 */
public class InvalidConnectionException extends IllegalArgumentException {

    /** The rejection reasons. The names are the API's stable codes: never translate or rename them. */
    public enum Reason {
        CONNECTION_SELF_LOOP("Un nodo no puede conectarse consigo mismo."),
        CONNECTION_DUPLICATE("Esa conexión ya existe."),
        CONNECTION_NODE_NOT_IN_VERSION("Los dos nodos de la conexión deben pertenecer a esta versión.");

        private final String message;

        Reason(String message) {
            this.message = message;
        }

        public String message() {
            return message;
        }
    }

    private final Reason reason;
    private final Integer record;

    public InvalidConnectionException(Reason reason) {
        super(reason.message());
        this.reason = reason;
        this.record = null;
    }

    private InvalidConnectionException(String message, Reason reason, int record, Throwable cause) {
        super(message, cause);
        this.reason = reason;
        this.record = record;
    }

    /** The same rejection, naming the CSV record (the header is record 1) of the CONNECTION row that caused it. */
    InvalidConnectionException atRecord(int csvRecord) {
        return new InvalidConnectionException(
                "Invalid CSV record %d (CONNECTION): %s".formatted(csvRecord, reason.message()),
                reason, csvRecord, this);
    }

    public Reason getReason() {
        return reason;
    }

    /** The CSV record number, or null when the rejection did not come from an import. */
    public Integer getRecord() {
        return record;
    }
}
