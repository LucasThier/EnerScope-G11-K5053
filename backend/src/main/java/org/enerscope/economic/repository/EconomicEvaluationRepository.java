package org.enerscope.economic.repository;
import java.util.*;
import org.enerscope.economic.model.EconomicEvaluation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
public interface EconomicEvaluationRepository extends JpaRepository<EconomicEvaluation, UUID> {
    boolean existsByVersionIdIn(java.util.Collection<UUID> versionIds);
    List<EconomicEvaluation> findByScenarioIdOrderByCreatedAtDesc(UUID scenarioId);

    /**
     * The newest evaluation of each of these scenarios, in one query (the history is not read). A tie on the timestamp can
     * return two rows for one scenario: the caller keeps one.
     */
    @Query("select e from EconomicEvaluation e where e.scenario.id in :ids and e.createdAt = "
            + "(select max(x.createdAt) from EconomicEvaluation x where x.scenario.id = e.scenario.id)")
    List<EconomicEvaluation> findLatestByScenarioIdIn(@Param("ids") java.util.Collection<UUID> ids);
    Optional<EconomicEvaluation> findByIdAndScenarioId(UUID id, UUID scenarioId);
    List<EconomicEvaluation> findByVersionIdOrderByCreatedAtDesc(UUID versionId);
    Optional<EconomicEvaluation> findByIdAndVersionId(UUID id, UUID versionId);
}
