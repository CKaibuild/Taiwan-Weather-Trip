import { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  Clock,
  CloudDrizzle,
  CloudRain,
  CloudSun,
  Coffee,
  Copy,
  ExternalLink,
  MapPin,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sun,
  Utensils,
} from 'lucide-react';
import type { CityId, SpotItem } from '../data/taiwanSpots';
import {
  buildAutoDayTrip,
  formatDayTripShareText,
  pickNextCandidate,
  type DayTripEntry,
  type DayTripPlan,
  type DayTripSlotKey,
} from '../utils/dayTrip';
import { buildGoogleMapsSearchUrl, type FoodItem } from '../utils/foods';
import { formatShortDate, type DayForecast } from '../utils/weather';

interface DayTripPlannerProps {
  cityId: CityId;
  cityName: string;
  selectedDay: DayForecast | null;
  spots: SpotItem[];
  foods: FoodItem[];
  fallbackRainChance: number;
  isRainyMode: boolean;
}

function renderSlotWeatherIcon(pop: number) {
  if (pop >= 70) {
    return <CloudRain className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" aria-hidden="true" />;
  }
  if (pop >= 50) {
    return <CloudDrizzle className="h-3.5 w-3.5 shrink-0 text-[#3B5B8C]" aria-hidden="true" />;
  }
  if (pop >= 30) {
    return <CloudSun className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />;
  }
  return <Sun className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />;
}

function renderStopTypeIcon(slotKey: DayTripSlotKey, kind: 'spot' | 'food') {
  if (slotKey === 'afternoon' && kind === 'food') {
    return <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
  if (kind === 'food') {
    return <Utensils className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
  return <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />;
}

export function DayTripPlanner({
  cityId,
  cityName,
  selectedDay,
  spots,
  foods,
  fallbackRainChance,
  isRainyMode,
}: DayTripPlannerProps) {
  const [seedOffset, setSeedOffset] = useState<number>(0);
  const [overrides, setOverrides] = useState<Partial<Record<DayTripSlotKey, DayTripEntry>>>({});
  const [openPickerSlot, setOpenPickerSlot] = useState<DayTripSlotKey | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);

  // Reset manual overrides whenever city or selected date changes
  useEffect(() => {
    setOverrides({});
    setOpenPickerSlot(null);
    setSeedOffset(0);
  }, [cityId, selectedDay?.date]);

  const basePlan = useMemo(
    () =>
      buildAutoDayTrip({
        cityId,
        cityName,
        day: selectedDay,
        spots,
        foods,
        fallbackRainChance,
        seedOffset,
      }),
    [cityId, cityName, selectedDay, spots, foods, fallbackRainChance, seedOffset]
  );

  const effectivePlan: DayTripPlan = useMemo(
    () => ({
      ...basePlan,
      stops: basePlan.stops.map((stop) => ({
        ...stop,
        entry: overrides[stop.key] ?? stop.entry,
      })),
    }),
    [basePlan, overrides]
  );

  const handleSwapNext = (slotKey: DayTripSlotKey) => {
    const targetStop = effectivePlan.stops.find((s) => s.key === slotKey);
    if (!targetStop) return;

    const otherUsedIds = new Set(
      effectivePlan.stops
        .filter((s) => s.key !== slotKey && s.entry)
        .map((s) => s.entry!.id)
    );

    const nextCandidate = pickNextCandidate(
      targetStop.recommendedCandidates,
      targetStop.entry?.id ?? null,
      otherUsedIds
    );
    if (nextCandidate) {
      setOverrides((prev) => ({ ...prev, [slotKey]: nextCandidate }));
    }
  };

  const handleManualPick = (slotKey: DayTripSlotKey, entry: DayTripEntry) => {
    setOverrides((prev) => ({ ...prev, [slotKey]: entry }));
    setOpenPickerSlot(null);
  };

  const handleRemixAll = () => {
    setOverrides({});
    setOpenPickerSlot(null);
    setSeedOffset((prev) => prev + 1);
  };

  const handleCopyItinerary = async () => {
    const text = formatDayTripShareText(effectivePlan);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2500);
    } catch {
      setCopiedNotice(false);
    }
  };

  const dateHeadline = selectedDay
    ? `${formatShortDate(selectedDay.date)}（${selectedDay.weekday}）`
    : '精選日期';

  return (
    <section id="day-trip" className="scroll-mt-24">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-5 md:flex-row md:items-end">
        <div>
          <p
            className={`inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold tracking-wide ${
              isRainyMode ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              連動上方 7 天日期軸 · {dateHeadline}
              {selectedDay?.holidayName
                ? `（${selectedDay.holidayName}・休假日）`
                : selectedDay?.isWeekend
                  ? '（週末）'
                  : ''}
            </span>
            <span className="font-normal text-slate-400">
              · {selectedDay?.granularity === '3h' ? '逐 3 小時精細配對' : '日夜趨勢智慧配對'}
            </span>
          </p>
          <h2 className="mt-1.5 font-serif text-2xl font-bold text-slate-900 sm:text-3xl">
            {cityName}・晴雨一日遊排程
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            依各時段降雨機率自動排定「上午景點 → 午餐美食 → 下午景點／躲雨咖啡 → 晚餐／夜市」，每站皆可一鍵輪換或手動指定。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
          <button
            type="button"
            onClick={handleRemixAll}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
          >
            <Shuffle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>整日換一組</span>
          </button>

          <button
            type="button"
            onClick={handleCopyItinerary}
            className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              copiedNotice
                ? 'bg-emerald-600 focus-visible:ring-emerald-600'
                : isRainyMode
                  ? 'bg-[#3B5B8C] hover:bg-[#2E4973] focus-visible:ring-[#3B5B8C]'
                  : 'bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]'
            }`}
          >
            {copiedNotice ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>已複製文字行程！</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>一鍵複製文字行程</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4-Stop Vertical Timeline */}
      <div className="mt-6 space-y-4">
        {effectivePlan.stops.map((stop, idx) => {
          const entry = stop.entry;
          const isPickerOpen = openPickerSlot === stop.key;
          const stopPop = stop.weather.pop;

          return (
            <div
              key={stop.key}
              className="relative flex gap-3 sm:gap-5"
            >
              {/* Step Indicator & Rail */}
              <div className="flex flex-col items-center pt-1 shrink-0">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 font-mono text-xs font-bold shadow-2xs ${
                    stop.isRainProtected
                      ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white'
                      : 'border-[#0F766E] bg-[#0F766E] text-white'
                  }`}
                >
                  0{idx + 1}
                </div>
                {idx < effectivePlan.stops.length - 1 && (
                  <div
                    aria-hidden="true"
                    className="mt-2 w-0.5 flex-1 rounded-full bg-slate-200/90"
                  />
                )}
              </div>

              {/* Stop Card */}
              <article className="min-w-0 flex-1 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_6px_20px_-14px_rgba(15,23,42,0.12)] sm:p-5">
                {/* Card Top Meta: Time + Per-Slot Weather + Strategy Badge */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-800 tabular-nums">
                      <Clock className="h-3 w-3 text-slate-500" aria-hidden="true" />
                      {stop.timeRange}
                    </span>
                    <span className="text-sm font-bold text-slate-900">
                      {stop.title}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-[#F8FAFB] px-2.5 py-1 font-medium text-slate-700 tabular-nums">
                      {renderSlotWeatherIcon(stop.weather.effectivePop)}
                      <span>{stop.weather.wx}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono">{stop.weather.tempDisplay}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span
                        className={`font-mono font-semibold ${
                          stop.weather.effectivePop >= 50
                            ? 'text-[#3B5B8C]'
                            : 'text-[#0F766E]'
                        }`}
                      >
                        {stopPop !== null ? `降雨 ${stopPop}%` : `推估 ${stop.weather.effectivePop}%`}
                      </span>
                    </span>

                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        stop.isRainProtected
                          ? 'bg-[#3B5B8C]/10 text-[#3B5B8C]'
                          : 'bg-[#0F766E]/10 text-[#0F766E]'
                      }`}
                    >
                      {stop.strategyLabel}
                    </span>
                  </div>
                </div>

                {/* Selected Item Details */}
                {entry ? (
                  <div className="mt-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              entry.weatherType === 'indoor'
                                ? 'bg-[#3B5B8C]/10 text-[#3B5B8C]'
                                : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                            }`}
                          >
                            {renderStopTypeIcon(stop.key, entry.kind)}
                            <span>
                              {entry.weatherType === 'indoor' ? '室內友善' : '戶外體驗'}
                            </span>
                          </span>
                          <span className="text-xs font-medium text-slate-500">
                            {entry.district} · {entry.category}
                          </span>
                        </div>

                        <h3 className="mt-2 text-lg font-bold text-slate-900">
                          {entry.name}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-slate-600">
                          {entry.description}
                        </p>
                        {entry.subDetail && (
                          <p className="mt-1.5 text-xs text-slate-500">
                            {entry.kind === 'spot' ? `交通：${entry.subDetail}` : entry.subDetail}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Action Row: 換一個 / 手動替換 / Google 地圖 */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleSwapNext(stop.key)}
                        disabled={stop.recommendedCandidates.length <= 1}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFB] px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-45 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                      >
                        <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>換一個</span>
                      </button>

                      <button
                        type="button"
                        aria-expanded={isPickerOpen}
                        onClick={() =>
                          setOpenPickerSlot((prev) =>
                            prev === stop.key ? null : stop.key
                          )
                        }
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                          isPickerOpen
                            ? 'border-slate-800 bg-slate-900 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>手動替換</span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 transition-transform ${
                            isPickerOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      <a
                        href={buildGoogleMapsSearchUrl(entry.mapQuery)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                          stop.isRainProtected
                            ? 'border-[#3B5B8C]/25 bg-[#3B5B8C]/8 text-[#2E4973] hover:bg-[#3B5B8C]/15 focus-visible:ring-[#3B5B8C]'
                            : 'border-[#0F766E]/25 bg-[#0F766E]/8 text-[#0F766E] hover:bg-[#0F766E]/15 focus-visible:ring-[#0F766E]'
                        }`}
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Google 地圖</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
                      </a>
                    </div>

                    {/* Inline Manual Replacement Picker */}
                    {isPickerOpen && (
                      <div className="mt-3.5 rounded-xl border border-slate-200 bg-[#F8FAFB] p-3">
                        <p className="text-[11px] font-semibold text-slate-500">
                          選擇要替換的{cityName}候選項目（共 {stop.allCityCandidates.length} 項）
                        </p>
                        <div className="mt-2 grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                          {stop.allCityCandidates.map((cand) => {
                            const isCurrent = cand.id === entry.id;
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => handleManualPick(stop.key, cand)}
                                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                                  isCurrent
                                    ? stop.isRainProtected
                                      ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white'
                                      : 'border-[#0F766E] bg-[#0F766E] text-white'
                                    : 'border-slate-200/90 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-semibold">{cand.name}</p>
                                  <p
                                    className={`truncate text-[10px] ${
                                      isCurrent ? 'text-white/80' : 'text-slate-500'
                                    }`}
                                  >
                                    {cand.district} · {cand.category}
                                  </p>
                                </div>
                                <span
                                  className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                    isCurrent
                                      ? 'bg-white/20 text-white'
                                      : cand.weatherType === 'indoor'
                                        ? 'bg-[#3B5B8C]/10 text-[#3B5B8C]'
                                        : 'bg-amber-50 text-amber-800'
                                  }`}
                                >
                                  {cand.weatherType === 'indoor' ? '室內' : '戶外'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-slate-500">
                    正在載入{cityName}的景點與美食候選資料…
                  </p>
                )}
              </article>
            </div>
          );
        })}
      </div>
    </section>
  );
}
