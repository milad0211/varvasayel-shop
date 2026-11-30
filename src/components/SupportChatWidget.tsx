import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Headphones,
  MessageCircle,
  Phone,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ThemeConfig } from '../types';
import { toPersianDigits } from '../utils/format';

interface SupportChatWidgetProps {
  config: ThemeConfig;
}

export const SupportChatWidget: React.FC<SupportChatWidgetProps> = ({ config }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const supportPhoneClean = (config.supportPhone || '0920-600-5373').replace(/[^0-9]/g, '');
  const supportPhoneIntl = supportPhoneClean.replace(/^0/, '98');
  const supportPhoneDisplay = toPersianDigits(config.supportPhone || '0920-600-5373');

  const handleCopyPhone = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    navigator.clipboard.writeText(supportPhoneClean);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  };

  return (
    <div
      className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 flex flex-col items-end"
      dir="rtl"
    >
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="mb-3.5 w-[335px] sm:w-[365px] rounded-[28px] bg-white/98 backdrop-blur-xl shadow-[0_26px_65px_-15px_rgba(30,27,75,0.24)] border border-[#E6E4F0] overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-l from-[#312E81] via-[#5B21B6] to-[#7C3AED] px-5 py-4.5 text-white relative overflow-hidden">
              <div className="absolute -left-10 -top-10 w-32 h-32 rounded-full bg-white/10 blur-2xl pointer-events-none" />
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <Headphones className="w-5 h-5 text-[#A7F3D0]" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-[#34D399] ring-4 ring-[#34D399]/25" />
                      <h3 className="text-[15px] font-black tracking-tight">
                        پشتیبانی فروشگاه {config.storeName}
                      </h3>
                    </div>
                    <p className="text-[11.5px] text-white/85 font-medium mt-0.5">
                      سؤالی دارید؟ از طریق کانال‌های زیر با ما در ارتباط باشید
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="بستن پنجره پشتیبانی"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 5 Clean Support Items */}
            <div className="p-4 bg-[#FAF9F6] space-y-2.5">
              {/* 1. Rubika */}
              <a
                href={`https://rubika.ir/${supportPhoneClean}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between p-3 rounded-2xl bg-white border border-[#E8E6F2] hover:border-[#8B5CF6]/50 hover:shadow-md transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-[#6D28D9] via-[#9333EA] to-[#EC4899] flex items-center justify-center text-white shadow-xs">
                      <Sparkles className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div>
                    <div className="text-[13.5px] font-black text-[#1E1B4B] group-hover:text-[#6D28D9] transition-colors">
                      روبیکا
                    </div>
                    <div className="text-[11px] font-medium text-[#64748B] mt-0.5">
                      ما در اولین فرصت پاسخ می‌دهیم
                    </div>
                  </div>
                </div>
                <span className="w-8 h-8 rounded-xl bg-[#F8FAFC] group-hover:bg-[#EDE9FE] flex items-center justify-center text-[#94A3B8] group-hover:text-[#6D28D9] transition-all">
                  <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </a>

              {/* 2. Telegram */}
              <a
                href={`https://t.me/+${supportPhoneIntl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between p-3 rounded-2xl bg-white border border-[#E8E6F2] hover:border-[#38BDF8]/60 hover:shadow-md transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#F0F9FF] border border-[#BAE6FD]/70 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#0284C7] to-[#38BDF8] flex items-center justify-center text-white shadow-xs">
                      <Send className="w-3.5 h-3.5 -translate-x-0.5 translate-y-0.5" />
                    </div>
                  </div>
                  <div>
                    <div className="text-[13.5px] font-black text-[#1E1B4B] group-hover:text-[#0284C7] transition-colors">
                      تلگرام
                    </div>
                    <div className="text-[11px] font-medium text-[#64748B] mt-0.5">
                      ما در اولین فرصت پاسخ می‌دهیم
                    </div>
                  </div>
                </div>
                <span className="w-8 h-8 rounded-xl bg-[#F8FAFC] group-hover:bg-[#E0F2FE] flex items-center justify-center text-[#94A3B8] group-hover:text-[#0284C7] transition-all">
                  <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </a>

              {/* 3. WhatsApp */}
              <a
                href={`https://wa.me/${supportPhoneIntl}`}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-center justify-between p-3 rounded-2xl bg-white border border-[#E8E6F2] hover:border-[#10B981]/50 hover:shadow-md transition-all"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#ECFDF5] border border-[#A7F3D0]/70 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#059669] to-[#22C55E] flex items-center justify-center text-white shadow-xs">
                      <MessageCircle className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div>
                    <div className="text-[13.5px] font-black text-[#1E1B4B] group-hover:text-[#059669] transition-colors">
                      واتس‌اپ
                    </div>
                    <div className="text-[11px] font-medium text-[#64748B] mt-0.5">
                      ما در اولین فرصت پاسخ می‌دهیم
                    </div>
                  </div>
                </div>
                <span className="w-8 h-8 rounded-xl bg-[#F8FAFC] group-hover:bg-[#DCFCE7] flex items-center justify-center text-[#94A3B8] group-hover:text-[#059669] transition-all">
                  <ArrowLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </a>

              {/* 4. Direct Phone Call */}
              <div className="group flex items-center justify-between p-3 rounded-2xl bg-white border border-[#E8E6F2] hover:border-[#6D28D9]/45 hover:shadow-md transition-all">
                <a
                  href={`tel:${supportPhoneClean}`}
                  className="flex items-center gap-3 flex-1"
                >
                  <div className="w-11 h-11 rounded-2xl bg-[#F3E8FF] border border-[#DDD6FE] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <div className="w-7 h-7 rounded-full bg-[#312E81] flex items-center justify-center text-white shadow-xs">
                      <Phone className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div>
                    <div className="text-[13.5px] font-black text-[#1E1B4B] group-hover:text-[#6D28D9] transition-colors">
                      تماس تلفنی
                    </div>
                    <div
                      className="text-[12.5px] font-black text-[#4338CA] mt-0.5 tracking-wide font-mono-num"
                      dir="ltr"
                    >
                      {supportPhoneDisplay}
                    </div>
                  </div>
                </a>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyPhone}
                    title="کپی شماره پشتیبانی"
                    className="px-2.5 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-[#EDE9FE] text-[#4338CA] text-[11px] font-bold flex items-center gap-1 transition-colors border border-[#E2E8F0]"
                  >
                    {copiedPhone ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>کپی</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`tel:${supportPhoneClean}`}
                    aria-label="برقراری تماس"
                    className="w-8 h-8 rounded-xl bg-[#F8FAFC] hover:bg-[#6D28D9] text-[#64748B] hover:text-white flex items-center justify-center transition-colors"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </a>
                </div>
              </div>

              {/* 5. Working Hours */}
              <div className="p-3.5 rounded-2xl bg-white/90 border border-[#E8E6F2] flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#FFF1F2] border border-[#FECDD3]/60 flex items-center justify-center text-[#E11D48] shrink-0">
                  <Clock className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-[12.5px] font-black text-[#1E1B4B]">
                    ساعات پاسخگویی
                  </div>
                  <p className="text-[11px] text-[#64748B] font-medium leading-5 mt-0.5">
                    شنبه تا پنجشنبه ۹ تا ۱۸. پیام‌ها خارج از ساعت کاری، روز بعد پاسخ داده می‌شوند.
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Clean Floating Trigger Button */}
      <motion.button
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.95 }}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-label={isOpen ? 'بستن پنجره پشتیبانی' : 'ارتباط با پشتیبانی'}
        className="group relative flex items-center gap-2.5 rounded-full p-1.5 sm:pr-4 bg-gradient-to-l from-[#312E81] via-[#5B21B6] to-[#6D28D9] text-white shadow-[0_14px_34px_-6px_rgba(91,33,182,0.5)] hover:shadow-[0_18px_40px_-6px_rgba(91,33,182,0.68)] transition-all duration-200 cursor-pointer border border-white/20"
      >
        <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-[#10B981] border-2 border-white shadow-xs" />

        <div className="hidden sm:flex flex-col items-start text-right pl-1">
          <span className="text-[12px] font-black leading-tight">
            پشتیبانی {config.storeName}
          </span>
          <span className="text-[10.5px] text-white/85 font-bold font-mono-num" dir="ltr">
            {supportPhoneDisplay}
          </span>
        </div>

        <div className="w-11 h-11 rounded-full bg-white/15 backdrop-blur-xs flex items-center justify-center border border-white/25">
          {isOpen ? (
            <X className="w-5 h-5 text-white transition-transform duration-200" />
          ) : (
            <Headphones className="w-5 h-5 text-white transition-transform duration-200 group-hover:scale-110" />
          )}
        </div>
      </motion.button>
    </div>
  );
};
