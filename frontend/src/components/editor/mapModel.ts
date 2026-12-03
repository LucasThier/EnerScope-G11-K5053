/*
 * What the value-chain map draws, as plain data: which node goes where, which
 * connection is a run of gas pipeline and which a plain link, and the lines
 * between them. No MapLibre here, so every rule is unit-tested
 * (tests/mapModel.test.mjs); `MapView` only turns this into layers and markers.
 */
import type { Diagram, DiagramConnection, DiagramNode, NodeType } from '../../types/diagram';
import { NODE_SIZE, placeNewNode, type Point } from './canvasLayout';

/** The two map views: a flat map (2D) and a globe with a 3D model per node (3D). */
export type MapProjection = 'mercator' | 'globe';

export const MAP_PROJECTION_LABELS: Record<MapProjection, string> = {
  mercator: '2D',
  globe: '3D',
};

/** `[longitude, latitude]`, MapLibre's order. */
export type LngLat = [number, number];

/** A node's real-world position, or `null` while it has none (it is not drawn on the map). */
export function nodeLngLat(node: DiagramNode | undefined): LngLat | null {
  const geo = node?.graphData?.geographicalPosition;
  if (!geo || geo.longitude == null || geo.latitude == null) return null;
  if (!Number.isFinite(geo.longitude) || !Number.isFinite(geo.latitude)) return null;
  return [geo.longitude, geo.latitude];
}

/**
 * The node types that make up the pipeline network: the pipeline itself and the junction between two pipe runs. Gas
 * travels through a pipe on its way in and out of them, so every connection that touches one is drawn as pipeline.
 */
export const PIPELINE_NETWORK_TYPES: readonly NodeType[] = ['PIPELINE', 'PIPELINE_CONECTION'];

export function isPipelineNetworkNode(type: NodeType | undefined): boolean {
  return type !== undefined && PIPELINE_NETWORK_TYPES.includes(type);
}

/** How a connection is drawn: a thick pipe when it is part of the pipeline network, a thin dashed link otherwise. */
export type MapConnectionKind = 'pipeline' | 'link';

export function connectionKind(from: NodeType | undefined, to: NodeType | undefined): MapConnectionKind {
  return isPipelineNetworkNode(from) || isPipelineNetworkNode(to) ? 'pipeline' : 'link';
}

/** How a node's marker is shaped: a square valve for the pipeline network, a round badge for the rest. */
export type MapMarkerShape = 'pipeline' | 'facility';

export function markerShape(type: NodeType | undefined): MapMarkerShape {
  return isPipelineNetworkNode(type) ? 'pipeline' : 'facility';
}

/** The angle (degrees) under which a great-circle arc is split; shorter connections stay one straight segment. */
const ARC_SPLIT_DEGREES = 0.5;
const MAX_ARC_SEGMENTS = 64;

const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** The angle between two points on the sphere, in degrees. */
export function angularDistance(a: LngLat, b: LngLat): number {
  const [lng1, lat1] = [toRad(a[0]), toRad(a[1])];
  const [lng2, lat2] = [toRad(b[0]), toRad(b[1])];
  const h =
    Math.sin((lat2 - lat1) / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2) ** 2;
  return toDeg(2 * Math.asin(Math.min(1, Math.sqrt(h))));
}

/**
 * The shortest path between two points on the Earth, as a line MapLibre can draw: on the globe a straight line on the
 * map would not follow the surface, so long connections are split into a great-circle arc. The ends are exactly the
 * two points; longitudes are kept continuous (no jump of 360° at the antimeridian).
 */
export function greatCircle(from: LngLat, to: LngLat): LngLat[] {
  const angle = angularDistance(from, to);
  if (angle <= ARC_SPLIT_DEGREES) return [from, to];
  const segments = Math.min(MAX_ARC_SEGMENTS, Math.ceil(angle / ARC_SPLIT_DEGREES));
  const [lng1, lat1] = [toRad(from[0]), toRad(from[1])];
  const [lng2, lat2] = [toRad(to[0]), toRad(to[1])];
  const d = toRad(angle);
  const points: LngLat[] = [from];
  let previousLng = from[0];
  for (let i = 1; i < segments; i++) {
    const f = i / segments;
    const a = Math.sin((1 - f) * d) / Math.sin(d);
    const b = Math.sin(f * d) / Math.sin(d);
    const x = a * Math.cos(lat1) * Math.cos(lng1) + b * Math.cos(lat2) * Math.cos(lng2);
    const y = a * Math.cos(lat1) * Math.sin(lng1) + b * Math.cos(lat2) * Math.sin(lng2);
    const z = a * Math.sin(lat1) + b * Math.sin(lat2);
    let lng = toDeg(Math.atan2(y, x));
    while (lng - previousLng > 180) lng -= 360;
    while (lng - previousLng < -180) lng += 360;
    previousLng = lng;
    points.push([lng, toDeg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  let lastLng = to[0];
  while (lastLng - previousLng > 180) lastLng -= 360;
  while (lastLng - previousLng < -180) lastLng += 360;
  points.push([lastLng, to[1]]);
  return points;
}

export interface MapConnectionProperties {
  id: string;
  kind: MapConnectionKind;
  /** One of the two ends was deleted (REMOVED): drawn faded, like in the diagram. */
  removed: boolean;
  from: string;
  to: string;
}

export interface MapConnectionFeature {
  type: 'Feature';
  id?: number;
  geometry: { type: 'LineString'; coordinates: LngLat[] };
  properties: MapConnectionProperties;
}

export interface MapFeatureCollection {
  type: 'FeatureCollection';
  features: MapConnectionFeature[];
}

/**
 * One line per connection whose two ends are on the map, with its kind (pipeline or link) and the names of its ends.
 * Connections with an end that has no position yet are left out until that node is placed.
 */
export function connectionFeatures(diagram: Pick<Diagram, 'nodes' | 'connections'>): MapFeatureCollection {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const features: MapConnectionFeature[] = [];
  for (const connection of diagram.connections) {
    const from = byId.get(connection.fromNodeId);
    const to = byId.get(connection.toNodeId);
    const start = nodeLngLat(from);
    const end = nodeLngLat(to);
    if (!from || !to || !start || !end) continue;
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: greatCircle(start, end) },
      properties: {
        id: connection.id,
        kind: connectionKind(from.type.nodeType, to.type.nodeType),
        removed: from.state === 'REMOVED' || to.state === 'REMOVED',
        from: from.name,
        to: to.name,
      },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** The text of a connection's tooltip and accessible name: what it is and where gas flows. */
export function connectionDescription(kind: MapConnectionKind, from: string, to: string): string {
  return `${kind === 'pipeline' ? 'Gasoducto' : 'Conexión'}: ${from} → ${to}`;
}

/** The connection of `diagram` with that id, if any. */
export function findConnection(diagram: Pick<Diagram, 'connections'>, id: string | null): DiagramConnection | null {
  return id === null ? null : (diagram.connections.find((connection) => connection.id === id) ?? null);
}

/** The nodes that are not on the map yet, in the order the version lists them. */
export function unplacedNodes(nodes: DiagramNode[]): DiagramNode[] {
  return nodes.filter((node) => node.state !== 'REMOVED' && nodeLngLat(node) === null);
}

/** The south-west and north-east corners around every placed node, or `null` when no node is on the map. */
export function nodeBounds(nodes: DiagramNode[]): [LngLat, LngLat] | null {
  const points = nodes.map(nodeLngLat).filter((point): point is LngLat => point !== null);
  if (points.length === 0) return null;
  const lngs = points.map((p) => p[0]);
  const lats = points.map((p) => p[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

/**
 * Where a node created on the map goes in the diagram: under the nodes that are already there, on the first free
 * spot, so switching to the diagram never shows it on top of another card. Nodes without a diagram position are
 * not taken into account (the diagram lays them out on its own grid).
 */
export function diagramPositionForMapNode(nodes: DiagramNode[]): Point {
  const placed = nodes
    .map((node) => node.graphData?.graphPosition)
    .filter((p): p is { x: number; y: number } => p != null && p.x != null && p.y != null);
  if (placed.length === 0) return { x: 120, y: 120 };
  const left = Math.min(...placed.map((p) => p.x));
  const bottom = Math.max(...placed.map((p) => p.y)) + NODE_SIZE.height;
  const occupied = placed.map((p) => ({ x: p.x, y: p.y, ...NODE_SIZE }));
  return placeNewNode({ x: left + NODE_SIZE.width / 2, y: bottom + NODE_SIZE.height }, occupied);
}

/** WGS84 radius MapLibre uses for its globe and its mercator maths. */
const EARTH_RADIUS = 6378137;
/** MapLibre's world is 512px wide at zoom 0. */
const TILE_SIZE = 512;

/** How many metres a screen pixel covers at that zoom and latitude. */
export function metersPerPixel(zoom: number, latitude: number): number {
  return (2 * Math.PI * EARTH_RADIUS * Math.cos(toRad(latitude))) / (TILE_SIZE * 2 ** zoom);
}

/**
 * The height a vertex must carry for MapLibre's `projectTileFor3D` to draw `meters` of real height.
 *
 * On the globe the shader reads the height in metres; on the flat map (what the globe turns into when zoomed in,
 * from about zoom 12) it reads it in mercator units, like the horizontal coordinates. Passing metres in the second
 * case makes every model a column thousands of times too tall. In between, the shader mixes both results with
 * `transition` (1 = globe, 0 = flat), so the value is the one whose mix lands on the true height: with `s` the
 * mercator units per metre at the node, `meters / (transition + (1 - transition) / s)`.
 */
export function shaderHeight(meters: number, mercatorPerMeter: number, transition: number): number {
  if (transition >= 0.999) return meters;
  const t = Math.max(0, transition);
  return meters / (t + (1 - t) / mercatorPerMeter);
}

/**
 * `matrix` (column-major 4×4) followed by a translation of `x`, `y` in its input space: `result · v = matrix ·
 * (v + (x, y, 0))`. The product is computed in double precision; only the result is rounded to float32.
 *
 * It lets a model be stored as small offsets from its own position instead of absolute mercator coordinates: a
 * float32 near 0.3 steps by about 1.2 m, which at deep zooms (a model a few metres wide) bends its shape.
 */
export function translatedMatrix(matrix: ArrayLike<number>, x: number, y: number): Float32Array {
  const out = new Float32Array(16);
  for (let i = 0; i < 16; i++) out[i] = matrix[i];
  for (let row = 0; row < 4; row++) out[12 + row] = matrix[12 + row] + x * matrix[row] + y * matrix[4 + row];
  return out;
}

/** The side of a 3D model's footprint on screen, in pixels, once zoomed in to a region. */
export const MODEL_FOOTPRINT_PX = 42;
/** Seen as a whole globe the models are smaller, so they do not cover the continent; never under a 24px target. */
export const MODEL_FOOTPRINT_MIN_PX = 24;
const MODEL_GROWTH_ZOOMS = [3, 6] as const;

/**
 * The footprint of a model on screen at a zoom: {@link MODEL_FOOTPRINT_MIN_PX} on the whole globe (zoom 3 and less),
 * growing to {@link MODEL_FOOTPRINT_PX} at a region's zoom (6 and more). Models never shrink to a dot.
 */
export function modelFootprintPx(zoom: number): number {
  const [from, to] = MODEL_GROWTH_ZOOMS;
  const t = Math.min(1, Math.max(0, (zoom - from) / (to - from)));
  return MODEL_FOOTPRINT_MIN_PX + t * (MODEL_FOOTPRINT_PX - MODEL_FOOTPRINT_MIN_PX);
}
/** A selected node's model grows by this factor, so the selection reads in 3D as well. */
export const MODEL_SELECTED_SCALE = 1.35;
/** The tallest model is this many footprints high (the well's derrick). */
export const MODEL_MAX_HEIGHT = 1.25;
/** Camera tilt when the 3D view opens, so the models are seen from the side and not only from above (MapLibre's maximum). */
export const GLOBE_PITCH = 60;
/** The 3D view opens this many zoom levels out from the framing that just fits the nodes (4 times wider)... */
export const GLOBE_ENTRY_ZOOM_OUT = 1.5;
/** ...but never further out than this: below it the whole chain would shrink to a few pixels. */
export const GLOBE_ENTRY_MIN_ZOOM = 3;

/** The zoom the 3D view opens with, from the zoom that frames the placed nodes in the 2D view. */
export function globeEntryZoom(fitZoom: number): number {
  return Math.max(GLOBE_ENTRY_MIN_ZOOM, fitZoom - GLOBE_ENTRY_ZOOM_OUT);
}

/** The map's own colours per theme; nodes and the pipe fill keep their group colour (`verticalColor`, `groupColor`). */
export interface MapPalette {
  /** The dark edge around a pipeline, which makes it read as a pipe and not as a road. */
  pipeCasing: string;
  /** The light streak along a pipeline (the shine of a tube). */
  pipeSheen: string;
  /** A plain connection (dashed) and its arrows. */
  link: string;
  /** A selected connection's halo. */
  selection: string;
  /** The ring around a selected marker. */
  markerRing: string;
}

export const MAP_PALETTE: Record<'light' | 'dark', MapPalette> = {
  light: { pipeCasing: '#1d2a36', pipeSheen: '#ffffff', link: '#4b515a', selection: '#e8a317', markerRing: '#23262b' },
  dark: { pipeCasing: '#05090d', pipeSheen: '#e6f4ff', link: '#93a1b0', selection: '#f2c14e', markerRing: '#eef2f6' },
};

/** From this zoom on, every marker shows its name; below, only the selected one (the map would be unreadable). */
export const LABEL_MIN_ZOOM = 7;
