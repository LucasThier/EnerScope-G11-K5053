package org.enerscope.economic.repository;
import java.time.Instant;
import java.util.*;
import org.enerscope.economic.model.EconomicJob;
import org.enerscope.economic.model.enums.EconomicJobStatus;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;
public interface EconomicJobRepository extends JpaRepository<EconomicJob,UUID> {
    List<EconomicJob> findByScenarioIdOrderByCreatedAtDesc(UUID scenarioId);
    boolean existsByVersionIdIn(Collection<UUID> versionIds);

    /** The newest job of each of these scenarios, without its input (one query, whatever the history). Ties may repeat a scenario. */
    @Query("select new org.enerscope.economic.repository.LatestJob(j.id, j.scenario.id, j.status, j.completedRounds, j.rounds, "
            + "j.errorMessage, j.createdAt) from EconomicJob j where j.scenario.id in :ids and j.createdAt = "
            + "(select max(x.createdAt) from EconomicJob x where x.scenario.id = j.scenario.id)")
    List<LatestJob> findLatestByScenarioIdIn(@Param("ids") Collection<UUID> ids);

    /** Which of these scenarios have a queued or running job. */
    @Query("select distinct j.scenario.id from EconomicJob j where j.scenario.id in :ids and j.status in :statuses")
    List<UUID> scenarioIdsWithJobIn(@Param("ids") Collection<UUID> ids, @Param("statuses") Collection<EconomicJobStatus> statuses);
    boolean existsByScenarioIdAndStatusIn(UUID scenarioId,Collection<EconomicJobStatus> statuses);
    Optional<EconomicJob> findByIdAndScenarioId(UUID id,UUID scenarioId);
    List<EconomicJob> findByVersionIdOrderByCreatedAtDesc(UUID versionId);
    Optional<EconomicJob> findByIdAndVersionId(UUID id,UUID versionId);
    Optional<EconomicJob> findByEvaluationId(UUID evaluationId);
    Optional<EconomicJob> findFirstByStatusOrderByCreatedAtAsc(EconomicJobStatus status);
    @Modifying(clearAutomatically=true,flushAutomatically=true)
    @Query("update EconomicJob j set j.status=:running, j.startedAt=:now where j.id=:id and j.status=:queued")
    int claim(@Param("id") UUID id,@Param("queued") EconomicJobStatus queued,
        @Param("running") EconomicJobStatus running,@Param("now") Instant now);
    @Modifying(clearAutomatically=true,flushAutomatically=true)
    @Query("update EconomicJob j set j.status=:interrupted,j.finishedAt=:now,j.errorMessage='Server restarted before completion' where j.status in :pending")
    int interruptPending(@Param("pending") Collection<EconomicJobStatus> pending,
        @Param("interrupted") EconomicJobStatus interrupted,@Param("now") Instant now);
}
