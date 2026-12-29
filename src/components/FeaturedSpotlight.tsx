import {
  Bookmark,
  Check,
  Clock,
  CloudRain,
  Shuffle,
  Sun,
  TrainFront,
  Utensils,
  X,
} from 'lucide-react';
import type { SpotItem } from '../data/taiwanSpots';
import { SpotImage } from './SpotImage';

interface FeaturedSpotlightProps {
  spot: SpotItem;
  isDrawing: boolean;
  isSaved: boolean;
  rainChance: number;
  onDrawAgain: () => void;
  onToggleSave: (spot: SpotItem) => void;
  onClose: () => void;
}

export function FeaturedSpotlight({
  spot,
  isDrawing,
  isSaved,
  rainChance,
  onDrawAgain,
  onToggleSave,
  onClose,
}: FeaturedSpotlightProps) {
  const isIndoor = spot.mode === 'indoor';
  const accentText = isIndoor ? 'text-[#3B5B8C]' : 'text-[#0F766E]';
  const primaryButton = isIndoor
    ? 'bg-[#3B5B8C] hover:bg-[#2E4973] focus-visible:ring-[#3B5B8C]'
    : 'bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]';

  return (
    <section
      aria-live="polite"
      aria-label="今日隨機主打景點"
      className={`animate-fade-slide-up overflow-hidden rounded-3xl border bg-white shadow-[0_18px_46px_-22px_rgba(15,23,42,0.18)] transition-opacity duration-200 ${
        isIndoor ? 'border-[#3B5B8C]/30' : 'border-[#0F766E]/30'
      } ${isDrawing ? 'opacity-65' : 'opacity-100'}`}
    >
      <div
        aria-hidden="true"
        className={`h-1 w-full ${
          isIndoor
            ? 'bg-gradient-to-r from-[#3B5B8C] via-[#5A7EB2] to-[#93C5FD]'
            : 'bg-gradient-to-r from-[#0F766E] via-[#14B8A6] to-[#F59E0B]'
        }`}
      />
      <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
        <div className="relative aspect-[16/10] sm:aspect-[4/3] lg:col-span-5 lg:aspect-auto lg:h-full">
          <SpotImage
            src={spot.imageUrl}
            fallbackSrc={spot.fallbackImageUrl}
            imageSource={spot.imageSource}
            alt={spot.imageAlt}
            title={spot.name}
            mode={spot.mode}
            className="h-full w-full"
          />
        </div>

        <div className="flex flex-col justify-between p-5 sm:p-8 lg:col-span-7">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className={`inline-flex items-center gap-1.5 font-semibold ${accentText}`}>
                  {isIndoor ? (
                    <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  )}
                  今日主打推薦
                </span>
                {spot.isCustom && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">/</span>
                    <span className={`font-semibold ${accentText}`}>我的私房</span>
                  </>
                )}
                <span className="text-slate-300" aria-hidden="true">/</span>
                <span className="text-slate-500">
                  {spot.cityName} · {spot.district} · {isIndoor ? '雨天室內備案' : '晴天戶外行程'}
                </span>
                <span className="text-slate-300" aria-hidden="true">/</span>
                <span className="font-mono tabular-nums text-slate-500">
                  降雨 {rainChance}%
                </span>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="收合今日主打景點"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <h2 className="mt-2.5 font-serif text-xl font-bold tracking-tight text-slate-900 sm:mt-3 sm:text-3xl">
              {spot.name}
            </h2>

            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-600 sm:mt-3 sm:text-base">
              {spot.summary} {spot.highlight}
            </p>

            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 text-sm sm:mt-6 sm:grid-cols-3 sm:pt-5">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>建議時段與停留</span>
                </p>
                <p className="mt-1 font-medium text-slate-800">{spot.bestTime}</p>
                <p className="mt-0.5 text-xs tabular-nums text-slate-500">
                  約 {spot.duration}
                </p>
              </div>

              <div>
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <TrainFront className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>大眾運輸</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {spot.transit}
                </p>
              </div>

              <div>
                <p className="flex items-center gap-1.5 text-xs font-medium text-slate-400">
                  <Utensils className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>順路美食</span>
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-700">
                  {spot.nearbyFood}
                </p>
              </div>
            </div>

            <p className="mt-4 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600 sm:mt-5">
              <span className="font-semibold text-slate-800">今日天氣貼心提醒：</span>
              {spot.weatherTip}
            </p>
          </div>

          <div className="mt-6 flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="button"
              onClick={onDrawAgain}
              disabled={isDrawing}
              className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-60 sm:min-h-[44px] sm:w-auto ${primaryButton}`}
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              <span>再抽另一個主打景點</span>
            </button>

            <button
              type="button"
              onClick={() => onToggleSave(spot)}
              aria-pressed={isSaved}
              className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 sm:min-h-[44px] sm:w-auto ${
                isSaved
                  ? 'border-slate-300 bg-slate-100 text-slate-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {isSaved ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>已收進今日行程</span>
                </>
              ) : (
                <>
                  <Bookmark className="h-4 w-4" aria-hidden="true" />
                  <span>加入今日行程</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
