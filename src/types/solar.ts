/** Core domain types for SolarSense — rooftop solar planning in plain language. */

export type ViewMode = 'map' | 'analytics';
export type BasemapLayer = 'satellite' | 'street';
export type ClimateSource = 'open-meteo' | 'nasa-power' | 'regional-average';
export type SortMode = 'name' | 'area' | 'kw';
export type SiteFilter = 'all' | 'large' | 'small';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface SiteSettings {
  /** 0.40 – 0.85 share of the roof that can actually hold panels. */
  usableRoofFactor: number;
  /** PKR per kWh, used to value the generation. */
  electricityTariffPkr: number;
  /** Nameplate wattage of one panel: 500, 550 or 600 W. */
  panelWatts: number;
}

export interface Site {
  id: string;
  name: string;
  city: string;
  /** Roof outline, {lat,lng} ring. */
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

/** Simple, practical guidance for the roof owner. */
export interface PanelPlan {
  panelWatts: number;
  panelCount: number;
  panelW: number;
  panelH: number;
  panelAreaM2: number;
  /** Area used by the panels themselves, m². */
  panelsAreaM2: number;
  /** Roof left for walkways, tanks, parapets and shading gaps, m². */
  clearanceAreaM2: number;
  tiltDeg: number;
  azimuthDeg: number;
  rowPitchM: number;
  systemType: string;
  systemNote: string;
  clearanceNote: string;
}

export interface SolarAnalysis {
  polygonAreaM2: number;
  usableAreaM2: number;
  panelCount: number;
  panelWatts: number;
  recommendedKw: number;
  performanceRatio: number;
  avgCellTempC: number;
  heatDeratingPct: number;
  annualKwh: number;
  annualSavingsPkr: number;
  avgMonthlyKwh: number;
  avgMonthlySavingsPkr: number;
  monthly: MonthlyGeneration[];
  plan: PanelPlan;
  centroid: { lat: number; lng: number };
  bbox: [number, number, number, number];
}

/** One panel footprint drawn on the map. */
export interface PanelBox {
  id: string;
  ring: Array<[number, number]>;
  center: { lat: number; lng: number };
}

export interface PanelLayout {
  panels: PanelBox[];
  count: number;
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
