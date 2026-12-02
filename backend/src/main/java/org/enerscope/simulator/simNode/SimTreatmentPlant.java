package org.enerscope.simulator.simNode;

import org.enerscope.node.model.extraction.TreatmentPlant;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

import java.util.ArrayList;
import java.util.List;

public class SimTreatmentPlant extends SimDispatchPlant{
    private float maxTreatmentCapacity;
    private float intermediateStorage;
    private List<SimGatheringNetwork> simGatheringNetworks;
    private ToDeliver amountInIntermediateStorage;
    private float totalDischarged;


    public SimTreatmentPlant(TreatmentPlant treatmentPlant){
        super(treatmentPlant, treatmentPlant.getTreatedGasStorage());
        this.maxTreatmentCapacity = treatmentPlant.getMaxTreatmentCapacity();
        this.intermediateStorage = treatmentPlant.getIntermediateStorage();
        this.amountInIntermediateStorage = new ToDeliver(0,0);
        simGatheringNetworks = new ArrayList<>();
        totalDischarged = 0;
    }

    @Override
    protected void activeAction(int time){
        float available = maxTreatmentCapacity + intermediateStorage - amountInIntermediateStorage.getAmount();
        ToDeliver fresh = takeEqualAmounts(simGatheringNetworks, Math.max(0, available));
        amountInIntermediateStorage.mix(fresh);
        ToDeliver batch = amountInIntermediateStorage.deliver(Math.min(maxTreatmentCapacity, amountInIntermediateStorage.getAmount()));
        float removed = batch.clean();
        measuredLosses += removed;
        qualityLoss += removed;
        totalDischarged += removed;
        toDeliver.mix(batch);
        addCapacity(maxTreatmentCapacity);
    }

    @Override public boolean capacityBound() { return true; }

    @Override protected String product() { return "TreatedGas"; }

    @Override public java.util.Map<String, Double> closePeriod() {
        var detail = super.closePeriod();
        detail.put("closingRawGas", (double) amountInIntermediateStorage.getAmount());
        return detail;
    }

    @Override
    public void addPreviousNode(SimBaseNode simBaseNode){
        simGatheringNetworks.add((SimGatheringNetwork) simBaseNode);
    }
    @Override
    public ResultPerNode createResult() {
        ResultPerNode resultPerNode = new ResultPerNode(this.id, TreatmentPlant.class.getSimpleName(),totalProduced,totalDeferred,maxPossibleProduced);
        resultPerNode.setExtra(totalDischarged);
        return resultPerNode;
    }

    @Override
    public void reset() {
        super.reset();
        this.amountInIntermediateStorage = new ToDeliver(0,0);
        totalDischarged = 0;
    }
}
