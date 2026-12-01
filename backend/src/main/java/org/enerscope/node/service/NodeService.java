package org.enerscope.node.service;

import org.enerscope.money.MoneyAmount;
import org.enerscope.node.dto.*;
import org.enerscope.node.model.BaseNode;
import org.enerscope.node.model.GeographicalPosition;
import org.enerscope.node.model.GraphPosition;
import org.enerscope.node.model.InvestmentCost;
import org.enerscope.node.model.InvestmentCostComponent;
import org.enerscope.node.model.NodeGraphData;
import org.enerscope.node.model.NodeTypeData;
import org.enerscope.node.model.enums.StructuralRoleEnum;
import org.enerscope.node.model.NodeConnection;
import org.enerscope.node.model.enums.VerticalEnum;
import org.enerscope.node.model.export.IndustrialConsumption;
import org.enerscope.node.model.export.InternalConsumption;
import org.enerscope.node.model.transportation.PipelineConnection;
import org.enerscope.node.model.extraction.GatheringNetwork;
import org.enerscope.node.model.extraction.TreatmentPlant;
import org.enerscope.node.model.extraction.Well;
import org.enerscope.node.model.liquefaction.FLNGUnit;
import org.enerscope.node.model.liquefaction.GroundBasedLiquefactionPlant;
import org.enerscope.node.model.export.LNGCarrier;
import org.enerscope.node.model.export.SeaportTerminal;
import org.enerscope.node.model.transportation.CompressingPlant;
import org.enerscope.node.model.transportation.Pipeline;
import org.enerscope.node.repository.*;
import org.enerscope.probabilistic.ConstantValue;
import org.enerscope.probabilistic.NormalDistributionCase;
import org.enerscope.probabilistic.ProbabilisticDistribution;
import org.enerscope.probabilistic.UniformDistributionCase;
import org.springframework.stereotype.Service;

import java.util.UUID;
import java.util.stream.Collectors;
import java.util.List;

//Implementation of the NodeService that handles creation of different node types.This implementation uses specific DTOs for each node type,providing clear contracts for what fields are required for each node type./

@Service
public class NodeService {

   // Repositories for each node type
   private final WellRepository wellRepository;
   private final GatheringNetworkRepository gatheringNetworkRepository;
   private final TreatmentPlantRepository treatmentPlantRepository;
   private final PipelineRepository pipelineRepository;
   private final FLNGUnitRepository flngUnitRepository;
   private final GroundBasedLiquefactionPlantRepository gblpRepository;
   private final LNGCarrierRepository lngCarrierRepository;
   private final SeaportTerminalRepository seaportTerminalRepository;
   private final CompressingPlantRepository compressingPlantRepository;
   private final PipelineConnectionRepository pipelineConnectionRepository;
   private final NodeConnectionRepository nodeConnectionRepository;
   private final InternalConsumptionRepository internalConsumptionRepository;
   private final IndustrialConsumptionRepository industrialConsumptionRepository;

   public NodeService(
         WellRepository wellRepository,
         GatheringNetworkRepository gatheringNetworkRepository,
         TreatmentPlantRepository treatmentPlantRepository,
         PipelineRepository pipelineRepository,
         FLNGUnitRepository flngUnitRepository,
         GroundBasedLiquefactionPlantRepository gblpRepository,
         LNGCarrierRepository lngCarrierRepository,
         SeaportTerminalRepository seaportTerminalRepository,
         CompressingPlantRepository compressingPlantRepository,
         PipelineConnectionRepository pipelineConnectionRepository,
         NodeConnectionRepository nodeConnectionRepository,
         InternalConsumptionRepository internalConsumptionRepository,
         IndustrialConsumptionRepository industrialConsumptionRepository) {
      this.wellRepository = wellRepository;
      this.gatheringNetworkRepository = gatheringNetworkRepository;
      this.treatmentPlantRepository = treatmentPlantRepository;
      this.pipelineRepository = pipelineRepository;
      this.flngUnitRepository = flngUnitRepository;
      this.gblpRepository = gblpRepository;
      this.lngCarrierRepository = lngCarrierRepository;
      this.seaportTerminalRepository = seaportTerminalRepository;
      this.compressingPlantRepository = compressingPlantRepository;
      this.pipelineConnectionRepository = pipelineConnectionRepository;
      this.nodeConnectionRepository = nodeConnectionRepository;
      this.internalConsumptionRepository = internalConsumptionRepository;
      this.industrialConsumptionRepository = industrialConsumptionRepository;
   }

   private NodeTypeData DTOtoEntity(NodeTypeDataDTO data) {
      VerticalEnum vertical = data.getNodeType() == null
            ? data.getVertical()
            : data.getNodeType().checkedVertical(data.getVertical());
      StructuralRoleEnum role = data.getNodeType() == null
            ? data.getRole()
            : data.getNodeType().checkedRole(data.getRole());
      NodeTypeData typeData = new NodeTypeData(vertical, role, data.getNodeType());
      return typeData;
   }

   private NodeGraphData DTOtoEntity(NodeGraphDataDTO data) {
      if (data == null) {
         return new NodeGraphData(null, null);
      }
      GraphPosition graphPosition = (data.getGraphPosition() == null)
            ? null
            : new GraphPosition(data.getGraphPosition().getX(), data.getGraphPosition().getY());
      GeographicalPosition geographicalPosition = (data.getGeographicalPosition() == null)
            ? null
            : new GeographicalPosition(data.getGeographicalPosition().getLongitude(),
                  data.getGeographicalPosition().getLatitude());
      return new NodeGraphData(graphPosition, geographicalPosition);
   }

   private InvestmentCostComponent DTOtoEntity(InvestmentCostComponentDTO data) {
      InvestmentCostComponent component = new InvestmentCostComponent(data.getName(), MoneyAmount.of(data.getAmount()),
            data.getCostBasis());
      return component;
   }

   private ProbabilisticDistribution DTOtoEntity(ProbabilisticDistributionDTO data){
      return switch (data.getType()) {
         case "CONSTANT" -> new ConstantValue(data.getVal_a());
         case "UNIFORM" -> new UniformDistributionCase(data.getVal_a(), data.getVal_b());
         case "NORMAL" -> new NormalDistributionCase(data.getVal_a(), data.getVal_b());
         default -> throw new IllegalArgumentException("Tipo de distribución no soportado: " + data.getType());
      };
   }

   public InvestmentCost DTOtoEntity(InvestmentCostDTO data) {

      List<InvestmentCostComponent> componentEntities = data.getComponents().stream()
            .map(this::DTOtoEntity)
            .collect(Collectors.toList());

      InvestmentCost invCost = new InvestmentCost(componentEntities);
      return invCost;

   }

   /**
    * Edits never erase an optional base value: a DTO without {@code startupDate} (or without
    * {@code maintenanceDuration}) keeps the stored one. A clone-on-write copy already carries it.
    * Consequence: the start-up date cannot be cleared by sending {@code null}.
    */
   private static void keepOptionalBaseValues(BaseNode node, BaseNodeDTO dto) {
      if (dto.getStartupDate() != null) {
         node.setStartupDate(dto.getStartupDate());
      }
      applyMaintenanceDuration(node, dto);
   }

   /** Applies {@code maintenanceDuration} (hours) when the DTO carries it; the node constructors do not take it. */
   private static void applyMaintenanceDuration(BaseNode node, BaseNodeDTO dto) {
      Integer duration = dto.getMaintenanceDuration();
      if (duration == null) {
         return;
      }
      if (duration < 0) {
         throw new IllegalArgumentException("La duración del mantenimiento no puede ser negativa");
      }
      node.setMaintenanceDuration(duration);
   }

   public Well saveWell(WellDTO data) {
      Well well = new Well(data.getName(), data.getState(), data.getStartupDate(), data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()),
            data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()),
            (data.getIdentity() != null) ? data.getIdentity() : UUID.randomUUID(),
            this.DTOtoEntity(data.getType()), data.getMaxCollectionCapacity(), this.DTOtoEntity(data.getDeclineCurve()),
            data.getGasRichness(), data.getDTMTime(), MoneyAmount.of(data.getDTMCost()), data.getSurface());

      applyMaintenanceDuration(well, data);
      if (data.getMaintenanceDeclinePercent() != null) well.setMaintenanceDeclinePercent(data.getMaintenanceDeclinePercent());

      Well saved = wellRepository.save(well);

      return saved;
   }

   public GatheringNetwork saveGatheringNetwork(GatheringNetworkDTO data) {
      GatheringNetwork gatheringNetwork = new GatheringNetwork(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getMaxTransportCapacity(), data.getLength(),
            data.getLossPerMeter(),
            data.getConnectedWells());

      applyMaintenanceDuration(gatheringNetwork, data);

      GatheringNetwork saved = gatheringNetworkRepository.save(gatheringNetwork);

      return saved;
   }

   public TreatmentPlant saveTreatmentPlant(TreatmentPlantDTO data) {
      TreatmentPlant treatmentPlant = new TreatmentPlant(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getMaxTreatmentCapacity(), data.getContaminantWaste(),
            data.getIntermediateStorage(), MoneyAmount.of(data.getTreatmentCost()));

      applyMaintenanceDuration(treatmentPlant, data);
      if (data.getTreatedGasStorage() != null) treatmentPlant.setTreatedGasStorage(data.getTreatedGasStorage());

      TreatmentPlant saved = treatmentPlantRepository.save(treatmentPlant);

      return saved;
   }

   public Pipeline savePipeline(PipelineDTO data) {
      Pipeline pipeline = new Pipeline(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getMaxFlowCapacity(), data.getLength(), data.getLossPerKm());

      applyMaintenanceDuration(pipeline, data);

      Pipeline saved = pipelineRepository.save(pipeline);

      return saved;
   }

   public PipelineConnection savePipelineConnection(PipelineConnectionDTO data) {
      PipelineConnection pipelineConnection = new PipelineConnection(data.getName(), data.getState(),
            data.getStartupDate(), data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getTransferCapacity(), data.getOutputPriority());

      applyMaintenanceDuration(pipelineConnection, data);

      PipelineConnection saved = pipelineConnectionRepository.save(pipelineConnection);

      return saved;
   }

   public CompressingPlant saveCompressingPlant(CompressingPlantDTO data) {
      CompressingPlant compressingPlant = new CompressingPlant(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getMaxCompressionCapacity(), data.getProcessWaste(),
            data.getGasConsumption());

      applyMaintenanceDuration(compressingPlant, data);

      CompressingPlant saved = compressingPlantRepository.save(compressingPlant);

      return saved;
   }

   public GroundBasedLiquefactionPlant saveGroundBasedLiquefactionPlant(GroundBasedLiquefactionPlantDTO data) {
      GroundBasedLiquefactionPlant groundBasedLiquefactionPlant = new GroundBasedLiquefactionPlant(data.getName(),
            data.getState(), data.getStartupDate(), data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getMaxProcessingCapacity(), data.getMTPARatio(),
            data.getIntermediateStorage(), data.getGasConsumption());

      applyMaintenanceDuration(groundBasedLiquefactionPlant, data);

      GroundBasedLiquefactionPlant saved = gblpRepository.save(groundBasedLiquefactionPlant);

      return saved;
   }

   public FLNGUnit saveFLNGUnit(FLNGUnitDTO data) {
      FLNGUnit flngUnit = new FLNGUnit(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getMaxProcessingCapacity(), data.getMTPARatio(),
            data.getIntermediateStorage(),
            data.getVesselDepth(), MoneyAmount.of(data.getHiringCost()),data.getShipCapacity(), data.getGasConsumption());

      applyMaintenanceDuration(flngUnit, data);

      FLNGUnit saved = flngUnitRepository.save(flngUnit);

      return saved;
   }

   public LNGCarrier saveLNGCarrier(LNGCarrierDTO data) {
      LNGCarrier lngCarrier = new LNGCarrier(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getExportFrequency(), data.getShipCapacity(),
            data.getFullLoadTime(),
            MoneyAmount.of(data.getHiringCost()), data.getTimeToDestination());

      applyMaintenanceDuration(lngCarrier, data);

      LNGCarrier saved = lngCarrierRepository.save(lngCarrier);

      return saved;
   }

   public SeaportTerminal saveSeaportTerminal(SeaportTerminalDTO data) {
      SeaportTerminal seaportTerminal = new SeaportTerminal(data.getName(), data.getState(), data.getStartupDate(),
            data.getLifespanInMonths(),
            MoneyAmount.of(data.getUpkeepCosts()),
            data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
            this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
            this.DTOtoEntity(data.getType()), data.getIntermediateStorage(), data.getPortDepth(),
            data.getShipCapacity());

      applyMaintenanceDuration(seaportTerminal, data);

      SeaportTerminal saved = seaportTerminalRepository.save(seaportTerminal);

      return saved;
   }

   public NodeConnection saveConnection(ConnectionDTO data) {

      NodeConnection connection = new NodeConnection(
            (data.getIdentity() != null) ? data.getIdentity() : UUID.randomUUID(),
            data.getFromNodeId(), data.getToNodeId());

      NodeConnection saved = nodeConnectionRepository.save(connection);

      return saved;
   }

   public InternalConsumption saveInternalConsumption(InternalConsumptionDTO data) {
      InternalConsumption internalConsumption = new InternalConsumption(data.getName(), data.getState(), data.getStartupDate(),
              data.getLifespanInMonths(),
              MoneyAmount.of(data.getUpkeepCosts()),
              data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
              this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
              this.DTOtoEntity(data.getType()), data.getConsumptionSummer(), data.getConsumptionAutumn(),
              data.getConsumptionWinter(), data.getConsumptionSpring());

      applyMaintenanceDuration(internalConsumption, data);

      InternalConsumption saved = internalConsumptionRepository.save(internalConsumption);

      return saved;
   }

   public IndustrialConsumption saveIndustrialConsumption(IndustrialConsumptionDTO data) {
      IndustrialConsumption industrialConsumption = new IndustrialConsumption(data.getName(), data.getState(), data.getStartupDate(),
              data.getLifespanInMonths(),
              MoneyAmount.of(data.getUpkeepCosts()),
              data.getMaintenanceIntervalInDays(), MoneyAmount.of(data.getOperatingCosts()), data.getWastePercentage(),
              this.DTOtoEntity(data.getInvestmentCost()), this.DTOtoEntity(data.getGraphData()), data.getIdentity(),
              this.DTOtoEntity(data.getType()), data.getConsumption());

      applyMaintenanceDuration(industrialConsumption, data);

      IndustrialConsumption saved = industrialConsumptionRepository.save(industrialConsumption);

      return saved;
   }

   public NodeConnection editConnection(NodeConnection originalConnection, ConnectionDTO data) {

      originalConnection.setFromNodeId(data.getFromNodeId());
      originalConnection.setToNodeId(data.getToNodeId());

      NodeConnection saved = nodeConnectionRepository.save(originalConnection);

      return saved;
   }

   public Well editWell(Well well, WellDTO dto) {
      // Update basic fields inherited from BaseNode
      well.setName(dto.getName());
      well.setState(dto.getState());
      keepOptionalBaseValues(well, dto);
      well.setLifespanInMonths(dto.getLifespanInMonths());
      well.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      well.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      well.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      well.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         well.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         well.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         well.setType(DTOtoEntity(dto.getType()));
      }
      // identityId is intentionally never touched here: it's the stable key
      // version merges/conflicts match nodes by across edits, and BaseNodeDTO's
      // identity field exists for ADD (or explicitly testing conflicts), not
      // for silently reassigning an existing node's identity on every edit.

      // Update Well-specific fields
      well.setMaxCollectionCapacity(dto.getMaxCollectionCapacity());

      if (dto.getDeclineCurve() != null) {
         well.setDeclineCurve(DTOtoEntity(dto.getDeclineCurve()));
      }

      well.setGasRichness(dto.getGasRichness());
      if (dto.getMaintenanceDeclinePercent() != null) well.setMaintenanceDeclinePercent(dto.getMaintenanceDeclinePercent());
      well.setDTMTime(dto.getDTMTime());
      well.setDTMCost(dto.getDTMCost() != null ? MoneyAmount.of(dto.getDTMCost()) : null);

      return well;
   }

   public GatheringNetwork editGatheringNetwork(GatheringNetwork network, GatheringNetworkDTO dto) {
      // Update basic fields inherited from BaseNode
      network.setName(dto.getName());
      network.setState(dto.getState());
      keepOptionalBaseValues(network, dto);
      network.setLifespanInMonths(dto.getLifespanInMonths());
      network.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      network.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      network.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      network.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         network.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         network.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         network.setType(DTOtoEntity(dto.getType()));
      }

      // Update GatheringNetwork-specific fields
      network.setMaxTransportCapacity(dto.getMaxTransportCapacity());
      network.setLength(dto.getLength());
      network.setLossPerMeter(dto.getLossPerMeter());
      network.setConnectedWells(dto.getConnectedWells());

      return network;
   }

   public TreatmentPlant editTreatmentPlant(TreatmentPlant plant, TreatmentPlantDTO dto) {
      // Update basic fields inherited from BaseNode
      plant.setName(dto.getName());
      plant.setState(dto.getState());
      keepOptionalBaseValues(plant, dto);
      plant.setLifespanInMonths(dto.getLifespanInMonths());
      plant.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      plant.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      plant.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      plant.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         plant.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         plant.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         plant.setType(DTOtoEntity(dto.getType()));
      }

      // Update TreatmentPlant-specific fields
      plant.setMaxTreatmentCapacity(dto.getMaxTreatmentCapacity());
      plant.setIntermediateStorage(dto.getIntermediateStorage());
      if (dto.getTreatedGasStorage() != null) plant.setTreatedGasStorage(dto.getTreatedGasStorage());
      plant.setTreatmentCost(MoneyAmount.of(dto.getTreatmentCost()));

      return plant;
   }

   public Pipeline editPipeline(Pipeline pipeline, PipelineDTO dto) {
      // Update basic fields inherited from BaseNode
      pipeline.setName(dto.getName());
      pipeline.setState(dto.getState());
      keepOptionalBaseValues(pipeline, dto);
      pipeline.setLifespanInMonths(dto.getLifespanInMonths());
      pipeline.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      pipeline.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      pipeline.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      pipeline.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         pipeline.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         pipeline.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         pipeline.setType(DTOtoEntity(dto.getType()));
      }

      // Update Pipeline-specific fields
      pipeline.setMaxFlowCapacity(dto.getMaxFlowCapacity());
      pipeline.setLength(dto.getLength());
      pipeline.setLossPerKm(dto.getLossPerKm());

      return pipeline;
   }

   public CompressingPlant editCompressingPlant(CompressingPlant plant, CompressingPlantDTO dto) {
      // Update basic fields inherited from BaseNode
      plant.setName(dto.getName());
      plant.setState(dto.getState());
      keepOptionalBaseValues(plant, dto);
      plant.setLifespanInMonths(dto.getLifespanInMonths());
      plant.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      plant.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      plant.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      plant.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         plant.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         plant.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         plant.setType(DTOtoEntity(dto.getType()));
      }

      // Update CompressingPlant-specific fields
      plant.setMaxCompressionCapacity(dto.getMaxCompressionCapacity());
      plant.setProcessWaste(dto.getProcessWaste());
      plant.setGasConsumption(dto.getGasConsumption());

      return plant;
   }

   public GroundBasedLiquefactionPlant editGroundBasedLiquefactionPlant(GroundBasedLiquefactionPlant plant,
         GroundBasedLiquefactionPlantDTO dto) {
      // Update basic fields inherited from BaseNode
      plant.setName(dto.getName());
      plant.setState(dto.getState());
      keepOptionalBaseValues(plant, dto);
      plant.setLifespanInMonths(dto.getLifespanInMonths());
      plant.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      plant.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      plant.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      plant.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         plant.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         plant.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         plant.setType(DTOtoEntity(dto.getType()));
      }

      // Update GroundBasedLiquefactionPlant-specific fields
      plant.setMaxProcessingCapacity(dto.getMaxProcessingCapacity());
      plant.setMTPARatio(dto.getMTPARatio());
      plant.setIntermediateStorage(dto.getIntermediateStorage());
      plant.setGasConsumption(dto.getGasConsumption());

      return plant;
   }

   public FLNGUnit editFLNGUnit(FLNGUnit unit, FLNGUnitDTO dto) {
      // Update basic fields inherited from BaseNode
      unit.setName(dto.getName());
      unit.setState(dto.getState());
      keepOptionalBaseValues(unit, dto);
      unit.setLifespanInMonths(dto.getLifespanInMonths());
      unit.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      unit.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      unit.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      unit.setWastePercentage(dto.getWastePercentage());
      unit.setShipCapacity(dto.getShipCapacity());
      unit.setGasConsumption(dto.getGasConsumption());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         unit.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         unit.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         unit.setType(DTOtoEntity(dto.getType()));
      }

      // Update FLNGUnit-specific fields
      unit.setMaxProcessingCapacity(dto.getMaxProcessingCapacity());
      unit.setMTPARatio(dto.getMTPARatio());
      unit.setIntermediateStorage(dto.getIntermediateStorage());
      unit.setVesselDepth(dto.getVesselDepth());
      unit.setHiringCost(dto.getHiringCost() != null ? MoneyAmount.of(dto.getHiringCost()) : null);

      return unit;
   }

   public LNGCarrier editLNGCarrier(LNGCarrier carrier, LNGCarrierDTO dto) {
      // Update basic fields inherited from BaseNode
      carrier.setName(dto.getName());
      carrier.setState(dto.getState());
      keepOptionalBaseValues(carrier, dto);
      carrier.setLifespanInMonths(dto.getLifespanInMonths());
      carrier.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      carrier.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      carrier.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      carrier.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         carrier.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         carrier.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         carrier.setType(DTOtoEntity(dto.getType()));
      }

      // Update LNGCarrier-specific fields
      carrier.setExportFrequency(dto.getExportFrequency());
      carrier.setShipCapacity(dto.getShipCapacity());
      carrier.setFullLoadTime(dto.getFullLoadTime());
      carrier.setHiringCost(dto.getHiringCost() != null ? MoneyAmount.of(dto.getHiringCost()) : null);
      carrier.setTimeToDestination(dto.getTimeToDestination());

      return carrier;
   }

   public SeaportTerminal editSeaportTerminal(SeaportTerminal terminal, SeaportTerminalDTO dto) {
      // Update basic fields inherited from BaseNode
      terminal.setName(dto.getName());
      terminal.setState(dto.getState());
      keepOptionalBaseValues(terminal, dto);
      terminal.setLifespanInMonths(dto.getLifespanInMonths());
      terminal.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      terminal.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      terminal.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      terminal.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         terminal.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         terminal.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         terminal.setType(DTOtoEntity(dto.getType()));
      }

      // Update SeaportTerminal-specific fields
      terminal.setIntermediateStorage(dto.getIntermediateStorage());
      terminal.setPortDepth(dto.getPortDepth());
      terminal.setShipCapacity(dto.getShipCapacity());

      return terminal;
   }

   public PipelineConnection editPipelineConnection(PipelineConnection connection, PipelineConnectionDTO dto) {
      // Update basic fields inherited from BaseNode
      connection.setName(dto.getName());
      connection.setState(dto.getState());
      keepOptionalBaseValues(connection, dto);
      connection.setLifespanInMonths(dto.getLifespanInMonths());
      connection.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      connection.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      connection.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      connection.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         connection.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         connection.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         connection.setType(DTOtoEntity(dto.getType()));
      }

      // Update PipelineConnection-specific fields
      connection.setTransferCapacity(dto.getTransferCapacity());
      connection.setOutputPriority(dto.getOutputPriority());

      return connection;
   }

   public InternalConsumption editInternalConsumption(InternalConsumption internalConsumption, InternalConsumptionDTO dto){
      internalConsumption.setName(dto.getName());
      internalConsumption.setState(dto.getState());
      keepOptionalBaseValues(internalConsumption, dto);
      internalConsumption.setLifespanInMonths(dto.getLifespanInMonths());
      internalConsumption.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      internalConsumption.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      internalConsumption.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      internalConsumption.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         internalConsumption.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         internalConsumption.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         internalConsumption.setType(DTOtoEntity(dto.getType()));
      }
      if (dto.getIdentity() != null) {
         internalConsumption.setIdentityId(dto.getIdentity());
      }

      // Update SeaportTerminal-specific fields
      internalConsumption.setConsumptionAutumn(dto.getConsumptionAutumn());
      internalConsumption.setConsumptionSummer(dto.getConsumptionSummer());
      internalConsumption.setConsumptionSpring(dto.getConsumptionSpring());
      internalConsumption.setConsumptionWinter(dto.getConsumptionWinter());

      return internalConsumption;
   }

   public IndustrialConsumption editIndustrialConsumption(IndustrialConsumption industrialConsumption, IndustrialConsumptionDTO dto){
      industrialConsumption.setName(dto.getName());
      industrialConsumption.setState(dto.getState());
      keepOptionalBaseValues(industrialConsumption, dto);
      industrialConsumption.setLifespanInMonths(dto.getLifespanInMonths());
      industrialConsumption.setUpkeepCosts(dto.getUpkeepCosts() != null ? MoneyAmount.of(dto.getUpkeepCosts()) : null);
      industrialConsumption.setMaintenanceIntervalInDays(dto.getMaintenanceIntervalInDays());
      industrialConsumption.setOperatingCosts(dto.getOperatingCosts() != null ? MoneyAmount.of(dto.getOperatingCosts()) : null);
      industrialConsumption.setWastePercentage(dto.getWastePercentage());

      // Update related entities
      if (dto.getInvestmentCost() != null) {
         industrialConsumption.setInvestmentCost(DTOtoEntity(dto.getInvestmentCost()));
      }
      if (dto.getGraphData() != null) {
         industrialConsumption.setGraphData(DTOtoEntity(dto.getGraphData()));
      }
      if (dto.getType() != null) {
         industrialConsumption.setType(DTOtoEntity(dto.getType()));
      }
      if (dto.getIdentity() != null) {
         industrialConsumption.setIdentityId(dto.getIdentity());
      }

      // Update SeaportTerminal-specific fields
      industrialConsumption.setConsumption(dto.getConsumption());

      return industrialConsumption;
   }
}