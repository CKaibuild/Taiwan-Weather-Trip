import { useId } from 'react';

interface BrandLogoProps {
  isRainyMode?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  showSubtitle?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-12 w-12',
} as const;

export function BrandLogo({
  isRainyMode = false,
  size = 'md',
  showWordmark = true,
  showSubtitle = false,
  className = '',
}: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `twt-bg-${uid}`;
  const glowId = `twt-glow-${uid}`;
  const sunId = `twt-sun-${uid}`;
  const mtnBackId = `twt-mtn-back-${uid}`;
  const mtnFrontId = `twt-mtn-front-${uid}`;
  const cloudId = `twt-cloud-${uid}`;
  const clipId = `twt-clip-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <span
        className={`relative inline-flex shrink-0 items-center justify-center rounded-[11px] transition-shadow duration-300 ${
          isRainyMode
            ? 'shadow-[0_4px_14px_-4px_rgba(59,91,140,0.45)]'
            : 'shadow-[0_4px_14px_-4px_rgba(15,118,110,0.42)]'
        } ${SIZE_MAP[size]}`}
      >
        <svg
          viewBox="0 0 128 128"
          fill="none"
          aria-hidden="true"
          className="h-full w-full"
        >
          <defs>
            <linearGradient
              id={bgId}
              x1="12"
              y1="8"
              x2="116"
              y2="122"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={isRainyMode ? '#294975' : '#0F766E'} />
              <stop offset="52%" stopColor={isRainyMode ? '#355586' : '#1E5F7A'} />
              <stop offset="100%" stopColor={isRainyMode ? '#47699B' : '#35507D'} />
            </linearGradient>
            <radialGradient
              id={glowId}
              cx="90"
              cy="34"
              r="28"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FDE68A" stopOpacity="0.58" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
            <linearGradient
              id={sunId}
              x1="78"
              y1="20"
              x2="102"
              y2="46"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FDE68A" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
            <linearGradient
              id={mtnBackId}
              x1="64"
              y1="54"
              x2="64"
              y2="112"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient
              id={mtnFrontId}
              x1="64"
              y1="62"
              x2="64"
              y2="114"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient
              id={cloudId}
              x1="22"
              y1="78"
              x2="68"
              y2="99"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#E0F2FE" stopOpacity="0.9" />
            </linearGradient>
            <clipPath id={clipId}>
              <rect x="4" y="4" width="120" height="120" rx="28" />
            </clipPath>
          </defs>

          <g clipPath={`url(#${clipId})`}>
            <rect x="4" y="4" width="120" height="120" rx="28" fill={`url(#${bgId})`} />

            <circle cx="90" cy="34" r="26" fill={`url(#${glowId})`} />
            <circle cx="90" cy="34" r="14" fill={`url(#${sunId})`} />

            <path
              d="M4 114 L46 60 Q50 55 54 60 L74 84 L88 67 Q92 62 96 67 L124 114 Z"
              fill={`url(#${mtnBackId})`}
            />
            <path
              d="M4 118 L40 70 Q44 65 48 70 L68 92 L85 73 Q89 68 93 73 L124 118 Z"
              fill={`url(#${mtnFrontId})`}
            />

            <text
              x="64"
              y="64"
              textAnchor="middle"
              fill="#FFFFFF"
              fillOpacity="0.38"
              fontFamily="'Plus Jakarta Sans', system-ui, -apple-system, sans-serif"
              fontSize="21"
              fontWeight="700"
              letterSpacing="3.5"
            >
              TWT
            </text>

            <path
              d="M28 97 H56 C61.2 97 65.4 93.1 65.4 88.1 C65.4 83.4 61.7 79.6 57 79.3 C55.5 74.3 50.8 70.8 45.2 70.8 C39 70.8 33.9 75.3 33.1 81.2 C28.5 81.7 24.8 85.4 24.8 90 C24.8 94 26.2 97 28 97 Z"
              fill={`url(#${cloudId})`}
            />
            <path
              d="M34.5 103 L31.2 110"
              stroke="#BAE6FD"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M45 103 L41.7 110"
              stroke="#93C5FD"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <path
              d="M55.5 103 L52.2 110"
              stroke="#BAE6FD"
              strokeWidth="3"
              strokeLinecap="round"
            />

            <path
              d="M74 103 Q85 98 96 103 T112 103"
              stroke="#FFFFFF"
              strokeOpacity="0.34"
              strokeWidth="2.6"
              strokeLinecap="round"
              fill="none"
            />
          </g>

          <rect
            x="5"
            y="5"
            width="118"
            height="118"
            rx="27"
            stroke="#FFFFFF"
            strokeOpacity="0.18"
            strokeWidth="2"
          />
        </svg>
      </span>

      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="font-serif text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
            看天去旅行
          </span>
          {showSubtitle && (
            <span className="mt-0.5 text-[10px] font-medium tracking-[0.06em] text-slate-400 whitespace-nowrap">
              Taiwan Weather Trip
            </span>
          )}
        </span>
      )}
    </span>
  );
}
