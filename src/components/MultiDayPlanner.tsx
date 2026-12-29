import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  CloudDrizzle,
  CloudRain,
  CloudSun,
  Coffee,
  Compass,
  Copy,
  Download,
  ExternalLink,
  MapPin,
  RefreshCw,
  Shuffle,
  SlidersHorizontal,
  Sun,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import {
  CITIES,
  REGIONS,
  type CityId,
  type SpotItem,
} from '../data/taiwanSpots';
import {
  pickNextCandidate,
  type DayTripEntry,
  type DayTripSlotKey,
} from '../utils/dayTrip';
import { buildGoogleMapsSearchUrl, type FoodItem } from '../utils/foods';
import {
  MAX_TRIP_DAYS,
  MIN_TRIP_DAYS,
  formatMultiDayTripShareText,
  getAvailableForecastDates,
  parseTripBackupJson,
  regenerateAllMultiDayPlans,
  reorderMultiDayDays,
  resolveMultiDayPlans,
  serializeTripBackup,
  setMultiDayStopOverride,
  updateMultiDayCity,
  updateMultiDayCount,
  updateMultiDayStartDate,
  type MultiDayTripState,
} from '../utils/multiDayTrip';
import { formatShortDate, type WeatherDatasetV2 } from '../utils/weather';

interface MultiDayPlannerProps {
  state: MultiDayTripState;
  weatherData: WeatherDatasetV2 | null;
  spots: SpotItem[];
  foods: FoodItem[];
  savedSpotIds: string[];
  fallbackRainChance: number;
  isRainyMode: boolean;
  onChangeState: (nextState: MultiDayTripState) => void;
  onImportBackup: (nextTrip: MultiDayTripState, importedSavedSpotIds: string[]) => void;
}

function renderWeatherIcon(pop: number) {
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

function renderStopIcon(slotKey: DayTripSlotKey, kind: 'spot' | 'food') {
  if (slotKey === 'afternoon' && kind === 'food') {
    return <Coffee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (kind === 'food') {
    return <Utensils className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

export function MultiDayPlanner({
  state,
  weatherData,
  spots,
  foods,
  savedSpotIds,
  fallbackRainChance,
  isRainyMode,
  onChangeState,
  onImportBackup,
}: MultiDayPlannerProps) {
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const availableDates = useMemo(
    () => getAvailableForecastDates(weatherData),
    [weatherData]
  );

  const effectiveStartDate =
    state.startDate &&
    availableDates.some((d) => d.date === state.startDate)
      ? state.startDate
      : (availableDates[0]?.date ?? state.startDate);

  const resolvedDays = useMemo(
    () =>
      resolveMultiDayPlans({
        state: { ...state, startDate: effectiveStartDate },
        weatherData,
        spots,
        foods,
        fallbackRainChance,
      }),
    [state, effectiveStartDate, weatherData, spots, foods, fallbackRainChance]
  );

  const handleSwapNext = (dayIndex: number, slotKey: DayTripSlotKey) => {
    const dayItem = resolvedDays[dayIndex];
    if (!dayItem) return;
    const stop = dayItem.plan.stops.find((s) => s.key === slotKey);
    if (!stop) return;

    const otherUsedIds = new Set(
      dayItem.plan.stops
        .filter((s) => s.key !== slotKey && s.entry)
        .map((s) => s.entry!.id)
    );
    const nextCandidate = pickNextCandidate(
      stop.recommendedCandidates,
      stop.entry?.id ?? null,
      otherUsedIds
    );
    if (nextCandidate) {
      onChangeState(
        setMultiDayStopOverride(state, dayIndex, slotKey, nextCandidate.id)
      );
    }
  };

  const handleManualPick = (
    dayIndex: number,
    slotKey: DayTripSlotKey,
    entry: DayTripEntry
  ) => {
    onChangeState(setMultiDayStopOverride(state, dayIndex, slotKey, entry.id));
    setOpenPickerKey(null);
  };

  const handleCopyMultiDay = async () => {
    const text = formatMultiDayTripShareText(resolvedDays);
    if (!text) return;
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

  const handleExportJson = () => {
    try {
      const stateToExport: MultiDayTripState = {
        ...state,
        startDate: effectiveStartDate,
      };
      const jsonContent = serializeTripBackup(stateToExport, savedSpotIds);
      const blob = new Blob([jsonContent], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const dateStamp = (effectiveStartDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '');
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `sunny-rainy-taiwan-trip-${dateStamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      setBackupFeedback({
        type: 'success',
        message: `已匯出 ${state.dayCount} 天跨區行程與 ${savedSpotIds.length} 筆收藏備份檔（JSON）。`,
      });
    } catch {
      setBackupFeedback({
        type: 'error',
        message: '無法啟動檔案下載，若使用 LINE／FB 內建瀏覽器請改用 Safari 或 Chrome 開啟。',
      });
    }
  };

  const handleImportFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseTripBackupJson(text);
      if (!result.ok) {
        setBackupFeedback({ type: 'error', message: result.error });
        return;
      }

      onImportBackup(result.data.multiDayTrip, result.data.savedSpotIds);
      setOpenPickerKey(null);
      setBackupFeedback({
        type: 'success',
        message: `成功匯入 ${result.data.multiDayTrip.dayCount} 天跨區行程${
          result.data.savedSpotIds.length > 0
            ? `與 ${result.data.savedSpotIds.length} 筆收藏景點`
            : ''
        }！`,
      });
    } catch {
      setBackupFeedback({
        type: 'error',
        message: '讀取備份檔案失敗，請確認檔案為有效 JSON 格式。',
      });
    }
  };

  const dayCountOptions = Array.from(
    { length: MAX_TRIP_DAYS - MIN_TRIP_DAYS + 1 },
    (_, i) => MIN_TRIP_DAYS + i
  );

  return (
    <section id="multi-day" className="scroll-mt-24">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200/80 pb-5 md:flex-row md:items-end">
        <div>
          <p
            className={`inline-flex flex-wrap items-center gap-1.5 text-xs font-semibold tracking-wide ${
              isRainyMode ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
            }`}
          >
            <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>2–5 天跨縣市自由搭配 · 每日獨立載入「該日 × 該縣市」預報</span>
          </p>
          <h2 className="mt-1.5 font-serif text-2xl font-bold text-slate-900 sm:text-3xl">
            多日跨區旅遊排程
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            自由設定每天停留縣市並上下調整天數順序，把戶外縣市留給晴天、雨天自動切換室內行程，異動自動保存於瀏覽器。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <button
            type="button"
            onClick={() => {
              setOpenPickerKey(null);
              onChangeState(regenerateAllMultiDayPlans(state));
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            <Shuffle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>依各日晴雨自動生成行程</span>
          </button>

          <button
            type="button"
            onClick={handleCopyMultiDay}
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
                <span>已複製多日行程！</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>一鍵複製多日行程</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Trip Controls + JSON Export / Import Card */}
      <div className="mt-5 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_6px_20px_-14px_rgba(15,23,42,0.10)] sm:p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          {/* Day count pills */}
          <div className="md:col-span-4">
            <span className="block text-xs font-semibold text-slate-700">
              旅遊天數
            </span>
            <div
              role="group"
              aria-label="選擇多日旅遊天數"
              className="mt-2 grid grid-cols-4 gap-1.5"
            >
              {dayCountOptions.map((count) => {
                const isActive = state.dayCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onChangeState(updateMultiDayCount(state, count))}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                      isActive
                        ? isRainyMode
                          ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white focus-visible:ring-[#3B5B8C]'
                          : 'border-[#0F766E] bg-[#0F766E] text-white focus-visible:ring-[#0F766E]'
                        : 'border-slate-200 bg-[#F8FAFB] text-slate-700 hover:border-slate-300 hover:bg-white focus-visible:ring-[#0F766E]'
                    }`}
                  >
                    {count} 天
                  </button>
                );
              })}
            </div>
          </div>

          {/* Start Date Selector */}
          <div className="md:col-span-4">
            <label
              htmlFor="multiday-start-date"
              className="block text-xs font-semibold text-slate-700"
            >
              出發日期（對應 7 天氣象預報）
            </label>
            <div className="relative mt-2">
              <select
                id="multiday-start-date"
                value={effectiveStartDate}
                onChange={(e) =>
                  onChangeState(updateMultiDayStartDate(state, e.target.value))
                }
                className="min-h-[40px] w-full appearance-none rounded-xl border border-slate-200 bg-[#F8FAFB] py-2 pr-9 pl-3.5 text-xs font-semibold text-slate-800 transition-colors hover:border-slate-300 focus:border-[#0F766E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
              >
                {availableDates.length > 0 ? (
                  availableDates.map((d, idx) => (
                    <option key={d.date} value={d.date}>
                      {formatShortDate(d.date)}（{d.weekday}）
                      {idx === 0
                        ? d.holidayName
                          ? ` · 今天（${d.holidayName}）`
                          : ' · 今天'
                        : d.holidayName
                          ? ` · ${d.holidayName}（休假）`
                          : d.isWeekend
                            ? ' · 週末'
                            : ''}
                    </option>
                  ))
                ) : (
                  <option value="">載入預報日期中…</option>
                )}
              </select>
              <ChevronDown
                className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
            </div>
          </div>

          {/* Backup JSON Export / Import */}
          <div className="md:col-span-4">
            <span className="block text-xs font-semibold text-slate-700">
              純前端備份（自動存於本機）
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFB] px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>匯出 JSON</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[#F8FAFB] px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-white whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
              >
                <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>匯入 JSON</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleImportFileChange}
                className="hidden"
                aria-label="選擇行程備份 JSON 檔案"
              />
            </div>
          </div>
        </div>

        {/* Route Chain Preview */}
        <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3.5 text-xs text-slate-600">
          <span className="font-semibold text-slate-500">跨區路線：</span>
          {resolvedDays.map((item, idx) => (
            <span key={`route-${idx}`} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                  item.weatherSummary.isRainyDay
                    ? 'bg-[#3B5B8C]/10 text-[#3B5B8C]'
                    : 'bg-[#0F766E]/10 text-[#0F766E]'
                }`}
              >
                <span>D{item.dayNumber} {item.cityName}</span>
                {item.weatherSummary.hasForecast && (
                  <span className="font-mono text-[10px] opacity-85">
                    {item.weatherSummary.maxPop !== null
                      ? `${item.weatherSummary.maxPop}%`
                      : `${item.weatherSummary.effectiveMaxPop}%`}
                  </span>
                )}
              </span>
              {idx < resolvedDays.length - 1 && (
                <span aria-hidden="true" className="text-slate-300">→</span>
              )}
            </span>
          ))}
        </div>

        {/* Backup Import/Export Feedback */}
        {backupFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`mt-3.5 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              backupFeedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50/80 text-emerald-900'
                : 'border-rose-200 bg-rose-50/80 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {backupFeedback.type === 'success' ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              )}
              <span>{backupFeedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBackupFeedback(null)}
              aria-label="關閉備份提示"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg hover:bg-black/5"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Per-Day Cross-City Cards */}
      <div className="mt-6 space-y-5">
        {resolvedDays.map((dayItem, dayIdx) => {
          const isRainy = dayItem.weatherSummary.isRainyDay;
          const dateDisplay = dayItem.date
            ? `${formatShortDate(dayItem.date)}（${dayItem.weekday}）`
            : `第 ${dayItem.dayNumber} 天`;

          return (
            <article
              key={`multiday-card-${dayIdx}`}
              className={`overflow-hidden rounded-2xl border bg-white shadow-[0_8px_24px_-16px_rgba(15,23,42,0.12)] ${
                isRainy ? 'border-[#3B5B8C]/30' : 'border-slate-200/85'
              }`}
            >
              {/* Day Card Header */}
              <div
                className={`border-b px-4 py-3.5 sm:px-5 ${
                  isRainy
                    ? 'border-[#3B5B8C]/15 bg-[#3B5B8C]/[0.04]'
                    : 'border-slate-100 bg-[#F8FAFB]/70'
                }`}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`inline-flex items-center rounded-xl px-2.5 py-1 font-mono text-xs font-bold text-white ${
                        isRainy ? 'bg-[#3B5B8C]' : 'bg-[#0F766E]'
                      }`}
                    >
                      Day {dayItem.dayNumber}
                    </span>

                    <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-900 tabular-nums">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {dateDisplay}
                      {dayItem.holidayName ? (
                        <span className="ml-0.5 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-900">
                          {dayItem.holidayName} · 休假
                        </span>
                      ) : dayItem.isWeekend ? (
                        <span className="ml-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          週末
                        </span>
                      ) : null}
                    </span>

                    {/* Per-Day Independent City Selector */}
                    <div className="relative">
                      <select
                        aria-label={`選擇 Day ${dayItem.dayNumber} 縣市`}
                        value={dayItem.cityId}
                        onChange={(e) => {
                          setOpenPickerKey(null);
                          onChangeState(
                            updateMultiDayCity(
                              state,
                              dayIdx,
                              e.target.value as CityId
                            )
                          );
                        }}
                        className="min-h-[38px] appearance-none rounded-xl border border-slate-200 bg-white py-1.5 pr-8 pl-3 text-xs font-semibold text-slate-900 shadow-2xs transition-colors hover:border-slate-300 focus:border-[#0F766E] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20"
                      >
                        {REGIONS.map((region) => (
                          <optgroup key={region.id} label={region.name}>
                            {CITIES.filter((c) => c.region === region.id).map((city) => (
                              <option key={city.id} value={city.id}>
                                {city.name}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  {/* Weather Summary + Up/Down Reorder Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
                    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-slate-200/90 bg-white px-3 py-1 text-xs font-medium text-slate-700 tabular-nums">
                      {renderWeatherIcon(dayItem.weatherSummary.effectiveMaxPop)}
                      <span>{dayItem.weatherSummary.wx}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono">{dayItem.weatherSummary.tempRange}</span>
                      {dayItem.weatherSummary.hasForecast && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span
                            className={`font-mono font-semibold ${
                              isRainy ? 'text-[#3B5B8C]' : 'text-[#0F766E]'
                            }`}
                          >
                            {dayItem.weatherSummary.maxPop !== null
                              ? `降雨 ${dayItem.weatherSummary.maxPop}%`
                              : `推估 ${dayItem.weatherSummary.effectiveMaxPop}%`}
                          </span>
                        </>
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label={`調整 Day ${dayItem.dayNumber} 順序`}
                      className="inline-flex items-center gap-1"
                    >
                      <button
                        type="button"
                        disabled={dayIdx === 0}
                        onClick={() => {
                          setOpenPickerKey(null);
                          onChangeState(reorderMultiDayDays(state, dayIdx, dayIdx - 1));
                        }}
                        title="往前調一天（把縣市換到前一天日期）"
                        aria-label={`將 Day ${dayItem.dayNumber} 往前調一天`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={dayIdx === resolvedDays.length - 1}
                        onClick={() => {
                          setOpenPickerKey(null);
                          onChangeState(reorderMultiDayDays(state, dayIdx, dayIdx + 1));
                        }}
                        title="往後調一天（把縣市換到後一天日期）"
                        aria-label={`將 Day ${dayItem.dayNumber} 往後調一天`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Rainy-Day Alert Banner */}
                {isRainy && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#3B5B8C]/25 bg-[#3B5B8C]/8 px-3 py-2 text-xs font-medium text-[#2E4973]">
                    <CloudRain className="h-4 w-4 shrink-0 text-[#3B5B8C]" aria-hidden="true" />
                    <span>
                      雨備提醒：當日最高降雨機率 {dayItem.weatherSummary.effectiveMaxPop}%（≥ 50%），已優先安排室內景點、躲雨咖啡與室內餐廳；也可點右上「↑ / ↓」將戶外縣市調換至晴朗日。
                    </span>
                  </div>
                )}
              </div>

              {/* 4-Stop Grid inside Day Card */}
              <div className="grid grid-cols-1 gap-3.5 p-4 sm:p-5 md:grid-cols-2">
                {dayItem.plan.stops.map((stop) => {
                  const pickerId = `${dayIdx}-${stop.key}`;
                  const isPickerOpen = openPickerKey === pickerId;
                  const entry = stop.entry;

                  return (
                    <div
                      key={stop.key}
                      className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-[#F8FAFB]/60 p-3.5"
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                            <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                            <span className="font-mono tabular-nums">{stop.timeRange}</span>
                            <span>· {stop.title}</span>
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                              stop.isRainProtected
                                ? 'bg-[#3B5B8C]/12 text-[#3B5B8C]'
                                : 'bg-[#0F766E]/10 text-[#0F766E]'
                            }`}
                          >
                            {stop.weather.pop !== null
                              ? `降雨 ${stop.weather.pop}%`
                              : `推估 ${stop.weather.effectivePop}%`}
                          </span>
                        </div>

                        {entry ? (
                          <div className="mt-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                  entry.weatherType === 'indoor'
                                    ? 'bg-[#3B5B8C]/10 text-[#3B5B8C]'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200/70'
                                }`}
                              >
                                {renderStopIcon(stop.key, entry.kind)}
                                <span>{entry.weatherType === 'indoor' ? '室內' : '戶外'}</span>
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {entry.district} · {entry.category}
                              </span>
                            </div>

                            <h3 className="mt-1.5 text-sm font-bold text-slate-900">
                              {entry.name}
                            </h3>
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {entry.description}
                            </p>
                          </div>
                        ) : (
                          <p className="mt-2 text-xs text-slate-400">載入候選項目中…</p>
                        )}
                      </div>

                      {entry && (
                        <div className="mt-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSwapNext(dayIdx, stop.key)}
                              disabled={stop.recommendedCandidates.length <= 1}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
                            >
                              <RefreshCw className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>換一個</span>
                            </button>

                            <button
                              type="button"
                              aria-expanded={isPickerOpen}
                              onClick={() =>
                                setOpenPickerKey((prev) =>
                                  prev === pickerId ? null : pickerId
                                )
                              }
                              className={`inline-flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                                isPickerOpen
                                  ? 'border-slate-800 bg-slate-900 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                              }`}
                            >
                              <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>手動替換</span>
                            </button>

                            <a
                              href={buildGoogleMapsSearchUrl(entry.mapQuery)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0F766E] transition-colors hover:border-[#0F766E]/35 hover:bg-[#0F766E]/5 whitespace-nowrap"
                            >
                              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>地圖</span>
                              <ExternalLink className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                            </a>
                          </div>

                          {isPickerOpen && (
                            <div className="mt-2.5 rounded-lg border border-slate-200 bg-white p-2.5">
                              <div className="grid max-h-44 grid-cols-1 gap-1 overflow-y-auto pr-0.5">
                                {stop.allCityCandidates.map((cand) => {
                                  const isCurrent = cand.id === entry.id;
                                  return (
                                    <button
                                      key={cand.id}
                                      type="button"
                                      onClick={() =>
                                        handleManualPick(dayIdx, stop.key, cand)
                                      }
                                      className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-left text-[11px] transition-colors ${
                                        isCurrent
                                          ? isRainy
                                            ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white'
                                            : 'border-[#0F766E] bg-[#0F766E] text-white'
                                          : 'border-slate-100 bg-[#F8FAFB] text-slate-800 hover:border-slate-300 hover:bg-white'
                                      }`}
                                    >
                                      <span className="truncate font-semibold">
                                        {cand.name}
                                        <span
                                          className={`ml-1 font-normal ${
                                            isCurrent ? 'text-white/80' : 'text-slate-400'
                                          }`}
                                        >
                                          ({cand.district})
                                        </span>
                                      </span>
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
                      )}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
