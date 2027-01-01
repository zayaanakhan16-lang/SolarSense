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
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TooltipProps } from 'recharts';
import {
  AlertTriangle,
  BadgeCheck,
  BatteryCharging,
  CalendarClock,
  CloudSun,
  Droplets,
  Gauge,
  Leaf,
  Loader2,
  Sparkles,
  Sun,
  Thermometer,
  TrendingDown,
  Wind,
  Zap,
} from 'lucide-react';
import type {
  AiAuditResult,
  ClimateDataset,
  DateRange,
  MonthlyGeneration,
  SeasonBand,
  Site,
  SolarAnalysis,
} from '../types/solar';
import { QUOTE_STATUS_META, ZONE_META } from '../engine/solarPhysics';
import { aqiBand, soilingLossPct } from '../services/climateApi';
import { formatArea, formatKwh, formatKw, formatNumber, formatPct, formatPkr } from '../utils/format';

interface AnalyticsViewProps {
  site: Site | null;
  analysis: SolarAnalysis | null;
  climate: ClimateDataset | null;
  climateLoading: boolean;
  range: DateRange;
  aiAudit: AiAuditResult | null;
  aiLoading: boolean;
  onGenerateAi: () => void;
}

const GRID = '#22302A';
const AXIS_TICK = { fill: '#7C8F85', fontSize: 10 } as const;

const SEASON_META: Record<SeasonBand, { label: string; hex: string; note: string }> = {
  winter: { label: 'Winter Baseline', hex: '#2DD4BF', note: 'Cool cell temps, low sun angle' },
  summer: { label: 'Summer Peak & Heat Derating', hex: '#D4B46A', note: 'Highest irradiance, 40–45 °C losses' },
  monsoon: { label: 'Monsoon Cloud Dip', hex: '#FB923C', note: 'Cloud cover / humidity variability' },
};

function Panel({
  title,
  subtitle,
  icon: Icon,
  children,
  action,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  icon?: typeof Sun;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`card flex flex-col ${className}`}>
      {(title || action) && (
        <div className="flex items-start justify-between gap-3 px-5 pb-1 pt-4">
          <div>
            {title && (
              <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                {Icon && <Icon size={13} className="text-solar" strokeWidth={1.9} />}
                {title}
              </h3>
            )}
            {subtitle && <p className="mt-0.5 text-[10.5px] text-ink-faint">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="flex-1 px-4 pb-4 pt-2">{children}</div>
    </section>
  );
}

function IrradianceTooltip({ active, payload }: TooltipProps<number, string>) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload as MonthlyGeneration | undefined;
  if (!datum) return null;
  return (
    <div className="rounded-xl border border-hairline bg-surface/98 px-3 py-2 shadow-float backdrop-blur-md">
      <p className="text-[11px] font-medium text-ink">{datum.label} 2025 baseline</p>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[10px] text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-solar" /> Irradiance
          </span>
          <span className="font-mono text-[10.5px] text-solar">{datum.irradiationKwhM2.toFixed(1)} kWh/m²</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-[10px] text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-ink" /> Est. generation
          </span>
          <span className="font-mono text-[10.5px] text-ink">{formatNumber(datum.kwh)} kWh</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-hairline pt-1">
          <span className="text-[10px] text-ink-faint">Peak sun hours</span>
          <span className="font-mono text-[10px] text-ink-muted">{datum.peakSunHours.toFixed(2)} h/day</span>
        </div>
      </div>
    </div>
  );
}

function TemperatureTooltip({ active, payload }: TooltipProps<number, string>) {
  if (!active || !payload || payload.length === 0) return null;
  const datum = payload[0]?.payload as MonthlyGeneration | undefined;
  if (!datum) return null;
  return (
    <div className="rounded-xl border border-hairline bg-surface/98 px-3 py-2 shadow-float backdrop-blur-md">
      <p className="text-[11px] font-medium text-ink">{datum.label}</p>
      <div className="mt-1 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-[10px] text-ink-muted">Max air temp</span>
          <span className="font-mono text-[10.5px] text-solar">{datum.tMaxC.toFixed(1)} °C</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[10px] text-ink-muted">Min air temp</span>
          <span className="font-mono text-[10.5px] text-ink">{datum.tMinC.toFixed(1)} °C</span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-hairline pt-1">
          <span className="text-[10px] text-ink-faint">Est. cell temp</span>
          <span className="font-mono text-[10px] text-status-red">{datum.cellTempC.toFixed(1)} °C</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-[10px] text-ink-faint">Thermal derating</span>
          <span className="font-mono text-[10px] text-status-amber">
            {formatPct((1 - datum.heatDeratingFactor) * 100)}
          </span>
        </div>
      </div>
    </div>
  );
}

function KpiTile({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint: string;
  icon: typeof Sun;
  tone?: 'default' | 'gold';
}) {
  return (
    <div className="card group card-pad transition-colors duration-200 hover:border-hairline-bright">
      <div className="flex items-center justify-between">
        <span className="label-caps">{label}</span>
        <Icon
          size={13}
          className={tone === 'gold' ? 'text-solar' : 'text-ink-faint'}
          strokeWidth={1.8}
        />
      </div>
      <p
        className={`mt-2 font-mono text-[21px] font-medium leading-none tracking-tight ${
          tone === 'gold' ? 'text-solar' : 'text-ink'
        }`}
      >
        {value}
      </p>
      <p className="mt-1.5 text-[10px] leading-snug text-ink-faint">{hint}</p>
    </div>
  );
}

function AiSectionBody({ body }: { body: string }) {
  if (!body.includes(' • ')) {
    return <p className="text-[11.5px] leading-relaxed text-ink-muted">{body}</p>;
  }
  const parts = body
    .split(' • ')
    .map((part) => part.trim())
    .filter(Boolean);
  return (
    <div className="space-y-1.5">
      <p className="text-[11.5px] leading-relaxed text-ink-muted">{parts[0]}</p>
      <ul className="space-y-1.5">
        {parts.slice(1).map((part, index) => (
          <li key={index} className="flex gap-2 text-[11.5px] leading-relaxed text-ink-muted">
            <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-solar/70" />
            <span>{part}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function AnalyticsView({
  site,
  analysis,
  climate,
  climateLoading,
  range,
  aiAudit,
  aiLoading,
  onGenerateAi,
}: AnalyticsViewProps) {
  const monthly = analysis?.monthly ?? [];

  const seasonTotals = useMemo(() => {
    const map: Record<SeasonBand, number> = { winter: 0, summer: 0, monsoon: 0 };
    monthly.forEach((month) => {
      map[month.season] += month.kwh;
    });
    return map;
  }, [monthly]);

  const maxKwh = useMemo(() => Math.max(1, ...monthly.map((m) => m.kwh)), [monthly]);

  if (!site || !analysis || !climate) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="card max-w-md p-8 text-center">
          <Sun size={26} className="mx-auto text-solar" strokeWidth={1.6} />
          <h2 className="mt-3 text-[14px] font-semibold text-ink">No roof polygon selected</h2>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-muted">
            Draw a roof boundary on the Map view, or pick an existing site from the Site List to run a full
            solar audit.
          </p>
        </div>
      </div>
    );
  }

  const statusMeta = QUOTE_STATUS_META[analysis.quote.status];
  const air = aqiBand(climate.current.europeanAqi);
  const soiling = soilingLossPct(climate.current.pm25);
  const sourceLabel =
    climate.source === 'open-meteo'
      ? 'Open-Meteo live archive'
      : climate.source === 'nasa-power'
        ? 'NASA POWER fallback'
        : 'Regional climate baseline';

  const allocationData = [
    { name: 'Optimal PV Array', value: Number(analysis.allocation.optimalPct.toFixed(1)), hex: ZONE_META.optimal.hex },
    {
      name: 'Access & Cooling Setbacks',
      value: Number(analysis.allocation.setbackPct.toFixed(1)),
      hex: ZONE_META.setback.hex,
    },
    {
      name: 'Tank / Obstacle Buffer',
      value: Number(analysis.allocation.bufferPct.toFixed(1)),
      hex: ZONE_META.buffer.hex,
    },
  ];

  const weakest = [...monthly].sort((a, b) => a.kwh - b.kwh)[0];
  const strongest = [...monthly].sort((a, b) => b.kwh - a.kwh)[0];

  return (
    <div className="h-full overflow-y-auto px-5 pb-8 pt-4">
      <div className="mx-auto max-w-[1320px] space-y-4">
        {/* Weather / solar / soiling strip */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-stretch divide-hairline md:divide-x">
            <div className="flex min-w-[190px] flex-1 items-center gap-3 px-5 py-3.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-solar/30 bg-solar/10">
                <Thermometer size={17} className="text-solar" strokeWidth={1.7} />
              </div>
              <div>
                <p className="font-mono text-[20px] leading-none text-ink">{climate.current.temperatureC.toFixed(1)}°C</p>
                <p className="mt-1 flex items-center gap-1.5 text-[10.5px] text-ink-muted">
                  <CloudSun size={10} strokeWidth={2} /> {climate.current.skyLabel}
                </p>
              </div>
            </div>

            <div className="flex min-w-[150px] flex-1 flex-col justify-center px-5 py-3.5">
              <p className="label-caps flex items-center gap-1.5">
                <Droplets size={10} strokeWidth={2} /> Humidity
              </p>
              <p className="mt-1 font-mono text-[15px] text-ink">{climate.current.humidityPct.toFixed(0)}%</p>
              <p className="text-[10px] text-ink-faint">cloud {climate.current.cloudCoverPct.toFixed(0)}%</p>
            </div>

            <div className="flex min-w-[150px] flex-1 flex-col justify-center px-5 py-3.5">
              <p className="label-caps flex items-center gap-1.5">
                <Wind size={10} strokeWidth={2} /> Wind
              </p>
              <p className="mt-1 font-mono text-[15px] text-ink">{climate.current.windKph.toFixed(1)} km/h</p>
              <p className="text-[10px] text-ink-faint">roof-level ventilation proxy</p>
            </div>

            <div className="flex min-w-[230px] flex-[1.4] flex-col justify-center px-5 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="label-caps flex items-center gap-1.5">
                  <Leaf size={10} strokeWidth={2} /> AQI / PM2.5 dust soiling
                </p>
                <span
                  className="rounded-full px-1.5 py-[1px] text-[9px] font-semibold tracking-[0.06em]"
                  style={{ backgroundColor: `${air.hex}1F`, color: air.hex, border: `1px solid ${air.hex}55` }}
                >
                  {air.label.toUpperCase()}
                </span>
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <p className="font-mono text-[15px] text-ink">{climate.current.europeanAqi.toFixed(0)} EAQI</p>
                <span className="text-[10px] text-ink-faint">·</span>
                <p className="font-mono text-[12px] text-ink-muted">{climate.current.pm25.toFixed(1)} µg/m³</p>
                <span className="ml-auto font-mono text-[10.5px] text-status-amber">~{soiling.toFixed(1)}% soiling</span>
              </div>
              <p className="mt-1 flex items-center gap-1 text-[9.5px] italic text-ink-faint">
                <AlertTriangle size={9} strokeWidth={2} /> Satellite estimates; verify on-site
              </p>
            </div>

            <div className="flex min-w-[200px] flex-col justify-center px-5 py-3.5">
              <p className="label-caps">{climateLoading ? 'Fetching' : 'Data source'}</p>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-ink">
                {climateLoading ? <Loader2 size={11} className="animate-spin text-solar" /> : <BadgeCheck size={11} className="text-status-green" />}
                {climateLoading ? 'Live pull in flight…' : sourceLabel}
              </p>
              <p className="mt-0.5 font-mono text-[9.5px] text-ink-faint">
                {range.start} → {range.end}
              </p>
            </div>
          </div>
        </section>

        {/* Impact banner */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card relative overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-solar/10 blur-2xl" />
            <div className="relative flex items-start justify-between">
              <div>
                <p className="label-caps">Est. annual bill offset</p>
                <p className="mt-2 font-mono text-[38px] font-medium leading-none tracking-tight text-solar">
                  {formatPct(analysis.billOffsetPct, 0)}
                </p>
                <p className="mt-2 max-w-[290px] text-[10.5px] leading-snug text-ink-faint">
                  Against an assumed {formatNumber(analysis.polygonAreaM2 * 240)} kWh/yr site load at{' '}
                  {site.settings.electricityTariffPkr} PKR/kWh. Solar covers{' '}
                  {formatKwh(analysis.annualKwh)} of annual consumption.
                </p>
              </div>
              <TrendingDown size={16} className="text-solar/70" strokeWidth={1.7} />
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-forest-deep">
              <div
                className="h-full rounded-full bg-gradient-to-r from-solar/50 to-solar transition-[width] duration-700"
                style={{ width: `${Math.min(100, analysis.billOffsetPct)}%` }}
              />
            </div>
          </div>

          <div className="card relative overflow-hidden p-5">
            <div className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-status-green/8 blur-2xl" />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <p className="label-caps">Est. simple payback</p>
                <p className="mt-2 font-mono text-[38px] font-medium leading-none tracking-tight text-ink">
                  {analysis.estPaybackYears.toFixed(1)}
                  <span className="ml-1 text-[15px] text-ink-muted">yrs</span>
                </p>
                <p className="mt-2 max-w-[290px] text-[10.5px] leading-snug text-ink-faint">
                  {formatKw(analysis.recommendedKw)} at {site.settings.systemCostPerWattPkr} PKR/W ·{' '}
                  {formatPkr(analysis.annualSavingsPkr)} annual savings.
                </p>
              </div>
              <div
                className={`flex shrink-0 flex-col items-center gap-1 rounded-xl border px-3 py-2 ${statusMeta.border} ${statusMeta.bg}`}
              >
                <span className={`text-[15px] font-bold tracking-[0.06em] ${statusMeta.text}`}>
                  {statusMeta.label}
                </span>
                <span className="text-[8.5px] uppercase tracking-[0.14em] text-ink-faint">quote verdict</span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-ink-muted">
              <span>
                Vendor <span className="font-mono text-ink">{formatKw(analysis.quote.vendorQuotedKw)}</span>
              </span>
              <span>
                Physics <span className="font-mono text-solar">{formatKw(analysis.recommendedKw)}</span>
              </span>
              <span>
                Promised <span className="font-mono text-ink">{formatKwh(analysis.quote.vendorPromisedMonthlyKwh, 0)}</span>/mo
              </span>
              <span
                className={`ml-auto rounded-full px-1.5 py-[1px] font-mono text-[9.5px] ${
                  analysis.quote.overstatementPct > 0 ? 'bg-status-red/10 text-status-red' : 'bg-status-green/10 text-status-green'
                }`}
              >
                {analysis.quote.overstatementPct >= 0 ? '+' : ''}
                {analysis.quote.overstatementPct.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <KpiTile
            label="Usable PV capacity"
            value={formatKw(analysis.recommendedKw)}
            hint={`${formatArea(analysis.usableAreaM2)} usable · ${formatPct(site.settings.usableRoofFactor * 100, 0)} roof factor`}
            icon={Zap}
            tone="gold"
          />
          <KpiTile
            label="Est. annual output"
            value={formatKwh(analysis.annualKwh)}
            hint={`${formatNumber(analysis.avgMonthlyKwh)} kWh/month average`}
            icon={Sun}
          />
          <KpiTile
            label="Est. annual savings"
            value={formatPkr(analysis.annualSavingsPkr)}
            hint={`${site.settings.electricityTariffPkr} PKR/kWh tariff`}
            icon={Gauge}
          />
          <KpiTile
            label="Avg heat derating"
            value={formatPct(analysis.heatDeratingPct)}
            hint={`cell temp ≈ ${analysis.avgCellTempC.toFixed(1)} °C · PR ${formatPct(
              analysis.performanceRatio * 100,
              0,
            )}`}
            icon={Thermometer}
          />
        </div>

        {/* Charts row 1 */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel
            title="Monthly irradiance & generation"
            subtitle="Open-Meteo archive irradiance, Tier 1 generation after thermal derating"
            icon={Sun}
          >
            <div className="h-[248px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthly} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="barGold" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#E3C67D" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#D4B46A" stopOpacity={0.55} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: GRID }} />
                  <YAxis
                    yAxisId="left"
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                    allowDecimals={false}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={false}
                    tickLine={false}
                    axisLine={false}
                    width={2}
                    domain={[0, 'dataMax * 1.6']}
                  />
                  <Tooltip content={<IrradianceTooltip />} cursor={{ fill: 'rgba(212,180,106,0.07)' }} />
                  <Bar
                    yAxisId="left"
                    dataKey="irradiationKwhM2"
                    fill="url(#barGold)"
                    radius={[3, 3, 0, 0]}
                    barSize={17}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="kwh"
                    stroke="rgba(240,244,241,0.6)"
                    strokeWidth={1.4}
                    dot={false}
                    activeDot={{ r: 3, fill: '#F0F4F1', stroke: '#0E1713' }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel
            title="Temperature range & PV heat exposure"
            subtitle="Max (gold) vs min (dashed) air temperature — shading marks the 40–45 °C derating band"
            icon={Thermometer}
          >
            <div className="h-[248px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthly} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} axisLine={{ stroke: GRID }} />
                  <YAxis
                    tick={AXIS_TICK}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                    domain={[0, 'dataMax + 8']}
                    allowDecimals={false}
                    tickFormatter={(value: number) => `${Math.round(value)}`}
                  />
                  <ReferenceArea y1={40} y2={45} fill="#F87171" fillOpacity={0.07} />
                  <Tooltip content={<TemperatureTooltip />} cursor={{ stroke: '#33473C', strokeWidth: 1 }} />
                  <Line
                    type="monotone"
                    dataKey="tMaxC"
                    stroke="#D4B46A"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 3.5, fill: '#D4B46A', stroke: '#0E1713' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="tMinC"
                    stroke="#F0F4F1"
                    strokeWidth={1.5}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={{ r: 3, fill: '#F0F4F1', stroke: '#0E1713' }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>

        {/* Charts row 2 */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <Panel title="Roof / system allocation" subtitle="Spatial grid zoning across the digitised roof" icon={Gauge}>
            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="relative h-[196px] w-[196px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={allocationData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={58}
                      outerRadius={84}
                      paddingAngle={3}
                      stroke="#0E1713"
                      strokeWidth={2}
                    >
                      {allocationData.map((entry) => (
                        <Cell key={entry.name} fill={entry.hex} fillOpacity={0.88} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: '#15201B',
                        border: '1px solid #26362E',
                        borderRadius: 12,
                        fontSize: 11,
                        color: '#F0F4F1',
                      }}
                      formatter={(value: number) => [`${value.toFixed(1)}%`, 'share']}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-mono text-[17px] font-medium text-ink">
                    {formatArea(analysis.polygonAreaM2)}
                  </span>
                  <span className="text-[9px] uppercase tracking-[0.14em] text-ink-faint">gross roof</span>
                </div>
              </div>
              <div className="w-full space-y-2.5">
                {allocationData.map((entry) => (
                  <div key={entry.name} className="flex items-center gap-2.5">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: entry.hex, opacity: 0.9 }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] text-ink">{entry.name}</p>
                      <p className="text-[9.5px] text-ink-faint">
                        {formatArea(
                          entry.name.startsWith('Optimal')
                            ? analysis.allocation.optimalM2
                            : entry.name.startsWith('Access')
                              ? analysis.allocation.setbackM2
                              : analysis.allocation.bufferM2,
                        )}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-ink-muted">{entry.value.toFixed(1)}%</span>
                  </div>
                ))}
                <div className="rounded-lg border border-hairline bg-forest-deep/50 px-2.5 py-2">
                  <p className="text-[9.5px] leading-snug text-ink-faint">
                    Optimal zone supports{' '}
                    <span className="font-mono text-solar">{formatKw(analysis.recommendedKw)}</span>; setbacks and
                    buffers are excluded from the usable roof factor.
                  </p>
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="Solar suitability radar" subtitle="Five screening axes, scored 0–100" icon={BadgeCheck}>
            <div className="h-[228px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={analysis.radar} outerRadius="72%">
                  <PolarGrid stroke="#26362E" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#8FA197', fontSize: 10 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar
                    dataKey="score"
                    stroke="#D4B46A"
                    strokeWidth={1.8}
                    fill="#D4B46A"
                    fillOpacity={0.22}
                    dot={{ r: 2.5, fill: '#D4B46A', stroke: '#0E1713' }}
                  />
                  <Tooltip
                    contentStyle={{
                      background: '#15201B',
                      border: '1px solid #26362E',
                      borderRadius: 12,
                      fontSize: 11,
                      color: '#F0F4F1',
                    }}
                    formatter={(value: number) => [`${value} / 100`, 'score']}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>

        {/* AI audit */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
            <div>
              <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                <Sparkles size={13} className="text-solar" strokeWidth={1.9} />
                Groq AI solar audit
              </h3>
              <p className="mt-0.5 max-w-[620px] text-[10.5px] leading-snug text-ink-faint">
                The model receives only the Tier 1 computed figures and is forbidden from inventing or recalculating
                kW, kWh, area, PKR or scores. Without an API key a deterministic memo is produced instead.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {aiAudit && (
                <span className="rounded-full border border-hairline px-2 py-1 font-mono text-[9.5px] text-ink-muted">
                  {aiAudit.generatedBy === 'groq' ? aiAudit.model : 'deterministic tier-1'}
                </span>
              )}
              <button
                type="button"
                onClick={onGenerateAi}
                disabled={aiLoading}
                className="btn-gold disabled:opacity-60"
              >
                {aiLoading ? (
                  <Loader2 size={14} className="animate-spin" strokeWidth={2} />
                ) : (
                  <Sparkles size={14} strokeWidth={1.9} />
                )}
                {aiLoading ? 'Generating…' : aiAudit ? 'Regenerate AI Solar Audit' : 'Generate AI Solar Audit'}
              </button>
            </div>
          </div>

          <div className="border-t border-hairline px-5 py-4">
            {!aiAudit && !aiLoading && (
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { title: 'Executive Audit Summary', body: 'Bank-credit-officer view of yield, savings and payback.' },
                  { title: 'Anti-Fraud Quote Verdict', body: 'Why the vendor quote is GREEN / AMBER / RED.' },
                  { title: 'Hardware Planning Notes', body: 'Inverter sizing, battery backup and optimal tilt.' },
                ].map((item) => (
                  <div key={item.title} className="rounded-xl border border-dashed border-hairline px-3 py-3">
                    <p className="text-[11px] font-medium text-ink-muted">{item.title}</p>
                    <p className="mt-1 text-[10px] leading-snug text-ink-faint">{item.body}</p>
                  </div>
                ))}
              </div>
            )}

            {aiLoading && (
              <div className="space-y-2 py-2">
                {[0, 1, 2].map((row) => (
                  <div key={row} className="animate-pulse-soft space-y-1.5">
                    <div className="h-2.5 w-40 rounded bg-surface-hover" />
                    <div className="h-2 w-full rounded bg-surface-hover/70" />
                    <div className="h-2 w-[86%] rounded bg-surface-hover/70" />
                  </div>
                ))}
              </div>
            )}

            {aiAudit && !aiLoading && (
              <div className="grid gap-4 lg:grid-cols-3">
                {aiAudit.sections.map((section) => (
                  <div key={section.title} className="rounded-xl border border-hairline bg-forest-deep/40 p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-solar">{section.title}</p>
                    <div className="mt-1.5">
                      <AiSectionBody body={section.body} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {aiAudit?.note && (
              <p className="mt-3 flex items-start gap-1.5 text-[10px] italic text-status-amber/80">
                <AlertTriangle size={10} className="mt-[2px] shrink-0" strokeWidth={2} />
                {aiAudit.note}
              </p>
            )}
          </div>
        </section>

        {/* Seasonal calendar */}
        <Panel
          title="Seasonal solar performance calendar"
          subtitle="Jan–Dec generation profile with Pakistani season bands"
          icon={CalendarClock}
        >
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
            {monthly.map((month) => {
              const meta = SEASON_META[month.season];
              const height = Math.max(12, (month.kwh / maxKwh) * 78);
              return (
                <div key={month.monthIndex} className="group flex flex-col items-center gap-1">
                  <span className="font-mono text-[9px] text-ink-faint">{formatNumber(month.kwh / 1000, 1)}k</span>
                  <div className="flex h-[80px] w-full items-end">
                    <div
                      className="w-full rounded-t-[3px] transition-all duration-300 group-hover:opacity-100"
                      style={{ height: `${height}px`, backgroundColor: meta.hex, opacity: 0.68 }}
                      title={`${month.label}: ${formatNumber(month.kwh)} kWh · ${meta.label}`}
                    />
                  </div>
                  <span className="text-[9.5px] font-medium text-ink-muted">{month.label}</span>
                  <span className="h-[3px] w-full rounded-full" style={{ backgroundColor: meta.hex }} />
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-hairline pt-2.5">
            {(Object.keys(SEASON_META) as SeasonBand[]).map((season) => (
              <div key={season} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: SEASON_META[season].hex }} />
                <span className="text-[10px] text-ink-muted">
                  {SEASON_META[season].label}
                  <span className="text-ink-faint"> · {formatKwh(seasonTotals[season], 0)}</span>
                </span>
              </div>
            ))}
            <span className="ml-auto text-[9.5px] text-ink-faint">
              Best {strongest?.label} · weakest {weakest?.label}
            </span>
          </div>
        </Panel>

        {/* Planning tips + honesty */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Panel
            title="Expert planning tips"
            subtitle="Derived from this site's climate, dust and quote profile"
            icon={BatteryCharging}
            className="xl:col-span-2"
          >
            <div className="space-y-2.5">
              <div className="flex gap-2.5 rounded-xl border border-hairline bg-forest-deep/40 p-3">
                <Thermometer size={13} className="mt-[2px] shrink-0 text-solar" strokeWidth={2} />
                <p className="text-[11.5px] leading-relaxed text-ink-muted">
                  Summer maxima reach <span className="font-mono text-ink">{Math.max(...monthly.map((m) => m.tMaxC)).toFixed(1)} °C</span>,
                  pushing cell temperature to roughly{' '}
                  <span className="font-mono text-ink">{Math.max(...monthly.map((m) => m.cellTempC)).toFixed(1)} °C</span>.
                  Mount on a raised rail with 10–15 cm rear ventilation, keep the array out of the hot edge band, and
                  expect the annual heat derating of{' '}
                  <span className="font-mono text-solar">{formatPct(analysis.heatDeratingPct)}</span> — size the
                  inverter for that, not for nameplate.
                </p>
              </div>
              <div className="flex gap-2.5 rounded-xl border border-hairline bg-forest-deep/40 p-3">
                <Leaf size={13} className="mt-[2px] shrink-0 text-status-amber" strokeWidth={2} />
                <p className="text-[11.5px] leading-relaxed text-ink-muted">
                  PM2.5 is <span className="font-mono text-ink">{climate.current.pm25.toFixed(1)} µg/m³</span> with an
                  EAQI of <span className="font-mono text-ink">{climate.current.europeanAqi.toFixed(0)}</span>, implying
                  roughly <span className="font-mono text-status-amber">{formatPct(soiling, 1)}</span> soiling loss.
                  Budget fortnightly cleaning from November to April (no monsoon wash) and model cleaning cost into
                  the payback.
                </p>
              </div>
              <div className="flex gap-2.5 rounded-xl border border-hairline bg-forest-deep/40 p-3">
                <BadgeCheck
                  size={13}
                  className={`mt-[2px] shrink-0 ${statusMeta.text}`}
                  strokeWidth={2}
                />
                <p className="text-[11.5px] leading-relaxed text-ink-muted">
                  Quote verdict is <span className={`font-semibold ${statusMeta.text}`}>{statusMeta.label}</span>: the
                  vendor promises {formatKwh(analysis.quote.vendorPromisedMonthlyKwh)}/month against a physics baseline
                  of {formatKwh(analysis.quote.physicsAvgMonthlyKwh)}/month (
                  <span className="font-mono">{analysis.quote.overstatementPct >= 0 ? '+' : ''}
                  {analysis.quote.overstatementPct.toFixed(1)}%</span>).{' '}
                  {analysis.quote.status === 'GREEN'
                    ? 'Lock this pricing in writing and move to a technical site survey.'
                    : analysis.quote.status === 'AMBER'
                      ? 'Ask for a written performance guarantee tied to kWh, not to estimated savings.'
                      : 'Reject the projection, request a bankable yield study and re-quote against the usable roof.'}
                </p>
              </div>
            </div>
          </Panel>

          <section className="card flex flex-col justify-between p-5">
            <div>
              <h3 className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                <AlertTriangle size={13} className="text-status-amber" strokeWidth={1.9} />
                Engineering honesty
              </h3>
              <p className="mt-2 text-[11px] leading-relaxed text-ink-muted">
                Satellites do not inspect underground cables, meters, or internal transformer ratings. Neighborhood
                solar density is a screening proxy only; certified on-site electrical inspection is mandatory before
                energizing.
              </p>
            </div>
            <div className="mt-4 space-y-1.5 border-t border-hairline pt-3 text-[10px] text-ink-faint">
              <p className="flex justify-between">
                <span>Roof geometry source</span>
                <span className="font-mono">digitised polygon</span>
              </p>
              <p className="flex justify-between">
                <span>Irradiance source</span>
                <span className="font-mono">{sourceLabel}</span>
              </p>
              <p className="flex justify-between">
                <span>Feeder density</span>
                <span className="font-mono">{site.settings.solarDensity}</span>
              </p>
              <p className="flex justify-between">
                <span>Panel density</span>
                <span className="font-mono">190 W/m²</span>
              </p>
              <p className="flex justify-between">
                <span>Performance ratio</span>
                <span className="font-mono">{formatPct(analysis.performanceRatio * 100, 0)}</span>
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default AnalyticsView;
