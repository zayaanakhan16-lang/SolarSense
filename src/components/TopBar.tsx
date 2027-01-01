import { BarChart3, Download, Loader2, Map as MapIcon, Sun } from 'lucide-react';
import type { DateRange, Site, SolarAnalysis, ViewMode } from '../types/solar';
import { formatArea, formatKw } from '../utils/format';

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
  return (
    <header className="relative z-30 flex h-[72px] shrink-0 items-center gap-6 border-b border-hairline bg-forest px-6">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-hairline bg-surface">
          <Sun size={16} className="text-solar" strokeWidth={1.6} />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="text-[15px] font-semibold tracking-[-0.01em] text-ink">SolarSense</p>
          <p className="mt-0.5 truncate text-[12px] text-ink-muted">
            {site && analysis ? (
              <>
                <span className="text-ink/90">{site.name}</span>
                <span className="mx-1.5 text-ink-faint">·</span>
                <span className="font-mono text-[11.5px] text-solar">{formatKw(analysis.recommendedKw)}</span>
                <span className="mx-1.5 text-ink-faint">·</span>
                <span className="font-mono text-[11.5px]">{formatArea(analysis.polygonAreaM2)}</span>
              </>
            ) : (
              'No roof selected — draw or pick a roof'
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-1 justify-center">
        <div className="flex items-center gap-1 rounded-full border border-hairline bg-surface p-1">
          {VIEWS.map(({ id, label, icon: Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onViewChange(id)}
                aria-pressed={active}
                className={`flex items-center gap-1.5 rounded-full px-5 py-1.5 text-[12.5px] font-medium transition-colors duration-200 ${
                  active ? 'bg-[#F8FAF8] text-forest' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon size={13} strokeWidth={active ? 2.1 : 1.7} />
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="hidden items-center gap-3 rounded-xl border border-hairline bg-surface px-3 py-1.5 md:flex">
          <label className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.12em] text-ink-faint">Start</span>
            <input
              type="date"
              value={range.start}
              max={range.end}
              onChange={(event) => onRangeChange({ ...range, start: event.target.value })}
              aria-label="Start date"
              className="w-[104px] bg-transparent font-mono text-[11px] text-ink-muted outline-none [color-scheme:dark] hover:text-ink focus:text-ink"
            />
          </label>
          <span className="h-4 w-px bg-hairline" />
          <label className="flex items-center gap-1.5">
            <span className="text-[10px] uppercase tracking-[0.12em] text-ink-faint">End</span>
            <input
              type="date"
              value={range.end}
              min={range.start}
              onChange={(event) => onRangeChange({ ...range, end: event.target.value })}
              aria-label="End date"
              className="w-[104px] bg-transparent font-mono text-[11px] text-ink-muted outline-none [color-scheme:dark] hover:text-ink focus:text-ink"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={onExportPdf}
          disabled={!analysis || exporting}
          className="flex items-center gap-2 rounded-xl border border-solar/40 bg-solar/15 px-4 py-2 text-[12.5px] font-medium text-solar transition-colors duration-200 hover:border-solar/70 hover:bg-solar/25 disabled:opacity-40"
        >
          {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} strokeWidth={1.8} />}
          Export PDF
        </button>
      </div>
    </header>
  );
}

export default TopBar;
