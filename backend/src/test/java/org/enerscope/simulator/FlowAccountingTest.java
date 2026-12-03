package org.enerscope.simulator;

import java.util.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import org.enerscope.economic.model.configuration.*;
import org.enerscope.economic.model.enums.*;
import org.enerscope.economic.service.*;
import static java.math.BigDecimal.ONE;
import static java.math.BigDecimal.ZERO;
import org.enerscope.node.model.*;
import org.enerscope.node.model.export.*;
import org.enerscope.node.model.extraction.*;
import org.enerscope.node.model.liquefaction.*;
import org.enerscope.economic.model.configuration.EconomicConfiguration.SurplusRoute;
import org.enerscope.probabilistic.ConstantValue;
import org.enerscope.simulator.auxiliary.ToDeliver;
import org.enerscope.simulator.simNode.*;
import org.enerscope.version.model.Version;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import static org.junit.jupiter.api.Assertions.*;

class FlowAccountingTest {
    private <T extends BaseNode> T node(T n) {
        ReflectionTestUtils.setField(n, "id", UUID.randomUUID());
        n.setName(n.getClass().getSimpleName());
        n.setLifespanInMonths(120);
        return n;
    }
    private NodeConnection edge(BaseNode from, BaseNode to) {
        return new NodeConnection(UUID.randomUUID(), from.getId(), to.getId());
    }
    private Well well(float capacity, float richness) {
        Well w = node(new Well());
        w.setMaxCollectionCapacity(capacity);
        w.setGasRichness(richness);
        return w;
    }
    private Simulator run(List<BaseNode> nodes, List<NodeConnection> edges, List<SurplusRoute> routes, int years) {
        Version v = new Version("flow", null, nodes, edges, List.of(), List.of(), List.of());
        Simulator s = new Simulator(v, 2031, 7, routes);
        s.simulate(years);
        return s;
    }
    private AnnualNodeMetrics first(Simulator s, BaseNode n) {
        return s.getAnnualMetrics().stream().filter(m -> m.nodeId().equals(n.getId())).findFirst().orElseThrow();
    }
    @Test void maintenanceRestartsAtTheNaturalFlowAcrossFiveYears() {
        var w = well(100, 1);
        w.setDeclineCurve(new ConstantValue(10f));
        w.setMaintenanceIntervalInDays(30);
        w.setMaintenanceDuration(24);
        var gather = node(new GatheringNetwork());
        gather.setMaxTransportCapacity(100);
        var treatment = node(new TreatmentPlant()); treatment.setMaxTreatmentCapacity(100);
        var receiver = node(new IndustrialConsumption()); receiver.setConsumption(100);
        var s = run(List.of(w,gather,treatment,receiver),
                List.of(edge(w,gather), edge(gather,treatment), edge(treatment,receiver)), List.of(), 5);
        var received = s.getAnnualMetrics().stream().filter(m -> m.nodeId().equals(receiver.getId())).toList();
        var years = s.getAnnualMetrics().stream().filter(m -> m.nodeId().equals(w.getId())).toList();
        for (int y = 0; y < 5; y++) {
            int hours = 0;
            for (int h = y * 8760; h < (y+1)*8760; h++) if (h % 744 < 720) hours++;
            assertEquals(hours, years.get(y).operatingHours().intValueExact());
            assertEquals(hours * (100 - 10 * y), years.get(y).output().doubleValue(), .01);
            assertEquals(years.get(y).output().doubleValue(), received.get(y).input().doubleValue(), .01);
        }
        var sw = new SimWell(w);
        for (int h = 0; h <= 1488; h++) {
            sw.simulate(h);
            if (h == 720 || h == 743) assertEquals(0, sw.getToDeliver().getAmount());
            if (h == 744) assertEquals(100, sw.getToDeliver().getAmount(), .0001);
        }
        assertEquals(100, sw.getToDeliver().getAmount(), .0001);
        sw.reset(); sw.simulate(0);
        assertEquals(100, sw.getToDeliver().getAmount());
    }
    @Test void collectionChargesOnlyFreshGas() {
        var g = node(new GatheringNetwork()); g.setLength(1); g.setLossPerMeter(10); g.setMaxTransportCapacity(200);
        var network = new SimGatheringNetwork(g);
        var source = new SimWell(well(100,1));
        network.addPreviousNode(source);
        network.setToDeliver(new ToDeliver(50,0));
        source.simulate(0); network.simulate(0); network.simulate(1);
        assertEquals(140, network.getToDeliver().getAmount());
        assertEquals(10, network.getMeasuredLosses());
    }
    @Test void treatmentAccountsForAnnualSurplusAndStorage() {
        var w = well(100, .9f);
        var g = node(new GatheringNetwork()); g.setMaxTransportCapacity(100);
        var p = node(new TreatmentPlant()); p.setMaxTreatmentCapacity(120); p.setTreatedGasStorage(35);
        var c = node(new IndustrialConsumption()); c.setConsumption(70);
        var s = run(List.of(w,g,p,c),List.of(edge(w,g),edge(g,p),edge(p,c)),List.of(),1);
        var detail = first(s,p).detail();
        assertEquals(87600, detail.get("qualityLossGas"), .04);
        assertEquals(70*8760, detail.get("deliveredTreatedGas"), .02);
        assertEquals(35, detail.get("closingTreatedGas"));
        assertEquals(175200-35, detail.get("overflowTreatedGas"), .02);
    }
    @Test void suppliersShareResidualDemandAfterNormalQuota() {
        var a = well(100,.6f); var b = well(100,.6f);
        var g = node(new GatheringNetwork()); g.setMaxTransportCapacity(200);
        var p = node(new TreatmentPlant()); p.setMaxTreatmentCapacity(100);
        var q = node(new TreatmentPlant()); q.setMaxTreatmentCapacity(100);
        var c = node(new IndustrialConsumption()); c.setConsumption(80);
        var s = run(List.of(a,b,g,p,q,c),List.of(edge(a,g),edge(b,g),edge(g,p),edge(g,q),edge(p,c),edge(q,c)),
                List.of(new SurplusRoute(p.getId(),c.getId(),50),new SurplusRoute(q.getId(),c.getId(),0)),1);
        var consumption = first(s,c);
        assertEquals(50*2190, consumption.detail().get("normalGas0"), .01);
        assertEquals(30*2190, consumption.detail().get("surplusGas0"), .01);
        assertEquals(80*8760, consumption.input().doubleValue(), .01);
        assertEquals(40*8760, first(s,p).detail().get("qualityLossGas"), .05);
        assertEquals(30*8760, first(s,p).detail().get("divertedGas")+first(s,q).detail().get("divertedGas"), .05);
    }
    @Test void seasonalDeliveriesReachTheLedgerAndNpvInFrozenRounds() {
        var w = well(100, 1);
        var g = node(new GatheringNetwork()); g.setMaxTransportCapacity(100);
        var p = node(new TreatmentPlant()); p.setMaxTreatmentCapacity(100);
        var c = node(new InternalConsumption());
        c.setConsumptionSummer(80); c.setConsumptionAutumn(80); c.setConsumptionWinter(80); c.setConsumptionSpring(80);
        var v = new Version("billing", null, List.of(w,g,p,c), List.of(edge(w,g),edge(g,p),edge(p,c)), List.of(),List.of(),List.of());
        var date = LocalDate.of(2031,12,31);
        var two = BigDecimal.valueOf(2);
        var tariffs = List.of(new EconomicRule.DistributionTariff(two,ONE), new EconomicRule.DistributionTariff(two,null),
                new EconomicRule.DistributionTariff(two,ZERO), new EconomicRule.DistributionTariff(two,ONE));
        var rule = new EconomicRule("sale","Gas","A",null,Direction.INCOME,CashClassification.CASH,Driver.DISTRIBUTED_VOLUME,
                two,"gas","USD",date,date,List.of(new Occurrence(date,date)),tariffs);
        var profile = new NodeEconomicProfile(c.getId(), List.of(new Ownership("A",ONE)), List.of(rule));
        var config = new EconomicConfiguration(2030,1,"USD",ZERO,
                List.of(new TaxEntity("A","A","AR",ZERO,false,ZERO,null,ONE,0)), Set.of("A"),List.of(profile),
                List.of(),List.of(),List.of(),List.of(new TaxTreatment("Gas","A",date,date,TaxClassification.TAXABLE,ZERO)),
                List.of(new MetricConversion(c.getId(),Driver.DISTRIBUTED_VOLUME,"SIMULATOR_UNIT","gas",ONE,null)),
                List.of(new SurplusRoute(p.getId(),c.getId(),50)));
        var codec = new EconomicInputCodec(EconomicExample.MAPPER);
        var frozen = codec.freeze(v,config,2,17);
        var engine = new EconomicEngine(new EconomicValidator(), new EconomicIndicatorsCalculator());
        for (int i = 0; i < 2; i++) {
            var snapshot = new EconomicSimulationAdapter().simulate(codec.thaw(frozen),config,Simulator.seedForRound(17,i));
            var result = engine.calculate(config,snapshot.metrics());
            // Summer earns 50 × 2 + 30 × 1 per hour. Autumn inherits 2; winter explicitly pays 0 for surplus.
            assertEquals(2190L * (130+160+100+130),result.npv().longValueExact());
            assertEquals(result.npv(),result.periods().get(1).cashFlow());
            assertEquals(8,result.entries().size());
            assertEquals(2190L * 30,result.entries().stream().filter(e -> e.sourceRuleId().endsWith("surplusGas0"))
                    .findFirst().orElseThrow().amount().longValueExact());
        }
    }
    @Test void loadingFromGroundOrFloatingPlantWithNoStorageUsesTheShipsHourlyLimit() {
        for (boolean floating : new boolean[]{false, true}) {
            SimBaseLiquefactionPlant plant;
            SimSeaportTerminal terminal = null;
            var carrier = node(new LNGCarrier()); carrier.setShipCapacity(120f); carrier.setFullLoadTime(2f);
            var ship = new SimLNGCarrier(carrier);
            if (floating) {
                var unit = node(new FLNGUnit());
                unit.setIntermediateStorage(0f); unit.setMTPARatio(100f); unit.setMaxProcessingCapacity(100f);
                unit.setGasConsumption(0f); unit.setShipCapacity(1);
                plant = new SimFLNGUnit(unit); ship.addPreviousNode(plant);
            } else {
                var land = node(new GroundBasedLiquefactionPlant());
                land.setIntermediateStorage(0f); land.setMTPARatio(100f); land.setMaxProcessingCapacity(100f); land.setGasConsumption(0f);
                plant = new SimGroundBasedLiquefactionPlant(land);
                var port = node(new SeaportTerminal()); port.setIntermediateStorage(0f); port.setShipCapacity(1);
                terminal = new SimSeaportTerminal(port); terminal.addPreviousNode(plant); ship.addPreviousNode(terminal);
            }
            var source = new SimWell(well(100,1)); plant.addPreviousNode(source);
            ship.simulate(0);
            source.simulate(1); plant.simulate(1);
            if (terminal != null) terminal.simulate(1);
            ship.simulate(1);
            if (terminal != null) terminal.refillAfterLoading(1);
            plant.closeHour();
            assertEquals(60, ship.getMeasuredInput());
            assertEquals(0, ship.getMeasuredExported());
            assertEquals(40, plant.closePeriod().get("overflowLng"));
        }
    }
    @Test void zeroTankAllowsDirectDispatchAndOnlyBypassAvoidsConversion() {
        for (float accepted : new float[]{0,20,40}) {
            var physical = node(new GroundBasedLiquefactionPlant());
            physical.setIntermediateStorage(0f); physical.setMTPARatio(50f);
            physical.setGasConsumption(20f); physical.setMaxProcessingCapacity(250f);
            var plant = new SimGroundBasedLiquefactionPlant(physical);
            var feed = new SimWell(well(250,1)); feed.simulate(0);
            plant.addPreviousNode(feed); plant.simulate(0);
            assertEquals(60, plant.deliver(60).getAmount());
            assertEquals(100, plant.availableSurplusGas(), .001);
            plant.divert(accepted / .4f); plant.closeHour();
            var d = plant.closePeriod();
            assertEquals(40 - accepted, d.get("overflowLng"), .001);
            assertEquals(accepted / .4, d.get("divertedGas"), .001);
            assertEquals(50 - accepted / 2, d.get("processLossGas"), .001);
        }
    }
}
