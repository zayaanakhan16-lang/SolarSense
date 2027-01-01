import { BarChart3, Map as MapIcon } from 'lucide-react';
import type { ViewMode } from '../types/solar';

const VIEWS: Array<{ id: ViewMode; label: string; icon: typeof MapIcon }> = [
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
];

export function ViewSwitcher({
  view,
  onChange,
  className = '',
}: {
  view: ViewMode;
  onChange: (view: ViewMode) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Views"
      className={`flex items-center gap-1 rounded-full border border-hairline bg-forest/85 p-1 backdrop-blur-md ${className}`}
    >
      {VIEWS.map(({ id, label, icon: Icon }) => {
        const active = view === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`flex items-center gap-1.5 rounded-full px-4 py-[5px] text-[12.5px] font-medium transition-colors duration-200 ${
              active ? 'bg-[#F8FAF8] text-forest' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon size={13} strokeWidth={active ? 2.1 : 1.7} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

export default ViewSwitcher;
