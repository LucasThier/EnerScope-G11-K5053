package org.enerscope.simulator.auxiliary;

public interface ISeaTerminal {
    void addBoat();
    void restBoat();
    boolean shipAbleToDock();
    ToDeliver getToDeliver();
    default float availableForLoading(int hour) { return getToDeliver().getAmount(); }
    ToDeliver deliver(float amount);
}
