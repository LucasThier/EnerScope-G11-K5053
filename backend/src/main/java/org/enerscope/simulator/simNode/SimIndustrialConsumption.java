package org.enerscope.simulator.simNode;

import org.enerscope.node.model.export.IndustrialConsumption;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

import java.util.ArrayList;
import java.util.List;

public class SimIndustrialConsumption extends SimConsumption{
    private float consumption;

    public SimIndustrialConsumption(IndustrialConsumption industrialConsumption){
        super(industrialConsumption);
        this.consumption = industrialConsumption.getConsumption();
        toDeliver = new ToDeliver(0,0);
    }

    @Override protected float demand(int season) {
        return consumption;
    }

    @Override
    public ResultPerNode createResult() {
        return new ResultPerNode(this.id, IndustrialConsumption.class.getSimpleName(),totalProduced,totalDeferred,maxPossibleProduced);
    }
}
