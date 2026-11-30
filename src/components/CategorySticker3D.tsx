import React from 'react';

interface CategorySticker3DProps {
  visualKey: string;
  compact?: boolean;
}

/**
 * High-detail 3D Glossy Die-Cut Stickers for Storefront Categories.
 * Every sticker features:
 * - Multi-stop 3D lighting gradients & specular glass highlights
 * - Tactile white die-cut sticker outline + multi-layer drop shadow
 * - Playful floating secondary 3D objects that animate on card hover
 */
export const CategorySticker3D: React.FC<CategorySticker3DProps> = ({
  visualKey,
  compact = false,
}) => {
  const sizeClass = compact
    ? 'w-9 h-9'
    : 'w-20 h-20 sm:w-24 sm:h-24 transition-transform duration-500 ease-out group-hover:scale-110 group-hover:-translate-y-1 group-hover:rotate-[-3deg]';

  return (
    <div className={`relative flex items-center justify-center select-none ${sizeClass}`}>
      {renderStickerSvg(visualKey)}
    </div>
  );
};

function renderStickerSvg(key: string) {
  switch (key) {
    /* =====================================================================
       1. لوازم آشپزخانه (3D Non-Stick Pan + Sunny Egg + Mint Spatula)
       ===================================================================== */
    case 'cat-sub-kitchen':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-kitchen" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#9F1239" floodOpacity="0.22" />
            </filter>
            <linearGradient id="pan-rim" x1="20" y1="20" x2="90" y2="90" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="50%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#9F1239" />
            </linearGradient>
            <linearGradient id="pan-inner" x1="30" y1="30" x2="80" y2="80" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#334155" />
              <stop offset="100%" stopColor="#0F172A" />
            </linearGradient>
            <radialGradient id="egg-yolk" cx="40%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </radialGradient>
            <linearGradient id="spatula-mint" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#5EEAD4" />
              <stop offset="100%" stopColor="#0D9488" />
            </linearGradient>
          </defs>

          <g filter="url(#st-kitchen)">
            {/* Die-cut white sticker backing */}
            <circle cx="54" cy="56" r="40" fill="#FFFFFF" />
            <path
              d="M82 82 L106 104"
              stroke="#FFFFFF"
              strokeWidth="18"
              strokeLinecap="round"
            />

            {/* Pan Handle */}
            <path
              d="M80 80 L105 103"
              stroke="url(#pan-rim)"
              strokeWidth="11"
              strokeLinecap="round"
            />
            <circle cx="101" cy="99" r="2.3" fill="#FFF1F2" />

            {/* Outer 3D Pan Body */}
            <circle cx="54" cy="56" r="35" fill="url(#pan-rim)" />
            {/* Inner Non-stick Cooking Surface */}
            <circle cx="54" cy="56" r="29" fill="url(#pan-inner)" />
            {/* Specular Rim Highlight */}
            <path
              d="M31 39 A27 27 0 0 1 73 33"
              stroke="#FDA4AF"
              strokeWidth="2.5"
              strokeLinecap="round"
              opacity="0.7"
            />

            {/* 3D Sunny-Side-Up Egg */}
            <path
              d="M38 54 C36 44, 48 37, 58 40 C68 42, 74 51, 71 61 C69 70, 56 74, 46 70 C39 67, 39 60, 38 54 Z"
              fill="#FFFFFF"
            />
            <circle cx="55" cy="55" r="10.5" fill="url(#egg-yolk)" />
            {/* Yolk 3D Gloss */}
            <ellipse cx="52" cy="51" rx="3.8" ry="2.2" transform="rotate(-25 52 51)" fill="#FFFFFF" opacity="0.85" />

            {/* Floating Mint Spatula Sticker */}
            <g transform="translate(6, -4)">
              <rect
                x="68"
                y="16"
                width="22"
                height="26"
                rx="6"
                transform="rotate(28 68 16)"
                fill="#FFFFFF"
                stroke="#FFFFFF"
                strokeWidth="4"
              />
              <rect
                x="68"
                y="16"
                width="22"
                height="26"
                rx="5"
                transform="rotate(28 68 16)"
                fill="url(#spatula-mint)"
              />
              <line x1="69" y1="24" x2="64" y2="33" stroke="#CCFBF1" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="74" y1="27" x2="69" y2="36" stroke="#CCFBF1" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="79" y1="30" x2="74" y2="39" stroke="#CCFBF1" strokeWidth="2.2" strokeLinecap="round" />
            </g>

            {/* Cute Chef Sparkles */}
            <path d="M22 28 L24 33 L29 35 L24 37 L22 42 L20 37 L15 35 L20 33 Z" fill="#F59E0B" />
          </g>
        </svg>
      );

    /* =====================================================================
       2. ابزار و تعمیرات (3D Cordless Power Drill + Chrome Wrench + Sparks)
       ===================================================================== */
    case 'cat-sub-tools':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-tools" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#B45309" floodOpacity="0.24" />
            </filter>
            <linearGradient id="drill-body" x1="20" y1="25" x2="85" y2="85" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="55%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="chrome-wrench" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="50%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#64748B" />
            </linearGradient>
          </defs>

          <g filter="url(#st-tools)">
            {/* Die-cut white sticker backing */}
            <rect x="18" y="22" width="84" height="78" rx="28" fill="#FFFFFF" />

            {/* Crossed 3D Chrome Wrench in Background */}
            <g transform="rotate(-35 60 60)">
              <rect x="53" y="16" width="14" height="86" rx="7" fill="url(#chrome-wrench)" stroke="#475569" strokeWidth="1.5" />
              <circle cx="60" cy="22" r="13" fill="url(#chrome-wrench)" stroke="#475569" strokeWidth="1.5" />
              <path d="M55 12 L55 21 L65 21 L65 12" fill="#FFFFFF" />
              <circle cx="60" cy="96" r="10" fill="url(#chrome-wrench)" stroke="#475569" strokeWidth="1.5" />
              <circle cx="60" cy="96" r="4.5" fill="#FFFFFF" />
            </g>

            {/* 3D Cordless Power Drill */}
            {/* Drill Chuck & Bit */}
            <path d="M20 47 L33 47 L33 55 L20 55 Z" fill="#64748B" />
            <path d="M12 51 L21 51" stroke="#334155" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M32 43 L42 40 L42 62 L32 59 Z" fill="#1E293B" />

            {/* Main Yellow/Orange 3D Drill Body */}
            <rect x="40" y="34" width="50" height="34" rx="12" fill="url(#drill-body)" />
            {/* Dark Grip Vent */}
            <rect x="66" y="40" width="16" height="10" rx="4" fill="#1E293B" />
            {/* Gloss Highlight */}
            <path d="M46 39 H78" stroke="#FEF08A" strokeWidth="3" strokeLinecap="round" opacity="0.8" />

            {/* Drill Handle & Battery Base */}
            <path d="M58 66 L76 66 L70 92 L52 92 Z" fill="url(#drill-body)" />
            <path d="M53 68 L58 68 L56 76 L51 76 Z" fill="#EF4444" />
            <rect x="46" y="88" width="30" height="12" rx="5" fill="#1E293B" />
            <rect x="52" y="92" width="18" height="4" rx="2" fill="#F59E0B" />

            {/* Energy Bolt Badge */}
            <path d="M88 18 L81 30 H88 L84 41 L96 27 H89 L93 18 Z" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.5" strokeLinejoin="round" />
          </g>
        </svg>
      );

    /* =====================================================================
       3. جانبی موبایل (3D Smartphone + Floating Wireless Headphones + Fast Charge)
       ===================================================================== */
    case 'cat-sub-mobile':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-mobile" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#4C1D95" floodOpacity="0.24" />
            </filter>
            <linearGradient id="phone-screen" x1="30" y1="20" x2="80" y2="100" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="50%" stopColor="#6D28D9" />
              <stop offset="100%" stopColor="#3B0764" />
            </linearGradient>
            <linearGradient id="headphone-grad" x1="20" y1="20" x2="100" y2="90" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#4F46E5" />
            </linearGradient>
          </defs>

          <g filter="url(#st-mobile)">
            {/* Die-cut white sticker backing */}
            <rect x="18" y="14" width="84" height="92" rx="28" fill="#FFFFFF" />

            {/* 3D Smartphone tilted slightly */}
            <g transform="rotate(-6 54 60)">
              <rect x="31" y="20" width="44" height="78" rx="11" fill="#1E1B4B" />
              <rect x="34" y="23" width="38" height="72" rx="9" fill="url(#phone-screen)" />
              {/* Dynamic Island */}
              <rect x="47" y="26" width="12" height="3.5" rx="1.75" fill="#0F172A" />
              {/* Screen Glass Reflection */}
              <path d="M36 35 L58 24 H66 L36 52 Z" fill="#FFFFFF" opacity="0.16" />
              {/* Music Equalizer Bars on Screen */}
              <rect x="43" y="54" width="4" height="14" rx="2" fill="#38BDF8" />
              <rect x="51" y="46" width="4" height="22" rx="2" fill="#F472B6" />
              <rect x="59" y="50" width="4" height="18" rx="2" fill="#A7F3D0" />
            </g>

            {/* 3D Floating Wireless Headphones Arch */}
            <path
              d="M24 62 C24 34, 96 34, 96 62"
              stroke="url(#headphone-grad)"
              strokeWidth="8"
              strokeLinecap="round"
            />
            {/* Left & Right 3D Ear Cups */}
            <rect x="17" y="55" width="14" height="24" rx="7" fill="url(#headphone-grad)" stroke="#FFFFFF" strokeWidth="2.5" />
            <rect x="89" y="55" width="14" height="24" rx="7" fill="url(#headphone-grad)" stroke="#FFFFFF" strokeWidth="2.5" />

            {/* Fast Charge Badge */}
            <circle cx="86" cy="86" r="13" fill="#10B981" stroke="#FFFFFF" strokeWidth="3" />
            <path d="M87 78 L81 87 H86 L85 94 L92 85 H87 L87 78 Z" fill="#FEF08A" />
          </g>
        </svg>
      );

    /* =====================================================================
       4. تجهیزات سلامت (3D Pulse Monitor + Glossy Heart + Vital Wave)
       ===================================================================== */
    case 'cat-sub-health':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-health" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#0F766E" floodOpacity="0.22" />
            </filter>
            <linearGradient id="monitor-teal" x1="20" y1="20" x2="85" y2="90" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2DD4BF" />
              <stop offset="100%" stopColor="#0F766E" />
            </linearGradient>
            <linearGradient id="heart-3d" x1="55" y1="20" x2="100" y2="75" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="50%" stopColor="#E11D48" />
              <stop offset="100%" stopColor="#9F1239" />
            </linearGradient>
          </defs>

          <g filter="url(#st-health)">
            {/* Die-cut white sticker backing */}
            <rect x="16" y="18" width="88" height="84" rx="28" fill="#FFFFFF" />

            {/* 3D Smart BP & Health Monitor Body */}
            <rect x="22" y="26" width="58" height="66" rx="16" fill="url(#monitor-teal)" />
            <rect x="28" y="32" width="46" height="38" rx="10" fill="#0F172A" />

            {/* DigitalSYS / DIA Readout + ECG Pulse Line */}
            <path
              d="M33 52 H41 L45 42 L51 60 L56 47 L60 52 H69"
              stroke="#34D399"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="51" cy="80" r="6" fill="#CCFBF1" />
            <circle cx="51" cy="80" r="3" fill="#0D9488" />

            {/* Floating 3D Glossy Heart Sticker */}
            <g transform="translate(4, 2)">
              <path
                d="M80 34 C75 26, 63 27, 63 38 C63 49, 80 59, 80 63 C80 59, 97 49, 97 38 C97 27, 85 26, 80 34 Z"
                fill="url(#heart-3d)"
                stroke="#FFFFFF"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              {/* Specular Shine on Heart */}
              <ellipse cx="72" cy="35" rx="3.5" ry="2" transform="rotate(-30 72 35)" fill="#FFFFFF" opacity="0.8" />
            </g>
          </g>
        </svg>
      );

    /* =====================================================================
       5. آرایشی و بهداشتی (3D Rose-Gold Perfume Flacon + Skincare Dropper)
       ===================================================================== */
    case 'cat-sub-beauty':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-beauty" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#9D174D" floodOpacity="0.22" />
            </filter>
            <linearGradient id="perfume-glass" x1="25" y1="35" x2="80" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F472B6" />
              <stop offset="55%" stopColor="#DB2777" />
              <stop offset="100%" stopColor="#7E22CE" />
            </linearGradient>
            <linearGradient id="gold-cap" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>

          <g filter="url(#st-beauty)">
            {/* Die-cut white sticker backing */}
            <rect x="18" y="16" width="84" height="88" rx="28" fill="#FFFFFF" />

            {/* 3D Luxury Perfume Bottle */}
            {/* Golden Cap & Collar */}
            <rect x="42" y="20" width="22" height="12" rx="4" fill="url(#gold-cap)" />
            <rect x="46" y="32" width="14" height="6" fill="#FDE68A" />
            {/* Atomizer Puff Ball */}
            <circle cx="80" cy="27" r="7" fill="#F43F5E" />
            <path d="M60 34 Q70 27 74 27" stroke="url(#gold-cap)" strokeWidth="2.5" fill="none" />

            {/* Faceted 3D Perfume Flacon */}
            <rect x="28" y="38" width="50" height="56" rx="16" fill="url(#perfume-glass)" />
            {/* Glass Highlight */}
            <path d="M35 46 V84" stroke="#FCE7F3" strokeWidth="4" strokeLinecap="round" opacity="0.65" />
            {/* Front Luxury Label */}
            <rect x="41" y="54" width="24" height="24" rx="6" fill="#FFF1F2" stroke="url(#gold-cap)" strokeWidth="2" />
            <circle cx="53" cy="66" r="5" fill="#F472B6" opacity="0.6" />

            {/* Floating 3D Serum Dropper Bottle */}
            <g transform="translate(8, 6)">
              <rect x="70" y="54" width="20" height="34" rx="7" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="3" />
              <rect x="75" y="45" width="10" height="9" rx="2" fill="url(#gold-cap)" />
              <path d="M76 38 C76 33, 84 33, 84 38 L84 45 H76 Z" fill="#FFFFFF" />
            </g>

            {/* Sparkle Star */}
            <path d="M26 26 L28 31 L33 33 L28 35 L26 40 L24 35 L19 33 L24 31 Z" fill="#F59E0B" />
          </g>
        </svg>
      );

    /* =====================================================================
       6. کمپینگ و سفر (3D Glowing Camping Lantern + Tent + Starry Moon)
       ===================================================================== */
    case 'cat-sub-camping':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-camping" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#0369A1" floodOpacity="0.22" />
            </filter>
            <radialGradient id="lantern-glow" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="55%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#EA580C" />
            </radialGradient>
            <linearGradient id="lantern-shell" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#0F766E" />
            </linearGradient>
          </defs>

          <g filter="url(#st-camping)">
            {/* Die-cut white sticker backing */}
            <rect x="16" y="16" width="88" height="88" rx="28" fill="#FFFFFF" />

            {/* 3D Camping Lantern */}
            {/* Handle Arch */}
            <path d="M38 30 C38 18, 66 18, 66 30" stroke="#475569" strokeWidth="3.5" strokeLinecap="round" />
            {/* Lantern Roof */}
            <path d="M30 36 L52 24 L74 36 Z" fill="url(#lantern-shell)" />
            <rect x="33" y="35" width="38" height="6" rx="3" fill="#0F172A" />

            {/* Glowing Glass Core */}
            <rect x="36" y="41" width="32" height="36" rx="8" fill="url(#lantern-glow)" />
            {/* Lantern Guard Bars */}
            <line x1="44" y1="41" x2="44" y2="77" stroke="#0F172A" strokeWidth="2.5" opacity="0.65" />
            <line x1="60" y1="41" x2="60" y2="77" stroke="#0F172A" strokeWidth="2.5" opacity="0.65" />
            {/* Warm Core Flame/Filament */}
            <circle cx="52" cy="59" r="7" fill="#FFFFFF" opacity="0.9" />

            {/* Lantern Base */}
            <rect x="32" y="76" width="40" height="14" rx="6" fill="url(#lantern-shell)" />
            <circle cx="52" cy="83" r="3.5" fill="#FBBF24" />

            {/* Floating 3D Orange Tent Badge */}
            <path
              d="M66 92 L84 62 L102 92 Z"
              fill="#F97316"
              stroke="#FFFFFF"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path d="M84 64 L77 92 H91 Z" fill="#7C2D12" />

            {/* Golden Crescent Moon */}
            <path
              d="M84 24 A10 10 0 1 0 94 36 A8 8 0 1 1 84 24 Z"
              fill="#F59E0B"
            />
          </g>
        </svg>
      );

    /* =====================================================================
       7. لوازم خانگی (Main Dept: 3D Smart Home Appliances + Cozy House)
       ===================================================================== */
    case 'cat-home':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-home" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#1D4ED8" floodOpacity="0.22" />
            </filter>
            <linearGradient id="home-roof" x1="20" y1="20" x2="95" y2="60" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
            <linearGradient id="home-walls" x1="25" y1="45" x2="90" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
          </defs>

          <g filter="url(#st-home)">
            <rect x="16" y="16" width="88" height="88" rx="28" fill="#FFFFFF" />

            {/* 3D Cozy Smart Home */}
            <path d="M30 52 L60 26 L90 52 V90 C90 94 87 96 83 96 H37 C33 96 30 94 30 90 Z" fill="url(#home-walls)" />
            {/* 3D Overhanging Coral Roof */}
            <path
              d="M22 55 L60 22 L98 55"
              stroke="url(#home-roof)"
              strokeWidth="11"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Glowing Warm Window */}
            <rect x="43" y="54" width="18" height="18" rx="5" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="2.5" />
            <line x1="52" y1="54" x2="52" y2="72" stroke="#F59E0B" strokeWidth="2" />
            <line x1="43" y1="63" x2="61" y2="63" stroke="#F59E0B" strokeWidth="2" />

            {/* Smart Appliance / Heater Mini Sticker */}
            <rect x="68" y="58" width="24" height="36" rx="8" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
            <circle cx="80" cy="72" r="7" fill="#FB7185" />
            <circle cx="80" cy="72" r="3.5" fill="#FEF08A" />
            <rect x="74" y="84" width="12" height="3" rx="1.5" fill="#38BDF8" />
          </g>
        </svg>
      );

    /* =====================================================================
       8. لوازم دیجیتال (Main Dept: 3D Laptop + Smartwatch + Speaker)
       ===================================================================== */
    case 'cat-digital':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-digital" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#4F46E5" floodOpacity="0.22" />
            </filter>
            <linearGradient id="laptop-scr" x1="25" y1="25" x2="90" y2="75" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B5CF6" />
              <stop offset="50%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#0EA5E9" />
            </linearGradient>
          </defs>

          <g filter="url(#st-digital)">
            <rect x="14" y="18" width="92" height="84" rx="28" fill="#FFFFFF" />

            {/* 3D Ultrabook Screen */}
            <rect x="26" y="28" width="62" height="42" rx="8" fill="#1E1B4B" />
            <rect x="30" y="32" width="54" height="34" rx="5" fill="url(#laptop-scr)" />
            <path d="M32 42 L56 32 H68 L32 58 Z" fill="#FFFFFF" opacity="0.22" />

            {/* 3D Laptop Base */}
            <path d="M18 70 H96 L90 79 H24 Z" fill="#94A3B8" />
            <path d="M18 70 H96 V73 H18 Z" fill="#CBD5E1" />

            {/* Floating 3D Smartwatch Sticker */}
            <g transform="translate(6, 4)">
              <rect x="74" y="42" width="14" height="38" rx="5" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="2.5" />
              <rect x="69" y="49" width="24" height="24" rx="7" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="81" cy="61" r="6" stroke="#38BDF8" strokeWidth="2.5" />
              <path d="M81 58 V61 L83 63" stroke="#FEF08A" strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>
        </svg>
      );

    /* =====================================================================
       9. لوازم شخصی (Main Dept: 3D Electric Groomer + Massage Gun + Sparkle)
       ===================================================================== */
    case 'cat-personal':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-personal" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#BE185D" floodOpacity="0.22" />
            </filter>
            <linearGradient id="groomer-body" x1="30" y1="25" x2="75" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F43F5E" />
              <stop offset="50%" stopColor="#DB2777" />
              <stop offset="100%" stopColor="#831843" />
            </linearGradient>
          </defs>

          <g filter="url(#st-personal)">
            <rect x="16" y="16" width="88" height="88" rx="28" fill="#FFFFFF" />

            {/* 3D Rotary Shaver / Personal Care Device */}
            <circle cx="42" cy="34" r="9" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />
            <circle cx="58" cy="34" r="9" fill="#CBD5E1" stroke="#475569" strokeWidth="2" />
            <circle cx="50" cy="26" r="9" fill="#E2E8F0" stroke="#475569" strokeWidth="2" />

            <path
              d="M35 42 C35 38, 65 38, 65 42 L61 88 C61 93, 39 93, 39 88 Z"
              fill="url(#groomer-body)"
            />
            <rect x="45" y="54" width="10" height="18" rx="5" fill="#FCE7F3" opacity="0.85" />
            <circle cx="50" cy="59" r="3" fill="#DB2777" />

            {/* Floating 3D Fascia Massage Gun Mini Sticker */}
            <g transform="translate(4, 4)">
              <rect x="64" y="48" width="28" height="14" rx="6" fill="#6D28D9" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="94" cy="55" r="6" fill="#0F172A" stroke="#FFFFFF" strokeWidth="2" />
              <rect x="70" y="60" width="10" height="24" rx="4" fill="#4C1D95" stroke="#FFFFFF" strokeWidth="2" />
            </g>
          </g>
        </svg>
      );

    /* =====================================================================
       10. مد و پوشاک (Main Dept: 3D Puffer Jacket + Luxury Watch)
       ===================================================================== */
    case 'cat-fashion':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-fashion" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#047857" floodOpacity="0.22" />
            </filter>
            <linearGradient id="jacket-teal" x1="20" y1="20" x2="90" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#14B8A6" />
              <stop offset="55%" stopColor="#0D9488" />
              <stop offset="100%" stopColor="#115E59" />
            </linearGradient>
          </defs>

          <g filter="url(#st-fashion)">
            <rect x="16" y="16" width="88" height="88" rx="28" fill="#FFFFFF" />

            {/* 3D Puffer Windbreaker Jacket */}
            <path
              d="M42 26 L56 26 L66 34 L82 44 L74 58 L66 52 V88 H32 V52 L24 58 L16 44 L32 34 Z"
              transform="translate(8, 2)"
              fill="url(#jacket-teal)"
            />
            {/* Jacket Collar & Zipper */}
            <path d="M48 28 L57 38 L66 28" stroke="#CCFBF1" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="57" y1="38" x2="57" y2="90" stroke="#FDE68A" strokeWidth="2.5" />
            {/* Puffer Quilted Lines */}
            <line x1="40" y1="54" x2="74" y2="54" stroke="#0F766E" strokeWidth="2" />
            <line x1="40" y1="70" x2="74" y2="70" stroke="#0F766E" strokeWidth="2" />

            {/* Floating Gold Luxury Watch Sticker */}
            <g transform="translate(8, 6)">
              <rect x="74" y="48" width="12" height="36" rx="4" fill="#B45309" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="80" cy="66" r="11" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="2.5" />
              <circle cx="80" cy="66" r="7.5" fill="#1E1B4B" />
              <path d="M80 62 V66 L83 68" stroke="#FEF08A" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </g>
        </svg>
      );

    /* =====================================================================
       11. ورزش و سرگرمی (Main Dept: 3D Thermal Flask + Dumbbell + Star)
       ===================================================================== */
    case 'cat-sports':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-sports" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#C2410C" floodOpacity="0.22" />
            </filter>
            <linearGradient id="flask-orange" x1="30" y1="20" x2="75" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB923C" />
              <stop offset="50%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#C2410C" />
            </linearGradient>
          </defs>

          <g filter="url(#st-sports)">
            <rect x="16" y="16" width="88" height="88" rx="28" fill="#FFFFFF" />

            {/* 3D Vacuum Sports Flask */}
            <rect x="38" y="20" width="20" height="10" rx="4" fill="#1E293B" />
            <path d="M58 23 H65 C68 23 68 28 65 28 H58" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
            <rect x="33" y="32" width="30" height="60" rx="11" fill="url(#flask-orange)" />
            <path d="M39 40 V82" stroke="#FFEDD5" strokeWidth="3.5" strokeLinecap="round" opacity="0.7" />

            {/* 3D Crossed Dumbbell Sticker in Front */}
            <g transform="rotate(-22 74 72)">
              <rect x="54" y="68" width="40" height="8" rx="4" fill="#64748B" stroke="#FFFFFF" strokeWidth="2" />
              <rect x="48" y="60" width="10" height="24" rx="4" fill="#0EA5E9" stroke="#FFFFFF" strokeWidth="2.5" />
              <rect x="90" y="60" width="10" height="24" rx="4" fill="#0EA5E9" stroke="#FFFFFF" strokeWidth="2.5" />
            </g>
          </g>
        </svg>
      );

    /* =====================================================================
       12. لوازم خودرو (Main Dept: 3D Sporty Car + Magnetic Phone Holder)
       ===================================================================== */
    case 'cat-auto':
    default:
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full overflow-visible" fill="none">
          <defs>
            <filter id="st-auto" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="6" stdDeviation="5" floodColor="#15803D" floodOpacity="0.22" />
            </filter>
            <linearGradient id="car-green" x1="20" y1="35" x2="95" y2="85" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#84CC16" />
              <stop offset="50%" stopColor="#16A34A" />
              <stop offset="100%" stopColor="#15803D" />
            </linearGradient>
          </defs>

          <g filter="url(#st-auto)">
            <rect x="14" y="18" width="92" height="84" rx="28" fill="#FFFFFF" />

            {/* 3D Sporty Car Front View */}
            <path
              d="M32 54 L42 36 H78 L88 54 L96 62 V80 C96 83 94 85 90 85 H30 C26 85 24 83 24 80 V62 Z"
              fill="url(#car-green)"
            />
            {/* Windshield */}
            <path d="M38 53 L45 41 H75 L82 53 Z" fill="#1E293B" />
            <path d="M42 51 L48 42 H58 L49 51 Z" fill="#38BDF8" opacity="0.45" />

            {/* Glowing LED Headlights */}
            <rect x="29" y="61" width="14" height="7" rx="3.5" fill="#FEF08A" />
            <rect x="77" y="61" width="14" height="7" rx="3.5" fill="#FEF08A" />
            {/* Front Grille */}
            <rect x="47" y="63" width="26" height="9" rx="4" fill="#0F172A" />

            {/* Wheels */}
            <rect x="28" y="80" width="14" height="10" rx="4" fill="#0F172A" />
            <rect x="78" y="80" width="14" height="10" rx="4" fill="#0F172A" />

            {/* Turbo Lightning Badge */}
            <circle cx="88" cy="32" r="11" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="2.5" />
            <path d="M89 25 L84 33 H88 L87 39 L93 31 H89 Z" fill="#FFFFFF" />
          </g>
        </svg>
      );
  }
}
