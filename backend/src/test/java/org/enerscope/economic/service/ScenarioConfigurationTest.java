package org.enerscope.economic.service;
import com.fasterxml.jackson.databind.*;
import jakarta.persistence.EntityManager;
import java.time.Instant;
import java.util.*;
import org.enerscope.scenario.dto.ScenarioConfigurationDTO;
import org.enerscope.scenario.dto.ScenarioConfigurationDTO.SaveRequest;
import org.enerscope.economic.dto.EconomicJobRequest;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.node.model.*;
import org.enerscope.node.model.enums.*;
import org.enerscope.node.model.extraction.Well;
import org.enerscope.money.MoneyAmount;
import org.enerscope.organization.model.Organization;
import org.enerscope.project.model.Project;
import org.enerscope.scenario.service.ScenarioConfigurationService;
import org.enerscope.scenario.service.ScenarioConflictException;
import org.enerscope.scenario.service.ScenarioIncompleteException;
import org.enerscope.scenario.service.ScenarioReadinessRules;
import org.enerscope.version.model.Version;
import org.enerscope.user.model.User;
import org.enerscope.user.model.enums.PlatformRole;
import org.enerscope.session.model.Session;
import org.enerscope.probabilistic.ConstantValue;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties={"economic.worker.enabled=false","spring.datasource.url=jdbc:h2:mem:scenario;MODE=PostgreSQL;NON_KEYWORDS=YEAR;DB_CLOSE_DELAY=-1"})
@ActiveProfiles("test") @Transactional
class ScenarioConfigurationTest {
 @Autowired EntityManager em;
 @Autowired
 ScenarioConfigurationService scenarios;
 @Autowired EconomicService economics;
 @Autowired EconomicJobService jobs;
 @Autowired org.enerscope.version.service.VersionService versions;
 @Autowired ObjectMapper mapper;
 UUID projectId,versionId;Well well;
 @BeforeEach void setup() throws Exception {
  var user=User.fromJwtClaims(UUID.randomUUID(),"scenario@example.com","Scenario","Admin",PlatformRole.ADMIN);
  var authentication=new UsernamePasswordAuthenticationToken(user.getId(),null,List.of());
  authentication.setDetails(new Session("test",user,Instant.now().plusSeconds(3600)));SecurityContextHolder.getContext().setAuthentication(authentication);
  var source=EconomicExample.version();var nodes=new ArrayList<BaseNode>();var ids=new HashMap<String,String>();
  for(var original:source.getNodeSnapshot()) {
   Well n=(Well)original;String old=n.getId().toString();ReflectionTestUtils.setField(n,"id",null);
   n.setType(new NodeTypeData(VerticalEnum.EXTRACTION,StructuralRoleEnum.GENERATOR,NodeTypeEnum.WELL));
   n.setIdentityId(UUID.randomUUID());n.setGraphData(new NodeGraphData(new GraphPosition(0d,0d),null));n.setInvestmentCost(new InvestmentCost(new ArrayList<>()));
   n.setUpkeepCosts(MoneyAmount.of(2));n.setOperatingCosts(MoneyAmount.of(3));n.setDTMCost(MoneyAmount.of(4));n.setDeclineCurve(new ConstantValue(0));
   em.persist(n);nodes.add(n);ids.put(old,n.getId().toString());
  }
  well=(Well)nodes.getFirst();
  var org=new Organization("Scenario test");em.persist(org);
  var version=new Version("Scenario",null,nodes,new ArrayList<>(),new ArrayList<>(),new ArrayList<>());em.persist(version);
  var project=new Project("Scenario","Test",org);project.addVersion(version);em.persist(project);em.flush();
  projectId=project.getId();versionId=version.getId();
  String json=mapper.writeValueAsString(EconomicExample.configuration());for(var e:ids.entrySet())json=json.replace(e.getKey(),e.getValue());
  economics.save(projectId,versionId,mapper.readValue(json,EconomicConfiguration.class));
 }

 @Test
 void removedNodesStayInHistoryButLeaveConfigurationAndNewInputs() {
  var version=em.find(Version.class,versionId);
  var removed=org.enerscope.node.service.NodeCloner.cloneNode(well);
  removed.setIdentityId(UUID.randomUUID());removed.setName("Removed consumer");removed.setState(NodeStateEnum.REMOVED);
  em.persist(removed);version.getNodeSnapshot().add(removed);
  var edge=new NodeConnection(UUID.randomUUID(),well.getId(),removed.getId());em.persist(edge);version.getConnectionSnapshot().add(edge);em.flush();
  var state=scenarios.get(projectId,versionId);
  assertFalse(state.nodes().stream().anyMatch(n->n.id().equals(removed.getId())));
  var saved=scenarios.save(projectId,versionId,request(state));
  assertNull(saved.draft());assertTrue(saved.errors().isEmpty());
  assertTrue(version.getNodeSnapshot().contains(removed));
  assertEquals(NodeStateEnum.REMOVED,removed.getState());
  var codec=new EconomicInputCodec(mapper);
  var frozen=codec.freeze(version,saved.configuration(),1,42);
  var current=codec.thaw(frozen);
  assertFalse(current.getNodeSnapshot().stream().anyMatch(n->n.getId().equals(removed.getId())));
  assertTrue(current.getConnectionSnapshot().stream().noneMatch(e->e.getToNodeId().equals(removed.getId())));
  assertFalse(economics.nodeIds(version).contains(removed.getId()));
 }

 @Test
 void scenarioNodesAreOnlyThoseOfTheScenarioVersion() {
  var parent=em.find(Version.class,versionId);var project=em.find(Project.class,projectId);
  var dto=new org.enerscope.version.dto.VersionDTO();dto.setName("Child");dto.setParentVersion(versionId);
  var child=versions.saveVersion(dto);project.addVersion(child);
  Set<UUID> inherited=new HashSet<>();child.getNodeSnapshot().forEach(n->inherited.add(n.getId()));
  assertFalse(inherited.isEmpty());
  // Own node of the child, a removed one, and a node added to the parent after branching.
  var own=org.enerscope.node.service.NodeCloner.cloneNode(well);own.setIdentityId(UUID.randomUUID());own.setName("Own");em.persist(own);child.getNodeSnapshot().add(own);
  var removed=org.enerscope.node.service.NodeCloner.cloneNode(well);removed.setIdentityId(UUID.randomUUID());removed.setName("Removed");removed.setState(NodeStateEnum.REMOVED);em.persist(removed);child.getNodeSnapshot().add(removed);
  var late=org.enerscope.node.service.NodeCloner.cloneNode(well);late.setIdentityId(UUID.randomUUID());late.setName("Late in parent");em.persist(late);parent.getNodeSnapshot().add(late);
  // Another version of the same project and a version of another project, each with its own node.
  var sibling=org.enerscope.node.service.NodeCloner.cloneNode(well);sibling.setIdentityId(UUID.randomUUID());sibling.setName("Sibling");em.persist(sibling);
  var siblingVersion=new Version("Sibling",null,new ArrayList<>(List.of(sibling)),new ArrayList<>(),new ArrayList<>(),new ArrayList<>());em.persist(siblingVersion);project.addVersion(siblingVersion);
  var foreign=org.enerscope.node.service.NodeCloner.cloneNode(well);foreign.setIdentityId(UUID.randomUUID());foreign.setName("Foreign");em.persist(foreign);
  var otherVersion=new Version("Other",null,new ArrayList<>(List.of(foreign)),new ArrayList<>(),new ArrayList<>(),new ArrayList<>());em.persist(otherVersion);
  var otherProject=new Project("Other","Project",em.find(Project.class,projectId).getOrganization());otherProject.addVersion(otherVersion);em.persist(otherProject);em.flush();
  var ids=scenarios.get(projectId,child.getId()).nodes().stream().map(n->n.id()).toList();
  var expected=new HashSet<>(inherited);expected.add(own.getId());
  assertEquals(expected.size(),ids.size());
  assertEquals(expected,new HashSet<>(ids));
  for(var excluded:List.of(removed,late,sibling,foreign))assertFalse(ids.contains(excluded.getId()));
 }

 // ---- AJ-03 at the level of the queued simulation: only the nodes of the scenario version are frozen and simulated

 @Autowired EconomicSimulationAdapter adapter;
 @Autowired EconomicEngine engine;
 @Autowired EconomicStatisticsCalculator statistics;
 @Autowired org.enerscope.logging.AppLogger logger;
 @Autowired org.enerscope.scenario.service.ScenarioDefaults scenarioDefaults;

 /** A child version (inherited + own + removed nodes), a sibling version and a version of another project, each with nodes. */
 private record Scope(Version child,Set<UUID> expected,Set<UUID> excluded,BaseNode foreign,BaseNode own){}

 private BaseNode extraNode(String name) {
  var n=org.enerscope.node.service.NodeCloner.cloneNode(well);n.setIdentityId(UUID.randomUUID());n.setName(name);em.persist(n);return n;
 }

 private Scope scopeFixture() throws Exception {
  var parent=em.find(Version.class,versionId);var project=em.find(Project.class,projectId);
  var dto=new org.enerscope.version.dto.VersionDTO();dto.setName("Child");dto.setParentVersion(versionId);
  var child=versions.saveVersion(dto);project.addVersion(child);
  Set<UUID> inherited=new HashSet<>();child.getNodeSnapshot().forEach(n->inherited.add(n.getId()));
  assertFalse(inherited.isEmpty());
  // The inherited nodes are the child's own copies: the parent's economic rules are re-pointed at them by identity.
  String json=mapper.writeValueAsString(economics.get(projectId,versionId));
  for(var original:parent.getNodeSnapshot()) {
   var copy=child.getNodeSnapshot().stream().filter(c->c.getIdentityId().equals(original.getIdentityId())).findFirst().orElseThrow();
   json=json.replace(original.getId().toString(),copy.getId().toString());
  }
  economics.save(projectId,child.getId(),mapper.readValue(json,EconomicConfiguration.class));
  var own=extraNode("Own");child.getNodeSnapshot().add(own);
  var removed=extraNode("Removed");removed.setState(NodeStateEnum.REMOVED);child.getNodeSnapshot().add(removed);
  var late=extraNode("Late in parent");parent.getNodeSnapshot().add(late);
  var sibling=extraNode("Sibling");
  var siblingVersion=new Version("Sibling",null,new ArrayList<>(List.of(sibling)),new ArrayList<>(),new ArrayList<>(),new ArrayList<>());em.persist(siblingVersion);project.addVersion(siblingVersion);
  var foreign=extraNode("Foreign");
  var otherVersion=new Version("Other",null,new ArrayList<>(List.of(foreign)),new ArrayList<>(),new ArrayList<>(),new ArrayList<>());em.persist(otherVersion);
  var otherProject=new Project("Other","Project",project.getOrganization());otherProject.addVersion(otherVersion);em.persist(otherProject);em.flush();
  var expected=new HashSet<>(inherited);expected.add(own.getId());
  return new Scope(child,expected,Set.of(removed.getId(),late.getId(),sibling.getId(),foreign.getId()),foreign,own);
 }

 private static Set<UUID> idsOf(com.fasterxml.jackson.databind.JsonNode nodes) {
  Set<UUID> ids=new HashSet<>();nodes.forEach(n->ids.add(UUID.fromString(n.path("id").asText())));return ids;
 }

 @Test
 void aQueuedSimulationFreezesAndSimulatesOnlyTheScenarioVersionNodes() throws Exception {
  var scope=scopeFixture();var childId=scope.child().getId();
  var queued=jobs.submit(projectId,childId,new EconomicJobRequest(1,"42"));
  em.flush();em.clear();
  var job=em.find(org.enerscope.economic.model.EconomicJob.class,queued.id());
  var frozen=mapper.readValue(job.getInputJson(),org.enerscope.economic.dto.FrozenEconomicInput.class);
  var frozenIds=frozen.nodes().stream().map(n->UUID.fromString(n.data().path("id").asText())).toList();
  assertEquals(scope.expected().size(),frozenIds.size(),"one row per node");
  assertEquals(scope.expected(),new HashSet<>(frozenIds),"inherited + own nodes of the version, nothing else");
  assertTrue(scope.expected().contains(scope.own().getId()));
  for(var excluded:scope.excluded()) assertFalse(frozenIds.contains(excluded));
  // The queued job is simulated by the worker: the result only talks about those nodes.
  var claimed=jobs.claimNext();assertEquals(queued.id(),claimed.id());
  new EconomicJobWorker(jobs,new EconomicInputCodec(mapper),adapter,engine,statistics,logger).process(claimed);
  em.flush();em.clear();
  var finished=em.find(org.enerscope.economic.model.EconomicJob.class,queued.id());
  assertEquals(org.enerscope.economic.model.enums.EconomicJobStatus.COMPLETED,finished.getStatus(),finished.getErrorMessage());
  var evaluation=mapper.readTree(em.find(org.enerscope.economic.model.EconomicEvaluation.class,finished.getEvaluationId()).getSnapshotJson());
  assertEquals(scope.expected(),idsOf(evaluation.path("physicalNodes")),"the stored evaluation lists only the version nodes");
  var round=jobs.roundOf(scenarioDefaults.forVersion(em.find(Version.class,childId)),finished.getEvaluationId(),1);
  var simulated=new HashSet<UUID>();round.rawMetrics().forEach(m->simulated.add(m.nodeId()));
  assertFalse(simulated.isEmpty());
  assertTrue(scope.expected().containsAll(simulated),"simulated nodes outside the version: "+simulated);
  for(var excluded:scope.excluded()) assertFalse(simulated.contains(excluded));
 }

 @Test
 void aConnectionToANodeOutsideTheVersionRefusesTheSimulation() throws Exception {
  var scope=scopeFixture();var child=scope.child();var inside=scope.own();
  for(boolean outgoing:List.of(true,false)) {
   var edge=outgoing ? new NodeConnection(UUID.randomUUID(),inside.getId(),scope.foreign().getId())
     : new NodeConnection(UUID.randomUUID(),scope.foreign().getId(),inside.getId());
   em.persist(edge);child.getConnectionSnapshot().add(edge);em.flush();
   var error=assertThrows(IllegalArgumentException.class,()->jobs.submit(projectId,child.getId(),new EconomicJobRequest(1,"42")));
   assertEquals("Invalid or duplicate connection",error.getMessage());
   assertTrue(jobs.list(projectId,child.getId()).isEmpty(),"no job is left behind (outgoing="+outgoing+")");
   assertNull(jobs.claimNext(),"nothing was queued");
   child.getConnectionSnapshot().remove(edge);em.flush();
  }
  assertTrue(em.createQuery("select e from EconomicEvaluation e where e.version.id=:v").setParameter("v",child.getId()).getResultList().isEmpty(),"no partial result");
 }

 @Test
 void removingReferencedNodeRequiresEconomicRulesToBeReviewed() {
  well.setState(NodeStateEnum.REMOVED);em.flush();
  assertThrows(IllegalArgumentException.class,()->economics.validateConfiguration(economics.get(projectId,versionId),em.find(Version.class,versionId)));
 }

 @Test void viewerGets403BeforeTheRequestIsValidatedOnSave() {
  var viewer=User.fromJwtClaims(UUID.randomUUID(),"viewer@example.com","View","Er");
  var member=new org.enerscope.project.model.ProjectMember(viewer,em.find(Project.class,projectId));
  member.addRole(new org.enerscope.project.model.ProjectMemberRole("Viewer",org.enerscope.project.model.enums.ProjectMemberType.EDITOR,
      Set.of(org.enerscope.project.model.enums.ProjectMemberPermission.VIEW_PROJECT)));
  em.find(Project.class,projectId).addMember(member);
  var authentication=new UsernamePasswordAuthenticationToken(viewer.getId(),null,List.of());
  authentication.setDetails(new Session("test",viewer,Instant.now().plusSeconds(3600)));SecurityContextHolder.getContext().setAuthentication(authentication);
  assertThrows(org.enerscope.common.ForbiddenException.class,()->scenarios.save(projectId,versionId,null));
  assertThrows(org.enerscope.common.ForbiddenException.class,()->scenarios.save(projectId,versionId,
      new SaveRequest("stale","stale",mapper.createObjectNode(),null,null)));
 }

 @AfterEach
 void clear(){SecurityContextHolder.clearContext();}
 SaveRequest request(ScenarioConfigurationDTO state) {
  var edits=new HashMap<UUID,Map<String,JsonNode>>();state.nodes().forEach(n->edits.put(n.id(),new TreeMap<>(n.values())));
  return new SaveRequest(state.token(),state.sourceToken(),mapper.valueToTree(Map.of("mode","advanced","value",state.configuration())),mapper.valueToTree(state.configuration()),edits);
 }

 @Test
 void publishesOnlyTheEconomicsAndLeavesTheNodesOfTheVersionUntouched() {
  var state=scenarios.get(projectId,versionId);var input=request(state);
  ((com.fasterxml.jackson.databind.node.ObjectNode)input.configuration()).put("wacc",0.2);
  var saved=scenarios.save(projectId,versionId,input);
  assertNull(saved.draft());assertEquals(0,new java.math.BigDecimal("0.2").compareTo(saved.configuration().wacc()));
  var node=saved.nodes().stream().filter(n->n.identity().equals(well.getIdentityId())).findFirst().orElseThrow();
  assertEquals(well.getId(),node.id(),"saving a scenario never clones or replaces a node");
  assertEquals(100,well.getMaxCollectionCapacity());
 }

 @Test
 void aSaveThatWouldChangeNodeValuesIsRefusedAndNothingIsWritten() {
  var state=scenarios.get(projectId,versionId);var input=request(state);
  input.operations().get(well.getId()).put("maxCollectionCapacity",mapper.valueToTree("250"));
  var error=assertThrows(IllegalArgumentException.class,()->scenarios.save(projectId,versionId,input));
  assertTrue(error.getMessage().contains("se editan en cada nodo de la versión"));
  assertEquals(100,well.getMaxCollectionCapacity());assertNull(scenarios.get(projectId,versionId).draft());
 }

 @Test
 void incompleteSavePreservesPublishedValuesAndBlocksJobUntilDiscarded() {
  var state=scenarios.get(projectId,versionId);var valid=request(state);var published=economics.get(projectId,versionId);
  var saved=scenarios.save(projectId,versionId,new SaveRequest(valid.token(),valid.sourceToken(),valid.editor(),null,valid.operations()));
  assertNotNull(saved.draft());assertFalse(saved.errors().isEmpty());
  assertEquals(published,economics.get(projectId,versionId),"an incomplete save never touches the published configuration");
  assertThrows(IllegalArgumentException.class,()->jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")));
 }

 @Test
 void aDraftThatCarriesNodeValuesIsMarkedSoTheScreenCanExplainThatTheyAreNoLongerApplied() throws Exception {
  var state=scenarios.get(projectId,versionId);var valid=request(state);
  var withOperation=request(state);withOperation.operations().get(well.getId()).put("maxCollectionCapacity",mapper.valueToTree("250"));
  // A draft saved before "Operación" moved to the version: stored as the legacy client would have sent it.
  em.persist(draftWith(new SaveRequest(valid.token(),valid.sourceToken(),valid.editor(),null,withOperation.operations())));em.flush();em.clear();
  var loaded=scenarios.get(projectId,versionId);
  assertTrue(loaded.draftOperationsIgnored());assertNotNull(loaded.draft());
  scenarios.discard(projectId,versionId,loaded.token());
  assertFalse(scenarios.get(projectId,versionId).draftOperationsIgnored());
 }

 org.enerscope.scenario.model.ScenarioDraft draftWith(SaveRequest request) throws Exception {
  var version=em.find(Version.class,versionId);
  var draft=new org.enerscope.scenario.model.ScenarioDraft(version,mapper.writeValueAsString(request));
  draft.assignScenario(em.createQuery("select s from Scenario s where s.version.id=:v and s.defaultScenario=true",org.enerscope.scenario.model.Scenario.class).setParameter("v",versionId).getSingleResult());
  return draft;
 }

 @Test
 void draftSurvivesReloadAndDiscardEnablesSimulation() {
  var state=scenarios.get(projectId,versionId);var valid=request(state);
  var invalid=new SaveRequest(valid.token(),valid.sourceToken(),valid.editor(),null,valid.operations());
  scenarios.save(projectId,versionId,invalid);em.flush();em.clear();
  var loaded=scenarios.get(projectId,versionId);assertNotNull(loaded.draft());
  assertFalse(scenarios.readiness(projectId).getFirst().ready());
  scenarios.discard(projectId,versionId,loaded.token());
  assertTrue(scenarios.readiness(projectId).getFirst().ready());
  assertNotNull(jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")).id());
 }
 @Test void mapEditAppearsInConfigurationAndRejectsStaleSave() {
  var before=scenarios.get(projectId,versionId);
  var basics=new org.enerscope.node.dto.NodeBasicsDTO();basics.setName("Changed in map");
  versions.updateNodeBasics(versionId,well.getId(),basics);
  var after=scenarios.get(projectId,versionId);
  assertTrue(after.nodes().stream().anyMatch(n->n.name().equals("Changed in map")));
  assertNotEquals(before.sourceToken(),after.sourceToken());
  assertThrows(ScenarioConflictException.class,()->scenarios.save(projectId,versionId,request(before)));
 }

 @Test
 void persistedDraftKeepsOriginalSourceAfterMapEdit() {
  var before=scenarios.get(projectId,versionId);var valid=request(before);
  scenarios.save(projectId,versionId,new SaveRequest(valid.token(),valid.sourceToken(),valid.editor(),null,valid.operations()));
  well.setMaxCollectionCapacity(321);em.flush();
  var after=scenarios.get(projectId,versionId);
  assertNotEquals(after.sourceToken(),after.draft().sourceToken());
  assertThrows(ScenarioConflictException.class,()->scenarios.save(projectId,versionId,new SaveRequest(after.token(),after.draft().sourceToken(),valid.editor(),valid.configuration(),valid.operations())));
 }

 @Test
 void fullMapEditRemapsEconomicAndConnectionReferences() {
  var version=em.find(Version.class,versionId);
  var connection=new NodeConnection(UUID.randomUUID(),well.getId(),version.getNodeSnapshot().get(1).getId());
  em.persist(connection);version.getConnectionSnapshot().add(connection);em.flush();
  var dto=new org.enerscope.node.dto.WellDTO();
  dto.setName("Map physical edit");dto.setState(well.getState());dto.setStartupDate(well.getStartupDate());
  dto.setLifespanInMonths(well.getLifespanInMonths());dto.setMaintenanceIntervalInDays(well.getMaintenanceIntervalInDays());
  dto.setWastePercentage(well.getWastePercentage());dto.setGasRichness(well.getGasRichness());dto.setMaxCollectionCapacity(250f);
  dto.setUpkeepCosts(2f);dto.setOperatingCosts(3f);dto.setDTMCost(4f);
  var edited=versions.editNodeInVersion(versionId,well.getId(),dto);em.flush();
  assertNotEquals(well.getId(),edited.getId());assertEquals(100,well.getMaxCollectionCapacity());
  assertEquals(edited.getId(),version.getConnectionSnapshot().getFirst().getFromNodeId());
  assertEquals(well.getId(),connection.getFromNodeId());
  var config=scenarios.get(projectId,versionId).configuration();
  assertTrue(config.conversions().stream().anyMatch(c->c.nodeId().equals(edited.getId())));
  assertFalse(config.conversions().stream().anyMatch(c->c.nodeId().equals(well.getId())));
 }

 @Test
 void malformedEditorIsRejectedWithoutPersistingDraft() {
  var state=scenarios.get(projectId,versionId);var input=request(state);
  assertThrows(IllegalArgumentException.class,()->scenarios.save(projectId,versionId,new SaveRequest(input.token(),input.sourceToken(),mapper.createObjectNode(),input.configuration(),input.operations())));
  for(String mode:List.of("simple","advanced")) {
   var editor=mapper.createObjectNode().put("mode",mode);editor.set("value",mapper.createObjectNode());
   assertThrows(IllegalArgumentException.class,()->scenarios.save(projectId,versionId,new SaveRequest(input.token(),input.sourceToken(),editor,input.configuration(),input.operations())));
  }
  assertNull(scenarios.get(projectId,versionId).draft());
 }

 @Test
 void rejectsForeignVersionAndUnauthorizedUser() {
  assertThrows(org.enerscope.common.EntityNotFoundException.class,()->scenarios.get(projectId,UUID.randomUUID()));
  SecurityContextHolder.clearContext();
  assertThrows(org.enerscope.common.UnauthorizedException.class,()->scenarios.get(projectId,versionId));
 }
 @Autowired org.enerscope.version.service.VersionAccessService versionAccess;

 private void actAsVersionMember(org.enerscope.version.model.enums.VersionMemberType... types) {
  var project=em.find(Project.class,projectId);var version=em.find(Version.class,versionId);
  String mail="member-"+UUID.randomUUID()+"@example.com";
  var member=new User(mail,"Version","Member","hashed");em.persist(member);
  var projectMember=new org.enerscope.project.model.ProjectMember(member,project);
  var editor=org.enerscope.project.model.enums.ProjectMemberType.EDITOR;
  projectMember.addRole(new org.enerscope.project.model.ProjectMemberRole(editor.name(),editor,
    EnumSet.copyOf(org.enerscope.project.model.ProjectMember.defaultPermissionsFor(editor))));
  project.addMember(projectMember);em.persist(projectMember);
  var versionMember=new org.enerscope.version.model.VersionMember(member,version);
  for(var type:types) versionMember.addRole(new org.enerscope.version.model.VersionMemberRole(type.name(),type,
    EnumSet.copyOf(org.enerscope.version.model.VersionMember.defaultPermissionsFor(type)),
    type==org.enerscope.version.model.enums.VersionMemberType.EDITOR?VerticalEnum.EXPORT:null));
  em.persist(versionMember);em.flush();
  var caller=User.fromJwtClaims(member.getId(),mail,"Version","Member",PlatformRole.USER);
  var authentication=new UsernamePasswordAuthenticationToken(caller.getId(),null,List.of());
  authentication.setDetails(new Session("test",caller,Instant.now().plusSeconds(3600)));SecurityContextHolder.getContext().setAuthentication(authentication);
 }

 @Test
 void versionSimulatorReadsScenarioAndEconomicsButCannotSaveOrDiscard() {
  actAsVersionMember(org.enerscope.version.model.enums.VersionMemberType.SIMULATOR);
  var state=scenarios.get(projectId,versionId);
  assertNotNull(economics.get(projectId,versionId));
  assertThrows(org.enerscope.common.ForbiddenException.class,()->scenarios.save(projectId,versionId,request(state)));
  assertThrows(org.enerscope.common.ForbiddenException.class,()->scenarios.discard(projectId,versionId,state.token()));
  assertNull(scenarios.get(projectId,versionId).draft());
 }

 @Test
 void versionSimulatorCanQueueAProbabilisticJob() {
  actAsVersionMember(org.enerscope.version.model.enums.VersionMemberType.SIMULATOR);
  assertNotNull(jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")).id());
 }

 @Test
 void accessEndpointReadsVersionRolesStoredInTheDatabase() {
  actAsVersionMember(org.enerscope.version.model.enums.VersionMemberType.EDITOR,org.enerscope.version.model.enums.VersionMemberType.SIMULATOR);
  em.clear();
  var access=versionAccess.resolveForProject(projectId);
  assertEquals(org.enerscope.project.model.enums.ProjectMemberType.EDITOR,access.projectRole());
  var version=access.versions().getFirst();
  assertEquals(versionId,version.versionId());
  assertEquals(org.enerscope.version.model.enums.VersionAccessSource.VERSION_ROLES,version.source());
  assertEquals("EDITOR",version.effectiveRole());
  assertEquals(List.of(VerticalEnum.EXPORT,VerticalEnum.INTERNAL_CONSUMPTION),version.editableVerticals());
  assertTrue(version.canSimulate());assertFalse(version.canManage());
 }

 // ---- readiness rules (2026-11-29): every missing item on save, 400 SCENARIO_INCOMPLETE on simulate

 /** The current configuration as JSON, without any income rule. */
 private com.fasterxml.jackson.databind.node.ObjectNode withoutIncome(EconomicConfiguration configuration) {
  var tree=(com.fasterxml.jackson.databind.node.ObjectNode)mapper.valueToTree(configuration);
  tree.putArray("adjustments");tree.putArray("contracts");
  tree.withArray("nodeProfiles").forEach(p->{
   var kept=mapper.createArrayNode();p.withArray("rules").forEach(r->{if(!"INCOME".equals(r.path("direction").asText()))kept.add(r);});
   ((com.fasterxml.jackson.databind.node.ObjectNode)p).set("rules",kept);
  });
  return tree;
 }

 @Test
 void anIncompleteSimpleDraftIsSavedAsADraftReportingEveryMissingItem() throws Exception {
  var state=scenarios.get(projectId,versionId);var valid=request(state);
  var draft=mapper.readTree("""
    {"startYear":"2030","years":"5","currency":"USD","wacc":"","entityId":"e1","entityName":"","taxRate":"30","rules":[],"assets":[]}""");
  var saved=scenarios.save(projectId,versionId,new SaveRequest(valid.token(),valid.sourceToken(),
    mapper.valueToTree(Map.of("mode","simple","value",draft)),null,valid.operations()));
  assertNotNull(saved.draft(),"an incomplete save is still stored as the draft (200)");
  var missing=saved.missing();
  assertEquals(List.of("wacc","entityName","rules","rules","assets"),missing.stream().map(i->i.path()).toList());
  assertEquals(List.of("General","Impuestos","Ingresos","Costos","Inversion"),missing.stream().map(i->i.section()).toList());
  assertEquals(List.of("ERROR","ERROR","ERROR","WARNING","WARNING"),missing.stream().map(i->i.severity().name()).toList());
  assertEquals(List.of("Ingresá un WACC no negativo.","Ingresá el nombre de la entidad (hasta 120 caracteres).",
    ScenarioReadinessRules.NO_INCOME),saved.errors(),"errors keeps every blocking message, in Spanish");
 }

 @Test
 void aConfigurationWithoutIncomeIsKeptAsADraftWithTheReason() {
  var state=scenarios.get(projectId,versionId);var valid=request(state);var published=economics.get(projectId,versionId);
  var config=withoutIncome(state.configuration());
  var saved=scenarios.save(projectId,versionId,new SaveRequest(valid.token(),valid.sourceToken(),
    mapper.valueToTree(Map.of("mode","advanced","value",config)),config,valid.operations()));
  assertNotNull(saved.draft());
  assertEquals(List.of(ScenarioReadinessRules.NO_INCOME),saved.errors());
  assertEquals(published,economics.get(projectId,versionId),"the published configuration is untouched");
 }

 @Test
 void warningsAloneDoNotKeepTheSaveAsADraft() {
  var state=scenarios.get(projectId,versionId);var valid=request(state);
  var config=(com.fasterxml.jackson.databind.node.ObjectNode)mapper.valueToTree(state.configuration());
  var assets=config.withArray("assets");var concepts=new HashSet<String>();
  assets.forEach(a->{concepts.add(a.path("concept").asText());concepts.add(a.path("concept").asText()+".depreciation");});
  config.putArray("assets");
  var treatments=mapper.createArrayNode();config.withArray("taxTreatments").forEach(t->{if(!concepts.contains(t.path("concept").asText()))treatments.add(t);});
  config.set("taxTreatments",treatments);
  var saved=scenarios.save(projectId,versionId,new SaveRequest(valid.token(),valid.sourceToken(),
    mapper.valueToTree(Map.of("mode","advanced","value",config)),config,valid.operations()));
  assertNull(saved.draft(),"published");assertTrue(saved.errors().isEmpty());
  assertEquals(List.of(org.enerscope.scenario.dto.ReadinessIssue.warning("Inversion","assets",ScenarioReadinessRules.NO_ASSETS)),saved.missing());
 }

 @Test
 void aPublishedConfigurationWithoutIncomeIsNotReadyAndItsSimulationIsRefused() throws Exception {
  // The version-level save (also the CSV importer's path) does not apply the readiness rules: it stores it.
  economics.save(projectId,versionId,mapper.treeToValue(withoutIncome(economics.get(projectId,versionId)),EconomicConfiguration.class));
  var readiness=scenarios.readiness(projectId).getFirst();
  assertFalse(readiness.ready());assertEquals(List.of(ScenarioReadinessRules.NO_INCOME),readiness.errors());
  var refused=assertThrows(ScenarioIncompleteException.class,()->jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")));
  assertEquals("SCENARIO_INCOMPLETE",ScenarioIncompleteException.CODE);
  assertTrue(refused.getMissing().stream().anyMatch(i->i.blocking() && i.message().equals(ScenarioReadinessRules.NO_INCOME)));
 }

 @Test
 void aRuleOnANodeWithZeroUsefulLifeBlocksTheSimulation() {
  well.setLifespanInMonths(0);em.flush();
  var readiness=scenarios.readiness(projectId).getFirst();
  assertFalse(readiness.ready());
  assertTrue(readiness.missing().stream().anyMatch(i->i.blocking() && i.path().endsWith(".nodeId") && i.message().contains("vida útil 0")),
    readiness.missing().toString());
  assertThrows(ScenarioIncompleteException.class,()->jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")));
 }

 /**
  * A2 (2026-11-29): an item corrected on the node does not keep the save as a draft. The save is published and reports
  * it (fixIn NODE, with section and path); simulating is refused; correcting the node makes the scenario ready without
  * saving it again, because readiness is computed when reading or simulating.
  */
 @Test
 void aNodeItemIsPublishedAndReportedAndCorrectingTheNodeMakesTheScenarioReadyWithoutSavingAgain() {
  int life=well.getLifespanInMonths();
  well.setLifespanInMonths(0);em.flush();
  var state=scenarios.get(projectId,versionId);var input=request(state);
  ((com.fasterxml.jackson.databind.node.ObjectNode)input.configuration()).put("wacc",0.2);
  var saved=scenarios.save(projectId,versionId,input);
  assertNull(saved.draft(),"published (200), not kept as a draft");
  var onNode=saved.missing().stream().filter(org.enerscope.scenario.dto.ReadinessIssue::blocking).toList();
  assertFalse(onNode.isEmpty(),saved.missing().toString());
  assertTrue(onNode.stream().allMatch(i->i.fixIn()==org.enerscope.scenario.dto.ReadinessIssue.FixIn.NODE
    && i.path().startsWith("rules.") && i.path().endsWith(".nodeId") && i.message().contains("vida útil 0")
    && Set.of("Ingresos","Costos").contains(i.section())),onNode.toString());
  assertEquals(onNode.stream().map(i->i.message()).distinct().toList(),saved.errors(),"errors (readinessErrors) still lists them");
  assertEquals(0,new java.math.BigDecimal("0.2").compareTo(economics.get(projectId,versionId).wacc()),"the configuration that was sent is the published one");

  var readiness=scenarios.readiness(projectId).getFirst();
  assertFalse(readiness.ready());
  assertTrue(readiness.missing().stream().noneMatch(i->i.message().equals(ScenarioReadinessRules.DRAFT_PENDING)),"no draft is pending");
  var refused=assertThrows(ScenarioIncompleteException.class,()->jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")));
  assertTrue(refused.getMissing().stream().anyMatch(org.enerscope.scenario.dto.ReadinessIssue::fixedOnNode));

  well.setLifespanInMonths(life);em.flush();
  var fixed=scenarios.readiness(projectId).getFirst();
  assertTrue(fixed.ready(),"ready as soon as the node is corrected, without saving the scenario again: "+fixed.missing());
  assertTrue(fixed.errors().isEmpty());
 }

 @Test
 void aConfigurationItemStillKeepsTheSaveAsADraftWhenANodeItemIsAlsoMissing() {
  well.setLifespanInMonths(0);em.flush();
  var state=scenarios.get(projectId,versionId);var valid=request(state);var published=economics.get(projectId,versionId);
  var config=withoutIncome(state.configuration());
  var saved=scenarios.save(projectId,versionId,new SaveRequest(valid.token(),valid.sourceToken(),
    mapper.valueToTree(Map.of("mode","advanced","value",config)),config,valid.operations()));
  assertNotNull(saved.draft(),"the missing income is the configuration's own: draft");
  assertTrue(saved.missing().stream().anyMatch(i->i.blocking() && !i.fixedOnNode() && i.message().equals(ScenarioReadinessRules.NO_INCOME)));
  assertEquals(published,economics.get(projectId,versionId),"the published configuration is untouched");
 }

 @Test
 void aRuleOnANodeThatStartsAfterTheHorizonBlocksTheSimulation() {
  well.setStartupDate(Instant.parse("2040-01-01T00:00:00Z"));em.flush();
  assertThrows(ScenarioIncompleteException.class,()->jobs.submit(projectId,versionId,new EconomicJobRequest(1,"42")));
  assertFalse(scenarios.readiness(projectId).getFirst().ready());
 }
}
