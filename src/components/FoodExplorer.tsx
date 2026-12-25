import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CloudRain,
  ExternalLink,
  MapPin,
  RefreshCw,
  Sun,
  Umbrella,
  Utensils,
} from 'lucide-react';
import {
  MEAL_TIME_FILTERS,
  MEAL_TIME_LABELS,
  buildGoogleMapsSearchUrl,
  filterAndSortFoods,
  type FoodItem,
  type MealTime,
} from '../utils/foods';
import type { ActiveForecastSnapshot } from '../utils/weather';

interface FoodExplorerProps {
  cityName: string;
  foods: FoodItem[];
  foodsStatus: 'loading' | 'ready' | 'error';
  rainChance: number;
  isRainyMode: boolean;
  activeSnapshot: ActiveForecastSnapshot | null;
  formattedForecastPeriod: string;
  onRetryFoodsFetch: () => void;
}

export function FoodExplorer({
  cityName,
  foods,
  foodsStatus,
  rainChance,
  isRainyMode,
  activeSnapshot,
  formattedForecastPeriod,
  onRetryFoodsFetch,
}: FoodExplorerProps) {
  const [selectedMealTime, setSelectedMealTime] = useState<'all' | MealTime>('all');
  const [manualIndoorFirst, setManualIndoorFirst] = useState<boolean>(rainChance >= 50);

  // Auto-sync the "雨天優先（室內）" toggle when crossing the 50% rain threshold
  useEffect(() => {
    setManualIndoorFirst(rainChance >= 50);
  }, [rainChance >= 50]);

  const effectiveIndoorFirst = manualIndoorFirst || rainChance >= 50;

  const visibleFoods = useMemo(
    () =>
      filterAndSortFoods(foods, {
        cityName,
        mealTime: selectedMealTime,
        rainChance,
        indoorFirst: manualIndoorFirst,
      }),
    [foods, cityName, selectedMealTime, rainChance, manualIndoorFirst]
  );

  const indoorCount = useMemo(
    () => visibleFoods.filter((f) => f.weatherType === 'indoor').length,
    [visibleFoods]
  );

  return (
    <section id="foods" className="scroll-mt-24">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-5 md:flex-row md:items-end">
        <div>
          <p
            className={`inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold tracking-wide ${
              isRainyMode ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
            }`}
          >
            <Utensils className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {rainChance >= 50
                ? `降雨機率 ${rainChance}%（≥ 50%）· 已自動將室內躲雨美食置頂`
                : effectiveIndoorFirst
                  ? '已開啟雨天優先 · 室內座位美食置頂顯示'
                  : `降雨機率 ${rainChance}% · 在地小吃、咖啡廳與人氣夜市全收錄`}
            </span>
            {formattedForecastPeriod && (
              <span className="font-normal text-slate-400">
                · 連動 {formattedForecastPeriod}
              </span>
            )}
          </p>
          <h2 className="mt-1.5 font-serif text-2xl font-bold text-slate-900 sm:text-3xl">
            {cityName}・在地美食推薦
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            依餐期挑選早午餐、正餐小吃、躲雨咖啡廳或夜晚夜市，一鍵開啟 Google 地圖導航。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
          <button
            type="button"
            role="switch"
            aria-checked={effectiveIndoorFirst}
            onClick={() => setManualIndoorFirst((prev) => !prev)}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              effectiveIndoorFirst
                ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white focus-visible:ring-[#3B5B8C]'
                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-[#0F766E]'
            }`}
          >
            <Umbrella className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>雨天優先（室內）</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                effectiveIndoorFirst
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {effectiveIndoorFirst ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>
      </div>

      {/* Meal Time Filter Chips */}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="依餐期篩選美食"
          className="no-scrollbar -mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          {MEAL_TIME_FILTERS.map((filter) => {
            const isActive = selectedMealTime === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedMealTime(filter.id)}
                className={`min-h-[38px] rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                  isActive
                    ? isRainyMode
                      ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white focus-visible:ring-[#3B5B8C]'
                      : 'border-[#0F766E] bg-[#0F766E] text-white focus-visible:ring-[#0F766E]'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 focus-visible:ring-[#0F766E]'
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 tabular-nums shrink-0">
          共 {visibleFoods.length} 間美食（室內躲雨友善 {indoorCount} 間）
          {activeSnapshot ? ` · ${activeSnapshot.wx}` : ''}
        </p>
      </div>

      {foodsStatus === 'error' && (
        <div
          role="status"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/75 px-4 py-3 text-sm text-amber-900"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>暫時無法載入美食資料庫，請稍後重試。</span>
          </div>
          <button
            type="button"
            onClick={onRetryFoodsFetch}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>重新載入</span>
          </button>
        </div>
      )}

      {foodsStatus === 'loading' && visibleFoods.length === 0 ? (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3"
            >
              <div className="h-4 w-1/3 animate-pulse rounded bg-slate-100" />
              <div className="h-5 w-2/3 animate-pulse rounded bg-slate-100" />
              <div className="h-10 w-full animate-pulse rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : visibleFoods.length > 0 ? (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {visibleFoods.map((food) => {
            const isIndoor = food.weatherType === 'indoor';
            const highlightRainFriendly = isIndoor && effectiveIndoorFirst;

            return (
              <article
                key={food.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(15,23,42,0.18)] ${
                  highlightRainFriendly
                    ? 'border-[#3B5B8C]/30 shadow-[0_6px_18px_-12px_rgba(59,91,140,0.22)]'
                    : 'border-slate-200/85 shadow-[0_4px_14px_-10px_rgba(15,23,42,0.08)]'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        isIndoor
                          ? 'bg-[#3B5B8C]/10 text-[#3B5B8C]'
                          : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                      }`}
                    >
                      {isIndoor ? (
                        <>
                          <CloudRain className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>{rainChance >= 50 ? '雨天友善 · 室內座位' : '室內冷氣／躲雨友善'}</span>
                        </>
                      ) : (
                        <>
                          <Sun className="h-3 w-3 shrink-0 text-amber-500" aria-hidden="true" />
                          <span>露天夜市／戶外人氣</span>
                        </>
                      )}
                    </span>

                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {food.category}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-semibold leading-snug text-slate-900">
                    {food.name}
                  </h3>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {food.city} {food.district}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {food.mealTime.map((meal) => (
                        <span
                          key={meal}
                          className="rounded bg-slate-100/90 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
                        >
                          {MEAL_TIME_LABELS[meal]}
                        </span>
                      ))}
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {food.description}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3.5">
                  <a
                    href={buildGoogleMapsSearchUrl(food.mapQuery)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                      isRainyMode
                        ? 'border-[#3B5B8C]/25 bg-[#3B5B8C]/8 text-[#2E4973] hover:bg-[#3B5B8C]/15 focus-visible:ring-[#3B5B8C]'
                        : 'border-[#0F766E]/25 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/15 focus-visible:ring-[#0F766E]'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>開啟 Google 地圖</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-75" aria-hidden="true" />
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white/80 px-6 py-12 text-center">
          <p className="text-sm font-medium text-slate-700">
            目前{cityName}在「{MEAL_TIME_FILTERS.find((f) => f.id === selectedMealTime)?.label}」分類下暫無美食
          </p>
          <button
            type="button"
            onClick={() => setSelectedMealTime('all')}
            className="mt-3 inline-flex min-h-[38px] items-center rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            檢視全部餐期美食
          </button>
        </div>
      )}
    </section>
  );
}
