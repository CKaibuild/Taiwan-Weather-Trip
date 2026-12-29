import { CITIES, type CityId, type SpotItem } from '../data/taiwanSpots';
import { getTaiwanHolidayInfo } from '../data/taiwanHolidays';
import {
  buildAutoDayTrip,
  type DayTripEntry,
  type DayTripPlan,
  type DayTripSlotKey,
} from './dayTrip';
import type { FoodItem } from './foods';
import {
  estimatePopFromWx,
  findCityWeather,
  formatShortDate,
  formatTempRange,
  type DayForecast,
  type WeatherDatasetV2,
} from './weather';

export const MULTI_DAY_STORAGE_KEY = 'sunny-rainy-taiwan-multiday-v1';
export const MULTI_DAY_SCHEMA_VERSION = 1;
export const MIN_TRIP_DAYS = 2;
export const MAX_TRIP_DAYS = 5;

const VALID_CITY_IDS = new Set<CityId>(CITIES.map((c) => c.id));
const VALID_SLOT_KEYS = new Set<DayTripSlotKey>([
  'morning',
  'lunch',
  'afternoon',
  'dinner',
]);
const WEEKDAY_LABELS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

const CURATED_MULTI_DAY_ROUTES: Partial<Record<CityId, CityId[]>> = {
  taipei: ['taipei', 'new-taipei', 'yilan', 'hualien', 'taitung'],
  'new-taipei': ['new-taipei', 'keelung', 'yilan', 'hualien', 'taipei'],
  taichung: ['taichung', 'nantou', 'chiayi-city', 'tainan', 'kaohsiung'],
  nantou: ['nantou', 'taichung', 'changhua', 'chiayi-city', 'tainan'],
  tainan: ['tainan', 'kaohsiung', 'pingtung', 'chiayi-city', 'taichung'],
  kaohsiung: ['kaohsiung', 'pingtung', 'tainan', 'taitung', 'chiayi-city'],
  hualien: ['hualien', 'taitung', 'yilan', 'taipei', 'new-taipei'],
  yilan: ['yilan', 'hualien', 'taitung', 'new-taipei', 'taipei'],
};

export interface MultiDayDayConfig {
  cityId: CityId;
  seedOffset: number;
  overrides: Partial<Record<DayTripSlotKey, string>>;
}

export interface MultiDayTripState {
  schemaVersion: number;
  startDate: string;
  dayCount: number;
  days: MultiDayDayConfig[];
  updatedAt: string;
}

export interface MultiDayWeatherSummary {
  wx: string;
  tempRange: string;
  maxPop: number | null;
  effectiveMaxPop: number;
  isRainyDay: boolean;
  hasForecast: boolean;
}

export interface ResolvedMultiDayItem {
  dayNumber: number;
  dayIndex: number;
  date: string;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  cityId: CityId;
  cityName: string;
  config: MultiDayDayConfig;
  weatherSummary: MultiDayWeatherSummary;
  plan: DayTripPlan;
}

export interface MultiDayBackupPayload {
  schemaVersion: number;
  exportedAt: string;
  app: 'Taiwan-Weather-Trip';
  multiDayTrip: MultiDayTripState;
  savedSpotIds: string[];
}

export type ParseBackupResult =
  | { ok: true; data: MultiDayBackupPayload }
  | { ok: false; error: string };

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getSuggestedCitySequence(primaryCityId: CityId, count: number): CityId[] {
  const curated = CURATED_MULTI_DAY_ROUTES[primaryCityId];
  if (curated && curated.length >= count) {
    return curated.slice(0, count);
  }

  const startIdx = Math.max(
    0,
    CITIES.findIndex((c) => c.id === primaryCityId)
  );
  const result: CityId[] = [];
  for (let i = 0; i < count; i += 1) {
    result.push(CITIES[(startIdx + i) % CITIES.length].id);
  }
  return result;
}

function addDaysToIsoDate(isoDate: string, offsetDays: number): {
  date: string;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
} {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return {
      date: '',
      weekday: '',
      isWeekend: false,
      isHoliday: false,
      holidayName: null,
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month, day + offsetDays));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const dateStr = `${y}-${m}-${d}`;
  const wdIdx = dt.getUTCDay();
  const isWeekend = wdIdx === 0 || wdIdx === 6;
  const holidayInfo = getTaiwanHolidayInfo(dateStr, isWeekend);
  return {
    date: dateStr,
    weekday: WEEKDAY_LABELS[wdIdx],
    isWeekend,
    isHoliday: holidayInfo.isHoliday,
    holidayName: holidayInfo.holidayName,
  };
}

export function getAvailableForecastDates(
  weatherData: WeatherDatasetV2 | null
): {
  date: string;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
}[] {
  if (!weatherData) return [];
  const firstCity = Object.values(weatherData.cities)[0];
  if (!firstCity || firstCity.days.length === 0) return [];
  return firstCity.days.map((d) => {
    const holidayInfo = getTaiwanHolidayInfo(d.date, d.isWeekend);
    return {
      date: d.date,
      weekday: d.weekday,
      isWeekend: d.isWeekend,
      isHoliday: d.isHoliday || holidayInfo.isHoliday,
      holidayName: d.holidayName ?? holidayInfo.holidayName,
    };
  });
}

export function createDefaultMultiDayState(
  primaryCityId: CityId = 'taichung',
  startDate = '',
  dayCount = 3
): MultiDayTripState {
  const clampedCount = Math.max(MIN_TRIP_DAYS, Math.min(MAX_TRIP_DAYS, dayCount));
  const cities = getSuggestedCitySequence(primaryCityId, clampedCount);
  return {
    schemaVersion: MULTI_DAY_SCHEMA_VERSION,
    startDate,
    dayCount: clampedCount,
    days: cities.map((cityId) => ({
      cityId,
      seedOffset: 0,
      overrides: {},
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function updateMultiDayCount(
  state: MultiDayTripState,
  nextCount: number
): MultiDayTripState {
  const clamped = Math.max(MIN_TRIP_DAYS, Math.min(MAX_TRIP_DAYS, Math.round(nextCount)));
  if (clamped === state.dayCount && state.days.length === clamped) {
    return state;
  }

  const nextDays = state.days.slice(0, clamped);
  while (nextDays.length < clamped) {
    const lastCityId = nextDays[nextDays.length - 1]?.cityId ?? 'taichung';
    const lastIdx = Math.max(
      0,
      CITIES.findIndex((c) => c.id === lastCityId)
    );
    const nextCityId = CITIES[(lastIdx + 1) % CITIES.length].id;
    nextDays.push({
      cityId: nextCityId,
      seedOffset: 0,
      overrides: {},
    });
  }

  return {
    ...state,
    dayCount: clamped,
    days: nextDays,
    updatedAt: new Date().toISOString(),
  };
}

export function updateMultiDayStartDate(
  state: MultiDayTripState,
  nextStartDate: string
): MultiDayTripState {
  return {
    ...state,
    startDate: nextStartDate,
    updatedAt: new Date().toISOString(),
  };
}

export function updateMultiDayCity(
  state: MultiDayTripState,
  dayIndex: number,
  nextCityId: CityId
): MultiDayTripState {
  if (dayIndex < 0 || dayIndex >= state.days.length) return state;
  const nextDays = state.days.map((item, idx) =>
    idx === dayIndex
      ? {
          cityId: nextCityId,
          seedOffset: 0,
          overrides: {},
        }
      : item
  );
  return {
    ...state,
    days: nextDays,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Move/swap a day's city configuration up or down so users can easily align
 * outdoor-focused counties with sunnier forecast days.
 */
export function reorderMultiDayDays(
  state: MultiDayTripState,
  fromIndex: number,
  toIndex: number
): MultiDayTripState {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= state.days.length ||
    toIndex >= state.days.length ||
    fromIndex === toIndex
  ) {
    return state;
  }
  const nextDays = [...state.days];
  const [moved] = nextDays.splice(fromIndex, 1);
  nextDays.splice(toIndex, 0, moved);
  return {
    ...state,
    days: nextDays,
    updatedAt: new Date().toISOString(),
  };
}

export function regenerateAllMultiDayPlans(
  state: MultiDayTripState
): MultiDayTripState {
  return {
    ...state,
    days: state.days.map((item) => ({
      ...item,
      seedOffset: item.seedOffset + 1,
      overrides: {},
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function setMultiDayStopOverride(
  state: MultiDayTripState,
  dayIndex: number,
  slotKey: DayTripSlotKey,
  entryId: string
): MultiDayTripState {
  if (dayIndex < 0 || dayIndex >= state.days.length) return state;
  const nextDays = state.days.map((item, idx) =>
    idx === dayIndex
      ? {
          ...item,
          overrides: {
            ...item.overrides,
            [slotKey]: entryId,
          },
        }
      : item
  );
  return {
    ...state,
    days: nextDays,
    updatedAt: new Date().toISOString(),
  };
}

export interface ResolveMultiDayParams {
  state: MultiDayTripState;
  weatherData: WeatherDatasetV2 | null;
  spots: SpotItem[];
  foods: FoodItem[];
  fallbackRainChance: number;
}

/**
 * Resolve every day in the multi-day cross-city state against weather_v2.json
 * ("target date × day's chosen city"), building weather-matched 4-stop plans.
 */
export function resolveMultiDayPlans({
  state,
  weatherData,
  spots,
  foods,
  fallbackRainChance,
}: ResolveMultiDayParams): ResolvedMultiDayItem[] {
  const availableDates = getAvailableForecastDates(weatherData);
  const effectiveStartDate =
    state.startDate && /^\d{4}-\d{2}-\d{2}$/.test(state.startDate)
      ? state.startDate
      : (availableDates[0]?.date ?? '');

  return state.days.slice(0, state.dayCount).map((dayConfig, idx) => {
    const cityInfo = CITIES.find((c) => c.id === dayConfig.cityId) ?? CITIES[0];
    const computedCal = effectiveStartDate
      ? addDaysToIsoDate(effectiveStartDate, idx)
      : {
          date: '',
          weekday: '',
          isWeekend: false,
          isHoliday: false,
          holidayName: null,
        };

    const cityWeather = findCityWeather(weatherData, cityInfo.name);
    let matchedDay: DayForecast | null = null;
    if (cityWeather && computedCal.date) {
      matchedDay =
        cityWeather.days.find((d) => d.date === computedCal.date) ?? null;
    } else if (cityWeather && !computedCal.date) {
      matchedDay = cityWeather.days[idx] ?? null;
    }

    const basePlan = buildAutoDayTrip({
      cityId: cityInfo.id,
      cityName: cityInfo.name,
      day: matchedDay,
      spots,
      foods,
      fallbackRainChance:
        matchedDay?.maxPop ?? cityInfo.defaultRainChance ?? fallbackRainChance,
      seedOffset: dayConfig.seedOffset,
    });

    const resolvedStops = basePlan.stops.map((stop) => {
      const overrideId = dayConfig.overrides[stop.key];
      if (!overrideId) return stop;
      const foundOverride: DayTripEntry | undefined =
        stop.allCityCandidates.find((c) => c.id === overrideId) ??
        stop.recommendedCandidates.find((c) => c.id === overrideId);
      return foundOverride ? { ...stop, entry: foundOverride } : stop;
    });

    const effectiveDate = matchedDay?.date ?? computedCal.date;
    const effectiveIsWeekend = matchedDay?.isWeekend ?? computedCal.isWeekend;
    const holidayInfo = effectiveDate
      ? getTaiwanHolidayInfo(effectiveDate, effectiveIsWeekend)
      : { isHoliday: effectiveIsWeekend, holidayName: null };
    const effectiveHolidayName = matchedDay?.holidayName ?? holidayInfo.holidayName;
    const effectiveIsHoliday =
      matchedDay?.isHoliday ?? (effectiveIsWeekend || effectiveHolidayName !== null);

    const effectivePlan: DayTripPlan = {
      ...basePlan,
      date: effectiveDate,
      weekday: matchedDay?.weekday ?? computedCal.weekday,
      isWeekend: effectiveIsWeekend,
      isHoliday: effectiveIsHoliday,
      holidayName: effectiveHolidayName,
      stops: resolvedStops,
    };

    const stopEffectivePops = resolvedStops.map((s) => s.weather.effectivePop);
    const maxStopPop =
      stopEffectivePops.length > 0 ? Math.max(...stopEffectivePops) : fallbackRainChance;

    const wx = matchedDay?.summaryWx ?? resolvedStops[0]?.weather.wx ?? '多雲';
    const maxPop = matchedDay ? matchedDay.maxPop : null;
    const effectiveMaxPop =
      maxPop !== null
        ? maxPop
        : matchedDay
          ? Math.max(estimatePopFromWx(wx), maxStopPop)
          : cityInfo.defaultRainChance;

    const weatherSummary: MultiDayWeatherSummary = {
      wx,
      tempRange: matchedDay
        ? formatTempRange(matchedDay.minTemp, matchedDay.maxTemp)
        : '超出 7 天預報範圍',
      maxPop,
      effectiveMaxPop,
      isRainyDay: effectiveMaxPop >= 50,
      hasForecast: matchedDay !== null,
    };

    return {
      dayNumber: idx + 1,
      dayIndex: idx,
      date: effectivePlan.date,
      weekday: effectivePlan.weekday,
      isWeekend: effectivePlan.isWeekend,
      isHoliday: effectivePlan.isHoliday,
      holidayName: effectivePlan.holidayName,
      cityId: cityInfo.id,
      cityName: cityInfo.name,
      config: dayConfig,
      weatherSummary,
      plan: effectivePlan,
    };
  });
}

const SHORT_SLOT_NAMES: Record<DayTripSlotKey, string> = {
  morning: '上午',
  lunch: '午餐',
  afternoon: '下午',
  dinner: '晚餐',
};

/**
 * Format the multi-day cross-city itinerary into a clean LINE-friendly plain text
 * summary with zero http:// or https:// map URLs.
 */
export function formatMultiDayTripShareText(
  resolvedDays: ResolvedMultiDayItem[]
): string {
  if (resolvedDays.length === 0) return '';

  const firstDate = resolvedDays[0].date ? formatShortDate(resolvedDays[0].date) : '';
  const lastDate = resolvedDays[resolvedDays.length - 1].date
    ? formatShortDate(resolvedDays[resolvedDays.length - 1].date)
    : '';
  const dateRange =
    firstDate && lastDate ? `（${firstDate}–${lastDate}）` : '';
  const routeChain = resolvedDays.map((d) => d.cityName).join(' → ');

  const lines: string[] = [
    `【晴雨台灣｜${resolvedDays.length} 天跨區旅遊${dateRange}】`,
    `路線：${routeChain}`,
    '',
  ];

  for (const item of resolvedDays) {
    const holidaySuffix = item.holidayName ? `・${item.holidayName}` : '';
    const datePart = item.date
      ? `${formatShortDate(item.date)}（${item.weekday}${holidaySuffix}）`
      : '';
    const popPart =
      item.weatherSummary.maxPop !== null
        ? `降雨 ${item.weatherSummary.maxPop}%`
        : item.weatherSummary.hasForecast
          ? `推估 ${item.weatherSummary.effectiveMaxPop}%`
          : '待更新';
    const rainTag = item.weatherSummary.isRainyDay ? '｜雨備行程' : '';
    const weatherBracket = item.weatherSummary.hasForecast
      ? `（${item.weatherSummary.wx}・${item.weatherSummary.tempRange}・${popPart}${rainTag}）`
      : '（超出 7 天預報範圍）';

    lines.push(`Day ${item.dayNumber}｜${datePart}${item.cityName}${weatherBracket}`);

    for (const stop of item.plan.stops) {
      const shortSlot = SHORT_SLOT_NAMES[stop.key];
      if (stop.entry) {
        const districtPart = stop.entry.district ? `（${stop.entry.district}）` : '';
        const modeTag = stop.entry.weatherType === 'indoor' ? '室內' : '戶外';
        lines.push(`・${shortSlot}：${stop.entry.name}${districtPart}｜${modeTag}`);
      } else {
        lines.push(`・${shortSlot}：尚未安排`);
      }
    }
    lines.push('');
  }

  lines.push('— 晴雨台灣 v2.0 依氣象預報智慧排程');
  return lines.join('\n').trim();
}

/**
 * Defensive validator for persisted or imported MultiDayTripState.
 */
export function sanitizeMultiDayState(raw: unknown): MultiDayTripState | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;

  const schemaVersion = record.schemaVersion;
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion < 1 ||
    schemaVersion > MULTI_DAY_SCHEMA_VERSION
  ) {
    return null;
  }

  if (!Array.isArray(record.days) || record.days.length < MIN_TRIP_DAYS) {
    return null;
  }

  const sanitizedDays: MultiDayDayConfig[] = [];
  for (const rawDay of record.days.slice(0, MAX_TRIP_DAYS)) {
    if (!rawDay || typeof rawDay !== 'object') return null;
    const d = rawDay as Record<string, unknown>;
    if (typeof d.cityId !== 'string' || !VALID_CITY_IDS.has(d.cityId as CityId)) {
      return null;
    }

    const overrides: Partial<Record<DayTripSlotKey, string>> = {};
    if (d.overrides && typeof d.overrides === 'object') {
      for (const [k, v] of Object.entries(d.overrides as Record<string, unknown>)) {
        if (
          VALID_SLOT_KEYS.has(k as DayTripSlotKey) &&
          typeof v === 'string' &&
          v.trim().length > 0
        ) {
          overrides[k as DayTripSlotKey] = v.trim();
        }
      }
    }

    sanitizedDays.push({
      cityId: d.cityId as CityId,
      seedOffset:
        typeof d.seedOffset === 'number' && Number.isFinite(d.seedOffset)
          ? Math.max(0, Math.floor(d.seedOffset))
          : 0,
      overrides,
    });
  }

  if (sanitizedDays.length < MIN_TRIP_DAYS) return null;

  const rawStartDate =
    typeof record.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.startDate)
      ? record.startDate
      : '';

  const rawDayCount =
    typeof record.dayCount === 'number' && Number.isFinite(record.dayCount)
      ? Math.max(MIN_TRIP_DAYS, Math.min(MAX_TRIP_DAYS, Math.round(record.dayCount)))
      : sanitizedDays.length;

  const finalCount = Math.min(rawDayCount, sanitizedDays.length);

  return {
    schemaVersion: MULTI_DAY_SCHEMA_VERSION,
    startDate: rawStartDate,
    dayCount: finalCount,
    days: sanitizedDays.slice(0, finalCount),
    updatedAt:
      typeof record.updatedAt === 'string' && record.updatedAt.trim()
        ? record.updatedAt
        : new Date().toISOString(),
  };
}

export function loadMultiDayState(
  storage?: StorageLike
): MultiDayTripState | null {
  try {
    const store =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return null;
    const raw = store.getItem(MULTI_DAY_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeMultiDayState(parsed);
  } catch {
    return null;
  }
}

export function saveMultiDayState(
  state: MultiDayTripState,
  storage?: StorageLike
): boolean {
  try {
    const store =
      storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return false;
    store.setItem(MULTI_DAY_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function serializeTripBackup(
  multiDayTrip: MultiDayTripState,
  savedSpotIds: string[]
): string {
  const payload: MultiDayBackupPayload = {
    schemaVersion: MULTI_DAY_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: 'Taiwan-Weather-Trip',
    multiDayTrip,
    savedSpotIds: Array.from(
      new Set(savedSpotIds.filter((id) => typeof id === 'string' && id.trim().length > 0))
    ),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parse and validate an imported JSON backup file with clear error feedback.
 */
export function parseTripBackupJson(rawText: string): ParseBackupResult {
  if (!rawText || !rawText.trim()) {
    return { ok: false, error: '匯入檔案為空，請選擇有效的行程備份 JSON 檔。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: '檔案不是有效的 JSON 格式，請確認檔案未受損。' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: '備份檔格式錯誤：根節點必須為 JSON 物件。' };
  }

  const record = parsed as Record<string, unknown>;
  if (
    typeof record.schemaVersion !== 'number' ||
    !Number.isInteger(record.schemaVersion) ||
    record.schemaVersion < 1 ||
    record.schemaVersion > MULTI_DAY_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: `不支援的備份檔版本（schemaVersion 需為 1～${MULTI_DAY_SCHEMA_VERSION}）。`,
    };
  }

  // Support both full MultiDayBackupPayload and standalone MultiDayTripState
  const multiDayRaw = record.multiDayTrip ?? record;
  const sanitizedTrip = sanitizeMultiDayState(multiDayRaw);
  if (!sanitizedTrip) {
    return {
      ok: false,
      error: '找不到合法的多日跨區行程設定（需包含 2～5 天有效台灣縣市）。',
    };
  }

  const savedSpotIds = Array.isArray(record.savedSpotIds)
    ? Array.from(
        new Set(
          record.savedSpotIds.filter(
            (id): id is string => typeof id === 'string' && id.trim().length > 0
          )
        )
      )
    : [];

  return {
    ok: true,
    data: {
      schemaVersion: MULTI_DAY_SCHEMA_VERSION,
      exportedAt:
        typeof record.exportedAt === 'string'
          ? record.exportedAt
          : new Date().toISOString(),
      app: 'Taiwan-Weather-Trip',
      multiDayTrip: sanitizedTrip,
      savedSpotIds,
    },
  };
}
