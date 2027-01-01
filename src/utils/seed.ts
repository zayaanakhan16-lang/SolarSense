import type { PresetRegion, Site, SiteSettings } from '../types/solar';

export const PRESET_REGIONS: PresetRegion[] = [
  { id: 'karachi', label: 'Karachi', lat: 24.8607, lng: 67.0011, zoom: 12 },
  { id: 'lahore', label: 'Lahore', lat: 31.5204, lng: 74.3587, zoom: 12 },
  { id: 'islamabad', label: 'Islamabad', lat: 33.6844, lng: 73.0479, zoom: 12 },
];

export const DEFAULT_SETTINGS: SiteSettings = {
  usableRoofFactor: 0.65,
  electricityTariffPkr: 55,
  systemCostPerWattPkr: 135,
  vendorQuotedKw: 77.5,
  vendorPromisedMonthlyKwh: 9850,
  solarDensity: 'High',
};

/** Clifton commercial rooftop, Karachi — PECHS-style dense commercial block. */
const KARACHI_CLIFTON_POLYGON = [
  { lat: 24.814862, lng: 67.031884 },
  { lat: 24.814858, lng: 67.032121 },
  { lat: 24.815021, lng: 67.032127 },
  { lat: 24.815018, lng: 67.032009 },
  { lat: 24.815139, lng: 67.032011 },
  { lat: 24.815143, lng: 67.031881 },
];

export function createSeedSites(): Site[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'site-clifton-block-a',
      name: 'Clifton Commercial Block A',
      city: 'Karachi, Sindh',
      polygon: KARACHI_CLIFTON_POLYGON,
      settings: { ...DEFAULT_SETTINGS },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createSiteFromPolygon(polygon: Site['polygon'], index: number): Site {
  const now = new Date().toISOString();
  return {
    id: `site-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `New Roof Site ${index}`,
    city: 'Karachi, Sindh',
    polygon,
    settings: { ...DEFAULT_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}
