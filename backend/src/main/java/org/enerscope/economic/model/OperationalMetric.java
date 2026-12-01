package org.enerscope.economic.model;

import java.math.BigDecimal;
import java.util.UUID;
import org.enerscope.economic.model.enums.*;

public record OperationalMetric(UUID nodeId,
                                int year,
                                Driver metric,
                                String unit,
                                BigDecimal quantity,
        @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) java.util.Map<String, BigDecimal> distribution) {
    public OperationalMetric(UUID nodeId,
                                int year,
                                Driver metric,
                                String unit,
                                BigDecimal quantity) {
        this(nodeId, year, metric, unit, quantity, null);
    }
}
