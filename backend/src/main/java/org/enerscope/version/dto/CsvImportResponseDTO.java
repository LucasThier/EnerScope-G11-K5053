package org.enerscope.version.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.Instant;
import java.util.List;

/**
 * The node CSV import's answer: the usual {@code ApiResponse} envelope ({@code data} is still the number of imported
 * nodes) plus {@code warnings}, which is left out of the JSON when there is nothing to warn about.
 */
public record CsvImportResponseDTO(
        boolean success,
        String message,
        Integer data,
        Instant timestamp,
        @JsonInclude(JsonInclude.Include.NON_EMPTY) List<ImportWarningDTO> warnings) {

    public static CsvImportResponseDTO ok(String message, int importedCount, List<ImportWarningDTO> warnings) {
        return new CsvImportResponseDTO(true, message, importedCount, Instant.now(), warnings);
    }
}
