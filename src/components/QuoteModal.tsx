import { useMemo, useState } from 'react';
import { Building2, Info, Ruler, Save, SlidersHorizontal, X } from 'lucide-react';
import type { Site, SiteSettings, SolarAnalysis, SolarDensity } from '../types/solar';
import { PANEL_DENSITY_KW_PER_M2, generateRoofLayout } from '../engine/solarPhysics';
import { formatArea, formatKw, formatNumber, formatPkr } from '../utils/format';

interface QuoteModalProps {
  site: Site;
  analysis: SolarAnalysis;
  onClose: () => void;
  onSave: (site: Site) => void;
}

const DENSITIES: SolarDensity[] = ['Low', 'Medium', 'High'];
const PANEL_OPTIONS = [550, 575, 585, 620];

export function QuoteModal({ site, analysis, onClose, onSave }: QuoteModalProps) {
  const [name, setName] = useState(site.name);
  const [city, setCity] = useState(site.city);
  const [settings, setSettings] = useState<SiteSettings>(site.settings);

  const patch = (partial: Partial<SiteSettings>) => setSettings((prev) => ({ ...prev, ...partial }));

  const preview = useMemo(() => {
    const usable = analysis.polygonAreaM2 * settings.usableRoofFactor;
    const kw = usable * PANEL_DENSITY_KW_PER_M2;
    const requested = Math.round((kw * 1000) / Math.max(250, settings.panelWatts));
    const placed = generateRoofLayout(site.polygon, requested).plateTotals;
    const plates = placed.primary + placed.secondary || requested;
    const ratio = analysis.recommendedKw > 0.02 ? kw / analysis.recommendedKw : 0;
    const annualKwh = analysis.annualKwh * ratio;
    return { usable, kw, plates, annualKwh, annualSavings: annualKwh * settings.electricityTariffPkr };
  }, [analysis, settings, site.polygon]);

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
      aria-label="Roof and solar settings"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-[640px] animate-scale-in overflow-hidden rounded-2xl border border-hairline bg-surface shadow-card">
        <div className="flex items-start justify-between px-6 pb-4 pt-5">
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <SlidersHorizontal size={15} className="text-solar" strokeWidth={1.8} />
              Roof &amp; Solar Settings
            </h2>
            <p className="mt-1 text-[12px] text-ink-muted">
              The plate plan re-runs as you change these values.
            </p>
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

        <div className="max-h-[calc(92vh-160px)] space-y-5 overflow-y-auto px-6 pb-5">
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
              <span className="text-[11px] uppercase tracking-[0.1em] text-ink-muted">Usable roof</span>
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
              <span>40% · heavy parapets</span>
              <span>85% · clear roof</span>
            </div>
            <p className="mt-2.5 flex items-start gap-1.5 text-[11.5px] leading-relaxed text-ink-muted">
              <Info size={11} className="mt-[3px] shrink-0 text-ink-faint" strokeWidth={2} />
              Leaves out parapets, water tanks, stair cores and cleaning walkways —{' '}
              {formatArea(preview.usable)} of {formatArea(analysis.polygonAreaM2)}.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                Panel wattage (W)
              </span>
              <div className="flex items-center gap-1 rounded-xl border border-hairline bg-forest p-1">
                {PANEL_OPTIONS.map((watts) => (
                  <button
                    key={watts}
                    type="button"
                    onClick={() => patch({ panelWatts: watts })}
                    className={`flex-1 rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition-colors duration-150 ${
                      settings.panelWatts === watts ? 'bg-[#F8FAF8] text-forest' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {watts}
                  </button>
                ))}
              </div>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-ink-muted">
                Electricity tariff (PKR/kWh)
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
          </div>

          <div>
            <span className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-ink-muted">
              Neighborhood solar density
            </span>
            <div className="flex items-center gap-1 rounded-xl border border-hairline bg-forest p-1">
              {DENSITIES.map((density) => (
                <button
                  key={density}
                  type="button"
                  onClick={() => patch({ solarDensity: density })}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-colors duration-150 ${
                    settings.solarDensity === density ? 'bg-[#F8FAF8] text-forest' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {density}
                </button>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-faint">
              A satellite screening proxy for how much rooftop solar already exists nearby. It informs inverter and
              battery guidance only.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4 rounded-xl border border-hairline bg-forest px-4 py-3 sm:grid-cols-4">
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Capacity</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatKw(preview.kw)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Plates</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatNumber(preview.plates, 0)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Annual kWh</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatNumber(preview.annualKwh, 0)}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Savings / yr</p>
              <p className="mt-1 font-mono text-[12.5px] text-ink">{formatPkr(preview.annualSavings)}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-hairline px-6 py-4">
          <span className="text-[11px] text-ink-faint">Saved locally to this browser.</span>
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

export default QuoteModal;
