import area from '@turf/area';
import bbox from '@turf/bbox';
import centroid from '@turf/centroid';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { Feature, Polygon } from 'geojson';
import type {
  ArrayPlan,
  ClimateDataset,
  GridCell,
  LatLng,
  MonthlyGeneration,
  RoofLayout,
  SeasonBand,
  Site,
  SolarAnalysis,
  SolarPlate,
  ZoneAllocation,
  ZoneKind,
} from '../types/solar';

/** Approximate peak plate density of modern mono-PERC modules, kW per m² of usable roof. */
export const PANEL_DENSITY_KW_PER_M2 = 0.19;
/** DC-to-AC plus wiring/soiling/temperature losses baked into a single system ratio. */
export const PERFORMANCE_RATIO = 0.78;
/**
 * Climate APIs report global horizontal irradiation; a south-facing array tilted near latitude
 * harvests roughly 10% more than that plane at Pakistani latitudes. Without this term the model
 * lands ~7% under the regional 1,450–1,650 kWh/kWp/yr benchmark.
 */
export const PLANE_OF_ARRAY_GAIN = 1.1;
/** NOCT-style heating offset: cell temperature sits this far above ambient air under load. */
export const NOCT_OFFSET_C = 18;
/** Power temperature coefficient of silicon modules, per °C above 25 °C. */
export const HEAT_COEFF_PER_C = 0.0035;
/** Hard floor for heat derating, mirrors realistic ventilated-mount behaviour. */
export const HEAT_DERATING_FLOOR = 0.75;
/** Standard module footprint used for the map plate layout, metres. */
export const PLATE_W_M = 2.28;
export const PLATE_H_M = 1.13;
/** Edge clearance kept free of plates for parapets, tanks and cleaning access. */
export const SETBACK_M = 1.2;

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

export const ZONE_META: Record<
  ZoneKind,
  { label: string; legend: string; short: string; hex: string; chartHex: string; description: string }
> = {
  primary: {
    label: 'Primary Plates',
    legend: 'Zone A · Primary plates',
    short: 'Zone A',
    hex: '#D4B46A',
    chartHex: '#D4B46A',
    description: 'Unshaded roof core for the main south-facing array',
  },
  secondary: {
    label: 'Secondary Plates',
    legend: 'Zone B · Secondary plates',
    short: 'Zone B',
    hex: '#4F9E86',
    chartHex: '#4F9E86',
    description: 'Angled, row-spaced plates along the northern band',
  },
  setback: {
    label: 'Setback / Clearance',
    legend: 'Zone C · Setback and lanes',
    short: 'Zone C',
    hex: '#26362E',
    chartHex: '#425B4F',
    description: 'Parapet clearance, tanks and cleaning walkways — no plates',
  },
};

function toPolygonFeature(polygon: LatLng[]): Feature<Polygon> {
  const ring: number[][] = polygon.map((p) => [p.lng, p.lat]);
  if (ring.length > 0) ring.push([ring[0][0], ring[0][1]]);
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

export function polygonAreaM2(polygon: LatLng[]): number {
  if (polygon.length < 3) return 0;
  const value = area(toPolygonFeature(polygon));
  return Number.isFinite(value) ? value : 0;
}

export function polygonCentroid(polygon: LatLng[]): { lat: number; lng: number } {
  if (polygon.length === 0) return { lat: 24.8138, lng: 67.0299 };
  if (polygon.length < 3) return { ...polygon[0] };
  try {
    const c = centroid(toPolygonFeature(polygon));
    const [lng, lat] = c.geometry.coordinates;
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  } catch {
    /* fall through to arithmetic mean */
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

/** Cell temperature and the resulting derating factor for a given monthly max air temperature. */
export function heatDerating(tMaxC: number): { cellTempC: number; factor: number } {
  const cellTempC = tMaxC + NOCT_OFFSET_C;
  const excess = Math.max(0, cellTempC - 25);
  return { cellTempC, factor: Math.max(HEAT_DERATING_FLOOR, 1 - HEAT_COEFF_PER_C * excess) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function seasonFor(monthIndex: number): SeasonBand {
  return SEASON_BY_MONTH[monthIndex] ?? 'winter';
}

function buildMonthly(
  months: ClimateDataset['months'],
  recommendedKw: number,
  performanceRatio: number,
  tariff: number,
): MonthlyGeneration[] {
  return months.map((m) => {
    const { cellTempC, factor } = heatDerating(m.tMaxC);
    const kwh =
      recommendedKw * m.peakSunHours * m.days * performanceRatio * factor * PLANE_OF_ARRAY_GAIN;
    return {
      monthIndex: m.monthIndex,
      label: m.label,
      days: m.days,
      irradiationKwhM2: m.irradiationKwhM2,
      peakSunHours: m.peakSunHours,
      tMaxC: m.tMaxC,
      tMinC: m.tMinC,
      cellTempC,
      heatDeratingFactor: factor,
      kwh: Math.max(0, kwh),
      savingsPkr: Math.max(0, kwh) * tariff,
      season: seasonFor(m.monthIndex),
    };
  });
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
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    best = Math.min(best, distancePointToSegmentM(p, a, b, mPerDeg));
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
  spanM: number;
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
    [0.29, 0.24],
    [-0.3, -0.26],
  ] as Array<[number, number]>) {
    const seed = { lat: c.lat + (oy * spanM) / mPerDeg.lat, lng: c.lng + (ox * spanM) / mPerDeg.lng };
    if (booleanPointInPolygon([seed.lng, seed.lat], feature)) seeds.push(seed);
  }

  return {
    polygon,
    feature,
    centroid: c,
    mPerDeg,
    spanM,
    obstacleSeeds: seeds,
    obstacleRadiusM: Math.max(2.4, spanM * 0.14),
  };
}

function classifyZone(point: LatLng, ctx: RoofContext, laneRow: boolean): ZoneKind {
  const nearEdge = distanceToBoundaryM(point, ctx.polygon, ctx.mPerDeg) < SETBACK_M;
  const nearObstacle = ctx.obstacleSeeds.some((s) => distanceM(point, s, ctx.mPerDeg) < ctx.obstacleRadiusM);
  if (nearEdge || nearObstacle || laneRow) return 'setback';
  return point.lat >= ctx.centroid.lat ? 'secondary' : 'primary';
}

/**
 * Deterministic roof zoning grid plus the plate layout clipped inside the roof polygon.
 * Zone C always wins over B and A so walkways, parapet clearance and service volumes stay clear.
 */
export function generateRoofLayout(
  polygon: LatLng[],
  plateCount: number,
  options: { targetCells?: number; maxCells?: number } = {},
): RoofLayout {
  const empty: RoofLayout = {
    cells: [],
    totals: { primary: 0, secondary: 0, setback: 0 },
    plates: [],
    plateTotals: { primary: 0, secondary: 0 },
  };
  if (polygon.length < 3) return empty;

  const grossArea = polygonAreaM2(polygon);
  if (grossArea <= 1) return empty;

  const ctx = roofContext(polygon, grossArea);
  const targetCells = options.targetCells ?? 170;
  const maxCells = options.maxCells ?? 700;
  const cellM = clamp(Math.sqrt(grossArea / targetCells), 1.1, 9);
  const [minLng, minLat, maxLng, maxLat] = polygonBbox(polygon);

  const cells: GridCell[] = [];
  const totals: Record<ZoneKind, number> = { primary: 0, secondary: 0, setback: 0 };
  const stepLat = cellM / ctx.mPerDeg.lat;
  const stepLng = cellM / ctx.mPerDeg.lng;

  let row = 0;
  for (let lat = minLat + stepLat / 2; lat <= maxLat; lat += stepLat) {
    let col = 0;
    const laneRow = row % 7 === 4;
    for (let lng = minLng + stepLng / 2; lng <= maxLng; lng += stepLng) {
      if (booleanPointInPolygon([lng, lat], ctx.feature) && cells.length < maxCells) {
        const point = { lat, lng };
        const kind = classifyZone(point, ctx, laneRow);
        const halfLat = stepLat / 2;
        const halfLng = stepLng / 2;
        cells.push({
          id: `cell-${row}-${col}`,
          kind,
          ring: [
            [lat - halfLat, lng - halfLng],
            [lat - halfLat, lng + halfLng],
            [lat + halfLat, lng + halfLng],
            [lat + halfLat, lng - halfLng],
          ],
          center: point,
        });
        totals[kind] += 1;
      }
      col += 1;
    }
    row += 1;
  }

  const plates = placePlates(ctx, grossArea, plateCount);
  const plateTotals = plates.reduce(
    (acc, plate) => {
      acc[plate.zone] += 1;
      return acc;
    },
    { primary: 0, secondary: 0 },
  );

  return { cells, totals, plates, plateTotals };
}

/** Row-major module sweep with cleaning lanes, giving a realistic (not over-packed) plate plan. */
function sweepPlates(
  ctx: RoofContext,
  slotW: number,
  slotH: number,
  target: number,
): SolarPlate[] {
  const [minLng, minLat, maxLng, maxLat] = polygonBbox(ctx.polygon);
  const stepLat = slotH / ctx.mPerDeg.lat;
  const stepLng = slotW / ctx.mPerDeg.lng;
  const halfW = PLATE_W_M / 2 / ctx.mPerDeg.lng;
  const halfH = PLATE_H_M / 2 / ctx.mPerDeg.lat;

  const plates: SolarPlate[] = [];
  let row = 0;
  for (let lat = minLat + stepLat / 2; lat <= maxLat && plates.length < target; lat += stepLat) {
    let col = 0;
    const laneRow = row % 8 === 7;
    for (let lng = minLng + stepLng / 2; lng <= maxLng && plates.length < target; lng += stepLng) {
      if (!laneRow && booleanPointInPolygon([lng, lat], ctx.feature)) {
        const kind = classifyZone({ lat, lng }, ctx, false);
        if (kind !== 'setback') {
          plates.push({
            id: `plate-${row}-${col}`,
            zone: kind,
            ring: [
              [lat - halfH, lng - halfW],
              [lat - halfH, lng + halfW],
              [lat + halfH, lng + halfW],
              [lat + halfH, lng - halfW],
            ],
            center: { lat, lng },
          });
        }
      }
      col += 1;
    }
    row += 1;
  }
  return plates;
}

/** Tightens the row/column pitch until the requested plate count fits inside the usable roof. */
function placePlates(ctx: RoofContext, grossArea: number, plateCount: number): SolarPlate[] {
  const target = Math.max(0, Math.round(plateCount));
  if (target === 0) return [];

  const slotArea = Math.max(PLATE_W_M * PLATE_H_M, grossArea / target);
  let slotW = Math.sqrt(slotArea * (PLATE_W_M / PLATE_H_M));
  let slotH = slotArea / slotW;
  const minW = PLATE_W_M * 1.06;
  const minH = PLATE_H_M * 1.12;

  let best: SolarPlate[] = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const plates = sweepPlates(ctx, slotW, slotH, target);
    if (plates.length >= target) return plates;
    if (plates.length > best.length) best = plates;
    const nextW = Math.max(minW, slotW * 0.9);
    const nextH = Math.max(minH, slotH * 0.9);
    if (nextW === slotW && nextH === slotH) break;
    slotW = nextW;
    slotH = nextH;
  }
  return best;
}

function zoneAllocation(totals: Record<ZoneKind, number>, grossArea: number): ZoneAllocation {
  const total = totals.primary + totals.secondary + totals.setback;
  if (total === 0) {
    return {
      primaryPct: 62,
      secondaryPct: 24,
      setbackPct: 14,
      primaryM2: grossArea * 0.62,
      secondaryM2: grossArea * 0.24,
      setbackM2: grossArea * 0.14,
    };
  }
  const primaryPct = (totals.primary / total) * 100;
  const secondaryPct = (totals.secondary / total) * 100;
  const setbackPct = (totals.setback / total) * 100;
  return {
    primaryPct,
    secondaryPct,
    setbackPct,
    primaryM2: (grossArea * primaryPct) / 100,
    secondaryM2: (grossArea * secondaryPct) / 100,
    setbackM2: (grossArea * setbackPct) / 100,
  };
}

/** Steepest shadow-casting sun of the year: winter-solstice solar noon. */
function winterNoonAltitudeDeg(lat: number): number {
  return clamp(90 - Math.abs(lat) - 23.45, 12, 85);
}

function buildArrayPlan(
  latitude: number,
  plateWatts: number,
  plateTotals: { primary: number; secondary: number },
  density: Site['settings']['solarDensity'],
  recommendedKw: number,
): ArrayPlan {
  const tiltDeg = clamp(Math.round(Math.abs(latitude)), 10, 30);
  const altitudeRad = (winterNoonAltitudeDeg(latitude) * Math.PI) / 180;
  const tiltRad = (tiltDeg * Math.PI) / 180;
  const rowPitchM = clamp(
    PLATE_H_M * Math.sin(tiltRad) + (PLATE_H_M * Math.cos(tiltRad)) / Math.tan(altitudeRad),
    1.2,
    4.5,
  );

  const inverterKw = Math.max(1, Math.round(recommendedKw * 0.85 * 10) / 10);
  const systemType =
    density === 'Low'
      ? 'Grid-tied with net metering'
      : density === 'Medium'
        ? 'Grid-tied inverter, battery-ready'
        : 'Hybrid inverter with battery bank';

  const systemNote =
    density === 'Low'
      ? `Low feeder saturation: a ${inverterKw} kW grid-tied inverter with net metering keeps the capex lowest.`
      : density === 'Medium'
        ? `Moderate feeder saturation: use a ${inverterKw} kW hybrid-ready inverter so storage can be added without rewiring.`
        : `Dense solar neighbourhood: plan a ${inverterKw} kW hybrid inverter with a small battery bank to ride out evening peaks and load-shedding.`;

  const clearanceNote =
    'Keep 1 m clear along parapets, tanks and stair cores, and keep a 0.8 m cleaning walkway every six plate rows.';

  return {
    tiltDeg,
    azimuthDeg: 180,
    rowPitchM: Math.round(rowPitchM * 100) / 100,
    plateWatts,
    plateW: PLATE_W_M,
    plateH: PLATE_H_M,
    primaryPlates: plateTotals.primary,
    secondaryPlates: plateTotals.secondary,
    systemType,
    systemNote,
    clearanceNote,
  };
}

export function computeAnalysis(site: Site, climate: ClimateDataset, layout?: RoofLayout): SolarAnalysis {
  const grossArea = polygonAreaM2(site.polygon);
  const usableFactor = clamp(site.settings.usableRoofFactor, 0.4, 0.85);
  const usableAreaM2 = grossArea * usableFactor;
  const recommendedKw = usableAreaM2 * PANEL_DENSITY_KW_PER_M2;
  const panelWatts = clamp(site.settings.panelWatts || 585, 250, 800);
  const plateCount = Math.round((recommendedKw * 1000) / panelWatts);

  const monthly = buildMonthly(climate.months, recommendedKw, PERFORMANCE_RATIO, site.settings.electricityTariffPkr);
  const annualKwh = monthly.reduce((sum, m) => sum + m.kwh, 0);
  const annualSavingsPkr = monthly.reduce((sum, m) => sum + m.savingsPkr, 0);

  const annualAvgMax =
    climate.months.length > 0 ? climate.months.reduce((s, m) => s + m.tMaxC, 0) / climate.months.length : 32;
  const annualHeat = heatDerating(annualAvgMax);
  const avgHeatFactor =
    monthly.length > 0 ? monthly.reduce((s, m) => s + m.heatDeratingFactor, 0) / monthly.length : annualHeat.factor;

  const derivedLayout = layout ?? generateRoofLayout(site.polygon, plateCount);
  const placedPlates = derivedLayout.plateTotals.primary + derivedLayout.plateTotals.secondary;

  return {
    polygonAreaM2: grossArea,
    usableAreaM2,
    recommendedKw,
    plateCount: placedPlates > 0 ? placedPlates : plateCount,
    performanceRatio: PERFORMANCE_RATIO,
    avgCellTempC: annualHeat.cellTempC,
    heatDeratingFactor: avgHeatFactor,
    heatDeratingPct: (1 - avgHeatFactor) * 100,
    annualKwh,
    annualSavingsPkr,
    avgMonthlyKwh: monthly.length > 0 ? annualKwh / monthly.length : 0,
    avgMonthlySavingsPkr: monthly.length > 0 ? annualSavingsPkr / monthly.length : 0,
    monthly,
    allocation: zoneAllocation(derivedLayout.totals, grossArea),
    arrayPlan: buildArrayPlan(
      polygonCentroid(site.polygon).lat,
      panelWatts,
      derivedLayout.plateTotals,
      site.settings.solarDensity,
      recommendedKw,
    ),
    centroid: polygonCentroid(site.polygon),
    bbox: polygonBbox(site.polygon),
  };
}
