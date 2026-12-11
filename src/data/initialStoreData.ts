import { BOOTSTRAP_PRODUCTS } from './bootstrapProducts.ts';

import {
  CategoryMeta,
  Coupon,
  CustomerProfile,
  Order,
  PaymentGatewayConfig,
  Product,
  ThemeConfig,
} from '../types.ts';

const heroImg = '/assets/images/hero_tech_accessories_1794589279978.jpg';
const caseGlassImg = '/assets/images/product_case_screen_protector_1794589281078.jpg';

export const HERO_IMAGE = heroImg;
export const CASE_GLASS_IMAGE = caseGlassImg;

export const CATEGORIES_META: CategoryMeta[] = [
  {
    id: 'home_living',
    title: 'لوازم خانگی',
    description: 'لوازم آشپزخانه، کاربردی، نظافت هوشمند و ابزار منزل',
    subcategories: ['لوازم آشپزخانه', 'لوازم کاربردی', 'لوازم تزئینی و دکور', 'ابزار و تعمیرات'],
    visualKey: 'cat-home',
  },
  {
    id: 'digital',
    title: 'لوازم دیجیتال',
    description: 'لوازم جانبی موبایل، ساعت هوشمند، پاوربانک و تجهیزات صوتی',
    subcategories: [
      'لوازم جانبی موبایل و تبلت',
      'لوازم جانبی کامپیوتر و لپ‌تاپ',
      'پخش‌کننده صوتی و تصویری',
    ],
    visualKey: 'cat-digital',
  },
  {
    id: 'personal_care',
    title: 'لوازم شخصی',
    description: 'تجهیزات سلامت، فشارسنج، ماساژور و مراقبت شخصی',
    subcategories: [
      'تجهیزات سلامت شخصی',
      'لوازم آرایشی و بهداشتی',
      'عطر و ادکلن',
      'زیورآلات و لوازم کودک',
    ],
    visualKey: 'cat-personal',
  },
  {
    id: 'fashion',
    title: 'مد و پوشاک',
    description: 'پوشاک ضدباد و شهری، ساعت و اکسسوری روزمره',
    subcategories: ['لباس مردانه', 'لباس زنانه', 'بچه‌گانه', 'ساعت مردانه و زنانه'],
    visualKey: 'cat-fashion',
  },
  {
    id: 'sports_leisure',
    title: 'ورزش و سرگرمی',
    description: 'تجهیزات کوهنوردی، کمپینگ، فلاسک و لوازم ورزشی',
    subcategories: ['کوهنوردی و کمپینگ', 'لوازم ورزشی', 'لوازم سرگرمی'],
    visualKey: 'cat-sports',
  },
  {
    id: 'automotive',
    title: 'لوازم خودرو',
    description: 'شارژر فندکی، هولدر مغناطیسی و تجهیزات کاربردی خودرو',
    subcategories: ['لوازم جانبی خودرو و موتورسیکلت', 'لوازم کاربردی و تزئینی خودرو'],
    visualKey: 'cat-auto',
  },
];

export const CATEGORY_LABELS: Record<string, string> = {
  all: 'همه دسته‌ها',
  home_living: 'لوازم خانگی',
  digital: 'لوازم دیجیتال',
  personal_care: 'لوازم شخصی',
  fashion: 'مد و پوشاک',
  sports_leisure: 'ورزش و سرگرمی',
  automotive: 'لوازم خودرو',
};

export function getCategoryLabel(
  categoryId: string,
  categories?: CategoryMeta[]
): string {
  if (categoryId === 'all') return 'همه دسته‌ها';
  const found = categories?.find((c) => c.id === categoryId);
  if (found) return found.title;
  return CATEGORY_LABELS[categoryId] ?? categoryId;
}

export const INITIAL_THEME_CONFIG: ThemeConfig = {
  storeName: 'وروسایل',
  storeSlug: 'varvasayel',
  tagline: 'مرجع تخصصی خرید لوازم کاربردی خانه، گجت‌های دیجیتال، سلامت شخصی و تجهیزات خودرو',
  announcementEnabled: true,
  announcementText: 'پرداخت امن شاپرک · ارسال سریع با پست پیشتاز و تیپاکس به سراسر ایران · ۷ روز ضمانت بازگشت',
  heroTitle: 'انتخاب هوشمندانه لوازم کاربردی خانه و زندگی دیجیتال',
  heroSubtitle:
    'مجموعه‌ای کامل از کاربردی‌ترین محصولات خانگی، گجت‌های دیجیتال، سلامت شخصی، پوشاک و خودرو با ضمانت اصالت و تسویه امن شاپرک.',
  accentColor: '#6D28D9',
  supportPhone: '0920-600-5373',
  secondaryPhone: '0920-600-5373',
  supportEmail: 'info@varvasayel.ir',
  storeAddress: 'مرکز پردازش و ارسال سفارشات سراسر کشور · پشتیبانی تلفنی و آنلاین وروسایل',
  cityLabel: 'ارسال سریع با پست پیشتاز و تیپاکس به سراسر ایران',
  freeShippingThreshold: 3500000,
  baseShippingCost: 65000,
  showTorobSyncBadge: false,
  defaultCashMarginPercent: 40,
  competitiveGadgetMarginPercent: 40,
  accessoryMarginPercent: 40,
  defaultRoundStep: 10000,
};

export const INITIAL_GATEWAY_CONFIG: PaymentGatewayConfig = {
  activeProvider: 'zibal',
  ipgMode: 'live',
  zarinpalMerchantId: '',
  zibalMerchantId: '',
  idpayApiKey: '',
  enableCodPayment: false,
};

export const INITIAL_COUPONS: Coupon[] = [];

const seenProductTitles = new Map<string, number>();

export const INITIAL_PRODUCTS: Product[] = BOOTSTRAP_PRODUCTS.map((p) => {
  const defaultMargin = 40;
  const roundStep = p.roundStep && p.roundStep > 0 ? p.roundStep : 10000;

  let cleanTitle = (p.title || '').trim();
  const prevTitleCount = seenProductTitles.get(cleanTitle) ?? 0;
  seenProductTitles.set(cleanTitle, prevTitleCount + 1);
  if (prevTitleCount > 0 && p.sku && !cleanTitle.includes(p.sku)) {
    cleanTitle = `${cleanTitle} — مدل ${p.sku}`;
  }

  const computedSourcePrice =
    p.sourcePrice && p.sourcePrice > 0
      ? p.sourcePrice
      : Math.max(
          50000,
          Math.round(p.price / 1.4 / 1000) * 1000
        );

  const marginPct = p.cashMarginPercent && p.cashMarginPercent > 0 ? p.cashMarginPercent : defaultMargin;
  const rawSelling = computedSourcePrice * (1 + marginPct / 100);
  const computedFinalPrice = Math.ceil(rawSelling / roundStep) * roundStep;

  const wcNum = String(p.id).replace(/^wc-/, '');
  const resolvedSourceUrl = (
    p.sourceUrl || `https://mihanstore.net/product.php?id=${wcNum}`
  ).trim();
  const isNumericMihanId = /id=\d+$/.test(resolvedSourceUrl);

  return {
    ...p,
    title: cleanTitle,
    shortDescription: (p.shortDescription || '').trim(),
    description: (p.description || '').trim(),
    price: computedFinalPrice,
    compareAtPrice: undefined,
    sourceUrl: resolvedSourceUrl,
    sourcePrice: computedSourcePrice,
    cashMarginPercent: marginPct,
    roundStep: p.roundStep ?? roundStep,
    autoSync: isNumericMihanId ? (p.autoSync ?? true) : false,
    needsReview: isNumericMihanId ? (p.needsReview ?? false) : true,
    inStock: p.stock > 0,
  };
});


export { BLOG_POST_SUMMARIES as INITIAL_BLOG_POSTS } from './blogSummaries';

export const INITIAL_ORDERS: Order[] = [];

export const FAQ_ITEMS = [
  {
    q: 'پرداخت آنلاین و تسویه سفارش‌ها در وروسایل چگونه انجام می‌شود؟',
    a: 'تمامی پرداخت‌های آنلاین فروشگاه از طریق شبکه رسمی شاپرک با رمز پویا انجام می‌شود و پس از تایید تراکنش در سرور، کد رهگیری سفارش بلافاصله صادر می‌گردد.',
  },
  {
    q: 'مدت زمان پردازش و ارسال سفارش‌ها چقدر است؟',
    a: 'تمامی سفارش‌ها پس از بررسی سلامت فیزیکی، حداکثر ظرف ۲۴ ساعت کاری بسته‌بندی و از طریق پست پیشتاز یا تیپاکس به سراسر کشور ارسال می‌شوند و کد رهگیری مرسوله پیامک می‌گردد.',
  },
  {
    q: 'شرایط ضمانت ۷ روزه بازگشت و تعویض کالا چیست؟',
    a: 'تمامی محصولات فروشگاه وروسایل دارای ۷ روز ضمانت بازگشت وجه در صورت مغایرت مشخصات یا ایراد فنی اولیه هستند. همچنین برای پوشاک، امکان تعویض سایز تا ۷ روز فراهم است.',
  },
  {
    q: 'چگونه می‌توانم پیش از خرید، مشاوره تخصصی دریافت کنم؟',
    a: 'کارشناسان پشتیبانی وروسایل از شنبه تا پنجشنبه (ساعت ۹ الی ۱۸) از طریق شماره مستقیم ۰۹۲۰-۶۰۰-۵۳۷۳ و همچنین پیام‌رسان‌های روبیکا، تلگرام و واتس‌اپ پاسخگوی شما هستند.',
  },
];

export const INITIAL_CUSTOMER_PROFILE: CustomerProfile = {
  id: 'guest',
  fullName: '',
  phone: '',
  email: '',
  nationalCode: '',
  city: '',
  loyaltyPoints: 0,
  memberSince: '',
  addresses: [],
  tickets: [],
};

export const MYSQL_PRODUCTION_SCHEMA_SQL = `-- ============================================================================
-- اسکیمای دیتابیس اختصاصی فروشگاه اینترنتی وروسایل (Varvasayel E-Commerce Engine)
-- سازگار با MySQL 8.0+ / MariaDB 10.6+ (قابل ایمپورت مستقیم در phpMyAdmin سی‌پنل)
-- و همچنین SQLite 3 در محیط Node.js
-- ============================================================================

SET NAMES utf8mb4;
SET TIME_ZONE = '+03:30';

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(64) PRIMARY KEY,
  sku VARCHAR(64) NOT NULL UNIQUE,
  title VARCHAR(255) NOT NULL,
  english_subtitle VARCHAR(255),
  category VARCHAR(64) NOT NULL,
  subcategory VARCHAR(128) NOT NULL,
  brand VARCHAR(128) NOT NULL,
  price BIGINT NOT NULL,
  compare_at_price BIGINT NULL,
  stock INT NOT NULL DEFAULT 0,
  image TEXT NOT NULL,
  short_description TEXT,
  description LONGTEXT,
  variants_json JSON NOT NULL,
  specs_json JSON NOT NULL,
  warranty VARCHAR(255) NOT NULL,
  featured TINYINT(1) DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_category (category),
  INDEX idx_price (price)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_persian_ci;

CREATE TABLE IF NOT EXISTS customers (
  id VARCHAR(64) PRIMARY KEY,
  full_name VARCHAR(128) NOT NULL,
  phone VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(128),
  national_code VARCHAR(16),
  city VARCHAR(64),
  loyalty_points INT DEFAULT 0,
  addresses_json JSON,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_persian_ci;

CREATE TABLE IF NOT EXISTS orders (
  tracking_code VARCHAR(32) PRIMARY KEY,
  customer_name VARCHAR(128) NOT NULL,
  customer_phone VARCHAR(20) NOT NULL,
  city VARCHAR(64) NOT NULL,
  address TEXT NOT NULL,
  postal_code VARCHAR(20),
  payment_method ENUM('online') NOT NULL DEFAULT 'online',
  status ENUM('pending', 'processing', 'shipped', 'delivered') NOT NULL DEFAULT 'pending',
  items_json JSON NOT NULL,
  subtotal BIGINT NOT NULL,
  discount_amount BIGINT NOT NULL DEFAULT 0,
  shipping_cost BIGINT NOT NULL DEFAULT 0,
  total BIGINT NOT NULL,
  coupon_code VARCHAR(32) NULL,
  created_at VARCHAR(64) NOT NULL,
  INDEX idx_customer_phone (customer_phone),
  INDEX idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_persian_ci;

CREATE TABLE IF NOT EXISTS coupons (
  code VARCHAR(32) PRIMARY KEY,
  percent INT NOT NULL,
  label VARCHAR(255) NOT NULL,
  active TINYINT(1) DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_persian_ci;

CREATE TABLE IF NOT EXISTS support_tickets (
  id VARCHAR(32) PRIMARY KEY,
  customer_phone VARCHAR(20) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  department VARCHAR(32) NOT NULL,
  order_code VARCHAR(32) NULL,
  status ENUM('pending', 'answered', 'closed') DEFAULT 'pending',
  user_message TEXT NOT NULL,
  admin_reply TEXT NULL,
  created_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_persian_ci;
`;

