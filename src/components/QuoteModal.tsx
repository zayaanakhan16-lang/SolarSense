import { useMemo, useState } from 'react';
import { Building2, Info, Ruler, Save, Sliders, X } from 'lucide-react';
import type { Site, SiteSettings, SolarAnalysis, SolarDensity } from '../types/solar';
import { PANEL_DENSITY_KW_PER_M2, QUOTE_STATUS_META, verifyQuote } from '../engine/solarPhysics';
import { formatArea, formatKwh, formatKw, formatNumber, formatPkr } from '../utils/format';

interface QuoteModalProps {
  site: Site;
  analysis: SolarAnalysis;
  onClose: () => void;
  onSave: (site: Site) => void;
}

const DENSITIES: SolarDensity[] = ['Low', 'Medium', 'High'];

export function QuoteModal({ site, analysis, onClose, onSave }: QuoteModalProps) {
  const [name, setName] = useState(site.name);
  const [city, setCity] = useState(site.city);
  const [settings, setSettings] = useState<SiteSettings>(site.settings);

  const patch = (partial: Partial<SiteSettings>) => setSettings((prev) => ({ ...prev, ...partial }));

  const preview = useMemo(() => {
    const usable = analysis.polygonAreaM2 * settings.usableRoofFactor;
    const kw = usable * PANEL_DENSITY_KW_PER_M2;
    const ratio = analysis.recommendedKw > 0.02 ? kw / analysis.recommendedKw : 0;
    const physicsMonthly = analysis.quote.physicsAvgMonthlyKwh * ratio;
    const annualKwh = analysis.annualKwh * ratio;
    const annualSavings = annualKwh * settings.electricityTariffPkr;
    const payback = (kw * 1000 * settings.systemCostPerWattPkr) / Math.max(1, annualSavings);
    const quote = verifyQuote(settings.vendorPromisedMonthlyKwh, settings.vendorQuotedKw, physicsMonthly, kw);
    return { usable, kw, physicsMonthly, annualKwh, annualSavings, payback, quote };
  }, [analysis, settings]);

  const statusMeta = QUOTE_STATUS_META[preview.quote.status];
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
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-forest-deep/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Quote and site settings"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-[660px] animate-scale-in overflow-hidden rounded-2xl border border-hairline bg-surface shadow-[0_40px_80px_-30px_rgba(0,0,0,0.9)]">
        <div className="flex items-start justify-between border-b border-hairline px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-ink">
              <Sliders size={15} className="text-solar" strokeWidth={1.8} />
              Quote &amp; Site Settings
            </h2>
            <p className="mt-0.5 text-[11px] text-ink-muted">
              Tier 1 physics re-runs live as you edit — the anti-fraud verdict updates instantly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-ink-muted transition-colors duration-150 hover:bg-surface-hover hover:text-ink"
          >
            <X size={15} strokeWidth={2} />
          </button>
        </div>

        <div className="max-h-[calc(92vh-150px)] space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label-caps mb-1.5 flex items-center gap-1.5">
                <Building2 size={11} strokeWidth={2} /> Site name
              </span>
              <input value={name} onChange={(event) => setName(event.target.value)} className="field" />
            </label>
            <label className="block">
              <span className="label-caps mb-1.5 flex items-center gap-1.5">
                <Ruler size={11} strokeWidth={2} /> City / area
              </span>
              <input value={city} onChange={(event) => setCity(event.target.value)} className="field" />
            </label>
          </div>

          <div className="rounded-xl border border-hairline bg-forest-deep/50 p-4">
            <div className="flex items-baseline justify-between">
              <span className="label-caps">Usable roof factor</span>
              <span className="font-mono text-[13px] font-medium text-solar">
                {(settings.usableRoofFactor * 100).toFixed(0)}%
              </span>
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
              aria-label="Usable roof factor"
            />
            <div className="mt-2 flex justify-between text-[10px] text-ink-faint">
              <span>40% · heavy parapets</span>
              <span>85% · clear roof</span>
            </div>
            <p className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-relaxed text-ink-muted">
              <Info size={11} className="mt-[2px] shrink-0 text-ink-faint" strokeWidth={2} />
              Excludes parapets, water tanks, stair wells, AC plant and edge heat setbacks. Usable{' '}
              {formatArea(preview.usable)} of {formatArea(analysis.polygonAreaM2)}.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label-caps mb-1.5 block">Electricity tariff (PKR/kWh)</span>
              <input
                type="number"
                min={1}
                step={1}
                value={settings.electricityTariffPkr}
                onChange={(event) => patch({ electricityTariffPkr: Math.max(1, Number(event.target.value) || 0) })}
                className="field font-mono"
              />
            </label>
            <label className="block">
              <span className="label-caps mb-1.5 block">System cost assumption (PKR/W)</span>
              <input
                type="number"
                min={1}
                step={5}
                value={settings.systemCostPerWattPkr}
                onChange={(event) => patch({ systemCostPerWattPkr: Math.max(1, Number(event.target.value) || 0) })}
                className="field font-mono"
              />
            </label>
            <label className="block">
              <span className="label-caps mb-1.5 block">Vendor quoted system size (kW)</span>
              <input
                type="number"
                min={0}
                step={0.5}
                value={settings.vendorQuotedKw}
                onChange={(event) => patch({ vendorQuotedKw: Math.max(0, Number(event.target.value) || 0) })}
                className="field font-mono"
              />
            </label>
            <label className="block">
              <span className="label-caps mb-1.5 block">Vendor promised monthly output (kWh)</span>
              <input
                type="number"
                min={0}
                step={100}
                value={settings.vendorPromisedMonthlyKwh}
                onChange={(event) => patch({ vendorPromisedMonthlyKwh: Math.max(0, Number(event.target.value) || 0) })}
                className="field font-mono"
              />
            </label>
          </div>

          <div>
            <span className="label-caps mb-1.5 block">Neighborhood solar density</span>
            <div className="flex items-center gap-1 rounded-xl border border-hairline bg-forest-deep/50 p-1">
              {DENSITIES.map((density) => (
                <button
                  key={density}
                  type="button"
                  onClick={() => patch({ solarDensity: density })}
                  className={`flex-1 rounded-lg px-3 py-1.5 text-[11.5px] font-medium transition-colors duration-150 ${
                    settings.solarDensity === density
                      ? 'bg-[#F8FAF8] text-forest'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {density}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[10.5px] text-ink-faint">
              Feeder saturation proxy for reverse-power-flow screening — not a transformer reading.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 rounded-xl border border-hairline bg-forest-deep/40 p-3 sm:grid-cols-4">
            <div>
              <p className="label-caps">Physics kW</p>
              <p className="mt-0.5 font-mono text-[12px] text-ink">{formatKw(preview.kw)}</p>
            </div>
            <div>
              <p className="label-caps">Physics kWh/mo</p>
              <p className="mt-0.5 font-mono text-[12px] text-ink">{formatNumber(preview.physicsMonthly, 0)}</p>
            </div>
            <div>
              <p className="label-caps">Payback</p>
              <p className="mt-0.5 font-mono text-[12px] text-ink">{preview.payback.toFixed(1)} yr</p>
            </div>
            <div>
              <p className="label-caps">Savings/yr</p>
              <p className="mt-0.5 font-mono text-[12px] text-ink">{formatPkr(preview.annualSavings)}</p>
            </div>
          </div>

          <div className={`rounded-xl border p-3 ${statusMeta.border} ${statusMeta.bg}`}>
            <div className="flex items-center justify-between">
              <span className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${statusMeta.text}`}>
                Anti-fraud verdict preview · {statusMeta.label}
              </span>
              <span className={`font-mono text-[10.5px] ${statusMeta.text}`}>
                {preview.quote.overstatementPct >= 0 ? '+' : ''}
                {preview.quote.overstatementPct.toFixed(1)}% vs physics
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{preview.quote.reasons[0]}</p>
            <p className="mt-1 text-[10.5px] text-ink-faint">
              Promised {formatKwh(settings.vendorPromisedMonthlyKwh)} · physics baseline{' '}
              {formatKwh(preview.physicsMonthly)} · capacity ratio {preview.quote.capacityRatio.toFixed(2)}×
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-hairline px-5 py-3.5">
          <span className="text-[10.5px] text-ink-faint">Changes are saved locally to this browser.</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-ghost">
              Cancel
            </button>
            <button type="button" onClick={handleSave} className="btn-gold">
              <Save size={14} strokeWidth={1.9} />
              Save &amp; recompute
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default QuoteModal;
