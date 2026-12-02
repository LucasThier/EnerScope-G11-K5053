package org.enerscope.scenario.dto;
import java.util.*;
import com.fasterxml.jackson.databind.JsonNode;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
/**
 * The configuration screen's state for one scenario.
 *
 * @param errors  the blocking messages of the last save (kept for older clients); empty after a publish
 * @param missing every item the last save reported, blocking ({@code ERROR}) or not ({@code WARNING}); a save with an
 *                {@code ERROR} is stored as the draft, one with only warnings is published
 */
public record ScenarioConfigurationDTO(String token, String sourceToken,
                                       EconomicConfiguration configuration, List<OperationalNode> nodes, SaveRequest draft,
                                       EconomicDraftDTO legacyDraft, List<String> errors,
                                       boolean draftOperationsIgnored, List<ReadinessIssue> missing, List<Connection> connections) {
 public record Connection(UUID plantId, UUID consumptionId) {}
 public ScenarioConfigurationDTO(String token,String sourceToken,EconomicConfiguration configuration,List<OperationalNode> nodes,
        SaveRequest draft,EconomicDraftDTO legacyDraft,List<String> errors,boolean ignored,List<ReadinessIssue> missing) {
  this(token,sourceToken,configuration,nodes,draft,legacyDraft,errors,ignored,missing,List.of());
 }
 /** Compatibility constructor for callers that predate {@code missing}. */
 public ScenarioConfigurationDTO(String token,String sourceToken,EconomicConfiguration configuration,List<OperationalNode> nodes,
                                 SaveRequest draft,EconomicDraftDTO legacyDraft,List<String> errors,boolean draftOperationsIgnored) {
  this(token,sourceToken,configuration,nodes,draft,legacyDraft,errors,draftOperationsIgnored,List.of());
 }
 /** Compatibility constructor for callers that predate {@code draftOperationsIgnored}. */
 public ScenarioConfigurationDTO(String token,String sourceToken,EconomicConfiguration configuration,List<OperationalNode> nodes,
                                 SaveRequest draft,EconomicDraftDTO legacyDraft,List<String> errors) {
  this(token,sourceToken,configuration,nodes,draft,legacyDraft,errors,false);
 }
 public record Field(String name,String type) {}
 public record OperationalNode(UUID id,UUID identity,String name,String type,List<Field> fields,Map<String,JsonNode> values) {}
 public record SaveRequest(String token,String sourceToken,JsonNode editor,JsonNode configuration,
                           Map<UUID,Map<String,JsonNode>> operations) {}
 /**
  * Whether one scenario can be simulated now.
  *
  * @param errors  the blocking messages (strings, as before)
  * @param missing every item, blocking and not, with its section and path
  */
 public record Readiness(UUID versionId,boolean ready,List<String> errors,List<ReadinessIssue> missing) {
  public Readiness(UUID versionId,boolean ready,List<String> errors) {
   this(versionId,ready,errors,errors.stream().map(e->ReadinessIssue.error("General","configuration",e)).toList());
  }
 }
}
