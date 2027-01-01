# SolarSense

**Plan rooftop solar from satellite imagery — zone a roof, place the plates, and read the monthly yield before anyone quotes you a panel.**

![Map view](docs/screenshots/map-view.png)

SolarSense is a dark-mode geospatial workspace for rooftop solar planning in Pakistan. Draw a roof polygon on
satellite imagery and it returns a complete, deterministic plan: usable area, plate count, which part of the roof
takes plates and which stays clear for access, monthly generation from live climate data, and a printable PDF.

No vendor-quote scoring, no traffic lights, no black-box numbers — just the plan and the data behind it.

## Features

### Map — roof zones and plate placement

- **MapLibre GL JS v5** vector canvas over ESRI World Imagery, with optional street and place-label layers,
  OpenStreetMap Nominatim search and Karachi, Lahore and Islamabad jumps. Roof outlines, zones and plates are
  GeoJSON `fill`/`line` layers, so they stay crisp at any zoom and never show tile seams.
- Draw a roof polygon (click vertices, double-click or click the first vertex to close), toggle the overlay, delete
  or reset the view from the vertical toolbar.
- Every selected roof is drawn as a real plate layout inside its polygon:
  - **Zone A — Primary Plates** (gold): unshaded core, main south-facing array.
  - **Zone B — Secondary Plates** (teal): northern band, row-spaced and angled plates.
  - **Zone C — Setback & Service** (slate): parapet clearance, tanks, stair cores and cleaning lanes — no plates.
- Plates use true module footprints (2.28 m × 1.13 m), laid out by deterministic row and column sweep, clipped to
  the roof with `@turf/boolean-point-in-polygon`.
- Drawing is native to the map: click to drop corners, double-click or click the first vertex to close, `Enter` to
  finish, `Esc` to cancel. Selecting a roof or a city pill flies the camera with `fitBounds` / `flyTo`.

### Analytics — solar planning

![Analytics view](docs/screenshots/analytics-view.png)

- Environment strip: temperature, sky, humidity, wind and a neutral dust band (`Low` / `Moderate` / `High`) with
  PM2.5 and EAQI. Captioned *"Satellite estimates; verify on-site."*
- Four KPI cards: recommended solar (kW), estimated solar plates, annual generation (kWh), estimated annual
  savings (PKR).
- Monthly generation chart with the irradiance overlay, and the daily temperature range that drives heat derating.

![Solar planning](docs/screenshots/solar-planning.png)

- **Solar Plate Planning** section: roof zone allocation donut (primary plates, secondary plates, setback and
  clearance) with each zone's share and m².
- **Solar plate & array plan**: exact kW, plate count for the selected panel wattage, tilt and azimuth, row pitch
  from the winter-sun altitude, cleaning-lane clearance, and a grid-tied vs hybrid/battery note.
- **12-month solar calendar** (`Cool / Winter`, `Peak Sun & Heat`, `Monsoon / Cloud`) showing where the year's
  generation sits and when cleaning matters.
- Three planning tips tailored to the site's heat, dust and roof geometry.
- **Groq AI solar plan** that only explains the computed figures, with a deterministic fallback plan.

### Export

- **Monochrome PDF plan** (`jsPDF` + `jspdf-autotable`): roof summary, 12-month generation table, plate zone plan,
  array plan, planning notes and the on-site inspection disclaimer. Black text, greys and hairline rules only —
  no colour anywhere in the document.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 18, TypeScript, Vite, Tailwind CSS, lucide-react |
| Map | MapLibre GL JS v5, ESRI World Imagery, OpenStreetMap tiles |
| Geometry | `@turf/area`, `@turf/centroid`, `@turf/bbox`, `@turf/boolean-point-in-polygon` |
| Charts | Recharts |
| Documents | jsPDF + jspdf-autotable |
| Climate | Open-Meteo forecast, air-quality and archive APIs, NASA POWER fallback |
| AI | Groq chat completions (optional) |

### Architecture — Tier 1 physics, Tier 2 language

```
Tier 1 · deterministic (src/engine/solarPhysics.ts)
  polygon -> area (turf) -> usable roof -> kW -> plate layout -> monthly kWh -> PKR
  pure TypeScript, no network, no AI, same inputs always give the same plan

Tier 2 · guarded language (src/services/groqService.ts)
  receives the finished Tier 1 JSON and writes the explanation
  may not invent, extrapolate or recalculate any kW, kWh, plate count, m2, PKR or degree
  any missing key, timeout or malformed reply falls back to a deterministic memo
```

Everything the UI and the PDF show comes from Tier 1. Tier 2 only turns those numbers into prose, so a Groq outage
cannot change a single figure.

## Accuracy & engineering limitations

The engine is a screening model, and it is honest about it.

| Quantity | How it is derived |
| --- | --- |
| Roof area | `@turf/area`, geodesic, from the drawn polygon |
| Usable roof | area × usable factor (default 65%, adjustable 40–85%) |
| Capacity | usable area × 0.19 kW/m² (190 W/m² mono-PERC density) |
| Plates | capacity ÷ panel wattage (550 / 575 / 585 / 620 W), capped by what fits the roof |
| Irradiance | Open-Meteo archive daily `shortwave_radiation_sum` (GHI), averaged per month |
| Cell temperature | monthly mean daily max + 18 °C (NOCT-style heating offset) |
| Heat derating | `max(0.75, 1 − 0.0035 × (cell °C − 25))` |
| Performance ratio | 0.78 (inverter, wiring, mismatch, soiling) |
| Plane-of-array gain | 1.10 (GHI → south-facing plane tilted near latitude) |
| Monthly yield | kW × peak sun hours × days × PR × heat derating × plane-of-array gain |
| Row pitch | winter-solstice solar-noon altitude for the site latitude, × plate width, + 0.8 m lane |

Karachi demo roof, verified independently with `node scripts/accuracy-audit.mjs`:

```
Polygon area        606.1 m²        Usable roof  65% -> 394.0 m²
Recommended         74.86 kW        Plates       128 x 585 W = 74.88 kW DC (layout fits 126)
Annual irradiation  1,944 kWh/m²    Average heat loss 8.2%
Annual generation   114,528 kWh     Specific yield 1,530 kWh/kWp/yr
Savings             PKR 6,299,031   at PKR 55/kWh
```

1,530 kWh/kWp/yr sits inside the 1,450–1,650 kWh/kWp/yr band normally quoted for Karachi. Before the
plane-of-array term was added the model produced 1,391 kWh/kWp/yr, about 7% under that band, because climate APIs
report irradiation on a horizontal plane while the array is tilted.

**Where this model stops:**

- Satellite and reanalysis data cannot see shading from neighbouring buildings, trees or water tanks, and they do
  not measure your actual roof surface condition.
- Plate placement is geometric. It does not model structural loading, wind uplift or waterproofing details.
- Neighborhood solar density is a screening proxy for feeder headroom. Satellites cannot inspect underground
  cables, meters, transformer ratings or export limits — a certified on-site electrical survey is mandatory before
  energising.
- Generation and savings are modelled estimates, not guarantees. Actual yield depends on tilt accuracy, cleaning,
  inverter choice, dust storms and outages.

## Quickstart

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

Other scripts:

```bash
npm run typecheck                 # TypeScript only
node scripts/accuracy-audit.mjs   # independent re-derivation of the model (needs network)
```

### Environment

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_GROQ_API_KEY` | No | Groq key for the AI solar plan. Without it the card shows the deterministic plan. |

`VITE_*` values are compiled into the client bundle, so this key is visible to anyone who loads the app. Use a
server-side proxy before publishing a public deployment.

Models are tried in order and the first usable reply wins: `llama-3.3-70b-versatile`, `openai/gpt-oss-120b`,
`openai/gpt-oss-20b`. Reasoning models are called with `reasoning_effort: "low"` so the completion budget is not
spent on hidden reasoning tokens.

Everything else is keyless: ESRI tiles, OpenStreetMap tiles, Nominatim geocoding, Open-Meteo and NASA POWER.

The map needs WebGL (MapLibre GL JS). Every current desktop and mobile browser has it; on a headless or
software-rendered environment the map still draws through SwiftShader.

## Using the app

1. The Karachi demo roof (Clifton, 606 m²) loads on first run. Delete it or draw your own.
2. **Draw roof polygon** → click the roof corners → double-click or click the first vertex to close.
3. Open the roof settings (pencil on the site card) to set the name, city, usable roof %, panel wattage, tariff and
   the neighborhood density proxy.
4. Switch to **Analytics** for the plan, the charts and the 12-month calendar.
5. **Generate solar plan** for the model-written explanation, then **Export PDF** for the printable plan.

Roofs, date range and active view persist in `localStorage`.

## Project layout

```
src/types/solar.ts            shared interfaces
src/engine/solarPhysics.ts    physics, zone + plate layout, array plan
src/services/climateApi.ts    Open-Meteo + NASA POWER + geocoding, in-memory cache
src/services/groqService.ts   guarded Groq client + deterministic fallback plan
src/utils/pdfExport.ts        monochrome jsPDF report
src/utils/seed.ts             Karachi demo roof, presets, defaults
src/components/*              TopBar, SiteSidebar, MapWorkspace (MapLibre), QuoteModal, AnalyticsView
src/App.tsx                   state orchestration and localStorage persistence
scripts/accuracy-audit.mjs    independent physics re-derivation
docs/screenshots/             README screenshots
```

## Credits

Satellite imagery © Esri, Maxar, Earthstar Geographics. Map tiles © OpenStreetMap contributors. Climate data ©
Open-Meteo and NASA POWER.
