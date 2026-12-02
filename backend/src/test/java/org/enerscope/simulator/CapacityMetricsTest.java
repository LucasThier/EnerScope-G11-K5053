package org.enerscope.simulator;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.enerscope.node.model.*;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.node.model.export.*;
import org.enerscope.node.model.extraction.*;
import org.enerscope.node.model.liquefaction.*;
import org.enerscope.node.model.transportation.*;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The yearly capacity a node could have taken in ({@link AnnualNodeMetrics#capacity()}): recorded only for node types
 * with a real throughput limit, equal to the hourly capacity over the operating hours, and never above the input
 * of a node that limits the chain. Uses the 13-node chain of the local demo (every node type).
 */
class CapacityMetricsTest {

    private final Map<String, BaseNode> byName = new LinkedHashMap<>();

    private <T extends BaseNode> T node(T n, String name) {
        // Fixed ids: the order in which a connection shares gas among its successors follows them.
        ReflectionTestUtils.setField(n, "id", UUID.nameUUIDFromBytes(name.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        n.setName(name);
        n.setLifespanInMonths(240);
        n.setState(NodeStateEnum.RUNNING);
        n.setStartupDate(Instant.parse("2031-01-01T00:00:00Z"));
        byName.put(name, n);
        return n;
    }

    private Well well(String name, float capacity) {
        Well w = node(new Well(), name);
        w.setMaxCollectionCapacity(capacity);
        w.setGasRichness(0.85f);
        return w;
    }

    /** The demo's «Neuquina» chain: two wells feed one line that splits into liquefaction, FLNG and two consumptions. */
    private Simulator demoChain(int years) {
        well("Pozo Norte", 100); well("Pozo Sur", 500);
        var g = node(new GatheringNetwork(), "Red de recolección"); g.setMaxTransportCapacity(2000); g.setLength(15000);
        var t = node(new TreatmentPlant(), "Planta de tratamiento"); t.setMaxTreatmentCapacity(2000); t.setIntermediateStorage(100);
        var c = node(new CompressingPlant(), "Planta compresora"); c.setMaxCompressionCapacity(2000); c.setProcessWaste(0.01f);
        var p = node(new Pipeline(), "Gasoducto troncal"); p.setMaxFlowCapacity(2000); p.setLength(120); p.setLossPerKm(0.001f);
        var e = node(new PipelineConnection(), "Empalme"); e.setTransferCapacity(2000); e.setOutputPriority(1);
        var gl = node(new GroundBasedLiquefactionPlant(), "Licuefacción en tierra");
        gl.setMaxProcessingCapacity(500f); gl.setMTPARatio(1f); gl.setIntermediateStorage(100f); gl.setGasConsumption(0f);
        var st = node(new SeaportTerminal(), "Terminal portuaria"); st.setIntermediateStorage(1000); st.setPortDepth(15); st.setShipCapacity(100);
        var f = node(new FLNGUnit(), "Unidad FLNG");
        f.setMaxProcessingCapacity(500); f.setMTPARatio(1); f.setIntermediateStorage(100); f.setVesselDepth(20); f.setShipCapacity(100);
        var b = node(new LNGCarrier(), "Buque metanero"); b.setExportFrequency(30); b.setShipCapacity(100); b.setFullLoadTime(1); b.setTimeToDestination(10);
        var ic = node(new InternalConsumption(), "Consumo interno");
        ic.setConsumptionSummer(50); ic.setConsumptionAutumn(60); ic.setConsumptionWinter(80); ic.setConsumptionSpring(60);
        var in = node(new IndustrialConsumption(), "Consumo industrial"); in.setConsumption(100);
        String[][] pairs = {
                {"Pozo Norte", "Red de recolección"}, {"Pozo Sur", "Red de recolección"},
                {"Red de recolección", "Planta de tratamiento"}, {"Planta de tratamiento", "Planta compresora"},
                {"Planta compresora", "Gasoducto troncal"}, {"Gasoducto troncal", "Empalme"},
                {"Empalme", "Licuefacción en tierra"}, {"Licuefacción en tierra", "Terminal portuaria"},
                {"Empalme", "Unidad FLNG"}, {"Unidad FLNG", "Buque metanero"},
                {"Empalme", "Consumo interno"}, {"Empalme", "Consumo industrial"}};
        List<NodeConnection> edges = new ArrayList<>();
        for (String[] pair : pairs)
            edges.add(new NodeConnection(UUID.randomUUID(), byName.get(pair[0]).getId(), byName.get(pair[1]).getId()));
        Simulator simulator = new Simulator(new Version("demo", null, new ArrayList<>(byName.values()), edges,
                List.of(), List.of(), List.of()), 2031, 7L, List.of());
        simulator.simulate(years);
        return simulator;
    }

    private List<AnnualNodeMetrics> yearsOf(Simulator simulator, String name) {
        UUID id = byName.get(name).getId();
        return simulator.getAnnualMetrics().stream().filter(m -> m.nodeId().equals(id)).toList();
    }

    @Test
    void capacityIsRecordedOnlyForNodeTypesWithAThroughputLimit() {
        Simulator simulator = demoChain(2);

        for (String limited : List.of("Red de recolección", "Planta de tratamiento", "Planta compresora",
                "Gasoducto troncal", "Empalme", "Licuefacción en tierra", "Unidad FLNG")) {
            for (AnnualNodeMetrics year : yearsOf(simulator, limited)) {
                assertNotNull(year.capacity(), limited);
                assertTrue(year.capacity().signum() > 0, limited);
            }
        }
        for (String unlimited : List.of("Pozo Norte", "Pozo Sur", "Terminal portuaria", "Buque metanero",
                "Consumo interno", "Consumo industrial")) {
            for (AnnualNodeMetrics year : yearsOf(simulator, unlimited)) assertNull(year.capacity(), unlimited);
        }
    }

    @Test
    void capacityIsTheHourlyCapacityOverTheOperatingHoursAndBoundsTheInput() {
        Simulator simulator = demoChain(2);

        Map<String, Integer> hourly = Map.of("Red de recolección", 2000, "Planta compresora", 2000,
                "Gasoducto troncal", 2000, "Empalme", 2000, "Licuefacción en tierra", 500, "Unidad FLNG", 500);
        hourly.forEach((name, perHour) -> {
            for (AnnualNodeMetrics year : yearsOf(simulator, name)) {
                assertEquals(0, BigDecimal.valueOf(perHour).multiply(year.operatingHours()).compareTo(year.capacity()), name);
                // A node never takes in more per hour than its capacity.
                assertTrue(year.input().compareTo(year.capacity()) <= 0, name);
            }
        });
    }

    @Test
    void aBottleneckUsesAllItsCapacity() {
        Well w = well("Pozo", 1000);
        GatheringNetwork g = node(new GatheringNetwork(), "Red");
        g.setMaxTransportCapacity(150);
        IndustrialConsumption sink = node(new IndustrialConsumption(), "Consumo");
        sink.setConsumption(1000);
        Simulator simulator = new Simulator(new Version("bottleneck", null, List.of(w, g, sink),
                List.of(new NodeConnection(UUID.randomUUID(), w.getId(), g.getId()),
                        new NodeConnection(UUID.randomUUID(), g.getId(), sink.getId())),
                List.of(), List.of(), List.of()), 2031, 7L, List.of());
        simulator.simulate(1);

        AnnualNodeMetrics year = yearsOf(simulator, "Red").getFirst();
        assertEquals(0, year.input().compareTo(year.capacity()), year.input() + " vs " + year.capacity());
    }

    @Test
    void maintenanceHoursDoNotCountAsCapacity() {
        Well w = well("Pozo", 100);
        GatheringNetwork g = node(new GatheringNetwork(), "Red");
        g.setMaxTransportCapacity(150);
        g.setMaintenanceIntervalInDays(30);
        g.setMaintenanceDuration(24);
        IndustrialConsumption sink = node(new IndustrialConsumption(), "Consumo");
        sink.setConsumption(1000);
        Simulator simulator = new Simulator(new Version("maintenance", null, List.of(w, g, sink),
                List.of(new NodeConnection(UUID.randomUUID(), w.getId(), g.getId()),
                        new NodeConnection(UUID.randomUUID(), g.getId(), sink.getId())),
                List.of(), List.of(), List.of()), 2031, 7L, List.of());
        simulator.simulate(1);

        AnnualNodeMetrics year = yearsOf(simulator, "Red").getFirst();
        assertTrue(year.operatingHours().intValueExact() < Simulator.HOURS_PER_YEAR);
        assertEquals(0, BigDecimal.valueOf(150).multiply(year.operatingHours()).compareTo(year.capacity()));
    }

    @Test
    void aLimitedNodeOutsideItsCalendarHasZeroCapacityRatherThanNone() {
        Well w = well("Pozo", 100);
        GatheringNetwork g = node(new GatheringNetwork(), "Red");
        g.setMaxTransportCapacity(150);
        g.setStartupDate(Instant.parse("2032-01-01T00:00:00Z"));
        Simulator simulator = new Simulator(new Version("late", null, List.of(w, g),
                List.of(new NodeConnection(UUID.randomUUID(), w.getId(), g.getId())),
                List.of(), List.of(), List.of()), 2031, 7L, List.of());
        simulator.simulate(2);

        List<AnnualNodeMetrics> years = yearsOf(simulator, "Red");
        assertEquals(0, BigDecimal.ZERO.compareTo(years.get(0).capacity()));
        assertEquals(0, BigDecimal.valueOf(150L * Simulator.HOURS_PER_YEAR).compareTo(years.get(1).capacity()));
    }

    @Test
    void theRoundResultKeepsTheSameMaximumAsTheAnnualCapacity() {
        Simulator simulator = demoChain(1);
        UUID pipeline = byName.get("Gasoducto troncal").getId();
        ResultPerNode result = simulator.getResult().getResultPerNodes().stream()
                .filter(r -> r.getNodeID().equals(pipeline)).findFirst().orElseThrow();

        assertEquals(yearsOf(simulator, "Gasoducto troncal").getFirst().capacity().doubleValue(),
                result.getMaxPossibleProduced(), 1e-6 * result.getMaxPossibleProduced());
    }
}
