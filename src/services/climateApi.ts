import type {
  ClimateDataset,
  ClimateSource,
  CurrentWeather,
  DateRange,
  GeoSearchResult,
  MonthProfile,
} from '../types/solar';

export const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const DIRECT = {
  forecast: 'https://api.open-meteo.com',
  air: 'https://air-quality-api.open-meteo.com',
  archive: 'https://archive-api.open-meteo.com',
  nasa: 'https://power.larc.nasa.gov',
  nominatim: 'https://nominatim.openstreetmap.org',
};

const PROXY = {
  forecast: '/api/open-meteo',
  air: '/api/air-quality',
  archive: '/api/archive',
  nasa: '/api/nasa-power',
  nominatim: '/api/nominatim',
};

const isDev = import.meta.env.DEV;

/** Dev goes through the Vite proxy first (CORS-free), production hits the public endpoints. */
function candidateUrls(base: keyof typeof DIRECT, path: string): string[] {
  const proxied = `${PROXY[base]}${path}`;
  const direct = `${DIRECT[base]}${path}`;
  return isDev ? [proxied, direct] : [direct, proxied];
}

async function fetchJson<T>(urls: string[], timeoutMs = 14000): Promise<T> {
  let lastError: unknown = new Error('No endpoint available');
  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError;
}

/* ------------------------------------------------------------------ */
/* WMO weather code helpers                                            */
/* ------------------------------------------------------------------ */

export function skyLabelForWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog / haze';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed sky';
}

export function aqiBand(aqi: number): { label: string; hex: string; tone: 'good' | 'moderate' | 'bad' } {
  if (!Number.isFinite(aqi)) return { label: 'Unknown', hex: '#8FA197', tone: 'moderate' };
  if (aqi <= 20) return { label: 'Good', hex: '#34D399', tone: 'good' };
  if (aqi <= 40) return { label: 'Fair', hex: '#34D399', tone: 'good' };
  if (aqi <= 60) return { label: 'Moderate', hex: '#FBBF24', tone: 'moderate' };
  if (aqi <= 80) return { label: 'Poor', hex: '#FBBF24', tone: 'moderate' };
  if (aqi <= 100) return { label: 'Very poor', hex: '#F87171', tone: 'bad' };
  return { label: 'Extremely poor', hex: '#F87171', tone: 'bad' };
}

export function soilingLossPct(pm25: number): number {
  if (!Number.isFinite(pm25)) return 3;
  return Math.min(11, Math.max(1.5, pm25 * 0.16));
}

/* ------------------------------------------------------------------ */
/* Regional climate fallback (Pakistan monsoon-arid belt)              */
/* ------------------------------------------------------------------ */

const BASE_IRRADIATION = [
  4.35, 5.0, 5.85, 6.6, 6.75, 6.1, 4.9, 4.75, 5.6, 5.45, 4.6, 4.15,
];
const BASE_TMAX = [26.5, 29.0, 33.5, 36.8, 38.2, 36.5, 33.8, 32.2, 33.4, 34.6, 31.0, 27.4];
const BASE_TMIN = [12.5, 15.2, 19.8, 23.6, 26.8, 28.4, 27.8, 26.6, 25.4, 22.0, 17.2, 13.4];

function regionalMonths(lat: number): MonthProfile[] {
  const irradianceScale = Math.min(1.22, Math.max(0.82, 1 + (24.81 - lat) * 0.0125));
  const tempShift = (24.81 - lat) * 0.58;
  return MONTH_LABELS.map((label, index) => {
    const peakSunHours = BASE_IRRADIATION[index] * irradianceScale;
    return {
      monthIndex: index,
      label,
      days: DAYS_IN_MONTH[index],
      irradiationKwhM2: peakSunHours * DAYS_IN_MONTH[index],
      peakSunHours,
      tMaxC: BASE_TMAX[index] + tempShift,
      tMinC: BASE_TMIN[index] + tempShift,
    };
  });
}

function regionalCurrent(lat: number): CurrentWeather {
  const monthIndex = new Date().getMonth();
  const months = regionalMonths(lat);
  const profile = months[monthIndex];
  return {
    temperatureC: Number(((profile.tMaxC + profile.tMinC) / 2 - 1.6).toFixed(1)),
    humidityPct: 46,
    windKph: 13.4,
    cloudCoverPct: monthIndex >= 6 && monthIndex <= 8 ? 62 : 18,
    weatherCode: monthIndex >= 6 && monthIndex <= 8 ? 3 : 1,
    skyLabel: monthIndex >= 6 && monthIndex <= 8 ? 'Overcast' : 'Mainly clear',
    pm25: 48,
    europeanAqi: 74,
    observedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Open-Meteo payload shapes                                           */
/* ------------------------------------------------------------------ */

interface OpenMeteoCurrentResponse {
  timezone?: string;
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    weather_code?: number;
    cloud_cover?: number;
  };
}

interface OpenMeteoAirResponse {
  current?: {
    time?: string;
    pm2_5?: number;
    european_aqi?: number;
    dust?: number;
  };
}

interface OpenMeteoArchiveResponse {
  timezone?: string;
  daily?: {
    time?: string[];
    shortwave_radiation_sum?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
  };
}

interface NasaPowerResponse {
  properties?: {
    parameter?: Record<string, Record<string, number>>;
  };
}

const MJ_TO_KWH = 1 / 3.6;

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Archive data lags ~5 days behind today; clamp so requests never 400. */
function archiveWindow(range: DateRange): { start: string; end: string } {
  const today = new Date();
  const maxEnd = new Date(today.getTime() - 6 * 24 * 3600 * 1000);
  const parsedEnd = new Date(`${range.end}T00:00:00Z`);
  const end = Number.isNaN(parsedEnd.getTime()) || parsedEnd > maxEnd ? maxEnd : parsedEnd;
  const parsedStart = new Date(`${range.start}T00:00:00Z`);
  const fallbackStart = new Date(end.getTime() - 365 * 24 * 3600 * 1000);
  const start = Number.isNaN(parsedStart.getTime()) || parsedStart >= end ? fallbackStart : parsedStart;
  return { start: isoDate(start), end: isoDate(end) };
}

function aggregateArchive(daily: NonNullable<OpenMeteoArchiveResponse['daily']>, lat: number): MonthProfile[] {
  const times = daily.time ?? [];
  const radiation = daily.shortwave_radiation_sum ?? [];
  const tMax = daily.temperature_2m_max ?? [];
  const tMin = daily.temperature_2m_min ?? [];

  const sumRad = new Array<number>(12).fill(0);
  const sumMax = new Array<number>(12).fill(0);
  const sumMin = new Array<number>(12).fill(0);
  const counts = new Array<number>(12).fill(0);

  for (let i = 0; i < times.length; i += 1) {
    const month = Number(times[i]?.slice(5, 7)) - 1;
    if (!Number.isFinite(month) || month < 0 || month > 11) continue;
    const rad = radiation[i];
    const hi = tMax[i];
    const lo = tMin[i];
    if (rad === null || rad === undefined) continue;
    sumRad[month] += rad * MJ_TO_KWH;
    if (hi !== null && hi !== undefined) sumMax[month] += hi;
    if (lo !== null && lo !== undefined) sumMin[month] += lo;
    counts[month] += 1;
  }

  return MONTH_LABELS.map((label, index) => {
    const n = counts[index];
    if (n === 0) {
      const fallback = regionalMonths(lat)[index];
      return { ...fallback, label };
    }
    const avgDailyKwh = sumRad[index] / n;
    return {
      monthIndex: index,
      label,
      days: DAYS_IN_MONTH[index],
      irradiationKwhM2: avgDailyKwh * DAYS_IN_MONTH[index],
      peakSunHours: avgDailyKwh,
      tMaxC: sumMax[index] > 0 ? sumMax[index] / n : BASE_TMAX[index],
      tMinC: sumMin[index] > 0 ? sumMin[index] / n : BASE_TMIN[index],
    };
  });
}

function nasaMonths(parameters: Record<string, Record<string, number>>, lat: number): MonthProfile[] {
  const radiation = parameters.ALLSKY_SFC_SW_DWN ?? {};
  const tMax = parameters.T2M_MAX ?? {};
  const tMin = parameters.T2M_MIN ?? {};
  const regional = regionalMonths(lat);

  return MONTH_LABELS.map((label, index) => {
    const key = `2022${String(index + 1).padStart(2, '0')}`;
    const rad = radiation[key];
    const usable = typeof rad === 'number' && rad > 0.5 ? rad : regional[index].peakSunHours;
    const hi = typeof tMax[key] === 'number' ? (tMax[key] as number) : regional[index].tMaxC;
    const lo = typeof tMin[key] === 'number' ? (tMin[key] as number) : regional[index].tMinC;
    return {
      monthIndex: index,
      label,
      days: DAYS_IN_MONTH[index],
      irradiationKwhM2: usable * DAYS_IN_MONTH[index],
      peakSunHours: usable,
      tMaxC: hi,
      tMinC: lo,
    };
  });
}

function annualIrradiance(months: MonthProfile[]): number {
  return months.reduce((sum, m) => sum + m.irradiationKwhM2, 0);
}

/* ------------------------------------------------------------------ */
/* Cache                                                              */
/* ------------------------------------------------------------------ */

interface CacheEntry {
  data: ClimateDataset;
  expires: number;
}

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, CacheEntry>();

function cacheKey(lat: number, lng: number, range: DateRange): string {
  return `${lat.toFixed(3)}:${lng.toFixed(3)}:${range.start}:${range.end}`;
}

/* ------------------------------------------------------------------ */
/* Public API                                                         */
/* ------------------------------------------------------------------ */

export async function fetchCurrentWeather(lat: number, lng: number): Promise<CurrentWeather> {
  const weatherParams = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    current: 'temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,cloud_cover',
    timezone: 'auto',
  });
  const airParams = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lng.toFixed(4),
    current: 'pm2_5,european_aqi,dust',
    timezone: 'auto',
  });

  const [weather, air] = await Promise.allSettled([
    fetchJson<OpenMeteoCurrentResponse>(candidateUrls('forecast', `/v1/forecast?${weatherParams.toString()}`), 11000),
    fetchJson<OpenMeteoAirResponse>(candidateUrls('air', `/v1/air-quality?${airParams.toString()}`), 11000),
  ]);

  const fallback = regionalCurrent(lat);
  if (weather.status === 'rejected') throw weather.reason;

  const current = weather.value.current ?? {};
  const airCurrent = air.status === 'fulfilled' ? air.value.current ?? {} : {};
  const code = typeof current.weather_code === 'number' ? current.weather_code : fallback.weatherCode;
  const pm25 = typeof airCurrent.pm2_5 === 'number' ? airCurrent.pm2_5 : fallback.pm25;
  const aqi = typeof airCurrent.european_aqi === 'number' ? airCurrent.european_aqi : fallback.europeanAqi;

  return {
    temperatureC: typeof current.temperature_2m === 'number' ? current.temperature_2m : fallback.temperatureC,
    humidityPct:
      typeof current.relative_humidity_2m === 'number' ? current.relative_humidity_2m : fallback.humidityPct,
    windKph: typeof current.wind_speed_10m === 'number' ? current.wind_speed_10m : fallback.windKph,
    cloudCoverPct: typeof current.cloud_cover === 'number' ? current.cloud_cover : fallback.cloudCoverPct,
    weatherCode: code,
    skyLabel: skyLabelForWeatherCode(code),
    pm25,
    europeanAqi: aqi,
    observedAt: current.time ?? airCurrent.time ?? new Date().toISOString(),
  };
}

export async function fetchClimate(
  lat: number,
  lng: number,
  range: DateRange,
): Promise<ClimateDataset> {
  const key = cacheKey(lat, lng, range);
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) {
    return cached.data;
  }

  const current = await fetchCurrentWeather(lat, lng).catch(() => regionalCurrent(lat));
  const window = archiveWindow(range);

  let months: MonthProfile[] | null = null;
  let source: ClimateSource = 'open-meteo';
  let timezone = 'Asia/Karachi';

  try {
    const params = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lng.toFixed(4),
      start_date: window.start,
      end_date: window.end,
      daily: 'shortwave_radiation_sum,temperature_2m_max,temperature_2m_min',
      timezone: 'auto',
    });
    const archive = await fetchJson<OpenMeteoArchiveResponse>(
      candidateUrls('archive', `/v1/archive?${params.toString()}`),
      16000,
    );
    if (archive.daily?.time?.length) {
      months = aggregateArchive(archive.daily, lat);
      timezone = archive.timezone ?? timezone;
    }
  } catch {
    months = null;
  }

  if (!months) {
    try {
      const params = new URLSearchParams({
        parameters: 'ALLSKY_SFC_SW_DWN,T2M_MAX,T2M_MIN',
        community: 'RE',
        longitude: lng.toFixed(4),
        latitude: lat.toFixed(4),
        format: 'JSON',
        start: '2022',
        end: '2022',
      });
      const nasa = await fetchJson<NasaPowerResponse>(candidateUrls('nasa', `/api/temporal/monthly/point?${params.toString()}`), 20000);
      const parameters = nasa.properties?.parameter;
      if (parameters && parameters.ALLSKY_SFC_SW_DWN) {
        months = nasaMonths(parameters, lat);
        source = 'nasa-power';
      }
    } catch {
      months = null;
    }
  }

  if (!months) {
    months = regionalMonths(lat);
    source = 'regional-average';
  }

  const dataset: ClimateDataset = {
    source,
    latitude: lat,
    longitude: lng,
    timezone,
    months,
    current,
    annualIrradiationKwhM2: annualIrradiance(months),
    fetchedAt: new Date().toISOString(),
  };

  cache.set(key, { data: dataset, expires: Date.now() + CACHE_TTL_MS });
  return dataset;
}

export function clearClimateCache(): void {
  cache.clear();
}

/** Synchronous regional baseline so every site has instant numbers before live data lands. */
export function regionalClimate(lat: number, lng: number): ClimateDataset {
  const months = regionalMonths(lat);
  return {
    source: 'regional-average',
    latitude: lat,
    longitude: lng,
    timezone: 'Asia/Karachi',
    months,
    current: regionalCurrent(lat),
    annualIrradiationKwhM2: annualIrradiance(months),
    fetchedAt: new Date().toISOString(),
  };
}

interface NominatimItem {
  display_name?: string;
  lat?: string;
  lon?: string;
  type?: string;
}

export async function geocodeSearch(query: string, limit = 6): Promise<GeoSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const params = new URLSearchParams({
    q: trimmed,
    format: 'jsonv2',
    limit: String(limit),
    addressdetails: '0',
  });
  const results = await fetchJson<NominatimItem[]>(
    candidateUrls('nominatim', `/search?${params.toString()}`),
    12000,
  );
  return results
    .map((item) => ({
      displayName: item.display_name ?? 'Unknown place',
      lat: Number(item.lat),
      lng: Number(item.lon),
      type: item.type ?? 'place',
    }))
    .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
}

export function defaultDateRange(): DateRange {
  const end = new Date();
  const start = new Date();
  start.setMonth(start.getMonth() - 12);
  return { start: isoDate(start), end: isoDate(end) };
}
