import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  ImagePlus,
  Lock,
  MapPin,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_GATEWAY_CONFIG } from '../data/initialStoreData';
import {
  CartItem,
  Coupon,
  CustomerAddress,
  CustomerProfile,
  Order,
  PaymentGatewayConfig,
  PaymentMethod,
  Product,
  ShippingMethodId,
  ThemeConfig,
} from '../types';
import {
  formatJalaliDateTime,
  formatToman,
  toPersianDigits,
} from '../utils/format';
import { sanitizeUserText } from '../utils/productSocialProof';
import {
  getCustomerSessionToken,
  normalizeIranPhone,
} from './CustomerAuthView';
import { PasargadBankCard } from './PasargadBankCard';
import { SafeImage } from './SafeImage';

interface CartDrawerProps {
  open: boolean;
  config: ThemeConfig;
  gatewayConfig?: PaymentGatewayConfig;
  products: Product[];
  cart: CartItem[];
  coupons: Coupon[];
  customer?: CustomerProfile;
  isCustomerLoggedIn?: boolean;
  onClose: () => void;
  onUpdateQty: (productId: string, variantId: string, delta: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onQuickAdd?: (product: Product, variantId: string) => void;
  onPlaceOrder: (order: Order, autoLoggedCustomer?: CustomerProfile) => void;
  onGoToCustomerOrders: (trackingCode: string) => void;
  onGoToLogin: () => void;
}

type CheckoutStep = 'cart' | 'shipping' | 'payment' | 'success';

export function CartDrawer({
  open,
  config,
  gatewayConfig = INITIAL_GATEWAY_CONFIG,
  products,
  cart,
  coupons,
  customer,
  isCustomerLoggedIn = false,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onQuickAdd,
  onPlaceOrder,
  onGoToCustomerOrders,
  onGoToLogin,
}: CartDrawerProps) {
  const defaultAddress =
    customer?.addresses.find((a) => a.isDefault) ?? customer?.addresses[0];

  const [step, setStep] = useState<CheckoutStep>('cart');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');
  const [isCheckingCoupon, setIsCheckingCoupon] = useState(false);

  // Step 2: Customer & Shipping State
  const [selectedAddressId, setSelectedAddressId] = useState<string>(
    defaultAddress?.id ?? 'new'
  );
  const [customerName, setCustomerName] = useState(
    defaultAddress?.recipientName ?? customer?.fullName ?? ''
  );
  const [customerPhone, setCustomerPhone] = useState(
    defaultAddress?.phone ?? customer?.phone ?? ''
  );
  const [city, setCity] = useState(
    defaultAddress?.city ?? customer?.city ?? ''
  );
  const [postalCode, setPostalCode] = useState(defaultAddress?.postalCode ?? '');
  const [address, setAddress] = useState(defaultAddress?.fullAddress ?? '');
  const [shippingMethod, setShippingMethod] =
    useState<ShippingMethodId>('pishtaz');

  // Step 3: Payment Method (Online Shaparak + Card-to-Card)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('online');
  const [isProcessingGateway, setIsProcessingGateway] = useState(false);
  const [receiptImageUrl, setReceiptImageUrl] = useState('');
  const [receiptRef, setReceiptRef] = useState('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);

  const [formError, setFormError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  const userEditedShippingRef = useRef(false);
  const lastSyncedCustomerKeyRef = useRef('');

  useEffect(() => {
    const custKey = `${isCustomerLoggedIn ? 'auth' : 'guest'}|${customer?.id ?? ''}|${customer?.phone ?? ''}|${customer?.email ?? ''}`;
    const customerChanged = custKey !== lastSyncedCustomerKeyRef.current;

    // Never overwrite fields the customer is currently typing in (especially during mobile focus/background polling!)
    if (!customerChanged && userEditedShippingRef.current) {
      return;
    }

    const defAddr = isCustomerLoggedIn
      ? customer?.addresses.find((a) => a.isDefault) ?? customer?.addresses[0]
      : undefined;

    if (customerChanged) {
      lastSyncedCustomerKeyRef.current = custKey;
      userEditedShippingRef.current = false;
      setSelectedAddressId(defAddr?.id ?? 'new');
      setCustomerName(isCustomerLoggedIn ? (defAddr?.recipientName ?? customer?.fullName ?? '') : '');
      setCustomerPhone(isCustomerLoggedIn ? (defAddr?.phone ?? customer?.phone ?? '') : '');
      setCity(isCustomerLoggedIn ? (defAddr?.city ?? customer?.city ?? '') : '');
      setPostalCode(isCustomerLoggedIn ? (defAddr?.postalCode ?? '') : '');
      setAddress(isCustomerLoggedIn ? (defAddr?.fullAddress ?? '') : '');
    } else if (!userEditedShippingRef.current && isCustomerLoggedIn) {
      // Only fill still-empty fields if logged-in user hasn't started typing yet
      setSelectedAddressId((prev) => (prev === 'new' && defAddr?.id ? defAddr.id : prev));
      setCustomerName((prev) => prev || defAddr?.recipientName || customer?.fullName || '');
      setCustomerPhone((prev) => prev || defAddr?.phone || customer?.phone || '');
      setCity((prev) => prev || defAddr?.city || customer?.city || '');
      setPostalCode((prev) => prev || defAddr?.postalCode || '');
      setAddress((prev) => prev || defAddr?.fullAddress || '');
    }
  }, [customer, isCustomerLoggedIn]);

  const callbackProcessedRef = useRef(false);

  // Automatic Callback Verification when buyer returns from ZarinPal / Zibal / IDPay
  useEffect(() => {
    if (typeof window === 'undefined' || callbackProcessedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const hasCallbackFlag = params.get('payment_callback') === '1';
    const zpAuthority = params.get('Authority') || '';
    const zpStatus = params.get('Status') || '';
    const zbTrackId = params.get('trackId') || '';
    const zbSuccess = params.get('success') || '';
    const idpId = params.get('id') || '';
    const gwParam = params.get('gw') || '';
    const urlOrderCode =
      params.get('order_code') || params.get('orderId') || '';

    if (!hasCallbackFlag && !zpAuthority && !zbTrackId && !idpId) return;
    callbackProcessedRef.current = true;

    const rawDraft = window.localStorage.getItem(
      'varvasayel_pending_gateway_order_v1'
    );
    let parsedDraft: {
      order: Order;
      customer?: CustomerProfile;
      gateway: string;
      authority: string;
      amountToman: number;
    } | null = null;

    if (rawDraft) {
      try {
        parsedDraft = JSON.parse(rawDraft);
      } catch {
        parsedDraft = null;
      }
      window.localStorage.removeItem('varvasayel_pending_gateway_order_v1');
    }

    const authToVerify =
      zpAuthority || zbTrackId || idpId || parsedDraft?.authority || '';
    const orderCodeToVerify =
      parsedDraft?.order?.trackingCode || urlOrderCode || '';

    if (!authToVerify && !orderCodeToVerify) return;

    // Clean URL query params so reload won't re-verify
    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, '', cleanUrl);

    // Check if user canceled on gateway -> release 15-minute stock reservation immediately
    if (
      (zpAuthority && zpStatus && zpStatus.toUpperCase() !== 'OK') ||
      (zbTrackId && zbSuccess === '0')
    ) {
      if (orderCodeToVerify || authToVerify) {
        fetch('/api/store.php?action=release_reservation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: orderCodeToVerify,
            authority: authToVerify,
          }),
        }).catch(() => {
          // Reservation will also auto-expire after 15-min TTL
        });
      }

      setStep('payment');
      setFormError(
        'تراکنش بانکی توسط خریدار لغو شد یا ناموفق بود و رزرو موقت انبار آزاد گردید. در صورت کسر وجه، مبلغ ظرف ۷۲ ساعت توسط شاپرک به کارت شما بازمی‌گردد.'
      );
      return;
    }

    const gwToVerify = gwParam || parsedDraft?.gateway || 'zibal';
    const verifyTok = getCustomerSessionToken();
    const verifyHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (verifyTok) verifyHeaders.Authorization = `Bearer ${verifyTok}`;

    setIsProcessingGateway(true);
    fetch('/api/payment.php?action=verify', {
      method: 'POST',
      credentials: 'include',
      headers: verifyHeaders,
      body: JSON.stringify({
        gateway: gwToVerify,
        authority: authToVerify,
        trackId: zbTrackId || authToVerify,
        amountToman:
          parsedDraft?.amountToman || parsedDraft?.order?.total || 0,
        orderId: orderCodeToVerify,
        gatewayConfigOverride: gatewayConfig,
      }),
    })
      .then((r) => r.json())
      .then((vData) => {
        if (vData?.ok && vData?.verified) {
          const baseOrder: Order =
            (vData.order as Order) ||
            parsedDraft?.order || {
              trackingCode:
                vData.orderCode ||
                orderCodeToVerify ||
                `VRV-${Math.floor(100000 + Math.random() * 900000)}`,
              createdAt: formatJalaliDateTime(new Date()),
              customerName: customerName || 'خریدار وروسایل',
              customerPhone: customerPhone || '',
              city: city || '',
              address: address || '',
              postalCode: postalCode || '',
              shippingMethod,
              paymentMethod: 'online',
              paymentType: 'cash',
              paymentStatus: 'paid',
              paymentGateway: gwToVerify,
              paymentAuthority: authToVerify,
              paymentRefId: vData.refId || authToVerify,
              status: 'processing',
              items: [],
              subtotal: Number(vData.amountToman || 0),
              discountAmount: 0,
              shippingCost: 0,
              total: Number(vData.amountToman || 0),
            };

          const finalOrder: Order = {
            ...baseOrder,
            paymentAuthority: authToVerify,
            paymentRefId: vData.refId || authToVerify,
            paymentStatus: 'paid',
          };
          setConfirmedOrder(finalOrder);
          onPlaceOrder(finalOrder, parsedDraft?.customer);
          setStep('success');
        } else {
          if (orderCodeToVerify || authToVerify) {
            fetch('/api/store.php?action=release_reservation', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                orderId: orderCodeToVerify,
                authority: authToVerify,
              }),
            }).catch(() => {});
          }
          setStep('payment');
          setFormError(
            vData?.error ||
              'تراکنش توسط بانک تایید نشد و رزرو موقت آزاد گردید. لطفاً مجدداً تلاش فرمایید.'
          );
        }
      })
      .catch(() => {
        setStep('payment');
        setFormError('خطا در استعلام تاییدیه تراکنش از شاپرک.');
      })
      .finally(() => {
        setIsProcessingGateway(false);
      });
  }, [gatewayConfig, onPlaceOrder]);

  const resolvedItems = useMemo(() => {
    return cart
      .map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product) return null;
        const variant =
          product.variants.find((v) => v.id === item.variantId) ??
          product.variants[0];
        const rawCompare =
          product.compareAtPrice && product.compareAtPrice > product.price
            ? product.compareAtPrice
            : product.price;
        return {
          ...item,
          product,
          variantName: variant?.name ?? 'نسخه اصلی اورجینال',
          unitPrice: product.price,
          lineTotal: product.price * item.quantity,
          lineOriginalTotal: rawCompare * item.quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, products]);

  const subtotal = resolvedItems.reduce((sum, item) => sum + (item.lineTotal || 0), 0);
  const originalSubtotal = resolvedItems.reduce(
    (sum, item) => sum + (item.lineOriginalTotal || 0),
    0
  );
  const catalogSavings = Math.max(0, originalSubtotal - subtotal);
  const rawCouponDiscount = appliedCoupon
    ? Math.round((subtotal * (appliedCoupon.percent || 0)) / 100)
    : 0;
  const couponDiscount =
    appliedCoupon && appliedCoupon.maxDiscountAmount && appliedCoupon.maxDiscountAmount > 0
      ? Math.min(rawCouponDiscount, appliedCoupon.maxDiscountAmount, subtotal)
      : Math.min(rawCouponDiscount, subtotal);

  useEffect(() => {
    if (
      appliedCoupon &&
      appliedCoupon.minOrderAmount &&
      subtotal > 0 &&
      subtotal < appliedCoupon.minOrderAmount
    ) {
      setCouponError(
        `حداقل مبلغ سبد خرید برای کد ${appliedCoupon.code} برابر ${formatToman(
          appliedCoupon.minOrderAmount
        )} تومان است.`
      );
      setAppliedCoupon(null);
    }
  }, [subtotal, appliedCoupon]);

  // Pricing strictly preserves the exact 40% profit margin; only valid discount coupons apply
  const discountAmount = Math.max(0, couponDiscount || 0);
  const afterDiscount = Math.max(0, subtotal - discountAmount);
  const threshold = Number(config?.freeShippingThreshold) || 3500000;
  const baseCost = Number(config?.baseShippingCost) || 65000;

  const freeCampaignOn = Boolean(config?.freeShippingCampaignEnabled);
  const freeCampaignScope: 'pishtaz' | 'all' =
    config?.freeShippingCampaignScope === 'all' ? 'all' : 'pishtaz';
  const freeCampaignLabel =
    (config?.freeShippingCampaignLabel || '').trim() || 'جشنواره ارسال رایگان وروسایل';

  const allFreeShippingItems =
    resolvedItems.length > 0 &&
    resolvedItems.every((it) => (it.product.title || '').includes('ارسال رایگان'));

  const freeShippingRemaining =
    freeCampaignOn || allFreeShippingItems
      ? 0
      : Math.max(0, threshold - afterDiscount);

  const basePishtazCost =
    resolvedItems.length === 0 || freeShippingRemaining === 0
      ? 0
      : baseCost;
  const baseTipaxCost =
    resolvedItems.length === 0 ||
    (freeCampaignOn && freeCampaignScope === 'all')
      ? 0
      : 95000;
  const shippingCost =
    resolvedItems.length === 0
      ? 0
      : shippingMethod === 'tipax'
      ? baseTipaxCost
      : basePishtazCost;

  const total = Math.max(0, afterDiscount + shippingCost);
  const totalRials = total * 10; // Official Iranian Banking unit (IRR)

  const progressPct =
    freeShippingRemaining === 0
      ? 100
      : Math.min(100, Math.round((afterDiscount / Math.max(1, threshold)) * 100));

  const normalizeCouponInput = (raw: string) =>
    raw
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .trim()
      .toUpperCase();

  const validateCouponOnServer = async (
    code: string,
    phoneOverride?: string
  ): Promise<{ ok: boolean; valid: boolean; coupon?: Coupon; error?: string } | null> => {
    try {
      const cTok = getCustomerSessionToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cTok) headers.Authorization = `Bearer ${cTok}`;
      const normPhone = normalizeIranPhone(
        phoneOverride ?? customerPhone ?? customer?.phone ?? ''
      );
      const res = await fetch('/api/store.php?action=validate_coupon', {
        method: 'POST',
        credentials: 'include',
        headers,
        cache: 'no-store',
        body: JSON.stringify({
          code,
          customerPhone: normPhone,
          subtotalToman: subtotal,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data && data.ok) {
        return data;
      }
      return null;
    } catch {
      return null;
    }
  };

  const handleApplyCoupon = async () => {
    const code = normalizeCouponInput(couponInput);
    if (!code) {
      setCouponError('لطفاً کد تخفیف را وارد نمایید.');
      setAppliedCoupon(null);
      return;
    }

    setIsCheckingCoupon(true);
    setCouponError('');
    try {
      const data = await validateCouponOnServer(code);
      if (data) {
        if (data.valid && data.coupon) {
          setAppliedCoupon({
            ...data.coupon,
            code: String(data.coupon.code || code),
            percent: Number(data.coupon.percent || 0),
            label: String(
              data.coupon.label || `تخفیف ${toPersianDigits(data.coupon.percent || 0)}٪`
            ),
          });
          setCouponError('');
          return;
        }
        setCouponError(data.error || 'کد تخفیف واردشده معتبر نیست.');
        setAppliedCoupon(null);
        return;
      }
    } finally {
      setIsCheckingCoupon(false);
    }

    const match = coupons.find((c) => normalizeCouponInput(c.code) === code);
    if (!match || match.active === false) {
      setCouponError('کد تخفیف واردشده معتبر نیست.');
      setAppliedCoupon(null);
      return;
    }
    setAppliedCoupon(match);
    setCouponError('');
  };

  const handleSelectSavedAddress = (addr: CustomerAddress) => {
    userEditedShippingRef.current = true;
    setSelectedAddressId(addr.id);
    setCustomerName(addr.recipientName);
    setCustomerPhone(addr.phone);
    setCity(addr.city);
    setPostalCode(addr.postalCode);
    setAddress(addr.fullAddress);
    setFormError('');
  };

  const handleShippingStepSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeUserText(customerName, 80).trim();
    const normalizedPhone = normalizeIranPhone(customerPhone);
    const cleanCity = sanitizeUserText(city, 50).trim();
    const cleanAddress = sanitizeUserText(address, 300).trim();
    const cleanPostal = normalizeIranPhone(postalCode);

    if (cleanName.length < 3) {
      setFormError('لطفاً نام و نام خانوادگی تحویل‌گیرنده را کامل وارد نمایید.');
      return;
    }
    if (!/^09\d{9}$/.test(normalizedPhone)) {
      setFormError(
        'لطفاً یک شماره موبایل ۱۱ رقمی معتبر (شروع با ۰۹) وارد نمایید.'
      );
      return;
    }
    if (cleanCity.length < 2) {
      setFormError('لطفاً نام استان و شهر مقصد را وارد نمایید.');
      return;
    }
    if (cleanAddress.length < 8) {
      setFormError(
        'لطفاً آدرس دقیق پستی (خیابان، کوچه، پلاک و واحد) را کامل وارد نمایید.'
      );
      return;
    }
    if (cleanPostal && cleanPostal.length !== 10) {
      setFormError('کد پستی باید دقیقاً ۱۰ رقم بدون خط تیره باشد.');
      return;
    }

    // Re-verify applied coupon strictly against this customer's mobile number before payment step
    if (appliedCoupon) {
      setIsCheckingCoupon(true);
      try {
        const recheck = await validateCouponOnServer(appliedCoupon.code, normalizedPhone);
        if (recheck && !recheck.valid) {
          setAppliedCoupon(null);
          setCouponError(recheck.error || 'کد تخفیف برای این شماره موبایل قابل استفاده نیست.');
          setFormError(
            (recheck.error || 'کد تخفیف برای این شماره موبایل قابل استفاده نیست.') +
              ' کد تخفیف حذف شد؛ در صورت تمایل دوباره دکمه ادامه را بزنید.'
          );
          return;
        }
      } finally {
        setIsCheckingCoupon(false);
      }
    }

    setFormError('');
    setStep('payment');
  };

  const buildUpdatedAuthenticatedCustomerAddress = (): CustomerProfile | undefined => {
    // STRICT SECURITY ISOLATION:
    // NEVER auto-login an unauthenticated guest into any customer account without password/SMS-OTP verification,
    // and NEVER switch a logged-in user's account ID/phone to another registered account!
    if (!isCustomerLoggedIn || !customer || customer.id === 'guest') {
      return undefined;
    }

    const cleanName = sanitizeUserText(customerName, 80).trim();
    const normalizedPhone = normalizeIranPhone(customerPhone);
    const cleanCity = sanitizeUserText(city, 50).trim();
    const cleanAddress = sanitizeUserText(address, 300).trim();
    const cleanPostal = normalizeIranPhone(postalCode);

    const newAddrObj: CustomerAddress = {
      id:
        selectedAddressId !== 'new'
          ? selectedAddressId
          : `addr-${Date.now().toString().slice(-6)}`,
      title: 'آدرس تحویل سفارش',
      recipientName: cleanName,
      phone: normalizedPhone,
      city: cleanCity,
      postalCode: cleanPostal,
      fullAddress: cleanAddress,
      isDefault: customer.addresses.length === 0,
    };

    const hasAddr = customer.addresses.some(
      (a) => a.fullAddress === cleanAddress && a.city === cleanCity
    );
    const updatedAddresses = hasAddr
      ? customer.addresses
      : [newAddrObj, ...customer.addresses];

    return {
      ...customer,
      fullName: customer.fullName || cleanName,
      city: customer.city || cleanCity,
      addresses: updatedAddresses,
    };
  };

  const handleUploadCheckoutReceipt = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'].includes(file.type.toLowerCase())) {
      setFormError('فقط تصاویر JPG، PNG، WebP یا GIF مجاز هستند.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('حجم تصویر فیش واریزی نباید بیشتر از ۵ مگابایت باشد.');
      return;
    }
    setFormError('');
    setIsUploadingReceipt(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (receiptRef.trim()) fd.append('receiptRef', receiptRef.trim());
      const upTok = getCustomerSessionToken();
      const upHeaders: Record<string, string> = {};
      if (upTok) upHeaders.Authorization = `Bearer ${upTok}`;
      const res = await fetch('/api/store.php?action=upload_receipt', {
        method: 'POST',
        credentials: 'include',
        headers: upHeaders,
        body: fd,
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && data.url) {
        setReceiptImageUrl(String(data.url));
      } else {
        setFormError(data?.error || 'خطا در آپلود تصویر فیش واریزی. لطفاً مجدد تلاش کنید.');
      }
    } catch {
      setFormError('خطا در ارتباط با سرور برای آپلود فیش واریزی.');
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const handleProceedToPaymentGateway = async () => {
    setFormError('');

    // Branch A: Card-to-Card Transfer Order Creation (?action=create_card_order)
    if (paymentMethod === 'card_to_card') {
      setIsProcessingGateway(true);
      try {
        const normalizedPhone = normalizeIranPhone(customerPhone);
        const cleanName = sanitizeUserText(customerName, 80).trim();
        const cleanCity = sanitizeUserText(city, 50).trim() || 'تهران';
        const cleanAddress = sanitizeUserText(address, 300).trim();
        const cleanPostal = normalizeIranPhone(postalCode) || '—';
        const draftTrackingCode = `VRV-${Math.floor(100000 + Math.random() * 900000)}`;
        const cTok = getCustomerSessionToken();
        const cardHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
        if (cTok) cardHeaders.Authorization = `Bearer ${cTok}`;

        const res = await fetch('/api/payment.php?action=create_card_order', {
          method: 'POST',
          credentials: 'include',
          headers: cardHeaders,
          body: JSON.stringify({
            mobile: normalizedPhone,
            customerName: cleanName,
            city: cleanCity,
            address: cleanAddress,
            postalCode: cleanPostal,
            orderId: draftTrackingCode,
            items: resolvedItems.map((i) => ({
              productId: i.product.id,
              quantity: i.quantity,
              variantName: i.variantName,
            })),
            couponCode: appliedCoupon?.code || '',
            shippingMethod,
            receiptImageUrl: receiptImageUrl || '',
            receiptRef: receiptRef.trim(),
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok && data.order) {
          const linkedCustomer = buildUpdatedAuthenticatedCustomerAddress();
          const createdOrder: Order = {
            ...data.order,
            trackingCode: String(data.orderCode || data.order.trackingCode || draftTrackingCode),
            ownerCustomerId: data.order.ownerCustomerId || (isCustomerLoggedIn ? customer?.id : undefined),
            paymentMethod: 'card_to_card',
            paymentStatus: data.paymentStatus || (receiptImageUrl || receiptRef.trim() ? 'pending_receipt_review' : 'awaiting_receipt'),
          };
          setConfirmedOrder(createdOrder);
          onPlaceOrder(createdOrder, linkedCustomer);
          setReceiptImageUrl('');
          setReceiptRef('');
          setStep('success');
          return;
        }
        setFormError(data?.error || 'خطا در ثبت سفارش کارت‌به‌کارت. لطفاً مجدداً تلاش کنید.');
      } catch {
        setFormError('خطا در ارتباط با سرور جهت ثبت سفارش کارت‌به‌کارت.');
      } finally {
        setIsProcessingGateway(false);
      }
      return;
    }

    // Branch B: Request Payment Authority / Token from Backend (/api/payment.php?action=request)
    // Server validates item prices/stock and creates an atomic 15-minute stock reservation
    setIsProcessingGateway(true);
    try {
      const normalizedPhone = normalizeIranPhone(customerPhone);
      const cleanName = sanitizeUserText(customerName, 80).trim();
      const cleanCity = sanitizeUserText(city, 50).trim() || 'تهران';
      const cleanAddress = sanitizeUserText(address, 300).trim();
      const cleanPostal = normalizeIranPhone(postalCode) || '—';
      const draftTrackingCode = `VRV-${Math.floor(100000 + Math.random() * 900000)}`;
      const cTok = getCustomerSessionToken();
      const reqHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (cTok) reqHeaders.Authorization = `Bearer ${cTok}`;

      const res = await fetch('/api/payment.php?action=request', {
        method: 'POST',
        credentials: 'include',
        headers: reqHeaders,
        body: JSON.stringify({
          amountToman: total,
          paymentMethod,
          mobile: normalizedPhone,
          customerName: cleanName,
          city: cleanCity,
          address: cleanAddress,
          postalCode: cleanPostal,
          orderId: draftTrackingCode,
          items: resolvedItems.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            variantName: i.variantName,
          })),
          couponCode: appliedCoupon?.code || '',
          shippingMethod,
          description: `خرید از ${config.storeName} (${resolvedItems.length} قلم کالا)`,
          callbackUrl: `${window.location.origin}/?payment_callback=1`,
          gatewayConfigOverride: gatewayConfig,
        }),
      });
      const data = await res.json().catch(() => null);

      if (data?.ok && data?.paymentUrl) {
        const linkedCustomer = buildUpdatedAuthenticatedCustomerAddress();
        const authoritativeOrderCode = String(data.orderCode || draftTrackingCode);
        const serverValidatedTotal =
          typeof data.amountToman === 'number' && data.amountToman > 0
            ? data.amountToman
            : total;

        const pendingOrderDraft: Order = {
          trackingCode: authoritativeOrderCode,
          ownerCustomerId: isCustomerLoggedIn ? customer?.id : undefined,
          createdAt: formatJalaliDateTime(new Date()),
          customerName: cleanName,
          customerPhone: normalizedPhone,
          city: cleanCity,
          address: cleanAddress,
          postalCode: cleanPostal,
          shippingMethod,
          paymentMethod,
          paymentStatus: 'pending_payment',
          paymentGateway: data.gateway || gatewayConfig.activeProvider,
          paymentAuthority: String(data.authority || ''),
          paymentRefId: '',
          status: 'pending',
          items: resolvedItems.map((i) => ({
            productId: i.product.id,
            title: i.product.title,
            variantName: i.variantName,
            unitPrice: i.product.price,
            quantity: i.quantity,
            image: i.product.image,
          })),
          subtotal,
          discountAmount,
          shippingCost,
          total: serverValidatedTotal,
          couponCode: appliedCoupon?.code,
        };
        try {
          window.localStorage.setItem(
            'varvasayel_pending_gateway_order_v1',
            JSON.stringify({
              order: pendingOrderDraft,
              customer: linkedCustomer,
              gateway: data.gateway || gatewayConfig.activeProvider,
              authority: String(data.authority || ''),
              amountToman: serverValidatedTotal,
            })
          );
        } catch {
          // ignore storage quota errors
        }
        window.location.href = data.paymentUrl;
        return;
      }

      setFormError(
        data?.error ||
          'امکان اتصال به درگاه پرداخت بانکی در این لحظه وجود ندارد. لطفاً مرچنت‌کد درگاه را در پنل مدیریت بررسی نمایید.'
      );
    } catch {
      setFormError(
        'خطا در برقراری ارتباط امن با سرور درگاه شاپرک. لطفاً اتصال اینترنت خود را بررسی نمایید.'
      );
    } finally {
      setIsProcessingGateway(false);
    }
  };

  const handleCloseDrawer = () => {
    if (step === 'success') {
      setStep('cart');
      setConfirmedOrder(null);
    }
    onClose();
  };

  const providerTitle =
    gatewayConfig.activeProvider === 'zibal'
      ? 'درگاه رسمی شاپرک (زیبال - Zibal)'
      : 'درگاه پرداخت شاپرک';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
          onClick={handleCloseDrawer}
          role="dialog"
          aria-modal="true"
          aria-label="سبد خرید و تسویه‌حساب"
        >
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="flex h-full w-full max-w-lg flex-col bg-white border-r border-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header + 3-Step Visual Progress Bar */}
            <div className="border-b border-slate-200 px-5 py-3.5 space-y-3 bg-[#FAF9F6]">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {(step === 'shipping' || step === 'payment') && (
                    <button
                      type="button"
                      onClick={() => {
                        setFormError('');
                        if (step === 'shipping') setStep('cart');
                        else if (step === 'payment') setStep('shipping');
                      }}
                      aria-label="بازگشت به مرحله قبل"
                      className="rounded-xl p-1.5 text-slate-600 hover:bg-slate-200/70"
                    >
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                  <h2 className="text-sm sm:text-base font-black text-[#141229]">
                    {step === 'cart' && '۱. سبد خرید و بررسی موجودی'}
                    {step === 'shipping' && '۲. مشخصات گیرنده و آدرس پستی'}
                    {step === 'payment' && '۳. پیش‌فاکتور و اتصال به درگاه شاپرک'}
                    {step === 'success' && 'رسید رسمی پرداخت و ثبت سفارش'}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={handleCloseDrawer}
                  aria-label="بستن سبد خرید"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Stepper Pills */}
              {resolvedItems.length > 0 && step !== 'success' && (
                <div className="grid grid-cols-3 gap-1.5 text-[10.5px] font-extrabold text-center">
                  {(
                    [
                      ['cart', '۱. سبد خرید'],
                      ['shipping', '۲. آدرس ارسال'],
                      ['payment', '۳. پرداخت شاپرک'],
                    ] as [CheckoutStep, string][]
                  ).map(([stKey, stLabel], idx) => {
                    const orderIdx = ['cart', 'shipping', 'payment'].indexOf(
                      step
                    );
                    const done = idx < orderIdx;
                    const current = step === stKey;
                    return (
                      <div
                        key={stKey}
                        className={`rounded-lg py-1 px-1.5 truncate border transition-all ${
                          current
                            ? 'bg-[#6D28D9] text-white border-[#6D28D9]'
                            : done
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-white text-slate-400 border-slate-200'
                        }`}
                      >
                        {stLabel}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-5 py-4">
              {/* =============================================================
                  STEP 5: SUCCESS RECEIPT & DIRECT LINK TO CUSTOMER PANEL ORDERS
                 ============================================================= */}
              {step === 'success' && confirmedOrder ? (
                <div className="py-4 space-y-5">
                  <div className="text-center space-y-2">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h3 className="text-base sm:text-lg font-black text-[#141229]">
                      {confirmedOrder.paymentMethod === 'card_to_card'
                        ? 'سفارش کارت‌به‌کارت شما با موفقیت ثبت شد'
                        : 'سفارش و تراکنش شما با موفقیت ثبت شد'}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-500">
                      {confirmedOrder.paymentMethod === 'card_to_card'
                        ? confirmedOrder.receiptImageUrl || confirmedOrder.receiptRef
                          ? 'فیش واریزی شما برای بررسی و تایید به پنل مدیریت ارسال شد. بلافاصله پس از تایید، سفارش وارد مرحله بسته‌بندی و ارسال می‌شود.'
                          : 'سفارش شما با روش کارت‌به‌کارت ثبت شد. می‌توانید همین حالا در پنل کاربری (بخش سفارش‌های من) تصویر فیش واریزی خود را ارسال کنید تا خریدتان تایید و ارسال شود.'
                        : 'اطلاعات کامل سفارش در دیتابیس رابطه‌ای فروشگاه ثبت گردید و موجودی انبار بروزرسانی شد. پیگیری لحظه‌ای مرسوله به دلایل امنیتی صرفاً در پنل کاربری شخصی شما فعال است.'}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-[#FAF9F6] p-4 text-right space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                      <span className="text-slate-500 font-bold">کد رهگیری سفارش:</span>
                      <span className="font-mono-num text-sm font-black text-[#6D28D9] bg-white px-2.5 py-0.5 rounded-lg border border-slate-200">
                        {confirmedOrder.trackingCode}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">شماره مرجع تراکنش / روش تسویه:</span>
                      <span className="font-mono-num font-black text-emerald-700">
                        {toPersianDigits(confirmedOrder.paymentRefId || '—')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">شناسه پرونده (Authority):</span>
                      <span className="font-mono-num text-[11px] font-bold text-slate-700">
                        {confirmedOrder.paymentAuthority || '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">تحویل‌گیرنده:</span>
                      <span className="font-extrabold text-[#141229]">
                        {confirmedOrder.customerName} ({toPersianDigits(confirmedOrder.customerPhone)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">نشانی مقصد:</span>
                      <span className="font-bold text-slate-800 truncate max-w-[220px]">
                        {confirmedOrder.city}، {confirmedOrder.address}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 text-sm">
                      <span className="font-extrabold text-[#141229]">مبلغ پایه فاکتور:</span>
                      <span className="font-black text-[#6D28D9] tabular-nums">
                        {formatToman(confirmedOrder.total)} تومان
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const code = confirmedOrder.trackingCode;
                      handleCloseDrawer();
                      onGoToCustomerOrders(code);
                    }}
                    className="ds-btn-primary w-full py-3.5 text-xs sm:text-sm font-black flex items-center justify-center gap-2"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>
                      {isCustomerLoggedIn
                        ? 'مشاهده و پیگیری مرسوله در سفارش‌های من'
                        : 'ورود با کد پیامکی به پنل شخصی و پیگیری سفارش'}
                    </span>
                  </button>
                </div>
              ) : resolvedItems.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="w-12 h-12 text-slate-300 mx-auto stroke-[1.5]" />
                  <p className="mt-4 text-base font-black text-slate-900">
                    سبد خرید شما خالی است
                  </p>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    کالاهای مورد نظر خود را از دسته‌بندی‌های فروشگاه انتخاب و به سبد خرید اضافه کنید.
                  </p>
                  <button
                    type="button"
                    onClick={handleCloseDrawer}
                    className="mt-6 rounded-xl bg-[#141229] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#6D28D9] transition-colors"
                  >
                    مشاهده محصولات فروشگاه
                  </button>
                </div>
              ) : step === 'cart' ? (
                /* =============================================================
                   STEP 1: CART ITEMS, STOCK CHECK & COUPON
                  ============================================================= */
                <div className="space-y-4">
                  <div
                    className={`rounded-2xl border p-3.5 ${
                      freeCampaignOn
                        ? 'border-emerald-300 bg-emerald-50/80'
                        : 'border-slate-200 bg-[#FAF9F6]'
                    }`}
                  >
                    <p
                      className={`text-xs font-extrabold tabular-nums ${
                        freeCampaignOn ? 'text-emerald-900' : 'text-slate-700'
                      }`}
                    >
                      {freeCampaignOn
                        ? `🎉 ${freeCampaignLabel} فعال است — ${
                            freeCampaignScope === 'all'
                              ? 'ارسال پست پیشتاز و تیپاکس برای شما کاملاً رایگان شد!'
                              : 'ارسال پست پیشتاز این سفارش برای شما کاملاً رایگان شد!'
                          }`
                        : freeShippingRemaining === 0
                        ? '✓ ارسال پستی این سفارش برای شما کاملاً رایگان شد!'
                        : `با افزودن ${formatToman(freeShippingRemaining)} تومان دیگر، ارسال پست پیشتاز رایگان می‌شود.`}
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${progressPct}%`,
                          backgroundColor:
                            freeShippingRemaining === 0
                              ? '#059669'
                              : config.accentColor,
                        }}
                      />
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {resolvedItems.map((item) => (
                      <div
                        key={`${item.productId}-${item.variantId}`}
                        className="flex gap-3.5 py-4"
                      >
                        <div className="h-20 w-20 rounded-2xl bg-[#FAF9F6] border border-slate-200 overflow-hidden shrink-0 p-1">
                          <SafeImage
                            src={item.product.image}
                            alt={item.product.title}
                            compact
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="flex flex-1 flex-col justify-between min-w-0">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-xs sm:text-sm font-black text-[#141229] line-clamp-1">
                                {item.product.title}
                              </h3>
                              <button
                                type="button"
                                onClick={() =>
                                  onRemoveItem(item.productId, item.variantId)
                                }
                                aria-label="حذف کالا"
                                className="text-slate-400 hover:text-rose-600 p-1 shrink-0"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 mt-1">
                              <span className="text-[11px] font-bold text-slate-500">
                                {item.variantName}
                              </span>
                              <span className="text-[10.5px] font-extrabold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md tabular-nums">
                                موجود در انبار ({toPersianDigits(item.product.stock)} عدد)
                              </span>
                            </div>
                          </div>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-[#FAF9F6]">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateQty(item.productId, item.variantId, -1)
                                }
                                aria-label="کاهش"
                                className="px-2.5 py-1 text-slate-600 hover:text-slate-950"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center text-xs font-black tabular-nums">
                                {toPersianDigits(item.quantity)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateQty(item.productId, item.variantId, 1)
                                }
                                disabled={item.quantity >= item.product.stock}
                                aria-label="افزایش"
                                className="px-2.5 py-1 text-slate-600 hover:text-slate-950 disabled:opacity-40"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="text-left">
                              {item.lineOriginalTotal > item.lineTotal && (
                                <span className="block text-[10.5px] text-slate-400 line-through tabular-nums">
                                  {formatToman(item.lineOriginalTotal)}
                                </span>
                              )}
                              <span className="text-sm font-black text-[#141229] tabular-nums">
                                {formatToman(item.lineTotal)} تومان
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Smart Cross-Sell / Free-Shipping Upsell Suggestions */}
                  {onQuickAdd && (() => {
                    const inCartIds = new Set(resolvedItems.map((i) => i.productId));
                    const upsellCandidates = products
                      .filter(
                        (p) =>
                          p &&
                          !inCartIds.has(p.id) &&
                          p.stock > 0 &&
                          p.inStock !== false &&
                          p.price > 0
                      )
                      .sort((a, b) => {
                        if (freeShippingRemaining > 0) {
                          const distA = Math.abs(a.price - freeShippingRemaining);
                          const distB = Math.abs(b.price - freeShippingRemaining);
                          return distA - distB;
                        }
                        return (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
                      })
                      .slice(0, 2);

                    if (upsellCandidates.length === 0) return null;
                    return (
                      <div className="rounded-2xl bg-[#FAF9F6] border border-[#E8E6F2] p-3 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-black text-[#141229]">
                            <Sparkles className="w-3.5 h-3.5 text-[#6D28D9]" />
                            <span>
                              {freeShippingRemaining > 0
                                ? 'پیشنهاد برای رسیدن به ارسال رایگان:'
                                : 'تکمیل سبد خرید (محبوب مشتریان):'}
                            </span>
                          </span>
                        </div>
                        <div className="space-y-2">
                          {upsellCandidates.map((up) => (
                            <div
                              key={up.id}
                              className="flex items-center gap-2.5 rounded-xl bg-white border border-slate-200/80 p-2"
                            >
                              <div className="w-11 h-11 rounded-lg bg-[#F8FAFC] border border-slate-100 overflow-hidden shrink-0">
                                <SafeImage
                                  src={up.image}
                                  alt={up.title}
                                  compact
                                  className="w-full h-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-extrabold text-[#141229] line-clamp-1">
                                  {up.title}
                                </p>
                                <p className="text-[11px] font-black text-[#6D28D9] tabular-nums mt-0.5">
                                  {formatToman(up.price)} تومان
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  onQuickAdd(up, up.variants[0]?.id ?? 'default')
                                }
                                className="shrink-0 inline-flex items-center gap-1 rounded-xl bg-[#6D28D9] hover:bg-[#5B21B6] text-white px-2.5 py-1.5 text-[11px] font-black transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                <span>افزودن</span>
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Coupon Box */}
                  <div className="pt-3 border-t border-slate-100">
                    <label className="text-xs font-extrabold text-slate-700 block mb-2">
                      کد تخفیف هدیه یا جشنواره دارید؟
                    </label>
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <Tag className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyCoupon();
                            }
                          }}
                          placeholder="مثلاً: YALDA"
                          className="ds-input w-full pr-9 pl-3 py-2 text-xs font-latin uppercase font-bold"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={isCheckingCoupon}
                        className="ds-btn-secondary px-4 py-2 text-xs font-extrabold disabled:opacity-60"
                      >
                        {isCheckingCoupon ? 'در حال بررسی...' : 'اعمال کد'}
                      </button>
                    </div>
                    {couponError && (
                      <p className="mt-1.5 text-xs text-rose-600 font-bold">
                        {couponError}
                      </p>
                    )}
                    {appliedCoupon && (
                      <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 font-extrabold">
                        <span>
                          ✓ کد {appliedCoupon.code} ({toPersianDigits(appliedCoupon.percent)}٪
                          {appliedCoupon.maxDiscountAmount
                            ? ` تا سقف ${formatToman(appliedCoupon.maxDiscountAmount)} تومان`
                            : ''}
                          ) اعمال شد.
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponError('');
                          }}
                          className="text-rose-600 hover:text-rose-800 text-[11px] font-black shrink-0"
                        >
                          حذف
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : step === 'shipping' ? (
                /* =============================================================
                   STEP 2: CUSTOMER AUTHENTICATION, ADDRESS BOOK & SHIPPING METHOD
                  ============================================================= */
                <form
                  id="shipping-step-form"
                  onSubmit={handleShippingStepSubmit}
                  className="space-y-4"
                >
                  {/* Customer Account Status Banner */}
                  {isCustomerLoggedIn && customer ? (
                    <div className="rounded-2xl bg-[#F5F3FF] border border-[#DDD6FE] p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#4C1D95]">
                          <UserCheck className="w-4 h-4 text-[#6D28D9]" />
                          <span>خریدار: {customer.fullName}</span>
                        </span>
                        <span className="font-mono-num text-xs font-bold text-[#6D28D9]">
                          {toPersianDigits(customer.phone)}
                        </span>
                      </div>

                      {customer.addresses.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-[#DDD6FE]/60">
                          <span className="block text-[11px] font-bold text-slate-600">
                            انتخاب سریع از دفترچه آدرس‌های ثبت‌شده شما:
                          </span>
                          <div className="grid grid-cols-1 gap-2">
                            {customer.addresses.map((addr) => (
                              <button
                                key={addr.id}
                                type="button"
                                onClick={() => handleSelectSavedAddress(addr)}
                                className={`text-right rounded-xl p-2.5 border text-xs transition-all flex items-start gap-2 ${
                                  selectedAddressId === addr.id
                                    ? 'bg-white border-[#6D28D9] shadow-2xs'
                                    : 'bg-white/60 border-slate-200 hover:bg-white'
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5 text-[#6D28D9] shrink-0 mt-0.5" />
                                <div className="min-w-0 flex-1">
                                  <span className="font-black text-[#141229] block">
                                    {addr.title} ({addr.city})
                                  </span>
                                  <span className="text-[11px] text-slate-600 line-clamp-1">
                                    {addr.fullAddress}
                                  </span>
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-3.5 flex items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <p className="text-xs font-black text-amber-950">
                          ثبت سفارش با ایجاد خودکار حساب کاربری
                        </p>
                        <p className="text-[11px] text-amber-800 leading-relaxed">
                          با تکمیل فرم زیر، حساب کاربری شما با شماره موبایل واردشده فعال می‌شود تا بتوانید مرسوله را در پنل خود پیگیری نمایید.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onGoToLogin();
                        }}
                        className="rounded-xl bg-white border border-amber-300 px-3 py-2 text-[11px] font-extrabold text-amber-950 hover:bg-amber-100 shrink-0"
                      >
                        ورود به حساب
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      نام و نام خانوادگی تحویل‌گیرنده *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => {
                        userEditedShippingRef.current = true;
                        setCustomerName(e.target.value);
                      }}
                      placeholder="مثلاً: امیرحسین رضایی"
                      className="ds-input w-full px-3.5 py-2.5 text-xs font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1">
                        شماره موبایل (جهت پیامک پست) *
                      </label>
                      <input
                        type="tel"
                        required
                        dir="ltr"
                        value={customerPhone}
                        onChange={(e) => {
                          userEditedShippingRef.current = true;
                          setCustomerPhone(e.target.value);
                        }}
                        placeholder="09123456789"
                        className="ds-input w-full px-3.5 py-2.5 text-xs font-mono-num font-bold text-left"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1">
                        استان و شهر مقصد *
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => {
                          userEditedShippingRef.current = true;
                          setCity(e.target.value);
                        }}
                        placeholder="مثلاً: تهران"
                        className="ds-input w-full px-3.5 py-2.5 text-xs font-bold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      کد پستی ۱۰ رقمی (بدون خط تیره)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={10}
                      value={postalCode}
                      onChange={(e) => {
                        userEditedShippingRef.current = true;
                        setPostalCode(e.target.value);
                      }}
                      placeholder="1415563111"
                      className="ds-input w-full px-3.5 py-2.5 text-xs font-mono-num text-left"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1">
                      نشانی دقیق پستی (خیابان، کوچه، پلاک، واحد) *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={address}
                      onChange={(e) => {
                        userEditedShippingRef.current = true;
                        setAddress(e.target.value);
                      }}
                      placeholder="خیابان اصلی، کوچه، پلاک، طبقه و واحد..."
                      className="ds-input w-full px-3.5 py-2.5 text-xs font-bold"
                    />
                  </div>

                  {/* Shipping Method Selector */}
                  <div className="space-y-2 pt-1">
                    <span className="block text-xs font-extrabold text-slate-700">
                      انتخاب شیوه ارسال مرسوله:
                    </span>
                    <div className="grid grid-cols-1 gap-2">
                      <label
                        className={`flex items-center justify-between rounded-2xl border p-3 cursor-pointer transition-all ${
                          shippingMethod === 'pishtaz'
                            ? 'border-[#6D28D9] bg-[#F5F3FF]/60'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name="shippingMethod"
                            checked={shippingMethod === 'pishtaz'}
                            onChange={() => setShippingMethod('pishtaz')}
                          />
                          <div>
                            <span className="text-xs font-black text-[#141229] block">
                              پست پیشتاز سراسری (۲ تا ۴ روز کاری)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              ارسال بیمه‌شده به سراسر کشور همراه با کد رهگیری پستی
                            </span>
                          </div>
                        </div>
                        <span className="text-xs font-black text-[#0D9488] tabular-nums">
                          {basePishtazCost === 0
                            ? freeCampaignOn
                              ? 'رایگان (آفر ویژه)'
                              : 'رایگان'
                            : `${formatToman(basePishtazCost)} تومان`}
                        </span>
                      </label>

                      <label
                        className={`flex items-center justify-between rounded-2xl border p-3 cursor-pointer transition-all ${
                          shippingMethod === 'tipax'
                            ? 'border-[#6D28D9] bg-[#F5F3FF]/60'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="radio"
                            name="shippingMethod"
                            checked={shippingMethod === 'tipax'}
                            onChange={() => setShippingMethod('tipax')}
                          />
                          <div>
                            <span className="text-xs font-black text-[#141229] block">
                              تیپاکس / ارسال سریع اکسپرس (۱ تا ۲ روز کاری)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              بسته‌بندی ویژه ضدضربه و تحویل درب منزل
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-xs font-black tabular-nums ${
                            baseTipaxCost === 0 ? 'text-[#0D9488]' : 'text-[#141229]'
                          }`}
                        >
                          {baseTipaxCost === 0
                            ? freeCampaignOn
                              ? 'رایگان (آفر ویژه)'
                              : 'رایگان'
                            : `${formatToman(baseTipaxCost)} تومان`}
                        </span>
                      </label>
                    </div>
                  </div>

                  {formError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}
                </form>
              ) : step === 'payment' ? (
                /* =============================================================
                   STEP 3: PRE-INVOICE & SECURE ZIBAL SHAPARAK PAYMENT
                  ============================================================= */
                <div className="space-y-4">
                  {/* Recipient Summary Box */}
                  <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-[#141229]">
                        گیرنده: {customerName} ({toPersianDigits(customerPhone)})
                      </span>
                      <button
                        type="button"
                        onClick={() => setStep('shipping')}
                        className="text-[11px] font-extrabold text-[#6D28D9] hover:underline"
                      >
                        ویرایش آدرس
                      </button>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {city}، {address}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      شیوه ارسال:{' '}
                      <strong>
                        {shippingMethod === 'tipax'
                          ? 'تیپاکس اکسپرس'
                          : 'پست پیشتاز سراسری'}
                      </strong>
                    </p>
                  </div>

                  {/* Payment Methods Selection */}
                  <div className="space-y-2.5">
                    <span className="block text-xs font-black text-[#141229]">
                      انتخاب درگاه و روش پرداخت:
                    </span>

                    {/* 1. Primary Live Zibal Gateway */}
                    <label
                      className={`flex items-start gap-3 rounded-2xl border-2 p-3.5 cursor-pointer transition-all shadow-2xs ${
                        paymentMethod === 'online'
                          ? 'border-[#6D28D9] bg-[#F5F3FF]/70'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === 'online'}
                        onChange={() => setPaymentMethod('online')}
                        className="mt-1 text-[#6D28D9]"
                      />
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-black text-[#141229]">
                            {providerTitle}
                          </span>
                          <span className="rounded-full bg-purple-100 text-[#6D28D9] border border-purple-200 px-2 py-0.5 text-[10px] font-black">
                            درگاه رسمی شاپرک
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          پرداخت امن آنلاین با کلیه کارت‌های بانکی عضو شبکه شتاب (رمز دوم پویا و صدور آنی کد رهگیری شاپرک)
                        </p>
                      </div>
                    </label>

                    {/* 2. Card-to-Card Bank Transfer Option */}
                    {gatewayConfig.enableCardToCard !== false && (
                      <div
                        className={`rounded-2xl border-2 p-3.5 transition-all shadow-2xs space-y-3 ${
                          paymentMethod === 'card_to_card'
                            ? 'border-[#0D9488] bg-[#F0FDFA]/80'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <label className="flex items-start gap-3 cursor-pointer">
                          <input
                            type="radio"
                            name="paymentMethod"
                            checked={paymentMethod === 'card_to_card'}
                            onChange={() => {
                              setPaymentMethod('card_to_card');
                              setFormError('');
                            }}
                            className="mt-1 text-[#0D9488]"
                          />
                          <div className="flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs sm:text-sm font-black text-[#141229]">
                                پرداخت کارت‌به‌کارت (ارسال تصویر فیش)
                              </span>
                              <span className="rounded-full bg-teal-100 text-teal-800 border border-teal-200 px-2 py-0.5 text-[10px] font-black">
                                تایید سریع مدیریت
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">
                              مبلغ سفارش را به کارت فروشگاه واریز کنید و تصویر رسید را همین‌جا یا در پنل کاربری برای تایید و ارسال فوری آپلود نمایید.
                            </p>
                          </div>
                        </label>

                        {paymentMethod === 'card_to_card' && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.2 }}
                            className="rounded-xl bg-white border border-teal-200/80 p-3.5 space-y-3.5 text-xs"
                          >
                            {/* Luxury Visual Bank Pasargad Card */}
                            <PasargadBankCard
                              cardNumber={gatewayConfig.cardToCardNumber}
                              cardHolder={gatewayConfig.cardToCardHolder}
                              bankName={gatewayConfig.cardToCardBank || 'بانک پاسارگاد'}
                              sheba={gatewayConfig.cardToCardSheba}
                              amountToman={total}
                              compact
                            />
                            {!gatewayConfig.cardToCardNumber && (
                              <p className="text-[11px] font-bold text-amber-700 text-center">
                                شماره کارت فروشگاه از طریق پشتیبانی ({config.supportPhone || '۰۹۲۰-۶۰۰-۵۳۷۳'}) نیز قابل دریافت است.
                              </p>
                            )}

                            {/* Receipt Upload & Ref Input */}
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] font-black text-[#141229]">
                                  آپلود تصویر رسید پرداخت (اختیاری در این مرحله — قابل ارسال از پنل کاربری):
                                </span>
                                <label
                                  className={`cursor-pointer inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition-colors ${
                                    isUploadingReceipt
                                      ? 'bg-slate-200 text-slate-500 pointer-events-none'
                                      : 'bg-[#6D28D9] hover:bg-[#5B21B6] text-white'
                                  }`}
                                >
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  <span>
                                    {isUploadingReceipt
                                      ? 'در حال آپلود رسید...'
                                      : receiptImageUrl
                                      ? 'تغییر تصویر رسید'
                                      : 'انتخاب تصویر فیش واریزی'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    onChange={handleUploadCheckoutReceipt}
                                    disabled={isUploadingReceipt}
                                    className="hidden"
                                  />
                                </label>
                              </div>

                              {receiptImageUrl && (
                                <div className="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-2">
                                  <img
                                    src={receiptImageUrl}
                                    alt="پیش‌نمایش فیش واریزی"
                                    className="w-12 h-12 rounded-lg object-cover border border-emerald-300 shrink-0"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-[11px] font-black text-emerald-800">
                                      تصویر رسید با موفقیت بارگذاری شد ✓
                                    </p>
                                    <p className="text-[10px] text-emerald-700 truncate">
                                      پس از ثبت سفارش برای تایید مدیر ارسال می‌گردد.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setReceiptImageUrl('')}
                                    className="text-rose-500 hover:text-rose-700 p-1"
                                    title="حذف تصویر"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              <input
                                type="text"
                                dir="ltr"
                                value={receiptRef}
                                onChange={(e) => setReceiptRef(e.target.value)}
                                placeholder="شماره پیگیری تراکنش یا ۴ رقم آخر کارت واریزکننده (اختیاری)"
                                className="ds-input w-full !bg-[#FAF9F6] px-3 py-2 text-[11px] font-mono text-left"
                              />
                            </div>
                          </motion.div>
                        )}
                      </div>
                    )}

                  </div>

                  {formError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{formError}</span>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Footer Totals & Step CTA */}
            {resolvedItems.length > 0 && step !== 'success' && (
              <div className="border-t border-slate-200 bg-[#FAF9F6] px-5 py-4 space-y-3">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>جمع اقلام ({toPersianDigits(resolvedItems.length)} کالا)</span>
                    <span className="tabular-nums font-bold">
                      {formatToman(subtotal)} تومان
                    </span>
                  </div>
                  {catalogSavings > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>سود شما از تخفیف کالاها</span>
                      <span className="tabular-nums">
                        {formatToman(catalogSavings)} تومان
                      </span>
                    </div>
                  )}
                  {couponDiscount > 0 && (
                    <div className="flex justify-between text-rose-600 font-bold">
                      <span>کد تخفیف ({appliedCoupon?.code})</span>
                      <span className="tabular-nums">
                        - {formatToman(couponDiscount)} تومان
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-600">
                    <span>
                      هزینه ارسال (
                      {shippingMethod === 'tipax' ? 'تیپاکس' : 'پست پیشتاز'})
                    </span>
                    <span className="tabular-nums font-bold text-[#0D9488]">
                      {shippingCost === 0
                        ? 'رایگان'
                        : `${formatToman(shippingCost)} تومان`}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline text-sm font-black text-[#141229] pt-2 border-t border-slate-200">
                    <span>مبلغ نهایی قابل پرداخت</span>
                    <div className="text-left">
                      <span className="tabular-nums text-[#6D28D9] block">
                        {formatToman(total)} تومان
                      </span>
                      <span className="text-[10px] font-normal text-slate-400 tabular-nums">
                        معادل {formatToman(totalRials)} ریال در درگاه بانکی
                      </span>
                    </div>
                  </div>
                </div>

                {step === 'cart' && (
                  <button
                    type="button"
                    onClick={() => setStep('shipping')}
                    className="ds-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-black"
                  >
                    <Truck className="w-4 h-4" />
                    <span>ادامه فرآیند خرید و ثبت آدرس تحویل</span>
                  </button>
                )}

                {step === 'shipping' && (
                  <button
                    type="submit"
                    form="shipping-step-form"
                    className="ds-btn-primary w-full inline-flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-black"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>تایید آدرس و ادامه به پرداخت شاپرک</span>
                  </button>
                )}

                {step === 'payment' && (
                  <button
                    type="button"
                    disabled={isProcessingGateway || isUploadingReceipt}
                    onClick={handleProceedToPaymentGateway}
                    className={`w-full inline-flex items-center justify-center gap-2 py-3 text-xs sm:text-sm font-black rounded-2xl transition-colors ${
                      paymentMethod === 'card_to_card'
                        ? 'bg-[#0D9488] hover:bg-[#0F766E] text-white shadow-md'
                        : 'ds-btn-primary'
                    }`}
                  >
                    {paymentMethod === 'card_to_card' ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {isProcessingGateway
                            ? 'در حال ثبت سفارش کارت‌به‌کارت...'
                            : receiptImageUrl || receiptRef.trim()
                            ? 'ثبت نهایی سفارش و ارسال رسید برای تایید'
                            : 'ثبت سفارش کارت‌به‌کارت (ارسال رسید در پنل کاربری)'}
                        </span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" />
                        <span>
                          {isProcessingGateway
                            ? 'در حال رزرو انبار و اتصال به شاپرک...'
                            : 'پرداخت امن آنلاین با شاپرک (زیبال)'}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
