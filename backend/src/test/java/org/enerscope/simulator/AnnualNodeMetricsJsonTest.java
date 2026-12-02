package org.enerscope.simulator;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** Saved simulations keep their annual metrics as JSON text: the capacity field must not break older snapshots. */
class AnnualNodeMetricsJsonTest {

    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();

    @Test
    void aSnapshotSavedBeforeTheCapacityExistedReadsWithoutCapacity() throws Exception {
        String saved = "{\"nodeId\":\"11111111-1111-1111-1111-111111111111\",\"period\":1,\"input\":10,\"output\":9,"
                + "\"exported\":0,\"losses\":1,\"operatingHours\":8760,\"events\":0,\"detail\":null}";

        AnnualNodeMetrics metric = mapper.readValue(saved, AnnualNodeMetrics.class);

        assertNull(metric.capacity());
        assertEquals(0, new BigDecimal("9").compareTo(metric.output()));
    }

    @Test
    void theCapacityRoundTripsAndIsLeftOutWhenTheNodeHasNone() throws Exception {
        UUID id = UUID.randomUUID();
        var limited = new AnnualNodeMetrics(id, 1, BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.TEN, BigDecimal.ZERO, null, new BigDecimal("17520"));
        var unlimited = new AnnualNodeMetrics(id, 1, BigDecimal.ONE, BigDecimal.ONE, BigDecimal.ZERO, BigDecimal.ZERO,
                BigDecimal.TEN, BigDecimal.ZERO);

        String json = mapper.writeValueAsString(limited);
        assertEquals(0, new BigDecimal("17520").compareTo(mapper.readValue(json, AnnualNodeMetrics.class).capacity()));
        assertFalse(mapper.writeValueAsString(unlimited).contains("capacity"));
    }
}
