<?php
/**
 * Varvasayel (varvasayel.ir) — Full Server-Side SEO, Canonical, OpenGraph & JSON-LD Layer v5.2
 * Covers: Home, Categories, Products (Product+Offer+Breadcrumb), Blog Posts (BlogPosting),
 *         Static Pages, 404 Handling (no Soft-404), and Admin/Account noindex protection.
 */
declare(strict_types=1);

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

$meta = [
    'title'        => 'وروسایل | فروشگاه اینترنتی لوازم کاربردی خانه، دیجیتال، اکسسوری و خودرو',
    'description'  => 'فروشگاه اینترنتی وروسایل (Varvasayel)؛ خرید آنلاین لوازم کاربردی خانه و آشپزخانه، گجت دیجیتال، سلامت شخصی، پوشاک و لوازم خودرو با ضمانت اصالت، تسویه امن شاپرک و ارسال سریع.',
    'canonical'    => $baseUrl . ($cleanPath === '/' ? '/' : $cleanPath),
    'robots'       => 'index, follow',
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

$blogPages = [
    'black-friday-iran-shopping-guide'                  => ['راهنمای جامع خرید بلک فرایدی؛ چطور در جمعه سیاه بیشترین تخفیف واقعی را بگیریم؟ | وروسایل', 'ترفندهای طلایی شکار تخفیف واقعی در بلک فرایدی ایران، خرید اقساطی ۴ ماهه اسنپ‌پی بدون کارمزد و ۷٪ تخفیف نقدی شاپرک در فروشگاه وروسایل.'],
    'best-gadgets-black-friday-deals'                   => ['بهترین گجت‌ها و لوازم کاربردی برای خرید در بلک فرایدی با تخفیف شگفت‌انگیز | وروسایل', 'گلچین پرفروش‌ترین گجت‌های هوشمند، ساعت و هیترهای کم‌مصرف برای شکار در بلک فرایدی همراه با بررسی ارزش خرید و ارسال سریع.'],
    'car-emergency-and-smart-accessories-checklist'      => ['چک‌لیست کاربردی‌ترین لوازم جانبی و تجهیزات اضطراری خودرو | وروسایل', 'از پمپ باد فندکی اتوماتیک و جاروبرقی پرتابل تا ضربه‌گیرهای اسپرت درب خودرو و هولدرهای بدون لرزش؛ ابزارهای نجات‌بخش در سفر و ترافیک.'],
    'smart-home-kitchen-practical-gadgets-guide'        => ['۷ گجت مدرن و ارزان‌قیمت خانه و آشپزخانه برای صرفه‌جویی در زمان و هزینه روزمره | وروسایل', 'معرفی فویل آلومینیومی نسوز پشت چسبدار، سردوش‌های افزایش فشار توربو فیلتردار و گجت‌های کم‌مصرف برای تحول آشپزخانه و خانه.'],
    'best-midrange-smartphones-buying-guide'            => ['راهنمای جامع خرید بهترین گوشی‌های میان‌رده و خوش‌قیمت بازار | مجله وروسایل', 'بررسی و مقایسه دقیق بهترین گوشی‌های میان‌رده شیائومی، سامسونگ و موتورولا از نظر کیفیت دوربین، تراشه، دوام باتری و لوازم جانبی محافظتی.'],
    'best-fast-car-chargers-and-holders-guide'          => ['راهنمای خرید بهترین شارژر فندکی و هولدر موبایل خودرو | مجله وروسایل', 'بررسی تفاوت پروتکل‌های شارژ سریع PD 3.0 و QC 4.0 در شارژرهای فندکی و معرفی استانداردترین پایه‌های نگهدارنده مغناطیسی خودرو.'],
    'smart-home-and-kitchen-gadgets-guide'              => ['۱۰ وسیله کاربردی خانه و آشپزخانه برای صرفه‌جویی در زمان و هزینه | مجله وروسایل', 'از سردوش‌های توربوفن فیلتردار و شیشه‌پاک‌کن مغناطیسی تا هیترهای سرامیکی کم‌مصرف؛ معرفی کاربردی‌ترین ابزارهای مدرن برای هر خانه.'],
    'home-health-monitoring-blood-pressure-smartwatch'  => ['راهنمای پایش سلامت در خانه؛ مقایسه فشارسنج دیجیتال مچی و ساعت هوشمند | مجله وروسایل', 'چگونه فشار خون، ضربان قلب و کیفیت خواب را در منزل با دقت بالا پایش کنیم؟ بررسی نکات کلیدی خرید فشارسنج سخنگو و ساعت هوشمند.'],
    'smart-kitchen-gadgets-buying-guide-pro'            => ['راهنمای خرید گجت‌های کاربردی آشپزخانه | مجله وروسایل', 'نکات کلیدی انتخاب ابزارها و لوازم هوشمند و کاربردی آشپزخانه برای صرفه‌جویی در زمان و فضا.'],
    'car-emergency-and-cleaning-accessories-checklist'  => ['راهنمای لوازم ضروری و نظافت خودرو | مجله وروسایل', 'معرفی کاربردی‌ترین تجهیزات اضطراری، پمپ باد فندکی، جاروبرقی و هولدر موبایل برای هر خودرو.'],
    'water-saving-turbo-shower-head-review'             => ['بررسی سردوش حمام توربو کم‌مصرف | مجله وروسایل', 'مزایا، نحوه کاهش مصرف آب و افزایش فشار پاشش در سردوش‌های توربو فیلتردار.'],
    'home-blood-pressure-monitor-accuracy-guide'        => ['راهنمای اندازه‌گیری دقیق فشار خون در منزل | مجله وروسایل', 'نکات استاندارد برای انتخاب و استفاده صحیح از فشارسنج دیجیتال خانگی با دقت بالا.'],
    'camping-solar-flashlight-and-thermos-guide'        => ['راهنمای انتخاب چراغ قوه خورشیدی و تجهیزات کمپینگ | مجله وروسایل', 'معیارهای مهم خرید چراغ کمپینگ شارژی، فلاسک و لوازم ضروری سفر و طبیعت‌گردی.'],
];

// Noindex transactional & private routes
if (preg_match('#^/(?:admin|admin-portal|customer|account|cart|checkout|wishlist|compare)#i', $cleanPath)) {
    $meta['title'] = (strpos($cleanPath, '/admin') === 0) ? 'پنل مدیریت | وروسایل' : 'حساب کاربری | وروسایل';
    $meta['robots'] = 'noindex, nofollow';
    header('X-Robots-Tag: noindex, nofollow');
} elseif (isset($staticPages[$cleanPath])) {
    $meta['title'] = $staticPages[$cleanPath][0];
    $meta['description'] = $staticPages[$cleanPath][1];
    if ($cleanPath === '/tracking') {
        $meta['robots'] = 'noindex, follow';
    }
} elseif (preg_match('#^/blog/([^/]+)$#i', $cleanPath, $m)) {
    $slug = urldecode($m[1]);
    if (isset($blogPages[$slug])) {
        $meta['title'] = $blogPages[$slug][0];
        $meta['description'] = $blogPages[$slug][1];
        $meta['og_type'] = 'article';
        $meta['json_ld'] = [
            '@context'         => 'https://schema.org',
            '@type'            => 'BlogPosting',
            'headline'         => $blogPages[$slug][0],
            'description'      => $blogPages[$slug][1],
            'mainEntityOfPage' => $baseUrl . '/blog/' . rawurlencode($slug),
            'image'            => $defaultLogo,
            'publisher'        => ['@type' => 'Organization', 'name' => 'فروشگاه اینترنتی وروسایل', 'url' => $baseUrl],
        ];
    } else {
        http_response_code(404);
        $meta['title'] = 'مقاله یافت نشد | وروسایل';
        $meta['robots'] = 'noindex, follow';
    }
} elseif (preg_match('#^/shop/([a-z0-9_-]+)$#i', $cleanPath, $m)) {
    $catKey = strtolower($m[1]);
    if (isset($categories[$catKey])) {
        $meta['title'] = $categories[$catKey][0] . ' | خرید آنلاین با ارسال سریع - وروسایل';
        $meta['description'] = $categories[$catKey][1];
        $meta['json_ld'] = [
            '@context' => 'https://schema.org',
            '@graph'   => [
                [
                    '@type'       => 'CollectionPage',
                    'name'        => $categories[$catKey][0],
                    'description' => $categories[$catKey][1],
                    'url'         => $baseUrl . '/shop/' . $catKey,
                ],
                [
                    '@type'           => 'BreadcrumbList',
                    'itemListElement' => [
                        ['@type' => 'ListItem', 'position' => 1, 'name' => 'صفحه اصلی', 'item' => $baseUrl . '/'],
                        ['@type' => 'ListItem', 'position' => 2, 'name' => $categories[$catKey][0], 'item' => $baseUrl . '/shop/' . $catKey],
                    ],
                ],
            ],
        ];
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
        $prod = $stmt->fetch();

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

            $rawImg = trim((string)($prod['image_url'] ?? ''));
            if ($rawImg !== '' && strpos($rawImg, 'visual:') !== 0) {
                $pImage = (strpos($rawImg, 'http://') === 0 || strpos($rawImg, 'https://') === 0)
                    ? $rawImg
                    : $baseUrl . '/' . ltrim($rawImg, '/');
            } else {
                $pImage = $defaultLogo;
            }

            // Clean, parenthesized-free Persian keyword slug for maximum SEO impact
            $cleanTitleSlug = preg_replace('/[\s_،,؛;٫\/\\|()+×*!؟?«»"\']+/u', '-', $pTitle) ?? $pTitle;
            $cleanTitleSlug = preg_replace('/-+/u', '-', $cleanTitleSlug) ?? $cleanTitleSlug;
            $cleanTitleSlug = trim($cleanTitleSlug, '-');

            $canonicalUrl = $baseUrl . '/product/' . rawurlencode((string)$prod['id']) . ($cleanTitleSlug !== '' ? ('/' . rawurlencode($cleanTitleSlug)) : '');
            $catKey = (string)($prod['category'] ?? 'home_living');
            $catName = $categories[$catKey][0] ?? 'محصولات';

            $meta['title'] = 'خرید و قیمت ' . $pTitle . ' | وروسایل';
            $meta['description'] = $pDescMeta;
            $meta['canonical'] = $canonicalUrl;
            $meta['og_type'] = 'product';
            $meta['og_image'] = $pImage;
            $meta['extra_meta'] =
                '    <meta property="product:price:amount" content="' . $pPrice . '" />' . "\n" .
                '    <meta property="product:price:currency" content="IRT" />' . "\n" .
                '    <meta property="product:availability" content="' . ($pInStock ? 'instock' : 'out of stock') . '" />' . "\n";

            $meta['json_ld'] = [
                '@context' => 'https://schema.org',
                '@graph'   => [
                    [
                        '@type'       => 'Product',
                        'name'        => $pTitle,
                        'sku'         => (string)($prod['sku'] ?: $prod['id']),
                        'image'       => [$pImage],
                        'description' => $pDescMeta,
                        'brand'       => ['@type' => 'Brand', 'name' => (string)($prod['brand'] ?: 'وروسایل')],
                        'offers'      => [
                            '@type'         => 'Offer',
                            'url'           => $canonicalUrl,
                            'priceCurrency' => 'IRR',
                            'price'         => $pPrice * 10,
                            'availability'  => $pInStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                            'itemCondition' => 'https://schema.org/NewCondition',
                            'seller'        => ['@type' => 'Organization', 'name' => 'فروشگاه اینترنتی وروسایل', 'url' => $baseUrl],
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
                ],
            ];

            $statusFa = $pInStock ? 'موجود در انبار' : 'ناموجود';
            $meta['noscript_seo'] =
                '<article style="max-width:800px;margin:24px auto;padding:16px">' .
                '<h1>' . htmlspecialchars($pTitle, ENT_QUOTES, 'UTF-8') . '</h1>' .
                '<p>قیمت: ' . number_format($pPrice) . ' تومان | وضعیت: ' . $statusFa . '</p>' .
                '<p>' . htmlspecialchars($pDescMeta, ENT_QUOTES, 'UTF-8') . '</p>' .
                '</article>';
        } else {
            http_response_code(404);
            $meta['title'] = 'محصول یافت نشد | وروسایل';
            $meta['robots'] = 'noindex, follow';
        }
    } catch (Throwable $e) {
        // Keep SPA functional if DB is temporarily unreachable
    }
}

$esc = static fn(string $v): string => htmlspecialchars($v, ENT_QUOTES, 'UTF-8');
$html = preg_replace('/<title>.*?<\/title>/isu', '<title>' . $esc($meta['title']) . '</title>', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="description"[^>]*>/isu', '<meta name="description" content="' . $esc($meta['description']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="robots"[^>]*>/isu', '<meta name="robots" content="' . $esc($meta['robots']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:type"[^>]*>/isu', '<meta property="og:type" content="' . $esc($meta['og_type']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:title"[^>]*>/isu', '<meta property="og:title" content="' . $esc($meta['title']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:description"[^>]*>/isu', '<meta property="og:description" content="' . $esc($meta['description']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+property="og:image"[^>]*>/isu', '<meta property="og:image" content="' . $esc($meta['og_image']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="twitter:title"[^>]*>/isu', '<meta name="twitter:title" content="' . $esc($meta['title']) . '" />', $html, 1) ?? $html;
$html = preg_replace('/<meta\s+name="twitter:description"[^>]*>/isu', '<meta name="twitter:description" content="' . $esc($meta['description']) . '" />', $html, 1) ?? $html;

$headAdditions =
    '    <link rel="canonical" href="' . $esc($meta['canonical']) . '" />' . "\n" .
    '    <meta property="og:url" content="' . $esc($meta['canonical']) . '" />' . "\n" .
    $meta['extra_meta'];

if ($meta['json_ld'] !== null) {
    $jsonLdStr = json_encode($meta['json_ld'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $headAdditions .= '    <script type="application/ld+json">' . $jsonLdStr . '</script>' . "\n";
}

$html = str_replace('</head>', $headAdditions . '  </head>', $html);
if ($meta['noscript_seo'] !== '') {
    $html = str_replace('<noscript>', '<noscript>' . "\n" . $meta['noscript_seo'], $html);
}

header('Content-Type: text/html; charset=utf-8');
echo $html;
