import React, { useState } from 'react';
import { Cog } from 'lucide-react';

export const QitaLogoMark: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="qitaLogoGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop stopColor="#0067C0" />
        <stop offset="0.5" stopColor="#004D91" />
        <stop offset="1" stopColor="#0B192C" />
      </linearGradient>
      <linearGradient id="qitaAccentGrad" x1="12" y1="12" x2="28" y2="28" gradientUnits="userSpaceOnUse">
        <stop stopColor="#4CC2FF" />
        <stop offset="1" stopColor="#0067C0" />
      </linearGradient>
    </defs>
    {/* Rounded Squircle Container */}
    <rect
      x="2"
      y="2"
      width="36"
      height="36"
      rx="10"
      fill="url(#qitaLogoGrad)"
      stroke="rgba(255,255,255,0.18)"
      strokeWidth="1.5"
    />
    {/* Stylized Automotive Gear Outer Ring */}
    <path
      d="M20 9V11.5M20 28.5V31M9 20H11.5M28.5 20H31M12.2 12.2L14 14M26 26L27.8 27.8M12.2 27.8L14 26M26 14L27.8 12.2"
      stroke="rgba(76,194,255,0.45)"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
    {/* Precision Steering Wheel / Reticle Ring */}
    <circle cx="20" cy="20" r="8.5" stroke="url(#qitaAccentGrad)" strokeWidth="2.2" strokeDasharray="4 2" />
    {/* Central Steering Pin / Tunisian Crescent-Star Vibe */}
    <circle cx="20" cy="20" r="3.2" fill="#4CC2FF" />
    <path
      d="M20 15V17M23 20H21M17 20H19"
      stroke="#0B192C"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

export const CarBrandGlyph: React.FC<{
  brandId: string;
  code: string;
  active?: boolean;
}> = ({ brandId, code, active = false }) => {
  const strokeClass = active
    ? 'stroke-white dark:stroke-[#0B192C]'
    : 'stroke-[#374151] dark:stroke-[#D1D5DB]';

  if (brandId === 'mercedes') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <circle cx="14" cy="14" r="10.5" className={strokeClass} strokeWidth="1.6" />
        <path d="M14 3.5V14M14 14L5.5 19.5M14 14L22.5 19.5" className={strokeClass} strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (brandId === 'audi') {
    return (
      <svg viewBox="0 0 36 20" className="w-7 h-5" fill="none" aria-hidden="true">
        <circle cx="8" cy="10" r="4.8" className={strokeClass} strokeWidth="1.5" />
        <circle cx="14.6" cy="10" r="4.8" className={strokeClass} strokeWidth="1.5" />
        <circle cx="21.3" cy="10" r="4.8" className={strokeClass} strokeWidth="1.5" />
        <circle cx="28" cy="10" r="4.8" className={strokeClass} strokeWidth="1.5" />
      </svg>
    );
  }
  if (brandId === 'bmw') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <circle cx="14" cy="14" r="10.5" className={strokeClass} strokeWidth="1.6" />
        <circle cx="14" cy="14" r="6.5" className={strokeClass} strokeWidth="1.3" />
        <path d="M14 7.5V20.5M7.5 14H20.5" className={strokeClass} strokeWidth="1.3" />
      </svg>
    );
  }
  if (brandId === 'volkswagen') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <circle cx="14" cy="14" r="10.5" className={strokeClass} strokeWidth="1.6" />
        <path d="M8.5 8.5L12 19L14 14L16 19L19.5 8.5" className={strokeClass} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M10.5 7.5L14 13L17.5 7.5" className={strokeClass} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (brandId === 'renault') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <path d="M14 4L21.5 14L14 24L6.5 14L14 4Z" className={strokeClass} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M14 8.5L18 14L14 19.5L10 14L14 8.5Z" className={strokeClass} strokeWidth="1.3" strokeLinejoin="round" />
      </svg>
    );
  }
  if (brandId === 'citroen') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <path d="M6.5 15L14 8.5L21.5 15" className={strokeClass} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M6.5 21L14 14.5L21.5 21" className={strokeClass} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (brandId === 'toyota') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <ellipse cx="14" cy="14" rx="10.5" ry="7.2" className={strokeClass} strokeWidth="1.5" />
        <ellipse cx="14" cy="14" rx="3.2" ry="6.8" className={strokeClass} strokeWidth="1.4" />
        <ellipse cx="14" cy="11.3" rx="6.6" ry="2.6" className={strokeClass} strokeWidth="1.4" />
      </svg>
    );
  }
  if (brandId === 'peugeot') {
    return (
      <svg viewBox="0 0 28 28" className="w-6 h-6" fill="none" aria-hidden="true">
        <path d="M6.5 6H21.5V16.2C21.5 20.1 17.6 22.8 14 24C10.4 22.8 6.5 20.1 6.5 16.2V6Z" className={strokeClass} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M11 12.5L14 9.5L17 12.5V17H11V12.5Z" className={strokeClass} strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    );
  }

  return (
    <span
      className={`text-[11px] font-mono-tabular font-semibold tracking-wider ${
        active ? 'text-white dark:text-[#0B192C]' : 'text-[#374151] dark:text-[#D1D5DB]'
      }`}
    >
      {code}
    </span>
  );
};

export const PartImage: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}> = ({ src, alt, className = 'w-full h-full object-cover', fallbackLabel }) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#ECEFF3] to-[#E2E7EE] dark:from-[#26292E] dark:to-[#1E2024] text-[#64748B] dark:text-[#94A3B8] p-4 ${className}`}
      >
        <Cog className="w-7 h-7 opacity-60 mb-1.5" strokeWidth={1.5} />
        {fallbackLabel && (
          <span className="text-xs font-medium text-center line-clamp-2 max-w-[160px]">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
