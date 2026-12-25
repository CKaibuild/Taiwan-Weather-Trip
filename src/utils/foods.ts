import { normalizeCityName } from './weather';

export type MealTime =
  | 'breakfast'
  | 'lunch'
  | 'afternoon_tea'
  | 'dinner'
  | 'night_market';

export type FoodWeatherType = 'indoor' | 'outdoor';

export interface FoodItem {
  id: string;
  name: string;
  city: string;
  district: string;
  mealTime: MealTime[];
  weatherType: FoodWeatherType;
  category: string;
  description: string;
  mapQuery: string;
}

export interface FoodsDataset {
  updatedAt: string;
  totalCities: number;
  totalFoods: number;
  foods: FoodItem[];
}

export const MEAL_TIME_LABELS: Record<MealTime, string> = {
  breakfast: '早午餐',
  lunch: '午餐',
  afternoon_tea: '下午茶',
  dinner: '晚餐',
  night_market: '夜市',
};

export const MEAL_TIME_FILTERS: { id: 'all' | MealTime; label: string }[] = [
  { id: 'all', label: '全部餐期' },
  { id: 'breakfast', label: '早午餐' },
  { id: 'lunch', label: '午餐' },
  { id: 'afternoon_tea', label: '下午茶' },
  { id: 'dinner', label: '晚餐' },
  { id: 'night_market', label: '夜市' },
];

const VALID_MEAL_TIMES = new Set<MealTime>([
  'breakfast',
  'lunch',
  'afternoon_tea',
  'dinner',
  'night_market',
]);

const VALID_WEATHER_TYPES = new Set<FoodWeatherType>(['indoor', 'outdoor']);

/**
 * Build a GitHub Pages-compatible URL for public/foods.json.
 * Compatible with vite.config.ts base: './'.
 */
export function getFoodsJsonUrl(): string {
  const baseUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.BASE_URL
      : './';
  if (baseUrl && baseUrl !== '/' && baseUrl !== './') {
    return `${baseUrl.replace(/\/+$/, '')}/foods.json`;
  }
  return './foods.json';
}

export function buildGoogleMapsSearchUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    query.trim()
  )}`;
}

function isNonEmptyStr(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function parseFoodItem(raw: unknown): FoodItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  if (
    !isNonEmptyStr(item.id) ||
    !isNonEmptyStr(item.name) ||
    !isNonEmptyStr(item.city) ||
    !VALID_WEATHER_TYPES.has(item.weatherType as FoodWeatherType)
  ) {
    return null;
  }

  const mealTime = Array.isArray(item.mealTime)
    ? item.mealTime.filter((tag): tag is MealTime =>
        VALID_MEAL_TIMES.has(tag as MealTime)
      )
    : [];

  if (mealTime.length === 0) {
    return null;
  }

  const city = normalizeCityName(item.city);
  const district = isNonEmptyStr(item.district) ? item.district.trim() : '';
  const name = item.name.trim();

  return {
    id: item.id.trim(),
    name,
    city,
    district,
    mealTime,
    weatherType: item.weatherType as FoodWeatherType,
    category: isNonEmptyStr(item.category) ? item.category.trim() : '在地美食',
    description: isNonEmptyStr(item.description) ? item.description.trim() : '',
    mapQuery: isNonEmptyStr(item.mapQuery)
      ? item.mapQuery.trim()
      : `${city} ${district} ${name}`.trim(),
  };
}

export async function fetchFoodsDataset(
  signal?: AbortSignal
): Promise<FoodsDataset> {
  const response = await fetch(getFoodsJsonUrl(), {
    cache: 'no-cache',
    signal,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const raw: unknown = await response.json();
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid foods JSON payload');
  }

  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.foods)) {
    throw new Error('Missing foods array in foods JSON');
  }

  const foods = record.foods
    .map((item) => parseFoodItem(item))
    .filter((item): item is FoodItem => item !== null);

  if (foods.length === 0) {
    throw new Error('No valid food records found');
  }

  const citySet = new Set(foods.map((f) => f.city));

  return {
    updatedAt: isNonEmptyStr(record.updatedAt) ? record.updatedAt.trim() : '',
    totalCities: citySet.size,
    totalFoods: foods.length,
    foods,
  };
}

export interface FoodFilterOptions {
  cityName: string;
  mealTime: 'all' | MealTime;
  rainChance: number;
  indoorFirst: boolean;
}

/**
 * Filter foods by city and mealTime, prioritizing indoor rain-friendly options
 * whenever rainChance >= 50% or indoorFirst is explicitly enabled.
 */
export function filterAndSortFoods(
  foods: FoodItem[],
  options: FoodFilterOptions
): FoodItem[] {
  const normalizedCity = normalizeCityName(options.cityName);
  const filtered = foods.filter((item) => {
    if (normalizeCityName(item.city) !== normalizedCity) return false;
    if (options.mealTime !== 'all' && !item.mealTime.includes(options.mealTime)) {
      return false;
    }
    return true;
  });

  const prioritizeIndoor = options.indoorFirst || options.rainChance >= 50;

  return [...filtered].sort((a, b) => {
    if (prioritizeIndoor) {
      const aScore = a.weatherType === 'indoor' ? 1 : 0;
      const bScore = b.weatherType === 'indoor' ? 1 : 0;
      if (bScore !== aScore) return bScore - aScore;
    }
    return 0;
  });
}
