package org.enerscope.comparison.dto;

import java.math.BigDecimal;

/**
 * Physical totals of one node over the whole horizon, in raw simulator units (mean over rounds if probabilistic).
 *
 * <p>{@code capacity} is the most the node could have taken in over the horizon (its hourly capacity added over the
 * hours it operated) and {@code capacityUse} is {@code input / capacity}: the share of that capacity it used, both
 * means over the rounds — the same way the loss share is losses over input. Both are {@code null} for node types
 * without a throughput limit (wells, carriers, terminals, consumptions) and for simulations saved before the
 * capacity was recorded; {@code capacityUse} is also {@code null} when {@code capacity} is zero (the node never
 * operated, or its capacity is zero). Informative only: no economic result depends on them.</p>
 */
public record NodeFlowDTO(BigDecimal input,
                          BigDecimal output,
                          BigDecimal exported,
                          BigDecimal losses,
                          BigDecimal operatingHours,
                          BigDecimal events,
                          BigDecimal capacity,
                          BigDecimal capacityUse) {

    /** Flows without capacity data, as for node types without a throughput limit. */
    public NodeFlowDTO(BigDecimal input, BigDecimal output, BigDecimal exported, BigDecimal losses,
                       BigDecimal operatingHours, BigDecimal events) {
        this(input, output, exported, losses, operatingHours, events, null, null);
    }
}
