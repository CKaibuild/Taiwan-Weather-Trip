import { useEffect } from 'react';
import { PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface PwaInstallModalProps {
  isOpen: boolean;
  isIos: boolean;
  isRainyMode: boolean;
  onClose: () => void;
}

export function PwaInstallModal({
  isOpen,
  isIos,
  isRainyMode,
  onClose,
}: PwaInstallModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const accentBg = isRainyMode
    ? 'bg-[#3B5B8C] hover:bg-[#2E4973] focus-visible:ring-[#3B5B8C]'
    : 'bg-[#0F766E] hover:bg-[#115E59] focus-visible:ring-[#0F766E]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
    >
      <div
        className="w-full max-w-md rounded-t-2xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-2xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <BrandLogo isRainyMode={isRainyMode} size="md" showSubtitle />
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉安裝說明"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <h2
          id="pwa-install-title"
          className="mt-5 font-serif text-xl font-bold text-slate-900"
        >
          將「看天去旅行」加到手機主畫面
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          安裝後就像原生 App 一樣一鍵秒開，不僅全螢幕瀏覽更清爽，在山區或捷運訊號不佳時也能離線查看已快取的天氣與景點。
        </p>

        {isIos ? (
          <ol className="mt-5 space-y-3 rounded-xl border border-slate-200/80 bg-[#F8FAFB] p-4 text-sm text-slate-700">
            <li className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white font-mono text-xs font-semibold text-slate-700 shadow-xs">
                1
              </span>
              <div className="leading-relaxed">
                使用 Safari 開啟本頁，點選下方工具列的
                <span className="mx-1 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800 align-middle">
                  <Share className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                  分享
                </span>
                圖示。
              </div>
            </li>
            <li className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white font-mono text-xs font-semibold text-slate-700 shadow-xs">
                2
              </span>
              <div className="leading-relaxed">
                往下滑動選單，點選
                <span className="mx-1 inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-xs font-semibold text-slate-800 align-middle">
                  <PlusSquare className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                  加入主畫面
                </span>
                再按右上角「新增」即完成。
              </div>
            </li>
          </ol>
        ) : (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-slate-200/80 bg-[#F8FAFB] p-4 text-sm leading-relaxed text-slate-700">
            <Smartphone
              className="mt-0.5 h-5 w-5 shrink-0 text-slate-500"
              aria-hidden="true"
            />
            <p>
              點選瀏覽器右上角選單（<span className="font-mono font-semibold">⋮</span>）或網址列右側的安裝圖示，選擇
              <span className="font-semibold text-slate-900">「安裝應用程式」</span>
              或
              <span className="font-semibold text-slate-900">「加到主畫面」</span>
              即可快速安裝。
            </p>
          </div>
        )}

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[44px] w-full rounded-xl px-5 py-2.5 text-sm font-semibold text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 sm:w-auto ${accentBg}`}
          >
            我知道了
          </button>
        </div>
      </div>
    </div>
  );
}
