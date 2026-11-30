<?php
/**
 * Varvasayel (varvasayel.ir) — One-Time Product Image Localizer (cPanel CLI)
 * Usage: /usr/local/bin/php /home/YOUR_USER/public_html/api/localize_images.php
 * Delete this file after successful run.
 */
declare(strict_types=1);

require_once __DIR__ . '/sync_mihanstore.php';

$appConfig = loadVarvasayelAppConfig();
if (!verifyCronOrCliAuthorization($appConfig)) {
    http_response_code(403);
    exit("Forbidden\n");
}
if (PHP_SAPI === 'cli') {
    @set_time_limit(0);
}

$conn = connectVarvasayelPdo($appConfig);
$pdo = $conn['pdo'];
$uploadsDir = (realpath(__DIR__ . '/..') ?: dirname(__DIR__)) . '/uploads/products';
if (!is_dir($uploadsDir)) {
    @mkdir($uploadsDir, 0755, true);
}

$fetchLocal = static function (string $url, string $dir): ?string {
    $url = trim($url);
    if ($url === '' || strpos($url, '/uploads/products/') === 0) return $url;
    if (!preg_match('#^https?://#i', $url)) return null;
    $hash = sha1($url);
    $localPath = $dir . '/' . $hash . '.webp';
    $publicRel = '/uploads/products/' . $hash . '.webp';
    if (file_exists($localPath) && filesize($localPath) > 300) return $publicRel;
    foreach (['https://wsrv.nl/?url=' . rawurlencode($url) . '&w=800&output=webp&q=84', $url] as $cand) {
        $ch = curl_init($cand);
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_TIMEOUT => 10,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; VarvasayelLocalizer/5.1)',
        ]);
        $bytes = curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $ctype = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        curl_close($ch);
        if ($code >= 200 && $code < 300 && $bytes !== false && strlen($bytes) > 300 && stripos($ctype, 'image/') === 0) {
            @file_put_contents($localPath, $bytes);
            return $publicRel;
        }
    }
    return null;
};

$rows = $pdo->query("SELECT id, image_url, images_json FROM products")->fetchAll();
$upd = $pdo->prepare("UPDATE products SET image_url = :img, images_json = :imgs WHERE id = :id");
$okCount = 0;

foreach ($rows as $r) {
    $main = $fetchLocal((string)$r['image_url'], $uploadsDir) ?: (string)$r['image_url'];
    $gallery = !empty($r['images_json']) ? (json_decode((string)$r['images_json'], true) ?: []) : [];
    $newGal = [];
    foreach ($gallery as $g) {
        if (!is_string($g) || trim($g) === '') continue;
        $newGal[] = $fetchLocal($g, $uploadsDir) ?: $g;
    }
    $upd->execute([
        ':img' => $main,
        ':imgs' => json_encode($newGal, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ':id' => $r['id'],
    ]);
    if (strpos($main, '/uploads/products/') === 0) $okCount++;
}

echo json_encode(['ok' => true, 'localized_products' => $okCount, 'total' => count($rows)], JSON_UNESCAPED_UNICODE) . "\n";
