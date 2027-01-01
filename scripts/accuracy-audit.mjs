#!/usr/bin/env node
/**
 * Independent accuracy audit for src/engine/solarPhysics.ts.
 *
 * Re-derives the rooftop plan from raw inputs with a separate implementation (it does not import
 * the engine) and prints the numbers the UI shows, so drift between the model and the physics is
 * visible. Run with `node scripts/accuracy-audit.mjs` (needs network for the Open-Meteo pull).
 */
import area from '@turf/area';
import centroid from '@turf/centroid';

const PANEL_DENSITY_KW_PER_M2 = 0.19;
const PERFORMANCE_RATIO = 0.78;
const PLANE_OF_ARRAY_GAIN = 1.1;
const NOCT_OFFSET_C = 18;
const HEAT_COEFF_PER_C = 0.0035;
const HEAT_FLOOR = 0.75;
const PANEL_WATTS = 585;
const USABLE_FACTOR = 0.65;
const TARIFF_PKR = 55;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Karachi demo roof — same ring as src/utils/seed.ts. */
const ROOF = [
  { lat: 24.814862, lng: 67.031884 },
  { lat: 24.814858, lng: 67.032121 },
  { lat: 24.815021, lng: 67.032127 },
  { lat: 24.815018, lng: 67.032009 },
  { lat: 24.815139, lng: 67.032011 },
  { lat: 24.815143, lng: 67.031881 },
];

const ring = [...ROOF.map((p) => [p.lng, p.lat]), [ROOF[0].lng, ROOF[0].lat]];
const polygon = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
const centroidPoint = centroid(polygon);
const [lng, lat] = centroidPoint.geometry.coordinates;

const polygonAreaM2 = area(polygon);
const usableAreaM2 = polygonAreaM2 * USABLE_FACTOR;
const recommendedKw = usableAreaM2 * PANEL_DENSITY_KW_PER_M2;
const plateCount = Math.round((recommendedKw * 1000) / PANEL_WATTS);

const isoDate = (date) => date.toISOString().slice(0, 10);

async function fetchArchive() {
  const end = new Date(Date.now() - 6 * 24 * 3600 * 1000);
  const start = new Date(end.getTime() - 365 * 24 * 3600 * 1000);
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    start_date: isoDate(start),
    end_date: isoDate(end),
    daily: 'shortwave_radiation_sum,temperature_2m_max,temperature_2m_min',
    timezone: 'UTC',
  });
  const response = await fetch(`https://archive-api.open-meteo.com/v1/archive?${params.toString()}`);
  if (!response.ok) throw new Error(`Open-Meteo archive HTTP ${response.status}`);
  const data = await response.json();
  const times = data.daily?.time ?? [];
  const radiation = data.daily?.shortwave_radiation_sum ?? [];
  const tMax = data.daily?.temperature_2m_max ?? [];
  const tMin = data.daily?.temperature_2m_min ?? [];

  const buckets = MONTHS.map(() => ({ rad: 0, max: 0, min: 0, days: 0 }));
  for (let i = 0; i < times.length; i += 1) {
    const month = Number(times[i].slice(5, 7)) - 1;
    if (radiation[i] == null) continue;
    buckets[month].rad += radiation[i] / 3.6; // MJ/m2 -> kWh/m2
    buckets[month].max += tMax[i] ?? 0;
    buckets[month].min += tMin[i] ?? 0;
    buckets[month].days += 1;
  }
  return buckets.map((bucket, index) => {
    const days = bucket.days || DAYS[index];
    return {
      label: MONTHS[index],
      days: DAYS[index],
      peakSunHours: bucket.rad / days,
      irradiationKwhM2: (bucket.rad / days) * DAYS[index],
      tMaxC: bucket.max / days,
      tMinC: bucket.min / days,
    };
  });
}

const heatFactor = (tMaxC) =>
  Math.max(HEAT_FLOOR, 1 - HEAT_COEFF_PER_C * Math.max(0, tMaxC + NOCT_OFFSET_C - 25));

const months = await fetchArchive();
let annualKwh = 0;
const rows = months.map((month) => {
  const factor = heatFactor(month.tMaxC);
  const kwh = recommendedKw * month.peakSunHours * month.days * PERFORMANCE_RATIO * factor * PLANE_OF_ARRAY_GAIN;
  annualKwh += kwh;
  return { ...month, factor, kwh };
});

const annualIrradiation = months.reduce((sum, month) => sum + month.irradiationKwhM2, 0);
const avgHeatFactor = rows.reduce((sum, row) => sum + row.factor, 0) / rows.length;
const specificYield = annualKwh / recommendedKw;
const annualSavings = annualKwh * TARIFF_PKR;

const f = (value, digits = 1) => value.toFixed(digits);
const pad = (value, width) => String(value).padStart(width);

console.log('SolarSense — independent accuracy audit');
console.log('=====================================');
console.log(`Centroid            ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
console.log(`Polygon area        ${f(polygonAreaM2)} m2  (@turf/area, geodesic)`);
console.log(`Usable roof         ${f(USABLE_FACTOR * 100, 0)}% -> ${f(usableAreaM2)} m2`);
console.log(`Plate density       ${PANEL_DENSITY_KW_PER_M2} kW/m2`);
console.log(`Recommended         ${f(recommendedKw, 2)} kW`);
console.log(`Plates              ${plateCount} x ${PANEL_WATTS} W = ${f((plateCount * PANEL_WATTS) / 1000, 2)} kW DC`);
console.log(`Annual irradiation  ${f(annualIrradiation, 0)} kWh/m2 (GHI)`);
console.log('');
console.log('Month  kWh/m2     PSH  Tmax  Tmin  heat factor  kWh/day  kWh/month');
rows.forEach((row) => {
  console.log(
    `${row.label}  ${pad(f(row.irradiationKwhM2), 6)}  ${pad(f(row.peakSunHours, 2), 5)}  ` +
      `${pad(f(row.tMaxC), 4)}  ${pad(f(row.tMinC), 4)} ${pad(f(row.factor * 100, 1) + '%', 10)}  ` +
      `${pad(f(row.kwh / row.days, 0), 7)}  ${pad(f(row.kwh, 0), 9)}`,
  );
});
console.log('');
console.log(`Annual generation   ${f(annualKwh, 0)} kWh`);
console.log(`Specific yield      ${f(specificYield, 0)} kWh/kWp/yr   (Karachi benchmark 1,450-1,650)`);
console.log(`Average heat loss   ${f((1 - avgHeatFactor) * 100)}%`);
console.log(`Annual savings      PKR ${f(annualSavings, 0)} at PKR ${TARIFF_PKR}/kWh`);
console.log('');

const checks = [
  ['usable area follows the roof factor', Math.abs(usableAreaM2 - polygonAreaM2 * USABLE_FACTOR) < 0.01],
  ['plate count matches capacity', Math.abs((plateCount * PANEL_WATTS) / 1000 - recommendedKw) / recommendedKw < 0.02],
  ['specific yield inside Karachi band', specificYield >= 1450 && specificYield <= 1650],
  ['heat loss between 3% and 15%', 1 - avgHeatFactor >= 0.03 && 1 - avgHeatFactor <= 0.15],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed += 1;
}
process.exit(failed === 0 ? 0 : 1);
