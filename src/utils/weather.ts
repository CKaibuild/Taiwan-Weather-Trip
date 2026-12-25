export interface ForecastPeriod {
  startTime: string;
  endTime: string;
  wx: string;
  pop: number;
  minT: number;
  maxT: number;
}

export interface CityWeather {
  locationName: string;
  wx: string;
  pop: number;
  minT: number;
  maxT: number;
  startTime: string;
  endTime: string;
  updatedAt: string;
  periods: ForecastPeriod[];
}

export interface WeatherDataset {
  updatedAt: string;
  source: string;
  totalCities: number;
  cities: Record<string, CityWeather>;
}

/**
 * Normalize Taiwan city names so "台" and "臺" always match
 * (e.g. "台北市" -> "臺北市").
 */
export function normalizeCityName(cityName: string): string {
  return cityName.trim().replace(/台/g, '臺');
}

/**
 * Build a GitHub Pages-compatible URL for public/weather.json.
 * Uses import.meta.env.BASE_URL when a non-root base path is configured,
 * and falls back to relative "./weather.json" otherwise.
 */
export function getWeatherJsonUrl(): string {
  const baseUrl = import.meta.env.BASE_URL;
  if (baseUrl && baseUrl !== '/' && baseUrl !== './') {
    return `${baseUrl.replace(/\/+$/, '')}/weather.json`;
  }
  return './weather.json';
}

function parseFiniteInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.round(parsed);
    }
  }
  return null;
}

function parseForecastPeriod(raw: unknown): ForecastPeriod | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const wx = typeof record.wx === 'string' ? record.wx.trim() : '';
  const pop = parseFiniteInt(record.pop);
  const minT = parseFiniteInt(record.minT);
  const maxT = parseFiniteInt(record.maxT);

  if (!wx || pop === null || minT === null || maxT === null) {
    return null;
  }

  return {
    startTime: typeof record.startTime === 'string' ? record.startTime : '',
    endTime: typeof record.endTime === 'string' ? record.endTime : '',
    wx,
    pop: Math.max(0, Math.min(100, pop)),
    minT,
    maxT,
  };
}

function parseCityWeather(key: string, raw: unknown): CityWeather | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  const rawPeriods = Array.isArray(record.periods)
    ? record.periods
        .map((item) => parseForecastPeriod(item))
        .filter((item): item is ForecastPeriod => item !== null)
    : [];

  const topLevelPeriod = parseForecastPeriod(record);
  const periods =
    rawPeriods.length > 0
      ? rawPeriods
      : topLevelPeriod
        ? [topLevelPeriod]
        : [];

  if (periods.length === 0) {
    return null;
  }

  const primary = topLevelPeriod ?? periods[0];

  return {
    locationName:
      typeof record.locationName === 'string' && record.locationName.trim()
        ? record.locationName.trim()
        : key,
    wx: primary.wx,
    pop: primary.pop,
    minT: primary.minT,
    maxT: primary.maxT,
    startTime: primary.startTime,
    endTime: primary.endTime,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    periods,
  };
}

/**
 * Safely retrieve the forecast period at periodIndex, clamping gracefully
 * to the available range (fallback to single period when periods has 1 item).
 */
export function getCityForecastPeriod(
  cityWeather: CityWeather | null,
  periodIndex: number
): ForecastPeriod | null {
  if (!cityWeather || cityWeather.periods.length === 0) return null;
  const safeIndex = Math.max(
    0,
    Math.min(periodIndex, cityWeather.periods.length - 1)
  );
  return cityWeather.periods[safeIndex] ?? cityWeather.periods[0];
}

export async function fetchWeatherDataset(
  signal?: AbortSignal
): Promise<WeatherDataset> {
  const response = await fetch(getWeatherJsonUrl(), {
    cache: 'no-cache',
    signal,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const raw: unknown = await response.json();
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid weather JSON payload');
  }

  const record = raw as Record<string, unknown>;
  if (!record.cities || typeof record.cities !== 'object') {
    throw new Error('Missing cities field in weather JSON');
  }

  const cities: Record<string, CityWeather> = {};
  for (const [key, value] of Object.entries(record.cities as Record<string, unknown>)) {
    const parsed = parseCityWeather(key, value);
    if (parsed) {
      cities[key] = parsed;
    }
  }

  if (Object.keys(cities).length === 0) {
    throw new Error('No valid city weather records found');
  }

  return {
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    source:
      typeof record.source === 'string'
        ? record.source
        : '中央氣象署 F-C0032-001 三十六小時天氣預報',
    totalCities: Object.keys(cities).length,
    cities,
  };
}

export function findCityWeather(
  dataset: WeatherDataset | null,
  cityName: string
): CityWeather | null {
  if (!dataset || !cityName) return null;

  const direct = dataset.cities[cityName];
  if (direct) return direct;

  const normalized = normalizeCityName(cityName);
  const byNormalizedKey = dataset.cities[normalized];
  if (byNormalizedKey) return byNormalizedKey;

  for (const [key, value] of Object.entries(dataset.cities)) {
    if (
      normalizeCityName(key) === normalized ||
      normalizeCityName(value.locationName) === normalized
    ) {
      return value;
    }
  }

  return null;
}

function extractDateParts(
  timestamp?: string
): { month: string; day: string; hour: string; minute: string } | null {
  if (!timestamp) return null;
  const isoMatch = timestamp.match(
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/
  );
  if (!isoMatch) return null;
  const [, , month, day, hour, minute] = isoMatch;
  return { month, day, hour, minute };
}

/**
 * Format an ISO 8601 or CWA timestamp (e.g. "2026-12-24T20:31:51+08:00"
 * or "2026-12-24 18:00:00") into a concise Taiwan local label like "12/24 20:31".
 */
export function formatUpdatedAt(timestamp?: string): string {
  if (!timestamp) return '';

  const parts = extractDateParts(timestamp);
  if (parts) {
    return `${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
  }

  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return timestamp;
  }

  try {
    return new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(parsed);
  } catch {
    return timestamp;
  }
}

/**
 * Format CWA forecast period start/end timestamps into "MM/DD HH:mm – MM/DD HH:mm".
 */
export function formatForecastPeriod(
  startTime?: string,
  endTime?: string
): string {
  const start = formatUpdatedAt(startTime);
  const end = formatUpdatedAt(endTime);
  if (start && end) {
    return `${start} – ${end}`;
  }
  return start || end;
}

/**
 * Format a compact, crystal-clear label for 3-period selector buttons,
 * e.g. "12/24 18:00–06:00" or "12/25 06:00–18:00".
 */
export function formatPeriodTabLabel(
  startTime?: string,
  endTime?: string
): string {
  const start = extractDateParts(startTime);
  const end = extractDateParts(endTime);
  if (start && end) {
    return `${start.month}/${start.day} ${start.hour}:${start.minute}–${end.hour}:${end.minute}`;
  }
  return formatForecastPeriod(startTime, endTime) || '預報時段';
}
