<?php
/**
 * Varvasayel (varvasayel.ir) — Dynamic XML Sitemap Generator (Google & Bing)
 *
 * این اسکریپت در `.htaccess` به مسیر `/sitemap.xml` نگاشت شده است و به‌صورت پویا:
 * ۱. صفحات اصلی، دسته‌بندی‌ها و صفحات راهنمای فروشگاه
 * ۲. تمامی مقالات مجله تخصصی وروسایل (`/blog/{slug}`)
 * ۳. تمامی محصولات فعال موجود در جدول MySQL `products` (`/product/{id}`) به همراه تگ `<image:image>`
 * را در قالب استاندارد `sitemaps.org` تولید می‌کند.
 */

declare(strict_types=1);

require_once __DIR__ . '/migrate_json_to_mysql.php';

header('Content-Type: application/xml; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: public, max-age=600');

$baseUrl = 'https://varvasayel.ir';
$today = date('Y-m-d');

$staticRoutes = [
    ['loc' => $baseUrl . '/',                      'changefreq' => 'daily',   'priority' => '1.0'],
    ['loc' => $baseUrl . '/shop/all',              'changefreq' => 'daily',   'priority' => '0.95'],
    ['loc' => $baseUrl . '/yalda',                 'changefreq' => 'daily',   'priority' => '0.95'],
    ['loc' => $baseUrl . '/shop/home_living',      'changefreq' => 'daily',   'priority' => '0.9'],
    ['loc' => $baseUrl . '/shop/digital',          'changefreq' => 'daily',   'priority' => '0.9'],
    ['loc' => $baseUrl . '/shop/personal_care',    'changefreq' => 'daily',   'priority' => '0.9'],
    ['loc' => $baseUrl . '/shop/fashion',          'changefreq' => 'daily',   'priority' => '0.85'],
    ['loc' => $baseUrl . '/shop/sports_leisure',   'changefreq' => 'daily',   'priority' => '0.85'],
    ['loc' => $baseUrl . '/shop/automotive',       'changefreq' => 'daily',   'priority' => '0.85'],
    ['loc' => $baseUrl . '/blog',                  'changefreq' => 'weekly',  'priority' => '0.85'],
    ['loc' => $baseUrl . '/tracking',              'changefreq' => 'monthly', 'priority' => '0.7'],
    ['loc' => $baseUrl . '/about',                 'changefreq' => 'monthly', 'priority' => '0.6'],
    ['loc' => $baseUrl . '/contact',               'changefreq' => 'monthly', 'priority' => '0.6'],
    ['loc' => $baseUrl . '/faq',                   'changefreq' => 'monthly', 'priority' => '0.65'],
    ['loc' => $baseUrl . '/shipping',              'changefreq' => 'monthly', 'priority' => '0.6'],
    ['loc' => $baseUrl . '/returns',               'changefreq' => 'monthly', 'priority' => '0.6'],
    ['loc' => $baseUrl . '/privacy',               'changefreq' => 'monthly', 'priority' => '0.5'],
];

$blogSlugDates = [];
$blogSsrFile = __DIR__ . '/blog_posts_ssr.json';
if (is_file($blogSsrFile)) {
    $rawBlogJson = @file_get_contents($blogSsrFile);
    $decodedBlogs = is_string($rawBlogJson) ? json_decode($rawBlogJson, true) : null;
    if (is_array($decodedBlogs)) {
        foreach ($decodedBlogs as $bp) {
            if (is_array($bp) && !empty($bp['slug'])) {
                $s = trim((string)$bp['slug']);
                $d = trim((string)($bp['dateIso'] ?? $today));
                $blogSlugDates[$s] = (preg_match('/^\d{4}-\d{2}-\d{2}/', $d, $dm)) ? $dm[0] : $today;
            }
        }
    }
}

if (empty($blogSlugDates)) {
    $fallbackSlugs = [
        'turbo-jet-fan-48v-buying-guide-car-home-cleaning',
        'wireless-bulb-security-camera-v380-a9-buying-setup-guide',
        'home-cordless-drill-47pcs-socket-wrench-toolbox-buying-guide',
        'yalda-1405-best-practical-gifts-buying-guide',
        'winter-1405-heater-humidifier-health-buying-guide',
        'black-friday-iran-shopping-guide',
        'best-gadgets-black-friday-deals',
        'best-midrange-smartphones-buying-guide',
        'best-fast-car-chargers-and-holders-guide',
        'car-emergency-and-smart-accessories-checklist',
        'high-pressure-car-wash-spray-nozzle-guide',
        'car-interior-organizer-accessories-guide',
        'smart-home-and-kitchen-gadgets-guide',
        'home-health-monitoring-blood-pressure-smartwatch',
        'smart-home-kitchen-practical-gadgets-guide',
        'fascial-gun-muscle-massager-neck-heat-pad-guide',
    ];
    foreach ($fallbackSlugs as $s) {
        $blogSlugDates[$s] = $today;
    }
}
$blogSlugs = array_keys($blogSlugDates);

$products = [];
try {
    $appConfig = loadVarvasayelAppConfig();
    $conn = connectVarvasayelPdo($appConfig);
    /** @var PDO $pdo */
    $pdo = $conn['pdo'];
    $driver = (string)$conn['driver'];
    ensureVarvasayelNormalizedSchema($pdo, $driver);

    $count = (int)$pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
    if ($count === 0) {
        runIdempotentJsonToMysqlMigration($pdo, $driver, loadVarvasayelLegacyJsonState());
    }

    $stmt = $pdo->query("
        SELECT id, title, image_url, in_stock, featured, updated_at
        FROM products
        ORDER BY in_stock DESC, featured DESC, id ASC
    ");
    if ($stmt) {
        $products = $stmt->fetchAll();
    }

    // Load any dynamic blog posts saved in `settings` table
    $blogStmt = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'blog_posts' LIMIT 1");
    $blogStmt->execute();
    $blogRow = $blogStmt->fetch();
    if ($blogRow && !empty($blogRow['setting_value'])) {
        $dynamicPosts = json_decode((string)$blogRow['setting_value'], true);
        if (is_array($dynamicPosts)) {
            foreach ($dynamicPosts as $dp) {
                if (is_array($dp) && !empty($dp['slug']) && !in_array((string)$dp['slug'], $blogSlugs, true)) {
                    $blogSlugs[] = (string)$dp['slug'];
                }
            }
        }
    }
} catch (Throwable $e) {
    // Fallback to static routes if DB is temporarily unreachable
}

echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n";
echo '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">' . "\n";

// 1. Static & Category Pages
foreach ($staticRoutes as $route) {
    echo "  <url>\n";
    echo "    <loc>" . htmlspecialchars($route['loc'], ENT_XML1, 'UTF-8') . "</loc>\n";
    echo "    <lastmod>{$today}</lastmod>\n";
    echo "    <changefreq>{$route['changefreq']}</changefreq>\n";
    echo "    <priority>{$route['priority']}</priority>\n";
    echo "  </url>\n";
}

// 2. Blog Posts
foreach ($blogSlugs as $slug) {
    $loc = $baseUrl . '/blog/' . rawurlencode($slug);
    $bLastmod = $blogSlugDates[$slug] ?? $today;
    echo "  <url>\n";
    echo "    <loc>" . htmlspecialchars($loc, ENT_XML1, 'UTF-8') . "</loc>\n";
    echo "    <lastmod>{$bLastmod}</lastmod>\n";
    echo "    <changefreq>weekly</changefreq>\n";
    echo "    <priority>0.85</priority>\n";
    echo "  </url>\n";
}

// 3. Active Store Products
foreach ($products as $prod) {
    $pid = trim((string)($prod['id'] ?? ''));
    if ($pid === '') continue;

    $pTitle = trim((string)($prod['title'] ?? ''));
    $pLower = function_exists('mb_strtolower') ? mb_strtolower($pTitle, 'UTF-8') : strtolower($pTitle);
    $titleSlug = preg_replace('/[\s_،,؛;٫\/\\|()+×*!؟?«»"\']+/u', '-', $pLower) ?? $pLower;
    $titleSlug = preg_replace('/-+/u', '-', $titleSlug) ?? $titleSlug;
    $titleSlug = trim($titleSlug, '-');

    $loc = $baseUrl . '/product/' . rawurlencode($pid) . ($titleSlug !== '' ? ('/' . rawurlencode($titleSlug)) : '');
    $rawDate = trim((string)($prod['updated_at'] ?? ''));
    $lastmod = ($rawDate !== '' && strlen($rawDate) >= 10) ? substr($rawDate, 0, 10) : $today;
    $priority = ((int)($prod['in_stock'] ?? 1)) === 1
        ? (((int)($prod['featured'] ?? 0)) === 1 ? '0.90' : '0.85')
        : '0.65';

    $imgUrl = trim((string)($prod['image_url'] ?? ''));
    if ($imgUrl !== '' && strpos($imgUrl, 'visual:') !== 0) {
        if (strpos($imgUrl, 'http://') !== 0 && strpos($imgUrl, 'https://') !== 0) {
            $imgUrl = $baseUrl . '/' . ltrim($imgUrl, '/');
        }
    } else {
        $imgUrl = '';
    }

    echo "  <url>\n";
    echo "    <loc>" . htmlspecialchars($loc, ENT_XML1, 'UTF-8') . "</loc>\n";
    echo "    <lastmod>" . htmlspecialchars($lastmod, ENT_XML1, 'UTF-8') . "</lastmod>\n";
    echo "    <changefreq>daily</changefreq>\n";
    echo "    <priority>{$priority}</priority>\n";
    if ($imgUrl !== '') {
        echo "    <image:image>\n";
        echo "      <image:loc>" . htmlspecialchars($imgUrl, ENT_XML1, 'UTF-8') . "</image:loc>\n";
        echo "      <image:title>" . htmlspecialchars((string)($prod['title'] ?? ''), ENT_XML1, 'UTF-8') . "</image:title>\n";
        echo "    </image:image>\n";
    }
    echo "  </url>\n";
}

echo "</urlset>\n";
