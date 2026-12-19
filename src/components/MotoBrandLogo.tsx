import React from 'react';

const BRAND_NAME_KEY = 'deus_bruce_brand_name';
const BRAND_SUBTITLE_KEY = 'deus_bruce_brand_subtitle';

export const DEFAULT_BRAND_NAME = 'DEUS BRUCE';
export const DEFAULT_BRAND_SUBTITLE = 'Taller de Motos & Refaccionaria';

export interface WorkshopBrand {
  name: string;
  subtitle: string;
}

export function getWorkshopBrand(): WorkshopBrand {
  if (typeof localStorage === 'undefined') {
    return { name: DEFAULT_BRAND_NAME, subtitle: DEFAULT_BRAND_SUBTITLE };
  }
  const name = localStorage.getItem(BRAND_NAME_KEY)?.trim() || DEFAULT_BRAND_NAME;
  const subtitle =
    localStorage.getItem(BRAND_SUBTITLE_KEY)?.trim() || DEFAULT_BRAND_SUBTITLE;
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
        ? 'h-18 w-18 rounded-3xl'
        : 'h-11 w-11 rounded-2xl';

  return (
    <div
      className={`relative shrink-0 select-none overflow-hidden shadow-[0_4px_14px_rgba(249,115,22,0.22)] ring-1 ring-orange-400/35 ${dims} ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 256 256"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full"
      >
        <defs>
          <linearGradient
            id="dbLogoBg"
            x1="0"
            y1="0"
            x2="256"
            y2="256"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#1b253b" />
            <stop offset="55%" stopColor="#0b101d" />
            <stop offset="100%" stopColor="#060911" />
          </linearGradient>
          <linearGradient
            id="dbLogoCopper"
            x1="20"
            y1="20"
            x2="236"
            y2="236"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="50%" stopColor="#f97316" />
            <stop offset="100%" stopColor="#dc2626" />
          </linearGradient>
          <linearGradient
            id="dbLogoGold"
            x1="40"
            y1="36"
            x2="216"
            y2="200"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <rect width="256" height="256" rx="52" fill="url(#dbLogoBg)" />
        <rect
          x="9"
          y="9"
          width="238"
          height="238"
          rx="44"
          stroke="url(#dbLogoCopper)"
          strokeWidth="7"
          strokeOpacity="0.92"
        />
        {/* Franjas racing Deus Bruce */}
        <path d="M40 42H136L118 60H40V42Z" fill="url(#dbLogoCopper)" />
        <path d="M146 42H176L158 60H128L146 42Z" fill="url(#dbLogoGold)" />
        <path d="M186 42H204L186 60H168L186 42Z" fill="#ffffff" fillOpacity="0.88" />
        {/* Ruedas custom */}
        <circle cx="68" cy="174" r="32" stroke="url(#dbLogoCopper)" strokeWidth="14" />
        <circle cx="68" cy="174" r="11" fill="url(#dbLogoGold)" />
        <circle cx="188" cy="174" r="32" stroke="url(#dbLogoCopper)" strokeWidth="14" />
        <circle cx="188" cy="174" r="11" fill="url(#dbLogoGold)" />
        {/* Chasis café racer */}
        <path
          d="M68 174L104 112H154L188 174"
          stroke="#f8fafc"
          strokeWidth="13"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M96 112C108 97 138 96 154 112H104"
          fill="url(#dbLogoCopper)"
        />
        <path
          d="M104 112L130 158H172"
          stroke="url(#dbLogoGold)"
          strokeWidth="11"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M150 112L164 82H192"
          stroke="#f8fafc"
          strokeWidth="13"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M92 112H60L46 98"
          stroke="#f8fafc"
          strokeWidth="12"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
