import type { PresetRegion, Site, SiteSettings } from '../types/solar';

export const PRESET_REGIONS: PresetRegion[] = [
  { id: 'karachi', label: 'Karachi', lat: 24.8607, lng: 67.0011, zoom: 12 },
  { id: 'lahore', label: 'Lahore', lat: 31.5204, lng: 74.3587, zoom: 12 },
  { id: 'islamabad', label: 'Islamabad', lat: 33.6844, lng: 73.0479, zoom: 12 },
];

export const DEFAULT_SETTINGS: SiteSettings = {
  usableRoofFactor: 0.65,
  electricityTariffPkr: 55,
  panelWatts: 550,
};

/** Abid Arcade, Karachi — a real OSM building footprint with a large flat roof. */
const ABID_ARCADE_POLYGON = [
  { lat: 24.8213736, lng: 67.0462689 },
  { lat: 24.8213806, lng: 67.0462843 },
  { lat: 24.8211289, lng: 67.0464045 },
  { lat: 24.821052, lng: 67.0463151 },
  { lat: 24.8210464, lng: 67.0461826 },
  { lat: 24.8213313, lng: 67.0460949 },
];

export function createSeedSites(): Site[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'site-abid-arcade',
      name: 'Abid Arcade roof',
      city: 'Karachi, Sindh',
      polygon: ABID_ARCADE_POLYGON,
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
    name: `Roof ${index}`,
    city: 'Karachi, Sindh',
    polygon,
    settings: { ...DEFAULT_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
}
