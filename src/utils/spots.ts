import type { CityId, SpotItem, WeatherMode } from '../data/taiwanSpots';

export interface SpotsDataset {
  updatedAt: string;
  totalCities: number;
  totalSpots: number;
  spotsPerMode: number;
  realPhotoCount: number;
  spots: SpotItem[];
}

const VALID_MODES = new Set<WeatherMode>(['outdoor', 'indoor']);

/**
 * Check whether an image URL points to an external HTTP(S) real photograph.
 */
export function isExternalImageUrl(url: string | undefined | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^https?:\/\//i.test(url.trim());
}

/**
 * Build a GitHub Pages-compatible URL for public/spots.json.
 * Uses import.meta.env.BASE_URL when a non-root base path is configured,
 * and falls back to relative "./spots.json" otherwise.
 */
export function getSpotsJsonUrl(): string {
  const baseUrl = import.meta.env.BASE_URL;
  if (baseUrl && baseUrl !== '/') {
    return `${baseUrl.replace(/\/+$/, '')}/spots.json`;
  }
  return './spots.json';
}

/**
 * Resolve public static asset URLs safely for both dev root ("/")
 * and GitHub Pages subpaths (e.g. "/Taiwan-Weather-Trip/" or "./").
 * Also remaps legacy localStorage paths like "/src/assets/images/..."
 * or "src/assets/images/..." to "images/..." so existing custom spots never break.
 */
export function resolveAssetUrl(url: string): string {
  if (!url) return url;
  if (/^(https?:|data:|blob:)/i.test(url)) {
    return url;
  }

  let normalized = url.replace(/^\.?\//, '');
  if (normalized.startsWith('src/assets/images/')) {
    normalized = normalized.replace(/^src\/assets\//, '');
  }

  const baseUrl = import.meta.env.BASE_URL;
  if (baseUrl && baseUrl !== '/' && baseUrl !== './') {
    return `${baseUrl.replace(/\/+$/, '')}/${normalized}`;
  }
  return `./${normalized}`;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function parseSpotItem(raw: unknown): SpotItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;

  if (
    !isNonEmptyString(item.id) ||
    !isNonEmptyString(item.cityId) ||
    !isNonEmptyString(item.cityName) ||
    !isNonEmptyString(item.name) ||
    !VALID_MODES.has(item.mode as WeatherMode)
  ) {
    return null;
  }

  const mode = item.mode as WeatherMode;

  const parsed: SpotItem = {
    id: item.id.trim(),
    cityId: item.cityId.trim() as CityId,
    cityName: item.cityName.trim(),
    mode,
    name: item.name.trim(),
    district: isNonEmptyString(item.district) ? item.district.trim() : '精選區域',
    category: isNonEmptyString(item.category)
      ? item.category.trim()
      : mode === 'indoor'
        ? '室內景點'
        : '戶外景點',
    duration: isNonEmptyString(item.duration) ? item.duration.trim() : '1.5–2 小時',
    bestTime: isNonEmptyString(item.bestTime)
      ? item.bestTime.trim()
      : mode === 'indoor'
        ? '全天皆宜'
        : '上午或傍晚',
    summary: isNonEmptyString(item.summary) ? item.summary.trim() : '',
    highlight: isNonEmptyString(item.highlight) ? item.highlight.trim() : '',
    transit: isNonEmptyString(item.transit)
      ? item.transit.trim()
      : '建議依出發位置查詢大眾運輸或導航前往',
    weatherTip: isNonEmptyString(item.weatherTip)
      ? item.weatherTip.trim()
      : mode === 'indoor'
        ? '適合降雨機率高時安心造訪。'
        : '適合降雨機率低時出門走走。',
    nearbyFood: isNonEmptyString(item.nearbyFood)
      ? item.nearbyFood.trim()
      : '探索周邊在地小吃與咖啡館',
    imageUrl: isNonEmptyString(item.imageUrl) ? item.imageUrl.trim() : '',
    imageAlt: isNonEmptyString(item.imageAlt) ? item.imageAlt.trim() : item.name.trim(),
  };

  if (isNonEmptyString(item.fallbackImageUrl)) {
    parsed.fallbackImageUrl = item.fallbackImageUrl.trim();
  }
  if (isNonEmptyString(item.imageSource)) {
    parsed.imageSource = item.imageSource.trim();
  }
  if (typeof item.isCurated === 'boolean') {
    parsed.isCurated = item.isCurated;
  }

  return parsed;
}

export async function fetchSpotsDataset(
  signal?: AbortSignal
): Promise<SpotsDataset> {
  const response = await fetch(getSpotsJsonUrl(), {
    cache: 'no-cache',
    signal,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const raw: unknown = await response.json();
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid spots JSON payload');
  }

  const record = raw as Record<string, unknown>;
  if (!Array.isArray(record.spots)) {
    throw new Error('Missing spots array in spots JSON');
  }

  const spots = record.spots
    .map((item) => parseSpotItem(item))
    .filter((item): item is SpotItem => item !== null);

  if (spots.length === 0) {
    throw new Error('No valid spot records found');
  }

  const citySet = new Set(spots.map((s) => s.cityId));
  const computedRealPhotoCount = spots.filter((s) =>
    isExternalImageUrl(s.imageUrl)
  ).length;

  return {
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : '',
    totalCities: citySet.size,
    totalSpots: spots.length,
    spotsPerMode:
      typeof record.spotsPerMode === 'number' && Number.isFinite(record.spotsPerMode)
        ? record.spotsPerMode
        : 10,
    realPhotoCount:
      typeof record.realPhotoCount === 'number' &&
      Number.isFinite(record.realPhotoCount)
        ? record.realPhotoCount
        : computedRealPhotoCount,
    spots,
  };
}
