/** Core domain types for SolarSense. */

export type QuoteRisk = 'GREEN' | 'AMBER' | 'RED';
export type SolarDensity = 'Low' | 'Medium' | 'High';
export type ViewMode = 'map' | 'analytics';
export type BasemapLayer = 'satellite' | 'street';
export type ZoneKind = 'optimal' | 'setback' | 'buffer';
export type ClimateSource = 'open-meteo' | 'nasa-power' | 'regional-average';
export type RiskFilter = 'all' | 'green' | 'amber' | 'red';
export type SortMode = 'name' | 'area' | 'kw';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface SiteSettings {
  /** 0.40 – 0.85 share of gross roof area that can actually hold panels. */
  usableRoofFactor: number;
  /** PKR per kWh, used for bill-offset and payback maths. */
  electricityTariffPkr: number;
  /** PKR per watt installed, used for payback maths. */
  systemCostPerWattPkr: number;
  /** kW the vendor is claiming to install. */
  vendorQuotedKw: number;
  /** kWh per month the vendor promised in their proposal. */
  vendorPromisedMonthlyKwh: number;
  /** Feeder-level solar saturation proxy. */
  solarDensity: SolarDensity;
}

export interface Site {
  id: string;
  name: string;
  city: string;
  /** Closed-independent ring of roof vertices, {lat,lng}. */
  polygon: LatLng[];
  settings: SiteSettings;
  createdAt: string;
  updatedAt: string;
}

export interface MonthProfile {
  monthIndex: number;
  label: string;
  days: number;
  /** Monthly global horizontal irradiation, kWh/m². */
  irradiationKwhM2: number;
  /** Daily average peak sun hours, kWh/m²/day. */
  peakSunHours: number;
  tMaxC: number;
  tMinC: number;
}

export interface CurrentWeather {
  temperatureC: number;
  humidityPct: number;
  windKph: number;
  cloudCoverPct: number;
  weatherCode: number;
  skyLabel: string;
  pm25: number;
  europeanAqi: number;
  observedAt: string;
}

export interface ClimateDataset {
  source: ClimateSource;
  latitude: number;
  longitude: number;
  timezone: string;
  months: MonthProfile[];
  current: CurrentWeather;
  annualIrradiationKwhM2: number;
  fetchedAt: string;
}

export interface MonthlyGeneration {
  monthIndex: number;
  label: string;
  days: number;
  irradiationKwhM2: number;
  peakSunHours: number;
  tMaxC: number;
  tMinC: number;
  cellTempC: number;
  heatDeratingFactor: number;
  kwh: number;
  savingsPkr: number;
  season: SeasonBand;
}

export type SeasonBand = 'winter' | 'summer' | 'monsoon';

export interface QuoteVerification {
  status: QuoteRisk;
  physicsAvgMonthlyKwh: number;
  vendorPromisedMonthlyKwh: number;
  overstatementPct: number;
  capacityRatio: number;
  vendorQuotedKw: number;
  recommendedKw: number;
  headline: string;
  reasons: string[];
}

export interface RadarScore {
  metric: string;
  score: number;
}

export interface ZoneAllocation {
  optimalPct: number;
  setbackPct: number;
  bufferPct: number;
  optimalM2: number;
  setbackM2: number;
  bufferM2: number;
}

export interface SolarAnalysis {
  polygonAreaM2: number;
  usableAreaM2: number;
  recommendedKw: number;
  performanceRatio: number;
  avgCellTempC: number;
  heatDeratingFactor: number;
  heatDeratingPct: number;
  annualKwh: number;
  annualSavingsPkr: number;
  avgMonthlyKwh: number;
  avgMonthlySavingsPkr: number;
  estPaybackYears: number;
  billOffsetPct: number;
  monthly: MonthlyGeneration[];
  allocation: ZoneAllocation;
  quote: QuoteVerification;
  radar: RadarScore[];
  centroid: { lat: number; lng: number };
  bbox: [number, number, number, number];
}

export interface GridCell {
  id: string;
  kind: ZoneKind;
  /** Leaflet-ordered ring: [lat, lng]. */
  ring: Array<[number, number]>;
  center: { lat: number; lng: number };
}

export interface SpatialGrid {
  cells: GridCell[];
  totals: Record<ZoneKind, number>;
}

export interface AiAuditSection {
  title: string;
  body: string;
}

export interface AiAuditResult {
  generatedBy: 'groq' | 'fallback';
  model: string;
  sections: AiAuditSection[];
  generatedAt: string;
  note?: string;
}

export interface DateRange {
  start: string;
  end: string;
}

export interface GeoSearchResult {
  displayName: string;
  lat: number;
  lng: number;
  type: string;
}

export interface PresetRegion {
  id: string;
  label: string;
  lat: number;
  lng: number;
  zoom: number;
}
