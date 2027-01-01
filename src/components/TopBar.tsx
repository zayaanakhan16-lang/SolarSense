import { CalendarRange, Download, Loader2, Map as MapIcon, BarChart3, Sun } from 'lucide-react';
import type { DateRange, Site, SolarAnalysis, ViewMode } from '../types/solar';
import { formatArea, formatKw } from '../utils/format';
import { QUOTE_STATUS_META } from '../engine/solarPhysics';

interface TopBarProps {
  view: ViewMode;
  onViewChange: (view: ViewMode) => void;
  site: Site | null;
  analysis: SolarAnalysis | null;
  range: DateRange;
  onRangeChange: (range: DateRange) => void;
  onExportPdf: () => void;
  exporting: boolean;
}

const VIEWS: Array<{ id: ViewMode; label: string; icon: typeof MapIcon }> = [
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function TopBar({
  view,
  onViewChange,
  site,
  analysis,
  range,
  onRangeChange,
  onExportPdf,
  exporting,
}: TopBarProps) {
  const statusMeta = analysis ? QUOTE_STATUS_META[analysis.quote.status] : null;

  return (
    <header className="relative z-30 flex h-[68px] shrink-0 items-center gap-4 border-b border-hairline bg-forest-mid/95 px-5 backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-solar/30 bg-solar/10">
          <Sun size={18} className="text-solar" strokeWidth={1.6} />
        </div>
        <div className="min-w-0">
          <div className="flex items-baseline gap-2">
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink">SolarSense</span>
            <span className="hidden text-[10px] font-medium uppercase tracking-[0.18em] text-ink-faint lg:inline">
              Satellite Audit
            </span>
          </div>
          {site && analysis ? (
            <div className="mt-0.5 flex min-w-0 items-center gap-2 text-[11.5px] text-ink-muted">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: statusMeta?.hex ?? '#34D399' }}
              />
              <span className="truncate font-medium text-ink">{site.name}</span>
              <span className="text-ink-faint">—</span>
              <span className="shrink-0 font-mono text-[11px] text-solar">{formatKw(analysis.recommendedKw)}</span>
              <span className="text-ink-faint">—</span>
              <span className="shrink-0 font-mono text-[11px]">{formatArea(analysis.polygonAreaM2)}</span>
            </div>
          ) : (
            <div className="mt-0.5 text-[11.5px] text-ink-muted">No roof selected — draw or pick a site</div>
          )}
        </div>
      </div>

      <div className="flex flex-1 justify-center">
        <div className="flex items-center gap-1 rounded-full border border-hairline bg-forest-deep/70 p-1">
          {VIEWS.map(({ id, label, icon: Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onViewChange(id)}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[12px] font-medium transition-all duration-200 ${
                  active
                    ? 'bg-[#F8FAF8] text-forest shadow-[0_2px_10px_-4px_rgba(0,0,0,0.7)]'
                    : 'text-ink-muted hover:text-ink'
                }`}
                aria-pressed={active}
              >
                <Icon size={13} strokeWidth={active ? 2 : 1.7} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="hidden items-center gap-2 rounded-xl border border-hairline bg-forest-deep/60 px-3 py-1.5 md:flex">
          <CalendarRange size={14} className="text-ink-faint" strokeWidth={1.7} />
          <input
            type="date"
            value={range.start}
            max={range.end}
            onChange={(event) => onRangeChange({ ...range, start: event.target.value })}
            className="w-[112px] bg-transparent font-mono text-[11px] text-ink-muted outline-none [color-scheme:dark] hover:text-ink focus:text-ink"
            aria-label="Audit start date"
          />
          <span className="text-[10px] uppercase tracking-wider text-ink-faint">to</span>
          <input
            type="date"
            value={range.end}
            min={range.start}
            onChange={(event) => onRangeChange({ ...range, end: event.target.value })}
            className="w-[112px] bg-transparent font-mono text-[11px] text-ink-muted outline-none [color-scheme:dark] hover:text-ink focus:text-ink"
            aria-label="Audit end date"
          />
        </div>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={!analysis || exporting}
          className="group flex items-center gap-2 rounded-xl border border-solar/40 bg-solar/15 px-3.5 py-2 text-[12px] font-medium text-solar transition-all duration-200 hover:border-solar/70 hover:bg-solar/25 hover:shadow-gold disabled:opacity-40"
        >
          {exporting ? (
            <Loader2 size={14} className="animate-spin" strokeWidth={2} />
          ) : (
            <Download size={14} strokeWidth={1.8} className="transition-transform duration-200 group-hover:translate-y-[1px]" />
          )}
          <span className="hidden sm:inline">Export Audit PDF</span>
        </button>
      </div>
    </header>
  );
}

export default TopBar;
