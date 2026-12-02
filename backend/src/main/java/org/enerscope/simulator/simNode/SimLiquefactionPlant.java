package org.enerscope.simulator.simNode;

import lombok.Getter;
import lombok.Setter;
import org.enerscope.node.model.liquefaction.FLNGUnit;
import org.enerscope.node.model.liquefaction.GroundBasedLiquefactionPlant;
import org.enerscope.simulator.results.ResultPerNode;

/** Compatibility entry point for callers that construct either type of liquefaction plant directly. */
@Getter
@Setter
public class SimLiquefactionPlant extends SimBaseLiquefactionPlant {
    private String nodeClass;

    public SimLiquefactionPlant(GroundBasedLiquefactionPlant plant) {
        super(plant, plant.getMaxProcessingCapacity(), plant.getMTPARatio(), plant.getIntermediateStorage(), plant.getGasConsumption());
        nodeClass = GroundBasedLiquefactionPlant.class.getSimpleName();
    }

    public SimLiquefactionPlant(FLNGUnit plant) {
        super(plant, plant.getMaxProcessingCapacity(), plant.getMTPARatio(), plant.getIntermediateStorage(), plant.getGasConsumption());
        nodeClass = FLNGUnit.class.getSimpleName();
    }

    @Override public ResultPerNode createResult() {
        var result = new ResultPerNode(id, nodeClass, totalProduced, totalDeferred, maxPossibleProduced);
        result.setExtra(totalDischarged);
        return result;
    }
}
