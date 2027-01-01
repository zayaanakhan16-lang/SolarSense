import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TopBar from './components/TopBar';
import SiteSidebar from './components/SiteSidebar';
import MapWorkspace from './components/MapWorkspace';
import AnalyticsView from './components/AnalyticsView';
import QuoteModal from './components/QuoteModal';
import type {
  AiAuditResult,
  BasemapLayer,
  ClimateDataset,
  DateRange,
  LatLng,
  RiskFilter,
  Site,
  SolarAnalysis,
  SortMode,
  ViewMode,
} from './types/solar';
import { computeAnalysis, generateSpatialGrid, polygonCentroid } from './engine/solarPhysics';
import { defaultDateRange, fetchClimate, regionalClimate } from './services/climateApi';
import { generateSolarAudit } from './services/groqService';
import { exportAuditPdf } from './utils/pdfExport';
import { PRESET_REGIONS, createSeedSites, createSiteFromPolygon } from './utils/seed';

const STORAGE_SITES = 'solarsense.sites.v2';
const STORAGE_RANGE = 'solarsense.range.v2';
const STORAGE_VIEW = 'solarsense.view.v2';

function loadSites(): Site[] {
  try {
    const raw = localStorage.getItem(STORAGE_SITES);
    if (!raw) return createSeedSites();
    const parsed = JSON.parse(raw) as Site[];
    if (!Array.isArray(parsed)) return createSeedSites();
    const valid = parsed.filter(
      (site) =>
        site &&
        typeof site.id === 'string' &&
        Array.isArray(site.polygon) &&
        site.polygon.length >= 3 &&
        site.settings,
    );
    return valid.length > 0 ? valid : [];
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
  const raw = localStorage.getItem(STORAGE_VIEW);
  return raw === 'analytics' ? 'analytics' : 'map';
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

export default function App() {
  const [sites, setSites] = useState<Site[]>(loadSites);
  const [activeSiteId, setActiveSiteId] = useState<string | null>(() => loadSites()[0]?.id ?? null);
  const [view, setView] = useState<ViewMode>(loadView);
  const [range, setRange] = useState<DateRange>(loadRange);

  const [climates, setClimates] = useState<Record<string, ClimateDataset>>({});
  const [climateLoading, setClimateLoading] = useState(false);

  const [basemap, setBasemap] = useState<BasemapLayer>('satellite');
  const [showGrid, setShowGrid] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const [focusSignal, setFocusSignal] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [aiAudit, setAiAudit] = useState<AiAuditResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RiskFilter>('all');
  const [sort, setSort] = useState<SortMode>('name');

  const draftRef = useRef<LatLng[]>([]);
  draftRef.current = draft;
  const sitesRef = useRef<Site[]>(sites);
  sitesRef.current = sites;

  const activeSite = useMemo(
    () => sites.find((site) => site.id === activeSiteId) ?? null,
    [sites, activeSiteId],
  );

  const analyses = useMemo(() => {
    const map: Record<string, SolarAnalysis> = {};
    for (const site of sites) {
      const climate = climates[site.id] ?? regionalClimate(polygonCentroid(site.polygon).lat, polygonCentroid(site.polygon).lng);
      map[site.id] = computeAnalysis(site, climate);
    }
    return map;
  }, [sites, climates]);

  const activeAnalysis = activeSiteId ? analyses[activeSiteId] ?? null : null;
  const activeClimate = useMemo(() => {
    if (!activeSite) return null;
    return (
      climates[activeSite.id] ??
      regionalClimate(polygonCentroid(activeSite.polygon).lat, polygonCentroid(activeSite.polygon).lng)
    );
  }, [activeSite, climates]);

  const grid = useMemo(() => (activeSite ? generateSpatialGrid(activeSite.polygon) : null), [activeSite]);

  /* ---------------- persistence ---------------- */
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SITES, JSON.stringify(sites));
    } catch {
      /* storage full or blocked — app keeps working in-memory */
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

  /* ---------------- live climate ---------------- */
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
        setClimates((prev) => ({
          ...prev,
          [activeSite.id]: regionalClimate(centroid.lat, centroid.lng),
        }));
      })
      .finally(() => {
        if (token === fetchToken.current) setClimateLoading(false);
      });
    return undefined;
  }, [activeSite, range]);

  /* ---------------- handlers ---------------- */
  const handleSelectSite = useCallback((id: string) => {
    setActiveSiteId(id);
    setAiAudit(null);
    setDrawing(false);
    setDraft([]);
    setFocusSignal((prev) => prev + 1);
  }, []);

  const handleDeleteSite = useCallback(
    (id: string) => {
      const target = sites.find((site) => site.id === id);
      if (!target) return;
      if (!window.confirm(`Delete "${target.name}" and its audit data?`)) return;
      setSites((prev) => {
        const next = prev.filter((site) => site.id !== id);
        setActiveSiteId((current) => (current === id ? next[0]?.id ?? null : current));
        return next;
      });
      setAiAudit(null);
    },
    [sites],
  );

  const handleSaveSite = useCallback((updated: Site) => {
    setSites((prev) => prev.map((site) => (site.id === updated.id ? updated : site)));
    setModalOpen(false);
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
    setAiAudit(null);
    setFocusSignal((prev) => prev + 1);
    setModalOpen(true);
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
    setAiAudit(null);
  }, []);

  const handleGenerateAi = useCallback(async () => {
    if (!activeSite || !activeAnalysis || !activeClimate) return;
    setAiLoading(true);
    try {
      const result = await generateSolarAudit({
        site: activeSite,
        analysis: activeAnalysis,
        climate: activeClimate,
      });
      setAiAudit(result);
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
        aiAudit,
      });
    } finally {
      window.setTimeout(() => setExporting(false), 600);
    }
  }, [activeSite, activeAnalysis, activeClimate, range, aiAudit]);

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
              grid={grid}
              showGrid={showGrid}
              basemap={basemap}
              drawing={drawing}
              draft={draft}
              focusSignal={focusSignal}
              onSelectSite={handleSelectSite}
              onToggleGrid={() => setShowGrid((prev) => !prev)}
              onBasemapChange={setBasemap}
              onToggleDrawing={handleToggleDrawing}
              onAddDraftPoint={handleAddDraftPoint}
              onFinishDraft={handleFinishDraft}
              onCancelDraft={handleCancelDraft}
              onEditQuote={() => setModalOpen(true)}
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
              aiAudit={aiAudit}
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
          onStartDrawing={handleStartDrawing}
        />
      </div>

      {modalOpen && activeSite && activeAnalysis && (
        <QuoteModal
          site={activeSite}
          analysis={activeAnalysis}
          onClose={() => setModalOpen(false)}
          onSave={handleSaveSite}
        />
      )}
    </div>
  );
}
