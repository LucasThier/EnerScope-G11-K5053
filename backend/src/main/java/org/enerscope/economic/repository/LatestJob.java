package org.enerscope.economic.repository;

import java.time.Instant;
import java.util.UUID;
import org.enerscope.economic.model.enums.EconomicJobStatus;

/**
 * The few fields of a scenario's newest simulation job that a listing shows. A projection on purpose: the job entity also
 * carries {@code input_json}, the whole frozen graph, which a list never needs.
 */
public record LatestJob(UUID id, UUID scenarioId, EconomicJobStatus status, int completedRounds, int rounds,
                        String errorMessage, Instant createdAt) {}
