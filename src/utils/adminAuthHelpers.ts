export interface AdminCredentials {
  username: string;
  passwordHash: string;
  securityPin: string;
}

export const ADMIN_LOCKOUT_STORAGE_KEY = 'varvasayel_admin_lockout_v3';
export const ADMIN_SESSION_STORAGE_KEY = 'varvasayel_admin_session_v2';

export function toAsciiDigits(raw: string): string {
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



export function readAdminSessionData(): {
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

