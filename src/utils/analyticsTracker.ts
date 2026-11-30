export interface AnalyticsSummary {
  onlineUsersNow: number;
  totalPageViews: number;
  uniqueVisitors: number;
  todayPageViews: number;
}

export interface AnalyticsRecentVisit {
  id: string;
  timestamp: number;
  dateFa: string;
  visitorIdHash: string;
  ipMasked: string;
  path: string;
  pageTitle: string;
  productId?: number | null;
  productTitle?: string;
  referrerSource: 'google' | 'social' | 'referral' | 'direct' | string;
  referrerHost: string;
  utmSource?: string;
  utmMedium?: string;
  deviceType: 'mobile' | 'desktop' | 'tablet' | string;
  os: string;
  browser: string;
}

export interface AnalyticsReport {
  summary: AnalyticsSummary;
  sourceCounts: {
    google: number;
    social: number;
    referral: number;
    direct: number;
    [key: string]: number;
  };
  deviceCounts: {
    mobile: number;
    desktop: number;
    tablet: number;
    [key: string]: number;
  };
  browserCounts: Record<string, number>;
  osCounts: Record<string, number>;
  topPages: Record<string, { path: string; title: string; views: number }>;
  topProducts: Record<string, { id: number; title: string; views: number }>;
  recentVisits: AnalyticsRecentVisit[];
}

const VISITOR_ID_KEY = 'vrv_visitor_uid_v1';
const SESSION_ID_KEY = 'vrv_visitor_sid_v1';
const LOCAL_VISITS_LOG_KEY = 'vrv_analytics_local_log_v1';

function getOrCreateVisitorId(): string {
  try {
    let uid = localStorage.getItem(VISITOR_ID_KEY);
    if (!uid) {
      uid = 'v_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
      localStorage.setItem(VISITOR_ID_KEY, uid);
    }
    return uid;
  } catch {
    return 'v_anon_' + Math.random().toString(36).substring(2, 9);
  }
}

function getOrCreateSessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_ID_KEY);
    if (!sid) {
      sid = 's_' + Math.random().toString(36).substring(2, 11) + '_' + Date.now().toString(36);
      sessionStorage.setItem(SESSION_ID_KEY, sid);
    }
    return sid;
  } catch {
    return 's_anon_' + Math.random().toString(36).substring(2, 9);
  }
}

function detectDeviceEnvironment(): {
  deviceType: 'mobile' | 'desktop' | 'tablet';
  os: string;
  browser: string;
  screen: string;
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { deviceType: 'desktop', os: 'Unknown', browser: 'Unknown', screen: '' };
  }
  const ua = navigator.userAgent || '';
  let deviceType: 'mobile' | 'desktop' | 'tablet' = 'desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/i.test(ua))) {
    deviceType = 'tablet';
  } else if (/Mobile|Android|iPhone|iPod|IEMobile|Opera Mini/i.test(ua)) {
    deviceType = 'mobile';
  }

  let os = 'Other';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Other';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  const screen = window.screen ? `${window.screen.width}x${window.screen.height}` : '';
  return { deviceType, os, browser, screen };
}

function classifyClientReferrer(referrer: string, utmSource: string): {
  referrerSource: 'google' | 'social' | 'referral' | 'direct';
  referrerHost: string;
} {
  let refHost = '';
  if (referrer) {
    try {
      refHost = new URL(referrer).hostname.replace(/^www\./i, '').toLowerCase();
    } catch {
      refHost = '';
    }
  }
  const selfHost = typeof window !== 'undefined' ? window.location.hostname.replace(/^www\./i, '').toLowerCase() : '';
  if (refHost && refHost === selfHost) {
    refHost = '';
  }

  const combined = `${refHost} ${utmSource}`.toLowerCase();
  if (combined.includes('google.') || combined.includes('bing.') || combined.includes('yahoo.')) {
    return { referrerSource: 'google', referrerHost: refHost || 'google.com' };
  }
  if (
    combined.includes('instagram') ||
    combined.includes('t.me') ||
    combined.includes('telegram') ||
    combined.includes('whatsapp') ||
    combined.includes('rubika') ||
    combined.includes('eitaa') ||
    combined.includes('aparat') ||
    combined.includes('youtube') ||
    combined.includes('twitter') ||
    combined.includes('x.com')
  ) {
    return { referrerSource: 'social', referrerHost: refHost || utmSource || 'social' };
  }
  if (refHost !== '' || utmSource !== '') {
    return { referrerSource: 'referral', referrerHost: refHost || utmSource };
  }
  return { referrerSource: 'direct', referrerHost: '' };
}

function recordLocalVisitMirror(entry: AnalyticsRecentVisit): void {
  try {
    const raw = localStorage.getItem(LOCAL_VISITS_LOG_KEY);
    const list: AnalyticsRecentVisit[] = raw ? JSON.parse(raw) : [];
    const updated = [entry, ...list].slice(0, 300);
    localStorage.setItem(LOCAL_VISITS_LOG_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
}

export function getLocalAnalyticsFallback(): AnalyticsReport {
  let visits: AnalyticsRecentVisit[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_VISITS_LOG_KEY);
    if (raw) visits = JSON.parse(raw);
  } catch {
    visits = [];
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const todayStr = new Date().toISOString().slice(0, 10);
  const uniqueSet = new Set<string>();
  const onlineSet = new Set<string>();
  let todayPageViews = 0;

  const sourceCounts = { google: 0, social: 0, referral: 0, direct: 0 };
  const deviceCounts = { mobile: 0, desktop: 0, tablet: 0 };
  const browserCounts: Record<string, number> = {};
  const osCounts: Record<string, number> = {};
  const topPages: Record<string, { path: string; title: string; views: number }> = {};
  const topProducts: Record<string, { id: number; title: string; views: number }> = {};

  for (const v of visits) {
    uniqueSet.add(v.visitorIdHash);
    if (nowSec - v.timestamp <= 300) {
      onlineSet.add(v.visitorIdHash);
    }
    if (v.dateFa && v.dateFa.startsWith(todayStr)) {
      todayPageViews++;
    }
    const src = (v.referrerSource || 'direct') as keyof typeof sourceCounts;
    sourceCounts[src] = (sourceCounts[src] || 0) + 1;

    const dev = (v.deviceType || 'desktop') as keyof typeof deviceCounts;
    deviceCounts[dev] = (deviceCounts[dev] || 0) + 1;

    browserCounts[v.browser || 'Other'] = (browserCounts[v.browser || 'Other'] || 0) + 1;
    osCounts[v.os || 'Other'] = (osCounts[v.os || 'Other'] || 0) + 1;

    const pKey = v.path || '/';
    if (!topPages[pKey]) {
      topPages[pKey] = { path: pKey, title: v.pageTitle || pKey, views: 0 };
    }
    topPages[pKey].views++;

    if (v.productId && v.productId > 0) {
      const prodKey = String(v.productId);
      if (!topProducts[prodKey]) {
        topProducts[prodKey] = {
          id: v.productId,
          title: v.productTitle || `محصول #${v.productId}`,
          views: 0,
        };
      }
      topProducts[prodKey].views++;
    }
  }

  return {
    summary: {
      onlineUsersNow: Math.max(1, onlineSet.size),
      totalPageViews: visits.length,
      uniqueVisitors: Math.max(1, uniqueSet.size),
      todayPageViews,
    },
    sourceCounts,
    deviceCounts,
    browserCounts,
    osCounts,
    topPages,
    topProducts,
    recentVisits: visits.slice(0, 120),
  };
}

let lastTrackedKey = '';
let lastTrackedTimestamp = 0;

export async function trackLivePageVisit(params: {
  path: string;
  pageTitle: string;
  productId?: number | null;
  productTitle?: string;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  // Don't pollute customer traffic stats with admin portal internal tabs
  if (params.path.startsWith('/admin')) return;

  const dedupeKey = `${params.path}|${params.productId || ''}`;
  const nowMs = Date.now();
  if (dedupeKey === lastTrackedKey && nowMs - lastTrackedTimestamp < 2500) {
    return;
  }
  lastTrackedKey = dedupeKey;
  lastTrackedTimestamp = nowMs;

  const visitorId = getOrCreateVisitorId();
  const sessionId = getOrCreateSessionId();
  const { deviceType, os, browser, screen } = detectDeviceEnvironment();

  const searchParams = new URLSearchParams(window.location.search);
  const utmSource = searchParams.get('utm_source') || '';
  const utmMedium = searchParams.get('utm_medium') || '';
  const utmCampaign = searchParams.get('utm_campaign') || '';
  const referrer = document.referrer || '';

  const { referrerSource, referrerHost } = classifyClientReferrer(referrer, utmSource);
  const nowSec = Math.floor(nowMs / 1000);

  const localEntry: AnalyticsRecentVisit = {
    id: 'vst_' + Math.random().toString(36).substring(2, 10),
    timestamp: nowSec,
    dateFa: new Date().toISOString().replace('T', ' ').slice(0, 19),
    visitorIdHash: visitorId.slice(0, 12),
    ipMasked: 'بازدیدکننده زنده',
    path: params.path,
    pageTitle: params.pageTitle,
    productId: params.productId ?? null,
    productTitle: params.productTitle || '',
    referrerSource,
    referrerHost,
    utmSource,
    utmMedium,
    deviceType,
    os,
    browser,
  };

  recordLocalVisitMirror(localEntry);

  try {
    await fetch('/api/store.php?action=track_visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        visitorId,
        sessionId,
        path: params.path,
        pageTitle: params.pageTitle,
        productId: params.productId ?? null,
        productTitle: params.productTitle || '',
        referrer,
        utmSource,
        utmMedium,
        utmCampaign,
        screen,
      }),
    });
  } catch {
    // Offline or static preview fallback handled by localStorage mirror
  }
}

export async function fetchLiveAnalyticsReport(
  authHeaders: Record<string, string>
): Promise<AnalyticsReport> {
  try {
    const res = await fetch(`/api/store.php?action=get_analytics&_t=${Date.now()}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...authHeaders,
      },
      credentials: 'include',
    });

    if (res.ok) {
      const json = await res.json();
      if (json && json.ok && json.analytics) {
        return json.analytics as AnalyticsReport;
      }
    }
  } catch {
    // Fallback to local mirror
  }
  return getLocalAnalyticsFallback();
}
