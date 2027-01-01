# SolarSense — Satellite Solar Planning for Rooftops

A calm, dark-mode geospatial workspace for planning solar plates on a roof. Draw a roof polygon on satellite
imagery and SolarSense turns it into a plate plan: how much capacity fits, how many plates, where they go
(Zone A primary, Zone B secondary, Zone C setback), what the roof will generate each month, and what that saves.

> Satellites measure roof geometry, irradiance and air quality — nothing else. They cannot see wiring, meters,
> transformer ratings or structural condition. Every figure here is a screening estimate and needs a certified
> on-site inspection before installation.

There is no vendor-quote checking and no red/amber/green scoring anywhere in the app or the PDF.

## Quick start

```bash
npm install
cp .env.example .env        # optional: add VITE_GROQ_API_KEY for model-written planning notes
npm run dev                 # http://localhost:5173
```

Production build:

```bash
npm run build               # tsc --noEmit && vite build
npm run preview
```

`npm run typecheck` runs the TypeScript compiler only.

## Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_GROQ_API_KEY` | No | Groq chat completions key for the AI solar plan. Without it the card shows a deterministic plan. |

`VITE_*` values are compiled into the client bundle, so this key is visible to anyone who loads the app. Use a
server-side proxy before publishing a public deployment.

Models are tried in order and the first usable reply wins: `llama-3.3-70b-versatile`, `openai/gpt-oss-120b`,
`openai/gpt-oss-20b`. Groq retires models per account, and reasoning models are called with
`reasoning_effort: "low"` so the completion budget is not spent on hidden reasoning tokens.

Everything else is keyless: ESRI World Imagery tiles, OpenStreetMap tiles, OSM Nominatim geocoding, the
Open-Meteo forecast/air-quality/archive APIs and the NASA POWER fallback.

## The workspace

**Top bar.** Brand, active roof breadcrumb (`name · kW · m²`), the `Map` / `Analytics` pill switcher, start/end
date inputs and `Export PDF`.

**Site list.** Always visible on the right: search (`Search roofs...`), a neutral filter (all / large / small
roofs), a sort selector (name / area / kW) and one clean card per roof with a gold polygon thumbnail. Click a
card to select the roof and fly the map to it; hover it for edit and delete.

**Map.** ESRI satellite imagery with optional street and place-label layers, Nominatim search plus Karachi /
Lahore / Islamabad jumps, and a vertical toolbar: layers, zoom in, zoom out, draw roof polygon, toggle roof
zones & plates, delete roof, reset view.

When a roof is selected the map draws its **solar plate layout** inside the polygon:

- **Zone A — Primary Plates** (gold): the unshaded core, main south-facing array.
- **Zone B — Secondary Plates** (teal): the northern band, angled and row-spaced plates.
- **Zone C — Setback & Service** (slate): parapet clearance, tanks, stair cores and cleaning lanes — no plates.

Plates are real module footprints (2.28 m × 1.13 m) laid out on a deterministic row/column sweep with cleaning
lanes, clipped to the roof by `@turf/boolean-point-in-polygon` and the setback ring.

**Roof & Solar Settings** (pencil on a site card) sets roof name, city, usable roof % (40–85, default 65), panel
wattage (550 / 575 / 585 / 620 W) and electricity tariff, plus the neighborhood solar density proxy.

## Analytics view — Solar Planning

1. Environment strip: temperature, sky, humidity, wind and a neutral dust band (`Low` / `Moderate` / `High`) with
   PM2.5 and EAQI, plus "Satellite estimates; verify on-site."
2. Four KPI cards: recommended solar (kW), estimated solar plates, annual generation (kWh), estimated annual
   savings (PKR).
3. Two charts: monthly generation with irradiance overlay, and the daily temperature range that drives heat
   derating.
4. Solar planning: zone allocation donut (Zone A / B / C with percentages and m²) and the plate & array plan —
   tilt, azimuth, row pitch, cleaning lanes and the inverter/battery recommendation, with the satellite boundary
   note.
5. 12-month solar calendar (cool / peak sun / monsoon bands) with planning tips and the climate window.
6. Groq AI solar plan card with a clean deterministic fallback.

## Deterministic engine (no AI)

`src/engine/solarPhysics.ts` is pure TypeScript:

- polygon area (`@turf/area`), centroid (`@turf/centroid`), bbox (`@turf/bbox`)
- `usableAreaM2 = areaM2 * usableFactor`
- `recommendedKw = usableAreaM2 * 0.19` (190 W/m² modern mono-PERC density)
- `plateCount = recommendedKw * 1000 / panelWatts`, capped by what physically fits the roof
- `heatDeratingFactor = max(0.75, 1 - 0.0035 * max(0, cellTempC - 25))`, `cellTempC = monthlyMaxC + 18`
- `monthlyKwh = kW * peakSunHours * days * 0.78 * heatDerating`
- row pitch from winter-solstice solar noon altitude, tilt from latitude (clamped 10–30°), azimuth 180°
- zone classification and the plate sweep that feed both the map overlay and the donut

## AI guardrails

`src/services/groqService.ts` posts only the computed figures. The system prompt forbids inventing, extrapolating
or recalculating any kW, kWh, plate count, m², PKR or degree, and forbids fraud/verdict language. A missing key,
network error or malformed reply falls back to a deterministic plan written from the same numbers, so the card
never breaks.

## PDF export

`src/utils/pdfExport.ts` produces a plain monochrome report: white paper, black text, thin grey rules, no colour
anywhere. It contains the roof summary, the 12-month generation table, the solar plate zone plan, the array plan
text, optional planning notes and the on-site inspection disclaimer.

## Project layout

```
src/types/solar.ts            shared interfaces
src/engine/solarPhysics.ts    physics, zone + plate layout, array plan
src/services/climateApi.ts    Open-Meteo + NASA POWER + geocoding, in-memory cache
src/services/groqService.ts   guarded Groq client + deterministic fallback plan
src/utils/pdfExport.ts        monochrome jsPDF report
src/utils/seed.ts             Karachi demo roof, presets, defaults
src/components/*              TopBar, SiteSidebar, MapWorkspace, QuoteModal, AnalyticsView
src/App.tsx                   state orchestration and localStorage persistence
```

Roofs, date range and active view persist in `localStorage` (`solarsense.sites.v3`, `solarsense.range.v3`,
`solarsense.view.v3`). Deleting the demo roof leaves the workspace empty for that browser.
