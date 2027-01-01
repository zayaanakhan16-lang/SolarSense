import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GeoJSON,
  MapContainer,
  CircleMarker,
  Polyline,
  Polygon,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import type { Map as LeafletMap } from 'leaflet';
import type { Feature, FeatureCollection, Polygon as GeoPolygon } from 'geojson';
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

const ESC_KEY = 'Escape';
const ZONE_ORDER: ZoneKind[] = ['primary', 'secondary', 'setback'];

function MapBinder({ onReady }: { onReady: (map: LeafletMap) => void }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
  }, [map, onReady]);
  return null;
}

function FlyController({
  bounds,
  signal,
}: {
  bounds: [number, number, number, number] | null;
  signal: number;
}) {
  const map = useMap();
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  useEffect(() => {
    const box = boundsRef.current;
    if (!box) return;
    const [minLng, minLat, maxLng, maxLat] = box;
    map.flyToBounds(
      [
        [minLat, minLng],
        [maxLat, maxLng],
      ],
      { padding: [140, 140], duration: 0.9, maxZoom: 20 },
    );
  }, [signal, map]);

  return null;
}

function DrawingHandler({
  enabled,
  onAdd,
  onFinish,
  onCancel,
}: {
  enabled: boolean;
  onAdd: (point: LatLng) => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const map = useMap();

  useEffect(() => {
    if (!enabled) return undefined;
    const container = map.getContainer();
    const previous = container.style.cursor;
    container.style.cursor = 'crosshair';
    map.doubleClickZoom.disable();
    return () => {
      container.style.cursor = previous;
      map.doubleClickZoom.enable();
    };
  }, [enabled, map]);

  useEffect(() => {
    if (!enabled) return undefined;
    const handler = (event: KeyboardEvent) => {
      if (event.key === ESC_KEY) onCancel();
      if (event.key === 'Enter') onFinish();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [enabled, onCancel, onFinish]);

  useMapEvents({
    click(event) {
      if (enabled) onAdd({ lat: event.latlng.lat, lng: event.latlng.lng });
    },
    dblclick() {
      if (enabled) onFinish();
    },
  });

  return null;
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
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<Array<{ displayName: string; lat: number; lng: number; type: string }>>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);

  const activeSite = sites.find((site) => site.id === activeSiteId) ?? null;
  const activeAnalysis = activeSite ? analyses[activeSite.id] : undefined;
  const activeBounds = activeAnalysis?.bbox ?? null;

  const handleMapReady = useCallback((instance: LeafletMap) => setMap(instance), []);

  useEffect(() => {
    if (!map) return;
    map.invalidateSize();
  }, [map]);

  const zoneFeatures = useMemo(() => {
    const make = (kind: ZoneKind): FeatureCollection<GeoPolygon> => ({
      type: 'FeatureCollection',
      features: (layout?.cells ?? [])
        .filter((cell) => cell.kind === kind)
        .map<Feature<GeoPolygon>>((cell) => ({
          type: 'Feature',
          properties: { kind },
          geometry: {
            type: 'Polygon',
            coordinates: [[...cell.ring.map(([lat, lng]) => [lng, lat]), [cell.ring[0][1], cell.ring[0][0]]]],
          },
        })),
    });
    return { primary: make('primary'), secondary: make('secondary'), setback: make('setback') };
  }, [layout]);

  const plateFeatures = useMemo(() => {
    const make = (zone: 'primary' | 'secondary'): FeatureCollection<GeoPolygon> => ({
      type: 'FeatureCollection',
      features: (layout?.plates ?? [])
        .filter((plate) => plate.zone === zone)
        .map<Feature<GeoPolygon>>((plate) => ({
          type: 'Feature',
          properties: { zone },
          geometry: {
            type: 'Polygon',
            coordinates: [[...plate.ring.map(([lat, lng]) => [lng, lat]), [plate.ring[0][1], plate.ring[0][0]]]],
          },
        })),
    });
    return { primary: make('primary'), secondary: make('secondary') };
  }, [layout]);

  const draftPositions = useMemo(
    () => draft.map((point) => [point.lat, point.lng] as [number, number]),
    [draft],
  );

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
      setSearchError('Geocoder unavailable — use the preset jumps.');
      setResults([]);
    } finally {
      setSearching(false);
    }
  }, [query]);

  const jumpTo = useCallback(
    (lat: number, lng: number, zoom = 17) => {
      setResults([]);
      setQuery('');
      map?.flyTo([lat, lng], zoom, { duration: 1.1 });
    },
    [map],
  );

  return (
    <div className="relative h-full w-full overflow-hidden">
      <MapContainer
        center={[activeAnalysis?.centroid.lat ?? 24.8149, activeAnalysis?.centroid.lng ?? 67.032]}
        zoom={18}
        zoomSnap={0.25}
        zoomControl={false}
        preferCanvas
        attributionControl
        className="h-full w-full"
      >
        {basemap === 'satellite' ? (
          <>
            <TileLayer
              key="esri-imagery"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              attribution="Imagery &copy; Esri, Maxar, Earthstar Geographics"
              maxZoom={20}
              maxNativeZoom={19}
            />
            {showLabels && (
              <TileLayer
                key="esri-labels"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
                opacity={0.9}
                maxZoom={20}
                maxNativeZoom={19}
              />
            )}
          </>
        ) : (
          <TileLayer
            key="osm-street"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution="&copy; OpenStreetMap contributors"
            maxZoom={19}
          />
        )}

        {showLayout && layout && !drawing && (
          <>
            {ZONE_ORDER.map((kind) => (
              <GeoJSON
                key={`zone-${kind}`}
                data={zoneFeatures[kind]}
                interactive={false}
                style={() => ({
                  color: ZONE_META[kind].hex,
                  weight: 0.4,
                  opacity: 0.45,
                  fillColor: ZONE_META[kind].hex,
                  fillOpacity: kind === 'setback' ? 0.22 : 0.16,
                })}
              />
            ))}
            {(['primary', 'secondary'] as Array<'primary' | 'secondary'>).map((zone) => (
              <GeoJSON
                key={`plates-${zone}`}
                data={plateFeatures[zone]}
                interactive={false}
                style={() => ({
                  color: '#0E1713',
                  weight: 0.5,
                  opacity: 0.9,
                  fillColor: ZONE_META[zone].hex,
                  fillOpacity: 0.92,
                })}
              />
            ))}
          </>
        )}

        {sites.map((site) => {
          const active = site.id === activeSiteId;
          return (
            <Polygon
              key={site.id}
              positions={site.polygon.map((point) => [point.lat, point.lng] as [number, number])}
              pathOptions={{
                color: active ? '#D4B46A' : '#8FA197',
                weight: active ? 2 : 1.2,
                opacity: active ? 1 : 0.7,
                fillColor: '#D4B46A',
                fillOpacity: active ? 0.06 : 0.02,
                dashArray: active ? undefined : '6 5',
              }}
              eventHandlers={{ click: () => onSelectSite(site.id) }}
            >
              <Tooltip sticky opacity={1}>
                <span className="font-medium">{site.name}</span>
                <span className="text-ink-muted">
                  {' '}
                  · {analyses[site.id] ? formatKw(analyses[site.id].recommendedKw) : '—'}
                </span>
              </Tooltip>
            </Polygon>
          );
        })}

        {activeAnalysis && !drawing && (
          <CircleMarker
            center={[activeAnalysis.centroid.lat, activeAnalysis.centroid.lng]}
            radius={3.5}
            pathOptions={{ color: '#0E1713', weight: 1.5, fillColor: '#F8FAF8', fillOpacity: 1 }}
            interactive={false}
          />
        )}

        {drawing && draftPositions.length > 0 && (
          <>
            <Polyline
              positions={draftPositions}
              pathOptions={{ color: '#D4B46A', weight: 2, dashArray: '4 4', opacity: 0.9 }}
            />
            {draftPositions.length > 2 && (
              <Polyline
                positions={[draftPositions[draftPositions.length - 1], draftPositions[0]]}
                pathOptions={{ color: '#D4B46A', weight: 1, dashArray: '2 6', opacity: 0.45 }}
              />
            )}
            {draft.map((point, index) => (
              <CircleMarker
                key={`draft-${index}`}
                center={[point.lat, point.lng]}
                radius={index === 0 ? 6 : 4}
                pathOptions={{
                  color: '#0E1713',
                  weight: 1.5,
                  fillColor: index === 0 ? '#F8FAF8' : '#D4B46A',
                  fillOpacity: 1,
                }}
                eventHandlers={{
                  click: () => {
                    if (index === 0 && draft.length >= 3) onFinishDraft();
                  },
                }}
              >
                {index === 0 && draft.length >= 3 && (
                  <Tooltip permanent direction="top" offset={[0, -8]} opacity={1}>
                    Close polygon
                  </Tooltip>
                )}
              </CircleMarker>
            ))}
          </>
        )}

        <MapBinder onReady={handleMapReady} />
        <FlyController bounds={activeBounds} signal={focusSignal} />
        <DrawingHandler
          enabled={drawing}
          onAdd={onAddDraftPoint}
          onFinish={onFinishDraft}
          onCancel={onCancelDraft}
        />
      </MapContainer>

      <div className="pointer-events-auto absolute left-5 top-5 z-[600] w-[336px]">
        <div className="rounded-xl border border-hairline bg-surface shadow-card">
          <div className="flex items-center gap-2 px-3.5 py-2.5">
            <Search size={14} className="shrink-0 text-ink-faint" strokeWidth={1.9} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void runSearch();
                if (event.key === ESC_KEY) setResults([]);
              }}
              placeholder="Search a place or address…"
              className="w-full bg-transparent text-[12px] text-ink outline-none placeholder:text-ink-faint"
            />
            <button
              type="button"
              onClick={() => void runSearch()}
              aria-label="Search location"
              className="shrink-0 rounded-md p-1 text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-solar"
            >
              {searching ? <Loader2 size={13} className="animate-spin" /> : <Crosshair size={13} strokeWidth={1.9} />}
            </button>
          </div>
          <div className="flex items-center gap-1.5 border-t border-hairline px-3.5 py-2">
            <MapPinned size={11} className="text-ink-faint" strokeWidth={1.9} />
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
            <div className="max-h-[240px] overflow-y-auto border-t border-hairline p-1.5">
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

      <div className="absolute left-5 top-[168px] z-[600] flex flex-col items-center gap-1 rounded-2xl border border-hairline bg-surface/95 p-1.5 shadow-card backdrop-blur-md">
        <ToolButton label="Layers" icon={Layers} active={layersOpen} onClick={() => setLayersOpen((prev) => !prev)} />
        <ToolButton label="Zoom in" icon={Plus} onClick={() => map?.zoomIn()} />
        <ToolButton label="Zoom out" icon={Minus} onClick={() => map?.zoomOut()} />
        <div className="my-1 h-px w-6 bg-hairline" />
        <ToolButton
          label={drawing ? 'Cancel drawing' : 'Draw roof polygon'}
          icon={drawing ? X : Pencil}
          active={drawing}
          onClick={onToggleDrawing}
        />
        <ToolButton
          label={showLayout ? 'Hide roof zones & plates' : 'Show roof zones & plates'}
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
        <div className="absolute left-[72px] top-[168px] z-[600] w-[214px] animate-scale-in rounded-xl border border-hairline bg-surface p-2.5 shadow-card">
          <p className="mb-2 px-1 text-[10px] uppercase tracking-[0.12em] text-ink-faint">Basemap</p>
          {(
            [
              { id: 'satellite' as BasemapLayer, label: 'Satellite (Esri)' },
              { id: 'street' as BasemapLayer, label: 'Street (OSM)' },
            ]
          ).map((option) => (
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
        <div className="absolute left-1/2 top-5 z-[600] -translate-x-1/2 animate-fade-in">
          <div className="flex items-center gap-3 rounded-full border border-hairline bg-surface/95 py-1.5 pl-4 pr-1.5 shadow-card backdrop-blur-md">
            <Pencil size={13} className="text-solar" strokeWidth={1.9} />
            <span className="text-[11.5px] text-ink-muted">
              Click to add vertices
              <span className="mx-1.5 text-ink-faint">·</span>
              double-click or click the first vertex to close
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
        <div className="absolute bottom-6 left-5 z-[600] rounded-xl border border-hairline bg-surface/95 px-3.5 py-3 shadow-card backdrop-blur-md">
          <p className="mb-2 text-[10px] uppercase tracking-[0.12em] text-ink-faint">Roof zones</p>
          {ZONE_ORDER.map((kind) => (
            <div key={kind} className="flex items-center gap-2 py-[3px]">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: ZONE_META[kind].hex, opacity: 0.9 }}
              />
              <span className="text-[11px] text-ink-muted">{ZONE_META[kind].label}</span>
            </div>
          ))}
        </div>
      )}

      {activeSite && activeAnalysis && !drawing && (
        <div className="absolute bottom-6 right-5 z-[600] flex items-center gap-2.5 rounded-xl border border-hairline bg-surface/95 px-3.5 py-2.5 shadow-card backdrop-blur-md">
          <Building2 size={14} className="text-solar" strokeWidth={1.8} />
          <div className="leading-tight">
            <p className="text-[11.5px] font-medium text-ink">{activeSite.name}</p>
            <p className="mt-0.5 font-mono text-[10.5px] text-ink-faint">
              {formatKw(activeAnalysis.recommendedKw)} · {formatNumber(activeAnalysis.plateCount, 0)} plates
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default MapWorkspace;
