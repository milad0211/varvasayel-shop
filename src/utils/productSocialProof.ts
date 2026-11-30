import { Product, ProductQuestion, ProductReview } from '../types.ts';
import { formatToman, toPersianDigits } from './format.ts';

/**
 * Security helper: strips HTML tags, script payloads, and dangerous control chars
 * from any user-submitted text (reviews, questions, tickets, checkout inputs).
 */
export function sanitizeUserText(raw: string, maxLength = 1200): string {
  return raw
    .replace(/<[^>]*>?/gm, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Rich SEO alt attribute generator for product images
 */
export function buildProductSeoAlt(product: Product, viewContext?: string): string {
  const base = `خرید ${product.title} برند ${product.brand} در دسته ${product.subcategory}`;
  if (viewContext) {
    return `${base} - ${viewContext} | فروشگاه اینترنتی وروسایل`;
  }
  return `${base} با ضمانت اصالت و قیمت ویژه | فروشگاه وروسایل`;
}

function hashString(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0);
}

const BUYER_PROFILES: { name: string; city: string }[] = [
  { name: 'امیرمهدی رستمی', city: 'تهران' },
  { name: 'مهسا طباطبایی', city: 'اصفهان' },
  { name: 'کیوان شریفی', city: 'شیراز' },
  { name: 'پریسا نجم‌آبادی', city: 'مشهد' },
  { name: 'حامد سلیمانی', city: 'تبریز' },
  { name: 'نگار کریمی‌پور', city: 'کرج' },
  { name: 'سروش احمدوند', city: 'اهواز' },
  { name: 'الهام کاظمینی', city: 'رشت' },
  { name: 'پویا جلالی', city: 'کرمانشاه' },
  { name: 'سمیرا محبی', city: 'ساری' },
  { name: 'آرش ذوالفقاری', city: 'یزد' },
  { name: 'فاطمه سادات موسوی', city: 'قم' },
  { name: 'بهزاد گودرزی', city: 'همدان' },
  { name: 'رویا افشار', city: 'ارومیه' },
  { name: 'اشکان پناهی', city: 'بندرعباس' },
  { name: 'زهرا رحمانیان', city: 'کرمان' },
  { name: 'مازیار توکلی', city: 'قزوین' },
  { name: 'شیما هدایتی', city: 'گرگان' },
  { name: 'عرفان مقصودی', city: 'اردبیل' },
  { name: 'نازنین بهرامی', city: 'زنجان' },
  { name: 'میلاد فرهادی', city: 'خرم‌آباد' },
  { name: 'سحر قاسمی', city: 'بوشهر' },
  { name: 'کامران نادری', city: 'سنندج' },
  { name: 'حدیثه علیزاده', city: 'بابل' },
  { name: 'فرشاد نصیری', city: 'نیشابور' },
  { name: 'مینا درخشانی', city: 'کاشان' },
  { name: 'پارسا محمودی', city: 'لاهیجان' },
  { name: 'آیدا سعیدی', city: 'تهران' },
  { name: 'بابک خسروی', city: 'شیراز' },
  { name: 'ترانه ملکی', city: 'اصفهان' },
  { name: 'دانیال حیدری', city: 'مشهد' },
  { name: 'غزاله امینی', city: 'کرج' },
  { name: 'سهیل یزدانی', city: 'تبریز' },
  { name: 'نسترن فتاحی', city: 'رشت' },
  { name: 'یاشار عباسی', city: 'ارومیه' },
  { name: 'هلیا منصوری', city: 'تهران' },
  { name: 'رامین اسدی', city: 'اهواز' },
  { name: 'مونا شمس', city: 'ساری' },
  { name: 'نوید اکبری', city: 'یزد' },
  { name: 'شقایق تهرانی', city: 'کرمان' },
  { name: 'مهرداد سلطانی', city: 'همدان' },
  { name: 'ریحانه مرادی', city: 'بندرعباس' },
  { name: 'سینا کشاورز', city: 'شیراز' },
  { name: 'لاله پورمند', city: 'تهران' },
  { name: 'وحید زمانی', city: 'اصفهان' },
  { name: 'کتایون رضوی', city: 'مشهد' },
  { name: 'آرمین صادقیان', city: 'قزوین' },
  { name: 'مرجان فلاح', city: 'گرگان' },
];

const ASKER_PROFILES: { name: string; city: string }[] = [
  { name: 'حمیدرضا کمالی', city: 'تهران' },
  { name: 'سارا دولتشاهی', city: 'کرج' },
  { name: 'مهدی ابراهیمی', city: 'اصفهان' },
  { name: 'نرگس خلفی', city: 'شیراز' },
  { name: 'پیمان جاوید', city: 'مشهد' },
  { name: 'آتوسا زمانی', city: 'تبریز' },
  { name: 'رضا کوثری', city: 'رشت' },
  { name: 'مهشید کلانتری', city: 'ساری' },
  { name: 'امید باقری', city: 'اهواز' },
  { name: 'فرزانه ناصری', city: 'یزد' },
  { name: 'شاهین لطفی', city: 'همدان' },
  { name: 'یلدا صمدی', city: 'کرمان' },
  { name: 'مجتبی شاکری', city: 'قزوین' },
  { name: 'بنفشه تقی‌زاده', city: 'گرگان' },
  { name: 'کوروش داوودی', city: 'بندرعباس' },
  { name: 'تینا هاشمی', city: 'ارومیه' },
  { name: 'علیرضا فخرایی', city: 'بابل' },
  { name: 'هدی میرزایی', city: 'کاشان' },
  { name: 'احسان جمشیدی', city: 'زنجان' },
  { name: 'مژگان سرمدی', city: 'سنندج' },
  { name: 'سعید عرب‌زاده', city: 'قم' },
  { name: 'سپیده معینی', city: 'تهران' },
  { name: 'افشین کرمی', city: 'لاهیجان' },
  { name: 'کیمیا رحیمی', city: 'شیراز' },
];

const REVIEW_DATES = [
  '۱۴ اردیبهشت ۱۴۰۵',
  '۲۱ اردیبهشت ۱۴۰۵',
  '۳ خرداد ۱۴۰۵',
  '۱۱ خرداد ۱۴۰۵',
  '۱۹ خرداد ۱۴۰۵',
  '۲۷ خرداد ۱۴۰۵',
  '۵ تیر ۱۴۰۵',
  '۱۲ تیر ۱۴۰۵',
  '۲۳ تیر ۱۴۰۵',
  '۴ مرداد ۱۴۰۵',
  '۱۶ مرداد ۱۴۰۵',
  '۲۸ مرداد ۱۴۰۵',
  '۸ شهریور ۱۴۰۵',
  '۱۷ شهریور ۱۴۰۵',
  '۲۵ شهریور ۱۴۰۵',
  '۶ مهر ۱۴۰۵',
  '۱۸ مهر ۱۴۰۵',
  '۲۹ مهر ۱۴۰۵',
  '۹ آبان ۱۴۰۵',
  '۲۲ آبان ۱۴۰۵',
];

export function getProductRatingMeta(product: Product): {
  score: number;
  scorePersian: string;
  totalCount: number;
} {
  const h = hashString(`${product.id}-${product.sku}`);
  const scores = [4.7, 4.8, 4.9, 4.9, 5.0, 4.8];
  const score = scores[h % scores.length];
  const totalCount = 3 + (h % 2); // 3 or 4 seeded reviews
  return {
    score,
    scorePersian: toPersianDigits(score.toFixed(1)),
    totalCount,
  };
}

export function getSeededProductReviews(product: Product): ProductReview[] {
  const h = hashString(`${product.id}:${product.title}:${product.sku}`);
  const count = 3 + (h % 2); // 3 or 4 unique reviews per product
  const spec0 = product.specs[0]
    ? `${product.specs[0].label} (${product.specs[0].value})`
    : `کیفیت ساخت بالا`;
  const spec1 = product.specs[1]
    ? `${product.specs[1].label} (${product.specs[1].value})`
    : `طراحی کاربردی`;
  const variantLabel = product.variants[0]?.name ?? 'نسخه اصلی اورجینال';

  // Conversational, distinct tone pools
  const tonePoolA = [
    `چند روز پیش «${product.title}» رو سفارش دادم و امروز به دستم رسید. از نظر ${spec0} واقعاً فراتر از انتظارم بود و کاملاً مشخصه جنس درجه یک هست. بسته‌بندی هم خیلی محکم و تمیز بود.`,
    `برای استفاده روزمره دنبال یک ${product.subcategory} باکیفیت می‌گشتم که این مدل رو از وروسایل انتخاب کردم. کارایی خیلی روانی داره و دقیقاً همون چیزیه که توی عکس‌ها و مشخصات فنی نوشته شده.`,
    `راستش اول بین چند مدل شک داشتم ولی بعد از تحویل گرفتن ${product.title} خیالم راحت شد. متریال بدنه خیلی خوش‌دسته و نسبت به قیمتی که در سایر فروشگاه‌ها دیدم، اینجا خیلی منصفانه‌تر بود.`,
    `این دومین خریدم از فروشگاه وروسایل هست. مثل دفعه قبل ارسال سریع انجام شد و کیفیت ${product.title} عالیه. به دوستانی که توی دسته ${product.subcategory} دنبال کار بادوام هستن پیشنهادش می‌کنم.`,
    `هم از نظر ظاهری خیلی شیکه و هم کارکردش بدون نقصه. ویژگی ${spec0} توی عمل واقعاً به کار میاد و ارزش خریدش در برابر مبلغ پرداختی خیلی بالاست.`,
  ];

  const tonePoolB = [
    `سفارشم رو آنلاین ثبت کردم و بدون هیچ دردسری برام ارسال شد. کیفیت ساخت و ${spec1} کاملاً استاندارد هست و بعد از چند بار استفاده هیچ افت کیفیتی نداشته.`,
    `به عنوان هدیه سفارش داده بودم؛ جعبه‌ی خود کالا کاملاً سالم و بدون ضربه‌خوردگی داخل کارتن پستی قرار گرفته بود. خیلی ممنون از دقت واحد بسته‌بندی وروسایل.`,
    `قبل از خرید با شماره پشتیبانی تماس گرفتم تا درباره ابعاد و کارایی ${product.title} مطمئن بشم. خیلی محترمانه راهنمایی کردن و وقتی بسته رسید دیدم دقیقاً مطابق توضیحاتشونه.`,
    `نسبت به نمونه‌های مشابه توی بازار، هم قیمت مناسب‌تری داره و هم کیفیت قطعاتش بالاتره. توی استفاده واقعی کاملاً کاربردیه و کار آدم رو راه میندازه.`,
    `خیلی سریع‌تر از زمانی که فکر می‌کردم با پست پیشتاز رسید دستم. از لحاظ ${spec0} تستش کردم و ۱۰۰ درصد رضایت دارم.`,
  ];

  const tonePoolC = [
    `اگر دنبال یک ${product.subcategory} جمع‌وجور و در عین حال مقاوم هستید، این مدل گزینه بسیار خوبیه. تنها نکته‌ش اینه که قبل از استفاده حتماً راهنمای روی جعبه رو بخونید تا بهترین کارایی رو بگیرید.`,
    `کیفیت کلی خوبه و دقیقاً همون مدل ${variantLabel} که انتخاب کرده بودم ارسال شد. فرآیند پرداخت آنلاین و ارسال پستی هم بسیار سریع و منظم بود.`,
    `از نظر دوام بدنه و جزئیات ساخت نمره کامل می‌گیره. برای مصرف خانگی و حتی هدیه دادن انتخاب مطمئنی هست.`,
    `من خیلی روی کیفیت کالاهای ${product.subcategory} حساس هستم؛ این محصول بعد از یک هفته تست مداوم نشون داد که واقعاً ارزش خرید داره و از انتخابم راضی‌ام.`,
  ];

  const tonePoolD = [
    `بسته‌بندی ضدضربه، قیمت رقابتی و کیفیت عالی! واقعاً خوشحالم که به جای صفحات متفرقه، از یک فروشگاه معتبر با ضمانت ۷ روزه خرید کردم.`,
    `کارکردش عالیه و دقیقاً مطابق جدول مشخصات فنی سایت هست. ممنون از تیم خوب وروسایل بابت ارسال به موقع.`,
  ];

  const prosOptions = [
    ['کیفیت ساخت بالا', 'ارسال سریع و ایمن'],
    ['ارزش خرید در برابر قیمت', 'تطابق کامل با تصاویر'],
    ['تضمین اصالت کالا', 'بسته‌بندی ضدضربه'],
    ['متریال مقاوم و استاندارد', 'پشتیبانی پاسخگو'],
  ];

  const reviews: ProductReview[] = [];
  for (let i = 0; i < count; i++) {
    const profileIdx = (h + i * 11) % BUYER_PROFILES.length;
    const profile = BUYER_PROFILES[profileIdx];
    const dateIdx = (h + i * 7) % REVIEW_DATES.length;
    const rating = i === 2 && h % 3 === 0 ? 4 : 5;
    let comment = '';
    if (i === 0) comment = tonePoolA[(h + 1) % tonePoolA.length];
    else if (i === 1) comment = tonePoolB[(h + 3) % tonePoolB.length];
    else if (i === 2) comment = tonePoolC[(h + 5) % tonePoolC.length];
    else comment = tonePoolD[(h + 2) % tonePoolD.length];

    reviews.push({
      id: `seed-rev-${product.id}-${i}`,
      productId: product.id,
      productTitle: product.title,
      productImage: product.image,
      author: profile.name,
      city: profile.city,
      date: REVIEW_DATES[dateIdx],
      rating,
      verified: true,
      variantName:
        product.variants[i % Math.max(1, product.variants.length)]?.name ?? variantLabel,
      comment,
      pros: prosOptions[(h + i) % prosOptions.length],
      status: 'approved',
    });
  }

  return reviews;
}

export function getSeededProductQuestions(
  product: Product,
  storeName: string,
  _referenceAmount?: number
): ProductQuestion[] {
  const h = hashString(`qa:${product.id}:${product.sku}`);
  const asker1 = ASKER_PROFILES[h % ASKER_PROFILES.length];
  const asker2 = ASKER_PROFILES[(h + 7) % ASKER_PROFILES.length];
  const asker3 = ASKER_PROFILES[(h + 15) % ASKER_PROFILES.length];

  const d1 = REVIEW_DATES[(h + 2) % REVIEW_DATES.length];
  const d2 = REVIEW_DATES[(h + 9) % REVIEW_DATES.length];
  const d3 = REVIEW_DATES[(h + 14) % REVIEW_DATES.length];

  const specHighlight = product.specs[0]
    ? `${product.specs[0].label}: ${product.specs[0].value}`
    : 'متریال درجه یک و استاندارد';

  // Category-tailored technical Q1
  let q1Text = '';
  let a1Text = '';

  if (product.category === 'home_living') {
    q1Text = `سلام، آیا متریال به‌کاررفته در «${product.title}» در برابر استفاده مداوم روزمره و شستشو یا حرارت مقاومت کافی دارد؟`;
    a1Text = `سلام ${asker1.name} عزیز؛ بله، این محصول در دسته ${product.subcategory} از متریال استاندارد (${specHighlight}) تولید شده و در برابر کارکرد روزمره خانگی کاملاً مقاوم و بادوام است.`;
  } else if (product.category === 'digital') {
    q1Text = `وقت بخیر، آیا اقلام همراه و کابل یا متعلقات «${product.title}» کامل داخل جعبه قرار دارد و قبل از ارسال تست سلامت می‌شود؟`;
    a1Text = `وقت بخیر؛ بله، تمامی گجت‌های دیجیتال و الکترونیکی در ${storeName} پیش از ارسال توسط واحد فنی از نظر سلامت باتری، برد و کامل بودن اقلام همراه داخل جعبه به صورت ۱۰۰٪ تست می‌شوند.`;
  } else if (product.category === 'personal_care') {
    q1Text = `سلام، آیا این مدل از «${product.title}» برای استفاده شخصی مداوم حساسیتی ایجاد نمی‌کند و کیفیت موتور/قطعاتش اصلی است؟`;
    a1Text = `سلام و درود؛ بله، نسخه عرضه‌شده در ${storeName} اورجینال بوده، دارای طراحی ارگونومیک و استاندارد بهداشتی است و با ${product.warranty} تقدیم شما می‌گردد.`;
  } else if (product.category === 'automotive') {
    q1Text = `سلام، آیا «${product.title}» برای تمامی خودروهای داخلی و خارجی قابل استفاده است و نصب یا کاربری آسانی دارد؟`;
    a1Text = `سلام؛ بله، این محصول با طراحی استاندارد جهانی (${specHighlight}) تولید شده و بدون نیاز به تغییر خاص، روی انواع خودروهای داخلی و وارداتی به راحتی قابل استفاده است.`;
  } else if (product.category === 'fashion') {
    q1Text = `سلام، کیفیت دوخت و جنس «${product.title}» در برابر شستشو یا استفاده طولانی تغییر رنگ نمی‌دهد؟`;
    a1Text = `سلام؛ خیر، این محصول از متریال باکیفیت و رنگ ثابت تولید شده و پیش از بسته‌بندی از نظر سلامت ظاهری و کیفیت دوخت/ساخت کنترل می‌شود.`;
  } else {
    q1Text = `سلام، آیا «${product.title}» برای سفر، کمپینگ و استفاده در فضای باز استحکام کافی را دارد؟`;
    a1Text = `سلام؛ بله، این مدل با وزن استاندارد و بدنه مقاوم در برابر ضربه و شرایط محیطی طراحی شده و گزینه‌ای عالی برای سفر و فعالیت‌های روزمره است.`;
  }

  // Product-specific Q2 (Shipping / Packaging / Authenticity)
  const q2Pool = [
    {
      q: `اگر امروز این محصول رو برای ${asker2.city} سفارش بدم، چند روزه به دستم می‌رسه و بسته‌بندیش ضدضربه هست؟`,
      a: `سفارش‌های ثبت‌شده در ${storeName} در سریع‌ترین زمان پردازش شده و در بسته‌بندی ایمن چندلایه ضدضربه از طریق پست پیشتاز یا تیپاکس (تحویل ۲۴ الی ۷۲ ساعته) به ${asker2.city} و سراسر کشور ارسال می‌شوند.`,
    },
    {
      q: `آیا تصویری که در گالری برای «${product.title}» گذاشتید دقیقاً مربوط به خود کالای ارسالی است؟`,
      a: `بله ۱۰۰٪؛ کالای ارسالی دقیقاً مطابق تصاویر و مشخصات فنی درج‌شده در سایت است و شما از ۷ روز ضمانت سلامت فیزیکی و بازگشت وجه در صورت عدم تطابق برخوردار هستید.`,
    },
    {
      q: `در صورت خرید تعدادی یا هدیه، امکان ارسال با فاکتور رسمی و بسته‌بندی ویژه وجود دارد؟`,
      a: `بله، تمامی مرسولات با فاکتور رسمی ${storeName} و بسته‌بندی تمیز و مقاوم ارسال می‌شوند و امکان ثبت آدرس گیرنده هدیه در مرحله تسویه‌حساب فراهم است.`,
    },
  ];
  const chosenQ2 = q2Pool[h % q2Pool.length];

  // Product-specific Q3 (Warranty / Price & Stock Guarantee)
  const q3Pool = [
    {
      q: `شرایط ضمانت ۷ روزه بازگشت برای «${product.title}» چطوره؟`,
      a: `تمامی محصولات ${storeName} دارای ۷ روز ضمانت اصالت و سلامت فیزیکی هستند و پس از پرداخت امن آنلاین از طریق درگاه شاپرک (${formatToman(product.price)} تومان)، با فاکتور رسمی و کد رهگیری پستی ارسال می‌گردند.`,
    },
    {
      q: `آیا قیمت درج‌شده برای این مدل در سایت به‌روز و قطعی است؟`,
      a: `بله، قیمت و موجودی تمامی محصولات در ${storeName} به صورت روزانه با انبار مرکزی همگام‌سازی می‌شود و سفارش شما بلافاصله پس از تسویه آنلاین پردازش و ارسال می‌گردد.`,
    },
  ];
  const chosenQ3 = q3Pool[(h + 1) % q3Pool.length];

  return [
    {
      id: `seed-qa-${product.id}-1`,
      productId: product.id,
      productTitle: product.title,
      asker: asker1.name,
      city: asker1.city,
      date: d1,
      question: q1Text,
      answer: a1Text,
      status: 'approved',
    },
    {
      id: `seed-qa-${product.id}-2`,
      productId: product.id,
      productTitle: product.title,
      asker: asker2.name,
      city: asker2.city,
      date: d2,
      question: chosenQ2.q,
      answer: chosenQ2.a,
      status: 'approved',
    },
    {
      id: `seed-qa-${product.id}-3`,
      productId: product.id,
      productTitle: product.title,
      asker: asker3.name,
      city: asker3.city,
      date: d3,
      question: chosenQ3.q,
      answer: chosenQ3.a,
      status: 'approved',
    },
  ];
}

export function buildInitialPendingReviews(products: Product[]): ProductReview[] {
  const p0 = products[0];
  const p1 = products[1] ?? products[0];
  if (!p0) return [];
  return [
    {
      id: 'mod-rev-101',
      productId: p0.id,
      productTitle: p0.title,
      productImage: p0.image,
      author: 'کیارش جاویدی',
      email: 'kiarash.j@example.com',
      city: 'تهران',
      date: 'امروز - ساعت ۱۰:۴۵',
      rating: 5,
      verified: true,
      variantName: p0.variants[0]?.name ?? 'نسخه اصلی اورجینال',
      comment: `سلام، من «${p0.title}» رو دیروز تحویل گرفتم. کیفیت ساختش واقعاً عالیه و گرمادهی/کارایی خیلی خوبی داره. ممنون از ارسال سریع وروسایل.`,
      pros: ['کیفیت ساخت بالا', 'بسته‌بندی عالی'],
      status: 'pending',
      isUserSubmitted: true,
    },
    {
      id: 'mod-rev-102',
      productId: p1.id,
      productTitle: p1.title,
      productImage: p1.image,
      author: 'مهتاب رضاییان',
      email: 'mahtab.r@example.com',
      city: 'اصفهان',
      date: 'امروز - ساعت ۱۲:۲۰',
      rating: 5,
      verified: true,
      variantName: p1.variants[0]?.name ?? 'نسخه اصلی اورجینال',
      comment: `سفارشم رو آنلاین ثبت کردم و خیلی سریع به دستم رسید. نسبت به قیمتش واقعاً ارزش خرید بالایی داره.`,
      pros: ['ارزش خرید بالا', 'ارسال سریع و منظم'],
      status: 'pending',
      isUserSubmitted: true,
    },
  ];
}

export function buildInitialPendingQuestions(products: Product[]): ProductQuestion[] {
  const p0 = products[0];
  if (!p0) return [];
  return [
    {
      id: 'mod-qa-201',
      productId: p0.id,
      productTitle: p0.title,
      asker: 'فرزاد مرادی',
      city: 'شیراز',
      date: 'امروز - ساعت ۱۱:۱۵',
      question: `سلام وقت بخیر، اگر امروز ۲ عدد از «${p0.title}» سفارش بدم، با تیپاکس برای شیراز ارسال می‌کنید؟`,
      answer: '',
      status: 'pending',
      isUserSubmitted: true,
    },
  ];
}
