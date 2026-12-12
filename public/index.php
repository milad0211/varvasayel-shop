<?php
/**
 * Varvasayel (varvasayel.ir) — Full Server-Side SEO, Crawlable HTML, Canonical, OpenGraph & JSON-LD Layer v5.5
 * Covers:
 *  - Homepage (WebSite + SearchAction + OnlineStore + ItemList + FAQPage + crawlable internal links)
 *  - Categories (/shop, /shop/{cat}, /category/{cat} -> canonical /shop/{cat} + CollectionPage + ItemList + BreadcrumbList)
 *  - Products (Product + Offer + priceValidUntil + OfferShippingDetails + MerchantReturnPolicy + BreadcrumbList)
 *  - All 16+ Blog Posts (zero 404s for sitemap.xml + BlogPosting with datePublished/author/publisher)
 *  - Static & FAQ Pages (FAQPage JSON-LD on /faq)
 *  - Proper HTTP 404 on unknown routes (prevents Soft-404 in Google Search Console)
 *  - Strict noindex, nofollow on private/transactional routes (/admin, /login, /register, /account, /cart, /checkout)
 */
declare(strict_types=1);
@ini_set('display_errors', '0');
error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);

require_once __DIR__ . '/api/migrate_json_to_mysql.php';

$baseUrl = 'https://varvasayel.ir';
$defaultLogo = $baseUrl . '/assets/images/varvasayel_luxury_logo_1795549406078.jpg';

$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$cleanPath = '/' . trim($requestPath, '/');
if ($cleanPath !== '/') {
    $cleanPath = rtrim($cleanPath, '/');
}

// Direct Google Search Console Verification Handler
if ($cleanPath === '/googleca2e5a7ff8ea3ab9.html' || preg_match('/^\/(google[a-f0-9]+\.html)$/i', $cleanPath)) {
    header('Content-Type: text/html; charset=utf-8');
    echo 'google-site-verification: ' . ltrim($cleanPath, '/');
    exit;
}

$html = @file_get_contents(__DIR__ . '/index.html');
if ($html === false) {
    $html = @file_get_contents(dirname(__DIR__) . '/index.html');
}
if ($html === false) {
    http_response_code(500);
    echo 'فایل index.html در ریشه هاست یافت نشد.';
    exit;
}

// 1. Remove heavy jszip preload (95KB) on public storefront pages to speed up LCP
if (strpos($cleanPath, '/admin') !== 0) {
    $html = preg_replace('/<link[^>]+href=["\'][^"\']*jszip[^"\']*["\'][^>]*>\s*/i', '', $html) ?? $html;
}

$appConfig = loadVarvasayelAppConfig();
$esc = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES, 'UTF-8');

$buildProductSlug = static function (string $title): string {
    $lower = function_exists('mb_strtolower') ? mb_strtolower(trim($title), 'UTF-8') : strtolower(trim($title));
    $slug = preg_replace('/[\s_،,؛;٫\/\\|()+×*!؟?«»"\']+/u', '-', $lower) ?? $lower;
    $slug = preg_replace('/-+/u', '-', $slug) ?? $slug;
    return trim($slug, '-');
};

$resolveAbsoluteImage = static function (string $rawImg) use ($baseUrl, $defaultLogo): string {
    $raw = trim($rawImg);
    if ($raw === '' || strpos($raw, 'visual:') === 0) {
        return $defaultLogo;
    }
    if (strpos($raw, 'http://') === 0 || strpos($raw, 'https://') === 0) {
        return $raw;
    }
    return $baseUrl . '/' . ltrim($raw, '/');
};

$meta = [
    'title'        => 'وروسایل | فروشگاه اینترنتی لوازم کاربردی خانه، دیجیتال، اکسسوری و خودرو',
    'description'  => 'فروشگاه اینترنتی وروسایل (Varvasayel)؛ خرید آنلاین لوازم کاربردی خانه و آشپزخانه، گجت دیجیتال، سلامت شخصی، پوشاک و لوازم خودرو با ضمانت اصالت، تسویه امن شاپرک و ارسال سریع.',
    'canonical'    => $baseUrl . ($cleanPath === '/' ? '/' : $cleanPath),
    'robots'       => 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
    'og_type'      => 'website',
    'og_image'     => $defaultLogo,
    'extra_meta'   => '',
    'json_ld'      => null,
    'noscript_seo' => '',
];

$categories = [
    'all'            => ['همه محصولات فروشگاه وروسایل', 'مشاهده و خرید آنلاین تمامی کالاهای کاربردی خانه، دیجیتال، سلامت و خودرو در فروشگاه اینترنتی وروسایل با ارسال سریع به سراسر ایران.'],
    'home_living'    => ['لوازم خانه و آشپزخانه', 'خرید آنلاین لوازم کاربردی خانه و آشپزخانه، نظافت هوشمند و ابزار منزل با ضمانت سلامت فیزیکی در وروسایل.'],
    'digital'        => ['لوازم دیجیتال و گجت هوشمند', 'خرید آنلاین ساعت هوشمند، اسپیکر بلوتوثی، پاوربانک و لوازم جانبی موبایل با ارسال سریع از وروسایل.'],
    'personal_care'  => ['سلامت، آرایشی و مراقبت شخصی', 'خرید آنلاین فشارسنج، ماساژور و تجهیزات سلامت و مراقبت شخصی از فروشگاه اینترنتی وروسایل.'],
    'fashion'        => ['مد، پوشاک و اکسسوری', 'خرید آنلاین پوشاک کاربردی، بارانی، ساعت و اکسسوری روزمره با ارسال سریع به سراسر ایران در وروسایل.'],
    'sports_leisure' => ['ورزش، سفر و کمپینگ', 'خرید آنلاین تجهیزات کوهنوردی، کمپینگ، چراغ قوه و لوازم ورزشی کاربردی از وروسایل.'],
    'automotive'     => ['لوازم جانبی و تجهیزات خودرو', 'خرید آنلاین هولدر موبایل، جاروبرقی فندکی، پمپ باد و لوازم کاربردی خودرو در وروسایل.'],
];

$staticPages = [
    '/blog'     => ['مجله و راهنمای خرید | وروسایل', 'مقالات تخصصی، راهنمای خرید لوازم کاربردی خانه، دیجیتال، سلامت و خودرو در مجله وروسایل.'],
    '/about'    => ['درباره فروشگاه اینترنتی وروسایل', 'آشنایی با فروشگاه اینترنتی وروسایل (varvasayel.ir)، تعهد به اصالت کالا، پرداخت امن شاپرک و ارسال سریع سراسری.'],
    '/contact'  => ['تماس با پشتیبانی | وروسایل', 'راه‌های ارتباطی، شماره تماس پشتیبانی و ثبت درخواست در فروشگاه اینترنتی وروسایل.'],
    '/faq'      => ['سوالات متداول خرید و ارسال | وروسایل', 'پاسخ سوالات متداول درباره ثبت سفارش، زمان ارسال پست پیشتاز و تیپاکس، گارانتی و شرایط بازگشت کالا در وروسایل.'],
    '/shipping' => ['روش‌ها و هزینه ارسال سفارش | وروسایل', 'جزئیات ارسال سفارش با پست پیشتاز و تیپاکس به سراسر ایران و شرایط ارسال رایگان در وروسایل.'],
    '/returns'  => ['شرایط ۷ روز ضمانت بازگشت کالا | وروسایل', 'قوانین و مراحل استفاده از ۷ روز ضمانت سلامت فیزیکی و بازگشت کالا در فروشگاه اینترنتی وروسایل.'],
    '/privacy'  => ['حریم خصوصی کاربران | وروسایل', 'سیاست حفظ اطلاعات و حریم خصوصی مشتریان فروشگاه اینترنتی وروسایل.'],
    '/tracking' => ['پیگیری آنلاین سفارش | وروسایل', 'استعلام لحظه‌ای وضعیت سفارش و کد رهگیری پستی در فروشگاه اینترنتی وروسایل.'],
];

$blogPostsBySlug = [];
$blogPages = [];
$blogSsrPath = __DIR__ . '/api/blog_posts_ssr.json';
if (is_file($blogSsrPath)) {
    $rawBlogSsr = @file_get_contents($blogSsrPath);
    $decodedBlogSsr = is_string($rawBlogSsr) ? json_decode($rawBlogSsr, true) : null;
    if (is_array($decodedBlogSsr)) {
        foreach ($decodedBlogSsr as $bp) {
            if (!is_array($bp) || empty($bp['slug'])) {
                continue;
            }
            $s = trim((string)$bp['slug']);
            $blogPostsBySlug[$s] = $bp;
            $blogPages[$s] = [
                trim((string)($bp['title'] ?? '')) . ' | مجله تخصصی وروسایل',
                trim((string)($bp['excerpt'] ?? '')),
                (string)($bp['visualKey'] ?? $defaultLogo),
            ];
        }
    }
}
if (empty($blogPages)) {
    $blogPages = [
        'turbo-jet-fan-48v-buying-guide-car-home-cleaning'             => ['راهنمای جامع خرید جت فن شارژی توربو ۴۸ ولت | مجله وروسایل', 'همه‌چیز درباره خرید جت فن شارژی توربو ۴۸ ولت و خشک‌کردن بدون خط‌وخش خودرو و تجهیزات دیجیتال.', '/assets/images/blog_carwash_nozzle_guide.jpg'],
        'wireless-bulb-security-camera-v380-a9-buying-setup-guide'     => ['راهنمای خرید و نصب دوربین مداربسته لامپی بی‌سیم V380 و مینی A9 | مجله وروسایل', 'مقایسه دقیق دوربین لامپی بی‌سیم V380 با دوربین مینی A9، آموزش نصب در سرپیچ و نگهداری.', '/assets/images/blog_smart_home_gadgets_1794599979340.jpg'],
        'home-cordless-drill-47pcs-socket-wrench-toolbox-buying-guide' => ['راهنمای خرید دریل شارژی ۴۷ تکه و جعبه بکس ۴۶ پارچه خانگی | مجله وروسایل', 'چگونه بهترین ابزارآلات خانگی شامل دریل پیچ‌گوشتی شارژی ۴۷ تکه و جعبه بکس CR-V را انتخاب کنیم.', '/assets/images/blog_kitchen_home_gadgets.jpg'],
        'yalda-1405-best-practical-gifts-buying-guide'                 => ['راهنمای جامع خرید بهترین هدیه شب یلدا ۱۴۰۵ | مجله وروسایل', 'بهترین ایده‌های کاربردی خرید هدیه شب یلدا ۱۴۰۵ بر اساس بودجه برای همه سنین با ارسال سریع.', '/assets/images/blog_black_friday_gadgets.jpg'],
    ];
}

$faqSchemaItems = [
    ['نحوه ارسال سفارش‌ها در فروشگاه وروسایل چگونه است؟', 'تمامی سفارش‌ها در سریع‌ترین زمان بسته‌بندی شده و از طریق پست پیشتاز یا تیپاکس به سراسر ایران ارسال می‌شوند. سفارش‌های بالای ۳٬۵۰۰٬۰۰۰ تومان مشمول ارسال رایگان هستند.'],
    ['آیا پرداخت آنلاین در فروشگاه اینترنتی وروسایل امن است؟', 'بله؛ تمامی پرداخت‌ها از طریق درگاه پرداخت رسمی و دارای مجوز شاپرک (زیبال) با رمزنگاری بانکی انجام می‌شود و فروشگاه دارای نماد اعتماد الکترونیکی معتبر است.'],
    ['شرایط ۷ روز ضمانت بازگشت کالا چیست؟', 'تمامی کالاها پیش از ارسال کنترل کیفیت می‌شوند و در صورت هرگونه مغایرت یا ایراد فیزیکی، تا ۷ روز پس از تحویل امکان تعویض یا عودت کامل وجه وجود دارد.'],
    ['چگونه می‌توانم وضعیت سفارش و کد رهگیری پستی خود را پیگیری کنم؟', 'پس از تحویل مرسوله به پست یا تیپاکس، کد رهگیری به‌صورت خودکار پیامک می‌شود و همچنین از طریق پنل کاربری در سایت قابل مشاهده است.'],
];

$priceValidUntil = date('Y-m-d', strtotime('+180 days'));
$offerValidFrom = date('Y-m-d');
$googleCategoryMap = [
    'home_living'    => 'Home & Garden',
    'digital'        => 'Electronics',
    'personal_care'  => 'Health & Beauty',
    'fashion'        => 'Apparel & Accessories',
    'sports_leisure' => 'Sporting Goods',
    'automotive'     => 'Vehicles & Parts > Vehicle Parts & Accessories',
];
$freeShipThresholdToman = (int)($appConfig['commerce']['free_shipping_threshold_toman'] ?? 3500000);
$baseShipCostToman = (int)($appConfig['commerce']['pishtaz_shipping_cost_toman'] ?? 65000);
$buildShippingDetails = static function (int $priceToman) use ($freeShipThresholdToman, $baseShipCostToman): array {
    $shipRial = ($priceToman >= $freeShipThresholdToman) ? 0 : ($baseShipCostToman * 10);
    return [
        '@type'               => 'OfferShippingDetails',
        'shippingRate'        => ['@type' => 'MonetaryAmount', 'value' => $shipRial, 'currency' => 'IRR'],
        'shippingDestination' => ['@type' => 'DefinedRegion', 'addressCountry' => 'IR'],
        'deliveryTime'        => [
            '@type'        => 'ShippingDeliveryTime',
            'handlingTime' => ['@type' => 'QuantitativeValue', 'minValue' => 1, 'maxValue' => 2, 'unitCode' => 'DAY'],
            'transitTime'  => ['@type' => 'QuantitativeValue', 'minValue' => 2, 'maxValue' => 5, 'unitCode' => 'DAY'],
        ],
    ];
};
$merchantReturnPolicy = [
    '@type'                => 'MerchantReturnPolicy',
    'applicableCountry'    => 'IR',
    'returnPolicyCategory' => 'https://schema.org/MerchantReturnFiniteReturnWindow',
    'merchantReturnDays'   => 7,
    'returnMethod'         => 'https://schema.org/ReturnByMail',
    'returnFees'           => 'https://schema.org/FreeReturn',
];

// Noindex transactional & private routes
if (preg_match('#^/(?:admin|admin-portal|login|signin|register|signup|customer|account|profile|cart|checkout|wishlist|compare)(?:/.*)?$#i', $cleanPath)) {
    $meta['title'] = (strpos($cleanPath, '/admin') === 0) ? 'پنل مدیریت | وروسایل' : 'حساب کاربری | وروسایل';
    $meta['robots'] = 'noindex, nofollow';
    header('X-Robots-Tag: noindex, nofollow');
} elseif ($cleanPath === '/') {
    // Homepage SSR SEO: WebSite + SearchAction + ItemList + FAQPage + Crawlable Links to Categories, Products & Blog
    $featuredLinksHtml = '';
    $itemListElements = [];
    try {
        $conn = connectVarvasayelPdo($appConfig);
        /** @var PDO $pdo */
        $pdo = $conn['pdo'];
        $stmt = $pdo->query("SELECT id, title, final_price, image_url FROM products WHERE in_stock = 1 ORDER BY featured DESC, id ASC LIMIT 24");
        $topProducts = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
        $heroProd = null;
        foreach ($topProducts as $tpItem) {
            if (($tpItem['id'] ?? '') === 'src-heater-10') {
                $heroProd = $tpItem;
                break;
            }
        }
        if ($heroProd === null && !empty($topProducts[0])) {
            $heroProd = $topProducts[0];
        }
        if (is_array($heroProd) && !empty($heroProd['image_url'])) {
            $heroPreloadUrl = $resolveAbsoluteImage((string)$heroProd['image_url']);
            $meta['extra_meta'] .= '    <link rel="preload" as="image" fetchpriority="high" href="' . $esc($heroPreloadUrl) . '" />' . "\n";
            $hTitle = trim((string)($heroProd['title'] ?? 'پیشنهاد ویژه وروسایل'));
            $hPrice = number_format((int)($heroProd['final_price'] ?? 0));
            $meta['hero_ssr_html'] =
                '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;align-items:stretch">' .
                '<div style="background:#fff;border:1px solid #E8E6F2;border-radius:32px;padding:24px;display:flex;align-items:center;justify-content:space-between;gap:20px;box-shadow:0 18px 45px -18px rgba(30,27,75,.1)">' .
                '<div style="flex:1;min-width:0">' .
                '<span style="display:inline-block;background:#EDE9FE;color:#5B21B6;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:800;margin-bottom:8px">پیشنهاد ویژه امروز وروسایل</span>' .
                '<div style="font-size:19px;font-weight:900;color:#1E1B4B;line-height:1.5;margin-bottom:12px">' . $esc($hTitle) . '</div>' .
                '<div style="font-size:20px;font-weight:900;color:#141229">' . $esc($hPrice) . ' <span style="font-size:12px;color:#64748B">تومان</span></div>' .
                '</div>' .
                '<div style="width:190px;height:190px;border-radius:22px;overflow:hidden;flex-shrink:0;background:#F5F3FF;border:1px solid #EDE9FE">' .
                '<img src="' . $esc($heroPreloadUrl) . '" alt="' . $esc($hTitle) . '" width="190" height="190" loading="eager" decoding="sync" fetchpriority="high" style="width:100%;height:100%;object-fit:cover;display:block" />' .
                '</div></div></div>';
        }
        $pos = 1;
        foreach ($topProducts as $tp) {
            $pid = trim((string)($tp['id'] ?? ''));
            $pTitle = trim((string)($tp['title'] ?? ''));
            if ($pid === '' || $pTitle === '') continue;
            $slug = $buildProductSlug($pTitle);
            $pUrl = $baseUrl . '/product/' . rawurlencode($pid) . ($slug !== '' ? '/' . rawurlencode($slug) : '');
            $pPrice = (int)($tp['final_price'] ?? 0);
            $featuredLinksHtml .= '<li><a href="' . $esc($pUrl) . '">' . $esc($pTitle) . ' — ' . number_format($pPrice) . ' تومان</a></li>';
            if ($pos <= 12) {
                $itemListElements[] = [
                    '@type'    => 'ListItem',
                    'position' => $pos,
                    'name'     => $pTitle,
                    'url'      => $pUrl,
                ];
            }
            $pos++;
        }
    } catch (Throwable $e) {
        // Keep homepage functional even if DB is temporarily unreachable
    }

    $catLinksHtml = '';
    foreach ($categories as $ck => $cv) {
        $catLinksHtml .= '<li><a href="' . $esc($baseUrl . '/shop/' . $ck) . '">' . $esc($cv[0]) . '</a></li>';
    }
    $blogLinksHtml = '';
    foreach (array_slice($blogPages, 0, 8, true) as $bSlug => $bInfo) {
        $blogLinksHtml .= '<li><a href="' . $esc($baseUrl . '/blog/' . rawurlencode($bSlug)) . '">' . $esc($bInfo[0]) . '</a></li>';
    }

    $meta['json_ld'] = [
        '@context' => 'https://schema.org',
        '@graph'   => [
            [
                '@type'           => 'WebSite',
                '@id'             => $baseUrl . '/#website',
                'url'             => $baseUrl . '/',
                'name'            => 'فروشگاه اینترنتی وروسایل',
                'inLanguage'      => 'fa-IR',
                'potentialAction' => [
                    '@type'       => 'SearchAction',
                    'target'      => $baseUrl . '/shop/all?q={search_term_string}',
                    'query-input' => 'required name=search_term_string',
                ],
            ],
            [
                '@type'           => 'ItemList',
                'name'            => 'محصولات پرفروش و منتخب وروسایل',
                'itemListElement' => $itemListElements,
            ],
            [
                '@type'      => 'FAQPage',
                'mainEntity' => array_map(static fn($f) => [
                    '@type'          => 'Question',
                    'name'           => $f[0],
                    'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f[1]],
                ], $faqSchemaItems),
            ],
        ],
    ];

    $meta['noscript_seo'] =
        '<main style="max-width:960px;margin:24px auto;padding:16px;font-family:sans-serif">' .
        '<h1>فروشگاه اینترنتی وروسایل — خرید آنلاین لوازم کاربردی خانه، دیجیتال، سلامت و خودرو</h1>' .
        '<p>' . $esc($meta['description']) . '</p>' .
        '<section><h2>دسته‌بندی‌های فروشگاه</h2><ul>' . $catLinksHtml . '</ul></section>' .
        ($featuredLinksHtml !== '' ? '<section><h2>محصولات منتخب و موجود</h2><ul>' . $featuredLinksHtml . '</ul></section>' : '') .
        '<section><h2>مجله و راهنمای خرید وروسایل</h2><ul>' . $blogLinksHtml . '</ul></section>' .
        '<nav><a href="' . $baseUrl . '/about">درباره ما</a> | <a href="' . $baseUrl . '/contact">تماس با ما</a> | <a href="' . $baseUrl . '/faq">سوالات متداول</a> | <a href="' . $baseUrl . '/shipping">روش‌های ارسال</a> | <a href="' . $baseUrl . '/returns">ضمانت بازگشت</a></nav>' .
        '</main>';
} elseif (isset($staticPages[$cleanPath])) {
    $meta['title'] = $staticPages[$cleanPath][0];
    $meta['description'] = $staticPages[$cleanPath][1];
    if ($cleanPath === '/tracking') {
        $meta['robots'] = 'noindex, follow';
    } elseif ($cleanPath === '/faq') {
        $meta['json_ld'] = [
            '@context'   => 'https://schema.org',
            '@type'      => 'FAQPage',
            'mainEntity' => array_map(static fn($f) => [
                '@type'          => 'Question',
                'name'           => $f[0],
                'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f[1]],
            ], $faqSchemaItems),
        ];
    } elseif ($cleanPath === '/blog') {
        $bLinks = '';
        $bItems = [];
        $pos = 1;
        foreach ($blogPages as $bSlug => $bInfo) {
            $bUrl = $baseUrl . '/blog/' . rawurlencode($bSlug);
            $bLinks .= '<li><a href="' . $esc($bUrl) . '">' . $esc($bInfo[0]) . '</a><p>' . $esc($bInfo[1]) . '</p></li>';
            $bItems[] = ['@type' => 'ListItem', 'position' => $pos++, 'name' => $bInfo[0], 'url' => $bUrl];
        }
        $meta['json_ld'] = [
            '@context' => 'https://schema.org',
            '@graph'   => [
                ['@type' => 'Blog', 'name' => 'مجله تخصصی و راهنمای خرید وروسایل', 'url' => $baseUrl . '/blog', 'inLanguage' => 'fa-IR'],
                ['@type' => 'ItemList', 'name' => 'مقالات مجله وروسایل', 'itemListElement' => $bItems],
            ],
        ];
        $meta['noscript_seo'] = '<main style="max-width:900px;margin:24px auto;padding:16px"><h1>مجله و راهنمای خرید وروسایل</h1><ul>' . $bLinks . '</ul></main>';
    }
} elseif (preg_match('#^/blog/([^/]+)$#i', $cleanPath, $m)) {
    $slug = urldecode($m[1]);
    $legacyBlogRedirects = [
        'smart-kitchen-gadgets-buying-guide-pro'           => 'smart-home-kitchen-practical-gadgets-guide',
        'car-emergency-and-cleaning-accessories-checklist' => 'car-emergency-and-smart-accessories-checklist',
        'water-saving-turbo-shower-head-review'            => 'smart-home-and-kitchen-gadgets-guide',
        'home-blood-pressure-monitor-accuracy-guide'       => 'home-health-monitoring-blood-pressure-smartwatch',
        'camping-solar-flashlight-and-thermos-guide'       => 'car-emergency-and-smart-accessories-checklist',
    ];
    if (isset($legacyBlogRedirects[$slug])) {
        header('Location: ' . $baseUrl . '/blog/' . rawurlencode($legacyBlogRedirects[$slug]), true, 301);
        exit;
    }
    if (isset($blogPages[$slug])) {
        $fullPost = $blogPostsBySlug[$slug] ?? null;
        $rawTitle = is_array($fullPost) && !empty($fullPost['title']) ? (string)$fullPost['title'] : $blogPages[$slug][0];
        $bTitle = is_array($fullPost) ? ($rawTitle . ' | مجله تخصصی راهنمای خرید وروسایل') : $blogPages[$slug][0];
        $bDesc = $blogPages[$slug][1];
        $bImg = $resolveAbsoluteImage((string)($blogPages[$slug][2] ?? $defaultLogo));
        $bUrl = $baseUrl . '/blog/' . rawurlencode($slug);
        $bDateIso = is_array($fullPost) && !empty($fullPost['dateIso']) ? (string)$fullPost['dateIso'] : '2026-12-11';
        if (strlen($bDateIso) === 10) {
            $bDateIso .= 'T09:00:00+03:30';
        }
        $bCategory = is_array($fullPost) && !empty($fullPost['category']) ? (string)$fullPost['category'] : 'مجله و راهنمای خرید';
        $bAuthor = is_array($fullPost) && !empty($fullPost['author']) ? (string)$fullPost['author'] : 'تحریریه تخصصی وروسایل';
        $bAuthorRole = is_array($fullPost) && !empty($fullPost['authorRole']) ? (string)$fullPost['authorRole'] : 'تیم تخصصی بررسی و راهنمای خرید';
        $bKeywords = (is_array($fullPost) && !empty($fullPost['seoKeywords']) && is_array($fullPost['seoKeywords']))
            ? implode(', ', array_map('strval', $fullPost['seoKeywords']))
            : '';
        $bWordCount = is_array($fullPost) && !empty($fullPost['wordCount']) ? (int)$fullPost['wordCount'] : 0;

        // Build product lookup map (id => canonical URL & title) for semantic internal links
        $productLinksMap = [];
        if (is_array($fullPost)) {
            try {
                $conn = connectVarvasayelPdo($appConfig);
                /** @var PDO $pdo */
                $pdo = $conn['pdo'];
                $pStmt = $pdo->query("SELECT id, title, final_price, in_stock FROM products");
                if ($pStmt) {
                    foreach ($pStmt->fetchAll(PDO::FETCH_ASSOC) as $pr) {
                        $pid = trim((string)($pr['id'] ?? ''));
                        if ($pid === '') continue;
                        $pt = trim((string)($pr['title'] ?? ''));
                        $ps = $buildProductSlug($pt);
                        $productLinksMap[$pid] = [
                            'title' => $pt,
                            'price' => (int)($pr['final_price'] ?? 0),
                            'url'   => $baseUrl . '/product/' . rawurlencode($pid) . ($ps !== '' ? ('/' . rawurlencode($ps)) : ''),
                        ];
                    }
                }
            } catch (Throwable $e) {
                // Non-fatal fallback
            }
        }

        $stripInlineTokens = static fn(string $t): string => preg_replace('/\[\[product:[^|\]]+\|([^\]]+)\]\]/u', '$1', $t) ?? $t;
        $renderRichInlineHtml = static function (string $t) use ($esc, $productLinksMap): string {
            $escaped = $esc($t);
            return preg_replace_callback('/\[\[product:([^|\]]+)\|([^\]]+)\]\]/u', static function ($mt) use ($esc, $productLinksMap) {
                $pid = trim((string)$mt[1]);
                $anchor = (string)$mt[2];
                if (isset($productLinksMap[$pid])) {
                    return '<a href="' . $esc($productLinksMap[$pid]['url']) . '">' . $anchor . '</a>';
                }
                return $anchor;
            }, $escaped) ?? $escaped;
        };
        $renderParagraphsHtml = static function (string $t) use ($renderRichInlineHtml): string {
            $parts = preg_split('/\R{2,}/u', trim($t)) ?: [];
            $out = '';
            foreach ($parts as $para) {
                $para = trim($para);
                if ($para !== '') {
                    $out .= '<p>' . $renderRichInlineHtml($para) . '</p>';
                }
            }
            return $out;
        };

        $meta['title'] = $bTitle;
        $meta['description'] = $stripInlineTokens($bDesc);
        $meta['canonical'] = $bUrl;
        $meta['og_type'] = 'article';
        $meta['og_image'] = $bImg;

        $blogPostingNode = [
            '@type'            => 'BlogPosting',
            'headline'         => $rawTitle,
            'description'      => $stripInlineTokens($bDesc),
            'mainEntityOfPage' => $bUrl,
            'image'            => [$bImg],
            'datePublished'    => $bDateIso,
            'dateModified'     => $bDateIso,
            'articleSection'   => $bCategory,
            'inLanguage'       => 'fa-IR',
            'author'           => ['@type' => 'Person', 'name' => $bAuthor, 'jobTitle' => $bAuthorRole],
            'publisher'        => [
                '@type' => 'Organization',
                'name'  => 'فروشگاه اینترنتی وروسایل',
                'url'   => $baseUrl,
                'logo'  => ['@type' => 'ImageObject', 'url' => $defaultLogo],
            ],
        ];
        if ($bKeywords !== '') {
            $blogPostingNode['keywords'] = $bKeywords;
        }
        if ($bWordCount > 0) {
            $blogPostingNode['wordCount'] = $bWordCount;
        }

        $blogGraph = [
            $blogPostingNode,
            [
                '@type'           => 'BreadcrumbList',
                'itemListElement' => [
                    ['@type' => 'ListItem', 'position' => 1, 'name' => 'صفحه اصلی', 'item' => $baseUrl . '/'],
                    ['@type' => 'ListItem', 'position' => 2, 'name' => 'مجله وروسایل', 'item' => $baseUrl . '/blog'],
                    ['@type' => 'ListItem', 'position' => 3, 'name' => $rawTitle, 'item' => $bUrl],
                ],
            ],
        ];

        $articleHtml = '<article dir="rtl" style="max-width:860px;margin:24px auto;padding:16px;line-height:1.9">';
        $articleHtml .= '<h1>' . $esc($rawTitle) . '</h1>';
        $articleHtml .= '<p><strong>دسته‌بندی:</strong> ' . $esc($bCategory) . ' | <strong>نویسنده:</strong> ' . $esc($bAuthor) . '</p>';

        if (is_array($fullPost)) {
            $articleHtml .= $renderParagraphsHtml((string)($fullPost['content'] ?? $bDesc));

            if (!empty($fullPost['sections']) && is_array($fullPost['sections'])) {
                foreach ($fullPost['sections'] as $sec) {
                    if (!is_array($sec)) continue;
                    $articleHtml .= '<section>';
                    if (!empty($sec['heading'])) {
                        $articleHtml .= '<h2>' . $esc((string)$sec['heading']) . '</h2>';
                    }
                    if (!empty($sec['body'])) {
                        $articleHtml .= $renderParagraphsHtml((string)$sec['body']);
                    }
                    if (!empty($sec['bullets']) && is_array($sec['bullets'])) {
                        $articleHtml .= '<ul>';
                        foreach ($sec['bullets'] as $bl) {
                            $articleHtml .= '<li>' . $renderRichInlineHtml((string)$bl) . '</li>';
                        }
                        $articleHtml .= '</ul>';
                    }
                    if (!empty($sec['specTable']['rows']) && is_array($sec['specTable']['rows'])) {
                        $articleHtml .= '<table><caption>' . $esc((string)($sec['specTable']['title'] ?? '')) . '</caption><tbody>';
                        foreach ($sec['specTable']['rows'] as $rw) {
                            $articleHtml .= '<tr><th>' . $esc((string)($rw['label'] ?? '')) . '</th><td>' . $renderRichInlineHtml((string)($rw['value'] ?? '')) . '</td></tr>';
                        }
                        $articleHtml .= '</tbody></table>';
                    }
                    $articleHtml .= '</section>';
                }
            }

            if (!empty($fullPost['quote']['text'])) {
                $articleHtml .= '<blockquote><p>' . $esc((string)$fullPost['quote']['text']) . '</p></blockquote>';
            }

            if (!empty($fullPost['conclusion'])) {
                $articleHtml .= '<h2>جمع‌بندی و توصیه نهایی خرید</h2>' . $renderParagraphsHtml((string)$fullPost['conclusion']);
            }

            if (!empty($fullPost['faqs']) && is_array($fullPost['faqs'])) {
                $faqEntities = [];
                $articleHtml .= '<h2>سوالات متداول</h2>';
                foreach ($fullPost['faqs'] as $fq) {
                    $qStr = trim((string)($fq['q'] ?? ''));
                    $aStr = trim((string)($fq['a'] ?? ''));
                    if ($qStr !== '' && $aStr !== '') {
                        $faqEntities[] = [
                            '@type'          => 'Question',
                            'name'           => $stripInlineTokens($qStr),
                            'acceptedAnswer' => ['@type' => 'Answer', 'text' => $stripInlineTokens($aStr)],
                        ];
                        $articleHtml .= '<h3>' . $esc($qStr) . '</h3><p>' . $renderRichInlineHtml($aStr) . '</p>';
                    }
                }
                if (!empty($faqEntities)) {
                    $blogGraph[] = [
                        '@type'      => 'FAQPage',
                        'mainEntity' => $faqEntities,
                    ];
                }
            }

            if (!empty($fullPost['relatedProductIds']) && is_array($fullPost['relatedProductIds'])) {
                $relItemsHtml = '';
                foreach ($fullPost['relatedProductIds'] as $rPid) {
                    $rPid = trim((string)$rPid);
                    if (isset($productLinksMap[$rPid])) {
                        $pm = $productLinksMap[$rPid];
                        $relItemsHtml .= '<li><a href="' . $esc($pm['url']) . '">' . $esc($pm['title']) . '</a> — ' . number_format((int)$pm['price']) . ' تومان</li>';
                    }
                }
                if ($relItemsHtml !== '') {
                    $articleHtml .= '<h2>محصولات مرتبط معرفی‌شده در این راهنما</h2><ul>' . $relItemsHtml . '</ul>';
                }
            }
        } else {
            $articleHtml .= '<p>' . $esc($bDesc) . '</p>';
        }

        $articleHtml .= '<p><a href="' . $baseUrl . '/blog">بازگشت به مجله وروسایل</a> | <a href="' . $baseUrl . '/shop/all">مشاهده همه محصولات</a></p>';
        $articleHtml .= '</article>';

        $meta['json_ld'] = [
            '@context' => 'https://schema.org',
            '@graph'   => $blogGraph,
        ];
        $meta['noscript_seo'] = $articleHtml;
    } else {
        http_response_code(404);
        $meta['title'] = 'مقاله یافت نشد | وروسایل';
        $meta['robots'] = 'noindex, follow';
    }
} elseif ($cleanPath === '/yalda' || $cleanPath === '/campaign/yalda') {
    $yaldaUrl = $baseUrl . '/yalda';
    $meta['title'] = 'جشنواره فروش ویژه شب یلدا ۱۴۰۵ | تخفیف و ارسال سریع — وروسایل';
    $meta['description'] = 'منتخب پرفروش‌ترین هدایای شب یلدا، لوازم گرمایشی و زمستانی، گجت‌های کاربردی و تجهیزات سلامت در جشنواره ویژه وروسایل با کد تخفیف، پرداخت امن شاپرک و ۷ روز ضمانت بازگشت.';
    $meta['canonical'] = $yaldaUrl;
    $meta['json_ld'] = [
        '@context' => 'https://schema.org',
        '@graph'   => [
            [
                '@type'       => 'CollectionPage',
                'name'        => 'جشنواره فروش ویژه شب یلدا ۱۴۰۵ وروسایل',
                'description' => $meta['description'],
                'url'         => $yaldaUrl,
                'inLanguage'  => 'fa-IR',
            ],
            [
                '@type'           => 'BreadcrumbList',
                'itemListElement' => [
                    ['@type' => 'ListItem', 'position' => 1, 'name' => 'صفحه اصلی', 'item' => $baseUrl . '/'],
                    ['@type' => 'ListItem', 'position' => 2, 'name' => 'جشنواره شب یلدا ۱۴۰۵', 'item' => $yaldaUrl],
                ],
            ],
        ],
    ];
    $meta['noscript_seo'] =
        '<main style="max-width:960px;margin:24px auto;padding:16px">' .
        '<h1>جشنواره فروش ویژه شب یلدا ۱۴۰۵ — فروشگاه اینترنتی وروسایل</h1>' .
        '<p>' . $esc($meta['description']) . '</p>' .
        '<p><a href="' . $baseUrl . '/shop/all">مشاهده تمام محصولات موجود فروشگاه وروسایل</a></p>' .
        '</main>';
} elseif ($cleanPath === '/shop' || preg_match('#^/(?:shop|category)/([a-z0-9_-]+)(?:/.*)?$#i', $cleanPath, $m)) {
    $catKey = isset($m[1]) ? strtolower($m[1]) : 'all';
    if (isset($categories[$catKey])) {
        $catCanonical = $baseUrl . '/shop/' . $catKey;
        $meta['title'] = $categories[$catKey][0] . ' | خرید آنلاین با ارسال سریع - وروسایل';
        $meta['description'] = $categories[$catKey][1];
        $meta['canonical'] = $catCanonical;
        if (isset($_GET['q']) && trim((string)$_GET['q']) !== '') {
            $meta['robots'] = 'noindex, follow';
        }

        $catProductsHtml = '';
        $catItemList = [];
        try {
            $conn = connectVarvasayelPdo($appConfig);
            /** @var PDO $pdo */
            $pdo = $conn['pdo'];
            if ($catKey === 'all') {
                $stmt = $pdo->query("SELECT id, title, final_price FROM products ORDER BY in_stock DESC, featured DESC, id ASC LIMIT 60");
            } else {
                $stmt = $pdo->prepare("SELECT id, title, final_price FROM products WHERE category = :cat ORDER BY in_stock DESC, featured DESC, id ASC LIMIT 60");
                $stmt->execute([':cat' => $catKey]);
            }
            $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
            $pos = 1;
            foreach ($rows as $row) {
                $pid = trim((string)($row['id'] ?? ''));
                $pTitle = trim((string)($row['title'] ?? ''));
                if ($pid === '' || $pTitle === '') continue;
                $slug = $buildProductSlug($pTitle);
                $pUrl = $baseUrl . '/product/' . rawurlencode($pid) . ($slug !== '' ? '/' . rawurlencode($slug) : '');
                $catProductsHtml .= '<li><a href="' . $esc($pUrl) . '">' . $esc($pTitle) . ' — ' . number_format((int)($row['final_price'] ?? 0)) . ' تومان</a></li>';
                if ($pos <= 24) {
                    $catItemList[] = ['@type' => 'ListItem', 'position' => $pos, 'name' => $pTitle, 'url' => $pUrl];
                }
                $pos++;
            }
        } catch (Throwable $e) {
            // Keep category page functional
        }

        $meta['json_ld'] = [
            '@context' => 'https://schema.org',
            '@graph'   => [
                [
                    '@type'       => 'CollectionPage',
                    'name'        => $categories[$catKey][0],
                    'description' => $categories[$catKey][1],
                    'url'         => $catCanonical,
                    'inLanguage'  => 'fa-IR',
                ],
                [
                    '@type'           => 'ItemList',
                    'name'            => $categories[$catKey][0],
                    'itemListElement' => $catItemList,
                ],
                [
                    '@type'           => 'BreadcrumbList',
                    'itemListElement' => [
                        ['@type' => 'ListItem', 'position' => 1, 'name' => 'صفحه اصلی', 'item' => $baseUrl . '/'],
                        ['@type' => 'ListItem', 'position' => 2, 'name' => $categories[$catKey][0], 'item' => $catCanonical],
                    ],
                ],
            ],
        ];

        $meta['noscript_seo'] =
            '<main style="max-width:960px;margin:24px auto;padding:16px">' .
            '<h1>' . $esc($categories[$catKey][0]) . '</h1>' .
            '<p>' . $esc($categories[$catKey][1]) . '</p>' .
            ($catProductsHtml !== '' ? '<ul>' . $catProductsHtml . '</ul>' : '') .
            '</main>';
    } else {
        http_response_code(404);
        $meta['title'] = 'دسته‌بندی یافت نشد | وروسایل';
        $meta['robots'] = 'noindex, follow';
    }
} elseif (preg_match('#^/product/([^/]+)(?:/.*)?$#i', $cleanPath, $m)) {
    $prodKey = urldecode($m[1]);
    try {
        $conn = connectVarvasayelPdo($appConfig);
        /** @var PDO $pdo */
        $pdo = $conn['pdo'];
        $stmt = $pdo->prepare("SELECT * FROM products WHERE id = :id OR slug = :slug LIMIT 1");
        $stmt->execute([':id' => $prodKey, ':slug' => $prodKey]);
        $prod = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($prod) {
            $pTitle = trim((string)$prod['title']);
            $pPrice = (int)($prod['final_price'] ?? 0);
            $pInStock = ((int)($prod['in_stock'] ?? 0) === 1) && ((int)($prod['stock_qty'] ?? 0) > 0);
            $pDescRaw = trim((string)($prod['short_description'] ?: $prod['description'] ?: ''));
            $pDescClean = preg_replace('/\s+/u', ' ', strip_tags($pDescRaw)) ?? $pDescRaw;
            $pDescMeta = mb_substr($pDescClean, 0, 155);
            if ($pDescMeta === '') {
                $pDescMeta = 'خرید آنلاین ' . $pTitle . ' با تضمین سلامت فیزیکی و ارسال سریع به سراسر ایران از وروسایل.';
            }

            $pImage = $resolveAbsoluteImage((string)($prod['image_url'] ?? ''));
            $cleanTitleSlug = $buildProductSlug($pTitle);
            $canonicalPath = '/product/' . rawurlencode((string)$prod['id']) . ($cleanTitleSlug !== '' ? ('/' . rawurlencode($cleanTitleSlug)) : '');
            $canonicalUrl = $baseUrl . $canonicalPath;

            // 301 Redirect slugless (/product/wc-882) or uppercase/stale-slug URLs to exact lowercase canonical URL
            $decodedCleanPath = rawurldecode($cleanPath);
            $expectedDecodedPath = '/product/' . (string)$prod['id'] . ($cleanTitleSlug !== '' ? ('/' . $cleanTitleSlug) : '');
            if ($decodedCleanPath !== $expectedDecodedPath) {
                header('Location: ' . $canonicalUrl, true, 301);
                exit;
            }
            $catKey = (string)($prod['category'] ?? 'home_living');
            $catName = $categories[$catKey][0] ?? 'محصولات';

            $pCompareRaw = isset($prod['compare_at_price']) ? (int)$prod['compare_at_price'] : 0;
            $pOldPrice = ($pCompareRaw > $pPrice) ? $pCompareRaw : $pPrice;
            $pWarranty = trim((string)($prod['warranty'] ?? '')) ?: '۷ روز ضمانت سلامت فیزیکی و اصالت کالا در وروسایل';

            $seoCopyEntry = null;
            $seoCopyFileEarly = __DIR__ . '/api/seo_product_copy_v1.json';
            if (is_file($seoCopyFileEarly)) {
                $seoCopyRaw = @file_get_contents($seoCopyFileEarly);
                $seoCopyAll = is_string($seoCopyRaw) ? json_decode($seoCopyRaw, true) : null;
                $pidKeyEarly = (string)($prod['id'] ?? '');
                if (is_array($seoCopyAll) && isset($seoCopyAll[$pidKeyEarly]) && is_array($seoCopyAll[$pidKeyEarly])) {
                    $seoCopyEntry = $seoCopyAll[$pidKeyEarly];
                }
            }

            $meta['title'] = (is_array($seoCopyEntry) && !empty($seoCopyEntry['metaTitle']))
                ? (string)$seoCopyEntry['metaTitle']
                : ('خرید و قیمت ' . $pTitle . ' | وروسایل');
            $meta['description'] = (is_array($seoCopyEntry) && !empty($seoCopyEntry['metaDescription']))
                ? (string)$seoCopyEntry['metaDescription']
                : $pDescMeta;
            $meta['canonical'] = $canonicalUrl;
            $meta['og_type'] = 'product';
            $meta['og_image'] = $pImage;
            $meta['extra_meta'] =
                '    <link rel="preload" as="image" fetchpriority="high" href="' . $esc($pImage) . '" />' . "\n" .
                '    <meta property="product:price:amount" content="' . $pPrice . '" />' . "\n" .
                '    <meta property="product:price:currency" content="IRT" />' . "\n" .
                '    <meta property="product:availability" content="' . ($pInStock ? 'instock' : 'out of stock') . '" />' . "\n" .
                '    <meta name="product_id" content="' . $esc((string)$prod['id']) . '" />' . "\n" .
                '    <meta name="product_name" content="' . $esc($pTitle) . '" />' . "\n" .
                '    <meta name="product_price" content="' . $pPrice . '" />' . "\n" .
                '    <meta name="product_old_price" content="' . $pOldPrice . '" />' . "\n" .
                '    <meta name="availability" content="' . ($pInStock ? 'instock' : 'outofstock') . '" />' . "\n" .
                '    <meta name="guarantee" content="' . $esc($pWarranty) . '" />' . "\n";

            $googleCategory = $googleCategoryMap[$catKey] ?? 'Home & Garden';
            $graphNodes = [
                [
                    '@type'       => 'Product',
                    '@id'         => $canonicalUrl . '#product',
                    'name'        => $pTitle,
                    'sku'         => (string)($prod['sku'] ?: $prod['id']),
                    'mpn'         => (string)($prod['sku'] ?: $prod['id']),
                    'category'    => $googleCategory,
                    'image'       => [$pImage],
                    'description' => $pDescMeta,
                    'brand'       => ['@type' => 'Brand', 'name' => trim((string)($prod['brand'] ?? '')) ?: 'وروسایل'],
                    'offers'      => [
                        '@type'                   => 'Offer',
                        'url'                     => $canonicalUrl,
                        'priceCurrency'           => 'IRR',
                        'price'                   => $pPrice * 10,
                        'validFrom'               => $offerValidFrom,
                        'priceValidUntil'         => $priceValidUntil,
                        'availability'            => $pInStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                        'itemCondition'           => 'https://schema.org/NewCondition',
                        'shippingDetails'         => $buildShippingDetails($pPrice),
                        'hasMerchantReturnPolicy' => $merchantReturnPolicy,
                        'seller'                  => ['@type' => 'Organization', 'name' => 'فروشگاه اینترنتی وروسایل', 'url' => $baseUrl],
                    ],
                ],
                [
                    '@type'           => 'BreadcrumbList',
                    'itemListElement' => [
                        ['@type' => 'ListItem', 'position' => 1, 'name' => 'صفحه اصلی', 'item' => $baseUrl . '/'],
                        ['@type' => 'ListItem', 'position' => 2, 'name' => $catName, 'item' => $baseUrl . '/shop/' . $catKey],
                        ['@type' => 'ListItem', 'position' => 3, 'name' => $pTitle, 'item' => $canonicalUrl],
                    ],
                ],
            ];

            // Attach product-specific FAQPage JSON-LD for Google Rich Results if available
            $seoFaqFile = __DIR__ . '/api/seo_product_copy_v1.json';
            $faqHtml = '';
            if (is_file($seoFaqFile)) {
                $seoMapRaw = @file_get_contents($seoFaqFile);
                $seoMapDec = is_string($seoMapRaw) ? json_decode($seoMapRaw, true) : null;
                $pidLookup = (string)($prod['id'] ?? '');
                if (is_array($seoMapDec) && isset($seoMapDec[$pidLookup]['faqs']) && is_array($seoMapDec[$pidLookup]['faqs'])) {
                    $faqEntities = [];
                    foreach ($seoMapDec[$pidLookup]['faqs'] as $fq) {
                        if (!empty($fq['q']) && !empty($fq['a'])) {
                            $faqEntities[] = [
                                '@type'          => 'Question',
                                'name'           => (string)$fq['q'],
                                'acceptedAnswer' => [
                                    '@type' => 'Answer',
                                    'text'  => (string)$fq['a'],
                                ],
                            ];
                            $faqHtml .= '<h3>' . $esc((string)$fq['q']) . '</h3><p>' . $esc((string)$fq['a']) . '</p>';
                        }
                    }
                    if (!empty($faqEntities)) {
                        $graphNodes[] = [
                            '@type'      => 'FAQPage',
                            'mainEntity' => $faqEntities,
                        ];
                    }
                }
            }

            $meta['json_ld'] = [
                '@context' => 'https://schema.org',
                '@graph'   => $graphNodes,
            ];

            $fullDescClean = trim((string)($prod['description'] ?? ''));
            $fullDescHtml = $fullDescClean !== ''
                ? nl2br($esc(str_replace(['## ', '• '], ['', '- '], $fullDescClean)))
                : $esc($pDescMeta);

            $statusFa = $pInStock ? 'موجود در انبار' : 'ناموجود';
            $meta['noscript_seo'] =
                '<article style="max-width:840px;margin:24px auto;padding:16px">' .
                '<nav><a href="' . $baseUrl . '/">صفحه اصلی</a> / <a href="' . $esc($baseUrl . '/shop/' . $catKey) . '">' . $esc($catName) . '</a></nav>' .
                '<h1>' . $esc($pTitle) . '</h1>' .
                '<p>قیمت: ' . number_format($pPrice) . ' تومان | وضعیت: ' . $statusFa . '</p>' .
                '<div>' . $fullDescHtml . '</div>' .
                ($faqHtml !== '' ? '<section><h2>سوالات پرتکرار</h2>' . $faqHtml . '</section>' : '') .
                '</article>';
        } else {
            http_response_code(404);
            $meta['title'] = 'محصول یافت نشد | وروسایل';
            $meta['robots'] = 'noindex, follow';
        }
    } catch (Throwable $e) {
        // Keep SPA functional if DB is temporarily unreachable
    }
} else {
    // Unknown route -> proper HTTP 404 to prevent Soft-404 issues in Google Search Console
    http_response_code(404);
    $meta['title'] = 'صفحه مورد نظر یافت نشد | وروسایل';
    $meta['robots'] = 'noindex, follow';
}

$html = preg_replace('/<title>.*?<\/title>/isu', '<title>' . $esc($meta['title']) . '</title>', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="description"[^>]*>/isu', '<meta name="description" content="' . $esc($meta['description']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="robots"[^>]*>/isu', '<meta name="robots" content="' . $esc($meta['robots']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:type"[^>]*>/isu', '<meta property="og:type" content="' . $esc($meta['og_type']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:title"[^>]*>/isu', '<meta property="og:title" content="' . $esc($meta['title']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:description"[^>]*>/isu', '<meta property="og:description" content="' . $esc($meta['description']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:image"[^>]*>/isu', '<meta property="og:image" content="' . $esc($meta['og_image']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="twitter:title"[^>]*>/isu', '<meta name="twitter:title" content="' . $esc($meta['title']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="twitter:description"[^>]*>/isu', '<meta name="twitter:description" content="' . $esc($meta['description']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="twitter:image"[^>]*>/isu', '<meta name="twitter:image" content="' . $esc($meta['og_image']) . '" />', $html, 1) ?? $html;
// Strip any static canonical/og:url before injecting exact canonical for this route
$html = preg_replace('/<link\s+rel="canonical"[^>]*>\s*/iu', '', $html) ?? $html;
$html = preg_replace('/<meta\s+property="og:url"[^>]*>\s*/iu', '', $html) ?? $html;

$headAdditions =
    '    <link rel="canonical" href="' . $esc($meta['canonical']) . '" />' . "\n" .
    '    <meta property="og:url" content="' . $esc($meta['canonical']) . '" />' . "\n" .
    $meta['extra_meta'];

if ($meta['json_ld'] !== null) {
    $jsonLdStr = json_encode($meta['json_ld'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $headAdditions .= '    <script id="vrv-ssr-jsonld" type="application/ld+json">' . $jsonLdStr . '</script>' . "\n";
}

$html = str_replace('</head>', $headAdditions . '  </head>', $html);
$html = str_replace('<!-- HERO_SSR_SLOT -->', (string)($meta['hero_ssr_html'] ?? ''), $html);
if ($meta['noscript_seo'] !== '') {
    $html = str_replace('<noscript>', '<noscript>' . "\n" . $meta['noscript_seo'], $html);
}

header('Content-Type: text/html; charset=utf-8');
if (strpos($meta['robots'], 'noindex') === false && http_response_code() === 200) {
    header('Cache-Control: public, max-age=60, stale-while-revalidate=300');
} else {
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
}
echo $html;
