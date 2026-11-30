import React, { useState } from 'react';

export const VARVASAYEL_LUXURY_LOGO_PATH =
  '/assets/images/varvasayel_luxury_logo_1795549406078.jpg';

interface VarvasayelBrandLogoProps {
  storeName?: string;
  size?: 'sm' | 'md' | 'lg';
  theme?: 'light' | 'dark';
  showSubtitle?: boolean;
  subtitleText?: string;
  showDomainBadge?: boolean;
}

export const VarvasayelBrandLogo: React.FC<VarvasayelBrandLogoProps> = ({
  storeName = 'وروسایل',
  size = 'md',
  theme = 'light',
  showSubtitle = true,
  subtitleText = 'فروشگاه تخصصی خانه و دیجیتال',
  showDomainBadge = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const boxSizeClasses =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : 'w-10 h-10 sm:w-11 sm:h-11 rounded-2xl';

  const innerRadiusClasses =
    size === 'sm' ? 'rounded-[10px]' : 'rounded-[14px]';

  const titleClasses =
    size === 'sm'
      ? 'text-sm sm:text-base'
      : size === 'lg'
      ? 'text-xl sm:text-2xl'
      : 'text-base sm:text-lg';

  const isDark = theme === 'dark';

  return (
    <div className="inline-flex items-center gap-2.5 sm:gap-3 text-right shrink-0">
      {/* Luxury Obsidian & Royal Amethyst Emblem Mark */}
      <div
        className={`relative ${boxSizeClasses} bg-gradient-to-tr from-[#1E1B4B] via-[#6D28D9] to-[#C4B5FD] p-[1.5px] shadow-[0_10px_24px_-6px_rgba(109,40,217,0.48)] group-hover:scale-[1.04] transition-transform duration-150 shrink-0 overflow-hidden`}
      >
        <div
          className={`w-full h-full ${innerRadiusClasses} bg-[#0F0D26] flex items-center justify-center overflow-hidden relative`}
        >
          {!imgFailed ? (
            <img
              src={VARVASAYEL_LUXURY_LOGO_PATH}
              alt={`لوگوی رسمی ${storeName}`}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover scale-[1.08]"
            />
          ) : (
            /* Precision Vector Fallback Crest (VRV Monogram + Crown) */
            <svg
              viewBox="0 0 48 48"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="w-7 h-7"
              aria-hidden="true"
            >
              <path
                d="M18 13L21 16L24 11L27 16L30 13L28.8 18H19.2L18 13Z"
                fill="url(#vrvCrownGrad)"
              />
              <path
                d="M10 19H17L24 34L31 19H38L24 41L10 19Z"
                fill="url(#vrvSilverGrad)"
              />
              <path
                d="M20 21H26.5C28.8 21 30.5 22.5 30.5 24.7C30.5 26.5 29.3 27.8 27.5 28.2L30.8 33.5H27.2L24.3 28.6H23V33.5H20V21ZM23 23.6V26.3H26.1C27.1 26.3 27.7 25.7 27.7 24.9C27.7 24.1 27.1 23.6 26.1 23.6H23Z"
                fill="#F8FAFC"
              />
              <defs>
                <linearGradient
                  id="vrvCrownGrad"
                  x1="18"
                  y1="11"
                  x2="30"
                  y2="18"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop stopColor="#C4B5FD" />
                  <stop offset="1" stopColor="#7C3AED" />
                </linearGradient>
                <linearGradient
                  id="vrvSilverGrad"
                  x1="10"
                  y1="19"
                  x2="38"
                  y2="41"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop stopColor="#F8FAFC" />
                  <stop offset="0.5" stopColor="#CBD5E1" />
                  <stop offset="1" stopColor="#94A3B8" />
                </linearGradient>
              </defs>
            </svg>
          )}
        </div>
      </div>

      {/* Wordmark Lockup */}
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span
            className={`${titleClasses} font-black tracking-tight whitespace-nowrap transition-colors ${
              isDark
                ? 'text-white group-hover:text-[#C4B5FD]'
                : 'text-[#141229] group-hover:text-[#6D28D9]'
            }`}
          >
            {storeName}
          </span>
          {showDomainBadge && (
            <span
              className={`font-latin text-[10px] font-extrabold tracking-wider uppercase whitespace-nowrap ${
                isDark ? 'text-[#C4B5FD]' : 'text-[#5B21B6]'
              }`}
            >
              VARVASAYEL.IR
            </span>
          )}
        </div>
        {showSubtitle && (
          <span
            className={`text-[10.5px] font-bold block whitespace-nowrap ${
              isDark ? 'text-slate-300' : 'text-slate-500'
            }`}
          >
            {subtitleText}
          </span>
        )}
      </div>
    </div>
  );
};
