import {
  Check,
  Eye,
  GitCompare,
  Heart,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { CATEGORIES_META, getCategoryLabel } from '../data/initialStoreData';
import { CategoryId, CategoryMeta, Product, ThemeConfig } from '../types';
import {
  calculateDiscountPercent,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import {
  getCategoryHref,
  getProductHref,
  shouldHandleSpaClick,
} from '../utils/urlRouter';
import { SafeImage } from './SafeImage';

interface ShopCatalogViewProps {
  config: ThemeConfig;
  products: Product[];
  categories?: CategoryMeta[];
  initialCategory: CategoryId;
  initialSubcategory?: string;
  initialSearchQuery?: string;
  wishlistIds: string[];
  compareIds: string[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variantId: string) => void;
  onToggleWishlist: (productId: string) => void;
  onToggleCompare: (productId: string) => void;
  onCategoryChange?: (category: CategoryId, subcategory: string) => void;
  onSearchQueryChange?: (query: string) => void;
  onBackHome: () => void;
}

type SortKey = 'featured' | 'price_asc' | 'price_desc' | 'discount_desc';

export function ShopCatalogView({
  config,
  products,
  categories = CATEGORIES_META,
  initialCategory,
  initialSubcategory = '',
  initialSearchQuery = '',
  wishlistIds,
  compareIds,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onToggleCompare,
  onCategoryChange,
  onSearchQueryChange,
  onBackHome,
}: ShopCatalogViewProps) {
  const catalogMaxPrice = useMemo(() => {
    const highest = products.reduce((max, p) => Math.max(max, p.price || 0), 0);
    return Math.max(6500000, Math.ceil(highest / 100000) * 100000);
  }, [products]);

  const [category, setCategory] = useState<CategoryId>(initialCategory);
  const [subcategory, setSubcategory] = useState<string>(initialSubcategory);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);
  const [onlyInStock, setOnlyInStock] = useState(false);
  const [maxPrice, setMaxPrice] = useState<number>(catalogMaxPrice);
  const [sortBy, setSortBy] = useState<SortKey>('featured');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [columns, setColumns] = useState<3 | 4>(3);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState<number>(24);
  const [prevInitCat, setPrevInitCat] = useState(initialCategory);
  const [prevInitSub, setPrevInitSub] = useState(initialSubcategory);
  const [prevInitQuery, setPrevInitQuery] = useState(initialSearchQuery);
  const [prevCatalogMax, setPrevCatalogMax] = useState(catalogMaxPrice);

  if (initialCategory !== prevInitCat || initialSubcategory !== prevInitSub) {
    setPrevInitCat(initialCategory);
    setPrevInitSub(initialSubcategory);
    setCategory(initialCategory);
    setSubcategory(initialSubcategory);
    setVisibleCount(24);
  }

  if (initialSearchQuery !== prevInitQuery) {
    setPrevInitQuery(initialSearchQuery);
    setSearchQuery(initialSearchQuery);
    setVisibleCount(24);
  }

  if (catalogMaxPrice !== prevCatalogMax) {
    if (maxPrice >= prevCatalogMax) {
      setMaxPrice(catalogMaxPrice);
    }
    setPrevCatalogMax(catalogMaxPrice);
  }

  const activeCategoryMeta = categories.find((c) => c.id === category);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (subcategory && p.subcategory !== subcategory) return false;
      if (onlyInStock && p.stock <= 0) return false;
      if (onlyDiscounted && (!p.compareAtPrice || p.compareAtPrice <= p.price)) return false;
      if (p.price > maxPrice) return false;
      if (
        q &&
        !p.title.toLowerCase().includes(q) &&
        !p.brand.toLowerCase().includes(q) &&
        !p.subcategory.toLowerCase().includes(q) &&
        !p.sku.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (sortBy === 'price_asc') return [...list].sort((a, b) => a.price - b.price);
    if (sortBy === 'price_desc') return [...list].sort((a, b) => b.price - a.price);
    if (sortBy === 'discount_desc') {
      return [...list].sort(
        (a, b) =>
          (calculateDiscountPercent(b.price, b.compareAtPrice) ?? 0) -
          (calculateDiscountPercent(a.price, a.compareAtPrice) ?? 0)
      );
    }
    return [...list].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
  }, [products, category, subcategory, searchQuery, onlyDiscounted, onlyInStock, maxPrice, sortBy]);

  const handleResetFilters = () => {
    setCategory('all');
    setSubcategory('');
    onCategoryChange?.('all', '');
    setSearchQuery('');
    onSearchQueryChange?.('');
    setOnlyDiscounted(false);
    setOnlyInStock(false);
    setMaxPrice(catalogMaxPrice);
    setSortBy('featured');
  };

  const handleAdd = (product: Product) => {
    onQuickAdd(product, product.variants[0]?.id ?? 'default');
    setJustAddedId(product.id);
    window.setTimeout(() => {
      setJustAddedId((curr) => (curr === product.id ? null : curr));
    }, 1100);
  };

  const filterSidebarContent = (
    <div className="space-y-6">
      <div>
        <h3 className="text-xs font-bold text-slate-900 mb-2.5">دسته‌بندی اصلی</h3>
        <div className="space-y-1">
          <a
            href="/shop/all"
            onClick={(e) => {
              if (shouldHandleSpaClick(e)) {
                e.preventDefault();
                setCategory('all');
                setSubcategory('');
                onCategoryChange?.('all', '');
              }
            }}
            className={`block w-full text-right rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
              category === 'all'
                ? 'bg-[#1E1B4B] text-white'
                : 'text-slate-600 hover:bg-[#F5F3FF] hover:text-[#5B21B6]'
            }`}
          >
            همه دسته‌ها ({toPersianDigits(products.length)})
          </a>
          {categories.map((cat) => {
            const count = products.filter((p) => p.category === cat.id).length;
            const active = category === cat.id;
            return (
              <a
                key={cat.id}
                href={getCategoryHref(cat.id)}
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    setCategory(cat.id);
                    setSubcategory('');
                    onCategoryChange?.(cat.id, '');
                  }
                }}
                className={`w-full flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#1E1B4B] text-white'
                    : 'text-slate-600 hover:bg-[#F5F3FF] hover:text-[#5B21B6]'
                }`}
              >
                <span>{cat.title}</span>
                <span className="tabular-nums opacity-75">{toPersianDigits(count)}</span>
              </a>
            );
          })}
        </div>
      </div>

      {activeCategoryMeta && (
        <div className="border-t border-slate-200 pt-5">
          <h3 className="text-xs font-bold text-slate-900 mb-2.5">زیردسته‌ها</h3>
          <div className="space-y-1">
            {activeCategoryMeta.subcategories.map((sub) => (
              <a
                key={sub}
                href={getCategoryHref(category, subcategory === sub ? '' : sub)}
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    const nextSub = subcategory === sub ? '' : sub;
                    setSubcategory(nextSub);
                    onCategoryChange?.(category, nextSub);
                  }
                }}
                className={`block w-full text-right rounded-xl px-3 py-1.5 text-xs transition-colors ${
                  subcategory === sub
                    ? 'bg-[#EDE9FE] text-[#5B21B6] font-bold'
                    : 'text-slate-600 hover:bg-[#F5F3FF] hover:text-[#5B21B6]'
                }`}
              >
                {sub}
              </a>
            ))}
          </div>
        </div>
      )}

      <div className="border-t border-slate-200 pt-5">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-bold text-slate-900">سقف قیمت</span>
          <span className="font-mono-num text-slate-600 tabular-nums">
            {formatToman(maxPrice)} تومان
          </span>
        </div>
        <input
          type="range"
          min={300000}
          max={catalogMaxPrice}
          step={100000}
          value={maxPrice}
          onChange={(e) => setMaxPrice(Number(e.target.value))}
          style={{ accentColor: config.accentColor }}
          className="w-full"
        />
      </div>

      <div className="border-t border-slate-200 pt-5 space-y-3">
        <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
          <span>فقط کالاهای تخفیف‌دار</span>
          <input
            type="checkbox"
            checked={onlyDiscounted}
            onChange={(e) => setOnlyDiscounted(e.target.checked)}
            style={{ accentColor: config.accentColor }}
            className="h-4 w-4 rounded"
          />
        </label>
        <label className="flex items-center justify-between text-xs font-medium text-slate-700 cursor-pointer">
          <span>فقط کالاهای موجود</span>
          <input
            type="checkbox"
            checked={onlyInStock}
            onChange={(e) => setOnlyInStock(e.target.checked)}
            style={{ accentColor: config.accentColor }}
            className="h-4 w-4 rounded"
          />
        </label>
      </div>

      <button
        type="button"
        onClick={handleResetFilters}
        className="ds-btn-secondary w-full py-2 text-xs"
      >
        حذف تمام فیلترها
      </button>
    </div>
  );

  return (
    <div className="bg-slate-50/70 min-h-[calc(100vh-4rem)] pb-20 md:pb-12 overflow-x-hidden">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Breadcrumb & Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <nav className="flex items-center gap-2 text-xs text-slate-500 mb-2" aria-label="مسیر">
              <a
                href="/"
                onClick={(e) => {
                  if (shouldHandleSpaClick(e)) {
                    e.preventDefault();
                    onBackHome();
                  }
                }}
                className="hover:text-[#6D28D9] transition-colors"
              >
                صفحه اصلی
              </a>
              <span>/</span>
              <span className="text-slate-900 font-medium">
                {getCategoryLabel(category, categories)}
              </span>
              {subcategory && (
                <>
                  <span>/</span>
                  <span className="text-[#6D28D9] font-semibold">{subcategory}</span>
                </>
              )}
            </nav>
            <h1 className="text-2xl font-bold text-slate-950">
              {subcategory || getCategoryLabel(category, categories)}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {activeCategoryMeta?.description ||
                'فهرست کامل کالاهای دیجیتال، خانگی، شخصی، پوشاک و خودرو با فیلتر لحظه‌ای بدون رفرش صفحه'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  onSearchQueryChange?.(e.target.value);
                }}
                placeholder="جستجو در محصولات..."
                className="ds-input w-52 sm:w-60 !bg-white pr-9 pl-3 py-2 text-xs"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              aria-label="مرتب‌سازی"
              className="ds-input !bg-white px-3 py-2 text-xs text-slate-700"
            >
              <option value="featured">محبوب‌ترین و منتخب</option>
              <option value="discount_desc">بیشترین تخفیف</option>
              <option value="price_asc">ارزان‌ترین</option>
              <option value="price_desc">گران‌ترین</option>
            </select>

            <div className="hidden lg:inline-flex items-center rounded-xl border border-slate-200 bg-white p-1">
              <button
                type="button"
                onClick={() => {
                  setViewMode('grid');
                  setColumns(3);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                  viewMode === 'grid' && columns === 3 ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                ۳ ستونه
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('grid');
                  setColumns(4);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs transition-colors ${
                  viewMode === 'grid' && columns === 4 ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                ۴ ستونه
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="نمایش لیستی"
                className={`p-1.5 rounded-lg transition-colors ${
                  viewMode === 'list' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMobileFiltersOpen(true)}
              className="ds-btn-secondary lg:hidden inline-flex items-center gap-1.5 px-3.5 py-2 text-xs"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فیلترها</span>
            </button>
          </div>
        </div>

        {/* Main 2-Column Shop Area */}
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Desktop Sidebar Filters */}
          <aside className="hidden lg:block lg:col-span-3 ds-card p-5 sticky top-24">
            {filterSidebarContent}
          </aside>

          {/* Product Results */}
          <div className="lg:col-span-9">
            <div className="flex items-center justify-between mb-4 text-xs text-slate-500">
              <span className="tabular-nums">
                نمایش {toPersianDigits(filtered.length)} محصول
              </span>
              {(category !== 'all' || subcategory || onlyDiscounted || onlyInStock || searchQuery || maxPrice < catalogMaxPrice) && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-[#6D28D9] hover:underline font-bold"
                >
                  پاک کردن فیلترها
                </button>
              )}
            </div>

            {filtered.length === 0 ? (
              <div className="ds-card p-12 text-center">
                <LayoutGrid className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="mt-3 text-base font-semibold text-slate-900">
                  محصولی مطابق با فیلترهای انتخابی یافت نشد
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 transition-colors"
                >
                  بازنشانی فیلترها
                </button>
              </div>
            ) : (
              <>
              <div
                className={
                  viewMode === 'list'
                    ? 'space-y-4'
                    : `grid grid-cols-1 sm:grid-cols-2 ${
                        columns === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'
                      } gap-5`
                }
              >
                {filtered.slice(0, visibleCount).map((product) => {
                  const discount = calculateDiscountPercent(product.price, product.compareAtPrice);
                  const isWish = wishlistIds.includes(product.id);
                  const isComp = compareIds.includes(product.id);
                  const added = justAddedId === product.id;

                  return (
                    <motion.article
                      layout
                      key={product.id}
                      className={`group ds-card-interactive p-4 ${
                        viewMode === 'list'
                          ? 'flex flex-col sm:flex-row gap-5 items-center'
                          : 'flex flex-col justify-between'
                      }`}
                    >
                      <div className={viewMode === 'list' ? 'w-full sm:w-52 shrink-0' : ''}>
                        <a
                          href={getProductHref(product)}
                          onClick={(e) => {
                            if (shouldHandleSpaClick(e)) {
                              e.preventDefault();
                              onSelectProduct(product);
                            }
                          }}
                          className="relative block w-full overflow-hidden rounded-xl bg-slate-100 aspect-[4/3]"
                        >
                          <SafeImage
                            src={product.image}
                            alt={product.title}
                            className="w-full h-full object-cover"
                          />
                          {product.stock <= 0 && (
                            <div className="absolute top-2 right-2 rounded-lg bg-rose-600/90 backdrop-blur-xs text-white px-2 py-0.5 text-[10px] font-bold shadow-xs">
                              ناموجود
                            </div>
                          )}
                          <div className="absolute inset-0 flex items-end justify-center p-2.5 bg-slate-950/0 group-hover:bg-slate-950/15 transition-colors duration-200 pointer-events-none">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-900 opacity-0 translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 shadow-sm">
                              <Eye className="w-3.5 h-3.5" />
                              <span>مشاهده صفحه محصول</span>
                            </span>
                          </div>
                        </a>
                      </div>

                      <div className="flex-1 flex flex-col justify-between w-full mt-3 sm:mt-0">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                            <span className="truncate">
                              {getCategoryLabel(product.category, categories)} · {product.subcategory}
                            </span>
                            {discount && (
                              <span className="font-semibold text-rose-600 tabular-nums shrink-0">
                                {toPersianDigits(discount)}٪ تخفیف
                              </span>
                            )}
                          </div>

                          <a
                            href={getProductHref(product)}
                            onClick={(e) => {
                              if (shouldHandleSpaClick(e)) {
                                e.preventDefault();
                                onSelectProduct(product);
                              }
                            }}
                            className="mt-1.5 block text-right text-sm font-semibold text-slate-950 group-hover:text-[#6D28D9] transition-colors line-clamp-2 min-h-[2.75rem] leading-snug"
                          >
                            {product.title}
                          </a>
                        </div>

                        <div className="mt-4 pt-3 border-t border-slate-100">
                          <div className="min-h-[40px] flex flex-col justify-center">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className={`text-base font-bold tabular-nums ${
                                product.stock <= 0 ? 'text-slate-400 line-through' : 'text-slate-950'
                              }`}>
                                {formatToman(product.price)}{' '}
                                <span className="text-xs font-normal text-slate-500">تومان</span>
                              </span>
                              {product.compareAtPrice && product.compareAtPrice > product.price && (
                                <span className="text-xs text-slate-400 line-through tabular-nums">
                                  {formatToman(product.compareAtPrice)}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 flex items-center gap-1.5">
                            <motion.button
                              whileTap={{ scale: 0.97 }}
                              type="button"
                              disabled={product.stock <= 0}
                              onClick={() => handleAdd(product)}
                              className={`flex-1 inline-flex items-center justify-center gap-1 rounded-xl py-2 px-3 text-xs font-semibold transition-colors ${
                                product.stock <= 0
                                  ? 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed shadow-none'
                                  : added
                                  ? 'bg-emerald-600 text-white'
                                  : 'ds-btn-primary text-white'
                              }`}
                            >
                              {product.stock <= 0 ? (
                                <span>ناموجود</span>
                              ) : added ? (
                                <>
                                  <Check className="w-3.5 h-3.5" />
                                  <span>اضافه شد</span>
                                </>
                              ) : (
                                <span>افزودن به سبد</span>
                              )}
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: 0.9 }}
                              type="button"
                              onClick={() => onToggleWishlist(product.id)}
                              aria-label="افزودن به علاقه‌مندی"
                              className={`p-2 rounded-xl border transition-colors ${
                                isWish
                                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                                  : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                              }`}
                            >
                              <Heart className={`w-4 h-4 ${isWish ? 'fill-rose-600' : ''}`} />
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: 0.9 }}
                              type="button"
                              onClick={() => onToggleCompare(product.id)}
                              aria-label="افزودن به مقایسه"
                              className={`p-2 rounded-xl border transition-colors ${
                                isComp
                                  ? 'border-[#DDD6FE] bg-[#EDE9FE] text-[#6D28D9]'
                                  : 'border-slate-200 text-slate-500 hover:bg-slate-50'
                              }`}
                            >
                              <GitCompare className="w-4 h-4" />
                            </motion.button>
                          </div>
                        </div>
                      </div>
                    </motion.article>
                  );
                })}
              </div>

              {filtered.length > visibleCount && (
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 24)}
                    className="ds-btn-primary px-6 py-3 text-xs sm:text-sm font-extrabold"
                  >
                    مشاهده محصولات بیشتر ({toPersianDigits(Math.min(visibleCount, filtered.length))} از{' '}
                    {toPersianDigits(filtered.length)} کالا)
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibleCount(filtered.length)}
                    className="ds-btn-secondary px-5 py-3 text-xs sm:text-sm font-bold"
                  >
                    نمایش تمام {toPersianDigits(filtered.length)} محصول
                  </button>
                </div>
              )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Bottom-Sheet Filter Drawer */}
      <AnimatePresence>
        {mobileFiltersOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-50 flex items-end bg-slate-950/45 backdrop-blur-[2px] lg:hidden"
            onClick={() => setMobileFiltersOpen(false)}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="w-full max-h-[82vh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 mb-4">
                <h2 className="text-sm font-bold text-slate-950">فیلتر محصولات</h2>
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {filterSidebarContent}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
