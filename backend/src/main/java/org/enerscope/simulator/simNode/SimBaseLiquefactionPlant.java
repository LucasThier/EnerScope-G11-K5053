package org.enerscope.simulator.simNode;

import lombok.Getter;
import lombok.Setter;
import org.enerscope.node.model.BaseNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

import java.util.ArrayList;
import java.util.List;

@Getter
@Setter
public abstract class SimBaseLiquefactionPlant extends SimDispatchPlant{
    protected Float maxProcessingCapacity;
    protected Float MTPARatio;
    protected Float intermediateStorage;
    protected Float gasConsumption;
    protected List<SimBaseNode> nodesBefore;
    protected ToDeliver amountInIntermediateStorage;
    protected float totalDischarged;
    private float feed, contaminantFraction, yield, divertedThisHour;
    private double processedFeed;
    public SimBaseLiquefactionPlant(BaseNode baseModel, Float maxProcessingCapacity, Float MTPARatio, Float intermediateStorage, Float gasConsumption) {
        super(baseModel, intermediateStorage);
        this.maxProcessingCapacity = maxProcessingCapacity;
        this.MTPARatio = MTPARatio;
        this.intermediateStorage = intermediateStorage;
        this.gasConsumption = gasConsumption;
        this.amountInIntermediateStorage = new ToDeliver(0,0);
        this.nodesBefore = new ArrayList<>();
        this.totalDischarged = 0;
    }

    @Override
    public void activeAction(int time) {
        ToDeliver batch = takeEqualAmounts(nodesBefore, maxProcessingCapacity);
        feed = batch.getAmount();
        contaminantFraction = batch.getContaminant() / 100;
        yield = (1 - gasConsumption / 100) * (1 - contaminantFraction) * MTPARatio / 100;
        amountInIntermediateStorage.mix(new ToDeliver(feed * yield, 0));
        addCapacity(maxProcessingCapacity);
    }

    @Override public boolean capacityBound() { return true; }

    @Override public ToDeliver getToDeliver() { return amountInIntermediateStorage; }
    @Override protected String product() { return "Lng"; }

    @Override public float availableSurplusGas() {
        return yield > 0 ? Math.min(feed - divertedThisHour, overflow() / yield) : 0;
    }
    @Override public void divert(float gas) {
        amountInIntermediateStorage.deliver(Math.min(overflow(), gas * yield));
        divertedThisHour += gas;
        gasDiverted += gas;
    }
    @Override public void closeHour() {
        float processed = feed - divertedThisHour;
        float fuel = processed * gasConsumption / 100;
        float removed = (processed - fuel) * contaminantFraction;
        qualityLoss += removed;
        processLoss += fuel;
        processedFeed += processed;
        measuredLosses += fuel + removed;
        totalDischarged += fuel + removed;
        // The headline loss is in feed units; the detail retains actual spilled LNG.
        float spilled = overflow();
        super.closeHour();
        if (MTPARatio > 0) measuredLosses += spilled * (100.0 / MTPARatio - 1);
        else {
            float unconverted = processed - fuel - removed;
            processLoss += unconverted;
            measuredLosses += unconverted;
        }
        feed = divertedThisHour = 0;
    }
    @Override public java.util.Map<String, Double> closePeriod() {
        var detail = super.closePeriod();
        detail.put("liquefactionFeedGas", processedFeed);
        processedFeed = 0;
        return detail;
    }

    @Override
    public void addPreviousNode(SimBaseNode simBaseNode) {
        nodesBefore.add(simBaseNode);
    }

    @Override
    public void reset() {
        super.reset();
        processedFeed = feed = divertedThisHour = 0;
        this.amountInIntermediateStorage = new ToDeliver(0,0);
        this.totalDischarged = 0;
    }
}
