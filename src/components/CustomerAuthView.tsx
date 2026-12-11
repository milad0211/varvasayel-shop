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

import {
  ACCOUNTS_STORAGE_KEY,
  AUTH_LOCKOUT_KEY,
  getCustomerSessionToken,
  setCustomerSessionToken,
  clearCustomerSessionToken,
  normalizeIranPhone,
  hashCustomerPassword,
  loadRegisteredAccounts,
  saveRegisteredAccounts,
  isPlaceholderCustomerPhone,
  getCurrentPersianMonthYear,
  hydrateServerProfile,
  syncUpdatedProfileToAccount,
  syncCustomerWishlistToServer,
  fetchAuthenticatedCustomerData,
  logoutCustomerSessionOnServer,
  updateCustomerAccountPassword,
  getLockoutState,
  setLockoutState,
  evaluatePasswordStrength,
} from '../utils/customerAuthHelpers';
import type { LockoutState, RegisteredCustomerAccount } from '../utils/customerAuthHelpers';
export * from '../utils/customerAuthHelpers';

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
