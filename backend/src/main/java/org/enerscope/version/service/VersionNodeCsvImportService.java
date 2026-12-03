package org.enerscope.version.service;

import com.fasterxml.jackson.annotation.JsonTypeInfo;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.BeanDescription;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.introspect.BeanPropertyDefinition;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.enerscope.common.CsvUtil;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.model.configuration.NodeEconomicProfile;
import org.enerscope.economic.service.EconomicService;
import org.enerscope.logging.AppLogger;
import org.enerscope.node.dto.ConnectionDTO;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.enums.NodeTypeEnum;
import org.enerscope.node.model.enums.StructuralRoleEnum;
import org.enerscope.node.model.enums.VerticalEnum;
import org.enerscope.node.dto.BaseNodeDTO;
import org.enerscope.node.dto.CompressingPlantDTO;
import org.enerscope.node.dto.FLNGUnitDTO;
import org.enerscope.node.dto.GatheringNetworkDTO;
import org.enerscope.node.dto.GroundBasedLiquefactionPlantDTO;
import org.enerscope.node.dto.InvestmentCostComponentDTO;
import org.enerscope.node.dto.IndustrialConsumptionDTO;
import org.enerscope.node.dto.InternalConsumptionDTO;
import org.enerscope.node.dto.LNGCarrierDTO;
import org.enerscope.node.dto.PipelineConnectionDTO;
import org.enerscope.node.dto.PipelineDTO;
import org.enerscope.node.dto.SeaportTerminalDTO;
import org.enerscope.node.dto.TreatmentPlantDTO;
import org.enerscope.node.dto.WellDTO;
import org.enerscope.version.dto.ImportWarningDTO;
import org.enerscope.node.model.enums.CostBasisEnum;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class VersionNodeCsvImportService {

    public static final long MAX_FILE_SIZE_BYTES = 10L * 1024 * 1024;
    public static final int MAX_DATA_ROWS = 10_000;
    // Older well CSV templates can still be imported; this column has no effect.
    private static final String RETIRED_WELL_DECLINE_HEADER = "maintenanceDeclinePercent";
    private static final String NODE_KIND_HEADER = "nodeKind";
    private static final String RECORD_TYPE_HEADER = "recordType";
    private static final String NODE_ID_HEADER = "id";
    private static final String FROM_NODE_ID_HEADER = "fromNodeId";
    private static final String TO_NODE_ID_HEADER = "toNodeId";
    private static final String NODE_ECONOMIC_PROFILE_HEADER = "economicProfile";
    private static final String SCENARIO_ECONOMICS_HEADER = "economicScenario";
    static final String SEMICOLON_SEPARATOR_MESSAGE =
            "El archivo parece usar ';' como separador. Guardalo con comas (,) y volvé a intentar.";
    private static final String CYCLE_WARNING_MESSAGE =
            "Hay un ciclo en el diagrama: la versión no va a poder simularse hasta corregirlo";
    private static final Set<String> SCENARIO_ECONOMIC_FIELDS = Set.of(
            "startYear", "years", "currency", "wacc", "taxEntities", "boundary", "adjustments",
            "contracts", "assets", "taxTreatments", "conversions", "surplusRoutes");
    private static final Set<String> JSON_HEADERS = Set.of(
            "declineCurve", "graphData", "investmentCost", "type");

    private final VersionService versionService;
    private final EconomicService economicService;
    private final VersionAccessGuard accessGuard;
    private final ObjectMapper objectMapper;
    private final AppLogger logger;
    private final Set<String> knownHeaders;

    public VersionNodeCsvImportService(
            VersionService versionService,
            EconomicService economicService,
            VersionAccessGuard accessGuard,
            ObjectMapper objectMapper,
            AppLogger logger) {
        this.versionService = versionService;
        this.economicService = economicService;
        this.accessGuard = accessGuard;
        this.objectMapper = objectMapper;
        this.logger = logger;
        this.knownHeaders = discoverKnownHeaders();
    }

    /** Imports without accepting repeats: the same as {@code importNodes(versionId, csvBytes, false)}. */
    @Transactional
    public int importNodes(UUID versionId, byte[] csvBytes) {
        return importNodes(versionId, csvBytes, false);
    }

    /**
     * Imports the file into the version, all or nothing. Unless {@code allowDuplicates} is true, a NODE row whose name
     * (ignoring case and extra spaces) and type match a node the version shows (any state but {@code REMOVED}) makes
     * the whole import fail with {@link DuplicateNodesInVersionException}, after every row was validated and before
     * anything is saved. Rows whose {@code identity} is already in the version never get that far: the identity check
     * rejects them first, as before.
     */
    @Transactional
    public int importNodes(UUID versionId, byte[] csvBytes, boolean allowDuplicates) {
        return importNodesWithWarnings(versionId, csvBytes, allowDuplicates).importedCount();
    }

    /** What an import saved, and what it saved but should be told about. */
    public record ImportResult(int importedCount, List<ImportWarningDTO> warnings) {
    }

    /**
     * {@link #importNodes(UUID, byte[], boolean)} plus warnings, which never stop the import: CONNECTION rows between
     * node types the editor does not connect, and a cycle among the imported connections.
     */
    @Transactional
    public ImportResult importNodesWithWarnings(UUID versionId, byte[] csvBytes, boolean allowDuplicates) {
        if (versionId == null) {
            throw new IllegalArgumentException("Version ID cannot be null");
        }
        if (csvBytes == null || csvBytes.length == 0) {
            throw new IllegalArgumentException("CSV file cannot be empty");
        }
        accessGuard.assertCanEditVersion(versionId);
        if (csvBytes.length > MAX_FILE_SIZE_BYTES) {
            throw new IllegalArgumentException("CSV file must be 10 MB or smaller");
        }

        String csvContent;
        try {
            csvContent = StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(CodingErrorAction.REPORT)
                    .onUnmappableCharacter(CodingErrorAction.REPORT)
                    .decode(ByteBuffer.wrap(csvBytes))
                    .toString();
        } catch (CharacterCodingException exception) {
            throw new IllegalArgumentException("CSV file must be valid UTF-8", exception);
        }

        // Before parsing: with ';' every line is one field, so the later errors would not say what is wrong.
        if (CsvUtil.looksSemicolonSeparated(csvContent)) {
            throw new IllegalArgumentException(SEMICOLON_SEPARATOR_MESSAGE);
        }

        List<List<String>> rows = CsvUtil.parseStrict(csvContent, MAX_DATA_ROWS + 1);
        if (rows.size() < 2) {
            throw new IllegalArgumentException("CSV must contain a header and at least one data row");
        }

        List<String> headers = normalizeHeaders(rows.get(0));
        validateHeaders(headers);

        List<PendingNode> pendingNodes = new ArrayList<>();
        List<PendingConnection> pendingConnections = new ArrayList<>();
        Set<String> externalNodeIds = new HashSet<>();
        NodeIdentityGuard identityGuard = new NodeIdentityGuard(versionId);
        ConnectionIdentityGuard connectionIdentityGuard = new ConnectionIdentityGuard(versionId);
        PendingScenario scenarioConfiguration = null;
        boolean hasRecordType = headers.contains(RECORD_TYPE_HEADER);
        for (int rowIndex = 1; rowIndex < rows.size(); rowIndex++) {
            List<String> row = rows.get(rowIndex);
            int recordNumber = rowIndex + 1;
            if (row.size() != headers.size()) {
                throw new IllegalArgumentException(
                        "CSV record %d has %d fields; expected %d".formatted(recordNumber, row.size(), headers.size()));
            }

            Map<String, String> values = new LinkedHashMap<>();
            for (int column = 0; column < headers.size(); column++) {
                values.put(headers.get(column), row.get(column));
            }

            RecordType recordType = resolveRecordType(values.get(RECORD_TYPE_HEADER), hasRecordType, recordNumber);
            if (recordType == RecordType.SCENARIO) {
                if (scenarioConfiguration != null) {
                    throw new IllegalArgumentException("CSV can contain only one SCENARIO record");
                }
                validateScenarioRow(headers, values, recordNumber);
                scenarioConfiguration = new PendingScenario(
                        parseScenarioConfiguration(values.get(SCENARIO_ECONOMICS_HEADER), recordNumber),
                        recordNumber);
                continue;
            }
            if (recordType == RecordType.CONNECTION) {
                PendingConnection connection = parseConnection(values, headers, recordNumber);
                connectionIdentityGuard.check(connection.identity(), recordNumber);
                pendingConnections.add(connection);
                continue;
            }

            NodeKind nodeKind = resolveNodeKind(values.get(NODE_KIND_HEADER), recordNumber);
            if (values.get(SCENARIO_ECONOMICS_HEADER) != null
                    && !values.get(SCENARIO_ECONOMICS_HEADER).isBlank()) {
                throw new IllegalArgumentException(
                        "CSV record %d (NODE) must leave '%s' blank"
                                .formatted(recordNumber, SCENARIO_ECONOMICS_HEADER));
            }
            validateRequiredColumns(nodeKind, values, recordNumber);
            BaseNodeDTO node = toNodeDto(nodeKind, headers, values, recordNumber);
            validateNode(node, nodeKind, recordNumber);
            NodeEconomicProfile profile = parseNodeEconomicProfile(
                    values.get(NODE_ECONOMIC_PROFILE_HEADER), recordNumber);
            String externalId = values.get(NODE_ID_HEADER);
            if (externalId != null && !externalId.isBlank() && !externalNodeIds.add(externalId)) {
                throw new IllegalArgumentException(
                        "CSV record %d has duplicate node id '%s'".formatted(recordNumber, externalId));
            }
            identityGuard.check(node.getIdentity(), recordNumber);
            pendingNodes.add(new PendingNode(nodeKind, node, profile, externalId, recordNumber));
        }

        if (pendingNodes.isEmpty()) {
            throw new IllegalArgumentException("CSV must contain at least one NODE record");
        }
        if (scenarioConfiguration == null
                && pendingNodes.stream().anyMatch(node -> node.economicProfile() != null)) {
            throw new IllegalArgumentException(
                    "CSV records with economicProfile require one SCENARIO record with economicScenario");
        }
        for (PendingConnection connection : pendingConnections) {
            if (!externalNodeIds.contains(connection.fromNodeId())) {
                throw invalidConnectionReference(connection.recordNumber(), FROM_NODE_ID_HEADER,
                        connection.fromNodeId());
            }
            if (!externalNodeIds.contains(connection.toNodeId())) {
                throw invalidConnectionReference(connection.recordNumber(), TO_NODE_ID_HEADER,
                        connection.toNodeId());
            }
        }
        if (scenarioConfiguration != null) {
            validateScenarioNodeReferences(
                    scenarioConfiguration.configuration(), externalNodeIds, scenarioConfiguration.recordNumber());
        }

        if (!allowDuplicates) {
            rejectRepeatedNodes(versionId, pendingNodes);
        }

        List<NodeEconomicProfile> profiles = new ArrayList<>();
        Map<String, UUID> importedNodeIds = new LinkedHashMap<>();
        for (PendingNode pendingNode : pendingNodes) {
            try {
                BaseNode savedNode = versionService.addNodeToVersion(versionId, pendingNode.dto());
                if (pendingNode.externalId() != null && !pendingNode.externalId().isBlank()) {
                    importedNodeIds.put(pendingNode.externalId(), savedNode.getId());
                }
                if (pendingNode.economicProfile() != null) {
                    NodeEconomicProfile profile = pendingNode.economicProfile();
                    profiles.add(new NodeEconomicProfile(savedNode.getId(), profile.ownership(), profile.rules()));
                }
            } catch (IllegalArgumentException exception) {
                throw new IllegalArgumentException(
                        "Invalid CSV record %d (%s): %s".formatted(
                                pendingNode.recordNumber(), pendingNode.nodeKind(), exception.getMessage()),
                        exception);
            }
        }

        for (PendingConnection pendingConnection : pendingConnections) {
            ConnectionDTO connection = new ConnectionDTO();
            connection.setFromNodeId(importedNodeIds.get(pendingConnection.fromNodeId()));
            connection.setToNodeId(importedNodeIds.get(pendingConnection.toNodeId()));
            connection.setIdentity(pendingConnection.identity());
            try {
                versionService.addConnectionToVersion(versionId, connection);
            } catch (InvalidConnectionException exception) {
                throw exception.atRecord(pendingConnection.recordNumber());
            } catch (IllegalArgumentException exception) {
                throw new IllegalArgumentException(
                        "Invalid CSV record %d (CONNECTION): %s"
                                .formatted(pendingConnection.recordNumber(), exception.getMessage()),
                        exception);
            }
        }

        if (scenarioConfiguration != null) {
            EconomicConfiguration configuration = parseScenarioConfiguration(
                    scenarioConfiguration.configuration(),
                    importedNodeIds,
                    scenarioConfiguration.recordNumber());
            configuration = withNodeProfiles(configuration, profiles);
            economicService.saveImportedConfiguration(versionId, configuration);
        }

        int importedCount = pendingNodes.size();
        List<ImportWarningDTO> warnings = connectionWarnings(pendingNodes, pendingConnections);
        logger.info("Imported {} nodes into version {}", importedCount, versionId);
        if (!warnings.isEmpty()) {
            logger.info("The import into version {} has {} connection warning(s)", versionId, warnings.size());
        }
        return new ImportResult(importedCount, warnings);
    }

    /**
     * Warnings about the imported connections: one per forbidden type pair, in file order, then at most one for a cycle,
     * pointing at the first row that closes one. Imported connections only join nodes of the same file, so a cycle this
     * import creates is always among them.
     */
    private List<ImportWarningDTO> connectionWarnings(
            List<PendingNode> pendingNodes, List<PendingConnection> pendingConnections) {
        Map<String, PendingNode> byExternalId = new LinkedHashMap<>();
        for (PendingNode node : pendingNodes) {
            if (node.externalId() != null && !node.externalId().isBlank()) {
                byExternalId.put(node.externalId(), node);
            }
        }
        List<ImportWarningDTO> warnings = new ArrayList<>();
        List<ConnectionRules.Edge<String>> edges = new ArrayList<>();
        for (PendingConnection connection : pendingConnections) {
            BaseNodeDTO from = byExternalId.get(connection.fromNodeId()).dto();
            BaseNodeDTO to = byExternalId.get(connection.toNodeId()).dto();
            if (!ConnectionRules.isAllowed(from.getType().getNodeType(), to.getType().getNodeType())) {
                warnings.add(new ImportWarningDTO(ImportWarningDTO.FORBIDDEN_CONNECTION_PAIR,
                        "La conexión %s → %s no está permitida en el editor".formatted(from.getName(), to.getName()),
                        connection.recordNumber()));
            }
            edges.add(new ConnectionRules.Edge<>(connection.fromNodeId(), connection.toNodeId()));
        }
        int closing = ConnectionRules.firstEdgeClosingCycle(edges);
        if (closing >= 0) {
            warnings.add(new ImportWarningDTO(ImportWarningDTO.GRAPH_CYCLE, CYCLE_WARNING_MESSAGE,
                    pendingConnections.get(closing).recordNumber()));
        }
        return warnings;
    }

    /**
     * Rejects a NODE row whose {@code identity} is already in the destination version or appears twice in the file.
     * {@code addNodeToVersion} would otherwise replace the existing row with a new one under a new id, leaving the
     * scenarios' economic references dangling. It runs while the rows are validated, before anything is written, so
     * the batch stays atomic. The version's identities are read only once, and only if some row carries an identity.
     */
    private static final java.util.regex.Pattern SPACES =
            java.util.regex.Pattern.compile("\\s+", java.util.regex.Pattern.UNICODE_CHARACTER_CLASS);

    /** A name as the duplicate check compares it: trimmed, inner runs of spaces collapsed to one, lower case. */
    static String normalizeNodeName(String name) {
        return name == null ? "" : collapseSpaces(name).toLowerCase(java.util.Locale.ROOT);
    }

    private static String collapseSpaces(String name) {
        // Collapse first: String.strip() does not treat a no-break space as a space, the Unicode \s class does.
        return SPACES.matcher(name).replaceAll(" ").strip();
    }

    private static String nodeKey(String name, NodeTypeEnum nodeType) {
        return nodeType + "|" + normalizeNodeName(name);
    }

    /**
     * Throws {@link DuplicateNodesInVersionException} when some NODE row repeats, by name and type, a node the version
     * shows. Counts every such row; lists each name once, as the file writes it (spaces collapsed), in file order.
     */
    private void rejectRepeatedNodes(UUID versionId, List<PendingNode> pendingNodes) {
        Set<String> existing = new HashSet<>();
        for (VersionService.VisibleNode node : versionService.visibleNodes(versionId)) {
            if (node.nodeType() != null && !normalizeNodeName(node.name()).isEmpty()) {
                existing.add(nodeKey(node.name(), node.nodeType()));
            }
        }
        if (existing.isEmpty()) {
            return;
        }
        int count = 0;
        Map<String, String> names = new LinkedHashMap<>();
        for (PendingNode pendingNode : pendingNodes) {
            BaseNodeDTO dto = pendingNode.dto();
            NodeTypeEnum nodeType = dto.getType() == null ? null : dto.getType().getNodeType();
            if (nodeType != null && existing.contains(nodeKey(dto.getName(), nodeType))) {
                count++;
                names.putIfAbsent(normalizeNodeName(dto.getName()), collapseSpaces(dto.getName()));
            }
        }
        if (count > 0) {
            logger.info("Refused a CSV import into version {}: {} node row(s) repeat nodes it already has", versionId, count);
            throw new DuplicateNodesInVersionException(count, new ArrayList<>(names.values()));
        }
    }

    private final class NodeIdentityGuard {
        private final UUID versionId;
        private final Set<UUID> inFile = new HashSet<>();
        private Set<UUID> inVersion;

        private NodeIdentityGuard(UUID versionId) {
            this.versionId = versionId;
        }

        void check(UUID identity, int recordNumber) {
            if (identity == null) {
                return;
            }
            if (!inFile.add(identity)) {
                throw new IllegalArgumentException(
                        "Invalid CSV record %d (NODE): identity %s is repeated in the file"
                                .formatted(recordNumber, identity));
            }
            if (inVersion == null) {
                inVersion = versionService.nodeIdentities(versionId);
            }
            if (inVersion.contains(identity)) {
                throw new IllegalArgumentException(
                        "Invalid CSV record %d (NODE): identity %s already exists in this version"
                                .formatted(recordNumber, identity));
            }
        }
    }

    /**
     * The same rule for CONNECTION rows, in their own namespace: an {@code identity} already in the destination version
     * or repeated in the file is refused while the rows are validated, before anything is written.
     */
    private final class ConnectionIdentityGuard {
        private final UUID versionId;
        private final Set<UUID> inFile = new HashSet<>();
        private Set<UUID> inVersion;

        private ConnectionIdentityGuard(UUID versionId) {
            this.versionId = versionId;
        }

        void check(UUID identity, int recordNumber) {
            if (identity == null) {
                return;
            }
            if (!inFile.add(identity)) {
                throw new IllegalArgumentException(
                        "Invalid CSV record %d (CONNECTION): identity %s is repeated in the file"
                                .formatted(recordNumber, identity));
            }
            if (inVersion == null) {
                inVersion = versionService.connectionIdentities(versionId);
            }
            if (inVersion.contains(identity)) {
                throw new IllegalArgumentException(
                        "Invalid CSV record %d (CONNECTION): identity %s already exists in this version"
                                .formatted(recordNumber, identity));
            }
        }
    }

    private Set<String> discoverKnownHeaders() {
        Set<String> headers = new LinkedHashSet<>();
        headers.add(NODE_KIND_HEADER);
        headers.add(RETIRED_WELL_DECLINE_HEADER);
        headers.add(RECORD_TYPE_HEADER);
        headers.add(NODE_ECONOMIC_PROFILE_HEADER);
        headers.add(SCENARIO_ECONOMICS_HEADER);
        headers.add(NODE_ID_HEADER);
        headers.add(FROM_NODE_ID_HEADER);
        headers.add(TO_NODE_ID_HEADER);
        for (NodeKind nodeKind : NodeKind.values()) {
            BeanDescription description = objectMapper.getDeserializationConfig()
                    .introspect(objectMapper.constructType(nodeKind.dtoClass));
            for (BeanPropertyDefinition property : description.findProperties()) {
                headers.add(property.getName());
            }
        }
        return Set.copyOf(headers);
    }

    private PendingConnection parseConnection(
            Map<String, String> values,
            List<String> headers,
            int recordNumber) {
        String fromNodeId = values.get(FROM_NODE_ID_HEADER);
        String toNodeId = values.get(TO_NODE_ID_HEADER);
        if (fromNodeId == null || fromNodeId.isBlank()) {
            throw invalidConnectionField(recordNumber, FROM_NODE_ID_HEADER);
        }
        if (toNodeId == null || toNodeId.isBlank()) {
            throw invalidConnectionField(recordNumber, TO_NODE_ID_HEADER);
        }
        for (String header : headers) {
            if (RECORD_TYPE_HEADER.equals(header)
                    || FROM_NODE_ID_HEADER.equals(header)
                    || TO_NODE_ID_HEADER.equals(header)
                    || "identity".equals(header)) {
                continue;
            }
            String value = values.get(header);
            if (value != null && !value.isBlank()) {
                throw new IllegalArgumentException(
                        "CSV record %d (CONNECTION) must leave '%s' blank".formatted(recordNumber, header));
            }
        }
        UUID identity = null;
        String identityValue = values.get("identity");
        if (identityValue != null && !identityValue.isBlank()) {
            try {
                identity = UUID.fromString(identityValue);
            } catch (IllegalArgumentException exception) {
                throw new IllegalArgumentException(
                        "CSV record %d column 'identity' must contain a UUID".formatted(recordNumber),
                        exception);
            }
        }
        return new PendingConnection(fromNodeId, toNodeId, identity, recordNumber);
    }

    private IllegalArgumentException invalidConnectionField(int recordNumber, String field) {
        return new IllegalArgumentException(
                "CSV record %d (CONNECTION) is missing required field '%s'".formatted(recordNumber, field));
    }

    private IllegalArgumentException invalidConnectionReference(int recordNumber, String field, String id) {
        return new IllegalArgumentException(
                "CSV record %d (CONNECTION) references unknown node id '%s' in '%s'"
                        .formatted(recordNumber, id, field));
    }

    private List<String> normalizeHeaders(List<String> rawHeaders) {
        if (rawHeaders.isEmpty()) {
            throw new IllegalArgumentException("CSV header row cannot be empty");
        }
        List<String> headers = new ArrayList<>(rawHeaders);
        if (headers.get(0).startsWith("\uFEFF")) {
            headers.set(0, headers.get(0).substring(1));
        }
        if (headers.stream().anyMatch(String::isEmpty)) {
            throw new IllegalArgumentException("CSV headers cannot be blank");
        }
        if (new HashSet<>(headers).size() != headers.size()) {
            throw new IllegalArgumentException("CSV headers must be unique");
        }
        return headers;
    }

    private void validateHeaders(List<String> headers) {
        List<String> unknownHeaders = headers.stream()
                .filter(header -> !knownHeaders.contains(header))
                .toList();
        if (!unknownHeaders.isEmpty()) {
            throw new IllegalArgumentException("Unknown CSV header(s): " + String.join(", ", unknownHeaders));
        }
        if (!headers.contains(NODE_KIND_HEADER)) {
            throw new IllegalArgumentException("CSV must contain a 'nodeKind' header");
        }
    }

    private NodeKind resolveNodeKind(String value, int recordNumber) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("CSV record %d is missing nodeKind".formatted(recordNumber));
        }
        try {
            return NodeKind.valueOf(value.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            String supportedKinds = java.util.Arrays.stream(NodeKind.values())
                    .map(Enum::name)
                    .collect(Collectors.joining(", "));
            throw new IllegalArgumentException(
                    "Unsupported nodeKind '%s' in CSV record %d. Supported values: %s"
                            .formatted(value, recordNumber, supportedKinds));
        }
    }

    private BaseNodeDTO toNodeDto(
            NodeKind nodeKind,
            List<String> headers,
            Map<String, String> values,
            int recordNumber) {
        ObjectNode json = objectMapper.createObjectNode();
        Set<String> supportedHeaders = propertiesFor(nodeKind);

        for (String header : headers) {
            if (NODE_KIND_HEADER.equals(header) || (nodeKind == NodeKind.WELL && RETIRED_WELL_DECLINE_HEADER.equals(header))) {
                continue;
            }
            if (RECORD_TYPE_HEADER.equals(header)
                    || NODE_ID_HEADER.equals(header)
                    || NODE_ECONOMIC_PROFILE_HEADER.equals(header)
                    || SCENARIO_ECONOMICS_HEADER.equals(header)) {
                continue;
            }
            String value = values.get(header);
            if (!supportedHeaders.contains(header)) {
                if (!value.isBlank()) {
                    throw new IllegalArgumentException(
                            "CSV record %d (%s) has a value in unsupported column '%s'"
                                    .formatted(recordNumber, nodeKind, header));
                }
                continue;
            }
            if (value.isBlank()) {
                continue;
            }
            if (JSON_HEADERS.contains(header)) {
                try {
                    JsonNode nestedValue = objectMapper.readTree(value);
                    if (nestedValue == null || !nestedValue.isObject()) {
                        throw new IllegalArgumentException(
                                "CSV record %d column '%s' must contain a JSON object"
                                        .formatted(recordNumber, header));
                    }
                    json.set(header, nestedValue);
                } catch (JsonProcessingException exception) {
                    throw new IllegalArgumentException(
                            "CSV record %d has invalid JSON in column '%s'"
                                    .formatted(recordNumber, header),
                            exception);
                }
            } else {
                json.put(header, value);
            }
        }
        validateNestedJson(nodeKind, json, recordNumber);

        try {
            ObjectMapper concreteNodeMapper = objectMapper.copy();
            concreteNodeMapper.addMixIn(nodeKind.dtoClass, ConcreteNodeDtoMixin.class);
            BaseNodeDTO node = concreteNodeMapper.treeToValue(json, nodeKind.dtoClass);
            validateFiniteScalarNumbers(node, headers, values, nodeKind, recordNumber);
            return node;
        } catch (JsonProcessingException exception) {
            throw new IllegalArgumentException(
                    "CSV record %d (%s) contains an invalid value: %s"
                            .formatted(recordNumber, nodeKind, exception.getOriginalMessage()),
                    exception);
        }
    }

    private RecordType resolveRecordType(String value, boolean hasRecordType, int recordNumber) {
        if (!hasRecordType) {
            return RecordType.NODE;
        }
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("CSV record %d is missing recordType".formatted(recordNumber));
        }
        try {
            return RecordType.valueOf(value.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException exception) {
            throw new IllegalArgumentException(
                    "Unsupported recordType '%s' in CSV record %d. Supported values: NODE, CONNECTION, SCENARIO"
                            .formatted(value, recordNumber));
        }
    }

    private void validateScenarioRow(List<String> headers, Map<String, String> values, int recordNumber) {
        if (values.get(SCENARIO_ECONOMICS_HEADER) == null
                || values.get(SCENARIO_ECONOMICS_HEADER).isBlank()) {
            throw new IllegalArgumentException(
                    "CSV record %d (SCENARIO) is missing required field '%s'"
                            .formatted(recordNumber, SCENARIO_ECONOMICS_HEADER));
        }
        for (String header : headers) {
            if (RECORD_TYPE_HEADER.equals(header) || SCENARIO_ECONOMICS_HEADER.equals(header)) {
                continue;
            }
            String value = values.get(header);
            if (value != null && !value.isBlank()) {
                throw new IllegalArgumentException(
                        "CSV record %d (SCENARIO) must leave '%s' blank".formatted(recordNumber, header));
            }
        }
    }

    private NodeEconomicProfile parseNodeEconomicProfile(String value, int recordNumber) {
        if (value == null || value.isBlank()) {
            return null;
        }
        JsonNode profile = parseJsonObject(value, NODE_ECONOMIC_PROFILE_HEADER, recordNumber);
        rejectUnknownFields(profile, Set.of("ownership", "rules"), NODE_ECONOMIC_PROFILE_HEADER, recordNumber);
        try {
            return objectMapper.treeToValue(profile, NodeEconomicProfile.class);
        } catch (JsonProcessingException exception) {
            throw new IllegalArgumentException(
                    "CSV record %d has invalid JSON in column '%s'"
                            .formatted(recordNumber, NODE_ECONOMIC_PROFILE_HEADER),
                    exception);
        }
    }

    private JsonNode parseScenarioConfiguration(String value, int recordNumber) {
        JsonNode scenario = parseJsonObject(value, SCENARIO_ECONOMICS_HEADER, recordNumber);
        rejectUnknownFields(scenario, SCENARIO_ECONOMIC_FIELDS, SCENARIO_ECONOMICS_HEADER, recordNumber);
        return scenario;
    }

    private EconomicConfiguration parseScenarioConfiguration(
            JsonNode scenario,
            Map<String, UUID> importedNodeIds,
            int recordNumber) {
        JsonNode resolvedScenario = scenario.deepCopy();
        resolveScenarioNodeReferences(resolvedScenario, importedNodeIds, recordNumber);
        try {
            EconomicConfiguration parsed = objectMapper.treeToValue(resolvedScenario, EconomicConfiguration.class);
            return withNodeProfiles(parsed, List.of());
        } catch (JsonProcessingException exception) {
            throw new IllegalArgumentException(
                    "CSV record %d has invalid JSON in column '%s'"
                            .formatted(recordNumber, SCENARIO_ECONOMICS_HEADER),
                    exception);
        }
    }

    private void validateScenarioNodeReferences(
            JsonNode scenario,
            Set<String> externalNodeIds,
            int recordNumber) {
        for (var reference : scenarioNodeReferenceFields()) {
            JsonNode entries = scenario.get(reference.getKey());
            if (entries == null || entries.isNull()) {
                continue;
            }
            if (!entries.isArray()) {
                throw invalidScenarioNodeReference(recordNumber, reference.getKey(),
                        "must be an array of objects");
            }
            for (int index = 0; index < entries.size(); index++) {
                JsonNode entry = entries.get(index);
                if (!entry.isObject()) {
                    throw invalidScenarioNodeReference(recordNumber,
                            "%s[%d]".formatted(reference.getKey(), index), "must be an object");
                }
                JsonNode nodeId = entry.get(reference.getValue());
                if (nodeId == null || nodeId.isNull() || !nodeId.isTextual() || nodeId.asText().isBlank()) {
                    throw invalidScenarioNodeReference(recordNumber,
                            "%s[%d].%s".formatted(reference.getKey(), index, reference.getValue()),
                            "must contain a non-empty external node id");
                }
                String externalId = nodeId.asText();
                if (!externalNodeIds.contains(externalId)) {
                    throw new IllegalArgumentException(
                            "CSV record %d column '%s' references unknown imported node id '%s' at %s[%d].%s"
                                    .formatted(recordNumber, SCENARIO_ECONOMICS_HEADER, externalId,
                                            reference.getKey(), index, reference.getValue()));
                }
            }
        }
    }

    private void resolveScenarioNodeReferences(
            JsonNode scenario,
            Map<String, UUID> importedNodeIds,
            int recordNumber) {
        for (var reference : scenarioNodeReferenceFields()) {
            JsonNode entries = scenario.get(reference.getKey());
            if (entries == null || entries.isNull() || !entries.isArray()) {
                continue;
            }
            for (int index = 0; index < entries.size(); index++) {
                JsonNode entry = entries.get(index);
                if (!entry.isObject()) {
                    continue;
                }
                JsonNode nodeId = entry.get(reference.getValue());
                if (nodeId == null || nodeId.isNull() || !nodeId.isTextual()) {
                    continue;
                }
                UUID importedNodeId = importedNodeIds.get(nodeId.asText());
                if (importedNodeId == null) {
                    throw new IllegalArgumentException(
                            "CSV record %d column '%s' references unknown imported node id '%s' at %s[%d].%s"
                                    .formatted(recordNumber, SCENARIO_ECONOMICS_HEADER, nodeId.asText(),
                                            reference.getKey(), index, reference.getValue()));
                }
                ((ObjectNode) entry).put(reference.getValue(), importedNodeId.toString());
            }
        }
    }

    private List<Map.Entry<String, String>> scenarioNodeReferenceFields() {
        return List.of(Map.entry("conversions", "nodeId"), Map.entry("contracts", "deliveryNodeId"),
                Map.entry("assets", "nodeId"), Map.entry("surplusRoutes", "plantId"), Map.entry("surplusRoutes", "consumptionId"));
    }

    private IllegalArgumentException invalidScenarioNodeReference(
            int recordNumber,
            String field,
            String reason) {
        return new IllegalArgumentException(
                "CSV record %d column '%s' field '%s' %s"
                        .formatted(recordNumber, SCENARIO_ECONOMICS_HEADER, field, reason));
    }

    private JsonNode parseJsonObject(String value, String column, int recordNumber) {
        try {
            JsonNode json = objectMapper.readTree(value);
            if (json == null || !json.isObject()) {
                throw new IllegalArgumentException(
                        "CSV record %d column '%s' must contain a JSON object".formatted(recordNumber, column));
            }
            return json;
        } catch (JsonProcessingException exception) {
            throw new IllegalArgumentException(
                    "CSV record %d has invalid JSON in column '%s'".formatted(recordNumber, column),
                    exception);
        }
    }

    private EconomicConfiguration withNodeProfiles(
            EconomicConfiguration configuration,
            List<NodeEconomicProfile> profiles) {
        return new EconomicConfiguration(
                configuration.startYear(),
                configuration.years(),
                configuration.currency(),
                configuration.wacc(),
                configuration.taxEntities(),
                configuration.boundary(),
                profiles,
                configuration.adjustments(),
                configuration.contracts(),
                configuration.assets(),
                configuration.taxTreatments(),
                configuration.conversions(), configuration.surplusRoutes());
    }

    private Set<String> propertiesFor(NodeKind nodeKind) {
        BeanDescription description = objectMapper.getDeserializationConfig()
                .introspect(objectMapper.constructType(nodeKind.dtoClass));
        return description.findProperties().stream()
                .map(BeanPropertyDefinition::getName)
                .collect(Collectors.toSet());
    }

    private void validateRequiredColumns(NodeKind nodeKind, Map<String, String> values, int recordNumber) {
        List<String> required = new ArrayList<>(List.of(
                "name", "state", "lifespanInMonths", "upkeepCosts", "maintenanceIntervalInDays",
                "operatingCosts", "wastePercentage", "type", "investmentCost"));
        required.addAll(nodeKind.requiredFields);
        for (String field : required) {
            if (values.get(field) == null || values.get(field).isBlank()) {
                throw invalidRequiredField(recordNumber, nodeKind, field);
            }
        }
    }

    private void validateNestedJson(NodeKind nodeKind, ObjectNode json, int recordNumber) {
        if (json.has("type")) {
            JsonNode type = json.get("type");
            if (type.isObject()) {
                rejectUnknownFields(type, Set.of("vertical", "role", "nodeType"), "type", recordNumber);
                requireJsonEnum(type, "vertical", VerticalEnum.class, nodeKind, recordNumber);
                requireJsonEnum(type, "role", StructuralRoleEnum.class, nodeKind, recordNumber);
                NodeTypeEnum nodeType = requireJsonEnum(type, "nodeType", NodeTypeEnum.class, nodeKind, recordNumber);
                if (nodeType != nodeKind.expectedNodeType) {
                    throw new IllegalArgumentException(
                            "CSV record %d (%s) has type.nodeType '%s'; expected '%s'"
                                    .formatted(recordNumber, nodeKind, nodeType, nodeKind.expectedNodeType));
                }
                VerticalEnum vertical = VerticalEnum.valueOf(type.get("vertical").asText());
                if (vertical != nodeKind.expectedVertical) {
                    throw new IllegalArgumentException(
                            "CSV record %d (%s) has type.vertical '%s'; expected '%s'"
                                    .formatted(recordNumber, nodeKind, vertical, nodeKind.expectedVertical));
                }
            }
        }

        if (json.has("declineCurve")) {
            if (json.get("declineCurve").isObject()) {
                rejectUnknownFields(json.get("declineCurve"), Set.of("type", "val_a", "val_b"),
                        "declineCurve", recordNumber);
            }
            validateDistribution(json.get("declineCurve"), nodeKind, recordNumber);
        }
        if (json.has("investmentCost")) {
            JsonNode investmentCost = json.get("investmentCost");
            rejectUnknownFields(investmentCost, Set.of("components"), "investmentCost", recordNumber);
            JsonNode components = investmentCost.get("components");
            if (components != null && components.isArray()) {
                for (int i = 0; i < components.size(); i++) {
                    JsonNode component = components.get(i);
                    if (!component.isObject()) {
                        throw new IllegalArgumentException(
                                "CSV record %d investmentCost.components[%d] must be an object"
                                        .formatted(recordNumber, i));
                    }
                    rejectUnknownFields(component, Set.of("name", "amount", "costBasis"),
                            "investmentCost.components[%d]".formatted(i), recordNumber);
                    requireJsonField(component, "name", JsonNode::isTextual, nodeKind, recordNumber);
                    requireJsonField(component, "amount", JsonNode::isNumber, nodeKind, recordNumber);
                    requireJsonEnum(component, "costBasis", CostBasisEnum.class, nodeKind, recordNumber);
                    if (!Double.isFinite(component.get("amount").doubleValue())) {
                        throw invalidNumericField(recordNumber, "investmentCost.components[%d].amount".formatted(i));
                    }
                }
            }
        }
        if (json.has("graphData")) {
            validateGraphData(json.get("graphData"), recordNumber);
        }
    }

    private void validateGraphData(JsonNode graphData, int recordNumber) {
        if (!graphData.isObject()) {
            throw new IllegalArgumentException("CSV record %d graphData must be an object".formatted(recordNumber));
        }
        rejectUnknownFields(graphData, Set.of("graphPosition", "geographicalPosition"), "graphData", recordNumber);
        JsonNode graphPosition = graphData.get("graphPosition");
        if (graphPosition != null && !graphPosition.isNull()) {
            rejectUnknownFields(graphPosition, Set.of("x", "y"), "graphData.graphPosition", recordNumber);
            requireFinitePair(graphPosition, "x", "y", "graphData.graphPosition", recordNumber);
        }
        JsonNode geographicalPosition = graphData.get("geographicalPosition");
        if (geographicalPosition != null && !geographicalPosition.isNull()) {
            rejectUnknownFields(geographicalPosition, Set.of("longitude", "latitude"),
                    "graphData.geographicalPosition", recordNumber);
            requireFinitePair(geographicalPosition, "longitude", "latitude",
                    "graphData.geographicalPosition", recordNumber);
            double longitude = geographicalPosition.get("longitude").doubleValue();
            double latitude = geographicalPosition.get("latitude").doubleValue();
            if (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
                throw new IllegalArgumentException(
                        "CSV record %d geographicalPosition must use longitude [-180, 180] "
                                + "and latitude [-90, 90]".formatted(recordNumber));
            }
        }
    }

    private void requireFinitePair(
            JsonNode object,
            String firstField,
            String secondField,
            String fieldName,
            int recordNumber) {
        if (!object.isObject()
                || !object.has(firstField)
                || !object.has(secondField)
                || !object.get(firstField).isNumber()
                || !object.get(secondField).isNumber()
                || !Double.isFinite(object.get(firstField).doubleValue())
                || !Double.isFinite(object.get(secondField).doubleValue())) {
            throw new IllegalArgumentException(
                    "CSV record %d %s must contain finite numeric '%s' and '%s' values"
                            .formatted(recordNumber, fieldName, firstField, secondField));
        }
    }

    private void rejectUnknownFields(JsonNode object, Set<String> allowedFields, String fieldName, int recordNumber) {
        if (!object.isObject()) {
            throw new IllegalArgumentException("CSV record %d %s must be a JSON object"
                    .formatted(recordNumber, fieldName));
        }
        object.fieldNames().forEachRemaining(field -> {
            if (!allowedFields.contains(field)) {
                throw new IllegalArgumentException(
                        "CSV record %d has unknown field '%s.%s'"
                                .formatted(recordNumber, fieldName, field));
            }
        });
    }

    private void validateDistribution(JsonNode distribution, NodeKind nodeKind, int recordNumber) {
        if (!distribution.isObject()) {
            throw new IllegalArgumentException(
                    "CSV record %d declineCurve must be a JSON object".formatted(recordNumber));
        }
        JsonNode typeNode = distribution.get("type");
        if (typeNode == null || !typeNode.isTextual()) {
            throw new IllegalArgumentException(
                    "CSV record %d declineCurve.type is required".formatted(recordNumber));
        }
        String type = typeNode.asText().toUpperCase(Locale.ROOT);
        if (!Set.of("CONSTANT", "UNIFORM", "NORMAL").contains(type)) {
            throw new IllegalArgumentException(
                    "CSV record %d has unsupported declineCurve.type '%s'".formatted(recordNumber, type));
        }
        JsonNode valueA = distribution.get("val_a");
        if (valueA == null || !valueA.isNumber() || !Double.isFinite(valueA.doubleValue())) {
            throw new IllegalArgumentException(
                    "CSV record %d declineCurve.val_a must be a finite number".formatted(recordNumber));
        }
        if ("UNIFORM".equals(type) || "NORMAL".equals(type)) {
            JsonNode valueB = distribution.get("val_b");
            if (valueB == null || !valueB.isNumber() || !Double.isFinite(valueB.doubleValue())) {
                throw new IllegalArgumentException(
                        "CSV record %d declineCurve.val_b must be a finite number for %s"
                                .formatted(recordNumber, type));
            }
            if ("UNIFORM".equals(type) && valueA.doubleValue() >= valueB.doubleValue()) {
                throw new IllegalArgumentException(
                        "CSV record %d declineCurve uniform val_a must be less than val_b"
                                .formatted(recordNumber));
            }
            if ("NORMAL".equals(type) && valueB.doubleValue() <= 0) {
                throw new IllegalArgumentException(
                        "CSV record %d declineCurve normal val_b must be greater than zero"
                                .formatted(recordNumber));
            }
        }
        ((ObjectNode) distribution).put("type", type);
    }

    private <E extends Enum<E>> E requireJsonEnum(
            JsonNode object,
            String field,
            Class<E> enumType,
            NodeKind nodeKind,
            int recordNumber) {
        requireJsonField(object, field, JsonNode::isTextual, nodeKind, recordNumber);
        String value = object.get(field).asText();
        try {
            return Enum.valueOf(enumType, value);
        } catch (IllegalArgumentException exception) {
            String allowed = java.util.Arrays.stream(enumType.getEnumConstants())
                    .map(Enum::name)
                    .collect(Collectors.joining(", "));
            throw new IllegalArgumentException(
                    "CSV record %d (%s) has invalid %s '%s'. Allowed values: %s"
                            .formatted(recordNumber, nodeKind, field, value, allowed));
        }
    }

    private void requireJsonField(
            JsonNode object,
            String field,
            java.util.function.Predicate<JsonNode> valueCheck,
            NodeKind nodeKind,
            int recordNumber) {
        JsonNode value = object.get(field);
        if (value == null || !valueCheck.test(value)) {
            throw invalidRequiredField(recordNumber, nodeKind, field);
        }
    }

    private void validateFiniteScalarNumbers(
            BaseNodeDTO node,
            List<String> headers,
            Map<String, String> values,
            NodeKind nodeKind,
            int recordNumber) {
        BeanDescription description = objectMapper.getDeserializationConfig()
                .introspect(objectMapper.constructType(nodeKind.dtoClass));
        Map<String, Class<?>> numericProperties = description.findProperties().stream()
                .filter(property -> isNumericType(property.getPrimaryType().getRawClass()))
                .collect(Collectors.toMap(BeanPropertyDefinition::getName,
                        property -> property.getPrimaryType().getRawClass()));
        for (String header : headers) {
            Class<?> numericType = numericProperties.get(header);
            String value = values.get(header);
            if (numericType == null || value == null || value.isBlank()) {
                continue;
            }
            try {
                double parsed = Double.parseDouble(value);
                if (!Double.isFinite(parsed)) {
                    throw invalidNumericField(recordNumber, header);
                }
                if ((numericType == float.class || numericType == Float.class)
                        && Math.abs(parsed) > Float.MAX_VALUE) {
                    throw invalidNumericField(recordNumber, header);
                }
                if ((numericType == int.class || numericType == Integer.class
                        || numericType == long.class || numericType == Long.class
                        || numericType == short.class || numericType == Short.class)
                        && (parsed != Math.rint(parsed)
                                || !isInIntegerRange(parsed, numericType))) {
                    throw invalidNumericField(recordNumber, header);
                }
            } catch (NumberFormatException exception) {
                throw new IllegalArgumentException(
                        "CSV record %d column '%s' must contain a valid number".formatted(recordNumber, header),
                        exception);
            }
        }
    }

    private boolean isNumericType(Class<?> type) {
        return type == int.class || type == Integer.class
                || type == float.class || type == Float.class
                || type == double.class || type == Double.class
                || type == long.class || type == Long.class
                || type == short.class || type == Short.class;
    }

    private boolean isInIntegerRange(double value, Class<?> numericType) {
        if (numericType == long.class || numericType == Long.class) {
            return value >= Long.MIN_VALUE && value <= Long.MAX_VALUE;
        }
        if (numericType == short.class || numericType == Short.class) {
            return value >= Short.MIN_VALUE && value <= Short.MAX_VALUE;
        }
        return value >= Integer.MIN_VALUE && value <= Integer.MAX_VALUE;
    }

    private IllegalArgumentException invalidNumericField(int recordNumber, String field) {
        return new IllegalArgumentException(
                "CSV record %d column '%s' must contain a finite number".formatted(recordNumber, field));
    }

    private void validateNode(BaseNodeDTO node, NodeKind nodeKind, int recordNumber) {
        if (node.getName() == null || node.getName().isBlank()) {
            throw invalidRequiredField(recordNumber, nodeKind, "name");
        }
        requireField(node.getState(), "state", recordNumber, nodeKind);
        requireField(node.getLifespanInMonths(), "lifespanInMonths", recordNumber, nodeKind);
        requireField(node.getUpkeepCosts(), "upkeepCosts", recordNumber, nodeKind);
        requireField(node.getMaintenanceIntervalInDays(), "maintenanceIntervalInDays", recordNumber, nodeKind);
        requireField(node.getOperatingCosts(), "operatingCosts", recordNumber, nodeKind);
        requireField(node.getWastePercentage(), "wastePercentage", recordNumber, nodeKind);
        requireField(node.getType(), "type", recordNumber, nodeKind);
        if (node.getType().getVertical() == null
                || node.getType().getRole() == null
                || node.getType().getNodeType() == null) {
            throw invalidRequiredField(recordNumber, nodeKind, "type.vertical, type.role and type.nodeType");
        }
        if (node.getInvestmentCost() == null || node.getInvestmentCost().getComponents() == null) {
            throw invalidRequiredField(recordNumber, nodeKind, "investmentCost.components");
        }
        for (InvestmentCostComponentDTO component : node.getInvestmentCost().getComponents()) {
            if (component == null || component.getName() == null || component.getName().isBlank()
                    || component.getAmount() == null || component.getCostBasis() == null) {
                throw invalidRequiredField(
                        recordNumber, nodeKind, "investmentCost.components.name, amount and costBasis");
            }
        }
        validateTypeConsistency(node, nodeKind, recordNumber);
        switch (node) {
            case WellDTO well -> {
                requireField(well.getMaxCollectionCapacity(), "maxCollectionCapacity", recordNumber, nodeKind);
                requireField(well.getDeclineCurve(), "declineCurve", recordNumber, nodeKind);
                requireField(well.getGasRichness(), "gasRichness", recordNumber, nodeKind);
                requireField(well.getDTMCost(), "dtmCost", recordNumber, nodeKind);
                requireField(well.getSurface(), "surface", recordNumber, nodeKind);
            }
            case PipelineDTO pipeline -> {
                requireField(pipeline.getMaxFlowCapacity(), "maxFlowCapacity", recordNumber, nodeKind);
                requireField(pipeline.getLength(), "length", recordNumber, nodeKind);
                requireField(pipeline.getLossPerKm(), "lossPerKm", recordNumber, nodeKind);
            }
            case PipelineConnectionDTO connection -> {
                requireField(connection.getTransferCapacity(), "transferCapacity", recordNumber, nodeKind);
                requireField(connection.getOutputPriority(), "outputPriority", recordNumber, nodeKind);
            }
            case CompressingPlantDTO plant -> {
                requireField(plant.getMaxCompressionCapacity(), "maxCompressionCapacity", recordNumber, nodeKind);
                requireField(plant.getProcessWaste(), "processWaste", recordNumber, nodeKind);
                requireField(plant.getGasConsumption(), "gasConsumption", recordNumber, nodeKind);
            }
            case GroundBasedLiquefactionPlantDTO plant -> {
                requireField(plant.getMaxProcessingCapacity(), "maxProcessingCapacity", recordNumber, nodeKind);
                requireField(plant.getMTPARatio(), "mtpaRatio", recordNumber, nodeKind);
                requireField(plant.getIntermediateStorage(), "intermediateStorage", recordNumber, nodeKind);
                requireField(plant.getGasConsumption(), "gasConsumption", recordNumber, nodeKind);
            }
            case FLNGUnitDTO unit -> {
                requireField(unit.getMaxProcessingCapacity(), "maxProcessingCapacity", recordNumber, nodeKind);
                requireField(unit.getMTPARatio(), "mtpaRatio", recordNumber, nodeKind);
                requireField(unit.getIntermediateStorage(), "intermediateStorage", recordNumber, nodeKind);
                requireField(unit.getVesselDepth(), "vesselDepth", recordNumber, nodeKind);
                requireField(unit.getHiringCost(), "hiringCost", recordNumber, nodeKind);
                requireField(unit.getShipCapacity(), "shipCapacity", recordNumber, nodeKind);
                requireField(unit.getGasConsumption(), "gasConsumption", recordNumber, nodeKind);
            }
            case LNGCarrierDTO carrier -> {
                requireField(carrier.getShipCapacity(), "shipCapacity", recordNumber, nodeKind);
                requireField(carrier.getFullLoadTime(), "fullLoadTime", recordNumber, nodeKind);
                requireField(carrier.getHiringCost(), "hiringCost", recordNumber, nodeKind);
            }
            case SeaportTerminalDTO terminal -> {
                requireField(terminal.getIntermediateStorage(), "intermediateStorage", recordNumber, nodeKind);
                requireField(terminal.getPortDepth(), "portDepth", recordNumber, nodeKind);
            }
            case InternalConsumptionDTO consumption -> {
                requireField(consumption.getConsumptionSummer(), "consumptionSummer", recordNumber, nodeKind);
                requireField(consumption.getConsumptionAutumn(), "consumptionAutumn", recordNumber, nodeKind);
                requireField(consumption.getConsumptionWinter(), "consumptionWinter", recordNumber, nodeKind);
                requireField(consumption.getConsumptionSpring(), "consumptionSpring", recordNumber, nodeKind);
            }
            case IndustrialConsumptionDTO consumption ->
                    requireField(consumption.getConsumption(), "consumption", recordNumber, nodeKind);
            default -> {
            }
        }
    }

    private void requireField(Object value, String field, int recordNumber, NodeKind nodeKind) {
        if (value == null) {
            throw invalidRequiredField(recordNumber, nodeKind, field);
        }
    }

    private IllegalArgumentException invalidRequiredField(int recordNumber, NodeKind nodeKind, String field) {
        return new IllegalArgumentException(
                "CSV record %d (%s) is missing required field '%s'".formatted(recordNumber, nodeKind, field));
    }

    private void validateTypeConsistency(BaseNodeDTO node, NodeKind nodeKind, int recordNumber) {
        if (node.getType().getNodeType() != nodeKind.expectedNodeType
                || node.getType().getVertical() != nodeKind.expectedVertical) {
            throw new IllegalArgumentException(
                    "CSV record %d (%s) has inconsistent node type metadata".formatted(recordNumber, nodeKind));
        }
        if (node instanceof WellDTO well) {
            String distributionType = well.getDeclineCurve().getType();
            if (distributionType == null) {
                throw invalidRequiredField(recordNumber, nodeKind, "declineCurve.type");
            }
        }
    }

    private enum RecordType {
        NODE,
        CONNECTION,
        SCENARIO
    }

    private record PendingNode(
            NodeKind nodeKind,
            BaseNodeDTO dto,
            NodeEconomicProfile economicProfile,
            String externalId,
            int recordNumber) {
    }

    private record PendingConnection(
            String fromNodeId,
            String toNodeId,
            UUID identity,
            int recordNumber) {
    }

    private record PendingScenario(JsonNode configuration, int recordNumber) {
    }

    /**
     * The node kinds the importer accepts. The vertical a kind requires in {@code type.vertical} is not listed here: it
     * is the one of its {@link NodeTypeEnum}, the same rule {@code VersionService.alignDeclaredVertical} enforces when
     * the node is saved, so the pre-check and the save cannot disagree.
     */
    private enum NodeKind {
        WELL(WellDTO.class, NodeTypeEnum.WELL,
                List.of("maxCollectionCapacity", "declineCurve", "gasRichness", "dtmTime", "dtmCost", "surface")),
        GATHERING_NETWORK(GatheringNetworkDTO.class, NodeTypeEnum.GATHERING_NETWORK,
                List.of("maxTransportCapacity", "length", "lossPerMeter", "connectedWells")),
        TREATMENT_PLANT(TreatmentPlantDTO.class, NodeTypeEnum.TREATMENT_PLANT,
                List.of("maxTreatmentCapacity", "contaminantWaste", "intermediateStorage", "treatmentCost")),
        PIPELINE(PipelineDTO.class, NodeTypeEnum.PIPELINE,
                List.of("maxFlowCapacity", "length", "lossPerKm")),
        PIPELINE_CONNECTION(PipelineConnectionDTO.class, NodeTypeEnum.PIPELINE_CONECTION,
                List.of("transferCapacity", "outputPriority")),
        COMPRESSING_PLANT(CompressingPlantDTO.class, NodeTypeEnum.COMPRESSING_PLANT,
                List.of("maxCompressionCapacity", "processWaste", "gasConsumption")),
        GROUND_BASED_LIQUEFACTION_PLANT(GroundBasedLiquefactionPlantDTO.class,
                NodeTypeEnum.GROUND_LIQUEFACTION_PLANT,
                List.of("maxProcessingCapacity", "mtpaRatio", "intermediateStorage", "gasConsumption")),
        FLNG_UNIT(FLNGUnitDTO.class, NodeTypeEnum.FLNG_UNIT,
                List.of("maxProcessingCapacity", "mtpaRatio", "intermediateStorage", "vesselDepth",
                        "hiringCost", "shipCapacity", "gasConsumption")),
        LNG_CARRIER(LNGCarrierDTO.class, NodeTypeEnum.LNG_CAMER,
                List.of("exportFrequency", "shipCapacity", "fullLoadTime", "hiringCost", "timeToDestination")),
        SEAPORT_TERMINAL(SeaportTerminalDTO.class, NodeTypeEnum.SEAPORT_TERMINAL,
                List.of("intermediateStorage", "portDepth", "shipCapacity")),
        INTERNAL_CONSUMPTION(InternalConsumptionDTO.class, NodeTypeEnum.INTERNAL_CONSUMPTION,
                List.of("consumptionSummer", "consumptionAutumn", "consumptionWinter", "consumptionSpring")),
        INDUSTRIAL_CONSUMPTION(IndustrialConsumptionDTO.class, NodeTypeEnum.INDUSTRIAL_CONSUMPTION,
                List.of("consumption"));

        private final Class<? extends BaseNodeDTO> dtoClass;
        private final NodeTypeEnum expectedNodeType;
        private final VerticalEnum expectedVertical;
        private final List<String> requiredFields;

        NodeKind(
                Class<? extends BaseNodeDTO> dtoClass,
                NodeTypeEnum expectedNodeType,
                List<String> requiredFields) {
            this.dtoClass = dtoClass;
            this.expectedNodeType = expectedNodeType;
            this.expectedVertical = expectedNodeType.vertical();
            this.requiredFields = requiredFields;
        }
    }

    @JsonTypeInfo(use = JsonTypeInfo.Id.NONE)
    @com.fasterxml.jackson.databind.annotation.JsonDeserialize(
            using = com.fasterxml.jackson.databind.JsonDeserializer.None.class)
    private abstract static class ConcreteNodeDtoMixin {
    }
}
