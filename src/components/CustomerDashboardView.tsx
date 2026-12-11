import {
  AlertTriangle,
  Award,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  FileText,
  Gift,
  Heart,
  HelpCircle,
  ImagePlus,
  Lock,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Package,
  PackageCheck,
  PhoneCall,
  Plus,
  Printer,
  RefreshCw,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Coupon,
  CustomerAddress,
  CustomerProfile,
  Order,
  PaymentGatewayConfig,
  Product,
  SupportTicket,
  ThemeConfig,
  TicketMessage,
} from '../types';
import {
  formatToman,
  toPersianDigits,
} from '../utils/format';
import {
  getCustomerSessionToken,
  isPlaceholderCustomerPhone,
  normalizeIranPhone,
  updateCustomerAccountPassword,
} from './CustomerAuthView';
import { PasargadBankCard } from './PasargadBankCard';
import { SafeImage } from './SafeImage';

export type CustomerTab = 'overview' | 'orders' | 'addresses' | 'wishlist' | 'tickets';

interface CustomerDashboardViewProps {
  config: ThemeConfig;
  gatewayConfig?: PaymentGatewayConfig;
  customer: CustomerProfile;
  orders: Order[];
  products: Product[];
  wishlistIds: string[];
  coupons: Coupon[];
  initialTab?: CustomerTab;
  onTabChange?: (tab: CustomerTab) => void;
  onUpdateCustomer: (updated: CustomerProfile) => void;
  onOrderReceiptUpdated?: (orderCode: string, patch: Partial<Order>) => void;
  onRefreshCustomerOrders?: () => Promise<void> | void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product, variantId: string) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenTracking: (trackingCode: string) => void;
  onBrowseShop: () => void;
  onLogout?: () => void;
}

const STATUS_LABELS: Record<
  Order['status'],
  { label: string; color: string; bg: string }
> = {
  pending: {
    label: 'ثبت اولیه',
    color: 'text-amber-800',
    bg: 'bg-amber-50 border-amber-200',
  },
  processing: {
    label: 'در حال بسته‌بندی',
    color: 'text-violet-800',
    bg: 'bg-violet-50 border-violet-200',
  },
  shipped: {
    label: 'ارسال شده با پست',
    color: 'text-teal-800',
    bg: 'bg-teal-50 border-teal-200',
  },
  delivered: {
    label: 'تحویل شده به مشتری',
    color: 'text-emerald-800',
    bg: 'bg-emerald-50 border-emerald-200',
  },
};

export function CustomerDashboardView({
  config,
  gatewayConfig,
  customer,
  orders,
  products,
  wishlistIds,
  coupons,
  initialTab = 'overview',
  onTabChange,
  onUpdateCustomer,
  onOrderReceiptUpdated,
  onRefreshCustomerOrders,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onOpenTracking,
  onBrowseShop,
  onLogout,
}: CustomerDashboardViewProps) {
  const [activeTab, setActiveTab] = useState<CustomerTab>(initialTab);
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<Order | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [receiptRefDrafts, setReceiptRefDrafts] = useState<Record<string, string>>({});
  const [uploadingReceiptOrderCode, setUploadingReceiptOrderCode] = useState<string | null>(null);
  const [receiptFeedback, setReceiptFeedback] = useState<Record<string, { ok: boolean; text: string }>>({});
  const [isRefreshingOrders, setIsRefreshingOrders] = useState(false);
  const [copiedPostalCode, setCopiedPostalCode] = useState<string | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarFeedback, setAvatarFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [avatarImgError, setAvatarImgError] = useState(false);

  useEffect(() => {
    setAvatarImgError(false);
  }, [customer.avatarUrl]);

  // Client-side square crop & JPEG compression so even 15MB/48MP iPhone/Android photos upload smoothly & fast
  const prepareMobileSafeAvatarFile = async (rawFile: File): Promise<File> => {
    try {
      const objUrl = URL.createObjectURL(rawFile);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('decode_failed'));
        el.src = objUrl;
      });
      URL.revokeObjectURL(objUrl);

      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (srcW < 16 || srcH < 16) return rawFile;

      const side = Math.min(srcW, srcH);
      const sx = Math.floor((srcW - side) / 2);
      const sy = Math.floor((srcH - side) / 2);
      const outSize = Math.min(480, Math.max(160, side));

      const canvas = document.createElement('canvas');
      canvas.width = outSize;
      canvas.height = outSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return rawFile;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outSize, outSize);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, outSize, outSize);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88)
      );
      if (!blob || blob.size < 100) return rawFile;
      return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
    } catch {
      return rawFile;
    }
  };

  const handleUploadAvatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const rawFile = e.target.files?.[0];
    e.target.value = '';
    if (!rawFile) return;

    if (rawFile.size > 20 * 1024 * 1024) {
      setAvatarFeedback({
        ok: false,
        text: 'حجم تصویر انتخاب‌شده بسیار زیاد است (حداکثر ۲۰ مگابایت).',
      });
      return;
    }

    setAvatarFeedback(null);
    setIsUploadingAvatar(true);
    try {
      const fileToUpload = await prepareMobileSafeAvatarFile(rawFile);
      const formData = new FormData();
      formData.append('file', fileToUpload);
      const token = getCustomerSessionToken();
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/store.php?action=upload_customer_avatar', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && typeof data.avatarUrl === 'string') {
        const bustedUrl = `${data.avatarUrl}${data.avatarUrl.includes('?') ? '&' : '?'}v=${Date.now()}`;
        setAvatarImgError(false);
        onUpdateCustomer({
          ...customer,
          avatarUrl: bustedUrl,
        });
        setAvatarFeedback({
          ok: true,
          text: 'تصویر پروفایل با موفقیت بهینه‌سازی و ذخیره شد ✓',
        });
      } else {
        setAvatarFeedback({
          ok: false,
          text: data?.error || 'آپلود تصویر پروفایل ناموفق بود. در صورت نیاز یک‌بار از حساب خارج و مجدد وارد شوید.',
        });
      }
    } catch {
      setAvatarFeedback({
        ok: false,
        text: 'خطا در ارتباط با سرور هنگام آپلود تصویر پروفایل.',
      });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleDeleteAvatar = async () => {
    if (isUploadingAvatar || !customer.avatarUrl) return;
    setIsUploadingAvatar(true);
    setAvatarFeedback(null);
    try {
      const token = getCustomerSessionToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/store.php?action=delete_customer_avatar', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        onUpdateCustomer({ ...customer, avatarUrl: '' });
        setAvatarFeedback({ ok: true, text: 'تصویر پروفایل حذف شد.' });
      } else {
        setAvatarFeedback({ ok: false, text: data?.error || 'حذف تصویر ناموفق بود.' });
      }
    } catch {
      setAvatarFeedback({ ok: false, text: 'خطا در ارتباط با سرور.' });
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleManualRefreshOrders = async () => {
    if (!onRefreshCustomerOrders || isRefreshingOrders) return;
    setIsRefreshingOrders(true);
    try {
      await onRefreshCustomerOrders();
    } finally {
      setIsRefreshingOrders(false);
    }
  };

  const handleUploadReceiptForOrder = async (
    order: Order,
    file?: File | null
  ) => {
    const refVal = (receiptRefDrafts[order.trackingCode] ?? order.receiptRef ?? '').trim();
    if (!file && !refVal) {
      setReceiptFeedback((prev) => ({
        ...prev,
        [order.trackingCode]: {
          ok: false,
          text: 'لطفاً تصویر فیش واریزی را انتخاب کنید یا شماره پیگیری تراکنش را وارد نمایید.',
        },
      }));
      return;
    }
    if (file) {
      if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(file.type.toLowerCase())) {
        setReceiptFeedback((prev) => ({
          ...prev,
          [order.trackingCode]: {
            ok: false,
            text: 'فقط تصاویر با فرمت JPG، PNG، WebP یا GIF مجاز هستند.',
          },
        }));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setReceiptFeedback((prev) => ({
          ...prev,
          [order.trackingCode]: {
            ok: false,
            text: 'حجم تصویر رسید نباید بیشتر از ۵ مگابایت باشد.',
          },
        }));
        return;
      }
    }

    setUploadingReceiptOrderCode(order.trackingCode);
    try {
      const fd = new FormData();
      fd.append('orderCode', order.trackingCode);
      fd.append('customerPhone', myNormPhone || normalizeIranPhone(order.customerPhone || ''));
      if (refVal) fd.append('receiptRef', refVal);
      if (file) fd.append('file', file);

      const cTok = getCustomerSessionToken();
      const headers: Record<string, string> = {};
      if (cTok) headers.Authorization = `Bearer ${cTok}`;

      const res = await fetch('/api/store.php?action=upload_receipt', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        onOrderReceiptUpdated?.(order.trackingCode, {
          paymentMethod: 'card_to_card',
          paymentStatus: 'pending_receipt_review',
          receiptImageUrl: data.url || order.receiptImageUrl || undefined,
          receiptRef: data.receiptRef || refVal || order.receiptRef || undefined,
          receiptUploadedAt: data.receiptUploadedAt || order.receiptUploadedAt || undefined,
          receiptNote: null,
        });
        setReceiptFeedback((prev) => ({
          ...prev,
          [order.trackingCode]: {
            ok: true,
            text: 'فیش واریزی با موفقیت به پنل مدیریت ارسال شد ✓ پس از تایید مدیر، سفارش شما وارد مرحله بسته‌بندی و ارسال می‌شود.',
          },
        }));
      } else {
        setReceiptFeedback((prev) => ({
          ...prev,
          [order.trackingCode]: {
            ok: false,
            text: data?.error || 'خطا در ارسال فیش واریزی. لطفاً مجدداً تلاش کنید.',
          },
        }));
      }
    } catch {
      setReceiptFeedback((prev) => ({
        ...prev,
        [order.trackingCode]: {
          ok: false,
          text: 'خطا در ارتباط با سرور جهت ارسال فیش واریزی.',
        },
      }));
    } finally {
      setUploadingReceiptOrderCode(null);
    }
  };

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const myNormPhone = useMemo(() => {
    if (isPlaceholderCustomerPhone(customer.phone)) return '';
    return normalizeIranPhone(customer.phone);
  }, [customer.phone]);

  // Filter orders strictly to only those belonging to the logged-in customer account (zero cross-customer leak)
  const customerOrders = useMemo(() => {
    const demoCodes = new Set(['VRV-10482', 'VRV-10924', 'VRV-10815']);
    const myCid = (customer.id || '').trim();
    return orders.filter((o) => {
      if (!o || demoCodes.has(o.trackingCode)) return false;
      const ordOwner = (o.ownerCustomerId || '').trim();
      if (ordOwner !== '') {
        return Boolean(myCid && myCid !== 'guest' && ordOwner === myCid);
      }
      const ordPhone = normalizeIranPhone(o.customerPhone || '');
      return Boolean(myNormPhone && ordPhone === myNormPhone);
    });
  }, [orders, myNormPhone, customer.id]);

  // Confirmed paid/COD orders (excludes abandoned gateway drafts `pending_payment` / `failed` / `awaiting_receipt` / `receipt_rejected`)
  const confirmedCustomerOrders = useMemo(
    () =>
      customerOrders.filter(
        (o) => o.paymentStatus === 'paid' || o.paymentMethod === 'cod'
      ),
    [customerOrders]
  );

  // Filter tickets strictly to only those belonging to the logged-in customer account
  const customerTickets = useMemo(() => {
    const demoTicketIds = new Set(['TCK-4105', 'TCK-4091']);
    const myCid = (customer.id || '').trim();
    return (customer.tickets || []).filter((t) => {
      if (!t || demoTicketIds.has(t.id)) return false;
      const tCid = (t.customerId || '').trim();
      if (tCid !== '') {
        return Boolean(myCid && myCid !== 'guest' && tCid === myCid);
      }
      const tPhone = normalizeIranPhone(t.customerPhone || '');
      if (myNormPhone) {
        return tPhone === myNormPhone;
      }
      return Boolean(customer.email && (t.customerPhone || '').trim().toLowerCase() === customer.email.trim().toLowerCase());
    });
  }, [customer.tickets, myNormPhone, customer.id, customer.email]);

  // Filter out legacy demo addresses
  const customerAddresses = useMemo(() => {
    return (customer.addresses || []).filter(
      (a) =>
        a &&
        !(
          (a.id === 'addr-1' || a.id === 'addr-2') &&
          normalizeIranPhone(a.phone || '') === '09123456789'
        )
    );
  }, [customer.addresses]);

  // Real purchase total and real earned loyalty points strictly from confirmed paid orders
  const totalPurchasedAmount = useMemo(
    () => confirmedCustomerOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0),
    [confirmedCustomerOrders]
  );
  const earnedLoyaltyPoints = useMemo(
    () =>
      confirmedCustomerOrders.reduce(
        (sum, o) => sum + Math.max(10, Math.round((Number(o.total) || 0) / 50000)),
        0
      ),
    [confirmedCustomerOrders]
  );

  // Profile Edit State
  const [editingProfile, setEditingProfile] = useState(false);
  const [fullName, setFullName] = useState(customer.fullName);
  const [phone, setPhone] = useState(
    isPlaceholderCustomerPhone(customer.phone) ? '' : customer.phone
  );
  const [email, setEmail] = useState(customer.email);
  const [nationalCode, setNationalCode] = useState(customer.nationalCode);
  const [city, setCity] = useState(customer.city);
  const [profileSavedToast, setProfileSavedToast] = useState(false);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);

  // Quick Phone & City Completion State (for Google-authenticated users without phone/city)
  const [quickPhoneInput, setQuickPhoneInput] = useState('');
  const [quickCityInput, setQuickCityInput] = useState(customer.city || '');
  const [quickPhoneError, setQuickPhoneError] = useState<string | null>(null);

  // Password Change State
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [passwordStatusMsg, setPasswordStatusMsg] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Live Server Order Tracking Lookup State (strictly scoped to the authenticated customer's own account)
  const [lookupTrackingCode, setLookupTrackingCode] = useState('');
  const [isLookingUpOrder, setIsLookingUpOrder] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookedUpOrder, setLookedUpOrder] = useState<Order | null>(null);

  const lastCustomerKeyRef = useRef<string>('');
  const editingProfileRef = useRef<boolean>(false);
  editingProfileRef.current = editingProfile;

  // Sync profile inputs ONLY when the logged-in customer changes or when NOT actively editing (never wipe typed mobile inputs on 6s polling!)
  useEffect(() => {
    const custKey = `${customer.id || ''}|${customer.phone || ''}`;
    const customerChanged = custKey !== lastCustomerKeyRef.current;
    const cleanPhone = isPlaceholderCustomerPhone(customer.phone) ? '' : customer.phone;

    if (customerChanged) {
      lastCustomerKeyRef.current = custKey;
      setFullName(customer.fullName);
      setPhone(cleanPhone);
      setLookedUpOrder(null);
      setLookupError(null);
      setLookupTrackingCode('');
      setEmail(customer.email);
      setNationalCode(customer.nationalCode === '—' ? '' : customer.nationalCode);
      setCity(customer.city);
      setQuickCityInput(customer.city || '');
      return;
    }

    if (!editingProfileRef.current) {
      setFullName(customer.fullName);
      setPhone(cleanPhone);
      setEmail(customer.email);
      setNationalCode(customer.nationalCode === '—' ? '' : customer.nationalCode);
      setCity(customer.city);
    }
    setQuickCityInput((prev) => prev || customer.city || '');
  }, [customer]);

  // New / Edit Address Form State
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrTitle, setAddrTitle] = useState('');
  const [addrRecipient, setAddrRecipient] = useState(customer.fullName);
  const [addrPhone, setAddrPhone] = useState(
    isPlaceholderCustomerPhone(customer.phone) ? '' : customer.phone
  );
  const [addrCity, setAddrCity] = useState(customer.city);
  const [addrPostalCode, setAddrPostalCode] = useState('');
  const [addrFull, setAddrFull] = useState('');

  // New Support Ticket Form & Two-Way Thread Reply State
  const [showTicketForm, setShowTicketForm] = useState(false);
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketDept, setTicketDept] = useState<SupportTicket['department']>('tracking');
  const [ticketOrderCode, setTicketOrderCode] = useState(
    customerOrders[0]?.trackingCode ?? ''
  );
  const [ticketMsg, setTicketMsg] = useState('');
  const [ticketSavedToast, setTicketSavedToast] = useState(false);
  const [ticketReplyDrafts, setTicketReplyDrafts] = useState<Record<string, string>>({});
  const [sendingTicketReplyId, setSendingTicketReplyId] = useState<string | null>(null);
  const [ticketReplyFeedback, setTicketReplyFeedback] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});

  const getTicketThreadMessages = (tck: SupportTicket): TicketMessage[] => {
    if (Array.isArray(tck.messages) && tck.messages.length > 0) {
      return tck.messages;
    }
    const list: TicketMessage[] = [];
    if (tck.userMessage && tck.userMessage.trim()) {
      list.push({
        id: `${tck.id}-init-user`,
        sender: 'customer',
        senderName: tck.customerName || customer.fullName || 'شما',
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

  const wishlistedProducts = products.filter((p) => wishlistIds.includes(p.id));

  const handleSelectTab = (tab: CustomerTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const handleSaveProfile = (e: FormEvent) => {
    e.preventDefault();
    setProfileErrorMsg(null);
    // Preserve verified account phone if already verified; only allow setting phone if account had none (Google auth)
    let formattedPhone = myNormPhone ? toPersianDigits(myNormPhone) : '';
    if (!myNormPhone) {
      const trimmedPhone = phone.trim();
      if (trimmedPhone) {
        const norm = normalizeIranPhone(trimmedPhone);
        if (!/^09\d{9}$/.test(norm) || norm === '09120000000') {
          setProfileErrorMsg(
            'لطفاً یک شماره موبایل واقعی ۱۱ رقمی (شروع با ۰۹) وارد نمایید.'
          );
          return;
        }
        formattedPhone = toPersianDigits(norm);
      }
    }
    onUpdateCustomer({
      ...customer,
      fullName: fullName.trim() || customer.fullName,
      phone: formattedPhone,
      email: email.trim(),
      nationalCode: nationalCode.trim(),
      city: city.trim(),
      loyaltyPoints: earnedLoyaltyPoints,
      addresses: customerAddresses,
      tickets: customerTickets,
    });
    setEditingProfile(false);
    setProfileSavedToast(true);
    window.setTimeout(() => setProfileSavedToast(false), 2500);
  };

  const handleQuickPhoneSave = (e: FormEvent) => {
    e.preventDefault();
    setQuickPhoneError(null);
    const norm = normalizeIranPhone(quickPhoneInput || customer.phone);
    if (!/^09\d{9}$/.test(norm) || norm === '09120000000') {
      setQuickPhoneError('لطفاً شماره موبایل ۱۱ رقمی معتبر خود (شروع با ۰۹) را وارد کنید.');
      return;
    }
    const cleanCityVal = (quickCityInput || customer.city || '').trim();
    if (cleanCityVal.length < 2) {
      setQuickPhoneError('لطفاً نام شهر محل سکونت خود را وارد نمایید.');
      return;
    }
    const formatted = toPersianDigits(norm);
    onUpdateCustomer({
      ...customer,
      phone: formatted,
      city: cleanCityVal,
      loyaltyPoints: earnedLoyaltyPoints,
      addresses: customerAddresses,
      tickets: customerTickets,
    });
    setQuickPhoneInput('');
    setProfileSavedToast(true);
    window.setTimeout(() => setProfileSavedToast(false), 2500);
  };

  const handlePasswordChangeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordStatusMsg(null);
    if (newPasswordInput.length < 6) {
      setPasswordStatusMsg({
        ok: false,
        text: 'رمز عبور جدید باید حداقل ۶ کاراکتر باشد.',
      });
      return;
    }
    if (newPasswordInput !== confirmPasswordInput) {
      setPasswordStatusMsg({
        ok: false,
        text: 'رمز عبور جدید و تکرار آن با یکدیگر مطابقت ندارند.',
      });
      return;
    }
    const result = await updateCustomerAccountPassword(customer, newPasswordInput);
    setPasswordStatusMsg({ ok: result.ok, text: result.message });
    if (result.ok) {
      setNewPasswordInput('');
      setConfirmPasswordInput('');
    }
  };

  const handleLiveOrderLookup = async (e: FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookedUpOrder(null);
    const code = lookupTrackingCode
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .trim()
      .toUpperCase();
    if (!code) {
      setLookupError('لطفاً کد رهگیری سفارش خود (مثلاً VRV-72451) را وارد نمایید.');
      return;
    }
    setIsLookingUpOrder(true);
    try {
      const token = getCustomerSessionToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/store.php?action=track_order', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          trackingCode: code,
          authenticatedOnly: true,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.orders) && data.orders.length > 0) {
        const freshOrder = data.orders[0] as Order;
        setLookedUpOrder(freshOrder);
        // Immediately mirror fresh live status & tracking code into this customer's Orders list
        onOrderReceiptUpdated?.(freshOrder.trackingCode, {
          status: freshOrder.status,
          postalTrackingCode: freshOrder.postalTrackingCode,
          paymentStatus: freshOrder.paymentStatus,
          paymentRefId: freshOrder.paymentRefId,
          receiptImageUrl: freshOrder.receiptImageUrl,
          receiptRef: freshOrder.receiptRef,
          receiptNote: freshOrder.receiptNote,
        });
      } else {
        setLookupError(
          data?.error ||
            'سفارشی با این کد در حساب کاربری شما یافت نشد. شما فقط به کدهای سفارش ثبت‌شده در حساب خودتان دسترسی دارید.'
        );
      }
    } catch {
      setLookupError('خطا در برقراری ارتباط با سرور رهگیری سفارش.');
    } finally {
      setIsLookingUpOrder(false);
    }
  };

  const handleStartEditAddress = (addr: CustomerAddress) => {
    setEditingAddressId(addr.id);
    setAddrTitle(addr.title);
    setAddrRecipient(addr.recipientName);
    setAddrPhone(addr.phone);
    setAddrCity(addr.city);
    setAddrPostalCode(addr.postalCode);
    setAddrFull(addr.fullAddress);
    setShowAddressForm(true);
  };

  const handleAddAddress = (e: FormEvent) => {
    e.preventDefault();
    if (!addrTitle.trim() || !addrFull.trim() || !addrCity.trim()) return;
    const normAddrPhone = normalizeIranPhone(addrPhone);
    const cleanAddrPhone = /^09\d{9}$/.test(normAddrPhone)
      ? toPersianDigits(normAddrPhone)
      : myNormPhone
      ? toPersianDigits(myNormPhone)
      : '';

    let nextAddresses: CustomerAddress[];
    if (editingAddressId) {
      nextAddresses = customerAddresses.map((a) =>
        a.id === editingAddressId
          ? {
              ...a,
              title: addrTitle.trim(),
              recipientName: addrRecipient.trim() || customer.fullName,
              phone: cleanAddrPhone,
              city: addrCity.trim(),
              postalCode: addrPostalCode.trim(),
              fullAddress: addrFull.trim(),
            }
          : a
      );
    } else {
      const newAddr: CustomerAddress = {
        id: `addr-${Date.now()}`,
        title: addrTitle.trim(),
        recipientName: addrRecipient.trim() || customer.fullName,
        phone: cleanAddrPhone,
        city: addrCity.trim(),
        postalCode: addrPostalCode.trim(),
        fullAddress: addrFull.trim(),
        isDefault: customerAddresses.length === 0,
      };
      nextAddresses = [newAddr, ...customerAddresses];
    }

    onUpdateCustomer({
      ...customer,
      city: customer.city || addrCity.trim(),
      addresses: nextAddresses,
      tickets: customerTickets,
    });
    setEditingAddressId(null);
    setAddrTitle('');
    setAddrPostalCode('');
    setAddrFull('');
    setShowAddressForm(false);
  };

  const handleSetDefaultAddress = (id: string) => {
    onUpdateCustomer({
      ...customer,
      addresses: customerAddresses.map((a) => ({
        ...a,
        isDefault: a.id === id,
      })),
      tickets: customerTickets,
    });
  };

  const handleDeleteAddress = (id: string) => {
    onUpdateCustomer({
      ...customer,
      addresses: customerAddresses.filter((a) => a.id !== id),
      tickets: customerTickets,
    });
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    if (!ticketSubject.trim() || !ticketMsg.trim()) return;
    const nowLabel = new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());
    const draftTicket: SupportTicket = {
      id: `TCK-${Math.floor(4200 + Math.random() * 5000)}`,
      customerId: customer.id,
      subject: ticketSubject.trim(),
      department: ticketDept,
      orderCode: ticketOrderCode || undefined,
      customerName: customer.fullName,
      customerPhone: myNormPhone ? toPersianDigits(myNormPhone) : customer.email || '—',
      status: 'pending',
      createdAt: nowLabel,
      userMessage: ticketMsg.trim(),
      messages: [
        {
          id: `msg-${Date.now()}`,
          sender: 'customer',
          senderName: customer.fullName,
          text: ticketMsg.trim(),
          createdAt: nowLabel,
        },
      ],
    };

    let savedTicket: SupportTicket = draftTicket;
    try {
      const tTok = getCustomerSessionToken();
      const tHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (tTok) tHeaders.Authorization = `Bearer ${tTok}`;
      const res = await fetch('/api/store.php?action=submit_ticket', {
        method: 'POST',
        credentials: 'include',
        headers: tHeaders,
        body: JSON.stringify({ ticket: draftTicket }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.ticket) {
        savedTicket = data.ticket as SupportTicket;
      }
    } catch {
      // Fallback to local ticket if offline
    }

    const nextTickets = [savedTicket, ...customerTickets.filter((t) => t.id !== savedTicket.id)];
    onUpdateCustomer({
      ...customer,
      addresses: customerAddresses,
      tickets: nextTickets,
    });
    setTicketSubject('');
    setTicketMsg('');
    setShowTicketForm(false);
    setTicketSavedToast(true);
    window.setTimeout(() => setTicketSavedToast(false), 3000);
  };

  const handleSendCustomerTicketReply = async (tck: SupportTicket) => {
    if (tck.status === 'closed') return;
    const textVal = (ticketReplyDrafts[tck.id] ?? '').trim();
    if (!textVal) return;

    setSendingTicketReplyId(tck.id);
    setTicketReplyFeedback((prev) => {
      const next = { ...prev };
      delete next[tck.id];
      return next;
    });

    try {
      const token = getCustomerSessionToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/store.php?action=customer_reply_ticket', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          ticketId: tck.id,
          message: textVal,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.ticket) {
        const updatedTck = data.ticket as SupportTicket;
        const nextTickets = [
          updatedTck,
          ...customerTickets.filter((item) => item.id !== updatedTck.id),
        ];
        onUpdateCustomer({
          ...customer,
          addresses: customerAddresses,
          tickets: nextTickets,
        });
        setTicketReplyDrafts((prev) => ({ ...prev, [tck.id]: '' }));
        setTicketReplyFeedback((prev) => ({
          ...prev,
          [tck.id]: {
            ok: true,
            text: 'پیام شما در ادامه همین گفتگو ثبت شد و برای کارشناس پشتیبانی ارسال گردید ✓',
          },
        }));
      } else {
        setTicketReplyFeedback((prev) => ({
          ...prev,
          [tck.id]: {
            ok: false,
            text: data?.error || 'خطا در ارسال پیام در تیکت. لطفاً مجدداً تلاش کنید.',
          },
        }));
        if (data?.code === 'TICKET_CLOSED') {
          onRefreshCustomerOrders?.();
        }
      }
    } catch {
      setTicketReplyFeedback((prev) => ({
        ...prev,
        [tck.id]: {
          ok: false,
          text: 'خطا در ارتباط با سرور برای ارسال پیام.',
        },
      }));
    } finally {
      setSendingTicketReplyId(null);
    }
  };

  const handleCopyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCoupon(code);
      window.setTimeout(() => setCopiedCoupon(null), 1800);
    } catch {
      setCopiedCoupon(null);
    }
  };

  return (
    <div className="bg-[#FAF9F6] min-h-screen py-7 sm:py-10 pb-24 md:pb-16">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
        {/* =====================================================================
            TOP CUSTOMER HERO & SNAPP-PAY WALLET BANNER
           ===================================================================== */}
        <section className="rounded-[32px] bg-gradient-to-br from-[#1E1B4B] via-[#2E1065] to-[#141229] text-white p-5 sm:p-8 shadow-lg relative overflow-hidden">
          <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#6D28D9]/35 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-[#0D9488]/25 blur-3xl pointer-events-none" />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            {/* Customer Identity with Secure Avatar Upload */}
            <div className="lg:col-span-7 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="relative shrink-0 self-start sm:self-center">
                <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-[#6D28D9] via-[#DB2777] to-[#0D9488] p-0.5 shadow-lg">
                  <div className="relative w-full h-full rounded-[22px] bg-[#141229] overflow-hidden flex items-center justify-center text-2xl font-black text-white">
                    {customer.avatarUrl && !avatarImgError ? (
                      <img
                        src={customer.avatarUrl}
                        alt={customer.fullName}
                        onError={() => setAvatarImgError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span>{customer.fullName.charAt(0)}</span>
                    )}
                    {isUploadingAvatar && (
                      <div className="absolute inset-0 bg-[#141229]/75 flex items-center justify-center">
                        <RefreshCw className="w-5 h-5 text-white animate-spin" />
                      </div>
                    )}
                  </div>
                </div>

                {/* Upload Camera Badge Button */}
                <label
                  title="آپلود یا تغییر تصویر پروفایل (JPG/PNG/WebP — حداکثر ۲ مگابایت)"
                  className="cursor-pointer absolute -bottom-1.5 -left-1.5 w-8 h-8 rounded-2xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white border-2 border-[#1E1B4B] shadow-md flex items-center justify-center transition-transform hover:scale-105"
                >
                  <Camera className="w-4 h-4" />
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingAvatar}
                    onChange={handleUploadAvatar}
                    className="hidden"
                  />
                </label>

                {customer.avatarUrl && !isUploadingAvatar && (
                  <button
                    type="button"
                    onClick={handleDeleteAvatar}
                    title="حذف تصویر پروفایل"
                    className="absolute -top-1.5 -left-1.5 w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white border-2 border-[#1E1B4B] flex items-center justify-center shadow-sm transition-transform hover:scale-105 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {avatarFeedback && (
                  <div
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-extrabold ${
                      avatarFeedback.ok
                        ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                        : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                    }`}
                  >
                    <span>{avatarFeedback.text}</span>
                    <button
                      type="button"
                      onClick={() => setAvatarFeedback(null)}
                      className="opacity-70 hover:opacity-100"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#34D399]/20 border border-[#34D399]/40 px-2.5 py-0.5 text-[11px] font-extrabold text-[#A7F3D0]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>مشتری ویژه تاییدشده</span>
                  </span>
                  <span className="text-xs text-slate-300">
                    عضویت از {customer.memberSince}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-black text-white">
                  خوش آمدید، {customer.fullName}
                </h1>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  <span className="font-mono-num">
                    موبایل:{' '}
                    {myNormPhone ? (
                      toPersianDigits(myNormPhone)
                    ) : (
                      <strong className="text-amber-300 font-bold">
                        ثبت نشده (نیاز به تکمیل)
                      </strong>
                    )}
                  </span>
                  {customer.email && (
                    <>
                      <span>·</span>
                      <span dir="ltr" className="text-slate-300">
                        {customer.email}
                      </span>
                    </>
                  )}
                  <span>·</span>
                  <span>
                    شهر:{' '}
                    {customer.city ? (
                      customer.city
                    ) : (
                      <strong className="text-amber-300 font-bold">
                        ثبت نشده (نیاز به تکمیل)
                      </strong>
                    )}
                  </span>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-[#6D28D9]/80 hover:bg-[#6D28D9] border border-white/20 px-2.5 py-1 text-[11px] font-bold text-white transition-colors">
                    <Camera className="w-3.5 h-3.5" />
                    <span>{customer.avatarUrl ? 'تغییر تصویر پروفایل' : 'افزودن تصویر پروفایل'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingAvatar}
                      onChange={handleUploadAvatar}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditingProfile((prev) => !prev)}
                    className="rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1 text-[11px] font-bold text-white transition-colors"
                  >
                    {editingProfile ? 'بستن ویرایش مشخصات' : 'ویرایش مشخصات فردی'}
                  </button>
                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-xs font-extrabold shadow-sm transition-colors cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>خروج از حساب کاربری</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Real Total Purchases & Real Loyalty Points Cards */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#A7F3D0] font-bold">
                  <span>مجموع خریدهای قطعی شما</span>
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <p className="text-base sm:text-lg font-black text-white tabular-nums">
                  {formatToman(totalPurchasedAmount)}{' '}
                  <span className="text-[11px] font-normal text-slate-300">تومان</span>
                </p>
                <span className="block text-[10.5px] text-slate-300">
                  در {toPersianDigits(confirmedCustomerOrders.length)} سفارش قطعی · ۷ روز ضمانت اصالت
                </span>
              </div>

              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs text-amber-300 font-bold">
                  <span>امتیاز باشگاه مشتریان</span>
                  <Award className="w-4 h-4" />
                </div>
                <p className="text-base sm:text-lg font-black text-white tabular-nums">
                  {toPersianDigits(earnedLoyaltyPoints)}{' '}
                  <span className="text-[11px] font-normal text-slate-300">امتیاز</span>
                </p>
                <span className="block text-[10.5px] text-slate-300">
                  به ازای هر ۵۰ هزار تومان خرید، ۱ امتیاز
                </span>
              </div>
            </div>
          </div>

          {/* Inline Profile Edit Drawer */}
          <AnimatePresence initial={false}>
            {editingProfile && (
              <motion.form
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                onSubmit={handleSaveProfile}
                className="relative z-10 mt-6 pt-5 border-t border-white/15 overflow-hidden space-y-3"
              >
                {profileErrorMsg && (
                  <div className="rounded-xl bg-rose-500/20 border border-rose-400/40 px-3.5 py-2 text-xs font-bold text-rose-200">
                    • {profileErrorMsg}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">
                      نام و نام خانوادگی
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full rounded-xl bg-white/15 border border-white/25 px-3 py-2 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">
                      {myNormPhone ? 'شماره موبایل تاییدشده حساب' : 'شماره موبایل ۱۱ رقمی (۰۹...)'}
                    </label>
                    <input
                      type="tel"
                      dir="ltr"
                      placeholder="09123456789"
                      value={phone}
                      readOnly={Boolean(myNormPhone)}
                      onChange={(e) => {
                        if (!myNormPhone) setPhone(e.target.value);
                      }}
                      className={`w-full rounded-xl bg-white/15 border border-white/25 px-3 py-2 text-xs font-mono-num text-left text-white focus:outline-none ${
                        myNormPhone ? 'opacity-75 cursor-not-allowed' : ''
                      }`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">
                      کد ملی (جهت فاکتور رسمی)
                    </label>
                    <input
                      type="text"
                      value={nationalCode}
                      onChange={(e) => setNationalCode(e.target.value)}
                      className="w-full rounded-xl bg-white/15 border border-white/25 px-3 py-2 text-xs font-mono-num text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">شهر</label>
                    <input
                      type="text"
                      placeholder="مثلاً: شیراز، مشهد، تهران..."
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full rounded-xl bg-white/15 border border-white/25 px-3 py-2 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="submit"
                      className="w-full rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white py-2 px-4 text-xs font-extrabold transition-colors"
                    >
                      ذخیره مشخصات حساب
                    </button>
                  </div>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {profileSavedToast && (
            <div className="relative z-10 mt-4 rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-4 py-2 text-xs font-bold text-emerald-200">
              ✓ اطلاعات حساب کاربری شما با موفقیت بروزرسانی شد.
            </div>
          )}
        </section>

        {/* =====================================================================
            MAIN 2-COLUMN CUSTOMER PORTAL LAYOUT (Sidebar Tabs + Content)
           ===================================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Right Navigation Sidebar (Col-Span-3) */}
          <aside className="lg:col-span-3 rounded-[28px] bg-white border border-[#E8E6F2] p-3.5 space-y-1.5 shadow-2xs lg:sticky lg:top-24">
            {(
              [
                ['overview', 'پیشخوان حساب کاربری', User, null],
                ['orders', 'سفارش‌ها و فاکتورهای من', Package, customerOrders.length],
                ['addresses', 'دفترچه آدرس‌های ارسال', MapPin, customerAddresses.length],
                ['wishlist', 'علاقه‌مندی‌ها و کد تخفیف', Heart, wishlistedProducts.length],
                ['tickets', 'تیکت پشتیبانی و مرجوعی', HelpCircle, customerTickets.length],
              ] as [CustomerTab, string, typeof Wallet, number | null][]
            ).map(([key, label, Icon, badgeCount]) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectTab(key)}
                  className={`w-full flex items-center justify-between gap-2.5 rounded-2xl px-3.5 py-3 text-xs font-extrabold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#6D28D9] text-white shadow-sm'
                      : 'text-slate-700 hover:bg-[#FAF9F6] hover:text-[#6D28D9]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {badgeCount !== null && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10.5px] font-black tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[#EDE9FE] text-[#5B21B6]'
                      }`}
                    >
                      {toPersianDigits(badgeCount)}
                    </span>
                  )}
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-slate-100 space-y-2">
              <button
                type="button"
                onClick={onBrowseShop}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#FAF9F6] hover:bg-[#EDE9FE] text-[#5B21B6] px-3.5 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>بازگشت به ویترین فروشگاه</span>
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 px-3.5 py-2.5 text-xs font-extrabold transition-all cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>خروج از حساب کاربری</span>
                </button>
              )}
            </div>
          </aside>

          {/* Left Main Content Panel (Col-Span-9) */}
          <div className="lg:col-span-9 space-y-6">
            {/* -----------------------------------------------------------------
                TAB 1: OVERVIEW, MOBILE & CITY COMPLETION, LIVE ORDER LOOKUP & SECURITY
               ----------------------------------------------------------------- */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* Mobile Number & City Completion Banner (Shown if user has not entered phone or city) */}
                {(!myNormPhone || !customer.city) && (
                  <form
                    onSubmit={handleQuickPhoneSave}
                    className="rounded-[28px] border-2 border-amber-300 bg-amber-50/90 p-5 space-y-3 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-sm sm:text-base font-black text-amber-950">
                          تکمیل شماره موبایل و شهر محل سکونت (جهت اتصال خودکار سفارش‌ها و ارسال مرسوله)
                        </h2>
                        <p className="text-xs text-amber-800 mt-0.5">
                          لطفاً شماره موبایل ۱۱ رقمی و نام شهر خود را وارد نمایید تا سفارش‌ها و فاکتورهای شما به این حساب متصل شوند.
                        </p>
                      </div>
                    </div>
                    {quickPhoneError && (
                      <p className="text-xs font-bold text-rose-700">• {quickPhoneError}</p>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="tel"
                        dir="ltr"
                        value={quickPhoneInput || (myNormPhone ? myNormPhone : '')}
                        onChange={(e) => setQuickPhoneInput(e.target.value)}
                        placeholder="شماره موبایل (0912...)"
                        className="ds-input !bg-white px-4 py-2.5 text-xs font-mono-num font-black text-left sm:w-52"
                      />
                      <input
                        type="text"
                        value={quickCityInput}
                        onChange={(e) => setQuickCityInput(e.target.value)}
                        placeholder="نام شهر خود را وارد کنید..."
                        className="ds-input !bg-white px-4 py-2.5 text-xs font-bold sm:w-52"
                      />
                      <button
                        type="submit"
                        className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-5 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
                      >
                        ثبت شماره موبایل و شهر در حساب
                      </button>
                    </div>
                  </form>
                )}

                {/* 4 Summary Metric Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                  <div className="rounded-3xl bg-white border border-[#E8E6F2] p-4 space-y-1">
                    <span className="text-[11px] font-bold text-slate-400">کل سفارش‌ها</span>
                    <p className="text-xl font-black text-[#141229] tabular-nums">
                      {toPersianDigits(customerOrders.length)} سفارش
                    </p>
                    <span className="text-[10.5px] text-emerald-600 font-bold">
                      همراه با ضمانت ۷ روزه
                    </span>
                  </div>

                  <div className="rounded-3xl bg-white border border-[#E8E6F2] p-4 space-y-1">
                    <span className="text-[11px] font-bold text-slate-400">
                      سفارش در حال ارسال
                    </span>
                    <p className="text-xl font-black text-[#6D28D9] tabular-nums">
                      {toPersianDigits(
                        confirmedCustomerOrders.filter((o) => o.status !== 'delivered').length
                      )}{' '}
                      مرسوله
                    </p>
                    <span className="text-[10.5px] text-slate-500">پست پیشتاز / تیپاکس</span>
                  </div>

                  <div className="rounded-3xl bg-white border border-[#E8E6F2] p-4 space-y-1">
                    <span className="text-[11px] font-bold text-slate-400">
                      کالاهای علاقه‌مندی
                    </span>
                    <p className="text-xl font-black text-[#E11D48] tabular-nums">
                      {toPersianDigits(wishlistedProducts.length)} کالا
                    </p>
                    <span className="text-[10.5px] text-slate-500">آماده افزودن به سبد</span>
                  </div>

                  <div className="rounded-3xl bg-white border border-[#E8E6F2] p-4 space-y-1">
                    <span className="text-[11px] font-bold text-slate-400">
                      کدهای تخفیف فعال
                    </span>
                    <p className="text-xl font-black text-[#0D9488] tabular-nums">
                      {toPersianDigits(coupons.length)} کد هدیه
                    </p>
                    <span className="text-[10.5px] text-slate-500">بدون محدودیت دپارتمان</span>
                  </div>
                </div>

                {/* Live Server Order Lookup & Postal Tracking Card (Strictly Locked to Logged-In Account) */}
                <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center shrink-0">
                        <Truck className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base sm:text-lg font-black text-[#141229]">
                          استعلام و رهگیری لحظه‌ای سفارش‌های من با کد سفارش
                        </h2>
                        <p className="text-xs text-slate-500">
                          کد سفارش اختصاصی حساب خودتان (VRV) را وارد کنید (امکان استعلام کد سفارش سایر مشتریان به دلایل امنیتی مسدود است)
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-[#ECFDF5] border border-emerald-200 px-3 py-1 text-xs font-extrabold text-emerald-800">
                      قفل امنیتی روی حساب {customer.fullName} ✓
                    </span>
                  </div>

                  <form
                    onSubmit={handleLiveOrderLookup}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                  >
                    <input
                      type="text"
                      dir="ltr"
                      value={lookupTrackingCode}
                      onChange={(e) => setLookupTrackingCode(e.target.value)}
                      placeholder="کد سفارش من (مثلاً VRV-72451)"
                      className="sm:col-span-2 ds-input !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono-num font-black text-left"
                    />
                    <button
                      type="submit"
                      disabled={isLookingUpOrder}
                      className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 text-white px-4 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      {isLookingUpOrder ? 'در حال استعلام از سرور...' : 'استعلام سفارش من'}
                    </button>
                  </form>

                  {lookupError && (
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                      • {lookupError}
                    </div>
                  )}

                  {lookedUpOrder && (
                    <div className="rounded-2xl border-2 border-[#6D28D9]/30 bg-[#F5F3FF]/50 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-sm font-black text-[#141229]">
                            {lookedUpOrder.trackingCode}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                              STATUS_LABELS[lookedUpOrder.status].bg
                            } ${STATUS_LABELS[lookedUpOrder.status].color}`}
                          >
                            {STATUS_LABELS[lookedUpOrder.status].label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedInvoiceOrder(lookedUpOrder)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#141229] text-white px-3 py-1.5 text-xs font-extrabold"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>مشاهده فاکتور رسمی</span>
                        </button>
                      </div>
                      <p className="text-xs text-slate-600">
                        گیرنده: <strong>{lookedUpOrder.customerName}</strong> · شهر:{' '}
                        <strong>{lookedUpOrder.city}</strong> · مبلغ کل:{' '}
                        <strong className="font-mono-num">
                          {formatToman(lookedUpOrder.total)} تومان
                        </strong>
                      </p>
                    </div>
                  )}
                </div>

                {/* Account Security & Password Management Box */}
                <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-black text-[#141229]">
                        امنیت حساب کاربری و تنظیم / تغییر رمز عبور
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        می‌توانید برای ورود مستقیم با شماره موبایل ({myNormPhone ? toPersianDigits(myNormPhone) : 'پس از ثبت شماره موبایل'})، رمز عبور اختصاصی تنظیم یا رمز فعلی خود را تغییر دهید
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={handlePasswordChangeSubmit}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-3"
                  >
                    <input
                      type="password"
                      dir="ltr"
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="رمز عبور جدید (حداقل ۶ کاراکتر)"
                      className="ds-input !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                    />
                    <input
                      type="password"
                      dir="ltr"
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="تکرار رمز عبور جدید"
                      className="ds-input !bg-[#FAF9F6] px-3.5 py-2.5 text-xs font-mono text-left"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-4 py-2.5 text-xs font-extrabold transition-colors cursor-pointer"
                    >
                      ذخیره و بروزرسانی رمز عبور
                    </button>
                  </form>

                  {passwordStatusMsg && (
                    <div
                      className={`rounded-2xl border p-3 text-xs font-bold ${
                        passwordStatusMsg.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {passwordStatusMsg.text}
                    </div>
                  )}
                </div>

                {/* Recent Orders Preview */}
                <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-4 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-black text-[#141229]">
                      آخرین سفارش‌های ثبت‌شده شما
                    </h2>
                    <button
                      type="button"
                      onClick={() => handleSelectTab('orders')}
                      className="text-xs font-extrabold text-[#6D28D9] hover:underline"
                    >
                      مشاهده همه سفارش‌ها و فاکتورها ←
                    </button>
                  </div>

                  {customerOrders.length > 0 ? (
                    <div className="space-y-3">
                      {customerOrders.slice(0, 2).map((order) => {
                        const isUnpaidGateway =
                          order.paymentMethod === 'online' &&
                          (order.paymentStatus === 'pending_payment' ||
                            order.paymentStatus === 'failed');
                        const st = isUnpaidGateway
                          ? {
                              label: 'پرداخت ناتمام درگاه',
                              bg: 'bg-rose-50 border-rose-200',
                              color: 'text-rose-700',
                            }
                          : STATUS_LABELS[order.status];
                        return (
                          <div
                            key={order.trackingCode}
                            className="rounded-2xl border border-slate-200/80 bg-[#FAF9F6] p-4 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="font-mono-num text-sm font-black text-[#141229]">
                                  {order.trackingCode}
                                </span>
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${st.bg} ${st.color}`}
                                >
                                  {st.label}
                                </span>
                              </div>
                              <p className="text-xs text-slate-500 tabular-nums">
                                تاریخ: {order.createdAt} · مبلغ کل:{' '}
                                {formatToman(order.total)} تومان
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedInvoiceOrder(order)}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#6D28D9] px-3 py-2 text-xs font-bold text-slate-700 transition-colors"
                              >
                                <FileText className="w-3.5 h-3.5 text-[#6D28D9]" />
                                <span>فاکتور رسمی</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectTab('orders')}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-3.5 py-2 text-xs font-extrabold transition-colors"
                              >
                                <Truck className="w-3.5 h-3.5" />
                                <span>رهگیری مرسوله در پنل</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#FAF9F6] border border-dashed border-slate-200 p-6 text-center space-y-2">
                      <p className="text-xs font-bold text-slate-600">
                        هنوز سفارشی با شماره موبایل شما ({customer.phone}) ثبت نشده است.
                      </p>
                      <button
                        type="button"
                        onClick={onBrowseShop}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2 text-xs font-extrabold transition-colors"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>مشاهده محصولات و ثبت اولین سفارش</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* -----------------------------------------------------------------
                TAB 2: FULL ORDERS HISTORY, EMBEDDED POSTAL TRACKING & INVOICES
               ----------------------------------------------------------------- */}
            {activeTab === 'orders' && (
              <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-5 shadow-2xs">
                <div className="border-b border-slate-100 pb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-black text-[#141229]">
                        سفارش‌ها، پیگیری مرسولات پستی و فاکتورهای من
                      </h2>
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-extrabold text-emerald-700 inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>همگام‌سازی زنده · {customer.fullName}</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      رهگیری لحظه‌ای ۴ مرحله‌ای مرسولات پستی، شماره تراکنش بانکی شاپرک (RefID) و دریافت فاکتور رسمی
                    </p>
                  </div>

                  {onRefreshCustomerOrders && (
                    <button
                      type="button"
                      onClick={handleManualRefreshOrders}
                      disabled={isRefreshingOrders}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5F3FF] hover:bg-[#EDE9FE] border border-[#DDD6FE] text-[#5B21B6] px-3.5 py-2 text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isRefreshingOrders ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {isRefreshingOrders ? 'در حال بروزرسانی...' : 'بروزرسانی لحظه‌ای وضعیت'}
                      </span>
                    </button>
                  )}
                </div>

                <div className="space-y-5">
                  {customerOrders.length === 0 && (
                    <div className="rounded-2xl bg-[#FAF9F6] border border-dashed border-slate-200 p-8 text-center space-y-2.5">
                      <p className="text-xs font-bold text-slate-600">
                        تا این لحظه سفارشی در حساب کاربری شما ({toPersianDigits(customer.phone)}) ثبت نشده است.
                      </p>
                      <button
                        type="button"
                        onClick={onBrowseShop}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2 text-xs font-extrabold transition-colors"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>ورود به فروشگاه و ثبت سفارش</span>
                      </button>
                    </div>
                  )}
                  {customerOrders.map((order) => {
                    const isUnpaidGateway =
                      order.paymentMethod === 'online' &&
                      (order.paymentStatus === 'pending_payment' ||
                        order.paymentStatus === 'failed');
                    const st = isUnpaidGateway
                      ? {
                          label: 'پرداخت ناتمام درگاه',
                          bg: 'bg-rose-50 border-rose-200',
                          color: 'text-rose-700',
                        }
                      : STATUS_LABELS[order.status];
                    const statusOrder: Order['status'][] = [
                      'pending',
                      'processing',
                      'shipped',
                      'delivered',
                    ];
                    const currentStageIdx = isUnpaidGateway
                      ? -1
                      : statusOrder.indexOf(order.status);

                    return (
                      <div
                        key={order.trackingCode}
                        className="rounded-3xl border-2 border-[#E8E6F2] bg-[#FAF9F6] p-4 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200/80">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-xs font-bold text-slate-500">
                              کد رهگیری سفارش:
                            </span>
                            <span className="text-base font-black font-mono-num text-[#141229] bg-white border border-slate-200 rounded-xl px-3 py-0.5">
                              {order.trackingCode}
                            </span>
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${st.bg} ${st.color}`}
                            >
                              {st.label}
                            </span>
                            <span className="text-xs text-slate-500">
                              · ثبت: {order.createdAt}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedInvoiceOrder(order)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#141229] hover:bg-[#6D28D9] text-white px-3.5 py-2 text-xs font-extrabold transition-colors"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>مشاهده و چاپ فاکتور رسمی</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTicketOrderCode(order.trackingCode);
                                setTicketDept('tracking');
                                setShowTicketForm(true);
                                handleSelectTab('tickets');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#6D28D9] px-3 py-2 text-xs font-bold text-slate-700 transition-colors"
                            >
                              <HelpCircle className="w-3.5 h-3.5 text-[#6D28D9]" />
                              <span>ثبت تیکت پشتیبانی</span>
                            </button>
                          </div>
                        </div>

                        {/* Embedded 4-Stage Visual Postal Tracking Stepper inside Customer Panel */}
                        <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-black text-[#141229] flex items-center gap-1.5">
                              <Truck className="w-4 h-4 text-[#0D9488]" />
                              <span>وضعیت لحظه‌ای پردازش و ارسال مرسوله پستی:</span>
                            </span>
                            <span className="text-[11px] font-bold text-slate-500">
                              شیوه ارسال:{' '}
                              <strong className="text-[#141229]">
                                {order.shippingMethod === 'tipax'
                                  ? 'تیپاکس اکسپرس'
                                  : 'پست پیشتاز سراسری'}
                              </strong>
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {(
                              [
                                ['pending', '۱. ثبت و تایید پرداخت'],
                                ['processing', '۲. بسته‌بندی در انبار'],
                                ['shipped', '۳. تحویل به پست'],
                                ['delivered', '۴. تحویل به مشتری'],
                              ] as [Order['status'], string][]
                            ).map(([stKey, stTitle], idx) => {
                              const isCompleted = idx <= currentStageIdx;
                              const isCurrent = idx === currentStageIdx;
                              return (
                                <div
                                  key={stKey}
                                  className={`rounded-xl border p-2.5 text-center space-y-1 transition-all ${
                                    isCurrent
                                      ? 'border-[#6D28D9] bg-[#F5F3FF] text-[#4C1D95]'
                                      : isCompleted
                                      ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                      : 'border-slate-200 bg-slate-50 text-slate-400'
                                  }`}
                                >
                                  <div className="flex items-center justify-center gap-1 text-[11px] font-black">
                                    {isCompleted && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                    )}
                                    <span>{stTitle}</span>
                                  </div>
                                  <span className="block text-[10px] font-bold">
                                    {isCurrent
                                      ? 'وضعیت فعلی مرسوله'
                                      : isCompleted
                                      ? 'انجام شده ✓'
                                      : 'در مرحله بعد'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>

                          {/* Dedicated Postal / Tipax Tracking Code Box (shown as soon as Admin saves tracking_code) */}
                          {order.postalTrackingCode &&
                            order.postalTrackingCode.trim() !== '' &&
                            order.postalTrackingCode.trim().toUpperCase() !==
                              order.trackingCode.trim().toUpperCase() && (
                              <div className="rounded-xl bg-teal-50/80 border border-teal-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <PackageCheck className="w-4 h-4 text-teal-700 shrink-0" />
                                  <span className="font-bold text-teal-900">
                                    {order.shippingMethod === 'tipax'
                                      ? 'کد رهگیری مرسوله تیپاکس:'
                                      : 'کد رهگیری مرسوله پستی:'}
                                  </span>
                                  <span
                                    dir="ltr"
                                    className="font-mono font-black text-sm text-[#141229] bg-white border border-teal-200 rounded-lg px-2.5 py-0.5 select-all"
                                  >
                                    {order.postalTrackingCode}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(order.postalTrackingCode || '').catch(() => {});
                                      setCopiedPostalCode(order.trackingCode);
                                      window.setTimeout(() => setCopiedPostalCode(null), 2000);
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg bg-white hover:bg-teal-100 border border-teal-200 text-teal-800 px-2.5 py-1 text-[11px] font-extrabold transition-colors cursor-pointer"
                                  >
                                    {copiedPostalCode === order.trackingCode ? (
                                      <>
                                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>کپی شد</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>کپی کد</span>
                                      </>
                                    )}
                                  </button>
                                  <a
                                    href={
                                      order.shippingMethod === 'tipax'
                                        ? 'https://tipaxco.com/tracking'
                                        : 'https://tracking.post.ir'
                                    }
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white px-2.5 py-1 text-[11px] font-extrabold transition-colors"
                                  >
                                    <span>رهگیری در سامانه</span>
                                  </a>
                                </div>
                              </div>
                            )}
                        </div>

                        {/* Card-to-Card Receipt Upload & Status Box inside Customer Panel */}
                        {order.paymentMethod === 'card_to_card' && (
                          <div
                            className={`rounded-2xl border-2 p-4 space-y-3 ${
                              order.paymentStatus === 'paid'
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : order.paymentStatus === 'receipt_rejected'
                                ? 'bg-rose-50/80 border-rose-200'
                                : 'bg-teal-50/60 border-teal-200'
                            }`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#141229]">
                                <CreditCard className="w-4 h-4 text-[#0D9488]" />
                                <span>پرداخت کارت‌به‌کارت و ارسال فیش واریزی</span>
                              </span>
                              <span
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                                  order.paymentStatus === 'paid'
                                    ? 'bg-emerald-100 border-emerald-300 text-emerald-800'
                                    : order.paymentStatus === 'receipt_rejected'
                                    ? 'bg-rose-100 border-rose-300 text-rose-800'
                                    : order.paymentStatus === 'pending_receipt_review'
                                    ? 'bg-amber-100 border-amber-300 text-amber-900'
                                    : 'bg-white border-teal-300 text-teal-800'
                                }`}
                              >
                                {order.paymentStatus === 'paid'
                                  ? 'فیش تایید و پرداخت ثبت شد ✓'
                                  : order.paymentStatus === 'receipt_rejected'
                                  ? 'فیش رد شد — نیاز به ارسال مجدد'
                                  : order.paymentStatus === 'pending_receipt_review'
                                  ? 'فیش ارسال شد — در انتظار تایید مدیر'
                                  : 'در انتظار ارسال تصویر فیش واریزی'}
                              </span>
                            </div>

                            {order.receiptNote && (
                              <div
                                className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-start gap-2 ${
                                  order.paymentStatus === 'receipt_rejected'
                                    ? 'bg-white border-rose-200 text-rose-800'
                                    : 'bg-white border-emerald-200 text-emerald-800'
                                }`}
                              >
                                {order.paymentStatus === 'receipt_rejected' ? (
                                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                                )}
                                <span>پیام مدیریت: {order.receiptNote}</span>
                              </div>
                            )}

                            {/* Show Luxury Bank Pasargad Card if not yet paid */}
                            {order.paymentStatus !== 'paid' && (
                              <div className="max-w-md">
                                <PasargadBankCard
                                  cardNumber={gatewayConfig?.cardToCardNumber}
                                  cardHolder={gatewayConfig?.cardToCardHolder}
                                  bankName={gatewayConfig?.cardToCardBank || 'بانک پاسارگاد'}
                                  sheba={gatewayConfig?.cardToCardSheba}
                                  amountToman={order.total}
                                  compact
                                />
                              </div>
                            )}

                            {/* Uploaded Receipt Thumbnail Preview */}
                            {order.receiptImageUrl && (
                              <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white border border-slate-200 p-2.5">
                                <a
                                  href={order.receiptImageUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="block w-16 h-16 rounded-xl overflow-hidden border border-slate-200 shrink-0 hover:opacity-90"
                                  title="مشاهده تصویر کامل رسید"
                                >
                                  <img
                                    src={order.receiptImageUrl}
                                    alt={`رسید سفارش ${order.trackingCode}`}
                                    className="w-full h-full object-cover"
                                  />
                                </a>
                                <div className="space-y-0.5 text-xs">
                                  <p className="font-black text-[#141229]">
                                    تصویر فیش واریزی بارگذاری‌شده
                                  </p>
                                  {order.receiptRef && (
                                    <p className="text-[11px] text-slate-600 font-mono-num">
                                      کد پیگیری بانکی: {toPersianDigits(order.receiptRef)}
                                    </p>
                                  )}
                                  {order.receiptUploadedAt && (
                                    <p className="text-[10.5px] text-slate-400">
                                      زمان ارسال: {order.receiptUploadedAt}
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Upload / Re-upload Controls (enabled whenever not yet approved as paid) */}
                            {order.paymentStatus !== 'paid' && (
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={receiptRefDrafts[order.trackingCode] ?? order.receiptRef ?? ''}
                                  onChange={(e) =>
                                    setReceiptRefDrafts((prev) => ({
                                      ...prev,
                                      [order.trackingCode]: e.target.value,
                                    }))
                                  }
                                  placeholder="شماره پیگیری واریز یا ۴ رقم آخر کارت"
                                  className="sm:col-span-5 ds-input !bg-white px-3 py-2 text-xs font-mono text-left"
                                />
                                <label
                                  className={`sm:col-span-4 cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors ${
                                    uploadingReceiptOrderCode === order.trackingCode
                                      ? 'bg-slate-200 text-slate-500 pointer-events-none'
                                      : 'bg-[#6D28D9] hover:bg-[#5B21B6] text-white'
                                  }`}
                                >
                                  <ImagePlus className="w-4 h-4" />
                                  <span>
                                    {uploadingReceiptOrderCode === order.trackingCode
                                      ? 'در حال ارسال فیش...'
                                      : order.receiptImageUrl
                                      ? 'ارسال تصویر جدید رسید'
                                      : 'آپلود تصویر رسید پرداخت'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    disabled={uploadingReceiptOrderCode === order.trackingCode}
                                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                                      const f = e.target.files?.[0];
                                      e.target.value = '';
                                      if (f) handleUploadReceiptForOrder(order, f);
                                    }}
                                    className="hidden"
                                  />
                                </label>
                                <button
                                  type="button"
                                  disabled={uploadingReceiptOrderCode === order.trackingCode}
                                  onClick={() => handleUploadReceiptForOrder(order, null)}
                                  className="sm:col-span-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-3 py-2 text-xs font-extrabold transition-colors disabled:opacity-60"
                                >
                                  ثبت کد پیگیری
                                </button>
                              </div>
                            )}

                            {receiptFeedback[order.trackingCode] && (
                              <p
                                className={`text-xs font-bold ${
                                  receiptFeedback[order.trackingCode].ok
                                    ? 'text-emerald-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {receiptFeedback[order.trackingCode].text}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Banking Transaction & Recipient Metadata */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-2xl bg-white border border-slate-200/80 p-3.5 text-xs">
                          <div>
                            <span className="text-[10.5px] text-slate-400 block">
                              {order.paymentMethod === 'card_to_card'
                                ? 'روش پرداخت / شماره پیگیری فیش:'
                                : 'شماره تراکنش بانکی شاپرک (RefID):'}
                            </span>
                            <span
                              className={`font-mono-num font-black ${
                                isUnpaidGateway
                                  ? 'text-rose-600'
                                  : 'text-emerald-700'
                              }`}
                            >
                              {order.paymentMethod === 'card_to_card'
                                ? toPersianDigits(order.receiptRef || 'کارت‌به‌کارت')
                                : isUnpaidGateway
                                ? 'پرداخت تکمیل نشده (درگاه ناتمام)'
                                : toPersianDigits(order.paymentRefId || 'پرداخت تاییدشده ✓')}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10.5px] text-slate-400 block">
                              روش تسویه:
                            </span>
                            <span className="font-extrabold text-[#141229]">
                              {order.paymentMethod === 'card_to_card'
                                ? 'کارت‌به‌کارت بانکی'
                                : order.paymentMethod === 'cod'
                                ? 'پرداخت هنگام تحویل'
                                : 'درگاه آنلاین شاپرک'}
                            </span>
                          </div>
                          <div>
                            <span className="text-[10.5px] text-slate-400 block">
                              کد پستی مقصد:
                            </span>
                            <span className="font-mono-num font-bold text-slate-700">
                              {toPersianDigits(order.postalCode || '—')}
                            </span>
                          </div>
                        </div>

                        {/* Ordered Items Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {order.items.map((item, idx) => (
                            <div
                              key={`${item.productId}-${idx}`}
                              className="flex items-center gap-3 rounded-2xl bg-white border border-slate-200/70 p-2.5"
                            >
                              <div className="w-13 h-13 rounded-xl overflow-hidden bg-slate-50 border border-slate-100 shrink-0 p-1">
                                <SafeImage
                                  src={item.image}
                                  alt={item.title}
                                  compact
                                  className="w-full h-full object-contain"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-extrabold text-[#141229] truncate">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                  {item.variantName} · {toPersianDigits(item.quantity)} عدد ×{' '}
                                  {formatToman(item.unitPrice)} تومان
                                </p>
                                <p className="text-xs font-black text-[#6D28D9] tabular-nums mt-0.5">
                                  جمع: {formatToman(item.unitPrice * item.quantity)} تومان
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 text-xs text-slate-600">
                          <span>
                            آدرس تحویل: <strong>{order.city}</strong>، {order.address}
                          </span>
                          <span className="text-sm font-black text-[#141229] tabular-nums">
                            مبلغ کل فاکتور: {formatToman(order.total)} تومان
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* -----------------------------------------------------------------
                TAB 3: ADDRESS BOOK (دفترچه آدرس‌های منتخب)
               ----------------------------------------------------------------- */}
            {activeTab === 'addresses' && (
              <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-black text-[#141229]">
                      دفترچه آدرس‌های پستی شما
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      آدرس پیش‌فرض شما به‌صورت خودکار در فرم تسویه حساب سبد خرید قرار می‌گیرد
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (showAddressForm && editingAddressId) {
                        setEditingAddressId(null);
                        setAddrTitle('');
                        setAddrPostalCode('');
                        setAddrFull('');
                      } else {
                        setEditingAddressId(null);
                        setShowAddressForm((prev) => !prev);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2.5 text-xs font-extrabold transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>افزودن آدرس جدید</span>
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {showAddressForm && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleAddAddress}
                      className="rounded-2xl bg-[#FAF9F6] border border-[#DDD6FE] p-4 space-y-3 overflow-hidden"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          value={addrTitle}
                          onChange={(e) => setAddrTitle(e.target.value)}
                          placeholder="عنوان آدرس (مثلاً منزل، محل کار) *"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs"
                        />
                        <input
                          type="text"
                          required
                          value={addrRecipient}
                          onChange={(e) => setAddrRecipient(e.target.value)}
                          placeholder="نام و نام خانوادگی گیرنده *"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs"
                        />
                        <input
                          type="tel"
                          required
                          value={addrPhone}
                          onChange={(e) => setAddrPhone(e.target.value)}
                          placeholder="شماره موبایل گیرنده *"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs font-mono-num"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          value={addrCity}
                          onChange={(e) => setAddrCity(e.target.value)}
                          placeholder="شهر *"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs"
                        />
                        <input
                          type="text"
                          value={addrPostalCode}
                          onChange={(e) => setAddrPostalCode(e.target.value)}
                          placeholder="کد پستی ۱۰ رقمی"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs font-mono-num"
                        />
                        <input
                          type="text"
                          required
                          value={addrFull}
                          onChange={(e) => setAddrFull(e.target.value)}
                          placeholder="نشانی دقیق پستی (خیابان، کوچه، پلاک، واحد) *"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs"
                        />
                      </div>

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAddressId(null);
                            setShowAddressForm(false);
                          }}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600"
                        >
                          انصراف
                        </button>
                        <button
                          type="submit"
                          className="rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white px-5 py-2 text-xs font-extrabold"
                        >
                          {editingAddressId ? 'ذخیره تغییرات آدرس' : 'ثبت آدرس در دفترچه'}
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {customerAddresses.length === 0 && !showAddressForm && (
                  <div className="rounded-2xl bg-[#FAF9F6] border border-dashed border-slate-200 p-6 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-600">
                      هنوز آدرسی در دفترچه آدرس‌های حساب شما ثبت نشده است.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddressForm(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-4 py-2 text-xs font-extrabold transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>ثبت اولین آدرس ارسال</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {customerAddresses.map((addr) => (
                    <div
                      key={addr.id}
                      className={`rounded-2xl border p-4 flex flex-col justify-between space-y-3 transition-all ${
                        addr.isDefault
                          ? 'border-[#6D28D9] bg-[#F5F3FF]/60 shadow-2xs'
                          : 'border-slate-200 bg-[#FAF9F6]'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-black text-[#141229] flex items-center gap-1.5">
                            <MapPin className="w-4 h-4 text-[#6D28D9]" />
                            <span>{addr.title}</span>
                          </span>
                          {addr.isDefault && (
                            <span className="rounded-full bg-[#6D28D9] text-white px-2.5 py-0.5 text-[10px] font-extrabold">
                              آدرس پیش‌فرض ارسال ✓
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">
                          {addr.city}، {addr.fullAddress}
                        </p>
                        <div className="flex flex-wrap gap-3 text-[11px] text-slate-500 pt-1">
                          <span>گیرنده: {addr.recipientName}</span>
                          <span className="font-mono-num">موبایل: {addr.phone}</span>
                          <span className="font-mono-num">کد پستی: {addr.postalCode}</span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between">
                        {!addr.isDefault ? (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultAddress(addr.id)}
                            className="text-xs font-extrabold text-[#6D28D9] hover:underline"
                          >
                            انتخاب به عنوان آدرس پیش‌فرض
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-700 font-bold">
                            فعال برای سفارش‌های بعدی
                          </span>
                        )}

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartEditAddress(addr)}
                            className="text-slate-400 hover:text-[#6D28D9] p-1"
                            aria-label="ویرایش آدرس"
                            title="ویرایش آدرس"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr.id)}
                            className="text-slate-400 hover:text-rose-600 p-1"
                            aria-label="حذف آدرس"
                            title="حذف آدرس"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* -----------------------------------------------------------------
                TAB 4: WISHLIST & PERSONAL DISCOUNT COUPONS
               ----------------------------------------------------------------- */}
            {activeTab === 'wishlist' && (
              <div className="space-y-6">
                {/* Discount Coupons Box */}
                <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-4 shadow-2xs">
                  <div className="flex items-center gap-2">
                    <Gift className="w-5 h-5 text-[#E11D48]" />
                    <h2 className="text-base sm:text-lg font-black text-[#141229]">
                      کدهای تخفیف اختصاصی حساب شما
                    </h2>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {coupons.map((cp) => (
                      <div
                        key={cp.code}
                        className="rounded-2xl border border-dashed border-[#6D28D9]/50 bg-[#F5F3FF]/60 p-4 flex flex-col justify-between space-y-3"
                      >
                        <div>
                          <span className="inline-block rounded-lg bg-[#6D28D9] text-white px-2.5 py-0.5 text-xs font-black tabular-nums">
                            {toPersianDigits(cp.percent)}٪ تخفیف
                          </span>
                          <p className="mt-2 text-xs font-bold text-[#141229]">{cp.label}</p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#DDD6FE]">
                          <span className="font-mono-num text-sm font-black text-[#5B21B6]">
                            {cp.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyCoupon(cp.code)}
                            className="inline-flex items-center gap-1 rounded-xl bg-white hover:bg-[#6D28D9] text-[#5B21B6] hover:text-white border border-[#C4B5FD] px-2.5 py-1 text-[11px] font-extrabold transition-colors"
                          >
                            {copiedCoupon === cp.code ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>کپی شد</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>کپی کد</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Wishlisted Products */}
                <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-4 shadow-2xs">
                  <h2 className="text-base sm:text-lg font-black text-[#141229]">
                    کالاهای ذخیره‌شده در علاقه‌مندی‌ها ({toPersianDigits(wishlistedProducts.length)})
                  </h2>

                  {wishlistedProducts.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {wishlistedProducts.map((prod) => (
                        <div
                          key={prod.id}
                          className="rounded-2xl border border-slate-200 bg-[#FAF9F6] p-3.5 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => onSelectProduct(prod)}
                              className="w-16 h-16 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0"
                            >
                              <SafeImage
                                src={prod.image}
                                alt={prod.title}
                                compact
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => onSelectProduct(prod)}
                                className="text-right text-xs font-extrabold text-[#141229] hover:text-[#6D28D9] line-clamp-2"
                              >
                                {prod.title}
                              </button>
                              <p className="mt-1 text-xs font-black text-[#6D28D9] tabular-nums">
                                {formatToman(prod.price)} تومان
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70">
                            <button
                              type="button"
                              onClick={() =>
                                onQuickAdd(prod, prod.variants[0]?.id ?? 'default')
                              }
                              className="flex-1 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white py-2 text-xs font-extrabold transition-colors"
                            >
                              افزودن به سبد خرید
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleWishlist(prod.id)}
                              className="rounded-xl border border-slate-200 bg-white p-2 text-rose-500 hover:bg-rose-50"
                              aria-label="حذف از علاقه‌مندی"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 py-4">
                      هنوز کالایی به لیست علاقه‌مندی‌های خود اضافه نکرده‌اید.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* -----------------------------------------------------------------
                TAB 5: SUPPORT TICKETS & 7-DAY RETURN GUARANTEE REQUESTS
               ----------------------------------------------------------------- */}
            {activeTab === 'tickets' && (
              <div className="rounded-[30px] bg-white border border-[#E8E6F2] p-5 sm:p-7 space-y-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-lg font-black text-[#141229]">
                      تیکت‌های پشتیبانی و درخواست مرجوعی ۷ روزه
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      ارتباط مستقیم با واحد پیگیری سفارش‌ها، گارانتی و خدمات پس از فروش وروسایل
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTicketForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white px-4 py-2.5 text-xs font-extrabold transition-colors"
                  >
                    <MessageSquarePlus className="w-4 h-4" />
                    <span>ثبت تیکت یا درخواست مرجوعی</span>
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {showTicketForm && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleCreateTicket}
                      className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-4 space-y-3 overflow-hidden"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          required
                          value={ticketSubject}
                          onChange={(e) => setTicketSubject(e.target.value)}
                          placeholder="موضوع درخواست *"
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs"
                        />
                        <select
                          value={ticketDept}
                          onChange={(e) =>
                            setTicketDept(e.target.value as SupportTicket['department'])
                          }
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs"
                        >
                          <option value="tracking">پیگیری ارسال و مرسوله پستی</option>
                          <option value="warranty">ضمانت ۷ روزه بازگشت / تعویض کالا</option>
                          <option value="general">امور مالی، پرداخت شاپرک و مشاوره فنی</option>
                        </select>
                        <select
                          value={ticketOrderCode}
                          onChange={(e) => setTicketOrderCode(e.target.value)}
                          className="ds-input !bg-white px-3.5 py-2.5 text-xs font-mono-num"
                        >
                          <option value="">انتخاب سفارش مرتبط (اختیاری)</option>
                          {customerOrders.map((o) => (
                            <option key={o.trackingCode} value={o.trackingCode}>
                              سفارش {o.trackingCode}
                            </option>
                          ))}
                        </select>
                      </div>

                      <textarea
                        rows={3}
                        required
                        value={ticketMsg}
                        onChange={(e) => setTicketMsg(e.target.value)}
                        placeholder="توضیحات کامل درخواست خود را بنویسید..."
                        className="ds-input w-full !bg-white p-3 text-xs"
                      />

                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowTicketForm(false)}
                          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600"
                        >
                          انصراف
                        </button>
                        <button
                          type="submit"
                          className="rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-5 py-2 text-xs font-extrabold"
                        >
                          ارسال تیکت پشتیبانی
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                {ticketSavedToast && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-bold text-emerald-800">
                    ✓ تیکت پشتیبانی شما با موفقیت ثبت و برای واحد پشتیبانی ارسال شد.
                  </div>
                )}

                {customerTickets.length === 0 && !showTicketForm && (
                  <div className="rounded-2xl bg-[#FAF9F6] border border-dashed border-slate-200 p-6 text-center space-y-2">
                    <p className="text-xs font-bold text-slate-600">
                      تا این لحظه تیکت پشتیبانی یا درخواست مرجوعی در حساب کاربری شما ثبت نشده است.
                    </p>
                  </div>
                )}

                <div className="space-y-4">
                  {customerTickets.map((tck) => {
                    const thread = getTicketThreadMessages(tck);
                    const isClosed = tck.status === 'closed';
                    const replyDraft = ticketReplyDrafts[tck.id] ?? '';
                    const isSendingReply = sendingTicketReplyId === tck.id;
                    const fb = ticketReplyFeedback[tck.id];

                    return (
                      <div
                        key={tck.id}
                        className={`rounded-3xl border p-4 sm:p-5 space-y-4 ${
                          isClosed
                            ? 'border-slate-200 bg-slate-50/80'
                            : 'border-[#E8E6F2] bg-[#FAF9F6]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-num text-xs font-black text-[#6D28D9] bg-[#EDE9FE] px-2.5 py-0.5 rounded-lg">
                              #{tck.id}
                            </span>
                            <h3 className="text-xs sm:text-sm font-black text-[#141229]">
                              {tck.subject}
                            </h3>
                            {tck.orderCode && (
                              <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10.5px] font-mono-num text-slate-600">
                                سفارش: {tck.orderCode}
                              </span>
                            )}
                            <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10.5px] font-bold text-slate-500">
                              {toPersianDigits(thread.length)} پیام در گفتگو
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-extrabold ${
                              isClosed
                                ? 'bg-slate-200/80 border-slate-300 text-slate-700'
                                : tck.status === 'answered'
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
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
                          </span>
                        </div>

                        {/* Chronological Two-Way Chat Thread */}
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
                                      ? 'bg-emerald-50/90 border-emerald-200 text-slate-800 rounded-tl-md'
                                      : 'bg-white border-[#DDD6FE] text-slate-800 rounded-tr-md shadow-2xs'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-3 text-[10.5px]">
                                    <strong
                                      className={`flex items-center gap-1 ${
                                        isAdminMsg ? 'text-[#0F766E]' : 'text-[#5B21B6]'
                                      }`}
                                    >
                                      {isAdminMsg && (
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                      )}
                                      <span>
                                        {isAdminMsg
                                          ? `پشتیبانی ${config.storeName} (${toPersianDigits(config.supportPhone)})`
                                          : 'شما'}
                                      </span>
                                    </strong>
                                    {msg.createdAt && (
                                      <span className="text-slate-400 font-medium">
                                        {msg.createdAt}
                                      </span>
                                    )}
                                  </div>
                                  <p className="whitespace-pre-line">{msg.text}</p>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Follow-Up Reply Composer (Open Tickets) OR Closed Lock Notice */}
                        {isClosed ? (
                          <div className="rounded-2xl bg-slate-200/60 border border-slate-300/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700">
                            <span className="inline-flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                              <span>
                                این تیکت توسط واحد پشتیبانی بسته شده است{tck.closedAt ? ` (${tck.closedAt})` : ''}. برای موضوع جدید، تیکت جدید ثبت فرمایید.
                              </span>
                            </span>
                          </div>
                        ) : (
                          <div className="pt-2 border-t border-slate-200/70 space-y-2">
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={replyDraft}
                                onChange={(e) =>
                                  setTicketReplyDrafts((prev) => ({
                                    ...prev,
                                    [tck.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSendCustomerTicketReply(tck);
                                  }
                                }}
                                placeholder="پیام یا پاسخ تکمیلی خود را در ادامه همین تیکت بنویسید..."
                                className="ds-input flex-1 !bg-white px-3.5 py-2.5 text-xs"
                              />
                              <button
                                type="button"
                                disabled={isSendingReply || !replyDraft.trim()}
                                onClick={() => handleSendCustomerTicketReply(tck)}
                                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-50 text-white px-4 py-2.5 text-xs font-extrabold shrink-0 transition-colors cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>
                                  {isSendingReply ? 'در حال ارسال...' : 'ارسال پاسخ در همین تیکت'}
                                </span>
                              </button>
                            </div>
                            {fb && (
                              <p
                                className={`text-[11px] font-bold ${
                                  fb.ok ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                • {fb.text}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          OFFICIAL PRINTABLE INVOICE MODAL (فاکتور رسمی فروش وروسایل)
         ===================================================================== */}
      <AnimatePresence>
        {selectedInvoiceOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedInvoiceOrder(null)}
              className="fixed inset-0 bg-[#0F0D26]/80 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative z-10 w-full max-w-3xl rounded-[28px] bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="flex items-center justify-between px-5 py-4 bg-[#1E1B4B] text-white">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-5 h-5 text-[#A7F3D0]" />
                  <div>
                    <h3 className="text-sm sm:text-base font-black">
                      فاکتور رسمی فروش کالا — فروشگاه اینترنتی {config.storeName}
                    </h3>
                    <p className="text-[11px] text-slate-300 font-mono-num">
                      شماره فاکتور: {selectedInvoiceOrder.trackingCode} | تاریخ:{' '}
                      {selectedInvoiceOrder.createdAt}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-extrabold text-white transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>چاپ فاکتور</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoiceOrder(null)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-5 sm:p-6 overflow-y-auto space-y-5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4">
                  <div className="space-y-1">
                    <span className="font-black text-[#6D28D9] block">مشخصات فروشنده:</span>
                    <p className="font-bold text-[#141229]">
                      فروشگاه اینترنتی {config.storeName} (varvasayel.ir)
                    </p>
                    <p className="text-slate-600">تلفن پشتیبانی: {config.supportPhone}</p>
                    <p className="text-slate-600">نشانی: {config.storeAddress}</p>
                  </div>
                  <div className="space-y-1">
                    <span className="font-black text-[#0D9488] block">مشخصات خریدار:</span>
                    <p className="font-bold text-[#141229]">
                      {selectedInvoiceOrder.customerName}
                    </p>
                    <p className="text-slate-600 font-mono-num">
                      تلفن: {selectedInvoiceOrder.customerPhone} | کد پستی:{' '}
                      {selectedInvoiceOrder.postalCode}
                    </p>
                    <p className="text-slate-600">
                      نشانی: {selectedInvoiceOrder.city}، {selectedInvoiceOrder.address}
                    </p>
                  </div>
                </div>

                {/* Items Table */}
                <div className="rounded-2xl border border-slate-200 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-right border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                        <th className="p-3 font-extrabold">ردیف</th>
                        <th className="p-3 font-extrabold">شرح کالا و مدل</th>
                        <th className="p-3 font-extrabold text-center">تعداد</th>
                        <th className="p-3 font-extrabold">فی واحد (تومان)</th>
                        <th className="p-3 font-extrabold">مبلغ کل (تومان)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {selectedInvoiceOrder.items.map((it, idx) => (
                        <tr key={idx}>
                          <td className="p-3 font-bold tabular-nums">
                            {toPersianDigits(idx + 1)}
                          </td>
                          <td className="p-3">
                            <span className="font-bold text-[#141229] block">
                              {it.title}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              مدل: {it.variantName}
                            </span>
                          </td>
                          <td className="p-3 text-center font-bold tabular-nums">
                            {toPersianDigits(it.quantity)}
                          </td>
                          <td className="p-3 tabular-nums">{formatToman(it.unitPrice)}</td>
                          <td className="p-3 font-black text-[#141229] tabular-nums">
                            {formatToman(it.unitPrice * it.quantity)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 text-slate-600">
                    <p>
                      روش تسویه:{' '}
                      <strong className="text-[#141229]">
                        {selectedInvoiceOrder.paymentMethod === 'online'
                          ? 'پرداخت آنلاین بانکی شاپرک'
                          : 'درگاه آنلاین شاپرک'}
                      </strong>
                    </p>
                    <p className="text-[11px] text-emerald-700 font-bold">
                      ✓ دارای مهر تایید کنترل کیفیت و ۷ روز ضمانت بازگشت وجه وروسایل
                    </p>
                  </div>
                  <div className="text-left">
                    <span className="text-xs text-slate-500 block">
                      مبلغ نهایی قابل پرداخت:
                    </span>
                    <span className="text-lg font-black text-[#6D28D9] tabular-nums">
                      {formatToman(selectedInvoiceOrder.total)} تومان
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
