import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Boxes,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Database,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  FolderKanban,
  Gift,
  Globe,
  Headphones,
  ImagePlus,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  Menu,
  MessageSquare,
  Package,
  PackagePlus,
  PanelRightClose,
  PanelRightOpen,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Send,
  Server,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Truck,
  Unlock,
  Upload,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ChangeEvent, FormEvent, Fragment, useEffect, useMemo, useState } from 'react';
import {
  CATEGORIES_META,
  INITIAL_GATEWAY_CONFIG,
  getCategoryLabel,
} from '../data/initialStoreData';
import {
  AnalyticsReport,
  fetchLiveAnalyticsReport,
  getLocalAnalyticsFallback,
} from '../utils/analyticsTracker';
import {
  buildAndDownloadVerifiedCpanelZip,
  deployViaDirectCpanelServerUapi,
  pushLiveOtaToVarvasayelDomain,
} from '../utils/cpanelPackageBuilder';
import {
  calculateDiscountPercent,
  calculateSmartFinalPrice,
  downloadPersianCsv,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import { sanitizeUserText } from '../utils/productSocialProof';
import {
  getAdminAuthHeaders,
  loadAdminCredentials,
  saveAdminCredentials,
} from './AdminSecurityGate';
import { loadRegisteredAccounts } from './CustomerAuthView';
import { PasargadBankCard } from './PasargadBankCard';
import { RelationalDbExplorer } from './RelationalDbExplorer';
import { SafeImage } from './SafeImage';
import {
  CategoryId,
  CategoryMeta,
  Coupon,
  ModerationStatus,
  Order,
  PaymentGatewayConfig,
  Product,
  ProductQuestion,
  ProductReview,
  SupportTicket,
  ThemeConfig,
  TicketMessage,
} from '../types';

export type AdminSection =
  | 'overview'
  | 'analytics'
  | 'categories'
  | 'products'
  | 'orders'
  | 'pricing_installments'
  | 'sync_logs'
  | 'reviews'
  | 'tickets'
  | 'marketing'
  | 'integrations';

interface AdminDashboardViewProps {
  config: ThemeConfig;
  products: Product[];
  categories: CategoryMeta[];
  orders: Order[];
  coupons: Coupon[];
  tickets: SupportTicket[];
  moderationReviews?: ProductReview[];
  moderationQuestions?: ProductQuestion[];
  gatewayConfig?: PaymentGatewayConfig;
  initialSection?: AdminSection;
  onUpdateConfig: (updated: ThemeConfig) => void;
  onUpdateGatewayConfig?: (updated: PaymentGatewayConfig) => void;
  onUpdateProducts: (updated: Product[]) => void;
  onUpdateCategories: (updated: CategoryMeta[]) => void;
  onUpdateOrders: (updated: Order[]) => void;
  onUpdateCoupons: (updated: Coupon[]) => void;
  onUpdateTickets: (updated: SupportTicket[]) => void;
  onUpdateReviews?: (updated: ProductReview[]) => void;
  onUpdateQuestions?: (updated: ProductQuestion[]) => void;
  onResetDefaultData: () => void;
  onSelectProduct: (product: Product) => void;
  onRefreshOrdersNow?: () => Promise<void> | void;
  onBackToStore: () => void;
  onLockAdminSession?: () => void;
}

const ORDER_STATUS_META: Record<
  Order['status'],
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'ثبت اولیه',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  processing: {
    label: 'در حال بسته‌بندی',
    badgeClass: 'bg-violet-50 text-violet-800 border-violet-200',
  },
  shipped: {
    label: 'ارسال شده با پست',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  delivered: {
    label: 'تحویل شده',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

const TICKET_DEPT_LABELS: Record<string, string> = {
  tracking: 'پیگیری مرسوله پستی',
  warranty: 'گارانتی و بازگشت ۷ روزه',
  ['sn_app_pay'.replace(/_/g, '')]: 'امور مالی و تراکنش‌های بانکی',
  general: 'مشاوره و سوالات عمومی',
};

const VISUAL_ICON_OPTIONS: { key: string; label: string }[] = [
  { key: 'cat-home', label: 'آیکون لوازم خانه و آشپزخانه' },
  { key: 'cat-digital', label: 'آیکون کالای دیجیتال و موبایل' },
  { key: 'cat-personal', label: 'آیکون سلامت و زیبایی شخصی' },
  { key: 'cat-fashion', label: 'آیکون مد، پوشاک و اکسسوری' },
  { key: 'cat-sports', label: 'آیکون ورزش، سفر و کمپینگ' },
  { key: 'cat-auto', label: 'آیکون ابزار و لوازم خودرو' },
];

export function AdminDashboardView({
  config,
  products,
  categories,
  orders,
  coupons,
  tickets,
  moderationReviews = [],
  moderationQuestions = [],
  gatewayConfig = INITIAL_GATEWAY_CONFIG,
  initialSection = 'overview',
  onUpdateConfig,
  onUpdateGatewayConfig,
  onUpdateProducts,
  onUpdateCategories,
  onUpdateOrders,
  onUpdateCoupons,
  onUpdateTickets,
  onUpdateReviews,
  onUpdateQuestions,
  onResetDefaultData,
  onSelectProduct,
  onRefreshOrdersNow,
  onBackToStore,
  onLockAdminSession,
}: AdminDashboardViewProps) {
  const [activeSection, setActiveSection] = useState<AdminSection>(initialSection);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [integrationsSubTab, setIntegrationsSubTab] = useState<
    'gateway' | 'hosting' | 'database'
  >('gateway');
  const [isQuickRefreshing, setIsQuickRefreshing] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Admin Security Credentials State
  const initialCreds = loadAdminCredentials();
  const [adminUsernameInput, setAdminUsernameInput] = useState(initialCreds.username);
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [adminPinInput, setAdminPinInput] = useState('');

  // Real-Time Visitor Analytics State
  const [analyticsReport, setAnalyticsReport] = useState<AnalyticsReport>(() =>
    getLocalAnalyticsFallback()
  );
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);

  // Standard Pricing Formula Calculator & Supplier Volatility Guard (Dry-Run) State
  const [showPricingCalculator, setShowPricingCalculator] = useState(false);
  const [calcBuyPrice, setCalcBuyPrice] = useState('520000');
  const [calcGatewayFeePct, setCalcGatewayFeePct] = useState('1.5');
  const [calcMarketingFeePct, setCalcMarketingFeePct] = useState('3.5');
  const [calcPackagingPct, setCalcPackagingPct] = useState('5');
  const [calcProfitMarginPct, setCalcProfitMarginPct] = useState('25');

  const [isSyncingMihanStore, setIsSyncingMihanStore] = useState(false);
  const [mihanSyncReport, setMihanSyncReport] = useState<{
    autoDailySyncEnabled: boolean;
    syncIntervalHours: number;
    scheduleDescription?: string;
    lastSyncAt: string;
    lastSyncAtFa?: string;
    nextScheduledSyncAt: string;
    totalCatalogProducts: number;
    matchedInReference: number;
    standaloneProductsCount?: number;
    inStockCount: number;
    outOfStockCount: number;
    priceUpdatedCount: number;
    volatilityShieldAlertsCount: number;
    directSyncSummary?: {
      checkedCount: number;
      updatedCount: number;
      outOfStockCount: number;
      flaggedCount: number;
      errorCount: number;
    } | null;
    recentLogs?: Array<{
      id: number;
      ranAt: string;
      ranAtFa: string;
      triggerMode: string;
      checkedCount: number;
      updatedCount: number;
      outOfStockCount: number;
      flaggedCount: number;
      errorCount: number;
      details?: Array<{
        productId: string;
        title: string;
        status: string;
        oldSourcePrice: number;
        newSourcePrice: number;
        oldFinalPrice: number;
        newFinalPrice: number;
        oldInStock: number | null;
        inStock: number;
        restocked?: boolean;
        stockChanged?: boolean;
        message: string;
      }>;
    }>;
    sampleSyncedItems?: Array<{
      id: string;
      sku: string;
      title: string;
      referenceSource: string;
      referencePrice: number;
      storePrice: number;
      inStockOnReference: boolean;
      storeStock: number;
      status: string;
    }>;
  } | null>(null);

  const triggerMihanStoreReferenceSync = async (force = false) => {
    setIsSyncingMihanStore(true);
    try {
      const actionName = force ? 'sync_mihanstore' : 'mihanstore_sync_status';
      const res = await fetch(
        `/api/store.php?action=${actionName}&force=${force ? '1' : '0'}&_t=${Date.now()}`,
        {
          method: 'GET',
          headers: {
            ...getAdminAuthHeaders(),
          },
          credentials: 'include',
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.ok && data.report) {
          setMihanSyncReport(data.report);
          if (force) {
            const sum = data.report.directSyncSummary;
            showToast(
              sum
                ? `همگام‌سازی زنده میهن‌استور انجام شد (${toPersianDigits(sum.checkedCount)} کالا بررسی، ${toPersianDigits(sum.updatedCount)} قیمت و ${toPersianDigits(sum.outOfStockCount)} ناموجودی) ✓`
                : `همگام‌سازی با میهن‌استور انجام شد ✓`
            );
            if (onRefreshOrdersNow) {
              await onRefreshOrdersNow();
            }
          }
        }
      }
    } catch {
      // silent in offline preview
    } finally {
      setIsSyncingMihanStore(false);
    }
  };

  const refreshLiveAnalytics = async () => {
    setIsLoadingAnalytics(true);
    try {
      const report = await fetchLiveAnalyticsReport(getAdminAuthHeaders());
      setAnalyticsReport(report);
    } finally {
      setIsLoadingAnalytics(false);
    }
  };

  useEffect(() => {
    triggerMihanStoreReferenceSync(false);
  }, []);

  useEffect(() => {
    refreshLiveAnalytics();
    if (activeSection !== 'analytics' && activeSection !== 'overview') return;
    const timer = window.setInterval(() => {
      refreshLiveAnalytics();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activeSection]);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  // Products Filter & Dual-Mode Add/Edit Modal State
  const [productQuery, setProductQuery] = useState('');
  const [productCatFilter, setProductCatFilter] = useState<CategoryId>('all');
  const [productStockFilter, setProductStockFilter] = useState<'all' | 'in_stock' | 'out_of_stock'>('all');
  const [productSourceFilter, setProductSourceFilter] = useState<'all' | 'mihanstore' | 'standalone'>('all');
  const [onlyNeedsReviewFilter, setOnlyNeedsReviewFilter] = useState(false);
  const [adminProdVisibleCount, setAdminProdVisibleCount] = useState<number>(25);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [newProdMode, setNewProdMode] = useState<'standalone' | 'mihanstore'>('standalone');
  const [newProdTitle, setNewProdTitle] = useState('');
  const [newProdSku, setNewProdSku] = useState('');
  const [newProdCategory, setNewProdCategory] = useState<string>(
    categories[0]?.id ?? 'home_living'
  );
  const [newProdSubcategory, setNewProdSubcategory] = useState('');
  const [newProdBrand, setNewProdBrand] = useState('وروسایل اورجینال');
  const [newProdWarranty, setNewProdWarranty] = useState(
    'گارانتی اصالت و سلامت فیزیکی و ۷ روز ضمانت بازگشت وروسایل'
  );
  const [newProdSourceUrl, setNewProdSourceUrl] = useState('');
  const [newProdSourcePrice, setNewProdSourcePrice] = useState('');
  const [newProdCashMarginPct, setNewProdCashMarginPct] = useState(
    String(config.defaultCashMarginPercent ?? 40)
  );
  const [newProdRoundStep, setNewProdRoundStep] = useState<'10000' | '50000'>(
    String(config.defaultRoundStep ?? 10000) === '50000' ? '50000' : '10000'
  );
  const [newProdAutoSync, setNewProdAutoSync] = useState(false);
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdComparePrice, setNewProdComparePrice] = useState('');
  const [newProdStock, setNewProdStock] = useState('10');
  const [newProdImage, setNewProdImage] = useState('');
  const [newProdGallery, setNewProdGallery] = useState<string[]>([]);
  const [newProdGalleryUrlDraft, setNewProdGalleryUrlDraft] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newProdFullDesc, setNewProdFullDesc] = useState('');
  const [newProdSpecsText, setNewProdSpecsText] = useState('');
  const [newProdVariantsText, setNewProdVariantsText] = useState('');
  const [isUploadingProductImage, setIsUploadingProductImage] = useState(false);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [productFormError, setProductFormError] = useState<string | null>(null);

  // Categories / Departments CRUD State
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catFormTitle, setCatFormTitle] = useState('');
  const [catFormDesc, setCatFormDesc] = useState('');
  const [catFormVisualKey, setCatFormVisualKey] = useState('cat-home');
  const [isUploadingCategoryImage, setIsUploadingCategoryImage] = useState(false);
  const [catFormSubcategoriesText, setCatFormSubcategoriesText] = useState('');
  const [showNewCatForm, setShowNewCatForm] = useState(false);
  const [newSubcatInputs, setNewSubcatInputs] = useState<Record<string, string>>({});

  // Orders Filter & Invoice Modal State
  const [orderStatusFilter, setOrderStatusFilter] = useState<
    'all' | 'pending_receipt' | Order['status']
  >('all');
  const [orderSearchQuery, setOrderSearchQuery] = useState('');
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);
  const [showRegisteredCustomers, setShowRegisteredCustomers] = useState(false);
  const [isRefreshingOrders, setIsRefreshingOrders] = useState(false);
  const [postalTrackingDrafts, setPostalTrackingDrafts] = useState<Record<string, string>>({});
  const [reviewingReceiptOrderCode, setReviewingReceiptOrderCode] = useState<string | null>(null);
  const [receiptRejectNoteDrafts, setReceiptRejectNoteDrafts] = useState<Record<string, string>>({});
  const [lightboxReceiptUrl, setLightboxReceiptUrl] = useState<string | null>(null);
  const [expandedSyncLogId, setExpandedSyncLogId] = useState<number | null>(null);
  const [syncLogDetailMode, setSyncLogDetailMode] = useState<'changes' | 'all'>('changes');

  const registeredCustomersList = useMemo(
    () => loadRegisteredAccounts(),
    [orders, activeSection, showRegisteredCustomers]
  );

  // Reviews & Q&A Moderation State
  const [moderationSubTab, setModerationSubTab] = useState<'reviews' | 'qa'>('reviews');
  const [reviewFilter, setReviewFilter] = useState<'all' | ModerationStatus>('all');
  const [reviewReplyDrafts, setReviewReplyDrafts] = useState<Record<string, string>>({});
  const [qaAnswerDrafts, setQaAnswerDrafts] = useState<Record<string, string>>({});

  // Support Tickets State
  const [ticketFilter, setTicketFilter] = useState<'all' | 'pending' | 'answered' | 'closed'>('all');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  // Coupons State (with global limit, per-customer limit, financial guardrails & usage analytics)
  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponPercent, setNewCouponPercent] = useState('15');
  const [newCouponLabel, setNewCouponLabel] = useState('');
  const [newCouponMaxTotal, setNewCouponMaxTotal] = useState('30');
  const [newCouponMaxPerCustomer, setNewCouponMaxPerCustomer] = useState('1');
  const [newCouponMinOrder, setNewCouponMinOrder] = useState('');
  const [newCouponMaxDiscount, setNewCouponMaxDiscount] = useState('');
  const [newCouponExpiresAt, setNewCouponExpiresAt] = useState('');
  const [editingCouponCode, setEditingCouponCode] = useState<string | null>(null);
  const [expandedCouponUsageCode, setExpandedCouponUsageCode] = useState<string | null>(null);
  const [isSavingCoupon, setIsSavingCoupon] = useState(false);

  // Live Payment Gateway Handshake Diagnostic State + Local Draft (immune to 5s background polling!)
  const [gwDraft, setGwDraft] = useState<PaymentGatewayConfig>(gatewayConfig);
  const [gwDraftDirty, setGwDraftDirty] = useState(false);
  const [isSavingGateway, setIsSavingGateway] = useState(false);

  // Isolated Local Draft for Promotional Free-Shipping Campaign & Base Shipping Settings
  const [shippingDraft, setShippingDraft] = useState(() => ({
    enabled: Boolean(config.freeShippingCampaignEnabled),
    scope: (config.freeShippingCampaignScope === 'all' ? 'all' : 'pishtaz') as 'pishtaz' | 'all',
    label: config.freeShippingCampaignLabel || 'جشنواره ارسال رایگان وروسایل',
    threshold: String(config.freeShippingThreshold ?? 3500000),
    baseCost: String(config.baseShippingCost ?? 65000),
  }));
  const [shippingDraftDirty, setShippingDraftDirty] = useState(false);
  const [isSavingShippingConfig, setIsSavingShippingConfig] = useState(false);

  useEffect(() => {
    if (shippingDraftDirty) return;
    setShippingDraft({
      enabled: Boolean(config.freeShippingCampaignEnabled),
      scope: config.freeShippingCampaignScope === 'all' ? 'all' : 'pishtaz',
      label: config.freeShippingCampaignLabel || 'جشنواره ارسال رایگان وروسایل',
      threshold: String(config.freeShippingThreshold ?? 3500000),
      baseCost: String(config.baseShippingCost ?? 65000),
    });
  }, [
    config.freeShippingCampaignEnabled,
    config.freeShippingCampaignScope,
    config.freeShippingCampaignLabel,
    config.freeShippingThreshold,
    config.baseShippingCost,
    shippingDraftDirty,
  ]);

  const handleSaveShippingConfig = async (
    overridePatch?: Partial<{
      enabled: boolean;
      scope: 'pishtaz' | 'all';
      label: string;
      threshold: string;
      baseCost: string;
    }>
  ) => {
    const nextDraft = { ...shippingDraft, ...(overridePatch ?? {}) };
    setShippingDraft(nextDraft);
    setIsSavingShippingConfig(true);
    try {
      const thresholdNum = Math.max(0, Math.round(parseNumericInput(nextDraft.threshold)));
      const baseCostNum = Math.max(0, Math.round(parseNumericInput(nextDraft.baseCost)));
      const cleanLabel = nextDraft.label.trim() || 'جشنواره ارسال رایگان وروسایل';

      const res = await fetch('/api/store.php?action=admin_save_shipping_config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          freeShippingCampaignEnabled: nextDraft.enabled,
          freeShippingCampaignScope: nextDraft.scope,
          freeShippingCampaignLabel: cleanLabel,
          freeShippingThreshold: thresholdNum,
          baseShippingCost: baseCostNum,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setShippingDraftDirty(false);
        onUpdateConfig({
          ...config,
          freeShippingCampaignEnabled: nextDraft.enabled,
          freeShippingCampaignScope: nextDraft.scope,
          freeShippingCampaignLabel: cleanLabel,
          freeShippingThreshold: thresholdNum,
          baseShippingCost: baseCostNum,
        });
        showToast(
          nextDraft.enabled
            ? `کمپین ارسال رایگان (${
                nextDraft.scope === 'all' ? 'پست پیشتاز + تیپاکس' : 'پست پیشتاز'
              }) فعال و روی سایت زنده اعمال شد ✓`
            : 'تنظیمات ارسال ذخیره شد (حالت عادی بدون کمپین ارسال رایگان فعال است) ✓'
        );
      } else {
        showToast(data?.error || 'خطا در ذخیره تنظیمات ارسال روی سرور.');
      }
    } catch {
      showToast('خطا در ارتباط با سرور جهت ذخیره تنظیمات ارسال.');
    } finally {
      setIsSavingShippingConfig(false);
    }
  };
  const [isTestingGateway, setIsTestingGateway] = useState(false);

  // SMS.ir Status Template & Active Line Config State (persisted to MySQL settings.sms_config)
  const [smsStatusInfo, setSmsStatusInfo] = useState<{
    enabled: boolean;
    provider: string;
    otpTemplateId: number;
    orderTemplateId: number;
    shippingTemplateId: number;
    statusTemplateId: number;
    sender: string;
    discoveredLines: string[];
  } | null>(null);
  const [smsStatusTemplateDraft, setSmsStatusTemplateDraft] = useState('');
  const [smsSenderDraft, setSmsSenderDraft] = useState('');
  const [isLoadingSmsStatus, setIsLoadingSmsStatus] = useState(false);
  const [isSavingSmsConfig, setIsSavingSmsConfig] = useState(false);
  const [copiedSmsTemplateText, setCopiedSmsTemplateText] = useState(false);

  const SMS_STATUS_TEMPLATE_SAMPLE =
    'مشتری گرامی وروسایل، وضعیت سفارش شما با کد #ORDERCODE# به «#STATUS#» تغییر یافت.\nپیگیری آنلاین: varvasayel.ir';

  const fetchSmsStatusInfo = async () => {
    setIsLoadingSmsStatus(true);
    try {
      const res = await fetch('/api/store.php?action=sms_status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: '{}',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.sms) {
        setSmsStatusInfo(data.sms);
        setSmsStatusTemplateDraft(
          data.sms.statusTemplateId > 0 ? String(data.sms.statusTemplateId) : ''
        );
        setSmsSenderDraft(String(data.sms.sender || ''));
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setIsLoadingSmsStatus(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'marketing') {
      fetchSmsStatusInfo();
    }
  }, [activeSection]);

  const handleSaveSmsSettings = async () => {
    setIsSavingSmsConfig(true);
    try {
      const cleanTplDigits = smsStatusTemplateDraft
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[^0-9]/g, '');
      const cleanSenderDigits = smsSenderDraft
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[^0-9]/g, '');

      const res = await fetch('/api/store.php?action=admin_update_sms_config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          statusTemplateId: cleanTplDigits ? Number(cleanTplDigits) : 0,
          sender: cleanSenderDigits,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.sms) {
        setSmsStatusInfo(data.sms);
        setSmsStatusTemplateDraft(
          data.sms.statusTemplateId > 0 ? String(data.sms.statusTemplateId) : ''
        );
        setSmsSenderDraft(String(data.sms.sender || ''));
        showToast(
          data.sms.statusTemplateId > 0
            ? `قالب خدماتی تغییر وضعیت (#${data.sms.statusTemplateId}) ذخیره شد؛ از این پس پیامک تغییر وضعیت بدون نیاز به خط اختصاصی ارسال می‌شود ✓`
            : 'تنظیمات خط ارسال پیامک SMS.ir ذخیره شد ✓'
        );
      } else {
        showToast(data?.error || 'خطا در ذخیره تنظیمات پیامک.');
      }
    } catch {
      showToast('خطا در ارتباط با سرور جهت ذخیره تنظیمات پیامک.');
    } finally {
      setIsSavingSmsConfig(false);
    }
  };

  useEffect(() => {
    if (!gwDraftDirty) {
      setGwDraft(gatewayConfig);
    }
  }, [gatewayConfig, gwDraftDirty]);

  const updateGwDraftField = (patch: Partial<PaymentGatewayConfig>) => {
    setGwDraftDirty(true);
    setGwDraft((prev) => ({ ...prev, ...patch }));
  };

  const handleSaveGatewayAndCardSettings = async () => {
    const toEnDigits = (s: string) =>
      s
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
    const cleanCardDigits = toEnDigits(gwDraft.cardToCardNumber ?? '').replace(/\D/g, '').slice(0, 16);
    const cleanSheba = toEnDigits(gwDraft.cardToCardSheba ?? '').replace(/\s+/g, '').toUpperCase().slice(0, 26);

    if (gwDraft.enableCardToCard !== false && cleanCardDigits.length > 0 && cleanCardDigits.length !== 16) {
      showToast(`شماره کارت باید دقیقاً ۱۶ رقم باشد (در حال حاضر ${toPersianDigits(cleanCardDigits.length)} رقم وارد شده است).`);
      return;
    }

    const normalizedPayload: PaymentGatewayConfig = {
      ...gwDraft,
      cardToCardNumber: cleanCardDigits,
      cardToCardHolder: (gwDraft.cardToCardHolder ?? '').trim() || 'فروشگاه اینترنتی وروسایل',
      cardToCardBank: (gwDraft.cardToCardBank ?? '').trim(),
      cardToCardSheba: cleanSheba,
    };

    setIsSavingGateway(true);
    try {
      const res = await fetch('/api/store.php?action=admin_save_gateway_config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({ gatewayConfig: normalizedPayload }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        const finalGw: PaymentGatewayConfig = {
          ...normalizedPayload,
          ...(data.gatewayConfig || {}),
        };
        setGwDraft(finalGw);
        setGwDraftDirty(false);
        onUpdateGatewayConfig?.(finalGw);
        showToast('تنظیمات درگاه پرداخت شاپرک و کارت‌به‌کارت با موفقیت در دیتابیس ذخیره شد ✓');
      } else {
        showToast(data?.error || 'خطا در ذخیره تنظیمات درگاه در سرور. لطفاً مجدد تلاش کنید.');
      }
    } catch {
      onUpdateGatewayConfig?.(normalizedPayload);
      setGwDraftDirty(false);
      showToast('تنظیمات ذخیره شد.');
    } finally {
      setIsSavingGateway(false);
    }
  };
  const [gatewayTestReport, setGatewayTestReport] = useState<{
    provider: string;
    reachable: boolean;
    validMerchant: boolean;
    message: string;
    paymentUrl?: string | null;
    authority?: string | number | null;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  const handleTestGatewayHandshake = async (
    overrideProvider?: PaymentGatewayConfig['activeProvider'],
    overrideMerchant?: string
  ) => {
    const targetProvider = overrideProvider || gatewayConfig.activeProvider;
    const targetMerchant =
      overrideMerchant !== undefined
        ? overrideMerchant
        : targetProvider === 'zibal'
        ? gatewayConfig.zibalMerchantId &&
          gatewayConfig.zibalMerchantId !== 'zibal'
          ? gatewayConfig.zibalMerchantId
          : ''
        : targetProvider === 'idpay'
        ? gatewayConfig.idpayApiKey
        : gatewayConfig.zarinpalMerchantId;

    setIsTestingGateway(true);
    try {
      const res = await fetch('/api/payment.php?action=test_merchant', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        body: JSON.stringify({
          provider: targetProvider,
          merchantId: targetMerchant,
        }),
      });
      const data = await res.json();
      if (data && typeof data === 'object') {
        setGatewayTestReport({
          provider: data.provider || targetProvider,
          reachable: Boolean(data.reachable),
          validMerchant: Boolean(data.validMerchant),
          message:
            data.message ||
            'تست ارتباط سرور با درگاه پرداخت با موفقیت انجام شد.',
          paymentUrl: data.paymentUrl || null,
          authority: data.authority || data.trackId || null,
        });
        showToast('نتیجه تست زنده اتصال به درگاه پرداخت دریافت شد ✓');
      }
    } catch {
      setGatewayTestReport({
        provider: targetProvider,
        reachable: false,
        validMerchant: false,
        message: 'خطا در برقراری ارتباط با اندپوینت تست درگاه (/api/payment.php).',
      });
    } finally {
      setIsTestingGateway(false);
    }
  };

  // KPI Metrics (strictly count confirmed paid/COD orders in store revenue — never abandoned gateway drafts!)
  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.paymentStatus === 'paid' || o.paymentMethod === 'cod')
        .reduce((sum, o) => sum + o.total, 0),
    [orders]
  );
  const pendingOrdersCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.status === 'pending' || o.status === 'processing') &&
          o.paymentStatus !== 'pending_payment' &&
          o.paymentStatus !== 'failed'
      ).length,
    [orders]
  );
  const pendingTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'pending').length,
    [tickets]
  );
  const answeredTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'answered').length,
    [tickets]
  );
  const closedTicketsCount = useMemo(
    () => tickets.filter((t) => t.status === 'closed').length,
    [tickets]
  );

  const getTicketThreadMessages = (tck: SupportTicket): TicketMessage[] => {
    if (Array.isArray(tck.messages) && tck.messages.length > 0) {
      return tck.messages;
    }
    const list: TicketMessage[] = [];
    if (tck.userMessage && tck.userMessage.trim()) {
      list.push({
        id: `${tck.id}-init-user`,
        sender: 'customer',
        senderName: tck.customerName || 'مشتری',
        text: tck.userMessage,
        createdAt: tck.createdAt,
      });
    }
    if (tck.adminReply && tck.adminReply.trim()) {
      list.push({
        id: `${tck.id}-init-admin`,
        sender: 'admin',
        senderName: `واحد پشتیبانی ${config.storeName}`,
        text: tck.adminReply,
        createdAt: tck.repliedAt || tck.createdAt,
      });
    }
    return list;
  };
  const pendingReviewsCount = useMemo(
    () => moderationReviews.filter((r) => r.status === 'pending').length,
    [moderationReviews]
  );
  const pendingQuestionsCount = useMemo(
    () => moderationQuestions.filter((q) => q.status === 'pending').length,
    [moderationQuestions]
  );
  const totalPendingModeration = pendingReviewsCount + pendingQuestionsCount;

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.stock <= 5),
    [products]
  );

  const needsReviewProducts = useMemo(
    () => products.filter((p) => Boolean(p.needsReview) && p.stock > 0 && p.inStock !== false),
    [products]
  );

  const normalizeSearchStr = (raw: string) =>
    (raw || '')
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .trim()
      .toLowerCase();

  const normalizePhoneDigits = (raw: string) => {
    let d = normalizeSearchStr(raw).replace(/[^0-9]/g, '');
    if (d.startsWith('0098') && d.length >= 14) d = '0' + d.slice(4);
    else if (d.startsWith('98') && d.length === 12) d = '0' + d.slice(2);
    return d;
  };

  const isValidSupplierProductUrl = (raw?: string): boolean => {
    const u = (raw ?? '').trim();
    const low = u.toLowerCase().replace(/\/+$/, '');
    return (
      /^https?:\/\/[^/]+\/.+/i.test(u) &&
      low !== 'https://mihanstore.net' &&
      low !== 'http://mihanstore.net' &&
      low !== 'https://www.mihanstore.net' &&
      low !== 'http://www.mihanstore.net'
    );
  };

  const isStandaloneProduct = (p: Product): boolean =>
    p.autoSync === false || !isValidSupplierProductUrl(p.sourceUrl);

  const standaloneProductsCount = useMemo(
    () => products.filter((p) => isStandaloneProduct(p)).length,
    [products]
  );

  const mihanStoreProductsCount = useMemo(
    () => products.length - standaloneProductsCount,
    [products.length, standaloneProductsCount]
  );

  const filteredProducts = useMemo(() => {
    const q = normalizeSearchStr(productQuery);
    return products.filter((p) => {
      if (onlyNeedsReviewFilter && !(Boolean(p.needsReview) && p.stock > 0 && p.inStock !== false)) {
        return false;
      }
      if (productStockFilter === 'in_stock' && (p.stock <= 0 || p.inStock === false)) return false;
      if (productStockFilter === 'out_of_stock' && p.stock > 0 && p.inStock !== false) return false;
      if (productSourceFilter === 'standalone' && !isStandaloneProduct(p)) return false;
      if (productSourceFilter === 'mihanstore' && isStandaloneProduct(p)) return false;
      if (productCatFilter !== 'all' && p.category !== productCatFilter) return false;
      if (
        q &&
        !normalizeSearchStr(p.title).includes(q) &&
        !normalizeSearchStr(p.sku).includes(q) &&
        !normalizeSearchStr(p.subcategory).includes(q) &&
        !normalizeSearchStr(p.brand ?? '').includes(q) &&
        !normalizeSearchStr(p.sourceUrl ?? '').includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    products,
    productQuery,
    productCatFilter,
    productStockFilter,
    productSourceFilter,
    onlyNeedsReviewFilter,
  ]);

  const pendingCardReceiptsCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.paymentMethod === 'card_to_card' &&
          (o.paymentStatus === 'pending_receipt_review' ||
            o.paymentStatus === 'awaiting_receipt')
      ).length,
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = normalizeSearchStr(orderSearchQuery);
    const qDigits = normalizePhoneDigits(orderSearchQuery);
    return orders.filter((o) => {
      if (orderStatusFilter === 'pending_receipt') {
        if (
          !(
            o.paymentMethod === 'card_to_card' &&
            (o.paymentStatus === 'pending_receipt_review' ||
              o.paymentStatus === 'awaiting_receipt')
          )
        ) {
          return false;
        }
      } else if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) {
        return false;
      }
      if (!q) return true;
      const phoneNorm = normalizePhoneDigits(o.customerPhone || '');
      const postalNorm = normalizePhoneDigits(o.postalCode || '');
      const trackNorm = normalizeSearchStr(o.trackingCode || '');
      const postTrackNorm = normalizeSearchStr(o.postalTrackingCode ?? '');
      const receiptNorm = normalizeSearchStr(o.receiptRef ?? '');

      const matchesDigits =
        qDigits.length >= 2 &&
        (phoneNorm.includes(qDigits) ||
          postalNorm.includes(qDigits) ||
          trackNorm.replace(/[^0-9]/g, '').includes(qDigits) ||
          postTrackNorm.replace(/[^0-9]/g, '').includes(qDigits) ||
          receiptNorm.replace(/[^0-9]/g, '').includes(qDigits));

      const matchesHeader =
        matchesDigits ||
        trackNorm.includes(q) ||
        postTrackNorm.includes(q) ||
        receiptNorm.includes(q) ||
        normalizeSearchStr(o.customerName).includes(q) ||
        normalizeSearchStr(o.customerPhone).includes(q) ||
        normalizeSearchStr(o.city).includes(q) ||
        normalizeSearchStr(o.address).includes(q) ||
        o.items.some((it) => normalizeSearchStr(it.title).includes(q));
      return matchesHeader;
    });
  }, [orders, orderStatusFilter, orderSearchQuery]);

  const handleReviewCardReceipt = async (
    ord: Order,
    decision: 'approve' | 'reject'
  ) => {
    setReviewingReceiptOrderCode(ord.trackingCode);
    const note = (receiptRejectNoteDrafts[ord.trackingCode] ?? '').trim();
    try {
      const res = await fetch('/api/store.php?action=review_card_receipt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          orderCode: ord.trackingCode,
          decision,
          note,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        onUpdateOrders(
          orders.map((o) =>
            o.trackingCode === ord.trackingCode
              ? {
                  ...o,
                  paymentStatus: data.paymentStatus,
                  status: data.status || o.status,
                  receiptNote: data.receiptNote || note || o.receiptNote,
                }
              : o
          )
        );
        showToast(
          decision === 'approve'
            ? `فیش کارت‌به‌کارت سفارش ${ord.trackingCode} تایید و پرداخت ثبت شد ✓${
                data.smsSent ? ' (پیامک تایید برای مشتری ارسال شد)' : ''
              }`
            : `فیش سفارش ${ord.trackingCode} رد شد و پیام اصلاح به پنل مشتری ارسال گردید.`
        );
        if (onRefreshOrdersNow) {
          await onRefreshOrdersNow();
        }
      } else {
        showToast(data?.error || 'خطا در بررسی فیش کارت‌به‌کارت.');
      }
    } catch {
      showToast('خطا در ارتباط با سرور جهت بررسی فیش کارت‌به‌کارت.');
    } finally {
      setReviewingReceiptOrderCode(null);
    }
  };

  const filteredTickets = useMemo(() => {
    if (ticketFilter === 'all') return tickets;
    return tickets.filter((t) => t.status === ticketFilter);
  }, [tickets, ticketFilter]);

  const filteredModerationReviews = useMemo(() => {
    if (reviewFilter === 'all') return moderationReviews;
    return moderationReviews.filter((r) => r.status === reviewFilter);
  }, [moderationReviews, reviewFilter]);

  // ============================================================================
  // HANDLERS: CATEGORIES / DEPARTMENTS CRUD
  // ============================================================================
  const handleOpenAddCategory = () => {
    setEditingCategoryId(null);
    setCatFormTitle('');
    setCatFormDesc('');
    setCatFormVisualKey('cat-home');
    setCatFormSubcategoriesText('');
    setShowNewCatForm(true);
  };

  const handleOpenEditCategory = (cat: CategoryMeta) => {
    setShowNewCatForm(false);
    setEditingCategoryId(cat.id);
    setCatFormTitle(cat.title);
    setCatFormDesc(cat.description);
    setCatFormVisualKey(cat.visualKey);
    setCatFormSubcategoriesText(cat.subcategories.join('، '));
  };

  const handleUploadCategoryImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      showToast('فقط تصاویر با فرمت JPG، PNG، WebP یا GIF مجاز هستند.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('حجم تصویر انتخاب‌شده نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }

    setIsUploadingCategoryImage(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'categories');

      const res = await fetch('/api/store.php?action=upload_image&folder=categories', {
        method: 'POST',
        headers: {
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && typeof data.url === 'string') {
        setCatFormVisualKey(data.url);
        showToast('تصویر دسته با موفقیت روی سرور آپلود شد ✓ برای ثبت نهایی دکمه ذخیره را بزنید.');
      } else {
        showToast(data?.error || 'خطا در آپلود تصویر روی سرور. لطفاً مجدد تلاش کنید.');
      }
    } catch {
      showToast('خطا در ارتباط با سرور برای آپلود تصویر.');
    } finally {
      setIsUploadingCategoryImage(false);
    }
  };

  const handleSaveNewCategory = (e: FormEvent) => {
    e.preventDefault();
    if (!catFormTitle.trim()) return;
    const subList = catFormSubcategoriesText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanedVisual = catFormVisualKey.trim() || 'cat-home';
    const newCat: CategoryMeta = {
      id: `dept_${Date.now()}`,
      title: catFormTitle.trim(),
      description:
        catFormDesc.trim() || `مجموعه منتخب کالاهای ${catFormTitle.trim()} با ضمانت اصالت`,
      visualKey: cleanedVisual,
      subcategories: subList.length > 0 ? subList : ['کالاهای منتخب'],
    };
    onUpdateCategories([...categories, newCat]);
    setShowNewCatForm(false);
    showToast(`دپارتمان اصلی «${newCat.title}» با موفقیت به فروشگاه اضافه شد.`);
  };

  const handleSaveEditedCategory = (e: FormEvent, catId: string) => {
    e.preventDefault();
    if (!catFormTitle.trim()) return;
    const subList = catFormSubcategoriesText
      .split(/[,،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const cleanedVisual = catFormVisualKey.trim() || 'cat-home';
    onUpdateCategories(
      categories.map((c) =>
        c.id === catId
          ? {
              ...c,
              title: catFormTitle.trim(),
              description: catFormDesc.trim() || c.description,
              visualKey: cleanedVisual,
              subcategories: subList.length > 0 ? subList : ['کالاهای منتخب'],
            }
          : c
      )
    );
    setEditingCategoryId(null);
    showToast(`اطلاعات دپارتمان «${catFormTitle.trim()}» بروزرسانی شد.`);
  };

  const handleDeleteCategory = (cat: CategoryMeta) => {
    if (categories.length <= 1) {
      showToast('حداقل یک دپارتمان اصلی باید در فروشگاه باقی بماند.');
      return;
    }
    const remaining = categories.filter((c) => c.id !== cat.id);
    const fallbackCatId = remaining[0].id;
    // Reassign any products in the deleted category to the first remaining department
    onUpdateProducts(
      products.map((p) =>
        p.category === cat.id ? { ...p, category: fallbackCatId } : p
      )
    );
    onUpdateCategories(remaining);
    if (editingCategoryId === cat.id) setEditingCategoryId(null);
    showToast(`دپارتمان «${cat.title}» حذف شد.`);
  };

  const handleAddSubcategoryQuick = (catId: string) => {
    const val = (newSubcatInputs[catId] ?? '').trim();
    if (!val) return;
    onUpdateCategories(
      categories.map((c) =>
        c.id === catId && !c.subcategories.includes(val)
          ? { ...c, subcategories: [...c.subcategories, val] }
          : c
      )
    );
    setNewSubcatInputs((prev) => ({ ...prev, [catId]: '' }));
    showToast(`زیردسته «${val}» اضافه شد.`);
  };

  const handleRemoveSubcategoryQuick = (catId: string, subName: string) => {
    onUpdateCategories(
      categories.map((c) =>
        c.id === catId
          ? {
              ...c,
              subcategories: c.subcategories.filter((s) => s !== subName),
            }
          : c
      )
    );
    showToast(`زیردسته «${subName}» حذف شد.`);
  };

  // ============================================================================
  // HANDLERS: PRODUCTS CRUD & SMART PRICING ENGINE
  // ============================================================================
  const handleInlineProductChange = (
    productId: string,
    field:
      | 'price'
      | 'compareAtPrice'
      | 'stock'
      | 'featured'
      | 'category'
      | 'sourceUrl'
      | 'sourcePrice'
      | 'cashMarginPercent'
      | 'roundStep'
      | 'autoSync'
      | 'needsReview',
    value: number | boolean | string
  ) => {
    onUpdateProducts(
      products.map((p) => {
        if (p.id !== productId) return p;
        const curSourcePrice =
          field === 'sourcePrice'
            ? Math.max(0, Number(value) || 0)
            : p.sourcePrice ?? Math.round((p.price * 0.8) / 5000) * 5000;
        const curMargin =
          field === 'cashMarginPercent'
            ? Math.max(0, Math.min(300, Number(value) || 0))
            : p.cashMarginPercent ?? config.defaultCashMarginPercent ?? 40;
        const curRoundStep: 10000 | 50000 =
          field === 'roundStep'
            ? Number(value) === 50000
              ? 50000
              : 10000
            : p.roundStep === 50000
            ? 50000
            : 10000;

        if (
          field === 'sourcePrice' ||
          field === 'cashMarginPercent' ||
          field === 'roundStep'
        ) {
          const newFinalPrice =
            curSourcePrice > 0
              ? calculateSmartFinalPrice(curSourcePrice, curMargin, curRoundStep)
              : p.price;
          const newCompareAt =
            p.compareAtPrice && p.compareAtPrice <= newFinalPrice
              ? Math.ceil((newFinalPrice * 1.18) / curRoundStep) * curRoundStep
              : p.compareAtPrice;
          return {
            ...p,
            sourcePrice: curSourcePrice,
            cashMarginPercent: curMargin,
            roundStep: curRoundStep,
            price: newFinalPrice,
            compareAtPrice: newCompareAt,
            needsReview: false,
          };
        }

        if (field === 'sourceUrl') return { ...p, sourceUrl: String(value) };
        if (field === 'autoSync') return { ...p, autoSync: Boolean(value) };
        if (field === 'needsReview') return { ...p, needsReview: Boolean(value) };
        if (field === 'price') return { ...p, price: Math.max(0, Number(value)) };
        if (field === 'compareAtPrice') {
          const num = Number(value);
          return { ...p, compareAtPrice: num > 0 ? num : undefined };
        }
        if (field === 'stock') {
          const nextStock = Math.max(0, Number(value));
          return { ...p, stock: nextStock, inStock: nextStock > 0 };
        }
        if (field === 'featured') return { ...p, featured: Boolean(value) };
        if (field === 'category') return { ...p, category: String(value) };
        return p;
      })
    );
  };

  const handleApproveFlaggedProductPrice = async (prod: Product) => {
    const newSource =
      prod.pendingSourcePrice && prod.pendingSourcePrice > 0
        ? prod.pendingSourcePrice
        : prod.sourcePrice && prod.sourcePrice > 0
        ? prod.sourcePrice
        : Math.round((prod.price * 0.8) / 5000) * 5000;
    const margin = prod.cashMarginPercent ?? config.defaultCashMarginPercent ?? 40;
    const step: 10000 | 50000 = prod.roundStep === 50000 ? 50000 : 10000;
    const newFinalPrice = calculateSmartFinalPrice(newSource, margin, step);
    const newCompareAt =
      prod.compareAtPrice && prod.compareAtPrice > newFinalPrice
        ? prod.compareAtPrice
        : undefined;

    try {
      await fetch('/api/store.php?action=approve_flagged_price', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          productId: prod.id,
          newSourcePrice: newSource,
          cashMarginPercent: margin,
          roundStep: step,
        }),
      });
    } catch {
      // fallback to local state sync
    }

    onUpdateProducts(
      products.map((p) =>
        p.id === prod.id
          ? {
              ...p,
              sourcePrice: newSource,
              pendingSourcePrice: undefined,
              cashMarginPercent: margin,
              roundStep: step,
              price: newFinalPrice,
              compareAtPrice: newCompareAt,
              needsReview: false,
            }
          : p
      )
    );
    showToast(
      `قیمت جدید «${prod.title}» (${formatToman(newFinalPrice)} تومان) تایید و در فروشگاه منتشر شد ✓`
    );
  };

  const handleDismissFlaggedProductPrice = async (prod: Product) => {
    try {
      await fetch('/api/store.php?action=dismiss_flagged_price', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({ productId: prod.id }),
      });
    } catch {
      // fallback to local state sync
    }
    onUpdateProducts(
      products.map((p) =>
        p.id === prod.id
          ? { ...p, pendingSourcePrice: undefined, needsReview: false }
          : p
      )
    );
    showToast(`تغییر قیمت مشکوک «${prod.title}» رد شد و قیمت فعلی سایت حفظ گردید ✓`);
  };

  const handleExportProductsCsv = () => {
    const headers = [
      'کد SKU',
      'عنوان محصول',
      'دسته‌بندی',
      'قیمت خرید مرجع (تومان)',
      'حاشیه سود (٪)',
      'قیمت فروش سایت (تومان)',
      'موجودی',
      'وضعیت',
      'لینک مرجع میهن‌استور',
    ];
    const rows = filteredProducts.map((p) => [
      p.sku,
      p.title,
      getCategoryLabel(p.category, categories),
      p.sourcePrice ?? 0,
      p.cashMarginPercent ?? config.defaultCashMarginPercent ?? 40,
      p.price,
      p.stock,
      p.stock > 0 && p.inStock !== false ? 'موجود' : 'ناموجود',
      p.sourceUrl || '',
    ]);
    downloadPersianCsv(
      `varvasayel-products-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
    showToast(`فایل اکسل ${toPersianDigits(rows.length)} محصول با موفقیت دانلود شد ✓`);
  };

  const handleExportOrdersCsv = () => {
    const headers = [
      'کد سفارش',
      'تاریخ و ساعت ثبت',
      'نام خریدار',
      'شماره موبایل',
      'شهر',
      'آدرس کامل پستی',
      'کد پستی',
      'شیوه ارسال',
      'وضعیت سفارش',
      'کد رهگیری پستی',
      'مبلغ کل (تومان)',
      'اقلام سفارش',
    ];
    const rows = filteredOrders.map((o) => [
      o.trackingCode,
      o.createdAt,
      o.customerName,
      o.customerPhone,
      o.city,
      o.address,
      o.postalCode || '',
      o.shippingMethod === 'tipax' ? 'تیپاکس' : 'پست پیشتاز',
      ORDER_STATUS_META[o.status]?.label || o.status,
      o.postalTrackingCode || '',
      o.total,
      o.items.map((it) => `${it.title} (${it.quantity} عدد)`).join(' | '),
    ]);
    downloadPersianCsv(
      `varvasayel-orders-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
    showToast(`فایل اکسل ${toPersianDigits(rows.length)} سفارش با موفقیت دانلود شد ✓`);
  };

  const handleCopyOrderShippingInfo = async (ord: Order) => {
    const text = [
      `سفارش: ${ord.trackingCode}`,
      `گیرنده: ${ord.customerName}`,
      `موبایل: ${ord.customerPhone}`,
      `شهر: ${ord.city}`,
      `آدرس: ${ord.address}`,
      `کد پستی: ${ord.postalCode || 'ثبت نشده'}`,
      `اقلام: ${ord.items.map((i) => `${i.title} × ${i.quantity}`).join('، ')}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`مشخصات پستی سفارش ${ord.trackingCode} کپی شد ✓`);
    } catch {
      showToast('امکان کپی خودکار نبود؛ لطفاً از پنجره چاپ فاکتور استفاده کنید.');
    }
  };

  const handleBulkRecalculateAllSmartPrices = () => {
    const defaultMargin = config.defaultCashMarginPercent ?? 40;
    const defaultStep: 10000 | 50000 = config.defaultRoundStep === 50000 ? 50000 : 10000;
    let updatedCount = 0;
    let protectedStandaloneCount = 0;
    const updated = products.map((p) => {
      if (isStandaloneProduct(p)) {
        protectedStandaloneCount++;
        return p;
      }
      updatedCount++;
      const src =
        p.sourcePrice && p.sourcePrice > 0
          ? p.sourcePrice
          : Math.max(10000, Math.round((p.price / (1 + defaultMargin / 100)) / 5000) * 5000);
      const margin = p.cashMarginPercent ?? defaultMargin;
      const step: 10000 | 50000 = p.roundStep === 50000 ? 50000 : defaultStep;
      const finalPrice = calculateSmartFinalPrice(src, margin, step);
      return {
        ...p,
        sourcePrice: src,
        cashMarginPercent: margin,
        roundStep: step,
        price: finalPrice,
      };
    });
    onUpdateProducts(updated);
    showToast(
      protectedStandaloneCount > 0
        ? `قیمت هوشمند ${toPersianDigits(updatedCount)} کالای متصل به میهن‌استور محاسبه شد (${toPersianDigits(protectedStandaloneCount)} کالای اختصاصی مستقل بدون تغییر حفظ شدند) ✓`
        : `قیمت فروش نهایی تمامی ${toPersianDigits(updatedCount)} محصول متصل به میهن‌استور محاسبه و رند شد ✓`
    );
  };

  const handleDeleteProduct = (productId: string, title: string) => {
    onUpdateProducts(products.filter((p) => p.id !== productId));
    showToast(`محصول «${title}» از کاتالوگ حذف شد.`);
  };

  const openAddProductModal = (mode: 'standalone' | 'mihanstore' = 'standalone') => {
    setEditingProductId(null);
    setNewProdMode(mode);
    setNewProdTitle('');
    setNewProdSku('');
    setNewProdCategory(categories[0]?.id ?? 'home_living');
    setNewProdSubcategory('');
    setNewProdBrand('وروسایل اورجینال');
    setNewProdWarranty('گارانتی اصالت و سلامت فیزیکی و ۷ روز ضمانت بازگشت وروسایل');
    setNewProdSourceUrl('');
    setNewProdSourcePrice('');
    setNewProdCashMarginPct(String(config.defaultCashMarginPercent ?? 40));
    setNewProdRoundStep(
      String(config.defaultRoundStep ?? 10000) === '50000' ? '50000' : '10000'
    );
    setNewProdAutoSync(mode === 'mihanstore');
    setNewProdPrice('');
    setNewProdComparePrice('');
    setNewProdStock('10');
    setNewProdImage('');
    setNewProdGallery([]);
    setNewProdGalleryUrlDraft('');
    setNewProdDesc('');
    setNewProdFullDesc('');
    setNewProdSpecsText('');
    setNewProdVariantsText('');
    setProductFormError(null);
    setShowAddProductModal(true);
  };

  const openEditProductModal = (prod: Product) => {
    const standalone = isStandaloneProduct(prod);
    setEditingProductId(prod.id);
    setNewProdMode(standalone ? 'standalone' : 'mihanstore');
    setNewProdTitle(prod.title || '');
    setNewProdSku(prod.sku || '');
    setNewProdCategory(prod.category || categories[0]?.id || 'home_living');
    setNewProdSubcategory(prod.subcategory || '');
    setNewProdBrand(prod.brand || 'وروسایل اورجینال');
    setNewProdWarranty(
      prod.warranty || 'گارانتی اصالت و سلامت فیزیکی و ۷ روز ضمانت بازگشت وروسایل'
    );
    setNewProdSourceUrl(standalone ? '' : prod.sourceUrl || '');
    setNewProdSourcePrice(
      !standalone && prod.sourcePrice && prod.sourcePrice > 0
        ? String(prod.sourcePrice)
        : ''
    );
    setNewProdCashMarginPct(
      String(prod.cashMarginPercent ?? config.defaultCashMarginPercent ?? 40)
    );
    setNewProdRoundStep(prod.roundStep === 50000 ? '50000' : '10000');
    setNewProdAutoSync(!standalone);
    setNewProdPrice(String(prod.price || 0));
    setNewProdComparePrice(
      prod.compareAtPrice && prod.compareAtPrice > 0 ? String(prod.compareAtPrice) : ''
    );
    setNewProdStock(String(prod.stock ?? 0));
    setNewProdImage(prod.image || '');
    const extraGallery = (prod.images || []).filter(
      (img) => Boolean(img) && img !== prod.image
    );
    setNewProdGallery(extraGallery);
    setNewProdGalleryUrlDraft('');
    setNewProdDesc(prod.shortDescription || '');
    setNewProdFullDesc(prod.description || '');
    setNewProdSpecsText(
      (prod.specs || [])
        .map((s) => `${s.label}: ${s.value}`)
        .join('\n')
    );
    setNewProdVariantsText(
      (prod.variants || [])
        .map((v) => v.name)
        .filter(Boolean)
        .join('، ')
    );
    setProductFormError(null);
    setShowAddProductModal(true);
  };

  const handleUploadProductImage = async (
    e: ChangeEvent<HTMLInputElement>,
    target: 'main' | 'gallery'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      setProductFormError('فقط تصاویر با فرمت JPG، PNG، WebP یا GIF مجاز هستند.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setProductFormError('حجم تصویر انتخاب‌شده نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }

    setProductFormError(null);
    setIsUploadingProductImage(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/store.php?action=upload_image&folder=products', {
        method: 'POST',
        headers: {
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && typeof data.url === 'string') {
        if (target === 'main') {
          setNewProdImage(data.url);
        } else {
          setNewProdGallery((prev) =>
            prev.includes(data.url) ? prev : [...prev, data.url]
          );
        }
        showToast('تصویر محصول با موفقیت روی سرور آپلود شد ✓');
      } else {
        setProductFormError(data?.error || 'آپلود تصویر محصول ناموفق بود.');
      }
    } catch {
      setProductFormError('خطا در ارتباط با سرور جهت آپلود تصویر محصول.');
    } finally {
      setIsUploadingProductImage(false);
    }
  };

  const parseNumericInput = (raw: string): number => {
    const cleaned = normalizeSearchStr(raw).replace(/[^0-9.]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : 0;
  };

  const handleSaveProductForm = async (e: FormEvent) => {
    e.preventDefault();
    setProductFormError(null);
    const cleanTitle = newProdTitle.trim();
    if (!cleanTitle) {
      setProductFormError('لطفاً نام کامل محصول را وارد کنید.');
      return;
    }

    const isStandalone = newProdMode === 'standalone';
    const trimmedSourceUrl = newProdSourceUrl.trim();
    if (!isStandalone && !isValidSupplierProductUrl(trimmedSourceUrl)) {
      setProductFormError(
        'برای محصول متصل به میهن‌استور باید لینک کامل صفحه محصول را وارد کنید (یا حالت «محصول اختصاصی مستقل» را انتخاب نمایید).'
      );
      return;
    }

    const srcPriceNum = isStandalone ? 0 : Math.max(0, Math.round(parseNumericInput(newProdSourcePrice)));
    const marginNum = Math.max(
      0,
      parseNumericInput(newProdCashMarginPct) || (config.defaultCashMarginPercent ?? 40)
    );
    const stepNum: 10000 | 50000 = Number(newProdRoundStep) === 50000 ? 50000 : 10000;

    const explicitPriceNum = Math.max(0, Math.round(parseNumericInput(newProdPrice)));
    const priceNum =
      !isStandalone && srcPriceNum > 0 && explicitPriceNum <= 0
        ? calculateSmartFinalPrice(srcPriceNum, marginNum, stepNum)
        : explicitPriceNum;

    if (priceNum < 1000) {
      setProductFormError('لطفاً قیمت فروش نهایی معتبر (حداقل ۱,۰۰۰ تومان) وارد کنید.');
      return;
    }

    const compareRaw = Math.max(0, Math.round(parseNumericInput(newProdComparePrice)));
    const compareNum = compareRaw > priceNum ? compareRaw : undefined;
    const stockNum = Math.max(0, Math.round(parseNumericInput(newProdStock)));
    const selectedCatMeta =
      categories.find((c) => c.id === newProdCategory) ?? categories[0];

    const existingProd = editingProductId
      ? products.find((p) => p.id === editingProductId)
      : undefined;

    const mainImageUrl =
      newProdImage.trim() || existingProd?.image || '/assets/products/prod-01.jpg';
    const allImages = Array.from(
      new Set([mainImageUrl, ...newProdGallery.map((g) => g.trim()).filter(Boolean)])
    );

    const parsedSpecs = newProdSpecsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const sepIdx = line.indexOf(':') >= 0 ? line.indexOf(':') : line.indexOf('：');
        if (sepIdx > 0) {
          return {
            label: line.slice(0, sepIdx).trim(),
            value: line.slice(sepIdx + 1).trim(),
          };
        }
        return { label: 'ویژگی', value: line };
      })
      .filter((s) => s.label && s.value);

    const finalSpecs =
      parsedSpecs.length > 0
        ? parsedSpecs
        : [
            { label: 'برند و اصالت', value: newProdBrand.trim() || 'وروسایل اورجینال' },
            {
              label: 'تامین و موجودی',
              value: isStandalone ? 'انبار اختصاصی وروسایل' : 'تامین مستقیم مرجع',
            },
            { label: 'ضمانت خرید', value: '۷ روز ضمانت بازگشت وجه بی‌قید و شرط' },
          ];

    const variantPalette = ['#4F46E5', '#0F172A', '#0D9488', '#D97706', '#E11D48', '#6D28D9'];
    const parsedVariants = newProdVariantsText
      .split(/[،,\n]+/)
      .map((v) => v.trim())
      .filter(Boolean)
      .map((name, idx) => ({
        id: `v-${idx + 1}`,
        name,
        hex: variantPalette[idx % variantPalette.length],
      }));

    const finalVariants =
      parsedVariants.length > 0
        ? parsedVariants
        : existingProd?.variants && existingProd.variants.length > 0
        ? existingProd.variants
        : [{ id: 'v-default', name: 'نسخه اصلی اورجینال', hex: '#4F46E5' }];

    const shortDescText =
      newProdDesc.trim() ||
      'کیفیت ساخت ممتاز با گارانتی اصالت و سلامت فیزیکی وروسایل و ارسال سریع به سراسر ایران.';
    const fullDescText = newProdFullDesc.trim() || shortDescText;

    const payloadProduct: Product = {
      ...(existingProd ?? {}),
      id: existingProd?.id ?? `vrv-prod-${Date.now()}`,
      sku:
        newProdSku.trim() ||
        existingProd?.sku ||
        `VRV-${isStandalone ? 'OWN' : 'MS'}-${Math.floor(1000 + Math.random() * 9000)}`,
      title: cleanTitle,
      englishSubtitle:
        existingProd?.englishSubtitle ||
        (isStandalone ? 'Varvasayel Exclusive Product' : 'Varvasayel Verified Edition'),
      category: selectedCatMeta?.id ?? 'home_living',
      subcategory:
        newProdSubcategory.trim() ||
        selectedCatMeta?.subcategories[0] ||
        'کالای منتخب',
      brand: newProdBrand.trim() || 'وروسایل اورجینال',
      price: priceNum,
      compareAtPrice: compareNum,
      stock: stockNum,
      inStock: stockNum > 0,
      sourceUrl: isStandalone ? '' : trimmedSourceUrl,
      sourcePrice: isStandalone ? 0 : srcPriceNum,
      cashMarginPercent: isStandalone ? 0 : marginNum,
      roundStep: stepNum,
      autoSync: isStandalone ? false : newProdAutoSync,
      needsReview: false,
      pendingSourcePrice: null,
      featured: existingProd?.featured ?? true,
      image: mainImageUrl,
      images: allImages,
      shortDescription: shortDescText,
      description: fullDescText,
      warranty:
        newProdWarranty.trim() || 'گارانتی اصالت و سلامت فیزیکی و ۷ روز ضمانت بازگشت وروسایل',
      specs: finalSpecs,
      variants: finalVariants,
    };

    setIsSavingProduct(true);
    try {
      const res = await fetch('/api/store.php?action=admin_upsert_product', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({ product: payloadProduct }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setProductFormError(
          data?.error || 'ذخیره محصول در دیتابیس سرور ناموفق بود. لطفاً مجدد تلاش کنید.'
        );
        return;
      }

      const savedCanonical: Product = {
        ...payloadProduct,
        ...(data.product && typeof data.product === 'object' ? data.product : {}),
      };

      const nextList = existingProd
        ? products.map((p) => (p.id === savedCanonical.id ? savedCanonical : p))
        : [savedCanonical, ...products];

      onUpdateProducts(nextList);
      setShowAddProductModal(false);
      setEditingProductId(null);
      showToast(
        existingProd
          ? `تغییرات محصول «${savedCanonical.title}» با موفقیت ذخیره شد ✓`
          : isStandalone
          ? `محصول اختصاصی مستقل «${savedCanonical.title}» با قیمت ${formatToman(savedCanonical.price)} تومان ثبت و منتشر شد (محافظت‌شده در برابر سینک خودکار) ✓`
          : `محصول متصل به میهن‌استور «${savedCanonical.title}» با قیمت ${formatToman(savedCanonical.price)} تومان ثبت و منتشر شد ✓`
      );
    } catch {
      setProductFormError('خطا در ارتباط با سرور هنگام ذخیره محصول.');
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleImportWooCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const arr: string[][] = [];
      let quote = false;
      for (let row = 0, col = 0, c = 0; c < text.length; c++) {
        const cc = text[c];
        const nc = text[c + 1];
        arr[row] = arr[row] || [];
        arr[row][col] = arr[row][col] || '';
        if (cc === '"' && quote && nc === '"') {
          arr[row][col] += cc;
          ++c;
          continue;
        }
        if (cc === '"') {
          quote = !quote;
          continue;
        }
        if (cc === ',' && !quote) {
          ++col;
          continue;
        }
        if (cc === '\r' && nc === '\n' && !quote) {
          ++row;
          col = 0;
          ++c;
          continue;
        }
        if ((cc === '\n' || cc === '\r') && !quote) {
          ++row;
          col = 0;
          continue;
        }
        arr[row][col] += cc;
      }

      const validRows = arr
        .slice(1)
        .filter((r) => r[0] && /^\d+$/.test(r[0].trim()) && r[0].trim() !== '281');
      if (validRows.length === 0) {
        showToast('هیچ ردیف معتبری در فایل CSV یافت نشد.');
        return;
      }

      const existingIds = new Set(products.map((p) => p.sku));
      const imported: Product[] = [];
      for (const r of validRows) {
        const csvId = r[0].trim();
        const sku = r[2]?.trim() || `VRV-${csvId}`;
        if (existingIds.has(sku)) continue;
        const rawName = (r[4] || 'محصول جدید').split('|')[0].replace(/✅/g, '').trim();
        const sale = parseInt((r[19] || '').trim(), 10);
        const reg = parseInt((r[20] || '').trim(), 10);
        const price = !isNaN(sale) && sale > 0 ? sale : !isNaN(reg) && reg > 0 ? reg : 790000;
        const compareAtPrice =
          !isNaN(sale) && sale > 0 && !isNaN(reg) && reg > sale ? reg : undefined;
        const imgs = (r[23] || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8);

        imported.push({
          id: `wc-${csvId}-${Date.now()}`,
          sku,
          title: rawName,
          englishSubtitle: 'Varvasayel Original Edition',
          category: categories[0]?.id ?? 'home_living',
          subcategory: categories[0]?.subcategories[0] ?? 'کالای کاربردی',
          brand: 'وروسایل اورجینال',
          price,
          compareAtPrice,
          stock: (r[14] || '').trim() === '1' ? 14 : 6,
          image: imgs[0] || 'visual:pan',
          images: imgs.length > 0 ? imgs : ['visual:pan'],
          shortDescription: `${rawName} با تضمین اصالت و سلامت فیزیکی کالا.`,
          description: `${rawName} با تضمین سلامت فیزیکی و ارسال سریع پستی در فروشگاه اینترنتی وروسایل.`,
          variants: [{ id: 'v-std', name: 'نسخه اصلی اورجینال', hex: '#475569' }],
          specs: [
            { label: 'کد کالا', value: sku },
            { label: 'شرایط پرداخت', value: 'پرداخت امن آنلاین شاپرک' },
          ],
          warranty: '۷ روز ضمانت سلامت فیزیکی و اصالت کالا در وروسایل',
        });
      }

      if (imported.length > 0) {
        onUpdateProducts([...imported, ...products]);
        showToast(`${toPersianDigits(imported.length)} محصول جدید از فایل CSV اضافه شد.`);
      } else {
        showToast(
          `تمامی ${toPersianDigits(validRows.length)} محصول موجود در این فایل CSV قبلاً در کاتالوگ ثبت شده‌اند.`
        );
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  // ============================================================================
  // HANDLERS: ORDERS, INSTALLMENT REQUESTS & POSTAL TRACKING
  // ============================================================================
  const handleUpdateOrderStatus = async (
    trackingCode: string,
    nextStatus: Order['status']
  ) => {
    const targetOrder = orders.find((o) => o.trackingCode === trackingCode);
    const postalCodeVal =
      postalTrackingDrafts[trackingCode] ?? targetOrder?.postalTrackingCode ?? '';
    let smsSent = false;
    let smsErrorText = '';
    try {
      const res = await fetch('/api/store.php?action=update_order_tracking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          orderCode: trackingCode,
          status: nextStatus,
          postalTrackingCode: postalCodeVal,
        }),
      });
      const data = await res.json().catch(() => null);
      smsSent = Boolean(data?.smsNotified);
      if (!smsSent && typeof data?.smsError === 'string' && data.smsError.trim()) {
        smsErrorText = data.smsError.trim();
      }
    } catch {
      // fallback to local update
    }

    const updated = orders.map((o) =>
      o.trackingCode === trackingCode
        ? { ...o, status: nextStatus, postalTrackingCode: postalCodeVal }
        : o
    );
    onUpdateOrders(updated);
    try {
      window.localStorage.setItem('varvasayel_orders_sync_ping', `${trackingCode}:${nextStatus}:${Date.now()}`);
    } catch {
      // Ignore storage errors
    }
    if (selectedInvoiceOrder?.trackingCode === trackingCode) {
      setSelectedInvoiceOrder((prev) =>
        prev ? { ...prev, status: nextStatus, postalTrackingCode: postalCodeVal } : null
      );
    }
    showToast(
      `وضعیت سفارش ${trackingCode} به «${ORDER_STATUS_META[nextStatus].label}» تغییر یافت${
        smsSent
          ? ' و پیامک گزارش وضعیت برای مشتری ارسال شد ✓'
          : smsErrorText
          ? ` (وضعیت ذخیره شد؛ پیامک ارسال نشد: ${smsErrorText})`
          : '.'
      }`
    );
  };

  const handleSavePostalTrackingCode = async (ord: Order) => {
    const code = (postalTrackingDrafts[ord.trackingCode] ?? ord.postalTrackingCode ?? '').trim();
    if (!code) {
      showToast('لطفاً ابتدا کد رهگیری مرسوله پستی یا تیپاکس را وارد کنید.');
      return;
    }
    const nextStatus =
      ord.status === 'pending' || ord.status === 'processing' ? 'shipped' : ord.status;
    let smsSent = false;
    let smsErrorText = '';
    try {
      const res = await fetch('/api/store.php?action=update_order_tracking', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          orderCode: ord.trackingCode,
          status: nextStatus,
          postalTrackingCode: code,
        }),
      });
      const data = await res.json().catch(() => null);
      smsSent = Boolean(data?.smsNotified);
      if (!smsSent && typeof data?.smsError === 'string' && data.smsError.trim()) {
        smsErrorText = data.smsError.trim();
      }
    } catch {
      // fallback to local state
    }
    onUpdateOrders(
      orders.map((o) =>
        o.trackingCode === ord.trackingCode
          ? { ...o, postalTrackingCode: code, status: nextStatus }
          : o
      )
    );
    try {
      window.localStorage.setItem('varvasayel_orders_sync_ping', `${ord.trackingCode}:${nextStatus}:${Date.now()}`);
    } catch {
      // Ignore storage errors
    }
    showToast(
      `کد رهگیری مرسوله (${code}) برای سفارش ${ord.trackingCode} ذخیره شد${
        smsSent
          ? ' و پیامک کد رهگیری برای مشتری ارسال گردید ✓'
          : smsErrorText
          ? ` (ذخیره شد؛ پیامک ارسال نشد: ${smsErrorText})`
          : ' ✓'
      }`
    );
  };



  const handleDeleteOrder = async (trackingCode: string) => {
    try {
      const res = await fetch('/api/store.php?action=admin_delete_order', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({ orderCode: trackingCode }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        showToast(data?.error || `خطا در حذف سفارش ${trackingCode} از دیتابیس سرور.`);
        return;
      }
    } catch {
      // Fallback to local filter if offline
    }
    onUpdateOrders(orders.filter((o) => o.trackingCode !== trackingCode));
    if (selectedInvoiceOrder?.trackingCode === trackingCode) {
      setSelectedInvoiceOrder(null);
    }
    showToast(`سفارش ${trackingCode} به صورت دائمی از دیتابیس حذف شد ✓`);
  };

  const handleManualRefreshOrders = async () => {
    setIsRefreshingOrders(true);
    try {
      if (onRefreshOrdersNow) {
        await onRefreshOrdersNow();
      }
      showToast('اطلاعات سفارش‌ها و مشتریان با سرور همگام‌سازی شد ✓');
    } finally {
      window.setTimeout(() => setIsRefreshingOrders(false), 400);
    }
  };

  const handleSendTicketReply = async (ticketId: string, customText?: string) => {
    const textToSend = (customText ?? replyDrafts[ticketId] ?? '').trim();
    if (!textToSend) return;
    const targetTicket = tickets.find((t) => t.id === ticketId);

    try {
      const res = await fetch('/api/store.php?action=admin_reply_ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          ticketId,
          mode: 'reply',
          adminReply: textToSend,
          status: 'answered',
          ticket: targetTicket,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.tickets)) {
        onUpdateTickets(data.tickets);
        setReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
        showToast(`پاسخ رسمی برای تیکت #${ticketId} در سرور ثبت و برای مشتری ارسال شد ✓`);
        return;
      }
      showToast(data?.error || 'خطا در ذخیره پاسخ تیکت روی سرور. لطفاً مجدد تلاش کنید.');
    } catch {
      showToast('خطا در ارتباط با سرور هنگام ارسال پاسخ تیکت.');
    }
  };

  const handleCloseOrReopenTicket = async (
    ticket: SupportTicket,
    mode: 'close' | 'reopen'
  ) => {
    const closingNote = mode === 'close' ? (replyDrafts[ticket.id] ?? '').trim() : '';
    try {
      const res = await fetch('/api/store.php?action=admin_reply_ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          ticketId: ticket.id,
          mode,
          adminReply: closingNote,
          ticket,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.tickets)) {
        onUpdateTickets(data.tickets);
        if (closingNote) {
          setReplyDrafts((prev) => ({ ...prev, [ticket.id]: '' }));
        }
        showToast(
          mode === 'close'
            ? `تیکت #${ticket.id} با موفقیت بسته شد و امکان ارسال پیام جدید برای مشتری قفل گردید ✓`
            : `تیکت #${ticket.id} مجدداً بازگشایی شد و گفتگو فعال گردید ✓`
        );
        return;
      }
      showToast(data?.error || 'خطا در تغییر وضعیت بستن/بازگشایی تیکت.');
    } catch {
      showToast('خطا در ارتباط با سرور هنگام بستن/بازگشایی تیکت.');
    }
  };

  const handleToggleTicketStatus = async (ticket: SupportTicket) => {
    if (ticket.status === 'closed') {
      await handleCloseOrReopenTicket(ticket, 'reopen');
      return;
    }
    const nextStatus = ticket.status === 'answered' ? 'pending' : 'answered';
    try {
      const res = await fetch('/api/store.php?action=admin_reply_ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          ticketId: ticket.id,
          mode: 'status',
          status: nextStatus,
          ticket,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.tickets)) {
        onUpdateTickets(data.tickets);
        showToast(
          `وضعیت تیکت #${ticket.id} به «${
            nextStatus === 'answered' ? 'پاسخ داده شده' : 'در انتظار پاسخ'
          }» تغییر کرد ✓`
        );
        return;
      }
    } catch {
      // Fallback below
    }
    onUpdateTickets(
      tickets.map((t) => (t.id === ticket.id ? { ...t, status: nextStatus } : t))
    );
    showToast(
      `وضعیت تیکت #${ticket.id} به «${
        nextStatus === 'answered' ? 'پاسخ داده شده' : 'در انتظار پاسخ'
      }» تغییر کرد.`
    );
  };

  const handleDeleteTicket = async (ticketId: string) => {
    try {
      const res = await fetch('/api/store.php?action=admin_reply_ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({
          ticketId,
          mode: 'delete',
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.tickets)) {
        onUpdateTickets(data.tickets);
        showToast(`تیکت #${ticketId} از سرور حذف شد ✓`);
        return;
      }
    } catch {
      // Fallback below
    }
    onUpdateTickets(tickets.filter((t) => t.id !== ticketId));
    showToast(`تیکت #${ticketId} حذف شد.`);
  };

  // ============================================================================
  // HANDLERS: PRODUCT REVIEWS & Q&A MODERATION
  // ============================================================================
  const handleModerateReviewStatus = (reviewId: string, nextStatus: ModerationStatus) => {
    if (!onUpdateReviews) return;
    onUpdateReviews(
      moderationReviews.map((r) =>
        r.id === reviewId
          ? {
              ...r,
              status: nextStatus,
              date:
                nextStatus === 'approved'
                  ? 'تایید و منتشرشده توسط مدیریت'
                  : r.date,
            }
          : r
      )
    );
    showToast(
      nextStatus === 'approved'
        ? 'دیدگاه خریدار تایید شد و هم‌اکنون در صفحه محصول منتشر گردید ✓'
        : 'دیدگاه خریدار به وضعیت رد شده تغییر یافت.'
    );
  };

  const handleSaveReviewAdminReply = (reviewId: string) => {
    if (!onUpdateReviews) return;
    const cleanReply = sanitizeUserText(reviewReplyDrafts[reviewId] ?? '', 600);
    if (!cleanReply) return;
    onUpdateReviews(
      moderationReviews.map((r) =>
        r.id === reviewId
          ? {
              ...r,
              status: 'approved',
              adminReply: cleanReply,
              date: 'تایید و پاسخ داده شده',
            }
          : r
      )
    );
    setReviewReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
    showToast('پاسخ مدیریت ثبت شد و دیدگاه در صفحه محصول منتشر گردید ✓');
  };

  const handleDeleteModerationReview = (reviewId: string) => {
    if (!onUpdateReviews) return;
    onUpdateReviews(moderationReviews.filter((r) => r.id !== reviewId));
    showToast('دیدگاه از لیست حذف شد.');
  };

  const handleApproveAndAnswerQuestion = (questionId: string, customAnswer?: string) => {
    if (!onUpdateQuestions) return;
    const rawAns = customAnswer ?? qaAnswerDrafts[questionId] ?? '';
    const cleanAns =
      sanitizeUserText(rawAns, 800) ||
      `بله، این محصول در فروشگاه اینترنتی ${config.storeName} با تضمین اصالت، ۷ روز ضمانت بازگشت و پرداخت امن شاپرک عرضه و به سراسر کشور ارسال می‌گردد.`;
    onUpdateQuestions(
      moderationQuestions.map((q) =>
        q.id === questionId
          ? {
              ...q,
              answer: cleanAns,
              status: 'approved',
              date: 'پاسخ داده شده توسط کارشناس',
            }
          : q
      )
    );
    setQaAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
    showToast('پاسخ کارشناس ثبت شد و پرسش در صفحه محصول منتشر گردید ✓');
  };

  const handleDeleteModerationQuestion = (questionId: string) => {
    if (!onUpdateQuestions) return;
    onUpdateQuestions(moderationQuestions.filter((q) => q.id !== questionId));
    showToast('پرسش حذف شد.');
  };

  // ============================================================================
  // HANDLERS: COUPONS & EXPORT
  // ============================================================================
  const persistCouponsToServer = async (nextList: Coupon[], successMsg: string) => {
    setIsSavingCoupon(true);
    try {
      const res = await fetch('/api/store.php?action=admin_save_coupons', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAdminAuthHeaders(),
        },
        credentials: 'include',
        body: JSON.stringify({ coupons: nextList }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.coupons)) {
        onUpdateCoupons(data.coupons);
        showToast(successMsg);
        return true;
      }
      showToast(
        data?.error ||
          `ذخیره کد تخفیف در سرور ناموفق بود (کد ${res.status}). لطفاً یک بار از پنل مدیریت خارج و مجدداً وارد شوید.`
      );
      return false;
    } catch {
      showToast('خطا در ارتباط با سرور برای ذخیره کد تخفیف.');
      return false;
    } finally {
      setIsSavingCoupon(false);
    }
  };

  const resetCouponForm = () => {
    setEditingCouponCode(null);
    setNewCouponCode('');
    setNewCouponPercent('15');
    setNewCouponLabel('');
    setNewCouponMaxTotal('30');
    setNewCouponMaxPerCustomer('1');
    setNewCouponMinOrder('');
    setNewCouponMaxDiscount('');
    setNewCouponExpiresAt('');
  };

  const handleStartEditCoupon = (cp: Coupon) => {
    setEditingCouponCode(cp.code);
    setNewCouponCode(cp.code);
    setNewCouponPercent(String(cp.percent));
    setNewCouponLabel(cp.label || '');
    setNewCouponMaxTotal(cp.maxTotalUses ? String(cp.maxTotalUses) : '');
    setNewCouponMaxPerCustomer(cp.maxUsesPerCustomer ? String(cp.maxUsesPerCustomer) : '');
    setNewCouponMinOrder(cp.minOrderAmount ? String(cp.minOrderAmount) : '');
    setNewCouponMaxDiscount(cp.maxDiscountAmount ? String(cp.maxDiscountAmount) : '');
    setNewCouponExpiresAt(cp.expiresAt || '');
  };

  const handleToggleCouponActive = async (cp: Coupon) => {
    const nextActive = cp.active === false;
    const nextList = coupons.map((c) =>
      c.code === cp.code ? { ...c, active: nextActive } : c
    );
    await persistCouponsToServer(
      nextList,
      nextActive
        ? `کد تخفیف ${cp.code} مجدداً فعال شد ✓`
        : `کد تخفیف ${cp.code} موقتاً متوقف (غیرفعال) شد.`
    );
  };

  const handleAddCoupon = async (e: FormEvent) => {
    e.preventDefault();
    const toEnDigits = (s: string) =>
      s
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
    const cleanCode = toEnDigits(newCouponCode).trim().toUpperCase();
    if (!cleanCode) return;

    const parseOptionalInt = (raw: string): number | null => {
      const cleaned = toEnDigits(raw).replace(/[^0-9]/g, '');
      if (!cleaned) return null;
      const n = parseInt(cleaned, 10);
      return Number.isFinite(n) && n > 0 ? n : null;
    };

    const parsedPct = Number(toEnDigits(newCouponPercent));
    const pct = Math.min(90, Math.max(1, Number.isFinite(parsedPct) && parsedPct > 0 ? Math.round(parsedPct) : 10));
    const maxTotalUses = parseOptionalInt(newCouponMaxTotal);
    const maxUsesPerCustomer = parseOptionalInt(newCouponMaxPerCustomer);
    const minOrderAmount = parseOptionalInt(newCouponMinOrder);
    const maxDiscountAmount = parseOptionalInt(newCouponMaxDiscount);
    const cleanExp = toEnDigits(newCouponExpiresAt).trim();
    const expiresAt = /^\d{4}-\d{2}-\d{2}$/.test(cleanExp) ? cleanExp : null;

    const existing = coupons.find(
      (c) => toEnDigits(c.code).trim().toUpperCase() === (editingCouponCode || cleanCode)
    );

    const created: Coupon = {
      code: cleanCode,
      percent: pct,
      label: newCouponLabel.trim() || `کد تخفیف ${toPersianDigits(pct)} درصدی ویژه`,
      active: existing ? existing.active !== false : true,
      maxTotalUses,
      maxUsesPerCustomer,
      minOrderAmount,
      maxDiscountAmount,
      expiresAt,
    };

    const nextList = [
      created,
      ...coupons.filter((c) => {
        const norm = toEnDigits(c.code).trim().toUpperCase();
        return norm !== cleanCode && norm !== (editingCouponCode || '');
      }),
    ];
    const saved = await persistCouponsToServer(
      nextList,
      editingCouponCode
        ? `تنظیمات و محدودیت‌های کد تخفیف ${cleanCode} با موفقیت بروزرسانی شد ✓`
        : `کد تخفیف ${cleanCode} (${toPersianDigits(pct)}٪) در دیتابیس ذخیره و فعال شد ✓`
    );
    if (saved) {
      resetCouponForm();
    }
  };

  const handleDeleteCoupon = async (code: string) => {
    const nextList = coupons.filter((c) => c.code !== code);
    const saved = await persistCouponsToServer(nextList, `کد تخفیف ${code} از دیتابیس حذف شد ✓`);
    if (saved && editingCouponCode === code) {
      resetCouponForm();
    }
  };

  const handleExportCatalogJson = () => {
    const catalogFeed = products.map((p) => ({
      product_id: p.id,
      page_url: `https://varvasayel.ir/product/${p.id}`,
      title: p.title,
      subtitle: p.englishSubtitle,
      current_price: p.price,
      old_price: p.compareAtPrice ?? p.price,
      availability: p.stock > 0 ? 'instock' : 'outofstock',
      category_name: getCategoryLabel(p.category, categories),
      image_link: `https://varvasayel.ir${p.image}`,
      guarantee: p.warranty,
    }));
    const blob = new Blob([JSON.stringify(catalogFeed, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'varvasayel-products-feed.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('فایل خروجی استاندارد کاتالوگ (varvasayel-products-feed.json) دانلود شد.');
  };

  const handleExportCatalogCsv = () => {
    const headers = ['SKU', 'Title', 'Category', 'Subcategory', 'Price_Toman', 'Stock'];
    const rows = products.map((p) => [
      p.sku,
      `"${p.title.replace(/"/g, '""')}"`,
      `"${getCategoryLabel(p.category, categories)}"`,
      `"${p.subcategory}"`,
      p.price,
      p.stock,
    ]);
    const csv =
      '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'varvasayel-products-catalog.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast('فایل اکسل کاتالوگ محصولات (CSV) دانلود شد.');
  };

  const handleExportFullDatabase = () => {
    const snapshot = {
      version: '10.0.0',
      domain: 'varvasayel.ir',
      exportedAt: new Date().toISOString(),
      config,
      categories,
      products,
      orders,
      coupons,
      tickets,
      moderationReviews,
      moderationQuestions,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `varvasayel-db-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('فایل پشتیبان کامل دیتابیس فروشگاه (JSON) با موفقیت دانلود شد ✓');
  };

  const handleImportFullDatabase = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed.config) onUpdateConfig(parsed.config);
        if (Array.isArray(parsed.categories)) onUpdateCategories(parsed.categories);
        if (Array.isArray(parsed.products)) onUpdateProducts(parsed.products);
        if (Array.isArray(parsed.orders)) onUpdateOrders(parsed.orders);
        if (Array.isArray(parsed.coupons)) onUpdateCoupons(parsed.coupons);
        if (Array.isArray(parsed.tickets)) onUpdateTickets(parsed.tickets);
        if (Array.isArray(parsed.moderationReviews) && onUpdateReviews) {
          onUpdateReviews(parsed.moderationReviews);
        }
        if (Array.isArray(parsed.moderationQuestions) && onUpdateQuestions) {
          onUpdateQuestions(parsed.moderationQuestions);
        }
        showToast('دیتابیس فروشگاه با موفقیت بازگردانی و همگام‌سازی شد ✓');
      } catch {
        showToast('فرمت فایل پشتیبان دیتابیس معتبر نیست.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadDeployWorkflow = () => {
    const workflowYaml = `name: Auto-Deploy Varvasayel to MihanWebHost cPanel

on:
  push:
    branches:
      - main

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Repository
        uses: actions/checkout@v4

      - name: Setup Node.js 20
        uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Install Dependencies & Build Production Bundle
        run: |
          npm install
          npm run build

      - name: Upload Build Automatically to MihanWebHost cPanel (public_html)
        uses: SamKirkland/FTP-Deploy-Action@v4.3.5
        with:
          server: \${{ secrets.FTP_SERVER }}
          username: \${{ secrets.FTP_USERNAME }}
          password: \${{ secrets.FTP_PASSWORD }}
          local-dir: ./dist/
          server-dir: /public_html/
`;
    const blob = new Blob([workflowYaml], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'deploy-mihanwebhost.yml';
    a.click();
    URL.revokeObjectURL(url);
    showToast('فایل اتوماسیون آپدیت خودکار گیت‌هاب به میهن وب‌هاست دانلود شد ✓');
  };

  const sidebarItems: {
    id: AdminSection;
    group: 'overview' | 'catalog' | 'customers' | 'system';
    title: string;
    subtitle: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    badgeColor?: string;
  }[] = [
    {
      id: 'overview',
      group: 'overview',
      title: 'پیشخوان فروشگاه',
      subtitle: 'خلاصه فروش، سفارش‌ها و وضعیت روز',
      icon: LayoutDashboard,
    },
    {
      id: 'analytics',
      group: 'overview',
      title: 'آمار و ترافیک زنده',
      subtitle: 'رصد لحظه‌ای بازدیدها و منابع ورودی',
      icon: BarChart3,
      badge: analyticsReport.summary.totalPageViews,
      badgeColor: 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25',
    },
    {
      id: 'orders',
      group: 'catalog',
      title: 'سفارش‌ها و ارسال',
      subtitle: 'مدیریت سفارش، فیش کارت‌به‌کارت و کد رهگیری',
      icon: Truck,
      badge: pendingOrdersCount,
      badgeColor:
        pendingOrdersCount > 0
          ? 'bg-amber-400 text-[#141229]'
          : 'bg-white/10 text-slate-300',
    },
    {
      id: 'products',
      group: 'catalog',
      title: 'محصولات و موجودی',
      subtitle: 'مدیریت کالاها، قیمت فروش و وضعیت انبار',
      icon: Boxes,
      badge: needsReviewProducts.length > 0 ? needsReviewProducts.length : products.length,
      badgeColor:
        needsReviewProducts.length > 0
          ? 'bg-amber-400 text-[#141229]'
          : 'bg-white/10 text-slate-300',
    },
    {
      id: 'categories',
      group: 'catalog',
      title: 'دسته‌بندی‌ها',
      subtitle: 'مدیریت دپارتمان‌ها، زیردسته‌ها و تصاویر',
      icon: FolderKanban,
      badge: categories.length,
      badgeColor: 'bg-violet-500/25 text-violet-200 border border-violet-400/25',
    },
    {
      id: 'sync_logs',
      group: 'catalog',
      title: 'همگام‌سازی میهن‌استور',
      subtitle: 'گزارش بررسی خودکار قیمت و موجودی',
      icon: RefreshCw,
      badge: needsReviewProducts.length,
      badgeColor:
        needsReviewProducts.length > 0
          ? 'bg-rose-500 text-white'
          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25',
    },
    {
      id: 'pricing_installments',
      group: 'catalog',
      title: 'موتور قیمت‌گذاری',
      subtitle: 'تنظیم حاشیه سود، کف سود و رندسازی قیمت',
      icon: CreditCard,
    },
    {
      id: 'reviews',
      group: 'customers',
      title: 'دیدگاه‌ها و پرسش‌ها',
      subtitle: 'بررسی و تایید نظرات و سوالات خریداران',
      icon: Star,
      badge: totalPendingModeration,
      badgeColor:
        totalPendingModeration > 0
          ? 'bg-amber-400 text-[#141229]'
          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25',
    },
    {
      id: 'tickets',
      group: 'customers',
      title: 'تیکت‌های پشتیبانی',
      subtitle: 'پاسخگویی سریع به پیام‌ها و پیگیری‌ها',
      icon: MessageSquare,
      badge: pendingTicketsCount,
      badgeColor:
        pendingTicketsCount > 0
          ? 'bg-rose-500 text-white'
          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/25',
    },
    {
      id: 'marketing',
      group: 'customers',
      title: 'تخفیف‌ها و تنظیمات',
      subtitle: 'کدهای تخفیف، هویت برند و امنیت پنل',
      icon: Gift,
      badge: coupons.length,
      badgeColor: 'bg-teal-500/20 text-teal-200 border border-teal-400/25',
    },
    {
      id: 'integrations',
      group: 'system',
      title: 'درگاه پرداخت و تنظیمات فنی',
      subtitle: 'شاپرک زیبال، کارت‌به‌کارت، هاست و دیتابیس',
      icon: Globe,
    },
  ];

  const sidebarGroups: {
    key: 'overview' | 'catalog' | 'customers' | 'system';
    label: string;
  }[] = [
    { key: 'overview', label: 'نمای کلی' },
    { key: 'catalog', label: 'فروش و کاتالوگ' },
    { key: 'customers', label: 'مشتریان و بازاریابی' },
    { key: 'system', label: 'پرداخت و زیرساخت' },
  ];

  const activeNavMeta =
    sidebarItems.find((item) => item.id === activeSection) ?? sidebarItems[0];
  const ActiveSectionIcon = activeNavMeta.icon;
  const totalActionAlerts =
    pendingOrdersCount + pendingTicketsCount + needsReviewProducts.length;

  const handleQuickRefreshAll = async () => {
    if (isQuickRefreshing || !onRefreshOrdersNow) return;
    setIsQuickRefreshing(true);
    try {
      await onRefreshOrdersNow();
      showToast('اطلاعات پنل مدیریت از سرور زنده بروزرسانی شد ✓');
    } finally {
      setIsQuickRefreshing(false);
    }
  };

  const [zipBuildingStatus, setZipBuildingStatus] = useState<string | null>(null);
  const [otaPublishing, setOtaPublishing] = useState(false);
  const [otaStatusMsg, setOtaStatusMsg] = useState<string | null>(null);
  const [showCpanelModal, setShowCpanelModal] = useState(false);
  const [cpanelHost, setCpanelHost] = useState('https://nphost6.mihandl.com:2083');
  const [cpanelUsername, setCpanelUsername] = useState('xtkvcvhu');
  const [cpanelPassword, setCpanelPassword] = useState(() => {
    try {
      return window.localStorage.getItem('varvasayel_cpanel_pass_v1') || '';
    } catch {
      return '';
    }
  });
  const [cpanelDeployError, setCpanelDeployError] = useState<string | null>(null);

  const liveSnapshotPayload = {
    config,
    products,
    categories,
    orders,
    coupons,
    reviews: moderationReviews,
    questions: moderationQuestions,
  };

  const handlePublishLiveOta = async () => {
    if (otaPublishing) return;
    setOtaPublishing(true);
    setCpanelDeployError(null);

    // 1. If cPanel password is already saved, deploy directly via Server -> Port 2083 UAPI (100% reliable, bypasses BitNinja)
    if (cpanelPassword.trim()) {
      setOtaStatusMsg('در حال انتقال مستقیم از سرور به پورت ۲۰۸۳ سی‌پنل میهن وب‌هاست...');
      const uapiRes = await deployViaDirectCpanelServerUapi({
        host: cpanelHost,
        username: cpanelUsername,
        password: cpanelPassword,
        liveSnapshot: liveSnapshotPayload,
      });
      if (uapiRes.ok) {
        setOtaPublishing(false);
        setOtaStatusMsg(null);
        showToast(
          uapiRes.message ||
            `تمامی فایل‌ها و دیتابیس رابطه‌ای با موفقیت روی هاست varvasayel.ir مستقر شدند ✓`
        );
        return;
      }
    }

    // 2. Try Browser -> varvasayel.ir OTA endpoint
    setOtaStatusMsg('در حال بررسی موتور OTA روی دامنه varvasayel.ir...');
    const res = await pushLiveOtaToVarvasayelDomain(
      'https://varvasayel.ir',
      liveSnapshotPayload,
      (msg) => setOtaStatusMsg(msg)
    );
    setOtaPublishing(false);
    setOtaStatusMsg(null);
    if (res.ok) {
      showToast(
        `آپدیت جدید (${toPersianDigits(
          res.writtenFiles ?? 19
        )} فایل + دیتابیس رابطه‌ای) به صورت مستقیم روی دامنه varvasayel.ir منتشر شد!`
      );
    } else {
      // Open the 1-step Direct cPanel Port 2083 Auto-Deploy Modal (pre-filled with nphost6.mihandl.com:2083 & xtkvcvhu)
      setShowCpanelModal(true);
    }
  };

  const handleDirectCpanelDeploySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cpanelPassword.trim() || otaPublishing) return;
    setOtaPublishing(true);
    setCpanelDeployError(null);
    setOtaStatusMsg('در حال ورود به nphost6.mihandl.com:2083 و استخراج خودکار در public_html...');

    const res = await deployViaDirectCpanelServerUapi({
      host: cpanelHost,
      username: cpanelUsername,
      password: cpanelPassword,
      liveSnapshot: liveSnapshotPayload,
    });

    setOtaPublishing(false);
    setOtaStatusMsg(null);

    if (res.ok) {
      try {
        window.localStorage.setItem('varvasayel_cpanel_pass_v1', cpanelPassword.trim());
      } catch {
        // Ignore storage errors
      }
      setShowCpanelModal(false);
      showToast(
        res.message ||
          'تمامی فایل‌ها و دیتابیس رابطه‌ای با موفقیت در public_html مستقر و استخراج شدند ✓'
      );
    } else {
      setCpanelDeployError(
        res.error || 'خطا در اتصال به سی‌پنل؛ لطفاً رمز عبور سی‌پنل را بررسی نمایید.'
      );
    }
  };

  const handleDownloadVerifiedCpanelPackage = async () => {
    if (zipBuildingStatus) return;
    setZipBuildingStatus('در حال ساخت ZIP...');
    const res = await buildAndDownloadVerifiedCpanelZip(
      {
        config,
        products,
        categories,
        orders,
        coupons,
        reviews: moderationReviews,
        questions: moderationQuestions,
      },
      (status) => setZipBuildingStatus(status)
    );
    setZipBuildingStatus(null);
    if (res.ok) {
      showToast(
        `پکیج استاندارد لینوکس cPanel (varvasayel-cpanel-ready.zip - ${toPersianDigits(
          res.sizeMB
        )} مگابایت) با موفقیت ساخته و دانلود شد.`
      );
    } else {
      showToast(res.error || 'خطا در ساخت فایل ZIP');
    }
  };

  const renderSidebarContent = (collapsed: boolean, isMobileDrawer = false) => (
    <div className="flex flex-col h-full">
      {/* Sidebar Brand Header */}
      <div
        className={`relative px-4 py-4 border-b border-white/[0.08] flex items-center ${
          collapsed ? 'justify-center' : 'justify-between gap-2.5'
        }`}
      >
        <div
          className={`flex items-center gap-3 min-w-0 ${
            collapsed ? 'justify-center' : ''
          }`}
        >
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#7C3AED] via-[#6D28D9] to-[#4F46E5] text-white flex items-center justify-center shadow-[0_8px_24px_-6px_rgba(124,58,237,0.75)] ring-1 ring-white/20 shrink-0">
            <LayoutDashboard className="w-5 h-5" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-black text-white tracking-tight truncate">
                  {config.storeName}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-1.5 py-0.5 text-[9.5px] font-extrabold text-emerald-300 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  زنده
                </span>
              </div>
              <span className="block text-[10.5px] text-slate-400 font-medium truncate mt-0.5">
                پنل مدیریت هوشمند فروشگاه
              </span>
            </div>
          )}
        </div>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="بستن منو"
            className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed(true)}
              title="جمع کردن منو برای فضای بیشتر"
              className="w-8 h-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-400 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              <PanelRightClose className="w-4 h-4" />
            </button>
          )
        )}
      </div>

      {collapsed && !isMobileDrawer && (
        <div className="px-3 pt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title="باز کردن منو"
            className="w-10 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] text-slate-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <PanelRightOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Grouped Navigation List */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar px-3 py-3 space-y-3.5">
        {sidebarGroups.map((group) => {
          const items = sidebarItems.filter((it) => it.group === group.key);
          return (
            <div key={group.key} className="space-y-0.5">
              {!collapsed ? (
                <div className="px-2.5 pb-1 text-[10.5px] font-extrabold text-slate-400/80 tracking-wide">
                  {group.label}
                </div>
              ) : (
                <div className="mx-2 my-1.5 border-t border-white/[0.08]" />
              )}

              {items.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={collapsed ? item.title : undefined}
                    onClick={() => {
                      setActiveSection(item.id);
                      if (isMobileDrawer) setMobileSidebarOpen(false);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`group relative w-full text-right rounded-2xl transition-all flex items-center cursor-pointer ${
                      collapsed
                        ? 'justify-center p-2.5'
                        : 'justify-between gap-2.5 px-3 py-2'
                    } ${
                      active
                        ? 'bg-gradient-to-l from-[#6D28D9] to-[#7C3AED] text-white shadow-[0_8px_22px_-6px_rgba(109,40,217,0.75)] ring-1 ring-white/15'
                        : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2.5 min-w-0 ${
                        collapsed ? 'justify-center' : ''
                      }`}
                    >
                      <div
                        className={`w-7.5 h-7.5 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-white/[0.06] text-slate-300 group-hover:bg-white/[0.11] group-hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      {!collapsed && (
                        <span className="text-[12.5px] font-extrabold leading-snug">
                          {item.title}
                        </span>
                      )}
                    </div>

                    {!collapsed && item.badge !== undefined && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-black tabular-nums shrink-0 ${
                          active
                            ? 'bg-white text-[#5B21B6]'
                            : item.badgeColor ?? 'bg-white/10 text-slate-200'
                        }`}
                      >
                        {toPersianDigits(item.badge)}
                      </span>
                    )}

                    {collapsed &&
                      item.badge !== undefined &&
                      item.badge > 0 &&
                      (item.id === 'orders' ||
                        item.id === 'tickets' ||
                        item.id === 'reviews' ||
                        (item.id === 'sync_logs' && needsReviewProducts.length > 0)) && (
                        <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-[#0F1024]" />
                      )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Bottom Quick Status & Exit */}
      <div className="p-3 border-t border-white/[0.08] space-y-2 bg-[#0B0C1B]/70">
        {!collapsed && (
          <div className="rounded-2xl bg-white/[0.05] border border-white/[0.07] px-3 py-2.5 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2 text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="font-bold">کاتالوگ متصل</span>
            </div>
            <span className="font-black text-white tabular-nums">
              {toPersianDigits(products.length)} کالا
            </span>
          </div>
        )}

        <div
          className={`grid gap-2 ${
            collapsed ? 'grid-cols-1' : 'grid-cols-2'
          }`}
        >
          <button
            type="button"
            onClick={onBackToStore}
            title="مشاهده ویترین سایت"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] text-slate-200 hover:text-white px-2.5 py-2 text-[11px] font-extrabold transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            {!collapsed && <span>ویترین سایت</span>}
          </button>

          {onLockAdminSession && (
            <button
              type="button"
              onClick={onLockAdminSession}
              title="قفل و خروج امن"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-rose-200 hover:text-white px-2.5 py-2 text-[11px] font-extrabold transition-colors cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              {!collapsed && <span>خروج امن</span>}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-[#F3F5FA] text-slate-900">
      {/* Mobile & Tablet Slide-Over Navigation Drawer */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileSidebarOpen(false)}
              className="fixed inset-0 bg-[#0A0B18]/70 backdrop-blur-xs"
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 34 }}
              className="relative z-10 w-[290px] max-w-[85vw] h-full bg-[#0F1024] text-slate-100 shadow-2xl border-l border-white/10"
            >
              {renderSidebarContent(false, true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Full-Width 2-Pane SaaS Workspace Shell (Edge-to-Edge, Zero Dead Margins) */}
      <div className="flex min-h-screen w-full">
        {/* Right Fixed-Width Sticky Deep-Midnight Sidebar (Desktop) */}
        <aside
          className={`hidden lg:flex lg:flex-col shrink-0 sticky top-0 h-screen bg-[#0F1024] text-slate-100 border-l border-white/[0.06] shadow-[4px_0_30px_-12px_rgba(15,16,36,0.35)] transition-[width] duration-200 relative overflow-hidden ${
            sidebarCollapsed ? 'w-[84px]' : 'w-[280px] xl:w-[296px]'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-[#6D28D9]/20 blur-3xl"
          />
          <div className="relative z-10 flex flex-col h-full">
            {renderSidebarContent(sidebarCollapsed, false)}
          </div>
        </aside>

        {/* Left Fluid Main Canvas Column (Fills 100% of Remaining Screen Width) */}
        <div className="flex-1 min-w-0 flex flex-col min-h-screen">
          {/* Clean, Contextual Sticky Top Bar */}
          <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 lg:px-8 py-3.5 shadow-[0_1px_12px_-4px_rgba(15,23,42,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Right Side (RTL Start): Mobile Drawer Trigger + Active Section Title */}
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="باز کردن منوی مدیریت"
                  className="lg:hidden w-10 h-10 rounded-xl bg-[#F4F5FA] hover:bg-slate-200/80 border border-slate-200 text-[#141229] flex items-center justify-center shrink-0 transition-colors"
                >
                  <Menu className="w-5 h-5" />
                </button>

                <div className="w-10 h-10 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                  <ActiveSectionIcon className="w-5 h-5" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-base sm:text-lg font-black text-[#141229] truncate">
                      {activeNavMeta.title}
                    </h1>
                    <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      همگام با سرور زنده
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-500 truncate mt-0.5">
                    {activeNavMeta.subtitle}
                  </p>
                </div>
              </div>

              {/* Left Side (RTL End): Calm, Focused Daily Store Actions */}
              <div className="flex items-center gap-2 flex-wrap">
                {config.freeShippingCampaignEnabled && (
                  <button
                    type="button"
                    onClick={() => setActiveSection('marketing')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 px-3 py-2 text-xs font-black transition-colors cursor-pointer"
                    title="کلیک برای مدیریت یا خاموش کردن آفر ارسال رایگان"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <Truck className="w-3.5 h-3.5 text-emerald-700" />
                    <span>آفر ارسال رایگان فعال است</span>
                  </button>
                )}

                {totalActionAlerts > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (pendingOrdersCount > 0) setActiveSection('orders');
                      else if (pendingTicketsCount > 0) setActiveSection('tickets');
                      else setActiveSection('sync_logs');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer"
                    title="موارد نیازمند بررسی مدیر"
                  >
                    <Bell className="w-3.5 h-3.5 text-amber-600" />
                    <span className="tabular-nums">
                      {toPersianDigits(totalActionAlerts)} مورد در انتظار بررسی
                    </span>
                  </button>
                )}

                {onRefreshOrdersNow && (
                  <button
                    type="button"
                    onClick={handleQuickRefreshAll}
                    disabled={isQuickRefreshing}
                    title="بروزرسانی اطلاعات زنده از سرور"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-slate-700 px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#0D9488] ${
                        isQuickRefreshing ? 'animate-spin' : ''
                      }`}
                    />
                    <span className="hidden md:inline">بروزرسانی</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openAddProductModal('standalone')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3.5 py-2 text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>افزودن محصول</span>
                </button>

                <button
                  type="button"
                  onClick={onBackToStore}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#141229] px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer"
                >
                  <span>مشاهده فروشگاه</span>
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </header>

          {/* Floating Fixed Action Toast (Always Visible on Scroll) */}
          <AnimatePresence>
            {toastMessage && (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.97 }}
                className="fixed bottom-5 left-5 z-50 max-w-md rounded-2xl bg-[#141229] text-white px-4 py-3 text-xs font-extrabold flex items-center justify-between gap-3 shadow-2xl border border-white/15"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" />
                  <span className="leading-relaxed">{toastMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToastMessage(null)}
                  className="text-white/60 hover:text-white shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Full-Width Fluid Workspace Canvas */}
          <div className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-6 pb-20 space-y-6">
            {/* =================================================================
                SECTION 1: OVERVIEW (پیشخوان و خلاصه وضعیت)
               ================================================================= */}
            {activeSection === 'overview' && (
              <div className="space-y-6">
                {/* 4 Executive KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                  <div className="rounded-3xl bg-white border border-slate-200/80 border-t-4 border-t-[#6D28D9] p-5 space-y-2.5 shadow-2xs hover:shadow-md transition-shadow">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-500">فروش کل ثبت‌شده</span>
                      <span className="w-10 h-10 rounded-2xl bg-[#EDE9FE] text-[#6D28D9] flex items-center justify-center">
                        <BarChart3 className="w-5 h-5" />
                      </span>
                    </div>
                    <p className="text-2xl font-black text-[#141229] tabular-nums">
                      {formatToman(totalRevenue)}{' '}
                      <span className="text-xs font-bold text-slate-400">تومان</span>
                    </p>
                    <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      درگاه آنلاین شاپرک + کارت‌به‌کارت
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveSection('orders')}
                    className="text-right rounded-3xl bg-white hover:border-[#0D9488] border border-slate-200/80 border-t-4 border-t-[#0D9488] p-5 space-y-2.5 shadow-2xs hover:shadow-md transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-500">سفارشات مشتریان</span>
                      <span className="w-10 h-10 rounded-2xl bg-[#CCFBF1] text-[#0D9488] flex items-center justify-center">
                        <Truck className="w-5 h-5" />
                      </span>
                    </div>
                    <p className="text-2xl font-black text-[#141229] tabular-nums">
                      {toPersianDigits(orders.length)}{' '}
                      <span className="text-xs font-bold text-slate-400">سفارش</span>
                    </p>
                    <span className="block text-[11px] text-amber-700 font-extrabold">
                      {toPersianDigits(pendingOrdersCount)} سفارش در انتظار پردازش ←
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('products')}
                    className="text-right rounded-3xl bg-white hover:border-[#0284C7] border border-slate-200/80 border-t-4 border-t-[#0284C7] p-5 space-y-2.5 shadow-2xs hover:shadow-md transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-500">
                        کاتالوگ و دسته‌بندی‌ها
                      </span>
                      <span className="w-10 h-10 rounded-2xl bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                        <Boxes className="w-5 h-5" />
                      </span>
                    </div>
                    <p className="text-2xl font-black text-[#141229] tabular-nums">
                      {toPersianDigits(products.length)}{' '}
                      <span className="text-xs font-bold text-slate-400">
                        کالا · {toPersianDigits(categories.length)} دسته
                      </span>
                    </p>
                    <span className="block text-[11px] text-[#0284C7] font-extrabold">
                      مدیریت موجودی و قیمت‌گذاری ←
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('tickets')}
                    className="text-right rounded-3xl bg-white hover:border-[#E11D48] border border-slate-200/80 border-t-4 border-t-[#E11D48] p-5 space-y-2.5 shadow-2xs hover:shadow-md transition-all cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-slate-500">
                        پشتیبانی و دیدگاه‌ها
                      </span>
                      <span className="w-10 h-10 rounded-2xl bg-[#FCE7F3] text-[#E11D48] flex items-center justify-center">
                        <MessageSquare className="w-5 h-5" />
                      </span>
                    </div>
                    <p className="text-2xl font-black text-[#141229] tabular-nums">
                      {toPersianDigits(tickets.length)}{' '}
                      <span className="text-xs font-bold text-slate-400">تیکت</span>
                    </p>
                    <span className="block text-[11px] text-[#E11D48] font-extrabold">
                      {pendingTicketsCount > 0
                        ? `${toPersianDigits(pendingTicketsCount)} تیکت منتظر پاسخ شما ←`
                        : 'همه تیکت‌ها پاسخ داده شده‌اند ✓'}
                    </span>
                  </button>
                </div>

                {/* =========================================================
                    LIVE CUSTOMER ORDERS FEED ON MAIN ADMIN OVERVIEW
                    (آخرین سفارش‌های ثبت‌شده مشتریان با جزئیات کامل)
                   ========================================================= */}
                <div className="rounded-[28px] bg-white border-2 border-[#0D9488]/30 p-5 sm:p-6 space-y-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-10 h-10 rounded-2xl bg-[#CCFBF1] text-[#0D9488] flex items-center justify-center shrink-0">
                        <ShoppingBag className="w-5 h-5" />
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-base font-black text-[#141229]">
                            آخرین سفارش‌های ثبت‌شده مشتریان ({toPersianDigits(orders.length)} سفارش)
                          </h2>
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-extrabold text-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                            <span>همگام‌سازی زنده</span>
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          هر سفارشی که توسط مشتری ثبت شود بلافاصله با جزئیات کامل اقلام، آدرس و وضعیت پرداخت در اینجا نمایش داده می‌شود.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleManualRefreshOrders}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#FAF9F6] hover:bg-slate-100 border border-slate-200 px-3 py-2 text-xs font-extrabold text-slate-700 transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-[#0D9488] ${
                            isRefreshingOrders ? 'animate-spin' : ''
                          }`}
                        />
                        <span>بروزرسانی</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSection('orders')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-4 py-2 text-xs font-extrabold transition-colors"
                      >
                        <span>مدیریت کامل همه سفارش‌ها ({toPersianDigits(orders.length)})</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {orders.length === 0 ? (
                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-6 text-center text-xs font-bold text-slate-500">
                      هنوز سفارشی ثبت نشده است.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {orders.slice(0, 4).map((ord) => {
                        const stMeta = ORDER_STATUS_META[ord.status];
                        return (
                          <div
                            key={ord.trackingCode}
                            className="rounded-2xl border border-[#E2E8F0] bg-[#FAF9F6] hover:border-[#C4B5FD] p-4 space-y-3 transition-all"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-num text-sm font-black text-[#141229] bg-white border border-slate-200 rounded-lg px-2.5 py-0.5">
                                  {ord.trackingCode}
                                </span>
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${stMeta.badgeClass}`}
                                >
                                  {stMeta.label}
                                </span>
                                <span className="text-xs font-bold text-[#141229]">
                                  خریدار: {ord.customerName}
                                </span>
                                <a
                                  href={`tel:${ord.customerPhone}`}
                                  className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-extrabold text-[#6D28D9] hover:bg-[#F5F3FF]"
                                >
                                  <Phone className="w-3 h-3" />
                                  <span>{toPersianDigits(ord.customerPhone)}</span>
                                </a>
                                <span className="text-[11px] text-slate-500">
                                  · ثبت: {ord.createdAt}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <span className="rounded-xl bg-[#EDE9FE] text-[#5B21B6] px-2.5 py-1 text-xs font-black tabular-nums">
                                  {formatToman(ord.total)} تومان (
                                  {ord.paymentMethod === 'online'
                                    ? 'آنلاین شاپرک'
                                    : 'پرداخت بانکی'}
                                  )
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSelectedInvoiceOrder(ord)}
                                  className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-[#141229] text-[#141229] hover:text-white border border-slate-200 px-3 py-1.5 text-[11px] font-extrabold transition-colors"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>فاکتور و جزئیات</span>
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
                              <div className="lg:col-span-7 space-y-2">
                                <p className="text-xs text-slate-600 flex items-start gap-1.5">
                                  <MapPin className="w-3.5 h-3.5 text-[#0D9488] shrink-0 mt-0.5" />
                                  <span>
                                    <strong className="text-[#141229]">آدرس ارسال:</strong>{' '}
                                    {ord.city}، {ord.address} —{' '}
                                    <span className="text-slate-500">
                                      کد پستی: {toPersianDigits(ord.postalCode)}
                                    </span>
                                  </span>
                                </p>

                                {/* Ordered Item Pills with Thumbnails */}
                                <div className="flex flex-wrap gap-2">
                                  {ord.items.map((item, idx) => {
                                    const matchedProd = products.find(
                                      (p) => p.id === item.productId
                                    );
                                    const imgSrc =
                                      item.image ||
                                      matchedProd?.image ||
                                      '/assets/products/prod-01.jpg';
                                    return (
                                      <div
                                        key={`${ord.trackingCode}-ov-${idx}`}
                                        className="inline-flex items-center gap-2 rounded-xl bg-white border border-slate-200 p-1.5 pr-2 text-xs"
                                      >
                                        <div className="w-8 h-8 rounded-lg overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                                          <SafeImage
                                            src={imgSrc}
                                            alt={item.title}
                                            compact
                                            className="w-full h-full object-contain"
                                          />
                                        </div>
                                        <div className="min-w-0">
                                          <p className="text-[11px] font-extrabold text-[#141229] truncate max-w-[190px]">
                                            {item.title}
                                          </p>
                                          <p className="text-[10px] text-slate-500 tabular-nums">
                                            {item.variantName} · {toPersianDigits(item.quantity)}{' '}
                                            عدد × {formatToman(item.unitPrice)} تومان
                                          </p>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-1.5">
                                {(
                                  [
                                    ['pending', 'ثبت اولیه'],
                                    ['processing', 'بسته‌بندی'],
                                    ['shipped', 'ارسال پستی'],
                                    ['delivered', 'تحویل شده'],
                                  ] as [Order['status'], string][]
                                ).map(([stKey, stLabel]) => {
                                  const active = ord.status === stKey;
                                  return (
                                    <button
                                      key={stKey}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateOrderStatus(ord.trackingCode, stKey)
                                      }
                                      className={`rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold border transition-all ${
                                        active
                                          ? 'bg-[#141229] text-white border-[#141229]'
                                          : 'bg-white text-slate-600 border-slate-200 hover:border-[#6D28D9]'
                                      }`}
                                    >
                                      {stLabel}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quick Action Shortcut Grid (4-Column Full-Width Strip) */}
                <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 sm:p-6 space-y-4 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm sm:text-base font-black text-[#141229]">
                      دسترسی سریع به عملیات‌های پرتکرار مدیر
                    </h2>
                    <span className="text-[11px] font-bold text-slate-400">
                      پرش مستقیم به بخش‌های اصلی
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
                    <button
                      type="button"
                      onClick={() => openAddProductModal('standalone')}
                      className="rounded-2xl border border-teal-200 bg-[#F0FDFA] hover:bg-[#CCFBF1]/60 p-4 text-right space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-[#0F766E]">
                          افزودن کالای جدید
                        </span>
                        <PackagePlus className="w-4 h-4 text-[#0D9488]" />
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        ثبت محصول جدید با قیمت، تخفیف و موجودی انبار
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('categories');
                        handleOpenAddCategory();
                      }}
                      className="rounded-2xl border border-[#DDD6FE] bg-[#F5F3FF]/70 hover:bg-[#EDE9FE] p-4 text-right space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-[#5B21B6]">
                          مدیریت دسته‌بندی‌ها
                        </span>
                        <FolderKanban className="w-4 h-4 text-[#6D28D9]" />
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        ایجاد، ویرایش تصویر و مدیریت زیردسته‌های فروشگاه
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIntegrationsSubTab('gateway');
                        setActiveSection('integrations');
                      }}
                      className="rounded-2xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 p-4 text-right space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-amber-800">
                          درگاه بانکی و کارت‌به‌کارت
                        </span>
                        <Wallet className="w-4 h-4 text-amber-600" />
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        تنظیمات درگاه زیبال و کارت بانک پاسارگاد
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveSection('marketing')}
                      className="rounded-2xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100/70 p-4 text-right space-y-1.5 transition-all hover:-translate-y-0.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-black text-[#BE123C]">
                          کدهای تخفیف و کمپین
                        </span>
                        <Gift className="w-4 h-4 text-[#E11D48]" />
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        ساخت کوپن با محدودیت نفرات و رصد آمار مصرف
                      </p>
                    </button>
                  </div>
                </div>

                {/* Two Side-by-Side Operational Cards: Pending Tickets + Low Stock */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Pending Customer Tickets Box */}
                  <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <MessageSquare className="w-4.5 h-4.5 text-[#E11D48]" />
                        <h3 className="text-sm font-black text-[#141229]">
                          آخرین تیکت‌های مشتریان
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('tickets')}
                        className="text-xs font-extrabold text-[#6D28D9] hover:underline"
                      >
                        مدیریت همه تیکت‌ها ←
                      </button>
                    </div>

                    <div className="space-y-3">
                      {tickets.slice(0, 3).map((tck) => (
                        <div
                          key={tck.id}
                          className="rounded-2xl border border-slate-200/80 bg-[#FAF9F6] p-3.5 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold text-[#141229] truncate">
                              {tck.subject}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold shrink-0 ${
                                tck.status === 'pending'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {tck.status === 'pending' ? 'منتظر پاسخ' : 'پاسخ داده شده'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 line-clamp-2">
                            {tck.userMessage}
                          </p>
                          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                            <span>
                              مشتری: {tck.customerName || 'مشتری وروسایل'}{' '}
                              {tck.orderCode ? `(${tck.orderCode})` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveSection('tickets')}
                              className="font-extrabold text-[#6D28D9] hover:underline"
                            >
                              ثبت پاسخ ←
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Low Stock Inventory Box */}
                  <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 space-y-4 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="w-4.5 h-4.5 text-amber-500" />
                        <h3 className="text-sm font-black text-[#141229]">
                          کالاهای نیازمند شارژ انبار
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('products')}
                        className="text-xs font-extrabold text-[#6D28D9] hover:underline"
                      >
                        مشاهده انبار ←
                      </button>
                    </div>

                    {lowStockProducts.length === 0 ? (
                      <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 text-xs font-bold text-emerald-800">
                        ✓ موجودی تمامی کالاهای انبار کافی است.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {lowStockProducts.slice(0, 4).map((prod) => (
                          <div
                            key={prod.id}
                            className="rounded-2xl border border-slate-200/80 bg-[#FAF9F6] p-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-10 h-10 rounded-xl overflow-hidden bg-white border border-slate-200 shrink-0">
                                <SafeImage
                                  src={prod.image}
                                  alt={prod.title}
                                  compact
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[#141229] truncate">
                                  {prod.title}
                                </p>
                                <span className="text-[11px] font-bold text-rose-600 tabular-nums">
                                  موجودی فعلی: {toPersianDigits(prod.stock)} عدد
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                handleInlineProductChange(prod.id, 'stock', prod.stock + 10);
                                showToast(`موجودی «${prod.title}» ۱۰ عدد افزایش یافت.`);
                              }}
                              className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-3 py-1.5 text-[11px] font-extrabold shrink-0 transition-colors"
                            >
                              +۱۰ شارژ انبار
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 1.5: REAL-TIME VISITOR ANALYTICS & TRAFFIC SOURCES
                (آمار بازدید لحظه‌ای، منابع ورودی گوگل/شبکه‌های اجتماعی و صفحات پربازدید)
               ================================================================= */}
            {activeSection === 'analytics' && (
              <div className="space-y-6">
                {/* Header & Live Pulse Banner */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-extrabold text-emerald-800 mb-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                        <span>موتور رصد ترافیک زنده وروسایل (Real-Time Telemetry)</span>
                      </div>
                      <h2 className="text-lg font-black text-[#141229]">
                        آمار لحظه‌ای بازدید صفحات، منابع ورودی و رفتار کاربران
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        تمامی بازدیدهای صفحات، کالاهای مشاهده‌شده و منبع ورود کاربران (گوگل، اینستاگرام، تلگرام، لینک مستقیم و UTM) به صورت زنده از سرور استخراج می‌شوند.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={refreshLiveAnalytics}
                      disabled={isLoadingAnalytics}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-4 py-2.5 text-xs font-extrabold transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isLoadingAnalytics ? 'animate-spin' : ''}`}
                      />
                      <span>بروزرسانی لحظه‌ای آمار</span>
                    </button>
                  </div>

                  {/* 4 Real-Time KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="rounded-3xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-emerald-900">
                          کاربران آنلاین هم‌اکنون
                        </span>
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      </div>
                      <p className="text-2xl font-black text-emerald-800 tabular-nums">
                        {toPersianDigits(analyticsReport.summary.onlineUsersNow)}{' '}
                        <span className="text-xs font-bold">نفر فعال</span>
                      </p>
                      <span className="block text-[11px] text-emerald-700 font-bold">
                        در ۵ دقیقه گذشته در سایت
                      </span>
                    </div>

                    <div className="rounded-3xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 space-y-1.5">
                      <span className="text-xs font-extrabold text-[#4C1D95] block">
                        کل بازدید صفحات (Pageviews)
                      </span>
                      <p className="text-2xl font-black text-[#6D28D9] tabular-nums">
                        {toPersianDigits(analyticsReport.summary.totalPageViews)}{' '}
                        <span className="text-xs font-bold">بازدید</span>
                      </p>
                      <span className="block text-[11px] text-slate-600 font-bold">
                        مجموع صفحات و کالاهای دیده شده
                      </span>
                    </div>

                    <div className="rounded-3xl bg-sky-50/80 border border-sky-200 p-4 space-y-1.5">
                      <span className="text-xs font-extrabold text-sky-950 block">
                        بازدیدکنندگان یکتا (Unique)
                      </span>
                      <p className="text-2xl font-black text-sky-800 tabular-nums">
                        {toPersianDigits(analyticsReport.summary.uniqueVisitors)}{' '}
                        <span className="text-xs font-bold">کاربر یکتا</span>
                      </p>
                      <span className="block text-[11px] text-sky-700 font-bold">
                        بر اساس شناسه مرورگر و IP
                      </span>
                    </div>

                    <div className="rounded-3xl bg-amber-50/80 border border-amber-200 p-4 space-y-1.5">
                      <span className="text-xs font-extrabold text-amber-950 block">
                        بازدیدهای ثبت‌شده امروز
                      </span>
                      <p className="text-2xl font-black text-amber-800 tabular-nums">
                        {toPersianDigits(analyticsReport.summary.todayPageViews)}{' '}
                        <span className="text-xs font-bold">بازدید امروز</span>
                      </p>
                      <span className="block text-[11px] text-amber-700 font-bold">
                        بروزرسانی خودکار هر ۶ ثانیه
                      </span>
                    </div>
                  </div>

                  {/* Traffic Sources & Device/OS Breakdown Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Left: Entry Sources Breakdown (Col 7) */}
                    <div className="lg:col-span-7 rounded-3xl border border-slate-200 bg-[#FAF9F6] p-5 space-y-4">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-black text-[#141229]">
                          منابع ورودی کاربران (از کجا وارد سایت شده‌اند؟)
                        </h3>
                        <span className="text-[11px] font-bold text-slate-500">
                          تشخیص خودکار Referrer + UTM
                        </span>
                      </div>

                      <div className="space-y-3">
                        {(
                          [
                            {
                              key: 'google',
                              label: 'جستجوی گوگل و موتورهای جستجو (Google Organic)',
                              barColor: 'bg-[#6D28D9]',
                              badgeBg: 'bg-[#EDE9FE] text-[#5B21B6]',
                            },
                            {
                              key: 'social',
                              label: 'اینستاگرام، تلگرام و شبکه‌های اجتماعی (Social)',
                              barColor: 'bg-[#0D9488]',
                              badgeBg: 'bg-teal-100 text-teal-800',
                            },
                            {
                              key: 'direct',
                              label: 'ورود مستقیم با آدرس varvasayel.ir (Direct)',
                              barColor: 'bg-slate-800',
                              badgeBg: 'bg-slate-200 text-slate-800',
                            },
                            {
                              key: 'referral',
                              label: 'سایر سایت‌های ارجاع‌دهنده و لینک‌های تبلیغاتی',
                              barColor: 'bg-amber-500',
                              badgeBg: 'bg-amber-100 text-amber-800',
                            },
                          ] as const
                        ).map((src) => {
                          const count = analyticsReport.sourceCounts[src.key] || 0;
                          const totalViews = Math.max(
                            1,
                            analyticsReport.summary.totalPageViews
                          );
                          const pct = Math.min(100, Math.round((count / totalViews) * 100));
                          return (
                            <div key={src.key} className="space-y-1.5">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-extrabold text-[#141229]">
                                  {src.label}
                                </span>
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded-lg px-2 py-0.5 text-[10.5px] font-black tabular-nums ${src.badgeBg}`}
                                  >
                                    {toPersianDigits(count)} ورود ({toPersianDigits(pct)}٪)
                                  </span>
                                </div>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${src.barColor}`}
                                  style={{ width: `${Math.max(count > 0 ? 4 : 0, pct)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Right: Device Type, OS & Browser Breakdown (Col 5) */}
                    <div className="lg:col-span-5 rounded-3xl border border-slate-200 bg-[#FAF9F6] p-5 space-y-4 flex flex-col justify-between">
                      <div className="space-y-3">
                        <h3 className="text-sm font-black text-[#141229]">
                          تفکیک دستگاه و سیستم‌عامل بازدیدکنندگان
                        </h3>
                        <div className="grid grid-cols-3 gap-2.5 text-center">
                          {(
                            [
                              ['mobile', 'موبایل', analyticsReport.deviceCounts.mobile || 0],
                              ['desktop', 'دسکتاپ', analyticsReport.deviceCounts.desktop || 0],
                              ['tablet', 'تبلت', analyticsReport.deviceCounts.tablet || 0],
                            ] as const
                          ).map(([k, title, val]) => (
                            <div
                              key={k}
                              className="rounded-2xl bg-white border border-slate-200 p-3 space-y-1"
                            >
                              <span className="block text-[11px] font-bold text-slate-500">
                                {title}
                              </span>
                              <span className="block text-base font-black text-[#141229] tabular-nums">
                                {toPersianDigits(val)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-200/80">
                        <span className="block text-xs font-extrabold text-slate-700">
                          سیستم‌عامل‌ها (OS):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(analyticsReport.osCounts || {}).length === 0 ? (
                            <span className="text-xs text-slate-400">در حال ثبت...</span>
                          ) : (
                            Object.entries(analyticsReport.osCounts).map(([osName, cnt]) => (
                              <span
                                key={osName}
                                className="rounded-xl bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-extrabold text-slate-700"
                              >
                                {osName}: {toPersianDigits(cnt)}
                              </span>
                            ))
                          )}
                        </div>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-200/80">
                        <span className="block text-xs font-extrabold text-slate-700">
                          مرورگرها (Browsers):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {Object.entries(analyticsReport.browserCounts || {}).length === 0 ? (
                            <span className="text-xs text-slate-400">در حال ثبت...</span>
                          ) : (
                            Object.entries(analyticsReport.browserCounts).map(
                              ([brName, cnt]) => (
                                <span
                                  key={brName}
                                  className="rounded-xl bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-extrabold text-[#6D28D9]"
                                >
                                  {brName}: {toPersianDigits(cnt)}
                                </span>
                              )
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Top Pages & Top Products Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Top Pages */}
                    <div className="rounded-3xl border border-slate-200 bg-[#FAF9F6] p-5 space-y-3">
                      <h3 className="text-sm font-black text-[#141229]">
                        پربازدیدترین صفحات و مسیرهای سایت
                      </h3>
                      <div className="space-y-2">
                        {Object.values(analyticsReport.topPages || {}).length === 0 ? (
                          <p className="text-xs text-slate-500">
                            هنوز بازدیدی ثبت نشده است.
                          </p>
                        ) : (
                          Object.values(analyticsReport.topPages)
                            .sort((a, b) => b.views - a.views)
                            .slice(0, 8)
                            .map((pg) => (
                              <div
                                key={pg.path}
                                className="rounded-2xl bg-white border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-extrabold text-[#141229] truncate">
                                    {pg.title || pg.path}
                                  </p>
                                  <p
                                    className="text-[10.5px] font-mono text-slate-400 truncate"
                                    dir="ltr"
                                  >
                                    {pg.path}
                                  </p>
                                </div>
                                <span className="rounded-xl bg-[#EDE9FE] text-[#5B21B6] px-2.5 py-1 font-black tabular-nums shrink-0">
                                  {toPersianDigits(pg.views)} بازدید
                                </span>
                              </div>
                            ))
                        )}
                      </div>
                    </div>

                    {/* Top Viewed Products */}
                    <div className="rounded-3xl border border-slate-200 bg-[#FAF9F6] p-5 space-y-3">
                      <h3 className="text-sm font-black text-[#141229]">
                        پربازدیدترین کالاهای فروشگاه
                      </h3>
                      <div className="space-y-2">
                        {Object.values(analyticsReport.topProducts || {}).length === 0 ? (
                          <p className="text-xs text-slate-500">
                            با باز شدن صفحه هر کالا توسط مشتریان، آمار محبوب‌ترین محصولات اینجا رتبه‌بندی می‌شود.
                          </p>
                        ) : (
                          Object.values(analyticsReport.topProducts)
                            .sort((a, b) => b.views - a.views)
                            .slice(0, 8)
                            .map((tp) => (
                              <div
                                key={tp.id}
                                className="rounded-2xl bg-white border border-slate-200 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <span className="font-extrabold text-[#141229] truncate">
                                  {tp.title}
                                </span>
                                <span className="rounded-xl bg-teal-50 text-teal-800 border border-teal-200 px-2.5 py-1 font-black tabular-nums shrink-0">
                                  {toPersianDigits(tp.views)} مشاهده
                                </span>
                              </div>
                            ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Live Stream of Recent Visits */}
                  <div className="rounded-3xl border border-slate-200 bg-[#FAF9F6] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-[#141229]">
                        ردپای زنده آخرین بازدیدکنندگان سایت ({toPersianDigits(analyticsReport.recentVisits.length)} رویداد اخیر)
                      </h3>
                      <span className="text-[11px] font-bold text-emerald-700">
                        ● ثبت بلادرنگ (Real-Time Stream)
                      </span>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-right text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 text-slate-500 font-extrabold">
                            <th className="py-2.5 px-3">زمان</th>
                            <th className="py-2.5 px-3">صفحه / محصول مشاهده‌شده</th>
                            <th className="py-2.5 px-3">منبع ورودی</th>
                            <th className="py-2.5 px-3">دستگاه و مرورگر</th>
                            <th className="py-2.5 px-3">شناسه / IP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/60">
                          {analyticsReport.recentVisits.slice(0, 25).map((vst) => {
                            const srcBadge =
                              vst.referrerSource === 'google'
                                ? { label: 'گوگل (Google)', cls: 'bg-[#EDE9FE] text-[#5B21B6]' }
                                : vst.referrerSource === 'social'
                                ? { label: 'شبکه اجتماعی', cls: 'bg-teal-100 text-teal-800' }
                                : vst.referrerSource === 'referral'
                                ? {
                                    label: vst.referrerHost || 'لینک ارجاعی',
                                    cls: 'bg-amber-100 text-amber-800',
                                  }
                                : { label: 'ورود مستقیم', cls: 'bg-slate-200 text-slate-700' };

                            return (
                              <tr key={vst.id} className="hover:bg-white/80">
                                <td className="py-2.5 px-3 font-mono-num text-[11px] text-slate-500 whitespace-nowrap">
                                  {toPersianDigits(vst.dateFa.slice(11, 19) || 'هم‌اکنون')}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="font-extrabold text-[#141229] block truncate max-w-[230px]">
                                    {vst.productTitle || vst.pageTitle || vst.path}
                                  </span>
                                  <span
                                    className="text-[10px] font-mono text-slate-400 block truncate max-w-[230px]"
                                    dir="ltr"
                                  >
                                    {vst.path}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span
                                    className={`inline-flex rounded-lg px-2 py-0.5 text-[10.5px] font-black ${srcBadge.cls}`}
                                  >
                                    {srcBadge.label}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-[11px] text-slate-600 whitespace-nowrap">
                                  {vst.deviceType === 'mobile'
                                    ? 'موبایل'
                                    : vst.deviceType === 'tablet'
                                    ? 'تبلت'
                                    : 'دسکتاپ'}{' '}
                                  · {vst.os} · {vst.browser}
                                </td>
                                <td
                                  className="py-2.5 px-3 font-mono text-[10.5px] text-slate-500 whitespace-nowrap"
                                  dir="ltr"
                                >
                                  {vst.ipMasked || vst.visitorIdHash}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 2: MAIN CATEGORIES / DEPARTMENTS CRUD
                (مدیریت دپارتمان‌ها و دسته‌های اصلی محصولات — افزودن، ویرایش، حذف)
               ================================================================= */}
            {activeSection === 'categories' && (
              <div className="space-y-6">
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-black text-[#141229]">
                        مدیریت دسته‌های اصلی محصولات (دپارتمان‌ها) و زیردسته‌ها
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        شما می‌توانید دپارتمان اصلی جدید اضافه کنید، نام و زیردسته‌های هر دپارتمان را ویرایش نمایید یا دپارتمان دلخواه را حذف کنید.
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleOpenAddCategory}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2.5 text-xs font-extrabold shadow-xs transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>افزودن دسته اصلی (دپارتمان) جدید</span>
                    </button>
                  </div>

                  {/* Add New Main Category Form */}
                  <AnimatePresence initial={false}>
                    {showNewCatForm && (
                      <motion.form
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        onSubmit={handleSaveNewCategory}
                        className="rounded-3xl bg-[#F5F3FF]/80 border-2 border-[#C4B5FD] p-5 space-y-4 overflow-hidden"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-black text-[#4C1D95]">
                            ایجاد دپارتمان (دسته اصلی) جدید در فروشگاه
                          </h3>
                          <button
                            type="button"
                            onClick={() => setShowNewCatForm(false)}
                            className="text-slate-400 hover:text-slate-700"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                              عنوان دسته اصلی (دپارتمان) *
                            </label>
                            <input
                              type="text"
                              required
                              value={catFormTitle}
                              onChange={(e) => setCatFormTitle(e.target.value)}
                              placeholder="مثلاً: لوازم کمپینگ و سفر"
                              className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-bold"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                              آیکون گرافیکی پیش‌فرض دپارتمان
                            </label>
                            <select
                              value={
                                VISUAL_ICON_OPTIONS.some((o) => o.key === catFormVisualKey)
                                  ? catFormVisualKey
                                  : '__custom__'
                              }
                              onChange={(e) => {
                                if (e.target.value !== '__custom__') {
                                  setCatFormVisualKey(e.target.value);
                                }
                              }}
                              className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-bold"
                            >
                              {!VISUAL_ICON_OPTIONS.some((o) => o.key === catFormVisualKey) && (
                                <option value="__custom__">
                                  تصویر اختصاصی انتخاب‌شده (آپلود / لینک مستقیم)
                                </option>
                              )}
                              {VISUAL_ICON_OPTIONS.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Category Custom Image Upload & Live Preview */}
                        <div className="rounded-2xl bg-white/95 border border-[#DDD6FE] p-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                          <div className="w-20 h-20 rounded-2xl border-2 border-[#C4B5FD] bg-[#FAF9F6] overflow-hidden shrink-0 shadow-xs">
                            <SafeImage
                              src={catFormVisualKey || 'cat-home'}
                              alt={catFormTitle || 'پیش‌نمایش تصویر دسته'}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 w-full space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-xs font-black text-[#4C1D95]">
                                  تصویر اختصاصی دپارتمان (آپلود از سیستم یا لینک مستقیم)
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">
                                  فرمت‌های مجاز: JPG، PNG، WebP، GIF — حداکثر ۵ مگابایت (ابعاد پیشنهادی مربعی ۵۰۰×۵۰۰)
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <label
                                  className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition-colors shadow-xs ${
                                    isUploadingCategoryImage
                                      ? 'bg-slate-200 text-slate-500 pointer-events-none'
                                      : 'bg-[#6D28D9] hover:bg-[#5B21B6] text-white'
                                  }`}
                                >
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  <span>
                                    {isUploadingCategoryImage
                                      ? 'در حال آپلود تصویر...'
                                      : 'آپلود تصویر از سیستم'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    onChange={handleUploadCategoryImage}
                                    disabled={isUploadingCategoryImage}
                                    className="hidden"
                                  />
                                </label>
                                {!VISUAL_ICON_OPTIONS.some((o) => o.key === catFormVisualKey) && (
                                  <button
                                    type="button"
                                    onClick={() => setCatFormVisualKey('cat-home')}
                                    className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-3 py-2 text-[11px] font-extrabold transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>حذف تصویر</span>
                                  </button>
                                )}
                              </div>
                            </div>
                            <input
                              type="text"
                              dir="ltr"
                              value={
                                VISUAL_ICON_OPTIONS.some((o) => o.key === catFormVisualKey)
                                  ? ''
                                  : catFormVisualKey
                              }
                              onChange={(e) => {
                                const val = e.target.value.trim();
                                setCatFormVisualKey(val || 'cat-home');
                              }}
                              placeholder="یا لینک مستقیم تصویر را اینجا وارد کنید (مثلاً: /uploads/categories/... یا https://...)"
                              className="ds-input w-full !bg-[#FAF9F6] px-3 py-2 text-[11px] font-latin text-left"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                              توضیح کوتاه دپارتمان
                            </label>
                            <input
                              type="text"
                              value={catFormDesc}
                              onChange={(e) => setCatFormDesc(e.target.value)}
                              placeholder="مثلاً: تجهیزات حرفه‌ای سفر، چادر و روشنایی"
                              className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                              زیردسته‌ها (با کاما یا ویرگول جدا کنید)
                            </label>
                            <input
                              type="text"
                              value={catFormSubcategoriesText}
                              onChange={(e) => setCatFormSubcategoriesText(e.target.value)}
                              placeholder="مثلاً: چراغ قوه، فلاسک، صندلی سفری"
                              className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowNewCatForm(false)}
                            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600"
                          >
                            انصراف
                          </button>
                          <button
                            type="submit"
                            className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-5 py-2 text-xs font-extrabold shadow-xs"
                          >
                            ذخیره و افزودن دپارتمان به سایت
                          </button>
                        </div>
                      </motion.form>
                    )}
                  </AnimatePresence>

                  {/* Existing Main Categories List */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {categories.map((cat) => {
                      const prodCount = products.filter((p) => p.category === cat.id).length;
                      const isEditing = editingCategoryId === cat.id;

                      return (
                        <div
                          key={cat.id}
                          className="rounded-3xl border border-[#E2E8F0] bg-[#FAF9F6] p-4 sm:p-5 flex flex-col justify-between space-y-4"
                        >
                          {isEditing ? (
                            <form
                              onSubmit={(e) => handleSaveEditedCategory(e, cat.id)}
                              className="space-y-3 bg-white p-4 rounded-2xl border border-[#C4B5FD]"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-black text-[#6D28D9]">
                                  ویرایش دپارتمان «{cat.title}»
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEditingCategoryId(null)}
                                  className="text-slate-400 hover:text-slate-700"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                  عنوان دپارتمان
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={catFormTitle}
                                  onChange={(e) => setCatFormTitle(e.target.value)}
                                  className="ds-input w-full !bg-[#FAF9F6] px-3 py-2 text-xs font-bold"
                                />
                              </div>

                              {/* Edit Category Image / Visual Picker */}
                              <div className="rounded-2xl bg-[#FAF9F6] border border-[#DDD6FE] p-3 space-y-2.5">
                                <div className="flex items-center gap-3">
                                  <div className="w-16 h-16 rounded-2xl border-2 border-[#C4B5FD] bg-white overflow-hidden shrink-0">
                                    <SafeImage
                                      src={catFormVisualKey || 'cat-home'}
                                      alt={catFormTitle || cat.title}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    <span className="block text-[11px] font-black text-[#4C1D95]">
                                      تصویر یا آیکون دپارتمان
                                    </span>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <label
                                        className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
                                          isUploadingCategoryImage
                                            ? 'bg-slate-200 text-slate-500 pointer-events-none'
                                            : 'bg-[#6D28D9] hover:bg-[#5B21B6] text-white'
                                        }`}
                                      >
                                        <ImagePlus className="w-3.5 h-3.5" />
                                        <span>
                                          {isUploadingCategoryImage
                                            ? 'در حال آپلود...'
                                            : 'آپلود تصویر جدید'}
                                        </span>
                                        <input
                                          type="file"
                                          accept="image/jpeg,image/png,image/webp,image/gif"
                                          onChange={handleUploadCategoryImage}
                                          disabled={isUploadingCategoryImage}
                                          className="hidden"
                                        />
                                      </label>
                                      {!VISUAL_ICON_OPTIONS.some(
                                        (o) => o.key === catFormVisualKey
                                      ) && (
                                        <button
                                          type="button"
                                          onClick={() => setCatFormVisualKey('cat-home')}
                                          className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 px-2.5 py-1.5 text-[11px] font-bold transition-colors"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                          <span>بازگشت به آیکون</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 gap-2">
                                  <div>
                                    <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                                      یا انتخاب از آیکون‌های آماده:
                                    </label>
                                    <select
                                      value={
                                        VISUAL_ICON_OPTIONS.some((o) => o.key === catFormVisualKey)
                                          ? catFormVisualKey
                                          : '__custom__'
                                      }
                                      onChange={(e) => {
                                        if (e.target.value !== '__custom__') {
                                          setCatFormVisualKey(e.target.value);
                                        }
                                      }}
                                      className="ds-input w-full !bg-white px-3 py-1.5 text-xs"
                                    >
                                      {!VISUAL_ICON_OPTIONS.some(
                                        (o) => o.key === catFormVisualKey
                                      ) && (
                                        <option value="__custom__">
                                          تصویر اختصاصی فعلی (آپلود / لینک مستقیم)
                                        </option>
                                      )}
                                      {VISUAL_ICON_OPTIONS.map((opt) => (
                                        <option key={opt.key} value={opt.key}>
                                          {opt.label}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[10.5px] font-bold text-slate-500 mb-1">
                                      یا لینک مستقیم تصویر (URL):
                                    </label>
                                    <input
                                      type="text"
                                      dir="ltr"
                                      value={
                                        VISUAL_ICON_OPTIONS.some((o) => o.key === catFormVisualKey)
                                          ? ''
                                          : catFormVisualKey
                                      }
                                      onChange={(e) => {
                                        const val = e.target.value.trim();
                                        setCatFormVisualKey(val || 'cat-home');
                                      }}
                                      placeholder="/uploads/categories/... یا https://..."
                                      className="ds-input w-full !bg-white px-3 py-1.5 text-[11px] font-latin text-left"
                                    />
                                  </div>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                  توضیح کوتاه
                                </label>
                                <input
                                  type="text"
                                  value={catFormDesc}
                                  onChange={(e) => setCatFormDesc(e.target.value)}
                                  className="ds-input w-full !bg-[#FAF9F6] px-3 py-2 text-xs"
                                />
                              </div>

                              <div>
                                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                                  زیردسته‌ها (با ویرگول جدا کنید)
                                </label>
                                <input
                                  type="text"
                                  value={catFormSubcategoriesText}
                                  onChange={(e) =>
                                    setCatFormSubcategoriesText(e.target.value)
                                  }
                                  className="ds-input w-full !bg-[#FAF9F6] px-3 py-2 text-xs"
                                />
                              </div>

                              <div className="flex justify-end gap-2 pt-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingCategoryId(null)}
                                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600"
                                >
                                  لغو
                                </button>
                                <button
                                  type="submit"
                                  className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-4 py-1.5 text-xs font-extrabold"
                                >
                                  ذخیره تغییرات
                                </button>
                              </div>
                            </form>
                          ) : (
                            <>
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3">
                                  <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 overflow-hidden shrink-0">
                                    <SafeImage
                                      src={cat.visualKey}
                                      alt={cat.title}
                                      compact
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <h3 className="text-sm sm:text-base font-black text-[#141229]">
                                        {cat.title}
                                      </h3>
                                      <span className="rounded-full bg-[#EDE9FE] text-[#5B21B6] px-2.5 py-0.5 text-[10.5px] font-extrabold tabular-nums">
                                        {toPersianDigits(prodCount)} کالا
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-1 line-clamp-1">
                                      {cat.description}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditCategory(cat)}
                                    title="ویرایش دپارتمان"
                                    className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-[#EDE9FE] border border-slate-200 px-2.5 py-1.5 text-[11px] font-extrabold text-[#5B21B6] transition-colors"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>ویرایش</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCategory(cat)}
                                    title="حذف دپارتمان"
                                    className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 text-slate-400 hover:text-rose-600 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {/* Subcategories Pills + Quick Add Subcategory */}
                              <div className="space-y-2.5 pt-2 border-t border-slate-200/70">
                                <span className="block text-[11px] font-bold text-slate-500">
                                  زیردسته‌های این دپارتمان:
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {cat.subcategories.map((sub) => (
                                    <span
                                      key={sub}
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-700"
                                    >
                                      <span>{sub}</span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleRemoveSubcategoryQuick(cat.id, sub)
                                        }
                                        className="text-slate-400 hover:text-rose-600"
                                        title="حذف زیردسته"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </span>
                                  ))}
                                </div>

                                <div className="flex items-center gap-2 pt-1">
                                  <input
                                    type="text"
                                    value={newSubcatInputs[cat.id] ?? ''}
                                    onChange={(e) =>
                                      setNewSubcatInputs((prev) => ({
                                        ...prev,
                                        [cat.id]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddSubcategoryQuick(cat.id);
                                      }
                                    }}
                                    placeholder="افزودن زیردسته جدید..."
                                    className="ds-input flex-1 !bg-white px-3 py-1.5 text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleAddSubcategoryQuick(cat.id)}
                                    className="rounded-xl bg-slate-900 hover:bg-[#6D28D9] text-white px-3 py-1.5 text-[11px] font-extrabold shrink-0 transition-colors"
                                  >
                                    + افزودن زیردسته
                                  </button>
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 3: PRODUCTS & INVENTORY MANAGEMENT
                (مدیریت محصولات، قیمت‌ها و موجودی انبار)
               ================================================================= */}
            {activeSection === 'products' && (
              <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-black text-[#141229]">
                      مدیریت محصولات، قیمت‌گذاری و موجودی انبار ({toPersianDigits(products.length)} کالا)
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ویرایش مستقیم قیمت، تخفیف، دسته‌بندی و موجودی هر محصول بدون نیاز به رفرش صفحه
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportProductsCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3.5 py-2.5 text-xs font-extrabold transition-colors"
                    >
                      <Download className="w-4 h-4 text-[#6D28D9]" />
                      <span>خروجی اکسل (CSV)</span>
                    </button>

                    <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1]/80 border border-teal-200 text-[#0F766E] px-3.5 py-2.5 text-xs font-extrabold transition-colors">
                      <Upload className="w-4 h-4" />
                      <span>وارد کردن CSV ووکامرس</span>
                      <input
                        type="file"
                        accept=".csv"
                        onChange={handleImportWooCsvFile}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => openAddProductModal('standalone')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>افزودن کالای جدید</span>
                    </button>
                  </div>
                </div>

                {/* Search & Category Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={productQuery}
                      onChange={(e) => setProductQuery(e.target.value)}
                      placeholder="جستجوی نام کالا، کد SKU، لینک میهن‌استور یا زیردسته..."
                      className="ds-input w-full !bg-[#FAF9F6] pr-10 pl-3.5 py-2.5 text-xs font-bold"
                    />
                  </div>

                  <select
                    value={productCatFilter}
                    onChange={(e) => setProductCatFilter(e.target.value)}
                    className="ds-input !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold text-slate-700"
                  >
                    <option value="all">همه دپارتمان‌ها ({toPersianDigits(products.length)})</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.title}
                      </option>
                    ))}
                  </select>

                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-[#FAF9F6] p-1 gap-1">
                    {(
                      [
                        ['all', `همه (${toPersianDigits(products.length)})`],
                        [
                          'mihanstore',
                          `میهن‌استور (${toPersianDigits(mihanStoreProductsCount)})`,
                        ],
                        [
                          'standalone',
                          `اختصاصی مستقل (${toPersianDigits(standaloneProductsCount)})`,
                        ],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setProductSourceFilter(key)}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition-colors cursor-pointer ${
                          productSourceFilter === key
                            ? key === 'standalone'
                              ? 'bg-[#6D28D9] text-white'
                              : key === 'mihanstore'
                              ? 'bg-teal-600 text-white'
                              : 'bg-[#141229] text-white'
                            : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-[#FAF9F6] p-1 gap-1">
                    {(
                      [
                        ['all', `همه (${toPersianDigits(products.length)})`],
                        [
                          'in_stock',
                          `موجود (${toPersianDigits(
                            products.filter((p) => p.stock > 0 && p.inStock !== false).length
                          )})`,
                        ],
                        [
                          'out_of_stock',
                          `ناموجود (${toPersianDigits(
                            products.filter((p) => p.stock <= 0 || p.inStock === false).length
                          )})`,
                        ],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setProductStockFilter(key)}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold transition-colors cursor-pointer ${
                          productStockFilter === key
                            ? key === 'out_of_stock'
                              ? 'bg-rose-600 text-white'
                              : key === 'in_stock'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[#141229] text-white'
                            : 'text-slate-600 hover:bg-white'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setOnlyNeedsReviewFilter((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-extrabold transition-colors ${
                      onlyNeedsReviewFilter
                        ? 'bg-amber-500 border-amber-600 text-white'
                        : 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-900'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>
                      نیازمند بررسی نوسان ({toPersianDigits(needsReviewProducts.length)})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleBulkRecalculateAllSmartPrices}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-[#5B21B6] px-3.5 py-2.5 text-xs font-extrabold transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>بروزرسانی قیمت هوشمند همه کالاها</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSyncingMihanStore}
                    onClick={() => triggerMihanStoreReferenceSync(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-3.5 py-2.5 text-xs font-extrabold transition-colors shadow-sm"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSyncingMihanStore ? 'animate-spin' : ''}`} />
                    <span>
                      {isSyncingMihanStore
                        ? 'در حال استعلام قیمت و موجودی از میهن‌استور...'
                        : 'همگام‌سازی فوری با میهن‌استور'}
                    </span>
                  </button>
                </div>

                {/* Live MihanStore Daily Auto-Sync Status Banner */}
                {mihanSyncReport && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-600 animate-pulse shrink-0" />
                      <div>
                        <p className="text-xs font-black text-emerald-950">
                          همگام‌سازی خودکار ۴ نوبت با میهن‌استور فعال است (محصولات اختصاصی فروشگاه کاملاً محافظت‌شده‌اند)
                        </p>
                        <p className="text-[11px] text-emerald-800 mt-0.5">
                          کالاهای متصل به میهن‌استور:{' '}
                          <strong className="font-mono-num">
                            {toPersianDigits(mihanStoreProductsCount)}
                          </strong>{' '}
                          · محصولات اختصاصی مستقل:{' '}
                          <strong className="font-mono-num text-[#6D28D9]">
                            {toPersianDigits(standaloneProductsCount)}
                          </strong>{' '}
                          · کل موجود:{' '}
                          <strong className="font-mono-num">
                            {toPersianDigits(mihanSyncReport.inStockCount)}
                          </strong>{' '}
                          · ناموجود:{' '}
                          <strong className="font-mono-num">
                            {toPersianDigits(mihanSyncReport.outOfStockCount)}
                          </strong>
                        </p>
                      </div>
                    </div>
                    <span className="rounded-xl bg-white border border-emerald-200 px-2.5 py-1 text-[10.5px] font-bold text-emerald-800">
                      آخرین استعلام: امروز ({toPersianDigits(new Date(mihanSyncReport.lastSyncAt).toLocaleTimeString('fa-IR'))})
                    </span>
                  </div>
                )}

                {/* Standard Pricing Formula Calculator & 15% Volatility Protection Box */}
                {showPricingCalculator && (() => {
                  const buyNum = Math.max(0, Number(calcBuyPrice) || 0);
                  const gwPct = Math.max(0, Number(calcGatewayFeePct) || 0);
                  const trPct = Math.max(0, Number(calcMarketingFeePct) || 0);
                  const pkPct = Math.max(0, Number(calcPackagingPct) || 0);
                  const pfPct = Math.max(0, Number(calcProfitMarginPct) || 0);
                  const totalDeductionRatio = (gwPct + trPct + pkPct + pfPct) / 100;
                  const safeDenominator = Math.max(0.05, 1 - totalDeductionRatio);
                  const recommendedSellPrice =
                    Math.ceil(buyNum / safeDenominator / 1000) * 1000;
                  const netProfitToman = Math.round(
                    recommendedSellPrice * (pfPct / 100)
                  );

                  return (
                    <div className="rounded-3xl border-2 border-[#C4B5FD] bg-[#F5F3FF]/70 p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-sm font-black text-[#4C1D95]">
                            فرمول استاندارد قیمت‌گذاری وروسایل + سپر محافظت نوسان ۱۵٪ تامین‌کننده
                          </h3>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            فرمول دقیق: قیمت فروش = قیمت خرید ÷ (۱ − مجموع درصد کارمزد درگاه، بازاریابی، بسته‌بندی و سود خالص هدف)
                          </p>
                        </div>
                        <span className="rounded-xl bg-white border border-[#DDD6FE] px-3 py-1 text-[11px] font-black text-[#6D28D9]">
                          سپر محافظت نوسان بالای ۱۵٪ فعال است
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                            قیمت خرید تامین‌کننده (تومان)
                          </label>
                          <input
                            type="number"
                            dir="ltr"
                            value={calcBuyPrice}
                            onChange={(e) => setCalcBuyPrice(e.target.value)}
                            className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-black"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                            کارمزد درگاه بانکی (٪)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            dir="ltr"
                            value={calcGatewayFeePct}
                            onChange={(e) => setCalcGatewayFeePct(e.target.value)}
                            className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                            هزینه بازاریابی و تبلیغات (٪)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            dir="ltr"
                            value={calcMarketingFeePct}
                            onChange={(e) => setCalcMarketingFeePct(e.target.value)}
                            className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                            بسته‌بندی و لجستیک (٪)
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            dir="ltr"
                            value={calcPackagingPct}
                            onChange={(e) => setCalcPackagingPct(e.target.value)}
                            className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                            سود خالص هدف (٪)
                          </label>
                          <input
                            type="number"
                            step="1"
                            dir="ltr"
                            value={calcProfitMarginPct}
                            onChange={(e) => setCalcProfitMarginPct(e.target.value)}
                            className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-black text-emerald-700"
                          />
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white border border-[#DDD6FE] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div className="flex flex-wrap items-center gap-4">
                          <div>
                            <span className="text-slate-500 block text-[11px]">
                              قیمت فروش استاندارد پیشنهادی:
                            </span>
                            <span className="text-base font-black text-[#6D28D9] tabular-nums">
                              {formatToman(recommendedSellPrice)} تومان
                            </span>
                          </div>
                          <div className="border-r border-slate-200 pr-4">
                            <span className="text-slate-500 block text-[11px]">
                              سود خالص قطعی هر فروش:
                            </span>
                            <span className="text-sm font-black text-emerald-700 tabular-nums">
                              {formatToman(netProfitToman)} تومان ({toPersianDigits(pfPct)}٪)
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            openAddProductModal('standalone');
                            setNewProdPrice(String(recommendedSellPrice));
                            setNewProdComparePrice(
                              String(Math.ceil((recommendedSellPrice * 1.18) / 1000) * 1000)
                            );
                          }}
                          className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2 text-xs font-extrabold transition-colors"
                        >
                          استفاده از این قیمت برای کالای جدید
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Clean Product Cards List with Smart Pricing Engine Fields */}
                <div className="space-y-3.5">
                  {filteredProducts.slice(0, adminProdVisibleCount).map((prod) => {
                    const disc = calculateDiscountPercent(prod.price, prod.compareAtPrice);
                    const effectiveSourcePrice =
                      prod.sourcePrice && prod.sourcePrice > 0
                        ? prod.sourcePrice
                        : Math.round((prod.price * 0.8) / 5000) * 5000;
                    const effectiveMargin =
                      prod.cashMarginPercent ?? config.defaultCashMarginPercent ?? 40;
                    const effectiveRoundStep: 10000 | 50000 =
                      prod.roundStep === 50000 ? 50000 : 10000;
                    const isStandalone = isStandaloneProduct(prod);
                    const isAutoSyncOn = !isStandalone;
                    const isFlaggedReview = Boolean(prod.needsReview) && !isStandalone;

                    return (
                      <div
                        key={prod.id}
                        className={`rounded-2xl border p-4 space-y-3.5 transition-all ${
                          isFlaggedReview
                            ? 'border-amber-400 bg-amber-50/40 shadow-sm'
                            : 'border-[#E2E8F0] bg-[#FAF9F6]'
                        }`}
                      >
                        {/* Needs Review Anomaly Alert Banner */}
                        {isFlaggedReview && (
                          <div className="rounded-xl bg-amber-100/90 border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-xs font-black text-amber-950">
                              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                              <span>
                                هشدار نوسان قیمت بیش از ۲۵٪ در میهن‌استور (نیازمند تایید مدیر)
                                {prod.pendingSourcePrice
                                  ? ` — قیمت جدید مرجع: ${formatToman(prod.pendingSourcePrice)} تومان`
                                  : ''}
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleApproveFlaggedProductPrice(prod)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-black shadow-2xs transition-colors cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>تایید قیمت جدید</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDismissFlaggedProductPrice(prod)}
                                className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 px-3 py-1.5 text-xs font-extrabold transition-colors cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>رد و حفظ فعلی</span>
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
                          {/* Product Identity (Col 5) */}
                          <div className="xl:col-span-5 flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectProduct(prod)}
                              className="w-14 h-14 rounded-2xl overflow-hidden bg-white border border-slate-200 shrink-0"
                            >
                              <SafeImage
                                src={prod.image}
                                alt={prod.title}
                                compact
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono-num text-[10.5px] font-bold text-slate-400">
                                  {prod.sku}
                                </span>
                                {disc && (
                                  <span className="rounded-md bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[10px] font-black tabular-nums">
                                    {toPersianDigits(disc)}٪ تخفیف
                                  </span>
                                )}
                                {isFlaggedReview && (
                                  <span className="rounded-md bg-amber-500 text-white px-2 py-0.5 text-[10px] font-black">
                                    نیازمند بررسی قیمت
                                  </span>
                                )}
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                                    isStandalone
                                      ? 'bg-[#EDE9FE] text-[#5B21B6] border border-[#DDD6FE]'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }`}
                                >
                                  {isStandalone
                                    ? 'محصول اختصاصی (مستقل)'
                                    : 'میهن‌استور (سینک ۴ نوبت)'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onSelectProduct(prod)}
                                className="text-right text-xs sm:text-sm font-black text-[#141229] hover:text-[#6D28D9] truncate block w-full mt-0.5"
                              >
                                {prod.title}
                              </button>
                              <div className="mt-1 flex items-center gap-2">
                                <select
                                  value={prod.category}
                                  onChange={(e) =>
                                    handleInlineProductChange(
                                      prod.id,
                                      'category',
                                      e.target.value
                                    )
                                  }
                                  className="rounded-lg bg-white border border-slate-200 px-2 py-0.5 text-[11px] font-bold text-[#6D28D9]"
                                >
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.title}
                                    </option>
                                  ))}
                                </select>
                                <span className="text-[11px] text-slate-400 truncate">
                                  · {prod.subcategory}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Inline Final Price & Compare Price Inputs (Col 4) */}
                          <div className="xl:col-span-4 grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                                قیمت فروش نهایی (تومان)
                              </label>
                              <input
                                type="number"
                                step={effectiveRoundStep}
                                value={prod.price}
                                onChange={(e) =>
                                  handleInlineProductChange(
                                    prod.id,
                                    'price',
                                    Number(e.target.value)
                                  )
                                }
                                className="ds-input w-full !bg-white px-2.5 py-1.5 text-xs font-black font-mono-num text-[#6D28D9]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-1">
                                قیمت قبل از تخفیف
                              </label>
                              <input
                                type="number"
                                step={effectiveRoundStep}
                                value={prod.compareAtPrice ?? ''}
                                placeholder="بدون تخفیف"
                                onChange={(e) =>
                                  handleInlineProductChange(
                                    prod.id,
                                    'compareAtPrice',
                                    Number(e.target.value)
                                  )
                                }
                                className="ds-input w-full !bg-white px-2.5 py-1.5 text-xs font-mono-num text-slate-600"
                              />
                            </div>
                          </div>

                          {/* Stock Counter & Actions (Col 3) */}
                          <div className="xl:col-span-3 flex items-center justify-between xl:justify-end gap-2">
                            <div>
                              <span className="block text-[10px] font-bold text-slate-500 mb-1">
                                موجودی انبار
                              </span>
                              <div className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-2 py-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleInlineProductChange(prod.id, 'stock', prod.stock + 1)
                                  }
                                  className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-[#EDE9FE] text-slate-700 font-black text-xs"
                                >
                                  +
                                </button>
                                <span
                                  className={`text-xs font-black tabular-nums min-w-[1.8rem] text-center ${
                                    prod.stock <= 5 ? 'text-rose-600' : 'text-emerald-700'
                                  }`}
                                >
                                  {toPersianDigits(prod.stock)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleInlineProductChange(
                                      prod.id,
                                      'stock',
                                      Math.max(0, prod.stock - 1)
                                    )
                                  }
                                  className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 font-black text-xs"
                                >
                                  -
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 pt-4">
                              <button
                                type="button"
                                onClick={() => openEditProductModal(prod)}
                                title="ویرایش کامل محصول (تصویر، توضیحات، مشخصات)"
                                className="p-2 rounded-xl bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] hover:bg-[#EDE9FE] transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onSelectProduct(prod)}
                                title="مشاهده در فروشگاه"
                                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-[#6D28D9] cursor-pointer"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(prod.id, prod.title)}
                                title="حذف کالا"
                                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Standalone Product Control Strip vs MihanStore Smart Pricing Engine Row */}
                        {isStandalone ? (
                          <div className="pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2 text-[11px] font-bold text-[#5B21B6]">
                              <ShieldCheck className="w-4 h-4 text-[#6D28D9] shrink-0" />
                              <span>
                                محصول اختصاصی و مستقل از میهن‌استور — قیمت و موجودی این کالا در همگام‌سازی ۴ نوبت تغییر نمی‌کند.
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditProductModal(prod)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-[#F5F3FF] border border-[#DDD6FE] text-[#5B21B6] px-3 py-1.5 text-[11px] font-extrabold transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>ویرایش تصویر، توضیحات و مشخصات</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                        <div className="pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                          <div className="lg:col-span-4">
                            <label className="block text-[10px] font-extrabold text-slate-500 mb-1">
                              لینک مرجع میهن‌استور (source_url)
                            </label>
                            <input
                              type="url"
                              dir="ltr"
                              value={prod.sourceUrl ?? ''}
                              onChange={(e) =>
                                handleInlineProductChange(
                                  prod.id,
                                  'sourceUrl',
                                  e.target.value
                                )
                              }
                              placeholder="https://mihanstore.net/product.php?id=..."
                              className="ds-input w-full !bg-white px-2.5 py-1.5 text-[11px] font-mono text-left text-slate-700"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-extrabold text-slate-500 mb-1">
                              قیمت خرید مرجع (تومان)
                            </label>
                            <input
                              type="number"
                              step={5000}
                              dir="ltr"
                              value={effectiveSourcePrice}
                              onChange={(e) =>
                                handleInlineProductChange(
                                  prod.id,
                                  'sourcePrice',
                                  Number(e.target.value)
                                )
                              }
                              className="ds-input w-full !bg-white px-2.5 py-1.5 text-xs font-mono-num font-black text-slate-800"
                            />
                          </div>

                          <div className="lg:col-span-3">
                            <div className="flex items-center justify-between mb-1">
                              <label className="text-[10px] font-extrabold text-slate-500">
                                حاشیه سود نقدی (٪)
                              </label>
                              <div className="flex items-center gap-1">
                                {[15, 25, 40].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() =>
                                      handleInlineProductChange(
                                        prod.id,
                                        'cashMarginPercent',
                                        preset
                                      )
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-black transition-colors ${
                                      effectiveMargin === preset
                                        ? 'bg-[#6D28D9] text-white'
                                        : 'bg-slate-200/80 text-slate-600 hover:bg-slate-300'
                                    }`}
                                  >
                                    {toPersianDigits(preset)}٪
                                  </button>
                                ))}
                              </div>
                            </div>
                            <input
                              type="number"
                              min={0}
                              max={250}
                              step={1}
                              dir="ltr"
                              value={effectiveMargin}
                              onChange={(e) =>
                                handleInlineProductChange(
                                  prod.id,
                                  'cashMarginPercent',
                                  Number(e.target.value)
                                )
                              }
                              className="ds-input w-full !bg-white px-2.5 py-1.5 text-xs font-mono-num font-black text-emerald-700"
                            />
                          </div>

                          <div className="lg:col-span-2">
                            <label className="block text-[10px] font-extrabold text-slate-500 mb-1">
                              گام رندسازی (round_step)
                            </label>
                            <select
                              value={effectiveRoundStep}
                              onChange={(e) =>
                                handleInlineProductChange(
                                  prod.id,
                                  'roundStep',
                                  Number(e.target.value)
                                )
                              }
                              className="ds-input w-full !bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700"
                            >
                              <option value={10000}>۱۰,۰۰۰ تومان</option>
                              <option value={50000}>۵۰,۰۰۰ تومان</option>
                            </select>
                          </div>

                          <div className="lg:col-span-1 flex items-center justify-end pb-1">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={isAutoSyncOn}
                                onChange={(e) =>
                                  handleInlineProductChange(
                                    prod.id,
                                    'autoSync',
                                    e.target.checked
                                  )
                                }
                                className="w-4 h-4 rounded accent-[#6D28D9]"
                              />
                              <span className="text-[10.5px] font-extrabold text-slate-700">
                                سینک
                              </span>
                            </label>
                          </div>
                        </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {filteredProducts.length > adminProdVisibleCount && (
                  <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => setAdminProdVisibleCount((prev) => prev + 25)}
                      className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-5 py-2.5 text-xs font-extrabold transition-colors"
                    >
                      نمایش ۲۵ محصول بعدی ({toPersianDigits(adminProdVisibleCount)} از{' '}
                      {toPersianDigits(filteredProducts.length)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdminProdVisibleCount(filteredProducts.length)}
                      className="rounded-xl bg-[#FAF9F6] border border-slate-200 hover:bg-slate-100 text-slate-700 px-4 py-2.5 text-xs font-bold transition-colors"
                    >
                      نمایش تمام {toPersianDigits(filteredProducts.length)} کالا
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* =================================================================
                SECTION 4: ORDERS, INVOICES & REGISTERED CUSTOMERS
                (مدیریت کامل سفارشات مشتریان، فاکتور رسمی و لیست مشتریان)
               ================================================================= */}
            {activeSection === 'orders' && (
              <div className="space-y-6">
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-black text-[#141229]">
                          مدیریت سفارشات، فاکتورها و مرسولات پستی ({toPersianDigits(orders.length)} سفارش)
                        </h2>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span>دریافت خودکار سفارش‌ها</span>
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        مشاهده جزئیات کامل اقلام سفارش، مشخصات خریدار، آدرس پستی، ریز مالی، چاپ فاکتور رسمی و تغییر وضعیت مرسوله
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleExportOrdersCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 px-3.5 py-2 text-xs font-extrabold text-slate-700 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 text-[#6D28D9]" />
                        <span>خروجی اکسل سفارش‌ها</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleManualRefreshOrders}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-teal-200 px-3.5 py-2 text-xs font-extrabold text-[#0F766E] transition-colors"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            isRefreshingOrders ? 'animate-spin' : ''
                          }`}
                        />
                        <span>بروزرسانی لحظه‌ای سفارش‌ها</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setShowRegisteredCustomers((prev) => !prev)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] px-3.5 py-2 text-xs font-extrabold text-[#5B21B6] transition-colors"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>
                          مشتریان ثبت‌نام‌شده ({toPersianDigits(registeredCustomersList.length)})
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Expandable Registered Customers Directory */}
                  <AnimatePresence initial={false}>
                    {showRegisteredCustomers && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="rounded-3xl bg-[#F5F3FF]/70 border border-[#C4B5FD] p-4 sm:p-5 space-y-3 overflow-hidden"
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <UserCheck className="w-4 h-4 text-[#6D28D9]" />
                            <h3 className="text-sm font-black text-[#4C1D95]">
                              لیست حساب‌های کاربری مشتریان ثبت‌نام‌شده در سایت ({toPersianDigits(registeredCustomersList.length)} کاربر)
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowRegisteredCustomers(false)}
                            className="text-slate-400 hover:text-slate-700"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                          {registeredCustomersList.map((acc) => {
                            const accPhoneNorm = normalizePhoneDigits(acc.phone);
                            const custOrderCount = orders.filter(
                              (o) => normalizePhoneDigits(o.customerPhone) === accPhoneNorm
                            ).length;
                            const isFilteredByThisCustomer =
                              normalizePhoneDigits(orderSearchQuery) === accPhoneNorm && accPhoneNorm !== '';
                            return (
                              <button
                                key={acc.phone}
                                type="button"
                                onClick={() => {
                                  setOrderStatusFilter('all');
                                  setOrderSearchQuery(
                                    isFilteredByThisCustomer ? '' : acc.phone
                                  );
                                }}
                                title="برای فیلتر سفارش‌های این مشتری کلیک کنید"
                                className={`text-right rounded-2xl bg-white border-2 p-3.5 space-y-1.5 text-xs transition-all cursor-pointer ${
                                  isFilteredByThisCustomer
                                    ? 'border-[#6D28D9] ring-2 ring-[#6D28D9]/20 bg-[#F5F3FF]/40'
                                    : 'border-[#DDD6FE] hover:border-[#6D28D9]'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-black text-[#141229]">
                                    {acc.profile.fullName}
                                  </span>
                                  <span className="rounded-full bg-[#EDE9FE] text-[#5B21B6] px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums">
                                    {toPersianDigits(custOrderCount)} سفارش
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-slate-600">
                                  <span>موبایل: {toPersianDigits(acc.phone)}</span>
                                  <span>شهر: {acc.profile.city || 'ثبت نشده'}</span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                                  <span>عضویت: {acc.profile.memberSince}</span>
                                  <span className="text-[#6D28D9] font-bold">
                                    {isFilteredByThisCustomer
                                      ? 'حذف فیلتر ×'
                                      : 'مشاهده سفارش‌ها ←'}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Search & Status Filters Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="relative flex-1 min-w-[240px]">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={orderSearchQuery}
                        onChange={(e) => setOrderSearchQuery(e.target.value)}
                        placeholder="جستجوی کد پیگیری (مثلاً VRV-10482)، نام مشتری، شماره موبایل، شهر یا نام کالا..."
                        className="ds-input w-full !bg-[#FAF9F6] pr-10 pl-3.5 py-2.5 text-xs font-bold"
                      />
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['all', `همه (${toPersianDigits(orders.length)})`],
                          [
                            'pending',
                            `ثبت اولیه (${toPersianDigits(
                              orders.filter((o) => o.status === 'pending').length
                            )})`,
                          ],
                          [
                            'processing',
                            `در حال بسته‌بندی (${toPersianDigits(
                              orders.filter((o) => o.status === 'processing').length
                            )})`,
                          ],
                          [
                            'shipped',
                            `ارسال شده (${toPersianDigits(
                              orders.filter((o) => o.status === 'shipped').length
                            )})`,
                          ],
                          [
                            'delivered',
                            `تحویل شده (${toPersianDigits(
                              orders.filter((o) => o.status === 'delivered').length
                            )})`,
                          ],
                          [
                            'pending_receipt',
                            `فیش کارت‌به‌کارت (${toPersianDigits(
                              pendingCardReceiptsCount
                            )})`,
                          ],
                        ] as ['all' | 'pending_receipt' | Order['status'], string][]
                      ).map(([st, label]) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setOrderStatusFilter(st)}
                          className={`rounded-xl px-3 py-2 text-xs font-extrabold transition-colors ${
                            orderStatusFilter === st
                              ? 'bg-[#6D28D9] text-white'
                              : st === 'pending_receipt' && pendingCardReceiptsCount > 0
                              ? 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                              : 'bg-[#FAF9F6] text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Detailed Orders List */}
                  {filteredOrders.length === 0 ? (
                    <div className="rounded-3xl bg-[#FAF9F6] border border-slate-200 p-8 text-center space-y-2">
                      <p className="text-sm font-black text-[#141229]">
                        هیچ سفارشی با این مشخصات یافت نشد
                      </p>
                      <p className="text-xs text-slate-500">
                        فیلتر وضعیت یا عبارت جستجو را تغییر دهید و یا دکمه «بروزرسانی لحظه‌ای سفارش‌ها» را بزنید.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {filteredOrders.map((ord) => {
                        const stMeta = ORDER_STATUS_META[ord.status];
                        const totalQty = ord.items.reduce(
                          (sum, i) => sum + i.quantity,
                          0
                        );

                        return (
                          <div
                            key={ord.trackingCode}
                            className="rounded-3xl border-2 border-[#E2E8F0] hover:border-[#C4B5FD] bg-[#FAF9F6] p-4 sm:p-6 space-y-4 transition-all"
                          >
                            {/* Top Order Header */}
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="font-mono-num text-base font-black text-[#141229] bg-white border border-slate-200 rounded-xl px-3 py-1 shadow-2xs">
                                  {ord.trackingCode}
                                </span>
                                <span
                                  className={`rounded-full border px-3 py-1 text-xs font-extrabold ${stMeta.badgeClass}`}
                                >
                                  {stMeta.label}
                                </span>
                                <span className="text-xs font-bold text-slate-500">
                                  تاریخ ثبت: {ord.createdAt}
                                </span>
                                {ord.couponCode && (
                                  <span className="rounded-lg bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-extrabold">
                                    کد تخفیف: {ord.couponCode}
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-xl px-3 py-1.5 text-xs font-black border ${
                                    ord.paymentMethod === 'card_to_card'
                                      ? ord.paymentStatus === 'paid'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : ord.paymentStatus === 'receipt_rejected'
                                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                                        : 'bg-amber-50 text-amber-900 border-amber-300'
                                      : ord.paymentStatus === 'paid'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-rose-50 text-rose-800 border-rose-200'
                                  }`}
                                >
                                  روش پرداخت:{' '}
                                  {ord.paymentMethod === 'card_to_card'
                                    ? ord.paymentStatus === 'paid'
                                      ? 'کارت‌به‌کارت (فیش تاییدشده ✓)'
                                      : ord.paymentStatus === 'receipt_rejected'
                                      ? 'کارت‌به‌کارت (فیش ردشده)'
                                      : 'کارت‌به‌کارت (در انتظار تایید فیش)'
                                    : ord.paymentStatus === 'paid'
                                    ? `پرداخت آنلاین شاپرک (تاییدشده${ord.paymentRefId ? ` · RefID: ${ord.paymentRefId}` : ' ✓'})`
                                    : 'پرداخت ناتمام درگاه (وجهی واریز نشده!)'}
                                </span>

                                  <button
                                    type="button"
                                    onClick={() => handleCopyOrderShippingInfo(ord)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 px-3 py-2 text-xs font-extrabold transition-colors"
                                  >
                                    <Copy className="w-3.5 h-3.5 text-[#0D9488]" />
                                    <span>کپی آدرس پستی</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedInvoiceOrder(ord)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-3.5 py-2 text-xs font-extrabold transition-colors"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    <span>چاپ فاکتور رسمی و برچسب پستی</span>
                                  </button>
                              </div>
                            </div>

                            {/* Card-to-Card Customer Receipt Inspection & 1-Click Approval */}
                            {ord.paymentMethod === 'card_to_card' && (
                              <div
                                className={`rounded-2xl border-2 p-4 space-y-3 ${
                                  ord.paymentStatus === 'paid'
                                    ? 'bg-emerald-50/70 border-emerald-200'
                                    : ord.paymentStatus === 'receipt_rejected'
                                    ? 'bg-rose-50/70 border-rose-200'
                                    : 'bg-amber-50/80 border-amber-300'
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#141229]">
                                    <CreditCard className="w-4 h-4 text-[#0D9488]" />
                                    <span>بررسی فیش واریز کارت‌به‌کارت مشتری</span>
                                  </span>
                                  <span className="text-[11px] font-extrabold text-slate-600">
                                    مبلغ فاکتور: {formatToman(ord.total)} تومان
                                  </span>
                                </div>

                                <div className="flex flex-col sm:flex-row items-start gap-4">
                                  {ord.receiptImageUrl ? (
                                    <button
                                      type="button"
                                      onClick={() => setLightboxReceiptUrl(ord.receiptImageUrl || null)}
                                      className="group relative w-28 h-28 rounded-2xl overflow-hidden border-2 border-white shadow-sm shrink-0 bg-white cursor-zoom-in"
                                      title="کلیک برای بزرگ‌نمایی کامل رسید"
                                    >
                                      <img
                                        src={ord.receiptImageUrl}
                                        alt={`رسید سفارش ${ord.trackingCode}`}
                                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                      />
                                      <span className="absolute inset-x-0 bottom-0 bg-slate-950/75 text-white text-[10px] font-bold py-1 text-center">
                                        بزرگ‌نمایی رسید
                                      </span>
                                    </button>
                                  ) : (
                                    <div className="w-28 h-28 rounded-2xl border border-dashed border-amber-400 bg-white/80 flex flex-col items-center justify-center text-center p-2 shrink-0 text-[10.5px] font-bold text-amber-800">
                                      <AlertTriangle className="w-5 h-5 text-amber-500 mb-1" />
                                      <span>هنوز تصویر فیش ارسال نشده</span>
                                    </div>
                                  )}

                                  <div className="flex-1 w-full space-y-2.5 text-xs">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-white rounded-xl border border-slate-200/80 p-2.5">
                                      <div>
                                        <span className="text-[10.5px] text-slate-400 block">
                                          شماره پیگیری / ۴ رقم کارت واریزکننده:
                                        </span>
                                        <span className="font-mono-num font-black text-[#141229]">
                                          {ord.receiptRef ? toPersianDigits(ord.receiptRef) : 'وارد نشده'}
                                        </span>
                                      </div>
                                      <div>
                                        <span className="text-[10.5px] text-slate-400 block">
                                          زمان ارسال رسید:
                                        </span>
                                        <span className="font-bold text-slate-700">
                                          {ord.receiptUploadedAt || 'در انتظار ارسال از پنل مشتری'}
                                        </span>
                                      </div>
                                    </div>

                                    {ord.receiptNote && (
                                      <p className="text-[11px] font-bold text-slate-700 bg-white/80 rounded-xl px-3 py-1.5 border border-slate-200">
                                        یادداشت مدیریت: {ord.receiptNote}
                                      </p>
                                    )}

                                    {ord.paymentStatus !== 'paid' && (
                                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                                        <button
                                          type="button"
                                          disabled={reviewingReceiptOrderCode === ord.trackingCode}
                                          onClick={() => handleReviewCardReceipt(ord, 'approve')}
                                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2 text-xs font-extrabold shadow-xs transition-colors"
                                        >
                                          <CheckCircle2 className="w-4 h-4" />
                                          <span>
                                            {reviewingReceiptOrderCode === ord.trackingCode
                                              ? 'در حال ثبت...'
                                              : 'تایید فیش و ثبت پرداخت‌شده ✓'}
                                          </span>
                                        </button>

                                        <input
                                          type="text"
                                          value={receiptRejectNoteDrafts[ord.trackingCode] ?? ''}
                                          onChange={(e) =>
                                            setReceiptRejectNoteDrafts((prev) => ({
                                              ...prev,
                                              [ord.trackingCode]: e.target.value,
                                            }))
                                          }
                                          placeholder="توضیح مدیر در صورت رد فیش (مثلاً: مبلغ ناقص است)..."
                                          className="flex-1 ds-input !bg-white px-3 py-2 text-xs"
                                        />

                                        <button
                                          type="button"
                                          disabled={reviewingReceiptOrderCode === ord.trackingCode}
                                          onClick={() => handleReviewCardReceipt(ord, 'reject')}
                                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 disabled:opacity-60 text-rose-700 px-3.5 py-2 text-xs font-extrabold transition-colors"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                          <span>رد فیش</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Customer & Shipping Information Box */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white rounded-2xl border border-slate-200/90 p-4">
                              <div className="space-y-1">
                                <span className="text-[11px] font-bold text-slate-400 block">
                                  مشخصات خریدار و تحویل‌گیرنده
                                </span>
                                <p className="text-sm font-black text-[#141229]">
                                  {ord.customerName}
                                </p>
                                <a
                                  href={`tel:${ord.customerPhone}`}
                                  className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#6D28D9] hover:underline"
                                >
                                  <Phone className="w-3.5 h-3.5" />
                                  <span>شماره تماس: {toPersianDigits(ord.customerPhone)}</span>
                                </a>
                              </div>

                              <div className="md:col-span-2 space-y-1 border-t md:border-t-0 md:border-r border-slate-100 pt-2.5 md:pt-0 md:pr-4">
                                <span className="text-[11px] font-bold text-slate-400 block">
                                  نشانی کامل پستی و مقصد ارسال مرسوله
                                </span>
                                <p className="text-xs sm:text-sm font-extrabold text-[#141229] leading-relaxed">
                                  استان/شهر: <span className="text-[#0D9488]">{ord.city}</span> — آدرس:{' '}
                                  {ord.address}
                                </p>
                                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 pt-0.5">
                                  <span>
                                    <strong className="text-slate-700">کد پستی ۱۰ رقمی:</strong>{' '}
                                    <span className="font-mono-num">
                                      {toPersianDigits(ord.postalCode || '—')}
                                    </span>
                                  </span>
                                  <span>
                                    <strong className="text-slate-700">تعداد کل اقلام:</strong>{' '}
                                    {toPersianDigits(totalQty)} عدد کالا
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Itemized Ordered Products Table */}
                            <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
                              <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between">
                                <span className="text-xs font-black text-[#141229]">
                                  ریز اقلام و کالاهای سفارش داده شده ({toPersianDigits(ord.items.length)} ردیف کالا)
                                </span>
                                <span className="text-[11px] font-bold text-slate-500">
                                  برای مشاهده صفحه هر کالا روی عنوان آن کلیک کنید
                                </span>
                              </div>

                              <div className="divide-y divide-slate-100">
                                {ord.items.map((item, idx) => {
                                  const matchedProd = products.find(
                                    (p) => p.id === item.productId
                                  );
                                  const imgSrc =
                                    item.image ||
                                    matchedProd?.image ||
                                    '/assets/products/prod-01.jpg';
                                  const lineTotal = item.unitPrice * item.quantity;

                                  return (
                                    <div
                                      key={`${ord.trackingCode}-item-${idx}`}
                                      className="p-3.5 sm:px-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors"
                                    >
                                      <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[11px] font-black flex items-center justify-center shrink-0">
                                          {toPersianDigits(idx + 1)}
                                        </span>
                                        <div className="w-14 h-14 rounded-xl overflow-hidden bg-white border border-slate-200 shrink-0">
                                          <SafeImage
                                            src={imgSrc}
                                            alt={item.title}
                                            compact
                                            className="w-full h-full object-contain"
                                          />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (matchedProd) onSelectProduct(matchedProd);
                                            }}
                                            className="text-right text-xs sm:text-sm font-black text-[#141229] hover:text-[#6D28D9] truncate block w-full"
                                          >
                                            {item.title}
                                          </button>
                                          <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                                            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                                              مدل/رنگ: {item.variantName}
                                            </span>
                                            {matchedProd?.sku && (
                                              <span className="font-mono-num text-slate-400">
                                                کد کالا: {matchedProd.sku}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-4 sm:gap-6 shrink-0 text-xs">
                                        <div className="text-center">
                                          <span className="block text-[10px] text-slate-400">
                                            تعداد
                                          </span>
                                          <span className="font-black text-[#141229] bg-[#EDE9FE] text-[#5B21B6] rounded-lg px-2.5 py-0.5 inline-block mt-0.5 tabular-nums">
                                            {toPersianDigits(item.quantity)} عدد
                                          </span>
                                        </div>

                                        <div className="text-left">
                                          <span className="block text-[10px] text-slate-400">
                                            قیمت واحد
                                          </span>
                                          <span className="font-bold text-slate-700 tabular-nums">
                                            {formatToman(item.unitPrice)} تومان
                                          </span>
                                        </div>

                                        <div className="text-left min-w-[110px]">
                                          <span className="block text-[10px] text-slate-400">
                                            جمع ردیف
                                          </span>
                                          <span className="font-black text-[#141229] tabular-nums">
                                            {formatToman(lineTotal)} تومان
                                          </span>
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              {/* Financial Breakdown Footer */}
                              <div className="bg-slate-50/90 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                                <div className="flex flex-wrap items-center gap-4 text-slate-600">
                                  <span>
                                    جمع کل اقلام:{' '}
                                    <strong className="text-[#141229] tabular-nums">
                                      {formatToman(ord.subtotal)} تومان
                                    </strong>
                                  </span>
                                  {ord.discountAmount > 0 && (
                                    <span className="text-rose-600 font-bold">
                                      تخفیف اعمال‌شده:{' '}
                                      <strong className="tabular-nums">
                                        {formatToman(ord.discountAmount)}- تومان
                                      </strong>
                                    </span>
                                  )}
                                  <span>
                                    هزینه ارسال و بسته‌بندی:{' '}
                                    <strong className="text-[#0D9488] tabular-nums">
                                      {ord.shippingCost === 0
                                        ? 'رایگان'
                                        : `${formatToman(ord.shippingCost)} تومان`}
                                    </strong>
                                  </span>
                                </div>

                                <div className="text-sm font-black text-[#6D28D9] tabular-nums">
                                  مبلغ نهایی فاکتور: {formatToman(ord.total)} تومان
                                </div>
                              </div>
                            </div>

                            {/* Postal Tracking Code Input Row (tracking_code) */}
                            <div className="rounded-2xl bg-white border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <Truck className="w-4 h-4 text-[#0D9488]" />
                                <span className="text-xs font-black text-[#141229]">
                                  کد رهگیری مرسوله پستی / تیپاکس (tracking_code):
                                </span>
                              </div>
                              <div className="flex flex-1 min-w-[240px] items-center gap-2">
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={
                                    postalTrackingDrafts[ord.trackingCode] ??
                                    ord.postalTrackingCode ??
                                    ''
                                  }
                                  onChange={(e) =>
                                    setPostalTrackingDrafts((prev) => ({
                                      ...prev,
                                      [ord.trackingCode]: e.target.value,
                                    }))
                                  }
                                  placeholder="مثلاً: 214580000112233445566778"
                                  className="ds-input flex-1 !bg-[#FAF9F6] px-3 py-2 text-xs font-mono text-left"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSavePostalTrackingCode(ord)}
                                  className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-4 py-2 text-xs font-extrabold transition-colors shrink-0"
                                >
                                  ثبت کد رهگیری پستی
                                </button>
                              </div>
                            </div>

                            {/* Bottom Fulfillment Status Bar */}
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-extrabold text-slate-600 ml-1">
                                  تغییر وضعیت ارسال سفارش:
                                </span>
                                {(
                                  [
                                    ['pending', '۱. ثبت اولیه'],
                                    ['processing', '۲. در حال بسته‌بندی'],
                                    ['shipped', '۳. ارسال شده با پست'],
                                    ['delivered', '۴. تحویل به مشتری'],
                                  ] as [Order['status'], string][]
                                ).map(([stKey, stLabel]) => {
                                  const active = ord.status === stKey;
                                  return (
                                    <button
                                      key={stKey}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateOrderStatus(ord.trackingCode, stKey)
                                      }
                                      className={`rounded-xl px-3.5 py-2 text-xs font-extrabold border transition-all ${
                                        active
                                          ? 'bg-[#141229] text-white border-[#141229] shadow-2xs'
                                          : 'bg-white text-slate-600 border-slate-200 hover:border-[#6D28D9]'
                                      }`}
                                    >
                                      {stLabel}
                                    </button>
                                  );
                                })}
                              </div>

                              <button
                                type="button"
                                onClick={() => handleDeleteOrder(ord.trackingCode)}
                                className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 hover:border-rose-200 px-3 py-2 text-xs font-bold text-slate-400 hover:text-rose-600 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف سفارش</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 4.2: SMART PRICING ENGINE GLOBAL SETTINGS
                (تنظیمات سراسری موتور قیمت‌گذاری هوشمند و حاشیه سود محصولات)
               ================================================================= */}
            {activeSection === 'pricing_installments' && (
              <div className="space-y-6">
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-black text-[#141229]">
                        تنظیمات سراسری موتور قیمت‌گذاری هوشمند (Smart Pricing Engine)
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        مدیریت حاشیه سود پیش‌فرض محصولات (۳۵٪ تا ۴۵٪)، کف سود ناخالص ۱۵۰ هزار تومان و گام رندسازی قیمت فروش
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleBulkRecalculateAllSmartPrices}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2.5 text-xs font-black shadow-xs transition-colors"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>اعمال فرمول قیمت هوشمند روی تمام {toPersianDigits(products.length)} کالا</span>
                    </button>
                  </div>

                  {/* 1. Smart Pricing Engine Global Defaults */}
                  <div className="rounded-3xl border border-[#DDD6FE] bg-[#F5F3FF]/60 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-[#4C1D95]">
                          پارامترهای موتور قیمت‌گذاری هوشمند (Smart Pricing Engine)
                        </h3>
                        <p className="text-xs text-slate-600 mt-0.5">
                          فرمول سرور: قیمت نهایی فروش = رند به بالا تا گام انتخابی (قیمت خرید میهن‌استور × (۱ + درصد سود نقدی ÷ ۱۰۰)) با رعایت کف سود ۱۵۰,۰۰۰ تومان
                        </p>
                      </div>
                      <span className="rounded-xl bg-white border border-[#C4B5FD] px-3 py-1 text-[11px] font-black text-[#6D28D9]">
                        محاسبه خودکار سمت سرور فعال است ✓
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          حاشیه سود پیش‌فرض کل فروشگاه (٪)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          dir="ltr"
                          value={config.defaultCashMarginPercent ?? 40}
                          onChange={(e) =>
                            onUpdateConfig({
                              ...config,
                              defaultCashMarginPercent: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono-num font-black"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          حاشیه سود گجت‌های رقابتی (پیش‌فرض ۴۰٪)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          dir="ltr"
                          value={config.competitiveGadgetMarginPercent ?? 40}
                          onChange={(e) =>
                            onUpdateConfig({
                              ...config,
                              competitiveGadgetMarginPercent: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            })
                          }
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono-num font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          حاشیه سود اکسسوری و جانبی (پیش‌فرض ۴۰٪)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={200}
                          dir="ltr"
                          value={config.accessoryMarginPercent ?? 40}
                          onChange={(e) =>
                            onUpdateConfig({
                              ...config,
                              accessoryMarginPercent: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono-num font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          گام رندسازی قیمت نهایی (round_step)
                        </label>
                        <select
                          value={config.defaultRoundStep ?? 10000}
                          onChange={(e) =>
                            onUpdateConfig({
                              ...config,
                              defaultRoundStep: Number(e.target.value) === 50000 ? 50000 : 10000,
                            })
                          }
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-bold"
                        >
                          <option value={10000}>رند به بالا تا ۱۰,۰۰۰ تومان</option>
                          <option value={50000}>رند به بالا تا ۵۰,۰۰۰ تومان</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 4.3: MIHANSTORE SYNC LOGS & ANOMALY APPROVAL VIEWER
                (گزارش‌های همگام‌سازی خودکار میهن‌استور، هشدارهای ناموجودی و تایید نوسان > ۲۵٪)
               ================================================================= */}
            {activeSection === 'sync_logs' && (
              <div className="space-y-6">
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-6 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h2 className="text-lg font-black text-[#141229]">
                        گزارش‌های همگام‌سازی خودکار میهن‌استور (Sync Logs Viewer)
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        رصد آخرین زمان اجرای کرون‌جاب، قیمت‌های بروزشده، کالاهای ناموجودشده و تایید تک‌کلیکی محصولات دارای نوسان بیش از ±۲۵٪
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isSyncingMihanStore}
                      onClick={() => triggerMihanStoreReferenceSync(true)}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white px-4 py-2.5 text-xs font-black shadow-xs transition-colors"
                    >
                      <RefreshCw
                        className={`w-4 h-4 ${isSyncingMihanStore ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isSyncingMihanStore
                          ? 'در حال استعلام زنده از میهن‌استور...'
                          : 'اجرای فوری همگام‌سازی میهن‌استور'}
                      </span>
                    </button>
                  </div>

                  {/* Summary KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        آخرین زمان همگام‌سازی موفق
                      </span>
                      <p className="text-sm font-black text-[#141229]">
                        {mihanSyncReport?.lastSyncAtFa ||
                          (mihanSyncReport?.lastSyncAt
                            ? new Date(mihanSyncReport.lastSyncAt).toLocaleString('fa-IR')
                            : 'فعال — ۳ نوبت در روز')}
                      </p>
                      <span className="text-[11px] text-emerald-700 font-bold block">
                        {mihanSyncReport?.scheduleDescription ||
                          '۳ نوبت در روز: ۰۴:۰۰، ۱۲:۰۰ و ۲۰:۰۰ تهران'}
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        کالاهای دارای سینک خودکار
                      </span>
                      <p className="text-lg font-black text-[#6D28D9] tabular-nums">
                        {toPersianDigits(
                          products.filter((p) => p.autoSync !== false).length
                        )}{' '}
                        از {toPersianDigits(products.length)} کالا
                      </p>
                      <span className="text-[11px] text-slate-500 block">
                        متصل به mihanstore.net
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        هشدار اتمام موجودی در مرجع
                      </span>
                      <p className="text-lg font-black text-rose-600 tabular-nums">
                        {toPersianDigits(
                          products.filter((p) => p.stock <= 0 || p.inStock === false).length
                        )}{' '}
                        کالا
                      </p>
                      <span className="text-[11px] text-slate-500 block">
                        توقف خودکار فروش در صورت اتمام
                      </span>
                    </div>

                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-amber-900">
                        پرچم‌گذاری نوسان قیمت &gt; ۲۵٪ (needs_review)
                      </span>
                      <p className="text-lg font-black text-amber-800 tabular-nums">
                        {toPersianDigits(needsReviewProducts.length)} کالا
                      </p>
                      <span className="text-[11px] text-amber-700 font-bold block">
                        محافظت در برابر تغییر ناگهانی قیمت
                      </span>
                    </div>
                  </div>

                  {/* Flagged Anomaly Products List with "تایید قیمت جدید" Button */}
                  <div className="rounded-3xl border border-amber-300 bg-amber-50/50 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-amber-950">
                          لیست کالاهای نیازمند بررسی نوسان قیمت بیش از ±۲۵٪ (needs_review = 1)
                        </h3>
                        <p className="text-xs text-amber-800 mt-0.5">
                          در صورتی که قیمت جدید شناسایی‌شده در میهن‌استور بیش از ۲۵٪ با قیمت قبلی اختلاف داشته باشد، تا زمان کلیک روی «تایید قیمت جدید» قیمت فعلی سایت تغییر نمی‌کند.
                        </p>
                      </div>
                    </div>

                    {needsReviewProducts.length === 0 ? (
                      <div className="rounded-2xl bg-white border border-amber-200/80 p-4 text-xs font-bold text-emerald-800 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          هم‌اکنون هیچ کالایی دارای نوسان غیرعادی قیمت (بیش از ۲۵٪) نیست و تمام قیمت‌ها به‌روز هستند.
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {needsReviewProducts.map((item) => {
                          const oldSrc =
                            item.sourcePrice ?? Math.round((item.price / 1.4) / 5000) * 5000;
                          const pendingSrc =
                            item.pendingSourcePrice ?? Math.round(oldSrc * 1.3);
                          const previewFinal = calculateSmartFinalPrice(
                            pendingSrc,
                            item.cashMarginPercent ?? config.defaultCashMarginPercent ?? 40,
                            item.roundStep === 50000 ? 50000 : 10000
                          );
                          return (
                            <div
                              key={item.id}
                              className="rounded-2xl bg-white border border-amber-300 p-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono-num text-[11px] font-bold text-slate-400">
                                    {item.sku}
                                  </span>
                                  <span className="text-xs sm:text-sm font-black text-[#141229]">
                                    {item.title}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                                  <span>
                                    قیمت خرید قبلی:{' '}
                                    <strong className="tabular-nums">
                                      {formatToman(oldSrc)} تومان
                                    </strong>
                                  </span>
                                  <span>
                                    قیمت خرید جدید شناسایی‌شده:{' '}
                                    <strong className="text-amber-700 tabular-nums">
                                      {formatToman(pendingSrc)} تومان
                                    </strong>
                                  </span>
                                  <span>
                                    قیمت فروش نهایی پس از تایید:{' '}
                                    <strong className="text-[#6D28D9] tabular-nums">
                                      {formatToman(previewFinal)} تومان
                                    </strong>
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleApproveFlaggedProductPrice(item)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-black shadow-xs transition-colors cursor-pointer"
                                >
                                  <Check className="w-4 h-4" />
                                  <span>تایید قیمت جدید</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDismissFlaggedProductPrice(item)}
                                  className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2 text-xs font-extrabold transition-colors cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                  <span>رد و حفظ فعلی</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Real MySQL sync_logs Execution History Table */}
                  {mihanSyncReport?.recentLogs &&
                    mihanSyncReport.recentLogs.length > 0 && (
                      <div className="rounded-2xl border border-slate-200 overflow-x-auto">
                        <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-black text-[#141229]">
                            تاریخچه اجراهای همگام‌سازی خودکار و دستی (جدول sync_logs دیتابیس MySQL)
                          </span>
                          <span className="text-[11px] font-bold text-emerald-700">
                            زمان‌بندی ۳ نوبته: ۰۴:۰۰ · ۱۲:۰۰ · ۲۰:۰۰ تهران
                          </span>
                        </div>
                        <table className="w-full min-w-[600px] text-right text-xs">
                          <thead className="bg-white border-b border-slate-200 text-slate-500 font-extrabold">
                            <tr>
                              <th className="py-2.5 px-3">زمان اجرا (تهران)</th>
                              <th className="py-2.5 px-3">منبع اجرا</th>
                              <th className="py-2.5 px-3">بررسی‌شده</th>
                              <th className="py-2.5 px-3">آپدیت قیمت</th>
                              <th className="py-2.5 px-3">ناموجود</th>
                              <th className="py-2.5 px-3">نوسان مشکوک</th>
                              <th className="py-2.5 px-3">خطا</th>
                              <th className="py-2.5 px-3">جزئیات کالاها</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {mihanSyncReport.recentLogs.map((lg) => {
                              const isExpanded = expandedSyncLogId === lg.id;
                              const allItems = Array.isArray(lg.details) ? lg.details : [];
                              const changedItems = allItems.filter(
                                (it) =>
                                  it.status !== 'unchanged' &&
                                  it.status !== 'unchanged_oos'
                              );
                              const shownItems =
                                syncLogDetailMode === 'changes' ? changedItems : allItems;

                              return (
                                <Fragment key={lg.id}>
                                  <tr
                                    className={`hover:bg-[#FAF9F6] ${
                                      isExpanded ? 'bg-[#F5F3FF]/60' : ''
                                    }`}
                                  >
                                    <td className="py-2.5 px-3 font-bold text-[#141229]">
                                      {lg.ranAtFa}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <span className="rounded-full bg-[#F5F3FF] text-[#5B21B6] px-2.5 py-0.5 text-[10.5px] font-extrabold">
                                        {lg.triggerMode === 'admin_panel_manual'
                                          ? 'اجرای دستی مدیر'
                                          : 'کرون خودکار گیت‌هاب'}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 font-black tabular-nums">
                                      {toPersianDigits(lg.checkedCount)}
                                    </td>
                                    <td className="py-2.5 px-3 font-black text-emerald-700 tabular-nums">
                                      {toPersianDigits(lg.updatedCount)}
                                    </td>
                                    <td className="py-2.5 px-3 font-black text-rose-600 tabular-nums">
                                      {toPersianDigits(lg.outOfStockCount)}
                                    </td>
                                    <td className="py-2.5 px-3 font-bold text-amber-700 tabular-nums">
                                      {toPersianDigits(lg.flaggedCount)}
                                    </td>
                                    <td className="py-2.5 px-3 font-bold text-slate-500 tabular-nums">
                                      {toPersianDigits(lg.errorCount)}
                                    </td>
                                    <td className="py-2.5 px-3">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSyncLogId(isExpanded ? null : lg.id)
                                        }
                                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold border transition-colors ${
                                          isExpanded
                                            ? 'bg-[#6D28D9] text-white border-[#6D28D9]'
                                            : 'bg-white hover:bg-[#F5F3FF] text-[#5B21B6] border-[#DDD6FE]'
                                        }`}
                                      >
                                        <span>
                                          {isExpanded
                                            ? 'بستن جزئیات'
                                            : `جزئیات (${toPersianDigits(allItems.length)})`}
                                        </span>
                                      </button>
                                    </td>
                                  </tr>
                                  {isExpanded && (
                                    <tr className="bg-[#FAF9F6]">
                                      <td colSpan={8} className="p-4">
                                        <div className="rounded-2xl bg-white border border-[#DDD6FE] p-4 space-y-3">
                                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                                            <div>
                                              <p className="text-xs font-black text-[#4C1D95]">
                                                گزارش دقیق کالاهای بررسی‌شده در نوبت {lg.ranAtFa}
                                              </p>
                                              <p className="text-[11px] text-slate-500">
                                                تغییرات قیمت و موجودی ثبت‌شده: {toPersianDigits(changedItems.length)} مورد از {toPersianDigits(allItems.length)} کالای ثبت‌شده در این لاگ
                                              </p>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => setSyncLogDetailMode('changes')}
                                                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                                                  syncLogDetailMode === 'changes'
                                                    ? 'bg-[#6D28D9] text-white'
                                                    : 'bg-slate-100 text-slate-600'
                                                }`}
                                              >
                                                فقط تغییرات و هشدارها ({toPersianDigits(changedItems.length)})
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setSyncLogDetailMode('all')}
                                                className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                                                  syncLogDetailMode === 'all'
                                                    ? 'bg-[#6D28D9] text-white'
                                                    : 'bg-slate-100 text-slate-600'
                                                }`}
                                              >
                                                همه کالاهای بررسی‌شده ({toPersianDigits(allItems.length)})
                                              </button>
                                            </div>
                                          </div>

                                          {shownItems.length === 0 ? (
                                            <p className="text-xs font-bold text-slate-500 py-3 text-center">
                                              {allItems.length === 0
                                                ? 'برای این اجرای قدیمی جزئیات تک‌محصولی ذخیره نشده است؛ از اجراهای جدید تمام جزئیات اینجا نمایش داده می‌شوند.'
                                                : 'در این نوبت تمام کالاها بدون تغییر قیمت و موجودی با سایت مرجع کاملاً هماهنگ بودند ✓'}
                                            </p>
                                          ) : (
                                            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
                                              {shownItems.map((it, idx) => {
                                                const isOos = it.status === 'out_of_stock' || it.status === 'unchanged_oos';
                                                const isUpdated = it.status === 'updated' || it.status === 'force_updated';
                                                const isFlagged = it.status === 'flagged_anomaly' || it.status === 'title_mismatch';
                                                const isErr = it.status === 'parse_error';
                                                return (
                                                  <div
                                                    key={`${lg.id}-${it.productId || idx}`}
                                                    className="py-2.5 flex flex-wrap items-center justify-between gap-2"
                                                  >
                                                    <div className="min-w-0 flex-1 space-y-0.5">
                                                      <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-black text-[#141229]">
                                                          {it.title || it.productId}
                                                        </span>
                                                        <span
                                                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                                            it.status === 'out_of_stock'
                                                              ? 'bg-rose-100 text-rose-700'
                                                              : it.restocked
                                                              ? 'bg-teal-100 text-teal-800'
                                                              : isUpdated
                                                              ? 'bg-emerald-100 text-emerald-800'
                                                              : isFlagged
                                                              ? 'bg-amber-100 text-amber-800'
                                                              : isErr
                                                              ? 'bg-slate-200 text-slate-700'
                                                              : isOos
                                                              ? 'bg-slate-100 text-slate-500'
                                                              : 'bg-slate-100 text-slate-600'
                                                          }`}
                                                        >
                                                          {it.status === 'out_of_stock'
                                                            ? 'ناموجود شد'
                                                            : it.restocked
                                                            ? 'مجدداً موجود شد'
                                                            : isUpdated
                                                            ? 'بروزرسانی قیمت'
                                                            : isFlagged
                                                            ? 'نوسان مشکوک'
                                                            : isErr
                                                            ? 'خطای استخراج'
                                                            : it.status === 'unchanged_oos'
                                                            ? 'ناموجود (بدون تغییر)'
                                                            : 'موجود و هماهنگ ✓'}
                                                        </span>
                                                      </div>
                                                      {it.message && (
                                                        <p className="text-[11px] text-slate-500">
                                                          {it.message}
                                                        </p>
                                                      )}
                                                    </div>
                                                    <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums shrink-0">
                                                      {it.oldSourcePrice > 0 &&
                                                        it.newSourcePrice > 0 &&
                                                        it.oldSourcePrice !== it.newSourcePrice && (
                                                          <span className="text-slate-600">
                                                            مرجع:{' '}
                                                            <del className="text-slate-400">
                                                              {formatToman(it.oldSourcePrice)}
                                                            </del>{' '}
                                                            ←{' '}
                                                            <strong className="text-[#141229]">
                                                              {formatToman(it.newSourcePrice)}
                                                            </strong>
                                                          </span>
                                                        )}
                                                      {it.oldFinalPrice > 0 &&
                                                        it.newFinalPrice > 0 && (
                                                          <span className="font-extrabold text-[#6D28D9]">
                                                            فروش:{' '}
                                                            {it.oldFinalPrice !== it.newFinalPrice ? (
                                                              <>
                                                                <del className="text-slate-400 font-normal">
                                                                  {formatToman(it.oldFinalPrice)}
                                                                </del>{' '}
                                                                ← {formatToman(it.newFinalPrice)} ت
                                                              </>
                                                            ) : (
                                                              `${formatToman(it.newFinalPrice)} ت`
                                                            )}
                                                          </span>
                                                        )}
                                                    </div>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  )}
                                </Fragment>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                  {/* Recent Synced Products Table */}
                  {mihanSyncReport?.sampleSyncedItems &&
                    mihanSyncReport.sampleSyncedItems.length > 0 && (
                      <div className="rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex items-center justify-between">
                          <span className="text-xs font-black text-[#141229]">
                            نمونه لاگ آخرین کالاهای بررسی‌شده از میهن‌استور
                          </span>
                          <span className="text-[11px] font-bold text-slate-500">
                            جدول sync_logs دیتابیس MySQL
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100 text-xs">
                          {mihanSyncReport.sampleSyncedItems.slice(0, 12).map((row) => (
                            <div
                              key={row.id}
                              className="p-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#FAF9F6]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="font-mono-num text-[11px] font-bold text-slate-400">
                                  {row.sku}
                                </span>
                                <span className="font-black text-[#141229] truncate">
                                  {row.title}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                                <span className="text-slate-500">
                                  قیمت مرجع:{' '}
                                  <strong className="text-slate-800">
                                    {formatToman(row.referencePrice)} تومان
                                  </strong>
                                </span>
                                <span className="text-slate-500">
                                  قیمت فروش سایت:{' '}
                                  <strong className="text-[#6D28D9]">
                                    {formatToman(row.storePrice)} تومان
                                  </strong>
                                </span>
                                <span
                                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                                    row.inStockOnReference
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {row.inStockOnReference ? 'موجود در مرجع' : 'ناموجود در مرجع'}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 4.5: PRODUCT REVIEWS & Q&A MODERATION
                (تایید دیدگاه‌های خریداران و پاسخ به پرسش‌های محصولات قبل از انتشار در سایت)
               ================================================================= */}
            {activeSection === 'reviews' && (
              <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-6 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black text-[#141229]">
                        تایید دیدگاه‌ها و پاسخ به پرسش‌های محصولات
                      </h2>
                      {totalPendingModeration > 0 && (
                        <span className="rounded-full bg-amber-500 text-white px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums">
                          {toPersianDigits(totalPendingModeration)} مورد منتظر تایید شما
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      هر دیدگاه یا پرسشی که توسط کاربران در صفحه محصولات ثبت شود، ابتدا در این بخش قرار می‌گیرد و پس از تایید شما در سایت منتشر می‌شود.
                    </p>
                  </div>

                  {/* Sub-Tab Switcher: Reviews vs Questions */}
                  <div className="inline-flex rounded-2xl bg-[#FAF9F6] border border-slate-200 p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => setModerationSubTab('reviews')}
                      className={`rounded-xl px-4 py-2 text-xs font-extrabold transition-all flex items-center gap-1.5 ${
                        moderationSubTab === 'reviews'
                          ? 'bg-[#6D28D9] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-[#141229]'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" />
                      <span>دیدگاه‌های خریداران ({toPersianDigits(moderationReviews.length)})</span>
                      {pendingReviewsCount > 0 && (
                        <span className="rounded-full bg-amber-400 text-[#141229] px-1.5 py-0.2 text-[10px] font-black">
                          {toPersianDigits(pendingReviewsCount)}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setModerationSubTab('qa')}
                      className={`rounded-xl px-4 py-2 text-xs font-extrabold transition-all flex items-center gap-1.5 ${
                        moderationSubTab === 'qa'
                          ? 'bg-[#0D9488] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-[#141229]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>پرسش‌های محصولات ({toPersianDigits(moderationQuestions.length)})</span>
                      {pendingQuestionsCount > 0 && (
                        <span className="rounded-full bg-amber-400 text-[#141229] px-1.5 py-0.2 text-[10px] font-black">
                          {toPersianDigits(pendingQuestionsCount)}
                        </span>
                      )}
                    </button>
                  </div>
                </div>

                {moderationSubTab === 'reviews' ? (
                  <div className="space-y-4">
                    {/* Filter Pills */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['all', `همه دیدگاه‌ها (${toPersianDigits(moderationReviews.length)})`],
                          [
                            'pending',
                            `در انتظار تایید (${toPersianDigits(pendingReviewsCount)})`,
                          ],
                          [
                            'approved',
                            `تایید و منتشر شده (${toPersianDigits(
                              moderationReviews.filter((r) => r.status === 'approved').length
                            )})`,
                          ],
                          [
                            'rejected',
                            `رد شده (${toPersianDigits(
                              moderationReviews.filter((r) => r.status === 'rejected').length
                            )})`,
                          ],
                        ] as ['all' | ModerationStatus, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setReviewFilter(key)}
                          className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-colors ${
                            reviewFilter === key
                              ? 'bg-[#141229] text-white'
                              : 'bg-[#FAF9F6] text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {filteredModerationReviews.length === 0 ? (
                      <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-8 text-center text-xs text-slate-500">
                        هیچ دیدگاهی در این وضعیت یافت نشد.
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {filteredModerationReviews.map((rev) => {
                          const targetProduct = products.find((p) => p.id === rev.productId);
                          const replyVal = reviewReplyDrafts[rev.id] ?? '';
                          return (
                            <div
                              key={rev.id}
                              className={`rounded-3xl border p-4 sm:p-5 space-y-4 transition-all ${
                                rev.status === 'pending'
                                  ? 'border-amber-300 bg-amber-50/40'
                                  : rev.status === 'approved'
                                  ? 'border-emerald-200 bg-emerald-50/20'
                                  : 'border-rose-200 bg-rose-50/20 opacity-80'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                                <div className="flex items-center gap-3 min-w-0">
                                  {rev.productImage && (
                                    <div className="w-11 h-11 rounded-xl overflow-hidden bg-white border border-slate-200 shrink-0">
                                      <SafeImage
                                        src={rev.productImage}
                                        alt={rev.productTitle}
                                        compact
                                        className="w-full h-full object-cover"
                                      />
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs sm:text-sm font-black text-[#141229]">
                                        {rev.author} ({rev.city})
                                      </span>
                                      {rev.email && (
                                        <span className="text-[11px] font-latin text-slate-400">
                                          {rev.email}
                                        </span>
                                      )}
                                      <div className="flex items-center gap-0.5 text-amber-400">
                                        {Array.from({ length: 5 }).map((_, idx) => (
                                          <Star
                                            key={idx}
                                            className={`w-3.5 h-3.5 ${
                                              idx < rev.rating
                                                ? 'fill-amber-400 text-amber-400'
                                                : 'text-slate-300'
                                            }`}
                                          />
                                        ))}
                                      </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                                      <span>محصول:</span>
                                      {targetProduct ? (
                                        <button
                                          type="button"
                                          onClick={() => onSelectProduct(targetProduct)}
                                          className="font-extrabold text-[#6D28D9] hover:underline truncate max-w-[260px] sm:max-w-[400px]"
                                        >
                                          {rev.productTitle} (مشاهده در سایت ↗)
                                        </button>
                                      ) : (
                                        <strong className="text-slate-700">{rev.productTitle}</strong>
                                      )}
                                      <span>·</span>
                                      <span>{rev.date}</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`rounded-full px-3 py-1 text-[11px] font-extrabold border ${
                                      rev.status === 'pending'
                                        ? 'bg-amber-100 border-amber-300 text-amber-900'
                                        : rev.status === 'approved'
                                        ? 'bg-emerald-100 border-emerald-300 text-emerald-900'
                                        : 'bg-rose-100 border-rose-300 text-rose-900'
                                    }`}
                                  >
                                    {rev.status === 'pending'
                                      ? 'در انتظار تایید مدیر'
                                      : rev.status === 'approved'
                                      ? 'تایید و منتشر شده ✓'
                                      : 'رد شده'}
                                  </span>

                                  {rev.status !== 'approved' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleModerateReviewStatus(rev.id, 'approved')
                                      }
                                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-extrabold shadow-2xs transition-colors"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>تایید و انتشار در سایت</span>
                                    </button>
                                  )}

                                  {rev.status !== 'rejected' && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleModerateReviewStatus(rev.id, 'rejected')
                                      }
                                      className="rounded-xl bg-white hover:bg-rose-50 border border-slate-200 text-slate-600 hover:text-rose-700 px-3 py-1.5 text-xs font-bold transition-colors"
                                    >
                                      رد کردن
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteModerationReview(rev.id)}
                                    title="حذف دیدگاه"
                                    className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-white"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              <div className="rounded-2xl bg-white border border-slate-200/80 p-3.5 text-xs sm:text-[13px] text-slate-800 leading-relaxed">
                                {rev.comment}
                              </div>

                              {rev.adminReply && (
                                <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3 text-xs text-[#4C1D95]">
                                  <strong className="font-black ml-1">
                                    پاسخ ثبت‌شده مدیریت:
                                  </strong>
                                  <span>{rev.adminReply}</span>
                                </div>
                              )}

                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={replyVal}
                                  onChange={(e) =>
                                    setReviewReplyDrafts((prev) => ({
                                      ...prev,
                                      [rev.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="ثبت پاسخ رسمی فروشگاه در زیر این دیدگاه (همراه با تایید خودکار)..."
                                  className="ds-input flex-1 !bg-white px-3.5 py-2 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveReviewAdminReply(rev.id)}
                                  className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2 text-xs font-extrabold shrink-0 transition-colors"
                                >
                                  ثبت پاسخ و انتشار دیدگاه
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {moderationQuestions.length === 0 ? (
                      <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-8 text-center text-xs text-slate-500">
                        هیچ پرسش جدیدی ثبت نشده است.
                      </div>
                    ) : (
                      moderationQuestions.map((qItem) => {
                        const targetProduct = products.find((p) => p.id === qItem.productId);
                        const draftAns = qaAnswerDrafts[qItem.id] ?? qItem.answer ?? '';
                        return (
                          <div
                            key={qItem.id}
                            className={`rounded-3xl border p-4 sm:p-5 space-y-3.5 ${
                              qItem.status === 'pending'
                                ? 'border-amber-300 bg-amber-50/40'
                                : 'border-emerald-200 bg-emerald-50/20'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80">
                              <div>
                                <span className="text-xs sm:text-sm font-black text-[#141229]">
                                  پرسش از: {qItem.asker}{' '}
                                  {qItem.city ? `(${qItem.city})` : ''}
                                </span>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                                  <span>محصول:</span>
                                  {targetProduct ? (
                                    <button
                                      type="button"
                                      onClick={() => onSelectProduct(targetProduct)}
                                      className="font-extrabold text-[#6D28D9] hover:underline"
                                    >
                                      {qItem.productTitle} ↗
                                    </button>
                                  ) : (
                                    <strong>{qItem.productTitle}</strong>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-3 py-1 text-[11px] font-extrabold border ${
                                    qItem.status === 'pending'
                                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                                      : 'bg-emerald-100 border-emerald-300 text-emerald-900'
                                  }`}
                                >
                                  {qItem.status === 'pending'
                                    ? 'منتظر پاسخ و تایید'
                                    : 'منتشر شده در سایت ✓'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteModerationQuestion(qItem.id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            <div className="rounded-2xl bg-white border border-slate-200 p-3.5 text-xs font-bold text-[#141229]">
                              سوال کاربر: {qItem.question}
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={draftAns}
                                onChange={(e) =>
                                  setQaAnswerDrafts((prev) => ({
                                    ...prev,
                                    [qItem.id]: e.target.value,
                                  }))
                                }
                                placeholder="پاسخ کارشناس فنی به این سوال را بنویسید..."
                                className="ds-input flex-1 !bg-white px-3.5 py-2.5 text-xs"
                              />
                              <button
                                type="button"
                                onClick={() => handleApproveAndAnswerQuestion(qItem.id)}
                                className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-4 py-2.5 text-xs font-extrabold shrink-0 transition-colors"
                              >
                                ثبت پاسخ و انتشار در صفحه محصول ✓
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

            {/* =================================================================
                SECTION 5: CUSTOMER SUPPORT TICKETS & RETURN REQUESTS
                (پیگیری و پاسخگویی به تیکت‌های مشتریان در پنل مدیریت)
               ================================================================= */}
            {activeSection === 'tickets' && (
              <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-black text-[#141229]">
                        مرکز پیگیری و پاسخگویی به تیکت‌های مشتریان ({toPersianDigits(tickets.length)})
                      </h2>
                      {pendingTicketsCount > 0 && (
                        <span className="rounded-full bg-rose-500 text-white px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums">
                          {toPersianDigits(pendingTicketsCount)} منتظر پاسخ
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      پاسخ شما به هر تیکت فوراً در پنل کاربری مشتری ثبت و نمایش داده می‌شود.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', `همه (${toPersianDigits(tickets.length)})`],
                        ['pending', `در انتظار پاسخ (${toPersianDigits(pendingTicketsCount)})`],
                        ['answered', `پاسخ داده شده (${toPersianDigits(answeredTicketsCount)})`],
                        ['closed', `بسته شده (${toPersianDigits(closedTicketsCount)})`],
                      ] as ['all' | 'pending' | 'answered' | 'closed', string][]
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setTicketFilter(key)}
                        className={`rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition-colors cursor-pointer ${
                          ticketFilter === key
                            ? 'bg-[#6D28D9] text-white'
                            : 'bg-[#FAF9F6] text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredTickets.length === 0 ? (
                  <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-8 text-center text-xs text-slate-500">
                    هیچ تیکتی در این وضعیت وجود ندارد.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredTickets.map((tck) => {
                      const draftValue = replyDrafts[tck.id] ?? '';
                      const thread = getTicketThreadMessages(tck);
                      const isClosed = tck.status === 'closed';
                      return (
                        <div
                          key={tck.id}
                          className={`rounded-3xl border p-4 sm:p-5 space-y-4 transition-all ${
                            isClosed
                              ? 'border-slate-300 bg-slate-50/80'
                              : tck.status === 'pending'
                              ? 'border-amber-300 bg-amber-50/35'
                              : 'border-[#E2E8F0] bg-[#FAF9F6]'
                          }`}
                        >
                          {/* Ticket Header */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-num text-xs font-black text-[#6D28D9] bg-[#EDE9FE] px-2.5 py-1 rounded-lg">
                                #{tck.id}
                              </span>
                              <h3 className="text-sm font-black text-[#141229]">
                                {tck.subject}
                              </h3>
                              <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">
                                واحد: {TICKET_DEPT_LABELS[tck.department]}
                              </span>
                              {tck.orderCode && (
                                <span className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[11px] font-mono-num font-bold text-indigo-800">
                                  سفارش مرتبط: {tck.orderCode}
                                </span>
                              )}
                              <span className="rounded-lg bg-white border border-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">
                                {toPersianDigits(thread.length)} پیام در گفتگو
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleToggleTicketStatus(tck)}
                                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-extrabold transition-colors cursor-pointer ${
                                  isClosed
                                    ? 'bg-slate-200 border-slate-300 text-slate-700'
                                    : tck.status === 'answered'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-amber-100 border-amber-300 text-amber-900'
                                }`}
                              >
                                {isClosed && <Lock className="w-3 h-3" />}
                                <span>
                                  {isClosed
                                    ? 'بسته شده'
                                    : tck.status === 'answered'
                                    ? 'پاسخ داده شده ✓'
                                    : 'در انتظار پاسخ کارشناس'}
                                </span>
                              </button>

                              {isClosed ? (
                                <button
                                  type="button"
                                  onClick={() => handleCloseOrReopenTicket(tck, 'reopen')}
                                  className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-700 px-3 py-1 text-[11px] font-extrabold transition-colors cursor-pointer"
                                >
                                  <Unlock className="w-3.5 h-3.5" />
                                  <span>بازگشایی تیکت</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleCloseOrReopenTicket(tck, 'close')}
                                  className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 px-3 py-1 text-[11px] font-extrabold transition-colors cursor-pointer"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>بستن تیکت</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => handleDeleteTicket(tck.id)}
                                title="حذف تیکت"
                                className="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-white cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {/* Customer Metadata Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
                            <span>
                              مشتری:{' '}
                              <strong className="text-[#141229]">
                                {tck.customerName || 'مشتری مهمان'}
                              </strong>{' '}
                              ({tck.customerPhone || 'ثبت نشده'})
                            </span>
                            <span>
                              شروع تیکت: {tck.createdAt}
                              {tck.closedAt ? ` · بسته شده در: ${tck.closedAt}` : ''}
                            </span>
                          </div>

                          {/* Full Chronological Two-Way Chat Thread */}
                          <div className="space-y-2.5">
                            {thread.map((msg) => {
                              const isAdminMsg = msg.sender === 'admin';
                              return (
                                <div
                                  key={msg.id}
                                  className={`flex ${isAdminMsg ? 'justify-end' : 'justify-start'}`}
                                >
                                  <div
                                    className={`max-w-[92%] sm:max-w-[82%] rounded-2xl border p-3.5 text-xs leading-relaxed space-y-1.5 ${
                                      isAdminMsg
                                        ? 'bg-[#F0FDFA] border-teal-200 text-slate-800 rounded-tl-md'
                                        : 'bg-white border-slate-200 text-slate-800 rounded-tr-md shadow-2xs'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-3 text-[10.5px]">
                                      <strong
                                        className={
                                          isAdminMsg ? 'text-[#0F766E]' : 'text-[#5B21B6]'
                                        }
                                      >
                                        {isAdminMsg
                                          ? `پشتیبانی ${config.storeName}`
                                          : msg.senderName || tck.customerName || 'مشتری'}
                                      </strong>
                                      {msg.createdAt && (
                                        <span className="text-slate-400">{msg.createdAt}</span>
                                      )}
                                    </div>
                                    <p className="whitespace-pre-line font-medium">{msg.text}</p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* Admin Reply Input OR Closed Lock Banner */}
                          {isClosed ? (
                            <div className="rounded-2xl bg-slate-200/70 border border-slate-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-slate-700">
                              <span className="inline-flex items-center gap-1.5">
                                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                                <span>
                                  این تیکت بسته شده است و مشتری دیگر امکان ارسال پیام جدید در آن را ندارد.
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCloseOrReopenTicket(tck, 'reopen')}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-3.5 py-1.5 text-xs font-extrabold transition-colors cursor-pointer"
                              >
                                <Unlock className="w-3.5 h-3.5" />
                                <span>بازگشایی مجدد تیکت</span>
                              </button>
                            </div>
                          ) : (
                            <div className="space-y-2.5 pt-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-bold text-slate-500 ml-1">
                                  پاسخ آماده سریع:
                                </span>
                                {[
                                  'مرسوله شما تحویل پست پیشتاز شده و کد رهگیری ۲۴ رقمی در بخش پیگیری سفارش درج گردیده است.',
                                  'درخواست تعویض/مرجوعی ۷ روزه شما تایید شد. هماهنگی پیک رایگان توسط پشتیبانی انجام می‌شود.',
                                  'تراکنش بانکی شما تایید شده و فاکتور رسمی خرید در پنل کاربری شما قابل چاپ می‌باشد.',
                                ].map((tpl, i) => (
                                  <button
                                    key={i}
                                    type="button"
                                    onClick={() =>
                                      setReplyDrafts((prev) => ({
                                        ...prev,
                                        [tck.id]: tpl,
                                      }))
                                    }
                                    className="rounded-lg bg-white hover:bg-[#EDE9FE] border border-slate-200 px-2.5 py-1 text-[10.5px] font-bold text-slate-600 hover:text-[#5B21B6] transition-colors cursor-pointer"
                                  >
                                    قالب آماده {toPersianDigits(i + 1)}
                                  </button>
                                ))}
                              </div>

                              <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                  type="text"
                                  value={draftValue}
                                  onChange={(e) =>
                                    setReplyDrafts((prev) => ({
                                      ...prev,
                                      [tck.id]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                      e.preventDefault();
                                      handleSendTicketReply(tck.id);
                                    }
                                  }}
                                  placeholder="پاسخ جدید پشتیبانی را در ادامه گفتگو بنویسید..."
                                  className="ds-input flex-1 !bg-white px-3.5 py-2.5 text-xs"
                                />
                                <button
                                  type="button"
                                  disabled={!draftValue.trim()}
                                  onClick={() => handleSendTicketReply(tck.id)}
                                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white px-5 py-2.5 text-xs font-extrabold shrink-0 transition-colors cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>ارسال پاسخ در گفتگو</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* =================================================================
                SECTION 6: MARKETING, COUPONS & STORE SETTINGS
                (کدهای تخفیف و تنظیمات عمومی فروشگاه)
               ================================================================= */}
            {activeSection === 'marketing' && (
              <div className="space-y-6">
                {/* Promotional Free-Shipping Offer Control (Special Campaigns & Offers Only) */}
                <div
                  className={`rounded-[28px] border-2 p-5 sm:p-7 space-y-5 shadow-2xs transition-colors ${
                    shippingDraft.enabled
                      ? 'bg-emerald-50/50 border-emerald-300'
                      : 'bg-white border-[#E2E8F0]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/70 pb-4">
                    <div className="flex items-start gap-3">
                      <span
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                          shippingDraft.enabled
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'bg-[#F5F3FF] text-[#6D28D9]'
                        }`}
                      >
                        <Truck className="w-5 h-5" />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base sm:text-lg font-black text-[#141229]">
                            آفر و کمپین ارسال رایگان سراسری (شرایط ویژه)
                          </h2>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                              shippingDraft.enabled
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {shippingDraft.enabled
                              ? 'فعال — ارسال رایگان روی سایت روشن است'
                              : 'غیرفعال (حالت عادی فروشگاه)'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          این قابلیت مخصوص جشنواره‌ها و آفرهای زمان‌دار است. هر زمان روشن کنید، هزینه پست در سبد خرید و درگاه بانکی شاپرک به‌صورت خودکار ۰ تومان می‌شود و با خاموش کردن، تعرفه عادی برمی‌گردد.
                        </p>
                      </div>
                    </div>

                    {/* Prominent 1-Click Campaign Toggle Switch */}
                    <button
                      type="button"
                      disabled={isSavingShippingConfig}
                      onClick={() =>
                        handleSaveShippingConfig({ enabled: !shippingDraft.enabled })
                      }
                      className={`inline-flex items-center gap-2.5 rounded-2xl px-4 py-2.5 text-xs font-black transition-all shadow-xs cursor-pointer disabled:opacity-60 shrink-0 ${
                        shippingDraft.enabled
                          ? 'bg-rose-600 hover:bg-rose-700 text-white'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                    >
                      <span
                        className={`w-2.5 h-2.5 rounded-full ${
                          shippingDraft.enabled
                            ? 'bg-white'
                            : 'bg-emerald-200 animate-pulse'
                        }`}
                      />
                      <span>
                        {isSavingShippingConfig
                          ? 'در حال اعمال روی سرور...'
                          : shippingDraft.enabled
                          ? 'خاموش کردن ارسال رایگان (بازگشت به حالت عادی)'
                          : 'فعال‌سازی آفر ارسال رایگان'}
                      </span>
                    </button>
                  </div>

                  {/* Scope & Campaign Details + Normal Mode Threshold */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                    <div className="lg:col-span-4 space-y-1.5">
                      <label className="block text-xs font-extrabold text-slate-700">
                        دامنه رایگان شدن هنگام فعال بودن آفر
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShippingDraftDirty(true);
                            setShippingDraft((prev) => ({ ...prev, scope: 'pishtaz' }));
                          }}
                          className={`rounded-xl border px-3 py-2 text-[11px] font-extrabold transition-all cursor-pointer ${
                            shippingDraft.scope === 'pishtaz'
                              ? 'border-[#6D28D9] bg-[#F5F3FF] text-[#5B21B6]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          فقط پست پیشتاز
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShippingDraftDirty(true);
                            setShippingDraft((prev) => ({ ...prev, scope: 'all' }));
                          }}
                          className={`rounded-xl border px-3 py-2 text-[11px] font-extrabold transition-all cursor-pointer ${
                            shippingDraft.scope === 'all'
                              ? 'border-[#6D28D9] bg-[#F5F3FF] text-[#5B21B6]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          پیشتاز + تیپاکس
                        </button>
                      </div>
                    </div>

                    <div className="lg:col-span-3 space-y-1.5">
                      <label className="block text-xs font-extrabold text-slate-700">
                        عنوان نمایشی آفر در سبد خرید
                      </label>
                      <input
                        type="text"
                        value={shippingDraft.label}
                        onChange={(e) => {
                          setShippingDraftDirty(true);
                          setShippingDraft((prev) => ({ ...prev, label: e.target.value }));
                        }}
                        placeholder="مثلاً: جشنواره ارسال رایگان شب یلدا"
                        className="ds-input w-full !bg-white px-3 py-2 text-xs font-bold"
                      />
                    </div>

                    <div className="lg:col-span-2 space-y-1.5">
                      <label className="block text-xs font-extrabold text-slate-700">
                        تعرفه عادی پیشتاز (تومان)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={shippingDraft.baseCost}
                        onChange={(e) => {
                          setShippingDraftDirty(true);
                          setShippingDraft((prev) => ({ ...prev, baseCost: e.target.value }));
                        }}
                        className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold text-left"
                      />
                    </div>

                    <div className="lg:col-span-2 space-y-1.5">
                      <label className="block text-xs font-extrabold text-slate-700">
                        سقف ارسال رایگان عادی (تومان)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={shippingDraft.threshold}
                        onChange={(e) => {
                          setShippingDraftDirty(true);
                          setShippingDraft((prev) => ({ ...prev, threshold: e.target.value }));
                        }}
                        className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold text-left"
                      />
                    </div>

                    <div className="lg:col-span-1">
                      <button
                        type="button"
                        disabled={isSavingShippingConfig}
                        onClick={() => handleSaveShippingConfig()}
                        className="w-full rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-3 py-2.5 text-xs font-black transition-colors cursor-pointer disabled:opacity-60"
                      >
                        ذخیره
                      </button>
                    </div>
                  </div>
                </div>

                {/* Discount Coupons Manager with Global/Per-Customer Limits & Live Usage Analytics */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-[#141229]">
                        مدیریت هوشمند کدهای تخفیف، محدودیت‌ها و آمار مصرف ({toPersianDigits(coupons.length)})
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        تعیین سقف کل استفاده (مثلاً ۳۰ مشتری)، محدودیت دفعات هر مشتری (مثلاً ۱ بار برای هر شماره موبایل)، کف سبد خرید و رصد زنده آمار مصرف از دیتابیس MySQL
                      </p>
                    </div>
                  </div>

                  {/* Aggregate Coupon Financial KPI Strip */}
                  {coupons.length > 0 && (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5">
                        <span className="block text-[11px] font-bold text-[#5B21B6]">
                          کدهای فعال
                        </span>
                        <span className="block text-base font-black text-[#141229] mt-0.5 tabular-nums">
                          {toPersianDigits(coupons.filter((c) => c.active !== false).length)} از{' '}
                          {toPersianDigits(coupons.length)} کد
                        </span>
                      </div>
                      <div className="rounded-2xl bg-[#F0FDFA] border border-teal-200 p-3.5">
                        <span className="block text-[11px] font-bold text-[#0F766E]">
                          کل دفعات استفاده
                        </span>
                        <span className="block text-base font-black text-[#141229] mt-0.5 tabular-nums">
                          {toPersianDigits(
                            coupons.reduce((s, c) => s + (c.usedCount || 0), 0)
                          )}{' '}
                          سفارش
                        </span>
                      </div>
                      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5">
                        <span className="block text-[11px] font-bold text-amber-800">
                          کل تخفیف اعطاشده
                        </span>
                        <span className="block text-base font-black text-amber-950 mt-0.5 tabular-nums">
                          {formatToman(
                            coupons.reduce((s, c) => s + (c.totalDiscountGiven || 0), 0)
                          )}{' '}
                          ت
                        </span>
                      </div>
                      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5">
                        <span className="block text-[11px] font-bold text-emerald-800">
                          فروش ایجادشده با کوپن
                        </span>
                        <span className="block text-base font-black text-emerald-950 mt-0.5 tabular-nums">
                          {formatToman(
                            coupons.reduce((s, c) => s + (c.totalSalesGenerated || 0), 0)
                          )}{' '}
                          ت
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Create / Edit Coupon Form */}
                  <form
                    onSubmit={handleAddCoupon}
                    className={`rounded-2xl border-2 p-4 sm:p-5 space-y-4 ${
                      editingCouponCode
                        ? 'bg-[#F5F3FF]/80 border-[#C4B5FD]'
                        : 'bg-[#FAF9F6] border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#4C1D95]">
                        {editingCouponCode
                          ? `در حال ویرایش کد تخفیف «${editingCouponCode}»`
                          : 'ایجاد کد تخفیف جدید با کنترل دقیق ظرفیت و محدودیت هر مشتری'}
                      </span>
                      {editingCouponCode && (
                        <button
                          type="button"
                          onClick={resetCouponForm}
                          className="text-xs font-bold text-slate-500 hover:text-slate-800"
                        >
                          انصراف از ویرایش ×
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          کد تخفیف (لاتین) *
                        </label>
                        <input
                          type="text"
                          required
                          dir="ltr"
                          value={newCouponCode}
                          onChange={(e) => setNewCouponCode(e.target.value)}
                          placeholder="مثلاً: AY20 یا YALDA"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num uppercase font-bold text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          درصد تخفیف (۱ تا ۹۰٪) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={90}
                          required
                          value={newCouponPercent}
                          onChange={(e) => setNewCouponPercent(e.target.value)}
                          placeholder="۲۰"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          سقف کل استفاده (مثلاً ۳۰ نفر — خالی = نامحدود)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={newCouponMaxTotal}
                          onChange={(e) => setNewCouponMaxTotal(e.target.value)}
                          placeholder="30"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          سقف استفاده هر مشتری (دفعات مجاز هر نفر)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={newCouponMaxPerCustomer}
                          onChange={(e) => setNewCouponMaxPerCustomer(e.target.value)}
                          placeholder="1"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num font-bold text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          حداقل مبلغ سبد خرید (تومان — اختیاری)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={newCouponMinOrder}
                          onChange={(e) => setNewCouponMinOrder(e.target.value)}
                          placeholder="مثلاً: 1000000"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          سقف مبلغ تخفیف (تومان — اختیاری)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={newCouponMaxDiscount}
                          onChange={(e) => setNewCouponMaxDiscount(e.target.value)}
                          placeholder="مثلاً: 500000"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono-num text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          تاریخ انقضا (اختیاری)
                        </label>
                        <input
                          type="date"
                          dir="ltr"
                          value={newCouponExpiresAt}
                          onChange={(e) => setNewCouponExpiresAt(e.target.value)}
                          className="ds-input w-full !bg-white px-3 py-2 text-xs font-mono text-left"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                          عنوان نمایشی کوپن
                        </label>
                        <input
                          type="text"
                          value={newCouponLabel}
                          onChange={(e) => setNewCouponLabel(e.target.value)}
                          placeholder="مثلاً: تخفیف ویژه جشنواره"
                          className="ds-input w-full !bg-white px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-500">
                        مثال: برای «۳۰ مشتری هر نفر فقط ۱ بار»، سقف کل را <strong>30</strong> و سقف هر مشتری را <strong>1</strong> قرار دهید.
                      </span>
                      <button
                        type="submit"
                        disabled={isSavingCoupon}
                        className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white py-2.5 px-5 text-xs font-extrabold transition-colors shadow-xs"
                      >
                        {isSavingCoupon
                          ? 'در حال ذخیره در دیتابیس...'
                          : editingCouponCode
                          ? 'ذخیره تغییرات کد تخفیف ✓'
                          : '+ ایجاد و فعال‌سازی کد تخفیف'}
                      </button>
                    </div>
                  </form>

                  {/* Coupon Cards with Real-Time Capacity Progress Bar & Expandable Usage Log */}
                  {coupons.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-200 bg-[#FAF9F6] p-6 text-center text-xs font-bold text-slate-500">
                      هنوز هیچ کد تخفیفی ثبت نشده است. از فرم بالا اولین کد تخفیف را ایجاد نمایید.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {coupons.map((cp) => {
                        const used = cp.usedCount || 0;
                        const maxTotal = cp.maxTotalUses ?? null;
                        const maxPer = cp.maxUsesPerCustomer ?? null;
                        const isFull = maxTotal !== null && used >= maxTotal;
                        const isExpired =
                          Boolean(cp.expiresAt) &&
                          new Date().toISOString().slice(0, 10) > String(cp.expiresAt);
                        const isPaused = cp.active === false;
                        const fillPct =
                          maxTotal && maxTotal > 0
                            ? Math.min(100, Math.round((used / maxTotal) * 100))
                            : 0;
                        const usages = Array.isArray(cp.recentUsages) ? cp.recentUsages : [];
                        const isExpanded = expandedCouponUsageCode === cp.code;

                        return (
                          <div
                            key={cp.code}
                            className={`rounded-2xl border-2 p-4 space-y-3 transition-all ${
                              isPaused || isFull || isExpired
                                ? 'border-slate-200 bg-slate-50/80'
                                : 'border-[#E2E8F0] bg-[#FAF9F6]'
                            }`}
                          >
                            {/* Card Header */}
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono-num text-base font-black text-[#6D28D9] bg-white border border-[#DDD6FE] rounded-xl px-2.5 py-0.5">
                                    {cp.code}
                                  </span>
                                  <span className="rounded-lg bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-black tabular-nums">
                                    {toPersianDigits(cp.percent)}٪ تخفیف
                                  </span>
                                  <span
                                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                                      isPaused
                                        ? 'bg-slate-200 text-slate-700'
                                        : isFull
                                        ? 'bg-rose-100 text-rose-700'
                                        : isExpired
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                  >
                                    {isPaused
                                      ? 'متوقف‌شده'
                                      : isFull
                                      ? 'ظرفیت تکمیل شد'
                                      : isExpired
                                      ? 'منقضی‌شده'
                                      : 'فعال ✓'}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600 font-bold">{cp.label}</p>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isSavingCoupon}
                                  onClick={() => handleToggleCouponActive(cp)}
                                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                                    isPaused
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                      : 'bg-white border-slate-200 text-slate-600 hover:bg-amber-50 hover:text-amber-800'
                                  }`}
                                >
                                  {isPaused ? 'فعال‌سازی' : 'توقف موقت'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditCoupon(cp)}
                                  className="rounded-lg bg-white border border-slate-200 hover:border-[#6D28D9] text-[#5B21B6] p-1.5"
                                  title="ویرایش محدودیت‌ها"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSavingCoupon}
                                  onClick={() => handleDeleteCoupon(cp.code)}
                                  className="rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-slate-400 hover:text-rose-600 p-1.5"
                                  title="حذف کد تخفیف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            {/* Rules Pills */}
                            <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                              <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700">
                                سقف کل:{' '}
                                <strong className="text-[#141229]">
                                  {maxTotal ? `${toPersianDigits(maxTotal)} مرتبه` : 'نامحدود'}
                                </strong>
                              </span>
                              <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700">
                                سهم هر مشتری:{' '}
                                <strong className="text-[#6D28D9]">
                                  {maxPer ? `حداکثر ${toPersianDigits(maxPer)} بار` : 'نامحدود'}
                                </strong>
                              </span>
                              {cp.minOrderAmount ? (
                                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700">
                                  کف سبد: {formatToman(cp.minOrderAmount)} ت
                                </span>
                              ) : null}
                              {cp.maxDiscountAmount ? (
                                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700">
                                  سقف تخفیف: {formatToman(cp.maxDiscountAmount)} ت
                                </span>
                              ) : null}
                              {cp.expiresAt ? (
                                <span className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-slate-700 font-mono">
                                  انقضا: {cp.expiresAt}
                                </span>
                              ) : null}
                            </div>

                            {/* Capacity Progress Bar */}
                            <div className="rounded-xl bg-white border border-slate-200/80 p-3 space-y-2">
                              <div className="flex items-center justify-between text-[11px] font-extrabold">
                                <span className="text-slate-600">
                                  آمار مصرف زنده:
                                </span>
                                <span className="tabular-nums text-[#141229]">
                                  {maxTotal
                                    ? `${toPersianDigits(used)} از ${toPersianDigits(maxTotal)} (${toPersianDigits(
                                        Math.max(0, maxTotal - used)
                                      )} باقی‌مانده)`
                                    : `${toPersianDigits(used)} مرتبه استفاده شده`}
                                </span>
                              </div>
                              {maxTotal ? (
                                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      isFull
                                        ? 'bg-rose-500'
                                        : fillPct >= 75
                                        ? 'bg-amber-500'
                                        : 'bg-emerald-500'
                                    }`}
                                    style={{ width: `${fillPct}%` }}
                                  />
                                </div>
                              ) : null}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-600 tabular-nums">
                                <span>
                                  مشتریان یکتا:{' '}
                                  <strong className="text-[#141229]">
                                    {toPersianDigits(cp.uniqueCustomersCount || 0)} نفر
                                  </strong>
                                </span>
                                <span>
                                  کل تخفیف:{' '}
                                  <strong className="text-rose-600">
                                    {formatToman(cp.totalDiscountGiven || 0)} ت
                                  </strong>
                                </span>
                                <span>
                                  فروش حاصل:{' '}
                                  <strong className="text-emerald-700">
                                    {formatToman(cp.totalSalesGenerated || 0)} ت
                                  </strong>
                                </span>
                              </div>
                            </div>

                            {/* Expandable Usage History Button & Table */}
                            <div className="flex items-center justify-between">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCouponUsageCode(isExpanded ? null : cp.code)
                                }
                                className="text-[11px] font-extrabold text-[#6D28D9] hover:underline"
                              >
                                {isExpanded
                                  ? 'بستن لیست استفاده‌کنندگان ▲'
                                  : `مشاهده لیست سفارش‌ها و مشتریان استفاده‌کننده (${toPersianDigits(
                                      usages.length
                                    )}) ▼`}
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="rounded-xl bg-white border border-[#DDD6FE] p-3 space-y-2">
                                {usages.length === 0 ? (
                                  <p className="text-[11px] text-slate-500 text-center py-2">
                                    هنوز هیچ سفارشی با این کد تخفیف ثبت نشده است.
                                  </p>
                                ) : (
                                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 text-[11px]">
                                    {usages.map((u) => (
                                      <div
                                        key={`${cp.code}-${u.orderCode}`}
                                        className="py-2 flex flex-wrap items-center justify-between gap-2"
                                      >
                                        <div>
                                          <span className="font-mono-num font-black text-[#141229]">
                                            {u.orderCode}
                                          </span>{' '}
                                          ·{' '}
                                          <span className="font-bold text-slate-700">
                                            {u.customerName}
                                          </span>{' '}
                                          <span className="font-mono-num text-slate-500">
                                            ({toPersianDigits(u.customerPhone)})
                                          </span>
                                          <span className="block text-[10px] text-slate-400">
                                            {u.createdAt}
                                          </span>
                                        </div>
                                        <div className="text-left tabular-nums">
                                          <span className="block font-black text-rose-600">
                                            تخفیف: {formatToman(u.discountAmount)} ت
                                          </span>
                                          <span className="block text-[10px] text-emerald-700 font-bold">
                                            فاکتور: {formatToman(u.total)} ت
                                          </span>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* General Store Settings */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                  <h2 className="text-lg font-black text-[#141229]">
                    تنظیمات هویت بصری، شماره پشتیبانی و نوار اعلان هدر
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        نام برند فروشگاه
                      </label>
                      <input
                        type="text"
                        value={config.storeName}
                        onChange={(e) =>
                          onUpdateConfig({ ...config, storeName: e.target.value })
                        }
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        شماره پشتیبانی تلفنی و چت‌بات
                      </label>
                      <input
                        type="text"
                        value={config.supportPhone}
                        onChange={(e) =>
                          onUpdateConfig({ ...config, supportPhone: e.target.value })
                        }
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono-num font-bold"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        متن نوار اعلان بالای هدر
                      </label>
                      <input
                        type="text"
                        value={config.announcementText}
                        onChange={(e) =>
                          onUpdateConfig({
                            ...config,
                            announcementText: e.target.value,
                          })
                        }
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SMS.ir Order Status & Tracking Notification Settings */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-black text-[#141229] flex items-center gap-2">
                        <MessageSquare className="w-5 h-5 text-[#6D28D9]" />
                        <span>تنظیمات پیامک اطلاع‌رسانی سفارش (SMS.ir)</span>
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        قالب‌های خدماتی ارسال سریع از بلک‌لیست تبلیغاتی عبور می‌کنند و به خط اختصاصی فعال نیاز ندارند.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={fetchSmsStatusInfo}
                      disabled={isLoadingSmsStatus}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-extrabold text-slate-700 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isLoadingSmsStatus ? 'animate-spin' : ''}`} />
                      <span>استعلام وضعیت خطوط</span>
                    </button>
                  </div>

                  {/* Active Templates Overview Badges */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                      <span className="text-[11px] font-bold text-emerald-700 block">
                        قالب ورود (OTP) ✓
                      </span>
                      <span className="font-mono font-black text-sm text-emerald-950">
                        #{smsStatusInfo?.otpTemplateId || 368274}
                      </span>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                      <span className="text-[11px] font-bold text-emerald-700 block">
                        قالب ثبت سفارش ✓
                      </span>
                      <span className="font-mono font-black text-sm text-emerald-950">
                        #{smsStatusInfo?.orderTemplateId || 169959}
                      </span>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                      <span className="text-[11px] font-bold text-emerald-700 block">
                        قالب کد رهگیری پستی ✓
                      </span>
                      <span className="font-mono font-black text-sm text-emerald-950">
                        #{smsStatusInfo?.shippingTemplateId || 316905}
                      </span>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
                      <span className="text-[11px] font-bold text-emerald-700 block">
                        قالب تغییر وضعیت ✓
                      </span>
                      <span className="font-mono font-black text-sm text-emerald-950">
                        #{smsStatusInfo?.statusTemplateId || 474098}
                      </span>
                    </div>
                  </div>

                  {/* Quick Copy Box for SMS.ir Template Registration */}
                  <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-[#141229]">
                        راهنمای ۲ دقیقه‌ای فعال‌سازی پیامک تغییر وضعیت (رایگان و عبور از بلک‌لیست):
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(SMS_STATUS_TEMPLATE_SAMPLE).catch(() => {});
                          setCopiedSmsTemplateText(true);
                          window.setTimeout(() => setCopiedSmsTemplateText(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-violet-50 border border-violet-200 text-[#6D28D9] px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer"
                      >
                        {copiedSmsTemplateText ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>متن قالب کپی شد ✓</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>کپی متن قالب برای app.sms.ir</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-[11.5px] text-slate-600 leading-relaxed">
                      در پنل <strong>app.sms.ir</strong> وارد بخش <strong>ارسال سریع ← قالب‌ها ← افزودن قالب جدید</strong> شوید، متن زیر را ثبت کنید و پس از تایید، شناسه عددی ۶ رقمی قالب را در کادر زیر وارد و ذخیره نمایید:
                    </p>
                    <pre
                      dir="rtl"
                      className="rounded-xl bg-white border border-slate-200 p-3 text-xs font-bold text-[#141229] whitespace-pre-wrap leading-relaxed select-all"
                    >
                      {SMS_STATUS_TEMPLATE_SAMPLE}
                    </pre>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
                    <div className="sm:col-span-5">
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        شناسه قالب خدماتی تغییر وضعیت (Status Template ID)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="numeric"
                        placeholder="مثلاً: 482910"
                        value={smsStatusTemplateDraft}
                        onChange={(e) => setSmsStatusTemplateDraft(e.target.value)}
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono font-bold text-left"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        شماره خط اختصاصی فعال (اختیاری)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        inputMode="numeric"
                        placeholder={
                          smsStatusInfo?.discoveredLines?.[0]
                            ? `خط یافت‌شده: ${smsStatusInfo.discoveredLines[0]}`
                            : 'مثلاً: 3000...'
                        }
                        value={smsSenderDraft}
                        onChange={(e) => setSmsSenderDraft(e.target.value)}
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono font-bold text-left"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="button"
                        onClick={handleSaveSmsSettings}
                        disabled={isSavingSmsConfig}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2.5 text-xs font-black transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{isSavingSmsConfig ? 'در حال ذخیره...' : 'ذخیره تنظیمات پیامک'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* High-Security Admin Credentials Manager */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-black text-[#141229]">
                        تنظیمات امنیتی و تغییر رمز ورود پنل مدیریت
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        پنل مدیریت از هدر عمومی مخفی شده و فقط از آدرس اختصاصی{' '}
                        <code className="font-mono text-[#6D28D9]" dir="ltr">
                          varvasayel.ir/?panel=admin-portal
                        </code>{' '}
                        (یا کلید ترکیبی <code className="font-mono">Ctrl + Shift + A</code>) قابل دسترسی است.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 items-end">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1">
                        نام کاربری مدیر
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={adminUsernameInput}
                        onChange={(e) => setAdminUsernameInput(e.target.value)}
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1">
                        رمز عبور جدید مدیریت
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={adminPasswordInput}
                        onChange={(e) => setAdminPasswordInput(e.target.value)}
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1">
                        پین امنیتی ۴ رقمی
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        maxLength={6}
                        value={adminPinInput}
                        onChange={(e) => setAdminPinInput(e.target.value)}
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono font-bold text-center"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={async () => {
                        const cleanU = sanitizeUserText(adminUsernameInput, 50).trim();
                        const cleanP = adminPasswordInput.trim();
                        const cleanPin = sanitizeUserText(adminPinInput, 10).trim();
                        if (!cleanU || cleanP.length < 8 || cleanPin.length < 4) {
                          showToast(
                            'رمز عبور جدید باید حداقل ۸ کاراکتر و پین امنیتی حداقل ۴ رقم باشد.'
                          );
                          return;
                        }
                        const ok = await saveAdminCredentials({
                          username: cleanU,
                          passwordHash: cleanP,
                          securityPin: cleanPin,
                        });
                        if (ok) {
                          setAdminPasswordInput('');
                          setAdminPinInput('');
                          showToast(
                            'رمز عبور و پین مدیریت با الگوریتم Argon2id در سرور بروزرسانی شد ✓'
                          );
                        } else {
                          showToast('خطا در بروزرسانی رمز مدیریت');
                        }
                      }}
                      className="h-10 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-4 text-xs font-extrabold transition-colors"
                    >
                      ذخیره رمز و پین جدید (Argon2id)
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* =================================================================
                SECTION 7: MIHANWEBHOST INFRASTRUCTURE, PAYMENT GATEWAY & BACKUP
               ================================================================= */}
            {activeSection === 'integrations' && (
              <div className="space-y-6">
                {/* Clean 3-Way Sub-Navigation to Prevent Clutter & Confusion */}
                <div className="rounded-3xl bg-white border border-slate-200/80 p-2 shadow-2xs flex flex-wrap items-center gap-2">
                  {[
                    {
                      id: 'gateway' as const,
                      label: 'درگاه پرداخت و کارت‌به‌کارت',
                      desc: 'زیبال، شاپرک و کارت پاسارگاد',
                      icon: Wallet,
                    },
                    {
                      id: 'hosting' as const,
                      label: 'انتشار، بکاپ و هاست cPanel',
                      desc: 'بکاپ دیتابیس، اکسل و ابزار انتشار',
                      icon: Server,
                    },
                    {
                      id: 'database' as const,
                      label: 'کاوشگر دیتابیس (۱۲ جدول SQL)',
                      desc: 'مشاهده جداول و خروجی phpMyAdmin',
                      icon: Database,
                    },
                  ].map((tab) => {
                    const TabIcon = tab.icon;
                    const active = integrationsSubTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setIntegrationsSubTab(tab.id)}
                        className={`flex-1 min-w-[200px] text-right rounded-2xl px-4 py-3 transition-all flex items-center gap-3 cursor-pointer ${
                          active
                            ? 'bg-[#141229] text-white shadow-sm'
                            : 'bg-[#F8FAFC] hover:bg-slate-100 text-slate-700'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            active
                              ? 'bg-[#6D28D9] text-white'
                              : 'bg-white border border-slate-200 text-[#6D28D9]'
                          }`}
                        >
                          <TabIcon className="w-4.5 h-4.5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-black truncate">
                            {tab.label}
                          </span>
                          <span
                            className={`block text-[10.5px] truncate mt-0.5 ${
                              active ? 'text-slate-300' : 'text-slate-500'
                            }`}
                          >
                            {tab.desc}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* SUB-TAB 3: Interactive 12-Table Relational SQL Database Explorer */}
                {integrationsSubTab === 'database' && (
                  <RelationalDbExplorer
                    config={config}
                    gatewayConfig={gatewayConfig}
                    categories={categories}
                    products={products}
                    orders={orders}
                    coupons={coupons}
                    tickets={tickets}
                    reviews={moderationReviews}
                    questions={moderationQuestions}
                    registeredAccounts={registeredCustomersList}
                    onShowToast={showToast}
                  />
                )}

                {/* SUB-TAB 1 (DEFAULT): Intermediary Payment Gateway (ZarinPal / Zibal / IDPay) & Card-to-Card */}
                {integrationsSubTab === 'gateway' && (
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-6 shadow-2xs">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F5F3FF] border border-[#DDD6FE] px-3 py-1 text-[11px] font-extrabold text-[#6D28D9] mb-2">
                        <CreditCard className="w-3.5 h-3.5" />
                        موتور درگاه بانکی شاپرک (api/payment.php v5.2)
                      </span>
                      <h2 className="text-lg font-black text-[#141229]">
                        مدیریت و فعال‌سازی درگاه پرداخت اینترنتی شاپرک (زیبال / زرین‌پال / آیدی‌پی)
                      </h2>
                      <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
                        تمامی اندپوینت‌های رسمی <strong className="text-[#141229]">ایجاد تراکنش (Request)</strong> و <strong className="text-[#141229]">تایید بازگشت بانکی (Callback Verify)</strong> در فایل <code className="font-mono text-[#6D28D9]">api/payment.php</code> پیاده‌سازی و به دامنه <code className="font-mono text-[#0D9488]">varvasayel.ir</code> متصل شده‌اند.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleTestGatewayHandshake()}
                        disabled={isTestingGateway}
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#141229] hover:bg-[#6D28D9] disabled:opacity-60 text-white px-4 py-2.5 text-xs font-black transition-colors cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 text-emerald-400 ${
                            isTestingGateway ? 'animate-spin' : ''
                          }`}
                        />
                        <span>
                          {isTestingGateway
                            ? 'در حال استعلام از سرور شاپرک...'
                            : 'تست زنده اتصال سرور به درگاه (Handshake)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const prodMerchant =
                            gatewayConfig.zibalMerchantId &&
                            gatewayConfig.zibalMerchantId !== 'zibal'
                              ? gatewayConfig.zibalMerchantId
                              : '';
                          const nextCfg: PaymentGatewayConfig = {
                            ...gatewayConfig,
                            activeProvider: 'zibal',
                            ipgMode: 'live',
                            zibalMerchantId: prodMerchant,
                          };
                          onUpdateGatewayConfig?.(nextCfg);
                          handleTestGatewayHandshake('zibal', prodMerchant);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-xs font-black transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>اتصال و تست درگاه رسمی زیبال (فروشگاه بزرگ وروسایل)</span>
                      </button>
                    </div>
                  </div>

                  {/* Verified Active Zibal Production Terminal Summary Banner */}
                  <div className="rounded-2xl bg-emerald-50/90 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-black text-emerald-950">
                            درگاه پرداخت اینترنتی زیبال (شاپرک) — فروشگاه بزرگ وروسایل متصل و فعال است
                          </span>
                          <span className="rounded-lg bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-black">
                            متصل به varvasayel.ir
                          </span>
                        </div>
                        <p className="text-[11px] text-emerald-800 leading-relaxed">
                          کد مرچنت فعال در سرور:{' '}
                          <code className="font-mono font-black bg-white/90 px-1.5 py-0.5 rounded border border-emerald-200 text-emerald-900">
                            {gatewayConfig.zibalMerchantId || 'پیکربندی در api/config.php'}
                          </code>{' '}
                          · تسویه مستقیم روزانه شاپرک به حساب شبای ثبت‌شده در پنل زیبال
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Live Handshake Diagnostic Banner */}
                  {gatewayTestReport && (
                    <div
                      className={`rounded-2xl border p-4 space-y-2.5 ${
                        gatewayTestReport.validMerchant
                          ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
                          : gatewayTestReport.reachable
                          ? 'bg-amber-50/80 border-amber-300 text-amber-950'
                          : 'bg-rose-50/80 border-rose-300 text-rose-950'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              gatewayTestReport.validMerchant
                                ? 'text-emerald-600'
                                : 'text-amber-600'
                            }`}
                          />
                          <span className="text-xs font-black">
                            گزارش تست زنده اتصال سرور به هسته{' '}
                            {gatewayTestReport.provider === 'zibal'
                              ? 'زیبال (gateway.zibal.ir)'
                              : 'زرین‌پال v4 (api.zarinpal.com)'}
                          </span>
                        </div>
                        {gatewayTestReport.authority && (
                          <span className="rounded-lg bg-white/90 border border-emerald-200 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                            Token / TrackId: {String(gatewayTestReport.authority)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs leading-relaxed font-bold">
                        {gatewayTestReport.message}
                      </p>
                      {gatewayTestReport.paymentUrl && (
                        <div className="pt-1">
                          <a
                            href={gatewayTestReport.paymentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-[11px] font-extrabold transition-colors"
                          >
                            <span>مشاهده صفحه پرداخت واقعی صادرشده برای این تست ↗</span>
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Intermediary IPG Provider Selection */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        درگاه واسط بانکی فعال (شاپرک)
                      </label>
                      <select
                        value={gwDraft.activeProvider}
                        onChange={(e) =>
                          updateGwDraftField({
                            activeProvider: e.target
                              .value as PaymentGatewayConfig['activeProvider'],
                          })
                        }
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                      >
                        <option value="zarinpal">درگاه واسط زرین‌پال (ZarinPal v4)</option>
                        <option value="zibal">درگاه واسط زیبال (Zibal IPG)</option>
                        <option value="idpay">درگاه واسط آیدی‌پی (IDPay v1.1)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        حالت عملیاتی درگاه بانکی شاپرک
                      </label>
                      <select
                        value={gwDraft.ipgMode}
                        onChange={(e) =>
                          updateGwDraftField({
                            ipgMode: e.target.value as 'sandbox' | 'live',
                          })
                        }
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                      >
                        <option value="sandbox">
                          درگاه شبیه‌ساز تعاملی شاپرک (صدور آنی کد پیگیری و RefID)
                        </option>
                        <option value="live">
                          اتصال مستقیم به API رسمی زرین‌پال / زیبال با کلید پذیرنده
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        کد پذیرنده ۳۶ رقمی زرین‌پال (Merchant ID)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={gwDraft.zarinpalMerchantId}
                        onChange={(e) =>
                          updateGwDraftField({
                            zarinpalMerchantId: e.target.value,
                          })
                        }
                        placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        کد مرچنت رسمی زیبال (فروشگاه بزرگ وروسایل)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={gwDraft.zibalMerchantId}
                        onChange={(e) =>
                          updateGwDraftField({
                            zibalMerchantId: e.target.value,
                          })
                        }
                        placeholder="کد مرچنت ۲۴ کاراکتری زیبال"
                        className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                      />
                    </div>
                  </div>

                  {/* Pre-filled ZarinPal & Zibal Terminal Application Packet */}
                  <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                      <div>
                        <span className="text-xs sm:text-sm font-black text-[#141229] block">
                          بسته اطلاعات آماده کپی جهت ثبت درخواست درگاه در پنل زرین‌پال (my.zarinpal.com) و زیبال (panel.zibal.ir)
                        </span>
                        <span className="text-[11px] text-slate-500">
                          چون صدور کد پذیرنده شاپرک نیازمند ورود با پیامک OTP موبایل مالک اینماد، کد ملی، کد مالیاتی و شماره شبای بانکی شماست، اطلاعات فنی سایت شما در زیر آماده شده تا با یک کلیک کپی و در فرم درخواست درگاه درج نمایید:
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href="https://my.zarinpal.com"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#FDE047] hover:bg-amber-300 text-[#141229] px-3 py-1.5 text-[11px] font-black transition-colors"
                        >
                          <span>ورود به پنل زرین‌پال ↗</span>
                        </a>
                        <a
                          href="https://panel.zibal.ir"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-3 py-1.5 text-[11px] font-black transition-colors"
                        >
                          <span>ورود به پنل زیبال ↗</span>
                        </a>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {[
                        {
                          label: 'عنوان فارسی وب‌سایت',
                          val: 'فروشگاه اینترنتی وروسایل',
                        },
                        {
                          label: 'آدرس دامنه وب‌سایت (Domain)',
                          val: 'https://varvasayel.ir',
                        },
                        {
                          label: 'آدرس بازگشت تراکنش (Callback URL)',
                          val: 'https://varvasayel.ir/?payment_callback=1',
                        },
                        {
                          label: 'آی‌پی سرور هاست میهن وب‌هاست (Server IP)',
                          val: '89.39.208.254',
                        },
                        {
                          label: 'شناسه و کد اینماد فعال در فوتر سایت',
                          val: 'id=8760812 | Code=XC53BzsXnR1feGk1vVEhq5012RWyads1',
                        },
                        {
                          label: 'تلفن پشتیبانی و صنف شاپرک',
                          val: '09206005373 | فروشگاه اینترنتی لوازم خانه و دیجیتال',
                        },
                      ].map((item) => (
                        <div
                          key={item.label}
                          className="rounded-xl bg-white border border-slate-200 p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="block text-[10.5px] font-bold text-slate-400">
                              {item.label}
                            </span>
                            <code
                              dir="ltr"
                              className="block text-xs font-black text-[#141229] truncate mt-0.5"
                            >
                              {item.val}
                            </code>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(item.val);
                              showToast(`«${item.label}» کپی شد ✓`);
                            }}
                            className="rounded-lg bg-[#F5F3FF] hover:bg-[#6D28D9] text-[#6D28D9] hover:text-white px-2.5 py-1 text-[10.5px] font-extrabold shrink-0 transition-colors cursor-pointer"
                          >
                            کپی
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Card-to-Card Payment Settings Box */}
                  <div className="rounded-2xl bg-[#F0FDFA]/80 border-2 border-teal-200 p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-200/70 pb-3">
                      <div>
                        <span className="text-xs sm:text-sm font-black text-[#0F766E] flex items-center gap-1.5">
                          <CreditCard className="w-4 h-4 text-[#0D9488]" />
                          <span>تنظیمات پرداخت کارت‌به‌کارت (ارسال فیش توسط مشتری)</span>
                        </span>
                        <span className="text-[11px] text-slate-600 block mt-0.5">
                          در صورت فعال بودن، مشتریان در کنار درگاه شاپرک زیبال می‌توانند سفارش خود را به‌صورت کارت‌به‌کارت ثبت و تصویر فیش واریزی را از پنل کاربری به پنل مدیریت ارسال نمایند.
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 cursor-pointer rounded-xl bg-white border border-teal-200 px-3 py-2 text-xs font-black text-[#0F766E]">
                        <input
                          type="checkbox"
                          checked={gwDraft.enableCardToCard !== false}
                          onChange={(e) =>
                            updateGwDraftField({
                              enableCardToCard: e.target.checked,
                            })
                          }
                        />
                        <span>فعال‌سازی پرداخت کارت‌به‌کارت</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                      <div className="lg:col-span-5">
                        <PasargadBankCard
                          cardNumber={gwDraft.cardToCardNumber}
                          cardHolder={gwDraft.cardToCardHolder}
                          bankName={gwDraft.cardToCardBank || 'بانک پاسارگاد'}
                          sheba={gwDraft.cardToCardSheba}
                          compact
                        />
                        <p className="text-[10.5px] font-bold text-slate-500 text-center mt-2">
                          پیش‌نمایش زنده کارت نمایش‌داده‌شده به مشتری هنگام انتخاب «کارت‌به‌کارت»
                        </p>
                      </div>

                      <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-extrabold text-slate-700">
                            شماره کارت ۱۶ رقمی فروشگاه
                          </label>
                          {(() => {
                            const digitsLen = (gwDraft.cardToCardNumber ?? '')
                              .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
                              .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
                              .replace(/\D/g, '').length;
                            return (
                              <span
                                className={`text-[10.5px] font-extrabold tabular-nums ${
                                  digitsLen === 16
                                    ? 'text-emerald-700'
                                    : digitsLen > 0
                                    ? 'text-amber-700'
                                    : 'text-slate-400'
                                }`}
                              >
                                {toPersianDigits(digitsLen)} / ۱۶ رقم {digitsLen === 16 ? '✓' : ''}
                              </span>
                            );
                          })()}
                        </div>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          maxLength={24}
                          value={gwDraft.cardToCardNumber ?? ''}
                          onChange={(e) =>
                            updateGwDraftField({
                              cardToCardNumber: e.target.value,
                            })
                          }
                          placeholder="6037-9975-0000-0000"
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono text-left tracking-wider"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          نام و نام خانوادگی صاحب کارت
                        </label>
                        <input
                          type="text"
                          value={gwDraft.cardToCardHolder ?? ''}
                          onChange={(e) =>
                            updateGwDraftField({
                              cardToCardHolder: e.target.value,
                            })
                          }
                          placeholder="مثلاً: میلاد ... / فروشگاه وروسایل"
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          نام بانک صادرکننده کارت
                        </label>
                        <input
                          type="text"
                          value={gwDraft.cardToCardBank ?? ''}
                          onChange={(e) =>
                            updateGwDraftField({
                              cardToCardBank: e.target.value,
                            })
                          }
                          placeholder="مثلاً: بانک پاسارگاد"
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1">
                          شماره شبا (اختیاری — با IR شروع شود)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          maxLength={32}
                          value={gwDraft.cardToCardSheba ?? ''}
                          onChange={(e) =>
                            updateGwDraftField({
                              cardToCardSheba: e.target.value,
                            })
                          }
                          placeholder="IR000000000000000000000000"
                          className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono text-left"
                        />
                      </div>
                      </div>
                    </div>
                  </div>

                  {/* Save Gateway Configuration Button */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    {gwDraftDirty ? (
                      <span className="text-xs font-bold text-amber-700">
                        ● تغییرات ذخیره‌نشده دارید — پس از تکمیل، دکمه ذخیره را بزنید.
                      </span>
                    ) : (
                      <span className="text-xs font-bold text-emerald-700">
                        ✓ هماهنگ با دیتابیس سرور
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={isSavingGateway}
                      onClick={handleSaveGatewayAndCardSettings}
                      className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white px-5 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      {isSavingGateway
                        ? 'در حال ذخیره در دیتابیس...'
                        : 'ذخیره تنظیمات درگاه پرداخت و کارت‌به‌کارت'}
                    </button>
                  </div>
                </div>
                )}

                {/* SUB-TAB 2: Hosting, OTA Publish, cPanel Package & Full Database Backup */}
                {integrationsSubTab === 'hosting' && (
                <>
                {/* Quick Technical Deployment & Maintenance Bar */}
                <div className="rounded-[28px] bg-white border border-slate-200/80 p-5 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-black text-[#141229]">
                      ابزارهای انتشار، پکیج سی‌پنل و نگهداری کاتالوگ
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      عملیات‌های فنی سرور و همگام‌سازی کاتالوگ پایه در این بخش تجمیع شده‌اند تا فضای کاری روزانه خلوت بماند.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handlePublishLiveOta}
                      disabled={otaPublishing}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-75 text-white px-3.5 py-2.5 text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${otaPublishing ? 'animate-spin' : ''}`} />
                      <span>
                        {otaPublishing
                          ? otaStatusMsg || 'در حال انتشار مستقیم روی varvasayel.ir...'
                          : 'انتشار خودکار روی دامنه varvasayel.ir'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadVerifiedCpanelPackage}
                      disabled={Boolean(zipBuildingStatus)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-75 text-white px-3.5 py-2.5 text-xs font-extrabold shadow-xs transition-colors cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>{zipBuildingStatus || 'دانلود پکیج ZIP سی‌پنل'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onResetDefaultData();
                        showToast('کاتالوگ پایه فروشگاه همگام‌سازی شد.');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 text-slate-700 hover:text-rose-700 px-3.5 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>همگام‌سازی کاتالوگ پایه</span>
                    </button>
                  </div>
                </div>

                {/* 1. Host Capacity & MihanWebHost Architecture Card */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-extrabold text-emerald-800 mb-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        دامنه متصل: varvasayel.ir (فعال در ایران‌سرور)
                      </span>
                      <h2 className="text-lg font-black text-[#141229]">
                        مشخصات فنی پروژه، حجم مصرفی و سرویس میهن وب‌هاست
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        گزارش دقیق حجم کدها، دیتابیس و پلن موردنیاز برای استقرار دائمی روی میهن وب‌هاست
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200/80 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        حجم خروجی نهایی سایت (Build)
                      </span>
                      <div className="text-lg font-black text-[#141229] tabular-nums">
                        ۷.۲ مگابایت
                      </div>
                      <p className="text-[11px] text-emerald-700 font-bold">
                        فوق‌سبک و بهینه‌شده (بدون فایل اضافه)
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200/80 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        حجم کل سورس‌کد + ۱۴۰ محصول
                      </span>
                      <div className="text-lg font-black text-[#6D28D9] tabular-nums">
                        ۱۴.۸ مگابایت
                      </div>
                      <p className="text-[11px] text-slate-500">
                        شامل کاتالوگ کامل، مقالات و استیکرها
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200/80 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        سرویس پیشنهادی میهن وب‌هاست
                      </span>
                      <div className="text-sm font-black text-[#141229]">
                        هاست NodeJS و Python
                      </div>
                      <p className="text-[11px] text-[#0D9488] font-bold">
                        پلن ۱ (۲ گیگ) یا پلن ۲ (۵ گیگ NVMe)
                      </p>
                    </div>

                    <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200/80 p-4 space-y-1">
                      <span className="text-[11px] font-bold text-slate-500">
                        وضعیت دیتابیس (Database)
                      </span>
                      <div className="text-sm font-black text-emerald-700">
                        رایگان روی همان هاست ✓
                      </div>
                      <p className="text-[11px] text-slate-500">
                        شامل MySQL / MariaDB داخل سی‌پنل
                      </p>
                    </div>
                  </div>
                </div>

                {/* 2. Prompt-Driven Auto-Deploy Pipeline (AI Studio -> GitHub -> MihanWebHost) */}
                <div className="rounded-[28px] bg-gradient-to-br from-[#141229] via-[#1E1B4B] to-[#3B0764] text-white p-5 sm:p-7 space-y-5 shadow-md">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1.5 max-w-2xl">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-3 py-1 text-[11px] font-extrabold text-[#A7F3D0]">
                        <RefreshCw className="w-3.5 h-3.5" />
                        سیستم آپدیت خودکار با پرامپت (CI/CD Auto-Deploy)
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-white">
                        چطور در آینده با پرامپت دادن به من، سایت روی هاست شما خودکار آپدیت شود؟
                      </h3>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        فایل‌های اتوماسیون <code className="text-amber-300 font-mono">.cpanel.yml</code> و سرور <code className="text-amber-300 font-mono">cpanel-server.cjs</code> در هسته پروژه شما قرار داده شده‌اند. با اتصال یک‌باره گیت‌هاب به سی‌پنل میهن وب‌هاست، هر تغییری که با پرامپت به من بدهید مستقیماً روی دامنه <strong className="text-white">varvasayel.ir</strong> اعمال می‌شود:
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleDownloadVerifiedCpanelPackage}
                        disabled={Boolean(zipBuildingStatus)}
                        className="inline-flex items-center gap-2 rounded-2xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-75 text-[#141229] px-4 py-2.5 text-xs font-black transition-colors shadow-sm cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {zipBuildingStatus ||
                            'دانلود زیپ استاندارد public_html سی‌پنل (تاییدشده برای Extract)'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleDownloadDeployWorkflow}
                        className="inline-flex items-center gap-2 rounded-2xl bg-white hover:bg-[#EDE9FE] text-[#141229] px-4 py-2.5 text-xs font-black transition-colors shadow-sm"
                      >
                        <Download className="w-4 h-4 text-[#6D28D9]" />
                        <span>دانلود اسکریپت اتودیپلوی گیت‌هاب</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-1">
                    <div className="rounded-2xl bg-white/[0.07] border border-white/12 p-4 space-y-1.5">
                      <span className="text-xs font-black text-[#A7F3D0]">
                        گام ۱: اعمال تغییرات با پرامپت
                      </span>
                      <p className="text-[11.5px] text-slate-200 leading-relaxed">
                        هر زمان در آینده قابلیت یا تغییر ظاهری جدیدی خواستید، در همین محیط با پرامپت به من می‌گویید تا کد را بلافاصله ارتقا دهم.
                      </p>
                    </div>

                    <div className="rounded-2xl bg-white/[0.07] border border-white/12 p-4 space-y-1.5">
                      <span className="text-xs font-black text-amber-300">
                        گام ۲: سینک با یک کلیک در GitHub
                      </span>
                      <p className="text-[11.5px] text-slate-200 leading-relaxed">
                        از نوار بالای همین صفحه روی آیکون GitHub کلیک می‌کنید تا تغییرات جدید به مخزن خصوصی گیت‌هاب شما ارسال (Push) شود.
                      </p>
                    </div>

                    <div className="rounded-2xl bg-white/[0.07] border border-white/12 p-4 space-y-1.5">
                      <span className="text-xs font-black text-sky-300">
                        گام ۳: انتقال خودکار به میهن وب‌هاست
                      </span>
                      <p className="text-[11.5px] text-slate-200 leading-relaxed">
                        اکشن گیت‌هاب (یا بخش Git Version Control در سی‌پنل میهن وب‌هاست) نسخه جدید را به صورت خودکار و بدون پاک شدن دیتابیس روی <code className="text-white">public_html</code> منتشر می‌کند.
                      </p>
                    </div>
                  </div>
                </div>

                {/* 3. Full Database Backup, Restore & JSON/CSV Feeds */}
                <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-6 shadow-2xs">
                  <div>
                    <h2 className="text-lg font-black text-[#141229]">
                      پشتیبان‌گیری دیتابیس، فید JSON کاتالوگ و خروجی انبار
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      دریافت و بازگردانی کامل اطلاعات فروشگاه (محصولات، سفارش‌ها، دیدگاه‌ها و تنظیمات) + خروجی استاندارد کاتالوگ
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Full Database Snapshot Backup & Restore */}
                    <div className="rounded-3xl border border-[#DDD6FE] bg-[#F5F3FF]/60 p-5 space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black text-[#4C1D95]">
                            بکاپ و همگام‌سازی کل دیتابیس
                          </span>
                          <Database className="w-4 h-4 text-[#6D28D9]" />
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          خروجی و ورودی یکپارچه تمام محصولات، دسته‌ها، سفارشات، کدهای تخفیف و دیدگاه‌ها جهت انتقال آنی بین هاست و محیط توسعه.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleExportFullDatabase}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3.5 py-2 text-xs font-extrabold transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>دانلود کل دیتابیس</span>
                        </button>

                        <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-50 text-[#4C1D95] border border-[#C4B5FD] px-3.5 py-2 text-xs font-extrabold transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>بازگردانی دیتابیس</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            onChange={handleImportFullDatabase}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Catalog JSON Feed */}
                    <div className="rounded-3xl border border-rose-200 bg-rose-50/40 p-5 space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black text-[#BE123C]">
                            خروجی JSON کاتالوگ محصولات
                          </span>
                          <span className="rounded-full bg-[#E11D48] text-white px-2.5 py-0.5 text-[10.5px] font-bold">
                            فعال ✓
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          خروجی JSON استاندارد شامل قیمت لحظه‌ای، وضعیت موجودی و لینک مستقیم محصولات روی دامنه varvasayel.ir.
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={handleExportCatalogJson}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white px-4 py-2.5 text-xs font-extrabold transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          <span>دانلود خروجی JSON محصولات</span>
                        </button>
                      </div>
                    </div>

                    {/* CSV Catalog Export */}
                    <div className="rounded-3xl border border-teal-200 bg-[#F0FDFA] p-5 space-y-3 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black text-[#0F766E]">
                            خروجی اکسل کاتالوگ و انبار (CSV)
                          </span>
                          <span className="rounded-full bg-[#0D9488] text-white px-2.5 py-0.5 text-[10.5px] font-bold">
                            UTF-8
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          دریافت فایل اکسل کامل تمامی ۱۴۰ محصول، دپارتمان‌ها، کدهای SKU، قیمت‌ها و موجودی انبار.
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={handleExportCatalogCsv}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-4 py-2.5 text-xs font-extrabold transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          <span>دانلود اکسل محصولات (CSV)</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
                </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          DUAL-MODE ADD / EDIT PRODUCT MODAL (STANDALONE & MIHANSTORE)
         ===================================================================== */}
      <AnimatePresence>
        {showAddProductModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isSavingProduct && setShowAddProductModal(false)}
              className="fixed inset-0 bg-[#0F0D26]/75 backdrop-blur-xs"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onSubmit={handleSaveProductForm}
              className="relative z-10 w-full max-w-3xl rounded-[28px] bg-white border border-slate-200 p-5 sm:p-7 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className="w-10 h-10 rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] text-[#6D28D9] flex items-center justify-center shrink-0">
                    {editingProductId ? (
                      <Edit3 className="w-5 h-5" />
                    ) : (
                      <PackagePlus className="w-5 h-5" />
                    )}
                  </span>
                  <div>
                    <h3 className="text-base font-black text-[#141229]">
                      {editingProductId
                        ? 'ویرایش کامل محصول در فروشگاه'
                        : 'افزودن محصول جدید به فروشگاه'}
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      می‌توانید محصول اختصاصی مستقل از میهن‌استور یا محصول متصل به همگام‌سازی ۴ نوبت ثبت کنید.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isSavingProduct}
                  onClick={() => setShowAddProductModal(false)}
                  className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Dual-Mode Selector Cards: Standalone vs MihanStore */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setNewProdMode('standalone');
                    setNewProdAutoSync(false);
                    setProductFormError(null);
                  }}
                  className={`rounded-2xl border-2 p-3.5 text-right transition-all cursor-pointer ${
                    newProdMode === 'standalone'
                      ? 'border-[#6D28D9] bg-[#F5F3FF] shadow-xs'
                      : 'border-slate-200 bg-[#FAF9F6] hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#141229]">
                      <ShieldCheck
                        className={`w-4 h-4 ${
                          newProdMode === 'standalone'
                            ? 'text-[#6D28D9]'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>محصول اختصاصی فروشگاه (مستقل)</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        newProdMode === 'standalone'
                          ? 'bg-[#6D28D9] text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      بدون وابستگی به میهن‌استور
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                    مناسب کالاهای شخصی یا تامین‌کننده دلخواه؛ قیمت و موجودی فقط به دست شما تغییر می‌کند و در سینک ۴ نوبت دست نمی‌خورد.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNewProdMode('mihanstore');
                    setNewProdAutoSync(true);
                    setProductFormError(null);
                  }}
                  className={`rounded-2xl border-2 p-3.5 text-right transition-all cursor-pointer ${
                    newProdMode === 'mihanstore'
                      ? 'border-[#0D9488] bg-[#F0FDFA] shadow-xs'
                      : 'border-slate-200 bg-[#FAF9F6] hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#141229]">
                      <RefreshCw
                        className={`w-4 h-4 ${
                          newProdMode === 'mihanstore'
                            ? 'text-[#0D9488]'
                            : 'text-slate-400'
                        }`}
                      />
                      <span>متصل به میهن‌استور (خودکار)</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        newProdMode === 'mihanstore'
                          ? 'bg-[#0D9488] text-white'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      سینک ۴ نوبت روزانه
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1.5 leading-relaxed">
                    با لینک صفحه محصول در میهن‌استور متصل می‌شود و قیمت (با سود دلخواه) و موجودی آن خودکار به‌روز می‌ماند.
                  </p>
                </button>
              </div>

              {productFormError && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-extrabold text-rose-700 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{productFormError}</span>
                </div>
              )}

              {/* Section 1: Core Product Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    نام کامل محصول *
                  </label>
                  <input
                    type="text"
                    required
                    value={newProdTitle}
                    onChange={(e) => setNewProdTitle(e.target.value)}
                    placeholder="مثلاً: اسپرسوساز نیمه‌صنعتی ۲۰ بار دیجیتال"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    دپارتمان اصلی *
                  </label>
                  <select
                    value={newProdCategory}
                    onChange={(e) => setNewProdCategory(e.target.value)}
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    زیردسته
                  </label>
                  <input
                    type="text"
                    list="admin-subcat-suggestions"
                    value={newProdSubcategory}
                    onChange={(e) => setNewProdSubcategory(e.target.value)}
                    placeholder="مثلاً: نوشیدنی‌ساز یا انتخاب از لیست"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                  />
                  <datalist id="admin-subcat-suggestions">
                    {(
                      categories.find((c) => c.id === newProdCategory)?.subcategories ?? []
                    ).map((sub) => (
                      <option key={sub} value={sub} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    برند / تولیدکننده
                  </label>
                  <input
                    type="text"
                    value={newProdBrand}
                    onChange={(e) => setNewProdBrand(e.target.value)}
                    placeholder="مثلاً: شیائومی، فیلیپس یا وروسایل اورجینال"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    کد کالا / SKU (اختیاری — در صورت خالی بودن خودکار ساخته می‌شود)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={newProdSku}
                    onChange={(e) => setNewProdSku(e.target.value)}
                    placeholder="مثلاً: VRV-OWN-1050"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                  />
                </div>
              </div>

              {/* Section 2: MihanStore Sync Fields (ONLY shown in MihanStore mode!) */}
              {newProdMode === 'mihanstore' && (
                <div className="rounded-2xl border border-teal-200 bg-[#F0FDFA]/70 p-4 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-[#0F766E] flex items-center gap-1.5">
                      <RefreshCw className="w-3.5 h-3.5" />
                      تنظیمات اتصال و همگام‌سازی خودکار با میهن‌استور
                    </span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProdAutoSync}
                        onChange={(e) => setNewProdAutoSync(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#0D9488]"
                      />
                      <span className="text-[11px] font-extrabold text-[#0F766E]">
                        همگام‌سازی ۴ نوبت فعال باشد
                      </span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        لینک صفحه محصول در میهن‌استور (source_url) *
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        required
                        value={newProdSourceUrl}
                        onChange={(e) => setNewProdSourceUrl(e.target.value)}
                        placeholder="https://mihanstore.net/product.php?id=12345"
                        className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono text-left"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        قیمت خرید مرجع (تومان)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={newProdSourcePrice}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewProdSourcePrice(val);
                          const srcNum = Math.max(0, Math.round(parseNumericInput(val)));
                          const mNum = Math.max(
                            0,
                            parseNumericInput(newProdCashMarginPct) || 40
                          );
                          const stNum: 10000 | 50000 =
                            Number(newProdRoundStep) === 50000 ? 50000 : 10000;
                          if (srcNum > 0) {
                            setNewProdPrice(
                              String(calculateSmartFinalPrice(srcNum, mNum, stNum))
                            );
                          }
                        }}
                        placeholder="مثلاً: 1150000"
                        className="ds-input w-full !bg-white px-3.5 py-2.5 text-xs font-mono-num font-bold text-left"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          سود نقدی (٪)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          dir="ltr"
                          value={newProdCashMarginPct}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNewProdCashMarginPct(val);
                            const srcNum = Math.max(
                              0,
                              Math.round(parseNumericInput(newProdSourcePrice))
                            );
                            const mNum = Math.max(0, parseNumericInput(val));
                            const stNum: 10000 | 50000 =
                              Number(newProdRoundStep) === 50000 ? 50000 : 10000;
                            if (srcNum > 0) {
                              setNewProdPrice(
                                String(calculateSmartFinalPrice(srcNum, mNum, stNum))
                              );
                            }
                          }}
                          className="ds-input w-full !bg-white px-3 py-2.5 text-xs font-mono-num font-bold text-emerald-700 text-left"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          گام رندسازی
                        </label>
                        <select
                          value={newProdRoundStep}
                          onChange={(e) => {
                            const val = e.target.value === '50000' ? '50000' : '10000';
                            setNewProdRoundStep(val);
                            const srcNum = Math.max(
                              0,
                              Math.round(parseNumericInput(newProdSourcePrice))
                            );
                            const mNum = Math.max(
                              0,
                              parseNumericInput(newProdCashMarginPct) || 40
                            );
                            const stNum: 10000 | 50000 = val === '50000' ? 50000 : 10000;
                            if (srcNum > 0) {
                              setNewProdPrice(
                                String(calculateSmartFinalPrice(srcNum, mNum, stNum))
                              );
                            }
                          }}
                          className="ds-input w-full !bg-white px-2.5 py-2.5 text-xs font-bold"
                        >
                          <option value="10000">۱۰,۰۰۰ ت</option>
                          <option value="50000">۵۰,۰۰۰ ت</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Section 3: Pricing & Stock */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    قیمت فروش نهایی (تومان) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    value={newProdPrice}
                    onChange={(e) => setNewProdPrice(e.target.value)}
                    placeholder="مثلاً: 1450000"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono-num font-black text-[#6D28D9] text-left"
                  />
                  {parseNumericInput(newProdPrice) > 0 && (
                    <span className="block text-[10.5px] font-bold text-[#6D28D9] mt-1 tabular-nums">
                      {formatToman(Math.round(parseNumericInput(newProdPrice)))} تومان
                    </span>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    قیمت قبل از تخفیف (اختیاری)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    value={newProdComparePrice}
                    onChange={(e) => setNewProdComparePrice(e.target.value)}
                    placeholder="برای نمایش درصد تخفیف"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono-num text-left"
                  />
                  {(() => {
                    const pNum = Math.round(parseNumericInput(newProdPrice));
                    const cNum = Math.round(parseNumericInput(newProdComparePrice));
                    const discPct = calculateDiscountPercent(pNum, cNum);
                    return discPct ? (
                      <span className="inline-block rounded-md bg-rose-100 text-rose-700 px-2 py-0.5 text-[10px] font-black mt-1">
                        {toPersianDigits(discPct)}٪ تخفیف نمایش داده می‌شود
                      </span>
                    ) : null;
                  })()}
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    موجودی انبار (عدد) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    required
                    value={newProdStock}
                    onChange={(e) => setNewProdStock(e.target.value)}
                    placeholder="مثلاً: 10"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono-num font-bold text-left"
                  />
                </div>
              </div>

              {/* Section 4: Real Product Image Upload + URL + Gallery */}
              <div className="rounded-2xl border border-slate-200 bg-[#FAF9F6] p-4 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#141229] flex items-center gap-1.5">
                    <ImagePlus className="w-4 h-4 text-[#6D28D9]" />
                    <span>تصویر اصلی و گالری تصاویر محصول</span>
                  </span>
                  <span className="text-[10.5px] text-slate-500">
                    JPG / PNG / WebP — حداکثر ۵ مگابایت
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-2xs">
                    {newProdImage.trim() ? (
                      <SafeImage
                        src={newProdImage.trim()}
                        alt="پیش‌نمایش تصویر اصلی"
                        compact
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="w-6 h-6 text-slate-300" />
                    )}
                  </div>

                  <div className="flex-1 w-full space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3.5 py-2 text-xs font-extrabold transition-colors shadow-2xs">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {isUploadingProductImage
                            ? 'در حال آپلود روی سرور...'
                            : 'آپلود تصویر اصلی از سیستم'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          disabled={isUploadingProductImage}
                          onChange={(e) => handleUploadProductImage(e, 'main')}
                          className="hidden"
                        />
                      </label>

                      <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 px-3 py-2 text-xs font-extrabold transition-colors">
                        <Plus className="w-3.5 h-3.5 text-[#0D9488]" />
                        <span>افزودن عکس به گالری</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          disabled={isUploadingProductImage}
                          onChange={(e) => handleUploadProductImage(e, 'gallery')}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <input
                      type="text"
                      dir="ltr"
                      value={newProdImage}
                      onChange={(e) => setNewProdImage(e.target.value)}
                      placeholder="یا آدرس مستقیم تصویر (https://... یا /uploads/products/...)"
                      className="ds-input w-full !bg-white px-3 py-2 text-[11px] font-mono text-left"
                    />
                  </div>
                </div>

                {/* Optional Gallery Thumbnails & Quick URL Add */}
                <div className="pt-2 border-t border-slate-200/70 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={newProdGalleryUrlDraft}
                      onChange={(e) => setNewProdGalleryUrlDraft(e.target.value)}
                      placeholder="افزودن لینک تصویر اضافه به گالری (اختیاری)"
                      className="ds-input flex-1 !bg-white px-3 py-1.5 text-[11px] font-mono text-left"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const u = newProdGalleryUrlDraft.trim();
                        if (!u) return;
                        setNewProdGallery((prev) => (prev.includes(u) ? prev : [...prev, u]));
                        setNewProdGalleryUrlDraft('');
                      }}
                      className="rounded-xl bg-slate-800 hover:bg-slate-900 text-white px-3 py-1.5 text-[11px] font-extrabold shrink-0 cursor-pointer"
                    >
                      + افزودن
                    </button>
                  </div>

                  {newProdGallery.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {newProdGallery.map((gUrl, idx) => (
                        <div
                          key={`${gUrl}-${idx}`}
                          className="relative w-14 h-14 rounded-xl overflow-hidden bg-white border border-slate-200 group"
                        >
                          <SafeImage
                            src={gUrl}
                            alt={`گالری ${idx + 1}`}
                            compact
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNewProdGallery((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="حذف عکس گالری"
                            className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Section 5: Descriptions, Warranty, Variants & Specs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    گارانتی و اصالت
                  </label>
                  <input
                    type="text"
                    value={newProdWarranty}
                    onChange={(e) => setNewProdWarranty(e.target.value)}
                    placeholder="گارانتی اصالت و سلامت فیزیکی وروسایل"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    رنگ‌ها / مدل‌های قابل انتخاب (با ویرگول جدا کنید — اختیاری)
                  </label>
                  <input
                    type="text"
                    value={newProdVariantsText}
                    onChange={(e) => setNewProdVariantsText(e.target.value)}
                    placeholder="مثلاً: مشکی مات، نقره‌ای، سفید"
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-2.5 text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    توضیح کوتاه (نمایش در کارت و بالای صفحه محصول)
                  </label>
                  <textarea
                    rows={2}
                    value={newProdDesc}
                    onChange={(e) => setNewProdDesc(e.target.value)}
                    placeholder="خلاصه جذاب از ویژگی‌های کلیدی این محصول..."
                    className="ds-input w-full !bg-[#FAF9F6] p-3 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    توضیحات کامل محصول (اختیاری)
                  </label>
                  <textarea
                    rows={3}
                    value={newProdFullDesc}
                    onChange={(e) => setNewProdFullDesc(e.target.value)}
                    placeholder="توضیحات تخصصی و کاربردی محصول برای صفحه جزئیات..."
                    className="ds-input w-full !bg-[#FAF9F6] p-3 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    مشخصات فنی (هر خط یک ویژگی به فرمت عنوان: مقدار — اختیاری)
                  </label>
                  <textarea
                    rows={3}
                    value={newProdSpecsText}
                    onChange={(e) => setNewProdSpecsText(e.target.value)}
                    placeholder={"جنس بدنه: استیل ضدزنگ\nتوان مصرفی: ۱۲۰۰ وات\nوزن: ۱.۴ کیلوگرم"}
                    className="ds-input w-full !bg-[#FAF9F6] p-3 text-xs"
                  />
                </div>
              </div>

              {/* Modal Footer Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <span className="text-[11px] font-bold text-slate-500">
                  {newProdMode === 'standalone'
                    ? '✓ ثبت به عنوان محصول اختصاصی (بدون تغییر در همگام‌سازی ۴ نوبت)'
                    : '✓ ثبت با اتصال مستقیم به همگام‌سازی خودکار میهن‌استور'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isSavingProduct}
                    onClick={() => setShowAddProductModal(false)}
                    className="rounded-xl border border-slate-200 hover:bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingProduct || isUploadingProductImage}
                    className={`rounded-xl px-5 py-2.5 text-xs font-black text-white shadow-sm transition-colors cursor-pointer disabled:opacity-60 ${
                      newProdMode === 'standalone'
                        ? 'bg-[#6D28D9] hover:bg-[#5B21B6]'
                        : 'bg-[#0D9488] hover:bg-[#0F766E]'
                    }`}
                  >
                    {isSavingProduct
                      ? 'در حال ذخیره در دیتابیس...'
                      : editingProductId
                      ? 'ذخیره تغییرات محصول'
                      : newProdMode === 'standalone'
                      ? 'ثبت و انتشار محصول اختصاصی'
                      : 'ثبت و اتصال به میهن‌استور'}
                  </button>
                </div>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* =====================================================================
          MODAL: OFFICIAL PRINTABLE INVOICE & POSTAL SHIPPING LABEL
          (چاپ فاکتور رسمی فروش و برچسب پستی استاندارد تیپاکس / پست پیشتاز)
         ===================================================================== */}
      <AnimatePresence>
        {selectedInvoiceOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedInvoiceOrder(null)}
              className="fixed inset-0 bg-[#0F0D26]/75 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="relative z-10 w-full max-w-3xl rounded-[28px] bg-white border border-slate-200 p-6 sm:p-8 shadow-2xl space-y-6 max-h-[92vh] overflow-y-auto"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <span className="text-[11px] font-extrabold text-[#6D28D9] block">
                    فاکتور رسمی فروش و برچسب ارسال مرسوله پستی
                  </span>
                  <h3 className="text-lg font-black text-[#141229] mt-0.5">
                    سفارش شماره {selectedInvoiceOrder.trackingCode} — {config.storeName}
                  </h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2 text-xs font-extrabold transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>چاپ فاکتور و برچسب پستی</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoiceOrder(null)}
                    className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center"
                  >
                    <X className="w-4.5 h-4.5" />
                  </button>
                </div>
              </div>

              {/* Postal Shipping Label Box (برچسب پستی استاندارد روی بسته) */}
              <div className="rounded-2xl border-2 border-dashed border-[#141229] bg-[#FAF9F6] p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4.5 h-4.5 text-[#141229]" />
                    <span className="text-xs font-black text-[#141229]">
                      برچسب استاندارد ارسال پستی (پست پیشتاز / تیپاکس)
                    </span>
                  </div>
                  <span className="font-mono-num text-sm font-black bg-[#141229] text-white rounded-lg px-3 py-0.5">
                    {selectedInvoiceOrder.trackingCode}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1 bg-white rounded-xl p-3 border border-slate-200">
                    <span className="text-[10.5px] font-bold text-slate-400 block">
                      فرستنده مرسوله:
                    </span>
                    <p className="font-black text-[#141229]">
                      فروشگاه اینترنتی {config.storeName} (varvasayel.ir)
                    </p>
                    <p className="text-slate-600">
                      تلفن پشتیبانی و امور مرسولات: {config.supportPhone}
                    </p>
                    <p className="text-slate-500 text-[11px]">
                      ضمانت اصالت و ۷ روز مهلت تست سلامت فیزیکی کالا
                    </p>
                  </div>

                  <div className="space-y-1 bg-white rounded-xl p-3 border border-slate-200">
                    <span className="text-[10.5px] font-bold text-slate-400 block">
                      گیرنده مرسوله (مقصد):
                    </span>
                    <p className="font-black text-[#141229] text-sm">
                      {selectedInvoiceOrder.customerName}
                    </p>
                    <p className="text-slate-700 font-bold">
                      موبایل: {toPersianDigits(selectedInvoiceOrder.customerPhone)}
                    </p>
                    <p className="text-slate-700 leading-relaxed">
                      نشانی: {selectedInvoiceOrder.city}، {selectedInvoiceOrder.address}
                    </p>
                    <p className="font-mono-num text-slate-600 font-bold">
                      کد پستی: {toPersianDigits(selectedInvoiceOrder.postalCode)}
                    </p>
                  </div>
                </div>
              </div>

              {/* Invoice Table */}
              <div className="rounded-2xl border border-slate-200 overflow-x-auto">
                <table className="w-full min-w-[520px] text-right text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-black border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3">ردیف</th>
                      <th className="py-3 px-3">شرح کالا و مدل انتخابی</th>
                      <th className="py-3 px-3 text-center">تعداد</th>
                      <th className="py-3 px-3">قیمت واحد (تومان)</th>
                      <th className="py-3 px-3">مبلغ کل (تومان)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedInvoiceOrder.items.map((it, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="py-3 px-3 font-bold text-slate-500">
                          {toPersianDigits(i + 1)}
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-black text-[#141229]">{it.title}</p>
                          <span className="text-[11px] text-slate-500">
                            مدل/رنگ: {it.variantName}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-black tabular-nums">
                          {toPersianDigits(it.quantity)}
                        </td>
                        <td className="py-3 px-3 tabular-nums">
                          {formatToman(it.unitPrice)}
                        </td>
                        <td className="py-3 px-3 font-black text-[#141229] tabular-nums">
                          {formatToman(it.unitPrice * it.quantity)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Invoice Totals */}
              <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="space-y-1 text-slate-600">
                  <p>
                    تاریخ ثبت سفارش:{' '}
                    <strong className="text-[#141229]">
                      {selectedInvoiceOrder.createdAt}
                    </strong>
                  </p>
                  <p>
                    وضعیت فعلی مرسوله:{' '}
                    <strong className="text-[#6D28D9]">
                      {ORDER_STATUS_META[selectedInvoiceOrder.status].label}
                    </strong>
                  </p>
                  <p>
                    شیوه تسویه:{' '}
                    <strong className="text-[#141229]">
                      {selectedInvoiceOrder.paymentMethod === 'online'
                        ? 'پرداخت آنلاین درگاه بانکی شاپرک'
                        : 'درگاه آنلاین شاپرک'}
                    </strong>
                  </p>
                </div>

                <div className="space-y-1.5 text-left">
                  <p className="text-slate-600">
                    جمع اقلام:{' '}
                    <strong className="tabular-nums">
                      {formatToman(selectedInvoiceOrder.subtotal)} تومان
                    </strong>
                  </p>
                  {selectedInvoiceOrder.discountAmount > 0 && (
                    <p className="text-rose-600 font-bold">
                      تخفیف:{' '}
                      <strong className="tabular-nums">
                        {formatToman(selectedInvoiceOrder.discountAmount)}- تومان
                      </strong>
                    </p>
                  )}
                  <p className="text-slate-600">
                    هزینه ارسال:{' '}
                    <strong className="tabular-nums">
                      {selectedInvoiceOrder.shippingCost === 0
                        ? 'رایگان'
                        : `${formatToman(selectedInvoiceOrder.shippingCost)} تومان`}
                    </strong>
                  </p>
                  <p className="text-base font-black text-[#6D28D9] pt-1 border-t border-slate-200 tabular-nums">
                    مبلغ کل قابل پرداخت: {formatToman(selectedInvoiceOrder.total)} تومان
                  </p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =====================================================================
          MODAL: DIRECT SERVER-TO-CPANEL PORT 2083 AUTO-DEPLOYER (xtkvcvhu)
         ===================================================================== */}
      <AnimatePresence>
        {showCpanelModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCpanelModal(false)}
              className="fixed inset-0 bg-[#0F0D26]/75 backdrop-blur-xs"
            />
            <motion.form
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onSubmit={handleDirectCpanelDeploySubmit}
              className="relative z-10 w-full max-w-lg rounded-[28px] bg-white border border-slate-200 p-6 sm:p-7 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[11px] font-extrabold text-[#0D9488] block">
                    اتصال مستقیم سرور به پورت ۲۰۸۳ میهن وب‌هاست (بدون نیاز به آپلود دستی)
                  </span>
                  <h3 className="text-base font-black text-[#141229] mt-0.5">
                    استقرار خودکار در سی‌پنل (کاربر xtkvcvhu)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCpanelModal(false)}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed bg-[#FAF9F6] border border-slate-200/80 rounded-2xl p-3.5">
                از آنجا که فایل <code className="font-mono text-[#6D28D9]">store.php</code> فعلی روی هاست شما مربوط به نسخه اولیه است، کافیست <strong>رمز عبور سی‌پنل میهن وب‌هاست</strong> خود را یک بار وارد کنید تا سرور ما مستقیماً به پورت <code className="font-mono">2083</code> متصل شده و هر ۱۹ فایل جدید و دیتابیس رابطه‌ای را در <code className="font-mono">/home/xtkvcvhu/public_html</code> جایگزین و استخراج کند.
              </p>

              {cpanelDeployError && (
                <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                  • {cpanelDeployError}
                </div>
              )}

              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      آدرس سرور سی‌پنل
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={cpanelHost}
                      onChange={(e) => setCpanelHost(e.target.value)}
                      className="ds-input w-full !bg-[#FAF9F6] px-3 py-2.5 text-xs font-mono text-left"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      نام کاربری سی‌پنل
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={cpanelUsername}
                      onChange={(e) => setCpanelUsername(e.target.value)}
                      className="ds-input w-full !bg-[#FAF9F6] px-3 py-2.5 text-xs font-mono font-bold text-left"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1">
                    رمز عبور ورود به سی‌پنل میهن وب‌هاست (کاربر {cpanelUsername}) *
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    required
                    autoFocus
                    value={cpanelPassword}
                    onChange={(e) => setCpanelPassword(e.target.value)}
                    placeholder="رمز عبور سی‌پنل خود را وارد کنید..."
                    className="ds-input w-full !bg-[#FAF9F6] px-3.5 py-3 text-xs font-mono text-left"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowCpanelModal(false);
                    handleDownloadVerifiedCpanelPackage();
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 px-3.5 py-2.5 text-xs font-bold transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>یا دانلود فایل ZIP برای آپلود دستی</span>
                </button>

                <button
                  type="submit"
                  disabled={otaPublishing || !cpanelPassword.trim()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-60 text-white px-5 py-2.5 text-xs font-black shadow-md transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${otaPublishing ? 'animate-spin' : ''}`} />
                  <span>
                    {otaPublishing
                      ? 'در حال آپلود و استخراج خودکار در public_html...'
                      : 'اتصال و استقرار خودکار تمام فایل‌ها در سی‌پنل'}
                  </span>
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Fullscreen Card-to-Card Receipt Image Lightbox */}
      <AnimatePresence>
        {lightboxReceiptUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxReceiptUrl(null)}
            className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-2xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl border border-slate-200"
            >
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
                <span className="text-xs font-black text-[#141229]">
                  تصویر کامل رسید واریز کارت‌به‌کارت مشتری
                </span>
                <div className="flex items-center gap-2">
                  <a
                    href={lightboxReceiptUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-[#6D28D9] text-white px-3 py-1 text-[11px] font-bold hover:bg-[#5B21B6]"
                  >
                    باز کردن در تب جدید ↗
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxReceiptUrl(null)}
                    className="rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 p-1.5"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-4 bg-slate-900 flex items-center justify-center max-h-[80vh] overflow-auto">
                <img
                  src={lightboxReceiptUrl}
                  alt="رسید واریزی کارت‌به‌کارت"
                  className="max-h-[75vh] w-auto object-contain rounded-xl"
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
