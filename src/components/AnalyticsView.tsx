import { useMemo } from 'react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  BatteryCharging,
  Cloud,
  Droplets,
  Loader2,
  PanelsTopLeft,
  Sparkles,
  Sun,
  Wallpaper,
  Wind,
} from 'lucide-react';
import type { AiPlanResult, ClimateDataset, DateRange, Site, SolarAnalysis, ZoneKind } from '../types/solar';
import { ZONE_META } from '../engine/solarPhysics';
import { dustBand } from '../services/climateApi';
import { formatArea, formatKwh, formatKw, formatNumber, formatPkr } from '../utils/format';

interface AnalyticsViewProps {
  site: Site | null;
  analysis: SolarAnalysis | null;
  climate: ClimateDataset | null;
  climateLoading: boolean;
  range: DateRange;
  aiPlan: AiPlanResult | null;
  aiLoading: boolean;
  onGenerateAi: () => void;
}

const ZONE_ORDER: ZoneKind[] = ['primary', 'secondary', 'setback'];
const SEASON_META = {
  winter: { label: 'Cool / Winter', hex: '#7C8C84' },
  summer: { label: 'Peak Sun & Heat', hex: '#D4B46A' },
  monsoon: { label: 'Monsoon / Cloud', hex: '#5FB39B' },
} as const;

const TOOLTIP_STYLE = {
  background: '#15201B',
  border: '1px solid #26362E',
  borderRadius: 10,
  fontSize: 11.5,
  color: '#F0F4F1',
  padding: '8px 10px',
} as const;

function Panel({
  title,
  subtitle,
  children,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-hairline bg-surface p-6 ${className}`}>
      {title && (
        <header className="mb-5">
          <h3 className="text-[13.5px] font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-1 text-[11.5px] text-ink-muted">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-t border-hairline pt-6">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        <p className="mt-1 text-[12px] text-ink-muted">{subtitle}</p>
      </div>
      <span className="rounded-full border border-hairline px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-ink-faint">
        Tier 1 · deterministic
      </span>
    </div>
  );
}

function EnvironmentStrip({ climate, loading }: { climate: ClimateDataset; loading: boolean }) {
  const dust = dustBand(climate.current.europeanAqi);
  const items = [
    {
      icon: Sun,
      label: 'Temperature',
      value: `${climate.current.temperatureC.toFixed(1)} °C`,
      detail: climate.current.skyLabel,
    },
    {
      icon: Droplets,
      label: 'Humidity',
      value: `${climate.current.humidityPct.toFixed(0)}%`,
      detail: `cloud ${climate.current.cloudCoverPct.toFixed(0)}%`,
    },
    {
      icon: Wind,
      label: 'Wind',
      value: `${climate.current.windKph.toFixed(1)} km/h`,
      detail: 'roof-level proxy',
    },
    {
      icon: Cloud,
      label: 'Air & dust',
      value: dust.label,
      detail: `PM2.5 ${climate.current.pm25.toFixed(0)} µg/m³ · EAQI ${climate.current.europeanAqi.toFixed(0)}`,
    },
  ];

  return (
    <section className="rounded-2xl border border-hairline bg-surface">
      <div className="grid grid-cols-2 divide-hairline md:grid-cols-4 md:divide-x">
        {items.map(({ icon: Icon, label, value, detail }) => (
          <div key={label} className="flex items-start gap-3 px-6 py-5">
            <Icon size={15} className="mt-0.5 shrink-0 text-solar" strokeWidth={1.6} />
            <div className="min-w-0">
              <p className="text-[10.5px] uppercase tracking-[0.12em] text-ink-faint">{label}</p>
              <p className="mt-1 font-mono text-[15px] text-ink">{value}</p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">{detail}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-6 py-2.5">
        <p className="text-[11px] text-ink-faint">
          Satellite estimates; verify on-site.
          {loading && <span className="ml-2 text-ink-muted">refreshing…</span>}
        </p>
        <p className="text-[11px] text-ink-faint">
          Source {climate.source} · {climate.months.length} month climate window
        </p>
      </div>
    </section>
  );
}

function KpiCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Sun;
}) {
  return (
    <section className="rounded-2xl border border-hairline bg-surface px-6 py-5">
      <div className="flex items-start justify-between">
        <p className="text-[10.5px] uppercase tracking-[0.12em] text-ink-faint">{label}</p>
        <Icon size={14} className="text-ink-faint" strokeWidth={1.6} />
      </div>
      <p className="mt-3 font-mono text-[24px] leading-none text-ink">{value}</p>
      <p className="mt-2 text-[11.5px] text-ink-muted">{detail}</p>
    </section>
  );
}

function GenerationChart({ analysis }: { analysis: SolarAnalysis }) {
  return (
    <Panel title="Monthly solar generation & irradiance" subtitle="Jan–Dec plate output after thermal derating">
      <div className="h-[248px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={analysis.monthly} margin={{ top: 8, right: 4, bottom: 0, left: -14 }}>
            <CartesianGrid stroke="#1F2D26" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: '#8FA197', fontSize: 10.5 }}
              axisLine={{ stroke: '#26362E' }}
              tickLine={false}
            />
            <YAxis
              yAxisId="kwh"
              allowDecimals={false}
              tick={{ fill: '#8FA197', fontSize: 10.5 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              yAxisId="irr"
              orientation="right"
              allowDecimals={false}
              tick={{ fill: '#5F7269', fontSize: 10.5 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ fill: 'rgba(212,180,106,0.08)' }}
              formatter={(value: number | string, name: string) =>
                name === 'Generation' ? [`${formatNumber(Number(value), 0)} kWh`, 'Generation'] : [`${value} kWh/m²`, 'Irradiance']
              }
            />
            <Bar yAxisId="kwh" dataKey="kwh" name="Generation" fill="#D4B46A" radius={[3, 3, 0, 0]} maxBarSize={26} />
            <Line
              yAxisId="irr"
              type="monotone"
              dataKey="irradiationKwhM2"
              name="Irradiance"
              stroke="#7C8C84"
              strokeWidth={1.4}
              dot={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex items-center gap-5 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-solar" /> Generation kWh
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-4 rounded bg-[#7C8C84]" /> Irradiance kWh/m²
        </span>
      </div>
    </Panel>
  );
}

function TemperatureChart({ analysis }: { analysis: SolarAnalysis }) {
  const axisMax = Math.max(30, Math.ceil(Math.max(...analysis.monthly.map((m) => m.tMaxC)) / 10) * 10);
  return (
    <Panel title="Temperature range (°C)" subtitle="Summer heat lowers plate efficiency even at peak sun">
      <div className="h-[248px]">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={analysis.monthly} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="#1F2D26" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fill: '#8FA197', fontSize: 10.5 }}
              axisLine={{ stroke: '#26362E' }}
              tickLine={false}
            />
            <YAxis allowDecimals={false} domain={[0, axisMax]} tickCount={5}
              tick={{ fill: '#8FA197', fontSize: 10.5 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value: number | string, name: string) => [`${value} °C`, name]}
            />
            <Line
              type="monotone"
              dataKey="tMaxC"
              name="Max"
              stroke="#D4B46A"
              strokeWidth={1.8}
              dot={false}
              activeDot={{ r: 3, fill: '#D4B46A' }}
            />
            <Line
              type="monotone"
              dataKey="tMinC"
              name="Min"
              stroke="#8FA197"
              strokeWidth={1.3}
              strokeDasharray="4 4"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-3 flex items-center gap-5 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-4 rounded bg-solar" /> Daily max
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-4 rounded bg-[#8FA197]" /> Daily min
        </span>
        <span className="ml-auto font-mono text-ink-faint">
          avg heat derating {analysis.heatDeratingPct.toFixed(1)}%
        </span>
      </div>
    </Panel>
  );
}

function ZoneDonut({ analysis }: { analysis: SolarAnalysis }) {
  const data = ZONE_ORDER.map((zone) => {
    const pct =
      zone === 'primary'
        ? analysis.allocation.primaryPct
        : zone === 'secondary'
          ? analysis.allocation.secondaryPct
          : analysis.allocation.setbackPct;
    const area =
      zone === 'primary'
        ? analysis.allocation.primaryM2
        : zone === 'secondary'
          ? analysis.allocation.secondaryM2
          : analysis.allocation.setbackM2;
    return { zone, name: ZONE_META[zone].legend, value: Number(pct.toFixed(1)), area };
  });

  return (
    <Panel title="Zone allocation" subtitle="How the roof divides between plates and service space">
      <div className="flex flex-col items-center">
        <div className="relative h-[188px] w-[188px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={58}
                outerRadius={88}
                paddingAngle={2}
                stroke="#15201B"
                strokeWidth={2}
              >
                {data.map((entry) => (
                  <Cell key={entry.zone} fill={ZONE_META[entry.zone].chartHex} />
                ))}
              </Pie>
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: number, name: string) => [`${value}%`, name]} />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[17px] text-ink">{formatNumber(analysis.polygonAreaM2, 0)}</span>
            <span className="text-[10px] uppercase tracking-[0.12em] text-ink-faint">m² roof</span>
          </div>
        </div>

        <div className="mt-6 w-full space-y-3">
          {data.map((entry) => (
            <div key={entry.zone} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                  style={{ backgroundColor: ZONE_META[entry.zone].chartHex }}
                />
                <span className="truncate text-[12px] text-ink-muted">{entry.name}</span>
              </span>
              <span className="shrink-0 font-mono text-[12px] text-ink">
                {entry.value.toFixed(1)}%
                <span className="ml-2 text-[11px] text-ink-faint">{formatArea(entry.area)}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function PlanCard({ analysis, density }: { analysis: SolarAnalysis; density: string }) {
  const plan = analysis.arrayPlan;
  return (
    <Panel
      title="Solar plate & array plan"
      subtitle={`${formatNumber(analysis.plateCount, 0)} plates · ${plan.plateWatts} W each · ${density} neighborhood density`}
    >
      <div className="space-y-5">
        <div className="flex items-start gap-3">
          <PanelsTopLeft size={15} className="mt-0.5 shrink-0 text-solar" strokeWidth={1.6} />
          <div>
            <p className="text-[12.5px] font-medium text-ink">Plate layout &amp; row spacing</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">
              {plan.primaryPlates} plates in Zone A and {plan.secondaryPlates} in Zone B, facing{' '}
              {plan.azimuthDeg}° at a {plan.tiltDeg}° tilt. Keep rows {plan.rowPitchM.toFixed(2)} m apart centre to
              centre so the {plan.plateH} m plates behind each row stay clear of winter noon shadows.
            </p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">{plan.clearanceNote}</p>
          </div>
        </div>

        <div className="h-px bg-hairline" />

        <div className="flex items-start gap-3">
          <BatteryCharging size={15} className="mt-0.5 shrink-0 text-solar" strokeWidth={1.6} />
          <div>
            <p className="text-[12.5px] font-medium text-ink">System &amp; inverter setup</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">
              <span className="text-ink">{plan.systemType}.</span> {plan.systemNote} Hold the DC array at{' '}
              {formatKw(analysis.recommendedKw)} against an AC inverter near {(analysis.recommendedKw * 0.85).toFixed(1)}{' '}
              kW so the DC/AC ratio stays close to 1.15.
            </p>
          </div>
        </div>

        <div className="h-px bg-hairline" />

        <p className="flex items-start gap-2 text-[11.5px] leading-relaxed text-ink-faint">
          <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
          Satellite data screens roof geometry, irradiance and air quality only. It cannot inspect internal wiring,
          underground cables, meters or transformer ratings — a certified on-site electrical inspection is required
          before installation.
        </p>
      </div>
    </Panel>
  );
}

function SolarCalendar({ analysis }: { analysis: SolarAnalysis }) {
  const totals = useMemo(
    () => ({
      winter: analysis.monthly.filter((m) => m.season === 'winter').reduce((s, m) => s + m.kwh, 0),
      summer: analysis.monthly.filter((m) => m.season === 'summer').reduce((s, m) => s + m.kwh, 0),
      monsoon: analysis.monthly.filter((m) => m.season === 'monsoon').reduce((s, m) => s + m.kwh, 0),
    }),
    [analysis.monthly],
  );

  return (
    <Panel title="12-month solar calendar" subtitle="Where the year's generation sits, and when maintenance matters">
      <div className="grid grid-cols-12 gap-1.5">
        {analysis.monthly.map((month) => {
          const meta = SEASON_META[month.season];
          return (
            <div key={month.monthIndex} className="min-w-0">
              <div
                className="rounded-t-md"
                style={{
                  backgroundColor: meta.hex,
                  height: `${Math.max(16, Math.round((month.kwh / Math.max(...analysis.monthly.map((m) => m.kwh))) * 62))}px`,
                  opacity: 0.85,
                }}
              />
              <p className="mt-1.5 truncate text-center text-[10px] text-ink-muted">{month.label}</p>
              <p className="truncate text-center font-mono text-[10px] text-ink-faint">
                {(month.kwh / 1000).toFixed(1)}k
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-5 border-t border-hairline pt-4 text-[11px] text-ink-muted">
        {(Object.keys(SEASON_META) as Array<keyof typeof SEASON_META>).map((season) => (
          <span key={season} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: SEASON_META[season].hex }} />
            {SEASON_META[season].label}
            <span className="font-mono text-ink-faint">{formatNumber(totals[season] / 1000, 1)}k kWh</span>
          </span>
        ))}
      </div>
    </Panel>
  );
}

function PlanningTips({ analysis, climate }: { analysis: SolarAnalysis; climate: ClimateDataset }) {
  const tips = [
    {
      icon: Wallpaper,
      title: `Space rows ${analysis.arrayPlan.rowPitchM.toFixed(2)} m apart`,
      body: `At a ${analysis.arrayPlan.tiltDeg}° tilt that pitch keeps the row in front from shading the row behind during the low winter sun.`,
    },
    {
      icon: Cloud,
      title: `Clean plates on a ${climate.current.pm25 > 60 ? 'fortnightly' : climate.current.pm25 > 30 ? 'monthly' : 'six-weekly'} cycle`,
      body: `PM2.5 is around ${climate.current.pm25.toFixed(0)} µg/m³ here, so dust builds between rains and quietly cuts output before it is visible.`,
    },
    {
      icon: Wallpaper,
      title: 'Keep 1 m clear at parapets and tanks',
      body: `That clearance covers wind uplift, cable trays and safe access to the ${formatNumber(analysis.plateCount, 0)} plates for cleaning and servicing.`,
    },
  ];

  return (
    <Panel title="Solar planning tips" subtitle="Three things that protect the modelled yield">
      <div className="space-y-4">
        {tips.map(({ icon: Icon, title, body }) => (
          <div key={title} className="flex items-start gap-3">
            <Icon size={14} className="mt-0.5 shrink-0 text-solar" strokeWidth={1.6} />
            <div>
              <p className="text-[12.5px] font-medium text-ink">{title}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">{body}</p>
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function AiPlanCard({
  aiPlan,
  loading,
  onGenerate,
}: {
  aiPlan: AiPlanResult | null;
  loading: boolean;
  onGenerate: () => void;
}) {
  return (
    <Panel
      title="Groq AI solar plan"
      subtitle="Explains the computed plan only — it never invents kW, kWh, plate counts or PKR"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[420px] text-[11.5px] leading-relaxed text-ink-muted">
          {aiPlan
            ? `Prepared ${new Date(aiPlan.generatedAt).toLocaleString('en-GB', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })} · ${aiPlan.generatedBy === 'groq' ? aiPlan.model : 'deterministic plan'}`
            : 'Generate a written plan summary for this roof, or read the deterministic notes instantly.'}
        </p>
        <button
          type="button"
          onClick={onGenerate}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-solar/40 bg-solar/15 px-4 py-2 text-[12px] font-medium text-solar transition-colors duration-200 hover:border-solar/70 hover:bg-solar/25 disabled:opacity-50"
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} strokeWidth={1.9} />}
          {aiPlan ? 'Regenerate solar plan' : 'Generate solar plan'}
        </button>
      </div>

      {aiPlan && (
        <div className="mt-6 space-y-5">
          {aiPlan.sections.map((section) => (
            <div key={section.title} className="border-t border-hairline pt-5 first:border-0 first:pt-0">
              <p className="text-[12.5px] font-medium text-ink">{section.title}</p>
              <p className="mt-1.5 whitespace-pre-line text-[12px] leading-relaxed text-ink-muted">{section.body}</p>
            </div>
          ))}
          {aiPlan.note && (
            <p className="flex items-start gap-2 border-t border-hairline pt-4 text-[11px] text-ink-faint">
              <ArrowRight size={12} className="mt-[3px] shrink-0" strokeWidth={2} />
              {aiPlan.note}
            </p>
          )}
        </div>
      )}
    </Panel>
  );
}

export function AnalyticsView({
  site,
  analysis,
  climate,
  climateLoading,
  range,
  aiPlan,
  aiLoading,
  onGenerateAi,
}: AnalyticsViewProps) {
  if (!site || !analysis || !climate) {
    return (
      <div className="flex h-full items-center justify-center bg-forest px-6">
        <div className="max-w-[420px] rounded-2xl border border-dashed border-hairline px-8 py-12 text-center">
          <Sun size={20} className="mx-auto text-solar" strokeWidth={1.6} />
          <p className="mt-4 text-[13px] text-ink">No roof selected</p>
          <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">
            Draw a roof polygon on the map or pick a roof from the site list to see the solar plan.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto bg-forest">
      <div className="mx-auto max-w-[1160px] space-y-6 px-6 py-6">
        <EnvironmentStrip climate={climate} loading={climateLoading} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Recommended solar"
            value={formatKw(analysis.recommendedKw)}
            detail={`${formatArea(analysis.usableAreaM2)} usable of ${formatArea(analysis.polygonAreaM2)}`}
            icon={Sun}
          />
          <KpiCard
            label="Est. solar plates"
            value={formatNumber(analysis.plateCount, 0)}
            detail={`${analysis.arrayPlan.plateWatts} W plates · ${analysis.arrayPlan.primaryPlates} in Zone A`}
            icon={PanelsTopLeft}
          />
          <KpiCard
            label="Annual generation"
            value={formatKwh(analysis.annualKwh)}
            detail={`${formatNumber(analysis.avgMonthlyKwh, 0)} kWh average month`}
            icon={Cloud}
          />
          <KpiCard
            label="Est. annual savings"
            value={formatPkr(analysis.annualSavingsPkr)}
            detail={`at PKR ${site.settings.electricityTariffPkr}/kWh`}
            icon={BatteryCharging}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <GenerationChart analysis={analysis} />
          <TemperatureChart analysis={analysis} />
        </div>

        <SectionHeading
          title="Solar Plate Planning"
          subtitle="Zone the roof, size the array and read the year from live climate data."
        />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <ZoneDonut analysis={analysis} />
          <PlanCard analysis={analysis} density={site.settings.solarDensity} />
        </div>

        <SolarCalendar analysis={analysis} />

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <PlanningTips analysis={analysis} climate={climate} />
          <Panel title="Climate window" subtitle="Data behind the plan">
            <dl className="space-y-3">
              {[
                ['Selected range', `${range.start} → ${range.end}`],
                ['Annual irradiation', `${formatNumber(climate.annualIrradiationKwhM2, 0)} kWh/m²`],
                ['Average cell temperature', `${analysis.avgCellTempC.toFixed(0)} °C`],
                ['Performance ratio', `${(analysis.performanceRatio * 100).toFixed(0)}%`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3">
                  <dt className="text-[12px] text-ink-muted">{label}</dt>
                  <dd className="font-mono text-[12px] text-ink">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 border-t border-hairline pt-4 text-[11px] leading-relaxed text-ink-faint">
              Generation uses a 0.78 performance ratio and a heat derating factor derived from monthly maximum air
              temperatures. Estimates, not guarantees.
            </p>
          </Panel>
        </div>

        <AiPlanCard aiPlan={aiPlan} loading={aiLoading} onGenerate={onGenerateAi} />
      </div>
    </div>
  );
}

export default AnalyticsView;
