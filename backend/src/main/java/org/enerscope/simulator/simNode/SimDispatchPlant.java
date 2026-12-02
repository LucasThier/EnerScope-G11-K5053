package org.enerscope.simulator.simNode;

import java.util.LinkedHashMap;
import java.util.Map;
import org.enerscope.node.model.BaseNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

/** Normal deliveries draw from opening stock and this hour's product before the tank limit is applied. */
public abstract class SimDispatchPlant extends SimBaseNode {
    protected final float productStorageCapacity;
    protected double normalDelivered, gasDiverted, qualityLoss, processLoss, overflowLoss;
    protected SimDispatchPlant(BaseNode node, float capacity) {
        super(node);
        productStorageCapacity = capacity;
    }
    protected float overflow() {
        return Math.max(0, getToDeliver().getAmount() - productStorageCapacity);
    }
    public float availableSurplusGas() { return overflow(); }
    public void divert(float gas) {
        getToDeliver().deliver(gas);
        gasDiverted += gas;
        measuredOutput += gas;
    }
    @Override public ToDeliver deliver(float amount) {
        ToDeliver batch = getToDeliver().deliver(amount);
        normalDelivered += amount;
        measuredOutput += amount;
        return batch;
    }
    public void closeHour() {
        float rejected = overflow();
        getToDeliver().deliver(rejected);
        overflowLoss += rejected;
        measuredLosses += rejected;
        totalProduced = (float) measuredOutput;
        totalDeferred = getToDeliver().getAmount();
    }
    protected abstract String product();
    public Map<String, Double> closePeriod() {
        var detail = new LinkedHashMap<String, Double>();
        detail.put("delivered" + product(), normalDelivered);
        detail.put("closing" + product(), (double) getToDeliver().getAmount());
        detail.put("overflow" + product(), overflowLoss);
        detail.put("divertedGas", gasDiverted);
        detail.put("qualityLossGas", qualityLoss);
        detail.put("processLossGas", processLoss);
        normalDelivered = gasDiverted = qualityLoss = processLoss = overflowLoss = 0;
        return detail;
    }
    @Override public void reset() {
        super.reset();
        normalDelivered = gasDiverted = qualityLoss = processLoss = overflowLoss = 0;
    }
}
