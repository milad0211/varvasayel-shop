<?php
/**
 * Varvasayel (varvasayel.ir) — Official Torob & Emalls Product Feed API
 *
 * مستندات رسمی ربات ترب (Torob API v3) و ایمالز (Emalls):
 * - پشتیبانی از متدهای `GET` و `POST` (ارسال پارامترهای `page`، `per_page` یا `limit`، `page_unique`، `page_url`).
 * - خروجی JSON صفحه‌بندی‌شده شامل کلیدهای استاندارد:
 *   `count` (تعداد کل محصولات)، `max_pages` (تعداد کل صفحات)، و آرایه `products` حاوی:
 *   `product_id` / `page_unique`، `title`، `subtitle`، `current_price` (تومان)، `old_price` (تومان)،
 *   `availability` (`instock` یا `outofstock`)، `category_name`، `image_link`، `image_links`، `page_url`، `short_desc`، `guarantee`.
 */

declare(strict_types=1);

require_once __DIR__ . '/migrate_json_to_mysql.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Accept');
header('Cache-Control: public, max-age=180');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$CATEGORY_NAMES_FA = [
    'home_living'    => 'لوازم خانه و آشپزخانه',
    'digital'        => 'لوازم دیجیتال و گجت هوشمند',
    'personal_care'  => 'آرایشی، بهداشتی و سلامت',
    'fashion'        => 'مد، پوشاک و اکسسوری',
    'sports_leisure' => 'ورزش، سفر و کمپینگ',
    'automotive'     => 'لوازم جانبی خودرو',
];

function resolveAbsoluteAssetUrl(string $rawUrl, string $baseUrl): string
{
    $trimmed = trim($rawUrl);
    if ($trimmed === '' || strpos($trimmed, 'visual:') === 0) {
        return $baseUrl . '/assets/images/varvasayel_luxury_logo_1795549406078.jpg';
    }
    if (strpos($trimmed, 'http://') === 0 || strpos($trimmed, 'https://') === 0) {
        return $trimmed;
    }
    return $baseUrl . '/' . ltrim($trimmed, '/');
}

try {
    $appConfig = loadVarvasayelAppConfig();
    $conn = connectVarvasayelPdo($appConfig);
    /** @var PDO $pdo */
    $pdo = $conn['pdo'];
    $driver = (string)$conn['driver'];
    ensureVarvasayelNormalizedSchema($pdo, $driver);

    // Ensure products table is populated from initial JSON if empty
    $totalCheck = (int)$pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
    if ($totalCheck === 0) {
        runIdempotentJsonToMysqlMigration($pdo, $driver, loadVarvasayelLegacyJsonState());
    }

    $baseUrl = 'https://varvasayel.ir';

    // Merge GET, POST form-data, and JSON body parameters (Torob sends POST or GET)
    $rawBody = (string)file_get_contents('php://input');
    $jsonBody = $rawBody !== '' ? json_decode($rawBody, true) : null;
    $params = array_merge(
        $_GET,
        $_POST,
        is_array($jsonBody) ? $jsonBody : []
    );

    $page = max(1, (int)($params['page'] ?? 1));
    $perPage = max(1, min(200, (int)($params['per_page'] ?? $params['limit'] ?? 100)));
    $singleId = trim((string)($params['page_unique'] ?? $params['product_id'] ?? ''));
    $singleUrl = trim((string)($params['page_url'] ?? ''));

    if ($singleUrl !== '' && $singleId === '') {
        if (preg_match('#/product/([^/?\#]+)#i', $singleUrl, $m)) {
            $singleId = urldecode($m[1]);
        }
    }

    if ($singleId !== '') {
        $stmt = $pdo->prepare("SELECT * FROM products WHERE id = :id OR slug = :slug OR sku = :sku LIMIT 1");
        $stmt->execute([
            ':id'   => $singleId,
            ':slug' => $singleId,
            ':sku'  => $singleId,
        ]);
        $rows = $stmt->fetchAll();
        $totalCount = count($rows);
        $maxPages = 1;
    } else {
        $totalCount = (int)$pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
        $maxPages = max(1, (int)ceil($totalCount / $perPage));
        $offset = ($page - 1) * $perPage;

        $stmt = $pdo->prepare("
            SELECT *
            FROM products
            ORDER BY in_stock DESC, featured DESC, id ASC
            LIMIT :limit OFFSET :offset
        ");
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll();
    }

    $torobProducts = [];
    foreach ($rows as $r) {
        $pid = (string)$r['id'];
        $title = (string)$r['title'];
        $subtitle = (string)($r['english_subtitle'] ?? '');
        $catKey = (string)($r['category'] ?? 'home_living');
        $catTitle = $CATEGORY_NAMES_FA[$catKey] ?? $catKey;
        $subCat = trim((string)($r['subcategory'] ?? ''));
        $fullCategory = $subCat !== '' ? ($catTitle . ' > ' . $subCat) : $catTitle;

        $currentPrice = max(0, (int)($r['final_price'] ?? 0));
        $rawCompare = isset($r['compare_at_price']) ? (int)$r['compare_at_price'] : 0;
        $comparePrice = ($rawCompare > $currentPrice && $rawCompare <= (int)round($currentPrice * 1.25))
            ? $rawCompare
            : $currentPrice;

        $stockQty = (int)($r['stock_qty'] ?? 0);
        $inStockFlag = ((int)($r['in_stock'] ?? 1)) === 1 && $stockQty > 0;
        $availability = $inStockFlag ? 'instock' : 'outofstock';

        $primaryImage = resolveAbsoluteAssetUrl((string)($r['image_url'] ?? ''), $baseUrl);
        $rawGallery = !empty($r['images_json']) ? json_decode((string)$r['images_json'], true) : [];
        $imageLinks = [];
        if (is_array($rawGallery)) {
            foreach ($rawGallery as $imgItem) {
                if (is_string($imgItem) && trim($imgItem) !== '') {
                    $absImg = resolveAbsoluteAssetUrl($imgItem, $baseUrl);
                    // Exclude third-party competitor domains from Torob/Emalls feed so hotlink blocks never break listings
                    if (stripos($absImg, 'janebijjo.ir') !== false || stripos($absImg, 'vasayelto.ir') !== false) {
                        continue;
                    }
                    if (!in_array($absImg, $imageLinks, true)) {
                        $imageLinks[] = $absImg;
                    }
                }
            }
        }
        if (empty($imageLinks)) {
            $imageLinks = [$primaryImage];
        } elseif (!in_array($primaryImage, $imageLinks, true) && stripos($primaryImage, 'janebijjo.ir') === false) {
            array_unshift($imageLinks, $primaryImage);
        }

        $specsRaw = !empty($r['specs_json']) ? json_decode((string)$r['specs_json'], true) : [];
        $registryProps = [];
        if (is_array($specsRaw)) {
            foreach ($specsRaw as $sp) {
                if (is_array($sp) && !empty($sp['label']) && isset($sp['value'])) {
                    $registryProps[(string)$sp['label']] = (string)$sp['value'];
                }
            }
        }

        $cleanSlug = preg_replace('/[^\x{0600}-\x{06FF}a-zA-Z0-9\s\-]/u', '', $title) ?? '';
        $cleanSlug = preg_replace('/[\s\-]+/u', '-', trim($cleanSlug)) ?? '';
        $cleanSlug = trim($cleanSlug, '-');
        if (mb_strlen($cleanSlug, 'UTF-8') > 70) {
            $cleanSlug = rtrim(mb_substr($cleanSlug, 0, 70, 'UTF-8'), '-');
        }
        $pageUrl = $cleanSlug !== ''
            ? ($baseUrl . '/product/' . rawurlencode($pid) . '/' . rawurlencode($cleanSlug))
            : ($baseUrl . '/product/' . rawurlencode($pid));

        $torobProducts[] = [
            // Official Torob v3 & Emalls standard keys
            'product_id'    => $pid,
            'page_unique'   => $pid,
            'sku'           => (string)($r['sku'] ?? $pid),
            'title'         => $title,
            'name'          => $title,
            'subtitle'      => $subtitle,
            'current_price' => $currentPrice,
            'price'         => $currentPrice,
            'old_price'     => $comparePrice,
            'availability'  => $availability,
            'is_available'  => $inStockFlag,
            'stock'         => $stockQty,
            'category_name' => $fullCategory,
            'brand'         => (string)($r['brand'] ?? 'Varvasayel Original'),
            'image_link'    => $primaryImage,
            'image_links'   => $imageLinks,
            'page_url'      => $pageUrl,
            'short_desc'    => (string)($r['short_description'] ?? ''),
            'guarantee'     => (string)($r['warranty'] ?? 'گارانتی اصالت و سلامت فیزیکی وروسایل'),
            'registry'      => $registryProps,
        ];
    }

    echo json_encode([
        'ok'          => true,
        'store'       => 'فروشگاه اینترنتی وروسایل (varvasayel.ir)',
        'currency'    => 'IRT',
        'page'        => $page,
        'per_page'    => $perPage,
        'count'       => $totalCount,
        'total_items' => $totalCount,
        'max_pages'   => $maxPages,
        'total_pages' => $maxPages,
        'products'    => $torobProducts,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'ok'    => false,
        'error' => 'خطا در تولید فید محصولات ترب و ایمالز: ' . $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
