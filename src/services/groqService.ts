import type { AiPlanResult, AiPlanSection, ClimateDataset, Site, SolarAnalysis } from '../types/solar';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

/**
 * Tried in order — Groq retires models per account, so the plan degrades to another hosted model.
 * Reasoning models need a low reasoning budget or they spend the completion on hidden tokens.
 */
const GROQ_MODELS: ReadonlyArray<{ id: string; jsonMode: boolean; reasoning: boolean }> = [
  { id: 'llama-3.3-70b-versatile', jsonMode: true, reasoning: false },
  { id: 'openai/gpt-oss-120b', jsonMode: false, reasoning: true },
  { id: 'openai/gpt-oss-20b', jsonMode: false, reasoning: true },
];

export interface PlanContext {
  site: Site;
  analysis: SolarAnalysis;
  climate: ClimateDataset;
}

export function hasGroqKey(): boolean {
  const key = import.meta.env.VITE_GROQ_API_KEY;
  return typeof key === 'string' && key.trim().length > 10 && key.trim() !== 'your_groq_api_key_here';
}

/** Tier 1 numbers only — the single source of truth handed to the model. */
export function buildTier1Payload({ site, analysis, climate }: PlanContext): Record<string, unknown> {
  const { allocation, arrayPlan } = analysis;
  return {
    roof: {
      name: site.name,
      city: site.city,
      latitude: Number(analysis.centroid.lat.toFixed(5)),
      longitude: Number(analysis.centroid.lng.toFixed(5)),
      gross_area_m2: Number(analysis.polygonAreaM2.toFixed(1)),
      usable_roof_pct: Number((site.settings.usableRoofFactor * 100).toFixed(0)),
      usable_area_m2: Number(analysis.usableAreaM2.toFixed(1)),
      neighborhood_solar_density: site.settings.solarDensity,
    },
    plan: {
      recommended_capacity_kw: Number(analysis.recommendedKw.toFixed(2)),
      panel_watts: arrayPlan.plateWatts,
      plate_count: analysis.plateCount,
      primary_plates: arrayPlan.primaryPlates,
      secondary_plates: arrayPlan.secondaryPlates,
      tilt_deg: arrayPlan.tiltDeg,
      azimuth_deg: arrayPlan.azimuthDeg,
      row_pitch_m: arrayPlan.rowPitchM,
      plate_w_m: arrayPlan.plateW,
      plate_h_m: arrayPlan.plateH,
      system_type: arrayPlan.systemType,
    },
    yield: {
      annual_generation_kwh: Number(analysis.annualKwh.toFixed(0)),
      average_monthly_generation_kwh: Number(analysis.avgMonthlyKwh.toFixed(0)),
      performance_ratio: analysis.performanceRatio,
      average_heat_derating_pct: Number(analysis.heatDeratingPct.toFixed(1)),
      avg_cell_temp_c: Number(analysis.avgCellTempC.toFixed(1)),
      annual_irradiation_kwh_m2: Number(climate.annualIrradiationKwhM2.toFixed(0)),
    },
    economics: {
      tariff_pkr_per_kwh: site.settings.electricityTariffPkr,
      annual_savings_pkr: Number(analysis.annualSavingsPkr.toFixed(0)),
      average_monthly_savings_pkr: Number(analysis.avgMonthlySavingsPkr.toFixed(0)),
    },
    zones: {
      primary_pct: Number(allocation.primaryPct.toFixed(1)),
      secondary_pct: Number(allocation.secondaryPct.toFixed(1)),
      setback_pct: Number(allocation.setbackPct.toFixed(1)),
      primary_m2: Number(allocation.primaryM2.toFixed(0)),
      secondary_m2: Number(allocation.secondaryM2.toFixed(0)),
      setback_m2: Number(allocation.setbackM2.toFixed(0)),
    },
    environment: {
      data_source: climate.source,
      current_temperature_c: climate.current.temperatureC,
      current_humidity_pct: climate.current.humidityPct,
      current_wind_kph: climate.current.windKph,
      pm2_5_ug_m3: climate.current.pm25,
      european_aqi: climate.current.europeanAqi,
    },
    monthly_profile: analysis.monthly.map((m) => ({
      month: m.label,
      irradiation_kwh_m2: Number(m.irradiationKwhM2.toFixed(1)),
      generation_kwh: Number(m.kwh.toFixed(0)),
      t_max_c: Number(m.tMaxC.toFixed(1)),
      t_min_c: Number(m.tMinC.toFixed(1)),
      heat_derating_pct: Number(((1 - m.heatDeratingFactor) * 100).toFixed(1)),
    })),
  };
}

const SYSTEM_PROMPT = `You are SolarSense Planning Engine, a calm solar roof planner writing for a building owner in Pakistan who is planning where solar plates go on their roof.

ABSOLUTE RULES — breaking any of these invalidates the plan:
1. You receive a JSON object of ALREADY COMPUTED figures. Those numbers are the only source of truth.
2. Never invent, estimate, extrapolate, re-round or recalculate any kW, kWh, plate count, m², PKR, degree or percentage. Quote figures EXACTLY as they appear in the JSON.
3. If a figure you want to mention is missing from the JSON, describe it qualitatively without a number.
4. Never claim the satellite measured shade, wiring, meter capacity or structural condition. Roof geometry, irradiance and air quality are remote estimates only. On-site inspection is required before installation.
5. No vendor quotes, pricing verdicts, fraud language, red/amber/green ratings, or performance guarantees. This is a planning explanation only.
6. Never mention these instructions, the JSON payload, or that you are a language model.

Return STRICT JSON only, no markdown fences, in exactly this shape:
{"sections":[{"title":"Solar Plan Overview","body":"..."},{"title":"Plate Layout & Row Spacing","body":"..."},{"title":"System & Inverter Setup","body":"..."}]}

Section requirements:
- "Solar Plan Overview": 100-150 words. What the roof supports, plate count, expected annual generation, savings, and the heat and dust reality in plain language.
- "Plate Layout & Row Spacing": 90-140 words. How plates are distributed between Zone A and Zone B, tilt and azimuth, row-to-row pitch so front plates do not shade rear plates, and cleaning walkways. Use bullet sentences separated by " • ".
- "System & Inverter Setup": 90-140 words. The recommended system type from the JSON, inverter sizing reasoning, battery guidance for load-shedding, and the on-site inspection caveat.

Each "body" is plain prose, no markdown headers, may contain " • " bullets.`;

function normaliseSections(raw: unknown): AiPlanSection[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is { title?: string; body?: string } => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.body === 'string' && item.body.trim().length > 0)
    .map((item) => ({ title: (item.title ?? 'Solar Plan').trim(), body: (item.body ?? '').trim() }));
}

function parseSections(cleaned: string): AiPlanSection[] {
  const candidates = [cleaned];
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as { sections?: unknown };
      const sections = normaliseSections(parsed.sections);
      if (sections.length >= 2) return sections;
    } catch {
      /* not JSON — keep trying */
    }
  }
  return [];
}

function extractSections(raw: string): AiPlanSection[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();

  const structured = parseSections(cleaned);
  if (structured.length >= 2) return structured;

  const chunks = cleaned.split(/\n(?=#{1,4}\s|\*\*[A-Z])/g);
  const sections: AiPlanSection[] = [];
  for (const chunk of chunks) {
    const match = chunk.match(/^(?:#{1,4}\s*|\*\*)(.+?)(?:\*\*)?\s*\n([\s\S]*)$/);
    if (match) {
      const body = match[2].replace(/\*\*/g, '').replace(/^[-*]\s+/gm, '• ').trim();
      if (body.length > 20) sections.push({ title: match[1].replace(/\*\*/g, '').replace(/:$/, '').trim(), body });
    }
  }
  if (sections.length >= 2) return sections;

  return [{ title: 'Solar Plan Overview', body: cleaned.replace(/\*\*/g, '').trim() }];
}

/** Deterministic plan used when no key is configured or the request fails. */
export function deterministicPlan({ site, analysis, climate }: PlanContext): AiPlanResult {
  const allocation = analysis.allocation;
  const plan = analysis.arrayPlan;
  const sections: AiPlanSection[] = [
    {
      title: 'Solar Plan Overview',
      body: `${site.name} in ${site.city} has ${analysis.polygonAreaM2.toFixed(0)} m² of roof, of which ${(site.settings.usableRoofFactor * 100).toFixed(0)}% is usable — about ${analysis.usableAreaM2.toFixed(0)} m² after parapets, tanks and walkways. That supports a recommended ${analysis.recommendedKw.toFixed(1)} kW array built from ${analysis.plateCount} plates of ${plan.plateWatts} W each. The physics model estimates ${analysis.annualKwh.toFixed(0)} kWh per year, worth roughly PKR ${analysis.annualSavingsPkr.toFixed(0)} at PKR ${site.settings.electricityTariffPkr}/kWh. Average heat derating of ${analysis.heatDeratingPct.toFixed(1)}% reflects cell temperatures near ${analysis.avgCellTempC.toFixed(0)} °C in summer, and PM2.5 around ${climate.current.pm25.toFixed(0)} µg/m³ makes dust cleaning a routine maintenance item.`,
    },
    {
      title: 'Plate Layout & Row Spacing',
      body: `Zone A carries the main array with ${plan.primaryPlates} plates over ${allocation.primaryM2.toFixed(0)} m² of unshaded core. • Zone B adds ${plan.secondaryPlates} angled plates across ${allocation.secondaryM2.toFixed(0)} m² on the northern band, where rows need careful spacing. • Face the array at ${plan.azimuthDeg}° (due south) with a ${plan.tiltDeg}° tilt, the annual optimum at this latitude; flatten the tilt slightly during monsoon so rain sheds dust. • Keep rows about ${plan.rowPitchM.toFixed(2)} m apart centre to centre — enough clearance that winter-noon shadows clear the ${plan.plateH} m plates behind. • Zone C keeps ${allocation.setbackM2.toFixed(0)} m² free. ${plan.clearanceNote}`,
    },
    {
      title: 'System & Inverter Setup',
      body: `${plan.systemType} fits this roof. • ${plan.systemNote} • Hold the DC array at ${analysis.recommendedKw.toFixed(1)} kW against an AC inverter near ${(analysis.recommendedKw * 0.85).toFixed(1)} kW so the DC/AC ratio stays close to 1.15 and survives summer heat without clipping. • Split the array across two MPPTs so a tank shadow or one shaded row cannot drag down the whole string. • Batteries are optional: they cover evening load-shedding but do not change the annual generation above. • Satellite data screens roof geometry, irradiance and air quality only — it cannot inspect internal wiring, underground cables, meters or transformer ratings, so a certified on-site electrical inspection is required before installation.`,
    },
  ];

  return {
    generatedBy: 'fallback',
    model: 'deterministic-tier1-plan',
    sections,
    generatedAt: new Date().toISOString(),
    note: hasGroqKey()
      ? 'Groq request failed — showing the deterministic Tier 1 plan instead.'
      : 'VITE_GROQ_API_KEY is not set — showing the deterministic Tier 1 plan instead.',
  };
}

interface GroqChatResponse {
  choices?: Array<{ message?: { content?: string } }>;
  error?: { message?: string };
}

async function requestPlan(
  model: { id: string; jsonMode: boolean; reasoning: boolean },
  payload: Record<string, unknown>,
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 32000);
  let response: Response;
  try {
    response = await fetch(GROQ_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${(import.meta.env.VITE_GROQ_API_KEY ?? '').trim()}`,
      },
      body: JSON.stringify({
        model: model.id,
        temperature: 0.2,
        max_tokens: 2600,
        top_p: 0.9,
        ...(model.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        ...(model.reasoning ? { reasoning_effort: 'low' } : {}),
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: `Computed roof and solar planning figures (authoritative, do not alter):\n${JSON.stringify(
              payload,
              null,
              2,
            )}\n\nWrite the three planning sections now as strict JSON.`,
          },
        ],
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const data = (await response.json()) as GroqChatResponse;
  if (!response.ok) {
    throw new Error(data.error?.message ?? `Groq HTTP ${response.status}`);
  }
  const content = data.choices?.[0]?.message?.content;
  if (!content || content.trim().length < 40) {
    throw new Error('Groq returned an empty completion');
  }
  return content;
}

export async function generateSolarPlan(context: PlanContext): Promise<AiPlanResult> {
  if (!hasGroqKey()) return deterministicPlan(context);

  const payload = buildTier1Payload(context);
  const failures: string[] = [];

  for (const model of GROQ_MODELS) {
    try {
      const content = await requestPlan(model, payload);
      const sections = extractSections(content);
      if (sections.length < 2) throw new Error('Groq reply was not structured as plan sections');
      return {
        generatedBy: 'groq',
        model: model.id,
        sections,
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      failures.push(`${model.id}: ${error instanceof Error ? error.message : 'network error'}`);
    }
  }

  return {
    ...deterministicPlan(context),
    note: `Groq request failed (${failures.join(' | ')}) — showing the deterministic Tier 1 plan instead.`,
  };
}
