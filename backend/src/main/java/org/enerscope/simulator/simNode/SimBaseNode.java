package org.enerscope.simulator.simNode;

import lombok.Getter;
import lombok.Setter;
import org.enerscope.node.model.BaseNode;
import org.enerscope.simulator.auxiliary.FlagOfInactivity;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.auxiliary.ToDeliver;
import org.enerscope.simulator.auxiliary.ISeaTerminal;

import java.util.List;
import java.util.UUID;

@Getter
@Setter
public abstract class  SimBaseNode {
    protected UUID id;
    protected int maintenanceIntervalInDays;
    protected int maintenanceDuration;
    protected int lifespanInMonths;
    protected boolean active;
    protected int timeStartOfInactivity;
    protected int timeSinceLastMaintenance;
    protected FlagOfInactivity flagOfInactivity;
    protected ToDeliver toDeliver;
    protected int lastSimulatedTime;
    protected float totalProduced;
    protected float totalDeferred;
    protected float maxPossibleProduced;
    protected double measuredInput, measuredOutput, measuredExported, measuredLosses;
    protected long measuredOperatingHours, measuredEvents;
    /**
     * The hourly capacity added over the hours the node operated, in double precision so yearly differences stay
     * exact over a long horizon (the float {@link #maxPossibleProduced} accumulates the same amounts for the
     * per-round result). Only grows in nodes that are {@link #capacityBound()}.
     */
    protected double measuredCapacity;
    protected float stepOutput;
    protected boolean calendarControlled;
    protected int operatingAgeHours = -1;


    SimBaseNode(BaseNode baseNode){
        this.id = baseNode.getId();
        this.maintenanceIntervalInDays = baseNode.getMaintenanceIntervalInDays();
        this.maintenanceDuration = baseNode.getMaintenanceDuration();
        this.lifespanInMonths = baseNode.getLifespanInMonths();
        this.active = true;
        this.timeStartOfInactivity = 0;
        this.toDeliver = new ToDeliver(0,0);
        lastSimulatedTime = -1;
        this.totalDeferred = 0;
        this.totalProduced = 0;
        this. maxPossibleProduced = 0;
    }

    protected void checkLifeSpan(int time){
        if (calendarControlled) return;
        if (time/24 >= lifespanInMonths*30){
            flagOfInactivity = FlagOfInactivity.OverLifeSpan;
            timeStartOfInactivity = time;
            active = false;
        }
    }

    protected void checkInactivity(int time){
        // Maintenance transitions before production so the first hour after a stop is productive.
    }

    protected void checkMaintenanceNeeded(int time){
        if (timeSinceLastMaintenance/24 >= maintenanceIntervalInDays){
            active = false;
            flagOfInactivity = FlagOfInactivity.Maintenance;
            timeStartOfInactivity = time;
        }
    }

    public void simulate(int time){
        before(time);
        stepOutput = 0;
        float producedThisStep = 0;
        lastSimulatedTime = time;
        if(active){
            timeSinceLastMaintenance++;
            measuredOperatingHours++;
            activeAction(time);
            checkLifeSpan(time);
            producedThisStep = Math.max(0, stepOutput);
        } else {
            inactiveAction(time);
            producedThisStep = 0;
        }
        measuredOutput += producedThisStep;
        totalProduced = (float) measuredOutput;
        totalDeferred = getToDeliver().getAmount();
    }

    protected void before(int time){
        if (active && maintenanceIntervalInDays > 0) checkMaintenanceNeeded(time);
        if (!active && flagOfInactivity == FlagOfInactivity.Maintenance
                && time - timeStartOfInactivity >= maintenanceDuration) {
            if (!calendarControlled && (long) time >= (long) lifespanInMonths * 30 * 24) {
                flagOfInactivity = FlagOfInactivity.OverLifeSpan;
                return;
            }
            active = true;
            flagOfInactivity = null;
            timeSinceLastMaintenance = 0;
            maintenanceCompleted();
        }
    }

    protected void maintenanceCompleted() {}

    /**
     * Whether the node has a real throughput limit, so that what it takes in over {@link #measuredCapacity} is how
     * much of its capacity it used. True for gathering networks, treatment plants, compressing plants, pipelines,
     * pipeline connections and liquefaction plants. False for wells (their maximum is their production potential),
     * carriers (what they loaded), seaport terminals (their storage) and consumptions (what they requested).
     */
    public boolean capacityBound() { return false; }

    /** Adds one operating hour's capacity to both accumulators; the float one keeps its exact previous value. */
    protected void addCapacity(float hourly) {
        maxPossibleProduced += hourly;
        measuredCapacity += hourly;
    }

    protected void activeAction(int time){}
    protected void inactiveAction(int time){
        checkInactivity(time);
    }

    public ToDeliver deliver(float amount){
        totalDeferred -= amount;
        return toDeliver.deliver(amount);
    }

    public boolean readyToBeProcessed(int time) {
        return true;
    }

    public ToDeliver takeEqualAmounts(List<? extends SimBaseNode> items, float capacity) {
        List<? extends SimBaseNode> itemsThatProduced = items.stream().filter(item -> item.getToDeliver().getAmount() > 0).toList();

        if (itemsThatProduced.isEmpty() || capacity <= 0) {
            return new ToDeliver(0,0);
        }

        float quantityToTake = capacity / itemsThatProduced.size();

        List<? extends SimBaseNode> withMore = itemsThatProduced.stream().filter(item -> item.getToDeliver().getAmount() >= quantityToTake).toList();

        List<? extends SimBaseNode> withLess = itemsThatProduced.stream().filter(item -> item.getToDeliver().getAmount() < quantityToTake).toList();

        if (withLess.isEmpty()) {
            List<ToDeliver> toDelivers = withMore.stream().map(simBaseNode -> receive(simBaseNode, quantityToTake)).toList();
            ToDeliver toDeliver1 = new ToDeliver(0,0);
            toDeliver1.mix(toDelivers);
            return toDeliver1;
        } else {
            ToDeliver takenFromLess = calculateAndTakeAll(withLess);
            ToDeliver remainingTaken = takeEqualAmounts(withMore, capacity - takenFromLess.getAmount());
            takenFromLess.mix(remainingTaken);
            return takenFromLess;
        }
    }

    public ToDeliver calculateAndTakeAll(List<? extends SimBaseNode> items) {
        List<ToDeliver> toDelivers = items.stream().map(item -> receive(item, item.getToDeliver().getAmount())).toList();
        ToDeliver toDeliver1 = new ToDeliver(0,0);
        toDeliver1.mix(toDelivers);
        return toDeliver1;
    }

    public void addPreviousNode(SimBaseNode simBaseNode){}

    protected ToDeliver receive(SimBaseNode source, float amount) {
        ToDeliver received = source.deliver(amount);
        measuredInput += received.getAmount();
        return received;
    }

    public abstract ResultPerNode createResult();

    protected ToDeliver receive(ISeaTerminal source, float amount) {
        ToDeliver received = source.deliver(amount);
        measuredInput += received.getAmount();
        return received;
    }

    public void reset(){
        measuredInput = measuredOutput = measuredExported = measuredLosses = 0;
        measuredOperatingHours = measuredEvents = 0;
        measuredCapacity = 0;
        stepOutput = 0;
        timeSinceLastMaintenance = 0;
        flagOfInactivity = null;
        operatingAgeHours = -1;
        lastSimulatedTime = -1;
        this.totalDeferred = 0;
        this.totalProduced = 0;
        this. maxPossibleProduced = 0;
        this.active = true;
        this.timeStartOfInactivity = 0;
        this.toDeliver = new ToDeliver(0,0);
    }
}
