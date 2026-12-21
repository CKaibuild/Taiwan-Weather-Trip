import { useState } from 'react';
import { CloudRain, Sun } from 'lucide-react';
import type { WeatherMode } from '../data/taiwanSpots';

interface SpotImageProps {
  src: string;
  alt: string;
  title: string;
  mode: WeatherMode;
  className?: string;
  imgClassName?: string;
}

export function SpotImage({
  src,
  alt,
  title,
  mode,
  className = '',
  imgClassName = '',
}: SpotImageProps) {
  const [hasError, setHasError] = useState(false);

  if (hasError) {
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

  return (
    <div className={`overflow-hidden bg-slate-100 ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setHasError(true)}
        className={`h-full w-full object-cover transition-transform duration-300 ease-out ${imgClassName}`}
      />
    </div>
  );
}
