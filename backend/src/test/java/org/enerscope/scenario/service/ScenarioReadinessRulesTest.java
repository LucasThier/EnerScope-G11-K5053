package org.enerscope.scenario.service;

import static org.junit.jupiter.api.Assertions.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.service.EconomicExample;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.enums.NodeStateEnum;
import org.enerscope.node.model.extraction.Well;
import org.enerscope.scenario.dto.ReadinessIssue;
import org.enerscope.scenario.dto.ReadinessIssue.Severity;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

/** The readiness rules as pure functions: what blocks a simulation, what only warns, and every missing field. */
class ScenarioReadinessRulesTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();
    private static final UUID NODE = UUID.fromString("11111111-1111-1111-1111-111111111111");

    private static Well node(int lifespanMonths, String startup) {
        Well well = new Well();
        ReflectionTestUtils.setField(well, "id", NODE);
        well.setName("Pozo A");
        well.setLifespanInMonths(lifespanMonths);
        well.setState(NodeStateEnum.RUNNING);
        well.setStartupDate(startup == null ? null : Instant.parse(startup));
        return well;
    }

    /** A complete simple-editor draft: horizon 2030 + 5, one volume income on {@link #NODE}, one fixed cost, one asset. */
    private static ObjectNode draft() {
        try {
            return (ObjectNode) MAPPER.readTree("""
                {"startYear":"2030","years":"5","currency":"USD","wacc":"7","entityId":"e1","entityName":"Operadora","taxRate":"30",
                 "rules":[
                  {"id":"r1","concept":"Venta","direction":"INCOME","driver":"OUTPUT_VOLUME","nodeId":"11111111-1111-1111-1111-111111111111",
                   "value":"10","unit":"Mt","factor":"0,01","from":"2031","to":"2035"},
                  {"id":"r2","concept":"Operación","direction":"EXPENSE","driver":"FIXED","nodeId":"","value":"5","unit":"","factor":"",
                   "from":"2031","to":"2035"}],
                 "assets":[{"id":"a1","concept":"Planta","nodeId":"","cost":"1000","residual":"0","purchase":"2030-12-31",
                   "service":"2031-01-01","life":"60"}]}
                """);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static List<String> paths(List<ReadinessIssue> issues) {
        return issues.stream().map(ReadinessIssue::path).toList();
    }

    @Test
    void aCompleteDraftHasNothingMissing() {
        var nodes = List.<BaseNode>of(node(120, "2031-01-01T00:00:00Z"));
        assertEquals(List.of(), ScenarioReadinessRules.draftFields(draft(), nodes));
        assertEquals(List.of(), ScenarioReadinessRules.draftRules(draft(), nodes));
    }

    @Test
    void anEmptyDraftBlocksOnIncomeAndOnlyWarnsAboutCostsAndAssets() {
        var d = draft();
        d.putArray("rules");
        d.putArray("assets");
        var issues = ScenarioReadinessRules.draftRules(d, List.of());
        assertEquals(List.of(
                ReadinessIssue.error("Ingresos", "rules", ScenarioReadinessRules.NO_INCOME),
                ReadinessIssue.warning("Costos", "rules", ScenarioReadinessRules.NO_EXPENSES),
                ReadinessIssue.warning("Inversion", "assets", ScenarioReadinessRules.NO_ASSETS)), issues);
        assertFalse(ScenarioReadinessRules.ready(issues));
    }

    @Test
    void withoutCostsOrAssetsTheScenarioIsStillReady() {
        var d = draft();
        d.withArray("rules").remove(1);
        d.putArray("assets");
        var issues = ScenarioReadinessRules.draftRules(d, List.of(node(120, null)));
        assertTrue(ScenarioReadinessRules.ready(issues));
        assertEquals(List.of(Severity.WARNING, Severity.WARNING), issues.stream().map(ReadinessIssue::severity).toList());
    }

    @Test
    void everyMissingFieldIsReportedWithItsSectionAndPathNotOnlyTheFirst() {
        var d = draft();
        d.put("wacc", "");
        d.put("entityName", " ");
        ((ObjectNode) d.withArray("rules").get(0)).put("value", "");
        ((ObjectNode) d.withArray("assets").get(0)).put("life", "0");
        var issues = ScenarioReadinessRules.draftFields(d, List.of(node(120, null)));
        assertEquals(List.of("wacc", "entityName", "assets.a1.life", "rules.r1.value"), paths(issues));
        assertEquals(List.of("General", "Impuestos", "Inversion", "Ingresos"), issues.stream().map(ReadinessIssue::section).toList());
        assertTrue(issues.stream().allMatch(ReadinessIssue::blocking));
        assertEquals("Ingresá un WACC no negativo.", issues.getFirst().message());
    }

    @Test
    void aVolumeRuleOnANodeWithZeroUsefulLifeBlocks() {
        var issues = ScenarioReadinessRules.draftRules(draft(), List.of(node(0, "2031-01-01T00:00:00Z")));
        var blocking = ScenarioReadinessRules.errors(issues);
        assertEquals(1, blocking.size());
        assertEquals("Ingresos", blocking.getFirst().section());
        assertEquals("rules.r1.nodeId", blocking.getFirst().path());
        assertTrue(blocking.getFirst().message().contains("«Pozo A» tiene vida útil 0"), blocking.getFirst().message());
        assertEquals(ReadinessIssue.FixIn.NODE, blocking.getFirst().fixIn(), "it is corrected on the node");
        assertFalse(ScenarioReadinessRules.ready(issues), "it blocks the simulation");
        assertTrue(ScenarioReadinessRules.configurationReady(issues), "but not the publication of the save");
    }

    /** A2 (2026-11-29): only the node rules are fixed on the node; every other item belongs to the configuration. */
    @Test
    void onlyTheNodeRulesAreFixedOnTheNodeAndTheyDoNotKeepASaveAsADraft() {
        var late = ScenarioReadinessRules.draftRules(draft(), List.of(node(120, "2036-01-01T00:00:00Z")));
        assertEquals(List.of(ReadinessIssue.FixIn.NODE), ScenarioReadinessRules.errors(late).stream().map(ReadinessIssue::fixIn).toList());
        assertTrue(ScenarioReadinessRules.configurationReady(late));

        var d = draft();
        d.put("wacc", "");
        ((ObjectNode) d.withArray("rules").get(0)).put("direction", "EXPENSE");
        var mixed = new java.util.ArrayList<ReadinessIssue>(ScenarioReadinessRules.draftFields(d, List.of(node(0, null))));
        mixed.addAll(ScenarioReadinessRules.draftRules(d, List.of(node(0, null))));
        assertTrue(mixed.stream().anyMatch(ReadinessIssue::fixedOnNode), mixed.toString());
        assertTrue(mixed.stream().filter(i -> !i.fixedOnNode()).allMatch(i -> i.fixIn() == ReadinessIssue.FixIn.CONFIGURATION));
        assertFalse(ScenarioReadinessRules.configurationReady(mixed), "the WACC and the missing income still keep it as a draft");
        assertTrue(ScenarioReadinessRules.configurationReady(List.of(ReadinessIssue.warning("Costos", "rules", ScenarioReadinessRules.NO_EXPENSES))));
        assertTrue(ScenarioReadinessRules.configurationReady(List.of()));
    }

    @Test
    void aNodeThatStartsAfterTheHorizonBlocksButOneStartingOnItsLastDayDoesNot() {
        var late = ScenarioReadinessRules.errors(ScenarioReadinessRules.draftRules(draft(), List.of(node(120, "2036-01-01T00:00:00Z"))));
        assertEquals(List.of("rules.r1.nodeId"), paths(late));
        assertTrue(late.getFirst().message().contains("01/01/2036") && late.getFirst().message().contains("(2035)"), late.getFirst().message());
        assertTrue(ScenarioReadinessRules.ready(ScenarioReadinessRules.draftRules(draft(), List.of(node(120, "2035-12-31T23:00:00Z")))));
    }

    @Test
    void aNodeNoRuleUsesNeverBlocks() {
        var d = draft();
        ((ObjectNode) d.withArray("rules").get(0)).put("driver", "FIXED");
        assertTrue(ScenarioReadinessRules.ready(ScenarioReadinessRules.draftRules(d, List.of(node(0, "2099-01-01T00:00:00Z")))));
    }

    @Test
    void aPublishedConfigurationWithoutIncomeIsNotReady() {
        var config = EconomicExample.mutate(tree -> {
            tree.putArray("adjustments");
            tree.putArray("contracts");
            tree.withArray("nodeProfiles").forEach(p -> {
                var rules = MAPPER.createArrayNode();
                p.withArray("rules").forEach(r -> { if (!"INCOME".equals(r.path("direction").asText())) rules.add(r); });
                ((ObjectNode) p).set("rules", rules);
            });
        });
        var issues = ScenarioReadinessRules.configurationRules(config, EconomicExample.version().getNodeSnapshot());
        assertEquals(List.of(ReadinessIssue.error("Ingresos", "rules", ScenarioReadinessRules.NO_INCOME)), ScenarioReadinessRules.errors(issues));
    }

    @Test
    void aContractRevenueCountsAsIncomeAndItsDeliveryNodeIsChecked() {
        var config = EconomicExample.mutate(tree -> {
            tree.putArray("adjustments");
            tree.withArray("nodeProfiles").forEach(p -> ((ObjectNode) p).putArray("rules"));
        });
        assertFalse(config.contracts().isEmpty());
        var healthy = EconomicExample.version().getNodeSnapshot();
        assertTrue(ScenarioReadinessRules.ready(ScenarioReadinessRules.configurationRules(config, healthy)));
        var delivery = config.contracts().getFirst().deliveryNodeId();
        healthy.stream().filter(n -> n.getId().equals(delivery)).forEach(n -> n.setLifespanInMonths(0));
        assertFalse(ScenarioReadinessRules.ready(ScenarioReadinessRules.configurationRules(config, healthy)));
    }

    /** Point 12: the shipped example configuration stays ready under the new rules. */
    @Test
    void theEconomicExampleFixtureIsStillReady() {
        EconomicConfiguration config = EconomicExample.configuration();
        var issues = ScenarioReadinessRules.configurationRules(config, EconomicExample.version().getNodeSnapshot());
        assertEquals(List.of(), issues);
    }
}
