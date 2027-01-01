import { useMemo, useState } from 'react';
import { ArrowUpDown, Filter, MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type { LatLng, Site, SiteFilter, SolarAnalysis, SortMode } from '../types/solar';
import { formatArea, formatKw, formatNumber } from '../utils/format';

interface SiteSidebarProps {
  sites: Site[];
  activeSiteId: string | null;
  analyses: Record<string, SolarAnalysis>;
  filter: SiteFilter;
  sort: SortMode;
  search: string;
  onFilterChange: (filter: SiteFilter) => void;
  onSortChange: (sort: SortMode) => void;
  onSearchChange: (search: string) => void;
  onSelectSite: (id: string) => void;
  onDeleteSite: (id: string) => void;
  onEditSite: (id: string) => void;
  onStartDrawing: () => void;
}

const FILTERS: Array<{ id: SiteFilter; label: string }> = [
  { id: 'all', label: 'All roofs' },
  { id: 'large', label: 'Large roofs · 500 m² and up' },
  { id: 'small', label: 'Small roofs · under 500 m²' },
];

const SORTS: Array<{ id: SortMode; label: string }> = [
  { id: 'name', label: 'Name' },
  { id: 'area', label: 'Area' },
  { id: 'kw', label: 'kW' },
];

/** Normalises a roof ring into a compact SVG outline thumbnail. */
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
  onEdit,
  onDelete,
}: {
  site: Site;
  analysis: SolarAnalysis | undefined;
  active: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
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
      className={`group cursor-pointer rounded-xl border px-3.5 py-3 transition-colors duration-200 ${
        active ? 'border-solar/70 bg-surface' : 'border-hairline bg-surface/60 hover:border-hairline-bright hover:bg-surface'
      }`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-11 shrink-0 items-center justify-center rounded-lg border border-hairline bg-forest">
          <svg width="40" height="30" viewBox="0 0 44 34" aria-hidden="true">
            <path
              d={path}
              fill={active ? 'rgba(212,180,106,0.18)' : 'rgba(212,180,106,0.08)'}
              stroke={active ? '#D4B46A' : '#A98F52'}
              strokeWidth={1.3}
              strokeLinejoin="round"
            />
          </svg>
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[13px] font-medium text-ink">{site.name}</p>
            <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onEdit();
                }}
                aria-label={`Edit ${site.name}`}
                className="rounded-md p-1 text-ink-faint transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
              >
                <Pencil size={12} strokeWidth={1.8} />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete();
                }}
                aria-label={`Delete ${site.name}`}
                className="rounded-md p-1 text-ink-faint transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
              >
                <Trash2 size={12} strokeWidth={1.8} />
              </button>
            </div>
          </div>

          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-ink-muted">
            <MapPin size={10} strokeWidth={1.8} className="shrink-0 text-ink-faint" />
            {site.city}
          </p>

          <p className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap text-[10.5px] text-ink-muted">
            <span className="font-mono text-solar">{analysis ? formatKw(analysis.recommendedKw) : '— kW'}</span>
            <span className="text-ink-faint">·</span>
            <span className="font-mono">{analysis ? `${formatNumber(analysis.panelCount, 0)} panels` : '— panels'}</span>
            <span className="text-ink-faint">·</span>
            <span className="font-mono">{analysis ? formatArea(analysis.polygonAreaM2) : '— m²'}</span>
          </p>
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
  onEditSite,
  onStartDrawing,
}: SiteSidebarProps) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    const filtered = sites.filter((site) => {
      const matchesTerm =
        term.length === 0 || site.name.toLowerCase().includes(term) || site.city.toLowerCase().includes(term);
      if (!matchesTerm) return false;
      const area = analyses[site.id]?.polygonAreaM2 ?? 0;
      if (filter === 'large') return area >= 500;
      if (filter === 'small') return area < 500;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'area') return (analyses[b.id]?.polygonAreaM2 ?? 0) - (analyses[a.id]?.polygonAreaM2 ?? 0);
      return (analyses[b.id]?.recommendedKw ?? 0) - (analyses[a.id]?.recommendedKw ?? 0);
    });
  }, [sites, analyses, filter, sort, search]);

  return (
    <aside className="flex h-full w-[306px] shrink-0 flex-col border-l border-hairline bg-forest">
      <div className="px-5 pb-4 pt-5">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-ink">Roofs</h2>
          <button
            type="button"
            onClick={onStartDrawing}
            className="flex items-center gap-1.5 rounded-lg border border-hairline px-2.5 py-1.5 text-[11.5px] text-ink-muted transition-colors duration-200 hover:border-solar/50 hover:text-solar"
          >
            <Plus size={12} strokeWidth={2} />
            New roof
          </button>
        </div>

        <div className="relative mt-4">
          <Search
            size={13}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
            strokeWidth={1.8}
          />
          <input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search roofs..."
            aria-label="Search roofs"
            className="w-full rounded-xl border border-hairline bg-surface py-2 pl-9 pr-8 text-[12px] text-ink outline-none transition-colors duration-200 placeholder:text-ink-faint focus:border-solar/50"
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-faint transition-colors duration-150 hover:text-ink"
            >
              <X size={12} strokeWidth={2} />
            </button>
          )}
        </div>

        <div className="mt-2.5 flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setFilterOpen((prev) => !prev);
                setSortOpen(false);
              }}
              aria-expanded={filterOpen}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] transition-colors duration-200 ${
                filter === 'all' ? 'border-hairline text-ink-muted hover:text-ink' : 'border-solar/50 text-solar'
              }`}
            >
              <Filter size={11} strokeWidth={1.9} />
              Filter
            </button>
            {filterOpen && (
              <div className="absolute left-0 top-full z-20 mt-1.5 w-[214px] overflow-hidden rounded-xl border border-hairline bg-surface shadow-card">
                {FILTERS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      onFilterChange(option.id);
                      setFilterOpen(false);
                    }}
                    className={`block w-full px-3 py-2 text-left text-[11.5px] transition-colors duration-150 hover:bg-surface-hover ${
                      filter === option.id ? 'text-solar' : 'text-ink-muted'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setSortOpen((prev) => !prev);
                setFilterOpen(false);
              }}
              aria-expanded={sortOpen}
              className="flex items-center gap-1.5 rounded-lg border border-hairline px-2.5 py-1.5 text-[11.5px] text-ink-muted transition-colors duration-200 hover:text-ink"
            >
              <ArrowUpDown size={11} strokeWidth={1.9} />
              {SORTS.find((option) => option.id === sort)?.label}
            </button>
            {sortOpen && (
              <div className="absolute left-0 top-full z-20 mt-1.5 w-[118px] overflow-hidden rounded-xl border border-hairline bg-surface shadow-card">
                {SORTS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      onSortChange(option.id);
                      setSortOpen(false);
                    }}
                    className={`block w-full px-3 py-2 text-left text-[11.5px] transition-colors duration-150 hover:bg-surface-hover ${
                      sort === option.id ? 'text-solar' : 'text-ink-muted'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto px-4 pb-4">
        {visible.map((site) => (
          <SiteCard
            key={site.id}
            site={site}
            analysis={analyses[site.id]}
            active={site.id === activeSiteId}
            onSelect={() => onSelectSite(site.id)}
            onEdit={() => onEditSite(site.id)}
            onDelete={() => onDeleteSite(site.id)}
          />
        ))}
        {visible.length === 0 && (
          <div className="mt-6 rounded-xl border border-dashed border-hairline px-5 py-10 text-center">
            <p className="text-[12px] text-ink-muted">
              {sites.length === 0 ? 'No roofs yet.' : 'No roofs match this filter.'}
            </p>
            <p className="mt-1.5 text-[11.5px] text-ink-faint">Draw a roof on the map to start planning.</p>
          </div>
        )}
      </div>

      <div className="border-t border-hairline px-5 py-3">
        <span className="text-[11.5px] text-ink-faint">
          {visible.length} roof{visible.length === 1 ? '' : 's'}
          {visible.length !== sites.length ? ` of ${sites.length}` : ''}
        </span>
      </div>
    </aside>
  );
}

export default SiteSidebar;
