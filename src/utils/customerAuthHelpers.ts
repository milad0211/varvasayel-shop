import { CustomerProfile, Order, SupportTicket } from '../types';
import { toPersianDigits } from './format';
import { sanitizeUserText } from './productSocialProof';

export interface RegisteredCustomerAccount {
  id: string;
  phone: string; // Normalized English 09xxxxxxxxx
  passwordHash: string;
  sessionVersion?: number;
  createdAt: string;
  profile: CustomerProfile;
}

export const ACCOUNTS_STORAGE_KEY = 'varvasayel_registered_accounts_v2';
export const AUTH_LOCKOUT_KEY = 'varvasayel_customer_lockout_v2';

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

export function hydrateServerProfile(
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

export interface LockoutState {
  failedCount: number;
  lockedUntil: number;
}

export function getLockoutState(): LockoutState {
  try {
    const raw = window.localStorage.getItem(AUTH_LOCKOUT_KEY);
    if (!raw) return { failedCount: 0, lockedUntil: 0 };
    return JSON.parse(raw) as LockoutState;
  } catch {
    return { failedCount: 0, lockedUntil: 0 };
  }
}

export function setLockoutState(state: LockoutState): void {
  try {
    window.localStorage.setItem(AUTH_LOCKOUT_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function evaluatePasswordStrength(password: string): {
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

