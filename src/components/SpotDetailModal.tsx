import { useEffect } from 'react';
import {
  Bookmark,
  Check,
  Clock,
  CloudRain,
  ExternalLink,
  MapPin,
  Sun,
  TrainFront,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type { SpotItem } from '../data/taiwanSpots';
import { SpotImage } from './SpotImage';

interface SpotDetailModalProps {
  spot: SpotItem | null;
  isSaved: boolean;
  onClose: () => void;
  onToggleSave: (spot: SpotItem) => void;
  onDeleteCustom?: (spotId: string) => void;
}

export function SpotDetailModal({
  spot,
  isSaved,
  onClose,
  onToggleSave,
  onDeleteCustom,
}: SpotDetailModalProps) {
  useEffect(() => {
    if (!spot) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [spot, onClose]);

  if (!spot) return null;

  const isIndoor = spot.mode === 'indoor';
  const primaryButton = isIndoor
    ? 'bg-[#3B5B8C] hover:bg-[#2E4973] focus-visible:ring-[#3B5B8C]'
    : 'bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]';
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${spot.cityName} ${spot.name}`
  )}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="spot-detail-title"
    >
      <div
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:max-h-[90vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-[16/10] w-full">
          <SpotImage
            src={spot.imageUrl}
            fallbackSrc={spot.fallbackImageUrl}
            imageSource={spot.imageSource}
            alt={spot.imageAlt}
            title={spot.name}
            mode={spot.mode}
            className="h-full w-full"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉景點詳情"
            className="absolute top-3.5 right-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-white/92 text-slate-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-white hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 sm:top-4 sm:right-4 sm:h-10 sm:w-10"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 sm:p-8">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            {spot.isCustom && (
              <>
                <span className={`font-semibold ${isIndoor ? 'text-[#3B5B8C]' : 'text-[#0F766E]'}`}>
                  我的私房景點
                </span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
              {isIndoor ? (
                <CloudRain className="h-3.5 w-3.5 text-[#3B5B8C]" aria-hidden="true" />
              ) : (
                <Sun className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              )}
              {isIndoor ? '雨天室內備案' : '晴天戶外景點'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{spot.cityName}</span>
            <span aria-hidden="true">·</span>
            <span>{spot.district}</span>
            <span aria-hidden="true">·</span>
            <span>{spot.category}</span>
          </div>

          <h2
            id="spot-detail-title"
            className="mt-2 font-serif text-2xl font-bold text-slate-900"
          >
            {spot.name}
          </h2>

          <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
            {spot.summary}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">
            <span className="font-semibold text-slate-900">亮點筆記：</span>
            {spot.highlight}
          </p>

          <dl className="mt-6 space-y-4 border-t border-slate-100 pt-5 text-sm">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">最佳造訪時段與停留建議</dt>
                <dd className="mt-0.5 text-slate-800">
                  {spot.bestTime}（建議停留 <span className="tabular-nums">{spot.duration}</span>）
                </dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <TrainFront className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">交通方式</dt>
                <dd className="mt-0.5 text-slate-800">{spot.transit}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Utensils className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <dt className="text-xs font-medium text-slate-500">周邊順遊美食</dt>
                <dd className="mt-0.5 text-slate-800">{spot.nearbyFood}</dd>
              </div>
            </div>

            <div className="flex items-start gap-3">
              {isIndoor ? (
                <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-[#3B5B8C]" aria-hidden="true" />
              ) : (
                <Sun className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              )}
              <div>
                <dt className="text-xs font-medium text-slate-500">天氣應對小建議</dt>
                <dd className="mt-0.5 text-slate-800">{spot.weatherTip}</dd>
              </div>
            </div>
          </dl>

          <div className="mt-5 border-t border-slate-100 pt-4">
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[#F8FAFB] px-4 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2 sm:w-auto"
            >
              <MapPin
                className={`h-4 w-4 shrink-0 ${isIndoor ? 'text-[#3B5B8C]' : 'text-[#0F766E]'}`}
                aria-hidden="true"
              />
              <span>在 Google 地圖看實景與路線</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            </a>
          </div>

          <div className="sticky bottom-0 -mx-5 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white/95 px-5 py-4 backdrop-blur-sm sm:-mx-8 sm:mt-8 sm:px-8 sm:py-5">
            <div>
              {spot.isCustom && onDeleteCustom && (
                <button
                  type="button"
                  onClick={() => {
                    onDeleteCustom(spot.id);
                    onClose();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>刪除私房景點</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                關閉
              </button>
              <button
                type="button"
                onClick={() => onToggleSave(spot)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${primaryButton}`}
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
      </div>
    </div>
  );
}
