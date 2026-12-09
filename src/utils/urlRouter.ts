import { CustomerTab } from '../components/CustomerDashboardView';
import {
  AppView,
  BlogPost,
  CategoryId,
  CategoryMeta,
  Product,
  StaticPageId,
} from '../types';

export interface RouteStateSnapshot {
  activeView: AppView;
  selectedProduct: Product;
  selectedBlogPostId: string | null;
  shopCategory: CategoryId;
  shopSubcategory: string;
  searchQuery?: string;
  activeStaticPage: StaticPageId;
  trackingCodeFocus: string;
  isCustomerLoggedIn?: boolean;
  authTab?: 'login' | 'register';
  customerTab?: CustomerTab;
}

export interface ParsedRouteState {
  activeView: AppView;
  selectedProduct?: Product;
  selectedBlogPostId?: string | null;
  shopCategory?: CategoryId;
  shopSubcategory?: string;
  searchQuery?: string;
  activeStaticPage?: StaticPageId;
  trackingCodeFocus?: string;
  authTab?: 'login' | 'register';
  customerTab?: CustomerTab;
}

const STATIC_PAGE_IDS: StaticPageId[] = [
  'about',
  'contact',
  'faq',
  'shipping',
  'returns',
  'privacy',
];

const CUSTOMER_TAB_MAP: Record<string, CustomerTab> = {
  dashboard: 'overview',
  overview: 'overview',
  orders: 'orders',
  addresses: 'addresses',
  wishlist: 'wishlist',
  tickets: 'tickets',
};

const CUSTOMER_TAB_SLUG: Record<CustomerTab, string> = {
  overview: 'dashboard',
  orders: 'orders',
  addresses: 'addresses',
  wishlist: 'wishlist',
  tickets: 'tickets',
};

/**
 * Generates a clean, SEO-friendly Persian/English URL slug.
 */
export function createUrlSlug(input: string): string {
  if (!input) return '';
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s_،,؛;٫/\\|()+×*!؟?«»"']+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Crawlable canonical href builders (100% aligned with public/sitemap.php & public/index.php).
 */
export function getProductHref(product: Pick<Product, 'id' | 'title'>): string {
  const pid = encodeURIComponent(product.id);
  const slug = createUrlSlug(product.title);
  return slug ? `/product/${pid}/${encodeURIComponent(slug)}` : `/product/${pid}`;
}

export function getCategoryHref(cat: CategoryId, sub = ''): string {
  const cleanCat = cat || 'all';
  const cleanSub = sub.trim();
  if (cleanCat === 'all' && !cleanSub) {
    return '/shop/all';
  }
  if (!cleanSub) {
    return `/shop/${encodeURIComponent(cleanCat)}`;
  }
  const subSlug = createUrlSlug(cleanSub);
  return `/shop/${encodeURIComponent(cleanCat)}/${encodeURIComponent(subSlug || cleanSub)}`;
}

export function getBlogHref(
  slugOrPost?: string | Pick<BlogPost, 'slug' | 'id'> | null
): string {
  if (!slugOrPost) return '/blog';
  const slug =
    typeof slugOrPost === 'string'
      ? slugOrPost
      : slugOrPost.slug || slugOrPost.id;
  return slug ? `/blog/${encodeURIComponent(slug)}` : '/blog';
}

export function getStaticPageHref(page: StaticPageId): string {
  return `/${encodeURIComponent(page)}`;
}

/**
 * Returns true when an anchor click should be intercepted for SPA navigation
 * while preserving native browser behavior for Ctrl/Cmd/Shift/middle clicks.
 */
export function shouldHandleSpaClick(e: {
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  button?: number;
}): boolean {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if (typeof e.button === 'number' && e.button !== 0) return false;
  return true;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Builds the canonical clean pathname (and optional search query) for any state in the store.
 */
export function buildRoutePath(
  state: RouteStateSnapshot,
  blogPosts: BlogPost[]
): string {
  switch (state.activeView) {
    case 'store':
      return '/';

    case 'product':
      return getProductHref(state.selectedProduct);

    case 'shop': {
      const basePath = getCategoryHref(
        state.shopCategory || 'all',
        state.shopSubcategory || ''
      );
      const q = (state.searchQuery || '').trim();
      return q ? `${basePath}?q=${encodeURIComponent(q)}` : basePath;
    }

    case 'blog': {
      if (!state.selectedBlogPostId) {
        return '/blog';
      }
      const post = blogPosts.find((b) => b.id === state.selectedBlogPostId);
      const slug = post?.slug || state.selectedBlogPostId;
      return `/blog/${encodeURIComponent(slug)}`;
    }

    case 'tracking': {
      if (!state.isCustomerLoggedIn) {
        return '/login';
      }
      return '/account/orders';
    }

    case 'compare':
      return '/compare';

    case 'account': {
      if (!state.isCustomerLoggedIn) {
        return state.authTab === 'register' ? '/register' : '/login';
      }
      const tabSlug = CUSTOMER_TAB_SLUG[state.customerTab || 'overview'] || 'dashboard';
      return `/account/${tabSlug}`;
    }

    case 'pages':
      return `/${encodeURIComponent(state.activeStaticPage || 'about')}`;

    case 'yalda':
      return '/yalda';

    case 'admin':
      return '/admin-portal';

    default:
      return '/';
  }
}

/**
 * Parses the current browser URL (pathname + search + hash) into application state.
 */
export function parseUrlToRouteState(
  pathname: string,
  search: string,
  hash: string,
  products: Product[],
  blogPosts: BlogPost[],
  categories: CategoryMeta[]
): ParsedRouteState {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const segments = cleanPath
    .split('/')
    .filter(Boolean)
    .map((s) => safeDecode(s));
  const params = new URLSearchParams(search);
  const cleanHash = hash.replace(/^#\/?/, '').toLowerCase();

  // 1. Secret Admin Portal Check
  if (
    cleanPath.toLowerCase().endsWith('/admin-portal') ||
    cleanPath.toLowerCase() === '/admin' ||
    params.get('panel') === 'admin-portal' ||
    params.get('panel') === 'admin' ||
    cleanHash === 'admin-portal'
  ) {
    return { activeView: 'admin' };
  }

  // 1B. Dedicated Yalda Campaign Landing Page (/yalda or /campaign/yalda)
  if (
    cleanPath.toLowerCase() === '/yalda' ||
    cleanPath.toLowerCase() === '/campaign/yalda' ||
    cleanHash === 'yalda'
  ) {
    return { activeView: 'yalda' };
  }

  // 2. Query Parameter Fallbacks (?product=...)
  const queryProduct = params.get('product');
  if (queryProduct) {
    const found = products.find(
      (p) =>
        p.id.toLowerCase() === queryProduct.toLowerCase() ||
        p.sku.toLowerCase() === queryProduct.toLowerCase()
    );
    if (found) {
      return { activeView: 'product', selectedProduct: found };
    }
  }

  if (segments.length === 0) {
    const rootQuery = (params.get('q') || '').trim();
    if (rootQuery) {
      return {
        activeView: 'shop',
        shopCategory: 'all',
        shopSubcategory: '',
        searchQuery: rootQuery,
      };
    }
    return { activeView: 'store' };
  }

  const first = segments[0].toLowerCase();

  // 3. Product Route: /product/:id/:slug?
  if (first === 'product' || first === 'products' || first === 'p') {
    const rawId = segments[1] || '';
    const rawSlug = segments[2] || '';
    const matchedProduct =
      products.find(
        (p) =>
          p.id.toLowerCase() === rawId.toLowerCase() ||
          p.sku.toLowerCase() === rawId.toLowerCase()
      ) ||
      products.find(
        (p) =>
          createUrlSlug(p.title) === createUrlSlug(rawId) ||
          (rawSlug && createUrlSlug(p.title) === createUrlSlug(rawSlug))
      );

    if (matchedProduct) {
      return {
        activeView: 'product',
        selectedProduct: matchedProduct,
      };
    }
    return {
      activeView: 'shop',
      shopCategory: 'all',
      shopSubcategory: '',
    };
  }

  // 4. Category & Shop Catalog Route: /category/:catId/:subSlug? or /shop/:catId?
  if (first === 'category' || first === 'shop' || first === 'catalog') {
    const rawCat = segments[1] || params.get('cat') || 'all';
    const rawSub = segments[2] || params.get('sub') || '';

    const validCatMeta = categories.find(
      (c) =>
        c.id.toLowerCase() === rawCat.toLowerCase() ||
        createUrlSlug(c.title) === createUrlSlug(rawCat)
    );
    const resolvedCategory: CategoryId = validCatMeta ? validCatMeta.id : 'all';

    let resolvedSubcategory = '';
    if (rawSub && validCatMeta) {
      const matchedSub = validCatMeta.subcategories.find(
        (sub) =>
          sub === rawSub || createUrlSlug(sub) === createUrlSlug(rawSub)
      );
      resolvedSubcategory = matchedSub || rawSub;
    } else if (rawSub) {
      resolvedSubcategory = rawSub;
    }

    return {
      activeView: 'shop',
      shopCategory: resolvedCategory,
      shopSubcategory: resolvedSubcategory,
      searchQuery: (params.get('q') || '').trim(),
    };
  }

  // 5. Blog Route: /blog/:slugOrId?
  if (first === 'blog' || first === 'magazine' || first === 'articles') {
    const rawPostSlug = segments[1] || params.get('post') || '';
    if (!rawPostSlug) {
      return {
        activeView: 'blog',
        selectedBlogPostId: null,
      };
    }
    const matchedPost = blogPosts.find(
      (post) =>
        post.slug.toLowerCase() === rawPostSlug.toLowerCase() ||
        post.id.toLowerCase() === rawPostSlug.toLowerCase() ||
        createUrlSlug(post.title) === createUrlSlug(rawPostSlug)
    );
    return {
      activeView: 'blog',
      selectedBlogPostId: matchedPost ? matchedPost.id : null,
    };
  }

  // 6. Order Tracking Route: Strictly inside Customer's Own Account Panel (/account/orders)
  if (first === 'tracking' || first === 'track' || first === 'orders') {
    const code = segments[1] || params.get('code') || '';
    return {
      activeView: 'account',
      customerTab: 'orders',
      trackingCodeFocus: code,
    };
  }

  // 7. Compare & Wishlist Route: /compare or /wishlist
  if (first === 'compare' || first === 'wishlist') {
    return {
      activeView: 'compare',
    };
  }

  // 8. Customer Auth & Account Routes: /login, /register, /account/:tab?
  if (first === 'register' || first === 'signup') {
    return {
      activeView: 'account',
      authTab: 'register',
    };
  }

  if (first === 'login' || first === 'signin') {
    return {
      activeView: 'account',
      authTab: 'login',
    };
  }

  if (first === 'account' || first === 'profile') {
    const sub = (segments[1] || 'dashboard').toLowerCase();
    return {
      activeView: 'account',
      customerTab: CUSTOMER_TAB_MAP[sub] || 'overview',
    };
  }

  // 9. Static Pages: /about, /contact, /faq, /shipping, /returns, /privacy or /pages/:pageId
  if (first === 'pages' && segments[1]) {
    const pageCandidate = segments[1].toLowerCase() as StaticPageId;
    if (STATIC_PAGE_IDS.includes(pageCandidate)) {
      return {
        activeView: 'pages',
        activeStaticPage: pageCandidate,
      };
    }
  }

  if (STATIC_PAGE_IDS.includes(first as StaticPageId)) {
    return {
      activeView: 'pages',
      activeStaticPage: first as StaticPageId,
    };
  }

  return { activeView: 'store' };
}
