import { ArrowLeft, ExternalLink, ShieldCheck } from 'lucide-react';
import React from 'react';
import { CATEGORIES_META } from '../data/initialStoreData';
import { CategoryId, StaticPageId, ThemeConfig } from '../types';
import { toPersianDigits } from '../utils/format';
import {
  getCategoryHref,
  getStaticPageHref,
  shouldHandleSpaClick,
} from '../utils/urlRouter';
import { VarvasayelBrandLogo } from './VarvasayelBrandLogo';

interface GlobalFooterProps {
  config: ThemeConfig;
  onBrowseCategory: (cat: CategoryId) => void;
  onOpenTracking: () => void;
  onOpenBlog: (postId?: string) => void;
  onOpenPage: (page: StaticPageId) => void;
}

const OFFICIAL_ENAMAD_HTML = `<a referrerpolicy='origin' target='_blank' href='https://trustseal.enamad.ir/?id=8760812&Code=XC53BzsXnR1feGk1vVEhq5012RWyads1'><img referrerpolicy='origin' src='https://trustseal.enamad.ir/logo.aspx?id=8760812&Code=XC53BzsXnR1feGk1vVEhq5012RWyads1' alt='نماد اعتماد الکترونیکی فروشگاه وروسایل' style='cursor:pointer' code='XC53BzsXnR1feGk1vVEhq5012RWyads1'></a>`;

export const GlobalFooter: React.FC<GlobalFooterProps> = ({
  config,
  onBrowseCategory,
  onOpenTracking,
  onOpenBlog,
  onOpenPage,
}) => {
  return (
    <footer className="mt-12 bg-gradient-to-b from-[#FAF9F6] via-[#EDE9FE]/65 to-[#CCFBF1]/75 pt-12 pb-24 md:pb-8 overflow-hidden border-t border-[#DDD6FE]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 pb-10">
          {/* Brand Summary */}
          <div className="sm:col-span-2 lg:col-span-3 space-y-3">
            <VarvasayelBrandLogo
              storeName={config.storeName}
              size="lg"
              theme="light"
              showSubtitle={true}
              subtitleText="خانه هوشمند، دیجیتال و اکسسوری"
              showDomainBadge={true}
            />
            <p className="text-xs leading-relaxed text-slate-600 max-w-xs">
              {config.tagline}. خرید مطمئن با ضمانت ۷ روزه بازگشت و تسویه امن درگاه رسمی شاپرک.
            </p>
            <a
              href="/shop/all"
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onBrowseCategory('all');
                }
              }}
              className="ds-btn-dark-pill inline-flex items-center gap-2 px-5 py-2.5 text-xs cursor-pointer"
            >
              <span>مشاهده تخفیف‌های امروز</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* Categories */}
          <div className="lg:col-span-2">
            <p className="text-xs font-extrabold text-[#1E1B4B] mb-3">
              دسته‌بندی‌های فروشگاه
            </p>
            <ul className="space-y-2 text-xs text-slate-700">
              {CATEGORIES_META.map((cat) => (
                <li key={cat.id}>
                  <a
                    href={getCategoryHref(cat.id)}
                    onClick={(e) => {
                      if (shouldHandleSpaClick(e)) {
                        e.preventDefault();
                        onBrowseCategory(cat.id);
                      }
                    }}
                    className="hover:text-[#6D28D9] transition-colors font-medium cursor-pointer"
                  >
                    {cat.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Customer Services */}
          <div className="lg:col-span-2">
            <p className="text-xs font-extrabold text-[#1E1B4B] mb-3">خدمات مشتریان</p>
            <ul className="space-y-2 text-xs text-slate-700 font-medium">
              <li>
                <button
                  type="button"
                  onClick={onOpenTracking}
                  className="hover:text-[#6D28D9] cursor-pointer text-right"
                >
                  حساب کاربری و سفارش‌ها
                </button>
              </li>
              <li>
                <a
                  href="/blog"
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onOpenBlog();
                    }
                  }}
                  className="hover:text-[#6D28D9] cursor-pointer"
                >
                  مجله و راهنمای خرید
                </a>
              </li>
              <li>
                <a
                  href={getStaticPageHref('faq')}
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onOpenPage('faq');
                    }
                  }}
                  className="hover:text-[#6D28D9] cursor-pointer"
                >
                  سوالات متداول
                </a>
              </li>
              <li>
                <a
                  href={getStaticPageHref('shipping')}
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onOpenPage('shipping');
                    }
                  }}
                  className="hover:text-[#6D28D9] cursor-pointer"
                >
                  روش‌های ارسال
                </a>
              </li>
              <li>
                <a
                  href={getStaticPageHref('returns')}
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onOpenPage('returns');
                    }
                  }}
                  className="hover:text-[#6D28D9] cursor-pointer"
                >
                  شرایط بازگشت کالا
                </a>
              </li>
              <li>
                <a
                  href={getStaticPageHref('privacy')}
                  onClick={(e) => {
                    if (shouldHandleSpaClick(e)) {
                      e.preventDefault();
                      onOpenPage('privacy');
                    }
                  }}
                  className="hover:text-[#6D28D9] cursor-pointer"
                >
                  قوانین و حریم خصوصی
                </a>
              </li>
            </ul>
          </div>

          {/* Contact Info */}
          <div className="lg:col-span-2">
            <p className="text-xs font-extrabold text-[#1E1B4B] mb-3">
              ارتباط مستقیم و پشتیبانی
            </p>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              <li>{config.storeAddress}</li>
              <li>
                <a
                  href={`tel:${config.supportPhone.replace(/[^0-9]/g, '')}`}
                  className="font-mono-num font-bold text-[#4338CA] hover:underline"
                >
                  پشتیبانی: {toPersianDigits(config.supportPhone)}
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${config.supportEmail}`}
                  className="font-latin hover:text-[#6D28D9] hover:underline"
                >
                  {config.supportEmail}
                </a>
              </li>
            </ul>
          </div>

          {/* Official Trust Seals (eNamad + Shaparak Zibal IPG) */}
          <div className="sm:col-span-2 lg:col-span-3 flex flex-col items-start lg:items-end">
            <p className="text-xs font-extrabold text-[#1E1B4B] mb-3">
              مجوزها و پرداخت امن
            </p>

            <div className="flex items-center justify-start lg:justify-end gap-2.5 w-full">
              {/* eNamad Seal Box */}
              <div className="relative rounded-2xl bg-white border-2 border-[#C4B5FD] p-2 shadow-sm flex flex-col items-center justify-center w-[112px] min-h-[140px] shrink-0 overflow-hidden group hover:border-[#6D28D9] transition-colors">
                <div
                  aria-hidden="true"
                  className="pointer-events-none flex flex-col items-center justify-center text-center space-y-1 px-1"
                >
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-[#1E3A8A] to-[#1D4ED8] text-white flex flex-col items-center justify-center shadow-xs">
                    <span className="font-latin font-black text-xs leading-none tracking-tight">
                      e
                    </span>
                    <span className="text-[6px] font-extrabold leading-none mt-0.5">
                      NAMAD
                    </span>
                  </div>
                  <span className="text-[9.5px] font-black text-[#1E1B4B] block leading-tight">
                    نماد اعتماد
                  </span>
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 border border-emerald-200 px-1 py-0.5 text-[8px] font-extrabold text-emerald-700">
                    <ShieldCheck className="w-2.5 h-2.5 text-emerald-600" />
                    <span>۸۷۶۰۸۱۲</span>
                  </span>
                </div>
                <div
                  className="mt-1 flex items-center justify-center z-10"
                  dangerouslySetInnerHTML={{
                    __html: OFFICIAL_ENAMAD_HTML,
                  }}
                />
              </div>

              {/* Shaparak / Zibal Official IPG Seal Box */}
              <div className="rounded-2xl bg-white border-2 border-[#A7F3D0] p-2 shadow-sm flex flex-col items-center justify-center text-center w-[112px] min-h-[140px] shrink-0 space-y-1 hover:border-emerald-600 transition-colors">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-emerald-600 to-teal-700 text-white flex items-center justify-center shadow-xs">
                  <ShieldCheck className="w-4.5 h-4.5 text-white" />
                </div>
                <div>
                  <span className="text-[9.5px] font-black text-[#1E1B4B] block leading-tight">
                    پرداخت امن شاپرک
                  </span>
                  <span className="text-[8px] text-slate-500 font-bold block mt-0.5">
                    درگاه زیبال (Zibal)
                  </span>
                </div>
                <span className="rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[8px] font-black">
                  تضمین تسویه
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar + Web Prime Agency Credit */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-[#1E1B4B]/10 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/shop/all"
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onBrowseCategory('all');
                }
              }}
              className="rounded-full border border-[#1E1B4B]/20 bg-white/80 px-3.5 py-1 font-bold text-[#1E1B4B] hover:border-[#6D28D9] hover:text-[#6D28D9] transition-colors cursor-pointer"
            >
              فروشگاه
            </a>
            <a
              href="/blog"
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onOpenBlog();
                }
              }}
              className="px-2.5 py-1 hover:text-[#6D28D9] font-semibold cursor-pointer"
            >
              مجله تخصصی
            </a>
            <a
              href={getStaticPageHref('about')}
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onOpenPage('about');
                }
              }}
              className="px-2.5 py-1 hover:text-[#6D28D9] cursor-pointer"
            >
              درباره ما
            </a>
            <a
              href={getStaticPageHref('contact')}
              onClick={(e) => {
                if (shouldHandleSpaClick(e)) {
                  e.preventDefault();
                  onOpenPage('contact');
                }
              }}
              className="px-2.5 py-1 hover:text-[#6D28D9] cursor-pointer"
            >
              تماس با ما
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-slate-600">
            <span>
              © ۱۴۰۵ تمامی حقوق برای فروشگاه اینترنتی {config.storeName} محفوظ است.
            </span>
            <span className="hidden sm:inline text-slate-300">|</span>
            <a
              href="https://webprime-landing.vercel.app"
              target="_blank"
              rel="noopener noreferrer"
              data-site-credit="webprime"
              className="group inline-flex items-center gap-1.5 rounded-full bg-white/90 hover:bg-[#1E1B4B] text-[#1E1B4B] hover:text-white border border-[#C4B5FD] px-3.5 py-1 font-extrabold transition-all shadow-2xs"
            >
              <span>طراحی و توسعه توسط</span>
              <span className="font-latin font-black text-[#6D28D9] group-hover:text-white transition-colors">
                Web Prime
              </span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
};
