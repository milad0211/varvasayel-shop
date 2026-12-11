import { GitCompare, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { AdminSection } from './components/AdminDashboardView';
import {
  clearAdminSession,
  getAdminAuthHeaders,
  isAdminSessionActive,
} from './utils/adminAuthHelpers';
import {
  fetchAuthenticatedCustomerData,
  getCustomerSessionToken,
  loadRegisteredAccounts,
  logoutCustomerSessionOnServer,
  normalizeIranPhone,
  saveRegisteredAccounts,
  syncCustomerWishlistToServer,
  syncUpdatedProfileToAccount,
} from './utils/customerAuthHelpers';
import type { CustomerTab } from './components/CustomerDashboardView';
import { GlobalFooter } from './components/GlobalFooter';
import { MobileBottomNav } from './components/MobileBottomNav';
import { Navbar } from './components/Navbar';
import { SafeImage } from './components/SafeImage';
import { SeoHeadManager } from './components/SeoHeadManager';
import { StorefrontView } from './components/StorefrontView';

// Lazy-loaded routes & widgets for ultra-fast initial FCP/LCP (<2s)
const AdminSecurityGate = lazy(() =>
  import('./components/AdminSecurityGate').then((m) => ({
    default: m.AdminSecurityGate,
  }))
);
const CustomerAuthView = lazy(() =>
  import('./components/CustomerAuthView').then((m) => ({
    default: m.CustomerAuthView,
  }))
);
const ProductDetailView = lazy(() =>
  import('./components/ProductDetailView').then((m) => ({
    default: m.ProductDetailView,
  }))
);
const ShopCatalogView = lazy(() =>
  import('./components/ShopCatalogView').then((m) => ({
    default: m.ShopCatalogView,
  }))
);
const SupportChatWidget = lazy(() =>
  import('./components/SupportChatWidget').then((m) => ({
    default: m.SupportChatWidget,
  }))
);
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then((m) => ({
    default: m.AdminDashboardView,
  }))
);
const BlogView = lazy(() =>
  import('./components/BlogView').then((m) => ({ default: m.BlogView }))
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const CompareWishlistView = lazy(() =>
  import('./components/CompareWishlistView').then((m) => ({
    default: m.CompareWishlistView,
  }))
);
const CustomerDashboardView = lazy(() =>
  import('./components/CustomerDashboardView').then((m) => ({
    default: m.CustomerDashboardView,
  }))
);
const StaticPagesView = lazy(() =>
  import('./components/StaticPagesView').then((m) => ({
    default: m.StaticPagesView,
  }))
);
const YaldaCampaignView = lazy(() =>
  import('./components/YaldaCampaignView').then((m) => ({
    default: m.YaldaCampaignView,
  }))
);
import {
  CATEGORIES_META,
  INITIAL_BLOG_POSTS,
  INITIAL_COUPONS,
  INITIAL_CUSTOMER_PROFILE,
  INITIAL_GATEWAY_CONFIG,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_THEME_CONFIG,
} from './data/initialStoreData';
import {
  AppView,
  BlogPost,
  CartItem,
  CategoryId,
  CategoryMeta,
  Coupon,
  CustomerProfile,
  Order,
  PaymentGatewayConfig,
  Product,
  ProductQuestion,
  ProductReview,
  StaticPageId,
  SupportTicket,
  ThemeConfig,
} from './types';
import { trackLivePageVisit } from './utils/analyticsTracker';
import { toPersianDigits } from './utils/format';
import {
  buildInitialPendingQuestions,
  buildInitialPendingReviews,
} from './utils/productSocialProof';
import { buildRoutePath, parseUrlToRouteState } from './utils/urlRouter';

const STORAGE_KEYS = {
  config: 'varvasayel_config_v15',
  products: 'varvasayel_products_v15',
  categories: 'varvasayel_categories_v15',
  cart: 'varvasayel_cart_v15',
  orders: 'varvasayel_orders_v15',
  coupons: 'varvasayel_coupons_v15',
  tickets: 'varvasayel_tickets_v15',
  customer: 'varvasayel_customer_v15',
  wishlist: 'varvasayel_wishlist_v15',
  compare: 'varvasayel_compare_v15',
  reviews: 'varvasayel_reviews_v15',
  questions: 'varvasayel_questions_v15',
  customerAuth: 'varvasayel_customer_auth_v15',
  gatewayConfig: 'varvasayel_gateway_config_v15',
};

const EMPTY_GUEST_PROFILE: CustomerProfile = {
  id: 'guest',
  fullName: '',
  phone: '',
  email: '',
  nationalCode: '',
  city: '',
  memberSince: '',
  loyaltyPoints: 0,
  addresses: [],
  tickets: [],
};

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mergeOrdersByTrackingCode(primary: Order[], secondary: Order[]): Order[] {
  const seen = new Set<string>();
  const merged: Order[] = [];
  for (const ord of [...primary, ...secondary]) {
    if (ord && ord.trackingCode && !seen.has(ord.trackingCode)) {
      seen.add(ord.trackingCode);
      merged.push(ord);
    }
  }
  return merged;
}

const LEGACY_DEMO_TICKET_IDS = new Set(['TCK-4105', 'TCK-4091']);

function sanitizeTicketsList(list: SupportTicket[]): SupportTicket[] {
  if (!Array.isArray(list)) return [];
  return list.filter((tck) => tck && tck.id && !LEGACY_DEMO_TICKET_IDS.has(tck.id));
}

function mergeTicketsById(
  primary: SupportTicket[],
  secondary: SupportTicket[]
): SupportTicket[] {
  const byId = new Map<string, SupportTicket>();
  const orderedIds: string[] = [];

  for (const tck of sanitizeTicketsList(primary)) {
    if (!byId.has(tck.id)) {
      byId.set(tck.id, tck);
      orderedIds.push(tck.id);
    }
  }
  for (const tck of sanitizeTicketsList(secondary)) {
    const existing = byId.get(tck.id);
    if (!existing) {
      byId.set(tck.id, tck);
      orderedIds.push(tck.id);
      continue;
    }
    const existingMsgCount = Array.isArray(existing.messages) ? existing.messages.length : 0;
    const incomingMsgCount = Array.isArray(tck.messages) ? tck.messages.length : 0;
    if (incomingMsgCount > existingMsgCount) {
      byId.set(tck.id, {
        ...existing,
        ...tck,
        messages: tck.messages,
      });
    } else if (!existing.adminReply && tck.adminReply) {
      // Never drop an existing admin reply when merging with a stale local ticket copy
      byId.set(tck.id, {
        ...existing,
        adminReply: tck.adminReply,
        status:
          existing.status === 'closed'
            ? 'closed'
            : tck.status === 'answered'
            ? 'answered'
            : existing.status,
      });
    }
  }
  return orderedIds.map((id) => byId.get(id)!).filter(Boolean);
}

function sanitizeCustomerProfileState(profile: CustomerProfile): CustomerProfile {
  if (!profile || typeof profile !== 'object') return EMPTY_GUEST_PROFILE;
  const rawPhone = String(profile.phone || '').trim();
  const isFakePhone =
    rawPhone === '09120000000' ||
    rawPhone === '۰۹۱۲۰۰۰۰۰۰۰' ||
    /^09120{7}$/.test(rawPhone);
  const cleanedAddresses = Array.isArray(profile.addresses)
    ? profile.addresses.filter(
        (a) =>
          a &&
          !String(a.fullAddress || '').includes('سعادت‌آباد، بلوار دریا، پلاک ۴۲') &&
          !String(a.fullAddress || '').includes('بالاتر از میدان ونک، برج نگار')
      )
    : [];
  const rawCity = String(profile.city || '').trim();
  // Strip legacy auto-filled default 'تهران' if user has no saved address or had fake phone
  const cleanCity =
    rawCity === 'تهران' && (isFakePhone || !rawPhone || cleanedAddresses.length === 0)
      ? ''
      : rawCity;
  const rawNat = String(profile.nationalCode || '').trim();
  return {
    ...profile,
    phone: isFakePhone ? '' : rawPhone,
    city: cleanCity,
    nationalCode: rawNat === '—' ? '' : rawNat,
    loyaltyPoints: profile.loyaltyPoints === 150 ? 0 : Math.max(0, Number(profile.loyaltyPoints || 0)),
    addresses: cleanedAddresses,
    tickets: sanitizeTicketsList(profile.tickets || []),
  };
}

function sanitizeCouponsList(list: Coupon[]): Coupon[] {
  if (!Array.isArray(list) || list.length === 0) return INITIAL_COUPONS;
  return list.filter(
    (c) => c && c.code && !['WELCOME10', 'VARVASAYEL5', 'FREESHIP', 'SNAPP5'].includes(c.code)
  );
}

function sanitizeWishlistIds(list: string[], allowAllValidStrings = false): string[] {
  if (!Array.isArray(list)) return [];
  if (
    !allowAllValidStrings &&
    list.length === 2 &&
    list[0] === 'src-shower-08' &&
    list[1] === 'sup-watch-11'
  ) {
    return [];
  }
  const clean = list.filter((id): id is string => typeof id === 'string' && id.trim() !== '');
  if (allowAllValidStrings || clean.length > 0) {
    return Array.from(new Set(clean));
  }
  return [];
}

function getCustomerWishlistStorageKey(profile: CustomerProfile): string | null {
  if (!profile || typeof profile !== 'object') return null;
  const normPhone = normalizeIranPhone(String(profile.phone || ''));
  if (/^09\d{9}$/.test(normPhone)) {
    return `varvasayel_user_wishlist_v1_${normPhone}`;
  }
  const cleanId = String(profile.id || '').trim();
  if (cleanId && cleanId !== 'guest') {
    return `varvasayel_user_wishlist_v1_${cleanId}`;
  }
  return null;
}

function ensureCatalogProductImages(list: Product[]): Product[] {
  if (!Array.isArray(list) || list.length === 0) return INITIAL_PRODUCTS;
  const seedById = new Map<string, Product>();
  const seedBySku = new Map<string, Product>();
  for (const sp of INITIAL_PRODUCTS) {
    seedById.set(sp.id, sp);
    if (sp.sku) seedBySku.set(sp.sku, sp);
  }
  return list.map((p) => {
    const seed = seedById.get(p.id) || (p.sku ? seedBySku.get(p.sku) : undefined);
    if (!seed) return p;
    const hasValidPrimary =
      typeof p.image === 'string' &&
      p.image.trim().length > 0 &&
      !p.image.startsWith('visual:');
    const hasValidGallery =
      Array.isArray(p.images) &&
      p.images.length > 0 &&
      p.images.every((img) => typeof img === 'string' && !img.startsWith('visual:'));
    return {
      ...p,
      image: hasValidPrimary ? p.image : seed.image,
      images: hasValidGallery ? p.images : seed.images,
    };
  });
}

function sanitizeThemeConfigState(cfg: ThemeConfig): ThemeConfig {
  if (!cfg || typeof cfg !== 'object') return INITIAL_THEME_CONFIG;
  return {
    ...INITIAL_THEME_CONFIG,
    ...cfg,
  };
}

function sanitizeGatewayConfigState(
  gw: PaymentGatewayConfig
): PaymentGatewayConfig {
  if (!gw || typeof gw !== 'object') return INITIAL_GATEWAY_CONFIG;
  const rawZibal = String(gw.zibalMerchantId || '').trim();
  const validProviders: PaymentGatewayConfig['activeProvider'][] = [
    'zibal',
    'zarinpal',
    'idpay',
  ];
  const provider = validProviders.includes(gw.activeProvider)
    ? gw.activeProvider
    : INITIAL_GATEWAY_CONFIG.activeProvider;
  const mode = gw.ipgMode === 'sandbox' ? 'sandbox' : 'live';
  return {
    ...INITIAL_GATEWAY_CONFIG,
    ...gw,
    activeProvider: provider,
    ipgMode: mode,
    zibalMerchantId: rawZibal && rawZibal !== 'zibal' ? rawZibal : '',
  };
}

export default function App() {
  const [config, setConfig] = useState<ThemeConfig>(() =>
    sanitizeThemeConfigState(
      loadStored(STORAGE_KEYS.config, INITIAL_THEME_CONFIG)
    )
  );
  const [gatewayConfig, setGatewayConfig] = useState<PaymentGatewayConfig>(() =>
    sanitizeGatewayConfigState(
      loadStored(STORAGE_KEYS.gatewayConfig, INITIAL_GATEWAY_CONFIG)
    )
  );
  const [products, setProducts] = useState<Product[]>(() =>
    ensureCatalogProductImages(loadStored(STORAGE_KEYS.products, INITIAL_PRODUCTS))
  );
  const [categories, setCategories] = useState<CategoryMeta[]>(() =>
    loadStored(STORAGE_KEYS.categories, CATEGORIES_META)
  );
  const [cart, setCart] = useState<CartItem[]>(() =>
    loadStored(STORAGE_KEYS.cart, [])
  );
  const [orders, setOrders] = useState<Order[]>(() => {
    const stored = loadStored<Order[]>(STORAGE_KEYS.orders, INITIAL_ORDERS);
    return mergeOrdersByTrackingCode(stored, INITIAL_ORDERS);
  });
  const [coupons, setCoupons] = useState<Coupon[]>(() =>
    sanitizeCouponsList(loadStored(STORAGE_KEYS.coupons, INITIAL_COUPONS))
  );
  const [allTickets, setAllTickets] = useState<SupportTicket[]>(() => {
    const stored = loadStored<SupportTicket[]>(
      STORAGE_KEYS.tickets,
      INITIAL_CUSTOMER_PROFILE.tickets
    );
    return mergeTicketsById(stored, INITIAL_CUSTOMER_PROFILE.tickets);
  });
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile>(() =>
    sanitizeCustomerProfileState(loadStored(STORAGE_KEYS.customer, EMPTY_GUEST_PROFILE))
  );
  const [isCustomerLoggedIn, setIsCustomerLoggedIn] = useState<boolean>(() => {
    const storedAuth = loadStored(STORAGE_KEYS.customerAuth, false);
    const storedCust = sanitizeCustomerProfileState(
      loadStored(STORAGE_KEYS.customer, EMPTY_GUEST_PROFILE)
    );
    return Boolean(
      storedAuth &&
        storedCust.fullName &&
        (storedCust.phone || storedCust.email || storedCust.id !== 'guest')
    );
  });
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => {
    const storedAuth = loadStored(STORAGE_KEYS.customerAuth, false);
    const storedCust = sanitizeCustomerProfileState(
      loadStored(STORAGE_KEYS.customer, EMPTY_GUEST_PROFILE)
    );
    const loggedInInit = Boolean(
      storedAuth &&
        storedCust.fullName &&
        (storedCust.phone || storedCust.email || storedCust.id !== 'guest')
    );
    if (loggedInInit) {
      const userKey = getCustomerWishlistStorageKey(storedCust);
      const fromUserStorage = userKey ? loadStored<string[]>(userKey, []) : [];
      const fromProfile = Array.isArray(storedCust.wishlistIds) ? storedCust.wishlistIds : [];
      return sanitizeWishlistIds(
        fromProfile.length > 0 ? fromProfile : fromUserStorage,
        true
      );
    }
    return sanitizeWishlistIds(loadStored(STORAGE_KEYS.wishlist, []));
  });
  const [compareIds, setCompareIds] = useState<string[]>(() =>
    loadStored(STORAGE_KEYS.compare, [])
  );
  const [moderationReviews, setModerationReviews] = useState<ProductReview[]>(() =>
    loadStored(STORAGE_KEYS.reviews, buildInitialPendingReviews(INITIAL_PRODUCTS))
  );
  const [moderationQuestions, setModerationQuestions] = useState<ProductQuestion[]>(() =>
    loadStored(STORAGE_KEYS.questions, buildInitialPendingQuestions(INITIAL_PRODUCTS))
  );
  const [adminVerified, setAdminVerified] = useState<boolean>(() =>
    isAdminSessionActive()
  );

  const [blogPosts, setBlogPosts] = useState<BlogPost[]>(INITIAL_BLOG_POSTS);
  const blogPostsLoadedRef = useRef(false);
  const blogPostsRef = useRef<BlogPost[]>(INITIAL_BLOG_POSTS);
  blogPostsRef.current = blogPosts;

  // Parse initial URL route on first load
  const initialRoute = parseUrlToRouteState(
    typeof window !== 'undefined' ? window.location.pathname : '/',
    typeof window !== 'undefined' ? window.location.search : '',
    typeof window !== 'undefined' ? window.location.hash : '',
    products,
    blogPosts,
    categories
  );

  const [activeView, setActiveView] = useState<AppView>(initialRoute.activeView);
  const [adminInitialSection, setAdminInitialSection] =
    useState<AdminSection>('overview');
  const [shopCategory, setShopCategory] = useState<CategoryId>(
    initialRoute.shopCategory ?? 'all'
  );
  const [shopSubcategory, setShopSubcategory] = useState<string>(
    initialRoute.shopSubcategory ?? ''
  );
  const [shopSearchQuery, setShopSearchQuery] = useState<string>(
    initialRoute.searchQuery ?? ''
  );
  const [activeStaticPage, setActiveStaticPage] = useState<StaticPageId>(
    initialRoute.activeStaticPage ?? 'about'
  );
  const [selectedBlogPostId, setSelectedBlogPostId] = useState<string | null>(
    initialRoute.selectedBlogPostId ?? null
  );
  const [selectedProduct, setSelectedProduct] = useState<Product>(
    () => initialRoute.selectedProduct ?? products[0] ?? INITIAL_PRODUCTS[0]
  );
  const [authTab, setAuthTab] = useState<'login' | 'register'>(
    initialRoute.authTab ?? 'login'
  );
  const [customerTab, setCustomerTab] = useState<CustomerTab>(
    initialRoute.customerTab ?? 'overview'
  );
  const [cartOpen, setCartOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const sp = new URLSearchParams(window.location.search);
    return (
      sp.get('payment_callback') === '1' ||
      Boolean(sp.get('Authority')) ||
      Boolean(sp.get('trackId'))
    );
  });
  const [trackingCodeFocus, setTrackingCodeFocus] = useState<string>(
    initialRoute.trackingCodeFocus ?? ''
  );

  const isHandlingPopState = useRef(false);
  const hasLoadedServerRef = useRef(false);
  const lastLocalMutationRef = useRef(0);
  const suppressNextAutoPushRef = useRef(false);

  // Bidirectional URL Synchronization: Push clean URL whenever route state changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isHandlingPopState.current) {
      isHandlingPopState.current = false;
      return;
    }

    const nextPath = buildRoutePath(
      {
        activeView,
        selectedProduct,
        selectedBlogPostId,
        shopCategory,
        shopSubcategory,
        searchQuery: shopSearchQuery,
        activeStaticPage,
        trackingCodeFocus,
        isCustomerLoggedIn,
        authTab,
        customerTab,
      },
      INITIAL_BLOG_POSTS
    );

    try {
      const currentFull = `${decodeURIComponent(window.location.pathname)}${window.location.search}`;
      const nextDecoded = decodeURIComponent(nextPath);
      if (currentFull !== nextDecoded) {
        window.history.pushState({ path: nextPath }, '', nextPath);
      }
    } catch {
      const currentFull = `${window.location.pathname}${window.location.search}`;
      if (currentFull !== nextPath) {
        try {
          window.history.pushState({ path: nextPath }, '', nextPath);
        } catch {
          // Ignore sandboxed history errors
        }
      }
    }

    // Track real-time visitor analytics (pageviews, entry sources, product views)
    const numericProdId =
      activeView === 'product' && selectedProduct
        ? Number(String(selectedProduct.id).replace(/\D/g, '')) || 1
        : null;
    trackLivePageVisit({
      path: nextPath,
      pageTitle:
        activeView === 'product' && selectedProduct
          ? selectedProduct.title
          : activeView === 'shop'
          ? `فروشگاه (${shopCategory})`
          : activeView === 'blog'
          ? 'مجله تخصصی وروسایل'
          : config.storeName,
      productId: numericProdId,
      productTitle: activeView === 'product' ? selectedProduct?.title : '',
    });
  }, [
    activeView,
    selectedProduct,
    selectedBlogPostId,
    shopCategory,
    shopSubcategory,
    shopSearchQuery,
    activeStaticPage,
    trackingCodeFocus,
    isCustomerLoggedIn,
    authTab,
    customerTab,
    config.storeName,
  ]);

  // Listen for Browser Back/Forward (popstate) & hidden Admin keyboard shortcut (Ctrl+Shift+A)
  useEffect(() => {
    const handlePopOrHash = () => {
      isHandlingPopState.current = true;
      const parsed = parseUrlToRouteState(
        window.location.pathname,
        window.location.search,
        window.location.hash,
        products,
        INITIAL_BLOG_POSTS,
        categories
      );
      setActiveView(parsed.activeView);
      if (parsed.selectedProduct) setSelectedProduct(parsed.selectedProduct);
      if (parsed.selectedBlogPostId !== undefined) {
        setSelectedBlogPostId(parsed.selectedBlogPostId);
      }
      if (parsed.shopCategory) setShopCategory(parsed.shopCategory);
      if (parsed.shopSubcategory !== undefined) {
        setShopSubcategory(parsed.shopSubcategory);
      }
      if (parsed.searchQuery !== undefined) {
        setShopSearchQuery(parsed.searchQuery);
      }
      if (parsed.activeStaticPage) setActiveStaticPage(parsed.activeStaticPage);
      if (parsed.trackingCodeFocus) setTrackingCodeFocus(parsed.trackingCodeFocus);
      if (parsed.authTab) setAuthTab(parsed.authTab);
      if (parsed.customerTab) setCustomerTab(parsed.customerTab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setActiveView('admin');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    window.addEventListener('popstate', handlePopOrHash);
    window.addEventListener('hashchange', handlePopOrHash);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', handlePopOrHash);
      window.removeEventListener('hashchange', handlePopOrHash);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [products, categories]);

  // Cross-Tab localStorage Synchronization (instant sync when Admin & Customer are in 2 tabs)
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (!e.key || !e.newValue) return;
      try {
        if (e.key === STORAGE_KEYS.orders) {
          const parsedOrders = JSON.parse(e.newValue) as Order[];
          if (Array.isArray(parsedOrders)) {
            setOrders((prev) => mergeOrdersByTrackingCode(parsedOrders, prev));
          }
        } else if (e.key === STORAGE_KEYS.tickets) {
          const parsedTickets = JSON.parse(e.newValue) as SupportTicket[];
          if (Array.isArray(parsedTickets)) {
            setAllTickets((prev) => mergeTicketsById(parsedTickets, prev));
          }
        } else if (e.key === STORAGE_KEYS.products) {
          const parsedProducts = JSON.parse(e.newValue) as Product[];
          if (Array.isArray(parsedProducts) && parsedProducts.length > 0) {
            setProducts(parsedProducts);
          }
        } else if (e.key === STORAGE_KEYS.reviews) {
          const parsedReviews = JSON.parse(e.newValue) as ProductReview[];
          if (Array.isArray(parsedReviews)) {
            setModerationReviews(parsedReviews);
          }
        } else if (e.key === STORAGE_KEYS.questions) {
          const parsedQuestions = JSON.parse(e.newValue) as ProductQuestion[];
          if (Array.isArray(parsedQuestions)) {
            setModerationQuestions(parsedQuestions);
          }
        }
      } catch {
        // Ignore parse errors
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Reusable function to pull latest state from /api/store.php (role-separated for public vs authenticated admin)
  const pullLatestFromServer = useCallback(async (forcePull = false) => {
    if (!forcePull && Date.now() - lastLocalMutationRef.current < 6000) {
      return;
    }
    const pullStartedAt = Date.now();
    try {
      const res = await fetch(`/api/store.php?action=load&_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
      });
      if (!res.ok) {
        hasLoadedServerRef.current = true;
        return;
      }
      const payload = await res.json();
      if (!payload || typeof payload !== 'object') {
        hasLoadedServerRef.current = true;
        return;
      }
      // CRITICAL: Discard stale poll response if ANY local admin mutation happened while fetch was in flight!
      if (!forcePull && lastLocalMutationRef.current >= pullStartedAt) {
        hasLoadedServerRef.current = true;
        return;
      }
      suppressNextAutoPushRef.current = true;

      // Support both v2 ({ ok: true, data: { ... } }) and v1 ({ orders: [...], products: [...] })
      const d =
        payload.data && typeof payload.data === 'object' ? payload.data : payload;
      const isAdminRole = payload.role === 'admin';

      if (d.config && d.config.storeName) {
        setConfig((prev) => sanitizeThemeConfigState({ ...prev, ...d.config }));
      }
      if (d.gatewayConfig && d.gatewayConfig.activeProvider) {
        setGatewayConfig((prev) =>
          sanitizeGatewayConfigState({
            ...prev,
            ...d.gatewayConfig,
            zarinpalMerchantId:
              d.gatewayConfig.zarinpalMerchantId || prev.zarinpalMerchantId,
            zibalMerchantId:
              d.gatewayConfig.zibalMerchantId &&
              d.gatewayConfig.zibalMerchantId !== 'zibal'
                ? d.gatewayConfig.zibalMerchantId
                : prev.zibalMerchantId || '',
          })
        );
      }
      if (Array.isArray(d.products) && d.products.length > 0) {
        const hydratedProducts = ensureCatalogProductImages(d.products);
        setProducts(hydratedProducts);
        if (typeof window !== 'undefined' && /^\/product\//i.test(window.location.pathname)) {
          const reparsed = parseUrlToRouteState(
            window.location.pathname,
            window.location.search,
            window.location.hash,
            hydratedProducts,
            blogPostsRef.current,
            Array.isArray(d.categories) && d.categories.length > 0 ? d.categories : categories
          );
          if (reparsed.selectedProduct) {
            setSelectedProduct(reparsed.selectedProduct);
          }
        }
      }
      if (Array.isArray(d.categories) && d.categories.length > 0) {
        setCategories(d.categories);
      }
      if (Array.isArray(d.orders) && (d.orders.length > 0 || isAdminRole)) {
        setOrders((prev) =>
          isAdminRole ? d.orders : mergeOrdersByTrackingCode(d.orders, prev)
        );
      }
      if (Array.isArray(d.tickets) && (d.tickets.length > 0 || isAdminRole)) {
        setAllTickets((prev) =>
          isAdminRole ? d.tickets : mergeTicketsById(d.tickets, prev)
        );
      }
      if (Array.isArray(d.coupons) && (d.coupons.length > 0 || isAdminRole)) {
        setCoupons(d.coupons);
      }
      if (Array.isArray(d.reviews) && (d.reviews.length > 0 || isAdminRole)) {
        setModerationReviews(d.reviews);
      }
      if (Array.isArray(d.questions) && (d.questions.length > 0 || isAdminRole)) {
        setModerationQuestions(d.questions);
      }
      if (Array.isArray(d.registeredAccounts) && d.registeredAccounts.length > 0) {
        const localAccs = loadRegisteredAccounts();
        const phoneMap = new Map<string, (typeof localAccs)[number]>();
        for (const acc of [...d.registeredAccounts, ...localAccs]) {
          if (acc && acc.phone && !phoneMap.has(acc.phone)) {
            phoneMap.set(acc.phone, acc);
          }
        }
        saveRegisteredAccounts(Array.from(phoneMap.values()));
      }
    } catch {
      // Fallback to localStorage seamlessly in preview/offline environments
    } finally {
      hasLoadedServerRef.current = true;
    }
  }, []);

  // Lazy-load full 260KB long-form blog articles ONLY when entering the Blog view
  useEffect(() => {
    if (activeView !== 'blog' || blogPostsLoadedRef.current) return;
    blogPostsLoadedRef.current = true;
    import('./data/blogPostsData')
      .then((mod) => {
        if (Array.isArray(mod.INITIAL_BLOG_POSTS) && mod.INITIAL_BLOG_POSTS.length > 0) {
          setBlogPosts(mod.INITIAL_BLOG_POSTS);
        }
      })
      .catch(() => {
        blogPostsLoadedRef.current = false;
      });
  }, [activeView]);

  // Initial load from /api/store.php + automatic background OTA push to varvasayel.ir
  useEffect(() => {
    const isHome =
      typeof window !== 'undefined' &&
      (window.location.pathname === '/' || window.location.pathname === '');
    let triggered = false;
    const triggerPull = () => {
      if (triggered) return;
      triggered = true;
      pullLatestFromServer();
    };
    const timer = isHome ? window.setTimeout(triggerPull, 2200) : null;
    if (!isHome) {
      triggerPull();
    } else if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', triggerPull, { once: true, passive: true });
      window.addEventListener('keydown', triggerPull, { once: true, passive: true });
      window.addEventListener('scroll', triggerPull, { once: true, passive: true });
    }

    if (
      typeof window !== 'undefined' &&
      !window.location.hostname.includes('varvasayel.ir')
    ) {
      import('./utils/cpanelPackageBuilder')
        .then(({ pushLiveOtaToVarvasayelDomain }) =>
          pushLiveOtaToVarvasayelDomain('https://varvasayel.ir', {
            config,
            products,
            categories,
            orders,
            coupons,
            reviews: moderationReviews,
            questions: moderationQuestions,
          })
        )
        .catch(() => {
          // Silent if OTA is not yet extracted on host
        });
    }
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointerdown', triggerPull);
        window.removeEventListener('keydown', triggerPull);
        window.removeEventListener('scroll', triggerPull);
      }
    };
  }, [pullLatestFromServer]);

  // Live polling when Admin Panel or Order Tracking is open so new customer orders appear immediately
  useEffect(() => {
    if (activeView !== 'admin' && activeView !== 'tracking') return;
    pullLatestFromServer();
    const interval = window.setInterval(() => {
      pullLatestFromServer();
    }, 5000);
    return () => window.clearInterval(interval);
  }, [activeView, pullLatestFromServer]);

  // Propagate live Design System accent token to CSS variables
  useEffect(() => {
    document.documentElement.style.setProperty('--ds-accent', config.accentColor);
    try {
      window.localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config));
    } catch {
      // Ignore quota errors
    }
  }, [config]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.gatewayConfig,
        JSON.stringify(gatewayConfig)
      );
    } catch {
      // Ignore quota errors
    }
  }, [gatewayConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(products));
    } catch {
      // Ignore quota errors
    }
  }, [products]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(categories));
    } catch {
      // Ignore quota errors
    }
  }, [categories]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cart));
    } catch {
      // Ignore quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
    } catch {
      // Ignore quota errors
    }
  }, [orders]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.coupons, JSON.stringify(coupons));
    } catch {
      // Ignore quota errors
    }
  }, [coupons]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.tickets, JSON.stringify(allTickets));
    } catch {
      // Ignore quota errors
    }
  }, [allTickets]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.customer,
        JSON.stringify(customerProfile)
      );
    } catch {
      // Ignore quota errors
    }
  }, [customerProfile]);

  // Persist wishlist cleanly: per-account storage when logged in, guest storage only when logged out
  useEffect(() => {
    try {
      if (isCustomerLoggedIn) {
        const userKey = getCustomerWishlistStorageKey(customerProfile);
        if (userKey) {
          window.localStorage.setItem(userKey, JSON.stringify(wishlistIds));
        }
      } else {
        window.localStorage.setItem(STORAGE_KEYS.wishlist, JSON.stringify(wishlistIds));
      }
    } catch {
      // Ignore quota errors
    }
  }, [wishlistIds, isCustomerLoggedIn, customerProfile]);

  const ordersRef = useRef<Order[]>(orders);
  ordersRef.current = orders;
  const customerProfileRef = useRef<CustomerProfile>(customerProfile);
  customerProfileRef.current = customerProfile;

  // Authoritative live hydration of logged-in customer's orders, tickets, wishlist & profile from MySQL
  const refreshCustomerDataNow = useCallback(async () => {
    if (!isCustomerLoggedIn) return;
    const serverData = await fetchAuthenticatedCustomerData();
    if (!serverData) {
      // Strict Account Isolation: Never fall back to unauthenticated phone lookup when Customer JWT is missing/expired.
      return;
    }

    if (Array.isArray(serverData.orders)) {
      setOrders((prev) => {
        const next = isAdminSessionActive()
          ? mergeOrdersByTrackingCode(serverData.orders!, prev)
          : mergeOrdersByTrackingCode(serverData.orders!, []);
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
        try {
          window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(next));
        } catch {
          // Ignore quota errors
        }
        return next;
      });
    }

    if (Array.isArray(serverData.tickets)) {
      setAllTickets((prev) => {
        const next = isAdminSessionActive()
          ? mergeTicketsById(serverData.tickets!, prev)
          : mergeTicketsById(serverData.tickets!, []);
        if (JSON.stringify(prev) === JSON.stringify(next)) return prev;
        try {
          window.localStorage.setItem(STORAGE_KEYS.tickets, JSON.stringify(next));
        } catch {
          // Ignore quota errors
        }
        return next;
      });
    }

    if (Array.isArray(serverData.wishlistIds)) {
      const cleanServerIds = sanitizeWishlistIds(serverData.wishlistIds, true);
      setWishlistIds((prev) =>
        JSON.stringify(prev) === JSON.stringify(cleanServerIds) ? prev : cleanServerIds
      );
    }

    setCustomerProfile((prev) => {
      const mergedProfile: CustomerProfile = {
        ...prev,
        ...(serverData.profile
          ? {
              id: serverData.profile.id || prev.id,
              fullName: serverData.profile.fullName || prev.fullName,
              phone: serverData.profile.phone || prev.phone,
              email: serverData.profile.email || prev.email,
              city: serverData.profile.city || prev.city,
              nationalCode: serverData.profile.nationalCode || prev.nationalCode,
              avatarUrl:
                serverData.profile.avatarUrl && serverData.profile.avatarUrl.trim() !== ''
                  ? serverData.profile.avatarUrl
                  : prev.avatarUrl || '',
              memberSince: serverData.profile.memberSince || prev.memberSince,
              loyaltyPoints: serverData.profile.loyaltyPoints ?? prev.loyaltyPoints,
              addresses:
                serverData.profile.addresses && serverData.profile.addresses.length > 0
                  ? serverData.profile.addresses
                  : prev.addresses,
            }
          : {}),
        ...(Array.isArray(serverData.tickets)
          ? { tickets: serverData.tickets }
          : {}),
        ...(Array.isArray(serverData.wishlistIds)
          ? { wishlistIds: sanitizeWishlistIds(serverData.wishlistIds, true) }
          : {}),
      };
      // Prevent needless object identity churn during 6-second polling (preserves active form inputs!)
      if (JSON.stringify(prev) === JSON.stringify(mergedProfile)) {
        return prev;
      }
      return mergedProfile;
    });
  }, [isCustomerLoggedIn]);

  // Re-hydrate immediately on login, view change, or customer tab switch (e.g. Overview -> Orders)
  useEffect(() => {
    if (!isCustomerLoggedIn) return;
    refreshCustomerDataNow();
  }, [isCustomerLoggedIn, activeView, customerTab, refreshCustomerDataNow]);

  // Live 6-second polling + instant window focus/visibility/cross-tab refresh while viewing Customer Panel or Tracking
  useEffect(() => {
    if (!isCustomerLoggedIn) return;
    if (activeView !== 'account' && activeView !== 'tracking') return;

    const interval = window.setInterval(() => {
      refreshCustomerDataNow();
    }, 6000);

    const handleWindowFocus = () => {
      refreshCustomerDataNow();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshCustomerDataNow();
      }
    };
    const handleCrossTabOrderPing = (e: StorageEvent) => {
      if (
        e.key === 'varvasayel_orders_sync_ping' ||
        e.key === 'varvasayel_tickets_sync_ping' ||
        e.key === STORAGE_KEYS.orders ||
        e.key === STORAGE_KEYS.tickets
      ) {
        refreshCustomerDataNow();
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('storage', handleCrossTabOrderPing);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('storage', handleCrossTabOrderPing);
    };
  }, [isCustomerLoggedIn, activeView, refreshCustomerDataNow]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.compare, JSON.stringify(compareIds));
    } catch {
      // Ignore quota errors
    }
  }, [compareIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.reviews,
        JSON.stringify(moderationReviews)
      );
    } catch {
      // Ignore quota errors
    }
  }, [moderationReviews]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.questions,
        JSON.stringify(moderationQuestions)
      );
    } catch {
      // Ignore quota errors
    }
  }, [moderationQuestions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.customerAuth,
        JSON.stringify(isCustomerLoggedIn)
      );
    } catch {
      // Ignore quota errors
    }
  }, [isCustomerLoggedIn]);

  // Immediate server push helper
  const pushStateToServerNow = useCallback(
    (
      overrideState?: Partial<{
        config: ThemeConfig;
        gatewayConfig: PaymentGatewayConfig;
        orders: Order[];
        products: Product[];
        categories: CategoryMeta[];
        coupons: Coupon[];
        tickets: SupportTicket[];
        reviews: ProductReview[];
        questions: ProductQuestion[];
        forceOverwrite: boolean;
        forceOverwriteOrders: boolean;
        forceOverwriteTickets: boolean;
      }>
    ) => {
      if (overrideState?.forceOverwrite || overrideState?.forceOverwriteOrders) {
        lastLocalMutationRef.current = Date.now();
      }
      // Never push stale localStorage `orders`, `tickets`, `coupons`, or `gatewayConfig` on automatic debounced syncs!
      const payload = {
        config: overrideState?.config ?? config,
        ...(overrideState?.gatewayConfig ? { gatewayConfig: overrideState.gatewayConfig } : {}),
        products: overrideState?.products ?? products,
        categories: overrideState?.categories ?? categories,
        ...(overrideState?.orders ? { orders: overrideState.orders } : {}),
        ...(overrideState?.coupons ? { coupons: overrideState.coupons } : {}),
        ...(overrideState?.tickets ? { tickets: overrideState.tickets } : {}),
        reviews: overrideState?.reviews ?? moderationReviews,
        questions: overrideState?.questions ?? moderationQuestions,
        forceOverwrite: overrideState?.forceOverwrite ?? false,
        ...(overrideState?.forceOverwriteOrders ? { forceOverwriteOrders: true } : {}),
        ...(overrideState?.forceOverwriteTickets ? { forceOverwriteTickets: true } : {}),
      };
      fetch('/api/store.php?action=save', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify(payload),
      }).catch(() => {
        // Silent fallback in preview environment
      });
    },
    [
      config,
      gatewayConfig,
      products,
      categories,
      orders,
      coupons,
      allTickets,
      moderationReviews,
      moderationQuestions,
    ]
  );

  // Debounced sync to /api/store.php ONLY after genuine local edits (never echo back a server poll!)
  useEffect(() => {
    if (!hasLoadedServerRef.current) return;
    if (suppressNextAutoPushRef.current) {
      suppressNextAutoPushRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      pushStateToServerNow();
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    config,
    gatewayConfig,
    products,
    categories,
    orders,
    coupons,
    allTickets,
    moderationReviews,
    moderationQuestions,
    customerProfile,
    pushStateToServerNow,
  ]);

  const handleNavigate = (view: AppView) => {
    if (view === 'tracking') {
      setCustomerTab('orders');
      setActiveView('account');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (view === 'blog') {
      setSelectedBlogPostId(null);
    }
    if (view === 'admin') {
      setAdminInitialSection('overview');
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCustomerLogout = () => {
    logoutCustomerSessionOnServer();
    setIsCustomerLoggedIn(false);
    setCustomerProfile(EMPTY_GUEST_PROFILE);
    // Clear active header wishlist so the logged-out user's private favorites never remain visible to guests;
    // the user's real favorites remain safely stored in MySQL & their per-account storage for next login.
    setWishlistIds([]);
    if (!isAdminSessionActive()) {
      setOrders([]);
      try {
        window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify([]));
      } catch {
        // Ignore quota errors
      }
    }
    try {
      window.localStorage.setItem(STORAGE_KEYS.wishlist, JSON.stringify([]));
    } catch {
      // Ignore quota errors
    }
    setAuthTab('login');
    setCustomerTab('overview');
    setActiveView('store');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateCustomerProfile = (updated: CustomerProfile) => {
    const syncedTickets = Array.isArray(updated.tickets)
      ? mergeTicketsById(updated.tickets, allTickets)
      : allTickets;
    const normalizedUpdated: CustomerProfile = {
      ...updated,
      tickets: syncedTickets,
    };
    setCustomerProfile(normalizedUpdated);
    syncUpdatedProfileToAccount(normalizedUpdated);
    if (Array.isArray(updated.tickets)) {
      setAllTickets(syncedTickets);
      try {
        window.localStorage.setItem(
          STORAGE_KEYS.tickets,
          JSON.stringify(syncedTickets)
        );
      } catch {
        // Ignore
      }
    }
  };

  const handleOpenAdminModeration = () => {
    setAdminInitialSection('reviews');
    setActiveView('admin');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenProduct = (product: Product) => {
    setSelectedProduct(product);
    setActiveView('product');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenBlog = (postId?: string) => {
    setSelectedBlogPostId(postId ?? null);
    setActiveView('blog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBrowseCategory = (cat: CategoryId, subcategory = '') => {
    setShopCategory(cat);
    setShopSubcategory(subcategory);
    setShopSearchQuery('');
    setActiveView('shop');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSearchFromNavbar = (query: string) => {
    setShopCategory('all');
    setShopSubcategory('');
    setShopSearchQuery(query.trim());
    setActiveView('shop');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenPage = (page: StaticPageId) => {
    setActiveStaticPage(page);
    setActiveView('pages');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddToCart = (product: Product, variantId: string, quantity = 1) => {
    if (product.stock <= 0 || product.inStock === false) return;
    const safeQty = Math.min(Math.max(1, quantity), product.stock);
    setCart((prev) => {
      const existing = prev.find(
        (item) => item.productId === product.id && item.variantId === variantId
      );
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id && item.variantId === variantId
            ? {
                ...item,
                quantity: Math.min(product.stock, item.quantity + safeQty),
              }
            : item
        );
      }
      return [...prev, { productId: product.id, variantId, quantity: safeQty }];
    });
  };

  const handleUpdateQty = (productId: string, variantId: string, delta: number) => {
    const product = products.find((p) => p.id === productId);
    const maxStock = product ? Math.max(0, product.stock) : 99;
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId !== productId || item.variantId !== variantId) return item;
          const nextQty = Math.min(maxStock, item.quantity + delta);
          return nextQty <= 0 ? null : { ...item, quantity: nextQty };
        })
        .filter((x): x is CartItem => x !== null)
    );
  };

  const handleRemoveItem = (productId: string, variantId: string) => {
    setCart((prev) =>
      prev.filter(
        (item) => !(item.productId === productId && item.variantId === variantId)
      )
    );
  };

  const handleToggleWishlist = (productId: string) => {
    const nextIds = wishlistIds.includes(productId)
      ? wishlistIds.filter((id) => id !== productId)
      : [...wishlistIds, productId];
    setWishlistIds(nextIds);

    if (isCustomerLoggedIn) {
      const updatedCust: CustomerProfile = {
        ...customerProfile,
        wishlistIds: nextIds,
      };
      setCustomerProfile(updatedCust);
      const userKey = getCustomerWishlistStorageKey(updatedCust);
      if (userKey) {
        try {
          window.localStorage.setItem(userKey, JSON.stringify(nextIds));
        } catch {
          // Ignore quota errors
        }
      }
      syncCustomerWishlistToServer(nextIds, 'replace');
    }
  };

  const handleToggleCompare = (productId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(productId)) return prev.filter((id) => id !== productId);
      if (prev.length >= 4) return [...prev.slice(1), productId];
      return [...prev, productId];
    });
  };

  const handlePlaceOrder = (
    order: Order,
    autoLoggedCustomer?: CustomerProfile
  ) => {
    // 1. Immediately prepend new order & persist to localStorage synchronously
    const nextOrders = mergeOrdersByTrackingCode([order], orders);
    setOrders(nextOrders);
    try {
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(nextOrders));
    } catch {
      // Ignore quota errors
    }

    // 2. Automatically decrement product stock for confirmed paid orders (card-to-card deducts on admin approval)
    const isCardToCardPending = order.paymentMethod === 'card_to_card' && order.paymentStatus !== 'paid';
    const nextProducts = isCardToCardPending
      ? products
      : products.map((prod) => {
          const orderedQty = order.items
            .filter((it) => it.productId === prod.id)
            .reduce((sum, it) => sum + it.quantity, 0);
          if (orderedQty <= 0) return prod;
          return {
            ...prod,
            stock: Math.max(0, prod.stock - orderedQty),
          };
        });
    if (!isCardToCardPending) {
      setProducts(nextProducts);
      try {
        window.localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(nextProducts));
      } catch {
        // Ignore quota errors
      }
    }

    // 3. Clear cart
    setCart([]);

    // 4. Link authenticated customer account & award loyalty points ONLY on confirmed paid/COD orders
    // (NEVER auto-log unauthenticated guests into any customer account without password/OTP!)
    const isConfirmedPurchase =
      order.paymentStatus === 'paid' || order.paymentMethod === 'cod';
    const pointsEarned = isConfirmedPurchase
      ? Math.max(10, Math.round(order.total / 50000))
      : 0;
    if (isCustomerLoggedIn) {
      const baseProfile = autoLoggedCustomer ?? customerProfile;
      const updated = {
        ...baseProfile,
        loyaltyPoints: (baseProfile.loyaltyPoints || 0) + pointsEarned,
      };
      setCustomerProfile(updated);
      syncUpdatedProfileToAccount(updated);
    }

    // 5. Atomically commit order and stock deduction on the server via ?action=place_order
    // (Skip for card_to_card because payment.php?action=create_card_order already created the order atomically!)
    if (!isCardToCardPending) {
      const cTok = getCustomerSessionToken();
      const placeHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cTok) placeHeaders.Authorization = `Bearer ${cTok}`;
      fetch('/api/store.php?action=place_order', {
        method: 'POST',
        credentials: 'include',
        headers: placeHeaders,
        body: JSON.stringify({
          order,
        }),
      }).catch(() => {
        // Fallback if offline
      });
    }

    if (isAdminSessionActive()) {
      pushStateToServerNow({
        products: nextProducts,
      });
    }
  };

  const handleAdminUpdateOrders = (updatedOrders: Order[]) => {
    lastLocalMutationRef.current = Date.now();
    suppressNextAutoPushRef.current = true;
    setOrders(updatedOrders);
    try {
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(updatedOrders));
    } catch {
      // Ignore
    }
  };

  const handleAdminUpdateProducts = (updatedProducts: Product[]) => {
    lastLocalMutationRef.current = Date.now();
    setProducts(updatedProducts);
    try {
      window.localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(updatedProducts));
    } catch {
      // Ignore
    }
    pushStateToServerNow({ products: updatedProducts, forceOverwrite: true });
  };

  const handleAdminUpdateCategories = (updatedCategories: CategoryMeta[]) => {
    lastLocalMutationRef.current = Date.now();
    setCategories(updatedCategories);
    try {
      window.localStorage.setItem(STORAGE_KEYS.categories, JSON.stringify(updatedCategories));
    } catch {
      // Ignore
    }
    fetch('/api/store.php?action=admin_save_categories', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAdminAuthHeaders(),
      },
      credentials: 'include',
      body: JSON.stringify({ categories: updatedCategories }),
    }).catch(() => {
      pushStateToServerNow({ categories: updatedCategories, forceOverwrite: true });
    });
  };

  const handleAdminUpdateCoupons = (updatedCoupons: Coupon[]) => {
    lastLocalMutationRef.current = Date.now();
    suppressNextAutoPushRef.current = true;
    setCoupons(updatedCoupons);
    try {
      window.localStorage.setItem(STORAGE_KEYS.coupons, JSON.stringify(updatedCoupons));
    } catch {
      // Ignore
    }
  };

  const handleAdminUpdateReviews = (updatedReviews: ProductReview[]) => {
    lastLocalMutationRef.current = Date.now();
    setModerationReviews(updatedReviews);
    pushStateToServerNow({ reviews: updatedReviews, forceOverwrite: true });
  };

  const handleAdminUpdateQuestions = (updatedQuestions: ProductQuestion[]) => {
    lastLocalMutationRef.current = Date.now();
    setModerationQuestions(updatedQuestions);
    pushStateToServerNow({ questions: updatedQuestions, forceOverwrite: true });
  };

  const handleAdminUpdateConfig = (updatedConfig: ThemeConfig) => {
    lastLocalMutationRef.current = Date.now();
    setConfig(updatedConfig);
    pushStateToServerNow({ config: updatedConfig, forceOverwrite: true });
  };

  const handleAdminUpdateGatewayConfig = (updatedGatewayConfig: PaymentGatewayConfig) => {
    lastLocalMutationRef.current = Date.now();
    suppressNextAutoPushRef.current = true;
    setGatewayConfig(updatedGatewayConfig);
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.gatewayConfig,
        JSON.stringify(updatedGatewayConfig)
      );
    } catch {
      // Ignore
    }
  };

  const handleUpdateTickets = (updatedTickets: SupportTicket[]) => {
    lastLocalMutationRef.current = Date.now();
    suppressNextAutoPushRef.current = true;
    setAllTickets(updatedTickets);
    try {
      window.localStorage.setItem(STORAGE_KEYS.tickets, JSON.stringify(updatedTickets));
      window.localStorage.setItem('varvasayel_tickets_sync_ping', String(Date.now()));
    } catch {
      // Ignore
    }
    if (isCustomerLoggedIn) {
      const updated = {
        ...customerProfile,
        tickets: updatedTickets,
      };
      setCustomerProfile(updated);
    }
  };

  const handleSubmitReview = (review: ProductReview) => {
    setModerationReviews((prev) => [review, ...prev]);
  };

  const handleSubmitQuestion = (question: ProductQuestion) => {
    setModerationQuestions((prev) => [question, ...prev]);
  };

  const handleResetDefaultData = () => {
    setConfig(INITIAL_THEME_CONFIG);
    setProducts(INITIAL_PRODUCTS);
    setCategories(CATEGORIES_META);
    setOrders(INITIAL_ORDERS);
    setCoupons(INITIAL_COUPONS);
    setAllTickets(INITIAL_CUSTOMER_PROFILE.tickets);
    setCustomerProfile(INITIAL_CUSTOMER_PROFILE);
    setModerationReviews(buildInitialPendingReviews(INITIAL_PRODUCTS));
    setModerationQuestions(buildInitialPendingQuestions(INITIAL_PRODUCTS));
    pushStateToServerNow({
      orders: INITIAL_ORDERS,
      products: INITIAL_PRODUCTS,
      tickets: INITIAL_CUSTOMER_PROFILE.tickets,
      forceOverwrite: true,
    });
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const activeBlogPost = selectedBlogPostId
    ? blogPosts.find((b) => b.id === selectedBlogPostId) ?? null
    : null;

  return (
    <MotionConfig reducedMotion="user">
      <SeoHeadManager
        activeView={activeView}
        config={config}
        selectedProduct={
          products.find((p) => p.id === selectedProduct.id) ?? selectedProduct
        }
        selectedBlogPost={activeBlogPost}
        shopCategory={shopCategory}
        shopSubcategory={shopSubcategory}
        activeStaticPage={activeStaticPage}
        categories={categories}
        products={products}
      />
      <div className="min-h-screen bg-[#FAF9F6] text-slate-900 overflow-x-clip max-w-full">
        {!(activeView === 'admin' && adminVerified) && (
          <Navbar
            config={config}
            products={products}
            categories={categories}
            activeView={activeView}
            cartCount={totalCartCount}
            wishlistCount={wishlistIds.length}
            compareCount={compareIds.length}
            isCustomerLoggedIn={isCustomerLoggedIn}
            customerName={isCustomerLoggedIn ? customerProfile.fullName : ''}
            customerAvatarUrl={isCustomerLoggedIn ? customerProfile.avatarUrl : ''}
            onNavigate={handleNavigate}
            onSelectCategory={handleBrowseCategory}
            onSelectProduct={handleOpenProduct}
            onSearchSubmit={handleSearchFromNavbar}
            onOpenPage={handleOpenPage}
            onOpenCart={() => setCartOpen(true)}
            onCustomerLogout={handleCustomerLogout}
          />
        )}

        <main className="overflow-x-clip">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${activeView}-${
                activeView === 'product'
                  ? selectedProduct.id
                  : activeView === 'blog'
                  ? selectedBlogPostId ?? 'hub'
                  : 'view'
              }`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeView === 'store' && (
                <StorefrontView
                  config={config}
                  products={products}
                  categories={categories}
                  wishlistIds={wishlistIds}
                  compareIds={compareIds}
                  onSelectProduct={handleOpenProduct}
                  onQuickAdd={(p, variantId) => handleAddToCart(p, variantId, 1)}
                  onToggleWishlist={handleToggleWishlist}
                  onToggleCompare={handleToggleCompare}
                  onBrowseCategory={handleBrowseCategory}
                  onOpenBlog={handleOpenBlog}
                  onOpenYalda={() => handleNavigate('yalda')}
                  onOpenTracking={() => handleNavigate('tracking')}
                  onOpenPage={handleOpenPage}
                />
              )}

              <Suspense
                fallback={
                  <div className="min-h-[45vh] flex items-center justify-center">
                    <div className="flex items-center gap-2.5 rounded-2xl bg-white px-5 py-3.5 shadow-sm border border-slate-200/80 text-xs font-extrabold text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#6D28D9] animate-ping" />
                      <span>در حال بارگذاری بخش...</span>
                    </div>
                  </div>
                }
              >
                {activeView === 'shop' && (
                  <ShopCatalogView
                    key={`${shopCategory}-${shopSubcategory}`}
                    config={config}
                    products={products}
                    categories={categories}
                    initialCategory={shopCategory}
                    initialSubcategory={shopSubcategory}
                    initialSearchQuery={shopSearchQuery}
                    wishlistIds={wishlistIds}
                    compareIds={compareIds}
                    onSelectProduct={handleOpenProduct}
                    onQuickAdd={(p, variantId) => handleAddToCart(p, variantId, 1)}
                    onToggleWishlist={handleToggleWishlist}
                    onToggleCompare={handleToggleCompare}
                    onCategoryChange={(cat, sub) => {
                      setShopCategory(cat);
                      setShopSubcategory(sub);
                    }}
                    onSearchQueryChange={setShopSearchQuery}
                    onBackHome={() => handleNavigate('store')}
                  />
                )}

                {activeView === 'product' && (
                  <ProductDetailView
                    product={
                      products.find((p) => p.id === selectedProduct.id) ??
                      selectedProduct
                    }
                    allProducts={products}
                    categories={categories}
                    config={config}
                    isWishlisted={wishlistIds.includes(selectedProduct.id)}
                    isCompared={compareIds.includes(selectedProduct.id)}
                    moderationReviews={moderationReviews}
                    moderationQuestions={moderationQuestions}
                    onSubmitReview={handleSubmitReview}
                    onSubmitQuestion={handleSubmitQuestion}
                    onOpenAdminReviews={
                      adminVerified ? handleOpenAdminModeration : undefined
                    }
                    onToggleWishlist={handleToggleWishlist}
                    onToggleCompare={handleToggleCompare}
                    onSelectProduct={handleOpenProduct}
                    onBrowseCategory={handleBrowseCategory}
                    onOpenPage={handleOpenPage}
                    onBackToStore={() => handleNavigate('store')}
                    onAddToCart={(p, variantId, qty) => {
                      handleAddToCart(p, variantId, qty);
                      setCartOpen(true);
                    }}
                  />
                )}

                {activeView === 'blog' && (
                  <BlogView
                    config={config}
                    posts={blogPosts}
                    products={products}
                    initialPostId={selectedBlogPostId}
                    onSelectPost={(postId) => setSelectedBlogPostId(postId)}
                    onSelectProduct={handleOpenProduct}
                    onBrowseShop={() => handleBrowseCategory('all')}
                  />
                )}

                {activeView === 'compare' && (
                  <CompareWishlistView
                    products={products}
                    wishlistIds={wishlistIds}
                    compareIds={compareIds}
                    onSelectProduct={handleOpenProduct}
                    onQuickAdd={(p, variantId) => handleAddToCart(p, variantId, 1)}
                    onToggleWishlist={handleToggleWishlist}
                    onToggleCompare={handleToggleCompare}
                    onBrowseShop={() => handleBrowseCategory('all')}
                  />
                )}

                {(activeView === 'account' || activeView === 'tracking') &&
                  (isCustomerLoggedIn ? (
                    <CustomerDashboardView
                      config={config}
                      gatewayConfig={gatewayConfig}
                      customer={{
                        ...customerProfile,
                        tickets: mergeTicketsById(allTickets, customerProfile.tickets),
                      }}
                      orders={orders}
                      products={products}
                      wishlistIds={wishlistIds}
                      coupons={coupons}
                      initialTab={activeView === 'tracking' ? 'orders' : customerTab}
                      onTabChange={(nextTab) => {
                        setCustomerTab(nextTab);
                        if (activeView === 'tracking') setActiveView('account');
                      }}
                      onUpdateCustomer={handleUpdateCustomerProfile}
                      onOrderReceiptUpdated={(updatedOrderCode, patch) => {
                        setOrders((prev) => {
                          const next = prev.map((o) =>
                            o.trackingCode === updatedOrderCode ? { ...o, ...patch } : o
                          );
                          try {
                            window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(next));
                          } catch {
                            // Ignore
                          }
                          return next;
                        });
                      }}
                      onRefreshCustomerOrders={refreshCustomerDataNow}
                      onSelectProduct={handleOpenProduct}
                      onQuickAdd={(p, variantId) => {
                        handleAddToCart(p, variantId, 1);
                        setCartOpen(true);
                      }}
                      onToggleWishlist={handleToggleWishlist}
                      onOpenTracking={(code) => {
                        setTrackingCodeFocus(code);
                        setCustomerTab('orders');
                        setActiveView('account');
                      }}
                      onBrowseShop={() => handleBrowseCategory('all')}
                      onLogout={handleCustomerLogout}
                    />
                  ) : (
                    <CustomerAuthView
                      storeName={config.storeName}
                      initialTab={authTab}
                      onTabChange={(nextAuthTab) => setAuthTab(nextAuthTab)}
                      existingCustomer={customerProfile}
                      onSuccessLogin={(updatedProfile) => {
                        // Immediately flush any previous session's cached orders/tickets before hydrating the newly logged-in customer
                        if (!isAdminSessionActive()) {
                          setOrders([]);
                          setAllTickets([]);
                          try {
                            window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify([]));
                            window.localStorage.setItem(STORAGE_KEYS.tickets, JSON.stringify([]));
                          } catch {
                            // Ignore quota errors
                          }
                        }
                        const guestWishlist = !isCustomerLoggedIn ? wishlistIds : [];
                        const serverWishlist = Array.isArray(updatedProfile.wishlistIds)
                          ? updatedProfile.wishlistIds
                          : [];
                        const userKey = getCustomerWishlistStorageKey(updatedProfile);
                        const localUserWishlist = userKey
                          ? loadStored<string[]>(userKey, [])
                          : [];
                        const baseAccountWishlist =
                          serverWishlist.length > 0 ? serverWishlist : localUserWishlist;
                        const mergedWishlist = sanitizeWishlistIds(
                          [...baseAccountWishlist, ...guestWishlist],
                          true
                        );

                        const hydratedProfile: CustomerProfile = {
                          ...updatedProfile,
                          wishlistIds: mergedWishlist,
                        };
                        setCustomerProfile(hydratedProfile);
                        setIsCustomerLoggedIn(true);
                        setWishlistIds(mergedWishlist);
                        try {
                          if (userKey) {
                            window.localStorage.setItem(
                              userKey,
                              JSON.stringify(mergedWishlist)
                            );
                          }
                          window.localStorage.setItem(
                            STORAGE_KEYS.wishlist,
                            JSON.stringify([])
                          );
                        } catch {
                          // Ignore quota errors
                        }
                        if (
                          guestWishlist.length > 0 ||
                          (serverWishlist.length === 0 && mergedWishlist.length > 0)
                        ) {
                          syncCustomerWishlistToServer(mergedWishlist, 'merge').then(
                            (confirmedIds) => {
                              if (confirmedIds) {
                                const cleanConfirmed = sanitizeWishlistIds(
                                  confirmedIds,
                                  true
                                );
                                setWishlistIds(cleanConfirmed);
                                setCustomerProfile((prev) => ({
                                  ...prev,
                                  wishlistIds: cleanConfirmed,
                                }));
                              }
                            }
                          );
                        }
                        setCustomerTab(
                          activeView === 'tracking' ? 'orders' : 'overview'
                        );
                        setActiveView('account');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      onBackToStore={() => handleNavigate('store')}
                    />
                  ))}

                {activeView === 'admin' &&
                  (adminVerified ? (
                    <AdminDashboardView
                      config={config}
                      gatewayConfig={gatewayConfig}
                      products={products}
                      categories={categories}
                      orders={orders}
                      coupons={coupons}
                      tickets={allTickets}
                      moderationReviews={moderationReviews}
                      moderationQuestions={moderationQuestions}
                      initialSection={adminInitialSection}
                      onUpdateConfig={handleAdminUpdateConfig}
                      onUpdateGatewayConfig={handleAdminUpdateGatewayConfig}
                      onUpdateProducts={handleAdminUpdateProducts}
                      onUpdateCategories={handleAdminUpdateCategories}
                      onUpdateOrders={handleAdminUpdateOrders}
                      onUpdateCoupons={handleAdminUpdateCoupons}
                      onUpdateTickets={handleUpdateTickets}
                      onUpdateReviews={handleAdminUpdateReviews}
                      onUpdateQuestions={handleAdminUpdateQuestions}
                      onResetDefaultData={handleResetDefaultData}
                      onSelectProduct={handleOpenProduct}
                      onRefreshOrdersNow={() => pullLatestFromServer(true)}
                      onBackToStore={() => handleNavigate('store')}
                      onLockAdminSession={() => {
                        clearAdminSession();
                        setAdminVerified(false);
                        handleNavigate('store');
                      }}
                    />
                  ) : (
                    <AdminSecurityGate
                      storeName={config.storeName}
                      onAuthenticated={() => {
                        setAdminVerified(true);
                        pullLatestFromServer(true);
                      }}
                      onExitToStore={() => handleNavigate('store')}
                    />
                  ))}

                {activeView === 'pages' && (
                  <StaticPagesView
                    config={config}
                    activePage={activeStaticPage}
                    onSelectPage={setActiveStaticPage}
                    onBackToStore={() => handleNavigate('store')}
                  />
                )}

                {activeView === 'yalda' && (
                  <YaldaCampaignView
                    config={config}
                    products={products}
                    coupons={coupons}
                    wishlistIds={wishlistIds}
                    onSelectProduct={handleOpenProduct}
                    onQuickAdd={(p, variantId) => handleAddToCart(p, variantId, 1)}
                    onToggleWishlist={handleToggleWishlist}
                    onBrowseShop={() => handleBrowseCategory('all')}
                  />
                )}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>

        {activeView !== 'admin' && (
          <GlobalFooter
            config={config}
            onBrowseCategory={handleBrowseCategory}
            onOpenTracking={() => handleNavigate('account')}
            onOpenBlog={handleOpenBlog}
            onOpenPage={handleOpenPage}
          />
        )}

        {/* Interactive Floating Product Comparison Dock */}
        <AnimatePresence>
          {compareIds.length > 0 &&
            activeView !== 'compare' &&
            activeView !== 'admin' && (
              <motion.div
                initial={{ opacity: 0, y: 28 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 28 }}
                transition={{ duration: 0.22 }}
                className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-[#141229]/95 backdrop-blur-md text-white border border-white/15 px-3.5 py-2.5 shadow-[0_20px_50px_-12px_rgba(20,18,41,0.5)] flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex items-center -space-x-2 space-x-reverse shrink-0">
                    {compareIds.map((id) => {
                      const prod = products.find((p) => p.id === id);
                      if (!prod) return null;
                      return (
                        <div
                          key={id}
                          title={prod.title}
                          className="relative w-9 h-9 rounded-xl overflow-hidden bg-white border-2 border-[#141229] shrink-0"
                        >
                          <SafeImage
                            src={prod.image}
                            alt={prod.title}
                            compact
                            className="w-full h-full object-contain"
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="min-w-0">
                    <span className="block text-xs font-extrabold text-white truncate">
                      {toPersianDigits(compareIds.length)} کالا در لیست مقایسه فنی
                    </span>
                    <span className="block text-[10.5px] text-slate-300 truncate">
                      امکان مقایسه هم‌زمان تا ۴ محصول کنار هم
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleNavigate('compare')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3.5 py-2 text-xs font-extrabold whitespace-nowrap transition-colors"
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    <span>مشاهده مقایسه</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareIds([])}
                    aria-label="پاک کردن لیست مقایسه"
                    title="پاک کردن لیست مقایسه"
                    className="w-8 h-8 rounded-xl bg-white/10 hover:bg-rose-500/80 text-slate-200 hover:text-white flex items-center justify-center transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}
        </AnimatePresence>

        {!(activeView === 'admin' && adminVerified) && (
          <>
            <MobileBottomNav
              activeView={activeView}
              cartCount={totalCartCount}
              isCustomerLoggedIn={isCustomerLoggedIn}
              onNavigate={handleNavigate}
              onOpenCart={() => setCartOpen(true)}
            />

            <Suspense fallback={null}>
              <SupportChatWidget config={config} />
            </Suspense>
          </>
        )}

        <Suspense fallback={null}>
          <CartDrawer
            open={cartOpen}
            config={config}
            gatewayConfig={gatewayConfig}
            products={products}
            cart={cart}
            coupons={coupons}
            customer={isCustomerLoggedIn ? customerProfile : undefined}
            isCustomerLoggedIn={isCustomerLoggedIn}
            onClose={() => setCartOpen(false)}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onQuickAdd={(p, variantId) => handleAddToCart(p, variantId, 1)}
            onPlaceOrder={handlePlaceOrder}
            onGoToCustomerOrders={(code) => {
              setTrackingCodeFocus(code);
              setCustomerTab('orders');
              setActiveView('account');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onGoToLogin={() => {
              setAuthTab('login');
              setActiveView('account');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </Suspense>
      </div>
    </MotionConfig>
  );
}
