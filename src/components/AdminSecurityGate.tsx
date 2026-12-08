import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { FormEvent, useEffect, useState } from 'react';
import { toPersianDigits } from '../utils/format';
import { sanitizeUserText } from '../utils/productSocialProof';

export interface AdminCredentials {
  username: string;
  passwordHash: string;
  securityPin: string;
}

const ADMIN_LOCKOUT_STORAGE_KEY = 'varvasayel_admin_lockout_v3';
const ADMIN_SESSION_STORAGE_KEY = 'varvasayel_admin_session_v2';

function toAsciiDigits(raw: string): string {
  const map: Record<string, string> = {
    '۰': '0',
    '۱': '1',
    '۲': '2',
    '۳': '3',
    '۴': '4',
    '۵': '5',
    '۶': '6',
    '۷': '7',
    '۸': '8',
    '۹': '9',
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
  };
  return (raw || '')
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('');
}



function readAdminSessionData(): {
  expiresAt: number;
  verified: boolean;
  token?: string;
  csrfToken?: string;
  username?: string;
} | null {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      expiresAt: number;
      verified: boolean;
      token?: string;
      csrfToken?: string;
      username?: string;
    };
    if (!parsed.verified || Date.now() > parsed.expiresAt) {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getAdminSessionToken(): string {
  return readAdminSessionData()?.token || '';
}

export function getAdminCsrfToken(): string {
  return readAdminSessionData()?.csrfToken || '';
}

export function getAdminAuthHeaders(): Record<string, string> {
  const session = readAdminSessionData();
  const headers: Record<string, string> = {};
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }
  if (session?.csrfToken) {
    headers['X-CSRF-Token'] = session.csrfToken;
  }
  return headers;
}

export function isAdminSessionActive(): boolean {
  return Boolean(getAdminSessionToken());
}

export function startAdminSession(
  token: string,
  username = 'admin',
  csrfToken = '',
  expiresAt?: number
): void {
  try {
    window.sessionStorage.setItem(
      ADMIN_SESSION_STORAGE_KEY,
      JSON.stringify({
        verified: true,
        username,
        token,
        csrfToken,
        expiresAt:
          typeof expiresAt === 'number' && expiresAt > Date.now()
            ? expiresAt
            : Date.now() + 8 * 60 * 60 * 1000,
      })
    );
  } catch {
    // ignore
  }
}

export function clearAdminSession(): void {
  const headers = getAdminAuthHeaders();
  const token = getAdminSessionToken();
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && token) {
    fetch('/api/store.php?action=admin_logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
      body: JSON.stringify({ token }),
    }).catch(() => {
      // Ignore network errors during logout
    });
  }
}

export function loadAdminCredentials(): AdminCredentials {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as { username?: string }) : null;
    return {
      username: parsed?.username || 'admin',
      passwordHash: '',
      securityPin: '',
    };
  } catch {
    return {
      username: 'admin',
      passwordHash: '',
      securityPin: '',
    };
  }
}

export async function saveAdminCredentials(creds: AdminCredentials): Promise<boolean> {
  try {
    const token = getAdminSessionToken();
    const res = await fetch('/api/store.php?action=admin_update_credentials', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders(),
      },
      body: JSON.stringify({
        username: toAsciiDigits(creds.username).trim(),
        newPassword: toAsciiDigits(creds.passwordHash).trim(),
        newPin: toAsciiDigits(creds.securityPin).trim(),
        token,
      }),
    });
    const data = await res.json().catch(() => null);
    if (data?.ok && data?.token) {
      startAdminSession(
        String(data.token),
        creds.username,
        String(data.csrfToken || ''),
        typeof data.expiresAt === 'number' ? data.expiresAt : undefined
      );
      return true;
    }
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

interface AdminSecurityGateProps {
  storeName: string;
  onAuthenticated: () => void;
  onExitToStore: () => void;
}

export const AdminSecurityGate: React.FC<AdminSecurityGateProps> = ({
  storeName,
  onAuthenticated,
  onExitToStore,
}) => {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [securityPin, setSecurityPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState<number>(0);
  const [lockoutUntil, setLockoutUntil] = useState<number>(0);
  const [remainingLockSeconds, setRemainingLockSeconds] = useState<number>(0);

  useEffect(() => {
    try {
      // Clear any stale v2 lockout state from older hash mismatch
      window.localStorage.removeItem('varvasayel_admin_lockout_v2');
      const raw = window.localStorage.getItem(ADMIN_LOCKOUT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { attempts: number; lockoutUntil: number };
        setFailedAttempts(parsed.attempts || 0);
        setLockoutUntil(parsed.lockoutUntil || 0);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!lockoutUntil) return;
    const tick = () => {
      const diff = Math.max(0, Math.ceil((lockoutUntil - Date.now()) / 1000));
      setRemainingLockSeconds(diff);
      if (diff <= 0) {
        setLockoutUntil(0);
        setFailedAttempts(0);
        try {
          window.localStorage.removeItem(ADMIN_LOCKOUT_STORAGE_KEY);
        } catch {
          // ignore
        }
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutUntil]);

  const isLockedOut = lockoutUntil > Date.now();

  const recordFailedAttempt = (serverMsg?: string) => {
    const nextAttempts = failedAttempts + 1;
    setFailedAttempts(nextAttempts);

    if (nextAttempts >= 5) {
      const until = Date.now() + 15 * 60 * 1000;
      setLockoutUntil(until);
      try {
        window.localStorage.setItem(
          ADMIN_LOCKOUT_STORAGE_KEY,
          JSON.stringify({ attempts: nextAttempts, lockoutUntil: until })
        );
      } catch {
        // ignore
      }
      setErrorMsg(
        'به دلیل ۵ تلاش ناموفق متوالی، دروازه امنیتی مدیریت به مدت ۱۵ دقیقه قفل شد.'
      );
    } else {
      try {
        window.localStorage.setItem(
          ADMIN_LOCKOUT_STORAGE_KEY,
          JSON.stringify({ attempts: nextAttempts, lockoutUntil: 0 })
        );
      } catch {
        // ignore
      }
      setErrorMsg(
        serverMsg ||
          `اطلاعات امنیتی واردشده صحیح نیست. (${toPersianDigits(
            5 - nextAttempts
          )} تلاش دیگر باقی مانده است)`
      );
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isVerifying) return;

    const cleanUser = toAsciiDigits(sanitizeUserText(username, 50)).trim();
    const cleanPass = toAsciiDigits(password).trim();
    const cleanPin = toAsciiDigits(sanitizeUserText(securityPin, 10)).trim();

    if (!cleanUser || !cleanPass || !cleanPin) {
      setErrorMsg('لطفاً نام کاربری، رمز عبور و پین امنیتی مدیر را به صورت کامل وارد نمایید.');
      return;
    }

    setIsVerifying(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/store.php?action=admin_login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: cleanUser,
          password: cleanPass,
          pin: cleanPin,
        }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.ok && data?.token) {
        try {
          window.localStorage.removeItem(ADMIN_LOCKOUT_STORAGE_KEY);
          window.localStorage.removeItem('varvasayel_admin_lockout_v2');
        } catch {
          // ignore
        }
        startAdminSession(
          String(data.token),
          cleanUser,
          String(data.csrfToken || ''),
          typeof data.expiresAt === 'number' ? data.expiresAt : undefined
        );
        onAuthenticated();
        return;
      }

      if (res.status === 401 || res.status === 403 || (data && data.ok === false)) {
        recordFailedAttempt(data?.error);
        return;
      }

      recordFailedAttempt();
    } catch {
      recordFailedAttempt('خطا در برقراری ارتباط امن با سرور احراز هویت.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F0D26] text-white flex flex-col justify-center items-center px-4 py-12 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 rounded-full bg-[#6D28D9]/25 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-32 -left-32 w-96 h-96 rounded-full bg-[#0D9488]/20 blur-3xl"
      />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="relative z-10 w-full max-w-md rounded-[32px] bg-[#171436]/95 border border-white/15 p-6 sm:p-8 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.7)] space-y-6"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-5">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-[#1E1B4B] via-[#6D28D9] to-[#C4B5FD] p-[1.5px] flex items-center justify-center shadow-lg shrink-0 overflow-hidden">
              <img
                src="/assets/images/varvasayel_luxury_logo_1795549406078.jpg"
                alt={storeName}
                referrerPolicy="no-referrer"
                className="w-full h-full rounded-[14px] object-cover scale-[1.08] bg-[#0F0D26]"
              />
            </div>
            <div>
              <span className="inline-block text-[10.5px] font-extrabold text-[#A7F3D0] tracking-wide">
                SERVER-VERIFIED ADMIN PORTAL · SSL
              </span>
              <h1 className="text-base sm:text-lg font-black text-white mt-0.5">
                دروازه امنیتی مدیریت {storeName}
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToStore}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-1.5 text-[11px] font-bold text-slate-200 transition-colors shrink-0"
          >
            <span>ویترین</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Dedicated Route Notice */}
        <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3.5 text-[11.5px] text-slate-300 leading-relaxed space-y-1">
          <div className="flex items-center justify-between text-xs font-extrabold text-white">
            <span>مسیر اختصاصی مدیریت:</span>
            <code className="font-mono text-[#A7F3D0] dir-ltr" dir="ltr">
              varvasayel.ir/admin-portal
            </code>
          </div>
          <p className="text-[11px] text-slate-400">
            احراز هویت دو مرحله‌ای مدیر به صورت رمزنگاری‌شده در سمت سرور انجام می‌شود و هیچ کلید یا رمزی در کد عمومی مرورگر ذخیره نمی‌گردد.
          </p>
        </div>

        {isLockedOut ? (
          <div className="rounded-2xl bg-rose-500/20 border border-rose-400/40 p-4 text-center space-y-2">
            <ShieldAlert className="w-8 h-8 text-rose-400 mx-auto" />
            <p className="text-xs font-black text-rose-200">
              دروازه مدیریت به دلیل تلاش‌های ناموفق متوالی قفل شده است
            </p>
            <p className="text-xs text-rose-300 tabular-nums">
              زمان باقی‌مانده تا بازگشایی: {toPersianDigits(Math.floor(remainingLockSeconds / 60))}{' '}
              دقیقه و {toPersianDigits(remainingLockSeconds % 60)} ثانیه
            </p>
          </div>
        ) : (
          <form noValidate onSubmit={handleSubmit} className="space-y-4">
            {errorMsg && (
              <div className="rounded-2xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2.5 text-xs font-bold text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-extrabold text-slate-200 mb-1.5">
                نام کاربری مدیر سیستم
              </label>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="admin"
                dir="ltr"
                className="w-full rounded-xl bg-[#0F0D26]/90 border border-white/15 focus:border-[#A7F3D0] px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-200 mb-1.5">
                رمز عبور مدیریت
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="••••••••••••"
                  dir="ltr"
                  className="w-full rounded-xl bg-[#0F0D26]/90 border border-white/15 focus:border-[#A7F3D0] pl-10 pr-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="نمایش رمز عبور"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-200 mb-1.5">
                پین امنیتی دو مرحله‌ای (۴ رقمی)
              </label>
              <div className="relative">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={securityPin}
                  onChange={(e) => {
                    setSecurityPin(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="••••"
                  dir="ltr"
                  className="w-full rounded-xl bg-[#0F0D26]/90 border border-white/15 focus:border-[#A7F3D0] px-3.5 py-2.5 text-xs font-mono tracking-widest text-center text-white placeholder:text-slate-500 focus:outline-none"
                />
                <KeyRound className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full h-11 rounded-2xl bg-gradient-to-l from-[#6D28D9] via-[#5B21B6] to-[#0D9488] hover:opacity-95 disabled:opacity-60 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>
                {isVerifying
                  ? 'در حال اعتبارسنجی رمزنگاری‌شده در سرور...'
                  : 'احراز هویت سمت سرور و ورود به پنل مدیریت'}
              </span>
            </button>
          </form>
        )}

        {/* Production Security Footer Notice */}
        <div className="pt-3 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
          <span>احراز هویت سمت سرور (HMAC-SHA256)</span>
          <span className="font-mono text-slate-300">محافظت در برابر Brute-Force</span>
        </div>
      </motion.div>
    </div>
  );
};
