package org.enerscope.economic.dto;

import java.time.Instant;
import java.util.*;
import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import org.enerscope.economic.model.results.SimulationMetadata;
import org.enerscope.economic.model.results.ProbabilisticSummary;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.model.results.EconomicResult;
import org.enerscope.simulator.AnnualNodeMetrics;

/**
 * A saved simulation.
 *
 * @param upToDate only in a scenario's evaluation list: the snapshot still matches the scenario and its version's nodes.
 *                 Absent from the JSON anywhere else.
 */
public record EvaluationDTO(UUID id, Instant createdAt, Snapshot snapshot,
                            @JsonInclude(JsonInclude.Include.NON_NULL) Boolean upToDate) {
    public EvaluationDTO(UUID id, Instant createdAt, Snapshot snapshot) {
        this(id, createdAt, snapshot, null);
    }

    public EvaluationDTO withUpToDate(boolean value) {
        return new EvaluationDTO(id, createdAt, snapshot, value);
    }

    public record Snapshot(int schemaVersion,
                           EconomicConfiguration configuration,
                           JsonNode physicalNodes,
                           JsonNode physicalConnections,
                           List<AnnualNodeMetrics> rawMetrics,
                           EconomicResult result,
                           SimulationMetadata simulation,
                           ProbabilisticSummary summary) {

        public Snapshot(int schemaVersion, EconomicConfiguration configuration, JsonNode physicalNodes,
                JsonNode physicalConnections, List<AnnualNodeMetrics> rawMetrics, EconomicResult result) {
            this(schemaVersion, configuration, physicalNodes, physicalConnections, rawMetrics, result, null, null);
        }
    }
}
