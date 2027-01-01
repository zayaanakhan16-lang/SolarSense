import { useMemo, useState } from 'react';
import { Building2, Info, Ruler, Save, Sun, X } from 'lucide-react';
import type { Site, SiteSettings, SolarAnalysis } from '../types/solar';
import { PANEL_WATT_OPTIONS, computeAnalysis } from '../engine/solarPhysics';
import type { ClimateDataset } from '../types/solar';
import { formatArea, formatKwh, formatKw, formatNumber, formatPkr } from '../utils/format';

interface SiteSettingsModalProps {
  site: Site;
  analysis: SolarAnalysis;
  climate: ClimateDataset;
  onClose: () => void;
  onSave: (site: Site) => void;
}

export function SiteSettingsModal({ site, analysis, climate, onClose, onSave }: SiteSettingsModalProps) {
  const [name, setName] = useState(site.name);
  const [city, setCity] = useState(site.city);
  const [settings, setSettings] = useState<SiteSettings>(site.settings);

  const patch = (partial: Partial<SiteSettings>) => setSettings((prev) => ({ ...prev, ...partial }));

  const preview = useMemo(
    () => computeAnalysis({ ...site, settings }, climate),
    [site, settings, climate],
  );

  const sliderProgress = ((settings.usableRoofFactor * 100 - 40) / (85 - 40)) * 100;

  const handleSave = () => {
    onSave({
      ...site,
      name: name.trim() || site.name,
      city: city.trim() || site.city,
      settings,
      updatedAt: new Date().toISOString(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-forest/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Roof settings"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-[600px] animate-scale-in overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
        <div className="flex items-start justify-between px-6 pb-4 pt-5">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Sun size={15} className="text-solar" strokeWidth={1.8} />
              Roof settings
            </h2>
            <p className="mt-1 text-[12px] text-ink-muted">The plan and the panel count update as you change these.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        <div className="max-h-[calc(92vh-170px)] space-y-5 overflow-y-auto px-6 pb-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                <Building2 size={11} strokeWidth={2} /> Roof name
              </span>
              <input value={name} onChange={(event) => setName(event.target.value)} className="field" />
            </label>
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                <Ruler size={11} strokeWidth={2} /> City / area
              </span>
              <input value={city} onChange={(event) => setCity(event.target.value)} className="field" />
            </label>
          </div>

          <div className="rounded-xl border border-hairline bg-forest px-4 py-4">
            <div className="flex items-baseline justify-between">
              <span className="text-[11px] uppercase tracking-[0.1em] text-ink-muted">Roof space you can use</span>
              <span className="font-mono text-[13px] text-solar">{(settings.usableRoofFactor * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={40}
              max={85}
              step={1}
              value={Math.round(settings.usableRoofFactor * 100)}
              onChange={(event) => patch({ usableRoofFactor: Number(event.target.value) / 100 })}
              style={{ ['--range-progress' as string]: `${sliderProgress}%` }}
              className="mt-3"
              aria-label="Usable roof percentage"
            />
            <div className="mt-2 flex justify-between text-[10.5px] text-ink-faint">
              <span>40% · tanks and parapets</span>
              <span>85% · clear roof</span>
            </div>
            <p className="mt-2.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-muted">
              <Info size={11} className="mt-[3px] shrink-0 text-ink-faint" strokeWidth={2} />
              That leaves {formatArea(preview.usableAreaM2)} of the {formatArea(analysis.polygonAreaM2)} roof for panels,
              walkways and clearance.
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-ink-muted">Panel size</span>
            <div className="flex items-center gap-1 rounded-xl border border-hairline bg-forest p-1">
              {PANEL_WATT_OPTIONS.map((watts) => (
                <button
                  key={watts}
                  type="button"
                  onClick={() => patch({ panelWatts: watts })}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-colors duration-150 ${
                    settings.panelWatts === watts ? 'bg-[#F8FAF8] text-forest' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {watts} W
                </button>
              ))}
            </div>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-ink-muted">
              Electricity tariff (PKR per unit)
            </span>
            <input
              type="number"
              min={1}
              step={1}
              value={settings.electricityTariffPkr}
              onChange={(event) => patch({ electricityTariffPkr: Math.max(1, Number(event.target.value) || 1) })}
              className="field font-mono"
            />
          </label>

          <div className="grid grid-cols-2 gap-4 rounded-xl border border-hairline bg-forest px-4 py-3 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">System</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatKw(preview.recommendedKw)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Panels</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatNumber(preview.panelCount, 0)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Units / yr</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatKwh(preview.annualKwh)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Savings / yr</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatPkr(preview.annualSavingsPkr)}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-hairline px-6 py-4">
          <span className="text-[11px] text-ink-faint">Saved in this browser.</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-ghost">
              Cancel
            </button>
            <button type="button" onClick={handleSave} className="btn-gold">
              <Save size={14} strokeWidth={1.9} />
              Save changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SiteSettingsModal;
