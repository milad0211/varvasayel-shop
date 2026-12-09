import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { formatToman, toPersianDigits } from '../utils/format';

interface PasargadBankCardProps {
  cardNumber?: string;
  cardHolder?: string;
  bankName?: string;
  sheba?: string;
  amountToman?: number;
  compact?: boolean;
}

export function PasargadBankCard({
  cardNumber = '',
  cardHolder = 'فروشگاه اینترنتی وروسایل',
  bankName = 'بانک پاسارگاد',
  sheba = '',
  amountToman,
  compact = false,
}: PasargadBankCardProps) {
  const [copied, setCopied] = useState(false);
  const [copiedSheba, setCopiedSheba] = useState(false);

  const cleanDigits = cardNumber
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/\D/g, '')
    .slice(0, 16);

  const paddedGroups = (() => {
    if (!cleanDigits) return ['5022', '••••', '••••', '••••'];
    const g: string[] = [];
    for (let i = 0; i < 16; i += 4) {
      const chunk = cleanDigits.slice(i, i + 4);
      g.push(chunk.padEnd(4, '•'));
    }
    return g;
  })();

  const resolvedBank = bankName.trim() || 'بانک پاسارگاد';
  const resolvedHolder = cardHolder.trim() || 'فروشگاه اینترنتی وروسایل';

  const handleCopyCard = () => {
    if (!cleanDigits) return;
    navigator.clipboard?.writeText(cleanDigits);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleCopySheba = () => {
    if (!sheba.trim()) return;
    navigator.clipboard?.writeText(sheba.trim());
    setCopiedSheba(true);
    window.setTimeout(() => setCopiedSheba(false), 2000);
  };

  return (
    <div className="space-y-2.5 w-full">
      {/* Luxury Bank Pasargad Physical Card Graphic */}
      <div
        onClick={cleanDigits ? handleCopyCard : undefined}
        role={cleanDigits ? 'button' : undefined}
        tabIndex={cleanDigits ? 0 : undefined}
        onKeyDown={(e) => {
          if (cleanDigits && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            handleCopyCard();
          }
        }}
        title={cleanDigits ? 'برای کپی شماره کارت کلیک کنید' : undefined}
        className={`group relative w-full overflow-hidden rounded-[22px] select-none transition-transform duration-300 ${
          cleanDigits ? 'cursor-pointer hover:-translate-y-0.5' : ''
        } ${compact ? 'p-4' : 'p-5 sm:p-6'} text-white shadow-[0_18px_40px_-14px_rgba(17,15,10,0.65)] border border-[#EAB308]/35`}
        style={{
          background:
            'radial-gradient(115% 95% at 15% 10%, rgba(245, 184, 46, 0.28) 0%, rgba(30, 24, 15, 0.94) 48%, #0E0F13 100%)',
        }}
      >
        {/* Subtle Gold Architectural Sheen & Diagonal Guilloché Texture */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-[#F5B82E]/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-20 -left-12 w-56 h-56 rounded-full bg-[#D97706]/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(135deg, #FDE68A 0px, #FDE68A 1px, transparent 1px, transparent 14px)',
          }}
        />
        {/* Golden Top Accent Hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-l from-transparent via-[#F5B82E]/80 to-transparent"
        />

        <div className="relative z-10 flex flex-col justify-between gap-4 sm:gap-5">
          {/* Top Header: Pasargad Golden Emblem + Bank Name + Copy Pill */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {/* Stylized Bank Pasargad Golden Crest SVG */}
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FDE68A] via-[#F5B82E] to-[#B45309] p-[1.5px] shadow-md shrink-0">
                <div className="w-full h-full rounded-[10px] bg-[#16130E] flex items-center justify-center">
                  <svg
                    viewBox="0 0 36 36"
                    className="w-6 h-6"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="pasargadGold" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#FEF08A" />
                        <stop offset="0.5" stopColor="#F5B82E" />
                        <stop offset="1" stopColor="#B45309" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M18 4L31 11.5V24.5L18 32L5 24.5V11.5L18 4Z"
                      stroke="url(#pasargadGold)"
                      strokeWidth="2.2"
                    />
                    <path
                      d="M12 24V15.5L18 11.5L24 15.5V24"
                      stroke="url(#pasargadGold)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M15.5 24V18.5H20.5V24"
                      stroke="url(#pasargadGold)"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle cx="18" cy="8.5" r="1.4" fill="#FEF08A" />
                  </svg>
                </div>
              </div>

              <div className="leading-tight">
                <span className="block text-sm sm:text-base font-black text-[#FEF3C7] tracking-tight">
                  {resolvedBank}
                </span>
                <span
                  dir="ltr"
                  className="block text-[9.5px] font-latin font-bold tracking-[0.2em] text-[#F5B82E]/85 uppercase mt-0.5 text-right"
                >
                  BANK PASARGAD
                </span>
              </div>
            </div>

            {cleanDigits ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCopyCard();
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold border transition-all backdrop-blur-md shrink-0 ${
                  copied
                    ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                    : 'bg-white/10 hover:bg-[#F5B82E]/25 border-white/20 hover:border-[#F5B82E]/60 text-[#FEF3C7]'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>کپی شد ✓</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#F5B82E]" />
                    <span>کپی شماره کارت</span>
                  </>
                )}
              </button>
            ) : (
              <span className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-[10px] font-bold text-amber-200">
                کارت بانکی شتاب
              </span>
            )}
          </div>

          {/* Middle Row: Realistic Gold EMV Smart Chip + Contactless NFC Icon */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              {/* EMV Smart Chip */}
              <div className="w-11 h-8 rounded-lg bg-gradient-to-br from-[#FDE68A] via-[#D99B16] to-[#92400E] p-[1px] shadow-inner">
                <svg viewBox="0 0 44 32" className="w-full h-full rounded-[7px]" fill="none" aria-hidden="true">
                  <rect width="44" height="32" rx="6" fill="url(#chipGrad)" />
                  <defs>
                    <linearGradient id="chipGrad" x1="0" y1="0" x2="44" y2="32" gradientUnits="userSpaceOnUse">
                      <stop stopColor="#FEF08A" />
                      <stop offset="0.5" stopColor="#EAB308" />
                      <stop offset="1" stopColor="#B45309" />
                    </linearGradient>
                  </defs>
                  <path d="M15 0V32M29 0V32M0 11H15M0 21H15M29 11H44M29 21H44M15 16H29" stroke="#78350F" strokeWidth="1.1" strokeOpacity="0.6" />
                </svg>
              </div>
              {/* Contactless Wave Icon */}
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#FDE68A]/70" fill="none" aria-hidden="true">
                <path d="M8.5 16.5a6.5 6.5 0 0 1 0-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M12 19a10 10 0 0 1 0-14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M15.5 21.5a13.5 13.5 0 0 1 0-19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
            <span className="text-[10px] font-latin font-bold tracking-[0.22em] text-amber-200/65 uppercase">
              SHETAB · DEBIT
            </span>
          </div>

          {/* 16-Digit Embossed Card Number (LTR 4x4) */}
          <div
            dir="ltr"
            className={`flex items-center justify-between font-mono-num font-black tracking-[0.12em] text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.6)] ${
              compact ? 'text-base sm:text-lg' : 'text-lg sm:text-[22px]'
            }`}
          >
            {paddedGroups.map((grp, idx) => (
              <span key={idx} className="tabular-nums">
                {grp}
              </span>
            ))}
          </div>

          {/* Bottom Row: Card Holder Name + Official Badge */}
          <div className="flex items-end justify-between gap-3 pt-1 border-t border-white/10">
            <div className="min-w-0">
              <span className="block text-[9.5px] font-bold text-[#F5B82E]/80 uppercase tracking-wider">
                به‌نام صاحب حساب (CARD HOLDER)
              </span>
              <span className="block text-xs sm:text-sm font-black text-white truncate mt-0.5">
                {resolvedHolder}
              </span>
            </div>
            <span className="rounded-lg bg-[#F5B82E]/15 border border-[#F5B82E]/40 px-2.5 py-1 text-[10px] font-black text-[#FDE68A] shrink-0">
              تایید رسمی وروسایل
            </span>
          </div>
        </div>
      </div>

      {/* Exact Payable Amount & Optional Sheba Bar */}
      {(typeof amountToman === 'number' && amountToman > 0) || sheba.trim() ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF9F6] border border-slate-200 px-3.5 py-2.5 text-xs">
          {typeof amountToman === 'number' && amountToman > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-bold">مبلغ دقیق قابل واریز:</span>
              <span className="font-black text-[#0D9488] tabular-nums text-sm">
                {formatToman(amountToman)} تومان
              </span>
            </div>
          )}
          {sheba.trim() && (
            <button
              type="button"
              onClick={handleCopySheba}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 px-2.5 py-1 text-[10.5px] font-mono font-bold text-slate-700 transition-colors"
              title="کلیک برای کپی شماره شبا"
            >
              <span dir="ltr">{toPersianDigits(sheba.trim())}</span>
              {copiedSheba ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3 text-slate-400" />
              )}
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
