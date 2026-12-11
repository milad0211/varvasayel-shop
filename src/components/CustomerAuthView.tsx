import { signInWithPopup } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { motion } from 'motion/react';
import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { CustomerProfile, Order, SupportTicket } from '../types';
import { toPersianDigits } from '../utils/format';
import { sanitizeUserText } from '../utils/productSocialProof';

export interface RegisteredCustomerAccount {
  id: string;
  phone: string; // Normalized English 09xxxxxxxxx
  passwordHash: string;
  sessionVersion?: number;
  createdAt: string;
  profile: CustomerProfile;
}

const ACCOUNTS_STORAGE_KEY = 'varvasayel_registered_accounts_v2';
const AUTH_LOCKOUT_KEY = 'varvasayel_customer_lockout_v2';

// Hold customer bearer token in memory (never in localStorage/sessionStorage)
let inMemoryCustomerSession: {
  token: string;
  sessionVersion: number;
  expiresAt: number;
} | null = null;

export function getCustomerSessionToken(): string {
  if (!inMemoryCustomerSession) return '';
  if (inMemoryCustomerSession.expiresAt && Date.now() > inMemoryCustomerSession.expiresAt) {
    inMemoryCustomerSession = null;
    return '';
  }
  return inMemoryCustomerSession.token || '';
}

export function setCustomerSessionToken(token: string, sessionVersion = 1): void {
  if (!token) {
    inMemoryCustomerSession = null;
    return;
  }
  inMemoryCustomerSession = {
    token,
    sessionVersion,
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
  };
}

export function clearCustomerSessionToken(): void {
  inMemoryCustomerSession = null;
}

export function normalizeIranPhone(raw: string): string {
  const persianMap: Record<string, string> = {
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
  const digits = raw
    .split('')
    .map((c) => persianMap[c] ?? c)
    .join('')
    .replace(/[^0-9]/g, '');
  if (digits.startsWith('00989') && digits.length === 14) {
    return '0' + digits.slice(4);
  }
  if (digits.startsWith('989') && digits.length === 12) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('9') && digits.length === 10) {
    return '0' + digits;
  }
  return digits;
}

/**
 * Legacy helper retained for interface compatibility (server verifies passwords using Argon2id/scrypt).
 */
export function hashCustomerPassword(phone: string, plainPassword: string): string {
  const salted = `vrv_salt_v5::${normalizeIranPhone(phone)}::${plainPassword}`;
  let h1 = 0xdeadbeef ^ salted.length;
  let h2 = 0x41c6ce57 ^ salted.length;
  for (let i = 0; i < salted.length; i++) {
    const ch = salted.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (
    'vrv2$' +
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

export function loadRegisteredAccounts(): RegisteredCustomerAccount[] {
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RegisteredCustomerAccount[]) : [];
  } catch {
    return [];
  }
}

export function saveRegisteredAccounts(accounts: RegisteredCustomerAccount[]): void {
  try {
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

export function isPlaceholderCustomerPhone(raw: string): boolean {
  const norm = normalizeIranPhone(raw || '');
  return !norm || norm === '09120000000' || norm === '09123456789' || !/^09\d{9}$/.test(norm);
}

export function getCurrentPersianMonthYear(): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
    }).format(new Date());
  } catch {
    return '۱۴۰۵';
  }
}

function hydrateServerProfile(
  rawProfile: Partial<CustomerProfile> | null | undefined,
  fallbackPhone: string
): CustomerProfile {
  const rawPh = String(rawProfile?.phone || fallbackPhone || '');
  const norm = rawPh.startsWith('g:') ? '' : normalizeIranPhone(rawPh);
  const validMobile = /^09\d{9}$/.test(norm) ? norm : '';
  return {
    id: rawProfile?.id || `cust-${validMobile || Date.now()}`,
    fullName: rawProfile?.fullName || 'کاربر وروسایل',
    phone: validMobile ? toPersianDigits(validMobile) : '',
    email: rawProfile?.email || '',
    nationalCode: rawProfile?.nationalCode || '',
    city: rawProfile?.city || '',
    avatarUrl: typeof rawProfile?.avatarUrl === 'string' ? rawProfile.avatarUrl : '',
    memberSince: rawProfile?.memberSince || getCurrentPersianMonthYear(),
    loyaltyPoints: Number(rawProfile?.loyaltyPoints || 0),
    addresses: Array.isArray(rawProfile?.addresses) ? rawProfile.addresses : [],
    wishlistIds: Array.isArray(rawProfile?.wishlistIds)
      ? rawProfile.wishlistIds.filter(
          (id: unknown): id is string => typeof id === 'string' && id.trim() !== ''
        )
      : [],
    tickets: Array.isArray(rawProfile?.tickets) ? rawProfile.tickets : [],
  };
}

export function syncUpdatedProfileToAccount(updatedProfile: CustomerProfile): void {
  const normPhone = normalizeIranPhone(updatedProfile.phone);
  const accounts = loadRegisteredAccounts();
  const idx = accounts.findIndex(
    (a) =>
      a.id === updatedProfile.id ||
      (normPhone && /^09\d{9}$/.test(normPhone) && a.phone === normPhone) ||
      (updatedProfile.email && a.profile.email === updatedProfile.email)
  );
  if (idx >= 0) {
    accounts[idx] = {
      ...accounts[idx],
      phone:
        normPhone && /^09\d{9}$/.test(normPhone) ? normPhone : accounts[idx].phone,
      profile: updatedProfile,
    };
    saveRegisteredAccounts(accounts);
  }

  // Persist profile edits (including wishlistIds) to MySQL on the server using Bearer token or HttpOnly session cookie
  const token = getCustomerSessionToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  fetch('/api/store.php?action=customer_update_profile', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      fullName: updatedProfile.fullName,
      phone: normalizeIranPhone(updatedProfile.phone || ''),
      email: updatedProfile.email,
      nationalCode: updatedProfile.nationalCode,
      city: updatedProfile.city,
      addresses: updatedProfile.addresses,
      ...(Array.isArray(updatedProfile.wishlistIds)
        ? { wishlistIds: updatedProfile.wishlistIds }
        : {}),
    }),
  }).catch(() => {
    // Non-blocking sync
  });
}

export async function syncCustomerWishlistToServer(
  wishlistIds: string[],
  mode: 'replace' | 'merge' = 'replace'
): Promise<string[] | null> {
  try {
    const token = getCustomerSessionToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch('/api/store.php?action=customer_wishlist_sync', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ wishlistIds, mode }),
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (data?.ok && Array.isArray(data.wishlistIds)) {
      return data.wishlistIds.filter(
        (id: unknown): id is string => typeof id === 'string' && id.trim() !== ''
      );
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchAuthenticatedCustomerData(): Promise<{
  profile?: CustomerProfile;
  wishlistIds?: string[];
  orders?: Order[];
  tickets?: SupportTicket[];
} | null> {
  try {
    const token = getCustomerSessionToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(`/api/store.php?action=customer_data&_t=${Date.now()}`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers,
    });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data?.ok) return null;
    const profile = data.profile
      ? hydrateServerProfile(data.profile, String(data.customerPhone || ''))
      : undefined;
    const wishlistIds = Array.isArray(data.wishlistIds)
      ? data.wishlistIds.filter(
          (id: unknown): id is string => typeof id === 'string' && id.trim() !== ''
        )
      : profile?.wishlistIds;
    const orders: Order[] | undefined = Array.isArray(data.orders) ? data.orders : undefined;
    const tickets: SupportTicket[] | undefined = Array.isArray(data.tickets)
      ? data.tickets
      : undefined;
    return { profile, wishlistIds, orders, tickets };
  } catch {
    return null;
  }
}

export function logoutCustomerSessionOnServer(): void {
  clearCustomerSessionToken();
  fetch('/api/store.php?action=customer_logout', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }).catch(() => {
    // Non-blocking logout cookie cleanup
  });
}

export async function updateCustomerAccountPassword(
  customer: CustomerProfile,
  newPlainPassword: string
): Promise<{ ok: boolean; message: string; sessionVersion?: number }> {
  const normPhone = normalizeIranPhone(customer.phone);
  if (!/^09\d{9}$/.test(normPhone)) {
    return {
      ok: false,
      message: 'لطفاً ابتدا شماره موبایل ۱۱ رقمی معتبر خود را در مشخصات فردی ثبت نمایید.',
    };
  }
  if (!newPlainPassword || newPlainPassword.length < 6) {
    return {
      ok: false,
      message: 'رمز عبور جدید باید حداقل ۶ کاراکتر باشد.',
    };
  }

  const prevToken = getCustomerSessionToken();
  if (!prevToken) {
    return {
      ok: false,
      message: 'برای تغییر رمز عبور لطفاً مجدداً وارد حساب کاربری خود شوید یا از گزینه «فراموشی رمز عبور» استفاده نمایید.',
    };
  }

  try {
    const res = await fetch('/api/store.php?action=customer_change_password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${prevToken}`,
      },
      body: JSON.stringify({
        customerId: customer.id,
        phone: normPhone,
        email: customer.email || '',
        newPassword: newPlainPassword,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        message: data?.error || 'خطا در تغییر رمز عبور سمت سرور. لطفاً مجدداً تلاش نمایید.',
      };
    }

    const nextVersion = Number(data.newSessionVersion || data.sessionVersion || 2);
    if (data.customerToken) {
      setCustomerSessionToken(String(data.customerToken), nextVersion);
    }

    return {
      ok: true,
      sessionVersion: nextVersion,
      message:
        'رمز عبور با موفقیت تغییر یافت و تمامی نشست‌های قبلی در سایر دستگاه‌ها باطل شدند ✓',
    };
  } catch {
    return {
      ok: false,
      message: 'خطای شبکه در ارتباط با سرور جهت تغییر رمز عبور. لطفاً اتصال اینترنت را بررسی کنید.',
    };
  }
}

interface LockoutState {
  failedCount: number;
  lockedUntil: number;
}

function getLockoutState(): LockoutState {
  try {
    const raw = window.localStorage.getItem(AUTH_LOCKOUT_KEY);
    if (!raw) return { failedCount: 0, lockedUntil: 0 };
    return JSON.parse(raw) as LockoutState;
  } catch {
    return { failedCount: 0, lockedUntil: 0 };
  }
}

function setLockoutState(state: LockoutState): void {
  try {
    window.localStorage.setItem(AUTH_LOCKOUT_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!password) return { score: 0, label: 'وارد نشده', color: 'bg-slate-200' };
  let score = 0;
  if (password.length >= 6) score++;
  if (password.length >= 8) score++;
  if (/[A-Za-z]/.test(password) && /[0-9]/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;
  if (score <= 1) return { score: 1, label: 'ضعیف', color: 'bg-rose-500' };
  if (score === 2) return { score: 2, label: 'متوسط', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'خوب', color: 'bg-teal-500' };
  return { score: 4, label: 'بسیار قوی و امن', color: 'bg-emerald-600' };
}

interface CustomerAuthViewProps {
  storeName: string;
  initialTab?: 'login' | 'register';
  onTabChange?: (tab: 'login' | 'register') => void;
  existingCustomer: CustomerProfile;
  onSuccessLogin: (profile: CustomerProfile) => void;
  onBackToStore: () => void;
}

type AuthStep =
  | 'login_password'
  | 'login_otp_request'
  | 'login_otp_verify'
  | 'forgot_password_request'
  | 'forgot_password_otp_verify'
  | 'forgot_password_new_password'
  | 'register_form'
  | 'register_otp_verify';

export const CustomerAuthView: React.FC<CustomerAuthViewProps> = ({
  storeName,
  initialTab = 'login',
  onTabChange,
  onSuccessLogin,
  onBackToStore,
}) => {
  const [step, setStep] = useState<AuthStep>(
    initialTab === 'register' ? 'register_form' : 'login_password'
  );

  useEffect(() => {
    if (
      initialTab === 'register' &&
      step !== 'register_form' &&
      step !== 'register_otp_verify'
    ) {
      setStep('register_form');
    } else if (
      initialTab === 'login' &&
      (step === 'register_form' || step === 'register_otp_verify')
    ) {
      setStep('login_password');
    }
  }, [initialTab]);

  // Login & shared mobile state
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // OTP & password reset state
  const [otpInput, setOtpInput] = useState('');
  const [otpSessionToken, setOtpSessionToken] = useState<string | null>(null);
  const [resetProofToken, setResetProofToken] = useState<string | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetNewPasswordConfirm, setResetNewPasswordConfirm] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Registration fields
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');

  // Status, loading & lockout state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [unregisteredHintPhone, setUnregisteredHintPhone] = useState<string | null>(null);
  const [lockoutState, setLockout] = useState<LockoutState>(() => getLockoutState());
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
      setCountdown((prev) => Math.max(0, prev - 1));
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isLockedOut = lockoutState.lockedUntil > nowTs;
  const remainingLockSeconds = Math.max(
    0,
    Math.ceil((lockoutState.lockedUntil - nowTs) / 1000)
  );

  const regPasswordStrength = useMemo(
    () => evaluatePasswordStrength(regPassword),
    [regPassword]
  );
  const resetPasswordStrength = useMemo(
    () => evaluatePasswordStrength(resetNewPassword),
    [resetNewPassword]
  );

  const recordFailedAttempt = () => {
    const nextCount = lockoutState.failedCount + 1;
    const nextState: LockoutState = {
      failedCount: nextCount,
      lockedUntil: nextCount >= 5 ? Date.now() + 5 * 60 * 1000 : 0,
    };
    setLockout(nextState);
    setLockoutState(nextState);
  };

  const resetFailedAttempts = () => {
    const clean: LockoutState = { failedCount: 0, lockedUntil: 0 };
    setLockout(clean);
    setLockoutState(clean);
  };

  const switchMainTab = (tab: 'login' | 'register') => {
    setErrorMsg(null);
    setInfoMsg(null);
    setUnregisteredHintPhone(null);
    if (tab === 'register') {
      if (phoneInput && !regPhone) {
        setRegPhone(phoneInput);
      }
      setStep('register_form');
      onTabChange?.('register');
    } else {
      setStep('login_password');
      onTabChange?.('login');
    }
  };

  // Unified real server-side SMS OTP dispatcher
  const dispatchServerOtp = async (
    normalizedPhone: string,
    purpose: 'login' | 'register' | 'reset_password'
  ): Promise<{ ok: boolean; otpToken?: string; expiresIn?: number; cooldownSeconds?: number }> => {
    setIsSendingOtp(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/store.php?action=send_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalizedPhone, purpose }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        if (res.status === 429 && Number(data?.retryAfter || 0) > 0) {
          setResendCooldown(Number(data.retryAfter));
        }
        setErrorMsg(
          data?.error ||
            'خطا در ارسال پیامک کد تایید از طریق سرور. لطفاً لحظاتی بعد مجدداً تلاش کنید.'
        );
        return { ok: false };
      }

      const exp = Number(data.expiresIn || 120);
      const cool = Number(data.cooldownSeconds || 60);
      setOtpSessionToken(String(data.otpToken || ''));
      setOtpInput('');
      setCountdown(exp);
      setResendCooldown(cool);
      setInfoMsg(data.message || 'کد تایید ۵ رقمی با موفقیت به شماره همراه شما پیامک شد.');
      return {
        ok: true,
        otpToken: String(data.otpToken || ''),
        expiresIn: exp,
        cooldownSeconds: cool,
      };
    } catch {
      setErrorMsg('خطای شبکه در ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی نمایید.');
      return { ok: false };
    } finally {
      setIsSendingOtp(false);
    }
  };

  // ============================================================================
  // GOOGLE OAUTH SIGN-IN
  // ============================================================================
  const handleGoogleSignIn = async () => {
    if (isLockedOut || isGoogleSigningIn) return;
    setIsGoogleSigningIn(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const fbUser = result.user;
      const idToken = await fbUser.getIdToken();

      let verifiedServerIdentity: {
        uid?: string;
        email?: string;
        name?: string;
        customerToken?: string;
        sessionVersion?: number;
      } | null = null;

      try {
        const verifyRes = await fetch('/api/store.php?action=customer_google_auth', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ idToken }),
        });
        const verifyData = await verifyRes.json().catch(() => null);
        if (verifyRes.ok && verifyData?.ok) {
          verifiedServerIdentity = verifyData;
          if (verifyData.customerToken) {
            setCustomerSessionToken(
              String(verifyData.customerToken),
              Number(verifyData.sessionVersion || 1)
            );
          }
        }
      } catch {
        // Fallback if offline
      }

      try {
        await fetch('/api/users/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            fullName:
              verifiedServerIdentity?.name ||
              fbUser.displayName ||
              'کاربر گوگل وروسایل',
            city: '',
          }),
        });
      } catch {
        // Silent fallback
      }

      const verifiedUid = verifiedServerIdentity?.uid || fbUser.uid;
      const verifiedEmail = verifiedServerIdentity?.email || fbUser.email || '';
      const verifiedName =
        verifiedServerIdentity?.name || fbUser.displayName || 'کاربر وروسایل';

      const realGooglePhone =
        fbUser.phoneNumber && !isPlaceholderCustomerPhone(fbUser.phoneNumber)
          ? toPersianDigits(normalizeIranPhone(fbUser.phoneNumber))
          : '';

      const profile: CustomerProfile = {
        id: verifiedUid,
        fullName: verifiedName,
        phone: realGooglePhone,
        email: verifiedEmail,
        nationalCode: '',
        city: '',
        memberSince: getCurrentPersianMonthYear(),
        loyaltyPoints: 0,
        addresses: [],
        tickets: [],
      };
      resetFailedAttempts();
      onSuccessLogin(profile);
    } catch {
      setErrorMsg(
        'احراز هویت با حساب گوگل لغو شد یا در مرورگر فعلی مسدود است. می‌توانید با شماره موبایل وارد شوید.'
      );
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  // ============================================================================
  // 1. LOGIN WITH PASSWORD (SERVER-SIDE MYSQL VERIFICATION)
  // ============================================================================
  const handlePasswordLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSubmitting) return;

    const normalized = normalizeIranPhone(phoneInput);
    if (!/^09\d{9}$/.test(normalized)) {
      setErrorMsg('لطفاً شماره موبایل ۱۱ رقمی معتبر (شروع با ۰۹) وارد نمایید.');
      return;
    }
    if (!passwordInput || passwordInput.length < 6) {
      setErrorMsg('لطفاً رمز عبور حساب کاربری خود را وارد نمایید (حداقل ۶ کاراکتر).');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    setUnregisteredHintPhone(null);

    try {
      const res = await fetch('/api/store.php?action=customer_login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          password: passwordInput,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        if (data?.code === 'ACCOUNT_NOT_FOUND') {
          setUnregisteredHintPhone(normalized);
        } else if (res.status === 401) {
          recordFailedAttempt();
        }
        setErrorMsg(
          data?.error || 'شماره موبایل یا رمز عبور واردشده صحیح نیست.'
        );
        return;
      }

      if (data.customerToken) {
        setCustomerSessionToken(
          String(data.customerToken),
          Number(data.sessionVersion || 1)
        );
      }
      resetFailedAttempts();
      const profile = hydrateServerProfile(data.profile, normalized);
      onSuccessLogin(profile);
    } catch {
      setErrorMsg('خطای شبکه در ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی نمایید.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ============================================================================
  // 2. QUICK LOGIN WITH REAL SERVER SMS OTP (CROSS-DEVICE, NO LOCALSTORAGE GATE)
  // ============================================================================
  const handleRequestLoginOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    if (isLockedOut || isSendingOtp) return;

    const normalized = normalizeIranPhone(phoneInput);
    if (!/^09\d{9}$/.test(normalized)) {
      setErrorMsg('لطفاً یک شماره موبایل معتبر ۱۱ رقمی (شروع با ۰۹) وارد نمایید.');
      return;
    }

    setPhoneInput(normalized);
    const sent = await dispatchServerOtp(normalized, 'login');
    if (sent.ok) {
      setStep('login_otp_verify');
    }
  };

  const handleVerifyLoginOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSubmitting) return;

    const cleanOtp = normalizeIranPhone(otpInput);
    if (cleanOtp.length !== 5) {
      setErrorMsg('لطفاً کد تایید ۵ رقمی پیامک‌شده را کامل وارد نمایید.');
      return;
    }
    if (countdown <= 0) {
      setErrorMsg('مهلت زمانی کد تایید به پایان رسیده است. لطفاً مجدداً درخواست کد دهید.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const normalized = normalizeIranPhone(phoneInput);
      const res = await fetch('/api/store.php?action=verify_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          code: cleanOtp,
          otpToken: otpSessionToken,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        recordFailedAttempt();
        setErrorMsg(data?.error || 'کد تایید ۵ رقمی واردشده اشتباه است.');
        return;
      }

      if (data.customerToken) {
        setCustomerSessionToken(
          String(data.customerToken),
          Number(data.sessionVersion || 1)
        );
      }
      resetFailedAttempts();
      const profile = hydrateServerProfile(data.profile, normalized);
      onSuccessLogin(profile);
    } catch {
      setErrorMsg('خطا در اعتبارسنجی کد پیامک. لطفاً مجدداً تلاش نمایید.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ============================================================================
  // 3. FORGOT PASSWORD FLOW (SMS OTP -> VERIFY -> SET NEW PASSWORD ON SERVER)
  // ============================================================================
  const handleRequestForgotPasswordOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    if (isLockedOut || isSendingOtp) return;

    const normalized = normalizeIranPhone(phoneInput);
    if (!/^09\d{9}$/.test(normalized)) {
      setErrorMsg('لطفاً شماره موبایل ۱۱ رقمی معتبر (شروع با ۰۹) خود را وارد نمایید.');
      return;
    }

    setPhoneInput(normalized);
    const sent = await dispatchServerOtp(normalized, 'reset_password');
    if (sent.ok) {
      setResetProofToken(null);
      setStep('forgot_password_otp_verify');
    }
  };

  const handleVerifyForgotPasswordOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSubmitting) return;

    const cleanOtp = normalizeIranPhone(otpInput);
    if (cleanOtp.length !== 5) {
      setErrorMsg('لطفاً کد تایید ۵ رقمی پیامک‌شده را کامل وارد نمایید.');
      return;
    }
    if (countdown <= 0) {
      setErrorMsg('مهلت زمانی کد تایید به پایان رسیده است. لطفاً کد جدید دریافت کنید.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const normalized = normalizeIranPhone(phoneInput);
      const res = await fetch('/api/store.php?action=verify_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          code: cleanOtp,
          otpToken: otpSessionToken,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok || !data?.resetToken) {
        recordFailedAttempt();
        setErrorMsg(data?.error || 'کد تایید ۵ رقمی واردشده اشتباه است.');
        return;
      }

      setResetProofToken(String(data.resetToken));
      setResetNewPassword('');
      setResetNewPasswordConfirm('');
      setInfoMsg('هویت شماره موبایل شما تایید شد. لطفاً رمز عبور جدید خود را تعیین نمایید.');
      setStep('forgot_password_new_password');
    } catch {
      setErrorMsg('خطا در اعتبارسنجی کد پیامک. لطفاً مجدداً تلاش نمایید.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitNewPasswordAfterOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSubmitting) return;

    if (resetNewPassword.length < 6) {
      setErrorMsg('رمز عبور جدید باید حداقل ۶ کاراکتر باشد.');
      return;
    }
    if (resetNewPassword !== resetNewPasswordConfirm) {
      setErrorMsg('رمز عبور جدید و تکرار آن با یکدیگر مطابقت ندارند.');
      return;
    }
    if (!resetProofToken) {
      setErrorMsg('مهلت بازنشانی رمز عبور منقضی شده است. لطفاً مجدداً کد تایید دریافت کنید.');
      setStep('forgot_password_request');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const normalized = normalizeIranPhone(phoneInput);
      const res = await fetch('/api/store.php?action=customer_reset_password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalized,
          resetToken: resetProofToken,
          newPassword: resetNewPassword,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        setErrorMsg(
          data?.error || 'خطا در ثبت رمز عبور جدید. لطفاً مجدداً کد تایید دریافت کنید.'
        );
        return;
      }

      if (data.customerToken) {
        setCustomerSessionToken(
          String(data.customerToken),
          Number(data.sessionVersion || 2)
        );
      }
      resetFailedAttempts();
      setResetProofToken(null);
      const profile = hydrateServerProfile(data.profile, normalized);
      onSuccessLogin(profile);
    } catch {
      setErrorMsg('خطای شبکه در ثبت رمز عبور جدید. لطفاً اتصال اینترنت را بررسی نمایید.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // ============================================================================
  // 4. NEW CUSTOMER REGISTRATION (SERVER OTP -> VERIFY -> MYSQL REGISTER)
  // ============================================================================
  const handleStartRegistration = async (e?: FormEvent) => {
    e?.preventDefault();
    if (isLockedOut || isSendingOtp) return;

    const cleanName = sanitizeUserText(regFullName, 80).trim();
    const normalizedPhone = normalizeIranPhone(regPhone);
    const cleanCity = sanitizeUserText(regCity, 50).trim();

    if (cleanName.length < 3) {
      setErrorMsg('لطفاً نام و نام خانوادگی واقعی خود را کامل وارد نمایید (حداقل ۳ حرف).');
      return;
    }
    if (!/^09\d{9}$/.test(normalizedPhone)) {
      setErrorMsg('لطفاً شماره موبایل ۱۱ رقمی معتبر (شروع با ۰۹) وارد نمایید.');
      return;
    }
    if (cleanCity.length < 2) {
      setErrorMsg('لطفاً نام شهر محل سکونت خود را وارد نمایید.');
      return;
    }
    if (regPassword.length < 6) {
      setErrorMsg('رمز عبور باید حداقل ۶ کاراکتر باشد (ترجیحاً شامل حروف و عدد).');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setErrorMsg('رمز عبور و تکرار رمز عبور با یکدیگر مطابقت ندارند.');
      return;
    }

    setRegPhone(normalizedPhone);
    setRegCity(cleanCity);
    const sent = await dispatchServerOtp(normalizedPhone, 'register');
    if (sent.ok) {
      setStep('register_otp_verify');
    }
  };

  const handleConfirmRegistrationOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSubmitting) return;

    const cleanOtp = normalizeIranPhone(otpInput);
    if (cleanOtp.length !== 5) {
      setErrorMsg('لطفاً کد تایید ۵ رقمی پیامک‌شده را وارد نمایید.');
      return;
    }
    if (countdown <= 0) {
      setErrorMsg('کد تایید منقضی شده است. لطفاً کد جدید دریافت کنید.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const normalizedPhone = normalizeIranPhone(regPhone);
      const verifyRes = await fetch('/api/store.php?action=verify_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          code: cleanOtp,
          otpToken: otpSessionToken,
        }),
      });
      const verifyData = await verifyRes.json().catch(() => null);

      if (!verifyRes.ok || !verifyData?.ok || !verifyData?.registrationToken) {
        recordFailedAttempt();
        setErrorMsg(verifyData?.error || 'کد تایید واردشده صحیح نیست.');
        return;
      }

      const cleanName = sanitizeUserText(regFullName, 80).trim();
      const cleanCity = sanitizeUserText(regCity, 50).trim();
      const cleanAddr = sanitizeUserText(regAddress, 300).trim();
      const cleanPostal = normalizeIranPhone(regPostalCode);

      const regRes = await fetch('/api/store.php?action=customer_register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizedPhone,
          registrationToken: verifyData.registrationToken,
          fullName: cleanName,
          city: cleanCity,
          password: regPassword,
          address: cleanAddr,
          postalCode: cleanPostal,
        }),
      });
      const regData = await regRes.json().catch(() => null);

      if (!regRes.ok || !regData?.ok) {
        setErrorMsg(regData?.error || 'خطا در ایجاد حساب کاربری. لطفاً مجدداً تلاش کنید.');
        return;
      }

      if (regData.customerToken) {
        setCustomerSessionToken(
          String(regData.customerToken),
          Number(regData.sessionVersion || 1)
        );
      }
      resetFailedAttempts();
      const profile = hydrateServerProfile(regData.profile, normalizedPhone);
      onSuccessLogin(profile);
    } catch {
      setErrorMsg('خطا در اعتبارسنجی و ثبت حساب کاربری. لطفاً مجدداً تلاش نمایید.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRegisterMode =
    step === 'register_form' || step === 'register_otp_verify';
  const isForgotPasswordMode =
    step === 'forgot_password_request' ||
    step === 'forgot_password_otp_verify' ||
    step === 'forgot_password_new_password';

  return (
    <div className="min-h-[84vh] bg-[#FAF9F6] py-8 sm:py-12 px-4 flex flex-col items-center justify-center">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
        className="w-full max-w-md rounded-[32px] bg-white border border-[#E8E6F2] p-6 sm:p-8 shadow-[0_22px_50px_-16px_rgba(20,18,41,0.1)] space-y-5"
      >
        {/* Top Brand & Back Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#6D28D9] to-[#0D9488] text-white flex items-center justify-center shadow-md shrink-0">
              {isRegisterMode ? (
                <UserPlus className="w-5 h-5" />
              ) : isForgotPasswordMode ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-[#141229]">
                {isRegisterMode
                  ? `ثبت‌نام حساب کاربری در ${storeName}`
                  : isForgotPasswordMode
                  ? `بازیابی رمز عبور ${storeName}`
                  : `ورود به حساب کاربری ${storeName}`}
              </h1>
              <p className="text-[11px] text-slate-500 mt-0.5">
                احراز هویت امن، پیگیری لحظه‌ای مرسولات پستی و دریافت فاکتور رسمی
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToStore}
            className="inline-flex items-center gap-1 rounded-xl bg-[#FAF9F6] hover:bg-slate-100 border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 transition-colors shrink-0 cursor-pointer"
          >
            <span>فروشگاه</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Main Primary Switcher: ورود به حساب vs ثبت‌نام کاربر جدید */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#FAF9F6] p-1.5 border border-[#E8E6F2]">
          <button
            type="button"
            onClick={() => switchMainTab('login')}
            className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              !isRegisterMode
                ? 'bg-[#6D28D9] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#141229]'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            <span>ورود به حساب</span>
          </button>
          <button
            type="button"
            onClick={() => switchMainTab('register')}
            className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
              isRegisterMode
                ? 'bg-[#0D9488] text-white shadow-sm'
                : 'text-slate-600 hover:text-[#141229]'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>ثبت‌نام کاربر جدید</span>
          </button>
        </div>

        {/* Lockout Warning */}
        {isLockedOut && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 space-y-1.5 text-rose-800">
            <div className="flex items-center gap-2 text-xs font-black">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>محدودیت امنیتی موقت (تلاش‌های ناموفق متوالی)</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              جهت حفاظت از امنیت حساب، لطفاً{' '}
              <strong className="font-mono-num">
                {toPersianDigits(remainingLockSeconds)}
              </strong>{' '}
              ثانیه دیگر مجدداً تلاش نمایید.
            </p>
          </div>
        )}

        {/* Positive Info Banner */}
        {infoMsg && !errorMsg && !isLockedOut && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-bold text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Validation / Auth Error Message */}
        {errorMsg && !isLockedOut && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5 text-xs font-bold text-rose-700">
            <p>• {errorMsg}</p>
            {unregisteredHintPhone && !isRegisterMode && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPhoneInput(unregisteredHintPhone);
                    setErrorMsg(null);
                    setUnregisteredHintPhone(null);
                    setStep('login_otp_request');
                  }}
                  className="w-full rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white py-2 px-3 text-[11px] font-black transition-colors cursor-pointer"
                >
                  ورود سریع با کد پیامکی
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRegPhone(unregisteredHintPhone);
                    switchMainTab('register');
                  }}
                  className="w-full rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white py-2 px-3 text-[11px] font-black transition-colors cursor-pointer"
                >
                  ثبت‌نام با رمز عبور
                </button>
              </div>
            )}
          </div>
        )}

        {/* =====================================================================
            TAB 1: LOGIN & FORGOT PASSWORD FLOWS
           ===================================================================== */}
        {!isRegisterMode && !isLockedOut && (
          <div className="space-y-4">
            {/* Sub-method switcher: Password vs Quick OTP */}
            {(step === 'login_password' || step === 'login_otp_request') && (
              <div className="flex items-center justify-between text-[11px] bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/80">
                <span className="font-bold text-slate-600">روش ورود:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('login_password');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-extrabold transition-colors cursor-pointer ${
                      step === 'login_password'
                        ? 'bg-white text-[#6D28D9] shadow-2xs border border-slate-200'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    رمز عبور
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('login_otp_request');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-extrabold transition-colors cursor-pointer ${
                      step === 'login_otp_request'
                        ? 'bg-white text-[#6D28D9] shadow-2xs border border-slate-200'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    کد پیامکی یک‌بارمصرف
                  </button>
                </div>
              </div>
            )}

            {/* Login Method A: Password */}
            {step === 'login_password' && (
              <form noValidate onSubmit={handlePasswordLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    شماره موبایل ثبت‌نام‌شده *
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        setErrorMsg(null);
                        setUnregisteredHintPhone(null);
                      }}
                      placeholder="09123456789"
                      className="ds-input w-full !bg-[#FAF9F6] pl-4 pr-10 py-3 text-sm font-mono-num font-bold text-left text-[#141229]"
                    />
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-extrabold text-slate-700">
                      رمز عبور حساب کاربری *
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('forgot_password_request');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-bold text-[#6D28D9] hover:underline cursor-pointer"
                    >
                      فراموشی رمز عبور / بازیابی با پیامک
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      value={passwordInput}
                      onChange={(e) => {
                        setPasswordInput(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="••••••••"
                      className="ds-input w-full !bg-[#FAF9F6] pl-10 pr-10 py-3 text-sm font-mono text-left text-[#141229]"
                    />
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="نمایش رمز عبور"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11.5 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSubmitting ? 'در حال بررسی اطلاعات...' : 'ورود امن به حساب کاربری'}
                </button>
              </form>
            )}

            {/* Login Method B (Step 1): Request Quick OTP */}
            {step === 'login_otp_request' && (
              <form noValidate onSubmit={handleRequestLoginOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    شماره موبایل شما *
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        setErrorMsg(null);
                        setUnregisteredHintPhone(null);
                      }}
                      placeholder="09123456789"
                      className="ds-input w-full !bg-[#FAF9F6] pl-4 pr-10 py-3 text-sm font-mono-num font-bold text-left text-[#141229]"
                    />
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    کد تایید ۵ رقمی یک‌بارمصرف از طریق سامانه پیامکی به شماره همراه شما ارسال می‌گردد.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={isSendingOtp}
                  className="w-full h-11.5 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSendingOtp ? 'در حال ارسال پیامک کد تایید...' : 'ارسال کد تایید ۵ رقمی'}
                </button>
              </form>
            )}

            {/* Login Method B (Step 2): Verify Quick OTP */}
            {step === 'login_otp_verify' && (
              <form noValidate onSubmit={handleVerifyLoginOtp} className="space-y-4">
                <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5 flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#4C1D95]">
                    کد تایید به {toPersianDigits(phoneInput)} پیامک شد
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('login_otp_request');
                      setErrorMsg(null);
                    }}
                    className="text-[11px] font-bold text-[#6D28D9] hover:underline cursor-pointer"
                  >
                    ویرایش شماره
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    کد تایید ۵ رقمی پیامک‌شده را وارد کنید *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    dir="ltr"
                    autoComplete="one-time-code"
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="• • • • •"
                    className="ds-input w-full !bg-[#FAF9F6] py-3 text-center text-lg font-mono-num font-black tracking-[0.4em] text-[#141229]"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    {resendCooldown > 0 ? (
                      <span className="text-slate-400 font-medium">
                        ارسال مجدد تا {toPersianDigits(resendCooldown)} ثانیه دیگر
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRequestLoginOtp()}
                        disabled={isSendingOtp}
                        className="inline-flex items-center gap-1 text-[#0D9488] font-bold hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isSendingOtp ? 'animate-spin' : ''}`} />
                        <span>{isSendingOtp ? 'در حال ارسال...' : 'ارسال مجدد پیامک کد تایید'}</span>
                      </button>
                    )}
                    <span className="font-mono-num font-bold text-[#6D28D9]">
                      {toPersianDigits(Math.floor(countdown / 60))}:
                      {toPersianDigits(String(countdown % 60).padStart(2, '0'))}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSubmitting ? 'در حال بررسی کد...' : 'تایید کد و ورود به حساب'}
                </button>
              </form>
            )}

            {/* Forgot Password (Step 1): Request Reset OTP */}
            {step === 'forgot_password_request' && (
              <form noValidate onSubmit={handleRequestForgotPasswordOtp} className="space-y-4">
                <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5 text-xs text-[#4C1D95] space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-black">بازیابی رمز عبور با پیامک</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('login_password');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="text-[11px] font-bold text-[#6D28D9] hover:underline cursor-pointer"
                    >
                      بازگشت به ورود
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    شماره موبایل خود را وارد کنید تا کد تایید ۵ رقمی برای تنظیم رمز عبور جدید برایتان پیامک شود.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    شماره موبایل حساب کاربری *
                  </label>
                  <div className="relative">
                    <input
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="09123456789"
                      className="ds-input w-full !bg-[#FAF9F6] pl-4 pr-10 py-3 text-sm font-mono-num font-bold text-left text-[#141229]"
                    />
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSendingOtp}
                  className="w-full h-11.5 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSendingOtp ? 'در حال ارسال پیامک بازیابی...' : 'ارسال کد پیامکی بازیابی رمز عبور'}
                </button>
              </form>
            )}

            {/* Forgot Password (Step 2): Verify Reset OTP */}
            {step === 'forgot_password_otp_verify' && (
              <form noValidate onSubmit={handleVerifyForgotPasswordOtp} className="space-y-4">
                <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5 flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#4C1D95]">
                    کد بازیابی به {toPersianDigits(phoneInput)} پیامک شد
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('forgot_password_request');
                      setErrorMsg(null);
                    }}
                    className="text-[11px] font-bold text-[#6D28D9] hover:underline cursor-pointer"
                  >
                    ویرایش شماره
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    کد تایید ۵ رقمی پیامک‌شده *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    dir="ltr"
                    autoComplete="one-time-code"
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="• • • • •"
                    className="ds-input w-full !bg-[#FAF9F6] py-3 text-center text-lg font-mono-num font-black tracking-[0.4em] text-[#141229]"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    {resendCooldown > 0 ? (
                      <span className="text-slate-400 font-medium">
                        ارسال مجدد تا {toPersianDigits(resendCooldown)} ثانیه دیگر
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleRequestForgotPasswordOtp()}
                        disabled={isSendingOtp}
                        className="inline-flex items-center gap-1 text-[#0D9488] font-bold hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isSendingOtp ? 'animate-spin' : ''}`} />
                        <span>{isSendingOtp ? 'در حال ارسال...' : 'ارسال مجدد کد بازیابی'}</span>
                      </button>
                    )}
                    <span className="font-mono-num font-bold text-[#6D28D9]">
                      {toPersianDigits(Math.floor(countdown / 60))}:
                      {toPersianDigits(String(countdown % 60).padStart(2, '0'))}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11.5 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSubmitting ? 'در حال بررسی کد...' : 'تایید کد و رفتن به مرحله رمز جدید'}
                </button>
              </form>
            )}

            {/* Forgot Password (Step 3): Set New Password */}
            {step === 'forgot_password_new_password' && (
              <form noValidate onSubmit={handleSubmitNewPasswordAfterOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    رمز عبور جدید (حداقل ۶ کاراکتر) *
                  </label>
                  <div className="relative">
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      dir="ltr"
                      value={resetNewPassword}
                      onChange={(e) => {
                        setResetNewPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="••••••••"
                      className="ds-input w-full !bg-[#FAF9F6] pl-10 pr-10 py-3 text-sm font-mono text-left text-[#141229]"
                    />
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((p) => !p)}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label="نمایش رمز عبور جدید"
                    >
                      {showResetPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                  {resetNewPassword && (
                    <div className="mt-1.5 flex items-center gap-2 text-[10.5px]">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full transition-all ${resetPasswordStrength.color}`}
                          style={{ width: `${(resetPasswordStrength.score / 4) * 100}%` }}
                        />
                      </div>
                      <span className="font-bold text-slate-600">
                        قدرت رمز: {resetPasswordStrength.label}
                      </span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    تکرار رمز عبور جدید *
                  </label>
                  <div className="relative">
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      dir="ltr"
                      value={resetNewPasswordConfirm}
                      onChange={(e) => {
                        setResetNewPasswordConfirm(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="••••••••"
                      className="ds-input w-full !bg-[#FAF9F6] pl-4 pr-10 py-3 text-sm font-mono text-left text-[#141229]"
                    />
                    <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSubmitting ? 'در حال ثبت رمز جدید...' : 'ذخیره رمز عبور جدید و ورود به حساب'}
                </button>
              </form>
            )}

            <div className="pt-2 text-center">
              <span className="text-xs text-slate-500">حساب کاربری ندارید؟ </span>
              <button
                type="button"
                onClick={() => switchMainTab('register')}
                className="text-xs font-black text-[#0D9488] hover:underline cursor-pointer"
              >
                همین حالا ثبت‌نام کنید
              </button>
            </div>
          </div>
        )}

        {/* =====================================================================
            TAB 2: NEW CUSTOMER REGISTRATION FLOW (FORM + REAL SMS OTP -> MYSQL)
           ===================================================================== */}
        {isRegisterMode && !isLockedOut && (
          <div className="space-y-4">
            {step === 'register_form' && (
              <form noValidate onSubmit={handleStartRegistration} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    نام و نام خانوادگی واقعی *
                  </label>
                  <input
                    type="text"
                    value={regFullName}
                    onChange={(e) => {
                      setRegFullName(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="مثلاً: میلاد مشایخی"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      شماره موبایل ۱۱ رقمی *
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      dir="ltr"
                      value={regPhone}
                      onChange={(e) => {
                        setRegPhone(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="09123456789"
                      className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono-num font-bold text-left"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      شهر *
                    </label>
                    <input
                      type="text"
                      value={regCity}
                      onChange={(e) => {
                        setRegCity(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="تهران"
                      className="ds-input w-full !bg-[#FAF9F6] px-3 py-2.5 text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      رمز عبور (حداقل ۶ کاراکتر) *
                    </label>
                    <input
                      type="password"
                      dir="ltr"
                      value={regPassword}
                      onChange={(e) => {
                        setRegPassword(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="••••••••"
                      className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      تکرار رمز عبور *
                    </label>
                    <input
                      type="password"
                      dir="ltr"
                      value={regPasswordConfirm}
                      onChange={(e) => {
                        setRegPasswordConfirm(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="••••••••"
                      className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                    />
                  </div>
                </div>

                {regPassword && (
                  <div className="flex items-center gap-2 text-[10.5px]">
                    <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full transition-all ${regPasswordStrength.color}`}
                        style={{ width: `${(regPasswordStrength.score / 4) * 100}%` }}
                      />
                    </div>
                    <span className="font-bold text-slate-600">
                      قدرت رمز: {regPasswordStrength.label}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      نشانی پستی (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="خیابان، کوچه، پلاک، واحد"
                      className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      کد پستی (اختیاری)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      dir="ltr"
                      value={regPostalCode}
                      onChange={(e) => setRegPostalCode(e.target.value)}
                      placeholder="1417912345"
                      className="ds-input w-full !bg-[#FAF9F6] px-3 py-2.5 text-xs font-mono-num text-left"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSendingOtp}
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSendingOtp
                    ? 'در حال ارسال پیامک کد تایید...'
                    : 'دریافت کد تایید موبایل و تکمیل ثبت‌نام'}
                </button>
              </form>
            )}

            {step === 'register_otp_verify' && (
              <form noValidate onSubmit={handleConfirmRegistrationOtp} className="space-y-4">
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs font-extrabold text-emerald-950">
                    <span>
                      کد تایید به شماره {toPersianDigits(regPhone)} ارسال شد
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('register_form');
                        setErrorMsg(null);
                      }}
                      className="text-[11px] font-bold text-[#0D9488] hover:underline cursor-pointer"
                    >
                      ویرایش اطلاعات
                    </button>
                  </div>
                  <p className="text-[11px] text-emerald-800 font-medium">
                    کد تایید ۵ رقمی ارسال‌شده به شماره همراه خود را وارد نمایید.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    کد تایید ۵ رقمی *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    dir="ltr"
                    autoComplete="one-time-code"
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="• • • • •"
                    className="ds-input w-full !bg-[#FAF9F6] py-3 text-center text-lg font-mono-num font-black tracking-[0.4em] text-[#141229]"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    {resendCooldown > 0 ? (
                      <span className="text-slate-400 font-medium">
                        ارسال مجدد تا {toPersianDigits(resendCooldown)} ثانیه دیگر
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStartRegistration()}
                        disabled={isSendingOtp}
                        className="inline-flex items-center gap-1 text-[#0D9488] font-bold hover:underline cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${isSendingOtp ? 'animate-spin' : ''}`} />
                        <span>{isSendingOtp ? 'در حال ارسال...' : 'ارسال مجدد پیامک کد تایید'}</span>
                      </button>
                    )}
                    <span className="font-mono-num font-bold text-[#0D9488]">
                      {toPersianDigits(Math.floor(countdown / 60))}:
                      {toPersianDigits(String(countdown % 60).padStart(2, '0'))}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  {isSubmitting
                    ? 'در حال ایجاد حساب کاربری...'
                    : 'تایید شماره موبایل و ایجاد حساب کاربری'}
                </button>
              </form>
            )}

            <div className="pt-2 text-center">
              <span className="text-xs text-slate-500">قبلاً ثبت‌نام کرده‌اید؟ </span>
              <button
                type="button"
                onClick={() => switchMainTab('login')}
                className="text-xs font-black text-[#6D28D9] hover:underline cursor-pointer"
              >
                ورود به حساب کاربری
              </button>
            </div>
          </div>
        )}

        {/* Fast Google OAuth Sign-In */}
        {!isLockedOut && (
          <div className="pt-2 space-y-2.5">
            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-3 text-[10.5px] font-bold text-slate-400 shrink-0">
                یا ورود سریع با حساب گوگل
              </span>
              <div className="border-t border-slate-200 w-full" />
            </div>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isGoogleSigningIn}
              className="w-full h-11 rounded-2xl bg-[#FAF9F6] hover:bg-slate-100 border border-slate-200/90 text-[#141229] text-xs font-extrabold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4 text-[#6D28D9]" />
              <span>
                {isGoogleSigningIn
                  ? 'در حال اتصال به حساب امن گوگل...'
                  : 'ورود / ثبت‌نام آنی با حساب Google'}
              </span>
            </button>
          </div>
        )}

        {/* Store Trust & Security Assurances */}
        <div className="pt-4 border-t border-slate-100">
          <div className="grid grid-cols-2 gap-2.5 text-[11px] text-slate-600">
            <div className="flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#0D9488] shrink-0" />
              <span>رمزنگاری امن سمت سرور (Argon2)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
              <span>کد پیامکی یک‌بارمصرف و رمزنگاری‌شده</span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
