package org.enerscope.economic.service;
import org.enerscope.scenario.service.CurrentScenarioNodes;
import com.fasterxml.jackson.annotation.*;
import com.fasterxml.jackson.databind.*;
import java.util.*;
import org.enerscope.economic.dto.FrozenEconomicInput;
import org.enerscope.economic.dto.FrozenEconomicInput.PhysicalNode;
import org.enerscope.economic.model.configuration.EconomicConfiguration;
import org.enerscope.economic.model.results.SimulationMetadata;
import org.enerscope.node.model.*;
import org.enerscope.node.model.extraction.*;
import org.enerscope.node.model.export.*;
import org.enerscope.node.model.liquefaction.*;
import org.enerscope.node.model.transportation.*;
import org.enerscope.probabilistic.*;
import org.enerscope.simulator.InvalidSimulationGraphException;
import org.enerscope.simulator.Simulator;
import org.enerscope.version.model.Version;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Explicit type allow-list and field serialization preserve actual inputs, not computed entity getters. */
@Service
public class EconomicInputCodec {
    private final ObjectMapper mapper;

    private static final List<Class<? extends BaseNode>> TYPES = List.of(Well.class,
            GatheringNetwork.class,
            TreatmentPlant.class,
            Pipeline.class,
            PipelineConnection.class,
            CompressingPlant.class,
            GroundBasedLiquefactionPlant.class,
            FLNGUnit.class,
            SeaportTerminal.class,
            LNGCarrier.class,
            InternalConsumption.class,
            IndustrialConsumption.class);

    @JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "distributionType")
    @JsonSubTypes({@JsonSubTypes.Type(value = ConstantValue.class, name = "CONSTANT"),
        @JsonSubTypes.Type(value = NormalDistributionCase.class, name = "NORMAL"),
        @JsonSubTypes.Type(value = UniformDistributionCase.class, name = "UNIFORM")})
    private abstract static class DistributionType {}

    public EconomicInputCodec(ObjectMapper original) {
        mapper = original.copy().setVisibility(PropertyAccessor.ALL, JsonAutoDetect.Visibility.NONE)
                .setVisibility(PropertyAccessor.FIELD, JsonAutoDetect.Visibility.ANY);
        mapper.addMixIn(ProbabilisticDistribution.class, DistributionType.class);
    }

    public JsonNode physicalNodes(Version version) { return mapper.valueToTree(version.getNodeSnapshot()); }

    /** Validate proposed values before publishing any managed entity changes. */
    public void validatePrepared(Version version, EconomicConfiguration configuration, Map<UUID, BaseNode> prepared) {
        var nodes = CurrentScenarioNodes.nodes(version).stream().map(original -> {
            var tree = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.valueToTree(prepared.get(original.getId()));
            tree.put("id", original.getId().toString());
            return (BaseNode) mapper.convertValue(tree, org.hibernate.Hibernate.getClass(original));
        }).toList();
        freeze(new Version(version.getName(), null, nodes, CurrentScenarioNodes.connections(version), new ArrayList<>(), new ArrayList<>()), configuration, 1, 0);
    }

    /**
     * What a simulation of {@code version} with {@code configuration} would freeze, validated. Inside a read-only transaction
     * (a listing checking every scenario of a project) the answer is remembered for the rest of that transaction: the
     * nodes and connections of a version are turned into JSON once however many scenarios it has, and a scenario checked
     * twice (readiness, then status) or two scenarios with the same configuration freeze once. A write transaction never
     * shares anything, since what it freezes may be about to change.
     */
    public FrozenEconomicInput freeze(Version version, EconomicConfiguration configuration, int rounds, long seed) {
        Memo memo = memo(version);
        if (memo == null) return freezeNow(version, configuration, rounds, seed, null);
        var key = new FreezeKey(version.getId(), configuration, rounds, seed);
        Object known = memo.frozen.get(key);
        if (known == null) {
            try {
                known = freezeNow(version, configuration, rounds, seed, memo.graph(version));
            } catch (RuntimeException failure) {
                known = failure;
            }
            memo.frozen.put(key, known);
        }
        if (known instanceof RuntimeException failure) throw failure;
        return (FrozenEconomicInput) known;
    }

    private FrozenEconomicInput freezeNow(Version version, EconomicConfiguration configuration, int rounds, long seed, Graph graph) {
        if (graph == null) graph = graphOf(version);
        var input = new FrozenEconomicInput(configuration, version.getName(), graph.nodes(), graph.connections(),
                new SimulationMetadata(rounds, Long.toString(seed), Simulator.ALGORITHM, Simulator.CALCULATION_VERSION));
        // Validate reconstruction and graph before accepting any background work.
        Version rebuilt = thaw(input);
        InvalidSimulationGraphException.translating(
                () -> new Simulator(rebuilt, configuration.startYear() + 1, Simulator.seedForRound(seed, 0), configuration.surplusRoutes()))
                .requireTerminalForOperatingCarriers(configuration.years());
        return input;
    }

    /** The version's current nodes and connections as JSON: everything a freeze takes from the version itself. */
    private Graph graphOf(Version version) {
        List<PhysicalNode> nodes = CurrentScenarioNodes.nodes(version).stream().map(node -> {
            Class<? extends BaseNode> type = TYPES.stream().filter(t -> t.isInstance(node)).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Unsupported physical node"));
            return new PhysicalNode(type.getSimpleName(), mapper.valueToTree(node));
        }).toList();
        return new Graph(nodes, mapper.valueToTree(CurrentScenarioNodes.connections(version)));
    }

    private record Graph(List<PhysicalNode> nodes, JsonNode connections) {}

    private record FreezeKey(UUID versionId, EconomicConfiguration configuration, int rounds, long seed) {}

    /** The per-transaction memory of {@link #freeze}: results (or the failure) by key, graphs by version. */
    private final class Memo {
        final Map<FreezeKey, Object> frozen = new HashMap<>();
        private final Map<UUID, Object> graphs = new HashMap<>();

        Graph graph(Version version) {
            Object known = graphs.get(version.getId());
            if (known == null) {
                try {
                    known = graphOf(version);
                } catch (RuntimeException failure) {
                    known = failure;
                }
                graphs.put(version.getId(), known);
            }
            if (known instanceof RuntimeException failure) throw failure;
            return (Graph) known;
        }
    }

    /** The memory of the current read-only transaction, or null when there is none to share (no transaction, a write one, an unsaved version). */
    private Memo memo(Version version) {
        if (version.getId() == null || !TransactionSynchronizationManager.isSynchronizationActive()
                || !TransactionSynchronizationManager.isCurrentTransactionReadOnly()) return null;
        Memo memo = (Memo) TransactionSynchronizationManager.getResource(this);
        if (memo == null) {
            memo = new Memo();
            TransactionSynchronizationManager.bindResource(this, memo);
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCompletion(int status) { TransactionSynchronizationManager.unbindResourceIfPossible(EconomicInputCodec.this); }
            });
        }
        return memo;
    }

    public Version thaw(FrozenEconomicInput input) {
        if (!Simulator.ALGORITHM.equals(input.simulation().algorithm())
                || input.simulation().calculationVersion() != Simulator.CALCULATION_VERSION)
            throw new IllegalArgumentException("El cálculo de la simulación cambió desde que se encoló este trabajo. Volvé a simular el escenario.");
        List<BaseNode> nodes = input.nodes().stream().map(n -> {
            var type = TYPES.stream().filter(t -> t.getSimpleName().equals(n.type())).findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Unsupported physical type"));
            return (BaseNode) mapper.convertValue(n.data(), type);
        }).toList();
        var connections = Arrays.asList(mapper.convertValue(input.connections(), NodeConnection[].class));
        return new Version(input.name(), null, nodes, connections, new ArrayList<>(), new ArrayList<>());
    }

    public JsonNode displayNodes(FrozenEconomicInput input) {
        return mapper.valueToTree(input.nodes().stream().map(PhysicalNode::data).toList());
    }
}
