import { useEffect, useState } from 'react';
import { Check, CloudRain, Copy, Sun, Trash2, X } from 'lucide-react';
import type { SpotItem } from '../data/taiwanSpots';

interface ItineraryDrawerProps {
  isOpen: boolean;
  savedSpots: SpotItem[];
  onClose: () => void;
  onRemoveSpot: (spotId: string) => void;
  onClearAll: () => void;
  onSelectSpot: (spot: SpotItem) => void;
}

function fallbackCopyText(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ItineraryDrawer({
  isOpen,
  savedSpots,
  onClose,
  onRemoveSpot,
  onClearAll,
  onSelectSpot,
}: ItineraryDrawerProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setConfirmClear(false);
      setCopyStatus('idle');
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!confirmClear) return;
    const timer = window.setTimeout(() => setConfirmClear(false), 3500);
    return () => window.clearTimeout(timer);
  }, [confirmClear]);

  if (!isOpen) return null;

  const handleCopyItinerary = async () => {
    if (savedSpots.length === 0) return;
    const text = [
      '【看天去旅行 — 我的今日旅遊清單】',
      ...savedSpots.map(
        (spot, idx) =>
          `${idx + 1}. ${spot.name}（${spot.cityName}${spot.district}｜${
            spot.mode === 'indoor' ? '雨天室內備案' : '晴天戶外景點'
          }）\n   建議停留：${spot.duration}｜交通：${spot.transit}\n   順路美食：${spot.nearbyFood}`
      ),
    ].join('\n\n');

    let succeeded = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        succeeded = true;
      } else {
        succeeded = fallbackCopyText(text);
      }
    } catch {
      succeeded = fallbackCopyText(text);
    }

    setCopyStatus(succeeded ? 'copied' : 'failed');
    window.setTimeout(() => setCopyStatus('idle'), 2400);
  };

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    onClearAll();
  };

  const handlePickSpotsClick = () => {
    onClose();
    window.setTimeout(() => {
      document.getElementById('spots')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 50);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="itinerary-drawer-title"
    >
      <div
        className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6 sm:py-5">
          <div>
            <h2
              id="itinerary-drawer-title"
              className="text-lg font-semibold text-slate-900"
            >
              我的今日行程清單
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-slate-500">
              已收藏 {savedSpots.length} 個景點
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉行程清單"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6">
          {savedSpots.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <p className="text-base font-medium text-slate-800">
                行程清單目前是空的
              </p>
              <p className="mt-2 max-w-xs text-sm leading-relaxed text-slate-500">
                瀏覽各縣市的晴天戶外景點或雨天室內備案，點擊卡片上的「加入行程」就能整理成專屬一日小旅行。
              </p>
              <button
                type="button"
                onClick={handlePickSpotsClick}
                className="mt-6 min-h-[44px] rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                去挑選景點
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {savedSpots.map((spot, index) => {
                const isIndoor = spot.mode === 'indoor';
                return (
                  <li key={spot.id} className="flex items-start justify-between gap-4 py-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        <span className="font-mono tabular-nums text-slate-400">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{spot.cityName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          {isIndoor ? (
                            <CloudRain className="h-3 w-3 text-[#3B5B8C]" aria-hidden="true" />
                          ) : (
                            <Sun className="h-3 w-3 text-amber-500" aria-hidden="true" />
                          )}
                          {isIndoor ? '室內備案' : '戶外景點'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSelectSpot(spot);
                        }}
                        className="mt-1 block text-left text-sm font-semibold text-slate-900 transition-colors hover:text-[#0F766E] focus-visible:outline-none focus-visible:underline"
                      >
                        {spot.name}
                      </button>
                      <p className="mt-1 text-xs text-slate-500">
                        {spot.district} · 建議停留 <span className="tabular-nums">{spot.duration}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onRemoveSpot(spot.id)}
                      aria-label={`從行程移除 ${spot.name}`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {savedSpots.length > 0 && (
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={handleClearClick}
              className={`min-h-[44px] rounded-xl px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                confirmClear
                  ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              {confirmClear ? '再點一次確認清空' : '清空清單'}
            </button>
            <button
              type="button"
              onClick={handleCopyItinerary}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            >
              {copyStatus === 'copied' ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>已複製行程文字</span>
                </>
              ) : copyStatus === 'failed' ? (
                <span>複製受限，請改用截圖</span>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>複製行程文字</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
