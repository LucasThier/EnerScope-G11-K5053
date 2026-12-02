package org.enerscope.simulator.simNode;

import lombok.Getter;
import lombok.Setter;
import org.enerscope.node.model.transportation.CompressingPlant;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

import java.util.ArrayList;
import java.util.List;

@Getter
@Setter
public class SimCompressingPlant extends SimBaseNode{
    private float maxCompressionCapacity;
    private float processWaste;
    private float gasConsumption;

    private List<SimBaseNode> nodesBefore;

    private float totalLost;

    public SimCompressingPlant(CompressingPlant compressingPlant){
        super(compressingPlant);
        this.maxCompressionCapacity = compressingPlant.getMaxCompressionCapacity();
        this.processWaste = compressingPlant.getProcessWaste();
        this.gasConsumption = compressingPlant.getGasConsumption();
        nodesBefore = new ArrayList<>();
        totalLost = 0;
    }
    @Override
    protected void activeAction(int time){
        float amountToTake =  (float) nodesBefore.stream().mapToDouble(simBaseNode -> simBaseNode.getToDeliver().getAmount()).sum();
        ToDeliver toProcess;
        addCapacity(maxCompressionCapacity);

        // Back-pressure: only the free capacity is taken from upstream, so gas nobody withdrew is never overwritten.
        float actualCapacity = Math.max(0, maxCompressionCapacity - toDeliver.getAmount());

        if(amountToTake >= actualCapacity){
            toProcess = takeEqualAmounts(nodesBefore,actualCapacity);
        } else {
            toProcess = calculateAndTakeAll(nodesBefore);
        }

        // The loss is a share of what was actually processed this hour, and it is not delivered.
        float loss = ( processWaste + gasConsumption ) /100;
        float lost = toProcess.getAmount() * loss;
        float delivered = toProcess.getAmount() - lost;
        toProcess.setAmount(delivered);

        toDeliver.mix(toProcess);

        totalLost += lost;
        measuredLosses += lost;
        stepOutput = delivered;
    }
    @Override public boolean capacityBound() { return true; }

    @Override
    public boolean readyToBeProcessed(int time) {
        return nodesBefore.stream().allMatch(node -> node.getLastSimulatedTime() == time);
    }

    @Override
    public void addPreviousNode(SimBaseNode simBaseNode) {
        this.nodesBefore.add(simBaseNode);
    }

    @Override
    public ResultPerNode createResult() {
        ResultPerNode result = new ResultPerNode(this.id, CompressingPlant.class.getSimpleName(),totalProduced,totalDeferred,maxPossibleProduced);
        result.setExtra(totalLost);
        return result;
    }

    @Override
    public void reset() {
        super.reset();
        totalLost = 0;
    }
}
