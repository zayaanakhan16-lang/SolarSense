import area from '@turf/area';
import bbox from '@turf/bbox';
import centroid from '@turf/centroid';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import type { Feature, Polygon } from 'geojson';
import type {
  ClimateDataset,
  GridCell,
  LatLng,
  MonthlyGeneration,
  QuoteRisk,
  QuoteVerification,
  RadarScore,
  SeasonBand,
  Site,
  SolarAnalysis,
  SpatialGrid,
  ZoneAllocation,
  ZoneKind,
} from '../types/solar';

/** Approximate peak panel density of modern mono-PERC modules, kW per m² of usable roof. */
export const PANEL_DENSITY_KW_PER_M2 = 0.19;
/** DC-to-AC plus wiring/soiling/temperature losses baked into a single system ratio. */
export const PERFORMANCE_RATIO = 0.78;
/** NOCT-style heating offset: cell temperature sits this far above ambient air under load. */
export const NOCT_OFFSET_C = 18;
/** Power temperature coefficient of silicon modules, per °C above 25 °C. */
export const HEAT_COEFF_PER_C = 0.0035;
/** Hard floor for heat derating, mirrors realistic ventilated-mount behaviour. */
export const HEAT_DERATING_FLOOR = 0.75;
/** Assumed annual load intensity of the building served, kWh per m² of gross roof area. */
export const ASSUMED_LOAD_KWH_PER_M2 = 240;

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

export const QUOTE_STATUS_META: Record<
  QuoteRisk,
  { label: string; hex: string; text: string; border: string; bg: string; blurb: string }
> = {
  GREEN: {
    label: 'GREEN',
    hex: '#34D399',
    text: 'text-status-green',
    border: 'border-status-green/40',
    bg: 'bg-status-green/10',
    blurb: 'Quote matches physics',
  },
  AMBER: {
    label: 'AMBER',
    hex: '#FBBF24',
    text: 'text-status-amber',
    border: 'border-status-amber/40',
    bg: 'bg-status-amber/10',
    blurb: 'Optimistic claim',
  },
  RED: {
    label: 'RED',
    hex: '#F87171',
    text: 'text-status-red',
    border: 'border-status-red/40',
    bg: 'bg-status-red/10',
    blurb: 'Inflated quote',
  },
};

export const ZONE_META: Record<ZoneKind, { label: string; hex: string; description: string }> = {
  optimal: {
    label: 'Optimal PV Zone',
    hex: '#D4B46A',
    description: 'Unshaded, structurally sound array field',
  },
  setback: {
    label: 'Obstacle / Water Tank Setback',
    hex: '#60A5FA',
    description: 'Tanks, AC plant, stair wells, maintenance access',
  },
  buffer: {
    label: 'Edge / High-Heat Buffer',
    hex: '#F87171',
    description: 'Parapet shadow band and hot-edge ventilation strip',
  },
};

function toPolygonFeature(polygon: LatLng[]): Feature<Polygon> {
  const ring: number[][] = polygon.map((p) => [p.lng, p.lat]);
  if (ring.length > 0) {
    ring.push([ring[0][0], ring[0][1]]);
  }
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
  const latM = 111132.92 - 559.82 * Math.cos(2 * (lat * Math.PI) / 180);
  const lngM = 111412.84 * Math.cos((lat * Math.PI) / 180) - 93.5 * Math.cos((3 * lat * Math.PI) / 180);
  return { lat: latM, lng: Math.max(1, Math.abs(lngM)) };
}

/** Cell temperature and the resulting derating factor for a given monthly max air temperature. */
export function heatDerating(tMaxC: number): { cellTempC: number; factor: number } {
  const cellTempC = tMaxC + NOCT_OFFSET_C;
  const excess = Math.max(0, cellTempC - 25);
  return {
    cellTempC,
    factor: Math.max(HEAT_DERATING_FLOOR, 1 - HEAT_COEFF_PER_C * excess),
  };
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
    const kwh = recommendedKw * m.peakSunHours * m.days * performanceRatio * factor;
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

export function verifyQuote(
  vendorPromisedMonthlyKwh: number,
  vendorQuotedKw: number,
  physicsAvgMonthlyKwh: number,
  recommendedKw: number,
): QuoteVerification {
  const safePhysics = Math.max(1, physicsAvgMonthlyKwh);
  const safeRecommended = Math.max(0.5, recommendedKw);
  const overstatementPct = ((vendorPromisedMonthlyKwh - safePhysics) / safePhysics) * 100;
  const capacityRatio = vendorQuotedKw / safeRecommended;

  const reasons: string[] = [];
  let status: QuoteRisk = 'GREEN';

  if (overstatementPct > 25) {
    status = 'RED';
    reasons.push(
      `Promised output is ${overstatementPct.toFixed(1)}% above the physics baseline — beyond the 25% credibility ceiling.`,
    );
  }
  if (vendorQuotedKw > safeRecommended * 1.1) {
    status = 'RED';
    reasons.push(
      `Quoted ${vendorQuotedKw.toFixed(1)} kW exceeds the roof's ${safeRecommended.toFixed(1)} kW usable capacity by ${((capacityRatio - 1) * 100).toFixed(0)}%.`,
    );
  }
  if (status !== 'RED' && overstatementPct > 10) {
    status = 'AMBER';
    reasons.push(
      `Promised output is ${overstatementPct.toFixed(1)}% above the physics baseline — optimistic but within the 25% band.`,
    );
  }
  if (status === 'GREEN') {
    if (overstatementPct < -10) {
      reasons.push(
        `Promised output is ${Math.abs(overstatementPct).toFixed(1)}% below the physics baseline — the vendor is under-selling the array.`,
      );
    } else {
      reasons.push(
        `Promised output sits within ±10% of the physics baseline (${overstatementPct >= 0 ? '+' : ''}${overstatementPct.toFixed(1)}%).`,
      );
    }
    reasons.push(
      `Quoted ${vendorQuotedKw.toFixed(1)} kW fits inside the ${safeRecommended.toFixed(1)} kW roof capacity envelope.`,
    );
  }

  const headline =
    status === 'GREEN'
      ? 'Quote is physically realistic'
      : status === 'AMBER'
        ? 'Quote is optimistic — verify the assumptions'
        : 'Quote is inflated — escalate to engineering review';

  return {
    status,
    physicsAvgMonthlyKwh,
    vendorPromisedMonthlyKwh,
    overstatementPct,
    capacityRatio,
    vendorQuotedKw,
    recommendedKw,
    headline,
    reasons,
  };
}

function computeRadar(
  climate: ClimateDataset,
  heatFactor: number,
  usableFactor: number,
  density: Site['settings']['solarDensity'],
  current: ClimateDataset['current'],
): RadarScore[] {
  const irradianceScore = clamp(((climate.annualIrradiationKwhM2 - 1200) / 900) * 100, 4, 100);
  const heatScore = clamp(((heatFactor - HEAT_DERATING_FLOOR) / (1 - HEAT_DERATING_FLOOR)) * 100, 4, 100);
  const geometryScore = clamp(
    (usableFactor - 0.35) / 0.5 * 70 + clamp((usableFactor - 0.4) * 60, 0, 30),
    4,
    100,
  );
  const dustScore = clamp(100 - (current.pm25 ?? 25) * 1.7, 4, 100);
  const feederScore = density === 'Low' ? 88 : density === 'Medium' ? 60 : 30;

  return [
    { metric: 'Irradiance', score: Math.round(irradianceScore) },
    { metric: 'Heat Resilience', score: Math.round(heatScore) },
    { metric: 'Roof Geometry', score: Math.round(geometryScore) },
    { metric: 'Dust / AQI', score: Math.round(dustScore) },
    { metric: 'Feeder Headroom', score: Math.round(feederScore) },
  ];
}

function distancePointToSegmentM(p: LatLng, a: LatLng, b: LatLng, mPerDeg: { lat: number; lng: number }): number {
  const px = (p.lng - a.lng) * mPerDeg.lng;
  const py = (p.lat - a.lat) * mPerDeg.lat;
  const bx = (b.lng - a.lng) * mPerDeg.lng;
  const by = (b.lat - a.lat) * mPerDeg.lat;
  const lenSq = bx * bx + by * by;
  const t = lenSq === 0 ? 0 : clamp((px * bx + py * by) / lenSq, 0, 1);
  const dx = px - bx * t;
  const dy = py - by * t;
  return Math.hypot(dx, dy);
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

/**
 * Deterministic colour-coded zoning grid clipped to the roof polygon.
 * Classification order: obstacle seed proximity → boundary buffer → optimal array field.
 */
export function generateSpatialGrid(
  polygon: LatLng[],
  options: { targetCells?: number; maxCells?: number } = {},
): SpatialGrid {
  const empty: SpatialGrid = { cells: [], totals: { optimal: 0, setback: 0, buffer: 0 } };
  if (polygon.length < 3) return empty;

  const grossArea = polygonAreaM2(polygon);
  if (grossArea <= 1) return empty;

  const c = polygonCentroid(polygon);
  const mPerDeg = metersPerDegree(c.lat);
  const targetCells = options.targetCells ?? 170;
  const maxCells = options.maxCells ?? 700;
  const cellM = clamp(Math.sqrt(grossArea / targetCells), 1.1, 9);

  const feature = toPolygonFeature(polygon);
  const [minLng, minLat, maxLng, maxLat] = polygonBbox(polygon);
  const stepLat = cellM / mPerDeg.lat;
  const stepLng = cellM / mPerDeg.lng;

  const seeds: LatLng[] = [];
  const spanM = Math.sqrt(grossArea);
  const obstacleOffsets: Array<[number, number]> = [
    [0.29, 0.24],
    [-0.3, -0.26],
  ];
  for (const [ox, oy] of obstacleOffsets) {
    const seed: LatLng = {
      lat: c.lat + (oy * spanM) / mPerDeg.lat,
      lng: c.lng + (ox * spanM) / mPerDeg.lng,
    };
    if (booleanPointInPolygon([seed.lng, seed.lat], feature)) seeds.push(seed);
  }
  const obstacleRadiusM = Math.max(cellM * 2.2, spanM * 0.14);

  const cells: GridCell[] = [];
  const totals: Record<ZoneKind, number> = { optimal: 0, setback: 0, buffer: 0 };
  const edgeThreshold = cellM * 1.25;

  let row = 0;
  for (let lat = minLat + stepLat / 2; lat <= maxLat; lat += stepLat) {
    let col = 0;
    for (let lng = minLng + stepLng / 2; lng <= maxLng; lng += stepLng) {
      const point: LatLng = { lat, lng };
      if (booleanPointInPolygon([lng, lat], feature)) {
        if (cells.length >= maxCells) break;

        const nearSeed = seeds.some((s) => distanceM(point, s, mPerDeg) < obstacleRadiusM);
        const nearEdge = distanceToBoundaryM(point, polygon, mPerDeg) < edgeThreshold;

        let kind: ZoneKind = 'optimal';
        if (nearSeed) kind = 'setback';
        else if (nearEdge) kind = 'buffer';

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

  return { cells, totals };
}

function zoneAllocation(totals: Record<ZoneKind, number>, grossArea: number): ZoneAllocation {
  const total = totals.optimal + totals.setback + totals.buffer;
  if (total === 0) {
    return {
      optimalPct: 68,
      setbackPct: 14,
      bufferPct: 18,
      optimalM2: grossArea * 0.68,
      setbackM2: grossArea * 0.14,
      bufferM2: grossArea * 0.18,
    };
  }
  const optimalPct = (totals.optimal / total) * 100;
  const setbackPct = (totals.setback / total) * 100;
  const bufferPct = (totals.buffer / total) * 100;
  return {
    optimalPct,
    setbackPct,
    bufferPct,
    optimalM2: (grossArea * optimalPct) / 100,
    setbackM2: (grossArea * setbackPct) / 100,
    bufferM2: (grossArea * bufferPct) / 100,
  };
}

export function computeAnalysis(site: Site, climate: ClimateDataset, grid?: SpatialGrid): SolarAnalysis {
  const grossArea = polygonAreaM2(site.polygon);
  const usableFactor = clamp(site.settings.usableRoofFactor, 0.4, 0.85);
  const usableAreaM2 = grossArea * usableFactor;
  const recommendedKw = usableAreaM2 * PANEL_DENSITY_KW_PER_M2;

  const monthly = buildMonthly(climate.months, recommendedKw, PERFORMANCE_RATIO, site.settings.electricityTariffPkr);
  const annualKwh = monthly.reduce((sum, m) => sum + m.kwh, 0);
  const annualSavingsPkr = monthly.reduce((sum, m) => sum + m.savingsPkr, 0);
  const avgMonthlyKwh = monthly.length > 0 ? annualKwh / monthly.length : 0;
  const avgMonthlySavingsPkr = monthly.length > 0 ? annualSavingsPkr / monthly.length : 0;

  const annualMaxAvg =
    climate.months.length > 0 ? climate.months.reduce((s, m) => s + m.tMaxC, 0) / climate.months.length : 32;
  const annualHeat = heatDerating(annualMaxAvg);
  const avgHeatFactor =
    monthly.length > 0 ? monthly.reduce((s, m) => s + m.heatDeratingFactor, 0) / monthly.length : annualHeat.factor;

  const estPaybackYears =
    (recommendedKw * 1000 * site.settings.systemCostPerWattPkr) / Math.max(1, annualSavingsPkr);

  const assumedLoadKwh = Math.max(1, grossArea * ASSUMED_LOAD_KWH_PER_M2);
  const billOffsetPct = clamp((annualKwh / assumedLoadKwh) * 100, 0, 100);

  const quote = verifyQuote(
    site.settings.vendorPromisedMonthlyKwh,
    site.settings.vendorQuotedKw,
    avgMonthlyKwh,
    recommendedKw,
  );

  const derivedGrid = grid ?? generateSpatialGrid(site.polygon);
  const allocation = zoneAllocation(derivedGrid.totals, grossArea);

  return {
    polygonAreaM2: grossArea,
    usableAreaM2,
    recommendedKw,
    performanceRatio: PERFORMANCE_RATIO,
    avgCellTempC: annualHeat.cellTempC,
    heatDeratingFactor: avgHeatFactor,
    heatDeratingPct: (1 - avgHeatFactor) * 100,
    annualKwh,
    annualSavingsPkr,
    avgMonthlyKwh,
    avgMonthlySavingsPkr,
    estPaybackYears,
    billOffsetPct,
    monthly,
    allocation,
    quote,
    radar: computeRadar(climate, avgHeatFactor, usableFactor, site.settings.solarDensity, climate.current),
    centroid: polygonCentroid(site.polygon),
    bbox: polygonBbox(site.polygon),
  };
}
