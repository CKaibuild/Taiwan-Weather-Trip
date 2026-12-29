import {
  ArrowUpRight,
  Bookmark,
  Check,
  CloudRain,
  MapPin,
  Sun,
  TrainFront,
  Trash2,
} from 'lucide-react';
import type { SpotItem } from '../data/taiwanSpots';
import { SpotImage } from './SpotImage';

interface SpotCardProps {
  spot: SpotItem;
  isFeatured: boolean;
  isSaved: boolean;
  onSelect: (spot: SpotItem) => void;
  onToggleSave: (spot: SpotItem) => void;
  onDeleteCustom?: (spotId: string) => void;
}

export function SpotCard({
  spot,
  isFeatured,
  isSaved,
  onSelect,
  onToggleSave,
  onDeleteCustom,
}: SpotCardProps) {
  const isIndoor = spot.mode === 'indoor';
  const accentText = isIndoor ? 'text-[#3B5B8C]' : 'text-[#0F766E]';
  const featuredRing = isFeatured
    ? isIndoor
      ? 'border-[#3B5B8C] ring-2 ring-[#3B5B8C]/20 shadow-[0_14px_34px_-16px_rgba(59,91,140,0.28)]'
      : 'border-[#0F766E] ring-2 ring-[#0F766E]/20 shadow-[0_14px_34px_-16px_rgba(15,118,110,0.28)]'
    : 'border-slate-200/80 shadow-[0_4px_16px_-10px_rgba(15,23,42,0.10)] hover:border-slate-300/90 hover:-translate-y-1 hover:shadow-[0_18px_36px_-18px_rgba(15,23,42,0.18)]';

  return (
    <article
      className={`group flex flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-300 ${featuredRing}`}
    >
      <button
        type="button"
        onClick={() => onSelect(spot)}
        className="relative block aspect-[16/10] w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E] sm:aspect-[4/3]"
        aria-label={`查看 ${spot.name} 詳細介紹`}
      >
        <SpotImage
          src={spot.imageUrl}
          fallbackSrc={spot.fallbackImageUrl}
          imageSource={spot.imageSource}
          alt={spot.imageAlt}
          title={spot.name}
          mode={spot.mode}
          className="h-full w-full"
          imgClassName="group-hover:scale-[1.04]"
        />
        <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 shadow-xs backdrop-blur-sm">
          {spot.category}
        </span>
      </button>

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex min-w-0 items-center gap-1.5 truncate">
            {isIndoor ? (
              <CloudRain
                className="h-3.5 w-3.5 shrink-0 text-[#3B5B8C]"
                aria-hidden="true"
              />
            ) : (
              <Sun
                className="h-3.5 w-3.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
            )}
            {spot.isCustom && (
              <>
                <span className={`shrink-0 font-semibold ${accentText}`}>私房</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="truncate">{spot.district}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{spot.category}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums whitespace-nowrap">{spot.duration}</span>
          </div>
          {isFeatured && (
            <span className={`shrink-0 font-semibold whitespace-nowrap ${accentText}`}>
              今日主打
            </span>
          )}
        </div>

        <h3 className="text-lg font-semibold leading-snug text-slate-900">
          <button
            type="button"
            onClick={() => onSelect(spot)}
            className="text-left transition-colors hover:text-slate-700 focus-visible:outline-none focus-visible:underline"
          >
            {spot.name}
          </button>
        </h3>

        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600 sm:mt-2.5">
          {spot.summary}
        </p>

        <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3.5 text-xs text-slate-500 sm:mt-5 sm:space-y-2 sm:pt-4">
          <p className="flex items-start gap-2 leading-relaxed">
            <TrainFront className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="line-clamp-1">{spot.transit}</span>
          </p>
          <p className="flex items-start gap-2 leading-relaxed">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="line-clamp-1">順吃：{spot.nearbyFood}</span>
          </p>
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 pt-1 sm:mt-6">
          <button
            type="button"
            onClick={() => onSelect(spot)}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-slate-800 transition-colors hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
          >
            <span>查看詳情</span>
            <ArrowUpRight className="h-4 w-4 text-slate-400 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {spot.isCustom && onDeleteCustom && (
              <button
                type="button"
                onClick={() => onDeleteCustom(spot.id)}
                aria-label={`刪除私房景點 ${spot.name}`}
                title="刪除這筆私房景點"
                className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 text-slate-400 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 sm:h-10 sm:w-10 sm:rounded-lg"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleSave(spot)}
              aria-pressed={isSaved}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:min-h-[40px] sm:rounded-lg ${
                isSaved
                  ? isIndoor
                    ? 'border-[#3B5B8C]/30 bg-[#3B5B8C]/10 text-[#3B5B8C] focus-visible:ring-[#3B5B8C]'
                    : 'border-[#0F766E]/30 bg-[#0F766E]/10 text-[#0F766E] focus-visible:ring-[#0F766E]'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-slate-400'
              }`}
            >
              {isSaved ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>已收進清單</span>
                </>
              ) : (
                <>
                  <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>加入行程</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
