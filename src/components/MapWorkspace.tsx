import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type {
  Feature,
  FeatureCollection,
  Geometry,
  LineString,
  Point,
  Polygon as GeoPolygon,
} from 'geojson';
import {
  Building2,
  Check,
  Crosshair,
  Grid2x2,
  Layers,
  Loader2,
  MapPinned,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BasemapLayer, LatLng, RoofLayout, Site, SolarAnalysis, ZoneKind } from '../types/solar';
import { ZONE_META } from '../engine/solarPhysics';
import { PRESET_REGIONS } from '../utils/seed';
import { geocodeSearch } from '../services/climateApi';
import { formatKw, formatNumber } from '../utils/format';

interface MapWorkspaceProps {
  sites: Site[];
  activeSiteId: string | null;
  analyses: Record<string, SolarAnalysis>;
  layout: RoofLayout | null;
  showLayout: boolean;
  basemap: BasemapLayer;
  drawing: boolean;
  draft: LatLng[];
  focusSignal: number;
  onSelectSite: (id: string) => void;
  onToggleLayout: () => void;
  onBasemapChange: (basemap: BasemapLayer) => void;
  onToggleDrawing: () => void;
  onAddDraftPoint: (point: LatLng) => void;
  onFinishDraft: () => void;
  onCancelDraft: () => void;
  onDeleteSite: () => void;
  onFocusActive: () => void;
}

const ESRI_IMAGERY =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const ESRI_REFERENCE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

const DEFAULT_CENTER: [number, number] = [67.032, 24.815];
const DEFAULT_ZOOM = 17.6;
const MIN_VERTEX_GAP_M = 1.5;
const PLATE_ZONES: Array<'primary' | 'secondary'> = ['primary', 'secondary'];
const ZONE_ORDER: ZoneKind[] = ['primary', 'secondary', 'setback'];

function emptyCollection<T extends Geometry>(): FeatureCollection<T> {
  return { type: 'FeatureCollection', features: [] };
}

interface MapData {
  roofs: FeatureCollection<GeoPolygon>;
  centroid: FeatureCollection<Point>;
  zones: Record<ZoneKind, FeatureCollection<GeoPolygon>>;
  plates: Record<'primary' | 'secondary', FeatureCollection<GeoPolygon>>;
  draftLine: FeatureCollection<LineString>;
  draftPoints: FeatureCollection<Point>;
}

function buildStyle(basemap: BasemapLayer, showLabels: boolean): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    sources: {},
    layers: [{ id: 'canvas-background', type: 'background', paint: { 'background-color': '#0E1713' } }],
  };

  if (basemap === 'satellite') {
    style.sources.imagery = {
      type: 'raster',
      tiles: [ESRI_IMAGERY],
      tileSize: 256,
      minzoom: 0,
      maxzoom: 19,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    };
    style.layers.push({
      id: 'imagery',
      type: 'raster',
      source: 'imagery',
      paint: { 'raster-brightness-max': 0.94, 'raster-saturation': -0.06, 'raster-contrast': 0.04 },
    });
    if (showLabels) {
      style.sources.imageryLabels = {
        type: 'raster',
        tiles: [ESRI_REFERENCE],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 19,
        attribution: 'Labels © Esri',
      };
      style.layers.push({
        id: 'imagery-labels',
        type: 'raster',
        source: 'imageryLabels',
        paint: { 'raster-opacity': 0.92 },
      });
    }
    return style;
  }

  style.sources.street = {
    type: 'raster',
    tiles: [OSM_TILES],
    tileSize: 256,
    minzoom: 0,
    maxzoom: 19,
    attribution: '© OpenStreetMap contributors',
  };
  style.layers.push({
    id: 'street',
    type: 'raster',
    source: 'street',
    paint: { 'raster-saturation': -0.35, 'raster-brightness-max': 0.72, 'raster-contrast': 0.18 },
  });
  return style;
}

function ringToCoordinates(ring: LatLng[]): number[][] {
  if (ring.length === 0) return [];
  const closed = ring.map((point) => [point.lng, point.lat]);
  closed.push([ring[0].lng, ring[0].lat]);
  return closed;
}

/** Metres between two coordinates; good enough to reject duplicate vertices. */
function metresBetween(a: LatLng, b: LatLng): number {
  const dLat = (a.lat - b.lat) * 111_320;
  const dLng = (a.lng - b.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dLat, dLng);
}

function ToolButton({
  label,
  icon: Icon,
  onClick,
  active = false,
  disabled = false,
}: {
  label: string;
  icon: typeof Layers;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="group relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={onClick}
        disabled={disabled}
        className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors duration-200 disabled:opacity-30 ${
          active ? 'bg-solar/20 text-solar' : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Icon size={15} strokeWidth={1.7} />
      </button>
      <span className="pointer-events-none absolute left-full top-1/2 z-10 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md border border-hairline bg-surface px-2 py-1 text-[10.5px] text-ink opacity-0 shadow-card transition-opacity duration-150 group-hover:opacity-100">
        {label}
      </span>
    </div>
  );
}

export function MapWorkspace({
  sites,
  activeSiteId,
  analyses,
  layout,
  showLayout,
  basemap,
  drawing,
  draft,
  focusSignal,
  onSelectSite,
  onToggleLayout,
  onBasemapChange,
  onToggleDrawing,
  onAddDraftPoint,
  onFinishDraft,
  onCancelDraft,
  onDeleteSite,
  onFocusActive,
}: MapWorkspaceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [ready, setReady] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Array<{ displayName: string; lat: number; lng: number; type: string }>>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);

  const activeSite = sites.find((site) => site.id === activeSiteId) ?? null;
  const activeAnalysis = activeSite ? analyses[activeSite.id] : undefined;
  const activeBounds = activeAnalysis?.bbox ?? null;

  /* ---------------- GeoJSON data ---------------- */

  const data = useMemo<MapData>(() => {
    const zones: MapData['zones'] = {
      primary: emptyCollection<GeoPolygon>(),
      secondary: emptyCollection<GeoPolygon>(),
      setback: emptyCollection<GeoPolygon>(),
    };
    const plates: MapData['plates'] = {
      primary: emptyCollection<GeoPolygon>(),
      secondary: emptyCollection<GeoPolygon>(),
    };

    if (layout) {
      ZONE_ORDER.forEach((kind) => {
        zones[kind] = {
          type: 'FeatureCollection',
          features: layout.cells
            .filter((cell) => cell.kind === kind)
            .map<Feature<GeoPolygon>>((cell) => ({
              type: 'Feature',
              properties: { kind },
              geometry: {
                type: 'Polygon',
                coordinates: [ringToCoordinates(cell.ring.map(([lat, lng]) => ({ lat, lng })))],
              },
            })),
        };
      });
      PLATE_ZONES.forEach((zone) => {
        plates[zone] = {
          type: 'FeatureCollection',
          features: layout.plates
            .filter((plate) => plate.zone === zone)
            .map<Feature<GeoPolygon>>((plate) => ({
              type: 'Feature',
              properties: { zone },
              geometry: {
                type: 'Polygon',
                coordinates: [ringToCoordinates(plate.ring.map(([lat, lng]) => ({ lat, lng })))],
              },
            })),
        };
      });
    }

    return {
      roofs: {
        type: 'FeatureCollection',
        features: sites.map<Feature<GeoPolygon>>((site) => ({
          type: 'Feature',
          properties: { siteId: site.id, name: site.name, active: site.id === activeSiteId },
          geometry: { type: 'Polygon', coordinates: [ringToCoordinates(site.polygon)] },
        })),
      },
      centroid:
        activeAnalysis && activeSite
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: {
                    type: 'Point',
                    coordinates: [activeAnalysis.centroid.lng, activeAnalysis.centroid.lat],
                  },
                },
              ],
            }
          : emptyCollection<Point>(),
      zones,
      plates,
      draftLine:
        draft.length > 1
          ? {
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {},
                  geometry: { type: 'LineString', coordinates: draft.map((point) => [point.lng, point.lat]) },
                },
              ],
            }
          : emptyCollection<LineString>(),
      draftPoints: {
        type: 'FeatureCollection',
        features: draft.map<Feature<Point>>((point, index) => ({
          type: 'Feature',
          properties: { index },
          geometry: { type: 'Point', coordinates: [point.lng, point.lat] },
        })),
      },
    };
  }, [sites, activeSiteId, layout, activeAnalysis, activeSite, draft]);

  const dataRef = useRef<MapData>(data);
  dataRef.current = data;

  const handlersRef = useRef({ onSelectSite, onAddDraftPoint, onFinishDraft });
  handlersRef.current = { onSelectSite, onAddDraftPoint, onFinishDraft };

  const drawingRef = useRef(drawing);
  drawingRef.current = drawing;

  const lastPointRef = useRef<LatLng | null>(null);
  lastPointRef.current = draft.length > 0 ? draft[draft.length - 1] : null;

  /* ---------------- layer plumbing ---------------- */

  const syncData = useCallback((instance: MapLibreMap) => {
    const current = dataRef.current;
    const push = (id: string, collection: FeatureCollection) => {
      const source = instance.getSource(id) as GeoJSONSource | undefined;
      if (source) source.setData(collection);
    };
    push('roofs', current.roofs);
    push('roof-centroid', current.centroid);
    ZONE_ORDER.forEach((kind) => push(`zones-${kind}`, current.zones[kind]));
    PLATE_ZONES.forEach((zone) => push(`plates-${zone}`, current.plates[zone]));
    push('draft-line', current.draftLine);
    push('draft-points', current.draftPoints);
  }, []);

  const addLayers = useCallback((instance: MapLibreMap) => {
    const current = dataRef.current;

    const addSource = (id: string, collection: FeatureCollection) => {
      if (!instance.getSource(id)) instance.addSource(id, { type: 'geojson', data: collection });
    };

    addSource('roofs', current.roofs);
    addSource('roof-centroid', current.centroid);
    ZONE_ORDER.forEach((kind) => addSource(`zones-${kind}`, current.zones[kind]));
    PLATE_ZONES.forEach((zone) => addSource(`plates-${zone}`, current.plates[zone]));
    addSource('draft-line', current.draftLine);
    addSource('draft-points', current.draftPoints);

    if (!instance.getLayer('roofs-fill')) {
      instance.addLayer({
        id: 'roofs-fill',
        type: 'fill',
        source: 'roofs',
        paint: {
          'fill-color': '#D4B46A',
          'fill-opacity': ['case', ['==', ['get', 'active'], true], 0.08, 0.02],
        },
      });
    }

    ZONE_ORDER.forEach((kind) => {
      const id = `zones-${kind}`;
      if (instance.getLayer(id)) return;
      instance.addLayer({
        id,
        type: 'fill',
        source: id,
        paint: {
          'fill-color': ZONE_META[kind].hex,
          'fill-opacity': kind === 'setback' ? 0.24 : kind === 'secondary' ? 0.26 : 0.22,
        },
      });
    });

    PLATE_ZONES.forEach((zone) => {
      const fillId = `plates-${zone}`;
      if (!instance.getLayer(fillId)) {
        instance.addLayer({
          id: fillId,
          type: 'fill',
          source: fillId,
          paint: { 'fill-color': ZONE_META[zone].hex, 'fill-opacity': zone === 'primary' ? 0.82 : 0.86 },
        });
      }
      const lineId = `plates-${zone}-line`;
      if (!instance.getLayer(lineId)) {
        instance.addLayer({
          id: lineId,
          type: 'line',
          source: fillId,
          paint: { 'line-color': '#0E1713', 'line-width': 0.6, 'line-opacity': 0.55 },
        });
      }
    });

    if (!instance.getLayer('roofs-line')) {
      instance.addLayer({
        id: 'roofs-line',
        type: 'line',
        source: 'roofs',
        paint: {
          'line-color': ['case', ['==', ['get', 'active'], true], '#D4B46A', '#8FA197'],
          'line-width': ['case', ['==', ['get', 'active'], true], 2, 1.1],
          'line-opacity': ['case', ['==', ['get', 'active'], true], 1, 0.65],
          'line-dasharray': ['case', ['==', ['get', 'active'], true], ['literal', [1, 0]], ['literal', [4, 3]]],
        },
      });
    }

    if (!instance.getLayer('roof-centroid')) {
      instance.addLayer({
        id: 'roof-centroid',
        type: 'circle',
        source: 'roof-centroid',
        paint: {
          'circle-radius': 4,
          'circle-color': '#F8FAF8',
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#0E1713',
        },
      });
    }

    if (!instance.getLayer('draft-line')) {
      instance.addLayer({
        id: 'draft-line',
        type: 'line',
        source: 'draft-line',
        paint: { 'line-color': '#D4B46A', 'line-width': 2, 'line-dasharray': [1.6, 1.2] },
      });
    }

    if (!instance.getLayer('draft-points')) {
      instance.addLayer({
        id: 'draft-points',
        type: 'circle',
        source: 'draft-points',
        paint: {
          'circle-radius': ['case', ['==', ['get', 'index'], 0], 6, 4],
          'circle-color': ['case', ['==', ['get', 'index'], 0], '#F8FAF8', '#D4B46A'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#0E1713',
        },
      });
    }
  }, []);

  /* ---------------- map lifecycle ---------------- */

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const instance = new maplibregl.Map({
      container: containerRef.current,
      style: buildStyle(basemap, showLabels),
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      minZoom: 2,
      // ESRI imagery stops at z19; capping here keeps every tile native instead of overzoomed.
      maxZoom: 19,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: false,
    });
    mapRef.current = instance;

    instance.addControl(new maplibregl.AttributionControl({ compact: false }), 'bottom-right');

    instance.on('style.load', () => {
      addLayers(instance);
      syncData(instance);
      setReady(true);
    });

    instance.on('click', (event) => {
      if (drawingRef.current) {
        const point = { lat: event.lngLat.lat, lng: event.lngLat.lng };
        const closingHit = instance.queryRenderedFeatures(event.point, { layers: ['draft-points'] });
        if (closingHit.length > 0 && closingHit[0].properties?.index === 0) {
          handlersRef.current.onFinishDraft();
          return;
        }
        const previous = lastPointRef.current;
        if (previous && metresBetween(previous, point) < MIN_VERTEX_GAP_M) return;
        handlersRef.current.onAddDraftPoint(point);
        return;
      }
      const hit = instance.queryRenderedFeatures(event.point, { layers: ['roofs-fill'] });
      const siteId = hit[0]?.properties?.siteId;
      if (typeof siteId === 'string') handlersRef.current.onSelectSite(siteId);
    });

    instance.on('dblclick', (event) => {
      if (!drawingRef.current) return;
      event.preventDefault();
      handlersRef.current.onFinishDraft();
    });

    instance.on('mousemove', (event) => {
      if (drawingRef.current) return;
      const hit = instance.queryRenderedFeatures(event.point, { layers: ['roofs-fill'] });
      instance.getCanvas().style.cursor = hit.length > 0 ? 'pointer' : '';
    });

    return () => {
      instance.remove();
      mapRef.current = null;
    };
    // The map is created once; style and data changes are reconciled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const instance = mapRef.current;
    if (!ready || !instance) return;
    syncData(instance);
  }, [data, ready, syncData]);

  useEffect(() => {
    const instance = mapRef.current;
    if (!instance) return;
    instance.setStyle(buildStyle(basemap, showLabels), { diff: false });
  }, [basemap, showLabels]);

  useEffect(() => {
    const instance = mapRef.current;
    if (!instance) return;
    if (drawing) instance.doubleClickZoom.disable();
    else instance.doubleClickZoom.enable();
    instance.getCanvas().style.cursor = drawing ? 'crosshair' : '';
  }, [drawing]);

  useEffect(() => {
    if (!drawing) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancelDraft();
      if (event.key === 'Enter') onFinishDraft();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawing, onCancelDraft, onFinishDraft]);

  const boundsRef = useRef(activeBounds);
  boundsRef.current = activeBounds;

  useEffect(() => {
    const instance = mapRef.current;
    const box = boundsRef.current;
    if (!instance || !box) return;
    const [minLng, minLat, maxLng, maxLat] = box;
    instance.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      { padding: { top: 120, bottom: 140, left: 170, right: 150 }, duration: 900, maxZoom: 19 },
    );
    // Re-frame only when the parent raises the focus signal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSignal]);

  const runSearch = useCallback(async () => {
    const term = query.trim();
    if (term.length < 3) return;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await geocodeSearch(term, 6);
      setResults(found);
      if (found.length === 0) setSearchError('No matching place found.');
    } catch {
      setSearchError('Search is unavailable — use the preset jumps.');
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, [query]);

  const jumpTo = useCallback((lat: number, lng: number, zoom = 17.2) => {
    setResults([]);
    setQuery('');
    mapRef.current?.flyTo({ center: [lng, lat], zoom, duration: 1100, essential: true });
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden bg-forest">
      <div ref={containerRef} className="absolute inset-0 h-full w-full" aria-label="Roof map" />

      <div className="pointer-events-none absolute inset-0 z-10">
        <div className="pointer-events-auto absolute left-5 top-5 w-[268px]">
          <div className="overflow-hidden rounded-2xl border border-hairline bg-surface/95 shadow-card backdrop-blur-md">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void runSearch();
              }}
              className="flex items-center gap-2 px-3 py-2"
            >
              <Search size={13} className="shrink-0 text-ink-faint" strokeWidth={1.9} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search a place or address"
                aria-label="Search a place or address"
                className="min-w-0 flex-1 bg-transparent text-[12px] text-ink placeholder:text-ink-faint outline-none"
              />
              <button
                type="submit"
                aria-label="Search"
                className="shrink-0 text-ink-faint transition-colors duration-150 hover:text-solar"
              >
                {searching ? <Loader2 size={13} className="animate-spin" /> : <MapPinned size={13} strokeWidth={1.9} />}
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-1.5 border-t border-hairline px-3 py-2">
              <span className="mr-0.5 text-[10px] uppercase tracking-[0.12em] text-ink-faint">Jump</span>
              {PRESET_REGIONS.map((region) => (
                <button
                  key={region.id}
                  type="button"
                  onClick={() => jumpTo(region.lat, region.lng, region.zoom)}
                  className="rounded-full border border-hairline px-2.5 py-[3px] text-[10.5px] text-ink-muted transition-colors duration-150 hover:border-solar/50 hover:text-solar"
                >
                  {region.label}
                </button>
              ))}
            </div>
            {(results.length > 0 || searchError) && (
              <div className="max-h-[232px] overflow-y-auto border-t border-hairline p-1.5">
                {searchError && <p className="px-2.5 py-2 text-[11px] text-ink-muted">{searchError}</p>}
                {results.map((result) => (
                  <button
                    key={`${result.lat}-${result.lng}-${result.displayName.slice(0, 24)}`}
                    type="button"
                    onClick={() => jumpTo(result.lat, result.lng, 17)}
                    className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 hover:bg-surface-hover"
                  >
                    <MapPinned size={11} className="mt-[3px] shrink-0 text-solar/70" strokeWidth={1.9} />
                    <span className="line-clamp-2 text-[11px] leading-snug text-ink-muted">{result.displayName}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="pointer-events-auto absolute left-5 top-[150px] flex flex-col items-center gap-1 rounded-2xl border border-hairline bg-surface/95 p-1.5 shadow-card backdrop-blur-md">
          <ToolButton
            label="Layers"
            icon={Layers}
            active={layersOpen}
            onClick={() => setLayersOpen((prev) => !prev)}
          />
          <ToolButton label="Zoom in" icon={Plus} onClick={() => mapRef.current?.zoomIn()} />
          <ToolButton label="Zoom out" icon={Minus} onClick={() => mapRef.current?.zoomOut()} />
          <div className="my-1 h-px w-6 bg-hairline" />
          <ToolButton
            label={drawing ? 'Cancel drawing' : 'Draw roof polygon'}
            icon={drawing ? X : Pencil}
            active={drawing}
            onClick={onToggleDrawing}
          />
          <ToolButton
            label={showLayout ? 'Hide roof zones' : 'Show roof zones'}
            icon={Grid2x2}
            active={showLayout}
            onClick={onToggleLayout}
            disabled={!layout}
          />
          <ToolButton label="Delete roof" icon={Trash2} onClick={onDeleteSite} disabled={!activeSite} />
          <div className="my-1 h-px w-6 bg-hairline" />
          <ToolButton label="Reset view" icon={Crosshair} onClick={onFocusActive} disabled={!activeSite} />
        </div>

        {layersOpen && (
          <div className="pointer-events-auto absolute left-[74px] top-[150px] w-[212px] animate-scale-in rounded-xl border border-hairline bg-surface p-2.5 shadow-card">
            <p className="mb-2 px-1 text-[10px] uppercase tracking-[0.12em] text-ink-faint">Basemap</p>
            {[
              { id: 'satellite' as BasemapLayer, label: 'Satellite (Esri)' },
              { id: 'street' as BasemapLayer, label: 'Street (OSM)' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => onBasemapChange(option.id)}
                className={`mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11.5px] transition-colors duration-150 ${
                  basemap === option.id ? 'text-solar' : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                {option.label}
                {basemap === option.id && <Check size={11} strokeWidth={2.4} />}
              </button>
            ))}
            <div className="my-1.5 h-px bg-hairline" />
            <button
              type="button"
              onClick={onToggleLayout}
              className={`mb-1 flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11.5px] transition-colors duration-150 ${
                showLayout ? 'text-solar' : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              Roof zones &amp; plates
              {showLayout && <Check size={11} strokeWidth={2.4} />}
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((prev) => !prev)}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11.5px] transition-colors duration-150 ${
                showLabels ? 'text-solar' : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              Place labels
              {showLabels && <Check size={11} strokeWidth={2.4} />}
            </button>
          </div>
        )}

        {drawing && (
          <div className="pointer-events-auto absolute left-1/2 top-5 -translate-x-1/2 animate-fade-in">
            <div className="flex items-center gap-3 rounded-full border border-hairline bg-surface/95 py-1.5 pl-4 pr-1.5 shadow-card backdrop-blur-md">
              <Pencil size={13} className="text-solar" strokeWidth={1.9} />
              <span className="text-[11.5px] text-ink-muted">
                Click to add corners
                <span className="mx-1.5 text-ink-faint">·</span>
                double-click to close
              </span>
              <span className="rounded-full bg-forest px-2 py-0.5 font-mono text-[10.5px] text-solar">
                {draft.length} pt
              </span>
              <button
                type="button"
                onClick={onFinishDraft}
                disabled={draft.length < 3}
                className="rounded-full bg-[#F8FAF8] px-3 py-1 text-[11px] font-medium text-forest transition-opacity duration-150 disabled:opacity-40"
              >
                Finish
              </button>
              <button
                type="button"
                onClick={onCancelDraft}
                aria-label="Cancel drawing"
                className="rounded-full p-1 text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
              >
                <X size={13} strokeWidth={2.2} />
              </button>
            </div>
          </div>
        )}

        {showLayout && layout && !drawing && (
          <div className="pointer-events-auto absolute bottom-5 left-5 w-[190px] rounded-xl border border-hairline bg-surface/95 px-3 py-2.5 shadow-card backdrop-blur-md">
            <p className="mb-1.5 text-[10px] uppercase tracking-[0.12em] text-ink-faint">Roof zones</p>
            {ZONE_ORDER.map((kind) => (
              <div key={kind} className="flex items-center gap-2 py-[3px]">
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-[3px] ${
                    kind === 'setback' ? 'border border-[#7C9A8A]' : ''
                  }`}
                  style={{ backgroundColor: ZONE_META[kind].hex }}
                />
                <span className="whitespace-nowrap text-[11px] text-ink-muted">{ZONE_META[kind].label}</span>
              </div>
            ))}
          </div>
        )}

        {activeSite && activeAnalysis && !drawing && (
          <div className="pointer-events-auto absolute right-5 top-5 flex items-center gap-2.5 rounded-xl border border-hairline bg-surface/95 px-3.5 py-2.5 shadow-card backdrop-blur-md">
            <Building2 size={14} className="text-solar" strokeWidth={1.8} />
            <div className="leading-tight">
              <p className="max-w-[220px] truncate text-[11.5px] font-medium text-ink">{activeSite.name}</p>
              <p className="mt-0.5 font-mono text-[10.5px] text-ink-faint">
                {formatKw(activeAnalysis.recommendedKw)} · {formatNumber(activeAnalysis.plateCount, 0)} plates
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default MapWorkspace;
