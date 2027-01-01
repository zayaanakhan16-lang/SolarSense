# SolarSense — Satellite Solar Audit & Anti-Fraud Quote Verification

Dark-mode geospatial workspace for rooftop solar screening in Pakistan. Digitise a roof polygon on satellite
imagery, get deterministic Tier 1 physics (capacity, yield, savings, payback), a live climate/soiling strip, a
spatial PV zoning overlay, an anti-fraud verdict on the vendor quote, an optional Groq AI audit memo and a
printable PDF audit report.

> Satellites do not inspect underground cables, meters or internal transformer ratings. Every number here is a
> screening estimate and must be confirmed by a certified on-site electrical survey before energising.

## Quick start

```bash
npm install
cp .env.example .env        # optional: add VITE_GROQ_API_KEY for the AI memo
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
| `VITE_GROQ_API_KEY` | No | Groq chat completions key. Without it the audit card renders a deterministic fallback memo. |

`VITE_*` values are compiled into the client bundle, so this key is visible to anyone who loads the app. Use a
server-side proxy before publishing a public deployment.

Models are tried in order and the first usable reply wins: `llama-3.3-70b-versatile`, `openai/gpt-oss-120b`,
`openai/gpt-oss-20b`. Groq retires models per account, and reasoning models are called with
`reasoning_effort: "low"` so the completion budget is not spent on hidden reasoning tokens.

Everything else is keyless: ESRI World Imagery tiles, OpenStreetMap tiles, OSM Nominatim geocoding,
Open-Meteo forecast/air-quality/archive APIs and the NASA POWER fallback.

## What the app does

**Workspace layout.** Persistent top bar (brand, active-site breadcrumb, `Map` / `Analytics` pill switcher, date
range, PDF export) plus a persistent right-hand site list with search, semantic filter and sort.

**Map view.** ESRI satellite basemap with optional street/label layers, Nominatim search with Karachi/Lahore/
Islamabad presets, roof polygon drawing (click vertices, double-click or click the first vertex to close, Enter/
Escape shortcuts), a colour-coded spatial zoning overlay (optimal PV field, access/obstacle setback, edge and
heat buffer) generated from a deterministic grid clipped to the polygon, and a quote modal.

**Analytics view.** Live weather, AQI and dust-soiling strip; bill offset and simple payback banners with the
GREEN/AMBER/RED quote verdict; four KPI cards; irradiance/generation and temperature-range charts; roof
allocation donut; suitability radar; guarded Groq audit card; seasonal performance calendar; planning tips and
the engineering honesty note.

## Physics engine (Tier 1, no AI)

`src/engine/solarPhysics.ts` is pure TypeScript:

- polygon area (`@turf/area`) and centroid (`@turf/centroid`)
- `usableAreaM2 = areaM2 * usableFactor`
- `recommendedKw = usableAreaM2 * 0.19` (190 W/m² modern mono-PERC density)
- `heatDeratingFactor = max(0.75, 1 - 0.0035 * max(0, cellTempC - 25))`, `cellTempC = monthlyAvgMaxC + 18`
- `monthlyKwh = kW * peakSunHours * days * 0.78 * heatDerating`
- `estPaybackYears = kW * 1000 * PKR per W / annualSavingsPkr`
- anti-fraud verdict: `GREEN` within ±10 % of physics yield and quoted kW ≤ 110 % of the roof; `AMBER` 11–25 %
  above physics; `RED` above 25 % or oversized hardware

The same file builds the deterministic zoning grid used by both the map overlay and the allocation donut.

## AI guardrails

`src/services/groqService.ts` posts only the computed Tier 1 JSON to `llama-3.3-70b-versatile`. The system
prompt forbids inventing or recomputing any figure: capacity, yield, area, PKR values and scores are quoted, not
recalculated. Any missing key, network error or malformed reply falls back to a deterministic memo built from the
same numbers, so the audit card never breaks.

## Project layout

```
src/types/solar.ts            shared interfaces
src/engine/solarPhysics.ts    Tier 1 physics, quote verdict, zoning grid
src/services/climateApi.ts    Open-Meteo + NASA POWER + geocoding, in-memory cache
src/services/groqService.ts   guarded Groq client + deterministic fallback
src/utils/pdfExport.ts        jsPDF + autotable audit report
src/utils/seed.ts             Karachi demo roof, presets, defaults
src/components/*              TopBar, SiteSidebar, MapWorkspace, QuoteModal, AnalyticsView
src/App.tsx                   state orchestration and localStorage persistence
```

Sites, date range and active view persist in `localStorage` (`solarsense.sites.v2`, `solarsense.range.v2`,
`solarsense.view.v2`). Deleting the demo roof keeps the workspace empty for that browser.
