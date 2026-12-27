import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Map, {
  Layer,
  NavigationControl,
  Popup,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
} from 'react-map-gl/maplibre';
import maplibregl from 'maplibre-gl';
import { Box, Compass, Layers, LocateFixed, MapPin, X } from 'lucide-react';
import type {
  BasemapStyleId,
  Checkpoint,
  CorridorHeatmap,
  GeoLocation,
  HeatmapMetric,
  RouteOption,
  TruckTypeId,
} from '../types/routing';
import { formatShortDateTime, HEATMAP_META, RISK_META, wmoWeatherLabel } from '../utils/risk';
import {
  buildTruckSpriteImageData,
  computeRigStabilityStatus,
  getTruckProfile,
  TRUCK_PROFILES,
} from '../utils/trucks';

interface RouteMapProps {
  origin: GeoLocation | null;
  destination: GeoLocation | null;
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  corridorHeatmap: CorridorHeatmap | null;
  forecastHour: number;
  heatmapMetric: HeatmapMetric;
  showHeatmap: boolean;
  selectedCheckpoint: Checkpoint | null;
  onSelectCheckpoint: (cp: Checkpoint | null) => void;
  truckType: TruckTypeId;
  loadWeightLbs: number;
  syncTruckCamera: boolean;
  onToggleSyncTruckCamera: () => void;
  onPickMapPoint?: (kind: 'origin' | 'destination', loc: GeoLocation) => void;
}

const FALLBACK_SATELLITE_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    'esri-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Esri, Maxar, Earthstar Geographics',
    },
    'esri-transport': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'esri-imagery-layer', type: 'raster', source: 'esri-imagery', minzoom: 0, maxzoom: 22 },
    { id: 'esri-transport-layer', type: 'raster', source: 'esri-transport', minzoom: 0, maxzoom: 22 },
  ],
};

let hybridStylePromise: Promise<maplibregl.StyleSpecification> | null = null;

function getHybridSatelliteStyle(): Promise<maplibregl.StyleSpecification> {
  if (!hybridStylePromise) {
    hybridStylePromise = fetch('https://tiles.openfreemap.org/styles/liberty')
      .then((res) => res.json())
      .then((liberty: maplibregl.StyleSpecification) => {
        // Keep roads (styled Google-Hybrid-style over satellite), 3D buildings, waterways, boundaries, and all symbol/POI labels
        const overlayLayers = (liberty.layers ?? [])
          .filter((layer) => {
            const id = String(layer.id);
            if (layer.type === 'symbol') return true;
            if (id === 'building-3d') return true;
            if (id === 'boundary_country' || id === 'boundary_state') return true;
            if (id.startsWith('waterway_')) return true;
            if (
              layer.type === 'line' &&
              (id.startsWith('road_') || id.startsWith('bridge_')) &&
              !id.includes('rail') &&
              !id.includes('path_pedestrian')
            ) {
              return true;
            }
            return false;
          })
          .map((layer) => {
            const id = String(layer.id);
            if (id === 'building-3d') {
              const paint = { ...(layer.paint ?? {}) } as Record<string, unknown>;
              paint['fill-extrusion-color'] = 'rgba(203, 213, 225, 0.9)';
              paint['fill-extrusion-opacity'] = 0.72;
              return { ...layer, minzoom: 13.5, paint } as maplibregl.LayerSpecification;
            }

            if (layer.type === 'symbol') {
              const paint = { ...(layer.paint ?? {}) } as Record<string, unknown>;
              if (!id.includes('shield')) {
                paint['text-color'] = '#ffffff';
                paint['text-halo-color'] = 'rgba(15, 23, 42, 0.94)';
                paint['text-halo-width'] = 1.9;
              }
              return { ...layer, paint } as maplibregl.LayerSpecification;
            }

            if (id.startsWith('waterway_')) {
              const paint = { ...(layer.paint ?? {}) } as Record<string, unknown>;
              paint['line-color'] = 'rgba(56, 189, 248, 0.5)';
              return { ...layer, paint } as maplibregl.LayerSpecification;
            }

            if (id.startsWith('road_') || id.startsWith('bridge_')) {
              const paint = { ...(layer.paint ?? {}) } as Record<string, unknown>;
              if (id.endsWith('_casing')) {
                paint['line-color'] = 'rgba(15, 23, 42, 0.55)';
              } else if (id.includes('motorway')) {
                paint['line-color'] = 'rgba(250, 204, 21, 0.78)';
              } else if (id.includes('trunk_primary') || id.includes('link')) {
                paint['line-color'] = 'rgba(254, 240, 138, 0.74)';
              } else if (id.includes('secondary_tertiary')) {
                paint['line-color'] = 'rgba(203, 213, 225, 0.62)';
              } else {
                paint['line-color'] = 'rgba(156, 163, 175, 0.54)';
              }
              return { ...layer, paint } as maplibregl.LayerSpecification;
            }

            return layer;
          });

        return {
          version: 8,
          sprite: liberty.sprite,
          glyphs: liberty.glyphs,
          sources: {
            'esri-imagery': {
              type: 'raster',
              tiles: [
                'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
              ],
              tileSize: 256,
              maxzoom: 19,
              attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics · Labels &copy; OpenFreeMap',
            },
            ...(liberty.sources ?? {}),
          },
          layers: [
            {
              id: 'esri-imagery-layer',
              type: 'raster',
              source: 'esri-imagery',
              minzoom: 0,
              maxzoom: 22,
            },
            ...overlayLayers,
          ],
        } as maplibregl.StyleSpecification;
      })
      .catch(() => FALLBACK_SATELLITE_STYLE);
  }
  return hybridStylePromise;
}

const VECTOR_STYLES: Record<'light' | 'dark', string> = {
  light: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

const TERRAIN_SOURCE_ID = 'terrain-dem';
const TERRAIN_HILLSHADE_LAYER_ID = 'terrain-hillshade';
const DARK_BUILDINGS_LAYER_ID = 'building-3d-dark';
const DEFAULT_3D_PITCH = 50;
const DEFAULT_3D_BEARING = -12;
const TERRAIN_EXAGGERATION = 1.6;

function sync3DMapLayers(
  map: maplibregl.Map,
  enabled: boolean,
  basemap: BasemapStyleId,
): void {
  if (!map.isStyleLoaded()) return;

  if (enabled) {
    if (!map.getSource(TERRAIN_SOURCE_ID)) {
      map.addSource(TERRAIN_SOURCE_ID, {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        tileSize: 256,
        maxzoom: 15,
        encoding: 'terrarium',
        attribution: 'Terrain &copy; AWS Open Data (Terrarium)',
      });
    }

    if (!map.getLayer(TERRAIN_HILLSHADE_LAYER_ID)) {
      const beforeId = map.getLayer('corridor-heatmap-layer')
        ? 'corridor-heatmap-layer'
        : undefined;
      map.addLayer(
        {
          id: TERRAIN_HILLSHADE_LAYER_ID,
          type: 'hillshade',
          source: TERRAIN_SOURCE_ID,
          paint: {
            'hillshade-exaggeration': basemap === 'satellite' ? 0.38 : 0.32,
            'hillshade-shadow-color': basemap === 'light' ? '#475569' : '#020617',
            'hillshade-highlight-color': basemap === 'light' ? '#ffffff' : '#64748b',
            'hillshade-accent-color': basemap === 'light' ? '#94a3b8' : '#1e293b',
          },
        },
        beforeId,
      );
    } else {
      map.setLayoutProperty(TERRAIN_HILLSHADE_LAYER_ID, 'visibility', 'visible');
      map.setPaintProperty(
        TERRAIN_HILLSHADE_LAYER_ID,
        'hillshade-exaggeration',
        basemap === 'satellite' ? 0.38 : 0.32,
      );
    }

    map.setTerrain({ source: TERRAIN_SOURCE_ID, exaggeration: TERRAIN_EXAGGERATION });

    map.setSky(
      basemap === 'light'
        ? {
            'sky-color': '#60a5fa',
            'horizon-color': '#e0f2fe',
            'fog-color': '#e2e8f0',
            'sky-horizon-blend': 0.5,
            'horizon-fog-blend': 0.55,
            'fog-ground-blend': 0.65,
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.7, 10, 0.45, 14, 0.2],
          }
        : {
            'sky-color': '#0b1930',
            'horizon-color': '#1e3a5f',
            'fog-color': '#0f172a',
            'sky-horizon-blend': 0.55,
            'horizon-fog-blend': 0.5,
            'fog-ground-blend': 0.6,
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 10, 0.55, 14, 0.25],
          },
    );

    if (map.getLayer('building-3d')) {
      map.setLayoutProperty('building-3d', 'visibility', 'visible');
    } else if (
      basemap === 'dark' &&
      map.getSource('openmaptiles') &&
      !map.getLayer(DARK_BUILDINGS_LAYER_ID)
    ) {
      const beforeId = map.getLayer('corridor-heatmap-layer')
        ? 'corridor-heatmap-layer'
        : undefined;
      map.addLayer(
        {
          id: DARK_BUILDINGS_LAYER_ID,
          type: 'fill-extrusion',
          source: 'openmaptiles',
          'source-layer': 'building',
          minzoom: 13.5,
          filter: ['!', ['has', 'hide_3d']],
          paint: {
            'fill-extrusion-color': '#334155',
            'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
            'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8],
            'fill-extrusion-opacity': 0.82,
          },
        },
        beforeId,
      );
    } else if (map.getLayer(DARK_BUILDINGS_LAYER_ID)) {
      map.setLayoutProperty(DARK_BUILDINGS_LAYER_ID, 'visibility', 'visible');
    }
  } else {
    map.setTerrain(null);
    map.setSky({ 'atmosphere-blend': 0 });
    if (map.getLayer(TERRAIN_HILLSHADE_LAYER_ID)) {
      map.setLayoutProperty(TERRAIN_HILLSHADE_LAYER_ID, 'visibility', 'none');
    }
    if (map.getLayer('building-3d')) {
      map.setLayoutProperty('building-3d', 'visibility', 'none');
    }
    if (map.getLayer(DARK_BUILDINGS_LAYER_ID)) {
      map.setLayoutProperty(DARK_BUILDINGS_LAYER_ID, 'visibility', 'none');
    }
  }
}

function emptyFC(): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

function approxDistMiles(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const dLat = (lat2 - lat1) * 69.0;
  const dLon = (lon2 - lon1) * 69.0 * Math.max(0.25, Math.cos(((lat1 + lat2) * Math.PI) / 360));
  return Math.hypot(dLat, dLon);
}

function computeBearingDeg(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

function buildRouteCumMiles(coords: [number, number][], totalDistanceMiles: number): number[] {
  if (coords.length === 0) return [];
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + approxDistMiles(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]));
  }
  const rawTotal = cum[cum.length - 1];
  if (rawTotal > 1e-6 && totalDistanceMiles > 0) {
    const scale = totalDistanceMiles / rawTotal;
    for (let i = 0; i < cum.length; i++) {
      cum[i] *= scale;
    }
  }
  return cum;
}

function buildSegmentedRouteFC(route: RouteOption | undefined): GeoJSON.FeatureCollection {
  if (!route || route.geometry.length < 2) return emptyFC();
  const coords = route.geometry;
  const cps = route.checkpoints;
  if (!cps.length) {
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { color: '#38bdf8' },
          geometry: { type: 'LineString', coordinates: coords },
        },
      ],
    };
  }

  const cumMiles = buildRouteCumMiles(coords, route.distance_miles);
  const features: GeoJSON.Feature[] = [];
  let currentColor = RISK_META[cps[0].risk_level].color;
  let bucket: [number, number][] = [coords[0]];

  for (let i = 1; i < coords.length; i++) {
    const mile = cumMiles[i] ?? 0;
    let bestCp = cps[0];
    let bestDist = Math.abs(mile - cps[0].mile_marker);
    for (let c = 1; c < cps.length; c++) {
      const d = Math.abs(mile - cps[c].mile_marker);
      if (d < bestDist) {
        bestDist = d;
        bestCp = cps[c];
      }
    }
    const segColor = RISK_META[bestCp.risk_level].color;
    bucket.push(coords[i]);

    if (segColor !== currentColor && bucket.length >= 2) {
      features.push({
        type: 'Feature',
        properties: { color: currentColor },
        geometry: { type: 'LineString', coordinates: bucket },
      });
      bucket = [coords[i]];
      currentColor = segColor;
    }
  }

  if (bucket.length >= 2) {
    features.push({
      type: 'Feature',
      properties: { color: currentColor },
      geometry: { type: 'LineString', coordinates: bucket },
    });
  }

  return { type: 'FeatureCollection', features };
}

interface TruckTelemetry {
  lon: number;
  lat: number;
  bearing: number;
  mileMarker: number;
  windMph: number;
  rainInHr: number;
  snowInHr: number;
  riskLevel: Checkpoint['risk_level'];
  arrived: boolean;
}

function interpolateTruckOnRoutePath(
  route: RouteOption | undefined,
  cumMiles: number[],
  hourOffset: number,
): TruckTelemetry | null {
  if (!route || route.checkpoints.length === 0 || route.geometry.length < 2) return null;

  const cps = route.checkpoints;
  const lastCp = cps[cps.length - 1];
  const lastHour = lastCp.eta_hours_from_departure;
  const clampedHour = Math.max(0, Math.min(lastHour, hourOffset));

  let targetMile = cps[0].mile_marker;
  let windMph = cps[0].wind_mph;
  let rainInHr = cps[0].rain_in_hr;
  let snowInHr = cps[0].snow_in_hr;
  let activeCp = cps[0];

  for (let i = 1; i < cps.length; i++) {
    const prev = cps[i - 1];
    const curr = cps[i];
    if (clampedHour <= curr.eta_hours_from_departure) {
      const span = curr.eta_hours_from_departure - prev.eta_hours_from_departure;
      const t = span > 1e-6 ? (clampedHour - prev.eta_hours_from_departure) / span : 0;
      targetMile = prev.mile_marker + t * (curr.mile_marker - prev.mile_marker);
      windMph = prev.wind_mph + t * (curr.wind_mph - prev.wind_mph);
      rainInHr = prev.rain_in_hr + t * (curr.rain_in_hr - prev.rain_in_hr);
      snowInHr = prev.snow_in_hr + t * (curr.snow_in_hr - prev.snow_in_hr);
      activeCp = t >= 0.5 ? curr : prev;
      break;
    }
  }

  const coords = route.geometry;
  let segIdx = 1;
  while (segIdx < cumMiles.length - 1 && cumMiles[segIdx] < targetMile) {
    segIdx += 1;
  }

  const d0 = cumMiles[segIdx - 1] ?? 0;
  const d1 = cumMiles[segIdx] ?? d0;
  const segSpan = d1 - d0;
  const ratio = segSpan > 1e-9 ? Math.max(0, Math.min(1, (targetMile - d0) / segSpan)) : 0;

  const p0 = coords[segIdx - 1];
  const p1 = coords[segIdx];
  const lon = p0[0] + ratio * (p1[0] - p0[0]);
  const lat = p0[1] + ratio * (p1[1] - p0[1]);

  const lookBack = coords[Math.max(0, segIdx - 1)];
  const lookAhead = coords[Math.min(coords.length - 1, segIdx + 1)];
  const bearing =
    lookBack[0] !== lookAhead[0] || lookBack[1] !== lookAhead[1]
      ? computeBearingDeg(lookBack[0], lookBack[1], lookAhead[0], lookAhead[1])
      : computeBearingDeg(p0[0], p0[1], p1[0], p1[1]);

  return {
    lon,
    lat,
    bearing,
    mileMarker: targetMile,
    windMph,
    rainInHr,
    snowInHr,
    riskLevel: activeCp.risk_level,
    arrived: hourOffset >= lastHour,
  };
}

export const RouteMap: React.FC<RouteMapProps> = ({
  origin,
  destination,
  routes,
  selectedRouteId,
  onSelectRoute,
  corridorHeatmap,
  forecastHour,
  heatmapMetric,
  showHeatmap,
  selectedCheckpoint,
  onSelectCheckpoint,
  truckType,
  loadWeightLbs,
  syncTruckCamera,
  onToggleSyncTruckCamera,
  onPickMapPoint,
}) => {
  const mapRef = useRef<MapRef | null>(null);
  // Default to Google-Maps-style Hybrid Satellite with street & POI labels + 3D terrain/buildings
  const [basemap, setBasemap] = useState<BasemapStyleId>('satellite');
  const [is3D, setIs3D] = useState<boolean>(true);
  const [hybridStyle, setHybridStyle] = useState<maplibregl.StyleSpecification>(
    FALLBACK_SATELLITE_STYLE,
  );
  const [layersMenuOpen, setLayersMenuOpen] = useState(false);
  const [pinnedPoint, setPinnedPoint] = useState<{ lat: number; lon: number } | null>(null);
  const is3DRef = useRef(is3D);
  is3DRef.current = is3D;
  const basemapRef = useRef(basemap);
  basemapRef.current = basemap;

  useEffect(() => {
    void getHybridSatelliteStyle().then((st) => {
      setHybridStyle(st);
    });
  }, []);

  const resolvedMapStyle = useMemo(() => {
    if (basemap === 'satellite') return hybridStyle;
    return VECTOR_STYLES[basemap];
  }, [basemap, hybridStyle]);

  const activeRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) ?? routes[0],
    [routes, selectedRouteId],
  );

  const activeRouteCumMiles = useMemo(
    () => (activeRoute ? buildRouteCumMiles(activeRoute.geometry, activeRoute.distance_miles) : []),
    [activeRoute],
  );

  const truckTelemetry = useMemo(
    () => interpolateTruckOnRoutePath(activeRoute, activeRouteCumMiles, forecastHour),
    [activeRoute, activeRouteCumMiles, forecastHour],
  );

  const handleStyleLoad = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;

    for (const profile of TRUCK_PROFILES) {
      const imgId = `truck-${profile.id}`;
      if (map.hasImage(imgId)) {
        map.removeImage(imgId);
      }
      map.addImage(imgId, buildTruckSpriteImageData(profile), { pixelRatio: 2 });
    }

    sync3DMapLayers(map, is3DRef.current, basemapRef.current);
  }, []);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    if (map.isStyleLoaded()) {
      sync3DMapLayers(map, is3D, basemap);
    }
  }, [is3D, basemap, hybridStyle]);

  const handleToggle3D = useCallback(() => {
    setIs3D((prev) => {
      const next = !prev;
      const map = mapRef.current?.getMap();
      if (map) {
        if (map.isStyleLoaded()) {
          sync3DMapLayers(map, next, basemapRef.current);
        }
        map.easeTo({
          pitch: next ? DEFAULT_3D_PITCH : 0,
          bearing: next ? DEFAULT_3D_BEARING : 0,
          duration: 650,
        });
      }
      return next;
    });
  }, []);

  const altRoutesFC = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: routes
        .filter((r) => r.id !== activeRoute?.id)
        .map((r) => ({
          type: 'Feature',
          properties: { routeId: r.id },
          geometry: { type: 'LineString', coordinates: r.geometry },
        })),
    }),
    [routes, activeRoute],
  );

  const activeCasingFC = useMemo<GeoJSON.FeatureCollection>(
    () =>
      activeRoute
        ? {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: activeRoute.geometry },
              },
            ],
          }
        : emptyFC(),
    [activeRoute],
  );

  const segmentedRouteFC = useMemo(() => buildSegmentedRouteFC(activeRoute), [activeRoute]);

  const checkpointsFC = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!activeRoute) return emptyFC();
    return {
      type: 'FeatureCollection',
      features: activeRoute.checkpoints.map((cp) => {
        const precip =
          cp.snow_in_hr > 0
            ? `${cp.snow_in_hr.toFixed(1)}" snow`
            : cp.rain_in_hr > 0
              ? `${cp.rain_in_hr.toFixed(2)}" rain`
              : 'Dry';
        const etaStr = formatShortDateTime(cp.eta_iso);
        return {
          type: 'Feature',
          properties: {
            index: cp.index,
            color: RISK_META[cp.risk_level].color,
            selected: selectedCheckpoint?.index === cp.index,
            zoomLabel: `Mi ${cp.mile_marker.toFixed(0)} · ${cp.wind_mph.toFixed(0)}mph · ${precip}\n${etaStr}`,
          },
          geometry: { type: 'Point', coordinates: [cp.lon, cp.lat] },
        };
      }),
    };
  }, [activeRoute, selectedCheckpoint]);

  const endpointsFC = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    if (origin) {
      features.push({
        type: 'Feature',
        properties: { color: '#10b981' },
        geometry: { type: 'Point', coordinates: [origin.lon, origin.lat] },
      });
    }
    if (destination) {
      features.push({
        type: 'Feature',
        properties: { color: '#f43f5e' },
        geometry: { type: 'Point', coordinates: [destination.lon, destination.lat] },
      });
    }
    return { type: 'FeatureCollection', features };
  }, [origin, destination]);

  const heatmapFC = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!corridorHeatmap || !showHeatmap) return emptyFC();
    const maxVal = HEATMAP_META[heatmapMetric].maxWeight;
    const hIdx = Math.max(0, Math.min(48, Math.round(forecastHour)));
    return {
      type: 'FeatureCollection',
      features: corridorHeatmap.points.map((pt) => {
        const raw = pt[heatmapMetric][hIdx] ?? 0;
        const weight = Math.max(0, Math.min(1, raw / maxVal));
        return {
          type: 'Feature',
          properties: { weight },
          geometry: { type: 'Point', coordinates: [pt.lon, pt.lat] },
        };
      }),
    };
  }, [corridorHeatmap, showHeatmap, heatmapMetric, forecastHour]);

  const truckFC = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!truckTelemetry) return emptyFC();
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {
            sprite: `truck-${truckType}`,
            bearing: truckTelemetry.bearing,
          },
          geometry: {
            type: 'Point',
            coordinates: [truckTelemetry.lon, truckTelemetry.lat],
          },
        },
      ],
    };
  }, [truckTelemetry, truckType]);

  const routeKey = routes.map((r) => `${r.id}:${r.distance_miles}`).join('|');
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || routes.length === 0) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const r of routes) {
      for (const pt of r.geometry) {
        bounds.extend(pt as [number, number]);
      }
    }
    if (!bounds.isEmpty()) {
      map.fitBounds(bounds, {
        padding: { top: 80, bottom: 185, left: 60, right: 60 },
        pitch: is3DRef.current ? DEFAULT_3D_PITCH : 0,
        bearing: is3DRef.current ? DEFAULT_3D_BEARING : 0,
        duration: 800,
      });
    }
  }, [routeKey]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !syncTruckCamera || !truckTelemetry) return;
    map.easeTo({
      center: [truckTelemetry.lon, truckTelemetry.lat],
      zoom: Math.max(map.getZoom(), is3D ? 8.2 : 7.8),
      pitch: is3D ? 55 : 0,
      bearing: is3D ? truckTelemetry.bearing : 0,
      duration: 240,
    });
  }, [syncTruckCamera, truckTelemetry, is3D]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !selectedCheckpoint) return;
    map.easeTo({
      center: [selectedCheckpoint.lon, selectedCheckpoint.lat],
      zoom: Math.max(map.getZoom(), 8.4),
      duration: 500,
    });
  }, [selectedCheckpoint]);

  const handleMapClick = useCallback(
    (e: MapLayerMouseEvent) => {
      const feature = e.features?.[0];
      if (!feature) {
        setPinnedPoint({
          lat: Number(e.lngLat.lat.toFixed(6)),
          lon: Number(e.lngLat.lng.toFixed(6)),
        });
        return;
      }

      const layerId = feature.layer?.id;
      if (layerId === 'alt-routes-layer') {
        const rid = feature.properties?.routeId;
        if (typeof rid === 'string') onSelectRoute(rid);
      } else if (
        (layerId === 'checkpoints-layer' || layerId === 'checkpoints-labels-layer') &&
        activeRoute
      ) {
        const idx = Number(feature.properties?.index);
        const cp = activeRoute.checkpoints.find((c) => c.index === idx) ?? null;
        onSelectCheckpoint(cp);
      }
    },
    [activeRoute, onSelectRoute, onSelectCheckpoint],
  );

  const truckProfile = getTruckProfile(truckType);
  const truckRiskMeta = truckTelemetry ? RISK_META[truckTelemetry.riskLevel] : null;
  const stability = truckTelemetry
    ? computeRigStabilityStatus(truckProfile, truckTelemetry.windMph, loadWeightLbs)
    : null;

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-950">
      <Map
        ref={mapRef}
        mapLib={maplibregl}
        mapStyle={resolvedMapStyle}
        initialViewState={{
          longitude: -96.5,
          latitude: 39.5,
          zoom: 4.1,
          pitch: DEFAULT_3D_PITCH,
          bearing: DEFAULT_3D_BEARING,
        }}
        maxZoom={19}
        maxPitch={80}
        interactiveLayerIds={[
          'alt-routes-layer',
          'checkpoints-layer',
          'checkpoints-labels-layer',
        ]}
        onLoad={handleStyleLoad}
        onStyleData={() => {
          const m = mapRef.current?.getMap();
          if (!m || !m.isStyleLoaded()) return;
          if (!m.hasImage(`truck-${truckType}`)) {
            handleStyleLoad();
          } else if (
            is3DRef.current &&
            (!m.getSource(TERRAIN_SOURCE_ID) || !m.getTerrain())
          ) {
            sync3DMapLayers(m, is3DRef.current, basemapRef.current);
          }
        }}
        onClick={handleMapClick}
        style={{ width: '100%', height: '100%' }}
      >
        <NavigationControl position="bottom-right" showCompass visualizePitch />

        {/* 4D Weather Heatmap Layer */}
        <Source id="heatmap-source" type="geojson" data={heatmapFC}>
          <Layer
            id="corridor-heatmap-layer"
            type="heatmap"
            layout={{ visibility: showHeatmap ? 'visible' : 'none' }}
            paint={{
              'heatmap-weight': ['coalesce', ['get', 'weight'], 0],
              'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 3, 1.0, 8, 1.5],
              'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 3, 28, 6, 48, 9, 72],
              'heatmap-opacity': 0.72,
              'heatmap-color': [
                'interpolate',
                ['linear'],
                ['heatmap-density'],
                0.0,
                'rgba(16, 185, 129, 0)',
                0.15,
                'rgba(16, 185, 129, 0.35)',
                0.35,
                'rgba(245, 158, 11, 0.65)',
                0.58,
                'rgba(249, 115, 22, 0.78)',
                0.8,
                'rgba(239, 68, 68, 0.88)',
                1.0,
                'rgba(217, 70, 239, 0.94)',
              ],
            }}
          />
        </Source>

        {/* Alternative Dashed Routes */}
        <Source id="alt-routes-source" type="geojson" data={altRoutesFC}>
          <Layer
            id="alt-routes-layer"
            type="line"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{
              'line-color': basemap === 'light' ? '#475569' : '#e2e8f0',
              'line-width': ['interpolate', ['linear'], ['zoom'], 3, 2.5, 8, 4, 13, 6],
              'line-opacity': 0.6,
              'line-dasharray': [2, 1.5],
            }}
          />
        </Source>

        {/* Active Route Casing + Zoom-Interpolated Risk-Segmented Polylines */}
        <Source id="active-route-casing-source" type="geojson" data={activeCasingFC}>
          <Layer
            id="active-route-casing-layer"
            type="line"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{
              'line-color': '#020617',
              'line-width': ['interpolate', ['linear'], ['zoom'], 3, 6, 8, 9.5, 13, 14],
              'line-opacity': 0.92,
            }}
          />
        </Source>

        <Source id="active-route-segments-source" type="geojson" data={segmentedRouteFC}>
          <Layer
            id="active-route-segments-layer"
            type="line"
            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
            paint={{
              'line-color': ['get', 'color'],
              'line-width': ['interpolate', ['linear'], ['zoom'], 3, 3.2, 8, 5.5, 13, 9],
              'line-opacity': 0.98,
            }}
          />
        </Source>

        {/* Zoom-Adaptive Checkpoints: Dots at all zooms, labels automatically at zoom >= 8 */}
        <Source id="checkpoints-source" type="geojson" data={checkpointsFC}>
          <Layer
            id="checkpoints-layer"
            type="circle"
            paint={{
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                3,
                ['case', ['boolean', ['get', 'selected'], false], 7.5, 4.5],
                10,
                ['case', ['boolean', ['get', 'selected'], false], 10, 6.5],
              ],
              'circle-color': ['get', 'color'],
              'circle-stroke-width': ['case', ['boolean', ['get', 'selected'], false], 2.5, 1.5],
              'circle-stroke-color': '#ffffff',
            }}
          />
          <Layer
            id="checkpoints-labels-layer"
            type="symbol"
            minzoom={8}
            layout={{
              'text-field': ['get', 'zoomLabel'],
              'text-size': 11,
              'text-offset': [0, 1.4],
              'text-anchor': 'top',
              'text-allow-overlap': false,
              'text-font': ['Noto Sans Bold'],
            }}
            paint={{
              'text-color': basemap === 'light' ? '#0f172a' : '#ffffff',
              'text-halo-color': basemap === 'light' ? '#ffffff' : 'rgba(2, 6, 23, 0.92)',
              'text-halo-width': 2.0,
            }}
          />
        </Source>

        {/* Origin & Destination Pins */}
        <Source id="endpoints-source" type="geojson" data={endpointsFC}>
          <Layer
            id="endpoints-layer"
            type="circle"
            paint={{
              'circle-radius': 8.5,
              'circle-color': ['get', 'color'],
              'circle-stroke-width': 2.5,
              'circle-stroke-color': '#ffffff',
            }}
          />
        </Source>

        {/* Realistic Directional Truck Rig + Halo */}
        <Source id="truck-position-source" type="geojson" data={truckFC}>
          <Layer
            id="truck-halo-layer"
            type="circle"
            paint={{
              'circle-radius': 22,
              'circle-color': '#22d3ee',
              'circle-opacity': 0.16,
              'circle-stroke-width': 1.5,
              'circle-stroke-color': '#06b6d4',
              'circle-stroke-opacity': 0.55,
            }}
          />
          <Layer
            id="truck-sprite-layer"
            type="symbol"
            layout={{
              'icon-image': ['get', 'sprite'],
              'icon-size': ['interpolate', ['linear'], ['zoom'], 3, 0.55, 6, 0.72, 10, 0.92],
              'icon-rotate': ['get', 'bearing'],
              'icon-rotation-alignment': 'map',
              'icon-pitch-alignment': 'map',
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
            }}
          />
        </Source>

        {selectedCheckpoint && activeRoute && (
          <Popup
            longitude={selectedCheckpoint.lon}
            latitude={selectedCheckpoint.lat}
            offset={14}
            maxWidth="285px"
            closeOnClick={false}
            onClose={() => onSelectCheckpoint(null)}
          >
            <div className="min-w-[220px] font-sans text-xs leading-snug text-slate-100">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <strong className="text-slate-50">
                  Mile {selectedCheckpoint.mile_marker.toFixed(1)}
                </strong>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${RISK_META[selectedCheckpoint.risk_level].bgClass} ${RISK_META[selectedCheckpoint.risk_level].textClass} ${RISK_META[selectedCheckpoint.risk_level].borderClass}`}
                >
                  {RISK_META[selectedCheckpoint.risk_level].label}
                </span>
              </div>
              <div className="mb-1.5 text-[11px] text-slate-400">
                {activeRoute.name} · ETA {formatShortDateTime(selectedCheckpoint.eta_iso)} (+
                {selectedCheckpoint.eta_hours_from_departure}h)
              </div>
              <div className="mb-1.5 grid grid-cols-2 gap-1 rounded-md bg-slate-800/90 p-1.5 text-[11px]">
                <div>
                  Wind: <strong>{selectedCheckpoint.wind_mph.toFixed(1)} mph</strong>
                </div>
                <div>
                  Temp: <strong>{Math.round(selectedCheckpoint.temperature_f)}°F</strong>
                </div>
                <div>
                  Rain: <strong>{selectedCheckpoint.rain_in_hr.toFixed(2)} in/h</strong>
                </div>
                <div>
                  Snow: <strong>{selectedCheckpoint.snow_in_hr.toFixed(2)} in/h</strong>
                </div>
              </div>
              <div className="text-[11px] text-slate-300">
                <span className="text-slate-400">Sky:</span>{' '}
                {wmoWeatherLabel(selectedCheckpoint.weather_code)}
                {selectedCheckpoint.hos_breaks_taken ? (
                  <span className="ml-1.5 rounded bg-cyan-500/20 px-1 py-0.5 text-[10px] text-cyan-300">
                    +{selectedCheckpoint.hos_breaks_taken * 30}m HOS Break
                  </span>
                ) : null}
                <ul className="mt-1 list-disc pl-4 text-slate-300">
                  {selectedCheckpoint.risk_drivers.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Popup>
        )}
      </Map>

      {/* Top-left Live Truck Telemetry & Rig Stability HUD */}
      <div className="pointer-events-none absolute left-3 top-3 flex max-w-lg flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700/90 bg-slate-950/92 px-3 py-1.5 text-[11px] text-slate-200 shadow-xl backdrop-blur-md">
          <span className="inline-flex items-center gap-1.5 font-semibold text-cyan-300">
            <span
              className="h-2.5 w-2.5 rounded-sm border border-white/70"
              style={{ backgroundColor: truckProfile.cabColor }}
            />
            {truckProfile.name}
          </span>

          {truckTelemetry && truckRiskMeta && stability && (
            <>
              <span className="text-slate-600">|</span>
              <span className="font-mono text-slate-100">
                {truckTelemetry.arrived ? 'Arrived' : `Mile ${truckTelemetry.mileMarker.toFixed(0)}`}
              </span>
              <span className="font-mono text-slate-400">
                {Math.round(truckTelemetry.bearing)}°
              </span>
              <span className="font-mono text-slate-200">
                {truckTelemetry.windMph.toFixed(1)} mph
              </span>
              {truckTelemetry.snowInHr > 0 && (
                <span className="font-mono text-indigo-300">
                  {truckTelemetry.snowInHr.toFixed(2)} in/h snow
                </span>
              )}
              {truckTelemetry.rainInHr > 0 && (
                <span className="font-mono text-sky-300">
                  {truckTelemetry.rainInHr.toFixed(2)} in/h rain
                </span>
              )}
              <span
                className={`rounded-full border px-1.5 py-0.2 text-[10px] font-bold uppercase ${truckRiskMeta.bgClass} ${truckRiskMeta.textClass} ${truckRiskMeta.borderClass}`}
              >
                {truckRiskMeta.label}
              </span>
              <span className="text-slate-600">·</span>
              <span className={`font-medium ${stability.colorClass}`}>{stability.label}</span>
            </>
          )}
        </div>
      </div>

      {/* Top-right 3D Toggle, Sync to Truck ETA & Layers Controls */}
      <div className="absolute right-3 top-3 z-30 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleToggle3D}
          title={is3D ? 'Switch to 2D flat map' : 'Switch to 3D terrain & buildings map'}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shadow-xl backdrop-blur-md transition ${
            is3D
              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
              : 'border-slate-700 bg-slate-950/92 text-slate-200 hover:text-white'
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          {is3D ? '3D' : '2D'}
        </button>

        <button
          type="button"
          onClick={onToggleSyncTruckCamera}
          title="Sync map camera to follow moving truck ETA"
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shadow-xl backdrop-blur-md transition ${
            syncTruckCamera
              ? 'border-emerald-400 bg-slate-950/92 text-emerald-300 ring-1 ring-emerald-400/40'
              : 'border-slate-700 bg-slate-950/92 text-slate-200 hover:text-white'
          }`}
        >
          <LocateFixed className="h-3.5 w-3.5" />
          Sync to Truck ETA
        </button>

        {/* Right-side Layers Dropdown Button */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLayersMenuOpen((o) => !o)}
            title="Switch map layer style"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold shadow-xl backdrop-blur-md transition ${
              layersMenuOpen
                ? 'border-cyan-400 bg-slate-950/95 text-cyan-200'
                : 'border-slate-700 bg-slate-950/92 text-slate-200 hover:text-white'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-cyan-400" />
            <span>
              {basemap === 'satellite' ? 'Satellite' : basemap === 'light' ? 'Streets' : 'Night'}
            </span>
          </button>

          {layersMenuOpen && (
            <div className="absolute right-0 mt-1.5 flex w-36 flex-col gap-1 rounded-xl border border-slate-700 bg-slate-950/95 p-1.5 shadow-2xl backdrop-blur-md">
              {(
                [
                  { id: 'satellite', label: 'Satellite Hybrid' },
                  { id: 'light', label: 'Streets' },
                  { id: 'dark', label: 'Night Vector' },
                ] as { id: BasemapStyleId; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setBasemap(opt.id);
                    setLayersMenuOpen(false);
                  }}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[11px] font-semibold transition ${
                    basemap === opt.id
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            const map = mapRef.current?.getMap();
            if (!map || routes.length === 0) return;
            if (syncTruckCamera) onToggleSyncTruckCamera();
            const bounds = new maplibregl.LngLatBounds();
            routes.forEach((r) => r.geometry.forEach((p) => bounds.extend(p as [number, number])));
            if (!bounds.isEmpty()) {
              map.fitBounds(bounds, {
                padding: { top: 80, bottom: 185, left: 60, right: 60 },
                pitch: is3DRef.current ? DEFAULT_3D_PITCH : 0,
                bearing: is3DRef.current ? DEFAULT_3D_BEARING : 0,
                duration: 650,
              });
            }
          }}
          title="Reset camera to full trip corridor"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-700/90 bg-slate-950/92 text-slate-200 shadow-xl backdrop-blur-md transition hover:text-white"
        >
          <Compass className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Google-Maps-style Click-Anywhere Coordinate & Pin Card */}
      {pinnedPoint && (
        <div className="absolute left-3 top-14 z-20 flex items-center gap-3 rounded-xl border border-slate-700 bg-white/95 px-3 py-2 text-xs text-slate-900 shadow-2xl backdrop-blur-md">
          <MapPin className="h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <div className="font-mono text-[11px] font-bold text-slate-900">
              {pinnedPoint.lat.toFixed(6)}, {pinnedPoint.lon.toFixed(6)}
            </div>
            {onPickMapPoint && (
              <div className="mt-1 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onPickMapPoint('origin', {
                      label: `${pinnedPoint.lat.toFixed(4)}, ${pinnedPoint.lon.toFixed(4)}`,
                      lat: pinnedPoint.lat,
                      lon: pinnedPoint.lon,
                    });
                    setPinnedPoint(null);
                  }}
                  className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
                >
                  Set Origin
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onPickMapPoint('destination', {
                      label: `${pinnedPoint.lat.toFixed(4)}, ${pinnedPoint.lon.toFixed(4)}`,
                      lat: pinnedPoint.lat,
                      lon: pinnedPoint.lon,
                    });
                    setPinnedPoint(null);
                  }}
                  className="rounded bg-cyan-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-cyan-500"
                >
                  Set Dest
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPinnedPoint(null)}
            className="rounded p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
