import { GitCompare, Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CATEGORY_LABELS } from '../data/initialStoreData';
import { Product } from '../types';
import { formatToman, toPersianDigits } from '../utils/format';
import { SafeImage } from './SafeImage';

interface CompareWishlistViewProps {
  products: Product[];
  wishlistIds: string[];
  compareIds: string[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variantId: string) => void;
  onToggleWishlist: (productId: string) => void;
  onToggleCompare: (productId: string) => void;
  onBrowseShop: () => void;
}

export function CompareWishlistView({
  products,
  wishlistIds,
  compareIds,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onToggleCompare,
  onBrowseShop,
}: CompareWishlistViewProps) {
  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));
  const compareProducts = products.filter((p) => compareIds.includes(p.id));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-10 pb-24 md:pb-12">
      {/* Product Comparison Table */}
      <section className="ds-card p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <GitCompare className="w-5 h-5 text-blue-600" />
            <h1 className="text-lg font-bold text-slate-950">
              مقایسه فنی و قیمت محصولات ({toPersianDigits(compareProducts.length)})
            </h1>
          </div>
          <button
            type="button"
            onClick={onBrowseShop}
            className="text-xs font-semibold text-blue-600 hover:underline"
          >
            افزودن محصول از فروشگاه
          </button>
        </div>

        {compareProducts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            هنوز محصولی برای مقایسه انتخاب نکرده‌اید. روی آیکون مقایسه در کارت هر کالا کلیک کنید.
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse min-w-[640px]">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-3 px-3 text-slate-500 font-medium w-40">مشخصه</th>
                  {compareProducts.map((p) => (
                    <th key={p.id} className="py-3 px-3 align-top">
                      <div className="space-y-2">
                        <div className="w-32 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100">
                          <SafeImage
                            src={p.image}
                            alt={p.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectProduct(p)}
                          className="block text-right font-bold text-slate-950 hover:text-blue-600 transition-colors"
                        >
                          {p.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCompare(p.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-rose-600 hover:underline"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>حذف از مقایسه</span>
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-3 font-medium text-slate-500">دسته‌بندی</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-3 px-3 text-slate-800">
                      {CATEGORY_LABELS[p.category]} · {p.subcategory}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-3 font-medium text-slate-500">قیمت فعلی</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-3 px-3 font-bold text-slate-950 tabular-nums">
                      {formatToman(p.price)} تومان
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-3 font-medium text-slate-500">موجودی</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-3 px-3 tabular-nums">
                      {p.stock > 0 ? `${toPersianDigits(p.stock)} عدد موجود` : 'ناموجود'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-3 font-medium text-slate-500">گارانتی</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-3 px-3 text-slate-700">
                      {p.warranty}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 px-3 font-medium text-slate-500">ویژگی‌ها</td>
                  {compareProducts.map((p) => (
                    <td key={p.id} className="py-3 px-3 text-slate-600 space-y-1">
                      {p.specs.map((s) => (
                        <div key={s.label}>
                          <span className="text-slate-400">{s.label}: </span>
                          <span className="text-slate-800">{s.value}</span>
                        </div>
                      ))}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Wishlist Section */}
      <section className="ds-card p-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Heart className="w-5 h-5 text-rose-600" />
            <h2 className="text-lg font-bold text-slate-950">
              لیست علاقه‌مندی‌ها ({toPersianDigits(wishlistProducts.length)})
            </h2>
          </div>
        </div>

        {wishlistProducts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            لیست علاقه‌مندی‌های شما خالی است.
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            <AnimatePresence>
              {wishlistProducts.map((product) => (
                <motion.div
                  layout
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.18 }}
                  key={product.id}
                  className="group ds-card-interactive flex flex-col justify-between p-4"
                >
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="block w-full aspect-[4/3] rounded-xl overflow-hidden bg-slate-100"
                    >
                      <SafeImage
                        src={product.image}
                        alt={product.title}
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <h3 className="mt-3 text-sm font-semibold text-slate-950 group-hover:text-blue-600 transition-colors line-clamp-2">
                      {product.title}
                    </h3>
                    <p className="mt-1 text-sm font-bold text-slate-900 tabular-nums">
                      {formatToman(product.price)} تومان
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <motion.button
                      whileTap={{ scale: product.stock > 0 ? 0.97 : 1 }}
                      type="button"
                      disabled={product.stock <= 0}
                      onClick={() =>
                        onQuickAdd(product, product.variants[0]?.id ?? 'default')
                      }
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs rounded-xl font-bold transition-colors ${
                        product.stock <= 0
                          ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                          : 'ds-btn-primary'
                      }`}
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{product.stock <= 0 ? 'ناموجود' : 'افزودن به سبد'}</span>
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      type="button"
                      onClick={() => onToggleWishlist(product.id)}
                      className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 transition-colors"
                      aria-label="حذف از علاقه‌مندی"
                    >
                      <Trash2 className="w-4 h-4" />
                    </motion.button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );
}
