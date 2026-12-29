import {
  Calendar,
  Clock,
  Cloud,
  CloudDrizzle,
  CloudRain,
  CloudSun,
  Moon,
  Sun,
} from 'lucide-react';
import { getShortHolidayBadge } from '../data/taiwanHolidays';
import {
  estimatePopFromWx,
  formatShortDate,
  formatTempRange,
  type DayForecast,
  type HolidayBlockInfo,
  type PeriodPart,
} from '../utils/weather';

interface ForecastTimelineProps {
  days: DayForecast[];
  selectedDayIndex: number;
  selectedSlotIndex: number;
  selectedPeriodPart: PeriodPart;
  holidayBlock: HolidayBlockInfo;
  isRainyMode: boolean;
  onSelectDay: (dayIndex: number) => void;
  onSelectHolidayBlock: () => void;
  onSelectSlot: (slotIndex: number) => void;
  onSelectPeriodPart: (part: PeriodPart) => void;
}

function renderWxIcon(
  wx: string,
  pop: number | null,
  sizeClass = 'h-4 w-4',
  invertActive = false
) {
  const effectivePop = pop ?? estimatePopFromWx(wx);
  if (wx.includes('雷') || wx.includes('大雨') || effectivePop >= 70) {
    return (
      <CloudRain
        className={`${sizeClass} shrink-0 ${invertActive ? 'text-white' : 'text-[#2563EB]'}`}
        aria-hidden="true"
      />
    );
  }
  if (wx.includes('雨') || effectivePop >= 50) {
    return (
      <CloudDrizzle
        className={`${sizeClass} shrink-0 ${invertActive ? 'text-white' : 'text-[#3B5B8C]'}`}
        aria-hidden="true"
      />
    );
  }
  if (wx.includes('陰') && !wx.includes('晴')) {
    return (
      <Cloud
        className={`${sizeClass} shrink-0 ${invertActive ? 'text-white/90' : 'text-slate-500'}`}
        aria-hidden="true"
      />
    );
  }
  if (wx.includes('多雲') || effectivePop >= 30) {
    return (
      <CloudSun
        className={`${sizeClass} shrink-0 ${invertActive ? 'text-white' : 'text-[#0F766E]'}`}
        aria-hidden="true"
      />
    );
  }
  return (
    <Sun
      className={`${sizeClass} shrink-0 ${invertActive ? 'text-amber-200' : 'text-amber-500'}`}
      aria-hidden="true"
    />
  );
}

function getPopBadgeClasses(pop: number | null, isActive: boolean): string {
  if (isActive) {
    return 'bg-white/20 text-white';
  }
  if (pop === null) {
    return 'bg-slate-100 text-slate-500';
  }
  if (pop >= 50) {
    return 'bg-[#3B5B8C]/12 text-[#3B5B8C]';
  }
  if (pop >= 30) {
    return 'bg-amber-500/15 text-amber-800';
  }
  return 'bg-[#0F766E]/10 text-[#0F766E]';
}

export function ForecastTimeline({
  days,
  selectedDayIndex,
  selectedSlotIndex,
  selectedPeriodPart,
  holidayBlock,
  isRainyMode,
  onSelectDay,
  onSelectHolidayBlock,
  onSelectSlot,
  onSelectPeriodPart,
}: ForecastTimelineProps) {
  if (days.length === 0) {
    return null;
  }

  const safeDayIdx = Math.max(0, Math.min(selectedDayIndex, days.length - 1));
  const selectedDay = days[safeDayIdx];
  const { dayIndices: holidayIndices, startIndex: holidayStartIdx, primaryLabel } = holidayBlock;
  const hasHolidayBlock = holidayStartIdx !== null && holidayIndices.length > 0;
  const isViewingHolidayBlock = holidayIndices.includes(safeDayIdx);

  const activeBgClass = isRainyMode
    ? 'border-[#3B5B8C] bg-[#3B5B8C] text-white shadow-[0_8px_20px_-10px_rgba(59,91,140,0.55)]'
    : 'border-[#0F766E] bg-[#0F766E] text-white shadow-[0_8px_20px_-10px_rgba(15,118,110,0.5)]';

  const activeFocusRing = isRainyMode
    ? 'focus-visible:ring-[#3B5B8C]'
    : 'focus-visible:ring-[#0F766E]';

  const slots = selectedDay.granularity === '3h' ? (selectedDay.slots ?? []) : [];
  const safeSlotIdx =
    slots.length > 0 ? Math.max(0, Math.min(selectedSlotIndex, slots.length - 1)) : 0;

  return (
    <div className="mt-6 space-y-4 border-t border-slate-100 pt-5">
      {/* Row 1: 7-Day Timeline Header + Weekend / Holiday Quick Select */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Calendar className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>未來 7 天預報</span>
          </div>
          <span className="text-[11px] text-slate-400">
            近 3 天逐 3 小時 · 第 4–7 天日夜趨勢
          </span>
        </div>

        {hasHolidayBlock && holidayStartIdx !== null && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onSelectHolidayBlock}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${activeFocusRing} ${
                isViewingHolidayBlock
                  ? activeBgClass
                  : 'border-amber-300/90 bg-amber-50 text-amber-900 hover:border-amber-400 hover:bg-amber-100/80'
              }`}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{primaryLabel}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  isViewingHolidayBlock ? 'text-white/85' : 'text-amber-700'
                }`}
              >
                {formatShortDate(days[holidayStartIdx].date)}
              </span>
            </button>

            {isViewingHolidayBlock && holidayIndices.length >= 2 && (
              <div
                role="group"
                aria-label="切換休假日日期"
                className="inline-flex flex-wrap items-center rounded-full border border-slate-200 bg-[#F8FAFB] p-0.5 text-[11px] font-semibold"
              >
                {holidayIndices.map((dayIdx) => {
                  const hDay = days[dayIdx];
                  if (!hDay) return null;
                  const shortHol = getShortHolidayBadge(hDay.holidayName);
                  const pillLabel = shortHol
                    ? `${shortHol}(${hDay.weekday.replace('週', '')})`
                    : hDay.weekday;
                  return (
                    <button
                      key={hDay.date}
                      type="button"
                      onClick={() => onSelectDay(dayIdx)}
                      className={`min-h-[30px] rounded-full px-2.5 py-0.5 transition-colors whitespace-nowrap ${
                        safeDayIdx === dayIdx
                          ? isRainyMode
                            ? 'bg-[#3B5B8C] text-white'
                            : 'bg-[#0F766E] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {pillLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row 2: Horizontal Scrollable 7-Day Date Cards (7-col grid on desktop) */}
      <div
        role="tablist"
        aria-label="選擇未來 7 天日期"
        className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 lg:mx-0 lg:grid lg:grid-cols-7 lg:gap-2.5 lg:overflow-visible lg:px-0 lg:pb-0"
      >
        {days.map((day, idx) => {
          const isActive = idx === safeDayIdx;
          const shortDate = formatShortDate(day.date);
          const isNationalHoliday = Boolean(day.holidayName);
          const isDayOff = day.isHoliday || day.isWeekend;
          const shortHoliday = getShortHolidayBadge(day.holidayName);
          const dayBadge =
            shortHoliday ??
            (idx === 0 ? '今天' : idx === 1 ? '明天' : day.isWeekend ? '週末' : null);
          const tempText =
            day.minTemp !== null && day.maxTemp !== null
              ? `${day.minTemp}°–${day.maxTemp}°`
              : formatTempRange(day.minTemp, day.maxTemp);

          return (
            <button
              key={day.date}
              type="button"
              role="tab"
              aria-selected={isActive}
              title={day.holidayName ? `${day.date} ${day.holidayName}（國定休假日）` : undefined}
              onClick={() => onSelectDay(idx)}
              className={`group flex min-w-[104px] shrink-0 snap-start flex-col justify-between rounded-2xl border p-3 text-left transition-all lg:min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${activeFocusRing} ${
                isActive
                  ? activeBgClass
                  : isNationalHoliday
                    ? 'border-rose-200/90 bg-rose-50/55 text-slate-800 hover:border-rose-300 hover:bg-rose-50/85'
                    : isDayOff
                      ? 'border-amber-200/90 bg-amber-50/45 text-slate-800 hover:border-amber-300 hover:bg-amber-50/80'
                      : 'border-slate-200/90 bg-[#F8FAFB] text-slate-800 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-xs font-semibold ${
                    isActive
                      ? 'text-white'
                      : isNationalHoliday
                        ? 'text-rose-800'
                        : isDayOff
                          ? 'text-amber-900'
                          : 'text-slate-700'
                  }`}
                >
                  {day.weekday}
                </span>
                {dayBadge ? (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : isNationalHoliday
                          ? 'bg-rose-200/80 text-rose-900'
                          : isDayOff
                            ? 'bg-amber-200/70 text-amber-900'
                            : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    {dayBadge}
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-medium ${
                      isActive ? 'text-white/75' : 'text-slate-400'
                    }`}
                  >
                    {day.granularity === '3h' ? '逐3時' : '日夜'}
                  </span>
                )}
              </div>

              <div className="mt-1.5 flex items-center justify-between gap-1.5">
                <span
                  className={`font-mono text-xs font-medium tabular-nums ${
                    isActive ? 'text-white/90' : 'text-slate-500'
                  }`}
                >
                  {shortDate}
                </span>
                {renderWxIcon(day.summaryWx, day.maxPop, 'h-4 w-4', isActive)}
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-1">
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                    isActive ? 'text-white' : 'text-slate-800'
                  }`}
                >
                  {tempText}
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${getPopBadgeClasses(
                    day.maxPop,
                    isActive
                  )}`}
                >
                  {day.maxPop !== null ? `${day.maxPop}%` : '—'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Row 3: Granularity-Adaptive Time-Slot Selector (3h Slots vs 12h Day/Night) */}
      <div className="rounded-2xl border border-slate-200/75 bg-[#F8FAFB]/80 p-3.5 sm:p-4">
        {selectedDay.granularity === '3h' && slots.length > 0 ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  {formatShortDate(selectedDay.date)}（{selectedDay.weekday}）逐 3 小時精細預報
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                點選任一時段即時切換晴雨景點推薦
              </span>
            </div>

            <div
              role="tablist"
              aria-label="選擇逐 3 小時預報時段"
              className="no-scrollbar -mx-1 mt-3 flex snap-x gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-8"
            >
              {slots.map((slot, idx) => {
                const isSlotActive = idx === safeSlotIdx;
                return (
                  <button
                    key={`${slot.startTime}-${idx}`}
                    type="button"
                    role="tab"
                    aria-selected={isSlotActive}
                    onClick={() => onSelectSlot(idx)}
                    className={`flex min-w-[82px] shrink-0 snap-start flex-col items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2.5 text-center transition-all sm:min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${activeFocusRing} ${
                      isSlotActive
                        ? activeBgClass
                        : 'border-slate-200/90 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isSlotActive ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      {slot.label}
                    </span>
                    <div className="flex items-center gap-1">
                      {renderWxIcon(slot.wx, slot.pop, 'h-4 w-4', isSlotActive)}
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums ${
                          isSlotActive ? 'text-white' : 'text-slate-900'
                        }`}
                      >
                        {slot.temp !== null ? `${slot.temp}°` : '—'}
                      </span>
                    </div>
                    <span
                      className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${getPopBadgeClasses(
                        slot.pop,
                        isSlotActive
                      )}`}
                    >
                      {slot.pop !== null ? `${slot.pop}%` : '—'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>
                  {formatShortDate(selectedDay.date)}（{selectedDay.weekday}）白天 / 晚上趨勢預報
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                第 4–7 天提供日夜 12 小時晴雨趨勢
              </span>
            </div>

            <div
              role="tablist"
              aria-label="選擇白天或晚上預報"
              className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2"
            >
              {(
                [
                  {
                    part: 'day' as const,
                    title: '白天',
                    range: '06-18',
                    data: selectedDay.periods?.day ?? null,
                  },
                  {
                    part: 'night' as const,
                    title: '晚上',
                    range: '18-06',
                    data: selectedDay.periods?.night ?? null,
                  },
                ] as const
              ).map((item) => {
                const isAvailable = item.data !== null;
                const isPeriodActive =
                  selectedPeriodPart === item.part ||
                  (!selectedDay.periods?.[selectedPeriodPart] && isAvailable);

                return (
                  <button
                    key={item.part}
                    type="button"
                    role="tab"
                    disabled={!isAvailable}
                    aria-selected={isAvailable && isPeriodActive}
                    onClick={() => isAvailable && onSelectPeriodPart(item.part)}
                    className={`flex min-h-[58px] items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${activeFocusRing} ${
                      isAvailable && isPeriodActive
                        ? activeBgClass
                        : 'border-slate-200/90 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                          isAvailable && isPeriodActive
                            ? 'bg-white/15'
                            : item.part === 'day'
                              ? 'bg-amber-50'
                              : 'bg-slate-100'
                        }`}
                      >
                        {item.part === 'day' ? (
                          <Sun
                            className={`h-4 w-4 ${
                              isAvailable && isPeriodActive
                                ? 'text-amber-200'
                                : 'text-amber-500'
                            }`}
                            aria-hidden="true"
                          />
                        ) : (
                          <Moon
                            className={`h-4 w-4 ${
                              isAvailable && isPeriodActive
                                ? 'text-sky-200'
                                : 'text-slate-600'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold">{item.title}</span>
                          <span
                            className={`font-mono text-[11px] tabular-nums ${
                              isAvailable && isPeriodActive
                                ? 'text-white/80'
                                : 'text-slate-400'
                            }`}
                          >
                            {item.range}
                          </span>
                        </div>
                        <p
                          className={`mt-0.5 truncate text-xs ${
                            isAvailable && isPeriodActive
                              ? 'text-white/90'
                              : 'text-slate-500'
                          }`}
                        >
                          {item.data ? item.data.wx : '暫無資料'}
                        </p>
                      </div>
                    </div>

                    {item.data && (
                      <div className="flex shrink-0 items-center gap-2">
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isAvailable && isPeriodActive
                              ? 'text-white'
                              : 'text-slate-800'
                          }`}
                        >
                          {formatTempRange(item.data.minTemp, item.data.maxTemp)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${getPopBadgeClasses(
                            item.data.pop,
                            isAvailable && isPeriodActive
                          )}`}
                        >
                          {item.data.pop !== null ? `${item.data.pop}%` : '—'}
                        </span>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
