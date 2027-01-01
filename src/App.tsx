import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SiteSidebar from './components/SiteSidebar';
import MapWorkspace from './components/MapWorkspace';
import AnalyticsView from './components/AnalyticsView';
import SiteSettingsModal from './components/SiteSettingsModal';
import type {
  AiPlanResult,
  BasemapLayer,
  ClimateDataset,
  DateRange,
  LatLng,
  PanelLayout,
  Site,
  SiteFilter,
  SiteSettings,
  SolarAnalysis,
  SortMode,
  ViewMode,
} from './types/solar';
import { computeAnalysis, generatePanelLayout, panelCountForUsableArea, polygonAreaM2, polygonCentroid } from './engine/solarPhysics';
import { defaultDateRange, fetchClimate, regionalClimate } from './services/climateApi';
import { generateSolarPlan } from './services/groqService';
import { exportAuditPdf } from './utils/pdfExport';
import { DEFAULT_SETTINGS, PRESET_REGIONS, createSeedSites, createSiteFromPolygon } from './utils/seed';

const STORAGE_SITES = 'solarsense.sites.v4';
const STORAGE_RANGE = 'solarsense.range.v4';
const STORAGE_VIEW = 'solarsense.view.v4';

function normaliseSettings(raw: unknown): SiteSettings {
  const value = (raw ?? {}) as Partial<SiteSettings>;
  const usable = Number(value.usableRoofFactor);
  const tariff = Number(value.electricityTariffPkr);
  const watts = Number(value.panelWatts);
  return {
    usableRoofFactor: Number.isFinite(usable) ? Math.min(0.85, Math.max(0.4, usable)) : DEFAULT_SETTINGS.usableRoofFactor,
    electricityTariffPkr: Number.isFinite(tariff) && tariff > 0 ? tariff : DEFAULT_SETTINGS.electricityTariffPkr,
    panelWatts: Number.isFinite(watts) && watts >= 400 && watts <= 800 ? watts : DEFAULT_SETTINGS.panelWatts,
  };
}

function normaliseSite(raw: unknown): Site | null {
  const value = raw as Partial<Site> | null;
  if (!value || typeof value.id !== 'string' || !Array.isArray(value.polygon) || value.polygon.length < 3) return null;
  return {
    id: value.id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name : 'Roof',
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
    const sites = parsed.map(normaliseSite).filter((site): site is Site => site !== null);
    return sites.length > 0 ? sites : createSeedSites();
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
  const stored = localStorage.getItem(STORAGE_VIEW);
  return stored === 'analytics' ? 'analytics' : 'map';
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
  const centre = polygonCentroid(polygon);
  let best = { label: 'Custom area', distance: Number.POSITIVE_INFINITY };
  for (const region of PRESET_REGIONS) {
    const distance = Math.hypot(centre.lat - region.lat, centre.lng - region.lng);
    if (distance < best.distance) best = { label: `${region.label}, Pakistan`, distance };
  }
  return best.distance < 0.75 ? best.label : 'Custom area';
}

function requestedPanels(site: Site): number {
  const usable = polygonAreaM2(site.polygon) * Math.min(0.85, Math.max(0.4, site.settings.usableRoofFactor));
  return panelCountForUsableArea(usable);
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
  const [showPanels, setShowPanels] = useState(true);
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

  /** Layouts and analyses share one pass so the panels on the map and the numbers never disagree. */
  const { analyses, layouts } = useMemo(() => {
    const analysisMap: Record<string, SolarAnalysis> = {};
    const layoutMap: Record<string, PanelLayout> = {};
    for (const site of sites) {
      const centre = polygonCentroid(site.polygon);
      const climate = climates[site.id] ?? regionalClimate(centre.lat, centre.lng);
      const layout = generatePanelLayout(site.polygon, requestedPanels(site));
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
    const centre = polygonCentroid(activeSite.polygon);
    return climates[activeSite.id] ?? regionalClimate(centre.lat, centre.lng);
  }, [activeSite, climates]);
  const settingsSite = settingsSiteId ? sites.find((site) => site.id === settingsSiteId) ?? null : null;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SITES, JSON.stringify(sites));
    } catch {
      /* storage blocked — the app keeps working in memory */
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
    const centre = polygonCentroid(activeSite.polygon);
    const token = ++fetchToken.current;
    setClimateLoading(true);
    fetchClimate(centre.lat, centre.lng, range)
      .then((dataset) => {
        if (token !== fetchToken.current) return;
        setClimates((prev) => ({ ...prev, [activeSite.id]: dataset }));
      })
      .catch(() => {
        if (token !== fetchToken.current) return;
        setClimates((prev) => ({ ...prev, [activeSite.id]: regionalClimate(centre.lat, centre.lng) }));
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

  const handleOpenOnMap = useCallback(
    (id: string) => {
      handleSelectSite(id);
      setView('map');
    },
    [handleSelectSite],
  );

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
    const namedSite: Site = { ...site, name: `Roof ${nextIndex}`, city: cityForPolygon(points) };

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
      exportAuditPdf({ site: activeSite, analysis: activeAnalysis, climate: activeClimate, range, aiPlan });
    } finally {
      window.setTimeout(() => setExporting(false), 600);
    }
  }, [activeSite, activeAnalysis, activeClimate, range, aiPlan]);

  return (
    <div className="h-full w-full bg-forest p-3">
      <div className="flex h-full overflow-hidden rounded-2xl border border-hairline bg-surface/40">
        <main className="relative flex min-w-0 flex-1 flex-col">
          {view === 'map' && (
            <MapWorkspace
              sites={sites}
              activeSiteId={activeSiteId}
              analyses={analyses}
              layout={activeLayout}
              showPanels={showPanels}
              basemap={basemap}
              drawing={drawing}
              draft={draft}
              focusSignal={focusSignal}
              view={view}
              onViewChange={setView}
              onSelectSite={handleSelectSite}
              onTogglePanels={() => setShowPanels((prev) => !prev)}
              onBasemapChange={setBasemap}
              onToggleDrawing={handleToggleDrawing}
              onAddDraftPoint={handleAddDraftPoint}
              onFinishDraft={handleFinishDraft}
              onCancelDraft={handleCancelDraft}
              onDeleteSite={() => activeSiteId && handleDeleteSite(activeSiteId)}
              onFocusActive={() => setFocusSignal((prev) => prev + 1)}
            />
          )}

          {view === 'analytics' && (
            <AnalyticsView
              site={activeSite}
              analysis={activeAnalysis}
              layout={activeLayout}
              climate={activeClimate}
              climateLoading={climateLoading}
              range={range}
              view={view}
              aiPlan={aiPlan}
              aiLoading={aiLoading}
              exporting={exporting}
              onViewChange={setView}
              onRangeChange={handleRangeChange}
              onExportPdf={handleExportPdf}
              onGenerateAi={() => void handleGenerateAi()}
              onStartDrawing={handleStartDrawing}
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
          onSelectSite={handleOpenOnMap}
          onDeleteSite={handleDeleteSite}
          onEditSite={setSettingsSiteId}
          onStartDrawing={handleStartDrawing}
        />
      </div>

      {settingsSite && analyses[settingsSite.id] && (
        <SiteSettingsModal
          site={settingsSite}
          analysis={analyses[settingsSite.id]}
          climate={climates[settingsSite.id] ?? regionalClimate(settingsSite.polygon[0].lat, settingsSite.polygon[0].lng)}
          onClose={() => setSettingsSiteId(null)}
          onSave={handleSaveSite}
        />
      )}
    </div>
  );
}
