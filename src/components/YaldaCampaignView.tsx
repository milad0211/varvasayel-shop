import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Gift,
  Heart,
  HelpCircle,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { Coupon, Product, ThemeConfig } from '../types';
import {
  calculateDiscountPercent,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import { getProductHref, shouldHandleSpaClick } from '../utils/urlRouter';
import { SafeImage } from './SafeImage';

interface YaldaCampaignViewProps {
  config: ThemeConfig;
  products: Product[];
  coupons: Coupon[];
  wishlistIds: string[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variantId: string) => void;
  onToggleWishlist: (productId: string) => void;
  onBrowseShop: () => void;
}

type YaldaFilterKey = 'all' | 'winter' | 'gifts' | 'digital' | 'health' | 'auto';

// Shab-e Yalda 1405 end: 30 Azar 1405 = 2026-12-21T23:59:59+03:30
const YALDA_DEADLINE_MS = new Date('2026-12-21T23:59:59+03:30').getTime();

function computeTimeLeft() {
  const now = Date.now();
  let diff = Math.max(0, YALDA_DEADLINE_MS - now);
  // If past target date in future years, gracefully show a 24h rolling winter offer countdown
  if (diff === 0) {
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);
    diff = Math.max(0, endOfDay.getTime() - now);
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { days, hours, minutes, seconds };
}

const YALDA_FAQS = [
  {
    q: 'آیا سفارش‌های جشنواره یلدا پیش از شب یلدا به دستم می‌رسد؟',
    a: 'تمامی سفارش‌های ثبت‌شده بلافاصله وارد صف بسته‌بندی و ارسال می‌شوند. برای دریافت سریع‌تر (۱ تا ۲ روز کاری) می‌توانید گزینه ارسال اکسپرس تیپاکس و برای ارسال اقتصادی‌تر پست پیشتاز سراسری را انتخاب کنید.',
  },
  {
    q: 'چطور از کد تخفیف جشنواره یلدا استفاده کنم؟',
    a: 'اگر کد تخفیف فعالی در بخش بالای همین صفحه نمایش داده شده، روی دکمه «کپی کد» بزنید و هنگام نهایی کردن خرید در سبد خرید، آن را در کادر «کد تخفیف» وارد و اعمال کنید.',
  },
  {
    q: 'آیا امکان پرداخت کارت‌به‌کارت هم در کنار درگاه آنلاین وجود دارد؟',
    a: 'بله! علاوه بر درگاه رسمی شاپرک زیبال، در مرحله پرداخت می‌توانید روش کارت‌به‌کارت (بانک پاسارگاد) را انتخاب کرده و تصویر فیش واریزی را مستقیم از پنل کاربری ارسال نمایید.',
  },
  {
    q: 'اگر کالای هدیه ایراد فیزیکی داشت چه ضمانتی دارد؟',
    a: 'تمامی محصولات فروشگاه اینترنتی وروسایل پیش از بسته‌بندی کنترل کیفی می‌شوند و شامل ۷ روز ضمانت اصالت، سلامت فیزیکی و بازگشت وجه هستند.',
  },
];

export function YaldaCampaignView({
  config,
  products,
  coupons,
  wishlistIds,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onBrowseShop,
}: YaldaCampaignViewProps) {
  const [timeLeft, setTimeLeft] = useState(computeTimeLeft);
  const [activeFilter, setActiveFilter] = useState<YaldaFilterKey>('all');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft(computeTimeLeft());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Strictly only IN-STOCK products so paid ads & Instagram clicks never hit out-of-stock dead ends
  const inStockProducts = useMemo(
    () => products.filter((p) => p.stock > 0 && p.inStock !== false),
    [products]
  );

  // Pick real active coupons from MySQL (prioritize YALDA-named active coupons first; never show fake codes!)
  const activeCoupons = useMemo(() => {
    const now = Date.now();
    return (coupons || [])
      .filter((c) => {
        if (!c || !c.code || c.active === false) return false;
        if (c.expiresAt) {
          const exp = new Date(c.expiresAt).getTime();
          if (Number.isFinite(exp) && exp < now) return false;
        }
        if (
          typeof c.maxTotalUses === 'number' &&
          c.maxTotalUses > 0 &&
          typeof c.usedCount === 'number' &&
          c.usedCount >= c.maxTotalUses
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aYalda = /yalda|یلدا|shab/i.test(a.code + ' ' + a.label) ? 1 : 0;
        const bYalda = /yalda|یلدا|shab/i.test(b.code + ' ' + b.label) ? 1 : 0;
        if (bYalda !== aYalda) return bYalda - aYalda;
        return (b.percent || 0) - (a.percent || 0);
      });
  }, [coupons]);

  const primaryCoupon = activeCoupons[0] ?? null;

  const isWinterItem = (p: Product) =>
    /هیتر|بارانی|بادگیر|بافت|بخور|پاپ\s*کورن|یلدا|زمستان|چراغ خواب|وینتر/i.test(
      `${p.title} ${p.subcategory}`
    );

  const isGiftItem = (p: Product) =>
    /ونکلیف|ساعت|عروسک|بخور|پاپ\s*کورن|ماهیتابه|قابلمه|آسیاب|چراغ خواب|پلنر|شیکر|جشن|دورهمی/i.test(
      `${p.title} ${p.subcategory}`
    );

  const filteredProducts = useMemo(() => {
    const list = inStockProducts.filter((p) => {
      if (activeFilter === 'winter') return isWinterItem(p);
      if (activeFilter === 'gifts') return isGiftItem(p);
      if (activeFilter === 'digital') return p.category === 'digital' || /ساعت|دوربین|جت فن|دریل|جارو/i.test(p.title);
      if (activeFilter === 'health') return p.category === 'personal_care';
      if (activeFilter === 'auto') return p.category === 'automotive';
      return true;
    });

    // Prioritize hero winter/Yalda gifts and featured items first
    return [...list].sort((a, b) => {
      const score = (item: Product) =>
        (isWinterItem(item) ? 4 : 0) +
        (isGiftItem(item) ? 3 : 0) +
        (item.featured ? 2 : 0) +
        (item.compareAtPrice && item.compareAtPrice > item.price ? 1 : 0);
      return score(b) - score(a);
    });
  }, [inStockProducts, activeFilter]);

  const handleCopyCoupon = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
    } catch {
      // Ignore clipboard restrictions
    }
    setCopiedCode(code);
    window.setTimeout(() => setCopiedCode(null), 2600);
  };

  const handleQuickAddItem = (p: Product) => {
    const defaultVar = p.variants?.[0]?.id ?? 'v-default';
    onQuickAdd(p, defaultVar);
    setAddedProductId(p.id);
    window.setTimeout(() => setAddedProductId(null), 1500);
  };

  const filterTabs: { id: YaldaFilterKey; label: string; count: number }[] = [
    { id: 'all', label: 'همه پیشنهادهای یلدا', count: inStockProducts.length },
    {
      id: 'winter',
      label: 'گرمایش و زمستان',
      count: inStockProducts.filter(isWinterItem).length,
    },
    {
      id: 'gifts',
      label: 'کادوی یلدا و پذیرایی',
      count: inStockProducts.filter(isGiftItem).length,
    },
    {
      id: 'health',
      label: 'سلامت و هدیه والدین',
      count: inStockProducts.filter((p) => p.category === 'personal_care').length,
    },
    {
      id: 'digital',
      label: 'گجت و ابزار پرطرفدار',
      count: inStockProducts.filter(
        (p) => p.category === 'digital' || /ساعت|دوربین|جت فن|دریل|جارو/i.test(p.title)
      ).length,
    },
    {
      id: 'auto',
      label: 'لوازم خودرو',
      count: inStockProducts.filter((p) => p.category === 'automotive').length,
    },
  ];

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-24">
      {/* =====================================================================
          HERO BANNER: LUXURY POMEGRANATE-RUBY & MIDNIGHT YALDA FESTIVAL
         ===================================================================== */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#190823] via-[#3A0A2E] to-[#141229] text-white">
        {/* Ambient Yalda Glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-24 w-96 h-96 rounded-full bg-rose-600/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 -left-20 w-96 h-96 rounded-full bg-amber-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[540px] h-[540px] rounded-full bg-[#6D28D9]/20 blur-3xl"
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            {/* Right Content Column */}
            <div className="lg:col-span-7 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/25 border border-rose-400/40 px-3.5 py-1 text-xs font-black text-rose-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>جشنواره فروش ویژه شب یلدا ۱۴۰۵ · {config.storeName}</span>
                </span>
                {config.freeShippingCampaignEnabled && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 px-3 py-1 text-xs font-black text-emerald-200">
                    <Truck className="w-3.5 h-3.5" />
                    <span>ارسال رایگان سراسری فعال است!</span>
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-black leading-tight tracking-tight text-white">
                بلندترین شب سال،{' '}
                <span className="bg-gradient-to-l from-amber-300 via-rose-300 to-pink-200 bg-clip-text text-transparent">
                  شیرین‌ترین خریدهای زمستانی
                </span>
              </h1>

              <p className="text-xs sm:text-sm text-slate-200/90 leading-8 max-w-2xl">
                منتخب پرفروش‌ترین هدایای شب یلدا، لوازم گرمایشی و زمستانی، گجت‌های کاربردی خانه و تجهیزات سلامت خانواده — همه با{' '}
                <strong className="text-white">موجودی قطعی انبار</strong>،{' '}
                <strong className="text-amber-300">۷ روز ضمانت بازگشت وجه</strong> و{' '}
                <strong className="text-emerald-300">ارسال سریع پیشتاز و تیپاکس</strong> به سراسر ایران.
              </p>

              {/* CTA & Live Countdown Strip */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#yalda-products"
                  className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-l from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 text-white px-6 py-3.5 text-xs sm:text-sm font-black shadow-[0_12px_32px_-8px_rgba(225,29,72,0.7)] transition-all hover:-translate-y-0.5"
                >
                  <Gift className="w-4.5 h-4.5" />
                  <span>مشاهده {toPersianDigits(inStockProducts.length)} کالای آماده ارسال یلدا</span>
                </a>

                <button
                  type="button"
                  onClick={onBrowseShop}
                  className="inline-flex items-center gap-1.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white px-5 py-3.5 text-xs font-extrabold transition-colors cursor-pointer"
                >
                  <span>مشاهده کل فروشگاه</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Left Interactive Countdown & Live Coupon Card */}
            <div className="lg:col-span-5 space-y-4">
              {/* Countdown Timer Card */}
              <div className="rounded-[28px] bg-white/[0.08] backdrop-blur-md border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300">
                    <Clock className="w-4 h-4" />
                    <span>زمان باقی‌مانده تا پایان جشنواره یلدا</span>
                  </span>
                  <span className="rounded-full bg-rose-500/25 border border-rose-400/35 px-2.5 py-0.5 text-[10.5px] font-extrabold text-rose-200">
                    موجودی محدود
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2.5 text-center">
                  {[
                    { label: 'روز', value: timeLeft.days },
                    { label: 'ساعت', value: timeLeft.hours },
                    { label: 'دقیقه', value: timeLeft.minutes },
                    { label: 'ثانیه', value: timeLeft.seconds },
                  ].map((unit) => (
                    <div
                      key={unit.label}
                      className="rounded-2xl bg-[#11071B]/80 border border-white/10 py-3 px-2"
                    >
                      <span className="block text-xl sm:text-2xl font-black text-white tabular-nums font-mono-num">
                        {toPersianDigits(String(unit.value).padStart(2, '0'))}
                      </span>
                      <span className="block text-[10.5px] font-bold text-slate-300 mt-0.5">
                        {unit.label}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Live Real Coupon Box (Only shows real active coupons from MySQL!) */}
                {primaryCoupon ? (
                  <div className="rounded-2xl bg-gradient-to-l from-amber-500/20 via-rose-500/20 to-violet-500/20 border border-amber-300/35 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-200">
                        <Tag className="w-3.5 h-3.5" />
                        <span>{primaryCoupon.label || 'کد تخفیف فعال جشنواره'}</span>
                      </span>
                      <span className="rounded-full bg-amber-400 text-[#190823] px-2.5 py-0.5 text-[11px] font-black tabular-nums">
                        {toPersianDigits(primaryCoupon.percent)}٪ تخفیف
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-xl bg-[#11071B]/90 border border-white/15 px-3.5 py-2.5">
                      <span className="font-mono text-sm sm:text-base font-black tracking-widest text-white select-all">
                        {primaryCoupon.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCoupon(primaryCoupon.code)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#190823] px-3 py-1.5 text-[11px] font-black transition-colors cursor-pointer"
                      >
                        {copiedCode === primaryCoupon.code ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>کپی شد!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>کپی کد</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-200/85">
                      {primaryCoupon.maxTotalUses && primaryCoupon.maxTotalUses > 0 ? (
                        <span>
                          ظرفیت باقی‌مانده:{' '}
                          <strong className="text-amber-300">
                            {toPersianDigits(
                              Math.max(
                                0,
                                primaryCoupon.maxTotalUses - (primaryCoupon.usedCount ?? 0)
                              )
                            )}{' '}
                            نفر
                          </strong>
                        </span>
                      ) : (
                        <span>قابل اعمال مستقیم در سبد خرید</span>
                      )}
                      {primaryCoupon.minOrderAmount && primaryCoupon.minOrderAmount > 0 ? (
                        <span>
                          حداقل خرید: {formatToman(primaryCoupon.minOrderAmount)} تومان
                        </span>
                      ) : (
                        <span>بدون محدودیت حداقل سبد</span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/30 p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0" />
                      <div>
                        <span className="block text-xs font-black text-white">
                          {config.freeShippingCampaignEnabled
                            ? 'ارسال رایگان جشنواره فعال است!'
                            : 'ضمانت بهترین قیمت + ۷ روز بازگشت وجه'}
                        </span>
                        <span className="block text-[11px] text-emerald-200/90 mt-0.5">
                          پرداخت امن شاپرک زیبال یا کارت‌به‌کارت بانک پاسارگاد
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          TRUST & CONVERSION STRIP
         ===================================================================== */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 -mt-5 relative z-20">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              icon: ShieldCheck,
              title: '۷ روز ضمانت بازگشت وجه',
              desc: 'تضمین اصالت و سلامت فیزیکی تمام کالاها',
              tone: 'text-emerald-700 bg-emerald-50 border-emerald-200',
            },
            {
              icon: Truck,
              title: 'ارسال سریع سراسر ایران',
              desc: 'پست پیشتاز و تیپاکس اکسپرس با کد رهگیری',
              tone: 'text-[#6D28D9] bg-[#F5F3FF] border-[#DDD6FE]',
            },
            {
              icon: CheckCircle2,
              title: 'پرداخت آنلاین و کارت‌به‌کارت',
              desc: 'درگاه امن شاپرک زیبال + کارت بانک پاسارگاد',
              tone: 'text-sky-700 bg-sky-50 border-sky-200',
            },
            {
              icon: Flame,
              title: 'موجودی واقعی و به‌روز',
              desc: 'بررسی خودکار موجودی ۴ نوبت در شبانه‌روز',
              tone: 'text-rose-700 bg-rose-50 border-rose-200',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-2xl bg-white border border-slate-200/90 p-3.5 sm:p-4 shadow-sm flex items-start gap-3"
              >
                <span
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${item.tone}`}
                >
                  <Icon className="w-4.5 h-4.5" />
                </span>
                <div className="min-w-0">
                  <span className="block text-xs font-black text-[#141229]">
                    {item.title}
                  </span>
                  <span className="block text-[10.5px] text-slate-500 mt-0.5 leading-relaxed">
                    {item.desc}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          CURATED IN-STOCK YALDA PRODUCTS GRID WITH SMART GIFT FILTERS
         ===================================================================== */}
      <section
        id="yalda-products"
        className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-10 space-y-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-[11px] font-black text-rose-700 mb-2">
              <Gift className="w-3.5 h-3.5" />
              <span>ویترین منتخب جشنواره شب یلدا</span>
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-[#141229]">
              کالاهای آماده ارسال و پرفروش یلدا و زمستان
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              تمامی کالاهای زیر هم‌اکنون در انبار موجود و آماده بسته‌بندی و ارسال فوری هستند.
            </p>
          </div>
        </div>

        {/* Category / Gift Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {filterTabs.map((tab) => {
            const active = activeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${
                  active
                    ? 'bg-gradient-to-l from-[#3A0A2E] to-[#6D28D9] text-white border-transparent shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300 hover:bg-rose-50/40'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {toPersianDigits(tab.count)}
                </span>
              </button>
            );
          })}
        </div>

        {/* Products Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
          {filteredProducts.slice(0, 32).map((product) => {
            const disc = calculateDiscountPercent(product.price, product.compareAtPrice);
            const isWish = wishlistIds.includes(product.id);
            const justAdded = addedProductId === product.id;

            return (
              <motion.article
                key={product.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="group rounded-[26px] bg-white border border-slate-200/80 hover:border-rose-300 hover:shadow-xl transition-all overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative aspect-square bg-[#FAF9F6] p-4 overflow-hidden">
                    <a
                      href={getProductHref(product)}
                      onClick={(e) => {
                        if (shouldHandleSpaClick(e)) {
                          e.preventDefault();
                          onSelectProduct(product);
                        }
                      }}
                      className="block w-full h-full"
                    >
                      <SafeImage
                        src={product.image}
                        alt={product.title}
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                      />
                    </a>

                    {/* Top Badges */}
                    <div className="absolute top-3 right-3 flex flex-col items-start gap-1.5">
                      {disc && (
                        <span className="rounded-xl bg-rose-600 text-white px-2.5 py-1 text-[10.5px] font-black tabular-nums shadow-xs">
                          {toPersianDigits(disc)}٪ تخفیف یلدا
                        </span>
                      )}
                      {product.title.includes('ارسال رایگان') && (
                        <span className="rounded-xl bg-emerald-600 text-white px-2.5 py-0.5 text-[10px] font-black shadow-xs">
                          ارسال رایگان
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleWishlist(product.id)}
                      aria-label="افزودن به علاقه‌مندی‌ها"
                      className={`absolute top-3 left-3 w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                        isWish
                          ? 'bg-rose-500 border-rose-500 text-white'
                          : 'bg-white/90 border-slate-200 text-slate-500 hover:text-rose-600'
                      }`}
                    >
                      <Heart className={`w-4 h-4 ${isWish ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="font-bold text-slate-400 truncate">
                        {product.subcategory}
                      </span>
                      <span className="font-extrabold text-emerald-700 shrink-0">
                        موجود ({toPersianDigits(product.stock)})
                      </span>
                    </div>

                    <a
                      href={getProductHref(product)}
                      onClick={(e) => {
                        if (shouldHandleSpaClick(e)) {
                          e.preventDefault();
                          onSelectProduct(product);
                        }
                      }}
                      className="block text-xs sm:text-[13px] font-black text-[#141229] hover:text-[#6D28D9] line-clamp-2 leading-6 min-h-[3rem]"
                    >
                      {product.title}
                    </a>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      {product.compareAtPrice && product.compareAtPrice > product.price && (
                        <span className="block text-[11px] text-slate-400 line-through tabular-nums">
                          {formatToman(product.compareAtPrice)} تومان
                        </span>
                      )}
                      <span className="text-sm sm:text-base font-black text-[#141229] tabular-nums">
                        {formatToman(product.price)}{' '}
                        <span className="text-[11px] font-bold text-slate-500">تومان</span>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-12 gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickAddItem(product)}
                      className={`col-span-8 inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs font-black transition-all cursor-pointer ${
                        justAdded
                          ? 'bg-emerald-600 text-white'
                          : 'bg-gradient-to-l from-[#3A0A2E] to-[#6D28D9] hover:from-rose-600 hover:to-[#5B21B6] text-white shadow-xs'
                      }`}
                    >
                      {justAdded ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>به سبد اضافه شد</span>
                        </>
                      ) : (
                        <>
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>افزودن به سبد</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="col-span-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 px-2 text-[11px] font-extrabold transition-colors cursor-pointer"
                    >
                      جزئیات
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          YALDA BUYER FAQ ACCORDION
         ===================================================================== */}
      <section className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 pt-14">
        <div className="rounded-[30px] bg-white border border-slate-200/80 p-6 sm:p-8 shadow-2xs space-y-5">
          <div className="flex items-center gap-2.5">
            <span className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center">
              <HelpCircle className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base sm:text-lg font-black text-[#141229]">
                سوالات پرتکرار خرید در جشنواره شب یلدا
              </h2>
              <p className="text-xs text-slate-500">
                پاسخ شفاف به دغدغه‌های خریداران پیش از ثبت سفارش
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {YALDA_FAQS.map((item, idx) => {
              const open = openFaqIdx === idx;
              return (
                <div
                  key={item.q}
                  className="rounded-2xl border border-slate-200/80 bg-[#FAF9F6] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(open ? null : idx)}
                    className="w-full text-right px-4 py-3.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-black text-[#141229] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    <span className="text-[#6D28D9] font-black text-base shrink-0">
                      {open ? '−' : '+'}
                    </span>
                  </button>
                  {open && (
                    <div className="px-4 pb-4 text-xs text-slate-600 leading-7 border-t border-slate-200/60 pt-2.5 bg-white">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
