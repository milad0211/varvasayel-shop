import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  Headphones,
  Heart,
  LogOut,
  Menu,
  PackageSearch,
  Search,
  ShoppingBag,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CATEGORIES_META } from '../data/initialStoreData';
import {
  AppView,
  CategoryId,
  CategoryMeta,
  Product,
  StaticPageId,
  ThemeConfig,
} from '../types';
import { formatToman, toPersianDigits } from '../utils/format';
import {
  getCategoryHref,
  getProductHref,
  shouldHandleSpaClick,
} from '../utils/urlRouter';
import { SafeImage } from './SafeImage';
import { VarvasayelBrandLogo } from './VarvasayelBrandLogo';

interface NavbarProps {
  config: ThemeConfig;
  products: Product[];
  categories?: CategoryMeta[];
  activeView: AppView;
  cartCount: number;
  wishlistCount: number;
  compareCount: number;
  isCustomerLoggedIn?: boolean;
  customerName?: string;
  customerAvatarUrl?: string;
  onNavigate: (view: AppView) => void;
  onSelectCategory: (cat: CategoryId, subcategory?: string) => void;
  onSelectProduct: (product: Product) => void;
  onSearchSubmit?: (query: string) => void;
  onOpenPage?: (page: StaticPageId) => void;
  onOpenCart: () => void;
  onCustomerLogout?: () => void;
}

export function Navbar({
  config,
  products,
  categories = CATEGORIES_META,
  activeView,
  cartCount,
  wishlistCount,
  compareCount,
  isCustomerLoggedIn = false,
  customerName = '',
  customerAvatarUrl = '',
  onNavigate,
  onSelectCategory,
  onSelectProduct,
  onSearchSubmit,
  onOpenCart,
  onCustomerLogout,
}: NavbarProps) {
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [navAvatarFailed, setNavAvatarFailed] = useState(false);

  useEffect(() => {
    setNavAvatarFailed(false);
  }, [customerAvatarUrl]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const liveSearchResults = useMemo(() => {
    const q = headerSearch.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [headerSearch, products]);

  const handleNavClick = (view: AppView) => {
    setMegaMenuOpen(false);
    setMobileMenuOpen(false);
    setSearchFocused(false);
    onNavigate(view);
  };

  const handleCategoryPick = (cat: CategoryId, sub?: string) => {
    setMegaMenuOpen(false);
    setMobileMenuOpen(false);
    setSearchFocused(false);
    onSelectCategory(cat, sub);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setMegaMenuOpen(false);
    setMobileMenuOpen(false);
    setSearchFocused(false);
    const trimmed = headerSearch.trim();
    if (onSearchSubmit) {
      onSearchSubmit(trimmed);
    } else {
      onSelectCategory('all');
    }
  };

  return (
    <div className="sticky top-0 z-40 w-full">
      {/* Top Utility & Announcement Bar — Clean Announcement + Direct Support Phone */}
      <div className="bg-gradient-to-l from-[#1E1B4B] via-[#312E81] to-[#1E1B4B] text-white min-h-9 py-1 flex items-center">
        <div className="mx-auto max-w-7xl w-full px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#34D399]/20 border border-[#34D399]/40 px-2.5 py-0.5 text-[10px] font-extrabold text-[#A7F3D0] shrink-0 whitespace-nowrap">
              <Sparkles className="w-3 h-3" />
              پرداخت امن شاپرک
            </span>
            {config.announcementEnabled && (
              <p className="truncate font-bold text-white/95 text-[10.5px] sm:text-[11px] min-w-0">
                {config.announcementText}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {isCustomerLoggedIn && onCustomerLogout && (
              <button
                type="button"
                onClick={onCustomerLogout}
                title="خروج از حساب کاربری"
                className="inline-flex items-center gap-1 rounded-full bg-rose-500/90 hover:bg-rose-600 text-white px-2 sm:px-2.5 py-0.5 text-[10px] sm:text-[10.5px] font-extrabold transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3 h-3 shrink-0" />
                <span>خروج</span>
              </button>
            )}

            <a
              href={`tel:${config.supportPhone.replace(/[^0-9]/g, '')}`}
              className="inline-flex items-center gap-1 text-[10.5px] sm:text-[11px] font-bold text-[#A7F3D0] hover:underline whitespace-nowrap"
            >
              <Headphones className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline text-white/80 font-medium">پشتیبانی:</span>
              <span className="font-mono-num" dir="ltr">
                {toPersianDigits(config.supportPhone)}
              </span>
            </a>
          </div>
        </div>
      </div>

      {/* Main Architectural Glassmorphic Header — Mathematically Overflow-Proof Across All Breakpoints */}
      <div className="bg-white/95 backdrop-blur-xl border-b border-[#E8E6F2] shadow-[0_12px_34px_-16px_rgba(20,18,41,0.08)]">
        <header className="mx-auto max-w-7xl w-full px-3 sm:px-5 lg:px-6 py-2.5 relative box-border">
          <div className="flex items-center justify-between gap-2 lg:gap-3 w-full min-w-0">
            {/* Zone 1 (Right): Brand Identity Lockup (Varvasayel Luxury Emblem) */}
            <a
              href="/"
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  handleNavClick('store');
                }
              }}
              className="group flex items-center text-right shrink-0 cursor-pointer"
            >
              <span className="xl:hidden">
                <VarvasayelBrandLogo
                  storeName={config.storeName}
                  size="sm"
                  theme="light"
                  showSubtitle={false}
                />
              </span>
              <span className="hidden xl:inline-flex">
                <VarvasayelBrandLogo
                  storeName={config.storeName}
                  size="md"
                  theme="light"
                  showSubtitle={true}
                  subtitleText="فروشگاه تخصصی خانه و دیجیتال"
                />
              </span>
            </a>

            {/* Zone 2 (Center): Pill Navigation Dock — Clean 5-Item Layout (Zero Overflow on 1024px–1920px) */}
            <nav
              className="hidden lg:flex items-center gap-0.5 xl:gap-1 rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-1 shrink-0"
              aria-label="ناوبری اصلی"
            >
              <a
                href="/"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    handleNavClick('store');
                  }
                }}
                className={`relative px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                  activeView === 'store'
                    ? 'text-[#141229]'
                    : 'text-slate-600 hover:text-[#141229]'
                }`}
              >
                {activeView === 'store' && (
                  <motion.span
                    layoutId="nav-active-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-white shadow-xs border border-[#E2E8F0]"
                  />
                )}
                <span className="relative z-10">صفحه اصلی</span>
              </a>

              <button
                type="button"
                onClick={() => setMegaMenuOpen((prev) => !prev)}
                aria-expanded={megaMenuOpen}
                className={`relative inline-flex items-center gap-1 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  megaMenuOpen
                    ? 'bg-[#EDE9FE] text-[#5B21B6]'
                    : 'text-slate-600 hover:text-[#141229]'
                }`}
              >
                <span>دسته‌بندی‌ها</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-200 shrink-0 ${
                    megaMenuOpen ? 'rotate-180 text-[#6D28D9]' : ''
                  }`}
                />
              </button>

              <a
                href="/shop/all"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    handleCategoryPick('all');
                  }
                }}
                className={`relative px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                  activeView === 'shop' || activeView === 'product'
                    ? 'text-[#141229]'
                    : 'text-slate-600 hover:text-[#141229]'
                }`}
              >
                {(activeView === 'shop' || activeView === 'product') && (
                  <motion.span
                    layoutId="nav-active-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-white shadow-xs border border-[#E2E8F0]"
                  />
                )}
                <span className="relative z-10">فروشگاه</span>
              </a>

              <a
                href="/blog"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    handleNavClick('blog');
                  }
                }}
                className={`relative inline-flex items-center gap-1 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-colors ${
                  activeView === 'blog'
                    ? 'text-[#5B21B6]'
                    : 'text-slate-600 hover:text-[#6D28D9]'
                }`}
              >
                {activeView === 'blog' && (
                  <motion.span
                    layoutId="nav-active-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-[#EDE9FE] shadow-xs border border-[#DDD6FE]"
                  />
                )}
                <BookOpen className="w-3.5 h-3.5 relative z-10 text-[#6D28D9] shrink-0" />
                <span className="relative z-10">مجله</span>
              </a>

              <a
                href="/yalda"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    handleNavClick('yalda');
                  }
                }}
                className={`relative inline-flex items-center gap-1 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-black whitespace-nowrap shrink-0 transition-all ${
                  activeView === 'yalda'
                    ? 'bg-gradient-to-l from-rose-600 to-pink-600 text-white shadow-xs'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>جشنواره یلدا</span>
              </a>
            </nav>

            {/* Zone 3 (Left): Search + Wishlist/Compare + Customer Account + Cart Button */}
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink-0">
              {/* Instant Live Search Bar */}
              <div className="relative hidden md:block">
                <form
                  onSubmit={handleSearchSubmit}
                  className="flex items-center bg-[#FAF9F6] hover:bg-white focus-within:bg-white rounded-full px-3 py-1.5 w-32 lg:w-32 xl:w-40 2xl:w-52 border border-[#E2E8F0] focus-within:border-[#6D28D9] transition-all"
                >
                  <input
                    type="search"
                    value={headerSearch}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                    onChange={(e) => setHeaderSearch(e.target.value)}
                    placeholder="جستجوی کالا..."
                    className="w-full bg-transparent text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none min-w-0"
                  />
                  <button
                    type="submit"
                    aria-label="جستجو"
                    className="text-[#6D28D9] hover:text-[#4C1D95] transition-colors shrink-0 mr-1"
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                </form>

                {/* Instant Search Dropdown Results */}
                <AnimatePresence>
                  {searchFocused && headerSearch.trim().length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      className="absolute left-0 top-[calc(100%+8px)] w-72 sm:w-80 rounded-2xl bg-white border border-[#E2E8F0] shadow-2xl p-2.5 z-50"
                    >
                      {liveSearchResults.length > 0 ? (
                        <div className="space-y-1.5">
                          {liveSearchResults.map((item) => (
                            <a
                              key={item.id}
                              href={getProductHref(item)}
                              onMouseDown={(e) => {
                                if (shouldHandleSpaClick(e)) {
                                  e.preventDefault();
                                  onSelectProduct(item);
                                  setHeaderSearch('');
                                  setSearchFocused(false);
                                }
                              }}
                              onClick={(e) => {
                                if (shouldHandleSpaClick(e)) {
                                  e.preventDefault();
                                }
                              }}
                              className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-[#FAF9FF] text-right transition-colors"
                            >
                              <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                                <SafeImage
                                  src={item.image}
                                  alt={item.title}
                                  compact
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-extrabold text-[#141229] truncate">
                                  {item.title}
                                </p>
                                <p className="text-[11px] font-black text-[#6D28D9] tabular-nums mt-0.5">
                                  {formatToman(item.price)} تومان
                                </p>
                              </div>
                            </a>
                          ))}
                        </div>
                      ) : (
                        <p className="p-3 text-center text-xs text-slate-500">
                          محصولی با این عبارت یافت نشد
                        </p>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Wishlist / Compare */}
              <motion.button
                whileTap={{ scale: 0.92 }}
                type="button"
                onClick={() => handleNavClick('compare')}
                aria-label="علاقه‌مندی‌ها و مقایسه"
                className="relative hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#FAF9F6] hover:bg-[#FCE7F3] text-slate-700 hover:text-[#E11D48] border border-[#E2E8F0] transition-colors shrink-0"
              >
                <Heart className="w-4 h-4" />
                {wishlistCount + compareCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[#E11D48] text-[10px] font-bold text-white flex items-center justify-center tabular-nums">
                    {toPersianDigits(wishlistCount + compareCount)}
                  </span>
                )}
              </motion.button>

              {/* Customer Account / Login Button */}
              <motion.button
                whileTap={{ scale: 0.94 }}
                type="button"
                onClick={() => handleNavClick('account')}
                aria-label="ورود، ثبت‌نام و حساب کاربری"
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3 h-9 text-xs font-extrabold border transition-all shrink-0 ${
                  activeView === 'account'
                    ? 'bg-[#EDE9FE] border-[#6D28D9] text-[#5B21B6]'
                    : 'bg-[#FAF9F6] hover:bg-[#EDE9FE] border-[#E2E8F0] text-slate-700 hover:text-[#6D28D9]'
                }`}
              >
                {isCustomerLoggedIn && customerAvatarUrl && !navAvatarFailed ? (
                  <img
                    src={customerAvatarUrl}
                    alt={customerName || 'تصویر پروفایل'}
                    onError={() => setNavAvatarFailed(true)}
                    className="w-6 h-6 rounded-full object-cover border border-[#6D28D9]/30 shrink-0"
                  />
                ) : (
                  <User className="w-4 h-4 shrink-0" />
                )}
                <span className="hidden xl:inline max-w-[104px] 2xl:max-w-[136px] truncate whitespace-nowrap">
                  {isCustomerLoggedIn && customerName ? customerName : 'ورود | ثبت‌نام'}
                </span>
              </motion.button>

              {/* Prominent Pill Cart Button (Properly Inset with Safe Margin from Left Edge) */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={onOpenCart}
                aria-label="سبد خرید"
                className="relative inline-flex items-center gap-1.5 rounded-full bg-gradient-to-l from-[#4F46E5] to-[#6D28D9] hover:from-[#4338CA] hover:to-[#5B21B6] text-white px-2.5 sm:px-3.5 h-9 shadow-[0_8px_18px_-4px_rgba(109,40,217,0.45)] transition-all shrink-0 cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="hidden xl:inline text-xs font-extrabold whitespace-nowrap">
                  سبد خرید
                </span>
                <span className="h-5 min-w-5 px-1.5 rounded-full bg-white text-[#4C1D95] text-[11px] font-black flex items-center justify-center tabular-nums shrink-0">
                  {toPersianDigits(cartCount)}
                </span>
              </motion.button>

              {/* Mobile Hamburger */}
              <button
                type="button"
                onClick={() => {
                  setMegaMenuOpen(false);
                  setMobileMenuOpen((prev) => !prev);
                }}
                className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-full bg-[#FAF9F6] border border-[#E2E8F0] text-slate-800 hover:bg-[#EDE9FE] shrink-0"
                aria-label={mobileMenuOpen ? 'بستن منو' : 'باز کردن منو'}
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Visual Mega Menu Dropdown (Dynamic Categories) */}
          <AnimatePresence>
            {megaMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="hidden lg:block absolute inset-x-4 top-[calc(100%+8px)] rounded-[28px] border border-[#E2E8F0] bg-white p-6 shadow-[0_28px_60px_-15px_rgba(20,18,41,0.18)] z-50"
              >
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
                  {categories.map((cat, idx) => {
                    const pastelTones = [
                      'bg-[#E0F2FE] text-sky-950',
                      'bg-[#EDE9FE] text-violet-950',
                      'bg-[#FCE7F3] text-pink-950',
                      'bg-[#CCFBF1] text-teal-950',
                      'bg-[#FEF3C7] text-amber-950',
                      'bg-[#ECFCCB] text-lime-950',
                    ];
                    return (
                      <div
                        key={cat.id}
                        className="rounded-2xl p-3.5 bg-[#FAF9F6] hover:bg-white border border-slate-100 hover:border-[#DDD6FE] transition-all space-y-2.5"
                      >
                        <a
                          href={getCategoryHref(cat.id)}
                          onClick={(e) => {
                            if (shouldHandleSpaClick(e)) {
                              e.preventDefault();
                              handleCategoryPick(cat.id);
                            }
                          }}
                          className={`block w-full rounded-xl px-3 py-2 text-xs font-extrabold text-right ${
                            pastelTones[idx % pastelTones.length]
                          }`}
                        >
                          {cat.title}
                        </a>
                        <ul className="space-y-1.5 pr-1">
                          {cat.subcategories.map((sub) => (
                            <li key={sub}>
                              <a
                                href={getCategoryHref(cat.id, sub)}
                                onClick={(e) => {
                                  if (shouldHandleSpaClick(e)) {
                                    e.preventDefault();
                                    handleCategoryPick(cat.id, sub);
                                  }
                                }}
                                className="text-xs text-slate-600 hover:text-[#6D28D9] text-right block transition-colors font-medium"
                              >
                                {sub}
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    مشاوره و پشتیبانی تلفنی {config.storeName}:{' '}
                    <strong className="font-mono-num text-[#4338CA]">
                      {toPersianDigits(config.supportPhone)}
                    </strong>
                  </span>
                  <a
                    href="/shop/all"
                    onClick={(e) => {
                      if (shouldHandleSpaClick(e)) {
                        e.preventDefault();
                        handleCategoryPick('all');
                      }
                    }}
                    className="inline-flex items-center gap-1 font-extrabold text-[#6D28D9] hover:underline"
                  >
                    <span>مشاهده تمامی کالاهای فروشگاه</span>
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </a>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Mobile Drawer Menu */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.15 }}
                className="lg:hidden mt-3 rounded-2xl bg-white border border-[#E2E8F0] p-3.5 space-y-2 shadow-xl text-slate-900"
              >
                <div className="space-y-1.5">
                  <form
                    onSubmit={handleSearchSubmit}
                    className="flex items-center bg-[#FAF9F6] rounded-xl px-3 py-2 border border-[#E2E8F0]"
                  >
                    <input
                      type="search"
                      value={headerSearch}
                      onChange={(e) => setHeaderSearch(e.target.value)}
                      placeholder="جستجوی نام محصول یا دسته‌بندی..."
                      className="w-full bg-transparent text-xs font-bold text-slate-800 placeholder:text-slate-400 focus:outline-none"
                    />
                    <Search className="w-4 h-4 text-[#6D28D9] shrink-0" />
                  </form>
                </div>

                <div className="pt-1 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleNavClick('account')}
                    className="flex-1 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] p-2.5 text-xs font-extrabold text-[#5B21B6] flex items-center justify-center gap-1.5"
                  >
                    <User className="w-4 h-4" />
                    <span>
                      {isCustomerLoggedIn && customerName
                        ? `حساب کاربری (${customerName})`
                        : 'ورود | ثبت‌نام مشتریان'}
                    </span>
                  </button>
                  {isCustomerLoggedIn && onCustomerLogout && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onCustomerLogout();
                      }}
                      className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs font-extrabold text-rose-700 flex items-center gap-1 shrink-0"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>خروج</span>
                    </button>
                  )}
                </div>

                <a
                  href="/"
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      handleNavClick('store');
                    }
                  }}
                  className="block w-full text-right px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-slate-900 hover:bg-[#FAF9F6]"
                >
                  صفحه اصلی
                </a>
                <a
                  href="/shop/all"
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      handleCategoryPick('all');
                    }
                  }}
                  className="block w-full text-right px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-slate-900 hover:bg-[#FAF9F6]"
                >
                  فروشگاه و دسته‌بندی کالاها
                </a>
                <a
                  href="/yalda"
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      handleNavClick('yalda');
                    }
                  }}
                  className="w-full text-right px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white bg-gradient-to-l from-rose-600 to-pink-600 flex items-center justify-between shadow-xs"
                >
                  <span>جشنواره فروش ویژه شب یلدا ۱۴۰۵</span>
                  <Sparkles className="w-4 h-4 text-amber-200" />
                </a>
                <a
                  href="/blog"
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      handleNavClick('blog');
                    }
                  }}
                  className="w-full text-right px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold text-[#5B21B6] bg-[#F5F3FF] flex items-center justify-between"
                >
                  <span>مجله تخصصی و راهنمای خرید</span>
                  <BookOpen className="w-4 h-4" />
                </a>
                {isCustomerLoggedIn && (
                  <button
                    type="button"
                    onClick={() => handleNavClick('account')}
                    className="w-full text-right px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-slate-700 hover:bg-[#FAF9F6] flex items-center justify-between"
                  >
                    <span>سفارش‌ها و پیگیری مرسولات من</span>
                    <PackageSearch className="w-4 h-4 text-[#6D28D9]" />
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </header>
      </div>
    </div>
  );
}
