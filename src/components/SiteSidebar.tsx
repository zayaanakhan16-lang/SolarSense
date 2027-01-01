import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Filter,
  MapPin,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  X,
} from 'lucide-react';
import type { LatLng, QuoteRisk, RiskFilter, Site, SolarAnalysis, SortMode } from '../types/solar';
import { QUOTE_STATUS_META } from '../engine/solarPhysics';
import { formatArea, formatKw } from '../utils/format';

interface SiteSidebarProps {
  sites: Site[];
  activeSiteId: string | null;
  analyses: Record<string, SolarAnalysis>;
  filter: RiskFilter;
  sort: SortMode;
  search: string;
  onFilterChange: (filter: RiskFilter) => void;
  onSortChange: (sort: SortMode) => void;
  onSearchChange: (search: string) => void;
  onSelectSite: (id: string) => void;
  onDeleteSite: (id: string) => void;
  onStartDrawing: () => void;
}

const FILTERS: Array<{ id: RiskFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'green', label: 'Green' },
  { id: 'amber', label: 'Amber' },
  { id: 'red', label: 'Red' },
];

const SORTS: Array<{ id: SortMode; label: string }> = [
  { id: 'name', label: 'Name' },
  { id: 'area', label: 'Area' },
  { id: 'kw', label: 'kW' },
];

const RISK_ICON: Record<QuoteRisk, typeof ShieldCheck> = {
  GREEN: ShieldCheck,
  AMBER: ShieldQuestion,
  RED: ShieldAlert,
};

/** Normalises a roof ring into a compact 44x34 SVG outline thumbnail. */
export function thumbnailPath(polygon: LatLng[], width = 44, height = 34, pad = 4): string {
  if (polygon.length < 3) return '';
  const lats = polygon.map((p) => p.lat);
  const lngs = polygon.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const spanLat = maxLat - minLat || 1e-6;
  const spanLng = maxLng - minLng || 1e-6;
  const scale = Math.min((width - pad * 2) / spanLng, (height - pad * 2) / spanLat);
  const offsetX = (width - spanLng * scale) / 2;
  const offsetY = (height - spanLat * scale) / 2;

  const points = polygon.map((p) => {
    const x = offsetX + (p.lng - minLng) * scale;
    const y = offsetY + (maxLat - p.lat) * scale;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  return `M ${points.join(' L ')} Z`;
}

function SiteCard({
  site,
  analysis,
  active,
  onSelect,
  onDelete,
}: {
  site: Site;
  analysis: SolarAnalysis | undefined;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const status = analysis?.quote.status ?? 'GREEN';
  const meta = QUOTE_STATUS_META[status];
  const RiskIcon = RISK_ICON[status];
  const path = useMemo(() => thumbnailPath(site.polygon), [site.polygon]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect();
        }
      }}
      className={`group relative cursor-pointer rounded-xl border bg-surface p-3 transition-all duration-200 ${
        active
          ? 'border-solar/70 bg-surface-raised shadow-[0_0_0_1px_rgba(212,180,106,0.35),0_14px_30px_-18px_rgba(212,180,106,0.5)]'
          : 'border-hairline hover:border-hairline-bright hover:bg-surface-raised'
      }`}
    >
      <div className="flex items-start gap-3">
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors duration-200 ${
            active ? 'border-solar/40 bg-solar/10' : 'border-hairline bg-forest-deep/60'
          }`}
        >
          <svg width="44" height="34" viewBox="0 0 44 34" aria-hidden="true">
            <defs>
              <pattern id={`hatch-${site.id}`} width="4" height="4" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
                <line x1="0" y1="0" x2="0" y2="4" stroke={active ? '#D4B46A' : '#3B5245'} strokeWidth="0.7" />
              </pattern>
            </defs>
            <path d={path} fill={`url(#hatch-${site.id})`} opacity={0.55} />
            <path
              d={path}
              fill="none"
              stroke={active ? '#D4B46A' : '#7E948A'}
              strokeWidth={active ? 1.5 : 1.1}
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className={`truncate text-[12.5px] font-medium ${active ? 'text-ink' : 'text-ink/90'}`}>
              {site.name}
            </p>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onDelete();
              }}
              aria-label={`Delete ${site.name}`}
              className="shrink-0 rounded-md p-1 text-ink-faint opacity-0 transition-all duration-150 hover:bg-status-red/10 hover:text-status-red group-hover:opacity-100 focus:opacity-100"
            >
              <Trash2 size={12} strokeWidth={1.8} />
            </button>
          </div>

          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-ink-muted">
            <MapPin size={10} strokeWidth={1.8} className="shrink-0 text-ink-faint" />
            <span className="truncate">{site.city}</span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-[11.5px] font-medium text-solar">
                {analysis ? formatKw(analysis.recommendedKw) : '— kW'}
              </span>
              <span className="text-[10px] text-ink-faint">
                {analysis ? formatArea(analysis.polygonAreaM2) : ''}
              </span>
            </div>
            <span
              className={`flex items-center gap-1 rounded-full border px-1.5 py-[2px] text-[9px] font-semibold tracking-[0.06em] ${meta.border} ${meta.bg} ${meta.text}`}
            >
              <RiskIcon size={9} strokeWidth={2.4} />
              {meta.label}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SiteSidebar({
  sites,
  activeSiteId,
  analyses,
  filter,
  sort,
  search,
  onFilterChange,
  onSortChange,
  onSearchChange,
  onSelectSite,
  onDeleteSite,
  onStartDrawing,
}: SiteSidebarProps) {
  const [showSort, setShowSort] = useState(false);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = sites.filter((site) => {
      const matchesTerm =
        term.length === 0 ||
        site.name.toLowerCase().includes(term) ||
        site.city.toLowerCase().includes(term);
      if (!matchesTerm) return false;
      if (filter === 'all') return true;
      const status = analyses[site.id]?.quote.status;
      return status?.toLowerCase() === filter;
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'area') {
        return (analyses[b.id]?.polygonAreaM2 ?? 0) - (analyses[a.id]?.polygonAreaM2 ?? 0);
      }
      return (analyses[b.id]?.recommendedKw ?? 0) - (analyses[a.id]?.recommendedKw ?? 0);
    });
  }, [sites, analyses, filter, sort, search]);

  return (
    <aside className="flex h-full w-[310px] shrink-0 flex-col border-l border-hairline bg-forest-mid/80">
      <div className="border-b border-hairline px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[12.5px] font-semibold tracking-[0.01em] text-ink">Site List</h2>
            <span className="rounded-full bg-solar/12 px-1.5 py-[1px] font-mono text-[9.5px] text-solar">
              {sites.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onStartDrawing}
            className="flex items-center gap-1 rounded-lg border border-hairline px-2 py-1 text-[10.5px] text-ink-muted transition-colors duration-200 hover:border-solar/50 hover:text-solar"
          >
            <Plus size={11} strokeWidth={2} />
            New roof
          </button>
        </div>

        <div className="relative mt-3">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
          <input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search sites..."
            className="w-full rounded-lg border border-hairline bg-forest-deep/70 py-1.5 pl-8 pr-7 text-[11.5px] text-ink placeholder:text-ink-faint outline-none transition-colors duration-200 focus:border-solar/50"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-faint hover:text-ink"
            >
              <X size={11} strokeWidth={2} />
            </button>
          )}
        </div>

        <div className="mt-2.5 flex items-center gap-1.5">
          <div className="flex flex-1 items-center gap-1 rounded-lg border border-hairline bg-forest-deep/40 p-0.5">
            <Filter size={10} className="ml-1.5 shrink-0 text-ink-faint" strokeWidth={2} />
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onFilterChange(item.id)}
                className={`flex-1 rounded-md px-1 py-1 text-[10px] font-medium transition-all duration-150 ${
                  filter === item.id ? 'bg-[#F8FAF8] text-forest' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowSort((prev) => !prev)}
              aria-label="Sort sites"
              aria-expanded={showSort}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-medium transition-colors duration-200 ${
                showSort ? 'border-solar/50 text-solar' : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              <ArrowUpDown size={10} strokeWidth={2} />
              {SORTS.find((s) => s.id === sort)?.label}
            </button>
            {showSort && (
              <div className="absolute right-0 top-full z-20 mt-1 w-[86px] animate-scale-in overflow-hidden rounded-lg border border-hairline bg-surface shadow-float">
                {SORTS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSortChange(item.id);
                      setShowSort(false);
                    }}
                    className={`block w-full px-2.5 py-1.5 text-left text-[10.5px] transition-colors duration-150 hover:bg-surface-hover ${
                      sort === item.id ? 'text-solar' : 'text-ink-muted'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {visible.map((site) => (
          <SiteCard
            key={site.id}
            site={site}
            analysis={analyses[site.id]}
            active={site.id === activeSiteId}
            onSelect={() => onSelectSite(site.id)}
            onDelete={() => onDeleteSite(site.id)}
          />
        ))}
        {visible.length === 0 && (
          <div className="mt-8 rounded-xl border border-dashed border-hairline px-4 py-8 text-center">
            <p className="text-[11.5px] text-ink-muted">No sites match this filter.</p>
            <p className="mt-1 text-[10.5px] text-ink-faint">
              Draw a roof polygon on the map to start an audit.
            </p>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-hairline px-4 py-2.5">
        <span className="text-[10.5px] text-ink-faint">
          {visible.length} site{visible.length === 1 ? '' : 's'}
          {visible.length !== sites.length ? ` of ${sites.length}` : ''}
        </span>
        <span className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-faint">
          {sort === 'kw' ? 'sorted by kW' : sort === 'area' ? 'sorted by area' : 'sorted by name'}
        </span>
      </div>
    </aside>
  );
}

export default SiteSidebar;
