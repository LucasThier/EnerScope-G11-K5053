import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject } from 'react';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
// MapLibre finds its worker next to its own module, which is not where Vite serves or bundles it: without this, the
// worker fails to load and no GeoJSON layer (the connections) is ever drawn. `?worker&url` has Vite bundle it.
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useTheme, type ResolvedTheme } from '../../hooks/useTheme';
import type { Diagram } from '../../types/diagram';
import { groupColor, nodeTypeLabel, verticalColor } from './nodeCatalog';
import { CANVAS_CONTROL_SLOTS, areaCenter, revealArea, revealOffset, toolsStacked } from './canvasLayout';
import type { DeletionRequest } from './diagramInteraction';
import {
  GLOBE_PITCH,
  globeEntryZoom,
  LABEL_MIN_ZOOM,
  MAP_PALETTE,
  MODEL_MAX_HEIGHT,
  connectionDescription,
  connectionKind,
  connectionFeatures,
  findConnection,
  modelFootprintPx,
  nodeBounds,
  nodeLngLat,
  unplacedNodes,
  type LngLat,
  type MapConnectionKind,
  type MapProjection,
} from './mapModel';
import { hexToRgb } from './nodeModels';
import { NodeModelsLayer, type ModelInstance } from './NodeModelsLayer';
import { MapMarker } from './MapMarker';
import { MapLegend } from './MapLegend';

interface MapViewProps {
  /** Let visitors scroll the surrounding page without zooming the embedded map. */
  embedded?: boolean;
  diagram: Diagram;
  projection: MapProjection;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  /** Persist a node's real-world position (marker drag or placing an unplaced node). */
  onMoveGeo: (nodeId: string, longitude: number, latitude: number) => void;
  /** Double click on a marker: open the node's edit form, as in the diagram. */
  onEditNode?: (nodeId: string) => void;
  /** Delete keys, «Quitar conexión» or a double click on a line. Nothing is removed here: the page confirms first. */
  onRequestDelete?: (request: DeletionRequest) => void;
  /** Double click on empty map: open the create form for a node at that point. */
  onCreateAt?: (longitude: number, latitude: number) => void;
  /** A connection is being made: the next marker clicked is its target. */
  connecting?: boolean;
  /** Markers can be dragged only with edit permission. Deny by default. */
  canEdit?: boolean;
  canEditConnections?: boolean;
  /** Width covered at the right by a node panel floating over the map (0 when it is docked or closed). */
  rightInset?: number;
  /** Filled with a function that returns the middle of the visible map: where «Agregar nodo» puts a new node. */
  centerRef?: MutableRefObject<(() => LngLat | null) | null>;
}

/** A flat marker's badge is 32×32 and centred on the point. */
const MARKER_SIZE = { width: 32, height: 32 };

maplibregl.setWorkerUrl(maplibreWorkerUrl);

const CONNECTIONS_SOURCE = 'diagram-connections';
const LAYER = {
  hit: 'connections-hit',
  selected: 'connections-selected',
  links: 'connections-links',
  pipeCasing: 'connections-pipe-casing',
  pipeFill: 'connections-pipe-fill',
  pipeSheen: 'connections-pipe-sheen',
  arrows: 'connections-arrows',
  models: 'node-models',
} as const;
const ARROW_IMAGE: Record<MapConnectionKind, string> = { pipeline: 'flow-arrow-pipe', link: 'flow-arrow-link' };

const MAP_LOCALE: Record<string, string> = {
  'CooperativeGesturesHandler.WindowsHelpText': 'Usá Ctrl + rueda para acercar o alejar el mapa',
  'CooperativeGesturesHandler.MacHelpText': 'Usá ⌘ + rueda para acercar o alejar el mapa',
  'CooperativeGesturesHandler.MobileHelpText': 'Usá dos dedos para mover el mapa',
  'Map.Title': 'Mapa',
  'Marker.Title': 'Marcador del mapa',
  'NavigationControl.ResetBearing': 'Arrastrá para rotar el mapa; hacé clic para volver al norte',
  'NavigationControl.ZoomIn': 'Acercar',
  'NavigationControl.ZoomOut': 'Alejar',
  'AttributionControl.ToggleAttribution': 'Mostrar u ocultar la atribución',
  'AttributionControl.MapFeedback': 'Comentarios sobre el mapa',
};

/**
 * Basemap from OpenStreetMap raster tiles — no API key required. It is muted to a grey, simplified look with the
 * raster layer's own paint (not a filter on the whole canvas), so the coloured pipelines, links and 3D models drawn on
 * the same canvas keep their colours.
 */
const MAP_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    basemap: {
      type: 'raster',
      tiles: [
        'https://a.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://b.tile.openstreetmap.org/{z}/{x}/{y}.png',
        'https://c.tile.openstreetmap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }],
};

/** The basemap's paint per theme: greyscale, and inverted (brightness min above max) in the dark theme. */
type BasemapPaint = Record<'raster-saturation' | 'raster-contrast' | 'raster-brightness-min' | 'raster-brightness-max', number>;
const BASEMAP_PAINT: Record<ResolvedTheme, BasemapPaint> = {
  light: { 'raster-saturation': -1, 'raster-contrast': -0.08, 'raster-brightness-min': 0.06, 'raster-brightness-max': 1 },
  dark: { 'raster-saturation': -1, 'raster-contrast': -0.05, 'raster-brightness-min': 0.72, 'raster-brightness-max': 0.1 },
};

/** Initial view: centred on Argentina, until the version's nodes are fitted. */
const INITIAL_CENTER: [number, number] = [-64, -38];
const INITIAL_ZOOM = 4;
/** The first view frames every placed node without zooming in further than this. */
const FIT_MAX_ZOOM = 9;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** A chevron pointing along the line (MapLibre turns line icons to the line's direction), drawn at 2×. */
function arrowImage(color: string): ImageData | null {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 24;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(8, 5);
  ctx.lineTo(16, 12);
  ctx.lineTo(8, 19);
  ctx.stroke();
  return ctx.getImageData(0, 0, 24, 24);
}

/** The size and anchor offset of the invisible marker over a 3D model, from the camera's tilt and zoom. */
function modelHitBox(pitchDegrees: number, zoom: number) {
  const pitch = (pitchDegrees * Math.PI) / 180;
  const footprint = modelFootprintPx(zoom);
  const depth = footprint * Math.cos(pitch);
  return {
    width: Math.round(footprint * 1.15),
    height: Math.round(depth + footprint * MODEL_MAX_HEIGHT * Math.sin(pitch)),
    offset: [0, Math.round(depth / 2)] as [number, number],
  };
}

interface MarkerEntry {
  marker: maplibregl.Marker;
  element: HTMLElement;
}

/**
 * The "map" view: the version's nodes at their real-world position on a MapLibre map, with the diagram's actions.
 *
 * - **2D** (flat map): each node is a badge with its type's icon in its group colour — round for a facility, a diamond
 *   for the pipeline network — and its name once zoomed in.
 * - **3D** (globe, tilted): each node is a small 3D model of its asset (`nodeModels`, drawn by `NodeModelsLayer`);
 *   an invisible marker over it takes clicks, drags and the keyboard focus.
 * - Connections that are part of the pipeline network (they start or end at a pipeline or a pipeline junction) are
 *   drawn as a thick pipe; every other connection as a thin dashed line. Both carry arrows in the direction of the flow
 *   and follow the Earth's curvature (great circles).
 *
 * Click selects (a node or a connection), double click edits a node or asks to remove a connection, double click on
 * the empty map creates a node there, Suprimir asks to delete, dragging a marker moves its node, and clicking the
 * map places a selected node that has no position yet.
 */
export function MapView({
  diagram,
  embedded = false,
  projection,
  selectedNodeId,
  onSelectNode,
  onMoveGeo,
  onEditNode,
  onRequestDelete,
  onCreateAt,
  connecting = false,
  canEdit = false,
  canEditConnections = false,
  rightInset = 0,
  centerRef,
}: MapViewProps) {
  const { resolved } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const modelsRef = useRef<NodeModelsLayer | null>(null);
  const markersRef = useRef<Map<string, MarkerEntry>>(new Map());
  const loadedRef = useRef(false);

  const [portals, setPortals] = useState<Array<{ id: string; element: HTMLElement }>>([]);
  const [zoom, setZoom] = useState(INITIAL_ZOOM);
  const [pitch, setPitch] = useState(0);
  const [modelsFailed, setModelsFailed] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  // A narrow map (the top row on two lines) shows the key's button as an icon only.
  const [narrow, setNarrow] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null);
  const [selectedConnection, setSelectedConnection] = useState<{ id: string; lngLat: LngLat } | null>(null);
  // Bumped while a connection's card is open, so it follows the map when it moves.
  const [, setCameraTick] = useState(0);

  const modelView = projection === 'globe' && !modelsFailed;

  // Keep the latest callbacks/state in refs so the map's own listeners (bound
  // once) always see current values without re-initialising the map.
  const themeRef = useRef(resolved);
  const selectedRef = useRef(selectedNodeId);
  const onMoveGeoRef = useRef(onMoveGeo);
  const onSelectRef = useRef(onSelectNode);
  const onEditRef = useRef(onEditNode);
  const onRequestDeleteRef = useRef(onRequestDelete);
  const onCreateAtRef = useRef(onCreateAt);
  const diagramRef = useRef(diagram);
  const canEditRef = useRef(canEdit);
  const canEditConnectionsRef = useRef(canEditConnections);
  const rightInsetRef = useRef(rightInset);
  const modelViewRef = useRef(modelView);
  rightInsetRef.current = rightInset;
  themeRef.current = resolved;
  selectedRef.current = selectedNodeId;
  onMoveGeoRef.current = onMoveGeo;
  onSelectRef.current = onSelectNode;
  onEditRef.current = onEditNode;
  onRequestDeleteRef.current = onRequestDelete;
  onCreateAtRef.current = onCreateAt;
  diagramRef.current = diagram;
  canEditRef.current = canEdit;
  canEditConnectionsRef.current = canEditConnections;
  modelViewRef.current = modelView;

  // Initialise the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const markers = markersRef.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      cooperativeGestures: embedded,
      center: INITIAL_CENTER,
      zoom: INITIAL_ZOOM,
      locale: MAP_LOCALE,
      // Compact (an «i» button) at every width: expanded, it would run into the projection switch in the
      // bottom middle once the docked panel narrows the map.
      attributionControl: { compact: true },
      // A double click on the empty map creates a node (or zooms, for who may not edit): decided in the handler.
      doubleClickZoom: false,
    });
    mapRef.current = map;
    // Bottom left, like the diagram's zoom: the top row holds the canvas tools, the bottom middle the projection.
    map.addControl(new maplibregl.NavigationControl(), CANVAS_CONTROL_SLOTS.mapZoom);
    // The flat map stays flat: no tilt or rotation until the 3D view.
    map.dragRotate.disable();
    map.touchZoomRotate.disableRotation();

    // The node panel opening or closing changes the map's width: resize it
    // right away and keep the selected marker in view.
    let width = containerRef.current.clientWidth;
    const container = containerRef.current;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (container.clientWidth === width) return;
      width = container.clientWidth;
      map.resize();
      revealSelected();
      setNarrow(toolsStacked(width));
    });
    observer?.observe(container);
    setNarrow(toolsStacked(width));

    // MapLibre opens the compact attribution until the first drag; folded to its «i» from the start, it never covers
    // the bottom row (2D/3D and «Agregar nodo») on a narrow map.
    const foldAttribution = () =>
      container.querySelector('.maplibregl-ctrl-attrib.maplibregl-compact')?.classList.remove('maplibregl-compact-show');
    map.once('idle', foldAttribution);

    map.on('load', () => {
      loadedRef.current = true;
      foldAttribution();
      addConnectionLayers(map);
      const models = new NodeModelsLayer(LAYER.models, () => setModelsFailed(true));
      models.setEnabled(modelViewRef.current);
      modelsRef.current = models;
      map.addLayer(models);
      applyTheme();
      fitToNodes();
      syncMarkers();
      syncConnections();
    });

    map.on('zoomend', () => setZoom(map.getZoom()));
    map.on('pitchend', () => setPitch(map.getPitch()));
    map.on('move', () => setCameraTick((tick) => tick + 1));

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const hit = connectionAt(e.point);
      if (hit) {
        setSelectedConnection({ id: hit, lngLat: [e.lngLat.lng, e.lngLat.lat] });
        return;
      }
      setSelectedConnection(null);
      // A selected node that has no position yet is placed where the map is clicked.
      const selectedId = selectedRef.current;
      if (canEditRef.current && selectedId) {
        const node = diagramRef.current.nodes.find((n) => n.id === selectedId);
        if (node && nodeLngLat(node) === null) {
          onMoveGeoRef.current(selectedId, e.lngLat.lng, e.lngLat.lat);
          return;
        }
      }
      // Like a click on the diagram's empty canvas: nothing selected any more.
      if (selectedId) onSelectRef.current(null);
    });

    map.on('dblclick', (e: maplibregl.MapMouseEvent) => {
      const hit = connectionAt(e.point);
      if (hit) {
        if (canEditConnectionsRef.current) onRequestDeleteRef.current?.({ nodeIds: [], connectionIds: [hit] });
        return;
      }
      if (canEditRef.current && onCreateAtRef.current) {
        onCreateAtRef.current(e.lngLat.lng, e.lngLat.lat);
        return;
      }
      map.easeTo({ zoom: map.getZoom() + 1, center: e.lngLat, duration: prefersReducedMotion() ? 0 : 300 });
    });

    map.on('mousemove', LAYER.hit, (e) => {
      const feature = e.features?.[0];
      if (!feature) return;
      map.getCanvas().style.cursor = 'pointer';
      const props = feature.properties as { kind: MapConnectionKind; from: string; to: string };
      setHover({ x: e.point.x, y: e.point.y, text: connectionDescription(props.kind, props.from, props.to) });
    });
    map.on('mouseleave', LAYER.hit, () => {
      map.getCanvas().style.cursor = '';
      setHover(null);
    });

    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      modelsRef.current = null;
      loadedRef.current = false;
      markers.clear();
    };
    // Bound once; every value they need is read through a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** The id of the connection under a screen point, if any. */
  function connectionAt(point: maplibregl.PointLike): string | null {
    const map = mapRef.current;
    if (!map || !loadedRef.current || !map.getLayer(LAYER.hit)) return null;
    const feature = map.queryRenderedFeatures(point, { layers: [LAYER.hit] })[0];
    const id = feature?.properties?.id;
    return typeof id === 'string' ? id : null;
  }

  function addConnectionLayers(map: maplibregl.Map) {
    map.addSource(CONNECTIONS_SOURCE, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
    const isPipe: maplibregl.FilterSpecification = ['==', ['get', 'kind'], 'pipeline'];
    const faded = (value: number): maplibregl.ExpressionSpecification => ['case', ['get', 'removed'], value * 0.4, value];
    // Invisible and wide: what the pointer hits, for clicks, double clicks and the tooltip.
    map.addLayer({
      id: LAYER.hit,
      type: 'line',
      source: CONNECTIONS_SOURCE,
      layout: round,
      paint: { 'line-width': 18, 'line-opacity': 0 },
    });
    map.addLayer({
      id: LAYER.selected,
      type: 'line',
      source: CONNECTIONS_SOURCE,
      filter: ['==', ['get', 'id'], ''],
      layout: round,
      paint: { 'line-width': ['match', ['get', 'kind'], 'pipeline', 18, 10], 'line-opacity': 0.9, 'line-blur': 1 },
    });
    map.addLayer({
      id: LAYER.links,
      type: 'line',
      source: CONNECTIONS_SOURCE,
      filter: ['!', isPipe],
      layout: round,
      paint: { 'line-width': 2, 'line-dasharray': [2, 1.5], 'line-opacity': faded(1) },
    });
    map.addLayer({
      id: LAYER.pipeCasing,
      type: 'line',
      source: CONNECTIONS_SOURCE,
      filter: isPipe,
      layout: round,
      paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 6, 8, 10, 14, 15], 'line-opacity': faded(1) },
    });
    map.addLayer({
      id: LAYER.pipeFill,
      type: 'line',
      source: CONNECTIONS_SOURCE,
      filter: isPipe,
      layout: round,
      paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 3.5, 8, 6.5, 14, 10], 'line-opacity': faded(1) },
    });
    map.addLayer({
      id: LAYER.pipeSheen,
      type: 'line',
      source: CONNECTIONS_SOURCE,
      filter: isPipe,
      layout: round,
      paint: {
        'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.8, 14, 2],
        'line-offset': ['interpolate', ['linear'], ['zoom'], 2, -0.8, 8, -1.5, 14, -2.5],
        'line-opacity': faded(0.55),
      },
    });
    map.addLayer({
      id: LAYER.arrows,
      type: 'symbol',
      source: CONNECTIONS_SOURCE,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 90,
        'icon-image': ['match', ['get', 'kind'], 'pipeline', ARROW_IMAGE.pipeline, ARROW_IMAGE.link],
        'icon-size': ['match', ['get', 'kind'], 'pipeline', 0.8, 1],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-rotation-alignment': 'map',
        'icon-pitch-alignment': 'map',
      },
      paint: { 'icon-opacity': faded(1) },
    });
  }

  /** Colours of the basemap, the lines and the arrows for the current theme. */
  function applyTheme() {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const theme = themeRef.current;
    const palette = MAP_PALETTE[theme];
    for (const [property, value] of Object.entries(BASEMAP_PAINT[theme]) as [keyof BasemapPaint, number][]) {
      map.setPaintProperty('basemap', property, value);
    }
    map.setPaintProperty(LAYER.selected, 'line-color', palette.selection);
    map.setPaintProperty(LAYER.links, 'line-color', palette.link);
    map.setPaintProperty(LAYER.pipeCasing, 'line-color', palette.pipeCasing);
    map.setPaintProperty(LAYER.pipeFill, 'line-color', groupColor(theme, 'transport'));
    map.setPaintProperty(LAYER.pipeSheen, 'line-color', palette.pipeSheen);
    const images: Record<MapConnectionKind, string> = { pipeline: palette.pipeSheen, link: palette.link };
    for (const kind of ['pipeline', 'link'] as const) {
      const image = arrowImage(images[kind]);
      if (!image) continue;
      if (map.hasImage(ARROW_IMAGE[kind])) map.updateImage(ARROW_IMAGE[kind], image);
      else map.addImage(ARROW_IMAGE[kind], image, { pixelRatio: 2 });
    }
    syncModels();
  }

  /** The padding that keeps every placed node clear of the controls and the docked panel. */
  function fitPadding(): number | { top: number; bottom: number; left: number; right: number } {
    const container = containerRef.current;
    if (!container) return 0;
    // The embedded example has no editor toolbar above or below the map.
    if (embedded) return { top: 64, bottom: 92, left: 42, right: 42 };
    const area = revealArea({ width: container.clientWidth, height: container.clientHeight }, rightInsetRef.current);
    const padding = {
      top: area.top + MARKER_SIZE.height,
      bottom: container.clientHeight - area.bottom + MARKER_SIZE.height,
      left: area.left + MARKER_SIZE.width,
      right: container.clientWidth - area.right + MARKER_SIZE.width,
    };
    const fits = container.clientWidth > padding.left + padding.right && container.clientHeight > padding.top + padding.bottom;
    return fits ? padding : 0;
  }

  /** On opening, frames every placed node (the map is keyed by version, so once per version). */
  function fitToNodes() {
    const map = mapRef.current;
    const bounds = nodeBounds(diagramRef.current.nodes);
    if (!map || !containerRef.current || !bounds) return;
    map.fitBounds(bounds, { padding: fitPadding(), maxZoom: FIT_MAX_ZOOM, duration: 0 });
    setZoom(map.getZoom());
  }

  /**
   * Where the 3D view opens: over the placed nodes, pulled back from the framing of the 2D view so the globe's
   * curvature and the whole chain read at once (see `globeEntryZoom`). Without placed nodes the camera stays put.
   */
  function globeCamera(): { center?: maplibregl.LngLat; zoom?: number } {
    const map = mapRef.current;
    const bounds = nodeBounds(diagramRef.current.nodes);
    if (!map || !bounds) return {};
    const camera = map.cameraForBounds(bounds, { padding: fitPadding(), maxZoom: FIT_MAX_ZOOM });
    if (!camera) return {};
    return { center: camera.center as maplibregl.LngLat, zoom: embedded ? (camera.zoom ?? map.getZoom()) - 0.12 : globeEntryZoom(camera.zoom ?? map.getZoom()) };
  }

  // Projection: the flat 2D map or the tilted globe with the 3D models.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      map.setProjection({ type: projection });
      const globe = projection === 'globe';
      modelsRef.current?.setEnabled(globe);
      const duration = prefersReducedMotion() ? 0 : 700;
      if (globe) {
        map.dragRotate.enable();
        map.touchZoomRotate.enableRotation();
        if (embedded) map.easeTo({ ...globeCamera(), pitch: 42, bearing: 0, duration });
        else map.easeTo({ ...globeCamera(), pitch: GLOBE_PITCH, bearing: 0, duration });
      } else {
        map.dragRotate.disable();
        map.touchZoomRotate.disableRotation();
        map.easeTo({ pitch: 0, bearing: 0, duration });
        if (embedded) fitToNodes();
      }
    };
    if (loadedRef.current) apply();
    else map.once('load', apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projection]);

  // The marker of each node changes shape between the flat badge and the invisible area over a model.
  useEffect(() => {
    if (!loadedRef.current) return;
    for (const { marker } of markersRef.current.values()) marker.remove();
    markersRef.current.clear();
    syncMarkers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelView]);

  // Re-render markers, models and connection lines whenever the diagram changes.
  useEffect(() => {
    if (!loadedRef.current) return;
    syncMarkers();
    syncConnections();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagram, selectedNodeId, canEdit]);

  useEffect(() => {
    if (loadedRef.current) revealSelected();
  }, [selectedNodeId]);

  useEffect(() => {
    applyTheme();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolved]);

  // The invisible area over each model follows the camera's tilt and zoom.
  useEffect(() => {
    if (!modelView) return;
    const box = modelHitBox(pitch, zoom);
    for (const { marker, element } of markersRef.current.values()) {
      element.style.width = `${box.width}px`;
      element.style.height = `${box.height}px`;
      marker.setOffset(box.offset);
    }
  }, [pitch, zoom, modelView]);

  // The selected connection is highlighted on the map.
  const selectedConnectionId = selectedConnection && findConnection(diagram, selectedConnection.id) ? selectedConnection.id : null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current || !map.getLayer(LAYER.selected)) return;
    map.setFilter(LAYER.selected, ['==', ['get', 'id'], selectedConnectionId ?? '']);
  }, [selectedConnectionId]);

  // While connecting, the pointer says that the next click picks a target.
  useEffect(() => {
    const map = mapRef.current;
    if (map) map.getCanvas().style.cursor = connecting ? 'crosshair' : '';
  }, [connecting]);

  // «Agregar nodo» on the map: the new node goes in the middle of what is visible.
  useEffect(() => {
    if (!centerRef) return;
    centerRef.current = () => {
      const map = mapRef.current;
      const container = containerRef.current;
      if (!map || !container) return null;
      const area = revealArea({ width: container.clientWidth, height: container.clientHeight }, rightInsetRef.current);
      const center = areaCenter(area);
      const lngLat = map.unproject([center.x, center.y]);
      return [lngLat.lng, lngLat.lat];
    };
    return () => {
      centerRef.current = null;
    };
  }, [centerRef]);

  /** Pans as little as needed so the selected node's marker is clear of the tools and the map's edges. */
  function revealSelected() {
    const map = mapRef.current;
    const container = containerRef.current;
    const point = nodeLngLat(diagramRef.current.nodes.find((n) => n.id === selectedRef.current));
    if (!map || !container || !point) return;
    const tip = map.project(point);
    const target = { x: tip.x - MARKER_SIZE.width / 2, y: tip.y - MARKER_SIZE.height / 2, ...MARKER_SIZE };
    const area = revealArea({ width: container.clientWidth, height: container.clientHeight }, rightInsetRef.current);
    const offset = revealOffset(target, area);
    if (offset.x || offset.y) map.panBy([-offset.x, -offset.y], { duration: 0 });
  }

  function createMarker(nodeId: string): MarkerEntry {
    const element = document.createElement('div');
    element.dataset.nodeId = nodeId;
    element.tabIndex = 0;
    element.setAttribute('role', 'button');
    element.className =
      'cursor-pointer rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus';
    element.addEventListener('click', (ev: MouseEvent) => {
      ev.stopPropagation();
      setSelectedConnection(null);
      onSelectRef.current(nodeId);
    });
    element.addEventListener('dblclick', (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
      onEditRef.current?.(nodeId);
    });
    element.addEventListener('keydown', (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        onSelectRef.current(nodeId);
      } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && canEditRef.current) {
        ev.preventDefault();
        ev.stopPropagation();
        onRequestDeleteRef.current?.({ nodeIds: [nodeId], connectionIds: [] });
      }
    });
    const model = modelViewRef.current;
    const box = modelHitBox(mapRef.current?.getPitch() ?? 0, mapRef.current?.getZoom() ?? INITIAL_ZOOM);
    if (model) {
      element.style.width = `${box.width}px`;
      element.style.height = `${box.height}px`;
    }
    const marker = new maplibregl.Marker({
      element,
      anchor: model ? 'bottom' : 'center',
      offset: model ? box.offset : [0, 0],
      draggable: canEditRef.current,
    });
    marker.on('dragend', () => {
      if (!canEditRef.current) return;
      const ll = marker.getLngLat();
      onMoveGeoRef.current(nodeId, ll.lng, ll.lat);
    });
    return { marker, element };
  }

  function syncMarkers() {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const seen = new Set<string>();
    let changed = false;

    for (const node of diagramRef.current.nodes) {
      const point = nodeLngLat(node);
      if (!point) continue;
      seen.add(node.id);
      let entry = markers.get(node.id);
      if (!entry) {
        entry = createMarker(node.id);
        entry.marker.setLngLat(point).addTo(map);
        markers.set(node.id, entry);
        changed = true;
      } else {
        entry.marker.setLngLat(point);
      }
      entry.marker.setDraggable(canEditRef.current);
      const removed = node.state === 'REMOVED' ? ', eliminado' : '';
      entry.element.setAttribute('aria-label', `${node.name}, ${nodeTypeLabel(node.type.nodeType)}${removed}`);
      entry.element.title = `${node.name} · ${nodeTypeLabel(node.type.nodeType)}`;
      if (node.id === selectedRef.current) entry.element.setAttribute('aria-current', 'true');
      else entry.element.removeAttribute('aria-current');
    }

    // Remove markers for nodes that no longer have a position / were deleted.
    for (const [id, entry] of markers) {
      if (!seen.has(id)) {
        entry.marker.remove();
        markers.delete(id);
        changed = true;
      }
    }
    if (changed) setPortals([...markers].map(([id, entry]) => ({ id, element: entry.element })));
    syncModels();
  }

  /** What the 3D layer draws: every placed node, in its group colour. */
  function syncModels() {
    const models = modelsRef.current;
    if (!models) return;
    const theme = themeRef.current;
    const instances: ModelInstance[] = [];
    for (const node of diagramRef.current.nodes) {
      const lngLat = nodeLngLat(node);
      if (!lngLat) continue;
      instances.push({
        id: node.id,
        type: node.type.nodeType,
        lngLat,
        color: hexToRgb(verticalColor(theme, node.type.vertical)),
        selected: node.id === selectedRef.current,
        faded: node.state === 'REMOVED',
      });
    }
    models.setInstances(instances);
  }

  function syncConnections() {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const source = map.getSource(CONNECTIONS_SOURCE) as maplibregl.GeoJSONSource | undefined;
    source?.setData(connectionFeatures(diagramRef.current) as unknown as Parameters<maplibregl.GeoJSONSource['setData']>[0]);
  }

  // Suprimir removes the selected connection (after the page's confirmation); Escape lets it go.
  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (!selectedConnectionId) return;
    if (event.key === 'Escape') {
      setSelectedConnection(null);
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && canEditConnections) {
      event.preventDefault();
      onRequestDelete?.({ nodeIds: [], connectionIds: [selectedConnectionId] });
    }
  }

  const byId = useMemo(() => new Map(diagram.nodes.map((node) => [node.id, node])), [diagram.nodes]);
  const unplaced = useMemo(() => unplacedNodes(diagram.nodes), [diagram.nodes]);
  const palette = MAP_PALETTE[resolved];

  const connectionCard = (() => {
    const map = mapRef.current;
    const connection = selectedConnectionId ? findConnection(diagram, selectedConnectionId) : null;
    if (!map || !connection || !selectedConnection) return null;
    const from = byId.get(connection.fromNodeId);
    const to = byId.get(connection.toNodeId);
    if (!from || !to) return null;
    const kind = connectionKind(from.type.nodeType, to.type.nodeType);
    const point = map.project(selectedConnection.lngLat);
    return (
      <div
        role="group"
        aria-label={connectionDescription(kind, from.name, to.name)}
        className="pointer-events-auto absolute z-20 w-64 -translate-x-1/2 rounded-card border border-ink-100 bg-surface p-3 text-sm text-ink-700 shadow-float"
        style={{ left: point.x, top: point.y + 14 }}
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">
          {kind === 'pipeline' ? 'Gasoducto' : 'Conexión'}
        </p>
        <p className="mt-1 font-medium text-ink-800">
          {from.name} → {to.name}
        </p>
        <div className="mt-2 flex justify-end gap-2">
          {canEditConnections && (
            <button
              type="button"
              onClick={() => onRequestDelete?.({ nodeIds: [], connectionIds: [connection.id] })}
              className="rounded-control px-2 py-1 text-sm font-semibold text-danger-700 hover:bg-danger-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
            >
              Quitar conexión
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedConnection(null)}
            className="rounded-control px-2 py-1 text-sm font-semibold text-ink-700 hover:bg-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            Cerrar
          </button>
        </div>
      </div>
    );
  })();

  return (
    <div className="relative h-full w-full" onKeyDown={onKeyDown}>
      <div ref={containerRef} className="h-full w-full" />

      {portals.map(({ id, element }) => {
        const node = byId.get(id);
        if (!node) return null;
        const selected = id === selectedNodeId;
        return createPortal(
          <MapMarker
            node={node}
            color={verticalColor(resolved, node.type.vertical)}
            selected={selected}
            showLabel={selected || zoom >= LABEL_MIN_ZOOM}
            variant={modelView ? 'model' : 'flat'}
            ringColor={palette.markerRing}
          />,
          element,
          id,
        );
      })}

      {hover && !selectedConnectionId && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-20 whitespace-nowrap rounded-control bg-fill-neutral-strong px-2 py-1 text-xs font-medium text-on-accent shadow-float"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          {hover.text}
        </div>
      )}

      {connectionCard}

      {/* The key, at the bottom right: above MapLibre's attribution (which opens to the left along the bottom edge)
          and left of a panel floating over the map. */}
      <div className="pointer-events-none absolute z-20 flex max-h-[70%] justify-end" style={{ right: rightInset + 12, bottom: 44 }}>
        <MapLegend
          theme={resolved}
          open={legendOpen}
          onOpenChange={setLegendOpen}
          unplaced={unplaced}
          canEdit={canEdit}
          onSelectNode={(id) => onSelectNode(id)}
          selectedNodeId={selectedNodeId}
          iconOnly={narrow}
        />
      </div>
    </div>
  );
}
