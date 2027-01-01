import area from '@turf/area';
import bbox from '@turf/bbox';
import centroid from '@turf/centroid';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { Feature, Polygon } from 'geojson';
import type {
  ClimateDataset,
  LatLng,
  MonthlyGeneration,
  PanelBox,
  PanelLayout,
  PanelPlan,
  SeasonBand,
  Site,
  SolarAnalysis,
} from '../types/solar';

/** Standard panel footprint used for the map layout, metres. */
export const PANEL_W_M = 2.28;
export const PANEL_H_M = 1.13;
export const PANEL_AREA_M2 = PANEL_W_M * PANEL_H_M;
/** Row spacing, walkways and shading gaps on top of the panel footprint. */
export const SPACING_FACTOR = 1.32;
/** Inverter, wiring, mismatch and soiling losses baked into one system ratio. */
export const PERFORMANCE_RATIO = 0.78;
/**
 * Climate APIs report horizontal irradiation; a south-facing array tilted near
 * latitude harvests about 10% more than that plane at Pakistani latitudes.
 */
export const PLANE_OF_ARRAY_GAIN = 1.1;
/** NOCT-style heating offset: cell temperature sits this far above air temperature. */
export const NOCT_OFFSET_C = 18;
export const HEAT_COEFF_PER_C = 0.0035;
export const HEAT_DERATING_FLOOR = 0.75;
/** Clearance kept free of panels for parapets, tanks and cleaning access. */
export const SETBACK_M = 1.2;

export const PANEL_WATT_OPTIONS = [500, 550, 600] as const;

const SEASON_BY_MONTH: SeasonBand[] = [
  'winter',
  'winter',
  'winter',
  'summer',
  'summer',
  'summer',
  'monsoon',
  'monsoon',
  'monsoon',
  'winter',
  'winter',
  'winter',
];

export const PANEL_COLOUR = '#D4B46A';
export const CLEARANCE_COLOUR = '#4F9E86';

function toPolygonFeature(polygon: LatLng[]): Feature<Polygon> {
  const ring: number[][] = polygon.map((p) => [p.lng, p.lat]);
  if (ring.length > 0) ring.push([ring[0][0], ring[0][1]]);
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}

export function polygonAreaM2(polygon: LatLng[]): number {
  if (polygon.length < 3) return 0;
  const value = area(toPolygonFeature(polygon));
  return Number.isFinite(value) ? value : 0;
}

export function polygonCentroid(polygon: LatLng[]): { lat: number; lng: number } {
  if (polygon.length === 0) return { lat: 24.8212, lng: 67.0462 };
  if (polygon.length < 3) return { ...polygon[0] };
  try {
    const c = centroid(toPolygonFeature(polygon));
    const [lng, lat] = c.geometry.coordinates;
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  } catch {
    /* fall through to the arithmetic mean */
  }
  const lat = polygon.reduce((sum, p) => sum + p.lat, 0) / polygon.length;
  const lng = polygon.reduce((sum, p) => sum + p.lng, 0) / polygon.length;
  return { lat, lng };
}

export function polygonBbox(polygon: LatLng[]): [number, number, number, number] {
  if (polygon.length < 3) {
    const c = polygonCentroid(polygon);
    return [c.lng - 0.0004, c.lat - 0.0003, c.lng + 0.0004, c.lat + 0.0003];
  }
  try {
    const box = bbox(toPolygonFeature(polygon));
    return [box[0], box[1], box[2], box[3]];
  } catch {
    const lngs = polygon.map((p) => p.lng);
    const lats = polygon.map((p) => p.lat);
    return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
  }
}

export function metersPerDegree(lat: number): { lat: number; lng: number } {
  const latM = 111132.92 - 559.82 * Math.cos((2 * lat * Math.PI) / 180);
  const lngM = 111412.84 * Math.cos((lat * Math.PI) / 180) - 93.5 * Math.cos((3 * lat * Math.PI) / 180);
  return { lat: latM, lng: Math.max(1, Math.abs(lngM)) };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function heatDerating(tMaxC: number): { cellTempC: number; factor: number } {
  const cellTempC = tMaxC + NOCT_OFFSET_C;
  const excess = Math.max(0, cellTempC - 25);
  return { cellTempC, factor: Math.max(HEAT_DERATING_FLOOR, 1 - HEAT_COEFF_PER_C * excess) };
}

function seasonFor(monthIndex: number): SeasonBand {
  return SEASON_BY_MONTH[monthIndex] ?? 'winter';
}

function distancePointToSegmentM(p: LatLng, a: LatLng, b: LatLng, mPerDeg: { lat: number; lng: number }): number {
  const px = (p.lng - a.lng) * mPerDeg.lng;
  const py = (p.lat - a.lat) * mPerDeg.lat;
  const bx = (b.lng - a.lng) * mPerDeg.lng;
  const by = (b.lat - a.lat) * mPerDeg.lat;
  const lenSq = bx * bx + by * by;
  const t = lenSq === 0 ? 0 : clamp((px * bx + py * by) / lenSq, 0, 1);
  return Math.hypot(px - bx * t, py - by * t);
}

function distanceToBoundaryM(p: LatLng, ring: LatLng[], mPerDeg: { lat: number; lng: number }): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < ring.length; i += 1) {
    best = Math.min(best, distancePointToSegmentM(p, ring[i], ring[(i + 1) % ring.length], mPerDeg));
  }
  return best;
}

function distanceM(a: LatLng, b: LatLng, mPerDeg: { lat: number; lng: number }): number {
  return Math.hypot((a.lng - b.lng) * mPerDeg.lng, (a.lat - b.lat) * mPerDeg.lat);
}

interface RoofContext {
  polygon: LatLng[];
  feature: Feature<Polygon>;
  centroid: LatLng;
  mPerDeg: { lat: number; lng: number };
  obstacleSeeds: LatLng[];
  obstacleRadiusM: number;
}

function roofContext(polygon: LatLng[], grossArea: number): RoofContext {
  const c = polygonCentroid(polygon);
  const mPerDeg = metersPerDegree(c.lat);
  const spanM = Math.sqrt(Math.max(grossArea, 1));
  const feature = toPolygonFeature(polygon);

  // Two deterministic service volumes (tank / stair core) anchored to the roof centroid.
  const seeds: LatLng[] = [];
  for (const [ox, oy] of [
    [0.3, 0.26],
    [-0.31, -0.27],
  ] as Array<[number, number]>) {
    const seed = { lat: c.lat + (oy * spanM) / mPerDeg.lat, lng: c.lng + (ox * spanM) / mPerDeg.lng };
    if (booleanPointInPolygon([seed.lng, seed.lat], feature)) seeds.push(seed);
  }

  return {
    polygon,
    feature,
    centroid: c,
    mPerDeg,
    obstacleSeeds: seeds,
    obstacleRadiusM: Math.max(2.2, spanM * 0.13),
  };
}

function isClear(point: LatLng, ctx: RoofContext): boolean {
  if (distanceToBoundaryM(point, ctx.polygon, ctx.mPerDeg) < SETBACK_M) return false;
  return !ctx.obstacleSeeds.some((seed) => distanceM(point, seed, ctx.mPerDeg) < ctx.obstacleRadiusM);
}

function sweepPanels(ctx: RoofContext, slotW: number, slotH: number, target: number): PanelBox[] {
  const [minLng, minLat, maxLng, maxLat] = polygonBbox(ctx.polygon);
  const stepLat = slotH / ctx.mPerDeg.lat;
  const stepLng = slotW / ctx.mPerDeg.lng;
  const halfW = PANEL_W_M / 2 / ctx.mPerDeg.lng;
  const halfH = PANEL_H_M / 2 / ctx.mPerDeg.lat;

  const panels: PanelBox[] = [];
  let row = 0;
  for (let lat = minLat + stepLat / 2; lat <= maxLat && panels.length < target; lat += stepLat) {
    let col = 0;
    const walkwayRow = row % 8 === 7;
    for (let lng = minLng + stepLng / 2; lng <= maxLng && panels.length < target; lng += stepLng) {
      if (!walkwayRow && booleanPointInPolygon([lng, lat], ctx.feature) && isClear({ lat, lng }, ctx)) {
        panels.push({
          id: `panel-${row}-${col}`,
          ring: [
            [lat - halfH, lng - halfW],
            [lat - halfH, lng + halfW],
            [lat + halfH, lng + halfW],
            [lat + halfH, lng - halfW],
          ],
          center: { lat, lng },
        });
      }
      col += 1;
    }
    row += 1;
  }
  return panels;
}

/**
 * Places `panelCount` panel footprints inside the roof, keeping parapet clearance,
 * service volumes and a cleaning walkway every eight rows free.
 */
export function generatePanelLayout(polygon: LatLng[], panelCount: number): PanelLayout {
  if (polygon.length < 3 || panelCount <= 0) return { panels: [], count: 0 };

  const grossArea = polygonAreaM2(polygon);
  if (grossArea <= 1) return { panels: [], count: 0 };

  const ctx = roofContext(polygon, grossArea);
  const target = Math.max(1, Math.round(panelCount));
  const slotArea = Math.max(PANEL_AREA_M2, grossArea / target);

  let slotW = Math.sqrt(slotArea * (PANEL_W_M / PANEL_H_M));
  let slotH = slotArea / slotW;
  const minW = PANEL_W_M * 1.06;
  const minH = PANEL_H_M * 1.12;

  let best: PanelBox[] = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const panels = sweepPanels(ctx, slotW, slotH, target);
    if (panels.length >= target) return { panels, count: panels.length };
    if (panels.length > best.length) best = panels;
    const nextW = Math.max(minW, slotW * 0.9);
    const nextH = Math.max(minH, slotH * 0.9);
    if (nextW === slotW && nextH === slotH) break;
    slotW = nextW;
    slotH = nextH;
  }
  return { panels: best, count: best.length };
}

/** How many panels fit once row spacing and walkways are taken into account. */
export function panelCountForUsableArea(usableAreaM2: number): number {
  if (!Number.isFinite(usableAreaM2) || usableAreaM2 <= 0) return 0;
  return Math.floor(usableAreaM2 / (PANEL_AREA_M2 * SPACING_FACTOR));
}

/** Steepest shadow-casting sun of the year: winter-solstice solar noon. */
function winterNoonAltitudeDeg(lat: number): number {
  return clamp(90 - Math.abs(lat) - 23.45, 12, 85);
}

function buildPanelPlan(
  latitude: number,
  panelWatts: number,
  panelCount: number,
  panelsAreaM2: number,
  clearanceAreaM2: number,
  recommendedKw: number,
): PanelPlan {
  const tiltDeg = clamp(Math.round(Math.abs(latitude)), 10, 30);
  const altitudeRad = (winterNoonAltitudeDeg(latitude) * Math.PI) / 180;
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const rowPitchM = clamp(
    PANEL_H_M * Math.sin(tiltRad) + (PANEL_H_M * Math.cos(tiltRad)) / Math.tan(altitudeRad),
    1.2,
    4.5,
  );
  const inverterKw = Math.max(1, Math.round(recommendedKw * 0.9 * 10) / 10);

  return {
    panelWatts,
    panelCount,
    panelW: PANEL_W_M,
    panelH: PANEL_H_M,
    panelAreaM2: PANEL_AREA_M2,
    panelsAreaM2,
    clearanceAreaM2,
    tiltDeg,
    azimuthDeg: 180,
    rowPitchM: Math.round(rowPitchM * 100) / 100,
    systemType: `Grid-tied inverter, about ${inverterKw} kW`,
    systemNote: `A ${inverterKw} kW grid-tied inverter suits this array. Ask the installer about net metering and keep room for a battery later if load-shedding matters to you.`,
    clearanceNote:
      'Leave about 1 m free along parapets and tanks, and keep a cleaning walkway every eight rows so panels can be washed and serviced.',
  };
}

function buildMonthly(
  months: ClimateDataset['months'],
  recommendedKw: number,
  tariff: number,
): MonthlyGeneration[] {
  return months.map((month) => {
    const { cellTempC, factor } = heatDerating(month.tMaxC);
    const kwh =
      recommendedKw * month.peakSunHours * month.days * PERFORMANCE_RATIO * factor * PLANE_OF_ARRAY_GAIN;
    return {
      monthIndex: month.monthIndex,
      label: month.label,
      days: month.days,
      irradiationKwhM2: month.irradiationKwhM2,
      peakSunHours: month.peakSunHours,
      tMaxC: month.tMaxC,
      tMinC: month.tMinC,
      cellTempC,
      heatDeratingFactor: factor,
      kwh: Math.max(0, kwh),
      savingsPkr: Math.max(0, kwh) * tariff,
      season: seasonFor(month.monthIndex),
    };
  });
}

/**
 * The whole calculation, in one deterministic pass:
 * roof area (Turf) → usable roof → panel count → kW → monthly kWh → PKR.
 */
export function computeAnalysis(
  site: Site,
  climate: ClimateDataset,
  layout?: PanelLayout,
): SolarAnalysis {
  const grossArea = polygonAreaM2(site.polygon);
  const usableFactor = clamp(site.settings.usableRoofFactor, 0.4, 0.85);
  const usableAreaM2 = grossArea * usableFactor;
  const panelWatts = clamp(site.settings.panelWatts || 550, 400, 800);

  const requested = panelCountForUsableArea(usableAreaM2);
  const placed = layout ?? generatePanelLayout(site.polygon, requested);
  const panelCount = placed.count > 0 ? placed.count : requested;
  const recommendedKw = (panelCount * panelWatts) / 1000;

  const monthly = buildMonthly(climate.months, recommendedKw, site.settings.electricityTariffPkr);
  const annualKwh = monthly.reduce((sum, month) => sum + month.kwh, 0);
  const annualSavingsPkr = monthly.reduce((sum, month) => sum + month.savingsPkr, 0);

  const annualAvgMax =
    climate.months.length > 0 ? climate.months.reduce((sum, m) => sum + m.tMaxC, 0) / climate.months.length : 32;
  const annualHeat = heatDerating(annualAvgMax);
  const avgHeatFactor =
    monthly.length > 0 ? monthly.reduce((sum, m) => sum + m.heatDeratingFactor, 0) / monthly.length : annualHeat.factor;

  const panelsAreaM2 = Math.min(usableAreaM2, panelCount * PANEL_AREA_M2);
  const clearanceAreaM2 = Math.max(0, grossArea - panelsAreaM2);
  const centre = polygonCentroid(site.polygon);

  return {
    polygonAreaM2: grossArea,
    usableAreaM2,
    panelCount,
    panelWatts,
    recommendedKw,
    performanceRatio: PERFORMANCE_RATIO,
    avgCellTempC: annualHeat.cellTempC,
    heatDeratingPct: (1 - avgHeatFactor) * 100,
    annualKwh,
    annualSavingsPkr,
    avgMonthlyKwh: monthly.length > 0 ? annualKwh / monthly.length : 0,
    avgMonthlySavingsPkr: monthly.length > 0 ? annualSavingsPkr / monthly.length : 0,
    monthly,
    plan: buildPanelPlan(centre.lat, panelWatts, panelCount, panelsAreaM2, clearanceAreaM2, recommendedKw),
    centroid: centre,
    bbox: polygonBbox(site.polygon),
  };
}
