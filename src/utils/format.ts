import { CATEGORY_LABELS } from '../data/initialStoreData';
import { CategoryId, Product } from '../types';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => PERSIAN_DIGITS[Number(digit)] ?? digit);
}

export function formatToman(amount: number): string {
  const safe = Math.max(0, Math.round(amount));
  const formatted = new Intl.NumberFormat('en-US').format(safe);
  return toPersianDigits(formatted);
}

/**
 * Formats a Date / ISO timestamp into exact Persian Jalali date + Asia/Tehran clock time
 * (e.g. "۱۸ آذر ۱۴۰۵ — ساعت ۰۰:۲۵"). Never returns a vague "هم‌اکنون".
 */
export function formatJalaliDateTime(
  input: Date | string | number = new Date(),
  includeTime = true
): string {
  const dt = input instanceof Date ? input : new Date(input);
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
  try {
    const datePart = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(safeDate);
    if (!includeTime) return datePart;
    const timePart = new Intl.DateTimeFormat('fa-IR', {
      timeZone: 'Asia/Tehran',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(safeDate);
    return `${datePart} — ساعت ${timePart}`;
  } catch {
    return toPersianDigits(safeDate.toLocaleString('fa-IR'));
  }
}

/**
 * Downloads a UTF-8 BOM CSV file that opens cleanly in Microsoft Excel with Persian RTL text.
 */
export function downloadPersianCsv(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Smart Pricing Engine formula:
 * final_price = ceil((source_price * (1 + cash_margin_percent / 100)) / round_step) * round_step
 */
export function calculateSmartFinalPrice(
  sourcePrice: number,
  cashMarginPercent: number,
  roundStep = 10000
): number {
  const safeSource = Math.max(0, Math.round(Number(sourcePrice) || 0));
  if (safeSource <= 0) return 0;
  const safeMargin = Math.max(0, Math.min(200, Number(cashMarginPercent) || 0));
  const safeStep = Math.max(100, Math.round(Number(roundStep) || 10000));
  const rawPrice = safeSource * (1 + safeMargin / 100);
  return Math.ceil(rawPrice / safeStep) * safeStep;
}



export function calculateDiscountPercent(price: number, compareAtPrice?: number): number | null {
  if (!compareAtPrice || compareAtPrice <= price) return null;
  return Math.round(((compareAtPrice - price) / compareAtPrice) * 100);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildWooCommerceCsv(products: Product[]): string {
  const headers = [
    'ID',
    'Type',
    'SKU',
    'Name',
    'Published',
    'Is featured?',
    'Visibility in catalog',
    'Short description',
    'Description',
    'In stock?',
    'Stock',
    'Regular price',
    'Sale price',
    'Categories',
    'Tags',
  ];

  const rows = products.map((p, index) => {
    const regular = p.compareAtPrice && p.compareAtPrice > p.price ? p.compareAtPrice : p.price;
    const sale = p.compareAtPrice && p.compareAtPrice > p.price ? p.price : '';
    const parentCat = CATEGORY_LABELS[p.category] ?? p.category;
    const categoryHierarchy = p.subcategory ? `${parentCat} > ${p.subcategory}` : parentCat;
    return [
      index + 1,
      'simple',
      p.sku,
      p.title,
      1,
      p.featured ? 1 : 0,
      'visible',
      p.shortDescription,
      p.description,
      p.stock > 0 ? 1 : 0,
      p.stock,
      regular,
      sale,
      categoryHierarchy,
      p.brand,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return '\uFEFF' + [headers.join(','), ...rows].join('\n');
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((ch === ',' || ch === '\t' || ch === ';') && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function mapCategoryGuess(raw: string): Exclude<CategoryId, 'all'> {
  const text = raw.toLowerCase();
  if (
    text.includes('خانگی') ||
    text.includes('آشپز') ||
    text.includes('ماهیتابه') ||
    text.includes('هیتر') ||
    text.includes('سردوش') ||
    text.includes('فویل') ||
    text.includes('ترازو') ||
    text.includes('آچار') ||
    text.includes('حکاکی') ||
    text.includes('شیشه')
  ) {
    return 'home_living';
  }
  if (
    text.includes('مد') ||
    text.includes('پوشاک') ||
    text.includes('کاپشن') ||
    text.includes('لباس') ||
    text.includes('شلوار') ||
    text.includes('کفش')
  ) {
    return 'fashion';
  }
  if (
    text.includes('شخصی') ||
    text.includes('بهداشتی') ||
    text.includes('عطر') ||
    text.includes('فشارسنج') ||
    text.includes('زیور') ||
    text.includes('کودک')
  ) {
    return 'personal_care';
  }
  if (
    text.includes('ورزش') ||
    text.includes('کوهنوردی') ||
    text.includes('کمپینگ') ||
    text.includes('قمقمه') ||
    text.includes('سرگرمی')
  ) {
    return 'sports_leisure';
  }
  if (text.includes('خودرو') || text.includes('موتور') || text.includes('ماشین') || text.includes('فندکی')) {
    return 'automotive';
  }
  return 'digital';
}

export function parseCsvToProducts(
  csvText: string,
  fallbackImages: Record<Exclude<CategoryId, 'all'>, string>
): Product[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const firstCells = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader = firstCells.some(
    (c) =>
      c.includes('name') ||
      c.includes('title') ||
      c.includes('نام') ||
      c.includes('قیمت') ||
      c.includes('price')
  );

  const dataLines = hasHeader ? lines.slice(1) : lines;

  const findIndex = (keywords: string[], defaultIdx: number) => {
    if (!hasHeader) return defaultIdx;
    const found = firstCells.findIndex((c) => keywords.some((k) => c.includes(k)));
    return found >= 0 ? found : defaultIdx;
  };

  const idxName = findIndex(['name', 'title', 'نام', 'محصول'], 0);
  const idxPrice = findIndex(['sale price', 'regular price', 'price', 'قیمت'], 1);
  const idxRegular = findIndex(['regular price', 'قیمت اصلی'], -1);
  const idxCategory = findIndex(['categories', 'category', 'دسته'], 2);
  const idxStock = findIndex(['stock', 'موجودی'], 3);
  const idxSku = findIndex(['sku', 'کد'], -1);
  const idxBrand = findIndex(['tags', 'brand', 'برند'], -1);

  return dataLines
    .map((line, i): Product | null => {
      const cells = splitCsvLine(line);
      const title = cells[idxName] || '';
      if (!title) return null;

      const rawPrice = (cells[idxPrice] || '').replace(/[^\d]/g, '');
      const rawRegular = idxRegular >= 0 ? (cells[idxRegular] || '').replace(/[^\d]/g, '') : '';
      const price = Number(rawPrice) || Number(rawRegular) || 490000;
      const compareAtPrice =
        rawRegular && Number(rawRegular) > price ? Number(rawRegular) : undefined;

      const rawCatText = cells[idxCategory] || title;
      const category = mapCategoryGuess(rawCatText);
      const subcatPart = rawCatText.includes('>')
        ? rawCatText.split('>')[1]?.trim() || CATEGORY_LABELS[category]
        : CATEGORY_LABELS[category];
      const stockRaw = (cells[idxStock] || '').replace(/[^\d]/g, '');
      const stock = stockRaw ? Number(stockRaw) : 10;
      const sku = idxSku >= 0 && cells[idxSku] ? cells[idxSku] : `IMP-${100 + i}`;
      const brand = idxBrand >= 0 && cells[idxBrand] ? cells[idxBrand] : 'وروسایل';

      return {
        id: `imp-${Date.now()}-${i}`,
        sku,
        title,
        englishSubtitle: sku,
        category,
        subcategory: subcatPart,
        brand,
        price,
        compareAtPrice,
        stock,
        image: fallbackImages[category],
        shortDescription: 'واردشده از فایل برون‌ریزی اکسل / ووکامرس.',
        description: `${title} — آماده نمایش در کاتالوگ فروشگاه اینترنتی وروسایل.`,
        variants: [{ id: 'v-std', name: 'استاندارد', hex: '#334155' }],
        specs: [
          { label: 'کد کالا (SKU)', value: sku },
          { label: 'دسته‌بندی', value: subcatPart },
        ],
        featured: i < 4,
        isVerifiedFromSource: true,
        warranty: 'ضمانت اصالت و سلامت کالا',
      };
    })
    .filter((item): item is Product => item !== null);
}
