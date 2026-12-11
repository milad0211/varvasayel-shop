import {
  BatteryCharging,
  Car,
  Dumbbell,
  Flame,
  Gauge,
  Headphones,
  HeartPulse,
  Home,
  Lamp,
  Laptop,
  Package,
  PenTool,
  Shirt,
  ShowerHead,
  Sparkles,
  Utensils,
  Watch,
  Wrench,
} from 'lucide-react';
import { useState } from 'react';
import { CategorySticker3D } from './CategorySticker3D';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  compact?: boolean;
  width?: number;
  height?: number;
  aspectRatio?: string;
  priority?: boolean;
}

const VISUAL_MAP: Record<
  string,
  {
    label: string;
    subtitle: string;
    surfaceGradient: string;
    haloBg: string;
    iconBg: string;
    iconColor: string;
    badgeTone: string;
    Icon: typeof Package;
    isCategory?: boolean;
  }
> = {
  'visual:pan': {
    label: 'ماهیتابه نچسب فانتزی',
    subtitle: 'KITCHENWARE',
    surfaceGradient: 'from-[#FFF4E6] via-[#FFF9F2] to-[#FDE2E4]',
    haloBg: 'bg-rose-200/55',
    iconBg: 'bg-gradient-to-br from-rose-500 to-amber-500',
    iconColor: 'text-white',
    badgeTone: 'text-rose-700 bg-rose-100/80',
    Icon: Utensils,
  },
  'visual:jacket': {
    label: 'کاپشن ضدباد مردانه',
    subtitle: 'THE NORTH FACE',
    surfaceGradient: 'from-[#E0F2FE] via-[#F0F9FF] to-[#EDE9FE]',
    haloBg: 'bg-sky-200/60',
    iconBg: 'bg-gradient-to-br from-sky-600 to-indigo-600',
    iconColor: 'text-white',
    badgeTone: 'text-indigo-700 bg-indigo-100/80',
    Icon: Shirt,
  },
  'visual:foil': {
    label: 'فویل آلومینیوم پشت چسبدار',
    subtitle: 'HOME PROTECT',
    surfaceGradient: 'from-[#DCFCE7] via-[#F0FDF4] to-[#D4F5EE]',
    haloBg: 'bg-emerald-200/55',
    iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    iconColor: 'text-white',
    badgeTone: 'text-emerald-800 bg-emerald-100/80',
    Icon: Home,
  },
  'visual:engrave': {
    label: 'قلم حکاکی چندمنظوره',
    subtitle: 'ENGRAVE PRO',
    surfaceGradient: 'from-[#EDE9FE] via-[#F5F3FF] to-[#DBEAFE]',
    haloBg: 'bg-violet-200/60',
    iconBg: 'bg-gradient-to-br from-violet-600 to-blue-600',
    iconColor: 'text-white',
    badgeTone: 'text-violet-700 bg-violet-100/80',
    Icon: PenTool,
  },
  'visual:wiper': {
    label: 'شیشه‌پاک‌کن مغناطیسی',
    subtitle: 'MAGNETIC CLEAN',
    surfaceGradient: 'from-[#D4F0FC] via-[#F0F9FF] to-[#D5F5EE]',
    haloBg: 'bg-cyan-200/60',
    iconBg: 'bg-gradient-to-br from-sky-500 to-cyan-600',
    iconColor: 'text-white',
    badgeTone: 'text-sky-800 bg-sky-100/80',
    Icon: Sparkles,
  },
  'visual:wrench': {
    label: 'آچار ۴۸ کاره تایگر',
    subtitle: 'TIGER CR-V',
    surfaceGradient: 'from-[#FEF3C7] via-[#FFFBEB] to-[#FFEDD5]',
    haloBg: 'bg-amber-200/60',
    iconBg: 'bg-gradient-to-br from-amber-500 to-orange-600',
    iconColor: 'text-white',
    badgeTone: 'text-amber-800 bg-amber-100/80',
    Icon: Wrench,
  },
  'visual:scale': {
    label: 'ترازو آویز دیجیتال ۵۰kg',
    subtitle: 'DIGITAL SCALE',
    surfaceGradient: 'from-[#EEF8C6] via-[#F7FEE7] to-[#DCFCE7]',
    haloBg: 'bg-lime-200/65',
    iconBg: 'bg-gradient-to-br from-lime-600 to-emerald-600',
    iconColor: 'text-white',
    badgeTone: 'text-lime-900 bg-lime-200/70',
    Icon: Gauge,
  },
  'visual:shower': {
    label: 'سردوش توربو فیلتردار',
    subtitle: 'TURBO SPA',
    surfaceGradient: 'from-[#D4F0FC] via-[#ECFEFF] to-[#E0E7FF]',
    haloBg: 'bg-sky-200/65',
    iconBg: 'bg-gradient-to-br from-sky-500 to-blue-600',
    iconColor: 'text-white',
    badgeTone: 'text-sky-800 bg-sky-100/80',
    Icon: ShowerHead,
  },
  'visual:bp': {
    label: 'فشارسنج مچی سخنگو',
    subtitle: 'INTELLIGENT BP',
    surfaceGradient: 'from-[#D8F8DF] via-[#ECFDF5] to-[#D4F5EE]',
    haloBg: 'bg-emerald-200/60',
    iconBg: 'bg-gradient-to-br from-emerald-500 to-teal-600',
    iconColor: 'text-white',
    badgeTone: 'text-emerald-800 bg-emerald-100/80',
    Icon: HeartPulse,
  },
  'visual:heater': {
    label: 'هیتر برقی ریموت‌دار',
    subtitle: 'WARMAIR SMART',
    surfaceGradient: 'from-[#FFE4E6] via-[#FFF1F2] to-[#FFEDD5]',
    haloBg: 'bg-rose-200/65',
    iconBg: 'bg-gradient-to-br from-[#EF476F] to-orange-500',
    iconColor: 'text-white',
    badgeTone: 'text-rose-800 bg-rose-100/80',
    Icon: Flame,
  },
  'visual:flask': {
    label: 'فلاسک استیل کوهنوردی',
    subtitle: 'STEEL 304',
    surfaceGradient: 'from-[#D4F5EE] via-[#F0FDFA] to-[#D4F0FC]',
    haloBg: 'bg-teal-200/60',
    iconBg: 'bg-gradient-to-br from-teal-500 to-sky-600',
    iconColor: 'text-white',
    badgeTone: 'text-teal-800 bg-teal-100/80',
    Icon: Dumbbell,
  },
  'visual:carcharger': {
    label: 'شارژر فندکی سوپرفست ۶۵ وات',
    subtitle: 'PD 3.0 + QC 4.0',
    surfaceGradient: 'from-[#FEF3C7] via-[#FFFBEB] to-[#E0E7FF]',
    haloBg: 'bg-amber-200/60',
    iconBg: 'bg-gradient-to-br from-amber-500 to-indigo-600',
    iconColor: 'text-white',
    badgeTone: 'text-indigo-800 bg-indigo-100/80',
    Icon: BatteryCharging,
  },
  'visual:massager': {
    label: 'ماساژور تفنگی عضلانی ۶ سرعته',
    subtitle: 'FASCIA GUN PRO',
    surfaceGradient: 'from-[#FCE7F3] via-[#FDF2F8] to-[#EDE9FE]',
    haloBg: 'bg-pink-200/60',
    iconBg: 'bg-gradient-to-br from-pink-600 to-violet-600',
    iconColor: 'text-white',
    badgeTone: 'text-pink-800 bg-pink-100/80',
    Icon: Sparkles,
  },
  'visual:camplight': {
    label: 'چراغ قوه و فانوس شارژی کمپینگ',
    subtitle: 'SOLAR & USB-C',
    surfaceGradient: 'from-[#ECFCCB] via-[#F7FEE7] to-[#FEF3C7]',
    haloBg: 'bg-lime-200/60',
    iconBg: 'bg-gradient-to-br from-emerald-600 to-amber-500',
    iconColor: 'text-white',
    badgeTone: 'text-emerald-900 bg-emerald-100/80',
    Icon: Lamp,
  },
  'visual:headset': {
    label: 'هدفون بی‌سیم نویزکنسلینگ ANC',
    subtitle: 'HI-RES AUDIO',
    surfaceGradient: 'from-[#EDE9FE] via-[#F5F3FF] to-[#E0F2FE]',
    haloBg: 'bg-violet-200/65',
    iconBg: 'bg-gradient-to-br from-violet-600 to-indigo-600',
    iconColor: 'text-white',
    badgeTone: 'text-violet-800 bg-violet-100/80',
    Icon: Headphones,
  },
  'visual:vacuum': {
    label: 'جاروبرقی شارژی دوکاره خودرو و منزل',
    subtitle: 'TURBO SUCTION',
    surfaceGradient: 'from-[#E0F2FE] via-[#F0F9FF] to-[#CCFBF1]',
    haloBg: 'bg-sky-200/65',
    iconBg: 'bg-gradient-to-br from-sky-600 to-teal-600',
    iconColor: 'text-white',
    badgeTone: 'text-teal-800 bg-teal-100/80',
    Icon: Car,
  },
  // Clean Corporate Pastel Category Cards (No confusing X marks!)
  'cat-home': {
    label: 'لوازم خانگی',
    subtitle: 'HOME & LIVING',
    surfaceGradient: 'from-[#E0F2FE]/85 via-[#F0F9FF] to-[#DBEAFE]/75',
    haloBg: 'bg-[#BAE6FD]/75',
    iconBg: 'bg-gradient-to-br from-[#0284C7] to-[#2563EB]',
    iconColor: 'text-white',
    badgeTone: 'text-sky-800',
    Icon: Home,
    isCategory: true,
  },
  'cat-digital': {
    label: 'لوازم دیجیتال',
    subtitle: 'TECH & MOBILE',
    surfaceGradient: 'from-[#EDE9FE]/85 via-[#F5F3FF] to-[#E0E7FF]/75',
    haloBg: 'bg-[#DDD6FE]/80',
    iconBg: 'bg-gradient-to-br from-[#6D28D9] via-[#4F46E5] to-[#7C3AED]',
    iconColor: 'text-white',
    badgeTone: 'text-violet-800',
    Icon: Laptop,
    isCategory: true,
  },
  'cat-personal': {
    label: 'لوازم شخصی',
    subtitle: 'PERSONAL CARE',
    surfaceGradient: 'from-[#FCE7F3]/85 via-[#FDF2F8] to-[#FFE4E6]/75',
    haloBg: 'bg-[#FBCFE8]/75',
    iconBg: 'bg-gradient-to-br from-[#DB2777] to-[#E11D48]',
    iconColor: 'text-white',
    badgeTone: 'text-pink-800',
    Icon: Watch,
    isCategory: true,
  },
  'cat-fashion': {
    label: 'مد و پوشاک',
    subtitle: 'APPAREL & STYLE',
    surfaceGradient: 'from-[#CCFBF1]/85 via-[#F0FDFA] to-[#D1FAE5]/75',
    haloBg: 'bg-[#99F6E4]/75',
    iconBg: 'bg-gradient-to-br from-[#0D9488] to-[#059669]',
    iconColor: 'text-white',
    badgeTone: 'text-teal-800',
    Icon: Shirt,
    isCategory: true,
  },
  'cat-sports': {
    label: 'ورزش و سرگرمی',
    subtitle: 'OUTDOOR & GEAR',
    surfaceGradient: 'from-[#FEF3C7]/85 via-[#FFFBEB] to-[#FFEDD5]/75',
    haloBg: 'bg-[#FDE68A]/75',
    iconBg: 'bg-gradient-to-br from-[#F59E0B] to-[#EA580C]',
    iconColor: 'text-white',
    badgeTone: 'text-amber-800',
    Icon: Dumbbell,
    isCategory: true,
  },
  'cat-auto': {
    label: 'لوازم خودرو',
    subtitle: 'AUTOMOTIVE',
    surfaceGradient: 'from-[#ECFCCB]/85 via-[#F7FEE7] to-[#DCFCE7]/75',
    haloBg: 'bg-[#D9F99D]/80',
    iconBg: 'bg-gradient-to-br from-[#65A30D] to-[#16A34A]',
    iconColor: 'text-white',
    badgeTone: 'text-lime-800',
    Icon: Car,
    isCategory: true,
  },
  // 6 Distinct Specialized Sub-Category Cards for Hero Grid (Zero Duplication with Main Departments)
  'cat-sub-kitchen': {
    label: 'لوازم آشپزخانه',
    subtitle: 'KITCHEN & DINING',
    surfaceGradient: 'from-[#FFE4E6]/85 via-[#FFF1F2] to-[#FECDD3]/75',
    haloBg: 'bg-[#FDA4AF]/75',
    iconBg: 'bg-gradient-to-br from-[#E11D48] to-[#F43F5E]',
    iconColor: 'text-white',
    badgeTone: 'text-rose-800',
    Icon: Utensils,
    isCategory: true,
  },
  'cat-sub-tools': {
    label: 'ابزار و تعمیرات',
    subtitle: 'TOOLS & REPAIR',
    surfaceGradient: 'from-[#FEF3C7]/85 via-[#FFFBEB] to-[#FDE68A]/75',
    haloBg: 'bg-[#FCD34D]/75',
    iconBg: 'bg-gradient-to-br from-[#D97706] to-[#EA580C]',
    iconColor: 'text-white',
    badgeTone: 'text-amber-800',
    Icon: Wrench,
    isCategory: true,
  },
  'cat-sub-mobile': {
    label: 'جانبی موبایل',
    subtitle: 'MOBILE GADGETS',
    surfaceGradient: 'from-[#EDE9FE]/85 via-[#F5F3FF] to-[#DDD6FE]/75',
    haloBg: 'bg-[#C4B5FD]/80',
    iconBg: 'bg-gradient-to-br from-[#6D28D9] to-[#4F46E5]',
    iconColor: 'text-white',
    badgeTone: 'text-violet-800',
    Icon: Headphones,
    isCategory: true,
  },
  'cat-sub-health': {
    label: 'تجهیزات سلامت',
    subtitle: 'HEALTH & CARE',
    surfaceGradient: 'from-[#CCFBF1]/85 via-[#F0FDFA] to-[#99F6E4]/75',
    haloBg: 'bg-[#5EEAD4]/75',
    iconBg: 'bg-gradient-to-br from-[#0D9488] to-[#059669]',
    iconColor: 'text-white',
    badgeTone: 'text-teal-800',
    Icon: HeartPulse,
    isCategory: true,
  },
  'cat-sub-beauty': {
    label: 'آرایشی و بهداشتی',
    subtitle: 'BEAUTY & SKIN',
    surfaceGradient: 'from-[#FCE7F3]/85 via-[#FDF2F8] to-[#FBCFE8]/75',
    haloBg: 'bg-[#F9A8D4]/75',
    iconBg: 'bg-gradient-to-br from-[#DB2777] to-[#9333EA]',
    iconColor: 'text-white',
    badgeTone: 'text-pink-800',
    Icon: Sparkles,
    isCategory: true,
  },
  'cat-sub-camping': {
    label: 'کمپینگ و سفر',
    subtitle: 'CAMPING & OUTDOOR',
    surfaceGradient: 'from-[#E0F2FE]/85 via-[#F0F9FF] to-[#BAE6FD]/75',
    haloBg: 'bg-[#7DD3FC]/75',
    iconBg: 'bg-gradient-to-br from-[#0284C7] to-[#0D9488]',
    iconColor: 'text-white',
    badgeTone: 'text-sky-800',
    Icon: Lamp,
    isCategory: true,
  },
};

function inferVisualKeyFromAlt(alt: string): string {
  if (/ماهیتابه|قابلمه|پاپ.*کورن|شیکر|مخلوط|آسیاب|ظرف غذا|پلمپ کیسه/i.test(alt)) return 'visual:pan';
  if (/کاپشن|هودی|بافت|بارانی|تی شرت|تیشرت|شلوار|ساعت مچی|ونکلیف|دستبند/i.test(alt)) return 'visual:jacket';
  if (/فویل|چسب|توری|محافظ کابل/i.test(alt)) return 'visual:foil';
  if (/حکاکی|خشگیر|هاشور|قلم/i.test(alt)) return 'visual:engrave';
  if (/شیشه پاک|گردگیر|طی|دستمال|ژل جادویی|پد پاک/i.test(alt)) return 'visual:wiper';
  if (/آچار|پیچ گوشتی|دریل|میخکوب|چکش|صافکاری|تعمیر|آهنربایی|قفل/i.test(alt)) return 'visual:wrench';
  if (/ترازو/i.test(alt)) return 'visual:scale';
  if (/سردوش|سرشیر|سر شیر|کارواش|آبپاش/i.test(alt)) return 'visual:shower';
  if (/فشارسنج|تب سنج/i.test(alt)) return 'visual:bp';
  if (/هیتر|پنکه|کولر|بخور|اسپند/i.test(alt)) return 'visual:heater';
  if (/خودرو|اتومبیل|فندکی|هولدر|آفتابگیر|پشت صندلی|فرمان|نقطه کور|پمپ باد/i.test(alt)) return 'visual:carcharger';
  if (/ماساژور|قوزبند|زانوبند|موزن|اصلاح|بند انداز|پاکسازی|مسواک|کرم|سرم|ترک پا|رنگ گیاهی/i.test(alt)) return 'visual:massager';
  if (/چراغ|خورشیدی|کمپینگ|لامپ|ریسه|حشره کش|نجات/i.test(alt)) return 'visual:camplight';
  if (/اسپیکر|ساعت هوشمند|دوربین|میکروسکوپ|رقص نور|نگهدارنده گردنی/i.test(alt)) return 'visual:headset';
  if (/ساک|کیف|عینک شنا|عروسک|مشت خور|فلاسک/i.test(alt)) return 'visual:flask';
  return 'visual:pan';
}

function buildImageCandidateChain(rawSrc: string): string[] {
  if (!rawSrc || VISUAL_MAP[rawSrc] || rawSrc.startsWith('data:') || rawSrc.startsWith('blob:')) {
    return rawSrc ? [rawSrc] : [];
  }
  const trimmed = rawSrc.trim();
  // Local relative assets load directly
  if (trimmed.startsWith('/')) {
    return [trimmed];
  }
  // External WordPress / MihanWebHost uploads protected by BitNinja WAF:
  // Use Cloudflare wsrv.nl WebP edge proxy -> WordPress Photon i0.wp.com -> local backend img_proxy -> direct origin
  if (/^https?:\/\/(?:www\.)?(?:janebijjo\.ir|vasayelto\.ir)\//i.test(trimmed)) {
    const cleanNoProto = encodeURI(trimmed).replace(/^https?:\/\//i, '');
    return [
      `https://wsrv.nl/?url=${encodeURIComponent(trimmed)}&w=800&output=webp&q=85`,
      `https://i0.wp.com/${cleanNoProto}`,
      `/api/store.php?action=img_proxy&url=${encodeURIComponent(trimmed)}`,
      trimmed,
    ];
  }
  return [
    trimmed,
    `https://wsrv.nl/?url=${encodeURIComponent(trimmed)}&w=800&output=webp&q=85`,
    `/api/store.php?action=img_proxy&url=${encodeURIComponent(trimmed)}`,
  ];
}

export function SafeImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  compact = false,
  width,
  height,
  aspectRatio,
  priority = false,
}: SafeImageProps) {
  const [attemptState, setAttemptState] = useState<{ baseSrc: string; index: number }>({
    baseSrc: src,
    index: 0,
  });

  const resolvedWidth = width ?? (compact ? 160 : 600);
  const resolvedHeight = height ?? (compact ? 160 : 600);
  const hasAspectClass = /\baspect-/.test(className);
  const aspectClass = aspectRatio
    ? aspectRatio
    : hasAspectClass
    ? ''
    : 'aspect-square';

  const candidates = buildImageCandidateChain(src);
  const currentIndex = attemptState.baseSrc === src ? attemptState.index : 0;
  const exhaustedAllCandidates = !src || candidates.length === 0 || currentIndex >= candidates.length;

  const visualSpec =
    VISUAL_MAP[src] || (exhaustedAllCandidates ? VISUAL_MAP[inferVisualKeyFromAlt(alt)] : undefined);
  if (visualSpec) {
    const Icon = visualSpec.Icon;
    const displayLabel = VISUAL_MAP[src] ? visualSpec.label : (fallbackLabel || alt);

    // Category Mode: Vibrant 3D Glossy Die-Cut Sticker Illustration
    if (visualSpec.isCategory) {
      return (
        <div
          className={`relative overflow-hidden flex flex-col items-center justify-center bg-gradient-to-br ${visualSpec.surfaceGradient} p-2 ${aspectClass} ${className}`}
          role="img"
          aria-label={alt}
        >
          <CategorySticker3D visualKey={src} compact={compact} />
        </div>
      );
    }

    // Compact Fallback Mode
    if (compact) {
      return (
        <div
          className={`relative overflow-hidden flex flex-col items-center justify-center bg-gradient-to-br ${visualSpec.surfaceGradient} p-2 ${aspectClass} ${className}`}
          role="img"
          aria-label={alt}
        >
          <div className="relative flex flex-col items-center justify-center">
            <div className="relative flex h-9 w-9 items-center justify-center rounded-full">
              <div
                className={`flex h-7 w-7 rounded-lg items-center justify-center ${visualSpec.iconBg} shadow-md`}
              >
                <Icon className={`w-4 h-4 stroke-[1.9] ${visualSpec.iconColor}`} />
              </div>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        className={`relative overflow-hidden flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br ${visualSpec.surfaceGradient} p-3 text-center ${aspectClass} ${className}`}
        role="img"
        aria-label={alt}
      >
        <div
          className={`absolute -top-8 -left-8 h-24 w-24 rounded-full ${visualSpec.haloBg} blur-xl pointer-events-none`}
        />
        <div className="relative z-10 flex flex-col items-center shrink-0">
          <div
            className={`flex h-13 w-13 sm:h-15 sm:w-15 items-center justify-center rounded-2xl ${visualSpec.iconBg} shadow-md transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-105 group-hover:-rotate-3`}
          >
            <Icon className={`w-6.5 h-6.5 sm:w-7.5 sm:h-7.5 stroke-[1.75] ${visualSpec.iconColor}`} />
          </div>
          <div
            aria-hidden="true"
            className="mt-1.5 h-1.5 w-10 rounded-full bg-slate-900/10 blur-[1.5px] transition-all duration-300 group-hover:w-8"
          />
        </div>
        <div className="relative z-10 min-w-0 max-w-full px-1">
          <p className="text-[11px] sm:text-xs font-bold text-slate-900 line-clamp-1">
            {displayLabel}
          </p>
          <span
            className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[9.5px] font-latin font-semibold tracking-wider ${visualSpec.badgeTone}`}
          >
            {visualSpec.subtitle}
          </span>
        </div>
      </div>
    );
  }

  const activeCandidateUrl = candidates[currentIndex] || src;

  return (
    <img
      src={activeCandidateUrl}
      alt={alt}
      title={alt}
      width={resolvedWidth}
      height={resolvedHeight}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      fetchPriority={priority ? 'high' : 'auto'}
      draggable={false}
      referrerPolicy="no-referrer"
      onError={() =>
        setAttemptState((prev) => ({
          baseSrc: src,
          index: (prev.baseSrc === src ? prev.index : 0) + 1,
        }))
      }
      className={`${aspectClass} ${className}`.trim()}
    />
  );
}

