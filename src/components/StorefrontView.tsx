import {
  AlertCircle,
  ArrowLeft,
  ArrowUpLeft,
  BookOpen,
  Check,
  ChevronLeft,
  Clock,
  Crown,
  ExternalLink,
  Eye,
  Gift,
  GitCompare,
  Heart,
  PhoneCall,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sun,
  Truck,
  Wallet,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
  CATEGORIES_META,
  FAQ_ITEMS,
  HERO_IMAGE,
  INITIAL_BLOG_POSTS,
  getCategoryLabel,
} from '../data/initialStoreData';
import {
  CategoryId,
  CategoryMeta,
  Product,
  StaticPageId,
  ThemeConfig,
} from '../types';
import {
  calculateDiscountPercent,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import {
  getBlogHref,
  getCategoryHref,
  getProductHref,
  getStaticPageHref,
  shouldHandleSpaClick,
} from '../utils/urlRouter';
import { SafeImage } from './SafeImage';

interface StorefrontViewProps {
  config: ThemeConfig;
  products: Product[];
  categories?: CategoryMeta[];
  wishlistIds: string[];
  compareIds: string[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variantId: string) => void;
  onToggleWishlist: (productId: string) => void;
  onToggleCompare: (productId: string) => void;
  onBrowseCategory: (category: CategoryId, subcategory?: string) => void;
  onOpenBlog: (postId?: string) => void;
  onOpenYalda?: () => void;
  onOpenTracking: () => void;
  onOpenPage: (page: StaticPageId) => void;
}

type ShowcaseTab =
  | 'all'
  | 'discounted'
  | 'home_living'
  | 'digital'
  | 'personal_care'
  | 'auto_sport';

type BudgetFilter = 'all' | 'under500' | '500to1500' | '1500to3500' | 'free_ship';

export function StorefrontView({
  config,
  products,
  categories = CATEGORIES_META,
  wishlistIds,
  compareIds,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onToggleCompare,
  onBrowseCategory,
  onOpenBlog,
  onOpenYalda,
  onOpenTracking,
  onOpenPage,
}: StorefrontViewProps) {
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('all');
  const [budgetFilter, setBudgetFilter] = useState<BudgetFilter>('all');
  const [showAllProducts, setShowAllProducts] = useState(false);
  const [heroSlide, setHeroSlide] = useState<number>(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const [spotlightIndex, setSpotlightIndex] = useState<number>(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [yaldaRemaining, setYaldaRemaining] = useState(() => {
    const diff = Math.max(0, new Date('2026-12-21T23:59:59+03:30').getTime() - Date.now());
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    return { d, h, m };
  });

  useEffect(() => {
    const t = window.setInterval(() => {
      const diff = Math.max(0, new Date('2026-12-21T23:59:59+03:30').getTime() - Date.now());
      setYaldaRemaining({
        d: Math.floor(diff / 86400000),
        h: Math.floor((diff % 86400000) / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
      });
    }, 30000);
    return () => window.clearInterval(t);
  }, []);

  // 6 Distinct Specialized Sub-Categories for the Hero Left Grid (Zero Duplication with Main Departments Below)
  const heroSpecializedCategories: {
    id: string;
    title: string;
    categoryId: CategoryId;
    subcategory: string;
    visualKey: string;
  }[] = [
    {
      id: 'sub-kitchen',
      title: 'لوازم آشپزخانه',
      categoryId: 'home_living',
      subcategory: 'لوازم آشپزخانه',
      visualKey: 'cat-sub-kitchen',
    },
    {
      id: 'sub-tools',
      title: 'ابزار و تعمیرات',
      categoryId: 'home_living',
      subcategory: 'ابزار و تعمیرات',
      visualKey: 'cat-sub-tools',
    },
    {
      id: 'sub-mobile',
      title: 'جانبی موبایل',
      categoryId: 'digital',
      subcategory: 'لوازم جانبی موبایل و تبلت',
      visualKey: 'cat-sub-mobile',
    },
    {
      id: 'sub-health',
      title: 'تجهیزات سلامت',
      categoryId: 'personal_care',
      subcategory: 'تجهیزات سلامت شخصی',
      visualKey: 'cat-sub-health',
    },
    {
      id: 'sub-beauty',
      title: 'آرایشی و بهداشتی',
      categoryId: 'personal_care',
      subcategory: 'لوازم آرایشی و بهداشتی',
      visualKey: 'cat-sub-beauty',
    },
    {
      id: 'sub-camping',
      title: 'کمپینگ و سفر',
      categoryId: 'sports_leisure',
      subcategory: 'کوهنوردی و کمپینگ',
      visualKey: 'cat-sub-camping',
    },
  ];

  // Hero slider items (all 4 guaranteed in bootstrap + live catalog -> zero LCP swap / zero CLS)
  const heroProducts = [
    products.find((p) => p.id === 'src-heater-10') ?? products[0],
    products.find((p) => p.id === 'wc-3043') ?? products[1],
    products.find((p) => p.id === 'src-bp-09') ?? products[2],
    products.find((p) => p.id === 'src-jacket-02') ?? products[3],
  ].filter((p): p is Product => Boolean(p));

  // Spotlight products for interactive anatomy section
  const spotlightProducts = [
    products.find((p) => p.id === 'src-heater-10') ?? products[0],
    products.find((p) => p.id === 'src-bp-09') ?? products[1],
    products.find((p) => p.id === 'wc-3043') ?? products[2],
    products.find((p) => p.id === 'wc-891') ?? products[3],
  ].filter((p): p is Product => Boolean(p));

  useEffect(() => {
    if (heroPaused || heroProducts.length <= 1) return;
    const timer = window.setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % heroProducts.length);
    }, 14000);
    return () => window.clearInterval(timer);
  }, [heroPaused, heroProducts.length]);

  const featuredOfferProduct = heroProducts[heroSlide] ?? heroProducts[0];
  const featuredDiscount = calculateDiscountPercent(
    featuredOfferProduct?.price ?? 0,
    featuredOfferProduct?.compareAtPrice
  );

  const activeSpotlight = spotlightProducts[spotlightIndex] ?? spotlightProducts[0];

  const freeShipThreshold = Number(config.freeShippingThreshold || 3500000);

  const filteredProducts = products.filter((p) => {
    let matchesTab = true;
    if (showcaseTab === 'discounted') {
      matchesTab = Boolean(p.compareAtPrice && p.compareAtPrice > p.price);
    } else if (showcaseTab === 'home_living') {
      matchesTab = p.category === 'home_living';
    } else if (showcaseTab === 'digital') {
      matchesTab = p.category === 'digital';
    } else if (showcaseTab === 'personal_care') {
      matchesTab = p.category === 'personal_care';
    } else if (showcaseTab === 'auto_sport') {
      matchesTab =
        p.category === 'automotive' ||
        p.category === 'sports_leisure' ||
        p.category === 'fashion';
    }
    if (!matchesTab) return false;

    if (budgetFilter !== 'all') {
      if (p.stock <= 0 || p.inStock === false) return false;
      if (budgetFilter === 'under500') return p.price <= 500000;
      if (budgetFilter === '500to1500') return p.price > 500000 && p.price <= 1500000;
      if (budgetFilter === '1500to3500') return p.price > 1500000 && p.price < freeShipThreshold;
      if (budgetFilter === 'free_ship') return p.price >= freeShipThreshold;
    }
    return true;
  });

  const visibleProducts = showAllProducts
    ? filteredProducts
    : filteredProducts.slice(0, 12);

  const handleCardQuickAdd = (product: Product) => {
    onQuickAdd(product, product.variants[0]?.id ?? 'default');
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1100);
  };

  // Blog posts for the 5-Card Bento Magazine Grid (all with real photographic images)
  const blogRightTall = INITIAL_BLOG_POSTS[0];
  const blogCenterTop = INITIAL_BLOG_POSTS[4];
  const blogCenterBottomRight = INITIAL_BLOG_POSTS[1];
  const blogCenterBottomLeft = INITIAL_BLOG_POSTS[2];
  const blogLeftTall = INITIAL_BLOG_POSTS[3] ?? INITIAL_BLOG_POSTS[0];

  return (
    <div className="bg-[#FAF9F6] pb-16 md:pb-0 overflow-x-hidden">
      {/* =====================================================================
          SECTION 1: ABOVE-THE-FOLD HERO + 6 HOVER-GLOW DEPARTMENT CARDS
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 pt-4 pb-6 sm:px-6 overflow-hidden">
        {/* Compact Semantic H1 Storefront Headline Strip (SEO + Crisp Above-the-Fold Orientation) */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E8E6F2]">
          <h1 className="text-sm sm:text-base lg:text-lg font-black text-[#1E1B4B] leading-snug [text-wrap:balance]">
            فروشگاه اینترنتی {config.storeName} — خرید آنلاین لوازم خانه، آشپزخانه، دیجیتال و خودرو
          </h1>
          <div className="hidden md:flex items-center gap-3 text-[11px] font-bold text-slate-500">
            <span>ارسال سریع به سراسر ایران</span>
            <span className="text-slate-300">|</span>
            <span>۷ روز ضمانت بازگشت کالا</span>
          </div>
        </div>

        {/* High-Converting Yalda 1405 Campaign Spotlight Strip */}
        <div className="mb-5 rounded-[24px] bg-gradient-to-l from-[#1E1038] via-[#4C0519] to-[#881337] text-white px-4 py-3.5 sm:px-6 sm:py-4 shadow-[0_14px_34px_-12px_rgba(136,19,55,0.45)] border border-rose-400/25 flex flex-col md:flex-row md:items-center justify-between gap-3.5 relative overflow-hidden">
          <div className="absolute -left-12 -top-12 w-40 h-40 rounded-full bg-amber-400/15 blur-2xl pointer-events-none" />
          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm sm:text-base font-black tracking-tight">
                  جشنواره فروش ویژه شب یلدا ۱۴۰۵ وروسایل
                </span>
                <span className="rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[10.5px] font-extrabold text-amber-200">
                  منتخب هدایا و کالاهای زمستانی موجود
                </span>
              </div>
              <p className="text-[11.5px] text-rose-100/90 mt-0.5">
                ارسال سریع پیش از شب یلدا · ضمانت اصالت کالا · پرداخت امن شاپرک و کارت‌به‌کارت
              </p>
            </div>
          </div>

          <div className="relative z-10 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <div className="flex items-center gap-1.5 rounded-xl bg-black/25 border border-white/15 px-3 py-1.5 text-[11px] font-black tabular-nums">
              <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{toPersianDigits(yaldaRemaining.d)} روز</span>
              <span className="text-white/40">:</span>
              <span>{toPersianDigits(yaldaRemaining.h)} ساعت</span>
              <span className="text-white/40">:</span>
              <span>{toPersianDigits(yaldaRemaining.m)} دقیقه</span>
            </div>
            <a
              href="/yalda"
              onClick={(e) => {
                if (onOpenYalda && shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onOpenYalda();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-amber-50 text-[#881337] px-4 py-2 text-xs font-black shadow-sm transition-all cursor-pointer whitespace-nowrap"
            >
              <span>مشاهده پیشنهادهای یلدا</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Featured Deal Showcase Card (Right Side in RTL / Col-Span-6) */}
          {featuredOfferProduct && (
            <div
              className="lg:col-span-6 rounded-[32px] bg-white p-5 sm:p-7 shadow-[0_18px_45px_-18px_rgba(30,27,75,0.1)] border border-[#E8E6F2] flex flex-col justify-between relative overflow-hidden"
              onMouseEnter={() => setHeroPaused(true)}
              onMouseLeave={() => setHeroPaused(false)}
            >
              <div className="absolute -top-20 -left-20 w-52 h-52 rounded-full bg-[#EDE9FE]/55 blur-2xl pointer-events-none" />

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={featuredOfferProduct.id}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center flex-1"
                >
                  {/* Product Image Frame */}
                  <div className="sm:col-span-5 order-1 sm:order-2">
                    <a
                      href={getProductHref(featuredOfferProduct)}
                      onClick={(e) => {
                        if (shouldHandleSpaClick(e)) {
                          e.preventDefault();
                          onSelectProduct(featuredOfferProduct);
                        }
                      }}
                      className="group block w-full aspect-square rounded-3xl bg-gradient-to-br from-[#F5F3FF] via-white to-[#CCFBF1]/40 p-2.5 shadow-inner border border-[#EDE9FE] overflow-hidden"
                    >
                      <div className="w-full h-full rounded-2xl overflow-hidden">
                        <SafeImage
                          src={featuredOfferProduct.image}
                          alt={featuredOfferProduct.title}
                          priority
                          width={360}
                          height={360}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      </div>
                    </a>
                  </div>

                  {/* Deal Info + Royal Discount Badge + Pastel Trust Boxes */}
                  <div className="sm:col-span-7 order-2 sm:order-1 flex flex-col justify-between h-full">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#EDE9FE] px-2.5 py-0.5 text-[11px] font-extrabold text-[#5B21B6] mb-2">
                        <Sparkles className="w-3 h-3" />
                        پیشنهاد ویژه امروز {config.storeName}
                      </span>

                      <div className="flex items-start justify-between gap-3">
                        <a
                          href={getProductHref(featuredOfferProduct)}
                          onClick={(e) => {
                            if (shouldHandleSpaClick(e)) {
                              e.preventDefault();
                              onSelectProduct(featuredOfferProduct);
                            }
                          }}
                          className="text-right text-base sm:text-lg lg:text-xl font-black text-[#1E1B4B] hover:text-[#6D28D9] leading-snug line-clamp-2 transition-colors"
                        >
                          {featuredOfferProduct.title}
                        </a>

                        {/* Royal Amethyst-Rose Scalloped Discount Badge (only when real discount exists) */}
                        {featuredDiscount !== null && (
                          <div className="relative shrink-0 flex flex-col items-center justify-center w-14 h-14 sm:w-15 sm:h-15 rounded-2xl rotate-6 bg-gradient-to-br from-[#E11D48] via-[#DB2777] to-[#6D28D9] text-white shadow-[0_10px_22px_-4px_rgba(225,29,72,0.45)]">
                            <span className="text-xs sm:text-sm font-black tabular-nums leading-none">
                              ٪{toPersianDigits(featuredDiscount)}
                            </span>
                            <span className="text-[10px] font-bold mt-0.5">تخفیف</span>
                          </div>
                        )}
                      </div>

                      <p className="mt-1.5 text-xs font-medium text-slate-500">
                        {getCategoryLabel(featuredOfferProduct.category, categories)} ·{' '}
                        {featuredOfferProduct.subcategory}
                      </p>

                      {/* Two Side-by-Side Pastel Trust/Sales Boxes */}
                      <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl border border-[#EDE9FE] bg-[#FAF9FF] p-2.5">
                        <div className="flex items-center justify-between gap-1.5 pl-2 border-l border-slate-200/80">
                          <div className="text-right min-w-0">
                            <span className="block text-[10px] text-slate-400">رضایت:</span>
                            <span className="text-[11px] sm:text-xs font-extrabold text-[#1E1B4B] truncate block">
                              ۴.۹ از ۵ امتیاز
                            </span>
                          </div>
                          <div className="w-8 h-8 rounded-full bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
                            <Crown className="w-4 h-4" />
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pr-1">
                          <div className="text-right min-w-0">
                            <span className="block text-[10px] text-slate-400">وضعیت:</span>
                            <span className="text-[11px] sm:text-xs font-extrabold text-[#0D9488] truncate block">
                              آماده ارسال
                            </span>
                          </div>
                          <div className="w-8 h-8 rounded-full bg-[#CCFBF1] text-[#0D9488] flex items-center justify-center shrink-0">
                            <ShoppingBag className="w-4 h-4" />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Price + Buy Button */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-2">
                      <div>
                        <div className="flex items-baseline gap-1 text-[#1E1B4B]">
                          <span className="text-xl sm:text-2xl font-black tabular-nums">
                            {formatToman(featuredOfferProduct.price)}
                          </span>
                          <span className="text-xs font-bold">تومان</span>
                        </div>
                        {featuredOfferProduct.compareAtPrice && (
                          <div className="text-xs font-semibold text-rose-500 line-through tabular-nums">
                            {formatToman(featuredOfferProduct.compareAtPrice)} تومان
                          </div>
                        )}
                      </div>

                      <motion.a
                        whileTap={{ scale: 0.96 }}
                        href={getProductHref(featuredOfferProduct)}
                        onClick={(e) => {
                          if (shouldHandleSpaClick(e)) {
                            e.preventDefault();
                            onSelectProduct(featuredOfferProduct);
                          }
                        }}
                        className="inline-flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-l from-[#E11D48] via-[#DB2777] to-[#6D28D9] hover:opacity-95 px-5 sm:px-6 py-3 text-xs sm:text-sm font-extrabold text-white shadow-[0_10px_24px_-6px_rgba(225,29,72,0.45)] transition-all"
                      >
                        <span>خرید و جزئیات</span>
                        <ChevronLeft className="w-4 h-4" />
                      </motion.a>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>

              {/* Pill Pagination Dots */}
              <div className="relative z-10 mt-4 flex justify-center">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] px-3 py-1.5">
                  {heroProducts.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setHeroSlide(idx)}
                      aria-label={`اسلاید ${idx + 1}`}
                      className={`h-2 rounded-full transition-all duration-300 ${
                        heroSlide === idx
                          ? 'w-7 bg-[#E11D48]'
                          : 'w-2 bg-[#C4B5FD] hover:bg-[#6D28D9]/70'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 6 Hover-Glow Specialized Sub-Category Cards (Left Side in RTL / Col-Span-6 — Aligned Full Height) */}
          <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-4 auto-rows-fr">
            {heroSpecializedCategories.map((subCat) => (
              <motion.a
                key={subCat.id}
                href={getCategoryHref(subCat.categoryId, subCat.subcategory)}
                whileHover={{ y: -6 }}
                whileTap={{ scale: 0.97 }}
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onBrowseCategory(subCat.categoryId, subCat.subcategory);
                  }
                }}
                className="group relative h-full overflow-hidden rounded-[28px] bg-[#EEF2FA]/85 hover:bg-white border border-[#E2E8F0] hover:border-[#F43F5E]/45 p-3.5 pb-5 flex flex-col items-center justify-between text-center shadow-xs hover:shadow-[0_20px_40px_-14px_rgba(30,27,75,0.12)] transition-all duration-300"
              >
                {/* Centered Unclipped Category Visual */}
                <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-white shadow-xs border border-white flex items-center justify-center transition-transform duration-300 group-hover:scale-[1.03]">
                  <SafeImage
                    src={subCat.visualKey}
                    alt={`خرید اینترنتی ${subCat.title} در فروشگاه وروسایل`}
                    className="w-full h-full rounded-2xl"
                  />
                </div>

                {/* Title with Bottom Glow */}
                <span className="mt-3 text-sm sm:text-base font-extrabold text-[#1E1B4B] group-hover:text-[#E11D48] transition-colors relative z-10">
                  {subCat.title}
                </span>

                {/* Bottom Soft Red-Rose Glow Dome on Hover */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 w-28 h-12 rounded-full bg-gradient-to-t from-[#F43F5E]/40 via-[#FB7185]/20 to-transparent blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                />
              </motion.a>
            ))}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 1.5: BESTSELLING CATEGORIES SHOWCASE WITH 3D HOVER DOME
                       (6 Distinct Main Departments — Zero Duplication!)
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 overflow-hidden">
        {/* Header Bar with Left Accent Line & Highlighted Title */}
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <h2 className="text-lg sm:text-2xl font-black text-[#141229] whitespace-nowrap">
              <span className="text-[#E11D48]">پرفروش‌ترین</span> دسته‌بندی‌ها
            </h2>
            <span className="hidden sm:inline-block text-xs font-bold text-slate-400 whitespace-nowrap">
              ضمانت قیمت و کیفیت
            </span>
          </div>

          <div className="flex-1 h-[1px] bg-slate-200 relative">
            <span className="absolute left-0 -top-[1.5px] w-8 h-1 rounded-full bg-[#E11D48]" />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 items-stretch">
          {categories.map((cat) => {
            const count = products.filter((p) => p.category === cat.id).length;
            return (
              <motion.a
                key={`best-${cat.id}`}
                href={getCategoryHref(cat.id)}
                whileHover={{ y: -6 }}
                whileTap={{ scale: 0.97 }}
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onBrowseCategory(cat.id);
                  }
                }}
                className="group relative h-full overflow-hidden rounded-[28px] bg-[#EEF2FA]/85 hover:bg-white border border-[#E2E8F0] hover:border-[#F43F5E]/45 pt-5 pb-7 px-3.5 flex flex-col items-center justify-between text-center shadow-xs hover:shadow-[0_22px_44px_-12px_rgba(30,27,75,0.14)] transition-all duration-300"
              >
                {/* Centered Unclipped Category Visual */}
                <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-white shadow-xs border border-white flex items-center justify-center transition-transform duration-300 group-hover:scale-105 group-hover:-translate-y-1">
                  <SafeImage
                    src={cat.visualKey}
                    alt={`خرید اینترنتی ${cat.title} در فروشگاه وروسایل`}
                    className="w-full h-full rounded-2xl object-cover"
                  />
                </div>

                <div className="mt-3.5 space-y-1 relative z-10">
                  <span className="block text-sm sm:text-base font-black text-[#1E1B4B] group-hover:text-[#6D28D9] transition-colors">
                    {cat.title}
                  </span>
                  <span className="block text-[11px] font-medium text-slate-500 tabular-nums">
                    {toPersianDigits(count)} محصول منتخب
                  </span>
                </div>

                {/* Pill Arrow Button (<) */}
                <span className="relative z-10 mt-3 inline-flex items-center justify-center w-12 h-6.5 rounded-full bg-gradient-to-r from-[#E11D48] to-[#F43F5E] group-hover:from-[#6D28D9] group-hover:to-[#E11D48] text-white shadow-sm transition-all duration-300 group-hover:w-14">
                  <ChevronLeft className="w-3.5 h-3.5 transition-transform duration-300 group-hover:-translate-x-0.5" />
                </span>

                {/* Bottom Glowing Aura + 3D Half-Dome — Tucked down by default, rises on hover */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-6 left-1/2 -translate-x-1/2 w-20 h-10 rounded-full bg-[#E11D48]/30 blur-md opacity-0 group-hover:opacity-100 group-hover:-bottom-3 group-hover:scale-115 transition-all duration-300"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-7 group-hover:-bottom-4 left-1/2 -translate-x-1/2 w-11 h-7 rounded-t-full bg-gradient-to-t from-[#FDA4AF]/55 via-white to-white shadow-[0_-3px_10px_rgba(225,29,72,0.28)] opacity-0 group-hover:opacity-100 transition-all duration-300"
                />
              </motion.a>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          SECTION 1.5: MULTI-AGE & BUDGET SMART SHOPPER FINDER (AGES 18 TO 65+)
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 pt-2 pb-4 sm:px-6 overflow-hidden">
        <div className="rounded-[28px] bg-white border border-[#E8E6F2] p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#141229]">
                خرید آسان بر اساس نیاز، سن و بودجه شما
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                بدون سردرگمی در میان صدها کالا، سریع‌ترین مسیر را برای خودتان یا هدیه به عزیزانتان انتخاب کنید
              </p>
            </div>
            <a
              href={`tel:${config.supportPhone.replace(/[^0-9]/g, '')}`}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2 text-xs font-black text-emerald-800 transition-colors shrink-0"
            >
              <PhoneCall className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>مشاوره و سفارش تلفنی: {toPersianDigits(config.supportPhone)}</span>
            </a>
          </div>

          {/* 4 Age/Need Quick Discovery Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => {
                if (onOpenYalda) {
                  onOpenYalda();
                } else {
                  setShowcaseTab('discounted');
                  setBudgetFilter('all');
                }
              }}
              className="text-right rounded-2xl border border-rose-200 bg-rose-50/60 hover:bg-rose-50 p-3.5 transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center">
                  <Gift className="w-4 h-4" />
                </span>
                <ArrowLeft className="w-4 h-4 text-rose-500 group-hover:-translate-x-1 transition-transform" />
              </div>
              <p className="text-xs sm:text-sm font-black text-rose-950">هدیه و دورهمی یلدا</p>
              <p className="text-[11px] text-rose-800/80 mt-0.5 leading-relaxed">
                مناسب همه سنین · آماده ارسال سریع
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowcaseTab('personal_care');
                setBudgetFilter('all');
                document.getElementById('storefront-showcase')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-right rounded-2xl border border-teal-200 bg-teal-50/60 hover:bg-teal-50 p-3.5 transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="w-8 h-8 rounded-xl bg-teal-600 text-white flex items-center justify-center">
                  <Heart className="w-4 h-4" />
                </span>
                <ArrowLeft className="w-4 h-4 text-teal-600 group-hover:-translate-x-1 transition-transform" />
              </div>
              <p className="text-xs sm:text-sm font-black text-teal-950">سلامت و آرامش والدین (+۴۵)</p>
              <p className="text-[11px] text-teal-800/80 mt-0.5 leading-relaxed">
                فشارسنج سخنگو، بازویی و مراقبت شخصی
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowcaseTab('digital');
                setBudgetFilter('all');
                document.getElementById('storefront-showcase')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-right rounded-2xl border border-violet-200 bg-violet-50/60 hover:bg-violet-50 p-3.5 transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="w-8 h-8 rounded-xl bg-[#6D28D9] text-white flex items-center justify-center">
                  <Zap className="w-4 h-4" />
                </span>
                <ArrowLeft className="w-4 h-4 text-[#6D28D9] group-hover:-translate-x-1 transition-transform" />
              </div>
              <p className="text-xs sm:text-sm font-black text-[#1E1B4B]">گجت و دیجیتال جوانان</p>
              <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                دوربین، ساعت، گجت و ابزار پرطرفدار
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowcaseTab('home_living');
                setBudgetFilter('all');
                document.getElementById('storefront-showcase')?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="text-right rounded-2xl border border-amber-200 bg-amber-50/60 hover:bg-amber-50 p-3.5 transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </span>
                <ArrowLeft className="w-4 h-4 text-amber-600 group-hover:-translate-x-1 transition-transform" />
              </div>
              <p className="text-xs sm:text-sm font-black text-amber-950">خانه، آشپزخانه و گرمایش</p>
              <p className="text-[11px] text-amber-900/80 mt-0.5 leading-relaxed">
                هیتر، بخور طرح شعله، پاپ‌کورن‌ساز و ابزار
              </p>
            </button>
          </div>

          {/* Interactive Budget Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-slate-600 ml-1">
              <Wallet className="w-3.5 h-3.5 text-[#6D28D9]" />
              <span>فیلتر سریع بودجه (فقط موجود):</span>
            </span>
            {(
              [
                ['all', 'همه قیمت‌ها'],
                ['under500', 'اقتصادی زیر ۵۰۰ هزار'],
                ['500to1500', '۵۰۰ هزار تا ۱.۵ میلیون'],
                ['1500to3500', '۱.۵ تا ۳.۵ میلیون'],
                ['free_ship', 'ارسال رایگان (+۳.۵ میلیون)'],
              ] as [BudgetFilter, string][]
            ).map(([bKey, bLabel]) => {
              const active = budgetFilter === bKey;
              return (
                <button
                  key={bKey}
                  type="button"
                  onClick={() => {
                    setBudgetFilter(bKey);
                    if (bKey !== 'all') {
                      document.getElementById('storefront-showcase')?.scrollIntoView({ behavior: 'smooth' });
                    }
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#141229] text-white shadow-xs'
                      : 'bg-[#FAF9F6] border border-slate-200 text-slate-700 hover:border-[#6D28D9] hover:text-[#6D28D9]'
                  }`}
                >
                  {bLabel}
                </button>
              );
            })}
            {budgetFilter !== 'all' && (
              <span className="text-[11px] font-bold text-emerald-700 mr-auto">
                {toPersianDigits(filteredProducts.length)} کالای موجود در این بازه
              </span>
            )}
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 2: IMMEDIATE PRODUCT SHOWCASE GRID (CLICK OPENS PRODUCT PAGE)
         ===================================================================== */}
      <section id="storefront-showcase" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-7 pb-4 border-b border-[#E8E6F2]">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-6 rounded-full bg-gradient-to-b from-[#6D28D9] to-[#E11D48]" />
              <h2 className="text-lg sm:text-2xl font-black text-[#141229]">
                ویترین محصولات پرفروش و منتخب {config.storeName}
              </h2>
            </div>
            <p className="mt-1 text-xs sm:text-sm text-slate-500">
              برای مشاهده صفحه اختصاصی، مشخصات فنی کامل و دیدگاه‌های هر محصول، روی آن کلیک کنید
            </p>
          </div>

          {/* Mobile-safe scrollable filter tabs */}
          <div className="flex items-center gap-1 rounded-2xl sm:rounded-full bg-white border border-[#E2E8F0] p-1.5 overflow-x-auto no-scrollbar max-w-full shadow-2xs">
            {(
              [
                ['all', `همه کالاها (${toPersianDigits(products.length)})`],
                ['discounted', 'تخفیف‌های ویژه'],
                ['home_living', 'لوازم خانگی'],
                ['digital', 'لوازم دیجیتال'],
                ['personal_care', 'سلامت و شخصی'],
                ['auto_sport', 'خودرو و پوشاک'],
              ] as [ShowcaseTab, string][]
            ).map(([key, label]) => {
              const active = showcaseTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setShowcaseTab(key)}
                  className={`relative rounded-xl sm:rounded-full px-3 sm:px-3.5 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-slate-600 hover:text-[#1E1B4B]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="showcase-tab-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-0 rounded-xl sm:rounded-full bg-[#6D28D9]"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <motion.div
          layout
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
        >
          {visibleProducts.map((product) => {
            const discountPct = calculateDiscountPercent(product.price, product.compareAtPrice);
            const isWish = wishlistIds.includes(product.id);
            const isComp = compareIds.includes(product.id);
            const wasAdded = justAddedId === product.id;

            return (
              <motion.article
                layout
                key={product.id}
                className="group rounded-3xl bg-white border border-[#E8E6F2] p-3.5 flex flex-col justify-between transition-all duration-300 hover:-translate-y-1.5 hover:border-[#E11D48]/60 hover:shadow-[0_20px_40px_-14px_rgba(109,40,217,0.16)]"
              >
                <div>
                  {/* Soft Pedestal Image Container */}
                  <div className="relative overflow-hidden rounded-2xl bg-[#F8FAFC] aspect-square">
                    <a
                      href={getProductHref(product)}
                      onClick={(e) => {
                        if (shouldHandleSpaClick(e)) {
                          e.preventDefault();
                          onSelectProduct(product);
                        }
                      }}
                      className="block w-full h-full text-right"
                    >
                      <SafeImage
                        src={product.image}
                        alt={product.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </a>

                    {/* Top-Left Wishlist Heart Circle */}
                    <motion.button
                      whileTap={{ scale: 0.85 }}
                      type="button"
                      onClick={() => onToggleWishlist(product.id)}
                      aria-label="افزودن به علاقه‌مندی"
                      className={`absolute top-2.5 left-2.5 w-8 h-8 rounded-full flex items-center justify-center shadow-xs transition-colors ${
                        isWish
                          ? 'bg-rose-500 text-white'
                          : 'bg-white/90 text-slate-600 hover:bg-white hover:text-rose-600'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isWish ? 'fill-white' : ''}`} />
                    </motion.button>

                    {/* Top-Right Discount Pill or Out of Stock Pill */}
                    {product.stock <= 0 ? (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-rose-600 text-white px-2.5 py-0.5 text-[10.5px] font-bold shadow-xs">
                        ناموجود
                      </span>
                    ) : discountPct ? (
                      <span className="absolute top-2.5 right-2.5 rounded-full bg-[#E11D48] text-white px-2.5 py-0.5 text-[11px] font-black tabular-nums shadow-xs">
                        {toPersianDigits(discountPct)}٪-
                      </span>
                    ) : null}

                    {/* Bottom Product Page Link & Compare Strip on Hover */}
                    <div className="opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-1.5">
                      <a
                        href={getProductHref(product)}
                        onClick={(e) => {
                          if (shouldHandleSpaClick(e)) {
                            e.preventDefault();
                            onSelectProduct(product);
                          }
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-white/95 py-1.5 px-2.5 text-[11px] font-extrabold text-[#1E1B4B] shadow-sm backdrop-blur-xs hover:bg-[#6D28D9] hover:text-white transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>صفحه محصول</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => onToggleCompare(product.id)}
                        aria-label="مقایسه فنی محصول"
                        title={
                          isComp
                            ? 'حذف از جدول مقایسه فنی محصولات'
                            : 'افزودن به جدول مقایسه فنی محصولات'
                        }
                        className={`p-1.5 rounded-xl shadow-sm transition-colors ${
                          isComp
                            ? 'bg-[#6D28D9] text-white'
                            : 'bg-white/95 text-slate-700 hover:bg-white hover:text-[#6D28D9]'
                        }`}
                      >
                        <GitCompare className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-3 px-1">
                    <a
                      href={getProductHref(product)}
                      onClick={(e) => {
                        if (shouldHandleSpaClick(e)) {
                          e.preventDefault();
                          onSelectProduct(product);
                        }
                      }}
                      className="block text-right text-sm font-extrabold text-[#1E1B4B] group-hover:text-[#6D28D9] line-clamp-2 min-h-[2.7rem] leading-snug transition-colors"
                    >
                      {product.title}
                    </a>
                    <p className="mt-1 text-[11px] text-slate-400 truncate">
                      {getCategoryLabel(product.category, categories)} · {product.subcategory}
                    </p>
                  </div>
                </div>

                {/* Bottom Price + Circular Quick-Add (+) Button (Baseline-Aligned Across All Rows) */}
                <div className="mt-3.5 pt-3 border-t border-slate-100 px-1 flex items-center justify-between gap-2">
                  <div className="min-h-[42px] flex flex-col justify-center">
                    <div className="flex items-baseline gap-1">
                      <span className={`text-base font-black tabular-nums ${
                        product.stock <= 0 ? 'text-slate-400 line-through' : 'text-[#1E1B4B]'
                      }`}>
                        {formatToman(product.price)}
                      </span>
                      <span className="text-[11px] text-slate-500">تومان</span>
                    </div>
                    {product.compareAtPrice && (
                      <span className="block text-[10.5px] text-slate-400 line-through tabular-nums">
                        {formatToman(product.compareAtPrice)} تومان
                      </span>
                    )}
                  </div>

                  <motion.button
                    whileTap={{ scale: 0.88 }}
                    type="button"
                    disabled={product.stock <= 0}
                    onClick={() => handleCardQuickAdd(product)}
                    aria-label={`افزودن ${product.title} به سبد خرید`}
                    className={`w-10 h-10 rounded-full flex items-center justify-center text-white shadow-sm transition-colors shrink-0 ${
                      product.stock <= 0
                        ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed shadow-none'
                        : wasAdded
                        ? 'bg-emerald-600'
                        : 'bg-[#1E1B4B] hover:bg-[#E11D48]'
                    }`}
                  >
                    {product.stock <= 0 ? (
                      <AlertCircle className="w-4 h-4 text-slate-400" />
                    ) : wasAdded ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Plus className="w-5 h-5" />
                    )}
                  </motion.button>
                </div>
              </motion.article>
            );
          })}
        </motion.div>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {filteredProducts.length > 12 && (
            <button
              type="button"
              onClick={() => setShowAllProducts((prev) => !prev)}
              className="ds-btn-primary inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm"
            >
              <span>
                {showAllProducts
                  ? 'نمایش خلاصه محصولات'
                  : `نمایش تمام ${toPersianDigits(filteredProducts.length)} محصول این بخش`}
              </span>
            </button>
          )}
          <a
            href="/shop/all"
            onClick={(e) => {
              if (shouldHandleSpaClick(e)) {
                e.preventDefault();
                onBrowseCategory('all');
              }
            }}
            className="ds-btn-secondary inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm"
          >
            <span>جستجو و فیلتر پیشرفته در فروشگاه</span>
            <ArrowLeft className="w-4 h-4" />
          </a>
        </div>
      </section>

      {/* =====================================================================
          SECTION 3: DRIBBBLE "DISCOVER THE SMARTEST WAY" INTERACTIVE SPOTLIGHT
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 overflow-hidden">
        <div className="rounded-[34px] bg-white border border-[#E8E6F2] p-5 sm:p-10 shadow-[0_20px_50px_-20px_rgba(30,27,75,0.08)] relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#EDE9FE]/70 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-[#CCFBF1]/70 blur-3xl pointer-events-none" />

          <div className="relative z-10 text-center max-w-2xl mx-auto">
            <h2 className="text-xl sm:text-3xl lg:text-4xl font-black text-[#1E1B4B] leading-snug [text-wrap:balance]">
              هوشمندانه‌ترین{' '}
              <span className="bg-gradient-to-l from-[#6D28D9] to-[#DB2777] bg-clip-text text-transparent">
                راه بررسی و انتخاب
              </span>{' '}
              کالاهای{' '}
              <span className="bg-gradient-to-l from-[#0D9488] to-[#2563EB] bg-clip-text text-transparent">
                کاربردی و دیجیتال
              </span>
            </h2>
            <p className="mt-3 text-xs sm:text-sm text-slate-500 leading-relaxed">
              مشخصات فنی، مزایای کلیدی و ضمانت اصالت هر کالا را در یک نگاه بررسی کنید و وارد صفحه تخصصی آن شوید.
            </p>

            {activeSpotlight && (
              <div className="mt-5 flex justify-center">
                <a
                  href={getProductHref(activeSpotlight)}
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onSelectProduct(activeSpotlight);
                    }
                  }}
                  className="ds-btn-dark-pill inline-flex items-center gap-2 px-6 py-2.5 text-xs sm:text-sm"
                >
                  <span>ورود به صفحه تخصصی این محصول</span>
                  <ArrowLeft className="w-4 h-4" />
                </a>
              </div>
            )}
          </div>

          {activeSpotlight && (
            <div className="relative z-10 mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              {/* Right 3 Floating Callout Pills */}
              <div className="lg:col-span-4 space-y-3.5 order-2 lg:order-1">
                <motion.div
                  whileHover={{ x: -4 }}
                  className="rounded-2xl border border-[#EDE9FE] bg-white/95 p-3.5 shadow-xs flex items-center justify-between gap-3"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="text-right flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#1E1B4B]">پیشنهاد متناسب با نیاز</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      دسته: {getCategoryLabel(activeSpotlight.category, categories)}
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  whileHover={{ x: -4 }}
                  className="rounded-2xl border border-[#CCFBF1] bg-white/95 p-3.5 shadow-xs flex items-center justify-between gap-3 lg:mr-6"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#CCFBF1] text-[#0D9488] flex items-center justify-center shrink-0">
                    <GitCompare className="w-4 h-4" />
                  </span>
                  <div className="text-right flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#1E1B4B]">مقایسه هوشمند قیمت</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      قیمت مصوب: {formatToman(activeSpotlight.price)} تومان
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  whileHover={{ x: -4 }}
                  className="rounded-2xl border border-[#E0F2FE] bg-white/95 p-3.5 shadow-xs flex items-center justify-between gap-3"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </span>
                  <div className="text-right flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#1E1B4B]">گارانتی و اصالت معتبر</p>
                    <p className="text-[11px] text-slate-500 truncate">{activeSpotlight.warranty}</p>
                  </div>
                </motion.div>
              </div>

              {/* Center Tilted Product Showcase Card */}
              <div className="lg:col-span-4 order-1 lg:order-2 flex flex-col items-center">
                <AnimatePresence mode="wait">
                  <motion.a
                    key={activeSpotlight.id}
                    href={getProductHref(activeSpotlight)}
                    initial={{ opacity: 0, scale: 0.92, rotate: -3 }}
                    animate={{ opacity: 1, scale: 1, rotate: -2 }}
                    exit={{ opacity: 0, scale: 0.92, rotate: 3 }}
                    transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                    onClick={(e) => {
                      if (shouldHandleSpaClick(e)) {
                        e.preventDefault();
                        onSelectProduct(activeSpotlight);
                      }
                    }}
                    className="cursor-pointer group relative block w-60 sm:w-72 aspect-square rounded-[32px] bg-gradient-to-b from-[#EDE9FE] via-white to-[#CCFBF1]/60 p-4 shadow-[0_24px_48px_-15px_rgba(109,40,217,0.2)] border border-[#DDD6FE]"
                  >
                    <div className="w-full h-full rounded-3xl overflow-hidden">
                      <SafeImage
                        src={activeSpotlight.image}
                        alt={activeSpotlight.title}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <span className="absolute -top-3 -right-3 rounded-full bg-gradient-to-l from-[#6D28D9] to-[#0D9488] px-3.5 py-1 text-[11px] font-bold text-white shadow-md">
                      منتخب هوشمند
                    </span>
                  </motion.a>
                </AnimatePresence>
              </div>

              {/* Left 3 Floating Callout Pills */}
              <div className="lg:col-span-4 space-y-3.5 order-3">
                <motion.div
                  whileHover={{ x: 4 }}
                  className="rounded-2xl border border-[#FEF3C7] bg-white/95 p-3.5 shadow-xs flex items-center justify-between gap-3"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FEF3C7] text-[#D97706] flex items-center justify-center shrink-0">
                    <Zap className="w-4 h-4" />
                  </span>
                  <div className="text-right flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#1E1B4B]">کیفیت ساخت ممتاز</p>
                    <p className="text-[11px] text-slate-500 line-clamp-1">
                      {activeSpotlight.shortDescription}
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  whileHover={{ x: 4 }}
                  className="rounded-2xl border border-[#D1FAE5] bg-white/95 p-3.5 shadow-xs flex items-center justify-between gap-3 lg:ml-6"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#D1FAE5] text-[#059669] flex items-center justify-center shrink-0">
                    <Sun className="w-4 h-4" />
                  </span>
                  <div className="text-right flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#1E1B4B]">پرداخت امن شاپرک</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      تسویه آنلاین با کلیه کارت‌های عضو شتاب
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  whileHover={{ x: 4 }}
                  className="rounded-2xl border border-[#FCE7F3] bg-white/95 p-3.5 shadow-xs flex items-center justify-between gap-3"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#FCE7F3] text-[#DB2777] flex items-center justify-center shrink-0">
                    <Truck className="w-4 h-4" />
                  </span>
                  <div className="text-right flex-1 min-w-0">
                    <p className="text-xs font-bold text-[#1E1B4B]">تحویل سریع سراسری</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      موجودی آماده ارسال: {toPersianDigits(activeSpotlight.stock)} عدد
                    </p>
                  </div>
                </motion.div>
              </div>
            </div>
          )}

          {/* Bottom Interactive Selector Pill Bar */}
          <div className="relative z-10 mt-8 max-w-2xl mx-auto rounded-2xl border border-[#E2E8F0] bg-[#FAF9F6] p-2 flex flex-wrap items-center justify-between gap-2 shadow-inner">
            <div className="flex flex-wrap items-center gap-1.5 flex-1">
              {spotlightProducts.map((item, idx) => {
                const active = idx === spotlightIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSpotlightIndex(idx)}
                    className={`rounded-xl px-3 py-2 text-xs font-bold transition-all ${
                      active
                        ? 'bg-white text-[#6D28D9] shadow-xs border border-[#DDD6FE]'
                        : 'text-slate-600 hover:text-[#1E1B4B]'
                    }`}
                  >
                    {item.title.split(' ').slice(0, 3).join(' ')}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                setSpotlightIndex((prev) => (prev + 1) % spotlightProducts.length)
              }
              aria-label="محصول بعدی"
              className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#6D28D9] to-[#4338CA] text-white flex items-center justify-center shadow-xs hover:opacity-95 shrink-0"
            >
              <Sparkles className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 4: VALUE PROPOSITION BENTO + TRUST CARD
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          <div className="h-full rounded-3xl bg-white border border-slate-200/80 p-6 flex flex-col justify-between min-h-44 shadow-2xs">
            <span className="text-sm font-black text-[#6D28D9] tabular-nums">۰۱.</span>
            <div className="mt-6">
              <h3 className="text-base font-extrabold text-[#1E1B4B]">تنوع کامل ۶ دپارتمان</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                از لوازم آشپزخانه و خانه تا گجت‌های دیجیتال، ابزار خودرو، پوشاک و سلامت شخصی در یک سبد خرید.
              </p>
            </div>
          </div>

          <div className="h-full rounded-3xl bg-white border border-slate-200/80 p-6 flex flex-col justify-between min-h-44 shadow-2xs">
            <span className="text-sm font-black text-[#0D9488] tabular-nums">۰۲.</span>
            <div className="mt-6">
              <h3 className="text-base font-extrabold text-[#1E1B4B]">تضمین بهترین قیمت بازار</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                تمامی قیمت‌ها به‌صورت روزانه پایش شده و با کمترین حاشیه سود مستقیم به دست مصرف‌کننده می‌رسند.
              </p>
            </div>
          </div>

          <div className="h-full rounded-3xl bg-white border border-slate-200/80 p-6 flex flex-col justify-between min-h-44 shadow-2xs">
            <span className="text-sm font-black text-[#D97706] tabular-nums">۰۳.</span>
            <div className="mt-6">
              <h3 className="text-base font-extrabold text-[#1E1B4B]">رهگیری لحظه‌ای مرسولات</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                ثبت فوری کد رهگیری پستی و مشاهده مرحله‌به‌مرحله وضعیت بسته‌بندی و ارسال سفارش.
              </p>
            </div>
          </div>

          <div className="h-full rounded-3xl bg-white border border-slate-200/80 p-6 flex flex-col justify-between min-h-44 shadow-2xs">
            <span className="text-sm font-black text-[#E11D48] tabular-nums">۰۴.</span>
            <div className="mt-6">
              <h3 className="text-base font-extrabold text-[#1E1B4B]">تعهد ما در {config.storeName}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                حذف واسطه‌ها، ارائه اطلاعات دقیق فنی و فراهم کردن تجربه خرید آنلاین سریع، شاد و قابل اعتماد.
              </p>
            </div>
          </div>

          {/* Wide Royal Indigo Customer Trust Visual Card */}
          <div className="md:col-span-2 relative rounded-3xl overflow-hidden bg-gradient-to-l from-[#1E1B4B] via-[#312E81] to-[#134E4A] text-white p-6 sm:p-8 flex flex-col justify-end min-h-48">
            <SafeImage
              src={HERO_IMAGE}
              alt="اعتماد مشتریان فروشگاه وروسایل"
              className="absolute inset-0 w-full h-full object-cover opacity-30 mix-blend-luminosity"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1E1B4B] via-[#312E81]/65 to-transparent" />
            <div className="relative z-10 max-w-xl rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-4 sm:p-5">
              <h3 className="text-base sm:text-lg font-extrabold text-white">
                اعتماد خریداران در سراسر ایران
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-100">
                تضمین کیفیت، پشتیبانی مستقیم تلفنی ({toPersianDigits(config.supportPhone)}) و ارسال رایگان برای سفارش‌های بالای{' '}
                {formatToman(config.freeShippingThreshold)} تومان.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 5: 5-CARD BENTO MAGAZINE SHOWCASE (WITH REAL PHOTOGRAPHIC IMAGES!)
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-10 overflow-hidden">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-6 rounded-full bg-gradient-to-b from-[#6D28D9] to-[#E11D48]" />
                <h2 className="text-lg sm:text-2xl font-black text-[#1E1B4B]">
                  مجله تخصصی و راهنمای خرید {config.storeName}
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                مقالات تحلیلی با تصاویر اختصاصی، جداول مقایسه مشخصات فنی و راهنمای انتخاب بهترین کالاها
              </p>
            </div>
            <a
              href="/blog"
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onOpenBlog();
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#EDE9FE] hover:bg-[#DDD6FE] text-[#5B21B6] px-4 py-2.5 text-xs font-extrabold transition-colors"
            >
              <span>ورود به مجله و مشاهده همه مقالات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Right Tall Feature Card (Col-Span-3) */}
            {blogRightTall && (
              <motion.a
                href={getBlogHref(blogRightTall)}
                whileHover={{ y: -4 }}
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onOpenBlog(blogRightTall.id);
                  }
                }}
                className="lg:col-span-3 h-full cursor-pointer group rounded-[28px] overflow-hidden bg-[#181826] text-white flex flex-col justify-between shadow-lg border border-slate-800/80"
              >
                <div className="relative h-52 overflow-hidden">
                  <SafeImage
                    src={blogRightTall.visualKey}
                    alt={blogRightTall.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#181826] via-transparent to-black/25" />
                  <span className="absolute top-3.5 right-3.5 rounded-full bg-slate-900/80 backdrop-blur-md text-white px-3 py-1 text-[11px] font-bold border border-white/15">
                    {blogRightTall.category}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between bg-gradient-to-b from-[#1E1B2E] to-[#12111C]">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#A7F3D0] font-bold mb-1.5">
                      <Clock className="w-3 h-3" />
                      <span>{blogRightTall.readingTime}</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-white group-hover:text-[#A7F3D0] leading-relaxed transition-colors">
                      {blogRightTall.title}
                    </h3>
                    <p className="mt-2 text-xs text-slate-300/85 line-clamp-2 leading-relaxed">
                      {blogRightTall.excerpt}
                    </p>
                  </div>

                  <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-white text-[#1E1B4B] px-3.5 py-1.5 text-[11px] font-black group-hover:bg-[#A7F3D0] transition-colors">
                      مطالعه مقاله
                    </span>
                    <span className="text-[10.5px] text-slate-400">{blogRightTall.date}</span>
                  </div>
                </div>
              </motion.a>
            )}

            {/* Center Column: 1 Wide Top Card + 2 Bottom Cards (Col-Span-6) */}
            <div className="lg:col-span-6 flex flex-col gap-5 justify-between">
              {blogCenterTop && (
                <motion.a
                  href={getBlogHref(blogCenterTop)}
                  whileHover={{ y: -3 }}
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onOpenBlog(blogCenterTop.id);
                    }
                  }}
                  className="cursor-pointer group relative rounded-[28px] overflow-hidden min-h-[225px] flex flex-col justify-end p-6 text-white shadow-md border border-[#DDD6FE]"
                >
                  <SafeImage
                    src={blogCenterTop.visualKey}
                    alt={blogCenterTop.title}
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#141229]/95 via-[#1E1B4B]/65 to-black/15" />

                  <div className="relative z-10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E11D48] text-white px-3.5 py-1 text-[11px] font-extrabold shadow-xs">
                        <BookOpen className="w-3 h-3" />
                        {blogCenterTop.category}
                      </span>
                      <span className="text-[11px] font-medium text-white/90">
                        {blogCenterTop.readingTime} · {blogCenterTop.date}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-xl font-black text-white group-hover:text-[#FEF08A] leading-snug transition-colors">
                      {blogCenterTop.title}
                    </h3>
                  </div>
                </motion.a>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 flex-1">
                {[blogCenterBottomRight, blogCenterBottomLeft]
                  .filter(Boolean)
                  .map((post) => (
                    <motion.a
                      key={post.id}
                      href={getBlogHref(post)}
                      whileHover={{ y: -3 }}
                      onClick={(e) => {
                        if (shouldHandleSpaClick(e)) {
                          e.preventDefault();
                          onOpenBlog(post.id);
                        }
                      }}
                      className="cursor-pointer group h-full rounded-[26px] overflow-hidden bg-[#181826] text-white flex flex-col justify-between shadow-md border border-slate-800/80"
                    >
                      <div className="relative h-40 overflow-hidden">
                        <SafeImage
                          src={post.visualKey}
                          alt={post.title}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#181826] via-transparent to-black/25" />
                        <span className="absolute top-3 right-3 rounded-full bg-slate-900/80 backdrop-blur-md text-white px-3 py-0.5 text-[10.5px] font-bold border border-white/15">
                          {post.category}
                        </span>
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between bg-gradient-to-b from-[#1E1B2E] to-[#12111C]">
                        <h3 className="text-xs sm:text-sm font-extrabold text-white group-hover:text-[#A7F3D0] leading-relaxed line-clamp-2 transition-colors">
                          {post.title}
                        </h3>
                        <div className="mt-3 flex items-center justify-between text-[10.5px] text-slate-400">
                          <span>{post.readingTime}</span>
                          <span className="text-[#A7F3D0] font-bold">مطالعه ←</span>
                        </div>
                      </div>
                    </motion.a>
                  ))}
              </div>
            </div>

            {/* Left Tall Feature Card (Col-Span-3) */}
            {blogLeftTall && (
              <motion.a
                href={getBlogHref(blogLeftTall)}
                whileHover={{ y: -4 }}
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onOpenBlog(blogLeftTall.id);
                  }
                }}
                className="lg:col-span-3 h-full cursor-pointer group rounded-[28px] overflow-hidden bg-[#181826] text-white flex flex-col justify-between shadow-lg border border-slate-800/80"
              >
                <div className="relative h-52 overflow-hidden">
                  <SafeImage
                    src={blogLeftTall.visualKey}
                    alt={blogLeftTall.title}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-108"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#181826] via-transparent to-black/25" />
                  <span className="absolute top-3.5 right-3.5 rounded-full bg-slate-900/80 backdrop-blur-md text-white px-3.5 py-1 text-[11px] font-bold border border-white/15">
                    {blogLeftTall.category}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between bg-gradient-to-b from-[#1E1B2E] to-[#12111C]">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-[#A7F3D0] font-bold mb-1.5">
                      <Clock className="w-3 h-3" />
                      <span>{blogLeftTall.readingTime}</span>
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-white group-hover:text-[#A7F3D0] leading-relaxed transition-colors">
                      {blogLeftTall.title}
                    </h3>
                    <p className="mt-2 text-xs text-slate-300/85 line-clamp-2 leading-relaxed">
                      {blogLeftTall.excerpt}
                    </p>
                  </div>

                  <div className="mt-5 pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-white text-[#1E1B4B] px-3.5 py-1.5 text-[11px] font-black group-hover:bg-[#A7F3D0] transition-colors">
                      مطالعه مقاله
                    </span>
                    <span className="text-[10.5px] text-slate-400">{blogLeftTall.date}</span>
                  </div>
                </div>
              </motion.a>
            )}
          </div>
        </div>

        {/* Pastel Lavender-Mint Promo Banner */}
        <div className="rounded-[32px] bg-gradient-to-l from-[#EDE9FE] via-[#F5F3FF] to-[#CCFBF1] border border-[#DDD6FE]/80 p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-6 items-center overflow-hidden shadow-xs">
          <div className="md:col-span-7 space-y-4">
            <h2 className="text-xl sm:text-3xl lg:text-4xl font-black text-[#1E1B4B] leading-snug [text-wrap:balance]">
              خرید مطمئن، شاد و بی‌دردسر برای خانه و زندگی دیجیتال شما
            </h2>
            <p className="text-xs sm:text-sm text-slate-700 max-w-lg leading-relaxed">
              تمامی محصولات با ضمانت سلامت فیزیکی، تست کنترل کیفیت و بسته‌بندی ایمن در سریع‌ترین زمان ممکن به دست شما می‌رسند.
            </p>
            <div className="pt-1 flex flex-wrap gap-3">
              <a
                href="/shop/all"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onBrowseCategory('all');
                  }
                }}
                className="ds-btn-dark-pill inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm"
              >
                <span>مشاهده همه کالاهای فروشگاه</span>
                <ArrowLeft className="w-4 h-4" />
              </a>
              <a
                href="/blog"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onOpenBlog();
                  }
                }}
                className="rounded-full bg-white hover:bg-slate-50 text-[#1E1B4B] border border-[#C4B5FD] px-5 py-3 text-xs sm:text-sm font-bold transition-colors shadow-2xs"
              >
                مجله تخصصی و راهنمای خرید
              </a>
            </div>
          </div>

          <div className="md:col-span-5">
            <div className="aspect-[16/10] rounded-3xl overflow-hidden bg-white/70 p-2 shadow-md border border-white">
              <SafeImage
                src={HERO_IMAGE}
                alt={`محصولات منتخب ${config.storeName}`}
                className="w-full h-full rounded-2xl object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          SECTION 6: SPLIT-COLUMN FAQ SECTION
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6 overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <h2 className="text-xl sm:text-3xl font-black text-[#1E1B4B] leading-snug">
                پاسخ به سوالات متداول شما پیش از خرید
              </h2>
              <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-500">
                پرتکرارترین سوالات خریداران درباره نحوه ثبت سفارش، زمان ارسال پستی و ضمانت ۷ روزه بازگشت کالا را اینجا پاسخ داده‌ایم.
              </p>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-[#EDE9FE] via-[#F5F3FF] to-[#CCFBF1] p-5 shadow-xs border border-[#DDD6FE]/60">
              <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-white/80 shadow-sm">
                <SafeImage
                  src={HERO_IMAGE}
                  alt="پشتیبانی و راهنمای خرید وروسایل"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <a
              href={getStaticPageHref('faq')}
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onOpenPage('faq');
                }
              }}
              className="ds-btn-dark-pill inline-flex items-center gap-2 px-6 py-3 text-xs sm:text-sm"
            >
              <span>مشاهده صفحه کامل سوالات متداول</span>
              <ArrowLeft className="w-4 h-4" />
            </a>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  className={`rounded-2xl transition-colors border ${
                    isOpen
                      ? 'bg-[#F5F3FF] border-[#DDD6FE]'
                      : 'bg-white border-slate-200/80 hover:bg-[#FAF9FF]'
                  } p-4 sm:p-5`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between gap-4 text-right"
                  >
                    <span className="text-xs sm:text-sm font-bold text-[#1E1B4B] leading-relaxed">
                      <span className="ml-1.5 text-[#6D28D9] tabular-nums">
                        {toPersianDigits(idx + 1)}.
                      </span>
                      {item.q}
                    </span>
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isOpen
                          ? 'bg-[#6D28D9] text-white shadow-2xs'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isOpen ? (
                        <Check className="w-4 h-4" />
                      ) : (
                        <ArrowUpLeft className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <p className="pt-3 text-xs sm:text-sm leading-relaxed text-slate-600 border-t border-[#DDD6FE]/60 mt-3">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
