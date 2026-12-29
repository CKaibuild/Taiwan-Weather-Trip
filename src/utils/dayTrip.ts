import type { CityId, SpotItem } from '../data/taiwanSpots';
import type { FoodItem, FoodWeatherType } from './foods';
import {
  estimatePopFromWx,
  formatShortDate,
  formatTempRange,
  normalizeCityName,
  type DayForecast,
  type ForecastGranularity,
  type ForecastSlot,
} from './weather';

export type DayTripSlotKey = 'morning' | 'lunch' | 'afternoon' | 'dinner';

export interface DayTripStopWeather {
  timeWindow: string;
  granularity: ForecastGranularity;
  wx: string;
  pop: number | null;
  effectivePop: number;
  isPopEstimated: boolean;
  tempDisplay: string;
}

export interface DayTripEntry {
  id: string;
  kind: 'spot' | 'food';
  name: string;
  district: string;
  category: string;
  weatherType: FoodWeatherType; // 'indoor' | 'outdoor'
  description: string;
  subDetail: string;
  mapQuery: string;
}

export interface DayTripStop {
  key: DayTripSlotKey;
  title: string;
  timeRange: string;
  weather: DayTripStopWeather;
  strategyLabel: string;
  isRainProtected: boolean;
  entry: DayTripEntry | null;
  recommendedCandidates: DayTripEntry[];
  allCityCandidates: DayTripEntry[];
}

export interface DayTripPlan {
  cityId: CityId;
  cityName: string;
  date: string;
  weekday: string;
  isWeekend: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  stops: DayTripStop[];
}

const STOP_METADATA: Record<
  DayTripSlotKey,
  { title: string; timeRange: string; preferred3hLabels: string[]; preferred12hPart: 'day' | 'night' }
> = {
  morning: {
    title: '上午景點',
    timeRange: '09:00–12:00',
    preferred3hLabels: ['09-12', '06-09', '12-15'],
    preferred12hPart: 'day',
  },
  lunch: {
    title: '午餐美食',
    timeRange: '12:00–13:30',
    preferred3hLabels: ['12-15', '09-12', '15-18'],
    preferred12hPart: 'day',
  },
  afternoon: {
    title: '下午景點／躲雨咖啡',
    timeRange: '14:00–17:30',
    preferred3hLabels: ['15-18', '12-15', '18-21'],
    preferred12hPart: 'day',
  },
  dinner: {
    title: '晚餐／夜市',
    timeRange: '18:00–21:00',
    preferred3hLabels: ['18-21', '21-00', '15-18'],
    preferred12hPart: 'night',
  },
};

function spotToEntry(spot: SpotItem): DayTripEntry {
  return {
    id: `spot:${spot.id}`,
    kind: 'spot',
    name: spot.name,
    district: spot.district,
    category: spot.category,
    weatherType: spot.mode,
    description: spot.summary,
    subDetail: spot.transit,
    mapQuery: `${spot.cityName} ${spot.district} ${spot.name}`.trim(),
  };
}

function foodToEntry(food: FoodItem): DayTripEntry {
  return {
    id: `food:${food.id}`,
    kind: 'food',
    name: food.name,
    district: food.district,
    category: food.category,
    weatherType: food.weatherType,
    description: food.description,
    subDetail: food.weatherType === 'indoor' ? '室內座位／躲雨友善' : '在地人氣／夜市體驗',
    mapQuery: food.mapQuery,
  };
}

function findMatching3hSlot(
  slots: ForecastSlot[],
  preferredLabels: string[]
): ForecastSlot | null {
  for (const label of preferredLabels) {
    const found = slots.find((s) => s.label === label);
    if (found) return found;
  }
  return slots[0] ?? null;
}

/**
 * Resolve weather for one specific stop of the 4-slot day trip from weather_v2.json.
 * Uses fine 3h slots for days 1-3 and 12h day/night periods for days 4-7.
 */
export function resolveStopWeather(
  day: DayForecast | null,
  slotKey: DayTripSlotKey,
  fallbackRainChance: number
): DayTripStopWeather {
  const meta = STOP_METADATA[slotKey];

  if (!day) {
    return {
      timeWindow: meta.timeRange,
      granularity: '12h',
      wx: fallbackRainChance >= 50 ? '多雲短暫雨' : '多雲時晴',
      pop: fallbackRainChance,
      effectivePop: fallbackRainChance,
      isPopEstimated: false,
      tempDisplay: '—',
    };
  }

  if (day.granularity === '3h' && day.slots && day.slots.length > 0) {
    const slot = findMatching3hSlot(day.slots, meta.preferred3hLabels);
    if (slot) {
      const pop = slot.pop;
      const isPopEstimated = pop === null;
      const effectivePop = pop ?? estimatePopFromWx(slot.wx);
      return {
        timeWindow: `${slot.label} 時段`,
        granularity: '3h',
        wx: slot.wx,
        pop,
        effectivePop,
        isPopEstimated,
        tempDisplay:
          slot.temp !== null
            ? `${slot.temp}°C`
            : formatTempRange(day.minTemp, day.maxTemp),
      };
    }
  }

  const period =
    meta.preferred12hPart === 'day'
      ? (day.periods?.day ?? day.periods?.night ?? null)
      : (day.periods?.night ?? day.periods?.day ?? null);

  const wx = period?.wx || day.summaryWx || '多雲';
  const pop = period ? period.pop : day.maxPop;
  const isPopEstimated = pop === null;
  const effectivePop = pop ?? estimatePopFromWx(wx);

  return {
    timeWindow: meta.preferred12hPart === 'day' ? '白天 06-18' : '晚上 18-06',
    granularity: '12h',
    wx,
    pop,
    effectivePop,
    isPopEstimated,
    tempDisplay: formatTempRange(
      period?.minTemp ?? day.minTemp,
      period?.maxTemp ?? day.maxTemp
    ),
  };
}

function dedupeEntries(entries: DayTripEntry[]): DayTripEntry[] {
  const seen = new Set<string>();
  const result: DayTripEntry[] = [];
  for (const entry of entries) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      result.push(entry);
    }
  }
  return result;
}

function rotateList<T>(items: T[], offset: number): T[] {
  if (items.length <= 1 || offset === 0) return items;
  const shift = ((offset % items.length) + items.length) % items.length;
  return [...items.slice(shift), ...items.slice(0, shift)];
}

export interface BuildDayTripParams {
  cityId: CityId;
  cityName: string;
  day: DayForecast | null;
  spots: SpotItem[];
  foods: FoodItem[];
  fallbackRainChance: number;
  seedOffset?: number;
}

/**
 * Automatically assemble a weather-aware 4-stop Taiwan day trip:
 * Morning Spot -> Lunch Food -> Afternoon Spot / Rain-Shelter Cafe -> Dinner / Night Market.
 */
export function buildAutoDayTrip({
  cityId,
  cityName,
  day,
  spots,
  foods,
  fallbackRainChance,
  seedOffset = 0,
}: BuildDayTripParams): DayTripPlan {
  const normalizedCity = normalizeCityName(cityName);
  const citySpots = spots.filter(
    (s) => s.cityId === cityId || normalizeCityName(s.cityName) === normalizedCity
  );
  const cityFoods = foods.filter(
    (f) => normalizeCityName(f.city) === normalizedCity
  );

  const outdoorSpots = citySpots.filter((s) => s.mode === 'outdoor').map(spotToEntry);
  const indoorSpots = citySpots.filter((s) => s.mode === 'indoor').map(spotToEntry);

  const lunchIndoor = cityFoods
    .filter((f) => f.mealTime.includes('lunch') && f.weatherType === 'indoor')
    .map(foodToEntry);
  const lunchOutdoor = cityFoods
    .filter((f) => f.mealTime.includes('lunch') && f.weatherType === 'outdoor')
    .map(foodToEntry);
  const lunchAll = [...lunchIndoor, ...lunchOutdoor];

  const teaIndoor = cityFoods
    .filter((f) => f.mealTime.includes('afternoon_tea') && f.weatherType === 'indoor')
    .map(foodToEntry);
  const teaOutdoor = cityFoods
    .filter((f) => f.mealTime.includes('afternoon_tea') && f.weatherType === 'outdoor')
    .map(foodToEntry);

  const dinnerIndoor = cityFoods
    .filter((f) => f.mealTime.includes('dinner') && f.weatherType === 'indoor')
    .map(foodToEntry);
  const nightMarketFoods = cityFoods
    .filter((f) => f.mealTime.includes('night_market'))
    .map(foodToEntry);
  const dinnerOutdoor = cityFoods
    .filter(
      (f) =>
        (f.mealTime.includes('dinner') || f.mealTime.includes('night_market')) &&
        f.weatherType === 'outdoor'
    )
    .map(foodToEntry);

  const allSpotEntries = dedupeEntries([...outdoorSpots, ...indoorSpots]);
  const allFoodEntries = cityFoods.map(foodToEntry);
  const pickedIds = new Set<string>();

  const pickFirstUnused = (pool: DayTripEntry[]): DayTripEntry | null => {
    const unused = pool.find((item) => !pickedIds.has(item.id));
    const chosen = unused ?? pool[0] ?? null;
    if (chosen) {
      pickedIds.add(chosen.id);
    }
    return chosen;
  };

  // 1. Morning Spot (09:00–12:00)
  const morningWeather = resolveStopWeather(day, 'morning', fallbackRainChance);
  const morningRainy = morningWeather.effectivePop >= 50;
  const morningSunny = morningWeather.effectivePop < 30;
  const morningRecommended = rotateList(
    dedupeEntries(
      morningRainy
        ? [...indoorSpots, ...outdoorSpots]
        : [...outdoorSpots, ...indoorSpots]
    ),
    seedOffset
  );
  const morningEntry = pickFirstUnused(morningRecommended);

  // 2. Lunch Food (12:00–13:30)
  const lunchWeather = resolveStopWeather(day, 'lunch', fallbackRainChance);
  const lunchRainy = lunchWeather.effectivePop >= 50;
  const lunchSunny = lunchWeather.effectivePop < 30;
  const lunchRecommended = rotateList(
    dedupeEntries(
      lunchRainy
        ? [...lunchIndoor, ...allFoodEntries.filter((f) => f.weatherType === 'indoor'), ...lunchOutdoor]
        : [...lunchAll, ...allFoodEntries]
    ),
    seedOffset
  );
  const lunchEntry = pickFirstUnused(lunchRecommended);

  // 3. Afternoon Spot / Rain-Shelter Cafe (14:00–17:30)
  const afternoonWeather = resolveStopWeather(day, 'afternoon', fallbackRainChance);
  const afternoonRainy = afternoonWeather.effectivePop >= 50;
  const afternoonSunny = afternoonWeather.effectivePop < 30;

  // On rainy afternoons: interleave cozy indoor cafes & indoor spots (rain shelter!)
  // On sunny afternoons: prioritize outdoor scenic spots, with cafes available for swaps
  const interleavedRainyAfternoon: DayTripEntry[] = [];
  const rotatedTeaIndoor = rotateList(teaIndoor, seedOffset);
  const rotatedIndoorSpots = rotateList(
    indoorSpots.filter((s) => s.id !== morningEntry?.id),
    seedOffset
  );
  const maxLen = Math.max(rotatedTeaIndoor.length, rotatedIndoorSpots.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (rotatedTeaIndoor[i]) interleavedRainyAfternoon.push(rotatedTeaIndoor[i]);
    if (rotatedIndoorSpots[i]) interleavedRainyAfternoon.push(rotatedIndoorSpots[i]);
  }

  const afternoonRecommended = dedupeEntries(
    afternoonRainy
      ? [...interleavedRainyAfternoon, ...indoorSpots, ...teaOutdoor]
      : [
          ...rotateList(
            outdoorSpots.filter((s) => s.id !== morningEntry?.id),
            seedOffset
          ),
          ...rotatedTeaIndoor,
          ...teaOutdoor,
          ...indoorSpots,
        ]
  );
  const afternoonEntry = pickFirstUnused(afternoonRecommended);
  const afternoonAllCandidates = dedupeEntries([
    ...allSpotEntries,
    ...teaIndoor,
    ...teaOutdoor,
  ]);

  // 4. Dinner / Night Market (18:00–21:00)
  const dinnerWeather = resolveStopWeather(day, 'dinner', fallbackRainChance);
  const dinnerRainy = dinnerWeather.effectivePop >= 50;
  const dinnerSunny = dinnerWeather.effectivePop < 30;

  // Rainy (>= 50%): strictly indoor restaurants first (avoid open-air night markets!)
  // Sunny (< 30%): prioritize lively night markets & signature dinner spots
  const dinnerRecommended = rotateList(
    dedupeEntries(
      dinnerRainy
        ? [
            ...dinnerIndoor.filter((f) => f.id !== lunchEntry?.id),
            ...allFoodEntries.filter((f) => f.weatherType === 'indoor'),
          ]
        : dinnerSunny
          ? [
              ...nightMarketFoods,
              ...dinnerOutdoor,
              ...dinnerIndoor.filter((f) => f.id !== lunchEntry?.id),
              ...allFoodEntries,
            ]
          : [
              ...dinnerIndoor.filter((f) => f.id !== lunchEntry?.id),
              ...nightMarketFoods,
              ...allFoodEntries,
            ]
    ),
    seedOffset
  );
  const dinnerEntry = pickFirstUnused(dinnerRecommended);

  const stops: DayTripStop[] = [
    {
      key: 'morning',
      title: STOP_METADATA.morning.title,
      timeRange: STOP_METADATA.morning.timeRange,
      weather: morningWeather,
      strategyLabel: morningRainy
        ? '雨備模式 · 優先室內展館景點'
        : morningSunny
          ? '晴朗首選 · 優先戶外風景'
          : '多雲備傘 · 戶外景點為主',
      isRainProtected: morningRainy,
      entry: morningEntry,
      recommendedCandidates: morningRecommended,
      allCityCandidates: allSpotEntries,
    },
    {
      key: 'lunch',
      title: STOP_METADATA.lunch.title,
      timeRange: STOP_METADATA.lunch.timeRange,
      weather: lunchWeather,
      strategyLabel: lunchRainy
        ? '雨天躲雨 · 優先室內餐廳小吃'
        : lunchSunny
          ? '好天氣 · 人氣在地午餐'
          : '彈性用餐 · 室內名店優先',
      isRainProtected: lunchRainy,
      entry: lunchEntry,
      recommendedCandidates: lunchRecommended,
      allCityCandidates: allFoodEntries,
    },
    {
      key: 'afternoon',
      title: STOP_METADATA.afternoon.title,
      timeRange: STOP_METADATA.afternoon.timeRange,
      weather: afternoonWeather,
      strategyLabel: afternoonRainy
        ? '午後雨備 · 躲雨咖啡／室內館所'
        : afternoonSunny
          ? '晴空漫步 · 戶外景觀優先'
          : '多雲午後 · 景點與咖啡彈性選',
      isRainProtected: afternoonRainy,
      entry: afternoonEntry,
      recommendedCandidates: afternoonRecommended,
      allCityCandidates: afternoonAllCandidates,
    },
    {
      key: 'dinner',
      title: STOP_METADATA.dinner.title,
      timeRange: STOP_METADATA.dinner.timeRange,
      weather: dinnerWeather,
      strategyLabel: dinnerRainy
        ? '避開露天夜市 · 自動排室內晚餐'
        : dinnerSunny
          ? '夜晚晴朗 · 推薦人氣夜市小吃'
          : '多雲夜晚 · 室內餐廳／夜市皆宜',
      isRainProtected: dinnerRainy,
      entry: dinnerEntry,
      recommendedCandidates: dinnerRecommended,
      allCityCandidates: allFoodEntries,
    },
  ];

  return {
    cityId,
    cityName: normalizedCity,
    date: day?.date ?? '',
    weekday: day?.weekday ?? '',
    isWeekend: day?.isWeekend ?? false,
    isHoliday: day?.isHoliday ?? (day?.isWeekend ?? false),
    holidayName: day?.holidayName ?? null,
    stops,
  };
}

/**
 * Pick the next non-repeating candidate from the stop's candidate pool ("換一個").
 */
export function pickNextCandidate(
  candidates: DayTripEntry[],
  currentId: string | null,
  excludedIds: Set<string>
): DayTripEntry | null {
  if (candidates.length === 0) return null;

  const currentIdx = currentId
    ? candidates.findIndex((item) => item.id === currentId)
    : -1;

  for (let step = 1; step <= candidates.length; step += 1) {
    const nextIdx = (currentIdx + step) % candidates.length;
    const candidate = candidates[nextIdx];
    if (candidate.id !== currentId && !excludedIds.has(candidate.id)) {
      return candidate;
    }
  }

  // Fallback if all other candidates are used elsewhere: still cycle past currentId if possible
  for (let step = 1; step <= candidates.length; step += 1) {
    const nextIdx = (currentIdx + step) % candidates.length;
    const candidate = candidates[nextIdx];
    if (candidate.id !== currentId) {
      return candidate;
    }
  }

  return candidates[0] ?? null;
}

const SLOT_SHORT_LABELS: Record<DayTripSlotKey, string> = {
  morning: '上午',
  lunch: '午餐',
  afternoon: '下午',
  dinner: '晚餐',
};

/**
 * Format the 4-stop itinerary into a clean, LINE-friendly Traditional Chinese
 * plain-text summary with zero verbose URLs.
 */
export function formatDayTripShareText(plan: DayTripPlan): string {
  const holidaySuffix = plan.holidayName ? `・${plan.holidayName}` : '';
  const dateLabel = plan.date
    ? `${formatShortDate(plan.date)}（${plan.weekday}${holidaySuffix}）`
    : '精選一日遊';

  const pops = plan.stops.map((s) => s.weather.pop ?? s.weather.effectivePop);
  const maxPop = pops.length > 0 ? Math.max(...pops) : 0;
  const representativeWx = plan.stops[0]?.weather.wx || '多雲';
  const weatherModeTag = maxPop >= 50 ? '雨備優先' : maxPop < 30 ? '晴朗戶外' : '晴雨彈性';

  const lines: string[] = [
    `【晴雨台灣｜${plan.cityName} ${dateLabel} 一日遊】`,
    `天氣摘要：${representativeWx}｜最高降雨機率 ${maxPop}%（${weatherModeTag}）`,
    '',
  ];

  for (const stop of plan.stops) {
    const shortSlot = SLOT_SHORT_LABELS[stop.key];
    if (stop.entry) {
      const districtPart = stop.entry.district ? `（${stop.entry.district}）` : '';
      const modeTag = stop.entry.weatherType === 'indoor' ? '室內' : '戶外';
      lines.push(
        `・${shortSlot} ${stop.timeRange}：${stop.entry.name}${districtPart}｜${modeTag}`
      );
    } else {
      lines.push(`・${shortSlot} ${stop.timeRange}：尚未安排`);
    }
  }

  lines.push('');
  lines.push('— 晴雨台灣 v2.0 依氣象預報智慧排程');
  return lines.join('\n').trim();
}
