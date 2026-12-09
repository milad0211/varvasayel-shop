<?php
/**
 * Varvasayel (varvasayel.ir) — Automated Daily Price & Stock Synchronization Engine
 * Target Supplier: https://mihanstore.net/ (and compatible WooCommerce/MihanStore product URLs)
 *
 * نحوه اجرا:
 * ۱. از طریق cPanel Cron Job (محیط CLI):
 *    /usr/local/bin/php /home/xtkvcvhu/public_html/api/sync_mihanstore.php
 * ۲. از طریق درخواست HTTPS GET/POST محافظت‌شده با کلید `CRON_SECRET_KEY`:
 *    curl -H "X-Cron-Secret: <CRON_SECRET_KEY>" "https://varvasayel.ir/api/sync_mihanstore.php"
 *
 * گاردریل‌های ایمنی مالی (Financial Safety Guardrails):
 * - هرگز در صورت خطای پارس یا قیمت ۰/منفی/خالی، قیمت فعلی کالا را صفر یا حذف نمی‌کند.
 * - محافظ نوسان ±۲۵٪ (Anomaly Protection): اگر قیمت جدید مرجع بیش از ۲۵٪ نسبت به `source_price` قبلی تغییر کرده باشد،
 *   قیمت نهایی (`final_price`) تغییر نمی‌کند، بلکه `needs_review = 1` و `pending_source_price` ثبت شده و به مدیر هشدار داده می‌شود.
 * - در صورت ناموجود شدن کالا در سایت مرجع، `in_stock = 0` و `stock_qty = 0` می‌شود اما ردیف محصول هرگز حذف نمی‌شود تا لینک‌های سئو حفظ گردند.
 * - اعمال خودکار فرمول سود نقدی (`cash_margin_percent`) و گام رندسازی (`round_step`) برای تغییرات مجاز قیمت.
 * - ثبت گزارش کامل در جدول `sync_logs` و ارسال خلاصه فارسی به ربات تلگرام مدیر.
 */

declare(strict_types=1);

if (PHP_SAPI === 'cli') {
    @set_time_limit(0);
    @ini_set('memory_limit', '256M');
}

require_once __DIR__ . '/migrate_json_to_mysql.php';

/**
 * Modular HTML & JSON-LD Parser for MihanStore / WooCommerce Product Pages
 */
class MihanStoreParser
{
    /**
     * Easy-to-edit selector & pattern configuration block at the top of the class.
     * Supports JSON-LD Product Schema, OpenGraph product meta tags, and MihanStore/WooCommerce HTML selectors.
     */
    public const PARSER_CONFIG = [
        // 1. Minimum & maximum sane Toman thresholds to filter out phone numbers or broken numbers
        'min_valid_toman' => 15000,
        'max_valid_toman' => 250000000,

        // 2. Regex patterns for extracting price from HTML (ordered by priority after JSON-LD)
        'price_regex_patterns' => [
            // OpenGraph / Product Meta tags
            '/<meta[^>]+property=["\'](?:product:price:amount|og:price:amount)["\'][^>]+content=["\']([0-9.,۰-۹٠-٩]+)["\']/iu',
            '/<meta[^>]+name=["\']twitter:data1["\'][^>]+content=["\']([0-9.,۰-۹٠-٩]+)\s*(?:تومان|ریال)?["\']/iu',
            // WooCommerce / MihanStore active <ins> sale price block
            '/<ins[^>]*>.*?<bdi[^>]*>\s*([0-9.,۰-۹٠-٩]+)\s*(?:<span|<\/bdi>|تومان|ریال)/isu',
            // MihanStore dedicated price span / div classes
            '/class=["\'][^"\']*(?:product-price|final-price|price-value|ms-price|woocommerce-Price-amount)[^"\']*["\'][^>]*>\s*(?:<bdi[^>]*>)?\s*([0-9.,۰-۹٠-٩]{5,})/isu',
            // Generic Toman price pattern inside product summary container
            '/([0-9.,۰-۹٠-٩]{5,12})\s*(?:<span[^>]*>)?\s*تومان/iu',
        ],

        // 3. Explicit Out-of-Stock markers in HTML / CSS classes / Persian text
        'out_of_stock_markers' => [
            'pic/unavailable.gif',
            'class="out-of-stock"',
            'class=\'out-of-stock\'',
            'stock out-of-stock',
            'outofstock',
            'availability" href="http://schema.org/OutOfStock"',
            'availability" href="https://schema.org/OutOfStock"',
            'ناموجود',
            'نا موجود',
            'نا‌موجود',
            'اتمام موجودی',
            'در حال حاضر موجود نیست',
            'توقف تولید',
        ],

        // 4. Explicit In-Stock markers in HTML / Schema / Persian text
        'in_stock_markers' => [
            'class="in-stock"',
            'stock in-stock',
            'instock',
            'http://schema.org/InStock',
            'https://schema.org/InStock',
            'افزودن به سبد خرید',
            'خرید آنلاین',
            'موجود در انبار',
        ],
    ];

    /**
     * Converts Persian (۰-۹) and Arabic (٠-٩) digits to ASCII English digits (0-9)
     * and strips commas/thousands separators.
     */
    public static function normalizePersianDigitsToInt(string $raw): int
    {
        $persian = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
        $arabic  = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
        $english = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

        $converted = str_replace($persian, $english, $raw);
        $converted = str_replace($arabic, $english, $converted);

        // Remove decimal suffix if formatted like "629000.00"
        $converted = preg_replace('/\.[0]{1,2}\b/', '', $converted) ?? $converted;
        $digitsOnly = preg_replace('/[^0-9]/', '', $converted) ?? '';

        if ($digitsOnly === '' || strlen($digitsOnly) > 12) {
            return 0;
        }
        return (int)$digitsOnly;
    }

    /**
     * Normalizes extracted numeric price to Toman integer (converts Rial to Toman if currency is IRR/ریال).
     */
    public static function normalizeCurrencyToToman(int $amount, string $currencyHint = 'IRT'): int
    {
        if ($amount <= 0) {
            return 0;
        }
        $upperHint = strtoupper(trim($currencyHint));
        if ($upperHint === 'IRR' || strpos($currencyHint, 'ریال') !== false || strpos($currencyHint, 'ريال') !== false) {
            return (int)round($amount / 10);
        }
        return $amount;
    }

    /**
     * Normalizes supplier URLs (strips broken `www.` on mihanstore.net and enforces HTTPS).
     */
    public static function normalizeSupplierUrl(string $rawUrl): string
    {
        $u = trim($rawUrl);
        $u = preg_replace('/^https?:\/\/www\.mihanstore\.net/i', 'https://mihanstore.net', $u) ?? $u;
        $u = preg_replace('/^http:\/\/mihanstore\.net/i', 'https://mihanstore.net', $u) ?? $u;
        return $u;
    }

    /**
     * Authoritative stock status check (prioritizes <meta name="availability"> and MihanStore's pic/unavailable.gif).
     *
     * @return array{definitive: bool, in_stock: bool, signal: string}
     */
    public static function detectStrictStock(string $html): array
    {
        $hasUnavailableGif = (bool)preg_match('/pic\/unavailable\.gif/i', $html);

        $availVal = '';
        if (preg_match('/<meta[^>]+name=["\']availability["\'][^>]+content=["\']([^"\']+)["\']/i', $html, $m)) {
            $availVal = strtolower(trim((string)$m[1]));
        } elseif (preg_match('/<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']availability["\']/i', $html, $m)) {
            $availVal = strtolower(trim((string)$m[1]));
        }

        if ($availVal !== '') {
            if (in_array($availVal, ['outofstock', 'out_of_stock', 'unavailable', '0', 'false'], true)) {
                return ['definitive' => true, 'in_stock' => false, 'signal' => 'meta:' . $availVal];
            }
            if (in_array($availVal, ['instock', 'in_stock'], true)) {
                if ($hasUnavailableGif) {
                    return ['definitive' => true, 'in_stock' => false, 'signal' => 'meta:instock+gif:unavailable'];
                }
                return ['definitive' => true, 'in_stock' => true, 'signal' => 'meta:' . $availVal];
            }
        }

        if ($hasUnavailableGif) {
            return ['definitive' => true, 'in_stock' => false, 'signal' => 'gif:unavailable'];
        }

        if (
            stripos($html, 'stock out-of-stock') !== false ||
            stripos($html, 'class="out-of-stock"') !== false ||
            stripos($html, "class='out-of-stock'") !== false ||
            stripos($html, 'schema.org/OutOfStock') !== false
        ) {
            return ['definitive' => true, 'in_stock' => false, 'signal' => 'html:out-of-stock'];
        }

        if (preg_match('/وضعیت\s+محصول[^<]{0,40}نا[\s\x{200C}]*موجود|اتمام\s+موجودی|در\s+حال\s+حاضر\s+موجود\s+نیست/iu', $html)) {
            return ['definitive' => true, 'in_stock' => false, 'signal' => 'text:out-of-stock'];
        }

        if (preg_match('/pic\/available\.gif/i', $html)) {
            return ['definitive' => true, 'in_stock' => true, 'signal' => 'gif:available'];
        }

        return ['definitive' => false, 'in_stock' => true, 'signal' => 'default'];
    }

    /**
     * Parses HTML from a MihanStore / WooCommerce product page.
     * Checks JSON-LD Schema first, then falls back to configured HTML selectors.
     *
     * @return array{ok: bool, price_toman: int, in_stock: bool, method: string, error?: string}
     */
    public static function parseProductHtml(string $html): array
    {
        $trimmed = trim($html);
        if ($trimmed === '' || strlen($trimmed) < 60) {
            return [
                'ok' => false,
                'price_toman' => 0,
                'in_stock' => false,
                'detected_title' => '',
                'method' => 'none',
                'error' => 'محتوای HTML دریافتی خالی یا ناقص است (احتمال مسدودیت Cloudflare یا خطای شبکه).',
            ];
        }

        // Extract <title> for title similarity safety checks
        $detectedTitle = '';
        if (preg_match('/<title>(.*?)<\/title>/isu', $trimmed, $titleMatch)) {
            $detectedTitle = trim(preg_replace('/\s+/', ' ', strip_tags((string)$titleMatch[1])));
        }

        // Check for Cloudflare challenge / WAF block page
        if (
            stripos($trimmed, 'cf-browser-verification') !== false ||
            stripos($trimmed, 'Just a moment...') !== false ||
            stripos($trimmed, 'Attention Required! | Cloudflare') !== false
        ) {
            return [
                'ok' => false,
                'price_toman' => 0,
                'in_stock' => false,
                'detected_title' => $detectedTitle,
                'method' => 'cloudflare_blocked',
                'error' => 'درخواست توسط فایروال Cloudflare مسدود شد. از وب‌هوک GitHub Actions استفاده نمایید.',
            ];
        }

        // GUARDRAIL: Detect MihanStore redirect to homepage (invalid/non-existent product ID)
        if (
            stripos($trimmed, 'متنوع ترین فروشگاه ایرانیان') !== false &&
            stripos($trimmed, 'خرید پستی') === false &&
            stripos($trimmed, 'product-price') === false
        ) {
            return [
                'ok' => false,
                'price_toman' => 0,
                'in_stock' => true, // Keep stock true so we don't accidentally zero out catalog on broken ID
                'detected_title' => $detectedTitle,
                'method' => 'mihan_homepage_redirect',
                'error' => 'شناسه محصول در میهن‌استور معتبر نیست (ریدایرکت به صفحه اصلی فروشگاه).',
            ];
        }

        // STEP 0: Authoritative availability detection (never overridden by addcart.php or stale JSON-LD)
        $strictStock = self::detectStrictStock($trimmed);

        // STEP 1: Check JSON-LD (<script type="application/ld+json">) Schema first
        $jsonLdResult = self::extractFromJsonLd($trimmed);
        if ($jsonLdResult['ok'] && $jsonLdResult['price_toman'] >= self::PARSER_CONFIG['min_valid_toman']) {
            if ($strictStock['definitive'] && !$strictStock['in_stock']) {
                $jsonLdResult['in_stock'] = false;
            }
            $jsonLdResult['detected_title'] = $detectedTitle;
            return $jsonLdResult;
        }

        // STEP 2: Dedicated MihanStore stock & price detection
        $isMihanProduct = (stripos($trimmed, 'mihanstore.net') !== false)
            || (stripos($trimmed, 'میهن استور') !== false)
            || (stripos($trimmed, 'addcart.php') !== false)
            || (stripos($trimmed, 'class="product-price"') !== false);

        if ($strictStock['definitive']) {
            $detectedStock = $strictStock['in_stock'];
        } elseif ($isMihanProduct) {
            $hasExplicitOut = self::hasExplicitOutOfStockMarker($trimmed);
            $hasMihanBuyButton = preg_match('/(?:addcart\.php\?action=add&id=\d+|buy2\.gif)/i', $trimmed);
            $detectedStock = $hasExplicitOut ? false : (bool)$hasMihanBuyButton;
        } else {
            $detectedStock = self::detectHtmlStockStatus($trimmed);
        }

        // Strip struck-through old prices (<strike>...</strike>, <del>...</del>) and inline <br> before matching product-price spans
        $priceScanHtml = preg_replace('/<(?:strike|del)\b[^>]*>.*?<\/(?:strike|del)>/isu', ' ', $trimmed) ?? $trimmed;
        $priceScanHtml = preg_replace('/<br\s*\/?>/iu', ' ', $priceScanHtml) ?? $priceScanHtml;

        $currencyIsRial = (strpos($trimmed, 'woocommerce-Price-currencySymbol">ریال') !== false)
            || (strpos($trimmed, 'priceCurrency" content="IRR"') !== false);

        foreach (self::PARSER_CONFIG['price_regex_patterns'] as $idx => $pattern) {
            if (preg_match($pattern, $priceScanHtml, $matches) && !empty($matches[1])) {
                $rawInt = self::normalizePersianDigitsToInt((string)$matches[1]);
                $toman = self::normalizeCurrencyToToman($rawInt, $currencyIsRial ? 'IRR' : 'IRT');
                if (
                    $toman >= self::PARSER_CONFIG['min_valid_toman'] &&
                    $toman <= self::PARSER_CONFIG['max_valid_toman']
                ) {
                    return [
                        'ok' => true,
                        'price_toman' => $toman,
                        'in_stock' => $detectedStock,
                        'detected_title' => $detectedTitle,
                        'method' => 'html_selector_' . ($idx + 1),
                    ];
                }
            }
        }

        // If explicitly out-of-stock and price element was hidden by theme
        if (!$detectedStock && self::hasExplicitOutOfStockMarker($trimmed)) {
            return [
                'ok' => true,
                'price_toman' => 0, // Caller will preserve old price while setting in_stock = 0
                'in_stock' => false,
                'detected_title' => $detectedTitle,
                'method' => 'html_out_of_stock_no_price',
            ];
        }

        return [
            'ok' => false,
            'price_toman' => 0,
            'in_stock' => $detectedStock,
            'detected_title' => $detectedTitle,
            'method' => 'failed',
            'error' => 'قیمت معتبر در ساختار JSON-LD یا سلکتورهای HTML صفحه یافت نشد.',
        ];
    }

    /**
     * Extracts price and availability from JSON-LD structured data blocks.
     */
    private static function extractFromJsonLd(string $html): array
    {
        if (!preg_match_all('/<script[^>]+type=["\']application\/ld\+json["\'][^>]*>(.*?)<\/script>/isu', $html, $matches)) {
            return ['ok' => false, 'price_toman' => 0, 'in_stock' => true, 'method' => 'json_ld'];
        }

        foreach ($matches[1] as $rawJson) {
            $decoded = json_decode(trim((string)$rawJson), true);
            if (!is_array($decoded)) {
                continue;
            }
            $nodes = isset($decoded['@graph']) && is_array($decoded['@graph'])
                ? $decoded['@graph']
                : (isset($decoded[0]) ? $decoded : [$decoded]);

            foreach ($nodes as $node) {
                if (!is_array($node)) {
                    continue;
                }
                $type = (string)($node['@type'] ?? '');
                if (stripos($type, 'Product') === false && empty($node['offers'])) {
                    continue;
                }

                $offers = $node['offers'] ?? null;
                if (!is_array($offers)) {
                    continue;
                }
                // Handle AggregateOffer or array of Offers
                $offerList = isset($offers[0]) && is_array($offers[0]) ? $offers : [$offers];
                foreach ($offerList as $offer) {
                    if (!is_array($offer)) {
                        continue;
                    }
                    $rawPrice = (string)($offer['price'] ?? $offer['lowPrice'] ?? $offer['highPrice'] ?? '');
                    $currency = (string)($offer['priceCurrency'] ?? 'IRT');
                    $availability = (string)($offer['availability'] ?? '');

                    $priceInt = self::normalizePersianDigitsToInt($rawPrice);
                    $toman = self::normalizeCurrencyToToman($priceInt, $currency);

                    $inStock = true;
                    if ($availability !== '') {
                        $inStock = (stripos($availability, 'InStock') !== false)
                            && (stripos($availability, 'OutOfStock') === false);
                    }

                    if (
                        $toman >= self::PARSER_CONFIG['min_valid_toman'] &&
                        $toman <= self::PARSER_CONFIG['max_valid_toman']
                    ) {
                        return [
                            'ok' => true,
                            'price_toman' => $toman,
                            'in_stock' => $inStock,
                            'method' => 'json_ld_schema',
                        ];
                    }
                }
            }
        }

        return ['ok' => false, 'price_toman' => 0, 'in_stock' => true, 'method' => 'json_ld'];
    }

    private static function hasExplicitOutOfStockMarker(string $html): bool
    {
        foreach (self::PARSER_CONFIG['out_of_stock_markers'] as $marker) {
            if (stripos($html, $marker) !== false) {
                return true;
            }
        }
        return false;
    }

    private static function detectHtmlStockStatus(string $html): bool
    {
        // Scope stock status detection to the primary product summary container
        // so "افزودن به سبد خرید" in related products footer doesn't cause false-positive InStock
        $scopedHtml = $html;
        if (preg_match('/<div[^>]+class=["\'][^"\']*(?:summary|entry-summary|product-info|product-detail|single-product-main)[^"\']*["\'][^>]*>(.*?)<\/div>\s*(?:<div[^>]+class=["\'][^"\']*(?:woocommerce-tabs|related|upsells)|<\/main>)/isu', $html, $m)) {
            $scopedHtml = (string)$m[1];
        }

        // Check explicit out-of-stock class or schema first
        if (
            stripos($scopedHtml, 'stock out-of-stock') !== false ||
            stripos($scopedHtml, 'class="out-of-stock"') !== false ||
            stripos($html, 'schema.org/OutOfStock') !== false
        ) {
            return false;
        }
        if (self::hasExplicitOutOfStockMarker($scopedHtml)) {
            return false;
        }
        foreach (self::PARSER_CONFIG['in_stock_markers'] as $inMarker) {
            if (stripos($scopedHtml, $inMarker) !== false) {
                return true;
            }
        }
        return true;
    }
}

/**
 * Calculates final retail price using product's `cash_margin_percent`, `round_step`,
 * configurable `pricing_mode` ('markup' vs 'target_net_margin'), and `min_profit_toman` floor.
 */
function calculateVarvasayelFinalPrice(
    int $sourcePrice,
    float $marginPercent = 40.0,
    int $roundStep = 10000,
    string $pricingMode = 'markup',
    int $minProfitToman = 0
): int {
    $safeRoundStep = max(500, $roundStep);
    $safeMargin = max(5.0, min(150.0, $marginPercent > 0 ? $marginPercent : 40.0));

    if ($pricingMode === 'target_net_margin') {
        $rawWithMargin = $sourcePrice / (1.0 - ($safeMargin / 100.0));
    } else {
        $rawWithMargin = $sourcePrice * (1.0 + ($safeMargin / 100.0));
    }

    $withMinFloor = $minProfitToman > 0
        ? max($rawWithMargin, (float)($sourcePrice + $minProfitToman))
        : $rawWithMargin;
    return (int)(ceil($withMinFloor / $safeRoundStep) * $safeRoundStep);
}

/**
 * Polite cURL fetcher with realistic browser headers and 15-second timeout.
 *
 * @return array{ok: bool, status: int, html: string, error?: string}
 */
function fetchSupplierUrlPolitely(string $url): array
{
    $url = MihanStoreParser::normalizeSupplierUrl($url);
    if (!function_exists('curl_init')) {
        $ctx = stream_context_create([
            'http' => [
                'method' => 'GET',
                'timeout' => 15,
                'header' => "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36\r\n" .
                            "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8\r\n" .
                            "Accept-Language: fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7\r\n",
            ],
        ]);
        $html = @file_get_contents($url, false, $ctx);
        if ($html === false) {
            return ['ok' => false, 'status' => 0, 'html' => '', 'error' => 'خطا در اتصال HTTP به آدرس مرجع'];
        }
        return ['ok' => true, 'status' => 200, 'html' => (string)$html];
    }

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS      => 4,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_TIMEOUT        => 15,
        CURLOPT_ENCODING       => '', // Accept gzip/deflate/br
        CURLOPT_SSL_VERIFYPEER => false,
        CURLOPT_SSL_VERIFYHOST => 0,
        CURLOPT_HTTPHEADER     => [
            'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
            'Accept-Language: fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
            'Cache-Control: no-cache',
            'Pragma: no-cache',
            'Upgrade-Insecure-Requests: 1',
        ],
    ]);

    $body = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);

    if ($body === false || $status >= 400 || $status === 0) {
        return [
            'ok' => false,
            'status' => $status,
            'html' => is_string($body) ? $body : '',
            'error' => $err !== '' ? $err : ('کد وضعیت HTTP نامعتبر: ' . $status),
        ];
    }

    return ['ok' => true, 'status' => $status, 'html' => (string)$body];
}

/**
 * Applies strict financial guardrails to a single product row given a newly detected price & stock status.
 * Shared between direct cURL sync (`sync_mihanstore.php`) and webhook push (`sync_webhook.php`).
 *
 * @return array{status: string, message: string, old_source_price: int, new_source_price: int, old_final_price: int, new_final_price: int, in_stock: int}
 */
function applyProductSyncWithFinancialGuardrails(
    PDO $pdo,
    array $productRow,
    int $detectedPriceToman,
    bool $detectedInStock,
    bool $parseSucceeded,
    string $parseError = '',
    string $detectedTitle = ''
): array {
    $productId = (string)$productRow['id'];
    $title = (string)$productRow['title'];
    $oldSourcePrice = (int)($productRow['source_price'] ?? 0);
    $oldFinalPrice = (int)($productRow['final_price'] ?? 0);
    $oldStockQty = (int)($productRow['stock_qty'] ?? 0);
    $oldInStock = (int)($productRow['in_stock'] ?? 1);
    $marginPercent = (float)($productRow['cash_margin_percent'] ?? 40.0);
    if ($marginPercent <= 0) {
        $marginPercent = 40.0;
    }
    $roundStep = max(500, (int)($productRow['round_step'] ?? 10000));

    // GUARDRAIL 0: Title Similarity Check — prevent ID mismatches from corrupting price/stock
    if ($detectedTitle !== '' && $parseSucceeded) {
        $normFa = static function (string $txt): string {
            $txt = str_replace(['ي', 'ك', 'ة', "\u{200C}", "\u{200F}"], ['ی', 'ک', 'ه', ' ', ' '], mb_strtolower($txt, 'UTF-8'));
            return preg_replace('/[^\p{Arabic}\p{Latin}0-9\s]/u', ' ', $txt) ?? $txt;
        };
        $cleanOur = $normFa($title);
        $cleanPage = $normFa($detectedTitle);
        $ourWords = array_filter(explode(' ', $cleanOur), fn($w) => mb_strlen($w, 'UTF-8') >= 3 && !in_array($w, ['مدل', 'طرح', 'اورجینال', 'بسته', 'فروش', 'ویژه', 'جدید', 'اصلی']));
        $pageWords = array_filter(explode(' ', $cleanPage), fn($w) => mb_strlen($w, 'UTF-8') >= 3 && !in_array($w, ['میهن', 'استور', 'خرید', 'پستی', 'فروشگاه', 'ایران', 'اینترنتی']));
        $overlap = array_intersect($ourWords, $pageWords);
        if (count($ourWords) > 0 && count($overlap) === 0) {
            $stmt = $pdo->prepare("UPDATE products SET needs_review = 1 WHERE id = :id");
            $stmt->execute([':id' => $productId]);
            return [
                'status'           => 'title_mismatch',
                'product_id'       => $productId,
                'title'            => $title,
                'message'          => "عدم تطابق عنوان کالا با صفحه مرجع («{$detectedTitle}»)؛ جهت حفظ ایمنی فروشگاه، قیمت و موجودی تغییر نکرد و کالا برای بررسی مدیر علامت‌گذاری شد.",
                'old_source_price' => $oldSourcePrice,
                'new_source_price' => $oldSourcePrice,
                'old_final_price'  => $oldFinalPrice,
                'new_final_price'  => $oldFinalPrice,
                'in_stock'         => $oldInStock,
            ];
        }
    }

    // GUARDRAIL 1: Never set a product price to 0, negative, or null if parsing fails
    if (!$parseSucceeded) {
        return [
            'status' => 'parse_error',
            'product_id' => $productId,
            'title' => $title,
            'message' => $parseError ?: 'خطا در استخراج قیمت از صفحه مرجع؛ قیمت قبلی حفظ شد.',
            'old_source_price' => $oldSourcePrice,
            'new_source_price' => $oldSourcePrice,
            'old_final_price' => $oldFinalPrice,
            'new_final_price' => $oldFinalPrice,
            'in_stock' => $oldInStock,
        ];
    }

    // GUARDRAIL 2: Out-of-Stock Handling — set in_stock = 0 and stock_qty = 0, clear stale review flags, NEVER delete the row
    if (!$detectedInStock) {
        $wasInStock = ($oldInStock === 1 || $oldStockQty > 0);
        $stmt = $pdo->prepare("
            UPDATE products
            SET in_stock = 0,
                stock_qty = 0,
                needs_review = 0,
                pending_source_price = NULL,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
        ");
        $stmt->execute([':id' => $productId]);

        return [
            'status'           => $wasInStock ? 'out_of_stock' : 'unchanged_oos',
            'product_id'       => $productId,
            'title'            => $title,
            'message'          => $wasInStock
                ? 'کالا در سایت مرجع ناموجود شد؛ موجودی صفر شد و لینک سئو حفظ گردید.'
                : 'کالا همچنان در سایت مرجع ناموجود است.',
            'old_source_price' => $oldSourcePrice,
            'new_source_price' => $oldSourcePrice,
            'old_final_price'  => $oldFinalPrice,
            'new_final_price'  => $oldFinalPrice,
            'old_in_stock'     => $wasInStock ? 1 : 0,
            'in_stock'         => 0,
            'stock_changed'    => $wasInStock,
        ];
    }

    // GUARDRAIL 1B: If detected in-stock but price is <= 0, keep old price and log parse error
    if ($detectedPriceToman <= 0) {
        return [
            'status' => 'parse_error',
            'product_id' => $productId,
            'title' => $title,
            'message' => 'قیمت استخراج‌شده صفر یا نامعتبر بود؛ قیمت فعلی بدون تغییر حفظ شد.',
            'old_source_price' => $oldSourcePrice,
            'new_source_price' => $oldSourcePrice,
            'old_final_price' => $oldFinalPrice,
            'new_final_price' => $oldFinalPrice,
            'in_stock' => $oldInStock,
        ];
    }

    // GUARDRAIL 3: Asymmetric Anomaly Protection (drop > 25% OR jump > 45% from previous source_price)
    // Allows normal supplier price increases up to +45% to apply automatically so 40% profit margin is never eroded,
    // while strictly blocking sudden drops > 25% (typo protection) or absurd > 45% spikes for 1-click admin review.
    if ($oldSourcePrice > 0) {
        $signedRatio = ($detectedPriceToman - $oldSourcePrice) / (float)$oldSourcePrice;
        $isAbnormalDrop = ($signedRatio < -0.25);
        $isAbnormalJump = ($signedRatio > 0.45);
        if ($isAbnormalDrop || $isAbnormalJump) {
            $pctStr = round(abs($signedRatio) * 100, 1);
            $dirLabel = $isAbnormalDrop ? 'کاهش > ۲۵٪' : 'افزایش > ۴۵٪';
            $stmt = $pdo->prepare("
                UPDATE products
                SET needs_review = 1,
                    pending_source_price = :pending_price,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :id
            ");
            $stmt->execute([
                ':pending_price' => $detectedPriceToman,
                ':id' => $productId,
            ]);

            return [
                'status' => 'flagged_anomaly',
                'product_id' => $productId,
                'title' => $title,
                'change_percent' => $pctStr,
                'message' => "نوسان غیرمتعارف ({$pctStr}٪ — {$dirLabel}): قیمت مرجع جدید ({$detectedPriceToman}) در انتظار بررسی مدیر ثبت شد و قیمت فروش تغییر نکرد.",
                'old_source_price' => $oldSourcePrice,
                'new_source_price' => $detectedPriceToman,
                'old_final_price' => $oldFinalPrice,
                'new_final_price' => $oldFinalPrice,
                'in_stock' => $oldInStock,
            ];
        }
    }

    // GUARDRAIL 4: Valid price update — strictly enforce exact cash_margin_percent (40%) & round_step (10,000 Toman)
    // Intentionally ignores legacy min_profit_toman=150000 in older api/config.php so 40% formula is always exact.
    $activeCfg = isset($GLOBALS['appConfig']) && is_array($GLOBALS['appConfig'])
        ? $GLOBALS['appConfig']
        : loadVarvasayelAppConfig();
    $pricingMode = (string)($activeCfg['commerce']['pricing_mode'] ?? 'markup');
    $minProfitToman = 0;
    $newFinalPrice = calculateVarvasayelFinalPrice(
        $detectedPriceToman,
        $marginPercent,
        $roundStep,
        $pricingMode,
        $minProfitToman
    );
    $newStockQty = $oldStockQty > 0 ? $oldStockQty : 12;

    $wasOutOfStock = ($oldInStock === 0 || $oldStockQty <= 0);
    $priceChanged = ($detectedPriceToman !== $oldSourcePrice) || ($newFinalPrice !== $oldFinalPrice);
    $didChange = $priceChanged || $wasOutOfStock;

    $stmt = $pdo->prepare("
        UPDATE products
        SET source_price = :source_price,
            pending_source_price = NULL,
            final_price = :final_price,
            in_stock = 1,
            stock_qty = :stock_qty,
            needs_review = 0,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = :id
    ");
    $stmt->execute([
        ':source_price' => $detectedPriceToman,
        ':final_price' => $newFinalPrice,
        ':stock_qty' => $newStockQty,
        ':id' => $productId,
    ]);

    $msgParts = [];
    if ($wasOutOfStock) {
        $msgParts[] = 'کالا مجدداً در مرجع موجود شد';
    }
    if ($priceChanged) {
        $msgParts[] = "قیمت خرید از {$oldSourcePrice} به {$detectedPriceToman} و قیمت فروش با سود {$marginPercent}٪ به {$newFinalPrice} تومان بروزرسانی شد";
    }

    return [
        'status'           => $didChange ? 'updated' : 'unchanged',
        'product_id'       => $productId,
        'title'            => $title,
        'message'          => !empty($msgParts)
            ? implode(' · ', $msgParts) . '.'
            : 'قیمت و موجودی کالا با مرجع یکسان است.',
        'old_source_price' => $oldSourcePrice,
        'new_source_price' => $detectedPriceToman,
        'old_final_price'  => $oldFinalPrice,
        'new_final_price'  => $newFinalPrice,
        'old_in_stock'     => $wasOutOfStock ? 0 : 1,
        'in_stock'         => 1,
        'restocked'        => $wasOutOfStock,
        'stock_changed'    => $wasOutOfStock,
    ];
}

/**
 * Records the sync execution in `sync_logs` MySQL table and sends a clean Persian summary via Telegram Bot API.
 */
function recordSyncLogAndSendTelegramAlert(
    PDO $pdo,
    array $appConfig,
    int $checkedCount,
    int $updatedCount,
    int $outOfStockCount,
    int $flaggedCount,
    int $errorCount,
    array $details,
    string $triggerMode = 'cron'
): int {
    // Prioritize all changed/alerted items first so no change is ever truncated, keeping up to 150 compact entries
    $priorityOrder = [
        'out_of_stock'    => 1,
        'updated'         => 2,
        'force_updated'   => 2,
        'flagged_anomaly' => 3,
        'title_mismatch'  => 3,
        'parse_error'     => 4,
        'unchanged_oos'   => 5,
        'unchanged'       => 6,
    ];
    usort($details, static function ($a, $b) use ($priorityOrder): int {
        $sa = is_array($a) ? (string)($a['status'] ?? 'unchanged') : 'unchanged';
        $sb = is_array($b) ? (string)($b['status'] ?? 'unchanged') : 'unchanged';
        return ($priorityOrder[$sa] ?? 9) <=> ($priorityOrder[$sb] ?? 9);
    });

    $compactItems = [];
    foreach (array_slice($details, 0, 150) as $it) {
        if (!is_array($it)) continue;
        $compactItems[] = [
            'product_id'       => (string)($it['product_id'] ?? $it['id'] ?? ''),
            'title'            => mb_substr((string)($it['title'] ?? ''), 0, 120),
            'status'           => (string)($it['status'] ?? 'unchanged'),
            'old_source_price' => (int)($it['old_source_price'] ?? 0),
            'new_source_price' => (int)($it['new_source_price'] ?? 0),
            'old_final_price'  => (int)($it['old_final_price'] ?? 0),
            'new_final_price'  => (int)($it['new_final_price'] ?? 0),
            'old_in_stock'     => isset($it['old_in_stock']) ? (int)$it['old_in_stock'] : null,
            'in_stock'         => isset($it['in_stock']) ? (int)$it['in_stock'] : 1,
            'restocked'        => !empty($it['restocked']),
            'stock_changed'    => !empty($it['stock_changed']),
            'message'          => mb_substr((string)($it['message'] ?? ''), 0, 220),
        ];
    }

    $detailsPayload = json_encode([
        'trigger_mode'       => $triggerMode,
        'out_of_stock_count' => $outOfStockCount,
        'items'              => $compactItems,
    ], JSON_UNESCAPED_UNICODE);

    $stmt = $pdo->prepare("
        INSERT INTO sync_logs (checked_count, updated_count, flagged_count, error_count, details_json)
        VALUES (:checked, :updated, :flagged, :errors, :details)
    ");
    $stmt->execute([
        ':checked' => $checkedCount,
        ':updated' => $updatedCount,
        ':flagged' => $flaggedCount,
        ':errors' => $errorCount,
        ':details' => $detailsPayload ?: '{}',
    ]);
    $logId = (int)$pdo->lastInsertId();

    // Update last_sync_report in settings table for Admin Dashboard visibility
    $summaryReport = [
        'id' => $logId,
        'ranAt' => date('c'),
        'triggerMode' => $triggerMode,
        'checkedCount' => $checkedCount,
        'updatedCount' => $updatedCount,
        'outOfStockCount' => $outOfStockCount,
        'flaggedCount' => $flaggedCount,
        'errorCount' => $errorCount,
    ];
    try {
        $driver = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'mysql') {
            $upStmt = $pdo->prepare("
                INSERT INTO settings (setting_key, setting_value)
                VALUES ('last_mihanstore_sync', :val)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = CURRENT_TIMESTAMP
            ");
        } else {
            $upStmt = $pdo->prepare("
                INSERT INTO settings (setting_key, setting_value)
                VALUES ('last_mihanstore_sync', :val)
                ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP
            ");
        }
        $upStmt->execute([':val' => json_encode($summaryReport, JSON_UNESCAPED_UNICODE)]);
    } catch (Throwable $e) {
        // Ignore settings update error
    }

    // Send Persian summary to Admin via Telegram Bot API if configured in api/config.php
    $tg = $appConfig['telegram'] ?? [];
    $botToken = trim((string)($tg['bot_token'] ?? ''));
    $chatId = trim((string)($tg['chat_id'] ?? ''));
    if ($botToken !== '' && $chatId !== '') {
        $text = "🔄 *گزارش همگام‌سازی خودکار قیمت و موجودی وروسایل*\n"
              . "━━━━━━━━━━━━━━\n"
              . "📡 منبع: `mihanstore.net` ({$triggerMode})\n"
              . "📦 کل کالاهای بررسی‌شده: *{$checkedCount}* کالا\n"
              . "✅ قیمت‌های بروزرسانی‌شده: *{$updatedCount}* کالا\n"
              . "🚫 کالاهای ناموجودشده: *{$outOfStockCount}* کالا\n"
              . "⚠️ نوسان بیش از ۲۵٪ (نیازمند بررسی): *{$flaggedCount}* کالا\n"
              . "❌ خطای استخراج/شبکه: *{$errorCount}* مورد\n"
              . "🕒 زمان اجرا: `" . date('Y-m-d H:i:s') . "`";

        if (function_exists('curl_init')) {
            $ch = curl_init("https://api.telegram.org/bot{$botToken}/sendMessage");
            curl_setopt_array($ch, [
                CURLOPT_POST           => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT        => 6,
                CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
                CURLOPT_POSTFIELDS     => json_encode([
                    'chat_id'    => $chatId,
                    'text'       => $text,
                    'parse_mode' => 'Markdown',
                ], JSON_UNESCAPED_UNICODE),
            ]);
            @curl_exec($ch);
            curl_close($ch);
        }
    }

    return $logId;
}

/**
 * Resolves all accepted CRON_SECRET_KEY values (api/config.php + optional CI-deployed api/cron_secrets.php).
 *
 * @return string[]
 */
function resolveAcceptedCronSecrets(array $appConfig): array
{
    $secrets = [];
    $cfgSecret = trim((string)($appConfig['security']['CRON_SECRET_KEY'] ?? ''));
    if ($cfgSecret !== '') {
        $secrets[] = $cfgSecret;
    }
    $cronSecretsFile = __DIR__ . '/cron_secrets.php';
    if (is_file($cronSecretsFile)) {
        $loaded = @include $cronSecretsFile;
        if (is_array($loaded)) {
            $ciSecret = trim((string)($loaded['CRON_SECRET_KEY'] ?? ''));
            if ($ciSecret !== '' && !in_array($ciSecret, $secrets, true)) {
                $secrets[] = $ciSecret;
            }
        }
    }
    $envSecret = trim((string)(getenv('VRV_CRON_SECRET_KEY') ?: getenv('CRON_SECRET_KEY') ?: ''));
    if ($envSecret !== '' && !in_array($envSecret, $secrets, true)) {
        $secrets[] = $envSecret;
    }
    return $secrets;
}

/**
 * Verifies CLI execution OR valid CRON_SECRET_KEY in HTTP request.
 */
function verifyCronOrCliAuthorization(array $appConfig): bool
{
    if (PHP_SAPI === 'cli') {
        return true;
    }
    $expectedSecrets = resolveAcceptedCronSecrets($appConfig);
    if (empty($expectedSecrets)) {
        return false;
    }

    $provided = trim((string)($_SERVER['HTTP_X_CRON_SECRET'] ?? ''));
    if ($provided === '') {
        $authHeader = trim((string)($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));
        if (stripos($authHeader, 'Bearer ') === 0) {
            $provided = trim(substr($authHeader, 7));
        }
    }
    if ($provided === '' && isset($_GET['secret'])) {
        $provided = trim((string)$_GET['secret']);
    }
    if ($provided === '' && isset($_POST['secret'])) {
        $provided = trim((string)$_POST['secret']);
    }

    if ($provided === '') {
        return false;
    }
    foreach ($expectedSecrets as $secret) {
        if (hash_equals($secret, $provided)) {
            return true;
        }
    }
    return false;
}

// ============================================================================
// Direct Execution Entry Point (CLI Cron Job or Authenticated HTTPS Request)
// ============================================================================
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'sync_mihanstore.php') {
    $appConfig = loadVarvasayelAppConfig();

    if (!verifyCronOrCliAuthorization($appConfig)) {
        http_response_code(403);
        echo json_encode([
            'ok' => false,
            'error' => 'دسترسی غیرمجاز: اجرای همگام‌سازی نیازمند کلید امنیتی CRON_SECRET_KEY یا اجرای CLI است.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {
        $conn = connectVarvasayelPdo($appConfig);
        /** @var PDO $pdo */
        $pdo = $conn['pdo'];
        $driver = (string)$conn['driver'];
        ensureVarvasayelNormalizedSchema($pdo, $driver);

        // If products table is empty, run initial idempotent migration from JSON first
        $countCheck = (int)$pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
        if ($countCheck === 0) {
            runIdempotentJsonToMysqlMigration($pdo, $driver, loadVarvasayelLegacyJsonState());
        }

        // Optional limit parameter for quick HTTP dry-run/batch testing (default: all auto_sync products with source_url)
        $batchLimit = isset($_GET['limit']) ? max(1, min(200, (int)$_GET['limit'])) : 200;
        $dryRunHtml = isset($_POST['test_html']) ? (string)$_POST['test_html'] : '';

        $stmt = $pdo->prepare("
            SELECT id, sku, slug, title, source_url, source_price, pending_source_price,
                   cash_margin_percent, round_step, final_price, stock_qty, in_stock,
                   auto_sync, needs_review
            FROM products
            WHERE auto_sync = 1
              AND source_url IS NOT NULL
              AND TRIM(source_url) != ''
              AND LOWER(TRIM(source_url)) NOT IN (
                  'https://mihanstore.net',
                  'https://mihanstore.net/',
                  'http://mihanstore.net',
                  'http://mihanstore.net/',
                  'https://www.mihanstore.net',
                  'https://www.mihanstore.net/'
              )
              AND LOWER(TRIM(source_url)) LIKE 'http%://%/%'
            ORDER BY updated_at ASC
            LIMIT :lim
        ");
        $stmt->bindValue(':lim', $batchLimit, PDO::PARAM_INT);
        $stmt->execute();
        $products = $stmt->fetchAll();

        $checkedCount = 0;
        $updatedCount = 0;
        $outOfStockCount = 0;
        $flaggedCount = 0;
        $errorCount = 0;
        $details = [];

        foreach ($products as $idx => $prod) {
            if ((int)($prod['auto_sync'] ?? 0) !== 1) {
                continue;
            }
            $sourceUrl = trim((string)($prod['source_url'] ?? ''));
            $normLower = strtolower(rtrim($sourceUrl, '/'));
            if (
                $sourceUrl === ''
                || preg_match('/^https?:\/\/[^\/]+\/.+/i', $sourceUrl) !== 1
                || $normLower === 'https://mihanstore.net'
                || $normLower === 'http://mihanstore.net'
            ) {
                continue;
            }

            // Skip invalid non-numeric MihanStore URLs (e.g., id=sup-1001 or id=src-2001) and flag for admin review
            if (preg_match('/mihanstore\.net\/product\.php\?id=([^&]+)/i', $sourceUrl, $idMatch)) {
                if (!preg_match('/^\d+$/', (string)$idMatch[1])) {
                    $flagStmt = $pdo->prepare("UPDATE products SET needs_review = 1, auto_sync = 0 WHERE id = :id");
                    $flagStmt->execute([':id' => (string)$prod['id']]);
                    $flaggedCount++;
                    $details[] = [
                        'status'           => 'invalid_source_url_flagged',
                        'product_id'       => (string)$prod['id'],
                        'title'            => (string)$prod['title'],
                        'message'          => 'شناسه محصول در لینک میهن‌استور عددی نیست (' . $idMatch[1] . ')؛ همگام‌سازی خودکار غیرفعال و برای اصلاح لینک علامت‌گذاری شد.',
                        'old_source_price' => (int)($prod['source_price'] ?? 0),
                        'new_source_price' => (int)($prod['source_price'] ?? 0),
                        'old_final_price'  => (int)($prod['final_price'] ?? 0),
                        'new_final_price'  => (int)($prod['final_price'] ?? 0),
                        'in_stock'         => (int)($prod['in_stock'] ?? 1),
                    ];
                    continue;
                }
            }

            // Polite 2-3 second random delay between live requests to avoid IP blocking
            if ($idx > 0 && $dryRunHtml === '') {
                $delayMicros = random_int(2000000, 3000000); // 2.0s to 3.0s
                usleep($delayMicros);
            }

            $checkedCount++;

            if ($dryRunHtml !== '') {
                $fetchRes = ['ok' => true, 'status' => 200, 'html' => $dryRunHtml];
            } else {
                $fetchRes = fetchSupplierUrlPolitely($sourceUrl);
            }

            if (!$fetchRes['ok']) {
                $errorCount++;
                $resItem = applyProductSyncWithFinancialGuardrails(
                    $pdo,
                    $prod,
                    0,
                    true,
                    false,
                    (string)($fetchRes['error'] ?? 'خطای شبکه در دریافت صفحه مرجع')
                );
                $details[] = $resItem;
                continue;
            }

            $parsed = MihanStoreParser::parseProductHtml($fetchRes['html']);
            $resItem = applyProductSyncWithFinancialGuardrails(
                $pdo,
                $prod,
                (int)$parsed['price_toman'],
                (bool)$parsed['in_stock'],
                (bool)$parsed['ok'],
                (string)($parsed['error'] ?? ''),
                (string)($parsed['detected_title'] ?? '')
            );
            $resItem['parse_method'] = $parsed['method'];

            if ($resItem['status'] === 'updated') {
                $updatedCount++;
            } elseif ($resItem['status'] === 'out_of_stock') {
                $outOfStockCount++;
            } elseif ($resItem['status'] === 'flagged_anomaly') {
                $flaggedCount++;
            } elseif ($resItem['status'] === 'parse_error') {
                $errorCount++;
            }

            $details[] = $resItem;
        }

        $triggerMode = PHP_SAPI === 'cli' ? 'cpanel_cli_cron' : 'https_cron';
        $logId = recordSyncLogAndSendTelegramAlert(
            $pdo,
            $appConfig,
            $checkedCount,
            $updatedCount,
            $outOfStockCount,
            $flaggedCount,
            $errorCount,
            $details,
            $triggerMode
        );

        echo json_encode([
            'ok' => true,
            'log_id' => $logId,
            'trigger_mode' => $triggerMode,
            'summary' => [
                'checked_count' => $checkedCount,
                'updated_count' => $updatedCount,
                'out_of_stock_count' => $outOfStockCount,
                'flagged_count' => $flaggedCount,
                'error_count' => $errorCount,
            ],
            'details' => $details,
            'ran_at' => date('c'),
        ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode([
            'ok' => false,
            'error' => 'خطا در اجرای موتور همگام‌سازی میهن‌استور: ' . $e->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
    }
}
