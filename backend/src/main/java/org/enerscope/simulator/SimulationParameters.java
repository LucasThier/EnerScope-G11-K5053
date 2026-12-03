package org.enerscope.simulator;

import java.math.BigDecimal;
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

/**
 * The operating values a node needs for the simulator to move gas through it. A loss above 100% or a negative capacity
 * makes a node hand on a negative amount, and the node after it then fails the annual check with "Invalid simulator
 * quantity" naming the wrong node. Checking the values first names the node and the value to fix.
 *
 * <p>Losses are percentages of the gas that passes ({@code lossPerKm × length}, {@code lossPerMeter × length},
 * {@code processWaste + gasConsumption}). A {@code null} value is left to the simulator, as before.</p>
 */
public final class SimulationParameters {

    public static final String PERCENT = "between 0 and 100";
    public static final String NON_NEGATIVE = "zero or greater";

    private SimulationParameters() {
    }

    /** Throws {@link InvalidSimulationGraphException} naming the node and the value when one is out of range. */
    public static void requireProcessable(BaseNode node) {
        if (node instanceof Well n) {
            nonNegative(n, "maxCollectionCapacity", n.getMaxCollectionCapacity());
            if (!(n.getGasRichness() >= 0 && n.getGasRichness() <= 1))
                throw new InvalidSimulationGraphException(message(n, "gasRichness", n.getGasRichness(), "between 0 and 1"));
            percent(n, "maintenanceDeclinePercent", n.getMaintenanceDeclinePercent());
        } else if (node instanceof GatheringNetwork n) {
            nonNegative(n, "maxTransportCapacity", n.getMaxTransportCapacity());
            nonNegative(n, "length", n.getLength());
            nonNegative(n, "lossPerMeter", n.getLossPerMeter());
            percent(n, "lossPerMeter*length", n.getLossPerMeter() * n.getLength());
        } else if (node instanceof TreatmentPlant n) {
            nonNegative(n, "treatedGasStorage", n.getTreatedGasStorage());
            nonNegative(n, "maxTreatmentCapacity", n.getMaxTreatmentCapacity());
            nonNegative(n, "intermediateStorage", n.getIntermediateStorage());
        } else if (node instanceof Pipeline n) {
            nonNegative(n, "maxFlowCapacity", n.getMaxFlowCapacity());
            nonNegative(n, "length", n.getLength());
            nonNegative(n, "lossPerKm", n.getLossPerKm());
            percent(n, "lossPerKm*length", n.getLossPerKm() * n.getLength());
        } else if (node instanceof PipelineConnection n) {
            nonNegative(n, "transferCapacity", n.getTransferCapacity());
        } else if (node instanceof CompressingPlant n) {
            nonNegative(n, "maxCompressionCapacity", n.getMaxCompressionCapacity());
            nonNegative(n, "processWaste", n.getProcessWaste());
            nonNegative(n, "gasConsumption", n.getGasConsumption());
            percent(n, "processWaste+gasConsumption", n.getProcessWaste() + n.getGasConsumption());
        } else if (node instanceof GroundBasedLiquefactionPlant n) {
            liquefaction(n, n.getMaxProcessingCapacity(), n.getMTPARatio(), n.getIntermediateStorage(), n.getGasConsumption());
        } else if (node instanceof FLNGUnit n) {
            liquefaction(n, n.getMaxProcessingCapacity(), n.getMTPARatio(), n.getIntermediateStorage(), n.getGasConsumption());
        } else if (node instanceof SeaportTerminal n) {
            nonNegative(n, "intermediateStorage", n.getIntermediateStorage());
        } else if (node instanceof LNGCarrier n) {
            nonNegative(n, "shipCapacity", n.getShipCapacity());
        } else if (node instanceof IndustrialConsumption n) {
            nonNegative(n, "consumption", n.getConsumption());
        } else if (node instanceof InternalConsumption n) {
            nonNegative(n, "consumptionSummer", n.getConsumptionSummer());
            nonNegative(n, "consumptionAutumn", n.getConsumptionAutumn());
            nonNegative(n, "consumptionWinter", n.getConsumptionWinter());
            nonNegative(n, "consumptionSpring", n.getConsumptionSpring());
        }
    }

    /** The message for a value out of range; the frontend recognises this exact shape. */
    public static String message(BaseNode node, String field, Number value, String rule) {
        return "Invalid parameter " + field + " = " + format(value) + " for node '" + node.getName() + "' (must be " + rule + ")";
    }

    private static String format(Number value) {
        float v = value.floatValue();
        return Float.isFinite(v) ? new BigDecimal(Float.toString(v)).stripTrailingZeros().toPlainString() : Float.toString(v);
    }

    private static void liquefaction(BaseNode node, Float capacity, Float mtpaRatio, Float storage, Float gasConsumption) {
        nonNegative(node, "maxProcessingCapacity", capacity);
        nonNegative(node, "mtpaRatio", mtpaRatio);
        nonNegative(node, "intermediateStorage", storage);
        percent(node, "gasConsumption", gasConsumption);
    }

    private static void nonNegative(BaseNode node, String field, Number value) {
        if (value != null && !(value.doubleValue() >= 0))
            throw new InvalidSimulationGraphException(message(node, field, value, NON_NEGATIVE));
    }

    private static void percent(BaseNode node, String field, Number value) {
        if (value != null && !(value.doubleValue() >= 0 && value.doubleValue() <= 100))
            throw new InvalidSimulationGraphException(message(node, field, value, PERCENT));
    }
}
