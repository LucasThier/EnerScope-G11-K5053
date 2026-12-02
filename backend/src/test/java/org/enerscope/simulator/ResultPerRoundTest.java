package org.enerscope.simulator;

import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.export.IndustrialConsumption;
import org.enerscope.node.model.export.InternalConsumption;
import org.enerscope.node.model.export.LNGCarrier;
import org.enerscope.node.model.export.SeaportTerminal;
import org.enerscope.node.model.extraction.GatheringNetwork;
import org.enerscope.node.model.extraction.TreatmentPlant;
import org.enerscope.node.model.extraction.Well;
import org.enerscope.node.model.liquefaction.FLNGUnit;
import org.enerscope.node.model.liquefaction.GroundBasedLiquefactionPlant;
import org.enerscope.node.model.transportation.CompressingPlant;
import org.enerscope.node.model.transportation.Pipeline;
import org.enerscope.node.model.transportation.PipelineConnection;
import org.enerscope.probabilistic.ConstantValue;
import org.enerscope.simulator.auxiliary.ToDeliver;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.simNode.*;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.when;

public class ResultPerRoundTest {
    private void setupBaseNodeMocks(BaseNode mockNode, UUID id) {
        when(mockNode.getId()).thenReturn(id);
        when(mockNode.getMaintenanceIntervalInDays()).thenReturn(500);
        when(mockNode.getMaintenanceDuration()).thenReturn(24);
        when(mockNode.getLifespanInMonths()).thenReturn(300);
    }

    @Test
    public void testResultWell(){
        UUID wellId = UUID.randomUUID();
        UUID gatheringId = UUID.randomUUID();

        Well mockWell = Mockito.mock(Well.class);
        setupBaseNodeMocks(mockWell, wellId);
        when(mockWell.getMaxCollectionCapacity()).thenReturn(1000f);
        when(mockWell.getDeclineCurve()).thenReturn(new ConstantValue(2f));
        when(mockWell.getGasRichness()).thenReturn(1f);
        when(mockWell.getDTMTime()).thenReturn(24);

        GatheringNetwork mockGathering = Mockito.mock(GatheringNetwork.class);
        setupBaseNodeMocks(mockGathering, gatheringId);
        when(mockGathering.getMaxTransportCapacity()).thenReturn(500f);
        when(mockGathering.getLength()).thenReturn(5f);
        when(mockGathering.getLossPerMeter()).thenReturn(0.01f);

        SimWell simWell = new SimWell(mockWell);
        SimGatheringNetwork simGatheringNetwork = new SimGatheringNetwork(mockGathering);

        simGatheringNetwork.addPreviousNode(simWell);

        for (int t = 0; t < 8760; t++) {
            simWell.simulate(t);
            simGatheringNetwork.simulate(t);
            simGatheringNetwork.deliver(simGatheringNetwork.getToDeliver().getAmount());
        }

        ResultPerNode wellResult = simWell.createResult();

//        System.out.println("=== RESULTADO POZO ===");
//        System.out.println("Node ID: " + wellResult.getNodeID());
//        System.out.println("Max Possible Produced: " + wellResult.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + wellResult.getTotalProduced());
//        System.out.println("Total Deferred: " + wellResult.getTotalDeferred());
//        System.out.println("Total Extra: " + wellResult.getExtra());

        assertNotNull(wellResult.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(8760000f, wellResult.getTotalProduced(),0.1f);
        assertEquals(8760000f,wellResult.getMaxPossibleProduced(),0.1f);
        assertEquals(4380000f,wellResult.getTotalDeferred(),0.1f);
        assertEquals(0f,wellResult.getExtra(),0.1f);
    }

    @Test
    public void testResultGatheringNetwork(){
        UUID wellId = UUID.randomUUID();
        UUID gatheringId = UUID.randomUUID();
        UUID treatmentId = UUID.randomUUID();

        Well mockWell = Mockito.mock(Well.class);
        setupBaseNodeMocks(mockWell, wellId);
        when(mockWell.getMaxCollectionCapacity()).thenReturn(1000f);
        when(mockWell.getDeclineCurve()).thenReturn(new ConstantValue(2f));
        when(mockWell.getGasRichness()).thenReturn(1f);
        when(mockWell.getDTMTime()).thenReturn(24);

        GatheringNetwork mockGathering = Mockito.mock(GatheringNetwork.class);
        setupBaseNodeMocks(mockGathering, gatheringId);
        when(mockGathering.getMaxTransportCapacity()).thenReturn(1200f);
        when(mockGathering.getLength()).thenReturn(5f);
        when(mockGathering.getLossPerMeter()).thenReturn(1f);

        TreatmentPlant mockTreatment = Mockito.mock(TreatmentPlant.class);
        setupBaseNodeMocks(mockTreatment, treatmentId);
        when(mockTreatment.getMaxTreatmentCapacity()).thenReturn(800f);
        when(mockTreatment.getIntermediateStorage()).thenReturn(0f);

        SimWell simWell =new SimWell(mockWell);
        SimGatheringNetwork simGatheringNetwork = new SimGatheringNetwork(mockGathering);
        SimTreatmentPlant simTreatmentPlant = new SimTreatmentPlant(mockTreatment);

        simGatheringNetwork.addPreviousNode(simWell);
        simTreatmentPlant.addPreviousNode(simGatheringNetwork);

        for (int t = 0; t < 8760; t++) {
            simWell.simulate(t);
            simGatheringNetwork.simulate(t);
            simTreatmentPlant.simulate(t);
            simTreatmentPlant.deliver(simTreatmentPlant.getToDeliver().getAmount());
            simTreatmentPlant.closeHour();
        }

        ResultPerNode gatheringNetworkResult = simGatheringNetwork.createResult();

//        System.out.println("=== RESULTADO RED ===");
//        System.out.println("Node ID: " + gatheringNetworkResult.getNodeID());
//        System.out.println("Max Possible Produced: " + gatheringNetworkResult.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + gatheringNetworkResult.getTotalProduced());
//        System.out.println("Total Deferred: " + gatheringNetworkResult.getTotalDeferred());
//        System.out.println("Total Extra: " + gatheringNetworkResult.getExtra());

        assertNotNull(gatheringNetworkResult.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(10512000f,gatheringNetworkResult.getMaxPossibleProduced(),0.1f);
        // The closing stock and all dispatched gas reconcile to net receipts.
        assertEquals((float)(800 * 8760 + gatheringNetworkResult.getTotalDeferred()), gatheringNetworkResult.getTotalProduced(),0.5f);
        assertEquals(1200f - 800f / .95f,gatheringNetworkResult.getTotalDeferred(),0.1f);
        assertEquals(simGatheringNetwork.getMeasuredInput() * .05,gatheringNetworkResult.getExtra(),0.1f);
    }

    @Test
    public void testResultTreatmentPlant(){
        UUID gatheringId = UUID.randomUUID();
        UUID treatmentId = UUID.randomUUID();
        UUID pipelineId = UUID.randomUUID();

        GatheringNetwork mockGathering = Mockito.mock(GatheringNetwork.class);
        setupBaseNodeMocks(mockGathering, gatheringId);
        when(mockGathering.getMaxTransportCapacity()).thenReturn(1000f);
        when(mockGathering.getLength()).thenReturn(5f);
        when(mockGathering.getLossPerMeter()).thenReturn(0.01f);

        TreatmentPlant mockTreatment = Mockito.mock(TreatmentPlant.class);
        setupBaseNodeMocks(mockTreatment, treatmentId);
        when(mockTreatment.getMaxTreatmentCapacity()).thenReturn(1000f);
        when(mockTreatment.getIntermediateStorage()).thenReturn(500f);

        Pipeline mockPipeline = Mockito.mock(Pipeline.class);
        setupBaseNodeMocks(mockPipeline, pipelineId);
        when(mockPipeline.getMaxFlowCapacity()).thenReturn(800f);
        when(mockPipeline.getLength()).thenReturn(12f);
        when(mockPipeline.getLossPerKm()).thenReturn(0.05f);

        SimGatheringNetwork simGatheringNetwork = new SimGatheringNetwork(mockGathering);
        SimTreatmentPlant simTreatmentPlant = new SimTreatmentPlant(mockTreatment);
        SimPipeline simPipeline = new SimPipeline(mockPipeline);

        simTreatmentPlant.addPreviousNode(simGatheringNetwork);
        simPipeline.addPreviousNode(simTreatmentPlant);

        for (int t = 0; t < 8760; t++) {
            simGatheringNetwork.setToDeliver(new ToDeliver(1000f,10f));
            simTreatmentPlant.simulate(t);
            simPipeline.simulate(t);
            simTreatmentPlant.closeHour();
            simPipeline.deliver(simPipeline.getToDeliver().getAmount());
        }

        ResultPerNode resultTreatmentPlant = simTreatmentPlant.createResult();

//        System.out.println("=== RESULTADO PLANTA TRATAMIENTO ===");
//        System.out.println("Node ID: " + resultTreatmentPlant.getNodeID());
//        System.out.println("Max Possible Produced: " + resultTreatmentPlant.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultTreatmentPlant.getTotalProduced());
//        System.out.println("Total Deferred: " + resultTreatmentPlant.getTotalDeferred());
//        System.out.println("Total Extra: " + resultTreatmentPlant.getExtra());

        assertNotNull(resultTreatmentPlant.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(8760000f,resultTreatmentPlant.getMaxPossibleProduced(),0.1f);
        assertEquals(8760 * 800f, resultTreatmentPlant.getTotalProduced(),0.1f);
        assertEquals(0f,resultTreatmentPlant.getTotalDeferred(),0.1f);
        assertEquals(8760 * 100f,resultTreatmentPlant.getExtra(),0.1f);
    }

    @Test
    public void testResultPipeline(){
        UUID treatmentId = UUID.randomUUID();
        UUID pipelineId = UUID.randomUUID();
        UUID compressionId = UUID.randomUUID();

        TreatmentPlant mockTreatment = Mockito.mock(TreatmentPlant.class);
        setupBaseNodeMocks(mockTreatment, treatmentId);
        when(mockTreatment.getMaxTreatmentCapacity()).thenReturn(1000f);
        when(mockTreatment.getIntermediateStorage()).thenReturn(500f);

        Pipeline mockPipeline = Mockito.mock(Pipeline.class);
        setupBaseNodeMocks(mockPipeline, pipelineId);
        when(mockPipeline.getMaxFlowCapacity()).thenReturn(1000f);
        when(mockPipeline.getLength()).thenReturn(100f);
        when(mockPipeline.getLossPerKm()).thenReturn(0.1f);

        CompressingPlant mockCompression = Mockito.mock(CompressingPlant.class);
        setupBaseNodeMocks(mockCompression, compressionId);
        when(mockCompression.getMaxCompressionCapacity()).thenReturn(800f);
        when(mockCompression.getProcessWaste()).thenReturn(1f);
        when(mockCompression.getGasConsumption()).thenReturn(2f);

        SimTreatmentPlant simTreatmentPlant = new SimTreatmentPlant(mockTreatment);
        SimPipeline simPipeline = new SimPipeline(mockPipeline);
        SimCompressingPlant simCompressingPlant = new SimCompressingPlant(mockCompression);

        simPipeline.addPreviousNode(simTreatmentPlant);
        simCompressingPlant.addPreviousNode(simPipeline);

        for (int t = 0; t < 8760; t++) {
            simTreatmentPlant.setToDeliver(new ToDeliver(1000f,0f));
            simPipeline.simulate(t);
            simCompressingPlant.simulate(t);
            simCompressingPlant.deliver(simCompressingPlant.getToDeliver().getAmount());
        }

        ResultPerNode resultPipeline = simPipeline.createResult();

//        System.out.println("=== RESULTADO PIPELINE ===");
//        System.out.println("Node ID: " + resultPipeline.getNodeID());
//        System.out.println("Max Possible Produced: " + resultPipeline.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultPipeline.getTotalProduced());
//        System.out.println("Total Deferred: " + resultPipeline.getTotalDeferred());
//        System.out.println("Total Extra: " + resultPipeline.getExtra());

        assertNotNull(resultPipeline.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(8760000f,resultPipeline.getMaxPossibleProduced(),0.1f);
        // Production includes delivered material, current inventory and material still in transit.
        double pipelineBalance = simCompressingPlant.getMeasuredInput() + simPipeline.getToDeliver().getAmount()
                + simPipeline.getInTransitQueue().stream().mapToDouble(batch -> batch.getToDeliver().getAmount()).sum();
        assertEquals(pipelineBalance, resultPipeline.getTotalProduced(), 2f);
        assertEquals(111.111084f,resultPipeline.getTotalDeferred(),0.1f);
        assertEquals(778602.75f,resultPipeline.getExtra(),0.1f);
    }

    @Test
    public void testResultPipelineConnection(){
        UUID pipelineId = UUID.randomUUID();
        UUID pipelineConnectionId = UUID.randomUUID();
        UUID compressionId = UUID.randomUUID();

        Pipeline mockPipeline = Mockito.mock(Pipeline.class);
        setupBaseNodeMocks(mockPipeline, pipelineId);
        when(mockPipeline.getMaxFlowCapacity()).thenReturn(1000f);
        when(mockPipeline.getLength()).thenReturn(100f);
        when(mockPipeline.getLossPerKm()).thenReturn(0.1f);

        PipelineConnection mockPipelineConnection = Mockito.mock(PipelineConnection.class);
        setupBaseNodeMocks(mockPipelineConnection, pipelineConnectionId);
        when(mockPipelineConnection.getOutputPriority()).thenReturn(1f);
        when(mockPipelineConnection.getTransferCapacity()).thenReturn(1000f);

        CompressingPlant mockCompression = Mockito.mock(CompressingPlant.class);
        setupBaseNodeMocks(mockCompression, compressionId);
        when(mockCompression.getMaxCompressionCapacity()).thenReturn(900f);
        when(mockCompression.getProcessWaste()).thenReturn(1f);
        when(mockCompression.getGasConsumption()).thenReturn(2f);

        SimPipeline simPipeline = new SimPipeline(mockPipeline);
        SimPipelineConnection simPipelineConnection = new SimPipelineConnection(mockPipelineConnection);
        SimCompressingPlant simCompressingPlant = new SimCompressingPlant(mockCompression);

        simPipelineConnection.addPreviousNode(simPipeline);
        simCompressingPlant.addPreviousNode(simPipelineConnection);

        for (int t = 0; t < 8760; t++) {
            simPipeline.setToDeliver(new ToDeliver(1000f,0f));
            simPipelineConnection.simulate(t);
            simCompressingPlant.simulate(t);
            simCompressingPlant.deliver(simCompressingPlant.getToDeliver().getAmount());
        }

        ResultPerNode resultPipelineConnection = simPipelineConnection.createResult();

        System.out.println("=== RESULTADO PIPELINE CONNECTION ===");
        System.out.println("Node ID: " + resultPipelineConnection.getNodeID());
        System.out.println("Max Possible Produced: " + resultPipelineConnection.getMaxPossibleProduced());
        System.out.println("Total Produced: " + resultPipelineConnection.getTotalProduced());
        System.out.println("Total Deferred: " + resultPipelineConnection.getTotalDeferred());
        System.out.println("Total Extra: " + resultPipelineConnection.getExtra());

        assertNotNull(resultPipelineConnection.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(8760000f,resultPipelineConnection.getMaxPossibleProduced(),0.1f);
        assertEquals(7884100, resultPipelineConnection.getTotalProduced(),0.1f);
        assertEquals(100f,resultPipelineConnection.getTotalDeferred(),0.1f);
        assertEquals(0f,resultPipelineConnection.getExtra(),0.1f);
    }

    @Test
    public void testResultCompressingPlant(){
        UUID pipelineId = UUID.randomUUID();
        UUID compressionId = UUID.randomUUID();
        UUID LiquefactionId = UUID.randomUUID();

        Pipeline mockPipeline = Mockito.mock(Pipeline.class);
        setupBaseNodeMocks(mockPipeline, pipelineId);
        when(mockPipeline.getMaxFlowCapacity()).thenReturn(1000f);
        when(mockPipeline.getLength()).thenReturn(100f);
        when(mockPipeline.getLossPerKm()).thenReturn(0.1f);

        CompressingPlant mockCompression = Mockito.mock(CompressingPlant.class);
        setupBaseNodeMocks(mockCompression, compressionId);
        when(mockCompression.getMaxCompressionCapacity()).thenReturn(1000f);
        when(mockCompression.getProcessWaste()).thenReturn(3f);
        when(mockCompression.getGasConsumption()).thenReturn(2f);

        GroundBasedLiquefactionPlant mockGroundLiquefaction = Mockito.mock(GroundBasedLiquefactionPlant.class);
        setupBaseNodeMocks(mockGroundLiquefaction, LiquefactionId);
        // Must take at least the 950/h the compressor delivers; with less, gas piles up and back-pressure throttles the compressor.
        when(mockGroundLiquefaction.getMaxProcessingCapacity()).thenReturn(1000f);
        when(mockGroundLiquefaction.getMTPARatio()).thenReturn(80f);
        when(mockGroundLiquefaction.getIntermediateStorage()).thenReturn(0f);
        when(mockGroundLiquefaction.getGasConsumption()).thenReturn(1.5f);

        SimPipeline simPipeline = new SimPipeline(mockPipeline);
        SimCompressingPlant simCompressingPlant = new SimCompressingPlant(mockCompression);
        SimGroundBasedLiquefactionPlant simGroundBasedLiquefactionPlant = new SimGroundBasedLiquefactionPlant(mockGroundLiquefaction);

        simCompressingPlant.addPreviousNode(simPipeline);
        simGroundBasedLiquefactionPlant.addPreviousNode(simCompressingPlant);

        for (int t = 0; t < 8760; t++) {
            simPipeline.setToDeliver(new ToDeliver(1000f,0f));
            simCompressingPlant.simulate(t);
            simGroundBasedLiquefactionPlant.simulate(t);
            simGroundBasedLiquefactionPlant.deliver(simGroundBasedLiquefactionPlant.getToDeliver().getAmount());
        }

        ResultPerNode resultCompressingPlant = simCompressingPlant.createResult();

//        System.out.println("=== RESULTADO CompressingPlant ===");
//        System.out.println("Node ID: " + resultCompressingPlant.getNodeID());
//        System.out.println("Max Possible Produced: " + resultCompressingPlant.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultCompressingPlant.getTotalProduced());
//        System.out.println("Total Deferred: " + resultCompressingPlant.getTotalDeferred());
//        System.out.println("Total Extra: " + resultCompressingPlant.getExtra());

        assertNotNull(resultCompressingPlant.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(8760000f,resultCompressingPlant.getMaxPossibleProduced(),0.1f);
        assertEquals(1000f * 0.95f * 8760, resultCompressingPlant.getTotalProduced(),0.1f);
        // Downstream now takes every delivered unit, so nothing is left waiting (the old 50 was the 950-900 the 900 consumer left behind).
        assertEquals(0f,resultCompressingPlant.getTotalDeferred(),0.1f);
        assertEquals(438000f,resultCompressingPlant.getExtra(),0.1f);
    }

    @Test
    public void testResultLiquefactionPlant(){
        UUID compressionId = UUID.randomUUID();
        UUID LiquefactionId = UUID.randomUUID();
        UUID terminalId = UUID.randomUUID();

        CompressingPlant mockCompression = Mockito.mock(CompressingPlant.class);
        setupBaseNodeMocks(mockCompression, compressionId);
        when(mockCompression.getMaxCompressionCapacity()).thenReturn(1000f);
        when(mockCompression.getProcessWaste()).thenReturn(3f);
        when(mockCompression.getGasConsumption()).thenReturn(2f);

        GroundBasedLiquefactionPlant mockGroundLiquefaction = Mockito.mock(GroundBasedLiquefactionPlant.class);
        setupBaseNodeMocks(mockGroundLiquefaction, LiquefactionId);
        when(mockGroundLiquefaction.getMaxProcessingCapacity()).thenReturn(1000f);
        when(mockGroundLiquefaction.getMTPARatio()).thenReturn(90f);
        when(mockGroundLiquefaction.getIntermediateStorage()).thenReturn(3000f);
        when(mockGroundLiquefaction.getGasConsumption()).thenReturn(5f);

        SeaportTerminal mockTerminal = Mockito.mock(SeaportTerminal.class);
        setupBaseNodeMocks(mockTerminal, terminalId);
        when(mockTerminal.getIntermediateStorage()).thenReturn(600f);
        when(mockTerminal.getShipCapacity()).thenReturn(2);

        SimCompressingPlant simCompressingPlant = new SimCompressingPlant(mockCompression);
        SimGroundBasedLiquefactionPlant simGroundBasedLiquefactionPlant = new SimGroundBasedLiquefactionPlant(mockGroundLiquefaction);
        SimSeaportTerminal simSeaportTerminal = new SimSeaportTerminal(mockTerminal);

        simGroundBasedLiquefactionPlant.addPreviousNode(simCompressingPlant);
        simSeaportTerminal.addPreviousNode(simGroundBasedLiquefactionPlant);

        for (int t = 0; t < 8760; t++) {
            simCompressingPlant.setToDeliver(new ToDeliver(1000f,5f));
            simGroundBasedLiquefactionPlant.simulate(t);
            simSeaportTerminal.simulate(t);
            simGroundBasedLiquefactionPlant.closeHour();
            simSeaportTerminal.deliver(simSeaportTerminal.getToDeliver().getAmount());
        }

        ResultPerNode resultLiquefactionPlant = simGroundBasedLiquefactionPlant.createResult();

//        System.out.println("=== RESULTADO LiquefactionPlant ===");
//        System.out.println("Node ID: " + resultLiquefactionPlant.getNodeID());
//        System.out.println("Max Possible Produced: " + resultLiquefactionPlant.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultLiquefactionPlant.getTotalProduced());
//        System.out.println("Total Deferred: " + resultLiquefactionPlant.getTotalDeferred());
//        System.out.println("Total Extra: " + resultLiquefactionPlant.getExtra());

        assertNotNull(resultLiquefactionPlant.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(8760000f,resultLiquefactionPlant.getMaxPossibleProduced(),0.1f);
        // The terminal receives 600 LNG units per hour; the rest fills storage or spills.
        assertEquals(8760d * 600, resultLiquefactionPlant.getTotalProduced(), 1f);
        assertEquals(3000f,resultLiquefactionPlant.getTotalDeferred(),0.1f);
        assertEquals(854100f,resultLiquefactionPlant.getExtra(),0.1f);
    }
    @Test
    public void testResultFLNGUnit(){
        UUID compressionId = UUID.randomUUID();
        UUID flngId = UUID.randomUUID();

        CompressingPlant mockCompression = Mockito.mock(CompressingPlant.class);
        setupBaseNodeMocks(mockCompression, compressionId);

        FLNGUnit mockFLNG = Mockito.mock(FLNGUnit.class);
        setupBaseNodeMocks(mockFLNG, flngId);
        when(mockFLNG.getMaxProcessingCapacity()).thenReturn(1000f);
        when(mockFLNG.getMTPARatio()).thenReturn(90f);
        when(mockFLNG.getIntermediateStorage()).thenReturn(3000f);
        when(mockFLNG.getGasConsumption()).thenReturn(5f);
        when(mockFLNG.getShipCapacity()).thenReturn(2);

        SimCompressingPlant simCompressingPlant = new SimCompressingPlant(mockCompression);
        SimFLNGUnit simFLNGUnit = new SimFLNGUnit(mockFLNG);

        simFLNGUnit.addPreviousNode(simCompressingPlant);

        assertTrue(simFLNGUnit.shipAbleToDock(), "Debería poder atracar un barco inicialmente");
        simFLNGUnit.addBoat();
        assertTrue(simFLNGUnit.shipAbleToDock(), "Debería poder atracar un segundo barco");
        simFLNGUnit.addBoat();
        assertFalse(simFLNGUnit.shipAbleToDock(), "No debería poder atracar tras superar la capacidad (2)");
        simFLNGUnit.restBoat();
        assertTrue(simFLNGUnit.shipAbleToDock(), "Debería poder atracar tras liberar un espacio");

        for (int t = 0; t < 8760; t++) {
            simCompressingPlant.setToDeliver(new ToDeliver(1000f, 5f));
            simFLNGUnit.simulate(t);
            simFLNGUnit.deliver(simFLNGUnit.getToDeliver().getAmount());
            simFLNGUnit.closeHour();
        }

        ResultPerNode resultFLNGUnit = simFLNGUnit.createResult();

//        System.out.println("=== RESULTADO FLNGUnit ===");
//        System.out.println("Node ID: " + resultFLNGUnit.getNodeID());
//        System.out.println("Max Possible Produced: " + resultFLNGUnit.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultFLNGUnit.getTotalProduced());
//        System.out.println("Total Deferred: " + resultFLNGUnit.getTotalDeferred());
//        System.out.println("Total Extra: " + resultFLNGUnit.getExtra());

        assertNotNull(resultFLNGUnit.getNodeID(), "El FLNG Unit debe tener un ID asignado");
        assertEquals(8760000f, resultFLNGUnit.getMaxPossibleProduced(), 0.1f);
        assertEquals(8760d * 1000 * .95 * .95 * .9, resultFLNGUnit.getTotalProduced(), 1f);
        assertEquals(0f, resultFLNGUnit.getTotalDeferred(), 0.1f);
        assertEquals(854100f, resultFLNGUnit.getExtra(), 0.1f);

        simFLNGUnit.reset();
        assertTrue(simFLNGUnit.shipAbleToDock(), "Después del reset, la cantidad de barcos debe volver a 0");
        assertEquals(0f, simFLNGUnit.getToDeliver().getAmount(), 0.1f, "El almacenamiento debe estar vacío tras el reset");
    }

    @Test
    public void testResultSeaportTerminal(){
        UUID LiquefactionId = UUID.randomUUID();
        UUID terminalId = UUID.randomUUID();
        UUID carrierId = UUID.randomUUID();

        GroundBasedLiquefactionPlant mockGroundLiquefaction = Mockito.mock(GroundBasedLiquefactionPlant.class);
        setupBaseNodeMocks(mockGroundLiquefaction, LiquefactionId);
        when(mockGroundLiquefaction.getMaxProcessingCapacity()).thenReturn(1000f);
        when(mockGroundLiquefaction.getMTPARatio()).thenReturn(90f);
        when(mockGroundLiquefaction.getIntermediateStorage()).thenReturn(3000f);
        when(mockGroundLiquefaction.getGasConsumption()).thenReturn(5f);

        SeaportTerminal mockTerminal = Mockito.mock(SeaportTerminal.class);
        setupBaseNodeMocks(mockTerminal, terminalId);
        when(mockTerminal.getIntermediateStorage()).thenReturn(2000f);
        when(mockTerminal.getShipCapacity()).thenReturn(2);

        LNGCarrier mockCarrier = Mockito.mock(LNGCarrier.class);
        setupBaseNodeMocks(mockCarrier, carrierId);
        when(mockCarrier.getExportFrequency()).thenReturn(7);
        when(mockCarrier.getShipCapacity()).thenReturn(500f);
        when(mockCarrier.getFullLoadTime()).thenReturn(24f);
        when(mockCarrier.getTimeToDestination()).thenReturn(72);

        SimGroundBasedLiquefactionPlant simGroundBasedLiquefactionPlant = new SimGroundBasedLiquefactionPlant(mockGroundLiquefaction);
        SimSeaportTerminal simSeaportTerminal = new SimSeaportTerminal(mockTerminal);
        SimLNGCarrier simLNGCarrier = new SimLNGCarrier(mockCarrier);

        simSeaportTerminal.addPreviousNode(simGroundBasedLiquefactionPlant);
        simLNGCarrier.addPreviousNode(simSeaportTerminal);

        for (int t = 0; t < 8760; t++) {
            simGroundBasedLiquefactionPlant.setAmountInIntermediateStorage(new ToDeliver(750f,0f));
            simSeaportTerminal.simulate(t);
            simLNGCarrier.simulate(t);
        }

        ResultPerNode resultSeaportTerminal = simSeaportTerminal.createResult();

//        System.out.println("=== RESULTADO SeaportTerminal ===");
//        System.out.println("Node ID: " + resultSeaportTerminal.getNodeID());
//        System.out.println("Max Possible Produced: " + resultSeaportTerminal.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultSeaportTerminal.getTotalProduced());
//        System.out.println("Total Deferred: " + resultSeaportTerminal.getTotalDeferred());
//        System.out.println("Total Extra: " + resultSeaportTerminal.getExtra());

        assertNotNull(resultSeaportTerminal.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(17520000f,resultSeaportTerminal.getMaxPossibleProduced(),0.1f);
        assertEquals(simLNGCarrier.getMeasuredInput() + simSeaportTerminal.getToDeliver().getAmount(),
                resultSeaportTerminal.getTotalProduced(), .1f);
        assertEquals(2000f,resultSeaportTerminal.getTotalDeferred(),0.1f);
        assertEquals(0f,resultSeaportTerminal.getExtra(),0.1f);
    }

    @Test
    public void testResultLNGCarrier(){
        UUID terminalId = UUID.randomUUID();
        UUID carrierId = UUID.randomUUID();

        SeaportTerminal mockTerminal = Mockito.mock(SeaportTerminal.class);
        setupBaseNodeMocks(mockTerminal, terminalId);
        when(mockTerminal.getIntermediateStorage()).thenReturn(2000f);
        when(mockTerminal.getShipCapacity()).thenReturn(2);

        LNGCarrier mockCarrier = Mockito.mock(LNGCarrier.class);
        setupBaseNodeMocks(mockCarrier, carrierId);
        when(mockCarrier.getExportFrequency()).thenReturn(7);
        when(mockCarrier.getShipCapacity()).thenReturn(1000f);
        when(mockCarrier.getFullLoadTime()).thenReturn(24f);
        when(mockCarrier.getTimeToDestination()).thenReturn(72);

        SimSeaportTerminal simSeaportTerminal = new SimSeaportTerminal(mockTerminal);
        SimLNGCarrier simLNGCarrier = new SimLNGCarrier(mockCarrier);

        simLNGCarrier.addPreviousNode(simSeaportTerminal);

        for (int t = 0; t < 8760; t++) {
            simSeaportTerminal.setAmountInIntermediateStorage(new ToDeliver(40f,0f));
            simLNGCarrier.simulate(t);
        }

        ResultPerNode resultLNGCarrier = simLNGCarrier.createResult();

//        System.out.println("=== RESULTADO LNGCarrier ===");
//        System.out.println("Node ID: " + resultLNGCarrier.getNodeID());
//        System.out.println("Max Possible Produced: " + resultLNGCarrier.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultLNGCarrier.getTotalProduced());
//        System.out.println("Total Deferred: " + resultLNGCarrier.getTotalDeferred());
//        System.out.println("Total Extra: " + resultLNGCarrier.getExtra());

        assertNotNull(resultLNGCarrier.getNodeID(), "El Pozo debe tener un ID asignado");

        assertEquals(86457.84f,resultLNGCarrier.getMaxPossibleProduced(),0.1f);
        assertEquals(83000.0f, resultLNGCarrier.getTotalProduced(),0.1f);
        assertEquals(0f,resultLNGCarrier.getTotalDeferred(),0.1f);
        assertEquals(0f,resultLNGCarrier.getExtra(),0.1f);
    }

    @Test
    public void testResultInternalConsumption(){
        UUID pipelineId = UUID.randomUUID();
        UUID internalConsumptionId = UUID.randomUUID();

        Pipeline mockPipeline = Mockito.mock(Pipeline.class);
        setupBaseNodeMocks(mockPipeline, pipelineId);
        when(mockPipeline.getMaxFlowCapacity()).thenReturn(1000f);
        when(mockPipeline.getLength()).thenReturn(100f);
        when(mockPipeline.getLossPerKm()).thenReturn(0f);

        InternalConsumption mockInternalConsumption = Mockito.mock(InternalConsumption.class);
        setupBaseNodeMocks(mockInternalConsumption, internalConsumptionId);
        when(mockInternalConsumption.getConsumptionSummer()).thenReturn(1000f);
        when(mockInternalConsumption.getConsumptionAutumn()).thenReturn(1500f);
        when(mockInternalConsumption.getConsumptionWinter()).thenReturn(2000f);
        when(mockInternalConsumption.getConsumptionSpring()).thenReturn(1500f);

        SimPipeline simPipeline = new SimPipeline(mockPipeline);
        SimInternalConsumption simInternalConsumption = new SimInternalConsumption(mockInternalConsumption);

        simInternalConsumption.addPreviousNode(simPipeline);

        for (int t = 0; t < 8760; t++) {
            simPipeline.setToDeliver(new ToDeliver(1000f,0f));
            simInternalConsumption.simulate(t);
        }

        ResultPerNode resultInternalConsumption = simInternalConsumption.createResult();

        assertEquals(13140000f, resultInternalConsumption.getMaxPossibleProduced(), 0.1f);
        assertEquals(8760000f, resultInternalConsumption.getTotalProduced(), 0.1f);
        assertEquals(0f,resultInternalConsumption.getTotalDeferred(),0.1f);
        assertEquals(0f,resultInternalConsumption.getExtra(),0.1f);
    }

    @Test
    public void testResultIndustrialConsumption(){
        UUID pipelineId = UUID.randomUUID();
        UUID industrialConsumption = UUID.randomUUID();

        Pipeline mockPipeline = Mockito.mock(Pipeline.class);
        setupBaseNodeMocks(mockPipeline, pipelineId);
        when(mockPipeline.getMaxFlowCapacity()).thenReturn(1000f);
        when(mockPipeline.getLength()).thenReturn(100f);
        when(mockPipeline.getLossPerKm()).thenReturn(0f);

        IndustrialConsumption mockIndustrialConsumption = Mockito.mock(IndustrialConsumption.class);
        setupBaseNodeMocks(mockIndustrialConsumption, industrialConsumption);
        when(mockIndustrialConsumption.getConsumption()).thenReturn(1500f);

        SimPipeline simPipeline = new SimPipeline(mockPipeline);
        SimIndustrialConsumption simIndustrialConsumption = new SimIndustrialConsumption(mockIndustrialConsumption);

        simIndustrialConsumption.addPreviousNode(simPipeline);

        for (int t = 0; t < 8760; t++) {
            simPipeline.setToDeliver(new ToDeliver(1000f,0f));
            simIndustrialConsumption.simulate(t);
        }

        ResultPerNode resultIndustrialConsumption = simIndustrialConsumption.createResult();

//        System.out.println("=== RESULTADO Internal Consumption ===");
//        System.out.println("Node ID: " + resultIndustrialConsumption.getNodeID());
//        System.out.println("Max Possible Produced: " + resultIndustrialConsumption.getMaxPossibleProduced());
//        System.out.println("Total Produced: " + resultIndustrialConsumption.getTotalProduced());
//        System.out.println("Total Deferred: " + resultIndustrialConsumption.getTotalDeferred());
//        System.out.println("Total Extra: " + resultIndustrialConsumption.getExtra());

        assertNotNull(resultIndustrialConsumption.getNodeID(), "El InternalConsumption debe tener un ID asignado");

        assertEquals(13140000f,resultIndustrialConsumption.getMaxPossibleProduced(),0.1f);
        assertEquals(8760000f, resultIndustrialConsumption.getTotalProduced(),0.1f);
        assertEquals(0f,resultIndustrialConsumption.getTotalDeferred(),0.1f);
        assertEquals(0f,resultIndustrialConsumption.getExtra(),0.1f);
    }
}
