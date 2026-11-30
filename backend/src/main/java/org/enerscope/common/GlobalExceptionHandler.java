package org.enerscope.common;

import org.enerscope.logging.AppLogger;
import org.enerscope.scenario.service.ScenarioConflictException;
import org.enerscope.scenario.service.ScenarioIncompleteException;
import org.enerscope.scenario.service.ScenarioRuleConflictException;
import org.enerscope.version.service.DuplicateNodesInVersionException;
import org.enerscope.version.service.InvalidConnectionException;
import org.enerscope.version.service.VersionHasPendingConflictsException;
import org.enerscope.version.service.VersionHasResultsException;
import org.enerscope.util.ApiResponse;
import org.enerscope.util.Responses;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import com.fasterxml.jackson.databind.JsonMappingException;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;

import java.util.Arrays;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@ControllerAdvice
public class GlobalExceptionHandler {

    private final AppLogger logger;

    public GlobalExceptionHandler(AppLogger logger) {
        this.logger = logger;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiResponse<Map<String, String>>> handleValidation(MethodArgumentNotValidException ex) {
        Map<String, String> errors = ex.getBindingResult().getFieldErrors().stream()
                .collect(Collectors.toMap(
                        FieldError::getField,
                        e -> e.getDefaultMessage() != null ? e.getDefaultMessage() : "Invalid value",
                        (m1, m2) -> m1));
        return Responses.badRequest("Validation error", errors);
    }

    @ExceptionHandler(UnauthorizedException.class)
    public ResponseEntity<ApiResponse<Void>> handleUnauthorized(UnauthorizedException ex) {
        return Responses.unauthorized(ex.getMessage());
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<ApiResponse<Void>> handleForbidden(ForbiddenException ex) {
        return Responses.forbidden(ex.getMessage());
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiResponse<Void>> handleIllegalArg(IllegalArgumentException ex) {
        return Responses.badRequest(ex.getMessage());
    }

    /** A stored graph the simulator cannot process: the caller gets the reason, the log keeps what failed. */
    @ExceptionHandler(org.enerscope.simulator.InvalidSimulationGraphException.class)
    public ResponseEntity<ApiResponse<Void>> handleInvalidSimulationGraph(
            org.enerscope.simulator.InvalidSimulationGraphException ex) {
        logger.warn("Rejected a simulation: {} (cause: {})", ex.getMessage(),
                ex.getCause() == null ? "none" : ex.getCause().getClass().getSimpleName());
        return Responses.badRequest(ex.getMessage());
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleNotFound() {
        return Responses.notFound("Resource not found");
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ApiResponse<Void>> handleMethodNotAllowed() {
        return Responses.badRequest("Method not allowed");
    }

    @ExceptionHandler(org.springframework.web.bind.MissingRequestHeaderException.class)
    public ResponseEntity<ApiResponse<Void>> handleMissingHeader(org.springframework.web.bind.MissingRequestHeaderException ex) {
        return Responses.badRequest("Missing required header: " + ex.getHeaderName());
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    public ResponseEntity<ApiResponse<Void>> handleTypeMismatch(MethodArgumentTypeMismatchException ex) {
        return Responses.badRequest("Invalid argument for parameter '" + ex.getName() + "'");
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ApiResponse<Void>> handleMissingRequestPart(MissingServletRequestPartException ex) {
        return Responses.badRequest("Required multipart field '" + ex.getRequestPartName() + "' is missing");
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Void>> handleMaxUploadSizeExceeded(MaxUploadSizeExceededException ex) {
        logger.warn("Rejected multipart request that exceeded the configured upload limit");
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(ApiResponse.error("Uploaded file exceeds the maximum allowed size"));
    }

    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ApiResponse<Void>> handleMalformedMultipart(MultipartException ex) {
        return Responses.badRequest("Malformed multipart request");
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> handleUnreadableBody(HttpMessageNotReadableException ex) {
        Throwable cause = ex.getCause();

        if (cause instanceof InvalidFormatException ife) {
            String field = ife.getPath().stream()
                    .map(JsonMappingException.Reference::getFieldName)
                    .filter(Objects::nonNull)
                    .collect(Collectors.joining("."));

            Class<?> targetType = ife.getTargetType();
            String message;

            if (targetType.isEnum()) {
                String validValues = Arrays.stream(targetType.getEnumConstants())
                        .map(Object::toString)
                        .collect(Collectors.joining(", "));
                message = "Invalid value '%s' for field '%s'. Allowed values: [%s]"
                        .formatted(ife.getValue(), field, validValues);
            } else {
                message = "Invalid value '%s' for field '%s'. Expected type: %s"
                        .formatted(ife.getValue(), field, targetType.getSimpleName());
            }

            return Responses.badRequest(message);
        }

        return Responses.badRequest("Malformed request body");
    }

    @ExceptionHandler(VersionNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleVersionNotFound(VersionNotFoundException ex) {
        return ResponseEntity
                .status(HttpStatus.NOT_FOUND)
                .body(ApiResponse.error(ex.getMessage()));
    }

    @ExceptionHandler(EntityNotFoundException.class)
    public ResponseEntity<ApiResponse<Void>> handleEntityNotFound(EntityNotFoundException ex) {
        return ResponseEntity
                .status(HttpStatus.NOT_FOUND)
                .body(ApiResponse.error(ex.getMessage()));
    }

    @ExceptionHandler(ScenarioConflictException.class)
    public ResponseEntity<ApiResponse<Void>> handleScenarioConflict(ScenarioConflictException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(ex.getMessage()));
    }

    @ExceptionHandler(VersionHasResultsException.class)
    public ResponseEntity<ApiResponse<Void>> handleVersionHasResults(VersionHasResultsException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(ex.getMessage()));
    }

    /** A merge of a version with pending conflicts: 409 with a stable code. */
    @ExceptionHandler(VersionHasPendingConflictsException.class)
    public ResponseEntity<ApiResponse<Map<String, Object>>> handlePendingConflicts(
            VersionHasPendingConflictsException ex) {
        Map<String, Object> data = new java.util.LinkedHashMap<>();
        data.put("code", VersionHasPendingConflictsException.CODE);
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(ex.getMessage(), data));
    }

    /** A connection a version cannot hold: 400 with a stable code, and the CSV record when an import raised it. */
    @ExceptionHandler(InvalidConnectionException.class)
    public ResponseEntity<ApiResponse<Map<String, Object>>> handleInvalidConnection(InvalidConnectionException ex) {
        Map<String, Object> data = new java.util.LinkedHashMap<>();
        data.put("code", ex.getReason().name());
        if (ex.getRecord() != null) {
            data.put("record", ex.getRecord());
        }
        return Responses.badRequest(ex.getMessage(), data);
    }

    /** Repeated nodes in a CSV import: 409 with a stable code and the repeats, so the client can ask and resend. */
    @ExceptionHandler(DuplicateNodesInVersionException.class)
    public ResponseEntity<ApiResponse<Map<String, Object>>> handleDuplicateNodes(DuplicateNodesInVersionException ex) {
        Map<String, Object> data = new java.util.LinkedHashMap<>();
        data.put("code", DuplicateNodesInVersionException.CODE);
        data.put("duplicateCount", ex.getDuplicateCount());
        data.put("duplicateNames", ex.getDuplicateNames());
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(ex.getMessage(), data));
    }

    /** A simulation of a scenario that is not ready: 400 with a stable code and every missing item. */
    @ExceptionHandler(ScenarioIncompleteException.class)
    public ResponseEntity<ApiResponse<Map<String, Object>>> handleScenarioIncomplete(ScenarioIncompleteException ex) {
        Map<String, Object> data = new java.util.LinkedHashMap<>();
        data.put("code", ScenarioIncompleteException.CODE);
        data.put("missing", ex.getMissing());
        return Responses.badRequest(ex.getMessage(), data);
    }

    @ExceptionHandler(ScenarioRuleConflictException.class)
    public ResponseEntity<ApiResponse<Void>> handleScenarioRuleConflict(ScenarioRuleConflictException ex) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(ApiResponse.error(ex.getMessage()));
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> handleAny(Exception ex) {
        logger.error("Unhandled internal error", ex);
        return Responses.serverError("Internal error");
    }

}
