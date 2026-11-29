import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import { useTheme, type ResolvedTheme } from '../../hooks/useTheme';
import type { Diagram } from '../../types/diagram';
import { verticalColor } from './nodeCatalog';
import { CANVAS_CONTROL_SLOTS, revealArea, revealOffset } from './canvasLayout';

interface MapViewProps {
  diagram: Diagram;
  projection: 'mercator' | 'globe';
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  /** Persist a node's real-world position (marker drag or placing an unplaced node). */
  onMoveGeo: (nodeId: string, longitude: number, latitude: number) => void;
  /** Markers can be dragged only with edit permission. Deny by default. */
  canEdit?: boolean;
  /** Width covered at the right by a node panel floating over the map (0 when it is docked or closed). */
  rightInset?: number;
}

/** MapLibre's default marker: 27×41px, its tip on the point. */
const MARKER_SIZE = { width: 27, height: 41 };

const CONNECTIONS_SOURCE = 'diagram-connections';

/**
 * Basemap from OpenStreetMap raster tiles — no API key required. A grayscale
 * canvas filter (applied on load) mutes it into a clean, simplified look while
 * leaving the coloured node markers untouched.
 */
const MAP_LOCALE: Record<string, string> = {
  'Map.Title': 'Mapa',
  'Marker.Title': 'Marcador del mapa',
  'NavigationControl.ResetBearing': 'Arrastrá para rotar el mapa; hacé clic para volver al norte',
  'NavigationControl.ZoomIn': 'Acercar',
  'NavigationControl.ZoomOut': 'Alejar',
  'AttributionControl.ToggleAttribution': 'Mostrar u ocultar la atribución',
  'AttributionControl.MapFeedback': 'Comentarios sobre el mapa',
};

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

/** Muted, simplified look for the raster basemap (does not touch the markers). */
const CANVAS_FILTER: Record<ResolvedTheme, string> = {
  light: 'grayscale(1) brightness(1.07) contrast(0.92)',
  dark: 'grayscale(1) invert(0.9) brightness(0.82) contrast(0.95)',
};

const MARKER_OUTLINE: Record<ResolvedTheme, string> = {
  light: '#23262b',
  dark: '#eef2f6',
};

/** Initial view: centred on Argentina. */
const INITIAL_CENTER: [number, number] = [-64, -38];
const INITIAL_ZOOM = 4;

/**
 * The "map" view: nodes are placed at their real-world position on a MapLibre
 * map that can render flat (mercator) or as a globe. Markers are draggable to
 * reposition a node; clicking the map places the currently selected node when it
 * has no position yet; connections are drawn as lines between placed endpoints.
 */
export function MapView({
  diagram,
  projection,
  selectedNodeId,
  onSelectNode,
  onMoveGeo,
  canEdit = false,
  rightInset = 0,
}: MapViewProps) {
  const { resolved } = useTheme();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const loadedRef = useRef(false);

  // Keep the latest callbacks/state in refs so the map's own listeners (bound
  // once) always see current values without re-initialising the map.
  const themeRef = useRef(resolved);
  const selectedRef = useRef(selectedNodeId);
  const onMoveGeoRef = useRef(onMoveGeo);
  const onSelectRef = useRef(onSelectNode);
  const diagramRef = useRef(diagram);
  const canEditRef = useRef(canEdit);
  const rightInsetRef = useRef(rightInset);
  rightInsetRef.current = rightInset;
  themeRef.current = resolved;
  selectedRef.current = selectedNodeId;
  onMoveGeoRef.current = onMoveGeo;
  onSelectRef.current = onSelectNode;
  diagramRef.current = diagram;
  canEditRef.current = canEdit;

  // Initialise the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const markers = markersRef.current;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: MAP_STYLE,
      center: INITIAL_CENTER,
      zoom: INITIAL_ZOOM,
      locale: MAP_LOCALE,
      // Compact (an «i» button) at every width: expanded, it would run into the projection switch in the
      // bottom middle once the docked panel narrows the map.
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    // Bottom left, like the diagram's zoom: the top row holds the canvas tools, the bottom middle the projection.
    map.addControl(new maplibregl.NavigationControl(), CANVAS_CONTROL_SLOTS.mapZoom);

    // The node panel opening or closing changes the map's width: resize it
    // right away and keep the selected marker in view.
    let width = containerRef.current.clientWidth;
    const container = containerRef.current;
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (container.clientWidth === width) return;
      width = container.clientWidth;
      map.resize();
      revealSelected();
    });
    observer?.observe(container);

    map.on('load', () => {
      loadedRef.current = true;
      // Simplify the basemap visually without swapping to a key-gated provider.
      map.getCanvas().style.filter = CANVAS_FILTER[themeRef.current];
      map.addSource(CONNECTIONS_SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      map.addLayer({
        id: CONNECTIONS_SOURCE,
        type: 'line',
        source: CONNECTIONS_SOURCE,
        paint: { 'line-color': '#2c2f36', 'line-width': 2 },
      });
      syncMarkers();
      syncConnections();
    });

    // Click on empty map: place the selected node if it has no position yet.
    map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (!canEditRef.current) return;
      const selectedId = selectedRef.current;
      if (!selectedId) return;
      const node = diagramRef.current.nodes.find((n) => n.id === selectedId);
      const geo = node?.graphData?.geographicalPosition;
      if (node && (!geo || geo.longitude == null || geo.latitude == null)) {
        onMoveGeoRef.current(selectedId, e.lngLat.lng, e.lngLat.lat);
      }
    });

    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      loadedRef.current = false;
      markers.clear();
    };
  }, []);

  // Projection (flat vs globe).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      // setProjection is available on recent MapLibre; guard defensively.
      const anyMap = map as unknown as { setProjection?: (p: { type: string }) => void };
      anyMap.setProjection?.({ type: projection });
    };
    if (loadedRef.current) apply();
    else map.once('load', apply);
  }, [projection]);

  // Re-render markers and connection lines whenever the diagram changes.
  useEffect(() => {
    if (!loadedRef.current) return;
    syncMarkers();
    syncConnections();
  }, [diagram, selectedNodeId, canEdit]);

  useEffect(() => {
    if (loadedRef.current) revealSelected();
  }, [selectedNodeId]);

  /** Pans as little as needed so the selected node's marker is clear of the tools and the map's edges. */
  function revealSelected() {
    const map = mapRef.current;
    const container = containerRef.current;
    const geo = diagramRef.current.nodes.find((n) => n.id === selectedRef.current)?.graphData?.geographicalPosition;
    if (!map || !container || !geo || geo.longitude == null || geo.latitude == null) return;
    const tip = map.project([geo.longitude, geo.latitude]);
    const target = { x: tip.x - MARKER_SIZE.width / 2, y: tip.y - MARKER_SIZE.height, ...MARKER_SIZE };
    const area = revealArea({ width: container.clientWidth, height: container.clientHeight }, rightInsetRef.current);
    const offset = revealOffset(target, area);
    if (offset.x || offset.y) map.panBy([-offset.x, -offset.y], { duration: 0 });
  }

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    map.getCanvas().style.filter = CANVAS_FILTER[resolved];
    for (const [id, marker] of markersRef.current) {
      marker.remove();
      markersRef.current.delete(id);
    }
    syncMarkers();
  }, [resolved]);

  function syncMarkers() {
    const map = mapRef.current;
    if (!map) return;
    const markers = markersRef.current;
    const seen = new Set<string>();

    for (const node of diagramRef.current.nodes) {
      const geo = node.graphData?.geographicalPosition;
      if (!geo || geo.longitude == null || geo.latitude == null) continue;
      seen.add(node.id);
      let marker = markers.get(node.id);
      const color = verticalColor(themeRef.current, node.type.vertical);
      if (!marker) {
        marker = new maplibregl.Marker({ draggable: canEditRef.current, color });
        marker.setLngLat([geo.longitude, geo.latitude]).addTo(map);
        marker.getElement().style.cursor = 'pointer';
        // Lets the page give the focus back to this node's marker when a node form closes.
        marker.getElement().dataset.nodeId = node.id;
        if (!marker.getElement().hasAttribute('tabindex')) marker.getElement().tabIndex = -1;
        marker.getElement().addEventListener('click', (ev: MouseEvent) => {
          ev.stopPropagation();
          onSelectRef.current(node.id);
        });
        marker.on('dragend', () => {
          if (!canEditRef.current) return;
          const ll = marker!.getLngLat();
          onMoveGeoRef.current(node.id, ll.lng, ll.lat);
        });
        markers.set(node.id, marker);
      } else {
        marker.setLngLat([geo.longitude, geo.latitude]);
        marker.getElement().style.color = color;
      }
      marker.setDraggable(canEditRef.current);
      const el = marker.getElement();
      el.style.outline =
        node.id === selectedRef.current
          ? `3px solid ${MARKER_OUTLINE[themeRef.current]}`
          : 'none';
    }

    // Remove markers for nodes that no longer have a position / were deleted.
    for (const [id, marker] of markers) {
      if (!seen.has(id)) {
        marker.remove();
        markers.delete(id);
      }
    }
  }

  function syncConnections() {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const source = map.getSource(CONNECTIONS_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (!source) return;
    const byId = new Map(diagramRef.current.nodes.map((n) => [n.id, n]));
    const features = diagramRef.current.connections
      .map((c) => {
        const from = byId.get(c.fromNodeId)?.graphData?.geographicalPosition;
        const to = byId.get(c.toNodeId)?.graphData?.geographicalPosition;
        if (!from || !to) return null;
        if (
          from.longitude == null ||
          from.latitude == null ||
          to.longitude == null ||
          to.latitude == null
        ) {
          return null;
        }
        return {
          type: 'Feature' as const,
          geometry: {
            type: 'LineString' as const,
            coordinates: [
              [from.longitude, from.latitude],
              [to.longitude, to.latitude],
            ] as number[][],
          },
          properties: {},
        };
      })
      .filter((f): f is NonNullable<typeof f> => f !== null);
    source.setData({ type: 'FeatureCollection', features });
  }

  return <div ref={containerRef} className="h-full w-full" />;
}
