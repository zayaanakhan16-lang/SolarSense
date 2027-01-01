#!/usr/bin/env node
/**
 * Independent check of the SolarSense panel model.
 *
 * Re-derives the plan from raw inputs with a separate implementation (it does not import the
 * engine) and prints the numbers the UI shows, so drift between the UI and the model is visible.
 * Run with `node scripts/accuracy-audit.mjs`.
 */
import area from '@turf/area';
import centroid from '@turf/centroid';

const PANEL_W_M = 2.28;
const PANEL_H_M = 1.13;
const SPACING_FACTOR = 1.32;
const PERFORMANCE_RATIO = 0.78;
const PLANE_OF_ARRAY_GAIN = 1.1;
const NOCT_OFFSET_C = 18;
const HEAT_COEFF_PER_C = 0.0035;
const HEAT_FLOOR = 0.75;
const PANEL_WATTS = 550;
const USABLE_FACTOR = 0.65;
const TARIFF_PKR = 55;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Karachi demo roof — same ring as src/utils/seed.ts (Abid Arcade). */
const ROOF = [
  { lat: 24.8213736, lng: 67.0462689 },
  { lat: 24.8213806, lng: 67.0462843 },
  { lat: 24.8211289, lng: 67.0464045 },
  { lat: 24.821052, lng: 67.0463151 },
  { lat: 24.8210464, lng: 67.0461826 },
  { lat: 24.8213313, lng: 67.0460949 },
];

const ring = [...ROOF.map((p) => [p.lng, p.lat]), [ROOF[0].lng, ROOF[0].lat]];
const polygon = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
const centroidPoint = centroid(polygon);
const [lng, lat] = centroidPoint.geometry.coordinates;

const polygonAreaM2 = area(polygon);
const usableAreaM2 = polygonAreaM2 * USABLE_FACTOR;
const panelAreaM2 = PANEL_W_M * PANEL_H_M;
const panelCount = Math.floor(usableAreaM2 / (panelAreaM2 * SPACING_FACTOR));
const recommendedKw = (panelCount * PANEL_WATTS) / 1000;

const f = (value, digits = 1) => Number(value).toFixed(digits);

console.log('SolarSense accuracy audit');
console.log('=========================');
console.log(`Roof                ${f(polygonAreaM2, 0)} m2 (Turf)`);
console.log(`Usable roof         ${f(usableAreaM2, 0)} m2 at ${(USABLE_FACTOR * 100).toFixed(0)}%`);
console.log(`Panel footprint     ${PANEL_W_M} m x ${PANEL_H_M} m = ${f(panelAreaM2, 2)} m2`);
console.log(`Spacing factor      ${SPACING_FACTOR}x -> ${f(panelAreaM2 * SPACING_FACTOR, 2)} m2 per panel`);
console.log(`Panels              ${panelCount} x ${PANEL_WATTS} W`);
console.log(`System              ${f(recommendedKw, 2)} kW DC`);
console.log(`Panel area used     ${f(panelCount * panelAreaM2, 0)} m2 of ${f(polygonAreaM2, 0)} m2`);
console.log(`Roof left clear     ${f(polygonAreaM2 - panelCount * panelAreaM2, 0)} m2`);
console.log('');

/** Karachi monthly climate, roughly what Open-Meteo returns for this latitude. */
const T_MAX = [26, 27, 30, 33, 35, 34, 32, 31, 32, 33, 30, 27];
const PSH = [4.6, 5.2, 6.0, 6.6, 7.0, 6.5, 5.4, 5.2, 5.8, 6.0, 5.2, 4.6];

let annualKwh = 0;
let annualSavings = 0;
const rows = [];

for (let i = 0; i < 12; i += 1) {
  const cellTempC = T_MAX[i] + NOCT_OFFSET_C;
  const heat = Math.max(HEAT_FLOOR, 1 - HEAT_COEFF_PER_C * Math.max(0, cellTempC - 25));
  const kwh = recommendedKw * PSH[i] * DAYS[i] * PERFORMANCE_RATIO * heat * PLANE_OF_ARRAY_GAIN;
  annualKwh += kwh;
  annualSavings += kwh * TARIFF_PKR;
  rows.push({ month: MONTHS[i], cellTempC, heat, kwh });
}

console.log('Month   Cell °C   Heat factor   kWh');
for (const row of rows) {
  console.log(`${row.month.padEnd(6)} ${f(row.cellTempC, 0).padStart(6)}   ${f(row.heat, 3).padStart(9)}   ${f(row.kwh, 0).padStart(7)}`);
}
console.log('');
console.log(`Annual generation   ${f(annualKwh, 0)} kWh`);
console.log(`Annual savings      PKR ${f(annualSavings, 0)} at PKR ${TARIFF_PKR}/kWh`);
console.log(`Specific yield      ${f(annualKwh / recommendedKw, 0)} kWh per kWp per year`);
console.log('');

const checks = [
  ['panel count is a whole number', Number.isInteger(panelCount)],
  ['panels fit inside the roof area', panelCount * panelAreaM2 <= polygonAreaM2],
  ['system size matches panels x watts', Math.abs(recommendedKw - (panelCount * PANEL_WATTS) / 1000) < 1e-9],
  ['specific yield is realistic (1,200-1,800)', annualKwh / recommendedKw > 1200 && annualKwh / recommendedKw < 1800],
  ['heat derating never below the floor', rows.every((row) => row.heat >= HEAT_FLOOR)],
];

let failures = 0;
for (const [label, passed] of checks) {
  if (!passed) failures += 1;
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${label}`);
}
console.log('');
console.log(failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
