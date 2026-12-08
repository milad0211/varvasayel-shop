#!/usr/bin/env node
/**
 * Varvasayel (varvasayel.ir) — External Cloudflare-Bypass Daily Sync Runner (Node 20+)
 *
 * کاربرد:
 * در صورتی که آی‌پی هاست اشتراکی سی‌پنل هنگام ارتباط با `mihanstore.net` توسط Cloudflare مسدود شود،
 * این اسکریپت روزانه توسط GitHub Actions (`.github/workflows/daily-sync.yml`) اجرا شده و:
 * ۱. لیست کالاهای دارای `auto_sync = 1` و `source_url` را از `api/sync_webhook.php?action=list_targets` دریافت می‌کند.
 * ۲. صفحات محصولات مرجع را با هدرهای استاندارد مرورگر، تایم‌اوت ۱۵ ثانیه و مکث تصادفی ۲ تا ۳ ثانیه بررسی می‌کند.
 * ۳. قیمت (نرمال‌شده به عدد صحیح تومان با تبدیل ارقام فارسی/عربی) و وضعیت موجودی را با پارسر JSON-LD و سلکتورهای HTML استخراج می‌کند.
 * ۴. نتایج را با امضای رمزنگاری‌شده `HMAC-SHA256` و هدر `X-Cron-Secret` (`CRON_SECRET_KEY`) به `api/sync_webhook.php?action=apply_updates` ارسال می‌کند.
 */

import crypto from 'node:crypto';

const SITE_BASE_URL = (
  process.env.VARVASAYEL_SITE_URL || 'https://varvasayel.ir'
).replace(/\/+$/, '');

const CRON_SECRET_KEY =
  process.env.CRON_SECRET_KEY ||
  process.env.VARVASAYEL_CRON_SECRET ||
  '';

const BATCH_LIMIT = Number(process.env.SYNC_BATCH_LIMIT || 200);

/**
 * Easy-to-edit parser configuration matching PHP `MihanStoreParser::PARSER_CONFIG`
 */
export const MIHANSTORE_PARSER_CONFIG = {
  minValidToman: 15000,
  maxValidToman: 250000000,
  priceRegexPatterns: [
    /<meta[^>]+property=["'](?:product:price:amount|og:price:amount)["'][^>]+content=["']([0-9.,۰-۹٠-٩]+)["']/iu,
    /<meta[^>]+name=["']twitter:data1["'][^>]+content=["']([0-9.,۰-۹٠-٩]+)\s*(?:تومان|ریال)?["']/iu,
    /<ins[^>]*>[\s\S]*?<bdi[^>]*>\s*([0-9.,۰-۹٠-٩]+)\s*(?:<span|<\/bdi>|تومان|ریال)/iu,
    /class=["'][^"']*(?:product-price|final-price|price-value|ms-price|woocommerce-Price-amount)[^"']*["'][^>]*>\s*(?:<bdi[^>]*>)?\s*([0-9.,۰-۹٠-٩]{5,})/iu,
    /([0-9.,۰-۹٠-٩]{5,12})\s*(?:<span[^>]*>)?\s*تومان/iu,
  ],
  outOfStockMarkers: [
    'pic/unavailable.gif',
    'class="out-of-stock"',
    "class='out-of-stock'",
    'stock out-of-stock',
    'outofstock',
    'schema.org/OutOfStock',
    'ناموجود',
    'نا موجود',
    'نا‌موجود',
    'اتمام موجودی',
    'در حال حاضر موجود نیست',
    'توقف تولید',
  ],
  inStockMarkers: [
    'class="in-stock"',
    'stock in-stock',
    'instock',
    'schema.org/InStock',
    'افزودن به سبد خرید',
    'خرید آنلاین',
    'موجود در انبار',
  ],
};

/**
 * Converts Persian (۰-۹) and Arabic (٠-٩) digits to ASCII English digits and parses integer.
 * @param {string | number} raw
 * @returns {number}
 */
export function normalizePersianDigitsToInt(raw) {
  if (typeof raw === 'number') return Math.trunc(raw);
  const str = String(raw || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\.[0]{1,2}\b/g, '');
  const digits = str.replace(/[^0-9]/g, '');
  if (!digits || digits.length > 12) return 0;
  return Number.parseInt(digits, 10) || 0;
}

/**
 * Converts Rial (IRR) to Toman if currency is IRR/ریال.
 * @param {number} amount
 * @param {string} currencyHint
 * @returns {number}
 */
export function normalizeCurrencyToToman(amount, currencyHint = 'IRT') {
  if (amount <= 0) return 0;
  const upper = String(currencyHint || '').toUpperCase();
  if (upper === 'IRR' || upper.includes('ریال') || upper.includes('ريال')) {
    return Math.round(amount / 10);
  }
  return amount;
}

export function normalizeSupplierUrl(rawUrl) {
  return String(rawUrl || '')
    .trim()
    .replace(/^https?:\/\/www\.mihanstore\.net/i, 'https://mihanstore.net')
    .replace(/^http:\/\/mihanstore\.net/i, 'https://mihanstore.net');
}

function detectStrictOutOfStock(trimmed) {
  const availMeta =
    trimmed.match(/<meta[^>]+name=["']availability["'][^>]+content=["']([^"']+)["']/i) ||
    trimmed.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']availability["']/i);
  if (availMeta && availMeta[1]) {
    const val = availMeta[1].trim().toLowerCase();
    if (val === 'outofstock' || val === 'out_of_stock' || val === 'unavailable' || val === '0' || val === 'false') {
      return { definitive: true, inStock: false, signal: `meta:${val}` };
    }
    if (val === 'instock' || val === 'in_stock') {
      if (/pic\/unavailable\.gif/i.test(trimmed)) {
        return { definitive: true, inStock: false, signal: 'meta:instock+gif:unavailable' };
      }
      return { definitive: true, inStock: true, signal: `meta:${val}` };
    }
  }
  if (/pic\/unavailable\.gif/i.test(trimmed)) {
    return { definitive: true, inStock: false, signal: 'gif:unavailable' };
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('stock out-of-stock') ||
    lower.includes('class="out-of-stock"') ||
    lower.includes("class='out-of-stock'") ||
    lower.includes('schema.org/outofstock')
  ) {
    return { definitive: true, inStock: false, signal: 'html:out-of-stock' };
  }
  if (/وضعیت\s+محصول[^<]{0,40}نا[\s\u200c]*موجود|اتمام\s+موجودی|در\s+حال\s+حاضر\s+موجود\s+نیست/iu.test(trimmed)) {
    return { definitive: true, inStock: false, signal: 'text:out-of-stock' };
  }
  if (/pic\/available\.gif/i.test(trimmed)) {
    return { definitive: true, inStock: true, signal: 'gif:available' };
  }
  return { definitive: false, inStock: true, signal: 'default' };
}

/**
 * Modular MihanStore / WooCommerce HTML & JSON-LD Parser (Node.js implementation).
 * Checks authoritative stock markers (meta availability / pic/unavailable.gif) first,
 * then extracts price from JSON-LD or HTML selectors.
 * @param {string} html
 * @returns {{ ok: boolean, price_toman: number, in_stock: boolean, method: string, error?: string }}
 */
export function parseMihanStoreProductHtml(html) {
  const trimmed = String(html || '').trim();
  if (trimmed.length < 60) {
    return {
      ok: false,
      price_toman: 0,
      in_stock: false,
      method: 'none',
      error: 'محتوای HTML دریافتی خالی یا ناقص است.',
    };
  }

  const titleMatch = trimmed.match(/<title>([\s\S]*?)<\/title>/iu);
  const detectedTitle = titleMatch
    ? titleMatch[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    : '';

  if (
    trimmed.includes('متنوع ترین فروشگاه ایرانیان') &&
    !trimmed.includes('خرید پستی') &&
    !trimmed.includes('product-price') &&
    !trimmed.includes('<meta name="availability"')
  ) {
    return {
      ok: false,
      price_toman: 0,
      in_stock: true,
      detected_title: detectedTitle,
      method: 'mihan_homepage_redirect',
      error: 'شناسه محصول در میهن‌استور معتبر نیست (ریدایرکت به صفحه اصلی).',
    };
  }

  // 0. Always check authoritative out-of-stock / availability signals BEFORE trusting JSON-LD or add-to-cart buttons
  const stockCheck = detectStrictOutOfStock(trimmed);

  // 1. Check JSON-LD blocks first
  const jsonLdRegex =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/giu;
  let match;
  while ((match = jsonLdRegex.exec(trimmed)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const nodes = Array.isArray(parsed?.['@graph'])
        ? parsed['@graph']
        : Array.isArray(parsed)
        ? parsed
        : [parsed];

      for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const typeStr = String(node['@type'] || '');
        if (!typeStr.toLowerCase().includes('product') && !node.offers) {
          continue;
        }
        const offers = Array.isArray(node.offers)
          ? node.offers
          : node.offers
          ? [node.offers]
          : [];
        for (const offer of offers) {
          if (!offer || typeof offer !== 'object') continue;
          const rawPrice =
            offer.price ?? offer.lowPrice ?? offer.highPrice ?? '';
          const currency = String(offer.priceCurrency || 'IRT');
          const availability = String(offer.availability || '');
          const priceInt = normalizePersianDigitsToInt(String(rawPrice));
          const toman = normalizeCurrencyToToman(priceInt, currency);
          const jsonLdInStock = availability
            ? availability.toLowerCase().includes('instock') &&
              !availability.toLowerCase().includes('outofstock')
            : true;
          const finalInStock =
            stockCheck.definitive && !stockCheck.inStock ? false : jsonLdInStock;

          if (
            toman >= MIHANSTORE_PARSER_CONFIG.minValidToman &&
            toman <= MIHANSTORE_PARSER_CONFIG.maxValidToman
          ) {
            return {
              ok: true,
              price_toman: toman,
              in_stock: finalInStock,
              detected_title: detectedTitle,
              method: 'json_ld_schema',
            };
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD block and try next
    }
  }

  // 2. Fallback to HTML selectors using strict stock check
  const lowerHtml = trimmed.toLowerCase();
  let inStock = stockCheck.inStock;
  if (!stockCheck.definitive) {
    if (
      MIHANSTORE_PARSER_CONFIG.outOfStockMarkers.some((m) =>
        lowerHtml.includes(m.toLowerCase())
      )
    ) {
      inStock = false;
    }
  }

  const priceScanHtml = trimmed
    .replace(/<(?:strike|del)\b[^>]*>[\s\S]*?<\/(?:strike|del)>/giu, ' ')
    .replace(/<br\s*\/?>/giu, ' ');

  const isRial =
    trimmed.includes('woocommerce-Price-currencySymbol">ریال') ||
    trimmed.includes('priceCurrency" content="IRR"');

  for (let i = 0; i < MIHANSTORE_PARSER_CONFIG.priceRegexPatterns.length; i++) {
    const pattern = MIHANSTORE_PARSER_CONFIG.priceRegexPatterns[i];
    const m = priceScanHtml.match(pattern);
    if (m && m[1]) {
      const rawInt = normalizePersianDigitsToInt(m[1]);
      const toman = normalizeCurrencyToToman(rawInt, isRial ? 'IRR' : 'IRT');
      if (
        toman >= MIHANSTORE_PARSER_CONFIG.minValidToman &&
        toman <= MIHANSTORE_PARSER_CONFIG.maxValidToman
      ) {
        return {
          ok: true,
          price_toman: toman,
          in_stock: inStock,
          detected_title: detectedTitle,
          method: `html_selector_${i + 1}`,
        };
      }
    }
  }

  if (
    !inStock &&
    MIHANSTORE_PARSER_CONFIG.outOfStockMarkers.some((m) =>
      lowerHtml.includes(m.toLowerCase())
    )
  ) {
    return {
      ok: true,
      price_toman: 0,
      in_stock: false,
      detected_title: detectedTitle,
      method: 'html_out_of_stock_no_price',
    };
  }

  return {
    ok: false,
    price_toman: 0,
    in_stock: inStock,
    detected_title: detectedTitle,
    method: 'failed',
    error: 'قیمت معتبر در ساختار JSON-LD یا سلکتورهای HTML صفحه یافت نشد.',
  };
}

/**
 * Sleeps for a random interval between minMs and maxMs (default 2000ms - 3000ms).
 * @param {number} minMs
 * @param {number} maxMs
 */
function sleepRandom(minMs = 2000, maxMs = 3000) {
  const delay = Math.floor(minMs + Math.random() * (maxMs - minMs));
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Fetches a supplier product URL with realistic browser headers and 15s timeout.
 * @param {string} url
 */
async function fetchSupplierPage(rawUrl) {
  const url = normalizeSupplierUrl(rawUrl);
  const controller = new AbortController();
  let timer;
  try {
    const fetchWork = (async () => {
      const res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
          'Cache-Control': 'no-cache',
        },
      });
      const html = await res.text();
      return { res, html };
    })();
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('Request timeout after 15s'));
      }, 15000);
    });
    const { res, html } = await Promise.race([fetchWork, timeoutPromise]);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        html,
        error: `HTTP ${res.status}`,
      };
    }
    return { ok: true, status: res.status, html };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      html: '',
      error: err instanceof Error ? err.message : 'Network timeout/error',
    };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSupplierPageWithRetry(url, maxRetries = 2) {
  let lastResult = { ok: false, status: 0, html: '', error: 'Unknown error' };
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await sleepRandom(2500 * attempt, 4000 * attempt);
    }
    const res = await fetchSupplierPage(url);
    lastResult = res;
    if (res.ok) return res;
    const isRetryable = res.status === 0 || res.status === 429 || res.status >= 500;
    if (!isRetryable) break;
  }
  return lastResult;
}

async function runExternalSync() {
  if (!CRON_SECRET_KEY) {
    throw new Error(
      'Missing CRON_SECRET_KEY (or VARVASAYEL_CRON_SECRET) environment variable.'
    );
  }
  console.log(
    `[Varvasayel External Sync] Starting daily price & stock sync against ${SITE_BASE_URL}...`
  );

  const listUrl = `${SITE_BASE_URL}/api/sync_webhook.php?action=list_targets`;
  const listRes = await fetch(listUrl, {
    method: 'GET',
    headers: {
      'X-Cron-Secret': CRON_SECRET_KEY,
      Authorization: `Bearer ${CRON_SECRET_KEY}`,
      Accept: 'application/json',
    },
  });

  if (!listRes.ok) {
    throw new Error(
      `Failed to fetch target product list from ${listUrl} (HTTP ${listRes.status})`
    );
  }

  const listJson = await listRes.json();
  const products = Array.isArray(listJson.products)
    ? listJson.products.slice(0, BATCH_LIMIT)
    : [];

  console.log(
    `[Varvasayel External Sync] Fetched ${products.length} auto_sync products with source_url.`
  );

  const updates = [];

  for (let i = 0; i < products.length; i++) {
    const prod = products[i];
    const sourceUrl = normalizeSupplierUrl(prod.source_url);
    if (!sourceUrl.startsWith('http')) continue;

    if (i > 0) {
      await sleepRandom(2000, 3000);
    }

    const fetchResult = await fetchSupplierPageWithRetry(sourceUrl, 2);
    if (!fetchResult.ok) {
      updates.push({
        id: prod.id,
        source_url: sourceUrl,
        ok: false,
        price_toman: 0,
        in_stock: true,
        error: fetchResult.error || 'خطای شبکه در دریافت صفحه محصول مرجع',
      });
      continue;
    }

    const parsed = parseMihanStoreProductHtml(fetchResult.html);
    updates.push({
      id: prod.id,
      source_url: sourceUrl,
      ok: parsed.ok,
      price_toman: parsed.price_toman,
      in_stock: parsed.in_stock,
      detected_title: parsed.detected_title || '',
      method: parsed.method,
      error: parsed.error || '',
    });
  }

  const bodyStr = JSON.stringify({
    source: 'github_actions_cloudflare_fallback',
    ran_at: new Date().toISOString(),
    updates,
  });

  const hmacSignature = crypto
    .createHmac('sha256', CRON_SECRET_KEY)
    .update(bodyStr)
    .digest('hex');

  const pushUrl = `${SITE_BASE_URL}/api/sync_webhook.php?action=apply_updates`;
  const pushRes = await fetch(pushUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Cron-Secret': CRON_SECRET_KEY,
      'X-Webhook-Signature': `sha256=${hmacSignature}`,
    },
    body: bodyStr,
  });

  const pushJson = await pushRes.json().catch(() => null);
  if (!pushRes.ok || !pushJson?.ok) {
    throw new Error(
      `Webhook update push failed (HTTP ${pushRes.status}): ${JSON.stringify(
        pushJson
      )}`
    );
  }

  console.log(
    '[Varvasayel External Sync] Completed successfully:',
    JSON.stringify(pushJson.summary, null, 2)
  );
  if (Array.isArray(pushJson.details)) {
    const notable = pushJson.details.filter((d) => d && d.status !== 'unchanged');
    if (notable.length > 0) {
      console.log(
        `[Varvasayel External Sync] Notable changes (${notable.length}):`,
        JSON.stringify(notable.slice(0, 40), null, 2)
      );
    }
  }
}

// Run only if invoked directly via CLI (`node scripts/external-sync.mjs`)
const invokedScript = process.argv[1] || '';
if (invokedScript.endsWith('external-sync.mjs')) {
  runExternalSync().catch((err) => {
    console.error('[Varvasayel External Sync] Fatal Error:', err);
    process.exitCode = 1;
  });
}
