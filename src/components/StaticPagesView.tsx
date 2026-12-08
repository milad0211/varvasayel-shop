import {
  ChevronDown,
  Mail,
  MapPin,
  Phone,
  Send,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { FormEvent, useState } from 'react';
import { FAQ_ITEMS } from '../data/initialStoreData';
import { StaticPageId, ThemeConfig } from '../types';
import { formatToman, toPersianDigits } from '../utils/format';

interface StaticPagesViewProps {
  config: ThemeConfig;
  activePage: StaticPageId;
  onSelectPage: (page: StaticPageId) => void;
  onBackToStore: () => void;
}

const PAGE_TABS: { id: StaticPageId; label: string }[] = [
  { id: 'about', label: 'درباره ما' },
  { id: 'contact', label: 'تماس با ما' },
  { id: 'faq', label: 'سوالات متداول' },
  { id: 'shipping', label: 'روش‌های ارسال' },
  { id: 'returns', label: 'شرایط بازگشت کالا' },
  { id: 'privacy', label: 'حریم خصوصی و قوانین' },
];

export function StaticPagesView({
  config,
  activePage,
  onSelectPage,
  onBackToStore,
}: StaticPagesViewProps) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [contactSent, setContactSent] = useState(false);
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [senderMsg, setSenderMsg] = useState('');

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactError(null);
    const cleanName = senderName.trim();
    const asciiPhone = senderPhone
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[^0-9]/g, '');
    const cleanMsg = senderMsg.trim();

    if (cleanName.length < 3) {
      setContactError('لطفاً نام و نام خانوادگی خود را کامل وارد نمایید.');
      return;
    }
    if (!/^09\d{9}$/.test(asciiPhone)) {
      setContactError('لطفاً یک شماره موبایل ۱۱ رقمی معتبر (شروع با ۰۹) وارد نمایید.');
      return;
    }
    if (cleanMsg.length < 6) {
      setContactError('لطفاً متن پیام خود را با جزئیات بیشتری وارد نمایید.');
      return;
    }

    setContactSubmitting(true);
    try {
      const res = await fetch('/api/store.php?action=submit_ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket: {
            subject: `پیام تماس با ما — ${cleanName}`,
            department: 'general',
            customerName: cleanName,
            customerPhone: asciiPhone,
            userMessage: cleanMsg,
            createdAt: new Date().toLocaleDateString('fa-IR'),
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setContactError(data?.error || 'خطا در ثبت پیام پشتیبانی. لطفاً مجدداً تلاش نمایید.');
        return;
      }
      setContactSent(true);
      setSenderName('');
      setSenderPhone('');
      setSenderMsg('');
    } catch {
      setContactError('عدم امکان ارتباط با سرور پشتیبانی. لطفاً اتصال اینترنت خود را بررسی نمایید.');
    } finally {
      setContactSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 pb-24 md:pb-14">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 rounded-2xl border border-[#E2E8F0] bg-white p-1.5 shadow-2xs">
            {PAGE_TABS.map((tab) => {
              const active = activePage === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectPage(tab.id)}
                  className={`relative rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="static-page-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl bg-[#6D28D9] shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToStore}
          className="text-xs font-extrabold text-[#6D28D9] hover:underline"
        >
          بازگشت به صفحه اصلی
        </button>
      </div>

      <div className="ds-card p-6 sm:p-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={activePage}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
          >
            {activePage === 'about' && (
              <div className="space-y-4 max-w-3xl">
                <h1 className="text-2xl font-black text-[#141229]">
                  درباره فروشگاه اینترنتی {config.storeName}
                </h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  فروشگاه اینترنتی <strong>{config.storeName} (Varvasayel)</strong> با تمرکز بر عرضه مستقیم
                  لوازم جانبی دیجیتال، تجهیزات کاربردی منزل و آشپزخانه، لوازم شخصی و سلامت،
                  پوشاک فصلی، تجهیزات کمپینگ و لوازم جانبی خودرو فعالیت می‌کند.
                </p>
                <p className="text-sm leading-relaxed text-slate-600">
                  هدف ما ارائه مشخصات فنی شفاف، قیمت‌گذاری رقابتی، تضمین اصالت کالا و فراهم کردن خرید آنلاین آسان و امن از طریق درگاه بانکی شاپرک است.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
                  <div className="rounded-2xl bg-[#FAF9FF] border border-[#EDE9FE] p-4">
                    <p className="text-base font-black text-[#1E1B4B]">۶ دپارتمان تخصصی</p>
                    <p className="mt-1 text-xs text-slate-500">تنوع کامل کالاهای کاربردی و دیجیتال</p>
                  </div>
                  <div className="rounded-2xl bg-[#F0FDFA] border border-[#CCFBF1] p-4">
                    <p className="text-base font-black text-[#1E1B4B]">۷ روز ضمانت بازگشت</p>
                    <p className="mt-1 text-xs text-slate-500">تضمین سلامت فیزیکی و تطابق مشخصات</p>
                  </div>
                  <div className="rounded-2xl bg-[#FEF3C7]/50 border border-[#FDE68A] p-4">
                    <p className="text-base font-black text-[#1E1B4B]">ارسال سریع سراسری</p>
                    <p className="mt-1 text-xs text-slate-500">پست پیشتاز و تیپاکس به کل کشور</p>
                  </div>
                </div>
              </div>
            )}

            {activePage === 'contact' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
                <div className="md:col-span-5 space-y-4">
                  <h1 className="text-2xl font-black text-[#141229]">تماس با پشتیبانی {config.storeName}</h1>
                  <p className="text-xs leading-relaxed text-slate-500">
                    تیم پشتیبانی پیش و پس از خرید همه‌روزه پاسخگوی سوالات شما درباره مشخصات
                    محصولات و وضعیت سفارش‌هاست.
                  </p>

                  <div className="space-y-3 pt-2 text-xs text-slate-700">
                    <div className="flex items-start gap-2.5">
                      <MapPin className="w-4 h-4 text-[#6D28D9] shrink-0 mt-0.5" />
                      <span>{config.storeAddress}</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Phone className="w-4 h-4 text-[#6D28D9] shrink-0" />
                      <a
                        href={`tel:${config.supportPhone.replace(/[^0-9]/g, '')}`}
                        className="font-mono-num font-extrabold text-[#4338CA] hover:underline"
                        dir="ltr"
                      >
                        {toPersianDigits(config.supportPhone)}
                      </a>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Mail className="w-4 h-4 text-[#6D28D9] shrink-0" />
                      <span className="font-latin">{config.supportEmail}</span>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-7">
                  {contactSent ? (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center"
                    >
                      <p className="text-sm font-black text-emerald-900">
                        پیام شما با موفقیت ثبت شد
                      </p>
                      <p className="mt-1.5 text-xs text-emerald-700 leading-relaxed">
                        کارشناسان پشتیبانی {config.storeName} در سریع‌ترین زمان ممکن با شماره شما تماس خواهند گرفت.
                      </p>
                      <button
                        type="button"
                        onClick={() => setContactSent(false)}
                        className="mt-4 rounded-xl bg-[#1E1B4B] px-4 py-2 text-xs font-bold text-white hover:bg-[#312E81] transition-colors"
                      >
                        ارسال پیام جدید
                      </button>
                    </motion.div>
                  ) : (
                    <form noValidate onSubmit={handleContactSubmit} className="space-y-3.5">
                      {contactError && (
                        <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-700">
                          • {contactError}
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          required
                          value={senderName}
                          onChange={(e) => {
                            setSenderName(e.target.value);
                            setContactError(null);
                          }}
                          placeholder="نام و نام خانوادگی شما *"
                          className="ds-input px-3.5 py-2.5 text-sm"
                        />
                        <input
                          type="tel"
                          required
                          dir="ltr"
                          value={senderPhone}
                          onChange={(e) => {
                            setSenderPhone(e.target.value);
                            setContactError(null);
                          }}
                          placeholder="09123456789 *"
                          className="ds-input px-3.5 py-2.5 text-sm font-mono-num text-left"
                        />
                      </div>
                      <textarea
                        rows={4}
                        required
                        value={senderMsg}
                        onChange={(e) => {
                          setSenderMsg(e.target.value);
                          setContactError(null);
                        }}
                        placeholder="متن پیام یا کد پیگیری سفارش..."
                        className="ds-input w-full px-3.5 py-2.5 text-sm"
                      />
                      <motion.button
                        whileTap={{ scale: 0.98 }}
                        type="submit"
                        disabled={contactSubmitting}
                        className="ds-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm disabled:opacity-60"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {contactSubmitting ? 'در حال ارسال پیام...' : 'ارسال پیام به پشتیبانی'}
                        </span>
                      </motion.button>
                    </form>
                  )}
                </div>
              </div>
            )}

            {activePage === 'faq' && (
              <div className="max-w-3xl space-y-4">
                <h1 className="text-2xl font-black text-[#141229]">سوالات متداول مشتریان</h1>
                <div className="divide-y divide-slate-200 border-t border-slate-200">
                  {FAQ_ITEMS.map((item, idx) => {
                    const open = openFaqIndex === idx;
                    return (
                      <div key={item.q} className="py-3.5">
                        <button
                          type="button"
                          onClick={() => setOpenFaqIndex(open ? null : idx)}
                          className="w-full flex items-center justify-between gap-4 text-right text-sm font-extrabold text-slate-900 hover:text-[#6D28D9] transition-colors"
                        >
                          <span>{item.q}</span>
                          <ChevronDown
                            className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${
                              open ? 'rotate-180 text-[#6D28D9]' : ''
                            }`}
                          />
                        </button>
                        <AnimatePresence initial={false}>
                          {open && (
                            <motion.div
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                              className="overflow-hidden"
                            >
                              <p className="pt-2.5 text-xs sm:text-sm leading-relaxed text-slate-600">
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
            )}

            {activePage === 'shipping' && (
              <div className="max-w-3xl space-y-4">
                <h1 className="text-2xl font-black text-[#141229]">روش‌ها و زمان‌بندی ارسال</h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  تمامی سفارش‌های تاییدشده در سریع‌ترین زمان بسته‌بندی شده و از طریق پست پیشتاز
                  یا تیپاکس به سراسر کشور ارسال می‌شوند. کد رهگیری مرسوله پس از تحویل به شرکت
                  حمل‌ونقل در بخش «پیگیری سفارش» قابل مشاهده است.
                </p>
                <ul className="list-disc pr-5 space-y-2 text-sm text-slate-700">
                  <li>
                    ارسال رایگان برای سبدهای خرید بالای {formatToman(config.freeShippingThreshold)} تومان
                  </li>
                  <li>بسته‌بندی ایمن و ضدضربه برای کالاهای شکستنی و دیجیتال</li>
                  <li>تحویل سفارش به پست پیشتاز و تیپاکس در کمتر از ۲۴ ساعت کاری</li>
                </ul>
              </div>
            )}

            {activePage === 'returns' && (
              <div className="max-w-3xl space-y-4">
                <h1 className="text-2xl font-black text-[#141229]">شرایط بازگشت و تعویض کالا</h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  رضایت کامل مشتری اولویت ماست. در صورت وجود هرگونه مغایرت فنی، آسیب‌دیدگی در
                  حمل‌ونقل یا نیاز به تعویض سایز پوشاک، تا ۷ روز کاری پس از تحویل می‌توانید
                  درخواست خود را از طریق پشتیبانی ثبت کنید.
                </p>
                <ul className="list-disc pr-5 space-y-2 text-sm text-slate-700">
                  <li>کالا باید در بسته‌بندی اصلی و بدون آسیب فیزیکی ناشی از استفاده نادرست باشد.</li>
                  <li>در محصولات بهداشتی و شخصی، پلمپ بهداشتی نباید باز شده باشد.</li>
                  <li>وجه سفارش مرجوع‌شده حداکثر ظرف ۴۸ ساعت به حساب خریدار عودت داده می‌شود.</li>
                </ul>
              </div>
            )}

            {activePage === 'privacy' && (
              <div className="max-w-3xl space-y-4">
                <h1 className="text-2xl font-black text-[#141229]">سیاست حفظ حریم خصوصی و قوانین</h1>
                <p className="text-sm leading-relaxed text-slate-600">
                  اطلاعات تماس، نشانی پستی و سوابق سفارش مشتریان در فروشگاه اینترنتی {config.storeName} صرفاً جهت پردازش سفارش، صدور
                  فاکتور و ارسال مرسوله نگهداری می‌شود و تحت هیچ شرایطی در اختیار اشخاص ثالث
                  قرار نمی‌گیرد. تمامی پرداخت‌های بانکی از طریق درگاه‌های رسمی و رمزنگاری‌شده شبکه شاپرک انجام می‌شود.
                </p>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
