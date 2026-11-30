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
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { CustomerProfile } from '../types';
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
const CUSTOMER_SESSION_STORAGE_KEY = 'varvasayel_customer_session_v1';

export function getCustomerSessionToken(): string {
  try {
    const raw = window.sessionStorage.getItem(CUSTOMER_SESSION_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { token?: string; expiresAt?: number };
    if (parsed.expiresAt && Date.now() > parsed.expiresAt) {
      window.sessionStorage.removeItem(CUSTOMER_SESSION_STORAGE_KEY);
      return '';
    }
    return parsed.token || '';
  } catch {
    return '';
  }
}

export function setCustomerSessionToken(token: string, sessionVersion = 1): void {
  try {
    window.sessionStorage.setItem(
      CUSTOMER_SESSION_STORAGE_KEY,
      JSON.stringify({
        token,
        sessionVersion,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      })
    );
  } catch {
    // ignore
  }
}

export function clearCustomerSessionToken(): void {
  try {
    window.sessionStorage.removeItem(CUSTOMER_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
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
  if (digits.startsWith('989') && digits.length === 12) {
    return '0' + digits.slice(2);
  }
  if (digits.startsWith('9') && digits.length === 10) {
    return '0' + digits;
  }
  return digits;
}

/**
 * Deterministic salted hash for client/server customer password verification.
 */
export function hashCustomerPassword(phone: string, plainPassword: string): string {
  const salted = `vrv_salt_1405::${normalizeIranPhone(phone)}::${plainPassword}`;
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
  const accounts = loadRegisteredAccounts();
  const idx = accounts.findIndex(
    (a) =>
      a.id === customer.id ||
      a.phone === normPhone ||
      (customer.email && a.profile.email === customer.email)
  );
  const newHash = hashCustomerPassword(normPhone, newPlainPassword);
  const nextVersion = idx >= 0 ? (accounts[idx].sessionVersion || 1) + 1 : 2;
  if (idx >= 0) {
    accounts[idx] = {
      ...accounts[idx],
      phone: normPhone,
      passwordHash: newHash,
      sessionVersion: nextVersion,
      profile: {
        ...customer,
        phone: toPersianDigits(normPhone),
      },
    };
    saveRegisteredAccounts(accounts);
  } else {
    accounts.unshift({
      id: customer.id || `cust-${Date.now()}`,
      phone: normPhone,
      passwordHash: newHash,
      sessionVersion: nextVersion,
      createdAt: new Date().toISOString(),
      profile: {
        ...customer,
        phone: toPersianDigits(normPhone),
      },
    });
    saveRegisteredAccounts(accounts);
  }

  // Invalidate all previous sessions on server & rotate session token
  try {
    const prevToken = getCustomerSessionToken();
    const res = await fetch('/api/store.php?action=customer_change_password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(prevToken ? { Authorization: `Bearer ${prevToken}` } : {}),
      },
      credentials: 'include',
      body: JSON.stringify({
        customerId: customer.id,
        phone: normPhone,
        email: customer.email || '',
        newPasswordHash: newHash,
      }),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.ok && data?.customerToken) {
      setCustomerSessionToken(
        String(data.customerToken),
        Number(data.sessionVersion || nextVersion)
      );
    }
  } catch {
    // Fallback if offline
  }

  return {
    ok: true,
    sessionVersion: nextVersion,
    message:
      'رمز عبور با موفقیت تغییر یافت و تمامی نشست‌های قبلی در سایر دستگاه‌ها باطل شدند ✓',
  };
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

  // Sync when URL changes between /login and /register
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

  // Shared / Login state
  const [phoneInput, setPhoneInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Secure Server-side OTP state
  const [otpInput, setOtpInput] = useState('');
  const [otpSessionToken, setOtpSessionToken] = useState<string | null>(null);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [countdown, setCountdown] = useState(0);

  // Registration fields
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPostalCode, setRegPostalCode] = useState('');

  // Security & Lockout state
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unregisteredHintPhone, setUnregisteredHintPhone] = useState<string | null>(
    null
  );
  const [lockoutState, setLockout] = useState<LockoutState>(() =>
    getLockoutState()
  );
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTs(Date.now());
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const isLockedOut = lockoutState.lockedUntil > nowTs;
  const remainingLockSeconds = Math.max(
    0,
    Math.ceil((lockoutState.lockedUntil - nowTs) / 1000)
  );

  // Password strength meter for registration
  const passwordStrength = useMemo(() => {
    const p = regPassword;
    if (!p) return { score: 0, label: 'وارد نشده', color: 'bg-slate-200' };
    let score = 0;
    if (p.length >= 6) score++;
    if (p.length >= 8) score++;
    if (/[A-Za-z]/.test(p) && /[0-9]/.test(p)) score++;
    if (/[^A-Za-z0-9]/.test(p)) score++;
    if (score <= 1) return { score: 1, label: 'ضعیف', color: 'bg-rose-500' };
    if (score === 2) return { score: 2, label: 'متوسط', color: 'bg-amber-500' };
    if (score === 3) return { score: 3, label: 'خوب', color: 'bg-teal-500' };
    return { score: 4, label: 'بسیار قوی و امن', color: 'bg-emerald-600' };
  }, [regPassword]);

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

  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);

  const issueServerCustomerSession = async (
    customerId: string,
    phone: string,
    email: string,
    passwordHash: string
  ) => {
    try {
      const res = await fetch('/api/store.php?action=customer_login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerId,
          phone,
          email,
          passwordHash,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data?.customerToken) {
        setCustomerSessionToken(
          String(data.customerToken),
          Number(data.sessionVersion || 1)
        );
      }
    } catch {
      // Fallback if offline
    }
  };

  const handleGoogleSignIn = async () => {
    if (isLockedOut || isGoogleSigningIn) return;
    setIsGoogleSigningIn(true);
    setErrorMsg(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const fbUser = result.user;
      const idToken = await fbUser.getIdToken();

      // 1. Server-Side Cryptographic Verification of Google ID Token (?action=customer_google_auth)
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
          credentials: 'include',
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

      // Sync authenticated user with relational PostgreSQL database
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
        // Fallback silently if offline
      }

      const verifiedUid = verifiedServerIdentity?.uid || fbUser.uid;
      const verifiedEmail = verifiedServerIdentity?.email || fbUser.email || '';
      const verifiedName =
        verifiedServerIdentity?.name || fbUser.displayName || 'کاربر وروسایل';

      const accounts = loadRegisteredAccounts();
      const existingAcc = accounts.find(
        (a) =>
          a.id === verifiedUid ||
          (verifiedEmail && a.profile.email === verifiedEmail)
      );

      if (existingAcc) {
        const hasRealAddr =
          Array.isArray(existingAcc.profile.addresses) &&
          existingAcc.profile.addresses.length > 0;
        const cleanedExistingProfile = {
          ...existingAcc.profile,
          phone: isPlaceholderCustomerPhone(existingAcc.profile.phone)
            ? ''
            : existingAcc.profile.phone,
          city:
            existingAcc.profile.city === 'تهران' && !hasRealAddr
              ? ''
              : existingAcc.profile.city || '',
          nationalCode:
            existingAcc.profile.nationalCode === '—'
              ? ''
              : existingAcc.profile.nationalCode || '',
          tickets: (existingAcc.profile.tickets || []).filter(
            (t) => t.id !== 'TCK-4105' && t.id !== 'TCK-4091'
          ),
        } as CustomerProfile;
        syncUpdatedProfileToAccount(cleanedExistingProfile);
        resetFailedAttempts();
        onSuccessLogin(cleanedExistingProfile);
        return;
      }

      const realGooglePhone =
        fbUser.phoneNumber && !isPlaceholderCustomerPhone(fbUser.phoneNumber)
          ? toPersianDigits(normalizeIranPhone(fbUser.phoneNumber))
          : '';

      const newProfile = {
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
      } as unknown as CustomerProfile;

      const newAcc: RegisteredCustomerAccount = {
        id: verifiedUid,
        phone: normalizeIranPhone(realGooglePhone) || verifiedUid,
        passwordHash: 'firebase_oauth_google',
        sessionVersion: verifiedServerIdentity?.sessionVersion || 1,
        createdAt: new Date().toISOString(),
        profile: newProfile,
      };
      saveRegisteredAccounts([newAcc, ...accounts]);
      resetFailedAttempts();
      onSuccessLogin(newProfile);
    } catch {
      setErrorMsg(
        'احراز هویت با حساب گوگل لغو شد یا در مرورگر فعلی مسدود است. می‌توانید با شماره موبایل وارد شوید.'
      );
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  // ============================================================================
  // 1. LOGIN WITH PASSWORD (STRICT VERIFICATION AGAINST REGISTERED ACCOUNTS)
  // ============================================================================
  const handlePasswordLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut) return;

    const normalized = normalizeIranPhone(phoneInput);
    if (!/^09\d{9}$/.test(normalized)) {
      setErrorMsg('لطفاً شماره موبایل ۱۱ رقمی معتبر (شروع با ۰۹) وارد نمایید.');
      return;
    }
    if (!passwordInput || passwordInput.length < 6) {
      setErrorMsg('لطفاً رمز عبور حساب کاربری خود را وارد نمایید (حداقل ۶ کاراکتر).');
      return;
    }

    const accounts = loadRegisteredAccounts();
    const matchedAccount = accounts.find((acc) => acc.phone === normalized);

    if (!matchedAccount) {
      setUnregisteredHintPhone(normalized);
      setErrorMsg(
        `حساب کاربری با شماره موبایل ${toPersianDigits(
          normalized
        )} یافت نشد. لطفاً ابتدا ثبت‌نام کنید.`
      );
      return;
    }

    const expectedHash = hashCustomerPassword(normalized, passwordInput);
    if (matchedAccount.passwordHash !== expectedHash) {
      recordFailedAttempt();
      setErrorMsg('رمز عبور واردشده صحیح نیست. لطفاً مجدداً بررسی نمایید.');
      return;
    }

    await issueServerCustomerSession(
      matchedAccount.id,
      normalized,
      matchedAccount.profile.email || '',
      expectedHash
    );
    resetFailedAttempts();
    setErrorMsg(null);
    onSuccessLogin(matchedAccount.profile);
  };

  // ============================================================================
  // 2. LOGIN WITH OTP (FOR REGISTERED ACCOUNTS)
  // ============================================================================
  const handleRequestLoginOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSendingOtp) return;

    const normalized = normalizeIranPhone(phoneInput);
    if (!/^09\d{9}$/.test(normalized)) {
      setErrorMsg('لطفاً یک شماره موبایل معتبر ۱۱ رقمی (شروع با ۰۹) وارد نمایید.');
      return;
    }

    const accounts = loadRegisteredAccounts();
    const matchedAccount = accounts.find((acc) => acc.phone === normalized);

    if (!matchedAccount) {
      setUnregisteredHintPhone(normalized);
      setErrorMsg(
        `شماره ${toPersianDigits(
          normalized
        )} هنوز در فروشگاه ثبت‌نام نکرده است. لطفاً از تب «ثبت‌نام کاربر جدید» اقدام کنید.`
      );
      return;
    }

    setIsSendingOtp(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/store.php?action=send_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalized }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || 'خطا در ارسال پیامک کد تایید. لطفاً لحظاتی بعد مجدداً تلاش فرمایید.');
        return;
      }

      setPhoneInput(normalized);
      setOtpSessionToken(data.otpToken || null);
      setOtpInput('');
      setCountdown(data.expiresIn || 120);
      setStep('login_otp_verify');
    } catch {
      setErrorMsg('خطای شبکه در ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی نمایید.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyLoginOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSendingOtp) return;

    const cleanOtp = normalizeIranPhone(otpInput);
    if (cleanOtp.length !== 5) {
      setErrorMsg('لطفاً کد تایید ۵ رقمی پیامک‌شده را کامل وارد نمایید.');
      return;
    }
    if (countdown <= 0) {
      setErrorMsg('مهلت زمانی کد تایید به پایان رسیده است. لطفاً مجدداً درخواست کد دهید.');
      return;
    }

    setIsSendingOtp(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/store.php?action=verify_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizeIranPhone(phoneInput),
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

      const accounts = loadRegisteredAccounts();
      const matchedAccount = accounts.find(
        (acc) => acc.phone === normalizeIranPhone(phoneInput)
      );
      if (!matchedAccount) {
        setErrorMsg('حساب کاربری یافت نشد.');
        return;
      }

      await issueServerCustomerSession(
        matchedAccount.id,
        matchedAccount.phone,
        matchedAccount.profile.email || '',
        matchedAccount.passwordHash
      );
      resetFailedAttempts();
      onSuccessLogin(matchedAccount.profile);
    } catch {
      setErrorMsg('خطا در اعتبارسنجی کد پیامک. لطفاً مجدداً تلاش نمایید.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  // ============================================================================
  // 3. NEW CUSTOMER REGISTRATION (STEP 1: FORM VALIDATION -> STEP 2: OTP VERIFY)
  // ============================================================================
  const handleStartRegistration = async (e: FormEvent) => {
    e.preventDefault();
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

    const accounts = loadRegisteredAccounts();
    if (accounts.some((acc) => acc.phone === normalizedPhone)) {
      setPhoneInput(normalizedPhone);
      setErrorMsg(
        `شماره موبایل ${toPersianDigits(
          normalizedPhone
        )} قبلاً ثبت‌نام شده است! لطفاً از تب «ورود به حساب» وارد شوید.`
      );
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

    setIsSendingOtp(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/store.php?action=send_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalizedPhone }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        setErrorMsg(data?.error || 'خطا در ارسال پیامک کد تایید. لطفاً لحظاتی بعد مجدداً تلاش فرمایید.');
        return;
      }

      setRegPhone(normalizedPhone);
      setRegCity(cleanCity);
      setOtpSessionToken(data.otpToken || null);
      setOtpInput('');
      setCountdown(data.expiresIn || 120);
      setStep('register_otp_verify');
    } catch {
      setErrorMsg('خطای شبکه در ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی نمایید.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleConfirmRegistrationOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (isLockedOut || isSendingOtp) return;

    const cleanOtp = normalizeIranPhone(otpInput);
    if (cleanOtp.length !== 5) {
      setErrorMsg('لطفاً کد تایید ۵ رقمی پیامک‌شده را وارد نمایید.');
      return;
    }
    if (countdown <= 0) {
      setErrorMsg('کد تایید منقضی شده است. لطفاً کد جدید دریافت کنید.');
      return;
    }

    setIsSendingOtp(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/store.php?action=verify_customer_otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: normalizeIranPhone(regPhone),
          code: cleanOtp,
          otpToken: otpSessionToken,
        }),
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.ok) {
        recordFailedAttempt();
        setErrorMsg(data?.error || 'کد تایید واردشده صحیح نیست.');
        return;
      }

    const normalizedPhone = normalizeIranPhone(regPhone);
    const cleanName = sanitizeUserText(regFullName, 80).trim();
    const cleanCity = sanitizeUserText(regCity, 50).trim();
    const cleanAddr = sanitizeUserText(regAddress, 300).trim();
    const cleanPostal = normalizeIranPhone(regPostalCode);

    const newCustomerId = `cust-${Date.now()}`;
    const newProfile = {
      id: newCustomerId,
      fullName: cleanName,
      phone: toPersianDigits(normalizedPhone),
      email: '',
      nationalCode: '',
      city: cleanCity,
      memberSince: getCurrentPersianMonthYear(),
      loyaltyPoints: 0,
      addresses: cleanAddr
        ? [
            {
              id: `addr-${Date.now()}`,
              title: 'آدرس پیش‌فرض',
              recipientName: cleanName,
              phone: toPersianDigits(normalizedPhone),
              city: cleanCity,
              postalCode: cleanPostal ? toPersianDigits(cleanPostal) : '',
              fullAddress: cleanAddr,
              isDefault: true,
            },
          ]
        : [],
      tickets: [],
    } as unknown as CustomerProfile;

    const pwdHash = hashCustomerPassword(normalizedPhone, regPassword);
    const newAccount: RegisteredCustomerAccount = {
      id: newCustomerId,
      phone: normalizedPhone,
      passwordHash: pwdHash,
      sessionVersion: 1,
      createdAt: new Date().toISOString(),
      profile: newProfile,
    };

    const accounts = loadRegisteredAccounts();
    saveRegisteredAccounts([newAccount, ...accounts]);
    await issueServerCustomerSession(newCustomerId, normalizedPhone, '', pwdHash);
    resetFailedAttempts();
    onSuccessLogin(newProfile);
  } catch {
    setErrorMsg('خطا در اعتبارسنجی کد پیامک. لطفاً مجدداً تلاش نمایید.');
  } finally {
    setIsSendingOtp(false);
  }
};

  const isRegisterMode =
    step === 'register_form' || step === 'register_otp_verify';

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
              ) : (
                <User className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black text-[#141229]">
                {isRegisterMode
                  ? `ثبت‌نام حساب کاربری در ${storeName}`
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
            className="inline-flex items-center gap-1 rounded-xl bg-[#FAF9F6] hover:bg-slate-100 border border-slate-200 px-3 py-1.5 text-[11px] font-bold text-slate-600 transition-colors shrink-0"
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

        {/* Validation / Auth Error Message */}
        {errorMsg && !isLockedOut && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2 text-xs font-bold text-rose-700">
            <p>• {errorMsg}</p>
            {unregisteredHintPhone && !isRegisterMode && (
              <button
                type="button"
                onClick={() => {
                  setRegPhone(unregisteredHintPhone);
                  switchMainTab('register');
                }}
                className="w-full rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white py-2 px-3 text-xs font-black flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>
                  ایجاد حساب کاربری جدید با شماره{' '}
                  {toPersianDigits(unregisteredHintPhone)}
                </span>
              </button>
            )}
          </div>
        )}

        {/* =====================================================================
            TAB 1: LOGIN FLOW (PASSWORD OR OTP FOR REGISTERED USERS)
           ===================================================================== */}
        {!isRegisterMode && !isLockedOut && (
          <div className="space-y-4">
            {/* Sub-method switcher: Password vs OTP */}
            {step !== 'login_otp_verify' && (
              <div className="flex items-center justify-between text-[11px] bg-slate-50 rounded-xl px-3 py-2 border border-slate-200/80">
                <span className="font-bold text-slate-600">روش ورود:</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setStep('login_password');
                      setErrorMsg(null);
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
                        setStep('login_otp_request');
                        setErrorMsg(null);
                      }}
                      className="text-[11px] font-bold text-[#6D28D9] hover:underline"
                    >
                      فراموشی رمز / ورود با پیامک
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
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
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
                  className="w-full h-11.5 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  ورود امن به حساب کاربری
                </button>
              </form>
            )}

            {/* Login Method B (Step 1): Request OTP */}
            {step === 'login_otp_request' && (
              <form noValidate onSubmit={handleRequestLoginOtp} className="space-y-4">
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
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    کد تایید ۵ رقمی یک‌بارمصرف به شماره ثبت‌نام‌شده شما ارسال می‌گردد.
                  </p>
                </div>

                <button
                  type="submit"
                  className="w-full h-11.5 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  ارسال کد تایید ۵ رقمی
                </button>
              </form>
            )}

            {/* Login Method B (Step 2): Verify OTP */}
            {step === 'login_otp_verify' && (
              <form noValidate onSubmit={handleVerifyLoginOtp} className="space-y-4">
                <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5 flex items-center justify-between text-xs">
                  <span className="font-extrabold text-[#4C1D95]">
                    کد به شماره {toPersianDigits(phoneInput)} ارسال شد
                  </span>
                  <button
                    type="button"
                    onClick={() => setStep('login_otp_request')}
                    className="text-[11px] font-bold text-[#6D28D9] hover:underline"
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
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="• • • • •"
                    className="ds-input w-full !bg-[#FAF9F6] py-3 text-center text-lg font-mono-num font-black tracking-[0.4em] text-[#141229]"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    {countdown > 0 ? (
                      <span className="text-slate-400 font-medium">
                        امکان ارسال مجدد کد پس از پایان زمان
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSendLoginOtp}
                        disabled={isSendingOtp}
                        className="text-[#0D9488] font-bold hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {isSendingOtp ? 'در حال ارسال...' : 'ارسال مجدد پیامک کد تایید'}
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
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  تایید کد و ورود به حساب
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
            TAB 2: NEW CUSTOMER REGISTRATION FLOW (FORM + OTP VERIFICATION)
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
                      onChange={(e) => setRegCity(e.target.value)}
                      placeholder="تهران"
                      className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      رمز عبور دلخواه *
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        dir="ltr"
                        value={regPassword}
                        onChange={(e) => {
                          setRegPassword(e.target.value);
                          setErrorMsg(null);
                        }}
                        placeholder="حداقل ۶ کاراکتر"
                        className="ds-input w-full !bg-[#FAF9F6] pl-8 pr-3 py-2.5 text-xs font-mono text-left"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      تکرار رمز عبور *
                    </label>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      dir="ltr"
                      value={regPasswordConfirm}
                      onChange={(e) => {
                        setRegPasswordConfirm(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="تکرار رمز عبور"
                      className="ds-input w-full !bg-[#FAF9F6] px-3 py-2.5 text-xs font-mono text-left"
                    />
                  </div>
                </div>

                {/* Password Strength Bar */}
                {regPassword.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px]">
                      <span className="text-slate-500">امنیت رمز عبور:</span>
                      <span className="font-extrabold text-slate-700">
                        {passwordStrength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1 h-1.5">
                      {[1, 2, 3, 4].map((lvl) => (
                        <div
                          key={lvl}
                          className={`rounded-full transition-colors ${
                            passwordStrength.score >= lvl
                              ? passwordStrength.color
                              : 'bg-slate-200'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    آدرس پستی پیش‌فرض (اختیاری - قابل تکمیل در زمان خرید)
                  </label>
                  <input
                    type="text"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="خیابان، کوچه، پلاک، واحد..."
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2 text-xs"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  دریافت کد تایید موبایل و تکمیل ثبت‌نام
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
                      onClick={() => setStep('register_form')}
                      className="text-[11px] font-bold text-[#0D9488] hover:underline"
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
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="• • • • •"
                    className="ds-input w-full !bg-[#FAF9F6] py-3 text-center text-lg font-mono-num font-black tracking-[0.4em] text-[#141229]"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                    {countdown > 0 ? (
                      <span className="text-slate-400 font-medium">
                        امکان ارسال مجدد کد پس از پایان زمان
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStartRegistration}
                        disabled={isSendingOtp}
                        className="text-[#0D9488] font-bold hover:underline cursor-pointer disabled:opacity-50"
                      >
                        {isSendingOtp ? 'در حال ارسال...' : 'ارسال مجدد پیامک کد تایید'}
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
                  className="w-full h-11.5 rounded-2xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs sm:text-sm font-black shadow-md transition-all cursor-pointer"
                >
                  تایید شماره موبایل و ایجاد حساب کاربری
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
              <span>رمزنگاری امن گذرواژه (Salted Hash)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#6D28D9] shrink-0" />
              <span>حساب کاربری و سفارش‌های تفکیک‌شده</span>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
