/**
 * Types mirroring the backend node/diagram DTOs. Keep in sync with
 * `org.enerscope.node.dto` and `org.enerscope.version.dto`.
 */

export type NodeState = 'RUNNING' | 'PROPOSED' | 'PENDING' | 'REMOVED';

export type Vertical =
  | 'EXTRACTION'
  | 'TRANSPORTATION'
  | 'LIQUEFACTION'
  | 'EXPORT'
  | 'INTERNAL_CONSUMPTION';

export type StructuralRole = 'GENERATOR' | 'INTERMEDIATE' | 'SINK';

/** Mirrors backend NodeTypeEnum (note the pre-existing `LNG_CAMER` spelling). */
export type NodeType =
  | 'WELL'
  | 'GATHERING_NETWORK'
  | 'TREATMENT_PLANT'
  | 'PIPELINE'
  | 'PIPELINE_CONECTION'
  | 'COMPRESSING_PLANT'
  | 'GROUND_LIQUEFACTION_PLANT'
  | 'FLNG_UNIT'
  | 'SEAPORT_TERMINAL'
  | 'LNG_CAMER'
  | 'INTERNAL_CONSUMPTION'
  | 'INDUSTRIAL_CONSUMPTION';

/** Abstract diagram-canvas position (x/y in canvas units). */
export interface GraphPosition {
  x: number | null;
  y: number | null;
}

/** Real-world position, `[longitude, latitude]` (MapLibre order). */
export interface GeographicalPosition {
  longitude: number | null;
  latitude: number | null;
}

export interface NodeGraphData {
  graphPosition: GraphPosition | null;
  geographicalPosition: GeographicalPosition | null;
}

export interface NodeTypeData {
  vertical: Vertical;
  role: StructuralRole;
  nodeType: NodeType;
}

export interface DiagramNode {
  /** Table id â€” this is what connections reference within a version. */
  id: string;
  /** Cross-version identity. */
  identity: string;
  name: string;
  state: NodeState;
  type: NodeTypeData;
  graphData: NodeGraphData | null;
}

export interface DiagramConnection {
  id: string;
  identity: string;
  fromNodeId: string;
  toNodeId: string;
}

export interface Diagram {
  versionId: string;
  nodes: DiagramNode[];
  connections: DiagramConnection[];
}

/** Full detail of a node, for the edit form. */
export interface NodeDetail {
  id: string;
  identity: string;
  name: string;
  state: NodeState;
  type: NodeTypeData;
  graphData: NodeGraphData | null;
  upkeepCosts: number;
  operatingCosts: number;
  lifespanInMonths: number;
  maintenanceIntervalInDays: number;
  wastePercentage: number;
  /** ISO instant, or null/absent when the node has no start-up date. */
  startupDate?: string | null;
  /** Hours. */
  maintenanceDuration?: number | null;
  attributes: Record<string, number>;
  declineCurve?: DeclineDistribution | null;
}

export interface VersionSummary {
  id: string;
  name: string;
  parentVersionId: string | null;
  createdAt: string;
  /** The version's current nodes (removed ones are left out), as the list of versions sends them. */
  nodes?: Array<{ id: string; name: string; type: string }>;
}

export type ConflictEntityType = 'NODE' | 'CONNECTION';

export type ChangeType = 'ADD' | 'EDIT' | 'DELETE';

export type ConflictDecision = 'ACCEPT' | 'REJECT';

export interface VersionConflict {
  id: string;
  mergedVersionId: string;
  sourceVersionId: string | null;
  conflictingVersionId: string;
  conflictingVersionName: string;
  entityType: ConflictEntityType;
  identityId: string;
  mergedDescription: string | null;
  conflictingDescription: string | null;
  sourceChangeType: ChangeType | null;
  conflictingChangeType: ChangeType | null;
  mergedAt: string;
  resolved: boolean;
  resolvedAt: string | null;
}

export interface DeclineDistribution {
  type: 'CONSTANT' | 'NORMAL' | 'UNIFORM';
  val_a: number;
  val_b?: number | null;
}
