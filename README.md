<div align="center">

<img src="public/solar-mark.svg" alt="SolarSense" width="120" height="120">

# ☀️ SolarSense

### Rooftop solar planning, from orbit.

**Draw a roof on satellite imagery. Get the system size, the exact number of panels, and what the roof will generate and save.**

[![License: MIT](https://img.shields.io/badge/License-MIT-D4B46A?style=for-the-badge&labelColor=15201B)](LICENSE)

<br>

[![React](https://img.shields.io/badge/React_18-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript_5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite_5-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![TailwindCSS](https://img.shields.io/badge/Tailwind_CSS-38B2AC?style=flat-square&logo=tailwind-css&logoColor=white)](https://tailwindcss.com)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL_5-295DAA?style=flat-square&logo=maplibre&logoColor=white)](https://maplibre.org)
[![Turf](https://img.shields.io/badge/Turf.js-2E8B57?style=flat-square&labelColor=15201B)](https://turfjs.org)
[![Recharts](https://img.shields.io/badge/Recharts-22B5BF?style=flat-square&labelColor=15201B)](https://recharts.org)
[![Groq](https://img.shields.io/badge/Groq-llama--3.3--70b-F55036?style=flat-square&labelColor=15201B)](https://groq.com)
[![jsPDF](https://img.shields.io/badge/jsPDF-mono_report-8FA197?style=flat-square&labelColor=15201B)](https://github.com/parallax/jsPDF)

<br>

> 💡 **One idea:** *A homeowner should be able to outline their roof and know — in under a minute — how big a solar system fits, how many panels to buy, and what it will save.*

</div>

---

## 🎯 The Core Question

> **How much solar actually fits on this roof, and what will it produce?**

Most rooftop solar decisions start with a sales pitch, not a number. SolarSense starts with the roof itself: the outline you draw becomes the area, the area becomes the panel count, the panel count becomes the system size, and the local climate turns that into units and rupees.

| Question a roof owner asks | SolarSense answers it with |
|---|---|
| 📐 How much roof do I actually have? | Turf.js polygon area of the outline you draw |
| 🔲 How many panels fit? | Panel footprint × row spacing, clipped inside the roof with real clearance |
| ⚡ What size system is that? | Panels × panel wattage (500 / 550 / 600 W) |
| 🔆 What will it generate? | Monthly irradiation × heat derating × performance ratio |
| 💰 What will it save? | Generation × your electricity tariff |
| 🧭 How should it be laid out? | Tilt, facing, row pitch and walkways from latitude and panel geometry |

---

## 🌍 The Problem

- 🧾 **Quotes arrive before numbers.** Sizing is often guessed from a phone call, not measured from the roof.
- 🏠 **Roofs are not empty rectangles.** Parapets, water tanks, stair cores and walkways all eat into the usable area.
- 🌡️ **Heat and dust are not in the brochure.** A Karachi roof in May loses output to cell temperature and soiling.
- 🛰️ **The data exists, but not for the person paying the bill.** Irradiation and temperature are public; they are just not in a form a household can use.

---

## 💡 The Solution

**SolarSense turns a drawn roof outline into a panel plan.**

<table>
<tr>
<td width="50%">

### 🛰️ What it does

- 🗺️ Draw the roof on satellite imagery (MapLibre GL + ESRI World Imagery)
- 📐 Measure the roof with Turf.js, in real m²
- 🔲 Place panels to scale — footprints, row spacing, walkways
- ⚡ Report the system size in kW and the exact panel count
- 🌦️ Pull live weather, air quality and a 12-month climate window
- 📊 Chart the year: generation, temperature, roof use, calendar
- 🤖 Write a plain-language plan with Groq, using only the computed numbers
- 📄 Export a clean black-and-white PDF

</td>
<td width="50%">

### 🏆 Why it is useful

- ⚡ **Seconds, not site visits** for a first estimate
- 🔍 **Every number is traceable** — area, count, kW, kWh, PKR
- 🧮 **Deterministic first** — the maths runs before any model does
- 🧠 **AI explains, never invents** — the model sees fixed figures only
- 🌐 **Works anywhere** — no API key needed for map, climate or geocoding
- 📱 **Readable at a glance** — no engineering jargon in the interface
- 🖤 **Monochrome PDF** that prints cleanly for a file or a bank

</td>
</tr>
</table>

---

## ⚙️ Two Layers — Deterministic Maths, Then Language

The plan cannot be a hallucination. SolarSense computes every figure in plain TypeScript first, and only then lets a model describe it.

```mermaid
flowchart LR
    A["🗺️ Roof polygon<br/>drawn on satellite imagery"]
    B["📐 Turf.js area + centroid<br/>m² · lat/lng"]
    C["🔲 Panel layout<br/>2.28 × 1.13 m · 1.32× spacing"]
    D["⚡ System size<br/>panels × 500/550/600 W"]
    E["🌦️ Climate window<br/>Open-Meteo → NASA POWER"]
    F["📊 kWh · PKR<br/>heat derating · PR 0.78"]
    G["🤖 Groq writes the plan<br/>fixed figures, no new maths"]
    H["📄 Monochrome PDF"]

    A --> B --> C --> D --> E --> F --> G --> H

    style A fill:#15201B,stroke:#26362E,color:#F0F4F1
    style B fill:#15201B,stroke:#D4B46A,color:#F0F4F1
    style C fill:#15201B,stroke:#D4B46A,color:#F0F4F1
    style D fill:#15201B,stroke:#D4B46A,color:#F0F4F1
    style E fill:#15201B,stroke:#4F9E86,color:#F0F4F1
    style F fill:#15201B,stroke:#4F9E86,color:#F0F4F1
    style G fill:#15201B,stroke:#D4B46A,color:#F0F4F1
    style H fill:#15201B,stroke:#8FA197,color:#F0F4F1
```

| Layer | Job | Why it matters |
|:-----:|-----|----------------|
| 🧮 **Deterministic engine** | Area, panel count, kW, monthly kWh, savings | Same input, same answer, every time |
| 🌦️ **Live data** | Irradiation, temperature, humidity, wind, PM2.5 | The plan reflects the roof's real climate |
| 🤖 **Guarded AI** | Turns the numbers into readable prose | Explained, never recomputed |

---

## 📸 Demo — One Real Roof

> **Abid Arcade, Karachi** — a 747 m² commercial roof, footprint from OpenStreetMap.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/map-view.png" alt="Roof map"></td>
<td width="50%"><img src="docs/screenshots/analytics-view.png" alt="Analytics"></td>
</tr>
<tr>
<td align="center"><b>🗺️ Draw the roof</b><br>Satellite imagery, click the corners, done.</td>
<td align="center"><b>📊 The year at a glance</b><br>78.1 kW · 142 panels · 119,080 kWh · PKR 6.5M</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/solar-planning.png" alt="Panel layout"></td>
<td width="50%"><img src="docs/screenshots/planning-notes.png" alt="Calendar and tips"></td>
</tr>
<tr>
<td align="center"><b>🔲 Panels drawn to scale</b><br>142 × 550 W inside the roof outline, with row spacing.</td>
<td align="center"><b>📅 Roof use, calendar, tips</b><br>49% panels · 51% walkways and clearance.</td>
</tr>
</table>

---

## 🧮 The Maths — Small Enough to Check

Every figure on screen comes from these lines.

```
roofAreaM2    = turf.area(polygon)                         // drawn outline
usableAreaM2  = roofAreaM2 × usableRoofFactor              // 40–85%, default 65%
panelCount    = floor(usableAreaM2 / (2.28 × 1.13 × 1.32)) // footprint + spacing
systemKw      = panelCount × panelWatts / 1000             // 500 / 550 / 600 W
cellTempC     = monthlyMaxTempC + 18                       // NOCT heating offset
heatFactor    = max(0.75, 1 − 0.0035 × (cellTempC − 25))    // silicon coefficient
monthlyKwh    = systemKw × peakSunHours × days × 0.78 × heatFactor × 1.1
annualKwh     = Σ monthlyKwh
annualSavings = annualKwh × tariffPkr
```

| Constant | Value | Where it comes from |
|---|---|---|
| Panel footprint | 2.28 m × 1.13 m | Standard 550 W module |
| Spacing factor | 1.32× | Row pitch, walkways, shading gaps |
| Performance ratio | 0.78 | Inverter, wiring, mismatch, soiling |
| Heat coefficient | −0.35 %/°C | Typical silicon module datasheet |
| Tilt gain | 1.1× | South-facing tilt vs horizontal irradiation |
| Derating floor | 0.75 | Ventilated mounting, no runaway loss |

> The panel count on the map **is** the panel count in the KPIs. Both come from the same layout pass, so they can never disagree.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    U["🏠 Roof owner / installer"] --> FE

    subgraph FE["🖥️ Frontend — React 18 + TypeScript + Vite"]
        MAP["🗺️ MapLibre GL 5<br/>satellite · OSM · drawing"]
        ENG["🧮 Physics engine<br/>Turf area · panels · kWh · PKR"]
        UI["📊 Dashboard<br/>Recharts · Tailwind"]
        PDF["📄 jsPDF<br/>monochrome report"]
    end

    FE --> EXT

    subgraph EXT["🌐 Keyless external data"]
        ESRI["🛰️ ESRI World Imagery<br/>satellite tiles"]
        NOM["📍 Nominatim<br/>place search"]
        OM["🌦️ Open-Meteo<br/>weather · air · solar archive"]
        NP["🛰️ NASA POWER<br/>fallback climate"]
        GQ["🤖 Groq<br/>llama-3.3-70b-versatile"]
    end

    MAP --> ESRI
    MAP --> NOM
    UI --> OM
    OM -.->|rate limited| NP
    ENG --> GQ

    style U fill:#15201B,stroke:#D4B46A,color:#F0F4F1
    style FE fill:#15201B,stroke:#26362E,color:#F0F4F1
    style EXT fill:#111C17,stroke:#4F9E86,color:#F0F4F1
```

### 🔄 From outline to report

```mermaid
sequenceDiagram
    autonumber
    actor O as 🏠 Roof owner
    participant M as 🗺️ Map
    participant E as 🧮 Engine
    participant A as 🌐 APIs
    participant P as 📄 PDF

    O->>M: Draw the roof corners
    M->>E: Polygon {lat,lng}
    E->>E: Area → usable → panels → kW
    E->>A: Climate for the centroid
    A-->>E: Irradiation, temperature, air
    E->>E: Monthly kWh → savings
    E-->>O: kW, panels, units, PKR
    O->>P: Export the plan
```

---

## 📊 What is Real, What is Estimated

No invented accuracy percentages. This is exactly where each number comes from.

| Signal | Source | Status |
|---|---|---|
| Roof shape and area | **Your drawn outline**, measured with Turf.js | Deterministic |
| Satellite imagery | ESRI World Imagery tiles | Live |
| Place search | OpenStreetMap Nominatim | Live |
| Monthly irradiation, temperatures | Open-Meteo archive | Live |
| Current weather, humidity, wind | Open-Meteo forecast | Live |
| Air quality, PM2.5 | Open-Meteo air quality | Live |
| Fallback climate | NASA POWER monthly point API | Live fallback |
| Panel count, kW, kWh, PKR | The formulas above | Deterministic |
| Shading from trees or buildings | **Not measured** | Needs a site visit |
| Roof condition, waterproofing | **Not measured** | Needs a site visit |
| Wiring, inverter, meter capacity | **Not measured** | Needs a site visit |

> Satellites see a roof, not a switchboard. SolarSense is a planning estimate — a qualified installer still confirms shading, structure, wiring and the meter before anything is energised.

---

## ✨ Features

### 🗺️ Map workspace
- MapLibre GL JS 5 over ESRI World Imagery, with an OSM street basemap and optional place labels
- Draw a roof by clicking corners — double-click or click the first vertex to close, `Enter` to finish, `Esc` to cancel
- Every panel drawn as a real footprint inside the roof, with parapet clearance and a walkway every eight rows
- Nominatim search plus Karachi / Lahore / Islamabad shortcuts, zoom, reset and delete

### 📊 Analytics
- Live weather, humidity, wind and an air-quality / dust strip
- Four KPIs: recommended system, panels to install, annual generation, annual savings
- Monthly generation bars and a max/min temperature chart
- **Solar planning** section: the roof with panels drawn to scale, the plan card (tilt, facing, row pitch, walkways), roof-use donut, 12-month calendar and practical tips

### 🤖 Guarded AI plan
- Groq `llama-3.3-70b-versatile`, with `openai/gpt-oss-120b` and `gpt-oss-20b` as fallbacks
- Receives only the computed figures, and is told not to invent, estimate or recompute any of them
- Falls back instantly to a built-in plan when `VITE_GROQ_API_KEY` is missing or the call fails — the numbers never change

### 📄 Monochrome PDF
- White pages, black text, `#CCCCCC` rules — no colour anywhere
- Roof summary, 12-month generation table, panel plan, written plan, and the on-site inspection note

---

## 🧰 Tech Stack

| Layer | Tech | Why |
|------|------|-----|
| 🖥️ Frontend | React 18 · TypeScript 5 · Vite 5 | Type-safe, fast dev loop |
| 🎨 UI | Tailwind CSS 3 · lucide-react | Small, consistent dark UI |
| 🗺️ Mapping | MapLibre GL JS 5 | WebGL satellite map, GeoJSON layers |
| 📐 Geometry | Turf.js (`area`, `centroid`, `bbox`, `boolean-point-in-polygon`) | Real-world measurement |
| 📊 Charts | Recharts | Bars, lines, donut |
| 🌦️ Climate | Open-Meteo (weather · air · archive) | Keyless, reliable |
| 🛰️ Fallback | NASA POWER monthly point API | Keyless fallback |
| 🤖 AI | Groq (llama-3.3-70b-versatile) | Fast, guarded prose |
| 📄 Export | jsPDF + jspdf-autotable | Clean monochrome report |

---

## 📁 Project Structure

```
SolarSense/
├── 🖥️ src/
│   ├── components/        # MapWorkspace · AnalyticsView · RoofPlanDiagram
│   │                      # SiteSidebar · SiteSettingsModal · ViewSwitcher
│   ├── engine/            # solarPhysics.ts — area, panels, kWh, PKR
│   ├── services/          # climateApi.ts · groqService.ts
│   ├── types/             # solar.ts — domain types
│   ├── utils/             # format · pdfExport · seed
│   ├── App.tsx            # state, persistence, view switching
│   └── index.css          # theme tokens + MapLibre skin
├── 🎨 public/             # solar-mark.svg · favicon
├── 📸 docs/screenshots/   # README screenshots
├── 🔧 scripts/            # accuracy-audit.mjs — independent re-derivation
└── ⚙️ vite.config.ts      # maplibre / charts / pdf chunk splitting
```

---

## 🚀 Getting Started

### 1️⃣ Install

```bash
git clone https://github.com/zayaanakhan16-lang/SolarSense.git
cd SolarSense
npm install
```

### 2️⃣ Optional key

```env
VITE_GROQ_API_KEY=your_groq_api_key_here
```

> 🆓 Everything else is keyless: ESRI tiles, OpenStreetMap tiles, Nominatim, Open-Meteo and NASA POWER. Without the Groq key the app still works — it shows the built-in plan instead.

### 3️⃣ Run

```bash
npm run dev      # http://localhost:5173
npm run build    # tsc --noEmit && vite build
npm run preview  # serve the production build
```

### 4️⃣ Use it

1. The Karachi demo roof loads on first run — delete it or draw your own.
2. **Draw roof** → click the roof corners → double-click to close.
3. Open the roof settings (pencil on the roof card) to set the name, city, usable roof %, panel size and tariff.
4. Switch to **Analytics** for the panel layout, the charts and the PDF.

---

## 🔬 Checking the Numbers

`scripts/accuracy-audit.mjs` re-derives the model independently of the UI:

```bash
node scripts/accuracy-audit.mjs
```

It recomputes the roof area, the panel count, the kW and the monthly kWh/heat table straight from the geometry, so a change in the engine shows up as a mismatch.

---

## 🛣️ Roadmap

| Phase | Milestone |
|:-----:|-----------|
| **1** | Shade modelling from neighbouring building heights |
| **2** | Battery and backup sizing for load-shedding |
| **3** | Multi-roof portfolios for installers, with a shared PDF pack |

---

## 📜 License

MIT — free to use, learn from, and build on.

<div align="center">

**SolarSense** — measure the roof, count the panels, show the savings. ☀️

<sub>Satellite imagery · Turf geometry · Live climate · Guarded AI · Monochrome reports.</sub>

</div>
