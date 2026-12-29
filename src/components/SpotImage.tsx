import { useEffect, useState } from 'react';
import { CloudRain, Sun } from 'lucide-react';
import type { WeatherMode } from '../data/taiwanSpots';
import { isExternalImageUrl, resolveAssetUrl } from '../utils/spots';

interface SpotImageProps {
  src: string;
  fallbackSrc?: string;
  imageSource?: string;
  alt: string;
  title: string;
  mode: WeatherMode;
  className?: string;
  imgClassName?: string;
  showIllustrationBadge?: boolean;
}

type ImageStage = 'primary' | 'fallback' | 'placeholder';

export function SpotImage({
  src,
  fallbackSrc,
  imageSource,
  alt,
  title,
  mode,
  className = '',
  imgClassName = '',
  showIllustrationBadge = true,
}: SpotImageProps) {
  const [stage, setStage] = useState<ImageStage>('primary');

  useEffect(() => {
    setStage(src ? 'primary' : fallbackSrc ? 'fallback' : 'placeholder');
  }, [src, fallbackSrc]);

  const resolvedPrimary = resolveAssetUrl(src);
  const resolvedFallback = fallbackSrc ? resolveAssetUrl(fallbackSrc) : '';
  const activeSrc =
    stage === 'primary' ? resolvedPrimary : stage === 'fallback' ? resolvedFallback : '';

  if (stage === 'placeholder' || !activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-3 px-6 text-center ${
          mode === 'indoor'
            ? 'bg-gradient-to-br from-slate-100 to-slate-200/80 text-slate-600'
            : 'bg-gradient-to-br from-sky-50 to-teal-100/70 text-teal-800'
        } ${className}`}
        role="img"
        aria-label={alt}
      >
        {mode === 'indoor' ? (
          <CloudRain className="h-8 w-8 stroke-[1.5]" aria-hidden="true" />
        ) : (
          <Sun className="h-8 w-8 stroke-[1.5]" aria-hidden="true" />
        )}
        <span className="text-sm font-medium tracking-wide">{title}</span>
      </div>
    );
  }

  const isShowingRealPhoto = stage === 'primary' && isExternalImageUrl(src);
  const badgeText = isShowingRealPhoto
    ? imageSource
      ? `實景 · ${imageSource}`
      : '實景照片'
    : '情境示意圖';

  const handleImageError = () => {
    if (
      stage === 'primary' &&
      resolvedFallback &&
      resolvedFallback !== resolvedPrimary
    ) {
      setStage('fallback');
      return;
    }
    setStage('placeholder');
  };

  return (
    <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
      <img
        src={activeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={handleImageError}
        className={`h-full w-full object-cover transition-transform duration-300 ease-out ${imgClassName}`}
      />
      {showIllustrationBadge && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-slate-950/35 via-slate-950/10 to-transparent"
          />
          <span
            className={`pointer-events-none absolute bottom-2.5 left-2.5 rounded-full px-2 py-0.5 text-[10px] font-medium tracking-wide text-white/95 backdrop-blur-[3px] ${
              isShowingRealPhoto ? 'bg-emerald-950/55' : 'bg-slate-900/45'
            }`}
          >
            {badgeText}
          </span>
        </>
      )}
    </div>
  );
}
