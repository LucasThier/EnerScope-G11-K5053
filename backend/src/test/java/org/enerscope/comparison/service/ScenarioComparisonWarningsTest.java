package org.enerscope.comparison.service;

import java.util.*;
import org.enerscope.comparison.dto.ComparisonResultDTO;
import org.enerscope.comparison.model.enums.ComparabilityWarning;
import org.enerscope.comparison.model.enums.EvaluationMode;
import org.junit.jupiter.api.Test;

import static org.enerscope.comparison.model.enums.ComparabilityWarning.*;
import static org.enerscope.comparison.service.ComparisonFixtures.*;
import static org.junit.jupiter.api.Assertions.*;

/** The warnings about which simulations were compared: their number of rounds and the ones chosen although stale. */
class ScenarioComparisonWarningsTest {

    final ScenarioComparisonCalculator calculator = new ScenarioComparisonCalculator();

    static ScenarioMetrics withRounds(String name, int rounds) {
        ScenarioMetrics m = scenario(PROJECT, "P", name, "USD", 5, EvaluationMode.PROBABILISTIC, Map.of(), Map.of());
        return new ScenarioMetrics(m.evaluationId(), m.projectId(), m.projectName(), m.versionId(), m.versionName(),
                m.scenarioId(), m.scenarioName(), m.deleted(), m.evaluatedAt(), m.mode(), rounds, m.currency(), m.startYear(),
                m.years(), m.wacc(), m.simulationAlgorithm(), m.simulationCalculationVersion(), "9223372036854775807",
                m.metrics(), m.nodes(), m.annual());
    }

    static List<ComparabilityWarning> codes(ComparisonResultDTO result) {
        return result.warnings().stream().map(ComparisonResultDTO.Warning::code).toList();
    }

    @Test
    void differentRoundCountsAreWarnedAboutNamingEveryScenario() {
        var a = withRounds("A", 5);
        var b = withRounds("B", 10);

        var result = calculator.compare(List.of(a, b), null, null);

        assertEquals(List.of(DIFFERENT_ROUND_COUNT), codes(result));
        assertEquals(List.of(a.evaluationId(), b.evaluationId()), result.warnings().getFirst().evaluationIds());
        assertEquals("Las simulaciones comparadas tienen distinta cantidad de rondas.", result.warnings().getFirst().message());
        assertEquals(List.of(5, 10), result.scenarios().stream().map(ComparisonResultDTO.Scenario::rounds).toList());
        assertEquals("9223372036854775807", result.scenarios().getFirst().seed());
    }

    @Test
    void theSameRoundCountHasNoWarning() {
        assertEquals(List.of(), codes(calculator.compare(List.of(withRounds("A", 5), withRounds("B", 5)), null, null)));
    }

    @Test
    void everyStaleEvaluationGetsItsOwnWarningBeforeTheOthers() {
        var a = withRounds("A", 5);
        var b = withRounds("B", 10);
        var c = withRounds("C", 10);

        var result = calculator.compare(List.of(a, b, c), null, null, Set.of(c.evaluationId(), a.evaluationId()));

        assertEquals(List.of(STALE_EVALUATION, STALE_EVALUATION, DIFFERENT_ROUND_COUNT), codes(result));
        assertEquals(List.of(a.evaluationId()), result.warnings().get(0).evaluationIds());
        assertEquals(List.of(c.evaluationId()), result.warnings().get(1).evaluationIds());
    }
}
