package org.enerscope.version.service;

public class CsvImportPartialFailureException extends RuntimeException {
    public CsvImportPartialFailureException(String message, Throwable cause) {
        super(message, cause);
    }
}
