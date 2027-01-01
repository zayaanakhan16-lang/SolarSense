import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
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
  CalendarDays,
  Cloud,
  Download,
  Droplets,
  Loader2,
  PanelsTopLeft,
  Sparkles,
  Sun,
  Wallet,
  Wind,
} from 'lucide-react';
import type {
  AiPlanResult,
  ClimateDataset,
  DateRange,
  PanelLayout,
  Site,
  SolarAnalysis,
  ViewMode,
} from '../types/solar';
import { CLEARANCE_COLOUR, PANEL_COLOUR } from '../engine/solarPhysics';
import { dustBand } from '../services/climateApi';
import { formatArea, formatKwh, formatKw, formatNumber, formatPkr } from '../utils/format';
import { ViewSwitcher } from './ViewSwitcher';
import { RoofPlanDiagram } from './RoofPlanDiagram';

interface AnalyticsViewProps {
  site: Site | null;
  analysis: SolarAnalysis | null;
  layout: PanelLayout | null;
  climate: ClimateDataset | null;
  climateLoading: boolean;
  range: DateRange;
  view: ViewMode;
  aiPlan: AiPlanResult | null;
  aiLoading: boolean;
  exporting: boolean;
  onViewChange: (view: ViewMode) => void;
  onRangeChange: (range: DateRange) => void;
  onExportPdf: () => void;
  onGenerateAi: () => void;
  onStartDrawing: () => void;
}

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
    <section className={`rounded-2xl border border-hairline bg-surface p-5 ${className}`}>
      {title && (
        <header className="mb-4">
          <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-1 text-[11.5px] text-ink-muted">{subtitle}</p>}
        </header>
      )}
      {children}
    </section>
  );
}

function Stat({
  label,
  value,
  detail,
  icon: Icon,
  accent = false,
}: {
  label: string;
  value: string;
  detail: string;
  icon: typeof Sun;
  accent?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-hairline bg-surface px-5 py-4">
      <div className="flex items-center justify-between">
        <p className="text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">{label}</p>
        <Icon size={14} className={accent ? 'text-solar' : 'text-ink-faint'} strokeWidth={1.7} />
      </div>
      <p className={`mt-2 font-mono text-[19px] ${accent ? 'text-solar' : 'text-ink'}`}>{value}</p>
      <p className="mt-1 text-[11px] text-ink-muted">{detail}</p>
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
    { icon: Wind, label: 'Wind', value: `${climate.current.windKph.toFixed(1)} km/h`, detail: 'roof level' },
    {
      icon: Cloud,
      label: 'Air & dust',
      value: dust.label,
      detail: `PM2.5 ${climate.current.pm25.toFixed(0)} µg/m³`,
    },
  ];

  return (
    <section className="rounded-2xl border border-hairline bg-surface">
      <div className="grid grid-cols-2 divide-hairline md:grid-cols-4 md:divide-x">
        {items.map(({ icon: Icon, label, value, detail }) => (
          <div key={label} className="flex items-start gap-3 px-5 py-4">
            <Icon size={15} className="mt-0.5 shrink-0 text-solar" strokeWidth={1.6} />
            <div className="min-w-0">
              <p className="text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">{label}</p>
              <p className="mt-1 font-mono text-[15px] text-ink">{value}</p>
              <p className="mt-0.5 truncate text-[11px] text-ink-muted">{detail}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-5 py-2">
        <p className="text-[11px] text-ink-faint">
          Live weather and air quality. Estimates — check the roof on site.
          {loading && <span className="ml-2 text-ink-muted">refreshing…</span>}
        </p>
        <p className="text-[11px] text-ink-faint">Source: {climate.source}</p>
      </div>
    </section>
  );
}

function GenerationChart({ analysis }: { analysis: SolarAnalysis }) {
  return (
    <Panel title="Units per month" subtitle="Estimated generation across the year">
      <div className="h-[236px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={analysis.monthly} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
            <CartesianGrid stroke="#22302A" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: '#8FA197', fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#8FA197', fontSize: 10 }} axisLine={false} tickLine={false} width={46} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              cursor={{ fill: 'rgba(212,180,106,0.08)' }}
              formatter={(value: number) => [`${formatNumber(value, 0)} kWh`, 'Generation']}
            />
            <Bar dataKey="kwh" fill={PANEL_COLOUR} radius={[3, 3, 0, 0]} maxBarSize={26} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function TemperatureChart({ analysis }: { analysis: SolarAnalysis }) {
  const axisMax = Math.max(40, Math.ceil(Math.max(...analysis.monthly.map((m) => m.tMaxC)) / 10) * 10 + 10);
  return (
    <Panel title="Temperature range" subtitle="Summer heat trims a little off the panels">
      <div className="h-[236px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={analysis.monthly} margin={{ top: 6, right: 6, left: -14, bottom: 0 }}>
            <CartesianGrid stroke="#22302A" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: '#8FA197', fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis
              domain={[0, axisMax]}
              tick={{ fill: '#8FA197', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              width={46}
            />
            <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(value: number) => `${value.toFixed(1)} °C`} />
            <Line type="monotone" dataKey="tMaxC" name="Daily max" stroke={PANEL_COLOUR} strokeWidth={2} dot={false} />
            <Line
              type="monotone"
              dataKey="tMinC"
              name="Daily min"
              stroke="#F0F4F1"
              strokeWidth={1.4}
              strokeDasharray="4 4"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex items-center gap-5 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded" style={{ backgroundColor: PANEL_COLOUR }} />
          Daily max
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4 rounded bg-ink/70" />
          Daily min
        </span>
        <span className="ml-auto text-ink-faint">heat loss {analysis.heatDeratingPct.toFixed(1)}%</span>
      </div>
    </Panel>
  );
}

function RoofUseDonut({ analysis }: { analysis: SolarAnalysis }) {
  const data = [
    { name: 'Panels', value: analysis.plan.panelsAreaM2, colour: PANEL_COLOUR },
    { name: 'Walkways & clearance', value: analysis.plan.clearanceAreaM2, colour: CLEARANCE_COLOUR },
  ];
  const total = data.reduce((sum, entry) => sum + entry.value, 0) || 1;

  return (
    <Panel title="Roof use" subtitle="How much of the roof carries panels">
      <div className="flex flex-col items-center">
        <div className="relative h-[180px] w-[180px] shrink-0">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data}
                dataKey="value"
                nameKey="name"
                innerRadius={58}
                outerRadius={82}
                paddingAngle={2}
                stroke="none"
                startAngle={90}
                endAngle={-270}
              >
                {data.map((entry) => (
                  <Cell key={entry.name} fill={entry.colour} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value: number, name: string) => [`${formatNumber(value, 0)} m²`, name]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="font-mono text-[17px] text-ink">{formatNumber(analysis.polygonAreaM2, 0)}</span>
            <span className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">m² roof</span>
          </div>
        </div>

        <div className="mt-4 w-full space-y-2">
          {data.map((entry) => (
            <div key={entry.name} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: entry.colour }} />
                <span className="truncate text-[12px] text-ink-muted">{entry.name}</span>
              </span>
              <span className="shrink-0 font-mono text-[12px] text-ink">
                {((entry.value / total) * 100).toFixed(0)}%
                <span className="ml-2 text-[11px] text-ink-faint">{formatArea(entry.value)}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}

function RoofPlanCard({ site, analysis, layout }: { site: Site; analysis: SolarAnalysis; layout: PanelLayout | null }) {
  return (
    <Panel
      title="Panel layout on the roof"
      subtitle={`${formatNumber(analysis.panelCount, 0)} panels of ${analysis.panelWatts} W, drawn to scale`}
    >
      <div className="rounded-xl border border-hairline bg-forest p-3">
        <RoofPlanDiagram
          polygon={site.polygon}
          panels={layout?.panels ?? []}
          className="h-[300px] w-full"
        />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-ink-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: PANEL_COLOUR }} />
          Panels · {formatArea(analysis.plan.panelsAreaM2)}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[3px] border" style={{ borderColor: PANEL_COLOUR }} />
          Roof outline · {formatArea(analysis.polygonAreaM2)}
        </span>
        <span className="text-ink-faint">North up · drawn from your roof outline</span>
      </div>
    </Panel>
  );
}

function PlanCard({ analysis }: { analysis: SolarAnalysis }) {
  const plan = analysis.plan;
  return (
    <Panel title="Your solar plan" subtitle={`${formatNumber(analysis.panelCount, 0)} panels of ${analysis.panelWatts} W`}>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
        {[
          ['System size', formatKw(analysis.recommendedKw)],
          ['Panels to install', `${formatNumber(analysis.panelCount, 0)} × ${analysis.panelWatts} W`],
          ['Roof used by panels', formatArea(plan.panelsAreaM2)],
          ['Left for walkways', formatArea(plan.clearanceAreaM2)],
          ['Tilt and facing', `${plan.tiltDeg}° · south`],
          ['Row spacing', `${plan.rowPitchM.toFixed(2)} m`],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[10.5px] uppercase tracking-[0.1em] text-ink-faint">{label}</dt>
            <dd className="mt-1 truncate font-mono text-[13px] text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 space-y-3 border-t border-hairline pt-4 text-[12px] leading-relaxed text-ink-muted">
        <p>{plan.systemNote}</p>
        <p>{plan.clearanceNote}</p>
        <p className="text-[11.5px] text-ink-faint">
          Panel counts assume a standard {plan.panelW} m × {plan.panelH} m module. Satellites cannot see wiring, meters
          or inverter placement — a qualified installer should confirm those on site.
        </p>
      </div>
    </Panel>
  );
}

const SEASON_COLOURS: Record<string, string> = {
  winter: '#7C8C84',
  summer: PANEL_COLOUR,
  monsoon: '#5FB39B',
};

function SolarCalendar({ analysis }: { analysis: SolarAnalysis }) {
  const max = Math.max(...analysis.monthly.map((m) => m.kwh), 1);

  return (
    <Panel title="12-month solar calendar" subtitle="Where the year's generation sits">
      <div className="grid grid-cols-12 gap-1.5">
        {analysis.monthly.map((month) => (
          <div key={month.monthIndex} className="min-w-0">
            <div
              className="rounded-t-md"
              style={{
                backgroundColor: SEASON_COLOURS[month.season],
                height: `${Math.max(16, Math.round((month.kwh / max) * 58))}px`,
                opacity: 0.85,
              }}
            />
            <p className="mt-1.5 truncate text-center text-[10px] text-ink-muted">{month.label}</p>
            <p className="truncate text-center font-mono text-[10px] text-ink-faint">{(month.kwh / 1000).toFixed(1)}k</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-5 border-t border-hairline pt-3 text-[11px] text-ink-muted">
        {[
          ['winter', 'Cool / winter'],
          ['summer', 'Peak sun & heat'],
          ['monsoon', 'Monsoon / cloud'],
        ].map(([season, label]) => (
          <span key={season} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: SEASON_COLOURS[season] }} />
            {label}
          </span>
        ))}
      </div>
    </Panel>
  );
}

function TipsCard({ analysis, climate }: { analysis: SolarAnalysis; climate: ClimateDataset }) {
  const tips = [
    `Wash the panels every few weeks in the dry season — dust here (PM2.5 ${climate.current.pm25.toFixed(0)} µg/m³) quietly costs output.`,
    `Keep the rows ${analysis.plan.rowPitchM.toFixed(2)} m apart so winter shadows do not fall on the next row.`,
    `Ask about net metering: the array should make about ${formatKwh(analysis.annualKwh)} a year, worth roughly ${formatPkr(analysis.annualSavingsPkr)} at your tariff.`,
  ];

  return (
    <Panel title="Practical tips" subtitle="Three things that protect the numbers above">
      <ul className="space-y-3">
        {tips.map((tip) => (
          <li key={tip} className="flex items-start gap-2.5 text-[12px] leading-relaxed text-ink-muted">
            <Sun size={13} className="mt-0.5 shrink-0 text-solar" strokeWidth={1.8} />
            {tip}
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t border-hairline pt-4 text-[11px] leading-relaxed text-ink-faint">
        Roof area comes from your drawn outline, generation from live irradiation and temperature data, and the panel
        count from the panel footprint plus spacing. Shading, roof condition, wiring and meter capacity need an on-site
        check.
      </p>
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
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <Sparkles size={14} className="text-solar" strokeWidth={1.8} />
            Solar plan, written out
          </h3>
          <p className="mt-1 text-[11.5px] text-ink-muted">
            A plain-language summary of the same numbers. No new figures are invented.
          </p>
        </div>
        <button
          type="button"
          onClick={onGenerate}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border border-solar/40 bg-solar/15 px-3.5 py-2 text-[12px] font-medium text-solar transition-colors duration-200 hover:border-solar/70 hover:bg-solar/25 disabled:opacity-50"
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} strokeWidth={1.8} />}
          {aiPlan ? 'Regenerate' : 'Generate plan'}
        </button>
      </div>

      {aiPlan ? (
        <div className="mt-4 space-y-4">
          {aiPlan.sections.map((section) => (
            <div key={section.title}>
              <h4 className="text-[12px] font-medium text-ink">{section.title}</h4>
              <p className="mt-1 text-[12px] leading-relaxed text-ink-muted">{section.body}</p>
            </div>
          ))}
          {aiPlan.note && <p className="text-[11px] text-ink-faint">{aiPlan.note}</p>}
        </div>
      ) : (
        <p className="mt-4 rounded-xl border border-dashed border-hairline px-4 py-6 text-center text-[12px] text-ink-faint">
          Generate the written plan for a plain-language summary you can share with an installer.
        </p>
      )}
    </Panel>
  );
}

export function AnalyticsView({
  site,
  analysis,
  layout,
  climate,
  climateLoading,
  range,
  view,
  aiPlan,
  aiLoading,
  exporting,
  onViewChange,
  onRangeChange,
  onExportPdf,
  onGenerateAi,
  onStartDrawing,
}: AnalyticsViewProps) {
  const [showAi, setShowAi] = useState(false);

  if (!site || !analysis || !climate) {
    return (
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-hairline px-6 py-4">
          <h1 className="text-[15px] font-semibold text-ink">Analytics</h1>
          <ViewSwitcher view={view} onChange={onViewChange} />
        </header>
        <div className="flex flex-1 items-center justify-center px-6">
          <div className="max-w-[380px] rounded-2xl border border-dashed border-hairline px-8 py-12 text-center">
            <Sun size={20} className="mx-auto text-solar" strokeWidth={1.6} />
            <p className="mt-4 text-[13px] text-ink">No roof selected</p>
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-muted">
              Draw a roof on the map or pick one from the roof list to see the panel plan.
            </p>
            <button type="button" onClick={onStartDrawing} className="btn-gold mt-5">
              Draw a roof
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-hairline px-6 py-4">
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold text-ink">{site.name}</h1>
          <p className="mt-0.5 text-[12px] text-ink-muted">
            {formatKw(analysis.recommendedKw)} · {formatNumber(analysis.panelCount, 0)} panels of {analysis.panelWatts}{' '}
            W · {formatArea(analysis.polygonAreaM2)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ViewSwitcher view={view} onChange={onViewChange} />
          <div className="flex items-center gap-2 rounded-xl border border-hairline bg-surface px-3 py-1.5">
            <label className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">Start</span>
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
              <span className="text-[10px] uppercase tracking-[0.1em] text-ink-faint">End</span>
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
            disabled={exporting}
            className="flex items-center gap-2 rounded-xl border border-solar/40 bg-solar/15 px-3.5 py-2 text-[12px] font-medium text-solar transition-colors duration-200 hover:border-solar/70 hover:bg-solar/25 disabled:opacity-50"
          >
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} strokeWidth={1.8} />}
            Export PDF
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <div className="mx-auto max-w-[1120px] space-y-4">
          <EnvironmentStrip climate={climate} loading={climateLoading} />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat
              label="Recommended system"
              value={formatKw(analysis.recommendedKw)}
              detail={`${formatArea(analysis.usableAreaM2)} usable roof`}
              icon={Sun}
              accent
            />
            <Stat
              label="Panels to install"
              value={formatNumber(analysis.panelCount, 0)}
              detail={`${analysis.panelWatts} W panels`}
              icon={PanelsTopLeft}
            />
            <Stat
              label="Generation"
              value={formatKwh(analysis.annualKwh)}
              detail={`${formatKwh(analysis.avgMonthlyKwh)} a month`}
              icon={Cloud}
            />
            <Stat
              label="Savings per year"
              value={formatPkr(analysis.annualSavingsPkr)}
              detail={`at PKR ${site.settings.electricityTariffPkr} per unit`}
              icon={Wallet}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <GenerationChart analysis={analysis} />
            <TemperatureChart analysis={analysis} />
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 border-t border-hairline pt-5">
            <div>
              <h2 className="text-[14px] font-semibold text-ink">Solar planning</h2>
              <p className="mt-1 text-[12px] text-ink-muted">
                Where the panels go, how they are spaced, and what the roof produces.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAi(true);
                if (!aiPlan && !aiLoading) onGenerateAi();
              }}
              className="flex items-center gap-1.5 rounded-lg border border-hairline px-3 py-1.5 text-[11.5px] text-ink-muted transition-colors duration-200 hover:border-solar/50 hover:text-solar"
            >
              <Sparkles size={12} strokeWidth={1.9} />
              Written plan
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <RoofPlanCard site={site} analysis={analysis} layout={layout} />
            <PlanCard analysis={analysis} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            <RoofUseDonut analysis={analysis} />
            <SolarCalendar analysis={analysis} />
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <TipsCard analysis={analysis} climate={climate} />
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
              <p className="mt-4 flex items-start gap-1.5 border-t border-hairline pt-4 text-[11px] leading-relaxed text-ink-faint">
                <CalendarDays size={11} className="mt-[3px] shrink-0" strokeWidth={1.9} />
                Monthly irradiation and temperature come from Open-Meteo (with a NASA POWER fallback). Generation uses
                a 0.78 performance ratio and a heat derating based on monthly maximum temperatures.
              </p>
            </Panel>
          </div>

          {(showAi || aiPlan) && <AiPlanCard aiPlan={aiPlan} loading={aiLoading} onGenerate={onGenerateAi} />}
        </div>
      </div>
    </div>
  );
}

export default AnalyticsView;
