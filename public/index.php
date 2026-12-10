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
    $slug = preg_replace('/[\s_،,؛;٫\/\\|()+×*!؟?«»"\']+/u', '-', trim($title)) ?? trim($title);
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

$blogPages = [
    'yalda-1405-best-practical-gifts-buying-guide'      => ['راهنمای جامع خرید بهترین هدیه شب یلدا ۱۴۰۵؛ ۱۵ انتخاب کاربردی برای همه سنین | وروسایل', 'بهترین ایده‌های کاربردی خرید هدیه شب یلدا ۱۴۰۵ بر اساس بودجه برای خانم‌ها، آقایان، والدین و دورهمی خانوادگی با ارسال سریع سراسری از وروسایل.', '/assets/images/blog_black_friday_gadgets.jpg'],
    'winter-1405-heater-humidifier-health-buying-guide' => ['راهنمای خرید هیتر برقی کم‌مصرف، بخور سرد و فشارسنج خانگی برای زمستان ۱۴۰۵ | وروسایل', 'نکات طلایی انتخاب هیتر برقی ریموت‌دار ایمن، بخور سرد رومیزی طرح شعله و فشارسنج خانگی دقیق برای زمستان و مراقبت از سلامت خانواده در وروسایل.', '/assets/images/blog_kitchen_home_gadgets.jpg'],
    'black-friday-iran-shopping-guide'                  => ['راهنمای جامع خرید بلک فرایدی؛ چطور در جمعه سیاه بیشترین تخفیف واقعی را بگیریم؟ | وروسایل', 'ترفندهای طلایی شکار تخفیف واقعی در بلک فرایدی ایران، مقایسه قیمت واقعی و خرید مطمئن با پرداخت امن شاپرک و ارسال سریع در فروشگاه وروسایل.', '/assets/images/blog_black_friday_guide.jpg'],
    'best-gadgets-black-friday-deals'                   => ['بهترین گجت‌ها و لوازم کاربردی برای خرید در بلک فرایدی با تخفیف شگفت‌انگیز | وروسایل', 'گلچین پرفروش‌ترین گجت‌های هوشمند، ساعت و هیترهای کم‌مصرف برای شکار در بلک فرایدی همراه با بررسی ارزش خرید و ارسال سریع.', '/assets/images/blog_black_friday_gadgets.jpg'],
    'car-emergency-and-smart-accessories-checklist'      => ['چک‌لیست کاربردی‌ترین لوازم جانبی و تجهیزات اضطراری خودرو | وروسایل', 'از پمپ باد فندکی اتوماتیک و جاروبرقی پرتابل تا ضربه‌گیرهای اسپرت درب خودرو و هولدرهای بدون لرزش؛ ابزارهای نجات‌بخش در سفر و ترافیک.', '/assets/images/blog_car_emergency_gear.jpg'],
    'smart-home-kitchen-practical-gadgets-guide'        => ['۷ گجت مدرن و ارزان‌قیمت خانه و آشپزخانه برای صرفه‌جویی در زمان و هزینه روزمره | وروسایل', 'معرفی فویل آلومینیومی نسوز پشت چسبدار، سردوش‌های افزایش فشار توربو فیلتردار و گجت‌های کم‌مصرف برای تحول آشپزخانه و خانه.', '/assets/images/blog_kitchen_home_gadgets.jpg'],
    'best-midrange-smartphones-buying-guide'            => ['راهنمای جامع خرید بهترین گوشی‌های میان‌رده و خوش‌قیمت بازار | مجله وروسایل', 'بررسی و مقایسه دقیق بهترین گوشی‌های میان‌رده شیائومی، سامسونگ و موتورولا از نظر کیفیت دوربین، تراشه، دوام باتری و لوازم جانبی محافظتی.', '/assets/images/blog_black_friday_gadgets.jpg'],
    'best-fast-car-chargers-and-holders-guide'          => ['راهنمای خرید بهترین شارژر فندکی و هولدر موبایل خودرو | مجله وروسایل', 'بررسی تفاوت پروتکل‌های شارژ سریع PD 3.0 و QC 4.0 در شارژرهای فندکی و معرفی استانداردترین پایه‌های نگهدارنده مغناطیسی خودرو.', '/assets/images/blog_car_emergency_gear.jpg'],
    'smart-home-and-kitchen-gadgets-guide'              => ['۱۰ وسیله کاربردی خانه و آشپزخانه برای صرفه‌جویی در زمان و هزینه | مجله وروسایل', 'از سردوش‌های توربوفن فیلتردار و شیشه‌پاک‌کن مغناطیسی تا هیترهای سرامیکی کم‌مصرف؛ معرفی کاربردی‌ترین ابزارهای مدرن برای هر خانه.', '/assets/images/blog_kitchen_home_gadgets.jpg'],
    'home-health-monitoring-blood-pressure-smartwatch'  => ['راهنمای پایش سلامت در خانه؛ مقایسه فشارسنج دیجیتال مچی و ساعت هوشمند | مجله وروسایل', 'چگونه فشار خون، ضربان قلب و کیفیت خواب را در منزل با دقت بالا پایش کنیم؟ بررسی نکات کلیدی خرید فشارسنج سخنگو و ساعت هوشمند.', '/assets/images/blog_fascial_gun_massager_guide.jpg'],
    'smart-kitchen-gadgets-buying-guide-pro'            => ['راهنمای خرید گجت‌های کاربردی آشپزخانه | مجله وروسایل', 'نکات کلیدی انتخاب ابزارها و لوازم هوشمند و کاربردی آشپزخانه برای صرفه‌جویی در زمان و فضا.', '/assets/images/blog_kitchen_home_gadgets.jpg'],
    'car-emergency-and-cleaning-accessories-checklist'  => ['راهنمای لوازم ضروری و نظافت خودرو | مجله وروسایل', 'معرفی کاربردی‌ترین تجهیزات اضطراری، پمپ باد فندکی، جاروبرقی و هولدر موبایل برای هر خودرو.', '/assets/images/blog_car_emergency_gear.jpg'],
    'water-saving-turbo-shower-head-review'             => ['بررسی سردوش حمام توربو کم‌مصرف | مجله وروسایل', 'مزایا، نحوه کاهش مصرف آب و افزایش فشار پاشش در سردوش‌های توربو فیلتردار.', '/assets/images/blog_kitchen_home_gadgets.jpg'],
    'home-blood-pressure-monitor-accuracy-guide'        => ['راهنمای اندازه‌گیری دقیق فشار خون در منزل | مجله وروسایل', 'نکات استاندارد برای انتخاب و استفاده صحیح از فشارسنج دیجیتال خانگی با دقت بالا.', '/assets/images/blog_fascial_gun_massager_guide.jpg'],
    'camping-solar-flashlight-and-thermos-guide'        => ['راهنمای انتخاب چراغ قوه خورشیدی و تجهیزات کمپینگ | مجله وروسایل', 'معیارهای مهم خرید چراغ کمپینگ شارژی، فلاسک و لوازم ضروری سفر و طبیعت‌گردی.', '/assets/images/blog_black_friday_gadgets.jpg'],
    'high-pressure-car-wash-spray-nozzle-guide'         => ['راهنمای خرید سرشلنگ کارواش فشار قوی و شستشوی اصولی خودرو در منزل | مجله وروسایل', 'مقایسه انواع سرشلنگ‌های فلزی و توربو کارواش خانگی برای صرفه‌جویی در مصرف آب و شستشوی بی‌نقص بدنه خودرو.', '/assets/images/blog_carwash_nozzle_guide.jpg'],
    'car-interior-organizer-accessories-guide'          => ['راهنمای انتخاب نظم‌دهنده صندوق و داخل کابین خودرو | مجله وروسایل', 'معرفی بهترین باکس‌های نظم‌دهنده صندوق عقب، جیب بغل صندلی و اکسسوری‌های مرتب‌سازی فضای داخلی خودرو.', '/assets/images/blog_car_organizer_accessories.jpg'],
    'fascial-gun-muscle-massager-neck-heat-pad-guide'   => ['راهنمای خرید ماساژور تفنگی عضلات و کمربند گرم‌کننده گردن و کمر | مجله وروسایل', 'بررسی تخصصی مزایای ماساژور تفنگی (Fascial Gun) برای رفع گرفتگی عضلات پس از کار و ورزش همراه با نکات خرید مدل مناسب.', '/assets/images/blog_fascial_gun_massager_guide.jpg'],
];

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
    if (isset($blogPages[$slug])) {
        $bTitle = $blogPages[$slug][0];
        $bDesc = $blogPages[$slug][1];
        $bImg = $resolveAbsoluteImage((string)($blogPages[$slug][2] ?? $defaultLogo));
        $bUrl = $baseUrl . '/blog/' . rawurlencode($slug);
        $meta['title'] = $bTitle;
        $meta['description'] = $bDesc;
        $meta['canonical'] = $bUrl;
        $meta['og_type'] = 'article';
        $meta['og_image'] = $bImg;
        $meta['json_ld'] = [
            '@context' => 'https://schema.org',
            '@graph'   => [
                [
                    '@type'            => 'BlogPosting',
                    'headline'         => $bTitle,
                    'description'      => $bDesc,
                    'mainEntityOfPage' => $bUrl,
                    'image'            => [$bImg],
                    'datePublished'    => '2026-11-26T08:00:00+03:30',
                    'dateModified'     => date('Y-m-d') . 'T08:00:00+03:30',
                    'inLanguage'       => 'fa-IR',
                    'author'           => ['@type' => 'Organization', 'name' => 'تحریریه تخصصی وروسایل', 'url' => $baseUrl],
                    'publisher'        => [
                        '@type' => 'Organization',
                        'name'  => 'فروشگاه اینترنتی وروسایل',
                        'url'   => $baseUrl,
                        'logo'  => ['@type' => 'ImageObject', 'url' => $defaultLogo],
                    ],
                ],
                [
                    '@type'           => 'BreadcrumbList',
                    'itemListElement' => [
                        ['@type' => 'ListItem', 'position' => 1, 'name' => 'صفحه اصلی', 'item' => $baseUrl . '/'],
                        ['@type' => 'ListItem', 'position' => 2, 'name' => 'مجله وروسایل', 'item' => $baseUrl . '/blog'],
                        ['@type' => 'ListItem', 'position' => 3, 'name' => $bTitle, 'item' => $bUrl],
                    ],
                ],
            ],
        ];
        $meta['noscript_seo'] =
            '<article style="max-width:860px;margin:24px auto;padding:16px">' .
            '<h1>' . $esc($bTitle) . '</h1>' .
            '<p>' . $esc($bDesc) . '</p>' .
            '<p><a href="' . $baseUrl . '/blog">بازگشت به مجله وروسایل</a> | <a href="' . $baseUrl . '/shop/all">مشاهده همه محصولات</a></p>' .
            '</article>';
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
            $canonicalUrl = $baseUrl . '/product/' . rawurlencode((string)$prod['id']) . ($cleanTitleSlug !== '' ? ('/' . rawurlencode($cleanTitleSlug)) : '');
            $catKey = (string)($prod['category'] ?? 'home_living');
            $catName = $categories[$catKey][0] ?? 'محصولات';

            $pCompareRaw = isset($prod['compare_at_price']) ? (int)$prod['compare_at_price'] : 0;
            $pOldPrice = ($pCompareRaw > $pPrice) ? $pCompareRaw : $pPrice;
            $pWarranty = trim((string)($prod['warranty'] ?? '')) ?: '۷ روز ضمانت سلامت فیزیکی و اصالت کالا در وروسایل';

            $meta['title'] = 'خرید و قیمت ' . $pTitle . ' | وروسایل';
            $meta['description'] = $pDescMeta;
            $meta['canonical'] = $canonicalUrl;
            $meta['og_type'] = 'product';
            $meta['og_image'] = $pImage;
            $meta['extra_meta'] =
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
if ($meta['noscript_seo'] !== '') {
    $html = str_replace('<noscript>', '<noscript>' . "\n" . $meta['noscript_seo'], $html);
}

header('Content-Type: text/html; charset=utf-8');
echo $html;
