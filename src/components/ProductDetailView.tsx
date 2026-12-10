import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clock,
  Copy,
  CreditCard,
  Eye,
  GitCompare,
  Headphones,
  Heart,
  HelpCircle,
  Layers,
  MessageSquare,
  Minus,
  PackageCheck,
  PhoneCall,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Truck,
  X,
  XCircle,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { useEffect, useState } from 'react';
import { CATEGORIES_META, getCategoryLabel } from '../data/initialStoreData';
import {
  CategoryId,
  CategoryMeta,
  Product,
  ProductQuestion,
  ProductReview,
  StaticPageId,
  ThemeConfig,
} from '../types';
import {
  calculateDiscountPercent,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import {
  buildProductSeoAlt,
  getProductRatingMeta,
  getSeededProductQuestions,
  getSeededProductReviews,
  sanitizeUserText,
} from '../utils/productSocialProof';
import { SafeImage } from './SafeImage';

interface ProductDetailViewProps {
  product: Product;
  allProducts: Product[];
  categories?: CategoryMeta[];
  config: ThemeConfig;
  isWishlisted: boolean;
  isCompared: boolean;
  moderationReviews?: ProductReview[];
  moderationQuestions?: ProductQuestion[];
  onSubmitReview?: (review: ProductReview) => void;
  onSubmitQuestion?: (question: ProductQuestion) => void;
  onOpenAdminReviews?: () => void;
  onToggleWishlist: (productId: string) => void;
  onToggleCompare: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onBrowseCategory: (category: CategoryId, subcategory?: string) => void;
  onOpenPage: (page: StaticPageId) => void;
  onBackToStore: () => void;
  onAddToCart: (product: Product, variantId: string, quantity: number) => void;
}

export function ProductDetailView({
  product,
  allProducts,
  categories = CATEGORIES_META,
  config,
  isWishlisted,
  isCompared,
  moderationReviews = [],
  moderationQuestions = [],
  onSubmitReview,
  onSubmitQuestion,
  onOpenAdminReviews,
  onToggleWishlist,
  onToggleCompare,
  onSelectProduct,
  onBrowseCategory,
  onOpenPage,
  onBackToStore,
  onAddToCart,
}: ProductDetailViewProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product.variants[0]?.id ?? 'default'
  );
  const [quantity, setQuantity] = useState<number>(1);
  const [activeGalleryTab, setActiveGalleryTab] = useState<number>(0);
  const [activeSectionTab, setActiveSectionTab] = useState<
    'intro' | 'specs' | 'reviews' | 'qa'
  >('intro');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [justAdded, setJustAdded] = useState<boolean>(false);

  // Interactive Image Zoom & Lightbox State
  const [zoomModalOpen, setZoomModalOpen] = useState<boolean>(false);
  const [zoomScale, setZoomScale] = useState<number>(1.75);
  const [hoverZoomEnabled, setHoverZoomEnabled] = useState<boolean>(false);
  const [isHoveringImage, setIsHoveringImage] = useState<boolean>(false);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number }>({ x: 50, y: 50 });

  // Review Form State
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewHoverRating, setReviewHoverRating] = useState<number>(0);
  const [reviewName, setReviewName] = useState<string>('');
  const [reviewCity, setReviewCity] = useState<string>('');
  const [reviewEmail, setReviewEmail] = useState<string>('');
  const [reviewText, setReviewText] = useState<string>('');
  const [reviewErrors, setReviewErrors] = useState<{ name?: string; text?: string; email?: string }>({});
  const [reviewSubmittedMsg, setReviewSubmittedMsg] = useState<boolean>(false);
  const [localFallbackReviews, setLocalFallbackReviews] = useState<ProductReview[]>([]);

  // Q&A Form State
  const [qaFormOpen, setQaFormOpen] = useState<boolean>(false);
  const [qaName, setQaName] = useState<string>('');
  const [qaCity, setQaCity] = useState<string>('');
  const [qaQuestion, setQaQuestion] = useState<string>('');
  const [qaErrors, setQaErrors] = useState<{ name?: string; question?: string }>({});
  const [qaSubmittedMsg, setQaSubmittedMsg] = useState<boolean>(false);
  const [localFallbackQuestions, setLocalFallbackQuestions] = useState<ProductQuestion[]>([]);

  // Reset local state when product changes
  useEffect(() => {
    setSelectedVariantId(product.variants[0]?.id ?? 'default');
    setQuantity(1);
    setActiveGalleryTab(0);
    setZoomModalOpen(false);
    setHoverZoomEnabled(false);
    setReviewErrors({});
    setQaErrors({});
    setReviewSubmittedMsg(false);
    setQaSubmittedMsg(false);
  }, [product.id, product.variants]);

  const handleImageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const selectedVariant =
    product.variants.find((v) => v.id === selectedVariantId) ?? product.variants[0];

  const discountPct = calculateDiscountPercent(
    product.price,
    product.compareAtPrice
  );
  const outOfStock = product.stock <= 0;

  const relatedProducts = allProducts
    .filter((p) => p.id !== product.id)
    .sort(
      (a, b) =>
        Number(b.category === product.category) -
        Number(a.category === product.category)
    )
    .slice(0, 4);

  const ratingMeta = getProductRatingMeta(product);
  const seededReviews = getSeededProductReviews(product);
  const seededQuestions = getSeededProductQuestions(product, config.storeName);

  const allModerationReviewsForProduct = [
    ...moderationReviews.filter((r) => r.productId === product.id),
    ...localFallbackReviews.filter((r) => r.productId === product.id),
  ];

  // Only approved reviews are publicly displayed in the main list
  const approvedCustomReviews = allModerationReviewsForProduct.filter(
    (r) => r.status === 'approved'
  );
  // Pending reviews submitted by the user on this product (shown with a clear "در انتظار تایید مدیر" badge)
  const pendingUserReviews = allModerationReviewsForProduct.filter(
    (r) => r.status === 'pending'
  );

  const productReviews: ProductReview[] = [...approvedCustomReviews, ...seededReviews];

  const allModerationQuestionsForProduct = [
    ...moderationQuestions.filter((q) => q.productId === product.id),
    ...localFallbackQuestions.filter((q) => q.productId === product.id),
  ];
  const approvedCustomQuestions = allModerationQuestionsForProduct.filter(
    (q) => q.status === 'approved'
  );
  const pendingUserQuestions = allModerationQuestionsForProduct.filter(
    (q) => q.status === 'pending'
  );

  const productQuestions: ProductQuestion[] = [
    ...approvedCustomQuestions,
    ...seededQuestions,
  ];

  const rawGalleryImages =
    product.images && product.images.length > 0 ? product.images : [product.image];
  const slideMeta = [
    {
      title: 'نمای اصلی محصول',
      badge: 'تصویر ۱',
      caption: `${product.title} — طراحی ارگونومیک و کیفیت ساخت ممتاز`,
    },
    {
      title: 'نمای جزئیات و ساختار',
      badge: 'تصویر ۲',
      caption: product.specs.map((s) => `${s.label}: ${s.value}`).join(' | '),
    },
    {
      title: 'نمای کاربرد و ابعاد',
      badge: 'تصویر ۳',
      caption: product.shortDescription,
    },
    {
      title: 'نمای بسته‌بندی و اقلام',
      badge: 'تصویر ۴',
      caption: `${product.warranty} + ارسال در بسته‌بندی ایمن ضدضربه`,
    },
  ];

  const gallerySlides = rawGalleryImages.slice(0, 8).map((imgUrl, idx) => ({
    id: `slide-${idx}`,
    src: imgUrl,
    title: slideMeta[idx]?.title ?? `تصویر گالری ${toPersianDigits(idx + 1)}`,
    badge: slideMeta[idx]?.badge ?? `تصویر ${toPersianDigits(idx + 1)}`,
    caption:
      slideMeta[idx]?.caption ??
      `${product.title} — نمای زاویه ${toPersianDigits(idx + 1)} محصول`,
  }));
  const activeGallerySrc = gallerySlides[activeGalleryTab]?.src || product.image;

  const keyBulletFeatures = [
    product.shortDescription,
    ...product.specs.map((s) => `${s.label}: ${s.value}`),
    `گارانتی و خدمات پس از فروش: ${product.warranty}`,
    'پرداخت امن اینترنتی از طریق شبکه رسمی شاپرک و کلیه کارت‌های عضو شتاب',
  ];

  const handleConfirmAdd = () => {
    if (outOfStock) return;
    onAddToCart(product, selectedVariantId, quantity);
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1400);
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleScrollToSection = (
    tab: 'intro' | 'specs' | 'reviews' | 'qa',
    elementId: string
  ) => {
    setActiveSectionTab(tab);
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeUserText(reviewName, 80);
    const cleanCity = sanitizeUserText(reviewCity, 50) || 'ایران';
    const cleanEmail = sanitizeUserText(reviewEmail, 120);
    const cleanText = sanitizeUserText(reviewText, 1000);

    const nextErrors: { name?: string; text?: string; email?: string } = {};
    if (!cleanText || cleanText.length < 5) {
      nextErrors.text = 'لطفاً متن دیدگاه و تجربه خود را درباره این محصول بنویسید (حداقل ۵ کاراکتر).';
    }
    if (!cleanName || cleanName.length < 2) {
      nextErrors.name = 'لطفاً نام و نام خانوادگی خود را وارد نمایید.';
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextErrors.email = 'فرمت ایمیل واردشده معتبر نیست (یا این فیلد را خالی بگذارید).';
    }

    if (Object.keys(nextErrors).length > 0) {
      setReviewErrors(nextErrors);
      return;
    }

    setReviewErrors({});
    const newRev: ProductReview = {
      id: `rev-${Date.now()}`,
      productId: product.id,
      productTitle: product.title,
      productImage: product.image,
      author: cleanName,
      email: cleanEmail || undefined,
      city: cleanCity,
      date: 'ثبت‌شده در لحظه (در انتظار تایید)',
      rating: reviewRating,
      verified: true,
      variantName: selectedVariant?.name ?? 'نسخه اصلی اورجینال',
      comment: cleanText,
      pros: reviewRating >= 4 ? ['کیفیت مناسب', 'ارزش خرید بالا'] : undefined,
      status: 'pending',
      isUserSubmitted: true,
    };

    if (onSubmitReview) {
      onSubmitReview(newRev);
    } else {
      setLocalFallbackReviews((prev) => [newRev, ...prev]);
    }

    setReviewName('');
    setReviewCity('');
    setReviewEmail('');
    setReviewText('');
    setReviewSubmittedMsg(true);
  };

  const handleQuestionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeUserText(qaName, 80);
    const cleanCity = sanitizeUserText(qaCity, 50) || 'تهران';
    const cleanQ = sanitizeUserText(qaQuestion, 600);

    const nextErrors: { name?: string; question?: string } = {};
    if (!cleanName || cleanName.length < 2) {
      nextErrors.name = 'لطفاً نام خود را وارد نمایید.';
    }
    if (!cleanQ || cleanQ.length < 5) {
      nextErrors.question = 'لطفاً متن پرسش خود را درباره این محصول بنویسید.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setQaErrors(nextErrors);
      return;
    }

    setQaErrors({});
    const newQ: ProductQuestion = {
      id: `qa-${Date.now()}`,
      productId: product.id,
      productTitle: product.title,
      asker: cleanName,
      city: cleanCity,
      date: 'ثبت‌شده در لحظه (در انتظار تایید)',
      question: cleanQ,
      answer: '',
      status: 'pending',
      isUserSubmitted: true,
    };

    if (onSubmitQuestion) {
      onSubmitQuestion(newQ);
    } else {
      setLocalFallbackQuestions((prev) => [newQ, ...prev]);
    }

    setQaName('');
    setQaCity('');
    setQaQuestion('');
    setQaFormOpen(false);
    setQaSubmittedMsg(true);
  };

  return (
    <div className="bg-[#FAF9F6] min-h-screen pb-28 overflow-x-hidden">
      {/* =====================================================================
          TOP BREADCRUMB & QUICK NAVIGATION BAR
         ===================================================================== */}
      <div className="bg-white border-b border-[#E8E6F2]">
        <div className="mx-auto max-w-6xl px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <nav
            aria-label="مسیر صفحه محصول"
            className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500"
          >
            <button
              type="button"
              onClick={onBackToStore}
              className="hover:text-[#6D28D9] font-medium transition-colors"
            >
              خانه
            </button>
            <span className="text-slate-300">/</span>
            <button
              type="button"
              onClick={() => onBrowseCategory(product.category)}
              className="hover:text-[#6D28D9] font-medium transition-colors"
            >
              {getCategoryLabel(product.category, categories)}
            </button>
            <span className="text-slate-300">/</span>
            <button
              type="button"
              onClick={() => onBrowseCategory(product.category, product.subcategory)}
              className="hover:text-[#6D28D9] font-medium transition-colors"
            >
              {product.subcategory}
            </button>
            <span className="text-slate-300 hidden sm:inline">/</span>
            <span className="hidden sm:inline text-[#141229] font-bold truncate max-w-[260px] md:max-w-[380px]">
              {product.title}
            </span>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <span className="rounded-lg bg-[#FAF9F6] border border-[#E8E6F2] px-2.5 py-1 text-[11px] font-mono-num text-slate-500">
              کد کالا: {product.sku}
            </span>
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F3FF] hover:bg-[#EDE9FE] text-[#5B21B6] px-3.5 py-1.5 text-xs font-extrabold transition-colors"
            >
              <ArrowRight className="w-3.5 h-3.5" />
              <span>بازگشت</span>
            </button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 space-y-8">
        {/* =====================================================================
            1. MASTER 3-COLUMN ABOVE-THE-FOLD PRODUCT SHOWCASE CARD
               (Right: Gallery | Center: Specs & Features | Left: Sticky Buy Box)
           ===================================================================== */}
        <section className="rounded-[32px] bg-white border border-[#E8E6F2] p-4 sm:p-7 lg:p-8 shadow-[0_18px_48px_-18px_rgba(20,18,41,0.07)]">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
            {/* -----------------------------------------------------------------
                COLUMN 1 (Right in RTL — Col-Span-4): Interactive Gallery + Thumbnails
               ----------------------------------------------------------------- */}
            <div className="lg:col-span-4 space-y-3.5">
              <div
                onMouseEnter={() => setIsHoveringImage(true)}
                onMouseLeave={() => setIsHoveringImage(false)}
                onMouseMove={handleImageMouseMove}
                className="relative rounded-[26px] bg-gradient-to-br from-[#F8FAFC] via-[#F5F3FF]/60 to-[#F0FDFA]/50 border border-[#E8E6F2] aspect-square overflow-hidden group"
              >
                {/* Clickable Image Area for Fullscreen Zoom Lightbox or Hover Magnifier */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setZoomScale(1.75);
                    setZoomModalOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      setZoomScale(1.75);
                      setZoomModalOpen(true);
                    }
                  }}
                  title="کلیک برای بزرگنمایی و بررسی جزئیات تصویر محصول"
                  className="w-full h-full cursor-zoom-in overflow-hidden"
                >
                  <div
                    className="w-full h-full transition-transform duration-200 ease-out"
                    style={{
                      transform:
                        hoverZoomEnabled && isHoveringImage ? 'scale(1.85)' : 'scale(1)',
                      transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                    }}
                  >
                    <SafeImage
                      src={activeGallerySrc}
                      alt={buildProductSeoAlt(product, gallerySlides[activeGalleryTab]?.title)}
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                {/* Top-Right Discount Badge (only when a real discount exists) */}
                {discountPct !== null && discountPct > 0 && (
                  <div className="absolute top-3.5 right-3.5 flex flex-col items-end gap-2 pointer-events-none">
                    <span className="rounded-xl bg-gradient-to-r from-[#E11D48] to-[#F43F5E] text-white px-3 py-1 text-xs font-black tabular-nums shadow-md">
                      {toPersianDigits(discountPct)}٪
                    </span>
                  </div>
                )}

                {/* Top-Left Vertical Action Stack (Wishlist, Share, Compare, Zoom Magnifier) */}
                <div className="absolute top-3.5 left-3.5 flex flex-col gap-2 z-10">
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label="افزودن به علاقه‌مندی"
                    className={`w-9 h-9 rounded-full border flex items-center justify-center shadow-xs backdrop-blur-md transition-all ${
                      isWishlisted
                        ? 'bg-rose-500 border-rose-500 text-white'
                        : 'bg-white/90 border-slate-200 text-slate-600 hover:text-rose-600 hover:bg-white'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-white' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    aria-label="اشتراک‌گذاری محصول"
                    className="w-9 h-9 rounded-full border border-slate-200 bg-white/90 hover:bg-white text-slate-600 hover:text-[#6D28D9] flex items-center justify-center shadow-xs backdrop-blur-md transition-all"
                  >
                    {copiedLink ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleCompare(product.id)}
                    aria-label="افزودن به مقایسه"
                    title={
                      isCompared
                        ? 'حذف از جدول مقایسه فنی محصولات'
                        : 'افزودن به جدول مقایسه فنی محصولات'
                    }
                    className={`w-9 h-9 rounded-full border flex items-center justify-center shadow-xs backdrop-blur-md transition-all ${
                      isCompared
                        ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                        : 'bg-white/90 border-slate-200 text-slate-600 hover:text-[#6D28D9] hover:bg-white'
                    }`}
                  >
                    <GitCompare className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setHoverZoomEnabled((prev) => !prev)}
                    aria-label="ذره‌بین روی تصویر"
                    title="فعال/غیرفعال کردن ذره‌بین با حرکت موس"
                    className={`w-9 h-9 rounded-full border flex items-center justify-center shadow-xs backdrop-blur-md transition-all ${
                      hoverZoomEnabled
                        ? 'bg-[#0D9488] border-[#0D9488] text-white'
                        : 'bg-white/90 border-slate-200 text-slate-600 hover:text-[#0D9488] hover:bg-white'
                    }`}
                  >
                    <ZoomIn className="w-4 h-4" />
                  </button>
                </div>

                {/* Click-to-Zoom Action Badge + Gallery Caption */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={gallerySlides[activeGalleryTab]?.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.18 }}
                    className="absolute bottom-3 inset-x-3 rounded-2xl bg-[#141229]/88 backdrop-blur-md text-white p-2.5 sm:p-3 border border-white/15"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[10.5px] font-extrabold text-[#A7F3D0]">
                        {gallerySlides[activeGalleryTab]?.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setZoomScale(1.75);
                          setZoomModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-white/20 hover:bg-[#6D28D9] px-2.5 py-0.5 text-[10px] font-bold text-white transition-colors"
                      >
                        <ZoomIn className="w-3 h-3" />
                        <span>بزرگنمایی و زوم تصویر</span>
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-100 leading-relaxed line-clamp-1">
                      {gallerySlides[activeGalleryTab]?.caption}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Interactive Multi-Photo Gallery Thumbnails Grid */}
              <div className="grid grid-cols-4 gap-2.5">
                {gallerySlides.map((slide, idx) => {
                  const active = activeGalleryTab === idx;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveGalleryTab(idx)}
                      className={`group relative rounded-2xl overflow-hidden aspect-square border-2 p-1 transition-all ${
                        active
                          ? 'border-[#6D28D9] bg-[#F5F3FF] shadow-xs'
                          : 'border-slate-200/80 bg-slate-50 hover:border-slate-300 opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="w-full h-full rounded-xl overflow-hidden">
                        <SafeImage
                          src={slide.src}
                          alt={buildProductSeoAlt(product, slide.title)}
                          compact
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="sr-only">{slide.title}</span>
                    </button>
                  );
                })}
              </div>

              {/* Verified Manufacturer Note (Exact Match to Screenshot) */}
              <div className="flex items-center gap-2 rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] px-3.5 py-2.5 text-[11px] text-slate-600">
                <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                <span>
                  این محصول به‌وسیله تولیدکننده اصلی (برند{' '}
                  <strong className="text-[#141229]">{product.brand}</strong>) تولید شده است.
                </span>
              </div>
            </div>

            {/* -----------------------------------------------------------------
                COLUMN 2 (Center — Col-Span-4): Title, Variants, Key Bullet Highlights & Details
               ----------------------------------------------------------------- */}
            <div className="lg:col-span-4 space-y-5">
              {/* Rating & Category Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200/80 px-2.5 py-0.5 text-xs font-extrabold text-amber-800 tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                    <span>{ratingMeta.scorePersian}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleScrollToSection('reviews', 'pdp-reviews')}
                    className="text-xs font-medium text-slate-500 hover:text-[#6D28D9] transition-colors"
                  >
                    ({toPersianDigits(productReviews.length)} دیدگاه و بررسی خریداران)
                  </button>
                </div>

                <span className="text-xs text-slate-400 font-latin">{product.englishSubtitle}</span>
              </div>

              {/* Product H1 Title */}
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-[#141229] leading-snug">
                  {product.title}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span>دسته‌بندی:</span>
                  <button
                    type="button"
                    onClick={() => onBrowseCategory(product.category)}
                    className="font-bold text-[#6D28D9] hover:underline"
                  >
                    {getCategoryLabel(product.category, categories)}
                  </button>
                  <span>،</span>
                  <button
                    type="button"
                    onClick={() => onBrowseCategory(product.category, product.subcategory)}
                    className="font-bold text-slate-700 hover:text-[#6D28D9]"
                  >
                    {product.subcategory}
                  </button>
                </div>
              </div>

              {/* Variant Selector Swatches */}
              {product.variants.length > 0 && (
                <div className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">انتخاب رنگ / مدل:</span>
                    <span className="font-extrabold text-[#6D28D9]">
                      {selectedVariant?.name}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((variant) => {
                      const active = variant.id === selectedVariantId;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setSelectedVariantId(variant.id)}
                          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all ${
                            active
                              ? 'border-[#6D28D9] bg-[#F5F3FF] text-[#4C1D95] shadow-2xs'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-slate-300"
                            style={{ backgroundColor: variant.hex }}
                          />
                          <span>{variant.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Key Bullet Features (توضیحات کوتاه — Matching Screenshot) */}
              <div className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#E11D48]">
                  <Sparkles className="w-4 h-4" />
                  <span>توضیحات کوتاه و ویژگی‌های شاخص محصول:</span>
                </div>

                <ul className="space-y-2 pr-1 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                  {keyBulletFeatures.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#6D28D9] shrink-0" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Quality & Authenticity Assurance Card */}
              <div className="rounded-2xl border border-[#DDD6FE] bg-gradient-to-l from-[#F5F3FF] via-white to-[#ECFDF5] p-4 space-y-2.5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-black text-[#141229]">
                    <ShieldCheck className="w-4 h-4 text-[#0D9488] shrink-0" />
                    <span>تضمین اصالت، کنترل کیفیت فیزیکی و پرداخت امن شاپرک</span>
                  </div>
                  <span className="rounded-lg bg-white border border-emerald-200 px-2.5 py-0.5 text-[11px] font-black text-[#0D9488]">
                    ۷ روز ضمانت بازگشت
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  این کالا پیش از ارسال توسط واحد کنترل کیفیت وروسایل تست سلامت فیزیکی شده و در بسته‌بندی ایمن به همراه کد رهگیری پستی ارسال می‌گردد.
                </p>
              </div>
            </div>

            {/* -----------------------------------------------------------------
                COLUMN 3 (Left in RTL — Col-Span-4): Sticky Contiguous Purchase Box
               ----------------------------------------------------------------- */}
            <div className="lg:col-span-4 lg:sticky lg:top-24">
              <div className="rounded-[26px] border border-[#E2E8F0] bg-[#FAF9F6] p-4 sm:p-5 space-y-4 shadow-sm">
                {/* Stock Status Header */}
                <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-200/80">
                  {outOfStock ? (
                    <div className="flex items-center gap-1.5 text-xs font-black text-rose-600">
                      <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>ناموجود در انبار</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>محصول موجود است</span>
                    </div>
                  )}
                  {outOfStock ? (
                    <span className="rounded-md bg-rose-50 border border-rose-200/90 px-2 py-0.5 text-[11px] font-bold text-rose-600">
                      اتمام موجودی
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 tabular-nums font-medium">
                      موجودی: {toPersianDigits(product.stock)} عدد
                    </span>
                  )}
                </div>

                {/* Price Display */}
                <div className="space-y-1 text-left">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{outOfStock ? 'آخرین قیمت ثبت‌شده:' : 'قیمت مصرف‌کننده:'}</span>
                    {product.compareAtPrice && product.compareAtPrice > product.price && discountPct !== null && (
                      <div className="flex items-center gap-1.5">
                        <span className="line-through text-slate-400 tabular-nums">
                          {formatToman(product.compareAtPrice)} تومان
                        </span>
                        <span className="rounded-md bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10.5px] font-black tabular-nums">
                          {toPersianDigits(discountPct)}٪-
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-baseline justify-end gap-1.5 pt-1">
                    <span className={`text-2xl sm:text-[26px] font-black tabular-nums tracking-tight ${
                      outOfStock ? 'text-slate-400 line-through' : 'text-[#141229]'
                    }`}>
                      {formatToman(product.price)}
                    </span>
                    <span className="text-xs font-extrabold text-slate-600">تومان</span>
                  </div>
                </div>

                {/* Shaparak Secure Direct Payment Assurance Box — Only for in-stock products */}
                {!outOfStock ? (
                  <div className="rounded-2xl bg-gradient-to-br from-purple-50 via-[#FAF5FF] to-white border border-purple-200/90 p-3.5 space-y-1.5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#6D28D9] shrink-0" />
                        <span className="text-xs font-black text-[#5B21B6] truncate">
                          پرداخت آنلاین رسمی شاپرک
                        </span>
                      </div>
                      <span className="rounded-md bg-[#6D28D9] text-white px-2 py-0.5 text-[10px] font-black tracking-wide shrink-0">
                        تضمین اصالت کالا
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      تسویه امن با کلیه کارت‌های عضو شتاب و ارسال سریع با بسته‌بندی ضدضربه.
                    </p>
                  </div>
                ) : null}


                {/* Out-of-Stock Alert Callout or In-Stock Action Box */}
                {outOfStock ? (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-2xl bg-rose-50/80 border border-rose-200/90 p-3.5 space-y-1.5 text-right">
                      <div className="flex items-center gap-1.5 text-xs font-black text-rose-700">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>متاسفانه این کالا در حال حاضر موجود نیست</span>
                      </div>
                      <p className="text-[11px] text-rose-600/90 leading-relaxed">
                        این محصول به اتمام رسیده است. به محض شارژ مجدد در انبار، قیمت و امکان ثبت سفارش فعال خواهد شد.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled
                      className="w-full h-12 rounded-2xl px-4 text-sm font-extrabold text-slate-400 bg-slate-200/80 border border-slate-300/80 flex items-center justify-center gap-2 cursor-not-allowed shadow-none"
                    >
                      <XCircle className="w-4 h-4 shrink-0 text-slate-400" />
                      <span>این محصول ناموجود است</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-3.5 h-11">
                      <span className="text-xs font-bold text-slate-600">تعداد سفارش:</span>
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setQuantity((q) => Math.min(Math.max(1, product.stock), q + 1))
                          }
                          aria-label="افزایش تعداد"
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-[#EDE9FE] text-slate-700 hover:text-[#6D28D9] flex items-center justify-center transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <span className="text-sm font-black text-[#141229] tabular-nums min-w-[1.25rem] text-center">
                          {toPersianDigits(quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                          aria-label="کاهش تعداد"
                          className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-[#EDE9FE] text-slate-700 hover:text-[#6D28D9] flex items-center justify-center transition-colors"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      disabled={outOfStock}
                      onClick={handleConfirmAdd}
                      className={`w-full h-12 rounded-2xl px-4 text-sm font-extrabold text-white flex items-center justify-center gap-2 whitespace-nowrap shadow-md transition-all ${
                        justAdded
                          ? 'bg-emerald-600'
                          : 'bg-gradient-to-l from-[#6D28D9] via-[#5B21B6] to-[#E11D48] hover:opacity-95 shadow-[0_10px_24px_-6px_rgba(109,40,217,0.4)]'
                      }`}
                    >
                      {justAdded ? (
                        <>
                          <Check className="w-4 h-4 shrink-0" />
                          <span>به سبد خرید اضافه شد</span>
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="w-4 h-4 shrink-0" />
                          <span>افزودن به سبد خرید</span>
                        </>
                      )}
                    </motion.button>
                  </div>
                )}

                {/* Minimal Single-Elevation Purchase Assurance List (Zero Nested Box Clutter) */}
                <div className="divide-y divide-slate-200/75 border-t border-slate-200/80 pt-1">
                  {/* 1. Shaparak Secure Online Payment Row */}
                  <div className="py-3 flex items-start gap-2.5">
                    <CreditCard className="w-4 h-4 text-[#0D9488] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#141229]">
                          پرداخت آنلاین شاپرک
                        </span>
                        <span className="text-[11px] font-black text-[#0D9488] tabular-nums">
                          کلیه کارت‌های شتاب
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] font-medium text-slate-500 tabular-nums">
                        تسویه امن اینترنتی با صدور فاکتور رسمی خرید
                      </p>
                    </div>
                  </div>

                  {/* 2. Express Delivery Row */}
                  <div className="py-3 flex items-start gap-2.5">
                    <Truck className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-[#141229]">
                          ارسال فوری ۲۴ تا ۷۲ ساعته
                        </span>
                        <span className="text-[10.5px] font-bold text-emerald-700">
                          پست و تیپاکس
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                        رایگان برای سفارش بالای {formatToman(config.freeShippingThreshold)} تومان
                      </p>
                    </div>
                  </div>
                </div>

                {/* Dynamic Free-Shipping Reassurance Pill */}
                {!outOfStock && (
                  <div
                    className={`rounded-2xl border px-3.5 py-2.5 text-xs font-extrabold flex items-center gap-2 ${
                      config.freeShippingCampaignEnabled ||
                      product.price * quantity >= config.freeShippingThreshold
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-violet-50/70 border-violet-200 text-[#4C1D95]'
                    }`}
                  >
                    <Truck className="w-4 h-4 shrink-0" />
                    <span className="leading-relaxed tabular-nums">
                      {config.freeShippingCampaignEnabled
                        ? '🎉 این کالا در جشنواره ارسال رایگان بدون هزینه پست ارسال می‌شود!'
                        : product.price * quantity >= config.freeShippingThreshold
                        ? '✓ ارسال این سفارش به سراسر ایران کاملاً رایگان است!'
                        : `تنها ${formatToman(
                            Math.max(0, config.freeShippingThreshold - product.price * quantity)
                          )} تومان دیگر تا ارسال رایگان سبد خرید`}
                    </span>
                  </div>
                )}

                {/* High-Contrast Direct Phone Consultation & Ordering Button (Accessible for Ages 45+) */}
                <a
                  href={`tel:${config.supportPhone.replace(/[^0-9]/g, '')}`}
                  className="w-full rounded-2xl bg-[#FAF9F6] hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors"
                >
                  <span className="inline-flex items-center gap-2 font-extrabold text-slate-700">
                    <PhoneCall className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>مشاوره یا سفارش تلفنی:</span>
                  </span>
                  <span className="font-mono-num font-black text-[#141229]">
                    {toPersianDigits(config.supportPhone)}
                  </span>
                </a>
              </div>
            </div>
          </div>

          {/* -------------------------------------------------------------------
              4-PILLAR SERVICE TRUST STRIP INSIDE PRODUCT CARD
             ------------------------------------------------------------------- */}
          <div className="mt-8 pt-6 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#141229]">پشتیبانی ۲۴ ساعته</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  مشاوره رایگان تلفنی و آنلاین دریافت می‌کنید
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Headphones className="w-5 h-5" />
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#141229]">پرداخت امن شاپرک</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  درگاه رسمی بانکی با رمز دوم پویا
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#141229]">کیفیت بالای کالا</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  اجناس با کنترل کیفیت و ضمانت سلامت عرضه می‌شوند
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <Zap className="w-5 h-5" />
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-extrabold text-[#141229]">۷ روز ضمانت بازگشت وجه</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  امکان بازگشت کامل وجه در صورت عدم رضایت
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <RotateCcw className="w-5 h-5" />
              </div>
            </div>
          </div>
        </section>

        {/* =====================================================================
            2. STICKY SECTION TABS BAR (معرفی محصول | مشخصات فنی | دیدگاه | پرسش و پاسخ)
           ===================================================================== */}
        <div className="sticky top-[64px] z-30 rounded-2xl bg-white/95 backdrop-blur-md border border-[#E8E6F2] p-1.5 shadow-xs flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              ['intro', 'معرفی و بررسی تخصصی محصول', 'pdp-intro'],
              ['specs', 'جدول مشخصات فنی', 'pdp-specs'],
              ['reviews', `دیدگاه‌های خریداران (${toPersianDigits(productReviews.length)})`, 'pdp-reviews'],
              ['qa', `پرسش و پاسخ (${toPersianDigits(productQuestions.length)})`, 'pdp-qa'],
            ] as ['intro' | 'specs' | 'reviews' | 'qa', string, string][]
          ).map(([key, label, targetId]) => {
            const active = activeSectionTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleScrollToSection(key, targetId)}
                className={`px-4 py-2.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? 'bg-[#FFF1F2] text-[#E11D48] border border-rose-200/80 shadow-2xs'
                    : 'text-slate-600 hover:text-[#141229] hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* =====================================================================
            3. COMPREHENSIVE EDITORIAL PRODUCT INTRODUCTION & VISUAL INFOGRAPHIC
               (Inspired by Screenshot's Rich Visual Poster + Editorial Layout)
           ===================================================================== */}
        <section
          id="pdp-intro"
          className="scroll-mt-32 rounded-[32px] bg-white border border-[#E8E6F2] p-5 sm:p-8 lg:p-10 space-y-8 shadow-2xs"
        >
          <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-bold text-[#6D28D9]">معرفی تخصصی کالا</span>
              <h2 className="text-xl sm:text-2xl font-black text-[#141229] mt-0.5">
                توضیحات و بررسی کامل {product.title}
              </h2>
            </div>
            <span className="rounded-full bg-[#EDE9FE] text-[#5B21B6] px-3.5 py-1 text-xs font-extrabold">
              برند {product.brand}
            </span>
          </div>

          {/* Centered Highlight Callout Lines (Matching the Blue/Teal Centered Highlights in Screenshot) */}
          <div className="rounded-3xl bg-gradient-to-b from-[#FAF9FF] to-[#F0FDFA]/60 border border-[#E8E6F2] p-5 sm:p-7 text-center space-y-2.5">
            <p className="text-sm sm:text-base font-black text-[#4338CA]">
              {product.title}
            </p>
            {product.specs.slice(0, 3).map((sp, i) => (
              <p
                key={sp.label}
                className={`text-xs sm:text-sm font-extrabold ${
                  i % 2 === 0 ? 'text-[#0D9488]' : 'text-[#6D28D9]'
                }`}
              >
                ✦ {sp.label}: {sp.value}
              </p>
            ))}
          </div>

          {/* Visual Product Feature Poster Card (Inspired by the Teal Infographic Poster in Screenshot) */}
          <div className="rounded-[28px] overflow-hidden bg-gradient-to-br from-[#134E4A] via-[#0F766E] to-[#1E1B4B] text-white p-5 sm:p-8 shadow-lg">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
              <div className="lg:col-span-7 space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full bg-white/15 backdrop-blur-md px-3.5 py-1 text-xs font-extrabold text-[#A7F3D0]">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>اینفوگرافیک ویژگی‌های مهندسی محصول</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white leading-snug">
                  {product.title}
                </h3>
                <p className="text-xs font-latin tracking-wider text-teal-200 uppercase">
                  {product.englishSubtitle}
                </p>

                <ul className="space-y-2.5 pt-2">
                  {keyBulletFeatures.map((item, index) => (
                    <li
                      key={index}
                      className="flex items-start gap-2.5 text-xs sm:text-sm text-white/95 font-medium"
                    >
                      <span className="mt-0.5 w-5 h-5 rounded-full bg-[#34D399] text-[#064E3B] flex items-center justify-center text-xs font-black shrink-0">
                        ✓
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="lg:col-span-5">
                <div className="rounded-3xl bg-white/10 backdrop-blur-md border border-white/20 p-3 space-y-3">
                  <div className="aspect-square rounded-2xl overflow-hidden bg-white">
                    <SafeImage
                      src={product.image}
                      alt={product.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  {/* Numbered 01 / 02 / 03 Visual Sub-Cards (Matching Screenshot's 01/02/03 Overlay Boxes) */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-xl bg-white/15 p-2">
                      <span className="block font-latin text-[11px] font-black text-amber-300">
                        01
                      </span>
                      <span className="text-[10.5px] font-bold text-white">متریال درجه یک</span>
                    </div>
                    <div className="rounded-xl bg-white/15 p-2">
                      <span className="block font-latin text-[11px] font-black text-amber-300">
                        02
                      </span>
                      <span className="text-[10.5px] font-bold text-white">طراحی استاندارد</span>
                    </div>
                    <div className="rounded-xl bg-white/15 p-2">
                      <span className="block font-latin text-[11px] font-black text-amber-300">
                        03
                      </span>
                      <span className="text-[10.5px] font-bold text-white">طول عمر بالا</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Comprehensive Structured Editorial Paragraphs (SEO + Buyer Guide + FAQs) */}
          <div className="space-y-4 text-xs sm:text-sm leading-8 text-slate-700">
            {(product.description || '')
              .split(/\n{2,}/)
              .map((block) => block.trim())
              .filter(Boolean)
              .map((block, bIdx) => {
                const lines = block
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean);
                const firstLine = lines[0] || '';
                const hasHeading = firstLine.startsWith('## ');
                const headingText = hasHeading ? firstLine.replace(/^##\s+/, '') : '';
                const bodyLines = hasHeading ? lines.slice(1) : lines;
                const bulletLines = bodyLines.filter((l) => l.startsWith('• '));
                const plainLines = bodyLines.filter((l) => !l.startsWith('• '));

                return (
                  <div key={bIdx} className="space-y-2.5">
                    {hasHeading && (
                      <h3 className="text-sm sm:text-base font-black text-[#141229] flex items-center gap-2 pt-1">
                        <span className="w-1.5 h-5 rounded-full bg-gradient-to-b from-[#6D28D9] to-[#0D9488] shrink-0" />
                        <span>{headingText}</span>
                      </h3>
                    )}
                    {plainLines.map((pl, pIdx) => (
                      <p key={pIdx} className="leading-8 text-slate-700">
                        {pl}
                      </p>
                    ))}
                    {bulletLines.length > 0 && (
                      <ul className="space-y-2 rounded-2xl bg-[#FAF9F6] border border-slate-200/80 p-4">
                        {bulletLines.map((bl, lIdx) => (
                          <li
                            key={lIdx}
                            className="flex items-start gap-2 text-xs sm:text-[13.5px] leading-7 text-slate-700"
                          >
                            <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-[#6D28D9] shrink-0" />
                            <span>{bl.replace(/^•\s+/, '')}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            <p>
              واحد کنترل کیفیت فروشگاه اینترنتی{' '}
              <strong>{config.storeName}</strong> پیش از بسته‌بندی هر سفارش، سلامت فیزیکی بدنه، عملکرد صحیح قطعات و کامل بودن اقلام همراه{' '}
              <strong>{product.title}</strong> را به صورت دقیق بررسی می‌کند.
            </p>
          </div>

          {/* Second Visual Showcase Frame (Store Value Proposition) */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center rounded-3xl bg-[#FAF9F6] border border-[#E8E6F2] p-5 sm:p-7">
            <div className="md:col-span-5">
              <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-white shadow-sm border border-slate-200/70">
                <SafeImage
                  src={product.image}
                  alt={`نمای کاربردی ${product.title}`}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div className="md:col-span-7 space-y-3">
              <h3 className="text-base sm:text-lg font-black text-[#141229]">
                چرا خرید این محصول از {config.storeName} بهترین انتخاب است؟
              </h3>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-600">
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#0D9488] shrink-0" />
                  <span>تضمین ۱۰۰٪ تطابق محصول ارسالی با تصاویر و مشخصات درج‌شده در سایت</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#0D9488] shrink-0" />
                  <span>بسته‌بندی ایمن و ضدضربه به همراه کد رهگیری پیامکی پست و تیپاکس</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-4 h-4 text-[#0D9488] shrink-0" />
                  <span>
                    پرداخت امن اینترنتی از طریق درگاه بانکی شاپرک به همراه ۷ روز ضمانت بازگشت کالا
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* =====================================================================
            4. FULL TECHNICAL SPECIFICATIONS TABLE (جدول مشخصات فنی)
           ===================================================================== */}
        <section
          id="pdp-specs"
          className="scroll-mt-32 rounded-[32px] bg-white border border-[#E8E6F2] p-5 sm:p-8 space-y-5 shadow-2xs"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div>
              <span className="text-xs font-bold text-[#0D9488]">جزئیات مهندسی و ساخت</span>
              <h2 className="text-lg sm:text-xl font-black text-[#141229] mt-0.5">
                جدول مشخصات فنی {product.title}
              </h2>
            </div>
            <Layers className="w-5 h-5 text-[#6D28D9]" />
          </div>

          <div className="divide-y divide-slate-100 rounded-2xl border border-[#E8E6F2] overflow-hidden">
            {[
              { label: 'نام و مدل کالا', value: product.title },
              { label: 'شناسه بین‌المللی', value: product.englishSubtitle },
              { label: 'کد اختصاصی کالا (SKU)', value: product.sku },
              { label: 'برند / تولیدکننده', value: product.brand },
              {
                label: 'دسته‌بندی تخصصی',
                value: `${getCategoryLabel(product.category, categories)} > ${product.subcategory}`,
              },
              ...product.specs,
              { label: 'مدل‌ها و رنگ‌های موجود', value: product.variants.map((v) => v.name).join(' ، ') },
              { label: 'گارانتی و ضمانت', value: product.warranty },
            ].map((row, idx) => (
              <div
                key={row.label}
                className={`grid grid-cols-1 sm:grid-cols-12 px-4 py-3.5 text-xs sm:text-sm ${
                  idx % 2 === 0 ? 'bg-[#FAF9F6]' : 'bg-white'
                }`}
              >
                <div className="sm:col-span-4 font-extrabold text-slate-600">
                  {row.label}
                </div>
                <div className="sm:col-span-8 font-bold text-[#141229] mt-1 sm:mt-0">
                  {row.value}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* =====================================================================
            5. CUSTOMER REVIEWS & INTERACTIVE STAR RATING FORM (دیدگاه خریداران)
               (Unique per product + Custom Persian Validation + Admin Moderation)
           ===================================================================== */}
        <section
          id="pdp-reviews"
          className="scroll-mt-32 rounded-[32px] bg-white border border-[#E8E6F2] p-5 sm:p-8 space-y-7 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#E11D48]" />
              <h2 className="text-lg sm:text-xl font-black text-[#141229]">
                دیدگاه‌های خریداران ({toPersianDigits(productReviews.length)} دیدگاه تاییدشده)
              </h2>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-700 bg-amber-50 px-3 py-1 rounded-full">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
              <span>میانگین امتیاز: {ratingMeta.scorePersian} از ۵</span>
            </div>
          </div>

          {/* Pending User Reviews Notice (Awaiting Admin Approval) */}
          {pendingUserReviews.length > 0 && (
            <div className="space-y-3">
              {pendingUserReviews.map((pRev) => (
                <div
                  key={pRev.id}
                  className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/55 p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-8 h-8 rounded-full bg-amber-200 text-amber-900 flex items-center justify-center text-xs font-black">
                        {pRev.author.charAt(0)}
                      </span>
                      <div>
                        <span className="text-xs font-extrabold text-[#141229] block">
                          {pRev.author} ({pRev.city})
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10.5px] text-amber-800 font-extrabold">
                          <Clock className="w-3 h-3" />
                          <span>در انتظار بررسی و تایید مدیر سایت جهت انتشار عمومی</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {onOpenAdminReviews && (
                        <button
                          type="button"
                          onClick={onOpenAdminReviews}
                          className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3 py-1.5 text-[10.5px] font-extrabold transition-colors shadow-2xs"
                        >
                          تایید فوری در پنل مدیریت ←
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{pRev.comment}</p>
                </div>
              ))}
            </div>
          )}

          {/* Approved Verified Buyer Reviews (Unique per Product!) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {productReviews.map((rev) => (
              <div
                key={rev.id}
                className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-4 sm:p-5 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#EDE9FE] to-[#DDD6FE] text-[#5B21B6] flex items-center justify-center text-xs font-black shrink-0">
                        {rev.author.charAt(0)}
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-extrabold text-[#141229]">
                            {rev.author}
                          </span>
                          <span className="rounded-md bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                            {rev.city}
                          </span>
                        </div>
                        <span className="text-[10.5px] text-emerald-700 font-semibold block mt-0.5">
                          ✓ خریدار تاییدشده ({rev.variantName})
                        </span>
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="flex items-center justify-end gap-0.5 text-amber-400">
                        {Array.from({ length: 5 }).map((_, idx) => (
                          <Star
                            key={idx}
                            className={`w-3.5 h-3.5 ${
                              idx < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-0.5">{rev.date}</span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-7">{rev.comment}</p>
                </div>

                {rev.pros && rev.pros.length > 0 && (
                  <div className="pt-2 border-t border-slate-200/60 flex flex-wrap items-center gap-1.5">
                    {rev.pros.map((pro) => (
                      <span
                        key={pro}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 text-[10px] font-bold text-emerald-800"
                      >
                        <span>+</span>
                        <span>{pro}</span>
                      </span>
                    ))}
                  </div>
                )}

                {rev.adminReply && (
                  <div className="rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] p-2.5 text-[11px] text-[#4C1D95]">
                    <strong className="font-black ml-1">پاسخ مدیریت {config.storeName}:</strong>
                    <span>{rev.adminReply}</span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Review Submission Form (No English Browser Tooltips + Admin Approval Workflow) */}
          <form
            noValidate
            onSubmit={handleReviewSubmit}
            className="rounded-3xl border border-[#E8E6F2] bg-[#FAF9F6] p-5 sm:p-7 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm sm:text-base font-black text-[#141229]">
                  دیدگاه خود را درباره «{product.title}» بنویسید
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  نشانی ایمیل شما منتشر نخواهد شد. دیدگاه‌ها پس از تایید مدیر سایت در این صفحه منتشر می‌شوند *
                </p>
              </div>
              <span className="rounded-full bg-[#EDE9FE] text-[#5B21B6] px-3 py-1 text-[11px] font-extrabold">
                انتشار پس از تایید مدیریت
              </span>
            </div>

            {reviewSubmittedMsg && (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-300 p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-900">
                  <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
                  <span>
                    دیدگاه شما با موفقیت ثبت شد و جهت بررسی و تایید برای مدیر سایت ارسال گردید!
                  </span>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  پس از تایید توسط مدیریت در پنل ادمین، نظر شما در فهرست دیدگاه‌های عمومی این محصول نمایش داده خواهد شد.
                </p>
                {onOpenAdminReviews && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={onOpenAdminReviews}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-[11px] font-extrabold transition-colors"
                    >
                      <span>مشاهده و تایید دیدگاه در پنل مدیریت</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Interactive Star Rating Selector */}
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs font-bold text-slate-700">امتیاز شما *</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((starVal) => {
                  const active = (reviewHoverRating || reviewRating) >= starVal;
                  return (
                    <button
                      key={starVal}
                      type="button"
                      onMouseEnter={() => setReviewHoverRating(starVal)}
                      onMouseLeave={() => setReviewHoverRating(0)}
                      onClick={() => setReviewRating(starVal)}
                      className="p-0.5 transition-transform hover:scale-110"
                      aria-label={`امتیاز ${starVal} از ۵`}
                    >
                      <Star
                        className={`w-5 h-5 transition-colors ${
                          active ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] font-extrabold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                {
                  {
                    5: 'عالی و کاملاً راضی (۵ از ۵)',
                    4: 'خوب و باکیفیت (۴ از ۵)',
                    3: 'متوسط (۳ از ۵)',
                    2: 'ضعیف (۲ از ۵)',
                    1: 'ناراضی (۱ از ۵)',
                  }[reviewHoverRating || reviewRating]
                }
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                دیدگاه شما *
              </label>
              <textarea
                rows={4}
                value={reviewText}
                onChange={(e) => {
                  setReviewText(e.target.value);
                  if (reviewErrors.text) {
                    setReviewErrors((prev) => ({ ...prev, text: undefined }));
                  }
                }}
                placeholder="تجربه خرید یا نظر خود را درباره کیفیت، کارایی و ارزش خرید این محصول بنویسید..."
                className={`ds-input w-full !bg-white p-3.5 text-xs ${
                  reviewErrors.text ? '!border-rose-500 ring-2 ring-rose-100' : ''
                }`}
              />
              {reviewErrors.text && (
                <p className="mt-1.5 text-[11px] font-bold text-rose-600">
                  • {reviewErrors.text}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  نام و نام خانوادگی *
                </label>
                <input
                  type="text"
                  value={reviewName}
                  onChange={(e) => {
                    setReviewName(e.target.value);
                    if (reviewErrors.name) {
                      setReviewErrors((prev) => ({ ...prev, name: undefined }));
                    }
                  }}
                  placeholder="مثلاً: علی رضایی"
                  className={`ds-input w-full !bg-white px-3.5 py-2.5 text-xs ${
                    reviewErrors.name ? '!border-rose-500 ring-2 ring-rose-100' : ''
                  }`}
                />
                {reviewErrors.name && (
                  <p className="mt-1.5 text-[11px] font-bold text-rose-600">
                    • {reviewErrors.name}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  شهر شما (اختیاری)
                </label>
                <input
                  type="text"
                  value={reviewCity}
                  onChange={(e) => setReviewCity(e.target.value)}
                  placeholder="مثلاً: تهران، شیراز..."
                  className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  ایمیل (اختیاری)
                </label>
                <input
                  type="email"
                  value={reviewEmail}
                  onChange={(e) => {
                    setReviewEmail(e.target.value);
                    if (reviewErrors.email) {
                      setReviewErrors((prev) => ({ ...prev, email: undefined }));
                    }
                  }}
                  placeholder="info@example.com"
                  className={`ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-latin ${
                    reviewErrors.email ? '!border-rose-500 ring-2 ring-rose-100' : ''
                  }`}
                />
                {reviewErrors.email && (
                  <p className="mt-1.5 text-[11px] font-bold text-rose-600">
                    • {reviewErrors.email}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-[11px] text-slate-500">
                ✓ دیدگاه شما پس از تایید مدیر سایت با نشان «دیدگاه تاییدشده» نمایش داده می‌شود.
              </span>
              <button
                type="submit"
                className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-6 py-2.5 text-xs font-extrabold transition-colors shadow-xs"
              >
                ثبت دیدگاه
              </button>
            </div>
          </form>
        </section>

        {/* =====================================================================
            6. PRODUCT Q&A SECTION (پرسش و پاسخ درباره محصول — Unique per Product!)
           ===================================================================== */}
        <section
          id="pdp-qa"
          className="scroll-mt-32 rounded-[32px] bg-white border border-[#E8E6F2] p-5 sm:p-8 space-y-6 shadow-2xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-[#0D9488]" />
              <h2 className="text-lg sm:text-xl font-black text-[#141229]">
                پرسش و پاسخ درباره محصول ({toPersianDigits(productQuestions.length)} پرسش)
              </h2>
            </div>

            <button
              type="button"
              onClick={() => setQaFormOpen((prev) => !prev)}
              className="rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white px-5 py-2.5 text-xs font-extrabold transition-colors shadow-xs"
            >
              ثبت پرسش جدید
            </button>
          </div>

          {qaSubmittedMsg && (
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-emerald-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                پرسش شما با موفقیت ثبت شد و پس از پاسخگویی و تایید مدیر سایت در این بخش منتشر می‌گردد.
              </span>
              {onOpenAdminReviews && (
                <button
                  type="button"
                  onClick={onOpenAdminReviews}
                  className="rounded-lg bg-emerald-700 text-white px-3 py-1 text-[11px] font-extrabold"
                >
                  پاسخ و تایید در پنل مدیریت ←
                </button>
              )}
            </div>
          )}

          {pendingUserQuestions.length > 0 && (
            <div className="space-y-2.5">
              {pendingUserQuestions.map((pq) => (
                <div
                  key={pq.id}
                  className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/50 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#141229]">
                      پرسش شما ({pq.asker}): {pq.question}
                    </span>
                    <span className="rounded-full bg-amber-200/80 text-amber-900 px-2.5 py-0.5 text-[10.5px] font-extrabold shrink-0">
                      در انتظار پاسخ و تایید مدیر
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          <AnimatePresence initial={false}>
            {qaFormOpen && (
              <motion.form
                noValidate
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={handleQuestionSubmit}
                className="overflow-hidden rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-4 sm:p-5 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <input
                      type="text"
                      value={qaName}
                      onChange={(e) => {
                        setQaName(e.target.value);
                        if (qaErrors.name) setQaErrors((prev) => ({ ...prev, name: undefined }));
                      }}
                      placeholder="نام شما *"
                      className={`w-full ds-input !bg-white px-3.5 py-2.5 text-xs ${
                        qaErrors.name ? '!border-rose-500' : ''
                      }`}
                    />
                    {qaErrors.name && (
                      <p className="mt-1 text-[10.5px] font-bold text-rose-600">{qaErrors.name}</p>
                    )}
                  </div>
                  <div>
                    <input
                      type="text"
                      value={qaCity}
                      onChange={(e) => setQaCity(e.target.value)}
                      placeholder="شهر شما (اختیاری)"
                      className="w-full ds-input !bg-white px-3.5 py-2.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="text"
                      value={qaQuestion}
                      onChange={(e) => {
                        setQaQuestion(e.target.value);
                        if (qaErrors.question) {
                          setQaErrors((prev) => ({ ...prev, question: undefined }));
                        }
                      }}
                      placeholder="سوال فنی یا خرید خود را درباره این کالا بنویسید... *"
                      className={`w-full ds-input !bg-white px-3.5 py-2.5 text-xs ${
                        qaErrors.question ? '!border-rose-500' : ''
                      }`}
                    />
                    {qaErrors.question && (
                      <p className="mt-1 text-[10.5px] font-bold text-rose-600">
                        {qaErrors.question}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">
                    پرسش شما پس از ثبت پاسخ کارشناس و تایید مدیریت منتشر خواهد شد.
                  </span>
                  <button
                    type="submit"
                    className="rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-5 py-2 text-xs font-bold transition-colors"
                  >
                    ارسال پرسش
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="space-y-3.5">
            {productQuestions.map((qItem) => (
              <div
                key={qItem.id}
                className="rounded-2xl border border-[#E8E6F2] bg-[#FAF9F6] p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs sm:text-sm font-extrabold text-[#141229]">
                    <span className="text-[#E11D48] ml-1.5">
                      پرسش ({qItem.asker}
                      {qItem.city ? ` از ${qItem.city}` : ''}):
                    </span>
                    {qItem.question}
                  </p>
                  <span className="text-[10.5px] text-slate-400 shrink-0">{qItem.date}</span>
                </div>
                <div className="rounded-xl bg-white border border-slate-200/70 p-3 text-xs text-slate-600 leading-relaxed">
                  <strong className="text-[#0D9488] ml-1.5">پاسخ کارشناس {config.storeName}:</strong>
                  {qItem.answer}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* =====================================================================
            7. RELATED PRODUCTS SECTION (محصولات مرتبط — Matching Screenshot)
           ===================================================================== */}
        {relatedProducts.length > 0 && (
          <section className="space-y-5 pt-2">
            <div className="flex items-center justify-between border-b border-[#E8E6F2] pb-3.5">
              <div className="flex items-center gap-2">
                <span className="w-2 h-6 rounded-full bg-[#E11D48]" />
                <h2 className="text-lg sm:text-xl font-black text-[#141229]">
                  محصولات مرتبط و پیشنهادی
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onBrowseCategory(product.category)}
                className="rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white px-4 py-2 text-xs font-extrabold transition-colors"
              >
                مشاهده همه
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {relatedProducts.map((rel) => {
                const relDiscount = calculateDiscountPercent(rel.price, rel.compareAtPrice);
                return (
                  <motion.article
                    whileHover={{ y: -4 }}
                    key={rel.id}
                    className="group rounded-3xl bg-white border border-[#E8E6F2] p-3.5 flex flex-col justify-between shadow-2xs hover:shadow-md transition-all"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(rel)}
                        className="relative block w-full aspect-square rounded-2xl bg-[#F8FAFC] overflow-hidden mb-3"
                      >
                        <SafeImage
                          src={rel.image}
                          alt={rel.title}
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                        {relDiscount && (
                          <span className="absolute top-2.5 right-2.5 rounded-full bg-[#EDE9FE] text-[#5B21B6] px-2.5 py-0.5 text-[10.5px] font-black tabular-nums">
                            {toPersianDigits(relDiscount)}٪-
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectProduct(rel)}
                        className="text-right text-xs sm:text-sm font-extrabold text-[#141229] group-hover:text-[#6D28D9] line-clamp-2 leading-snug transition-colors"
                      >
                        {rel.title}
                      </button>
                    </div>

                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-sm font-black text-[#141229] tabular-nums">
                          {formatToman(rel.price)} <span className="text-[10px]">تومان</span>
                        </span>
                        {rel.compareAtPrice && (
                          <span className="block text-[10px] text-slate-400 line-through tabular-nums">
                            {formatToman(rel.compareAtPrice)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(rel)}
                        className="rounded-xl bg-[#F5F3FF] hover:bg-[#6D28D9] text-[#5B21B6] hover:text-white px-3 py-1.5 text-[11px] font-bold transition-colors"
                      >
                        مشاهده کالا
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {/* =====================================================================
          8. STICKY BOTTOM PURCHASE BAR (Offset on Desktop so it never overlaps Support Button)
         ===================================================================== */}
      <div className="fixed bottom-14 md:bottom-3 inset-x-0 md:right-56 md:left-6 max-w-4xl mx-auto z-30 bg-white/95 backdrop-blur-md border-t md:border border-[#E2E8F0] md:rounded-2xl shadow-[0_-10px_28px_-10px_rgba(20,18,41,0.14)]">
        <div className="px-3 py-2.5 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl overflow-hidden bg-slate-100 border border-slate-200 shrink-0 hidden sm:block">
              <SafeImage
                src={product.image}
                alt={product.title}
                compact
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#141229] truncate">
                {product.title}
              </p>
              <p className="text-[10.5px] sm:text-[11px] text-[#0D9488] font-bold truncate">
                ضمانت اصالت و سلامت فیزیکی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="text-left">
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="block text-[10px] sm:text-[10.5px] text-slate-400 line-through tabular-nums">
                  {formatToman(product.compareAtPrice)} تومان
                </span>
              )}
              <span className="text-xs sm:text-lg font-black text-[#141229] tabular-nums whitespace-nowrap">
                {formatToman(product.price)}{' '}
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500">تومان</span>
              </span>
            </div>

            <button
              type="button"
              disabled={outOfStock}
              onClick={handleConfirmAdd}
              className={`rounded-xl px-3 sm:px-6 py-2.5 text-[11.5px] sm:text-sm font-extrabold shadow-sm transition-colors whitespace-nowrap shrink-0 ${
                outOfStock
                  ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed shadow-none'
                  : 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
              }`}
            >
              {outOfStock ? 'ناموجود' : 'افزودن به سبد'}
            </button>
          </div>
        </div>
      </div>

      {/* =====================================================================
          9. FULL-SCREEN INTERACTIVE PRODUCT IMAGE ZOOM LIGHTBOX MODAL
         ===================================================================== */}
      <AnimatePresence>
        {zoomModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setZoomModalOpen(false)}
              className="fixed inset-0 bg-[#0F0D26]/85 backdrop-blur-md"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              className="relative z-10 w-full max-w-4xl rounded-[32px] bg-white border border-[#E8E6F2] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Lightbox Header + Zoom Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-[#FAF9F6]">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-[#141229] truncate">
                    بزرگنمایی و بررسی جزئیات: {product.title}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    نشانگر موس را روی تصویر حرکت دهید یا درجه زوم را تغییر دهید
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="inline-flex items-center gap-1 rounded-xl bg-white border border-slate-200 p-1">
                    <button
                      type="button"
                      onClick={() => setZoomScale((s) => Math.max(1, +(s - 0.5).toFixed(2)))}
                      aria-label="کاهش زوم"
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    {[1, 1.75, 2.5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setZoomScale(lvl)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-extrabold tabular-nums transition-colors ${
                          zoomScale === lvl
                            ? 'bg-[#6D28D9] text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {toPersianDigits(Math.round(lvl * 100))}٪
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setZoomScale((s) => Math.min(3, +(s + 0.5).toFixed(2)))}
                      aria-label="افزایش زوم"
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setZoomModalOpen(false)}
                    aria-label="بستن بزرگنمایی"
                    className="w-9 h-9 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Interactive Pan & Zoom Viewport */}
              <div
                onMouseMove={handleImageMouseMove}
                onClick={() => setZoomScale((prev) => (prev > 1 ? 1 : 2))}
                className={`relative flex-1 min-h-[320px] sm:min-h-[460px] bg-gradient-to-br from-[#F8FAFC] via-[#F5F3FF]/50 to-[#F0FDFA]/40 overflow-hidden flex items-center justify-center p-4 ${
                  zoomScale > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
                }`}
              >
                <div
                  className="w-full max-w-[440px] aspect-square rounded-3xl overflow-hidden shadow-lg border border-white transition-transform duration-150 ease-out"
                  style={{
                    transform: `scale(${zoomScale})`,
                    transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                  }}
                >
                  <SafeImage
                    src={activeGallerySrc}
                    alt={product.title}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>

              {/* Bottom Gallery View Bar */}
              <div className="px-4 sm:px-6 py-3 bg-[#FAF9F6] border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {gallerySlides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveGalleryTab(idx)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                        activeGalleryTab === idx
                          ? 'bg-[#6D28D9] text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:border-[#6D28D9]'
                      }`}
                    >
                      {slide.title}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-slate-500">
                  {gallerySlides[activeGalleryTab]?.caption}
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile Sticky Bottom Buy Bar (High-Conversion CTA While Reading Description / Specs on Mobile) */}
      {!outOfStock && (
        <div className="lg:hidden fixed bottom-[62px] inset-x-0 z-30 bg-white/96 backdrop-blur-md border-t border-[#E8E6F2] px-4 py-2.5 shadow-[0_-10px_28px_-12px_rgba(20,18,41,0.22)]">
          <div className="mx-auto max-w-2xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="block text-[10.5px] font-bold text-slate-400 line-through tabular-nums">
                  {formatToman(product.compareAtPrice)} تومان
                </span>
              )}
              <div className="flex items-baseline gap-1">
                <span className="text-base font-black text-[#141229] tabular-nums">
                  {formatToman(product.price)}
                </span>
                <span className="text-[11px] font-bold text-slate-500">تومان</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleConfirmAdd}
              className={`shrink-0 rounded-2xl px-5 py-2.5 text-xs font-black text-white inline-flex items-center gap-2 shadow-md transition-all cursor-pointer ${
                justAdded
                  ? 'bg-emerald-600'
                  : 'bg-gradient-to-l from-[#6D28D9] via-[#5B21B6] to-[#E11D48]'
              }`}
            >
              {justAdded ? (
                <>
                  <Check className="w-4 h-4 shrink-0" />
                  <span>اضافه شد ✓</span>
                </>
              ) : (
                <>
                  <ShoppingCart className="w-4 h-4 shrink-0" />
                  <span>افزودن به سبد خرید</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
