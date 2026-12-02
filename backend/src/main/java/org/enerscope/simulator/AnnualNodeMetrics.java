package org.enerscope.simulator;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.util.UUID;

/**
 * Raw simulator units; conversions are explicit and version-scoped.
 *
 * <p>{@code capacity} is the most the node could have taken in during the year: its hourly capacity added over
 * the hours it operated (maintenance and the hours outside its calendar are not counted). Only nodes with a real
 * throughput limit carry it — gathering networks, treatment plants, compressing plants, pipelines, pipeline
 * connections and liquefaction plants (see {@code SimBaseNode#capacityBound}); it is {@code null} for wells,
 * carriers, terminals and consumptions, and in snapshots saved before the field existed (Jackson reads the
 * missing property as {@code null}). It is informative only: no economic result reads it, so adding it did not
 * change {@link Simulator#CALCULATION_VERSION}.</p>
 */
public record AnnualNodeMetrics(UUID nodeId, int period, BigDecimal input, BigDecimal output,
        BigDecimal exported, BigDecimal losses, BigDecimal operatingHours, BigDecimal events, java.util.Map<String, Double> detail,
        @JsonInclude(JsonInclude.Include.NON_NULL) BigDecimal capacity) {
    public AnnualNodeMetrics(UUID nodeId, int period, BigDecimal input, BigDecimal output,
            BigDecimal exported, BigDecimal losses, BigDecimal operatingHours, BigDecimal events) {
        this(nodeId, period, input, output, exported, losses, operatingHours, events, null, null);
    }
}
