export type CategoryId =
  | 'all'
  | 'home_living'
  | 'digital'
  | 'personal_care'
  | 'fashion'
  | 'sports_leisure'
  | 'automotive'
  | (string & {});

export type AppView =
  | 'store'
  | 'shop'
  | 'product'
  | 'blog'
  | 'compare'
  | 'tracking'
  | 'pages'
  | 'yalda'
  | 'account'
  | 'admin';

export type StaticPageId =
  | 'about'
  | 'contact'
  | 'faq'
  | 'shipping'
  | 'returns'
  | 'privacy';

export interface CategoryMeta {
  id: string;
  title: string;
  description: string;
  subcategories: string[];
  visualKey: string;
}

export interface ProductVariant {
  id: string;
  name: string;
  hex: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface Product {
  id: string;
  sku: string;
  title: string;
  englishSubtitle: string;
  category: string;
  subcategory: string;
  brand: string;
  price: number;
  compareAtPrice?: number;
  stock: number;
  image: string;
  images?: string[];
  shortDescription: string;
  description: string;
  variants: ProductVariant[];
  specs: ProductSpec[];
  featured?: boolean;
  isVerifiedFromSource?: boolean;
  warranty: string;
  slug?: string;
  sourceUrl?: string;
  sourcePrice?: number;
  pendingSourcePrice?: number | null;
  cashMarginPercent?: number;
  roundStep?: number;
  inStock?: boolean;
  autoSync?: boolean;
  needsReview?: boolean;
}

export interface CartItem {
  productId: string;
  variantId: string;
  quantity: number;
}

export type OrderStatus = 'pending' | 'processing' | 'shipped' | 'delivered';

export type PaymentMethod = 'online' | 'card_to_card' | 'cod';

export type PaymentType = 'cash';

export interface SyncLogRecord {
  id: number | string;
  ranAt: string;
  triggerMode?: string;
  checkedCount: number;
  updatedCount: number;
  outOfStockCount?: number;
  flaggedCount: number;
  errorCount: number;
  details?: Array<{
    id?: string;
    sku?: string;
    title?: string;
    oldPrice?: number;
    detectedPrice?: number;
    newFinalPrice?: number;
    status?: string;
    message?: string;
  }>;
}

export type ShippingMethodId = 'pishtaz' | 'tipax';

export type IntermediaryGatewayProvider = 'zarinpal' | 'zibal' | 'idpay';

export interface PaymentGatewayConfig {
  // Intermediary Payment Gateway (درگاه واسط بانکی شاپرک: زرین‌پال / زیبال / آیدی‌پی)
  activeProvider: IntermediaryGatewayProvider;
  ipgMode: 'sandbox' | 'live';
  zarinpalMerchantId: string; // 36-character UUID
  zibalMerchantId: string; // 'zibal' for sandbox or merchant key
  idpayApiKey: string;
  enableCodPayment: boolean;
  // Card-to-Card Transfer (پرداخت کارت‌به‌کارت با ارسال فیش واریزی)
  enableCardToCard?: boolean;
  cardToCardNumber?: string;
  cardToCardHolder?: string;
  cardToCardBank?: string;
  cardToCardSheba?: string;
}

export interface OrderItemSnapshot {
  productId: string;
  title: string;
  variantName: string;
  unitPrice: number;
  quantity: number;
  image: string;
}

export interface Order {
  trackingCode: string;
  postalTrackingCode?: string;
  createdAt: string;
  ownerCustomerId?: string;
  accountPhone?: string;
  customerName: string;
  customerPhone: string;
  city: string;
  address: string;
  postalCode: string;
  shippingMethod?: ShippingMethodId;
  paymentMethod: PaymentMethod;
  paymentType?: PaymentType;
  paymentStatus?:
    | 'paid'
    | 'pending_payment'
    | 'pending_cod'
    | 'awaiting_receipt'
    | 'pending_receipt_review'
    | 'receipt_rejected'
    | 'failed'
    | 'refunded';
  paymentGateway?: string;
  paymentAuthority?: string;
  paymentRefId?: string;
  receiptImageUrl?: string | null;
  receiptRef?: string | null;
  receiptNote?: string | null;
  receiptUploadedAt?: string | null;
  status: OrderStatus;
  items: OrderItemSnapshot[];
  subtotal: number;
  discountAmount: number;
  shippingCost: number;
  total: number;
  couponCode?: string;
}

export interface CouponUsageRecord {
  orderCode: string;
  customerName: string;
  customerPhone: string;
  discountAmount: number;
  total: number;
  paymentStatus: string;
  createdAt: string;
}

export interface Coupon {
  code: string;
  percent: number;
  label: string;
  active?: boolean;
  maxTotalUses?: number | null;
  maxUsesPerCustomer?: number | null;
  minOrderAmount?: number | null;
  maxDiscountAmount?: number | null;
  expiresAt?: string | null;
  // Server-computed live usage analytics from MySQL `orders`
  usedCount?: number;
  uniqueCustomersCount?: number;
  totalDiscountGiven?: number;
  totalSalesGenerated?: number;
  recentUsages?: CouponUsageRecord[];
}

export interface CustomerAddress {
  id: string;
  title: string;
  recipientName: string;
  phone: string;
  city: string;
  postalCode: string;
  fullAddress: string;
  isDefault: boolean;
}

export interface TicketMessage {
  id: string;
  sender: 'customer' | 'admin';
  senderName?: string;
  text: string;
  createdAt: string;
}

export interface SupportTicket {
  id: string;
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  subject: string;
  department: 'tracking' | 'warranty' | 'general';
  orderCode?: string;
  status: 'answered' | 'pending' | 'closed';
  createdAt: string;
  userMessage: string;
  adminReply?: string;
  repliedAt?: string;
  closedAt?: string;
  messages?: TicketMessage[];
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  nationalCode: string;
  city: string;
  avatarUrl?: string;
  loyaltyPoints: number;
  memberSince: string;
  addresses: CustomerAddress[];
  wishlistIds?: string[];
  tickets: SupportTicket[];
}

export interface BlogSection {
  id: string;
  heading: string;
  body: string;
  bullets?: string[];
  specTable?: {
    title: string;
    rows: { label: string; value: string }[];
  };
}

export interface BlogPost {
  id: string;
  slug: string;
  title: string;
  category: string;
  date: string;
  dateIso?: string;
  readingTime: string;
  author: string;
  authorRole: string;
  excerpt: string;
  content: string;
  visualKey: string;
  seoKeywords: string[];
  quote: {
    text: string;
    author: string;
    role: string;
  };
  sections: BlogSection[];
  conclusion: string;
  faqs: { q: string; a: string }[];
  relatedProductIds: string[];
}

export interface ThemeConfig {
  storeName: string;
  storeSlug: string;
  tagline: string;
  announcementEnabled: boolean;
  announcementText: string;
  heroTitle: string;
  heroSubtitle: string;
  accentColor: string;
  supportPhone: string;
  secondaryPhone: string;
  supportEmail: string;
  storeAddress: string;
  cityLabel: string;
  freeShippingThreshold: number;
  baseShippingCost: number;
  freeShippingCampaignEnabled?: boolean;
  freeShippingCampaignScope?: 'pishtaz' | 'all';
  freeShippingCampaignLabel?: string;
  showTorobSyncBadge: boolean;
  // Smart Pricing Engine Global Defaults
  defaultCashMarginPercent?: number;
  competitiveGadgetMarginPercent?: number;
  accessoryMarginPercent?: number;
  defaultRoundStep?: number;
}

export type ModerationStatus = 'pending' | 'approved' | 'rejected';

export interface ProductReview {
  id: string;
  productId: string;
  productTitle: string;
  productImage?: string;
  author: string;
  email?: string;
  city: string;
  date: string;
  rating: number;
  verified: boolean;
  variantName: string;
  comment: string;
  pros?: string[];
  status: ModerationStatus;
  adminReply?: string;
  isUserSubmitted?: boolean;
}

export interface ProductQuestion {
  id: string;
  productId: string;
  productTitle: string;
  asker: string;
  city?: string;
  date: string;
  question: string;
  answer: string;
  status: ModerationStatus;
  isUserSubmitted?: boolean;
}
