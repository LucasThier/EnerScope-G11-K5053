package org.enerscope.simulator.simNode;

import java.util.*;
import org.enerscope.node.model.BaseNode;

public abstract class SimConsumption extends SimBaseNode {
    private final List<SimBaseNode> sources = new ArrayList<>();
    private final Map<SimBaseNode, Float> quotas = new HashMap<>();
    private final double[] normal = new double[4], surplus = new double[4];
    private int demandHour = -1;
    private float unmet;
    protected SimConsumption(BaseNode node) { super(node); }
    protected abstract float demand(int season);
    public static int season(int hour) { return hour % 8760 / 2190; }
    @Override public void addPreviousNode(SimBaseNode source) {
        if (!(source instanceof SimBaseLiquefactionPlant)) sources.add(source);
    }
    public void setNormalQuota(SimBaseNode source, float quota) { quotas.put(source, quota); }
    @Override protected void activeAction(int hour) {
        demandHour = hour;
        float requested = demand(season(hour));
        maxPossibleProduced += requested;
        double receivedTotal = 0;
        double remaining = requested;
        // Equal shares, redistributing the shortfall of a source limited by its stock or hourly quota.
        var available = new LinkedHashMap<SimBaseNode, Float>();
        for (var source : sources) {
            float amount = Math.min(source.getToDeliver().getAmount(), quotas.getOrDefault(source, Float.MAX_VALUE));
            if (amount > 0) available.put(source, amount);
        }
        while (remaining > 0 && !available.isEmpty()) {
            double share = remaining / available.size();
            boolean saturated = available.values().stream().anyMatch(value -> value <= share);
            var it = available.entrySet().iterator();
            while (it.hasNext()) {
                var entry = it.next();
                if (saturated && entry.getValue() > share) continue;
                float amount = (float) Math.min(remaining, Math.min(entry.getValue(), share));
                receivedTotal += receive(entry.getKey(), amount).getAmount();
                remaining = Math.max(0, requested - receivedTotal);
                it.remove();
            }
        }
        unmet = (float) remaining;
        stepOutput = (float) receivedTotal;
        normal[season(hour)] += receivedTotal;
    }
    public float unmet(int hour) { return demandHour == hour ? unmet : 0; }
    public void acceptSurplus(int hour, float amount) {
        surplus[season(hour)] += amount;
        unmet -= amount;
        measuredInput += amount;
        measuredOutput += amount;
        totalProduced = (float) measuredOutput;
    }
    public Map<String, Double> closePeriod() {
        var detail = new LinkedHashMap<String, Double>();
        for (int i = 0; i < 4; i++) {
            detail.put("normalGas" + i, normal[i]);
            detail.put("surplusGas" + i, surplus[i]);
        }
        Arrays.fill(normal, 0);
        Arrays.fill(surplus, 0);
        return detail;
    }
    @Override public void reset() {
        super.reset();
        closePeriod();
        demandHour = -1;
        unmet = 0;
    }
}
