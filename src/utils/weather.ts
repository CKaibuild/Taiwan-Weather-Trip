import type { SpotItem } from '../data/taiwanSpots';
import { getTaiwanHolidayInfo } from '../data/taiwanHolidays';

export type ForecastGranularity = '3h' | '12h';
export type PeriodPart = 'day' | 'night';
export type TimeOfDayBucket = 'morning' | 'afternoon' | 'evening' | 'day' | 'night';
export type RecommendationTier = 'sunny' | 'mixed' | 'rainy';

export interface ForecastSlot {
  startTime: string;
  endTime: string;
  label: string;
  temp: number | null;
  pop: number | null;
  wx: string;
}

export interface DayNightPeriod {
  startTime: string;
  endTime: string;
  minTemp: number | null;
  maxTemp: number | null;
  pop: number | null;
  wx: string;
}

export interface DayForecast {
  date: string;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  minTemp: number | null;
  maxTemp: number | null;
  maxPop: number | null;
  summaryWx: string;
  granularity: ForecastGranularity;
  slots?: ForecastSlot[];
  periods?: {
    day: DayNightPeriod | null;
    night: DayNightPeriod | null;
  };
}

export interface CityWeatherV2 {
  locationName: string;
  days: DayForecast[];
}

export interface WeatherDatasetV2 {
  updatedAt: string;
  source: string;
  totalCities: number;
  cities: Record<string, CityWeatherV2>;
}

export interface ActiveForecastSnapshot {
  date: string;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  granularity: ForecastGranularity;
  timeLabel: string;
  startTime: string;
  endTime: string;
  wx: string;
  pop: number | null;
  effectivePop: number;
  isPopEstimated: boolean;
  tempDisplay: string;
  minTemp: number | null;
  maxTemp: number | null;
  timeOfDay: TimeOfDayBucket;
}

export interface WeekendIndices {
  saturdayIndex: number | null;
  sundayIndex: number | null;
}

export interface HolidayBlockInfo {
  dayIndices: number[];
  startIndex: number | null;
  isLongWeekend: boolean;
  primaryLabel: string;
}

/**
 * Normalize Taiwan city names so "台" and "臺" always match
 * (e.g. "臺北市" -> "台北市", aligned with public/spots.json).
 */
export function normalizeCityName(cityName: string): string {
  return cityName.trim().replace(/臺/g, '台');
}

/**
 * Build a GitHub Pages-compatible URL for public/weather_v2.json.
 * Uses import.meta.env.BASE_URL when a non-root base path is configured,
 * and falls back to relative "./weather_v2.json" otherwise (compatible with vite base: './').
 */
export function getWeatherJsonUrl(): string {
  const baseUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.BASE_URL
      : './';
  if (baseUrl && baseUrl !== '/' && baseUrl !== './') {
    return `${baseUrl.replace(/\/+$/, '')}/weather_v2.json`;
  }
  return './weather_v2.json';
}

function parseNullableInt(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value);
  }
  if (typeof value === 'string') {
    const trimmed = value.trim().replace(/%$/, '');
    if (!trimmed || trimmed === '-' || trimmed === '--') {
      return null;
    }
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) {
      return Math.round(parsed);
    }
  }
  return null;
}

function parseNullablePop(value: unknown): number | null {
  const parsed = parseNullableInt(value);
  if (parsed === null) return null;
  return Math.max(0, Math.min(100, parsed));
}

function parseNonEmptyStr(value: unknown, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed && trimmed !== '-' ? trimmed : fallback;
}

function parseForecastSlot(raw: unknown): ForecastSlot | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const startTime = parseNonEmptyStr(record.startTime);
  const endTime = parseNonEmptyStr(record.endTime);
  const label = parseNonEmptyStr(record.label) || formatSlotLabelFromTimestamps(startTime, endTime);

  return {
    startTime,
    endTime,
    label,
    temp: parseNullableInt(record.temp),
    pop: parseNullablePop(record.pop),
    wx: parseNonEmptyStr(record.wx, '多雲'),
  };
}

function parseDayNightPeriod(raw: unknown): DayNightPeriod | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  return {
    startTime: parseNonEmptyStr(record.startTime),
    endTime: parseNonEmptyStr(record.endTime),
    minTemp: parseNullableInt(record.minTemp),
    maxTemp: parseNullableInt(record.maxTemp),
    pop: parseNullablePop(record.pop),
    wx: parseNonEmptyStr(record.wx, '多雲'),
  };
}

function parseDayForecast(raw: unknown): DayForecast | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const date = parseNonEmptyStr(record.date);
  if (!date) return null;

  const rawSlots = Array.isArray(record.slots)
    ? record.slots
        .map((item) => parseForecastSlot(item))
        .filter((item): item is ForecastSlot => item !== null)
    : [];

  const rawPeriodsObj =
    record.periods && typeof record.periods === 'object'
      ? (record.periods as Record<string, unknown>)
      : null;

  const dayPeriod = rawPeriodsObj ? parseDayNightPeriod(rawPeriodsObj.day) : null;
  const nightPeriod = rawPeriodsObj ? parseDayNightPeriod(rawPeriodsObj.night) : null;

  const granularity: ForecastGranularity =
    record.granularity === '3h' && rawSlots.length > 0 ? '3h' : '12h';

  const holidayInfo = getTaiwanHolidayInfo(
    date,
    typeof record.isWeekend === 'boolean' ? record.isWeekend : undefined
  );
  const rawHolidayName = parseNonEmptyStr(record.holidayName);
  const holidayName = rawHolidayName || holidayInfo.holidayName;
  const isHoliday =
    Boolean(record.isHoliday) || holidayInfo.isHoliday || holidayName !== null;

  const base: DayForecast = {
    date,
    weekday: parseNonEmptyStr(record.weekday),
    isWeekend: holidayInfo.isWeekend,
    isHoliday,
    holidayName,
    minTemp: parseNullableInt(record.minTemp),
    maxTemp: parseNullableInt(record.maxTemp),
    maxPop: parseNullablePop(record.maxPop),
    summaryWx: parseNonEmptyStr(record.summaryWx, '多雲'),
    granularity,
  };

  if (granularity === '3h') {
    base.slots = rawSlots;
  } else {
    base.periods = {
      day: dayPeriod,
      night: nightPeriod,
    };
  }

  return base;
}

function parseCityWeatherV2(key: string, raw: unknown): CityWeatherV2 | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.days)) return null;

  const days = record.days
    .map((item) => parseDayForecast(item))
    .filter((item): item is DayForecast => item !== null);

  if (days.length === 0) return null;

  return {
    locationName: normalizeCityName(
      parseNonEmptyStr(record.locationName, key)
    ),
    days,
  };
}

export async function fetchWeatherDataset(
  signal?: AbortSignal
): Promise<WeatherDatasetV2> {
  const response = await fetch(getWeatherJsonUrl(), {
    cache: 'no-cache',
    signal,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const raw: unknown = await response.json();
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid weather_v2 JSON payload');
  }

  const record = raw as Record<string, unknown>;
  if (!record.cities || typeof record.cities !== 'object') {
    throw new Error('Missing cities field in weather_v2 JSON');
  }

  const cities: Record<string, CityWeatherV2> = {};
  for (const [key, value] of Object.entries(
    record.cities as Record<string, unknown>
  )) {
    const parsed = parseCityWeatherV2(key, value);
    if (parsed) {
      cities[normalizeCityName(key)] = parsed;
    }
  }

  if (Object.keys(cities).length === 0) {
    throw new Error('No valid city weather records found');
  }

  return {
    updatedAt: parseNonEmptyStr(record.updatedAt),
    source: parseNonEmptyStr(
      record.source,
      '中央氣象署 F-D0047-089（3天逐3小時）＋ F-D0047-091（1週逐12小時）'
    ),
    totalCities: Object.keys(cities).length,
    cities,
  };
}

export function findCityWeather(
  dataset: WeatherDatasetV2 | null,
  cityName: string
): CityWeatherV2 | null {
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

/**
 * Estimate a fallback rain probability from weather description text when CWA
 * returns null/dash for days 4-7 12-hour PoP.
 */
export function estimatePopFromWx(wx: string): number {
  if (!wx) return 25;
  if (wx.includes('雷') || wx.includes('大雨') || wx.includes('豪雨')) return 75;
  if (wx.includes('雨')) return 60;
  if (wx.includes('陰')) return 35;
  if (wx.includes('多雲')) return 20;
  if (wx.includes('晴')) return 10;
  return 25;
}

export function getRecommendationTier(rainChance: number): RecommendationTier {
  if (rainChance >= 50) return 'rainy';
  if (rainChance < 30) return 'sunny';
  return 'mixed';
}

export function getDefaultSlotIndex(day: DayForecast, dayIndex: number): number {
  const slots = day.slots ?? [];
  if (slots.length === 0) return 0;
  if (dayIndex === 0) return 0;

  // Prefer daytime outing slot 09-12, fallback to 12-15 or first slot
  const morningIdx = slots.findIndex((s) => s.label === '09-12');
  if (morningIdx >= 0) return morningIdx;
  const noonIdx = slots.findIndex((s) => s.label === '12-15');
  if (noonIdx >= 0) return noonIdx;
  return 0;
}

export function getDefaultPeriodPart(day: DayForecast): PeriodPart {
  if (day.periods?.day) return 'day';
  if (day.periods?.night) return 'night';
  return 'day';
}

/**
 * Locate the nearest upcoming Saturday (and paired Sunday) within the 7-day timeline
 * for the "本週末" quick-select control.
 */
export function findWeekendDayIndices(days: DayForecast[]): WeekendIndices {
  if (days.length === 0) {
    return { saturdayIndex: null, sundayIndex: null };
  }

  const satIdx = days.findIndex(
    (d) => d.weekday === '週六' || (d.isWeekend && d.weekday.includes('六'))
  );

  if (satIdx >= 0) {
    const nextDay = days[satIdx + 1];
    const pairedSunIdx =
      nextDay && (nextDay.weekday === '週日' || nextDay.isWeekend)
        ? satIdx + 1
        : days.findIndex((d) => d.weekday === '週日');
    return {
      saturdayIndex: satIdx,
      sundayIndex: pairedSunIdx >= 0 ? pairedSunIdx : null,
    };
  }

  const sunIdx = days.findIndex(
    (d) => d.weekday === '週日' || d.isWeekend
  );
  return {
    saturdayIndex: null,
    sundayIndex: sunIdx >= 0 ? sunIdx : null,
  };
}

/**
 * Locate the nearest upcoming contiguous holiday block (including Taiwan national
 * holidays + adjacent weekend days, e.g. 1/1 Fri 元旦 + 1/2 Sat + 1/3 Sun)
 * for the quick-select button ("本週連假" / "本週休假" / "本週末").
 */
export function findUpcomingHolidayBlock(days: DayForecast[]): HolidayBlockInfo {
  if (days.length === 0) {
    return {
      dayIndices: [],
      startIndex: null,
      isLongWeekend: false,
      primaryLabel: '本週末',
    };
  }

  const firstHolidayIdx = days.findIndex((d) => d.isHoliday || d.isWeekend);
  if (firstHolidayIdx < 0) {
    return {
      dayIndices: [],
      startIndex: null,
      isLongWeekend: false,
      primaryLabel: '本週末',
    };
  }

  const block: number[] = [];
  for (let i = firstHolidayIdx; i < days.length; i += 1) {
    if (days[i].isHoliday || days[i].isWeekend) {
      block.push(i);
    } else {
      break;
    }
  }

  const hasNationalHoliday = block.some((i) => Boolean(days[i].holidayName));
  const isLongWeekend = block.length >= 3;
  const primaryLabel = isLongWeekend
    ? '本週連假'
    : hasNationalHoliday
      ? '本週休假'
      : '本週末';

  return {
    dayIndices: block,
    startIndex: block[0] ?? null,
    isLongWeekend,
    primaryLabel,
  };
}

function getSlotTimeOfDay(startTime: string, label: string): TimeOfDayBucket {
  const hourMatch = startTime.match(/[T ](\d{2}):/) ?? label.match(/^(\d{2})-/);
  const hour = hourMatch ? Number(hourMatch[1]) : 9;
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 21) return 'evening';
  return 'night';
}

export function formatTempRange(
  minTemp: number | null,
  maxTemp: number | null
): string {
  if (minTemp !== null && maxTemp !== null) {
    return minTemp === maxTemp ? `${minTemp}°C` : `${minTemp}–${maxTemp}°C`;
  }
  if (maxTemp !== null) return `${maxTemp}°C`;
  if (minTemp !== null) return `${minTemp}°C`;
  return '—';
}

export function getActiveForecastSnapshot(
  cityWeather: CityWeatherV2 | null,
  dayIndex: number,
  slotIndex: number,
  periodPart: PeriodPart
): ActiveForecastSnapshot | null {
  if (!cityWeather || cityWeather.days.length === 0) return null;

  const safeDayIdx = Math.max(0, Math.min(dayIndex, cityWeather.days.length - 1));
  const day = cityWeather.days[safeDayIdx];
  if (!day) return null;

  if (day.granularity === '3h' && day.slots && day.slots.length > 0) {
    const safeSlotIdx = Math.max(0, Math.min(slotIndex, day.slots.length - 1));
    const slot = day.slots[safeSlotIdx] ?? day.slots[0];
    const pop = slot.pop;
    const isPopEstimated = pop === null;
    const effectivePop = pop ?? estimatePopFromWx(slot.wx);

    return {
      date: day.date,
      weekday: day.weekday,
      isWeekend: day.isWeekend,
      isHoliday: day.isHoliday,
      holidayName: day.holidayName,
      granularity: '3h',
      timeLabel: slot.label,
      startTime: slot.startTime,
      endTime: slot.endTime,
      wx: slot.wx,
      pop,
      effectivePop,
      isPopEstimated,
      tempDisplay:
        slot.temp !== null
          ? `${slot.temp}°C`
          : formatTempRange(day.minTemp, day.maxTemp),
      minTemp: slot.temp ?? day.minTemp,
      maxTemp: slot.temp ?? day.maxTemp,
      timeOfDay: getSlotTimeOfDay(slot.startTime, slot.label),
    };
  }

  const chosenPeriod =
    periodPart === 'day'
      ? (day.periods?.day ?? day.periods?.night ?? null)
      : (day.periods?.night ?? day.periods?.day ?? null);
  const actualPart: PeriodPart =
    chosenPeriod && chosenPeriod === day.periods?.night && periodPart === 'day'
      ? 'night'
      : chosenPeriod && chosenPeriod === day.periods?.day && periodPart === 'night'
        ? 'day'
        : periodPart;

  const wx = chosenPeriod?.wx || day.summaryWx || '多雲';
  const pop = chosenPeriod ? chosenPeriod.pop : day.maxPop;
  const isPopEstimated = pop === null;
  const effectivePop = pop ?? estimatePopFromWx(wx);
  const minTemp = chosenPeriod?.minTemp ?? day.minTemp;
  const maxTemp = chosenPeriod?.maxTemp ?? day.maxTemp;

  return {
    date: day.date,
    weekday: day.weekday,
    isWeekend: day.isWeekend,
    isHoliday: day.isHoliday,
    holidayName: day.holidayName,
    granularity: '12h',
    timeLabel: actualPart === 'day' ? '白天 06-18' : '晚上 18-06',
    startTime: chosenPeriod?.startTime ?? '',
    endTime: chosenPeriod?.endTime ?? '',
    wx,
    pop,
    effectivePop,
    isPopEstimated,
    tempDisplay: formatTempRange(minTemp, maxTemp),
    minTemp,
    maxTemp,
    timeOfDay: actualPart === 'day' ? 'day' : 'night',
  };
}

/**
 * Score how well a spot's bestTime aligns with the selected forecast time slot
 * so time-appropriate spots surface first while keeping custom spots pinned at top.
 */
function getSpotTimeAffinity(bestTime: string, timeOfDay: TimeOfDayBucket): number {
  if (!bestTime) return 0;
  if (bestTime.includes('全天')) return 1;

  switch (timeOfDay) {
    case 'morning':
      return bestTime.includes('上午') || bestTime.includes('清晨') || bestTime.includes('早上')
        ? 2
        : 0;
    case 'afternoon':
      return bestTime.includes('午後') || bestTime.includes('下午') || bestTime.includes('白天')
        ? 2
        : 0;
    case 'evening':
      return bestTime.includes('傍晚') ||
        bestTime.includes('夕陽') ||
        bestTime.includes('黃昏') ||
        bestTime.includes('日落') ||
        bestTime.includes('夜')
        ? 2
        : 0;
    case 'night':
      return bestTime.includes('夜') || bestTime.includes('晚') || bestTime.includes('傍晚')
        ? 2
        : 0;
    case 'day':
      return bestTime.includes('上午') ||
        bestTime.includes('午後') ||
        bestTime.includes('下午') ||
        bestTime.includes('白天')
        ? 2
        : 0;
  }
}

/**
 * Sort spots for the chosen city according to rain probability and time-of-day slot.
 * Preserves user-created custom spots at the top, followed by time-aligned spots.
 */
export function sortSpotsForSlot(
  spots: SpotItem[],
  timeOfDay: TimeOfDayBucket
): SpotItem[] {
  return [...spots].sort((a, b) => {
    const customDiff = (b.isCustom ? 1 : 0) - (a.isCustom ? 1 : 0);
    if (customDiff !== 0) return customDiff;

    const scoreDiff =
      getSpotTimeAffinity(b.bestTime, timeOfDay) -
      getSpotTimeAffinity(a.bestTime, timeOfDay);
    return scoreDiff;
  });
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

function formatSlotLabelFromTimestamps(startTime: string, endTime: string): string {
  const start = extractDateParts(startTime);
  const end = extractDateParts(endTime);
  if (start && end) {
    return `${start.hour}-${end.hour}`;
  }
  return '時段';
}

/**
 * Format YYYY-MM-DD into concise "MM/DD" for date cards.
 */
export function formatShortDate(dateStr: string): string {
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return dateStr;
  return `${match[2]}/${match[3]}`;
}

/**
 * Format an ISO 8601 or CWA timestamp into concise Taiwan local label like "12/25 10:30".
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
 * Format the selected day & time slot into a clear summary label,
 * e.g. "12/25（週五）09-12" or "12/28（週一）白天 06-18".
 */
export function formatActiveForecastLabel(
  snapshot: ActiveForecastSnapshot | null
): string {
  if (!snapshot) return '';
  const dateShort = formatShortDate(snapshot.date);
  return `${dateShort}（${snapshot.weekday}）${snapshot.timeLabel}`;
}
