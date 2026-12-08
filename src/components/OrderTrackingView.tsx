import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileText,
  Headphones,
  HelpCircle,
  MapPin,
  PackageCheck,
  PhoneCall,
  Search,
  ShieldCheck,
  Sparkles,
  Truck,
  User,
} from 'lucide-react';
import { motion } from 'motion/react';
import { FormEvent, useState } from 'react';
import { Order, OrderStatus } from '../types';
import { formatToman, toPersianDigits } from '../utils/format';
import { SafeImage } from './SafeImage';

interface OrderTrackingViewProps {
  orders: Order[];
  initialTrackingCode?: string;
}

const STATUS_STEPS: {
  key: OrderStatus;
  label: string;
  subtitle: string;
  detail: string;
}[] = [
  {
    key: 'pending',
    label: 'ثبت و تایید مالی',
    subtitle: 'دریافت سفارش در سیستم',
    detail: 'سفارش شما با موفقیت در سامانه وروسایل ثبت شده و پرداخت آن تایید گردیده است.',
  },
  {
    key: 'processing',
    label: 'کنترل کیفیت و بسته‌بندی',
    subtitle: 'آماده‌سازی در انبار مرکزی',
    detail: 'کالاها توسط واحد کنترل کیفیت تست سلامت شده و در بسته‌بندی ضدضربه قرار گرفته‌اند.',
  },
  {
    key: 'shipped',
    label: 'تحویل به پست / تیپاکس',
    subtitle: 'در مسیر ارسال به شهر مقصد',
    detail: 'مرسوله تحویل شرکت پستی شده و کد رهگیری ۲۴ رقمی مرسوله صادر گردیده است.',
  },
  {
    key: 'delivered',
    label: 'تحویل شده به مشتری',
    subtitle: 'تکمیل فرآیند سفارش',
    detail: 'بسته با موفقیت به آدرس گیرنده تحویل داده شده است. از همراهی شما سپاسگزاریم!',
  },
];

const STATUS_BADGE_MAP: Record<
  OrderStatus,
  { text: string; bg: string; color: string }
> = {
  pending: {
    text: 'ثبت اولیه',
    bg: 'bg-amber-50 border-amber-200',
    color: 'text-amber-800',
  },
  processing: {
    text: 'در حال بسته‌بندی',
    bg: 'bg-violet-50 border-violet-200',
    color: 'text-violet-800',
  },
  shipped: {
    text: 'ارسال شده با پست',
    bg: 'bg-teal-50 border-teal-200',
    color: 'text-teal-800',
  },
  delivered: {
    text: 'تحویل شده',
    bg: 'bg-emerald-50 border-emerald-200',
    color: 'text-emerald-800',
  },
};

const PAYMENT_LABEL: Record<string, string> = {
  online: 'پرداخت آنلاین بانکی (شاپرک)',
  cod: 'پرداخت هنگام تحویل',
};

export function OrderTrackingView({
  orders,
  initialTrackingCode = '',
}: OrderTrackingViewProps) {
  const [query, setQuery] = useState(initialTrackingCode);
  const [searchedQuery, setSearchedQuery] = useState(initialTrackingCode);
  const [copiedBarcode, setCopiedBarcode] = useState(false);

  const normalizedSearch = searchedQuery.trim().toLowerCase();

  // Match either by trackingCode (e.g., VRV-10482) OR by customerPhone (e.g., 09123456789)
  const matchedOrder = orders.find(
    (o) =>
      o.trackingCode.toLowerCase() === normalizedSearch ||
      o.customerPhone.replace(/\s+/g, '') === normalizedSearch
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearchedQuery(query.trim());
  };

  const activeStepIndex = matchedOrder
    ? STATUS_STEPS.findIndex((s) => s.key === matchedOrder.status)
    : -1;

  const currentStepInfo =
    activeStepIndex >= 0 ? STATUS_STEPS[activeStepIndex] : STATUS_STEPS[0];

  // Real postal tracking code entered by admin upon dispatch
  const postalBarcode = matchedOrder?.postalTrackingCode?.trim() || '';

  const handleCopyBarcode = async () => {
    if (!postalBarcode) return;
    try {
      await navigator.clipboard.writeText(postalBarcode);
      setCopiedBarcode(true);
      window.setTimeout(() => setCopiedBarcode(false), 1800);
    } catch {
      setCopiedBarcode(false);
    }
  };

  return (
    <div className="bg-[#FAF9F6] min-h-screen py-8 sm:py-12 pb-24 md:pb-16 overflow-x-hidden">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 space-y-6">
        {/* =====================================================================
            1. HERO HEADER & 3-STEP VISUAL GUIDE (چطور سفارش خود را پیگیری کنیم؟)
           ===================================================================== */}
        <section className="rounded-[32px] bg-gradient-to-br from-[#1E1B4B] via-[#2E1065] to-[#141229] text-white p-6 sm:p-8 lg:p-10 shadow-lg relative overflow-hidden">
          <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#6D28D9]/30 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-[#0D9488]/25 blur-3xl pointer-events-none" />

          <div className="relative z-10 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 border border-white/20 px-3.5 py-1 text-xs font-extrabold text-[#A7F3D0]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>سامانه هوشمند رهگیری مرسولات وروسایل</span>
            </span>
            <h1 className="mt-3 text-2xl sm:text-3xl font-black tracking-tight leading-snug">
              پیگیری لحظه‌ای وضعیت سفارش و مرسوله پستی
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-slate-200/90 leading-relaxed">
              پس از ثبت هر خرید در فروشگاه وروسایل، یک <strong className="text-white">کد رهگیری اختصاصی (مانند VRV-10482)</strong> به شماره موبایل شما پیامک می‌شود. با وارد کردن این کد یا شماره موبایل خود در کادر زیر، مرحله دقیق آماده‌سازی، زمان تحویل و بارکد پستی مرسوله را مشاهده کنید.
            </p>
          </div>

          {/* 3-Step Visual Onboarding Guide */}
          <div className="relative z-10 mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-4 flex items-start gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#EDE9FE] text-[#5B21B6] font-black text-xs flex items-center justify-center shrink-0">
                ۰۱
              </span>
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-white">
                  وارد کردن کد یا شماره موبایل
                </h2>
                <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">
                  کد رهگیری پیامک‌شده (مثلاً VRV-10482) یا شماره موبایل ثبت‌شده هنگام خرید را وارد کنید.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-4 flex items-start gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#CCFBF1] text-[#0F766E] font-black text-xs flex items-center justify-center shrink-0">
                ۰۲
              </span>
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-white">
                  مشاهده مرحله دقیق پردازش
                </h2>
                <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">
                  وضعیت سفارش خود را از لحظه تایید و بسته‌بندی در انبار تا تحویل به پست پیشتاز یا تیپاکس ببینید.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 p-4 flex items-start gap-3">
              <span className="w-8 h-8 rounded-xl bg-[#FEF3C7] text-[#B45309] font-black text-xs flex items-center justify-center shrink-0">
                ۰۳
              </span>
              <div>
                <h2 className="text-xs sm:text-sm font-extrabold text-white">
                  دریافت بارکد پستی و فاکتور
                </h2>
                <p className="mt-1 text-[11px] text-slate-300 leading-relaxed">
                  بارکد ۲۴ رقمی مرسوله پستی، جزئیات اقلام خریداری‌شده و مشخصات گیرنده را بررسی نمایید.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            2. SEARCH BOX & ONE-CLICK SAMPLE ORDERS SELECTOR
           ===================================================================== */}
        <section className="rounded-[32px] bg-white border border-[#E8E6F2] p-5 sm:p-8 shadow-[0_18px_48px_-18px_rgba(20,18,41,0.06)]">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="order-tracking-input"
                className="text-sm sm:text-base font-black text-[#141229] flex items-center gap-2"
              >
                <Search className="w-4 h-4 text-[#6D28D9]" />
                <span>جستجوی سفارش با کد رهگیری یا شماره موبایل:</span>
              </label>
              <span className="text-xs text-slate-400">
                پشتیبانی سریع تلفنی: <strong className="font-mono-num text-slate-600">۰۹۲۰-۶۰۰-۵۳۷۳</strong>
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="order-tracking-input"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="کد رهگیری (مثلاً VRV-10482) یا شماره موبایل (مثلاً 09123456789) را وارد کنید..."
                  className="ds-input w-full !bg-[#FAF9F6] focus:!bg-white pr-11 pl-4 py-3.5 text-xs sm:text-sm font-mono-num"
                />
              </div>
              <motion.button
                whileTap={{ scale: 0.98 }}
                type="submit"
                className="rounded-2xl bg-gradient-to-l from-[#6D28D9] to-[#4F46E5] hover:from-[#5B21B6] hover:to-[#4338CA] text-white px-7 py-3.5 text-xs sm:text-sm font-extrabold whitespace-nowrap shrink-0 shadow-md transition-all flex items-center justify-center gap-2"
              >
                <Search className="w-4 h-4" />
                <span>بررسی وضعیت سفارش</span>
              </motion.button>
            </div>
          </form>

          {/* Interactive Sample Orders Selector Pills (So user is never confused) */}
          <div className="mt-5 pt-4 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-2.5">
              <HelpCircle className="w-3.5 h-3.5 text-[#6D28D9]" />
              <span>
                سفارش‌های ثبت‌شده اخیر شما (برای مشاهده جزئیات هر سفارش روی آن کلیک کنید):
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {orders.map((order) => {
                const active =
                  matchedOrder?.trackingCode === order.trackingCode;
                const badge = STATUS_BADGE_MAP[order.status];
                return (
                  <button
                    key={order.trackingCode}
                    type="button"
                    onClick={() => {
                      setQuery(order.trackingCode);
                      setSearchedQuery(order.trackingCode);
                    }}
                    className={`rounded-2xl border px-3.5 py-2 text-right transition-all flex items-center gap-2.5 ${
                      active
                        ? 'border-[#6D28D9] bg-[#F5F3FF] shadow-xs'
                        : 'border-slate-200 bg-[#FAF9F6] hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div>
                      <span
                        className={`block text-xs font-black font-mono-num ${
                          active ? 'text-[#5B21B6]' : 'text-[#141229]'
                        }`}
                      >
                        {order.trackingCode}
                      </span>
                      <span className="block text-[10.5px] text-slate-500">
                        {order.customerName} ({order.city})
                      </span>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${badge.bg} ${badge.color}`}
                    >
                      {badge.text}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ===================================================================
              3. MATCHED ORDER FULL TIMELINE, BARCODE & INVOICE DETAILS
             =================================================================== */}
          {matchedOrder ? (
            <motion.div
              key={matchedOrder.trackingCode}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="mt-7 pt-7 border-t border-[#E8E6F2] space-y-6"
            >
              {/* Order Summary Banner */}
              <div className="rounded-3xl bg-gradient-to-l from-[#F5F3FF] via-[#FAF9F6] to-[#F0FDFA] border border-[#DDD6FE] p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#6D28D9] text-white flex items-center justify-center shadow-sm shrink-0">
                    <PackageCheck className="w-6 h-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-slate-500">کد پیگیری سفارش:</span>
                      <span className="text-base sm:text-lg font-black font-mono-num text-[#141229]">
                        {matchedOrder.trackingCode}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                          STATUS_BADGE_MAP[matchedOrder.status].bg
                        } ${STATUS_BADGE_MAP[matchedOrder.status].color}`}
                      >
                        {STATUS_BADGE_MAP[matchedOrder.status].text}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {currentStepInfo?.detail}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:items-end text-xs text-slate-600 gap-1">
                  <span>
                    تاریخ ثبت سفارش: <strong className="text-[#141229]">{matchedOrder.createdAt}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#0D9488] font-bold">
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>{PAYMENT_LABEL[matchedOrder.paymentMethod]}</span>
                  </span>
                </div>
              </div>

              {/* 4-Step Visual Progress Stepper */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#141229]">
                    مراحل پردازش و ارسال مرسوله:
                  </span>
                  <span className="text-emerald-700 font-bold">
                    مرحله {toPersianDigits(activeStepIndex + 1)} از ۴
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  {STATUS_STEPS.map((st, idx) => {
                    const done = idx <= activeStepIndex;
                    const isCurrent = idx === activeStepIndex;
                    const Icon =
                      idx === 0
                        ? Clock
                        : idx === 1
                        ? PackageCheck
                        : idx === 2
                        ? Truck
                        : CheckCircle2;
                    return (
                      <motion.div
                        key={st.key}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.2, delay: idx * 0.05 }}
                        className={`relative rounded-2xl border p-4 transition-all ${
                          isCurrent
                            ? 'border-[#0D9488] bg-[#F0FDFA] shadow-xs ring-2 ring-[#0D9488]/15'
                            : done
                            ? 'border-emerald-200 bg-emerald-50/60 text-emerald-950'
                            : 'border-slate-200 bg-[#FAF9F6] text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                              done
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-200/70 text-slate-400'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          <span
                            className={`text-[10.5px] font-black px-2 py-0.5 rounded-full ${
                              isCurrent
                                ? 'bg-[#0D9488] text-white'
                                : done
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200/70 text-slate-500'
                            }`}
                          >
                            {isCurrent ? 'مرحله فعلی' : done ? 'انجام شد ✓' : 'در انتظار'}
                          </span>
                        </div>
                        <p
                          className={`mt-3 text-xs sm:text-sm font-black ${
                            done ? 'text-[#141229]' : 'text-slate-400'
                          }`}
                        >
                          {st.label}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] ${
                            done ? 'text-slate-600' : 'text-slate-400'
                          }`}
                        >
                          {st.subtitle}
                        </p>
                      </motion.div>
                    );
                  })}
                </div>
              </div>

              {/* Post / Tipax Tracking Barcode Strip */}
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#FAF9F6] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="block text-xs font-extrabold text-[#141229]">
                      بارکد ۲۴ رقمی رهگیری مرسوله پستی (پست پیشتاز / تیپاکس):
                    </span>
                    <span className="text-[11px] text-slate-500">
                      مأمور پست پیش از تحویل بسته با شماره {matchedOrder.customerPhone} تماس خواهد گرفت.
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {postalBarcode ? (
                    <>
                      <span className="rounded-xl bg-white border border-slate-200 px-3 py-1.5 text-xs font-mono-num font-bold text-[#141229] tracking-wider">
                        {postalBarcode}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyBarcode}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3 py-1.5 text-xs font-bold transition-colors"
                      >
                        {copiedBarcode ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>کپی شد</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>کپی بارکد</span>
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-800">
                      در انتظار تحویل به پست و ثبت کد رهگیری توسط انبار
                    </span>
                  )}
                </div>
              </div>

              {/* Items & Recipient Address Columns (With Unclipped Compact Thumbnails!) */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-1">
                {/* Ordered Items List (Col-Span-7) */}
                <div className="md:col-span-7 rounded-3xl border border-[#E8E6F2] bg-[#FAF9F6] p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-center justify-between border-b border-slate-200/80 pb-3">
                    <h2 className="text-sm font-black text-[#141229] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#6D28D9]" />
                      <span>اقلام موجود در این سفارش ({toPersianDigits(matchedOrder.items.length)} کالا)</span>
                    </h2>
                    <span className="text-[11px] text-emerald-700 font-bold">
                      ✓ همراه با ضمانت سلامت فیزیکی
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/70">
                    {matchedOrder.items.map((item, index) => (
                      <div
                        key={`${item.productId}-${index}`}
                        className="flex items-center gap-3.5 py-3 first:pt-1 last:pb-1"
                      >
                        <div className="h-14 w-14 rounded-2xl bg-white border border-slate-200/80 overflow-hidden shrink-0 flex items-center justify-center p-0.5">
                          <SafeImage
                            src={item.image}
                            alt={item.title}
                            compact
                            className="h-full w-full rounded-xl object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold text-[#141229] truncate">
                            {item.title}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                            مدل: {item.variantName} · تعداد: {toPersianDigits(item.quantity)} عدد
                          </p>
                        </div>
                        <div className="text-left shrink-0">
                          <span className="block text-xs sm:text-sm font-black text-[#141229] tabular-nums">
                            {formatToman(item.unitPrice * item.quantity)}
                          </span>
                          <span className="text-[10px] text-slate-500">تومان</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Delivery & Settlement Details (Col-Span-5) */}
                <div className="md:col-span-5 rounded-3xl border border-[#E8E6F2] bg-[#FAF9F6] p-4 sm:p-5 flex flex-col justify-between space-y-4 text-xs">
                  <div className="space-y-3">
                    <h2 className="text-sm font-black text-[#141229] border-b border-slate-200/80 pb-3 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-[#E11D48]" />
                      <span>مشخصات تحویل و تسویه حساب</span>
                    </h2>

                    <div className="flex items-center justify-between text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-slate-400" />
                        <span>نام گیرنده:</span>
                      </span>
                      <span className="font-extrabold text-[#141229]">
                        {matchedOrder.customerName}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <PhoneCall className="w-3.5 h-3.5 text-slate-400" />
                        <span>شماره تماس:</span>
                      </span>
                      <span className="font-mono-num font-bold text-[#141229]">
                        {matchedOrder.customerPhone}
                      </span>
                    </div>

                    <div className="flex items-start justify-between text-slate-600 gap-4">
                      <span className="shrink-0">نشانی تحویل:</span>
                      <span className="text-[#141229] font-medium text-left leading-relaxed">
                        {matchedOrder.city}، {matchedOrder.address}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between text-sm font-black text-[#141229]">
                      <span>مبلغ کل فاکتور:</span>
                      <span className="text-base text-[#6D28D9] tabular-nums">
                        {formatToman(matchedOrder.total)} تومان
                      </span>
                    </div>

                    <div className="rounded-xl bg-white border border-slate-200/80 p-2.5 flex items-center justify-between text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-bold">
                        <Headphones className="w-3.5 h-3.5 text-[#0D9488]" />
                        <span>سوالی درباره این سفارش دارید؟</span>
                      </span>
                      <a
                        href="tel:09206005373"
                        className="font-mono-num font-extrabold text-[#6D28D9] hover:underline"
                      >
                        ۰۹۲۰-۶۰۰-۵۳۷۳
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <div className="mt-7 rounded-3xl border border-rose-200/80 bg-rose-50/40 p-7 text-center space-y-3">
              <p className="text-sm sm:text-base font-black text-[#141229]">
                سفارشی با مشخصات «{searchedQuery}» یافت نشد!
              </p>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                لطفاً کد رهگیری پیامک‌شده (مانند <strong className="font-mono-num">VRV-10482</strong>) یا شماره موبایل خود را با دقت بررسی کنید، یا یکی از سفارش‌های نمونه بالا را انتخاب نمایید.
              </p>
              <div className="pt-1 flex justify-center gap-2">
                {orders[0] && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(orders[0].trackingCode);
                      setSearchedQuery(orders[0].trackingCode);
                    }}
                    className="rounded-xl bg-[#6D28D9] text-white px-4 py-2 text-xs font-extrabold"
                  >
                    مشاهده سفارش نمونه ({orders[0].trackingCode})
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Bottom Guarantee Banner */}
        <div className="rounded-3xl bg-white border border-[#E8E6F2] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#0D9488] shrink-0" />
            <span>
              تمامی سفارش‌های فروشگاه اینترنتی <strong>وروسایل</strong> دارای بیمه حمل‌ونقل پستی و ۷ روز ضمانت بازگشت کالا هستند.
            </span>
          </div>
          <a
            href="tel:09206005373"
            className="inline-flex items-center gap-1.5 font-extrabold text-[#6D28D9] hover:underline"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>تماس مستقیم با واحد پیگیری مرسولات: ۰۹۲۰-۶۰۰-۵۳۷۳</span>
          </a>
        </div>
      </div>
    </div>
  );
}
