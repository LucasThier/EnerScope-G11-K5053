package org.enerscope.version.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.enerscope.auth.filter.AuthFilter;
import org.enerscope.common.ForbiddenException;
import org.enerscope.config.SecurityConfig;
import org.enerscope.logging.AppLogger;
import org.enerscope.node.dto.WellDTO;
import org.enerscope.node.model.enums.VerticalEnum;
import org.enerscope.session.model.Session;
import org.enerscope.session.service.SessionService;
import org.enerscope.user.model.User;
import org.enerscope.version.dto.AddVersionMemberRoleRequestDTO;
import org.enerscope.version.dto.ImportWarningDTO;
import org.enerscope.version.dto.VersionDTO;
import org.enerscope.version.dto.VersionMemberCandidateDTO;
import org.enerscope.version.model.Version;
import org.enerscope.version.model.VersionMember;
import org.enerscope.version.model.VersionMemberRole;
import org.enerscope.version.model.enums.VersionMemberType;
import org.enerscope.version.service.DuplicateNodesInVersionException;
import org.enerscope.version.service.InvalidConnectionException;
import org.enerscope.version.service.VersionConflictService;
import org.enerscope.version.service.VersionMemberService;
import org.enerscope.version.service.VersionNodeCsvImportService;
import org.enerscope.version.service.VersionReadService;
import org.enerscope.version.service.VersionService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.mock.web.MockMultipartFile;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Optional;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Endpoint tests for {@link VersionController}. Uses {@code @WebMvcTest} with
 * the real {@link SecurityConfig}/{@link AuthFilter}, like the project and
 * organization controller tests, so an unauthenticated request is rejected by
 * the actual filter chain rather than by a stub.
 *
 * <p>These endpoints take nothing but a version UUID, which is what made them
 * worth guarding: the cases below cover the happy path, the 403 raised when the
 * caller has no claim on the owning project, and the 401 when there is no token
 * at all.</p>
 */
@WebMvcTest(VersionController.class)
@Import({SecurityConfig.class, AuthFilter.class})
class VersionControllerTest {

    private static final String ACCESS_TOKEN = "access-token-xyz";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private VersionService versionService;
    @MockitoBean
    private VersionReadService versionReadService;
    @MockitoBean
    private SessionService sessionService;
    @MockitoBean
    private VersionConflictService versionConflictService;
    @MockitoBean
    private VersionMemberService versionMemberService;
    @MockitoBean
    private VersionNodeCsvImportService versionNodeCsvImportService;
    // GlobalExceptionHandler (@ControllerAdvice) needs an AppLogger bean to load.
    @MockitoBean
    private AppLogger logger;

    @BeforeEach
    void setUp() {
        User caller = User.fromJwtClaims(UUID.randomUUID(), "jane@enerscope.org", "Jane", "Doe");
        Session session = new Session(ACCESS_TOKEN, caller, Instant.now().plusSeconds(3600));
        when(sessionService.validate(ACCESS_TOKEN)).thenReturn(Optional.of(session));
    }

    private String json(Object body) throws Exception {
        return objectMapper.writeValueAsString(body);
    }

    private Version sampleVersion() {
        return new Version("Baseline", null, new ArrayList<>(), new ArrayList<>(), new ArrayList<>(),
                new ArrayList<>());
    }

    private VersionDTO versionDTO() {
        VersionDTO data = new VersionDTO();
        data.setName("Baseline");
        return data;
    }

    // ---- getVersion ----------------------------------------------------------

    @Test
    void getVersionReturnsTheVersion() throws Exception {
        UUID versionId = UUID.randomUUID();
        when(versionReadService.getVersionJson(versionId)).thenReturn(objectMapper.valueToTree(sampleVersion()));

        mockMvc.perform(get("/version/" + versionId)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Version retrieved successfully"))
                .andExpect(jsonPath("$.data.name").value("Baseline"));
    }

    @Test
    void getVersionPropagatesForbiddenWith403() throws Exception {
        UUID versionId = UUID.randomUUID();
        when(versionReadService.getVersionJson(versionId))
                .thenThrow(new ForbiddenException("You are not allowed to view this project"));

        mockMvc.perform(get("/version/" + versionId)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("You are not allowed to view this project"));
    }

    @Test
    void getVersionRequiresAuthenticationWith401() throws Exception {
        mockMvc.perform(get("/version/" + UUID.randomUUID()))
                .andExpect(status().isUnauthorized());

        verify(versionReadService, never()).getVersionJson(any());
    }

    // ---- deleteVersion -------------------------------------------------------

    @Test
    void deleteVersionPropagatesForbiddenWith403() throws Exception {
        UUID versionId = UUID.randomUUID();
        org.mockito.Mockito.doThrow(new ForbiddenException("You are not allowed to edit this project"))
                .when(versionService).deleteVersion(versionId);

        mockMvc.perform(delete("/version/" + versionId)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("You are not allowed to edit this project"));
    }

    @Test
    void deleteVersionRequiresAuthenticationWith401() throws Exception {
        mockMvc.perform(delete("/version/" + UUID.randomUUID()))
                .andExpect(status().isUnauthorized());

        verify(versionService, never()).deleteVersion(any());
    }

    // ---- addNodeToVersion ----------------------------------------------------

    @Test
    void addNodeToVersionPropagatesForbiddenWith403() throws Exception {
        UUID versionId = UUID.randomUUID();
        WellDTO wellDTO = new WellDTO();
        wellDTO.setName("Test Well");
        wellDTO.setType(new org.enerscope.node.dto.NodeTypeDataDTO(null, null, org.enerscope.node.model.enums.NodeTypeEnum.WELL));
        when(versionService.addNodeToVersion(eq(versionId), any()))
                .thenThrow(new ForbiddenException("You are not allowed to edit this project"));

        mockMvc.perform(post("/version/" + versionId + "/node")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(wellDTO)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    void addNodeToVersionRequiresAuthenticationWith401() throws Exception {
        WellDTO wellDTO = new WellDTO();
        wellDTO.setName("Test Well");
        wellDTO.setType(new org.enerscope.node.dto.NodeTypeDataDTO(null, null, org.enerscope.node.model.enums.NodeTypeEnum.WELL));

        mockMvc.perform(post("/version/" + UUID.randomUUID() + "/node")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(wellDTO)))
                .andExpect(status().isUnauthorized());

        verify(versionService, never()).addNodeToVersion(any(), any());
    }

    @Test
    void importNodesFromCsvReturnsImportedRowCount() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nWELL,Sample\n".getBytes());
        when(versionNodeCsvImportService.importNodesWithWarnings(eq(versionId), any(), eq(false))).thenReturn(new VersionNodeCsvImportService.ImportResult(1, java.util.List.of()));

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Imported 1 node successfully"))
                .andExpect(jsonPath("$.data").value(1))
                .andExpect(jsonPath("$.warnings").doesNotExist());
    }

    @Test
    void importNodesFromCsvRequiresAuthenticationWith401() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nWELL,Sample\n".getBytes());

        mockMvc.perform(multipart("/version/" + UUID.randomUUID() + "/nodes/import")
                        .file(file))
                .andExpect(status().isUnauthorized());

        verify(versionNodeCsvImportService, never()).importNodesWithWarnings(any(), any(), anyBoolean());
    }

    @Test
    void importNodesFromCsvPropagatesEditPermissionFailureWith403() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "malformed csv".getBytes());
        doThrow(new ForbiddenException("You are not allowed to edit this project"))
                .when(versionNodeCsvImportService).importNodesWithWarnings(eq(versionId), any(), eq(false));

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("You are not allowed to edit this project"));
    }

    @Test
    void addingAConnectionWithARepeatedIdentityAnswers400WithTheServiceMessage() throws Exception {
        UUID versionId = UUID.randomUUID();
        String message = "Connection identity " + UUID.randomUUID() + " already exists in this version";
        doThrow(new IllegalArgumentException(message))
                .when(versionService).addConnectionToVersion(eq(versionId), any());

        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                        .post("/version/" + versionId + "/connection")
                        .contentType("application/json")
                        .content("{}")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(message));
    }

    @Test
    void aRefusedConnectionAnswers400WithItsStableCodeAndSpanishMessage() throws Exception {
        UUID versionId = UUID.randomUUID();
        doThrow(new InvalidConnectionException(InvalidConnectionException.Reason.CONNECTION_SELF_LOOP))
                .when(versionService).addConnectionToVersion(eq(versionId), any());

        mockMvc.perform(post("/version/" + versionId + "/connection")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Un nodo no puede conectarse consigo mismo."))
                .andExpect(jsonPath("$.data.code").value("CONNECTION_SELF_LOOP"))
                .andExpect(jsonPath("$.data.record").doesNotExist());
    }

    @Test
    void aRefusedConnectionEditAnswers400WithItsStableCode() throws Exception {
        UUID versionId = UUID.randomUUID();
        UUID connectionId = UUID.randomUUID();
        doThrow(new InvalidConnectionException(InvalidConnectionException.Reason.CONNECTION_DUPLICATE))
                .when(versionService).editConnectionInVersion(eq(versionId), eq(connectionId), any());

        mockMvc.perform(patch("/version/" + versionId + "/connection/" + connectionId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Esa conexión ya existe."))
                .andExpect(jsonPath("$.data.code").value("CONNECTION_DUPLICATE"));
    }

    @Test
    void importNodesFromCsvListsTheWarningsBesideTheImportedCount() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nWELL,Sample\n".getBytes());
        when(versionNodeCsvImportService.importNodesWithWarnings(eq(versionId), any(), eq(false)))
                .thenReturn(new VersionNodeCsvImportService.ImportResult(2, java.util.List.of(
                        new ImportWarningDTO(ImportWarningDTO.GRAPH_CYCLE, "Hay un ciclo", 5))));

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(2))
                .andExpect(jsonPath("$.timestamp").exists())
                .andExpect(jsonPath("$.warnings[0].code").value("GRAPH_CYCLE"))
                .andExpect(jsonPath("$.warnings[0].message").value("Hay un ciclo"))
                .andExpect(jsonPath("$.warnings[0].record").value(5));
    }

    @Test
    void importNodesFromCsvReturnsBadRequestForInvalidRows() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nUNKNOWN,Sample\n".getBytes());
        doThrow(new IllegalArgumentException("Unsupported nodeKind 'UNKNOWN'"))
                .when(versionNodeCsvImportService).importNodesWithWarnings(eq(versionId), any(), eq(false));

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Unsupported nodeKind 'UNKNOWN'"));
    }

    @Test
    void importNodesFromCsvRejectsEmptyFiles() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile("file", "nodes.csv", "text/csv", new byte[0]);

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("CSV file cannot be empty"));

        verify(versionNodeCsvImportService, never()).importNodesWithWarnings(any(), any(), anyBoolean());
    }

    @Test
    void importNodesFromCsvRejectsFilesOverTenMegabytes() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv",
                new byte[(int) VersionNodeCsvImportService.MAX_FILE_SIZE_BYTES + 1]);

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("CSV file must be 10 MB or smaller"));

        verify(versionNodeCsvImportService, never()).importNodesWithWarnings(any(), any(), anyBoolean());
    }

    @Test
    void importNodesFromCsvPassesAllowDuplicatesTrueOnlyWhenAsked() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nWELL,Sample\n".getBytes());
        when(versionNodeCsvImportService.importNodesWithWarnings(eq(versionId), any(), eq(true))).thenReturn(new VersionNodeCsvImportService.ImportResult(1, java.util.List.of()));

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .param("allowDuplicates", "true")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(1));

        verify(versionNodeCsvImportService).importNodesWithWarnings(eq(versionId), any(), eq(true));
        verify(versionNodeCsvImportService, never()).importNodesWithWarnings(any(), any(), eq(false));
    }

    @Test
    void importNodesFromCsvAnswersRepeatedNodesWith409TheCodeAndTheRepeats() throws Exception {
        UUID versionId = UUID.randomUUID();
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nWELL,Sample\n".getBytes());
        DuplicateNodesInVersionException conflict = new DuplicateNodesInVersionException(
                7, java.util.List.of("A", "B", "C", "D", "E", "F"));
        doThrow(conflict).when(versionNodeCsvImportService).importNodesWithWarnings(eq(versionId), any(), eq(false));

        mockMvc.perform(multipart("/version/" + versionId + "/nodes/import")
                        .file(file)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value(
                        "7 nodos del archivo ya existen en la versión con el mismo nombre y tipo: «A», «B», «C», «D», «E» "
                                + "y 1 más. No se importó nada. Para importarlos igual y dejar copias, repetí el pedido "
                                + "con allowDuplicates=true."))
                .andExpect(jsonPath("$.data.code").value("DUPLICATE_NODES_IN_VERSION"))
                .andExpect(jsonPath("$.data.duplicateCount").value(7))
                .andExpect(jsonPath("$.data.duplicateNames.length()").value(5))
                .andExpect(jsonPath("$.data.duplicateNames[0]").value("A"))
                .andExpect(jsonPath("$.data.duplicateNames[4]").value("E"));
    }

    @Test
    void importNodesFromCsvRejectsAnAllowDuplicatesValueThatIsNotABoolean() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "nodes.csv", "text/csv", "nodeKind,name\nWELL,Sample\n".getBytes());

        mockMvc.perform(multipart("/version/" + UUID.randomUUID() + "/nodes/import")
                        .file(file)
                        .param("allowDuplicates", "maybe")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Invalid argument for parameter 'allowDuplicates'"));

        verify(versionNodeCsvImportService, never()).importNodesWithWarnings(any(), any(), anyBoolean());
    }

    @Test
    void importNodesFromCsvRejectsMissingMultipartFile() throws Exception {
        mockMvc.perform(multipart("/version/" + UUID.randomUUID() + "/nodes/import")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Required multipart field 'file' is missing"));
    }

    // ---- createVersion (detached) --------------------------------------------

    @Test
    void createDetachedVersionReturnsTheVersionForAPlatformAdmin() throws Exception {
        when(versionService.saveOrphanVersion(any(VersionDTO.class))).thenReturn(sampleVersion());

        mockMvc.perform(post("/version/createtest")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(versionDTO())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.name").value("Baseline"));
    }

    @Test
    void createDetachedVersionPropagatesForbiddenWith403() throws Exception {
        when(versionService.saveOrphanVersion(any(VersionDTO.class)))
                .thenThrow(new ForbiddenException("Only platform admins can create detached versions"));

        mockMvc.perform(post("/version/createtest")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(versionDTO())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Only platform admins can create detached versions"));
    }

    @Test
    void createDetachedVersionRequiresAuthenticationWith401() throws Exception {
        mockMvc.perform(post("/version/createtest")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(versionDTO())))
                .andExpect(status().isUnauthorized());

        verify(versionService, never()).saveOrphanVersion(any());
    }

    // ---- mergeSubVersionIntoParent ---------------------------------------------

    @Test
    void mergeSubVersionIntoParentPropagatesNoParentWith400() throws Exception {
        UUID subId = UUID.randomUUID();
        when(versionService.mergeSubVersionIntoParent(subId))
                .thenThrow(new IllegalArgumentException("Version has no parent version to merge into"));

        mockMvc.perform(patch("/version/merge/" + subId)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.message").value("Version has no parent version to merge into"));
    }

    // ---- version members -------------------------------------------------------

    private VersionMember sampleMember(UUID versionId) {
        User user = new User("jane@enerscope.org", "Jane", "Doe", "hashed");
        Version version = sampleVersion();
        VersionMember member = new VersionMember(user, version);
        member.addRole(new VersionMemberRole("EDITOR", VersionMemberType.EDITOR,
                VersionMember.defaultPermissionsFor(VersionMemberType.EDITOR), VerticalEnum.EXTRACTION));
        return member;
    }

    @Test
    void addVersionMemberReturnsTheCreatedMembership() throws Exception {
        UUID versionId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        when(versionMemberService.addRole(eq(versionId), any())).thenReturn(sampleMember(versionId));

        mockMvc.perform(post("/version/" + versionId + "/members")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new AddVersionMemberRoleRequestDTO(
                                userId, VersionMemberType.EDITOR, VerticalEnum.EXTRACTION))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.userMail").value("jane@enerscope.org"))
                .andExpect(jsonPath("$.data.roles[0].memberType").value("EDITOR"))
                .andExpect(jsonPath("$.data.roles[0].vertical").value("EXTRACTION"));
    }

    @Test
    void addVersionMemberPropagatesForbiddenWith403() throws Exception {
        UUID versionId = UUID.randomUUID();
        when(versionMemberService.addRole(eq(versionId), any()))
                .thenThrow(new ForbiddenException("You are not allowed to manage this version"));

        mockMvc.perform(post("/version/" + versionId + "/members")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new AddVersionMemberRoleRequestDTO(
                                UUID.randomUUID(), VersionMemberType.SIMULATOR, null))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("You are not allowed to manage this version"));
    }

    @Test
    void addVersionMemberRequiresAuthenticationWith401() throws Exception {
        mockMvc.perform(post("/version/" + UUID.randomUUID() + "/members")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json(new AddVersionMemberRoleRequestDTO(
                                UUID.randomUUID(), VersionMemberType.SIMULATOR, null))))
                .andExpect(status().isUnauthorized());

        verify(versionMemberService, never()).addRole(any(), any());
    }

    @Test
    void listVersionMembersReturnsEveryMember() throws Exception {
        UUID versionId = UUID.randomUUID();
        when(versionMemberService.listMembers(versionId)).thenReturn(java.util.List.of(sampleMember(versionId)));

        mockMvc.perform(get("/version/" + versionId + "/members")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].userMail").value("jane@enerscope.org"));
    }

    @Test
    void removeVersionMemberRoleReturnsOk() throws Exception {
        UUID versionId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();
        UUID roleId = UUID.randomUUID();

        mockMvc.perform(delete("/version/" + versionId + "/members/" + memberId + "/roles/" + roleId)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));

        verify(versionMemberService).removeRole(versionId, memberId, roleId);
    }

    @Test
    void removeVersionMemberRolePropagatesForbiddenWith403() throws Exception {
        UUID versionId = UUID.randomUUID();
        UUID memberId = UUID.randomUUID();
        UUID roleId = UUID.randomUUID();
        org.mockito.Mockito.doThrow(new ForbiddenException("You are not allowed to manage this version"))
                .when(versionMemberService).removeRole(versionId, memberId, roleId);

        mockMvc.perform(delete("/version/" + versionId + "/members/" + memberId + "/roles/" + roleId)
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isForbidden());
    }

    @Test
    void listVersionMemberCandidatesReturnsCandidates() throws Exception {
        UUID versionId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        when(versionMemberService.listMemberCandidates(versionId, null)).thenReturn(
                java.util.List.of(new VersionMemberCandidateDTO(userId, "Jane", "Doe", "jane@enerscope.org")));

        mockMvc.perform(get("/version/" + versionId + "/member-candidates")
                        .header("Authorization", "Bearer " + ACCESS_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data[0].mail").value("jane@enerscope.org"));
    }

    @Test
    void groundPlantCreateAndEditUseExplicitType() throws Exception {
        UUID versionId = UUID.randomUUID(); UUID nodeId = UUID.randomUUID();
        String payload = """
            {"name":"Ground plant","type":{"nodeType":"GROUND_LIQUEFACTION_PLANT"},
             "maxProcessingCapacity":140,"mtpaRatio":1,"intermediateStorage":80,"gasConsumption":30}
            """;
        mockMvc.perform(post("/version/" + versionId + "/node")
                .header("Authorization", "Bearer " + ACCESS_TOKEN)
                .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isOk());
        mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch("/version/" + versionId + "/node/" + nodeId)
                .header("Authorization", "Bearer " + ACCESS_TOKEN)
                .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isOk());
        verify(versionService).addNodeToVersion(eq(versionId), any(org.enerscope.node.dto.GroundBasedLiquefactionPlantDTO.class));
        verify(versionService).editNodeInVersion(eq(versionId), eq(nodeId), any(org.enerscope.node.dto.GroundBasedLiquefactionPlantDTO.class));
    }

    @Test
    void missingOrUnknownNodeTypeReturnsBadRequestWithoutSaving() throws Exception {
        for (String payload : new String[]{"{}", "{\"type\":{\"nodeType\":\"UNKNOWN\"}}"}) {
            mockMvc.perform(post("/version/" + UUID.randomUUID() + "/node")
                    .header("Authorization", "Bearer " + ACCESS_TOKEN)
                    .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isBadRequest());
        }
        verify(versionService, never()).addNodeToVersion(any(), any());
    }
}
