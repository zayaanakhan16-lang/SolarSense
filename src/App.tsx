import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopBar from './components/TopBar';
import SiteSidebar from './components/SiteSidebar';
import MapWorkspace from './components/MapWorkspace';
import AnalyticsView from './components/AnalyticsView';
import QuoteModal from './components/QuoteModal';
import type {
  AiPlanResult,
  BasemapLayer,
  ClimateDataset,
  DateRange,
  LatLng,
  RoofLayout,
  Site,
  SiteFilter,
  SiteSettings,
  SolarAnalysis,
  SortMode,
  ViewMode,
} from './types/solar';
import {
  PANEL_DENSITY_KW_PER_M2,
  computeAnalysis,
  generateRoofLayout,
  polygonAreaM2,
  polygonCentroid,
} from './engine/solarPhysics';
import { defaultDateRange, fetchClimate, regionalClimate } from './services/climateApi';
import { generateSolarPlan } from './services/groqService';
import { exportAuditPdf } from './utils/pdfExport';
import { DEFAULT_SETTINGS, PRESET_REGIONS, createSeedSites, createSiteFromPolygon } from './utils/seed';

const STORAGE_SITES = 'solarsense.sites.v3';
const STORAGE_RANGE = 'solarsense.range.v3';
const STORAGE_VIEW = 'solarsense.view.v3';

function normaliseSettings(raw: unknown): SiteSettings {
  const value = (raw ?? {}) as Partial<SiteSettings>;
  const usable = Number(value.usableRoofFactor);
  const tariff = Number(value.electricityTariffPkr);
  const watts = Number(value.panelWatts);
  return {
    usableRoofFactor: Number.isFinite(usable)
      ? Math.min(0.85, Math.max(0.4, usable))
      : DEFAULT_SETTINGS.usableRoofFactor,
    electricityTariffPkr: Number.isFinite(tariff) && tariff > 0 ? tariff : DEFAULT_SETTINGS.electricityTariffPkr,
    solarDensity:
      value.solarDensity === 'Low' || value.solarDensity === 'Medium' || value.solarDensity === 'High'
        ? value.solarDensity
        : DEFAULT_SETTINGS.solarDensity,
    panelWatts: Number.isFinite(watts) && watts >= 250 && watts <= 800 ? watts : DEFAULT_SETTINGS.panelWatts,
  };
}

function normaliseSite(raw: unknown): Site | null {
  const value = raw as Partial<Site> | null;
  if (!value || typeof value.id !== 'string' || !Array.isArray(value.polygon) || value.polygon.length < 3) {
    return null;
  }
  return {
    id: value.id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name : 'Roof site',
    city: typeof value.city === 'string' && value.city.trim() ? value.city : 'Custom area',
    polygon: value.polygon,
    settings: normaliseSettings(value.settings),
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  };
}

function loadSites(): Site[] {
  try {
    const raw = localStorage.getItem(STORAGE_SITES);
    if (!raw) return createSeedSites();
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return createSeedSites();
    return parsed.map(normaliseSite).filter((site): site is Site => site !== null);
  } catch {
    return createSeedSites();
  }
}

function loadRange(): DateRange {
  try {
    const raw = localStorage.getItem(STORAGE_RANGE);
    if (!raw) return defaultDateRange();
    const parsed = JSON.parse(raw) as DateRange;
    if (typeof parsed?.start === 'string' && typeof parsed?.end === 'string') return parsed;
    return defaultDateRange();
  } catch {
    return defaultDateRange();
  }
}

function loadView(): ViewMode {
  return localStorage.getItem(STORAGE_VIEW) === 'analytics' ? 'analytics' : 'map';
}

/** Rejects duplicate vertices produced by the double-click that closes a polygon. */
function dedupePoint(points: LatLng[], candidate: LatLng): LatLng[] {
  const last = points[points.length - 1];
  if (last) {
    const metres = Math.hypot((candidate.lat - last.lat) * 111320, (candidate.lng - last.lng) * 101000);
    if (metres < 1.6) return points;
  }
  return [...points, candidate];
}

function cityForPolygon(polygon: LatLng[]): string {
  const centroid = polygonCentroid(polygon);
  let best = { label: 'Custom area', distance: Number.POSITIVE_INFINITY };
  for (const region of PRESET_REGIONS) {
    const distance = Math.hypot(centroid.lat - region.lat, centroid.lng - region.lng);
    if (distance < best.distance) best = { label: `${region.label}, Pakistan`, distance };
  }
  return best.distance < 0.75 ? best.label : 'Custom area';
}

function plateCountFor(site: Site): number {
  const usable = polygonAreaM2(site.polygon) * Math.min(0.85, Math.max(0.4, site.settings.usableRoofFactor));
  const kw = usable * PANEL_DENSITY_KW_PER_M2;
  return Math.round((kw * 1000) / Math.max(250, site.settings.panelWatts));
}

export default function App() {
  const initialSites = useMemo(loadSites, []);
  const [sites, setSites] = useState<Site[]>(initialSites);
  const [activeSiteId, setActiveSiteId] = useState<string | null>(initialSites[0]?.id ?? null);
  const [view, setView] = useState<ViewMode>(loadView);
  const [range, setRange] = useState<DateRange>(loadRange);

  const [climates, setClimates] = useState<Record<string, ClimateDataset>>({});
  const [climateLoading, setClimateLoading] = useState(false);

  const [basemap, setBasemap] = useState<BasemapLayer>('satellite');
  const [showLayout, setShowLayout] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [focusSignal, setFocusSignal] = useState(0);

  const [settingsSiteId, setSettingsSiteId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [aiPlan, setAiPlan] = useState<AiPlanResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SiteFilter>('all');
  const [sort, setSort] = useState<SortMode>('name');

  const draftRef = useRef<LatLng[]>([]);
  draftRef.current = draft;
  const sitesRef = useRef<Site[]>(sites);
  sitesRef.current = sites;

  /** Layouts and analyses share one pass so the map plates and the KPI numbers never disagree. */
  const { analyses, layouts } = useMemo(() => {
    const analysisMap: Record<string, SolarAnalysis> = {};
    const layoutMap: Record<string, RoofLayout> = {};
    for (const site of sites) {
      const centroid = polygonCentroid(site.polygon);
      const climate = climates[site.id] ?? regionalClimate(centroid.lat, centroid.lng);
      const layout = generateRoofLayout(site.polygon, plateCountFor(site));
      layoutMap[site.id] = layout;
      analysisMap[site.id] = computeAnalysis(site, climate, layout);
    }
    return { analyses: analysisMap, layouts: layoutMap };
  }, [sites, climates]);

  const activeSite = useMemo(() => sites.find((site) => site.id === activeSiteId) ?? null, [sites, activeSiteId]);
  const activeAnalysis = activeSiteId ? analyses[activeSiteId] ?? null : null;
  const activeLayout = activeSiteId ? layouts[activeSiteId] ?? null : null;
  const activeClimate = useMemo(() => {
    if (!activeSite) return null;
    const centroid = polygonCentroid(activeSite.polygon);
    return climates[activeSite.id] ?? regionalClimate(centroid.lat, centroid.lng);
  }, [activeSite, climates]);
  const settingsSite = settingsSiteId ? sites.find((site) => site.id === settingsSiteId) ?? null : null;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SITES, JSON.stringify(sites));
    } catch {
      /* storage blocked — app keeps working in-memory */
    }
  }, [sites]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RANGE, JSON.stringify(range));
      localStorage.setItem(STORAGE_VIEW, view);
    } catch {
      /* ignore */
    }
  }, [range, view]);

  const fetchToken = useRef(0);
  useEffect(() => {
    if (!activeSite) return undefined;
    const centroid = polygonCentroid(activeSite.polygon);
    const token = ++fetchToken.current;
    setClimateLoading(true);
    fetchClimate(centroid.lat, centroid.lng, range)
      .then((dataset) => {
        if (token !== fetchToken.current) return;
        setClimates((prev) => ({ ...prev, [activeSite.id]: dataset }));
      })
      .catch(() => {
        if (token !== fetchToken.current) return;
        setClimates((prev) => ({ ...prev, [activeSite.id]: regionalClimate(centroid.lat, centroid.lng) }));
      })
      .finally(() => {
        if (token === fetchToken.current) setClimateLoading(false);
      });
    return undefined;
  }, [activeSite, range]);

  const handleSelectSite = useCallback((id: string) => {
    setActiveSiteId(id);
    setAiPlan(null);
    setDrawing(false);
    setDraft([]);
    setFocusSignal((prev) => prev + 1);
  }, []);

  const handleDeleteSite = useCallback(
    (id: string) => {
      const target = sites.find((site) => site.id === id);
      if (!target) return;
      if (!window.confirm(`Delete "${target.name}" and its solar plan?`)) return;
      setSites((prev) => {
        const next = prev.filter((site) => site.id !== id);
        setActiveSiteId((current) => (current === id ? next[0]?.id ?? null : current));
        return next;
      });
      setAiPlan(null);
    },
    [sites],
  );

  const handleSaveSite = useCallback((updated: Site) => {
    setSites((prev) => prev.map((site) => (site.id === updated.id ? updated : site)));
    setSettingsSiteId(null);
    setAiPlan(null);
  }, []);

  const handleStartDrawing = useCallback(() => {
    setView('map');
    setDrawing(true);
    setDraft([]);
  }, []);

  const handleAddDraftPoint = useCallback((point: LatLng) => {
    setDraft((prev) => dedupePoint(prev, point));
  }, []);

  const handleFinishDraft = useCallback(() => {
    const points = draftRef.current;
    if (points.length < 3) return;
    const nextIndex = sitesRef.current.length + 1;
    const site = createSiteFromPolygon(points, nextIndex);
    const namedSite: Site = { ...site, name: `Roof Site ${nextIndex}`, city: cityForPolygon(points) };

    draftRef.current = [];
    setDraft([]);
    setDrawing(false);
    setSites((prev) => [...prev, namedSite]);
    setActiveSiteId(namedSite.id);
    setAiPlan(null);
    setFocusSignal((prev) => prev + 1);
    setSettingsSiteId(namedSite.id);
  }, []);

  const handleCancelDraft = useCallback(() => {
    draftRef.current = [];
    setDrawing(false);
    setDraft([]);
  }, []);

  const handleToggleDrawing = useCallback(() => {
    setView('map');
    if (drawing) {
      draftRef.current = [];
      setDraft([]);
      setDrawing(false);
      return;
    }
    setDrawing(true);
  }, [drawing]);

  const handleRangeChange = useCallback((next: DateRange) => {
    setRange(next);
    setAiPlan(null);
  }, []);

  const handleGenerateAi = useCallback(async () => {
    if (!activeSite || !activeAnalysis || !activeClimate) return;
    setAiLoading(true);
    try {
      const result = await generateSolarPlan({ site: activeSite, analysis: activeAnalysis, climate: activeClimate });
      setAiPlan(result);
    } finally {
      setAiLoading(false);
    }
  }, [activeSite, activeAnalysis, activeClimate]);

  const handleExportPdf = useCallback(() => {
    if (!activeSite || !activeAnalysis || !activeClimate) return;
    setExporting(true);
    try {
      exportAuditPdf({
        site: activeSite,
        analysis: activeAnalysis,
        climate: activeClimate,
        range,
        aiPlan,
      });
    } finally {
      window.setTimeout(() => setExporting(false), 600);
    }
  }, [activeSite, activeAnalysis, activeClimate, range, aiPlan]);

  return (
    <div className="flex h-full flex-col bg-forest text-ink">
      <TopBar
        view={view}
        onViewChange={setView}
        site={activeSite}
        analysis={activeAnalysis}
        range={range}
        onRangeChange={handleRangeChange}
        onExportPdf={handleExportPdf}
        exporting={exporting}
      />

      <div className="flex min-h-0 flex-1">
        <main className="relative min-w-0 flex-1">
          {view === 'map' ? (
            <MapWorkspace
              sites={sites}
              activeSiteId={activeSiteId}
              analyses={analyses}
              layout={activeLayout}
              showLayout={showLayout}
              basemap={basemap}
              drawing={drawing}
              draft={draft}
              focusSignal={focusSignal}
              onSelectSite={handleSelectSite}
              onToggleLayout={() => setShowLayout((prev) => !prev)}
              onBasemapChange={setBasemap}
              onToggleDrawing={handleToggleDrawing}
              onAddDraftPoint={handleAddDraftPoint}
              onFinishDraft={handleFinishDraft}
              onCancelDraft={handleCancelDraft}
              onDeleteSite={() => activeSiteId && handleDeleteSite(activeSiteId)}
              onFocusActive={() => setFocusSignal((prev) => prev + 1)}
            />
          ) : (
            <AnalyticsView
              site={activeSite}
              analysis={activeAnalysis}
              climate={activeClimate}
              climateLoading={climateLoading}
              range={range}
              aiPlan={aiPlan}
              aiLoading={aiLoading}
              onGenerateAi={() => void handleGenerateAi()}
            />
          )}
        </main>

        <SiteSidebar
          sites={sites}
          activeSiteId={activeSiteId}
          analyses={analyses}
          filter={filter}
          sort={sort}
          search={search}
          onFilterChange={setFilter}
          onSortChange={setSort}
          onSearchChange={setSearch}
          onSelectSite={handleSelectSite}
          onDeleteSite={handleDeleteSite}
          onEditSite={setSettingsSiteId}
          onStartDrawing={handleStartDrawing}
        />
      </div>

      {settingsSite && analyses[settingsSite.id] && (
        <QuoteModal
          site={settingsSite}
          analysis={analyses[settingsSite.id]}
          onClose={() => setSettingsSiteId(null)}
          onSave={handleSaveSite}
        />
      )}
    </div>
  );
}
