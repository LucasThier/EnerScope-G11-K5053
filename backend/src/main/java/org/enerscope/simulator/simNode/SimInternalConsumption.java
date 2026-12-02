package org.enerscope.simulator.simNode;

import lombok.Getter;
import lombok.Setter;
import org.enerscope.node.model.export.InternalConsumption;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

import java.util.ArrayList;
import java.util.List;

 @Getter
 @Setter
 public class SimInternalConsumption extends SimConsumption{
    private float consumptionSummer;
    private float consumptionAutumn;
    private float consumptionWinter;
    private float consumptionSpring;

    public SimInternalConsumption(InternalConsumption internalConsumption){
        super(internalConsumption);
        this.consumptionSummer = internalConsumption.getConsumptionSummer();
        this.consumptionAutumn = internalConsumption.getConsumptionAutumn();
        this.consumptionWinter = internalConsumption.getConsumptionWinter();
        this.consumptionSpring = internalConsumption.getConsumptionSpring();
        toDeliver = new ToDeliver(0,0);
    }
    @Override protected float demand(int season) {
        return switch (season) { case 0 -> consumptionSummer; case 1 -> consumptionAutumn; case 2 -> consumptionWinter; default -> consumptionSpring; };
    }

    @Override
    public ResultPerNode createResult() {
        return new ResultPerNode(this.id, InternalConsumption.class.getSimpleName(),totalProduced,totalDeferred,maxPossibleProduced);
    }
}
