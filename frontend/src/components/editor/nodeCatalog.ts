import type { ResolvedTheme } from '../../hooks/useTheme';
import type { DeclineDistribution, NodeState, NodeType, StructuralRole, Vertical } from '../../types/diagram';

/** A numeric, type-specific field of a node subtype. */
export interface NodeFieldSpec {
  key: string;
  label: string;
  /** Sent as an integer (backend `int`) rather than a float. */
  integer?: boolean;
  /** Layout only: the label does not fit one line in half the node form, so the field takes the whole row. */
  wide?: boolean;
  /**
   * The form does not save the node while it is empty: the capacities the simulator moves gas with (and the MTPA
   * ratio, which multiplies a liquefaction's output). With 0 the node hands nothing on, so an empty one is never
   * taken as 0.
   */
  required?: boolean;
  /** Legacy API field, retained in payloads but excluded from operational panels. */
  economic?: boolean;
}

export interface NodeTypeSpec {
  type: NodeType;
  label: string;
  vertical: Vertical;
  role: StructuralRole;
  /**
   * The complete set of the subtype's own fields. The backend chooses the DTO
   * using the explicit type.nodeType discriminator sent in the payload.
   */
  fields: NodeFieldSpec[];
}

export const NODE_TYPE_SPECS: NodeTypeSpec[] = [
  {
    type: 'WELL',
    label: 'Pozo',
    vertical: 'EXTRACTION',
    role: 'GENERATOR',
    fields: [
      { key: 'maxCollectionCapacity', required: true, label: 'Capacidad máxima de recolección', wide: true },
      { key: 'declineCurve', label: 'Curva de declinación' },
      { key: 'maintenanceDeclinePercent', label: 'Caída de producción por mantenimiento (%)', wide: true },
      { key: 'gasRichness', label: 'Riqueza del gas (0–1)' },
      { key: 'dtmTime', label: 'Tiempo DTM', integer: true },
      { key: 'dtmCost', label: 'Costo DTM', economic: true },
      { key: 'surface', label: 'Superficie' },
    ],
  },
  {
    type: 'GATHERING_NETWORK',
    label: 'Red de recolección',
    vertical: 'EXTRACTION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'maxTransportCapacity', required: true, label: 'Capacidad máxima de transporte', wide: true },
      { key: 'length', label: 'Longitud' },
      { key: 'lossPerMeter', label: 'Pérdidas por metro' },
      { key: 'connectedWells', label: 'Pozos conectados', integer: true },
    ],
  },
  {
    type: 'TREATMENT_PLANT',
    label: 'Planta de tratamiento',
    vertical: 'EXTRACTION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'maxTreatmentCapacity', required: true, label: 'Capacidad de tratamiento', wide: true },
      { key: 'contaminantWaste', label: 'Residuos contaminantes', wide: true },
      { key: 'intermediateStorage', label: 'Almacenamiento intermedio', wide: true },
      { key: 'treatedGasStorage', label: 'Almacenamiento de gas tratado', wide: true },
      { key: 'treatmentCost', label: 'Costo de tratamiento', economic: true },
    ],
  },
  {
    type: 'PIPELINE',
    label: 'Gasoducto',
    vertical: 'TRANSPORTATION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'maxFlowCapacity', required: true, label: 'Capacidad máxima de flujo', wide: true },
      { key: 'length', label: 'Longitud' },
      { key: 'lossPerKm', label: 'Pérdidas por kilómetro', wide: true },
    ],
  },
  {
    type: 'PIPELINE_CONECTION',
    label: 'Conexión de gasoducto',
    vertical: 'TRANSPORTATION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'transferCapacity', required: true, label: 'Capacidad de transferencia', wide: true },
      { key: 'outputPriority', label: 'Prioridad de salida' },
    ],
  },
  {
    type: 'COMPRESSING_PLANT',
    label: 'Planta compresora',
    vertical: 'TRANSPORTATION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'maxCompressionCapacity', required: true, label: 'Capacidad de compresión', wide: true },
      { key: 'processWaste', label: 'Pérdidas del proceso' },
      { key: 'gasConsumption', label: 'Consumo de gas' },
    ],
  },
  {
    type: 'GROUND_LIQUEFACTION_PLANT',
    label: 'Planta de licuefacción en tierra',
    vertical: 'LIQUEFACTION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'maxProcessingCapacity', required: true, label: 'Capacidad de procesamiento', wide: true },
      { key: 'mtpaRatio', required: true, label: 'Relación MTPA' },
      { key: 'intermediateStorage', required: true, label: 'Almacenamiento intermedio', wide: true },
      { key: 'gasConsumption', label: 'Consumo de gas' },
    ],
  },
  {
    type: 'FLNG_UNIT',
    label: 'Unidad FLNG',
    vertical: 'LIQUEFACTION',
    role: 'INTERMEDIATE',
    fields: [
      { key: 'maxProcessingCapacity', required: true, label: 'Capacidad de procesamiento', wide: true },
      { key: 'mtpaRatio', required: true, label: 'Relación MTPA' },
      { key: 'intermediateStorage', required: true, label: 'Almacenamiento intermedio', wide: true },
      { key: 'vesselDepth', label: 'Calado' },
      { key: 'shipCapacity', required: true, label: 'Capacidad del buque', integer: true },
      { key: 'gasConsumption', label: 'Consumo de gas' },
      { key: 'hiringCost', label: 'Costo de contratación', economic: true },
    ],
  },
  {
    type: 'SEAPORT_TERMINAL',
    label: 'Terminal portuaria',
    vertical: 'EXPORT',
    role: 'SINK',
    fields: [
      { key: 'intermediateStorage', required: true, label: 'Almacenamiento intermedio', wide: true },
      { key: 'portDepth', label: 'Profundidad del puerto', wide: true },
      { key: 'shipCapacity', required: true, label: 'Capacidad del buque', integer: true },
    ],
  },
  {
    type: 'LNG_CAMER',
    label: 'Buque metanero',
    vertical: 'EXPORT',
    role: 'SINK',
    fields: [
      { key: 'exportFrequency', label: 'Frecuencia de exportación', wide: true, integer: true },
      { key: 'shipCapacity', required: true, label: 'Capacidad del buque' },
      { key: 'fullLoadTime', label: 'Tiempo de carga completa', wide: true },
      { key: 'hiringCost', label: 'Costo de contratación', economic: true },
      { key: 'timeToDestination', label: 'Tiempo al destino', integer: true },
    ],
  },
  { type: 'INTERNAL_CONSUMPTION', label: 'Consumo interno', vertical: 'INTERNAL_CONSUMPTION', role: 'SINK',
    fields: [
      { key: 'consumptionSummer', required: true, label: 'Consumo de verano', wide: true },
      { key: 'consumptionAutumn', required: true, label: 'Consumo de otoño', wide: true },
      { key: 'consumptionWinter', required: true, label: 'Consumo de invierno', wide: true },
      { key: 'consumptionSpring', required: true, label: 'Consumo de primavera', wide: true },
    ],
  },
  { type: 'INDUSTRIAL_CONSUMPTION', label: 'Consumo industrial', vertical: 'INTERNAL_CONSUMPTION', role: 'SINK',
    fields: [{ key: 'consumption', required: true, label: 'Consumo constante' }],
  },
];

export interface NodeTypeGroup {
  id: NodeGroupId;
  /** Short heading shown over the group. */
  label: string;
  /** The categories it gathers; its node types follow the catalogue's order. */
  verticals: Vertical[];
  specs: NodeTypeSpec[];
}

/**
 * The groups of the «Agregar nodo» menu, in the order gas flows along the value chain. Built
 * from the verticals, so every node type lands in exactly one group:
 * liquefaction and export share one (FLNG liquefies and loads the carrier),
 * and the two kinds of consumption share another.
 */
export const NODE_TYPE_GROUPS: NodeTypeGroup[] = (
  [
    { id: 'extraction', label: 'Extracción y tratamiento', verticals: ['EXTRACTION'] },
    { id: 'transport', label: 'Transporte', verticals: ['TRANSPORTATION'] },
    { id: 'export', label: 'Licuefacción y exportación', verticals: ['LIQUEFACTION', 'EXPORT'] },
    { id: 'consumption', label: 'Consumo', verticals: ['INTERNAL_CONSUMPTION'] },
  ] as Omit<NodeTypeGroup, 'specs'>[]
).map((group) => ({
  ...group,
  specs: NODE_TYPE_SPECS.filter((spec) => group.verticals.includes(spec.vertical)),
}));

/** Fields editable in the physical diagram and map. */
export function operationalFields(spec: NodeTypeSpec): NodeFieldSpec[] {
  return spec.fields.filter(field => !field.economic);
}

export function specForType(type: NodeType): NodeTypeSpec | undefined {
  return NODE_TYPE_SPECS.find((s) => s.type === type);
}

export function nodeTypeLabel(type: NodeType): string {
  return specForType(type)?.label ?? type;
}

export const NODE_STATE_LABELS: Record<NodeState, string> = {
  RUNNING: 'En operación',
  PROPOSED: 'Propuesto',
  PENDING: 'Pendiente',
  REMOVED: 'Eliminado',
};

export interface NodeStateStyle {
  /** Ground and text of the state label on the node card (text clears 4.5:1 on its ground). */
  bg: string;
  text: string;
  /** Border of the node card: dashed while the node is not running yet. */
  border: 'solid' | 'dashed';
}

/** How each state shows on a diagram node, per theme (moved unchanged from EnerNode). */
export const NODE_STATE_STYLES: Record<ResolvedTheme, Record<NodeState, NodeStateStyle>> = {
  light: {
    RUNNING: { bg: '#d6efc6', text: '#326626', border: 'solid' },
    PROPOSED: { bg: '#eaf6de', text: '#3a752a', border: 'dashed' },
    PENDING: { bg: '#fbf0d6', text: '#805812', border: 'dashed' },
    REMOVED: { bg: '#f3dede', text: '#993939', border: 'solid' },
  },
  dark: {
    RUNNING: { bg: '#23401c', text: '#a8dd8e', border: 'solid' },
    PROPOSED: { bg: '#1e3a2a', text: '#9ad4a6', border: 'dashed' },
    PENDING: { bg: '#3d2f10', text: '#e8c781', border: 'dashed' },
    REMOVED: { bg: '#3f2022', text: '#e59a9a', border: 'solid' },
  },
};

export const VERTICAL_LABELS: Record<Vertical, string> = {
  EXTRACTION: 'Extracción',
  TRANSPORTATION: 'Transporte',
  LIQUEFACTION: 'Licuefacción',
  EXPORT: 'Exportación',
  INTERNAL_CONSUMPTION: 'Consumo interno',
};

export const ROLE_LABELS: Record<StructuralRole, string> = {
  GENERATOR: 'Origen',
  INTERMEDIATE: 'Intermedio',
  SINK: 'Destino',
};

export const DECLINE_LABELS: Record<DeclineDistribution['type'], string> = {
  CONSTANT: 'Constante',
  NORMAL: 'Normal',
  UNIFORM: 'Uniforme',
};

/** The id of each group of {@link NODE_TYPE_GROUPS}; a group is the unit that owns a colour. */
export type NodeGroupId = 'extraction' | 'transport' | 'export' | 'consumption';

/**
 * Colour of each group of the value chain (icon tile, node border, minimap, map pin, legend). Every node of a group shares
 * one colour; the groups are not shaded by vertical any more. Light values clear 3:1 against white and the page (tested in
 * nodeColorContrast); the dark values are the ones the theme already used.
 */
export const GROUP_COLORS: Record<ResolvedTheme, Record<NodeGroupId, string>> = {
  light: { extraction: '#3c7c27', transport: '#3b86b8', export: '#2f2a8c', consumption: '#7a3a6a' },
  dark: { extraction: '#8fd86b', transport: '#71bd5e', export: '#80c968', consumption: '#9aa5b0' },
};

/** The group each vertical belongs to (it mirrors {@link NODE_TYPE_GROUPS}, which is built from the same data). */
export const VERTICAL_GROUP: Record<Vertical, NodeGroupId> = {
  EXTRACTION: 'extraction',
  TRANSPORTATION: 'transport',
  LIQUEFACTION: 'export',
  EXPORT: 'export',
  INTERNAL_CONSUMPTION: 'consumption',
};

export const FALLBACK_VERTICAL_COLOR: Record<ResolvedTheme, string> = {
  light: '#6f767f',
  dark: '#9aa5b0',
};

/** The colour of a group. */
export function groupColor(theme: ResolvedTheme, group: NodeGroupId): string {
  return GROUP_COLORS[theme][group];
}

/**
 * How many of `nodes` belong to each group of the value chain, in the catalogue's order (a group with none keeps its row
 * with 0). `unknown` counts the nodes whose type is in no group, so a caller can tell when the groups do not add up.
 */
export function groupNodeCounts(nodes: { type: string }[]): { groups: { id: NodeGroupId; label: string; count: number }[]; unknown: number } {
  const groups = NODE_TYPE_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    count: nodes.filter((node) => group.specs.some((spec) => spec.type === node.type)).length,
  }));
  return { groups, unknown: nodes.length - groups.reduce((sum, group) => sum + group.count, 0) };
}

/** The one shared way to paint a node: by the colour of its group (neutral when the vertical is unknown). */
export function verticalColor(theme: ResolvedTheme, vertical: Vertical | undefined): string {
  const group = vertical ? VERTICAL_GROUP[vertical] : undefined;
  return group ? GROUP_COLORS[theme][group] : FALLBACK_VERTICAL_COLOR[theme];
}

export const CONNECTION_COLORS: Record<ResolvedTheme, string> = {
  light: '#4b515a',
  dark: '#93a1b0',
};

/**
 * States a user may pick manually. `REMOVED` is intentionally absent: a node
 * only becomes `REMOVED` as the result of deleting it, never as a manual choice
 * (see {@link ../../hooks/useDiagram removeElements}).
 */
export const NODE_STATES: NodeState[] = ['PROPOSED', 'PENDING', 'RUNNING'];

/**
 * Allowed connection targets per node type. Encodes the real-world gas value
 * chain so the diagram only accepts physically meaningful edges, in order:
 * well → gathering → treatment → pipeline/compression → liquefaction (ground or
 * FLNG) → export (seaport terminal → carrier, or FLNG straight to carrier).
 */
const PIPELINE_TARGETS: NodeType[] = [
  'PIPELINE',
  'COMPRESSING_PLANT',
  'GROUND_LIQUEFACTION_PLANT',
  'FLNG_UNIT',
  'INTERNAL_CONSUMPTION',
  'INDUSTRIAL_CONSUMPTION',
];

export const ALLOWED_CONNECTIONS: Partial<Record<NodeType, NodeType[]>> = {
  WELL: ['GATHERING_NETWORK'],
  GATHERING_NETWORK: ['TREATMENT_PLANT'],
  TREATMENT_PLANT: ['PIPELINE', 'COMPRESSING_PLANT', 'INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION'],
  PIPELINE: [...PIPELINE_TARGETS, 'PIPELINE_CONECTION'],
  // regla confirmada por el equipo: va siempre después de un PIPELINE y sale igual que un PIPELINE
  PIPELINE_CONECTION: [...PIPELINE_TARGETS],
  COMPRESSING_PLANT: ['PIPELINE', 'GROUND_LIQUEFACTION_PLANT', 'FLNG_UNIT', 'INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION'],
  GROUND_LIQUEFACTION_PLANT: ['SEAPORT_TERMINAL', 'INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION'],
  FLNG_UNIT: ['LNG_CAMER', 'INTERNAL_CONSUMPTION', 'INDUSTRIAL_CONSUMPTION'],
  SEAPORT_TERMINAL: ['LNG_CAMER'],
  LNG_CAMER: [],
  INTERNAL_CONSUMPTION: [],
  INDUSTRIAL_CONSUMPTION: [],
};

/** The node types a node of `from` type may connect to. */
export function allowedTargetTypes(from: NodeType): NodeType[] {
  return ALLOWED_CONNECTIONS[from] ?? [];
}

/** Whether a connection from a `from`-type node to a `to`-type node is allowed. */
export function canConnect(from: NodeType, to: NodeType): boolean {
  return allowedTargetTypes(from).includes(to);
}

/** Base fields every node create/edit payload carries. */
export interface NodeBaseValues {
  name: string;
  declineCurve?: import("../../types/diagram").DeclineDistribution;
  state: NodeState;
  upkeepCosts: number;
  operatingCosts: number;
  lifespanInMonths: number;
  maintenanceIntervalInDays: number;
  /** Hours. */
  maintenanceDuration: number;
  /** ISO instant as loaded from the node; sent back untouched so an edit never erases it. */
  startupDate?: string | null;
  wastePercentage: number;
}

export function defaultBaseValues(): NodeBaseValues {
  return {
    name: '',
    state: 'PROPOSED',
    upkeepCosts: 0,
    operatingCosts: 0,
    lifespanInMonths: 0,
    maintenanceIntervalInDays: 30,
    maintenanceDuration: 0,
    wastePercentage: 0,
  };
}

/** The edit form's base values from a loaded node: every stored value round-trips, startup date included. */
export function baseValuesFromDetail(detail: import('../../types/diagram').NodeDetail): NodeBaseValues {
  return {
    name: detail.name,
    declineCurve: detail.declineCurve ?? undefined,
    state: detail.state,
    upkeepCosts: detail.upkeepCosts,
    operatingCosts: detail.operatingCosts,
    lifespanInMonths: detail.lifespanInMonths,
    maintenanceIntervalInDays: detail.maintenanceIntervalInDays,
    maintenanceDuration: detail.maintenanceDuration ?? 0,
    startupDate: detail.startupDate ?? null,
    wastePercentage: detail.wastePercentage,
  };
}

export interface GraphDataInput {
  graphPosition?: { x: number | null; y: number | null } | null;
  geographicalPosition?: { longitude: number | null; latitude: number | null } | null;
}

/**
 * Builds a node payload (create or edit) from the common base fields, the full
 * set of type-specific fields, the explicit node type, the
 * graph data and, on edit, the node's existing identity.
 */
export function buildNodePayload(
  spec: NodeTypeSpec,
  base: NodeBaseValues,
  typeFields: Record<string, number>,
  graphData: GraphDataInput,
  identity?: string,
): Record<string, unknown> {
  return {
    name: base.name,
    state: base.state,
    upkeepCosts: base.upkeepCosts,
    operatingCosts: base.operatingCosts,
    lifespanInMonths: base.lifespanInMonths,
    maintenanceIntervalInDays: base.maintenanceIntervalInDays,
    maintenanceDuration: base.maintenanceDuration,
    // Absent (not null) when there is none: the backend keeps the stored value when the field is missing.
    ...(base.startupDate ? { startupDate: base.startupDate } : {}),
    wastePercentage: base.wastePercentage,
    investmentCost: { components: [] },
    graphData,
    type: { vertical: spec.vertical, role: spec.role, nodeType: spec.type },
    ...(identity ? { identity } : {}),
    ...spec.fields.reduce<Record<string, number>>((acc, f) => {
      acc[f.key] = typeFields[f.key] ?? (f.key === 'maintenanceDeclinePercent' ? 0.2 : 0);
      return acc;
    }, {}),
    ...(spec.type === 'WELL' ? { declineCurve: base.declineCurve ?? { type: 'CONSTANT', val_a: typeFields.declineCurve ?? 0, val_b: null } } : {}),
  };
}

/**
 * Create payload: places the node at the given canvas position and defaults its
 * real-world position near Argentina (small spread) so it is visible on the map
 * immediately; the user can drag it to its true location.
 */
export function buildCreatePayload(
  spec: NodeTypeSpec,
  base: NodeBaseValues,
  typeFields: Record<string, number>,
  graphX: number,
  graphY: number,
  /** `[longitude, latitude]` chosen on the map; a node created in the diagram gets a spot near the centre of Argentina. */
  geo?: [number, number],
): Record<string, unknown> {
  return buildNodePayload(spec, base, typeFields, {
    graphPosition: { x: graphX, y: graphY },
    geographicalPosition: geo
      ? { longitude: geo[0], latitude: geo[1] }
      : {
          longitude: -64 + (Math.random() - 0.5) * 6,
          latitude: -38 + (Math.random() - 0.5) * 6,
        },
  });
}
