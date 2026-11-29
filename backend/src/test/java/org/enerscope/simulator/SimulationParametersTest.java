package org.enerscope.simulator;

import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.NodeConnection;
import org.enerscope.node.model.export.IndustrialConsumption;
import org.enerscope.node.model.extraction.GatheringNetwork;
import org.enerscope.node.model.extraction.Well;
import org.enerscope.node.model.liquefaction.GroundBasedLiquefactionPlant;
import org.enerscope.node.model.transportation.CompressingPlant;
import org.enerscope.node.model.transportation.Pipeline;
import org.enerscope.probabilistic.ConstantValue;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SimulationParametersTest {

    private static <T extends BaseNode> T node(Class<T> type, String name, Consumer<T> config) {
        T node = mock(type);
        when(node.getId()).thenReturn(UUID.randomUUID());
        when(node.getName()).thenReturn(name);
        when(node.getLifespanInMonths()).thenReturn(120);
        when(node.isActive()).thenReturn(true);
        config.accept(node);
        return node;
    }

    private static Pipeline pipeline(float lossPerKm, float length) {
        return node(Pipeline.class, "Gasoducto troncal", p -> {
            when(p.getMaxFlowCapacity()).thenReturn(100f);
            when(p.getLength()).thenReturn(length);
            when(p.getLossPerKm()).thenReturn(lossPerKm);
        });
    }

    private static Version version(List<BaseNode> nodes, List<NodeConnection> connections) {
        Version version = mock(Version.class);
        when(version.getNodeSnapshot()).thenReturn(nodes);
        when(version.getConnectionSnapshot()).thenReturn(connections);
        return version;
    }

    private static NodeConnection connection(BaseNode from, BaseNode to) {
        UUID fromId = from.getId(), toId = to.getId();
        NodeConnection connection = mock(NodeConnection.class);
        when(connection.getFromNodeId()).thenReturn(fromId);
        when(connection.getToNodeId()).thenReturn(toId);
        return connection;
    }

    @Test
    void pipelineTotalLossAboveHundredPercentIsRejectedNamingTheNode() {
        var error = assertThrows(InvalidSimulationGraphException.class,
                () -> SimulationParameters.requireProcessable(pipeline(1f, 120f)));
        assertEquals("Invalid parameter lossPerKm*length = 120 for node 'Gasoducto troncal' (must be between 0 and 100)",
                error.getMessage());
    }

    @Test
    void gatheringNetworkTotalLossAboveHundredPercentIsRejected() {
        GatheringNetwork network = node(GatheringNetwork.class, "Red", g -> {
            when(g.getMaxTransportCapacity()).thenReturn(100f);
            when(g.getLength()).thenReturn(15000f);
            when(g.getLossPerMeter()).thenReturn(0.01f);
        });
        var error = assertThrows(InvalidSimulationGraphException.class,
                () -> SimulationParameters.requireProcessable(network));
        assertEquals("Invalid parameter lossPerMeter*length = 150 for node 'Red' (must be between 0 and 100)",
                error.getMessage());
    }

    @Test
    void compressingPlantCombinedLossAboveHundredPercentIsRejected() {
        CompressingPlant plant = node(CompressingPlant.class, "Compresora", c -> {
            when(c.getMaxCompressionCapacity()).thenReturn(100f);
            when(c.getProcessWaste()).thenReturn(80f);
            when(c.getGasConsumption()).thenReturn(40f);
        });
        var error = assertThrows(InvalidSimulationGraphException.class,
                () -> SimulationParameters.requireProcessable(plant));
        assertTrue(error.getMessage().startsWith("Invalid parameter processWaste+gasConsumption = 120 "));
    }

    @Test
    void negativeCapacityIsRejected() {
        Pipeline pipeline = node(Pipeline.class, "Gasoducto", p -> when(p.getMaxFlowCapacity()).thenReturn(-10f));
        var error = assertThrows(InvalidSimulationGraphException.class,
                () -> SimulationParameters.requireProcessable(pipeline));
        assertEquals("Invalid parameter maxFlowCapacity = -10 for node 'Gasoducto' (must be zero or greater)",
                error.getMessage());
    }

    @Test
    void liquefactionGasConsumptionAboveHundredPercentIsRejected() {
        GroundBasedLiquefactionPlant plant = node(GroundBasedLiquefactionPlant.class, "Licuefacción", l -> {
            when(l.getMaxProcessingCapacity()).thenReturn(100f);
            when(l.getMTPARatio()).thenReturn(80f);
            when(l.getIntermediateStorage()).thenReturn(100f);
            when(l.getGasConsumption()).thenReturn(101f);
        });
        assertThrows(InvalidSimulationGraphException.class, () -> SimulationParameters.requireProcessable(plant));
    }

    @Test
    void valuesWithinRangeAreAccepted() {
        assertDoesNotThrow(() -> SimulationParameters.requireProcessable(pipeline(0.001f, 120f)));
        assertDoesNotThrow(() -> SimulationParameters.requireProcessable(pipeline(0f, 0f)));
        assertDoesNotThrow(() -> SimulationParameters.requireProcessable(pipeline(1f, 100f)));
    }

    @Test
    void simulatorRejectsOutOfRangeNodeBeforeSimulating() {
        Well well = node(Well.class, "Pozo", w -> {
            when(w.getMaxCollectionCapacity()).thenReturn(100f);
            when(w.getDeclineCurve()).thenReturn(new ConstantValue(0f));
        });
        Pipeline pipeline = pipeline(1f, 120f);
        IndustrialConsumption consumer = node(IndustrialConsumption.class, "Industria",
                c -> when(c.getConsumption()).thenReturn(50f));
        Version version = version(List.of(well, pipeline, consumer),
                List.of(connection(well, pipeline), connection(pipeline, consumer)));

        var error = assertThrows(InvalidSimulationGraphException.class, () -> new Simulator(version, 2027, 0L));
        assertTrue(error.getMessage().contains("'Gasoducto troncal'"));
    }
}
