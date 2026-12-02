package org.enerscope.simulator.simNode;

import lombok.Getter;
import lombok.Setter;
import org.enerscope.node.model.export.SeaportTerminal;
import org.enerscope.simulator.auxiliary.ISeaTerminal;
import org.enerscope.simulator.results.ResultPerNode;
import org.enerscope.simulator.auxiliary.ToDeliver;

import java.util.ArrayList;
import java.util.List;

@Getter
@Setter
public
class SimSeaportTerminal extends SimBaseNode implements ISeaTerminal {
    private float intermediateStorage;
    protected int shipCapacity;
    private ToDeliver amountInIntermediateStorage;
    protected int amountOfShip;
    private int receivingHour = -1;
    private List<SimGroundBasedLiquefactionPlant> simGroundBasedLiquefactionPlants;

    public SimSeaportTerminal(SeaportTerminal seaportTerminal){
        super(seaportTerminal);
        this.intermediateStorage = seaportTerminal.getIntermediateStorage();
        this.shipCapacity = seaportTerminal.getShipCapacity();
        this.amountInIntermediateStorage = new ToDeliver(0,0);
        this.amountOfShip = 0;
        simGroundBasedLiquefactionPlants = new ArrayList<>();
    }

    @Override
    protected void activeAction(int time){

        receivingHour = time;
        float amountToTake =  (float) simGroundBasedLiquefactionPlants.stream().mapToDouble(SimBaseNode -> SimBaseNode.getToDeliver().getAmount()).sum();
        ToDeliver toProcess;

        float capacity = intermediateStorage - amountInIntermediateStorage.getAmount();

        maxPossibleProduced += intermediateStorage;

        if(amountToTake >= capacity){
            toProcess = takeEqualAmounts(simGroundBasedLiquefactionPlants,capacity);
        } else {
            toProcess = calculateAndTakeAll(simGroundBasedLiquefactionPlants);
        }

        amountInIntermediateStorage.setAmount(amountInIntermediateStorage.getAmount() + toProcess.getAmount());
        stepOutput = toProcess.getAmount();
    }

    @Override
    public ToDeliver getToDeliver() {
        return amountInIntermediateStorage;
    }

    @Override
    public ToDeliver deliver(float amount){
        totalDeferred -= amount;
        if (amount <= amountInIntermediateStorage.getAmount()) return amountInIntermediateStorage.deliver(amount);
        ToDeliver batch = amountInIntermediateStorage.deliver(amountInIntermediateStorage.getAmount());
        ToDeliver direct = takeEqualAmounts(simGroundBasedLiquefactionPlants, amount - batch.getAmount());
        measuredOutput += direct.getAmount();
        batch.mix(direct);
        return batch;
    }

    @Override public float availableForLoading(int hour) {
        float stored = amountInIntermediateStorage.getAmount();
        if (receivingHour != hour) return stored;
        return stored + (float) simGroundBasedLiquefactionPlants.stream().mapToDouble(p -> p.getToDeliver().getAmount()).sum();
    }
    public void refillAfterLoading(int hour) {
        if (receivingHour != hour) return;
        float free = intermediateStorage - amountInIntermediateStorage.getAmount();
        if (free <= 0) return;
        ToDeliver received = takeEqualAmounts(simGroundBasedLiquefactionPlants, free);
        amountInIntermediateStorage.mix(received);
        measuredOutput += received.getAmount();
        totalProduced = (float) measuredOutput;
        totalDeferred = amountInIntermediateStorage.getAmount();
    }

    public void addBoat(){
        amountOfShip += 1;
    }
    public void restBoat(){
        amountOfShip -= 1;
    }

    public boolean shipAbleToDock(){
        return amountOfShip < shipCapacity;
    }

    @Override
    public void addPreviousNode(SimBaseNode simBaseNode){
        simGroundBasedLiquefactionPlants.add((SimGroundBasedLiquefactionPlant) simBaseNode);
    }

    @Override
    public ResultPerNode createResult() {
        return new ResultPerNode(this.id, SeaportTerminal.class.getSimpleName(),totalProduced,totalDeferred,maxPossibleProduced);
    }

    @Override
    public void reset() {
        super.reset();
        receivingHour = -1;
        this.amountInIntermediateStorage = new ToDeliver(0,0);
        this.amountOfShip = 0;
    }
}
