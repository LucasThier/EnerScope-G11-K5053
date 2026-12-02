package org.enerscope.version.service;

import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.service.EconomicService;
import org.enerscope.node.dto.BaseNodeDTO;
import org.enerscope.node.dto.ConnectionDTO;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.NodeConnection;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class VersionNodeCsvImportWriter {

    static final int BATCH_SIZE = 10;

    private final VersionService versionService;
    private final EconomicService economicService;

    public VersionNodeCsvImportWriter(VersionService versionService, EconomicService economicService) {
        this.versionService = versionService;
        this.economicService = economicService;
    }

    @Transactional
    public List<BaseNode> saveNodeBatch(UUID versionId, List<NodeImport> nodes) {
        List<BaseNode> saved = new ArrayList<>(nodes.size());
        for (NodeImport node : nodes) {
            try {
                saved.add(versionService.addNodeToVersion(versionId, node.dto()));
            } catch (RuntimeException exception) {
                String cause = exception instanceof IllegalArgumentException
                        ? exception.getMessage()
                        : "persistence error";
                throw new BatchWriteException(
                        "CSV record %d (%s) could not be saved: %s"
                                .formatted(node.recordNumber(), node.nodeKind(), cause),
                        exception);
            }
        }
        return saved;
    }

    @Transactional
    public List<NodeConnection> saveConnectionBatch(UUID versionId, List<ConnectionImport> connections) {
        List<NodeConnection> saved = new ArrayList<>(connections.size());
        for (ConnectionImport connection : connections) {
            try {
                saved.add(versionService.addConnectionToVersion(versionId, connection.dto()));
            } catch (InvalidConnectionException exception) {
                throw exception.atRecord(connection.recordNumber());
            } catch (RuntimeException exception) {
                String cause = exception instanceof IllegalArgumentException
                        ? exception.getMessage()
                        : "persistence error";
                throw new BatchWriteException(
                        "CSV record %d (CONNECTION) could not be saved: %s"
                                .formatted(connection.recordNumber(), cause),
                        exception);
            }
        }
        return saved;
    }

    @Transactional
    public void saveEconomicConfiguration(UUID versionId, EconomicConfiguration configuration) {
        economicService.saveImportedConfiguration(versionId, configuration);
    }

    public record NodeImport(BaseNodeDTO dto, String nodeKind, int recordNumber) {}

    public record ConnectionImport(ConnectionDTO dto, int recordNumber) {}

    public static class BatchWriteException extends RuntimeException {
        public BatchWriteException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
