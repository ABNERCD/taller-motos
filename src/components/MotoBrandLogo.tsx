import React from 'react';

const BRAND_NAME_KEY = 'taller_brand_name';
const BRAND_SUBTITLE_KEY = 'taller_brand_subtitle';

export interface WorkshopBrand {
  name: string;
  subtitle: string;
}

export function getWorkshopBrand(): WorkshopBrand {
  if (typeof localStorage === 'undefined') {
    return { name: 'MOTO TALLER', subtitle: 'Refaccionaria & Servicio' };
  }
  const name = localStorage.getItem(BRAND_NAME_KEY)?.trim() || 'MOTO TALLER';
  const subtitle =
    localStorage.getItem(BRAND_SUBTITLE_KEY)?.trim() || 'Refaccionaria & Servicio';
  return { name, subtitle };
}

export function saveWorkshopBrand(name: string, subtitle: string): void {
  if (typeof localStorage === 'undefined') return;
  const cleanName = name.trim();
  const cleanSub = subtitle.trim();
  if (cleanName) {
    localStorage.setItem(BRAND_NAME_KEY, cleanName);
  } else {
    localStorage.removeItem(BRAND_NAME_KEY);
  }
  if (cleanSub) {
    localStorage.setItem(BRAND_SUBTITLE_KEY, cleanSub);
  } else {
    localStorage.removeItem(BRAND_SUBTITLE_KEY);
  }
}

interface MotoBrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const MotoBrandLogo: React.FC<MotoBrandLogoProps> = ({
  size = 'md',
  className = ''
}) => {
  const dims =
    size === 'sm'
      ? 'h-10 w-10 rounded-xl'
      : size === 'lg'
        ? 'h-16 w-16 rounded-2xl'
        : 'h-11 w-11 rounded-2xl';

  return (
    <div
      className={`relative shrink-0 select-none overflow-hidden shadow-md ring-1 ring-white/15 ${dims} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
      >
        <defs>
          <linearGradient
            id="motoCrestBg"
            x1="0"
            y1="0"
            x2="128"
            y2="128"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#1e293b" />
            <stop offset="100%" stopColor="#090d16" />
          </linearGradient>
          <linearGradient
            id="motoCrestAccent"
            x1="12"
            y1="16"
            x2="114"
            y2="112"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#dc2626" />
          </linearGradient>
        </defs>
        <rect width="128" height="128" rx="26" fill="url(#motoCrestBg)" />
        <rect
          x="5"
          y="5"
          width="118"
          height="118"
          rx="22"
          stroke="url(#motoCrestAccent)"
          strokeWidth="4"
          strokeOpacity="0.9"
        />
        {/* Franjas racing */}
        <path d="M22 23H68L58 33H22V23Z" fill="url(#motoCrestAccent)" />
        <path d="M74 23H87L77 33H64L74 23Z" fill="#fbbf24" />
        {/* Llantas */}
        <circle cx="34" cy="86" r="16" stroke="url(#motoCrestAccent)" strokeWidth="7.5" />
        <circle cx="34" cy="86" r="5" fill="#fbbf24" />
        <circle cx="94" cy="86" r="16" stroke="url(#motoCrestAccent)" strokeWidth="7.5" />
        <circle cx="94" cy="86" r="5" fill="#fbbf24" />
        {/* Cuadro y manubrio */}
        <path
          d="M34 86L52 55H76L94 86"
          stroke="#ffffff"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M52 55L65 78H86"
          stroke="#fbbf24"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M74 55L81 41H95"
          stroke="#ffffff"
          strokeWidth="7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M46 55H31L24 48"
          stroke="#ffffff"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
