/** Core domain types for SolarSense — roof screening and solar plate planning. */

export type SolarDensity = 'Low' | 'Medium' | 'High';
export type ViewMode = 'map' | 'analytics';
export type BasemapLayer = 'satellite' | 'street';
/** Zone A = primary plates, Zone B = secondary / angled plates, Zone C = setback & service. */
export type ZoneKind = 'primary' | 'secondary' | 'setback';
export type ClimateSource = 'open-meteo' | 'nasa-power' | 'regional-average';
export type SortMode = 'name' | 'area' | 'kw';
export type SiteFilter = 'all' | 'large' | 'small';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface SiteSettings {
  /** 0.40 – 0.85 share of gross roof area that can actually hold plates. */
  usableRoofFactor: number;
  /** PKR per kWh, used to value generation. */
  electricityTariffPkr: number;
  /** Feeder-level solar saturation proxy — screening only. */
  solarDensity: SolarDensity;
  /** Nameplate wattage of one module, used for the plate count. */
  panelWatts: number;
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

export type SeasonBand = 'winter' | 'summer' | 'monsoon';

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

export interface ZoneAllocation {
  primaryPct: number;
  secondaryPct: number;
  setbackPct: number;
  primaryM2: number;
  secondaryM2: number;
  setbackM2: number;
}

/** Deterministic mounting guidance derived from latitude, plate geometry and heat load. */
export interface ArrayPlan {
  tiltDeg: number;
  azimuthDeg: number;
  rowPitchM: number;
  plateWatts: number;
  plateW: number;
  plateH: number;
  primaryPlates: number;
  secondaryPlates: number;
  systemType: string;
  systemNote: string;
  clearanceNote: string;
}

export interface SolarAnalysis {
  polygonAreaM2: number;
  usableAreaM2: number;
  recommendedKw: number;
  plateCount: number;
  performanceRatio: number;
  avgCellTempC: number;
  heatDeratingFactor: number;
  heatDeratingPct: number;
  annualKwh: number;
  annualSavingsPkr: number;
  avgMonthlyKwh: number;
  avgMonthlySavingsPkr: number;
  monthly: MonthlyGeneration[];
  allocation: ZoneAllocation;
  arrayPlan: ArrayPlan;
  centroid: { lat: number; lng: number };
  bbox: [number, number, number, number];
}

export interface GridCell {
  id: string;
  kind: ZoneKind;
  /** Map ring in [lat, lng] order; converted to GeoJSON [lng, lat] at render time. */
  ring: Array<[number, number]>;
  center: { lat: number; lng: number };
}

/** A single module footprint placed inside the roof polygon. */
export interface SolarPlate {
  id: string;
  zone: Extract<ZoneKind, 'primary' | 'secondary'>;
  ring: Array<[number, number]>;
  center: { lat: number; lng: number };
}

export interface RoofLayout {
  cells: GridCell[];
  totals: Record<ZoneKind, number>;
  plates: SolarPlate[];
  plateTotals: { primary: number; secondary: number };
}

export interface AiPlanSection {
  title: string;
  body: string;
}

export interface AiPlanResult {
  generatedBy: 'groq' | 'fallback';
  model: string;
  sections: AiPlanSection[];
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
