<?php
/**
 * Varvasayel (varvasayel.ir) — Production E-Commerce Backend Engine (PHP 8.2+ / MySQL PDO) v4.0
 *
 * معماری و تضمین‌های امنیتی:
 * ۱. جداسازی کامل تنظیمات محرمانه در `api/config.php` (عدم ذخیره کلیدها در کد، محافظت در برابر رونویسی OTA).
 * ۲. استفاده انحصاری از MySQL PDO (InnoDB utf8mb4_unicode_ci) با Prepared Statements و تراکنش‌های اتمیک SQL
 *    (`beginTransaction` / `commit` / `rollBack`) روی جداول استاندارد:
 *    `products`, `orders`, `order_items`, `transactions`, `installment_requests`, `sync_logs`, `settings`, `admin_users`, `stock_reservations`.
 * ۳. محاسبه ۱۰۰٪ سمت سرور قیمت کالاها، تخفیف، هزینه ارسال و رزرو ۱۵ دقیقه‌ای موجودی از جدول `products`.
 * ۴. احراز هویت مدیر با `password_hash` / `password_verify` (Argon2id / Bcrypt) از جدول `admin_users`،
 *    امضای توکن JWT با `ADMIN_JWT_SECRET`، کوکی `HttpOnly; Secure; SameSite=Strict`، توکن CSRF و محدودیت ۵ تلاش ناموفق (Rate Limiting).
 * ۵. محافظت کامل پنل مشتری در برابر IDOR، اعتبارسنجی سمت سرور توکن گوگل، ابطال نشست‌های قبلی پس از تغییر رمز عبور،
 *    و احراز مالکیت ۱۱ رقمی سفارش پیش از نمایش اطلاعات رهگیری مرسوله.
 */

declare(strict_types=1);
@ini_set('display_errors', '0');
error_reporting(E_ALL & ~E_NOTICE & ~E_DEPRECATED);

require_once __DIR__ . '/migrate_json_to_mysql.php';

$allowedOrigins = [
    'https://varvasayel.ir',
    'https://www.varvasayel.ir',
];
$reqOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($reqOrigin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $reqOrigin);
    header('Access-Control-Allow-Credentials: true');
} else {
    header('Access-Control-Allow-Origin: https://varvasayel.ir');
    header('Access-Control-Allow-Credentials: true');
}
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-CSRF-Token, X-Customer-Token, X-Cron-Secret');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Content-Type: application/json; charset=utf-8');

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(200);
    echo json_encode(['ok' => true]);
    exit;
}

$appConfig = loadVarvasayelAppConfig();
$connInfo = connectVarvasayelPdo($appConfig);
/** @var PDO $pdo */
$pdo = $connInfo['pdo'];
$dbDriver = (string)$connInfo['driver'];

ensureVarvasayelNormalizedSchema($pdo, $dbDriver);

/**
 * Normalizes Persian and Arabic digits to ASCII digits (0-9).
 */
function normalizePersianDigitsPhp(string $str): string {
    $persian = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹','٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    $ascii   = ['0','1','2','3','4','5','6','7','8','9','0','1','2','3','4','5','6','7','8','9'];
    return str_replace($persian, $ascii, $str);
}

/**
 * Reads a JSON value from the `settings` table via PDO prepared statement.
 */
function pdoGetSetting(PDO $pdo, string $key, $default = null) {
    $stmt = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = :k LIMIT 1");
    $stmt->execute([':k' => $key]);
    $row = $stmt->fetch();
    if (!$row || !isset($row['setting_value'])) {
        return $default;
    }
    $decoded = json_decode((string)$row['setting_value'], true);
    return ($decoded !== null) ? $decoded : $default;
}

/**
 * Upserts a JSON value into the `settings` table via PDO prepared statement.
 */
function pdoSetSetting(PDO $pdo, string $driver, string $key, $value): void {
    $encoded = json_encode($value, JSON_UNESCAPED_UNICODE);
    if ($driver === 'mysql') {
        $stmt = $pdo->prepare("
            INSERT INTO `settings` (`setting_key`, `setting_value`)
            VALUES (:k, :v)
            ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`)
        ");
    } else {
        $stmt = $pdo->prepare("
            INSERT INTO settings (setting_key, setting_value)
            VALUES (:k, :v)
            ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value
        ");
    }
    $stmt->execute([':k' => $key, ':v' => $encoded]);
}

/**
 * Auto-migrates existing JSON store data into PDO tables once if the `products` table is empty.
 */
function bootstrapPdoFromLegacyJsonIfEmpty(PDO $pdo, string $driver): void {
    $countStmt = $pdo->query("SELECT COUNT(*) AS cnt FROM products");
    $row = $countStmt ? $countStmt->fetch() : null;
    if ($row && (int)($row['cnt'] ?? 0) > 0) {
        return;
    }
    $parentDir = @dirname(__DIR__, 2);
    $candidatePaths = [
        ($parentDir ? $parentDir . '/.varvasayel_private_data/varvasayel_store_db.json' : ''),
        __DIR__ . '/storage/varvasayel_store_db.json',
        __DIR__ . '/storage/store_data.json',
    ];
    foreach ($candidatePaths as $path) {
        if ($path !== '' && file_exists($path)) {
            $raw = @file_get_contents($path);
            $dec = $raw ? json_decode($raw, true) : null;
            if (is_array($dec) && !empty($dec['products'])) {
                runIdempotentJsonToMysqlMigration($pdo, $driver, $dec);
                return;
            }
        }
    }
}

bootstrapPdoFromLegacyJsonIfEmpty($pdo, $dbDriver);

/**
 * Automatically syncs local WebP image paths to the products table if external URLs are still present.
 */
function syncLocalProductImagesToPdoIfAvailable(PDO $pdo): void {
    try {
        $chk = $pdo->query("SELECT COUNT(*) AS cnt FROM products WHERE image_url LIKE 'http%'");
        $row = $chk ? $chk->fetch() : null;
        if ($row && (int)($row['cnt'] ?? 0) > 0) {
            $jsonPath = __DIR__ . '/storage/varvasayel_store_db.json';
            if (file_exists($jsonPath)) {
                $raw = @file_get_contents($jsonPath);
                $dec = $raw ? json_decode($raw, true) : null;
                if (is_array($dec) && !empty($dec['products'])) {
                    $upd = $pdo->prepare("UPDATE products SET image_url = :img, images_json = :imgs WHERE id = :id");
                    foreach ($dec['products'] as $p) {
                        if (!empty($p['image']) && strpos((string)$p['image'], '/uploads/products/') === 0) {
                            $upd->execute([
                                ':img'  => (string)$p['image'],
                                ':imgs' => json_encode($p['images'] ?? [], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                                ':id'   => (string)$p['id'],
                            ]);
                        }
                    }
                }
            }
        }
    } catch (Throwable $e) {
        // Silently continue if database table is not yet initialized
    }
}

syncLocalProductImagesToPdoIfAvailable($pdo);

// Self-heal legacy /uploads/avatars/.htaccess & /uploads/receipts/.htaccess that contained `-ExecCGI`
// (cPanel/LiteSpeed shared hosts return HTTP 500 for static files when -ExecCGI is present in a subfolder .htaccess)
(static function (): void {
    $safeHt = "Options -Indexes\n<IfModule mod_headers.c>\n  Header set X-Content-Type-Options \"nosniff\"\n</IfModule>\n<FilesMatch \"\\.(php|phtml|php3|php4|php5|php7|php8|phar|pl|py|jsp|asp|sh|cgi|svg|html|htm|js)$\">\n  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n</FilesMatch>\n";
    foreach (['avatars', 'receipts'] as $sub) {
        $htFile = dirname(__DIR__) . '/uploads/' . $sub . '/.htaccess';
        if (is_file($htFile)) {
            $cur = (string)@file_get_contents($htFile);
            if (stripos($cur, 'ExecCGI') !== false) {
                @file_put_contents($htFile, $safeHt);
            }
        }
    }
})();

// ============================================================================
// 1. ADMIN AUTHENTICATION (`admin_users` PDO TABLE + JWT + RATE LIMITING)
// ============================================================================
function getAdminJwtSecret(array $appConfig): string {
    $sec = trim((string)($appConfig['security']['ADMIN_JWT_SECRET'] ?? ''));
    return $sec !== '' ? $sec : hash('sha256', __FILE__ . ':vrv_admin_jwt_fallback_v5');
}

function getCustomerJwtSecret(array $appConfig): string {
    $sec = trim((string)($appConfig['security']['CUSTOMER_JWT_SECRET'] ?? ''));
    return $sec !== '' ? $sec : hash('sha256', getAdminJwtSecret($appConfig) . ':vrv_customer_jwt_v5');
}

function ensureDefaultAdminUserInPdo(PDO $pdo, array $appConfig): ?array {
    $defaultUser = strtolower(trim((string)($appConfig['security']['ADMIN_DEFAULT_USER'] ?? 'admin'))) ?: 'admin';
    $stmt = $pdo->prepare("SELECT id, username, password_hash, role FROM admin_users WHERE username = :u LIMIT 1");
    $stmt->execute([':u' => $defaultUser]);
    $row = $stmt->fetch();
    if ($row) {
        return $row;
    }

    $initPass = trim((string)($appConfig['security']['ADMIN_INITIAL_PASSWORD'] ?? $appConfig['security']['ADMIN_DEFAULT_PASSWORD'] ?? ''));
    if ($initPass === '') {
        return null;
    }

    $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
    $defaultPin = trim((string)($appConfig['security']['ADMIN_DEFAULT_PIN'] ?? '0000')) ?: '0000';
    $compositeHash = password_hash('vrv_pepper_v5:' . $defaultUser . ':' . $initPass . ':' . $defaultPin, $algo);
    $ins = $pdo->prepare("INSERT INTO admin_users (username, password_hash, role) VALUES (:u, :h, 'superadmin')");
    $ins->execute([':u' => $defaultUser, ':h' => $compositeHash]);

    return [
        'id'            => (int)$pdo->lastInsertId(),
        'username'      => $defaultUser,
        'password_hash' => $compositeHash,
        'role'          => 'superadmin',
    ];
}

function verifyAdminCredentialsPdo(PDO $pdo, array $appConfig, string $username, string $password, string $pin): bool {
    $u = strtolower(trim(normalizePersianDigitsPhp($username)));
    $p = normalizePersianDigitsPhp($password);
    $k = trim(normalizePersianDigitsPhp($pin));

    ensureDefaultAdminUserInPdo($pdo, $appConfig);

    $stmt = $pdo->prepare("SELECT id, username, password_hash, role FROM admin_users WHERE username = :u LIMIT 1");
    $stmt->execute([':u' => $u]);
    $adminRow = $stmt->fetch();
    if (!$adminRow) {
        return false;
    }

    $storedHash = (string)($adminRow['password_hash'] ?? '');
    $composite = 'vrv_pepper_v5:' . $u . ':' . $p . ':' . $k;

    if ($storedHash !== '' && (password_verify($composite, $storedHash) || password_verify($p, $storedHash))) {
        return true;
    }

    return false;
}

function checkAndRecordLoginRateLimitPdo(PDO $pdo, string $driver, array $appConfig, string $ip, bool $loginSucceeded): array {
    $maxAttempts = (int)($appConfig['security']['MAX_LOGIN_ATTEMPTS'] ?? 5);
    $windowSeconds = (int)($appConfig['security']['LOCKOUT_SECONDS'] ?? 900);
    $now = time();

    $data = pdoGetSetting($pdo, 'admin_login_rate_limits', []);
    if (!is_array($data)) {
        $data = [];
    }

    foreach ($data as $k => $entry) {
        if (!is_array($entry) || (($entry['firstAttemptAt'] ?? 0) + $windowSeconds < $now)) {
            unset($data[$k]);
        }
    }

    if ($loginSucceeded) {
        unset($data[$ip]);
        pdoSetSetting($pdo, $driver, 'admin_login_rate_limits', $data);
        return ['allowed' => true, 'remaining' => $maxAttempts];
    }

    $record = $data[$ip] ?? ['count' => 0, 'firstAttemptAt' => $now];
    if ((int)$record['count'] >= $maxAttempts) {
        $retryAfter = max(1, (($record['firstAttemptAt'] ?? $now) + $windowSeconds) - $now);
        return ['allowed' => false, 'retryAfterSeconds' => $retryAfter];
    }

    $record['count'] = (int)$record['count'] + 1;
    $data[$ip] = $record;
    pdoSetSetting($pdo, $driver, 'admin_login_rate_limits', $data);

    return [
        'allowed'   => true,
        'remaining' => max(0, $maxAttempts - (int)$record['count']),
    ];
}

function issueAdminJwtToken(string $username, array $appConfig): array {
    $ttl = (int)($appConfig['security']['SESSION_TTL_SECONDS'] ?? 28800);
    $exp = time() + $ttl;
    $jti = bin2hex(random_bytes(12));
    $csrf = bin2hex(random_bytes(16));
    $payload = base64_encode((string)json_encode([
        'u'    => $username,
        'role' => 'superadmin',
        'exp'  => $exp,
        'jti'  => $jti,
        'csrf' => $csrf,
    ]));
    $secret = getAdminJwtSecret($appConfig);
    $sig = hash_hmac('sha256', $payload, $secret);
    $token = $payload . '.' . $sig;

    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['SERVER_PORT'] ?? 80) == 443);
    setcookie('vrv_admin_session', $token, [
        'expires'  => $exp,
        'path'     => '/',
        'secure'   => $isHttps,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);

    return [
        'token'     => $token,
        'csrfToken' => $csrf,
        'expiresAt' => $exp,
        'jti'       => $jti,
    ];
}

function getRequestAdminToken(?array $body = null): string {
    // Prefer explicit Authorization: Bearer header (inherently CSRF-safe and always matches current tab session)
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (stripos($authHeader, 'Bearer ') === 0) {
        $bearer = trim(substr($authHeader, 7));
        if ($bearer !== '') {
            return $bearer;
        }
    }
    if (is_array($body) && !empty($body['adminToken']) && is_string($body['adminToken'])) {
        return trim($body['adminToken']);
    }
    if (!empty($_GET['adminToken']) && is_string($_GET['adminToken'])) {
        return trim($_GET['adminToken']);
    }
    if (!empty($_COOKIE['vrv_admin_session'])) {
        return trim((string)$_COOKIE['vrv_admin_session']);
    }
    return '';
}

function verifyAdminJwtToken(PDO $pdo, array $appConfig, string $token, bool $requireCsrfForPost = false): bool {
    if ($token === '' || strpos($token, '.') === false) {
        return false;
    }
    [$payloadB64, $sig] = explode('.', $token, 2);
    $secret = getAdminJwtSecret($appConfig);
    $expectedSig = hash_hmac('sha256', $payloadB64, $secret);
    if (!hash_equals($expectedSig, $sig)) {
        return false;
    }
    $decoded = json_decode((string)base64_decode($payloadB64, true), true);
    if (!is_array($decoded) || empty($decoded['exp']) || (int)$decoded['exp'] < time()) {
        return false;
    }
    $jti = (string)($decoded['jti'] ?? '');
    if ($jti !== '') {
        $revokedList = pdoGetSetting($pdo, 'admin_revoked_jtis', []);
        if (is_array($revokedList) && isset($revokedList[$jti])) {
            return false;
        }
    }
    // Only enforce cookie-CSRF when request authenticated solely via cookie (Bearer header is immune to CSRF)
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    $hasBearer = (stripos($authHeader, 'Bearer ') === 0 && trim(substr($authHeader, 7)) !== '');
    if ($requireCsrfForPost && !$hasBearer && !empty($_COOKIE['vrv_admin_session'])) {
        $csrfHeader = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
        if (!empty($decoded['csrf']) && ($csrfHeader === '' || !hash_equals((string)$decoded['csrf'], $csrfHeader))) {
            return false;
        }
    }
    return true;
}

// ============================================================================
// 2. PDO RELATIONAL STORE STATE LOADER & SAVER (100% PREPARED STATEMENTS)
// ============================================================================
function loadAllProductsFromPdo(PDO $pdo): array {
    $stmt = $pdo->query("SELECT * FROM products ORDER BY featured DESC, id ASC");
    $rows = $stmt ? $stmt->fetchAll() : [];
    $result = [];
    foreach ($rows as $r) {
        $images = !empty($r['images_json']) ? json_decode((string)$r['images_json'], true) : null;
        $variants = !empty($r['variants_json']) ? json_decode((string)$r['variants_json'], true) : null;
        $specs = !empty($r['specs_json']) ? json_decode((string)$r['specs_json'], true) : null;
        $imgUrl = (string)($r['image_url'] ?? '');

        $result[] = [
            'id'                 => (string)$r['id'],
            'sku'                => (string)($r['sku'] ?? ''),
            'slug'               => (string)($r['slug'] ?? ''),
            'title'              => (string)$r['title'],
            'englishSubtitle'    => (string)($r['english_subtitle'] ?? ''),
            'category'           => (string)($r['category'] ?? 'home_living'),
            'subcategory'        => (string)($r['subcategory'] ?? ''),
            'brand'              => (string)($r['brand'] ?? 'Varvasayel Original'),
            'shortDescription'   => (string)($r['short_description'] ?? ''),
            'description'        => (string)($r['description'] ?? ''),
            'image'              => $imgUrl,
            'images'             => is_array($images) && count($images) > 0 ? $images : [$imgUrl],
            'sourceUrl'          => (string)($r['source_url'] ?? ''),
            'sourcePrice'        => (int)($r['source_price'] ?? 0),
            'pendingSourcePrice' => isset($r['pending_source_price']) && $r['pending_source_price'] !== null ? (int)$r['pending_source_price'] : null,
            'cashMarginPercent'  => (float)($r['cash_margin_percent'] ?? 40.0),
            'roundStep'          => (int)($r['round_step'] ?? 10000),
            'price'              => (int)($r['final_price'] ?? 0),
            'compareAtPrice'     => $r['compare_at_price'] !== null ? (int)$r['compare_at_price'] : null,
            'stock'              => (int)($r['stock_qty'] ?? 0),
            'inStock'            => ((int)($r['in_stock'] ?? 1)) === 1,
            'featured'           => ((int)($r['featured'] ?? 0)) === 1,
            'warranty'           => (string)($r['warranty'] ?? 'گارانتی اصالت و سلامت فیزیکی وروسایل'),
            'variants'           => is_array($variants) ? $variants : [],
            'specs'              => is_array($specs) ? $specs : [],
            'autoSync'           => ((int)($r['auto_sync'] ?? 1)) === 1,
            'needsReview'        => ((int)($r['needs_review'] ?? 0)) === 1,
        ];
    }
    return $result;
}

function loadAllOrdersFromPdo(PDO $pdo): array {
    $ordStmt = $pdo->query("SELECT * FROM orders ORDER BY id DESC");
    $ordRows = $ordStmt ? $ordStmt->fetchAll() : [];
    if (empty($ordRows)) {
        return [];
    }

    $itemStmt = $pdo->query("SELECT * FROM order_items ORDER BY id ASC");
    $itemRows = $itemStmt ? $itemStmt->fetchAll() : [];
    $itemsByOrderId = [];
    foreach ($itemRows as $it) {
        $oid = (int)$it['order_id'];
        $itemsByOrderId[$oid][] = [
            'productId'   => (string)$it['product_id'],
            'title'       => (string)$it['product_title'],
            'variantName' => (string)($it['variant_name'] ?? 'نسخه اصلی'),
            'unitPrice'   => (int)$it['unit_price'],
            'quantity'    => (int)$it['quantity'],
            'image'       => (string)($it['image_url'] ?? ''),
        ];
    }

    $txStmt = $pdo->query("SELECT * FROM transactions ORDER BY id DESC");
    $txRows = $txStmt ? $txStmt->fetchAll() : [];
    $txByOrderId = [];
    foreach ($txRows as $tx) {
        $oid = (int)$tx['order_id'];
        if (!isset($txByOrderId[$oid])) {
            $txByOrderId[$oid] = $tx;
        }
    }

    $instStmt = $pdo->query("SELECT * FROM installment_requests ORDER BY id DESC");
    $instRows = $instStmt ? $instStmt->fetchAll() : [];
    $instByOrderId = [];
    foreach ($instRows as $ir) {
        $oid = (int)$ir['order_id'];
        if (!isset($instByOrderId[$oid])) {
            $instByOrderId[$oid] = $ir;
        }
    }

    $orders = [];
    foreach ($ordRows as $o) {
        $oid = (int)$o['id'];
        $tx = $txByOrderId[$oid] ?? null;
        $ir = $instByOrderId[$oid] ?? null;
        $orderCode = (string)$o['order_code'];
        $postalTrack = (string)($o['tracking_code'] ?? '');
        if ($postalTrack === $orderCode) {
            $postalTrack = '';
        }

        $totalAmt = (int)$o['total_amount'];
        $installmentObj = null;
        if ($ir) {
            $downPay = (int)($ir['down_payment'] ?? 0);
            $remAmt = (int)($ir['remaining_amount'] ?? 0);
            $mths = max(1, (int)($ir['months'] ?? 4));
            $mRate = (float)($ir['monthly_rate'] ?? 4.0);
            $mPay = (int)($ir['monthly_payment'] ?? 0);
            $instTotal = $mPay * $mths;
            $downPct = $totalAmt > 0 ? (int)round(($downPay / $totalAmt) * 100) : 35;
            $rawChequeStatus = (string)($ir['cheque_status'] ?? 'pending_verification');
            if ($rawChequeStatus === 'pending_review') {
                $rawChequeStatus = 'pending_verification';
            }
            $installmentObj = [
                'id'                 => 'INST-' . (string)$ir['id'],
                'orderCode'          => $orderCode,
                'customerName'       => (string)$o['customer_name'],
                'customerPhone'      => (string)$o['phone'],
                'totalOrderAmount'   => $totalAmt,
                'downPaymentPercent' => $downPct,
                'downPayment'        => $downPay,
                'remainingAmount'    => $remAmt,
                'months'             => $mths,
                'monthlyRate'        => $mRate,
                'installmentTotal'   => $instTotal,
                'monthlyPayment'     => $mPay,
                'chequeStatus'       => $rawChequeStatus,
                'adminNote'          => (string)($ir['admin_note'] ?? ''),
                'createdAt'          => (string)($o['created_at_label'] ?: $ir['created_at']),
            ];
        }

        $resolvedCreatedAt = !isPlaceholderNowLabel($o['created_at_label'] ?? null)
            ? (string)$o['created_at_label']
            : formatMysqlTimestampToJalaliTehran((string)($o['created_at'] ?? ''), true);
        $rawCreatedTs = trim((string)($o['created_at'] ?? ''));

        $orders[] = [
            'trackingCode'       => $orderCode,
            'orderCode'          => $orderCode,
            'ownerCustomerId'    => (string)($o['owner_customer_id'] ?? ''),
            'accountPhone'       => (string)($o['account_phone'] ?? ''),
            'postalTrackingCode' => $postalTrack,
            'createdAt'          => $resolvedCreatedAt,
            'createdAtIso'       => $rawCreatedTs !== '' ? $rawCreatedTs : date('c'),
            'customerName'       => (string)$o['customer_name'],
            'customerPhone'      => (string)$o['phone'],
            'city'               => (string)($o['city'] ?? ''),
            'address'            => (string)$o['address'],
            'postalCode'         => (string)($o['postal_code'] ?? ''),
            'shippingMethod'     => (string)($o['shipping_method'] ?? 'pishtaz'),
            'paymentMethod'      => (string)($o['payment_method_raw'] ?? 'online'),
            'paymentType'        => (string)($o['payment_type'] ?? 'cash'),
            'paymentStatus'      => (string)($o['payment_status'] ?? 'paid'),
            'paymentGateway'     => (string)($tx['gateway'] ?? $o['payment_gateway'] ?? 'zibal'),
            'paymentAuthority'   => (string)($tx['authority'] ?? ''),
            'paymentRefId'       => (string)($tx['ref_id'] ?? ''),
            'status'             => (string)($o['status'] ?? 'pending'),
            'items'              => $itemsByOrderId[$oid] ?? [],
            'subtotal'           => (int)$o['subtotal'],
            'discountAmount'     => (int)($o['discount_amount'] ?? 0),
            'shippingCost'       => (int)$o['shipping_cost'],
            'total'              => $totalAmt,
            'couponCode'         => $o['coupon_code'] !== null ? (string)$o['coupon_code'] : null,
            'receiptImageUrl'    => !empty($o['receipt_image_url']) ? (string)$o['receipt_image_url'] : null,
            'receiptRef'         => !empty($o['receipt_ref']) ? (string)$o['receipt_ref'] : null,
            'receiptNote'        => !empty($o['receipt_note']) ? (string)$o['receipt_note'] : null,
            'receiptUploadedAt'  => !empty($o['receipt_uploaded_at']) ? (string)$o['receipt_uploaded_at'] : null,
            'installmentRequest' => $installmentObj,
        ];
    }
    return $orders;
}

function loadAllInstallmentRequestsFromPdo(PDO $pdo, array $orders): array {
    $list = [];
    foreach ($orders as $ord) {
        if (!empty($ord['installmentRequest']) && is_array($ord['installmentRequest'])) {
            $list[] = $ord['installmentRequest'];
        }
    }
    return $list;
}

function loadRecentSyncLogsFromPdo(PDO $pdo): array {
    $stmt = $pdo->query("SELECT * FROM sync_logs ORDER BY id DESC LIMIT 25");
    $rows = $stmt ? $stmt->fetchAll() : [];
    $logs = [];
    foreach ($rows as $r) {
        $det = !empty($r['details_json']) ? json_decode((string)$r['details_json'], true) : null;
        $detailsArr = [];
        if (is_array($det)) {
            if (!empty($det['items']) && is_array($det['items'])) {
                $detailsArr = $det['items'];
            } elseif (!empty($det['sampleSyncedItems']) && is_array($det['sampleSyncedItems'])) {
                $detailsArr = $det['sampleSyncedItems'];
            }
        }
        $logs[] = [
            'id'             => (int)$r['id'],
            'ranAt'          => (string)($r['ran_at'] ?? ''),
            'triggerMode'    => is_array($det) && !empty($det['trigger_mode']) ? (string)$det['trigger_mode'] : 'cron_daily',
            'checkedCount'   => (int)($r['checked_count'] ?? 0),
            'updatedCount'   => (int)($r['updated_count'] ?? 0),
            'outOfStockCount'=> is_array($det) && isset($det['outOfStockCount']) ? (int)$det['outOfStockCount'] : (int)($det['out_of_stock_count'] ?? 0),
            'flaggedCount'   => (int)($r['flagged_count'] ?? 0),
            'errorCount'     => (int)($r['error_count'] ?? 0),
            'details'        => $detailsArr,
        ];
    }
    return $logs;
}

function loadFullStoreStateFromPdo(PDO $pdo, array $appConfig): array {
    $gwCfg = $appConfig['gateways'] ?? [];
    $defaultZibalMerchant = (!empty($gwCfg['zibal_merchant_id']) && $gwCfg['zibal_merchant_id'] !== 'zibal')
        ? (string)$gwCfg['zibal_merchant_id']
        : '';

    $defaultGatewayConfig = [
        'activeProvider'       => (string)($gwCfg['active_provider'] ?? 'zibal'),
        'ipgMode'              => !empty($gwCfg['sandbox_mode']) ? 'sandbox' : 'live',
        'zarinpalMerchantId'   => (string)($gwCfg['zarinpal_merchant_id'] ?? ''),
        'zibalMerchantId'      => $defaultZibalMerchant,
        'idpayApiKey'          => (string)($gwCfg['idpay_api_key'] ?? ''),
        'enableCodPayment'     => (bool)($gwCfg['enable_cod_payment'] ?? false),
        'enableCardToCard'     => (bool)($gwCfg['enable_card_to_card'] ?? true),
        'cardToCardNumber'     => (string)($gwCfg['card_to_card_number'] ?? ''),
        'cardToCardHolder'     => (string)($gwCfg['card_to_card_holder'] ?? 'فروشگاه اینترنتی وروسایل'),
        'cardToCardBank'       => (string)($gwCfg['card_to_card_bank'] ?? ''),
        'cardToCardSheba'      => (string)($gwCfg['card_to_card_sheba'] ?? ''),
    ];

    $storedGw = pdoGetSetting($pdo, 'gatewayConfig', []);
    $mergedGw = is_array($storedGw) ? array_merge($defaultGatewayConfig, $storedGw) : $defaultGatewayConfig;
    if (empty($mergedGw['zibalMerchantId']) || $mergedGw['zibalMerchantId'] === 'zibal') {
        $mergedGw['zibalMerchantId'] = $defaultZibalMerchant;
    }
    if (!empty($gwCfg['zarinpal_merchant_id'])) {
        $mergedGw['zarinpalMerchantId'] = (string)$gwCfg['zarinpal_merchant_id'];
    }
    if (!empty($gwCfg['zibal_merchant_id']) && $gwCfg['zibal_merchant_id'] !== 'zibal') {
        $mergedGw['zibalMerchantId'] = (string)$gwCfg['zibal_merchant_id'];
    }

    $orders = loadAllOrdersFromPdo($pdo);

    $defaultConfig = [
        'storeName'                      => 'وروسایل',
        'freeShippingThreshold'          => (int)($appConfig['commerce']['free_shipping_threshold_toman'] ?? 3500000),
        'baseShippingCost'               => (int)($appConfig['commerce']['pishtaz_shipping_cost_toman'] ?? 65000),
        'defaultCashMarginPercent'       => 40,
        'competitiveGadgetMarginPercent' => 40,
        'accessoryMarginPercent'         => 40,
        'defaultRoundStep'               => 10000,
        'bnplGatewayBadgeEnabled'        => false,
        'bnplBadgeText'                  => 'خرید در ۴ قسط بدون سود با اسنپ‌پی / ازکی‌وام / دیجی‌پی',
        'bnplProvidersLabel'             => 'اسنپ‌پی / ازکی‌وام / دیجی‌پی',
        'directChequeInstallmentEnabled' => false,
        'minDownPaymentPercent'          => 35,
        'monthlyRatePercent'             => 4,
        'allowedInstallmentMonths'       => [2, 3, 4, 6],
    ];
    $storedCfg = pdoGetSetting($pdo, 'config', []);
    $mergedConfig = is_array($storedCfg) ? array_merge($defaultConfig, $storedCfg) : $defaultConfig;

    // Merge real MySQL `customers` table rows with legacy `settings.registeredAccounts` so Admin Panel shows all real customers
    $mergedCustomers = [];
    $seenPhones = [];
    try {
        $cStmt = $pdo->query("SELECT id, phone, full_name, email, national_code, city, addresses_json, wishlist_json, avatar_url, loyalty_points, created_at FROM customers ORDER BY created_at DESC");
        $cRows = $cStmt ? $cStmt->fetchAll(PDO::FETCH_ASSOC) : [];
        foreach ($cRows as $cr) {
            $cPhone = (string)($cr['phone'] ?? '');
            if ($cPhone === '' || isset($seenPhones[$cPhone])) continue;
            $seenPhones[$cPhone] = true;
            $cAddrs = [];
            if (!empty($cr['addresses_json'])) {
                $decA = json_decode((string)$cr['addresses_json'], true);
                if (is_array($decA)) $cAddrs = $decA;
            }
            $cWish = [];
            if (!empty($cr['wishlist_json'])) {
                $decW = json_decode((string)$cr['wishlist_json'], true);
                if (is_array($decW)) $cWish = array_values(array_unique(array_filter(array_map('strval', $decW))));
            }
            $memberSinceFa = formatMysqlTimestampToJalaliTehran((string)($cr['created_at'] ?? ''), false);
            $mergedCustomers[] = [
                'id'           => (string)($cr['id'] ?? ('cust_' . $cPhone)),
                'phone'        => $cPhone,
                'passwordHash' => '',
                'createdAt'    => formatMysqlTimestampToJalaliTehran((string)($cr['created_at'] ?? ''), true),
                'profile'      => [
                    'id'            => (string)($cr['id'] ?? ('cust_' . $cPhone)),
                    'fullName'      => (string)($cr['full_name'] ?? 'کاربر وروسایل'),
                    'phone'         => $cPhone,
                    'email'         => (string)($cr['email'] ?? ''),
                    'nationalCode'  => (string)($cr['national_code'] ?? ''),
                    'city'          => (string)($cr['city'] ?? ''),
                    'memberSince'   => $memberSinceFa,
                    'loyaltyPoints' => (int)($cr['loyalty_points'] ?? 0),
                    'avatarUrl'     => (string)($cr['avatar_url'] ?? ''),
                    'addresses'     => $cAddrs,
                    'wishlistIds'   => $cWish,
                    'tickets'       => [],
                ],
            ];
        }
    } catch (Throwable $eCust) {
        // Fallback to settings.registeredAccounts
    }
    $legacyAccs = pdoGetSetting($pdo, 'registeredAccounts', []);
    if (is_array($legacyAccs)) {
        foreach ($legacyAccs as $la) {
            $lp = (string)($la['phone'] ?? '');
            if ($lp !== '' && !isset($seenPhones[$lp])) {
                $seenPhones[$lp] = true;
                $mergedCustomers[] = $la;
            }
        }
    }

    // Attach authoritative live coupon usage analytics directly from MySQL `orders`
    $rawCoupons = pdoGetSetting($pdo, 'coupons', []);
    $couponUsageMap = computeCouponUsageStatsPdo($pdo);
    $enrichedCoupons = [];
    if (is_array($rawCoupons)) {
        foreach ($rawCoupons as $rc) {
            if (!is_array($rc)) continue;
            $cleanC = sanitizeCouponConfigItemPhp($rc);
            if (!$cleanC) continue;
            $cStat = $couponUsageMap[$cleanC['code']] ?? null;
            $cleanC['usedCount'] = $cStat ? (int)$cStat['usedCount'] : 0;
            $cleanC['uniqueCustomersCount'] = $cStat ? (int)$cStat['uniqueCustomersCount'] : 0;
            $cleanC['totalDiscountGiven'] = $cStat ? (int)$cStat['totalDiscountGiven'] : 0;
            $cleanC['totalSalesGenerated'] = $cStat ? (int)$cStat['totalSalesGenerated'] : 0;
            $cleanC['recentUsages'] = $cStat ? $cStat['recentUsages'] : [];
            $enrichedCoupons[] = $cleanC;
        }
    }

    return [
        'config'              => $mergedConfig,
        'gatewayConfig'       => $mergedGw,
        'products'            => loadAllProductsFromPdo($pdo),
        'orders'              => $orders,
        'installmentRequests' => loadAllInstallmentRequestsFromPdo($pdo, $orders),
        'syncLogs'            => loadRecentSyncLogsFromPdo($pdo),
        'categories'          => pdoGetSetting($pdo, 'categories', []),
        'coupons'             => $enrichedCoupons,
        'tickets'             => pdoGetSetting($pdo, 'tickets', []),
        'reviews'             => pdoGetSetting($pdo, 'reviews', []),
        'questions'           => pdoGetSetting($pdo, 'questions', []),
        'registeredAccounts'  => $mergedCustomers,
    ];
}

// ============================================================================
// 3. INVENTORY RESERVATION (15-MIN TTL) & SERVER-SIDE PRICE VALIDATION IN PDO
// ============================================================================
const RESERVATION_TTL_SECONDS = 900; // 15 minutes

function purgeExpiredStockReservationsPdo(PDO $pdo): void {
    $stmt = $pdo->prepare("DELETE FROM stock_reservations WHERE expires_at <= :now OR status != 'reserved'");
    $stmt->execute([':now' => time()]);
}

function getReservedQtyForProductPdo(PDO $pdo, string $productId, string $excludeReservationId = ''): int {
    purgeExpiredStockReservationsPdo($pdo);
    $stmt = $pdo->query("SELECT reservation_id, items_json FROM stock_reservations WHERE status = 'reserved'");
    $rows = $stmt ? $stmt->fetchAll() : [];
    $reserved = 0;
    foreach ($rows as $row) {
        if ($excludeReservationId !== '' && (string)$row['reservation_id'] === $excludeReservationId) {
            continue;
        }
        $items = json_decode((string)$row['items_json'], true);
        if (!is_array($items)) continue;
        foreach ($items as $it) {
            if (is_array($it) && (string)($it['productId'] ?? '') === $productId) {
                $reserved += max(0, (int)($it['quantity'] ?? 0));
            }
        }
    }
    return $reserved;
}

/**
 * Atomically validates product prices & stock from the `products` PDO table and either:
 *   - creates a 15-minute stock reservation (`$mode === 'reserve'`), OR
 *   - deducts physical stock and inserts into `orders`, `order_items`, `transactions`, `installment_requests` (`$mode === 'commit'`).
 */
function executeOrderTransactionPdo(
    PDO $pdo,
    string $driver,
    array $appConfig,
    array $incomingOrder,
    string $mode = 'commit',
    string $reservationId = ''
): array {
    $rawItems = isset($incomingOrder['items']) && is_array($incomingOrder['items']) ? $incomingOrder['items'] : [];
    if (empty($rawItems)) {
        return ['ok' => false, 'error' => 'سبد خرید خالی است.'];
    }

    $reqPayMethod = trim((string)($incomingOrder['paymentMethod'] ?? 'online'));
    $reqPayType = trim((string)($incomingOrder['paymentType'] ?? 'cash'));
    $codEnabled = !empty($appConfig['gateways']['enable_cod_payment']);
    if (in_array($reqPayMethod, ['snapppay', 'installment', 'cheque_installment'], true) || $reqPayType === 'bnpl' || $reqPayType === 'installment') {
        return [
            'ok'    => false,
            'code'  => 'PAYMENT_METHOD_DISABLED',
            'error' => 'فروش اقساطی غیرفعال است؛ تسویه سفارش‌ها صرفاً به صورت نقدی و از طریق درگاه پرداخت اینترنتی شاپرک (زیبال) انجام می‌شود.',
        ];
    }
    if ($reqPayMethod === 'cod' && !$codEnabled) {
        return [
            'ok'    => false,
            'code'  => 'PAYMENT_METHOD_DISABLED',
            'error' => 'پرداخت در محل غیرفعال است؛ تسویه سفارش‌ها صرفاً از طریق درگاه آنلاین شاپرک انجام می‌شود.',
        ];
    }
    if (!in_array($reqPayMethod, ['online', 'cod'], true)) {
        return [
            'ok'    => false,
            'code'  => 'INVALID_PAYMENT_METHOD',
            'error' => 'روش پرداخت انتخاب‌شده معتبر نیست. لطفاً پرداخت آنلاین را انتخاب کنید.',
        ];
    }

    $pdo->beginTransaction();
    try {
        purgeExpiredStockReservationsPdo($pdo);

        $forUpdateClause = ($driver === 'mysql') ? ' FOR UPDATE' : '';
        $prodStmt = $pdo->prepare("SELECT * FROM products WHERE id = :id LIMIT 1" . $forUpdateClause);

        $validatedItems = [];
        $computedSubtotal = 0;
        $stockDeductions = [];

        $isPaidGatewayCallback = ($mode === 'commit')
            && (($incomingOrder['paymentStatus'] ?? '') === 'paid')
            && !empty($incomingOrder['paymentRefId']);

        foreach ($rawItems as $item) {
            if (!is_array($item)) continue;
            $pid = trim((string)($item['productId'] ?? ''));
            $qty = max(1, (int)($item['quantity'] ?? 1));
            if ($pid === '') continue;

            $prodStmt->execute([':id' => $pid]);
            $prodRow = $prodStmt->fetch();
            if (!$prodRow) {
                $pdo->rollBack();
                return [
                    'ok'    => false,
                    'error' => 'کالای انتخابی (' . htmlspecialchars($pid, ENT_QUOTES, 'UTF-8') . ') در دیتابیس یافت نشد.',
                ];
            }

            $physicalStock = (int)($prodRow['stock_qty'] ?? 0);
            $reservedByOthers = getReservedQtyForProductPdo($pdo, $pid, $reservationId);
            $availableStock = max(0, $physicalStock - $reservedByOthers);

            if ($availableStock < $qty && !$isPaidGatewayCallback) {
                $pdo->rollBack();
                return [
                    'ok'               => false,
                    'code'             => 'OUT_OF_STOCK',
                    'availableStock'   => $availableStock,
                    'physicalStock'    => $physicalStock,
                    'reservedByOthers' => $reservedByOthers,
                    'error'            => 'موجودی قابل خرید برای کالای «' . ($prodRow['title'] ?? $pid) . '» کافی نیست (موجودی آزاد با احتساب رزروهای درگاه: ' . $availableStock . ' عدد).',
                ];
            }

            // NEVER trust frontend unitPrice; always read final_price from MySQL products table
            $unitPrice = max(0, (int)($prodRow['final_price'] ?? 0));
            $computedSubtotal += $unitPrice * $qty;

            $validatedItems[] = [
                'productId'   => $pid,
                'title'       => (string)$prodRow['title'],
                'variantName' => (string)($item['variantName'] ?? 'نسخه اصلی'),
                'unitPrice'   => $unitPrice,
                'quantity'    => $qty,
                'image'       => (string)($prodRow['image_url'] ?? ''),
            ];
            $stockDeductions[$pid] = ($stockDeductions[$pid] ?? 0) + $qty;
        }

        if (empty($validatedItems)) {
            $pdo->rollBack();
            return ['ok' => false, 'error' => 'اقلام سفارش معتبر نیستند.'];
        }

        // Coupon validation with full global & per-customer limits from MySQL
        $couponCode = normalizeCouponCodePhp((string)($incomingOrder['couponCode'] ?? ''));
        $discountAmount = 0;
        if ($couponCode !== '') {
            $cPhoneForCoupon = normalizeIranPhonePhp((string)($incomingOrder['customerPhone'] ?? $incomingOrder['phone'] ?? ''));
            $cCodeForExcl = trim((string)($incomingOrder['trackingCode'] ?? $incomingOrder['orderCode'] ?? ''));
            $evalCoupon = evaluateCouponForOrderPdo($pdo, $couponCode, $cPhoneForCoupon, $computedSubtotal, $cCodeForExcl);
            if (!empty($evalCoupon['valid'])) {
                $discountAmount = (int)($evalCoupon['discountAmount'] ?? 0);
            } else {
                $couponCode = '';
                $discountAmount = 0;
            }
        }

        $afterDiscount = max(0, $computedSubtotal - $discountAmount);
        $cfg = pdoGetSetting($pdo, 'config', []);
        $freeThreshold = (int)($cfg['freeShippingThreshold'] ?? $appConfig['commerce']['free_shipping_threshold_toman'] ?? 3500000);
        $basePishtaz = (int)($cfg['baseShippingCost'] ?? $appConfig['commerce']['pishtaz_shipping_cost_toman'] ?? 65000);
        $tipaxCost = (int)($appConfig['commerce']['tipax_shipping_cost_toman'] ?? 95000);

        $shippingMethod = ((string)($incomingOrder['shippingMethod'] ?? 'pishtaz')) === 'tipax' ? 'tipax' : 'pishtaz';
        $shippingCost = $shippingMethod === 'tipax'
            ? $tipaxCost
            : ($afterDiscount >= $freeThreshold ? 0 : $basePishtaz);
        $computedTotal = $afterDiscount + $shippingCost;

        if ($mode === 'reserve') {
            $resKey = $reservationId !== '' ? $reservationId : ('RES-' . time() . '-' . mt_rand(1000, 9999));
            $now = time();
            $exp = $now + RESERVATION_TTL_SECONDS;
            if ($driver === 'mysql') {
                $resStmt = $pdo->prepare("
                    INSERT INTO `stock_reservations` (`reservation_id`, `items_json`, `amount_toman`, `created_at`, `expires_at`, `status`)
                    VALUES (:id, :items, :amt, :cat, :exp, 'reserved')
                    ON DUPLICATE KEY UPDATE `items_json` = VALUES(`items_json`), `amount_toman` = VALUES(`amount_toman`), `expires_at` = VALUES(`expires_at`), `status` = 'reserved'
                ");
            } else {
                $resStmt = $pdo->prepare("
                    INSERT INTO stock_reservations (reservation_id, items_json, amount_toman, created_at, expires_at, status)
                    VALUES (:id, :items, :amt, :cat, :exp, 'reserved')
                    ON CONFLICT(reservation_id) DO UPDATE SET items_json = excluded.items_json, amount_toman = excluded.amount_toman, expires_at = excluded.expires_at, status = 'reserved'
                ");
            }
            $resStmt->execute([
                ':id'    => $resKey,
                ':items' => json_encode($validatedItems, JSON_UNESCAPED_UNICODE),
                ':amt'   => $computedTotal,
                ':cat'   => $now,
                ':exp'   => $exp,
            ]);
            $pdo->commit();
            return [
                'ok'               => true,
                'reservationId'    => $resKey,
                'expiresInSeconds' => RESERVATION_TTL_SECONDS,
                'subtotal'         => $computedSubtotal,
                'discountAmount'   => $discountAmount,
                'shippingCost'     => $shippingCost,
                'total'            => $computedTotal,
            ];
        }

        // Mode === 'commit': Check if order already exists in `orders` (created by payment.php?action=request or verified by payment.php?action=verify)
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        $resolvedOwnerCustomerId = $authSession !== null
            ? (string)$authSession['customerId']
            : ('guest_' . bin2hex(random_bytes(8)));
        $resolvedAccountPhone = $authSession !== null ? (string)($authSession['phone'] ?? '') : '';

        $trackingCode = strtoupper(trim((string)($incomingOrder['trackingCode'] ?? '')));
        if ($trackingCode === '' || !preg_match('/^VRV-[A-Z0-9]{4,12}$/', $trackingCode)) {
            $trackingCode = generateCollisionFreeOrderCodePdo($pdo);
        }
        $chkExistingOrd = $pdo->prepare("SELECT id, payment_status, status, owner_customer_id, account_phone FROM orders WHERE order_code = :code LIMIT 1" . $forUpdateClause);
        $chkExistingOrd->execute([':code' => $trackingCode]);
        $existingOrderRow = $chkExistingOrd->fetch();
        $alreadyStockDeductedByPaymentVerify = $existingOrderRow && in_array((string)($existingOrderRow['payment_status'] ?? ''), ['paid', 'verified', 'paid_late_out_of_stock_needs_refund'], true);

        if ($existingOrderRow && !$alreadyStockDeductedByPaymentVerify) {
            $existingOwner = trim((string)($existingOrderRow['owner_customer_id'] ?? ''));
            $canUpdateExistingDraft = (
                (string)($existingOrderRow['payment_status'] ?? '') === 'pending_payment'
                && (
                    ($authSession !== null && $existingOwner !== '' && $existingOwner === $resolvedOwnerCustomerId)
                    || ($authSession === null && strpos($existingOwner, 'guest_') === 0 && !empty($incomingOrder['paymentRefId']))
                )
            );
            if (!$canUpdateExistingDraft) {
                $existingOrderRow = null;
                $trackingCode = generateCollisionFreeOrderCodePdo($pdo);
            }
        }

        $lateCallbackOutOfStock = false;
        if (!$alreadyStockDeductedByPaymentVerify) {
            $updStockStmt = $pdo->prepare("
                UPDATE products
                SET stock_qty = CASE WHEN stock_qty >= :qty THEN stock_qty - :qty ELSE 0 END,
                    in_stock = CASE WHEN (stock_qty - :qty2) > 0 THEN 1 ELSE 0 END
                WHERE id = :id
            ");
            foreach ($stockDeductions as $pid => $deductQty) {
                $prodStmt->execute([':id' => $pid]);
                $currRow = $prodStmt->fetch();
                $currStock = (int)($currRow['stock_qty'] ?? 0);
                if ($currStock < $deductQty) {
                    $lateCallbackOutOfStock = true;
                }
                $updStockStmt->execute([
                    ':qty'  => $deductQty,
                    ':qty2' => $deductQty,
                    ':id'   => $pid,
                ]);
            }
        }

        if ($reservationId !== '') {
            $delRes = $pdo->prepare("DELETE FROM stock_reservations WHERE reservation_id = :id");
            $delRes->execute([':id' => $reservationId]);
        }

        $postalTrackingCode = trim((string)($incomingOrder['postalTrackingCode'] ?? ''));
        $rawPayMethod = in_array($incomingOrder['paymentMethod'] ?? '', ['online', 'card_to_card', 'cod', 'snapppay', 'installment', 'cheque_installment'], true)
            ? (string)$incomingOrder['paymentMethod']
            : 'online';
        $isDirectChequeInstallment = ($rawPayMethod === 'cheque_installment' || $rawPayMethod === 'installment' || ($incomingOrder['paymentType'] ?? '') === 'installment');
        $paymentType = $rawPayMethod === 'snapppay'
            ? 'bnpl'
            : ($isDirectChequeInstallment ? 'installment' : 'cash');

        // CRITICAL SECURITY GUARD: Never allow unverified client `place_order` calls to mark an online/card order as `paid`!
        if (($rawPayMethod === 'online' || $rawPayMethod === 'snapppay') && !$alreadyStockDeductedByPaymentVerify) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            return [
                'ok'    => false,
                'code'  => 'PAYMENT_NOT_VERIFIED',
                'error' => 'پرداخت آنلاین این سفارش توسط درگاه بانکی شاپرک تایید نشده است و امکان ثبت نهایی آن وجود ندارد.',
            ];
        }
        if ($rawPayMethod === 'cod') {
            $gwStoredForCod = pdoGetSetting($pdo, 'gatewayConfig', []);
            $codAllowed = !empty($gwStoredForCod['enableCodPayment']);
            if (!$codAllowed) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                return [
                    'ok'    => false,
                    'code'  => 'COD_DISABLED',
                    'error' => 'روش پرداخت در محل در حال حاضر غیرفعال است.',
                ];
            }
        }

        if ($rawPayMethod === 'cod') {
            $paymentStatus = 'pending_cod';
        } elseif ($rawPayMethod === 'card_to_card') {
            $paymentStatus = 'awaiting_receipt';
        } elseif ($isDirectChequeInstallment) {
            $paymentStatus = 'pending_cheque_verification';
        } else {
            // Reached ONLY when $alreadyStockDeductedByPaymentVerify === true (bank-verified by payment.php)
            $paymentStatus = $lateCallbackOutOfStock ? 'paid_late_out_of_stock_needs_refund' : 'paid';
        }

        $customerName = mb_substr(trim(strip_tags((string)($incomingOrder['customerName'] ?? ''))), 0, 80);
        $customerPhone = preg_replace('/[^0-9]/', '', normalizePersianDigitsPhp((string)($incomingOrder['customerPhone'] ?? '')));
        $city = mb_substr(trim(strip_tags((string)($incomingOrder['city'] ?? ''))), 0, 50);
        $address = mb_substr(trim(strip_tags((string)($incomingOrder['address'] ?? ''))), 0, 300);
        $postalCode = preg_replace('/[^0-9]/', '', normalizePersianDigitsPhp((string)($incomingOrder['postalCode'] ?? '')));
        $rawIncomingDate = (string)($incomingOrder['createdAt'] ?? '');
        $createdAtLabel = !isPlaceholderNowLabel($rawIncomingDate)
            ? $rawIncomingDate
            : formatMysqlTimestampToJalaliTehran(null, true);
        $gateway = (string)($incomingOrder['paymentGateway'] ?? ($isDirectChequeInstallment ? 'sayadi_cheque' : 'zibal'));
        $authority = trim((string)($incomingOrder['paymentAuthority'] ?? ''));
        $refId = trim((string)($incomingOrder['paymentRefId'] ?? ''));

        if ($existingOrderRow) {
            $orderDbId = (int)$existingOrderRow['id'];
            $finalOwnerId = trim((string)($existingOrderRow['owner_customer_id'] ?? '')) !== ''
                ? (string)$existingOrderRow['owner_customer_id']
                : $resolvedOwnerCustomerId;
            $finalAccountPhone = trim((string)($existingOrderRow['account_phone'] ?? '')) !== ''
                ? (string)$existingOrderRow['account_phone']
                : $resolvedAccountPhone;
            $updExistingOrd = $pdo->prepare("
                UPDATE orders
                SET owner_customer_id = :owner_customer_id,
                    account_phone = :account_phone,
                    customer_name = CASE WHEN :customer_name != '' THEN :customer_name2 ELSE customer_name END,
                    phone = CASE WHEN :phone != '' THEN :phone2 ELSE phone END,
                    city = CASE WHEN :city != '' THEN :city2 ELSE city END,
                    address = CASE WHEN :address != '' THEN :address2 ELSE address END,
                    postal_code = CASE WHEN :postal_code != '' THEN :postal_code2 ELSE postal_code END,
                    shipping_method = :shipping_method,
                    payment_type = :payment_type,
                    payment_method_raw = :payment_method_raw,
                    payment_status = :payment_status,
                    payment_gateway = :payment_gateway,
                    coupon_code = :coupon_code,
                    discount_amount = :discount_amount,
                    subtotal = :subtotal,
                    shipping_cost = :shipping_cost,
                    total_amount = :total_amount
                WHERE id = :id
            ");
            $updExistingOrd->execute([
                ':owner_customer_id'  => $finalOwnerId,
                ':account_phone'      => $finalAccountPhone !== '' ? $finalAccountPhone : null,
                ':customer_name'      => $customerName,
                ':customer_name2'     => $customerName,
                ':phone'              => $customerPhone,
                ':phone2'             => $customerPhone,
                ':city'               => $city,
                ':city2'              => $city,
                ':address'            => $address,
                ':address2'           => $address,
                ':postal_code'        => $postalCode,
                ':postal_code2'       => $postalCode,
                ':shipping_method'    => $shippingMethod,
                ':payment_type'       => $paymentType,
                ':payment_method_raw' => $isDirectChequeInstallment ? 'cheque_installment' : $rawPayMethod,
                ':payment_status'     => $paymentStatus,
                ':payment_gateway'    => $gateway,
                ':coupon_code'        => $couponCode !== '' ? $couponCode : null,
                ':discount_amount'    => $discountAmount,
                ':subtotal'           => $computedSubtotal,
                ':shipping_cost'      => $shippingCost,
                ':total_amount'       => $computedTotal,
                ':id'                 => $orderDbId,
            ]);
            $resolvedOwnerCustomerId = $finalOwnerId;
            $resolvedAccountPhone = $finalAccountPhone;
            if (!$alreadyStockDeductedByPaymentVerify) {
                $delOldItems = $pdo->prepare("DELETE FROM order_items WHERE order_id = :oid");
                $delOldItems->execute([':oid' => $orderDbId]);
                $insItem = $pdo->prepare("
                    INSERT INTO order_items (
                        order_id, product_id, product_title, variant_name, unit_price, quantity, image_url
                    ) VALUES (
                        :order_id, :product_id, :product_title, :variant_name, :unit_price, :quantity, :image_url
                    )
                ");
                foreach ($validatedItems as $vit) {
                    $insItem->execute([
                        ':order_id'      => $orderDbId,
                        ':product_id'    => $vit['productId'],
                        ':product_title' => $vit['title'],
                        ':variant_name'  => $vit['variantName'],
                        ':unit_price'    => $vit['unitPrice'],
                        ':quantity'      => $vit['quantity'],
                        ':image_url'     => $vit['image'],
                    ]);
                }
            }
        } else {
            $insOrd = $pdo->prepare("
                INSERT INTO orders (
                    order_code, owner_customer_id, account_phone, customer_name, phone, city, address, postal_code,
                    shipping_method, payment_type, payment_method_raw, payment_status,
                    payment_gateway, coupon_code, discount_amount, subtotal,
                    shipping_cost, total_amount, status, tracking_code, created_at_label
                ) VALUES (
                    :order_code, :owner_customer_id, :account_phone, :customer_name, :phone, :city, :address, :postal_code,
                    :shipping_method, :payment_type, :payment_method_raw, :payment_status,
                    :payment_gateway, :coupon_code, :discount_amount, :subtotal,
                    :shipping_cost, :total_amount, 'pending', :tracking_code, :created_at_label
                )
            ");
            $insOrd->execute([
                ':order_code'         => $trackingCode,
                ':owner_customer_id'  => $resolvedOwnerCustomerId,
                ':account_phone'      => $resolvedAccountPhone !== '' ? $resolvedAccountPhone : null,
                ':customer_name'      => $customerName,
                ':phone'              => $customerPhone,
                ':city'               => $city,
                ':address'            => $address,
                ':postal_code'        => $postalCode,
                ':shipping_method'    => $shippingMethod,
                ':payment_type'       => $paymentType,
                ':payment_method_raw' => $isDirectChequeInstallment ? 'cheque_installment' : $rawPayMethod,
                ':payment_status'     => $paymentStatus,
                ':payment_gateway'    => $gateway,
                ':coupon_code'        => $couponCode !== '' ? $couponCode : null,
                ':discount_amount'    => $discountAmount,
                ':subtotal'           => $computedSubtotal,
                ':shipping_cost'      => $shippingCost,
                ':total_amount'       => $computedTotal,
                ':tracking_code'      => $postalTrackingCode !== '' ? $postalTrackingCode : $trackingCode,
                ':created_at_label'   => $createdAtLabel,
            ]);
            $orderDbId = (int)$pdo->lastInsertId();

            $insItem = $pdo->prepare("
                INSERT INTO order_items (
                    order_id, product_id, product_title, variant_name, unit_price, quantity, image_url
                ) VALUES (
                    :order_id, :product_id, :product_title, :variant_name, :unit_price, :quantity, :image_url
                )
            ");
            foreach ($validatedItems as $vit) {
                $insItem->execute([
                    ':order_id'      => $orderDbId,
                    ':product_id'    => $vit['productId'],
                    ':product_title' => $vit['title'],
                    ':variant_name'  => $vit['variantName'],
                    ':unit_price'    => $vit['unitPrice'],
                    ':quantity'      => $vit['quantity'],
                    ':image_url'     => $vit['image'],
                ]);
            }
        }

        if ($authority !== '') {
            $insTx = $pdo->prepare("
                INSERT INTO transactions (
                    order_id, gateway, authority, ref_id, amount, status, raw_response
                ) VALUES (
                    :order_id, :gateway, :authority, :ref_id, :amount, :status, :raw_response
                )
            ");
            try {
                $insTx->execute([
                    ':order_id'     => $orderDbId,
                    ':gateway'      => $gateway,
                    ':authority'    => $authority,
                    ':ref_id'       => $refId !== '' ? $refId : null,
                    ':amount'       => $computedTotal * 10,
                    ':status'       => $paymentStatus === 'paid' ? 'verified' : 'pending',
                    ':raw_response' => json_encode(['trackingCode' => $trackingCode], JSON_UNESCAPED_UNICODE),
                ]);
            } catch (Throwable $ignoreDupTx) {
            }
        }

        $installmentRequestSnapshot = null;
        if ($isDirectChequeInstallment || $paymentType === 'installment') {
            $minDownPercent = max(10, min(90, (int)($cfg['minDownPaymentPercent'] ?? 35)));
            $monthlyRate = max(0.0, min(30.0, (float)($cfg['monthlyRatePercent'] ?? 4.0)));
            $allowedMonthsCfg = isset($cfg['allowedInstallmentMonths']) && is_array($cfg['allowedInstallmentMonths'])
                ? array_values(array_map('intval', $cfg['allowedInstallmentMonths']))
                : [2, 3, 4, 6];
            if (empty($allowedMonthsCfg)) {
                $allowedMonthsCfg = [2, 3, 4, 6];
            }

            $incomingInst = isset($incomingOrder['installmentRequest']) && is_array($incomingOrder['installmentRequest'])
                ? $incomingOrder['installmentRequest']
                : [];
            $reqDownPercent = isset($incomingInst['downPaymentPercent'])
                ? (int)$incomingInst['downPaymentPercent']
                : (isset($incomingOrder['downPaymentPercent']) ? (int)$incomingOrder['downPaymentPercent'] : $minDownPercent);
            $downPercent = max($minDownPercent, min(85, $reqDownPercent));

            $reqMonths = isset($incomingInst['months'])
                ? (int)$incomingInst['months']
                : (isset($incomingOrder['installmentMonths']) ? (int)$incomingOrder['installmentMonths'] : 4);
            $months = in_array($reqMonths, $allowedMonthsCfg, true) ? $reqMonths : (int)$allowedMonthsCfg[0];

            // Exact Server-Side Formula:
            // down_payment = total * (down_percent / 100)
            // remaining = total - down_payment
            // installment_total = remaining * (1 + (monthly_rate / 100) * months)
            // monthly_payment = installment_total / months
            $downPayment = (int)round($computedTotal * ($downPercent / 100.0));
            $remaining = max(0, $computedTotal - $downPayment);
            $installmentTotal = (int)round($remaining * (1.0 + ($monthlyRate / 100.0) * $months));
            $monthlyPay = (int)round($installmentTotal / max(1, $months));

            $insInst = $pdo->prepare("
                INSERT INTO installment_requests (
                    order_id, down_payment, remaining_amount, months, monthly_rate, monthly_payment, cheque_status, admin_note
                ) VALUES (
                    :order_id, :down_payment, :remaining_amount, :months, :monthly_rate, :monthly_payment, 'pending_verification', :note
                )
            ");
            $insInst->execute([
                ':order_id'         => $orderDbId,
                ':down_payment'     => $downPayment,
                ':remaining_amount' => $remaining,
                ':months'           => $months,
                ':monthly_rate'     => $monthlyRate,
                ':monthly_payment'  => $monthlyPay,
                ':note'             => 'در انتظار بررسی و تایید چک صیادی بنفش توسط واحد اعتبارسنجی وروسایل (' . $trackingCode . ')',
            ]);
            $instDbId = (int)$pdo->lastInsertId();
            $installmentRequestSnapshot = [
                'id'                 => 'INST-' . $instDbId,
                'orderCode'          => $trackingCode,
                'customerName'       => $customerName,
                'customerPhone'      => $customerPhone,
                'totalOrderAmount'   => $computedTotal,
                'downPaymentPercent' => $downPercent,
                'downPayment'        => $downPayment,
                'remainingAmount'    => $remaining,
                'months'             => $months,
                'monthlyRate'        => $monthlyRate,
                'installmentTotal'   => $installmentTotal,
                'monthlyPayment'     => $monthlyPay,
                'chequeStatus'       => 'pending_verification',
                'adminNote'          => 'در انتظار بررسی و تایید چک صیادی بنفش توسط واحد اعتبارسنجی وروسایل',
                'createdAt'          => $createdAtLabel,
            ];
        }

        $pdo->commit();

        $cleanOrder = [
            'trackingCode'         => $trackingCode,
            'ownerCustomerId'      => $resolvedOwnerCustomerId,
            'accountPhone'         => $resolvedAccountPhone,
            'postalTrackingCode'   => $postalTrackingCode,
            'createdAt'            => $createdAtLabel,
            'customerName'         => $customerName,
            'customerPhone'        => $customerPhone,
            'city'                 => $city,
            'address'              => $address,
            'postalCode'           => $postalCode,
            'shippingMethod'       => $shippingMethod,
            'paymentMethod'        => $isDirectChequeInstallment ? 'cheque_installment' : $rawPayMethod,
            'paymentType'          => $paymentType,
            'paymentStatus'        => $paymentStatus,
            'paymentGateway'       => $gateway,
            'paymentAuthority'     => $authority,
            'paymentRefId'         => $refId,
            'status'               => 'pending',
            'lateCallbackConflict' => $lateCallbackOutOfStock,
            'items'                => $validatedItems,
            'subtotal'             => $computedSubtotal,
            'discountAmount'       => $discountAmount,
            'shippingCost'         => $shippingCost,
            'total'                => $computedTotal,
            'couponCode'           => $couponCode !== '' ? $couponCode : null,
            'installmentRequest'   => $installmentRequestSnapshot,
        ];

        return [
            'ok'                   => true,
            'lateCallbackConflict' => $lateCallbackOutOfStock,
            'order'                => $cleanOrder,
        ];
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        return ['ok' => false, 'error' => 'خطای تراکنش دیتابیس در ثبت سفارش: ' . $e->getMessage()];
    }
}

function buildPublicStoreResponse(array $state): array {
    $gw = isset($state['gatewayConfig']) && is_array($state['gatewayConfig']) ? $state['gatewayConfig'] : [];
    $publicGateway = [
        'activeProvider'       => $gw['activeProvider'] ?? 'zibal',
        'ipgMode'              => $gw['ipgMode'] ?? 'live',
        'enableCodPayment'     => $gw['enableCodPayment'] ?? false,
        'enableCardToCard'     => array_key_exists('enableCardToCard', $gw) ? (bool)$gw['enableCardToCard'] : true,
        'cardToCardNumber'     => (string)($gw['cardToCardNumber'] ?? ''),
        'cardToCardHolder'     => (string)($gw['cardToCardHolder'] ?? 'فروشگاه اینترنتی وروسایل'),
        'cardToCardBank'       => (string)($gw['cardToCardBank'] ?? ''),
        'cardToCardSheba'      => (string)($gw['cardToCardSheba'] ?? ''),
        'zarinpalMerchantId'   => '',
        'zibalMerchantId'      => '',
        'idpayApiKey'          => '',
    ];

    $publicCoupons = [];
    if (isset($state['coupons']) && is_array($state['coupons'])) {
        foreach ($state['coupons'] as $c) {
            if (!is_array($c)) continue;
            // Strip customer PII (recentUsages) from public store response
            $pubC = $c;
            unset($pubC['recentUsages']);
            $publicCoupons[] = $pubC;
        }
    }

    // Strip sensitive wholesale/supplier intelligence from public storefront product payload
    $publicProducts = [];
    if (isset($state['products']) && is_array($state['products'])) {
        foreach ($state['products'] as $p) {
            if (!is_array($p)) continue;
            $pubP = $p;
            unset(
                $pubP['sourceUrl'],
                $pubP['sourcePrice'],
                $pubP['pendingSourcePrice'],
                $pubP['cashMarginPercent'],
                $pubP['roundStep'],
                $pubP['autoSync'],
                $pubP['needsReview']
            );
            $publicProducts[] = $pubP;
        }
    }

    return [
        'config'        => $state['config'] ?? null,
        'gatewayConfig' => $publicGateway,
        'products'      => $publicProducts,
        'categories'    => $state['categories'] ?? [],
        'coupons'       => $publicCoupons,
        'reviews'       => $state['reviews'] ?? [],
        'questions'     => $state['questions'] ?? [],
    ];
}

function maskVisitorIp(string $ip): string {
    if (strpos($ip, '.') !== false) {
        $parts = explode('.', $ip);
        if (count($parts) === 4) {
            return $parts[0] . '.' . $parts[1] . '.' . $parts[2] . '.xxx';
        }
    }
    return substr($ip, 0, 10) . '...';
}

function loadAnalyticsDataPdo(PDO $pdo): array {
    $default = [
        'totalPageViews'    => 0,
        'uniqueVisitorsMap' => [],
        'activeSessions'    => [],
        'dailyViews'        => [],
        'hourlyViews'       => [],
        'sourcesBreakdown'  => ['direct' => 0, 'google' => 0, 'torob' => 0, 'social' => 0, 'referral' => 0],
        'devicesBreakdown'  => ['mobile' => 0, 'desktop' => 0, 'tablet' => 0],
        'osBreakdown'       => [],
        'browsersBreakdown' => [],
        'pagesMap'          => [],
        'productsMap'       => [],
        'recentVisits'      => [],
    ];
    $stored = pdoGetSetting($pdo, 'realtime_analytics_state', null);
    return is_array($stored) ? array_merge($default, $stored) : $default;
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? '';

// ============================================================================
// 4. HEALTH PING & DEDICATED LOCAL IMAGE STORAGE
// ============================================================================
if ($action === 'ping') {
    $token = getRequestAdminToken();
    $isAdminPing = verifyAdminJwtToken($pdo, $appConfig, $token, false);
    if (!$isAdminPing) {
        echo json_encode(['ok' => true, 'status' => 'healthy'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    echo json_encode([
        'ok'              => true,
        'version'         => '5.1.0-mysql-pdo-hardened',
        'pdoDriver'       => $dbDriver,
        'argon2idSupport' => defined('PASSWORD_ARGON2ID'),
        'otaEnabled'      => !empty($appConfig['security']['ALLOW_OTA_DEPLOY']),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$uploadsProductsDir = (realpath(__DIR__ . '/..') ?: dirname(__DIR__)) . '/uploads/products';
if (!is_dir($uploadsProductsDir)) {
    @mkdir($uploadsProductsDir, 0755, true);
}

function fetchAndCacheProductImagePhp(string $targetUrl, string $uploadsProductsDir): ?array {
    $hash = sha1($targetUrl);
    $localFile = $uploadsProductsDir . '/' . $hash . '.webp';
    $publicRelUrl = '/uploads/products/' . $hash . '.webp';
    if (file_exists($localFile) && filesize($localFile) > 200) {
        return [
            'localPath'    => $localFile,
            'publicRelUrl' => $publicRelUrl,
            'contentType'  => 'image/webp',
            'fromDisk'     => true,
        ];
    }
    $cleanNoProto = preg_replace('#^https?://#i', '', $targetUrl);
    $candidates = [
        'https://wsrv.nl/?url=' . rawurlencode($targetUrl) . '&w=800&output=webp&q=85',
        'https://i0.wp.com/' . $cleanNoProto,
        $targetUrl,
    ];
    foreach ($candidates as $cand) {
        if (function_exists('curl_init')) {
            $ch = curl_init($cand);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
            curl_setopt($ch, CURLOPT_MAXREDIRS, 3);
            if (defined('CURLPROTO_HTTP') && defined('CURLPROTO_HTTPS')) {
                curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
                curl_setopt($ch, CURLOPT_REDIR_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
            }
            curl_setopt($ch, CURLOPT_TIMEOUT, 8);
            curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
            curl_setopt($ch, CURLOPT_USERAGENT, 'Mozilla/5.0 (compatible; VarvasayelImageCDN/4.0)');
            $imgBytes = curl_exec($ch);
            $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $contentType = (string)curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
            curl_close($ch);
            if (
                $httpCode >= 200 && $httpCode < 300
                && $imgBytes !== false
                && strlen($imgBytes) > 200
                && strlen($imgBytes) <= 8 * 1024 * 1024
                && stripos($contentType, 'image/') === 0
                && stripos($contentType, 'svg') === false
                && @getimagesizefromstring($imgBytes) !== false
            ) {
                @file_put_contents($localFile, $imgBytes);
                return [
                    'localPath'    => $localFile,
                    'publicRelUrl' => $publicRelUrl,
                    'contentType'  => $contentType,
                    'fromDisk'     => false,
                ];
            }
        }
    }
    return null;
}

if ($action === 'img_proxy') {
    $targetUrl = trim((string)($_GET['url'] ?? ''));
    if ($targetUrl === '' || !preg_match('#^https?://(?:www\.)?(?:janebijjo\.ir|vasayelto\.ir|mihanstore\.net)/#i', $targetUrl)) {
        http_response_code(400);
        header('Content-Type: text/plain; charset=utf-8');
        echo 'Invalid image origin';
        exit;
    }
    $cached = fetchAndCacheProductImagePhp($targetUrl, $uploadsProductsDir);
    if ($cached && file_exists($cached['localPath'])) {
        header('Content-Type: ' . $cached['contentType']);
        header('Cache-Control: public, max-age=31536000, immutable');
        header('X-Varvasayel-Image-Source: ' . ($cached['fromDisk'] ? 'local-disk-storage' : 'mirrored-and-saved-to-disk'));
        header('X-Varvasayel-Local-Path: ' . $cached['publicRelUrl']);
        readfile($cached['localPath']);
        exit;
    }
    http_response_code(502);
    echo 'Image upstream unavailable';
    exit;
}

if ($action === 'mirror_images_local') {
    $mirrorToken = getRequestAdminToken();
    if (!verifyAdminJwtToken($pdo, $appConfig, $mirrorToken, false)) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'error' => 'اجرای همگام‌سازی محلی تصاویر نیازمند احراز هویت مدیر است.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $limit = min(139, max(1, (int)($_GET['limit'] ?? 25)));
    $products = loadAllProductsFromPdo($pdo);
    $slice = array_slice($products, 0, $limit);
    $mirroredCount = 0;
    $alreadyOnDisk = 0;
    $failedCount = 0;
    $sampleLocalFiles = [];

    foreach ($slice as $p) {
        $imgField = (string)($p['image'] ?? '');
        $rawUrl = $imgField;
        if (preg_match('/[?&]url=([^&]+)/', $imgField, $m)) {
            $rawUrl = rawurldecode($m[1]);
        }
        if (strpos($rawUrl, 'http') !== 0) continue;
        $resImg = fetchAndCacheProductImagePhp($rawUrl, $uploadsProductsDir);
        if ($resImg && file_exists($resImg['localPath'])) {
            if ($resImg['fromDisk']) {
                $alreadyOnDisk++;
            } else {
                $mirroredCount++;
            }
            if (count($sampleLocalFiles) < 15) {
                $sampleLocalFiles[] = [
                    'productId' => (string)($p['id'] ?? ''),
                    'sku'       => (string)($p['sku'] ?? ''),
                    'localUrl'  => $resImg['publicRelUrl'],
                    'bytes'     => filesize($resImg['localPath']),
                    'fromDisk'  => $resImg['fromDisk'],
                ];
            }
        } else {
            $failedCount++;
        }
    }
    $allFiles = @scandir($uploadsProductsDir) ?: [];
    $webpFiles = array_filter($allFiles, function ($f) {
        return preg_match('/\.(webp|jpg|png)$/i', $f);
    });
    echo json_encode([
        'ok'                     => true,
        'cpanelStorageDir'       => 'public_html/uploads/products',
        'processedProducts'      => count($slice),
        'newlyMirroredToDisk'    => $mirroredCount,
        'alreadyCachedOnDisk'    => $alreadyOnDisk,
        'totalCachedFilesOnDisk' => count($webpFiles),
        'failedCount'            => $failedCount,
        'sampleLocalFiles'       => $sampleLocalFiles,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// ============================================================================
// 5. LIVE MIHANSTORE DAILY SYNC WITH PDO PREPARED STATEMENTS & `sync_logs` TABLE
// ============================================================================
if ($action === 'mihanstore_sync_status' || $action === 'sync_mihanstore' || $action === 'cron_sync_mihanstore') {
    $startMicro = microtime(true);
    $forceSync = ($action === 'sync_mihanstore' || $action === 'cron_sync_mihanstore' || (($_GET['force'] ?? '') === '1'));

    if ($forceSync) {
        $adminToken = getRequestAdminToken();
        $isAdmin = verifyAdminJwtToken($pdo, $appConfig, $adminToken, false);
        $expectedCronSecret = trim((string)($appConfig['security']['CRON_SECRET_KEY'] ?? ''));
        $providedCronSecret = trim((string)($_SERVER['HTTP_X_CRON_SECRET'] ?? $_GET['secret'] ?? ''));
        $hasValidCronSecret = ($expectedCronSecret !== '' && $providedCronSecret !== '' && hash_equals($expectedCronSecret, $providedCronSecret));

        if (!$isAdmin && !$hasValidCronSecret) {
            http_response_code(403);
            echo json_encode([
                'ok'    => false,
                'code'  => 'UNAUTHORIZED_SYNC_TRIGGER',
                'error' => 'اجرای همگام‌سازی نیازمند ورود مدیر یا ارسال هدر X-Cron-Secret معتبر است.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }

    $now = time();
    $products = loadAllProductsFromPdo($pdo);
    $isMihanSyncedProduct = static function (array $p): bool {
        if (($p['autoSync'] ?? false) === false) {
            return false;
        }
        $u = trim((string)($p['sourceUrl'] ?? ''));
        $low = strtolower(rtrim($u, '/'));
        return $u !== ''
            && preg_match('/^https?:\/\/[^\/]+\/.+/i', $u) === 1
            && $low !== 'https://mihanstore.net'
            && $low !== 'http://mihanstore.net'
            && $low !== 'https://www.mihanstore.net'
            && $low !== 'http://www.mihanstore.net';
    };
    $autoSyncProds = array_filter($products, $isMihanSyncedProduct);
    $standaloneProductsCount = count($products) - count($autoSyncProds);
    $inStockCount = count(array_filter($products, fn($p) => (int)($p['stock'] ?? 0) > 0 && ($p['inStock'] ?? true) !== false));
    $outOfStockCount = count($products) - $inStockCount;
    $needsReviewCount = count(array_filter($products, fn($p) => !empty($p['needsReview']) && (int)($p['stock'] ?? 0) > 0));

    $directSyncSummary = null;
    if ($forceSync) {
        // Execute our real MihanStore sync engine (strictly skips standalone products with auto_sync=0 or empty/root URL)
        require_once __DIR__ . '/sync_mihanstore.php';
        $batchLimit = max(5, min(50, (int)($_GET['limit'] ?? 25)));
        $syncRows = $pdo->query("
            SELECT id, sku, slug, title, source_url, source_price, pending_source_price,
                   cash_margin_percent, round_step, final_price, stock_qty, in_stock, auto_sync, needs_review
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
            ORDER BY updated_at ASC, id ASC
            LIMIT {$batchLimit}
        ")->fetchAll(PDO::FETCH_ASSOC);

        $checkedC = 0; $updatedC = 0; $oosC = 0; $flagC = 0; $errC = 0; $detailsArr = [];
        foreach ($syncRows as $sRow) {
            $checkedC++;
            $fetchRes = fetchSupplierUrlPolitely((string)$sRow['source_url']);
            if (!$fetchRes['ok']) {
                $errC++;
                $detailsArr[] = ['status' => 'parse_error', 'product_id' => $sRow['id'], 'title' => $sRow['title'], 'message' => $fetchRes['error'] ?? 'خطای شبکه'];
                continue;
            }
            $parsedRes = MihanStoreParser::parseProductHtml((string)$fetchRes['html']);
            $applied = applyProductSyncWithFinancialGuardrails(
                $pdo,
                $sRow,
                (int)$parsedRes['price_toman'],
                (bool)$parsedRes['in_stock'],
                (bool)$parsedRes['ok'],
                (string)($parsedRes['error'] ?? ''),
                (string)($parsedRes['detected_title'] ?? '')
            );
            if ($applied['status'] === 'updated') $updatedC++;
            elseif ($applied['status'] === 'out_of_stock') $oosC++;
            elseif ($applied['status'] === 'flagged_anomaly') $flagC++;
            elseif ($applied['status'] === 'parse_error') $errC++;
            $detailsArr[] = $applied;
        }
        recordSyncLogAndSendTelegramAlert($pdo, $appConfig, $checkedC, $updatedC, $oosC, $flagC, $errC, $detailsArr, 'admin_panel_manual');
        $directSyncSummary = [
            'checkedCount'    => $checkedC,
            'updatedCount'    => $updatedC,
            'outOfStockCount' => $oosC,
            'flaggedCount'    => $flagC,
            'errorCount'      => $errC,
        ];
        // Refresh counts after live sync
        $products = loadAllProductsFromPdo($pdo);
        $inStockCount = count(array_filter($products, fn($p) => (int)($p['stock'] ?? 0) > 0 && ($p['inStock'] ?? true) !== false));
        $outOfStockCount = count($products) - $inStockCount;
        $needsReviewCount = count(array_filter($products, fn($p) => !empty($p['needsReview']) && (int)($p['stock'] ?? 0) > 0));
    }

    // Load real MySQL sync_logs history with detailed per-product change breakdown
    $rawLogs = loadRecentSyncLogsFromPdo($pdo);
    $formattedLogs = [];
    foreach (array_slice($rawLogs, 0, 20) as $lg) {
        $itemsRaw = is_array($lg['details'] ?? null) ? $lg['details'] : [];
        $parsedDetails = [];
        foreach ($itemsRaw as $it) {
            if (!is_array($it)) continue;
            $parsedDetails[] = [
                'productId'      => (string)($it['product_id'] ?? $it['id'] ?? ''),
                'title'          => (string)($it['title'] ?? ''),
                'status'         => (string)($it['status'] ?? 'unchanged'),
                'oldSourcePrice' => (int)($it['old_source_price'] ?? $it['oldPrice'] ?? 0),
                'newSourcePrice' => (int)($it['new_source_price'] ?? $it['detectedPrice'] ?? 0),
                'oldFinalPrice'  => (int)($it['old_final_price'] ?? 0),
                'newFinalPrice'  => (int)($it['new_final_price'] ?? $it['newFinalPrice'] ?? 0),
                'oldInStock'     => isset($it['old_in_stock']) ? (int)$it['old_in_stock'] : null,
                'inStock'        => isset($it['in_stock']) ? (int)$it['in_stock'] : 1,
                'restocked'      => !empty($it['restocked']),
                'stockChanged'   => !empty($it['stock_changed']),
                'message'        => (string)($it['message'] ?? ''),
            ];
        }
        $formattedLogs[] = [
            'id'              => (int)($lg['id'] ?? 0),
            'ranAt'           => (string)($lg['ranAt'] ?? ''),
            'ranAtFa'         => formatMysqlTimestampToJalaliTehran((string)($lg['ranAt'] ?? ''), true),
            'triggerMode'     => (string)($lg['triggerMode'] ?? 'github_actions_cron'),
            'checkedCount'    => (int)($lg['checkedCount'] ?? 0),
            'updatedCount'    => (int)($lg['updatedCount'] ?? 0),
            'outOfStockCount' => (int)($lg['outOfStockCount'] ?? 0),
            'flaggedCount'    => (int)($lg['flaggedCount'] ?? 0),
            'errorCount'      => (int)($lg['errorCount'] ?? 0),
            'details'         => $parsedDetails,
        ];
    }

    $lastMeta = pdoGetSetting($pdo, 'last_mihanstore_sync', null);
    $lastSyncIso = is_array($lastMeta) && !empty($lastMeta['ranAt'])
        ? (string)$lastMeta['ranAt']
        : (!empty($formattedLogs[0]['ranAt']) ? (string)$formattedLogs[0]['ranAt'] : date('c', $now));

    $report = [
        'autoDailySyncEnabled'          => true,
        'syncIntervalHours'             => 6,
        'scheduleDescription'           => '۴ نوبت در شبانه‌روز (۰۳:۵۳، ۰۹:۵۳، ۱۵:۵۳ و ۱۹:۵۳ به وقت تهران)',
        'lastSyncAt'                    => $lastSyncIso,
        'lastSyncAtFa'                  => formatMysqlTimestampToJalaliTehran($lastSyncIso, true),
        'lastSyncEpoch'                 => strtotime($lastSyncIso) ?: $now,
        'nextScheduledSyncAt'           => date('c', $now + 21600),
        'totalCatalogProducts'          => count($products),
        'matchedInReference'            => count($autoSyncProds),
        'standaloneProductsCount'       => $standaloneProductsCount,
        'unmatchedDiscontinuedCount'    => $standaloneProductsCount,
        'inStockCount'                  => $inStockCount,
        'outOfStockCount'               => $outOfStockCount,
        'priceUpdatedCount'             => $directSyncSummary ? $directSyncSummary['updatedCount'] : (int)($lastMeta['updatedCount'] ?? 0),
        'profitMarginProtectedCount'    => count($products),
        'volatilityShieldAlertsCount'   => $needsReviewCount,
        'minimumNetProfitMarginPercent' => 40,
        'volatilityThresholdPercent'    => 25,
        'recentLogs'                    => $formattedLogs,
        'directSyncSummary'             => $directSyncSummary,
    ];

    echo json_encode(['ok' => true, 'report' => $report], JSON_UNESCAPED_UNICODE);
    exit;
}

// ============================================================================
// 6. GET ACTIONS (`get_analytics`, `customer_data`, AND ROLE-SEPARATED STORE STATE)
// ============================================================================
if ($method === 'GET' && $action === 'get_analytics') {
    $token = getRequestAdminToken();
    if (!verifyAdminJwtToken($pdo, $appConfig, $token, false)) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'error' => 'دسترسی به آمار بازدید نیازمند احراز هویت مدیر است.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $an = loadAnalyticsDataPdo($pdo);
    $now = time();
    $onlineWindow = 300;
    $activeSessions = [];
    foreach (($an['activeSessions'] ?? []) as $sid => $sData) {
        if (is_array($sData) && ((int)($sData['lastSeenAt'] ?? 0) + $onlineWindow >= $now)) {
            $activeSessions[$sid] = $sData;
        }
    }

    $todayKey = date('Y-m-d');
    $todayViews = (int)($an['dailyViews'][$todayKey] ?? 0);

    $pagesList = array_values($an['pagesMap'] ?? []);
    usort($pagesList, fn($a, $b) => ((int)($b['views'] ?? 0)) <=> ((int)($a['views'] ?? 0)));

    $productsList = array_values($an['productsMap'] ?? []);
    usort($productsList, fn($a, $b) => ((int)($b['views'] ?? 0)) <=> ((int)($a['views'] ?? 0)));

    echo json_encode([
        'ok'                  => true,
        'onlineNowCount'      => count($activeSessions),
        'activeSessions'      => array_values($activeSessions),
        'totalPageViews'      => (int)($an['totalPageViews'] ?? 0),
        'uniqueVisitorsCount' => count($an['uniqueVisitorsMap'] ?? []),
        'todayPageViews'      => $todayViews,
        'dailyViews'          => $an['dailyViews'] ?? [],
        'hourlyViews'         => $an['hourlyViews'] ?? [],
        'sourcesBreakdown'    => $an['sourcesBreakdown'] ?? [],
        'devicesBreakdown'    => $an['devicesBreakdown'] ?? [],
        'osBreakdown'         => $an['osBreakdown'] ?? [],
        'browsersBreakdown'   => $an['browsersBreakdown'] ?? [],
        'topPages'            => array_slice($pagesList, 0, 20),
        'topProducts'         => array_slice($productsList, 0, 15),
        'recentVisits'        => array_slice($an['recentVisits'] ?? [], 0, 80),
        'serverTime'          => date('c'),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'customer_data') {
    $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
    if ($authSession === null) {
        http_response_code(401);
        echo json_encode(['ok' => false, 'code' => 'UNAUTHORIZED', 'error' => 'نشست کاربری شما معتبر نیست یا منقضی شده است.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $myCustomerId = (string)$authSession['customerId'];
    $myPhone = (string)$authSession['phone'];

    $reqCustomerId = trim((string)($_GET['customerId'] ?? ''));
    $reqPhone = normalizeIranPhonePhp((string)($_GET['customerPhone'] ?? ''));
    if (($reqCustomerId !== '' && $myCustomerId !== '' && $reqCustomerId !== $myCustomerId) ||
        ($reqPhone !== '' && $myPhone !== '' && $reqPhone !== $myPhone)) {
        http_response_code(403);
        echo json_encode([
            'ok'    => false,
            'code'  => 'IDOR_ACCESS_DENIED',
            'error' => 'خطای امنیتی (۴۰۳): شما فقط مجاز به دسترسی به اطلاعات، سفارش‌ها و تیکت‌های حساب کاربری خودتان هستید.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Strict per-account order ownership filter:
    // - Whenever `ownerCustomerId` is set (e.g. `cust-...`, `google-...`, or `guest_...`), match ONLY exact `$myCustomerId`.
    // - Only fall back to normalized `$myPhone` for pre-migration rows where `ownerCustomerId` is empty.
    $allOrders = loadAllOrdersFromPdo($pdo);
    $myOrders = array_values(array_filter($allOrders, static function ($o) use ($myCustomerId, $myPhone): bool {
        $ordOwnerId = trim((string)($o['ownerCustomerId'] ?? ''));
        if ($ordOwnerId !== '') {
            return $myCustomerId !== '' && $ordOwnerId === $myCustomerId;
        }
        if ($myPhone === '') {
            return false;
        }
        $ordNorm = normalizeIranPhonePhp((string)($o['customerPhone'] ?? ''));
        return $ordNorm !== '' && $ordNorm === $myPhone;
    }));

    $allTickets = pdoGetSetting($pdo, 'tickets', []);
    $myTickets = is_array($allTickets)
        ? array_values(array_filter($allTickets, static function ($t) use ($myCustomerId, $myPhone): bool {
            if (!is_array($t)) {
                return false;
            }
            $tCustId = trim((string)($t['customerId'] ?? ''));
            if ($tCustId !== '') {
                return $myCustomerId !== '' && $tCustId === $myCustomerId;
            }
            if ($myPhone === '') {
                return false;
            }
            $tNorm = normalizeIranPhonePhp((string)($t['customerPhone'] ?? ''));
            return $tNorm !== '' && $tNorm === $myPhone;
        }))
        : [];

    $profileOut = null;
    $meRow = $authSession['customerRow'] ?? null;
    if (is_array($meRow)) {
        $meAddresses = [];
        if (!empty($meRow['addresses_json'])) {
            $decA = json_decode((string)$meRow['addresses_json'], true);
            if (is_array($decA)) $meAddresses = $decA;
        }
        $meWishlist = [];
        if (!empty($meRow['wishlist_json'])) {
            $decW = json_decode((string)$meRow['wishlist_json'], true);
            if (is_array($decW)) {
                $meWishlist = array_values(array_unique(array_filter(array_map('strval', $decW), fn($v) => trim($v) !== '')));
            }
        }
        $meCreated = (string)($meRow['created_at'] ?? '');
        $rawDbPh = trim((string)($meRow['phone'] ?? ''));
        $cleanDbPh = strpos($rawDbPh, 'g:') === 0 ? '' : $rawDbPh;
        $profileOut = [
            'id'            => (string)($meRow['id'] ?? $myCustomerId),
            'fullName'      => (string)($meRow['full_name'] ?? 'کاربر وروسایل'),
            'phone'         => $cleanDbPh,
            'email'         => (string)($meRow['email'] ?? $authSession['email'] ?? ''),
            'nationalCode'  => (string)($meRow['national_code'] ?? ''),
            'city'          => (string)($meRow['city'] ?? ''),
            'memberSince'   => $meCreated !== '' ? formatMysqlTimestampToJalaliTehran($meCreated, false) : '۱۴۰۵',
            'loyaltyPoints' => (int)($meRow['loyalty_points'] ?? 0),
            'avatarUrl'     => (string)($meRow['avatar_url'] ?? ''),
            'addresses'     => $meAddresses,
            'wishlistIds'   => $meWishlist,
            'tickets'       => $myTickets,
        ];
    }

    echo json_encode([
        'ok'             => true,
        'customerId'     => $myCustomerId,
        'customerPhone'  => $myPhone,
        'sessionVersion' => (int)$authSession['sessionVersion'],
        'profile'        => $profileOut,
        'wishlistIds'    => $profileOut ? $profileOut['wishlistIds'] : [],
        'orders'         => $myOrders,
        'tickets'        => $myTickets,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($method === 'GET') {
    $state = loadFullStoreStateFromPdo($pdo, $appConfig);
    if (empty($state['products'])) {
        echo json_encode([
            'ok'          => true,
            'initialized' => false,
            'engine'      => $dbDriver,
            'data'        => null,
        ]);
        exit;
    }

    $token = getRequestAdminToken();
    $isAdmin = verifyAdminJwtToken($pdo, $appConfig, $token, false);

    if ($isAdmin) {
        echo json_encode([
            'ok'          => true,
            'initialized' => true,
            'role'        => 'admin',
            'engine'      => $dbDriver,
            'data'        => $state,
            'orders'      => $state['orders'],
            'tickets'     => $state['tickets'],
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $publicData = buildPublicStoreResponse($state);
    echo json_encode([
        'ok'          => true,
        'initialized' => true,
        'role'        => 'public',
        'engine'      => $dbDriver,
        'data'        => $publicData,
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// 6E. LIVE PUBLIC COUPON VALIDATION WITH USAGE LIMITS (GET ?action=validate_coupon&code=...)
if ($method === 'GET' && $action === 'validate_coupon') {
    $code = (string)($_GET['code'] ?? '');
    $subtotalToman = max(0, (int)($_GET['subtotalToman'] ?? 0));
    $custPhone = normalizeIranPhonePhp((string)($_GET['customerPhone'] ?? ''));
    if ($custPhone === '' && !empty($_COOKIE['vrv_customer_session']) && strpos((string)$_COOKIE['vrv_customer_session'], '.') !== false) {
        [$pB64, $sig] = explode('.', (string)$_COOKIE['vrv_customer_session'], 2);
        $cSecret = getCustomerJwtSecret($appConfig);
        if (hash_equals(hash_hmac('sha256', $pB64, $cSecret), $sig)) {
            $decC = json_decode((string)base64_decode(strtr($pB64, '-_', '+/'), true), true);
            if (is_array($decC) && !empty($decC['phone']) && (int)($decC['exp'] ?? 0) >= time()) {
                $custPhone = normalizeIranPhonePhp((string)$decC['phone']);
            }
        }
    }
    $eval = evaluateCouponForOrderPdo($pdo, $code, $custPhone, $subtotalToman);
    echo json_encode($eval, JSON_UNESCAPED_UNICODE);
    exit;
}

// ============================================================================
// 7. POST ACTIONS (100% PDO PREPARED STATEMENTS & TRANSACTIONS)
// ============================================================================
if ($method === 'POST') {
    // 7.00 ADMIN IMAGE UPLOAD ENDPOINT (?action=upload_image&folder=categories)
    // Placed before strict JSON body parsing so multipart/form-data file uploads work seamlessly.
    if ($action === 'upload_image') {
        $rawForAuth = '';
        $jsonBodyForAuth = null;
        if (empty($_FILES['file'])) {
            $rawForAuth = (string)file_get_contents('php://input');
            $decoded = $rawForAuth !== '' ? json_decode($rawForAuth, true) : null;
            if (is_array($decoded)) {
                $jsonBodyForAuth = $decoded;
            }
        }
        $authPayload = is_array($jsonBodyForAuth) ? $jsonBodyForAuth : $_POST;
        $token = getRequestAdminToken($authPayload);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $allowedFolders = ['categories', 'products', 'banners'];
        $rawFolder = strtolower(trim((string)($_GET['folder'] ?? $authPayload['folder'] ?? 'categories')));
        $safeFolder = in_array($rawFolder, $allowedFolders, true) ? $rawFolder : 'categories';

        $allowedMimes = [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/webp' => 'webp',
            'image/gif'  => 'gif',
        ];
        $maxBytes = 5 * 1024 * 1024; // 5 MB
        $binaryData = null;

        if (!empty($_FILES['file']) && is_array($_FILES['file'])) {
            $uploadErr = (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE);
            if ($uploadErr !== UPLOAD_ERR_OK) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'خطا در دریافت فایل تصویر (کد ' . $uploadErr . ').'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $tmpPath = (string)($_FILES['file']['tmp_name'] ?? '');
            $fileSize = (int)($_FILES['file']['size'] ?? 0);
            if ($tmpPath === '' || !is_uploaded_file($tmpPath) || $fileSize <= 0) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'فایل تصویر معتبر نیست.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            if ($fileSize > $maxBytes) {
                http_response_code(413);
                echo json_encode(['ok' => false, 'error' => 'حجم تصویر نباید بیشتر از ۵ مگابایت باشد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $binaryData = @file_get_contents($tmpPath);
        } elseif (is_array($jsonBodyForAuth) && !empty($jsonBodyForAuth['imageData'])) {
            $dataUri = trim((string)$jsonBodyForAuth['imageData']);
            if (preg_match('/^data:image\/(?:jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+\/=\s]+)$/i', $dataUri, $m)) {
                $decodedBin = base64_decode(preg_replace('/\s+/', '', $m[1]), true);
                if ($decodedBin !== false && strlen($decodedBin) > 0) {
                    if (strlen($decodedBin) > $maxBytes) {
                        http_response_code(413);
                        echo json_encode(['ok' => false, 'error' => 'حجم تصویر نباید بیشتر از ۵ مگابایت باشد.'], JSON_UNESCAPED_UNICODE);
                        exit;
                    }
                    $binaryData = $decodedBin;
                }
            }
        }

        if (!is_string($binaryData) || $binaryData === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'هیچ فایل تصویری ارسال نشده است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Strict binary image signature & MIME verification
        $detectedMime = '';
        if (function_exists('finfo_open')) {
            $finfo = @finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo) {
                $detectedMime = (string)@finfo_buffer($finfo, $binaryData);
                @finfo_close($finfo);
            }
        }
        $imgInfo = @getimagesizefromstring($binaryData);
        if (!$imgInfo || empty($imgInfo['mime'])) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'فایل انتخاب‌شده یک تصویر معتبر (JPG/PNG/WebP/GIF) نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $verifiedMime = strtolower((string)$imgInfo['mime']);
        if ($detectedMime !== '' && strtolower($detectedMime) !== $verifiedMime) {
            // Allow jpeg/jpg alias while rejecting polyglots
            $normDetected = strtolower($detectedMime) === 'image/jpg' ? 'image/jpeg' : strtolower($detectedMime);
            $normVerified = $verifiedMime === 'image/jpg' ? 'image/jpeg' : $verifiedMime;
            if ($normDetected !== $normVerified) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'نوع فایل تصویر با محتوای آن مطابقت ندارد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }
        if ($verifiedMime === 'image/jpg') {
            $verifiedMime = 'image/jpeg';
        }
        if (!isset($allowedMimes[$verifiedMime])) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'فقط فرمت‌های JPG، PNG، WebP و GIF مجاز هستند.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $ext = $allowedMimes[$verifiedMime];
        $uploadsBase = dirname(__DIR__) . '/uploads/' . $safeFolder;
        if (!is_dir($uploadsBase) && !@mkdir($uploadsBase, 0755, true)) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'امکان ایجاد پوشه آپلود روی سرور وجود ندارد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Defense-in-depth: disable script execution inside upload directory
        $htaccessPath = $uploadsBase . '/.htaccess';
        if (!file_exists($htaccessPath)) {
            @file_put_contents(
                $htaccessPath,
                "Options -Indexes -ExecCGI\n<FilesMatch \"\\.(php|phtml|php3|php4|php5|php7|php8|phar|pl|py|jsp|asp|sh|cgi)$\">\n  Require all denied\n</FilesMatch>\n"
            );
        }

        $prefix = $safeFolder === 'categories' ? 'cat_' : ($safeFolder === 'banners' ? 'bnr_' : 'prd_');
        $fileName = $prefix . time() . '_' . bin2hex(random_bytes(6)) . '.' . $ext;
        $targetPath = $uploadsBase . '/' . $fileName;

        if (@file_put_contents($targetPath, $binaryData) === false) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'ذخیره فایل تصویر روی هاست ناموفق بود.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $publicUrl = '/uploads/' . $safeFolder . '/' . $fileName;
        echo json_encode([
            'ok'     => true,
            'url'    => $publicUrl,
            'mime'   => $verifiedMime,
            'size'   => strlen($binaryData),
            'width'  => (int)($imgInfo[0] ?? 0),
            'height' => (int)($imgInfo[1] ?? 0),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7.00B AUTHENTICATED CUSTOMER AVATAR UPLOAD & DELETE (?action=upload_customer_avatar | delete_customer_avatar)
    // Hardened 6-layer security: signed Customer JWT + session version check, 2MB cap, strict MIME/binary/dimension check,
    // server-side GD square re-encoding (strips EXIF GPS & any embedded payload), hardened /uploads/avatars/.htaccess,
    // rate-limiting (10/15m), and automatic deletion of the previous avatar file.
    if ($action === 'upload_customer_avatar' || $action === 'delete_customer_avatar') {
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        if ($authSession === null || empty($authSession['customerRow'])) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'code' => 'UNAUTHORIZED', 'error' => 'برای تغییر تصویر پروفایل ابتدا وارد حساب کاربری خود شوید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $custRow = $authSession['customerRow'];
        $custId = (string)$custRow['id'];
        $custPhone = (string)($authSession['phone'] !== '' ? $authSession['phone'] : $custId);

        $avatarsBaseDir = dirname(__DIR__) . '/uploads/avatars';
        $safeRemoveOldAvatar = static function (string $oldUrl) use ($avatarsBaseDir): void {
            if ($oldUrl === '' || strpos($oldUrl, '/uploads/avatars/') !== 0) {
                return;
            }
            $baseName = basename($oldUrl);
            if ($baseName === '' || !preg_match('/^avt_[a-f0-9_]+\.(?:webp|jpg|jpeg|png)$/i', $baseName)) {
                return;
            }
            $realBase = realpath($avatarsBaseDir);
            $candidate = $avatarsBaseDir . '/' . $baseName;
            $realCandidate = realpath($candidate);
            if ($realBase !== false && $realCandidate !== false && strpos($realCandidate, $realBase . DIRECTORY_SEPARATOR) === 0 && is_file($realCandidate)) {
                @unlink($realCandidate);
            }
        };

        if ($action === 'delete_customer_avatar') {
            $safeRemoveOldAvatar((string)($custRow['avatar_url'] ?? ''));
            $uStmt = $pdo->prepare("UPDATE customers SET avatar_url = '', updated_at = CURRENT_TIMESTAMP WHERE id = :id");
            $uStmt->execute([':id' => $custId]);
            echo json_encode(['ok' => true, 'avatarUrl' => ''], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Per-customer rate limiting (max 10 avatar uploads per 15 minutes)
        $rlMap = pdoGetSetting($pdo, 'avatar_upload_rl_v1', []);
        if (!is_array($rlMap)) $rlMap = [];
        $nowTs = time();
        $windowSec = 900;
        $rlEntries = isset($rlMap[$custPhone]) && is_array($rlMap[$custPhone])
            ? array_values(array_filter($rlMap[$custPhone], fn($t) => is_int($t) && ($nowTs - $t) < $windowSec))
            : [];
        if (count($rlEntries) >= 10) {
            http_response_code(429);
            echo json_encode(['ok' => false, 'code' => 'RATE_LIMITED', 'error' => 'تعداد تلاش‌های آپلود تصویر بیش از حد مجاز است. لطفاً ۱۵ دقیقه دیگر مجدد تلاش کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $maxAvatarBytes = 8 * 1024 * 1024; // 8 MB cap to accommodate modern mobile camera JPEGs (server re-encodes to ~35KB square)
        $binaryData = null;

        if (!empty($_FILES['file']) && is_array($_FILES['file'])) {
            $uErr = (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE);
            if ($uErr !== UPLOAD_ERR_OK) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'خطا در دریافت فایل تصویر پروفایل.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $tmpFile = (string)($_FILES['file']['tmp_name'] ?? '');
            $fSize = (int)($_FILES['file']['size'] ?? 0);
            if ($tmpFile === '' || !is_uploaded_file($tmpFile) || $fSize <= 0) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'فایل تصویر ارسال‌شده معتبر نیست.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            if ($fSize > $maxAvatarBytes) {
                http_response_code(413);
                echo json_encode(['ok' => false, 'error' => 'حجم تصویر پروفایل نباید بیشتر از ۸ مگابایت باشد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $binaryData = @file_get_contents($tmpFile);
        }

        if (!is_string($binaryData) || $binaryData === '' || strlen($binaryData) > $maxAvatarBytes) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'لطفاً یک تصویر معتبر با حجم حداکثر ۸ مگابایت انتخاب کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Strict binary magic-byte & MIME validation (reject SVG/HTML/PHP/GIF/polyglots)
        $allowedAvatarMimes = [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/webp' => 'webp',
        ];
        $finfoMime = '';
        if (function_exists('finfo_open')) {
            $fi = @finfo_open(FILEINFO_MIME_TYPE);
            if ($fi) {
                $finfoMime = strtolower((string)@finfo_buffer($fi, $binaryData));
                @finfo_close($fi);
            }
        }
        $imgMeta = @getimagesizefromstring($binaryData);
        if (!$imgMeta || empty($imgMeta['mime'])) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'فایل انتخاب‌شده یک تصویر استاندارد (JPG، PNG یا WebP) نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $verifiedMime = strtolower((string)$imgMeta['mime']);
        if ($verifiedMime === 'image/jpg') $verifiedMime = 'image/jpeg';
        if ($finfoMime === 'image/jpg') $finfoMime = 'image/jpeg';

        if (!isset($allowedAvatarMimes[$verifiedMime]) || ($finfoMime !== '' && $finfoMime !== $verifiedMime)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'فقط تصاویر واقعی با فرمت JPG، PNG یا WebP مجاز هستند.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $srcW = (int)($imgMeta[0] ?? 0);
        $srcH = (int)($imgMeta[1] ?? 0);
        if ($srcW < 32 || $srcH < 32 || $srcW > 8192 || $srcH > 8192) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'ابعاد تصویر باید بین ۳۲×۳۲ تا ۸۱۹۲×۸۱۹۲ پیکسل باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if (!is_dir($avatarsBaseDir) && !@mkdir($avatarsBaseDir, 0755, true)) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'امکان ایجاد پوشه ذخیره تصاویر پروفایل روی سرور وجود ندارد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // cPanel/LiteSpeed-safe hardened .htaccess inside /uploads/avatars/ (NO -ExecCGI which triggers HTTP 500 on shared hosts!)
        $htaccessAvt = $avatarsBaseDir . '/.htaccess';
        $safeUploadHtaccess = "Options -Indexes\n<IfModule mod_headers.c>\n  Header set X-Content-Type-Options \"nosniff\"\n</IfModule>\n<FilesMatch \"\\.(php|phtml|php3|php4|php5|php7|php8|phar|pl|py|jsp|asp|sh|cgi|svg|html|htm|js)$\">\n  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n</FilesMatch>\n";
        $currAvtHt = file_exists($htaccessAvt) ? (string)@file_get_contents($htaccessAvt) : '';
        if ($currAvtHt === '' || stripos($currAvtHt, 'ExecCGI') !== false) {
            @file_put_contents($htaccessAvt, $safeUploadHtaccess);
        }

        // Server-side GD re-encoding: center-crop to clean 360x360 square JPEG (100% compatible with iOS Safari, Android & desktop)
        $finalExt = $allowedAvatarMimes[$verifiedMime];
        $finalBinary = null;
        if (function_exists('imagecreatefromstring') && function_exists('imagecreatetruecolor')) {
            $srcImg = @imagecreatefromstring($binaryData);
            if ($srcImg !== false) {
                $side = min($srcW, $srcH);
                $cropX = (int)floor(($srcW - $side) / 2);
                $cropY = (int)floor(($srcH - $side) / 2);
                $targetDim = min(360, max(128, $side));
                $dstImg = imagecreatetruecolor($targetDim, $targetDim);
                if ($dstImg !== false) {
                    $whiteBg = imagecolorallocate($dstImg, 255, 255, 255);
                    imagefill($dstImg, 0, 0, $whiteBg);
                    imagecopyresampled($dstImg, $srcImg, 0, 0, $cropX, $cropY, $targetDim, $targetDim, $side, $side);

                    ob_start();
                    if (function_exists('imagejpeg')) {
                        imagejpeg($dstImg, null, 88);
                        $finalExt = 'jpg';
                    } elseif (function_exists('imagewebp')) {
                        imagewebp($dstImg, null, 86);
                        $finalExt = 'webp';
                    }
                    $encoded = ob_get_clean();
                    imagedestroy($dstImg);
                    if (is_string($encoded) && strlen($encoded) > 100) {
                        $finalBinary = $encoded;
                    }
                }
                imagedestroy($srcImg);
            }
        }

        if ($finalBinary === null) {
            // Reject if GD failed to decode as a clean raster image (prevents crafted/corrupt payloads)
            if (function_exists('imagecreatefromstring')) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'پردازش امنیتی تصویر ناموفق بود؛ لطفاً یک فایل تصویر سالم دیگر انتخاب کنید.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $finalBinary = $binaryData;
        }

        $randName = 'avt_' . substr(hash('sha256', $custPhone . '|' . bin2hex(random_bytes(8))), 0, 16) . '_' . $nowTs . '.' . $finalExt;
        $targetFile = $avatarsBaseDir . '/' . $randName;
        if (@file_put_contents($targetFile, $finalBinary) === false) {
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'ذخیره تصویر پروفایل روی سرور ناموفق بود.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Remove previous avatar file safely & persist new avatar_url in MySQL
        $safeRemoveOldAvatar((string)($custRow['avatar_url'] ?? ''));
        $publicAvatarUrl = '/uploads/avatars/' . $randName;
        $updAvt = $pdo->prepare("UPDATE customers SET avatar_url = :avt, updated_at = CURRENT_TIMESTAMP WHERE id = :id");
        $updAvt->execute([':avt' => $publicAvatarUrl, ':id' => $custId]);

        // Record rate-limit timestamp
        $rlEntries[] = $nowTs;
        $rlMap[$custPhone] = $rlEntries;
        pdoSetSetting($pdo, $dbDriver, 'avatar_upload_rl_v1', $rlMap);

        echo json_encode([
            'ok'        => true,
            'avatarUrl' => $publicAvatarUrl,
            'size'      => strlen($finalBinary),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7.01 CUSTOMER / CHECKOUT CARD-TO-CARD RECEIPT UPLOAD (?action=upload_receipt)
    // Placed before strict JSON body parsing so multipart/form-data works seamlessly.
    if ($action === 'upload_receipt') {
        $receiptIp = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        $rcpRateMap = pdoGetSetting($pdo, 'receipt_upload_rate_limits', []);
        if (!is_array($rcpRateMap)) $rcpRateMap = [];
        $rcpNow = time();
        foreach ($rcpRateMap as $rk => $rRec) {
            if (!is_array($rRec) || (($rRec['windowStart'] ?? 0) + 3600) < $rcpNow) {
                unset($rcpRateMap[$rk]);
            }
        }
        $ipRec = $rcpRateMap[$receiptIp] ?? ['count' => 0, 'windowStart' => $rcpNow];
        if ((int)$ipRec['count'] >= 10) {
            http_response_code(429);
            echo json_encode(['ok' => false, 'code' => 'UPLOAD_RATE_LIMIT', 'error' => 'تعداد آپلود رسید بیش از حد مجاز بوده است. لطفاً کمی بعد تلاش کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $ipRec['count'] = (int)$ipRec['count'] + 1;
        $rcpRateMap[$receiptIp] = $ipRec;
        pdoSetSetting($pdo, $dbDriver, 'receipt_upload_rate_limits', $rcpRateMap);

        $orderCode = trim((string)($_POST['orderCode'] ?? $_GET['orderCode'] ?? ''));
        $receiptRef = mb_substr(trim(strip_tags(toEnglishDigitsPhp((string)($_POST['receiptRef'] ?? '')))), 0, 120);
        $rawPhone = normalizeIranPhonePhp((string)($_POST['customerPhone'] ?? ''));

        // Identify verified customer session (if logged in) or admin session
        $isAdminUploader = verifyAdminJwtToken($pdo, $appConfig, getRequestAdminToken($_POST), false);
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        $verifiedCustomerId = $authSession !== null ? (string)$authSession['customerId'] : '';
        $verifiedCustomerPhone = $authSession !== null ? (string)$authSession['phone'] : '';

        // If attaching to an existing order, enforce strict per-account ownership before writing file
        $existingOrderRow = null;
        if ($orderCode !== '') {
            $ordChk = $pdo->prepare("SELECT id, order_code, owner_customer_id, phone, payment_status FROM orders WHERE order_code = :c LIMIT 1");
            $ordChk->execute([':c' => $orderCode]);
            $existingOrderRow = $ordChk->fetch(PDO::FETCH_ASSOC);
            if (!$existingOrderRow) {
                http_response_code(404);
                echo json_encode(['ok' => false, 'error' => 'سفارش مورد نظر یافت نشد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $ordOwnerId = trim((string)($existingOrderRow['owner_customer_id'] ?? ''));
            $isRegisteredAccountOrder = ($ordOwnerId !== '' && strpos($ordOwnerId, 'guest_') !== 0);
            $orderPhoneNorm = normalizeIranPhonePhp((string)($existingOrderRow['phone'] ?? ''));
            if ($isAdminUploader) {
                $ownsOrder = true;
            } elseif ($isRegisteredAccountOrder) {
                // Registered-account orders strictly require the exact authenticated owner's Customer JWT
                $ownsOrder = ($verifiedCustomerId !== '' && $verifiedCustomerId === $ordOwnerId);
            } elseif ($verifiedCustomerId !== '') {
                // A logged-in customer cannot upload receipts onto someone else's guest order
                $ownsOrder = ($ordOwnerId === '' && $verifiedCustomerPhone !== '' && $verifiedCustomerPhone === $orderPhoneNorm);
            } else {
                // Guest checkout receipt upload requires exact 11-digit order phone match
                $ownsOrder = ($rawPhone !== '' && $orderPhoneNorm !== '' && $rawPhone === $orderPhoneNorm);
            }
            if (!$ownsOrder) {
                http_response_code(403);
                echo json_encode(['ok' => false, 'error' => 'دسترسی غیرمجاز: شما فقط مجاز به ارسال فیش برای سفارش‌های ثبت‌شده در حساب کاربری خودتان هستید.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            if ((string)($existingOrderRow['payment_status'] ?? '') === 'paid') {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'پرداخت این سفارش قبلاً تایید شده است.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }

        $allowedMimes = [
            'image/jpeg' => 'jpg',
            'image/png'  => 'png',
            'image/webp' => 'webp',
            'image/gif'  => 'gif',
        ];
        $maxBytes = 5 * 1024 * 1024;
        $publicUrl = '';

        if (!empty($_FILES['file']) && is_array($_FILES['file']) && (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE) {
            $uploadErr = (int)($_FILES['file']['error'] ?? UPLOAD_ERR_NO_FILE);
            if ($uploadErr !== UPLOAD_ERR_OK) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'خطا در آپلود فایل تصویر رسید (کد ' . $uploadErr . ').'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $tmpPath = (string)($_FILES['file']['tmp_name'] ?? '');
            $fileSize = (int)($_FILES['file']['size'] ?? 0);
            if ($tmpPath === '' || !is_uploaded_file($tmpPath) || $fileSize <= 0) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'فایل تصویر رسید معتبر نیست.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            if ($fileSize > $maxBytes) {
                http_response_code(413);
                echo json_encode(['ok' => false, 'error' => 'حجم تصویر رسید نباید بیشتر از ۵ مگابایت باشد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $binaryData = @file_get_contents($tmpPath);
            if (!is_string($binaryData) || $binaryData === '') {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'خواندن فایل تصویر رسید ناموفق بود.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $imgInfo = @getimagesizefromstring($binaryData);
            if (!$imgInfo || empty($imgInfo['mime'])) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'فایل انتخاب‌شده یک تصویر معتبر (JPG / PNG / WebP) نیست.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $verifiedMime = strtolower((string)$imgInfo['mime']);
            if ($verifiedMime === 'image/jpg') $verifiedMime = 'image/jpeg';
            if (!isset($allowedMimes[$verifiedMime])) {
                http_response_code(400);
                echo json_encode(['ok' => false, 'error' => 'فقط فرمت‌های تصویری JPG، PNG، WebP و GIF مجاز هستند.'], JSON_UNESCAPED_UNICODE);
                exit;
            }

            $uploadsBase = dirname(__DIR__) . '/uploads/receipts';
            if (!is_dir($uploadsBase) && !@mkdir($uploadsBase, 0755, true)) {
                http_response_code(500);
                echo json_encode(['ok' => false, 'error' => 'امکان ایجاد پوشه ذخیره رسید روی سرور وجود ندارد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $htaccessPath = $uploadsBase . '/.htaccess';
            $currRecHt = file_exists($htaccessPath) ? (string)@file_get_contents($htaccessPath) : '';
            if ($currRecHt === '' || stripos($currRecHt, 'ExecCGI') !== false) {
                @file_put_contents(
                    $htaccessPath,
                    "Options -Indexes\n<FilesMatch \"\\.(php|phtml|php3|php4|php5|php7|php8|phar|pl|py|jsp|asp|sh|cgi)$\">\n  <IfModule mod_authz_core.c>\n    Require all denied\n  </IfModule>\n  <IfModule !mod_authz_core.c>\n    Order allow,deny\n    Deny from all\n  </IfModule>\n</FilesMatch>\n"
                );
            }
            $ext = $allowedMimes[$verifiedMime];
            $fileName = 'rcp_' . time() . '_' . bin2hex(random_bytes(6)) . '.' . $ext;
            if (@file_put_contents($uploadsBase . '/' . $fileName, $binaryData) === false) {
                http_response_code(500);
                echo json_encode(['ok' => false, 'error' => 'ذخیره تصویر رسید روی هاست ناموفق بود.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $publicUrl = '/uploads/receipts/' . $fileName;
        }

        if ($publicUrl === '' && $receiptRef === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'لطفاً تصویر فیش واریزی یا شماره پیگیری تراکنش را وارد نمایید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $uploadedAtFa = formatMysqlTimestampToJalaliTehran(null, true);
        if ($existingOrderRow) {
            $upd = $pdo->prepare("
                UPDATE orders
                SET payment_method_raw = 'card_to_card',
                    payment_gateway = 'card_to_card',
                    payment_status = 'pending_receipt_review',
                    receipt_image_url = CASE WHEN :rimg != '' THEN :rimg2 ELSE receipt_image_url END,
                    receipt_ref = CASE WHEN :rref != '' THEN :rref2 ELSE receipt_ref END,
                    receipt_note = NULL,
                    receipt_uploaded_at = :rupat
                WHERE id = :id
            ");
            $upd->execute([
                ':rimg'  => $publicUrl,
                ':rimg2' => $publicUrl,
                ':rref'  => $receiptRef,
                ':rref2' => $receiptRef,
                ':rupat' => $uploadedAtFa,
                ':id'    => (int)$existingOrderRow['id'],
            ]);
        }

        echo json_encode([
            'ok'                => true,
            'url'               => $publicUrl,
            'orderCode'         => $orderCode,
            'receiptRef'        => $receiptRef,
            'paymentStatus'     => 'pending_receipt_review',
            'receiptUploadedAt' => $uploadedAtFa,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    $rawInput = file_get_contents('php://input');
    $body = $rawInput ? json_decode($rawInput, true) : null;
    if (!is_array($body)) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Invalid JSON payload']);
        exit;
    }

    // 7.0 REAL-TIME VISITOR TELEMETRY TRACKING (?action=track_visit)
    if ($action === 'track_visit') {
        $clientIp = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
        $maskedIp = maskVisitorIp($clientIp);
        $now = time();
        $todayKey = date('Y-m-d');
        $hourKey = date('H:00');

        $visitorId = substr(preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($body['visitorId'] ?? 'v_' . md5($clientIp))), 0, 48);
        $sessionId = substr(preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($body['sessionId'] ?? 's_' . md5($clientIp . date('YmdH')))), 0, 48);
        $path = mb_substr(trim((string)($body['path'] ?? '/')), 0, 200) ?: '/';
        $pageTitle = mb_substr(trim((string)($body['pageTitle'] ?? 'صفحه اصلی فروشگاه')), 0, 140);
        $viewType = mb_substr(trim((string)($body['viewType'] ?? 'store')), 0, 32);
        $sourceCategory = in_array($body['sourceCategory'] ?? '', ['direct', 'google', 'torob', 'social', 'referral'], true)
            ? $body['sourceCategory']
            : 'direct';
        $referrer = mb_substr(trim((string)($body['referrer'] ?? '')), 0, 250);
        $utmSource = mb_substr(trim((string)($body['utmSource'] ?? '')), 0, 64);
        $utmMedium = mb_substr(trim((string)($body['utmMedium'] ?? '')), 0, 64);
        $utmCampaign = mb_substr(trim((string)($body['utmCampaign'] ?? '')), 0, 64);
        $deviceType = in_array($body['deviceType'] ?? '', ['mobile', 'desktop', 'tablet'], true)
            ? $body['deviceType']
            : 'mobile';
        $os = mb_substr(trim((string)($body['os'] ?? 'Android')), 0, 32);
        $browser = mb_substr(trim((string)($body['browser'] ?? 'Chrome')), 0, 32);
        $screen = mb_substr(trim((string)($body['screen'] ?? '')), 0, 24);
        $productId = mb_substr(trim((string)($body['productId'] ?? '')), 0, 64);
        $productTitle = mb_substr(trim((string)($body['productTitle'] ?? '')), 0, 140);

        $an = loadAnalyticsDataPdo($pdo);
        $an['totalPageViews'] = (int)($an['totalPageViews'] ?? 0) + 1;
        $an['uniqueVisitorsMap'][$visitorId] = $now;
        if (count($an['uniqueVisitorsMap']) > 5000) {
            arsort($an['uniqueVisitorsMap']);
            $an['uniqueVisitorsMap'] = array_slice($an['uniqueVisitorsMap'], 0, 5000, true);
        }

        $active = [];
        foreach (($an['activeSessions'] ?? []) as $sid => $sData) {
            if (is_array($sData) && ((int)($sData['lastSeenAt'] ?? 0) + 300 >= $now)) {
                $active[$sid] = $sData;
            }
        }
        $active[$sessionId] = [
            'sessionId'      => $sessionId,
            'visitorId'      => $visitorId,
            'path'           => $path,
            'pageTitle'      => $pageTitle,
            'sourceCategory' => $sourceCategory,
            'referrer'       => $referrer,
            'deviceType'     => $deviceType,
            'os'             => $os,
            'browser'        => $browser,
            'maskedIp'       => $maskedIp,
            'lastSeenAt'     => $now,
        ];
        $an['activeSessions'] = $active;
        $an['dailyViews'][$todayKey] = (int)($an['dailyViews'][$todayKey] ?? 0) + 1;
        $an['hourlyViews'][$hourKey] = (int)($an['hourlyViews'][$hourKey] ?? 0) + 1;
        $an['sourcesBreakdown'][$sourceCategory] = (int)($an['sourcesBreakdown'][$sourceCategory] ?? 0) + 1;
        $an['devicesBreakdown'][$deviceType] = (int)($an['devicesBreakdown'][$deviceType] ?? 0) + 1;
        $an['osBreakdown'][$os] = (int)($an['osBreakdown'][$os] ?? 0) + 1;
        $an['browsersBreakdown'][$browser] = (int)($an['browsersBreakdown'][$browser] ?? 0) + 1;

        $existingPage = $an['pagesMap'][$path] ?? ['path' => $path, 'title' => $pageTitle, 'viewType' => $viewType, 'views' => 0, 'lastViewedAt' => $now];
        $existingPage['title'] = $pageTitle ?: $existingPage['title'];
        $existingPage['views'] = (int)$existingPage['views'] + 1;
        $existingPage['lastViewedAt'] = $now;
        $an['pagesMap'][$path] = $existingPage;

        if ($productId !== '' && $productTitle !== '') {
            $existingProd = $an['productsMap'][$productId] ?? ['productId' => $productId, 'title' => $productTitle, 'views' => 0, 'lastViewedAt' => $now];
            $existingProd['title'] = $productTitle;
            $existingProd['views'] = (int)$existingProd['views'] + 1;
            $existingProd['lastViewedAt'] = $now;
            $an['productsMap'][$productId] = $existingProd;
        }

        $visitEvent = [
            'id'             => 'vst_' . $now . '_' . mt_rand(100, 999),
            'timestamp'      => date('c', $now),
            'epoch'          => $now,
            'path'           => $path,
            'pageTitle'      => $pageTitle,
            'viewType'       => $viewType,
            'sourceCategory' => $sourceCategory,
            'referrer'       => $referrer,
            'utmSource'      => $utmSource,
            'utmMedium'      => $utmMedium,
            'utmCampaign'    => $utmCampaign,
            'deviceType'     => $deviceType,
            'os'             => $os,
            'browser'        => $browser,
            'screen'         => $screen,
            'maskedIp'       => $maskedIp,
            'productId'      => $productId,
            'productTitle'   => $productTitle,
        ];
        $recent = isset($an['recentVisits']) && is_array($an['recentVisits']) ? $an['recentVisits'] : [];
        array_unshift($recent, $visitEvent);
        $an['recentVisits'] = array_slice($recent, 0, 120);

        pdoSetSetting($pdo, $dbDriver, 'realtime_analytics_state', $an);

        echo json_encode([
            'ok'              => true,
            'onlineNowCount'  => count($active),
            'totalPageViews'  => $an['totalPageViews'],
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7A. SERVER-SIDE ADMIN LOGIN WITH BRUTE-FORCE PROTECTION & `admin_users` PDO TABLE (?action=admin_login)
    if ($action === 'admin_login') {
        $clientIp = $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
        $u = strtolower(trim(normalizePersianDigitsPhp((string)($body['username'] ?? ''))));
        $p = normalizePersianDigitsPhp((string)($body['password'] ?? ''));
        $pin = trim(normalizePersianDigitsPhp((string)($body['pin'] ?? '')));

        $rateCheck = checkAndRecordLoginRateLimitPdo($pdo, $dbDriver, $appConfig, $clientIp, false);
        if (!$rateCheck['allowed']) {
            http_response_code(429);
            $mins = max(1, (int)ceil(($rateCheck['retryAfterSeconds'] ?? 900) / 60));
            echo json_encode([
                'ok'    => false,
                'error' => 'تعداد تلاش‌های ناموفق بیش از حد مجاز (۵ بار) بوده است. لطفاً ' . $mins . ' دقیقه دیگر مجدداً تلاش نمایید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if (verifyAdminCredentialsPdo($pdo, $appConfig, $u, $p, $pin)) {
            checkAndRecordLoginRateLimitPdo($pdo, $dbDriver, $appConfig, $clientIp, true);
            $issued = issueAdminJwtToken($u, $appConfig);
            echo json_encode([
                'ok'                => true,
                'token'             => $issued['token'],
                'csrfToken'         => $issued['csrfToken'],
                'expiresAt'         => $issued['expiresAt'],
                'username'          => $u,
                'expiresIn'         => (int)($appConfig['security']['SESSION_TTL_SECONDS'] ?? 28800),
                'httpOnlyCookieSet' => true,
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        http_response_code(401);
        echo json_encode([
            'ok'    => false,
            'error' => 'نام کاربری، رمز عبور یا پین امنیتی مدیر صحیح نیست. (' . ($rateCheck['remaining'] ?? 0) . ' تلاش باقی‌مانده)',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7B. SERVER-SIDE ADMIN LOGOUT / TOKEN REVOCATION (?action=admin_logout)
    if ($action === 'admin_logout') {
        $token = getRequestAdminToken($body);
        if ($token !== '' && strpos($token, '.') !== false) {
            [$payloadB64] = explode('.', $token, 2);
            $decoded = json_decode((string)base64_decode($payloadB64, true), true);
            if (is_array($decoded) && !empty($decoded['jti'])) {
                $jti = (string)$decoded['jti'];
                $revoked = pdoGetSetting($pdo, 'admin_revoked_jtis', []);
                if (!is_array($revoked)) $revoked = [];
                $revoked[$jti] = time();
                pdoSetSetting($pdo, $dbDriver, 'admin_revoked_jtis', $revoked);
            }
        }
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['SERVER_PORT'] ?? 80) == 443);
        setcookie('vrv_admin_session', '', [
            'expires'  => time() - 3600,
            'path'     => '/',
            'secure'   => $isHttps,
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
        echo json_encode(['ok' => true, 'revoked' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C. SERVER-SIDE ADMIN CREDENTIAL UPDATE IN `admin_users` PDO TABLE (?action=admin_update_credentials)
    if ($action === 'admin_update_credentials') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نشست مدیریتی منقضی شده یا معتبر نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $newU = strtolower(trim(normalizePersianDigitsPhp((string)($body['username'] ?? 'admin'))));
        $newP = normalizePersianDigitsPhp((string)($body['password'] ?? $body['newPassword'] ?? ''));
        $newPin = trim(normalizePersianDigitsPhp((string)($body['pin'] ?? $body['newPin'] ?? '')));

        if ($newU === '' || strlen($newP) < 6 || strlen($newPin) < 4) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'رمز عبور باید حداقل ۶ کاراکتر و پین امنیتی حداقل ۴ رقم باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        $newHash = password_hash('vrv_pepper_v5:' . $newU . ':' . $newP . ':' . $newPin, $algo);

        $pdo->beginTransaction();
        try {
            $pdo->exec("DELETE FROM admin_users");
            $ins = $pdo->prepare("INSERT INTO admin_users (username, password_hash, role) VALUES (:u, :h, 'superadmin')");
            $ins->execute([':u' => $newU, ':h' => $newHash]);
            pdoSetSetting($pdo, $dbDriver, 'admin_revoked_jtis', []);
            $pdo->commit();
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'خطا در بروزرسانی رمز مدیر در دیتابیس.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $issued = issueAdminJwtToken($newU, $appConfig);
        echo json_encode([
            'ok'        => true,
            'token'     => $issued['token'],
            'csrfToken' => $issued['csrfToken'],
            'expiresAt' => $issued['expiresAt'],
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-Customer. SERVER-SIDE CUSTOMER ACCOUNTS, HARDENED SMS OTP, PASSWORD RESET & ANTI-IDOR
    $customerSecret = getCustomerJwtSecret($appConfig);

    $normalizeIranMobileLocal = static function (string $raw): string {
        $digits = preg_replace('/[^0-9]/', '', normalizePersianDigitsPhp($raw)) ?? '';
        if (substr($digits, 0, 4) === '0098' && strlen($digits) === 14) {
            return '0' . substr($digits, 4);
        }
        if (substr($digits, 0, 2) === '98' && strlen($digits) === 12) {
            return '0' . substr($digits, 2);
        }
        if (substr($digits, 0, 1) === '9' && strlen($digits) === 10) {
            return '0' . $digits;
        }
        return $digits;
    };

    $extractCustomerTokenLocal = static function (): string {
        $authHeader = trim((string)($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));
        if (stripos($authHeader, 'Bearer ') === 0) {
            return trim(substr($authHeader, 7));
        }
        $hdrToken = trim((string)($_SERVER['HTTP_X_CUSTOMER_TOKEN'] ?? ''));
        if ($hdrToken !== '') {
            return $hdrToken;
        }
        return trim((string)($_COOKIE['vrv_customer_session'] ?? ''));
    };

    $buildCustomerProfileDto = static function (array $row): array {
        $addresses = [];
        if (!empty($row['addresses_json'])) {
            $decodedAddr = json_decode((string)$row['addresses_json'], true);
            if (is_array($decodedAddr)) {
                $addresses = $decodedAddr;
            }
        }
        $wishlistIds = [];
        if (!empty($row['wishlist_json'])) {
            $decodedWish = json_decode((string)$row['wishlist_json'], true);
            if (is_array($decodedWish)) {
                $wishlistIds = array_values(array_unique(array_filter(array_map('strval', $decodedWish), fn($v) => trim($v) !== '')));
            }
        }
        $createdRaw = (string)($row['created_at'] ?? '');
        $rawDtoPh = trim((string)($row['phone'] ?? ''));
        $cleanDtoPh = strpos($rawDtoPh, 'g:') === 0 ? '' : $rawDtoPh;
        return [
            'id'            => (string)($row['id'] ?? ''),
            'fullName'      => (string)($row['full_name'] ?? 'کاربر وروسایل'),
            'phone'         => $cleanDtoPh,
            'email'         => (string)($row['email'] ?? ''),
            'nationalCode'  => (string)($row['national_code'] ?? ''),
            'city'          => (string)($row['city'] ?? ''),
            'memberSince'   => $createdRaw !== '' ? formatMysqlTimestampToJalaliTehran($createdRaw, false) : '۱۴۰۵',
            'loyaltyPoints' => (int)($row['loyalty_points'] ?? 0),
            'avatarUrl'     => (string)($row['avatar_url'] ?? ''),
            'addresses'     => $addresses,
            'wishlistIds'   => $wishlistIds,
            'tickets'       => [],
        ];
    };

    $findCustomerByPhone = static function (PDO $pdoConn, string $phone): ?array {
        $st = $pdoConn->prepare("SELECT * FROM customers WHERE phone = :p LIMIT 1");
        $st->execute([':p' => $phone]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return is_array($row) ? $row : null;
    };

    $claimVerifiedPriorGuestOrders = static function (PDO $pdoConn, string $newCustomerId, string $verifiedPhone, string $verifiedFullName): void {
        if ($newCustomerId === '' || !preg_match('/^09\d{9}$/', $verifiedPhone)) {
            return;
        }
        try {
            $normCustName = normalizePersianPersonNamePhp($verifiedFullName);
            $stG = $pdoConn->prepare("
                SELECT id, customer_name
                FROM orders
                WHERE phone = :p
                  AND payment_status NOT IN ('pending_payment', 'failed')
                  AND (owner_customer_id IS NULL OR owner_customer_id = '' OR owner_customer_id LIKE 'guest_%')
            ");
            $stG->execute([':p' => $verifiedPhone]);
            $guestRows = $stG->fetchAll(PDO::FETCH_ASSOC);
            if (empty($guestRows)) {
                return;
            }
            $updG = $pdoConn->prepare("UPDATE orders SET owner_customer_id = :cid, account_phone = :aph WHERE id = :id");
            foreach ($guestRows as $gr) {
                $normOrdName = normalizePersianPersonNamePhp((string)($gr['customer_name'] ?? ''));
                $compatible = (
                    $normCustName === ''
                    || $normOrdName === ''
                    || $normOrdName === $normCustName
                    || (function_exists('mb_strpos')
                        ? (mb_strpos($normCustName, $normOrdName) !== false || mb_strpos($normOrdName, $normCustName) !== false)
                        : (strpos($normCustName, $normOrdName) !== false || strpos($normOrdName, $normCustName) !== false))
                );
                if ($compatible) {
                    $updG->execute([
                        ':cid' => $newCustomerId,
                        ':aph' => $verifiedPhone,
                        ':id'  => (int)$gr['id'],
                    ]);
                }
            }
        } catch (Throwable $eClaim) {
            // Non-blocking
        }
    };

    $hydrateFromLatestOrder = static function (PDO $pdoConn, string $phone): array {
        try {
            $st = $pdoConn->prepare("SELECT customer_name, city, address, postal_code FROM orders WHERE phone = :p AND payment_status = 'paid' ORDER BY id DESC LIMIT 1");
            $st->execute([':p' => $phone]);
            $ord = $st->fetch(PDO::FETCH_ASSOC);
            if (is_array($ord)) {
                $addrs = [];
                if (trim((string)($ord['address'] ?? '')) !== '') {
                    $addrs[] = [
                        'id'            => 'addr-ord-' . time(),
                        'title'         => 'آدرس ثبت‌شده در سفارش قبلی',
                        'recipientName' => (string)($ord['customer_name'] ?? 'کاربر وروسایل'),
                        'phone'         => $phone,
                        'city'          => (string)($ord['city'] ?? ''),
                        'postalCode'    => (string)($ord['postal_code'] ?? ''),
                        'fullAddress'   => (string)($ord['address'] ?? ''),
                        'isDefault'     => true,
                    ];
                }
                return [
                    'full_name'      => trim((string)($ord['customer_name'] ?? '')) ?: 'کاربر وروسایل',
                    'city'           => trim((string)($ord['city'] ?? '')),
                    'addresses_json' => json_encode($addrs, JSON_UNESCAPED_UNICODE),
                ];
            }
        } catch (Throwable $e) {
            // Ignore order hydration failures
        }
        return [
            'full_name'      => 'کاربر وروسایل',
            'city'           => '',
            'addresses_json' => '[]',
        ];
    };

    $issueCustomerSessionLocal = static function (
        PDO $pdoConn,
        string $driver,
        string $secret,
        array $customerRow
    ) use ($buildCustomerProfileDto): array {
        $cid   = (string)($customerRow['id'] ?? ('cust-' . bin2hex(random_bytes(6))));
        $phone = (string)($customerRow['phone'] ?? '');
        $email = (string)($customerRow['email'] ?? '');
        $ver   = max(1, (int)($customerRow['session_version'] ?? 1));

        $sessMap = pdoGetSetting($pdoConn, 'customer_sessions_v1', []);
        if (!is_array($sessMap)) $sessMap = [];
        $verKey = $phone !== '' ? $phone : $cid;
        $sessMap[$verKey] = [
            'version'   => $ver,
            'updatedAt' => date('c'),
        ];
        pdoSetSetting($pdoConn, $driver, 'customer_sessions_v1', $sessMap);

        $exp = time() + (7 * 86400);
        $payloadB64 = rtrim(strtr(base64_encode((string)json_encode([
            'sub'   => $cid,
            'phone' => $phone,
            'email' => $email,
            'ver'   => $ver,
            'exp'   => $exp,
        ])), '+/', '-_'), '=');
        $sig = hash_hmac('sha256', $payloadB64, $secret);
        $cToken = $payloadB64 . '.' . $sig;

        // Persist HttpOnly customer session cookie (SameSite=Lax survives Zibal/bank gateway redirects & page reloads)
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ((int)($_SERVER['SERVER_PORT'] ?? 80) === 443);
        @setcookie('vrv_customer_session', $cToken, [
            'expires'  => $exp,
            'path'     => '/',
            'secure'   => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);

        return [
            'customerId'     => $cid,
            'phone'          => $phone,
            'customerToken'  => $cToken,
            'sessionVersion' => $ver,
            'expiresAt'      => $exp * 1000,
            'profile'        => $buildCustomerProfileDto($customerRow),
        ];
    };

    $verifyCustomerTokenLocal = static function (PDO $pdoConn, string $secret) use ($extractCustomerTokenLocal, $findCustomerByPhone): ?array {
        $cToken = $extractCustomerTokenLocal();
        if ($cToken === '' || strpos($cToken, '.') === false) {
            return null;
        }
        [$pB64, $sig] = explode('.', $cToken, 2);
        if (!hash_equals(hash_hmac('sha256', $pB64, $secret), $sig)) {
            return null;
        }
        $dec = json_decode((string)base64_decode(str_pad(strtr($pB64, '-_', '+/'), (int)(ceil(strlen($pB64) / 4) * 4), '='), true), true);
        if (!is_array($dec) || empty($dec['exp']) || (int)$dec['exp'] < time()) {
            return null;
        }
        $phone = (string)($dec['phone'] ?? '');
        $sub   = (string)($dec['sub'] ?? '');
        $ver   = (int)($dec['ver'] ?? 1);

        $sessMap = pdoGetSetting($pdoConn, 'customer_sessions_v1', []);
        $verKey = $phone !== '' ? $phone : $sub;
        $currVer = (int)($sessMap[$verKey]['version'] ?? 1);
        if ($phone !== '') {
            $custRow = $findCustomerByPhone($pdoConn, $phone);
            if ($custRow) {
                $currVer = max($currVer, (int)($custRow['session_version'] ?? 1));
            }
        }
        if ($ver < $currVer) {
            return null;
        }
        return [
            'sub'   => $sub,
            'phone' => $phone,
            'email' => (string)($dec['email'] ?? ''),
            'ver'   => $ver,
        ];
    };

    $signShortProofToken = static function (string $cid, string $phone, string $purpose, int $exp, string $secret): string {
        $payload = json_encode(['cid' => $cid, 'phone' => $phone, 'purpose' => $purpose, 'exp' => $exp]);
        $pB64 = rtrim(strtr(base64_encode((string)$payload), '+/', '-_'), '=');
        $sig = hash_hmac('sha256', 'proof:' . $pB64, $secret);
        return $pB64 . '.' . $sig;
    };

    $verifyShortProofToken = static function (string $token, string $expectedPhone, string $expectedPurpose, string $secret): ?array {
        if ($token === '' || strpos($token, '.') === false) {
            return null;
        }
        [$pB64, $sig] = explode('.', $token, 2);
        if (!hash_equals(hash_hmac('sha256', 'proof:' . $pB64, $secret), $sig)) {
            return null;
        }
        $dec = json_decode((string)base64_decode(strtr($pB64, '-_', '+/'), true), true);
        if (!is_array($dec) || empty($dec['cid']) || empty($dec['exp'])) {
            return null;
        }
        if ((int)$dec['exp'] < time()) {
            return null;
        }
        if (($dec['phone'] ?? '') !== $expectedPhone || ($dec['purpose'] ?? '') !== $expectedPurpose) {
            return null;
        }
        return $dec;
    };

    // 7C-1) SEND SERVER-SIDE SMS OTP WITH ANTI-BOMBING RATE LIMITS (?action=send_customer_otp)
    if ($action === 'send_customer_otp') {
        $phone = $normalizeIranMobileLocal((string)($body['phone'] ?? ''));
        $rawPurpose = strtolower(trim((string)($body['purpose'] ?? 'login')));
        $purpose = in_array($rawPurpose, ['login', 'register', 'reset_password'], true) ? $rawPurpose : 'login';

        if (!preg_match('/^09\d{9}$/', $phone)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'code' => 'INVALID_MOBILE', 'error' => 'شماره موبایل واردشده نامعتبر است (باید با ۰۹ شروع شود و ۱۱ رقم باشد).'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $now = time();
        $clientIp = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');

        // Clean up expired challenges older than 24 hours
        $pdo->prepare("DELETE FROM otp_challenges WHERE created_at < :old")->execute([':old' => $now - 86400]);

        // Rate Limit 1: 60-second cooldown per phone number
        $stCooldown = $pdo->prepare("SELECT created_at FROM otp_challenges WHERE phone = :p ORDER BY created_at DESC LIMIT 1");
        $stCooldown->execute([':p' => $phone]);
        $lastSentAt = (int)($stCooldown->fetchColumn() ?: 0);
        if ($lastSentAt > 0 && ($now - $lastSentAt) < 60) {
            $retryAfter = 60 - ($now - $lastSentAt);
            http_response_code(429);
            echo json_encode([
                'ok'         => false,
                'code'       => 'OTP_COOLDOWN',
                'retryAfter' => $retryAfter,
                'error'      => "لطفاً {$retryAfter} ثانیه صبر کنید و سپس مجدداً درخواست کد تایید دهید.",
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Rate Limit 2: Max 5 OTP SMS per phone number per hour
        $stPhoneHour = $pdo->prepare("SELECT COUNT(*) FROM otp_challenges WHERE phone = :p AND created_at >= :since");
        $stPhoneHour->execute([':p' => $phone, ':since' => $now - 3600]);
        if ((int)$stPhoneHour->fetchColumn() >= 5) {
            http_response_code(429);
            echo json_encode([
                'ok'         => false,
                'code'       => 'OTP_PHONE_LIMIT',
                'retryAfter' => 600,
                'error'      => 'تعداد درخواست‌های کد پیامکی برای این شماره بیش از حد مجاز بوده است. لطفاً کمی بعد تلاش نمایید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Rate Limit 3: Max 15 OTP SMS per IP per hour
        $stIpHour = $pdo->prepare("SELECT COUNT(*) FROM otp_challenges WHERE ip_address = :ip AND created_at >= :since");
        $stIpHour->execute([':ip' => $clientIp, ':since' => $now - 3600]);
        if ((int)$stIpHour->fetchColumn() >= 15) {
            http_response_code(429);
            echo json_encode([
                'ok'         => false,
                'code'       => 'OTP_IP_LIMIT',
                'retryAfter' => 600,
                'error'      => 'محدودیت امنیتی ارسال پیامک برای این شبکه فعال شده است. لطفاً دقایقی دیگر تلاش کنید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // For registration, prevent sending SMS if account already exists in MySQL `customers`
        if ($purpose === 'register') {
            $existingCust = $findCustomerByPhone($pdo, $phone);
            if ($existingCust) {
                http_response_code(409);
                echo json_encode([
                    'ok'    => false,
                    'code'  => 'ACCOUNT_EXISTS',
                    'error' => 'این شماره موبایل قبلاً در فروشگاه ثبت‌نام شده است. لطفاً از بخش ورود یا فراموشی رمز عبور اقدام نمایید.',
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }

        // Generate cryptographically secure 5-digit OTP & server-side challenge ID
        $otp = (string)random_int(10000, 99999);
        $challengeId = bin2hex(random_bytes(16));
        $exp = $now + 120; // 2 minutes expiry
        $codeHash = hash_hmac('sha256', $challengeId . ':' . $phone . ':' . $purpose . ':' . $otp . ':' . $exp, $customerSecret);

        require_once __DIR__ . '/sms_service.php';
        $smsService = new VarvasayelSmsService($appConfig, $pdo);
        $res = $smsService->sendOtp($phone, $otp);

        if (empty($res['ok'])) {
            $isDisabled = (($res['code'] ?? '') === 'SMS_SERVICE_DISABLED' || ($res['mode'] ?? '') === 'disabled');
            http_response_code($isDisabled ? 503 : 502);
            echo json_encode([
                'ok'    => false,
                'code'  => $res['code'] ?? 'SMS_DELIVERY_FAILED',
                'error' => $res['error'] ?? 'خطا در ارسال پیامک کد تایید از طریق سامانه پیامکی. لطفاً لحظاتی بعد مجدداً تلاش کنید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Persist single-use server-side OTP challenge ONLY after real SMS dispatch succeeded
        $insChallenge = $pdo->prepare("
            INSERT INTO otp_challenges (id, phone, purpose, code_hash, attempts, max_attempts, used, ip_address, expires_at, created_at)
            VALUES (:id, :phone, :purpose, :code_hash, 0, 5, 0, :ip, :exp, :created)
        ");
        $insChallenge->execute([
            ':id'        => $challengeId,
            ':phone'     => $phone,
            ':purpose'   => $purpose,
            ':code_hash' => $codeHash,
            ':ip'        => $clientIp,
            ':exp'       => $exp,
            ':created'   => $now,
        ]);

        // Signed token carries challenge metadata (NEVER contains the OTP code!)
        $tokenSig = hash_hmac('sha256', 'otptok:' . $challengeId . ':' . $phone . ':' . $purpose . ':' . $exp, $customerSecret);
        $otpToken = rtrim(strtr(base64_encode((string)json_encode([
            'cid'     => $challengeId,
            'phone'   => $phone,
            'purpose' => $purpose,
            'exp'     => $exp,
            'sig'     => $tokenSig,
        ])), '+/', '-_'), '=');

        echo json_encode([
            'ok'              => true,
            'otpToken'        => $otpToken,
            'purpose'         => $purpose,
            'expiresIn'       => 120,
            'cooldownSeconds' => 60,
            'provider'        => $res['provider'] ?? 'sms',
            'message'         => 'کد تایید ۵ رقمی با موفقیت به شماره همراه شما پیامک شد.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-2) VERIFY SERVER-SIDE SINGLE-USE SMS OTP (?action=verify_customer_otp)
    if ($action === 'verify_customer_otp') {
        $phone = $normalizeIranMobileLocal((string)($body['phone'] ?? ''));
        $cleanOtp = preg_replace('/[^0-9]/', '', normalizePersianDigitsPhp((string)($body['code'] ?? $body['otp'] ?? ''))) ?? '';
        $otpToken = trim((string)($body['otpToken'] ?? ''));

        if (!preg_match('/^09\d{9}$/', $phone) || strlen($cleanOtp) !== 5 || $otpToken === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'اطلاعات ارسالی یا کد تایید ۵ رقمی نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $decodedRaw = base64_decode(strtr($otpToken, '-_', '+/'), true);
        $tokenData = $decodedRaw ? json_decode($decodedRaw, true) : null;

        if (
            !is_array($tokenData) ||
            empty($tokenData['cid']) ||
            empty($tokenData['exp']) ||
            empty($tokenData['sig']) ||
            ($tokenData['phone'] ?? '') !== $phone
        ) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'توکن اعتبارسنجی پیامک نامعتبر یا منقضی است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $cid = (string)$tokenData['cid'];
        $purpose = (string)($tokenData['purpose'] ?? 'login');
        $exp = (int)$tokenData['exp'];
        $expectedTokSig = hash_hmac('sha256', 'otptok:' . $cid . ':' . $phone . ':' . $purpose . ':' . $exp, $customerSecret);
        if (!hash_equals($expectedTokSig, (string)$tokenData['sig'])) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'امضای دیجیتال توکن پیامک نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $stChal = $pdo->prepare("SELECT * FROM otp_challenges WHERE id = :id LIMIT 1");
        $stChal->execute([':id' => $cid]);
        $challenge = $stChal->fetch(PDO::FETCH_ASSOC);

        if (!is_array($challenge) || ($challenge['phone'] ?? '') !== $phone) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'درخواست کد تایید یافت نشد. لطفاً کد جدید دریافت کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if ((int)$challenge['used'] !== 0) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'این کد تایید قبلاً استفاده شده است. لطفاً کد جدید دریافت کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if (time() > (int)$challenge['expires_at']) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'مهلت زمانی کد تایید به پایان رسیده است. لطفاً کد جدید دریافت کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $attempts = (int)$challenge['attempts'];
        $maxAttempts = max(1, (int)($challenge['max_attempts'] ?? 5));
        if ($attempts >= $maxAttempts) {
            http_response_code(429);
            echo json_encode(['ok' => false, 'code' => 'OTP_MAX_ATTEMPTS', 'error' => 'تعداد تلاش‌های اشتباه برای این کد به حد مجاز رسید. لطفاً کد جدید دریافت کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $expectedCodeHash = hash_hmac('sha256', $cid . ':' . $phone . ':' . $purpose . ':' . $cleanOtp . ':' . (int)$challenge['expires_at'], $customerSecret);
        if (!hash_equals((string)$challenge['code_hash'], $expectedCodeHash)) {
            $newAttempts = $attempts + 1;
            $pdo->prepare("UPDATE otp_challenges SET attempts = :att WHERE id = :id")->execute([
                ':att' => $newAttempts,
                ':id'  => $cid,
            ]);
            $remaining = max(0, $maxAttempts - $newAttempts);
            http_response_code(400);
            echo json_encode([
                'ok'                => false,
                'remainingAttempts' => $remaining,
                'error'             => $remaining > 0
                    ? "کد تایید ۵ رقمی واردشده اشتباه است ({$remaining} تلاش باقی‌مانده)."
                    : 'کد تایید اشتباه بود و این کد باطل شد. لطفاً کد جدید دریافت نمایید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // OTP matched! Mark challenge as verified (used = 1) strictly single-use
        $pdo->prepare("UPDATE otp_challenges SET used = 1 WHERE id = :id")->execute([':id' => $cid]);

        if ($purpose === 'reset_password') {
            $resetExp = time() + 300;
            $resetToken = $signShortProofToken($cid, $phone, 'reset_password', $resetExp, $customerSecret);
            echo json_encode([
                'ok'         => true,
                'verified'   => true,
                'purpose'    => 'reset_password',
                'resetToken' => $resetToken,
                'expiresIn'  => 300,
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ($purpose === 'register') {
            $regExp = time() + 300;
            $registrationToken = $signShortProofToken($cid, $phone, 'register', $regExp, $customerSecret);
            echo json_encode([
                'ok'                => true,
                'verified'          => true,
                'purpose'           => 'register',
                'registrationToken' => $registrationToken,
                'expiresIn'         => 300,
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Default purpose === 'login': find or seamlessly provision verified customer in MySQL
        $customerRow = $findCustomerByPhone($pdo, $phone);
        if (!$customerRow) {
            $hydrated = $hydrateFromLatestOrder($pdo, $phone);
            $newCid = 'cust-' . bin2hex(random_bytes(8));
            $insCust = $pdo->prepare("
                INSERT INTO customers (id, phone, full_name, email, national_code, city, password_hash, addresses_json, loyalty_points, session_version)
                VALUES (:id, :phone, :full_name, '', '', :city, '', :addrs, 0, 1)
            ");
            $insCust->execute([
                ':id'        => $newCid,
                ':phone'     => $phone,
                ':full_name' => $hydrated['full_name'],
                ':city'      => $hydrated['city'],
                ':addrs'     => $hydrated['addresses_json'],
            ]);
            $claimVerifiedPriorGuestOrders($pdo, $newCid, $phone, (string)$hydrated['full_name']);
            $customerRow = $findCustomerByPhone($pdo, $phone) ?: [
                'id'              => $newCid,
                'phone'           => $phone,
                'full_name'       => $hydrated['full_name'],
                'email'           => '',
                'national_code'   => '',
                'city'            => $hydrated['city'],
                'addresses_json'  => $hydrated['addresses_json'],
                'loyalty_points'  => 0,
                'session_version' => 1,
                'created_at'      => date('Y-m-d'),
            ];
        }

        // Consume challenge completely for login (used = 2)
        $pdo->prepare("UPDATE otp_challenges SET used = 2 WHERE id = :id")->execute([':id' => $cid]);

        $sessionBundle = $issueCustomerSessionLocal($pdo, $dbDriver, $customerSecret, $customerRow);
        echo json_encode(array_merge([
            'ok'       => true,
            'verified' => true,
            'purpose'  => 'login',
        ], $sessionBundle), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-3) SERVER-SIDE CUSTOMER REGISTRATION (REQUIRES VERIFIED SMS OTP PROOF) (?action=customer_register)
    if ($action === 'customer_register') {
        $phone = $normalizeIranMobileLocal((string)($body['phone'] ?? ''));
        $regToken = trim((string)($body['registrationToken'] ?? ''));
        $fullName = trim((string)($body['fullName'] ?? ''));
        $city = trim((string)($body['city'] ?? ''));
        $password = (string)($body['password'] ?? '');
        $address = trim((string)($body['address'] ?? ''));
        $postalCode = preg_replace('/[^0-9]/', '', normalizePersianDigitsPhp((string)($body['postalCode'] ?? ''))) ?? '';

        if (!preg_match('/^09\d{9}$/', $phone)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'شماره موبایل ۱۱ رقمی معتبر نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if (mb_strlen($fullName) < 3) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'نام و نام خانوادگی باید حداقل ۳ حرف باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if (mb_strlen($city) < 2) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'لطفاً نام شهر محل سکونت خود را وارد نمایید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if (strlen($password) < 6) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'رمز عبور باید حداقل ۶ کاراکتر باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $proof = $verifyShortProofToken($regToken, $phone, 'register', $customerSecret);
        if (!$proof) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'اعتبار تایید پیامک به پایان رسیده است. لطفاً مجدداً کد تایید دریافت کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $stChal = $pdo->prepare("SELECT used FROM otp_challenges WHERE id = :id AND phone = :p AND purpose = 'register' LIMIT 1");
        $stChal->execute([':id' => $proof['cid'], ':p' => $phone]);
        $chalRow = $stChal->fetch(PDO::FETCH_ASSOC);
        if (!is_array($chalRow) || (int)$chalRow['used'] !== 1) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'توکن ثبت‌نام نامعتبر یا قبلاً استفاده شده است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ($findCustomerByPhone($pdo, $phone)) {
            http_response_code(409);
            echo json_encode(['ok' => false, 'error' => 'این شماره موبایل قبلاً ثبت‌نام شده است. لطفاً وارد شوید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        $pwdHash = password_hash($password, $algo);
        $newCid = 'cust-' . bin2hex(random_bytes(8));
        $addresses = [];
        if ($address !== '') {
            $addresses[] = [
                'id'            => 'addr-' . time(),
                'title'         => 'آدرس پیش‌فرض',
                'recipientName' => $fullName,
                'phone'         => $phone,
                'city'          => $city,
                'postalCode'    => $postalCode,
                'fullAddress'   => $address,
                'isDefault'     => true,
            ];
        }

        $pdo->prepare("UPDATE otp_challenges SET used = 2 WHERE id = :id")->execute([':id' => $proof['cid']]);
        $insCust = $pdo->prepare("
            INSERT INTO customers (id, phone, full_name, email, national_code, city, password_hash, addresses_json, loyalty_points, session_version)
            VALUES (:id, :phone, :full_name, '', '', :city, :pwd_hash, :addrs, 0, 1)
        ");
        $insCust->execute([
            ':id'        => $newCid,
            ':phone'     => $phone,
            ':full_name' => mb_substr($fullName, 0, 120),
            ':city'      => mb_substr($city, 0, 80),
            ':pwd_hash'  => $pwdHash,
            ':addrs'     => json_encode($addresses, JSON_UNESCAPED_UNICODE),
        ]);
        $claimVerifiedPriorGuestOrders($pdo, $newCid, $phone, $fullName);

        $customerRow = $findCustomerByPhone($pdo, $phone);
        $sessionBundle = $issueCustomerSessionLocal($pdo, $dbDriver, $customerSecret, $customerRow ?: [
            'id'              => $newCid,
            'phone'           => $phone,
            'full_name'       => $fullName,
            'city'            => $city,
            'addresses_json'  => json_encode($addresses, JSON_UNESCAPED_UNICODE),
            'loyalty_points'  => 0,
            'session_version' => 1,
            'created_at'      => date('Y-m-d'),
        ]);

        echo json_encode(array_merge(['ok' => true], $sessionBundle), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-4) SERVER-SIDE PASSWORD RESET AFTER SMS OTP VERIFICATION (?action=customer_reset_password)
    if ($action === 'customer_reset_password') {
        $phone = $normalizeIranMobileLocal((string)($body['phone'] ?? ''));
        $resetToken = trim((string)($body['resetToken'] ?? ''));
        $newPassword = (string)($body['newPassword'] ?? '');

        if (!preg_match('/^09\d{9}$/', $phone)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'شماره موبایل ۱۱ رقمی معتبر نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if (strlen($newPassword) < 6) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'رمز عبور جدید باید حداقل ۶ کاراکتر باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $proof = $verifyShortProofToken($resetToken, $phone, 'reset_password', $customerSecret);
        if (!$proof) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'مهلت بازنشانی رمز عبور به پایان رسیده است. لطفاً مجدداً کد تایید پیامکی دریافت کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $stChal = $pdo->prepare("SELECT used FROM otp_challenges WHERE id = :id AND phone = :p AND purpose = 'reset_password' LIMIT 1");
        $stChal->execute([':id' => $proof['cid'], ':p' => $phone]);
        $chalRow = $stChal->fetch(PDO::FETCH_ASSOC);
        if (!is_array($chalRow) || (int)$chalRow['used'] !== 1) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'توکن بازنشانی رمز عبور قبلاً استفاده شده یا نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Consume reset proof strictly single-use
        $pdo->prepare("UPDATE otp_challenges SET used = 2 WHERE id = :id")->execute([':id' => $proof['cid']]);

        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        $newHash = password_hash($newPassword, $algo);
        $existingCust = $findCustomerByPhone($pdo, $phone);

        if ($existingCust) {
            $nextVer = max(1, (int)($existingCust['session_version'] ?? 1)) + 1;
            $pdo->prepare("UPDATE customers SET password_hash = :h, session_version = :v, updated_at = CURRENT_TIMESTAMP WHERE phone = :p")
                ->execute([':h' => $newHash, ':v' => $nextVer, ':p' => $phone]);
        } else {
            $hydrated = $hydrateFromLatestOrder($pdo, $phone);
            $newCid = 'cust-' . bin2hex(random_bytes(8));
            $pdo->prepare("
                INSERT INTO customers (id, phone, full_name, email, national_code, city, password_hash, addresses_json, loyalty_points, session_version)
                VALUES (:id, :phone, :full_name, '', '', :city, :pwd_hash, :addrs, 0, 2)
            ")->execute([
                ':id'        => $newCid,
                ':phone'     => $phone,
                ':full_name' => $hydrated['full_name'],
                ':city'      => $hydrated['city'],
                ':pwd_hash'  => $newHash,
                ':addrs'     => $hydrated['addresses_json'],
            ]);
        }

        $customerRow = $findCustomerByPhone($pdo, $phone);
        $sessionBundle = $issueCustomerSessionLocal($pdo, $dbDriver, $customerSecret, $customerRow ?: []);
        echo json_encode(array_merge([
            'ok'                          => true,
            'previousSessionsInvalidated' => true,
            'message'                     => 'رمز عبور جدید شما با موفقیت ثبت شد و تمامی نشست‌های قبلی باطل گردیدند.',
        ], $sessionBundle), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-5) GOOGLE OAUTH VERIFICATION (?action=customer_google_auth)
    if ($action === 'customer_google_auth') {
        $idToken = trim((string)($body['idToken'] ?? $body['credential'] ?? ''));
        $parts = explode('.', $idToken);
        if ($idToken === '' || count($parts) !== 3) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'code' => 'MALFORMED_GOOGLE_JWT', 'error' => 'ساختار توکن گوگل نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $verifyUrl = 'https://oauth2.googleapis.com/tokeninfo?id_token=' . rawurlencode($idToken);
        $rawGoogle = @file_get_contents($verifyUrl);
        $googleInfo = $rawGoogle ? json_decode($rawGoogle, true) : null;
        if (!is_array($googleInfo) || empty($googleInfo['email'])) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'code' => 'INVALID_GOOGLE_ID_TOKEN', 'error' => 'امضای دیجیتال توکن گوگل توسط سرورهای Google OAuth2 تأیید نشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $email = strtolower(trim((string)$googleInfo['email']));
        $sub = (string)($googleInfo['sub'] ?? $email);
        $customerId = 'google-' . preg_replace('/[^A-Za-z0-9_-]/', '', $sub);
        $googleName = mb_substr(trim((string)($googleInfo['name'] ?? '')), 0, 120) ?: 'کاربر گوگل وروسایل';

        // Ensure Google-authenticated customer has a real isolated row in `customers`
        $stG = $pdo->prepare("SELECT * FROM customers WHERE id = :id OR LOWER(email) = :em LIMIT 1");
        $stG->execute([':id' => $customerId, ':em' => $email]);
        $gCustRow = $stG->fetch(PDO::FETCH_ASSOC);
        if (!is_array($gCustRow)) {
            $syntheticPhone = 'g:' . substr(hash('sha256', $email), 0, 14);
            $pdo->prepare("
                INSERT INTO customers (id, phone, full_name, email, national_code, city, password_hash, addresses_json, wishlist_json, loyalty_points, session_version)
                VALUES (:id, :ph, :fn, :em, '', '', '', '[]', '[]', 0, 1)
            ")->execute([
                ':id' => $customerId,
                ':ph' => $syntheticPhone,
                ':fn' => $googleName,
                ':em' => $email,
            ]);
            $stG->execute([':id' => $customerId, ':em' => $email]);
            $gCustRow = $stG->fetch(PDO::FETCH_ASSOC);
        }

        $sessionBundle = $issueCustomerSessionLocal($pdo, $dbDriver, $customerSecret, is_array($gCustRow) ? $gCustRow : [
            'id'              => $customerId,
            'phone'           => 'g:' . substr(hash('sha256', $email), 0, 14),
            'full_name'       => $googleName,
            'email'           => $email,
            'loyalty_points'  => 0,
            'session_version' => 1,
            'created_at'      => date('Y-m-d H:i:s'),
        ]);
        echo json_encode(array_merge([
            'ok'                     => true,
            'verifiedByGoogleServer' => true,
            'email'                  => $email,
        ], $sessionBundle), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-6) SERVER-SIDE PASSWORD LOGIN WITH RATE LIMITING (?action=customer_login)
    if ($action === 'customer_login') {
        $phone = $normalizeIranMobileLocal((string)($body['phone'] ?? ''));
        $password = (string)($body['password'] ?? '');
        if (!preg_match('/^09\d{9}$/', $phone)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'شماره موبایل مشتری باید ۱۱ رقم معتبر باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if (strlen($password) < 6) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'لطفاً رمز عبور حساب کاربری (حداقل ۶ کاراکتر) را وارد نمایید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $clientIp = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        $rlKey = 'cust_login_' . $clientIp . '_' . $phone;
        $rlMap = pdoGetSetting($pdo, 'customer_login_rl_v1', []);
        if (!is_array($rlMap)) $rlMap = [];
        $now = time();
        foreach ($rlMap as $k => $entry) {
            $eLocked = (int)($entry['lockedUntil'] ?? 0);
            $eFails = array_filter((array)($entry['failures'] ?? []), static fn($ts) => ($now - (int)$ts) < 1800);
            if ($eLocked <= $now && empty($eFails)) {
                unset($rlMap[$k]);
            }
        }
        $rlEntry = $rlMap[$rlKey] ?? ['failures' => [], 'lockedUntil' => 0];
        $failures = array_values(array_filter((array)($rlEntry['failures'] ?? []), static fn($ts) => ($now - (int)$ts) < 900));
        if ((int)($rlEntry['lockedUntil'] ?? 0) > $now) {
            $retrySec = (int)$rlEntry['lockedUntil'] - $now;
            http_response_code(429);
            echo json_encode([
                'ok'         => false,
                'code'       => 'LOGIN_RATE_LIMITED',
                'retryAfter' => $retrySec,
                'error'      => "تلاش‌های ناموفق بیش از حد مجاز بوده است. لطفاً {$retrySec} ثانیه دیگر تلاش کنید یا از ورود با پیامک استفاده نمایید.",
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $customerRow = $findCustomerByPhone($pdo, $phone);
        if (!$customerRow) {
            $failures[] = $now;
            $lockedUntil = count($failures) >= 5 ? ($now + 900) : 0;
            $rlMap[$rlKey] = ['failures' => $failures, 'lockedUntil' => $lockedUntil];
            pdoSetSetting($pdo, $dbDriver, 'customer_login_rl_v1', $rlMap);
            http_response_code(404);
            echo json_encode([
                'ok'    => false,
                'code'  => 'ACCOUNT_NOT_FOUND',
                'error' => 'حساب کاربری با این شماره موبایل یافت نشد. می‌توانید از ورود سریع با پیامک استفاده کنید یا ثبت‌نام نمایید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $storedHash = (string)($customerRow['password_hash'] ?? '');
        if ($storedHash === '') {
            http_response_code(401);
            echo json_encode([
                'ok'    => false,
                'code'  => 'PASSWORD_NOT_SET',
                'error' => 'برای این شماره هنوز رمز عبور ثابت تنظیم نشده است. لطفاً از «فراموشی رمز عبور» یا «ورود با کد پیامکی» استفاده کنید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if (!password_verify($password, $storedHash)) {
            $failures[] = $now;
            $lockedUntil = count($failures) >= 5 ? ($now + 900) : 0;
            $rlMap[$rlKey] = ['failures' => $failures, 'lockedUntil' => $lockedUntil];
            pdoSetSetting($pdo, $dbDriver, 'customer_login_rl_v1', $rlMap);
            http_response_code(401);
            echo json_encode([
                'ok'    => false,
                'code'  => 'INVALID_CREDENTIALS',
                'error' => 'رمز عبور واردشده صحیح نیست. در صورت فراموشی، از گزینه «فراموشی رمز عبور» استفاده کنید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if (isset($rlMap[$rlKey])) {
            unset($rlMap[$rlKey]);
            pdoSetSetting($pdo, $dbDriver, 'customer_login_rl_v1', $rlMap);
        }

        $sessionBundle = $issueCustomerSessionLocal($pdo, $dbDriver, $customerSecret, $customerRow);
        echo json_encode(array_merge(['ok' => true], $sessionBundle), JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-7) AUTHENTICATED PASSWORD CHANGE WITH SESSION ROTATION (?action=customer_change_password)
    if ($action === 'customer_change_password') {
        $authClaims = $verifyCustomerTokenLocal($pdo, $customerSecret);
        if (!$authClaims) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'code' => 'UNAUTHORIZED', 'error' => 'برای تغییر رمز عبور ابتدا باید وارد حساب کاربری خود شوید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $newPassword = (string)($body['newPassword'] ?? '');
        if (strlen($newPassword) < 6) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'رمز عبور جدید باید حداقل ۶ کاراکتر باشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $phone = $authClaims['phone'] !== ''
            ? $authClaims['phone']
            : $normalizeIranMobileLocal((string)($body['phone'] ?? ''));

        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
        $newHash = password_hash($newPassword, $algo);

        if ($phone !== '' && preg_match('/^09\d{9}$/', $phone)) {
            $existingCust = $findCustomerByPhone($pdo, $phone);
            if ($existingCust) {
                $nextVer = max(1, (int)($existingCust['session_version'] ?? 1)) + 1;
                $pdo->prepare("UPDATE customers SET password_hash = :h, session_version = :v, updated_at = CURRENT_TIMESTAMP WHERE phone = :p")
                    ->execute([':h' => $newHash, ':v' => $nextVer, ':p' => $phone]);
            } else {
                $newCid = $authClaims['sub'] ?: ('cust-' . bin2hex(random_bytes(8)));
                $pdo->prepare("
                    INSERT INTO customers (id, phone, full_name, email, national_code, city, password_hash, addresses_json, loyalty_points, session_version)
                    VALUES (:id, :phone, 'کاربر وروسایل', :email, '', '', :h, '[]', 0, 2)
                ")->execute([
                    ':id'    => $newCid,
                    ':phone' => $phone,
                    ':email' => $authClaims['email'],
                    ':h'     => $newHash,
                ]);
            }
            $customerRow = $findCustomerByPhone($pdo, $phone);
            $sessionBundle = $issueCustomerSessionLocal($pdo, $dbDriver, $customerSecret, $customerRow ?: []);
            echo json_encode(array_merge([
                'ok'                          => true,
                'previousSessionsInvalidated' => true,
                'newSessionVersion'           => $sessionBundle['sessionVersion'],
            ], $sessionBundle), JSON_UNESCAPED_UNICODE);
            exit;
        }

        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'شماره موبایل معتبر برای حساب کاربری یافت نشد.'], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-8) AUTHENTICATED PROFILE UPDATE SYNC TO MYSQL (?action=customer_update_profile)
    if ($action === 'customer_update_profile') {
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        if ($authSession === null || empty($authSession['customerRow'])) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'code' => 'UNAUTHORIZED', 'error' => 'نشست کاربری معتبر نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $existingCust = $authSession['customerRow'];
        $myCid = (string)$existingCust['id'];
        $fullName = mb_substr(trim((string)($body['fullName'] ?? '')), 0, 120);
        $email = mb_substr(trim((string)($body['email'] ?? '')), 0, 191);
        $nationalCode = mb_substr(preg_replace('/[^0-9]/', '', normalizePersianDigitsPhp((string)($body['nationalCode'] ?? ''))) ?? '', 0, 20);
        $city = mb_substr(trim((string)($body['city'] ?? '')), 0, 80);
        $addresses = isset($body['addresses']) && is_array($body['addresses']) ? $body['addresses'] : null;
        $wishlistIdsInput = isset($body['wishlistIds']) && is_array($body['wishlistIds'])
            ? array_slice(array_values(array_unique(array_filter(array_map(fn($x) => mb_substr(trim((string)$x), 0, 80), $body['wishlistIds']), fn($v) => $v !== ''))), 0, 200)
            : null;

        // If this is a Google account (synthetic `g:...` phone) attempting to attach a phone number,
        // strictly reject any phone that already belongs to another registered customer account!
        $nextPhoneCol = (string)$existingCust['phone'];
        $incomingPhone = normalizeIranPhonePhp((string)($body['phone'] ?? ''));
        if (strpos($nextPhoneCol, 'g:') === 0 && preg_match('/^09\d{9}$/', $incomingPhone)) {
            $dupChk = $pdo->prepare("SELECT id FROM customers WHERE phone = :p AND id != :id LIMIT 1");
            $dupChk->execute([':p' => $incomingPhone, ':id' => $myCid]);
            if ($dupChk->fetch()) {
                http_response_code(409);
                echo json_encode([
                    'ok'    => false,
                    'code'  => 'PHONE_ALREADY_REGISTERED',
                    'error' => 'این شماره موبایل متعلق به یک حساب کاربری ثبت‌شده دیگر است. برای دسترسی به آن حساب، از حساب فعلی خارج شوید و با شماره موبایل خود وارد شوید.',
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $nextPhoneCol = $incomingPhone;
        }

        $pdo->prepare("
            UPDATE customers
            SET phone = :ph,
                full_name = :fn,
                email = :em,
                national_code = :nc,
                city = :ct,
                addresses_json = :addrs,
                wishlist_json = :wl,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
        ")->execute([
            ':ph'    => $nextPhoneCol,
            ':fn'    => $fullName !== '' ? $fullName : (string)$existingCust['full_name'],
            ':em'    => $email,
            ':nc'    => $nationalCode,
            ':ct'    => $city,
            ':addrs' => $addresses !== null ? json_encode($addresses, JSON_UNESCAPED_UNICODE) : (string)($existingCust['addresses_json'] ?? '[]'),
            ':wl'    => $wishlistIdsInput !== null ? json_encode($wishlistIdsInput, JSON_UNESCAPED_UNICODE) : (string)($existingCust['wishlist_json'] ?? '[]'),
            ':id'    => $myCid,
        ]);
        $stReload = $pdo->prepare("SELECT * FROM customers WHERE id = :id LIMIT 1");
        $stReload->execute([':id' => $myCid]);
        $updatedRow = $stReload->fetch(PDO::FETCH_ASSOC);
        echo json_encode([
            'ok'      => true,
            'profile' => is_array($updatedRow) ? $buildCustomerProfileDto($updatedRow) : null,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-9) AUTHENTICATED CUSTOMER WISHLIST SYNC (?action=customer_wishlist_sync)
    if ($action === 'customer_wishlist_sync') {
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        if ($authSession === null || empty($authSession['customerRow'])) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'code' => 'UNAUTHORIZED', 'error' => 'نشست کاربری معتبر نیست.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $existingCust = $authSession['customerRow'];
        $myCid = (string)$existingCust['id'];
        $mode = strtolower(trim((string)($body['mode'] ?? 'replace')));
        $incoming = isset($body['wishlistIds']) && is_array($body['wishlistIds'])
            ? array_values(array_unique(array_filter(array_map(fn($x) => mb_substr(trim((string)$x), 0, 80), $body['wishlistIds']), fn($v) => $v !== '')))
            : [];

        $finalWishlist = $incoming;
        if ($mode === 'merge') {
            $storedWish = [];
            if (!empty($existingCust['wishlist_json'])) {
                $decW = json_decode((string)$existingCust['wishlist_json'], true);
                if (is_array($decW)) {
                    $storedWish = array_values(array_filter(array_map('strval', $decW), fn($v) => trim($v) !== ''));
                }
            }
            $finalWishlist = array_values(array_unique(array_merge($storedWish, $incoming)));
        }
        $finalWishlist = array_slice($finalWishlist, 0, 200);

        $pdo->prepare("
            UPDATE customers
            SET wishlist_json = :wl,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
        ")->execute([
            ':wl' => json_encode($finalWishlist, JSON_UNESCAPED_UNICODE),
            ':id' => $myCid,
        ]);

        echo json_encode([
            'ok'          => true,
            'wishlistIds' => $finalWishlist,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7C-10) CUSTOMER LOGOUT — CLEAR HTTPONLY SESSION COOKIE (?action=customer_logout)
    if ($action === 'customer_logout') {
        $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ((int)($_SERVER['SERVER_PORT'] ?? 80) === 443);
        @setcookie('vrv_customer_session', '', [
            'expires'  => time() - 3600,
            'path'     => '/',
            'secure'   => $isHttps,
            'httponly' => true,
            'samesite' => 'Lax',
        ]);
        echo json_encode(['ok' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7D. ATOMIC STOCK RESERVATION IN PDO (?action=reserve_stock) — IP RATE-LIMITED AGAINST INVENTORY DoS
    if ($action === 'reserve_stock') {
        $resIp = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        $resNow = time();
        $resRate = pdoGetSetting($pdo, 'stock_reserve_rate_limits', []);
        if (!is_array($resRate)) $resRate = [];
        foreach ($resRate as $ipK => $rec) {
            if (!is_array($rec) || (($rec['windowStart'] ?? 0) + 900) < $resNow) {
                unset($resRate[$ipK]);
            }
        }
        $currRes = $resRate[$resIp] ?? ['count' => 0, 'windowStart' => $resNow];
        if ((int)$currRes['count'] >= 12) {
            http_response_code(429);
            echo json_encode(['ok' => false, 'code' => 'RESERVE_RATE_LIMIT', 'error' => 'تعداد درخواست‌های رزرو موجودی بیش از حد مجاز بوده است. لطفاً دقایقی بعد تلاش کنید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $currRes['count'] = (int)$currRes['count'] + 1;
        $resRate[$resIp] = $currRes;
        pdoSetSetting($pdo, $dbDriver, 'stock_reserve_rate_limits', $resRate);

        $resId = trim((string)($body['reservationId'] ?? $body['orderId'] ?? ''));
        $result = executeOrderTransactionPdo($pdo, $dbDriver, $appConfig, $body, 'reserve', $resId);
        if (!$result['ok']) {
            http_response_code(400);
            echo json_encode($result, JSON_UNESCAPED_UNICODE);
            exit;
        }
        echo json_encode($result, JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7E. RELEASE STOCK RESERVATION IN PDO (?action=release_reservation)
    if ($action === 'release_reservation') {
        $resId = trim((string)($body['reservationId'] ?? $body['orderId'] ?? ''));
        if (strlen($resId) >= 8) {
            $delStmt = $pdo->prepare("DELETE FROM stock_reservations WHERE reservation_id = :id");
            $delStmt->execute([':id' => $resId]);
        }
        echo json_encode(['ok' => true, 'released' => $resId], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7F. ATOMIC CUSTOMER ORDER COMMIT IN PDO (?action=place_order)
    if ($action === 'place_order') {
        $incomingOrder = isset($body['order']) && is_array($body['order']) ? $body['order'] : $body;
        $incomingCode = strtoupper(trim((string)($incomingOrder['trackingCode'] ?? '')));
        $incomingAuth = trim((string)($incomingOrder['paymentAuthority'] ?? ''));
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        $callerCid = $authSession !== null ? (string)$authSession['customerId'] : '';

        // Hardened anti-IDOR idempotency check in `orders` & `transactions`:
        // NEVER return an existing order record unless the caller either owns `ownerCustomerId` via JWT
        // OR holds the exact issued `paymentAuthority` token for that gateway callback!
        if ($incomingCode !== '') {
            $chkStmt = $pdo->prepare("SELECT id FROM orders WHERE order_code = :c LIMIT 1");
            $chkStmt->execute([':c' => $incomingCode]);
            if ($chkStmt->fetch()) {
                $allOrders = loadAllOrdersFromPdo($pdo);
                foreach ($allOrders as $prevOrd) {
                    if (strtoupper((string)$prevOrd['trackingCode']) === $incomingCode) {
                        $prevOwner = trim((string)($prevOrd['ownerCustomerId'] ?? ''));
                        $prevAuth = trim((string)($prevOrd['paymentAuthority'] ?? ''));
                        $authorizedReplay = (
                            ($callerCid !== '' && $prevOwner !== '' && $callerCid === $prevOwner)
                            || ($incomingAuth !== '' && $prevAuth !== '' && hash_equals($prevAuth, $incomingAuth))
                        );
                        if ($authorizedReplay && ($prevOrd['paymentStatus'] ?? '') === 'paid') {
                            echo json_encode([
                                'ok'               => true,
                                'alreadyProcessed' => true,
                                'order'            => $prevOrd,
                            ], JSON_UNESCAPED_UNICODE);
                            exit;
                        }
                        if (!$authorizedReplay) {
                            // Collision with another customer's order code -> rotate to a fresh code, never leak $prevOrd!
                            $incomingCode = '';
                            $incomingOrder['trackingCode'] = '';
                        }
                        break;
                    }
                }
            }
        }
        if ($incomingAuth !== '' && strlen($incomingAuth) >= 6) {
            $chkTx = $pdo->prepare("SELECT order_id FROM transactions WHERE authority = :a AND status = 'verified' LIMIT 1");
            $chkTx->execute([':a' => $incomingAuth]);
            if ($chkTx->fetch()) {
                $allOrders = loadAllOrdersFromPdo($pdo);
                foreach ($allOrders as $prevOrd) {
                    if ($prevOrd['paymentAuthority'] === $incomingAuth) {
                        echo json_encode([
                            'ok'               => true,
                            'alreadyProcessed' => true,
                            'order'            => $prevOrd,
                        ], JSON_UNESCAPED_UNICODE);
                        exit;
                    }
                }
            }
        }

        $resId = trim((string)($body['reservationId'] ?? $incomingCode));
        $result = executeOrderTransactionPdo($pdo, $dbDriver, $appConfig, $incomingOrder, 'commit', $resId);
        if (!$result['ok']) {
            http_response_code((($result['code'] ?? '') === 'PAYMENT_NOT_VERIFIED') ? 403 : 400);
            echo json_encode($result, JSON_UNESCAPED_UNICODE);
            exit;
        }

        echo json_encode([
            'ok'                   => true,
            'alreadyProcessed'     => false,
            'lateCallbackConflict' => $result['lateCallbackConflict'] ?? false,
            'order'                => $result['order'],
            'updatedAt'            => date('c'),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7G. STRICT PER-ACCOUNT ORDER TRACKING & ANTI-IDOR OWNERSHIP ENFORCEMENT IN PDO (?action=track_order)
    // - Logged-in Customer Panel (`authenticatedOnly` or active Customer JWT):
    //   Strictly verifies `order.ownerCustomerId === jwtCustomerId`! Zero cross-customer lookup is ever permitted.
    // - Unauthenticated Public Tracking (`/tracking`):
    //   Blocks lookup of any order owned by a registered customer account (requires logging into that account),
    //   and for guest orders requires BOTH exact order code AND exact 11-digit phone match.
    if ($action === 'track_order') {
        $trackIp = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
        $trackRl = pdoGetSetting($pdo, 'track_order_ip_rl_v1', []);
        if (!is_array($trackRl)) $trackRl = [];
        $nowTr = time();
        foreach ($trackRl as $rk => $tsArr) {
            $fresh = array_values(array_filter((array)$tsArr, static fn($t) => ($nowTr - (int)$t) < 900));
            if (empty($fresh)) unset($trackRl[$rk]);
            else $trackRl[$rk] = $fresh;
        }
        $ipTrackHits = (array)($trackRl[$trackIp] ?? []);
        if (count($ipTrackHits) >= 30) {
            http_response_code(429);
            echo json_encode([
                'ok'    => false,
                'code'  => 'TRACK_RATE_LIMITED',
                'error' => 'تعداد درخواست‌های استعلام سفارش بیش از حد مجاز است. لطفاً چند دقیقه دیگر تلاش کنید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $ipTrackHits[] = $nowTr;
        $trackRl[$trackIp] = $ipTrackHits;
        pdoSetSetting($pdo, $dbDriver, 'track_order_ip_rl_v1', $trackRl);

        $code = strtoupper(trim(normalizePersianDigitsPhp((string)($body['trackingCode'] ?? ''))));
        $phone = normalizeIranPhonePhp((string)($body['customerPhone'] ?? ''));
        $authenticatedOnly = !empty($body['authenticatedOnly']);
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);

        if ($code === '') {
            http_response_code(400);
            echo json_encode([
                'ok'    => false,
                'code'  => 'MISSING_ORDER_CODE',
                'error' => 'لطفاً کد رهگیری سفارش خود (مانند VRV-72451) را وارد نمایید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ($authenticatedOnly && $authSession === null) {
            http_response_code(401);
            echo json_encode([
                'ok'    => false,
                'code'  => 'CUSTOMER_AUTH_REQUIRED',
                'error' => 'نشست کاربری شما منقضی شده است. لطفاً یک بار از حساب خارج و مجدداً وارد شوید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $allOrders = loadAllOrdersFromPdo($pdo);
        $codeMatched = [];
        foreach ($allOrders as $ord) {
            $ordCode = strtoupper(trim(normalizePersianDigitsPhp((string)($ord['trackingCode'] ?? ''))));
            if ($ordCode === $code) {
                $codeMatched[] = $ord;
            }
        }

        // Branch 1: Authenticated Customer Session -> Strict Account Isolation (`ownerCustomerId === jwt.customerId`)
        if ($authSession !== null) {
            $myCid = (string)$authSession['customerId'];
            $myPh = (string)$authSession['phone'];
            if (empty($codeMatched)) {
                http_response_code(404);
                echo json_encode([
                    'ok'    => false,
                    'code'  => 'ORDER_NOT_FOUND_IN_ACCOUNT',
                    'error' => 'سفارشی با این کد در حساب کاربری شما ثبت نشده است.',
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }

            $ownerMatched = [];
            foreach ($codeMatched as $ord) {
                $ordOwnerId = trim((string)($ord['ownerCustomerId'] ?? ''));
                if ($ordOwnerId !== '') {
                    if ($myCid !== '' && $ordOwnerId === $myCid) {
                        $ownerMatched[] = $ord;
                    }
                } elseif ($myPh !== '' && normalizeIranPhonePhp((string)($ord['customerPhone'] ?? '')) === $myPh) {
                    $ownerMatched[] = $ord;
                }
            }

            if (empty($ownerMatched)) {
                http_response_code(403);
                echo json_encode([
                    'ok'    => false,
                    'code'  => 'CROSS_ACCOUNT_ORDER_FORBIDDEN',
                    'error' => 'دسترسی غیرمجاز: این کد سفارش متعلق به حساب کاربری شما نیست. هر مشتری فقط مجاز به استعلام و مشاهده سفارش‌های ثبت‌شده در حساب خودش است.',
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }

            echo json_encode(['ok' => true, 'ownershipVerified' => true, 'orders' => $ownerMatched], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Branch 2: Unauthenticated Guest Request -> Require 11-digit phone AND forbid querying registered-account orders
        if (!preg_match('/^09\d{9}$/', $phone)) {
            http_response_code(400);
            echo json_encode([
                'ok'    => false,
                'code'  => 'INVALID_TRACKING_CREDENTIALS',
                'error' => 'برای پیگیری سفارش مهمان، وارد کردن هم‌زمان کد رهگیری سفارش و شماره موبایل کامل ۱۱ رقمی (۰۹xxxxxxxxx) الزامی است.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if (count($codeMatched) > 0) {
            foreach ($codeMatched as $ord) {
                $ordOwnerId = trim((string)($ord['ownerCustomerId'] ?? ''));
                if ($ordOwnerId !== '' && strpos($ordOwnerId, 'guest_') !== 0) {
                    http_response_code(403);
                    echo json_encode([
                        'ok'    => false,
                        'code'  => 'REGISTERED_ORDER_REQUIRES_LOGIN',
                        'error' => 'این سفارش متعلق به یک حساب کاربری ثبت‌شده است. جهت حفظ امنیت و حریم خصوصی خریدار، برای مشاهده وضعیت و فاکتور ابتدا وارد حساب کاربری صاحب سفارش شوید.',
                    ], JSON_UNESCAPED_UNICODE);
                    exit;
                }
            }

            $ownerMatched = [];
            foreach ($codeMatched as $ord) {
                $ordPhone = normalizeIranPhonePhp((string)($ord['customerPhone'] ?? ''));
                if ($ordPhone === $phone) {
                    $ownerMatched[] = $ord;
                }
            }
            if (count($ownerMatched) === 0) {
                http_response_code(403);
                echo json_encode([
                    'ok'    => false,
                    'code'  => 'ORDER_OWNERSHIP_MISMATCH',
                    'error' => 'عدم تطابق مالکیت سفارش: اطلاعات واردشده با مشخصات ثبت‌شده این سفارش مطابقت ندارد.',
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
            echo json_encode(['ok' => true, 'ownershipVerified' => true, 'orders' => $ownerMatched], JSON_UNESCAPED_UNICODE);
            exit;
        }

        echo json_encode(['ok' => true, 'ownershipVerified' => false, 'orders' => []], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Helper to ensure every ticket has a canonical chronological two-way `messages` array (100% backwards-compatible)
    $normalizeTicketThreadPhp = static function (array $tck): array {
        $msgs = [];
        if (isset($tck['messages']) && is_array($tck['messages']) && count($tck['messages']) > 0) {
            foreach ($tck['messages'] as $idx => $m) {
                if (!is_array($m)) continue;
                $txt = trim((string)($m['text'] ?? ''));
                if ($txt === '') continue;
                $sender = (($m['sender'] ?? '') === 'admin') ? 'admin' : 'customer';
                $msgs[] = [
                    'id'         => trim((string)($m['id'] ?? '')) ?: ('msg-' . $idx . '-' . substr(md5($txt), 0, 6)),
                    'sender'     => $sender,
                    'senderName' => trim((string)($m['senderName'] ?? ($sender === 'admin' ? 'واحد پشتیبانی وروسایل' : ($tck['customerName'] ?? 'مشتری')))),
                    'text'       => $txt,
                    'createdAt'  => trim((string)($m['createdAt'] ?? ($tck['createdAt'] ?? ''))),
                ];
            }
        }
        if (empty($msgs)) {
            $firstUserMsg = trim((string)($tck['userMessage'] ?? ''));
            if ($firstUserMsg !== '') {
                $msgs[] = [
                    'id'         => 'msg-init-user',
                    'sender'     => 'customer',
                    'senderName' => trim((string)($tck['customerName'] ?? 'مشتری وروسایل')),
                    'text'       => $firstUserMsg,
                    'createdAt'  => trim((string)($tck['createdAt'] ?? '')),
                ];
            }
            $legacyAdminReply = trim((string)($tck['adminReply'] ?? ''));
            if ($legacyAdminReply !== '') {
                $msgs[] = [
                    'id'         => 'msg-init-admin',
                    'sender'     => 'admin',
                    'senderName' => 'واحد پشتیبانی وروسایل',
                    'text'       => $legacyAdminReply,
                    'createdAt'  => trim((string)($tck['repliedAt'] ?? $tck['createdAt'] ?? '')),
                ];
            }
        }
        $tck['messages'] = $msgs;
        return $tck;
    };

    // 7G-1. AUTHENTICATED CUSTOMER SUPPORT TICKET SUBMISSION IN PDO (?action=submit_ticket)
    if ($action === 'submit_ticket') {
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        if ($authSession === null) {
            http_response_code(401);
            echo json_encode([
                'ok'    => false,
                'code'  => 'UNAUTHORIZED',
                'error' => 'برای ثبت تیکت پشتیبانی، لطفاً ابتدا وارد حساب کاربری خود شوید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $rawTicket = isset($body['ticket']) && is_array($body['ticket']) ? $body['ticket'] : $body;
        $subject = mb_substr(trim(strip_tags((string)($rawTicket['subject'] ?? ''))), 0, 160);
        $userMessage = mb_substr(trim(strip_tags((string)($rawTicket['userMessage'] ?? $rawTicket['message'] ?? ''))), 0, 2000);
        if ($subject === '' || $userMessage === '') {
            http_response_code(400);
            echo json_encode([
                'ok'    => false,
                'error' => 'عنوان و متن پیام تیکت پشتیبانی الزامی است.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // Per-customer anti-spam rate limit (max 6 tickets / hour)
        $tckRateKey = (string)($authSession['customerId'] ?: $authSession['phone']);
        $tckRates = pdoGetSetting($pdo, 'ticket_submit_rate_limits', []);
        if (!is_array($tckRates)) $tckRates = [];
        $tNow = time();
        foreach ($tckRates as $tk => $tr) {
            if (!is_array($tr) || (($tr['windowStart'] ?? 0) + 3600) < $tNow) {
                unset($tckRates[$tk]);
            }
        }
        $myTR = $tckRates[$tckRateKey] ?? ['count' => 0, 'windowStart' => $tNow];
        if ((int)$myTR['count'] >= 6) {
            http_response_code(429);
            echo json_encode(['ok' => false, 'code' => 'TICKET_RATE_LIMIT', 'error' => 'تعداد تیکت‌های ثبت‌شده شما در ساعت اخیر به سقف مجاز رسیده است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $myTR['count'] = (int)$myTR['count'] + 1;
        $tckRates[$tckRateKey] = $myTR;
        pdoSetSetting($pdo, $dbDriver, 'ticket_submit_rate_limits', $tckRates);

        $allowedDepts = ['tracking', 'warranty', 'general'];
        $dept = in_array($rawTicket['department'] ?? '', $allowedDepts, true)
            ? (string)$rawTicket['department']
            : 'tracking';
        $resolvedTicketPhone = (string)($authSession['phone'] ?? '');
        $authFullName = is_array($authSession['customerRow'] ?? null) && !empty($authSession['customerRow']['full_name'])
            ? (string)$authSession['customerRow']['full_name']
            : mb_substr(trim(strip_tags((string)($rawTicket['customerName'] ?? 'مشتری وروسایل'))), 0, 100);
        $createdAtFa = formatMysqlTimestampToJalaliTehran(null, true);

        // Always generate collision-free server-side Ticket ID (never let client overwrite an existing ticket!)
        $tickets = pdoGetSetting($pdo, 'tickets', []);
        if (!is_array($tickets)) $tickets = [];
        $existingIds = [];
        foreach ($tickets as $et) {
            if (is_array($et) && !empty($et['id'])) {
                $existingIds[(string)$et['id']] = true;
            }
        }
        $serverTicketId = 'TCK-' . random_int(10000, 99999);
        while (isset($existingIds[$serverTicketId])) {
            $serverTicketId = 'TCK-' . random_int(10000, 99999);
        }

        $ticketToSave = [
            'id'            => $serverTicketId,
            'customerId'    => (string)$authSession['customerId'],
            'subject'       => $subject,
            'department'    => $dept,
            'orderCode'     => !empty($rawTicket['orderCode']) ? mb_substr(trim(strip_tags((string)$rawTicket['orderCode'])), 0, 40) : null,
            'customerName'  => $authFullName,
            'customerPhone' => $resolvedTicketPhone,
            'status'        => 'pending',
            'createdAt'     => $createdAtFa,
            'userMessage'   => $userMessage,
            'messages'      => [
                [
                    'id'         => 'msg-' . bin2hex(random_bytes(5)),
                    'sender'     => 'customer',
                    'senderName' => $authFullName,
                    'text'       => $userMessage,
                    'createdAt'  => $createdAtFa,
                ],
            ],
        ];

        array_unshift($tickets, $ticketToSave);
        pdoSetSetting($pdo, $dbDriver, 'tickets', $tickets);

        echo json_encode(['ok' => true, 'ticket' => $ticketToSave], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7G-1B. AUTHENTICATED CUSTOMER FOLLOW-UP REPLY ON AN EXISTING OPEN TICKET (?action=customer_reply_ticket)
    if ($action === 'customer_reply_ticket') {
        $authSession = resolveVerifiedCustomerSessionPdo($pdo, $appConfig);
        if ($authSession === null) {
            http_response_code(401);
            echo json_encode([
                'ok'    => false,
                'code'  => 'UNAUTHORIZED',
                'error' => 'برای ارسال پاسخ در تیکت، لطفاً ابتدا وارد حساب کاربری خود شوید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $ticketId = trim((string)($body['ticketId'] ?? ''));
        $replyMsg = mb_substr(trim(strip_tags((string)($body['message'] ?? $body['text'] ?? ''))), 0, 2000);
        if ($ticketId === '' || $replyMsg === '') {
            http_response_code(400);
            echo json_encode([
                'ok'    => false,
                'error' => 'شناسه تیکت و متن پیام الزامی است.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $myCid = (string)$authSession['customerId'];
        $myPh = (string)$authSession['phone'];
        $myName = is_array($authSession['customerRow'] ?? null) && !empty($authSession['customerRow']['full_name'])
            ? (string)$authSession['customerRow']['full_name']
            : 'مشتری وروسایل';

        $tickets = pdoGetSetting($pdo, 'tickets', []);
        if (!is_array($tickets)) $tickets = [];

        $foundIndex = -1;
        foreach ($tickets as $idx => $tck) {
            if (is_array($tck) && (string)($tck['id'] ?? '') === $ticketId) {
                $foundIndex = $idx;
                break;
            }
        }
        if ($foundIndex < 0) {
            http_response_code(404);
            echo json_encode(['ok' => false, 'error' => 'تیکت مورد نظر یافت نشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $targetTck = $tickets[$foundIndex];
        // Strict Anti-IDOR ownership check
        $tckCid = trim((string)($targetTck['customerId'] ?? ''));
        $tckPh = normalizeIranPhonePhp((string)($targetTck['customerPhone'] ?? ''));
        $ownsTicket = ($tckCid !== '')
            ? ($myCid !== '' && $tckCid === $myCid)
            : ($myPh !== '' && $tckPh !== '' && $tckPh === $myPh);
        if (!$ownsTicket) {
            http_response_code(403);
            echo json_encode([
                'ok'    => false,
                'code'  => 'CROSS_ACCOUNT_TICKET_FORBIDDEN',
                'error' => 'دسترسی غیرمجاز: شما فقط مجاز به ارسال پیام در تیکت‌های حساب کاربری خودتان هستید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        if ((string)($targetTck['status'] ?? '') === 'closed') {
            http_response_code(400);
            echo json_encode([
                'ok'    => false,
                'code'  => 'TICKET_CLOSED',
                'error' => 'این تیکت توسط واحد پشتیبانی بسته شده است و امکان ارسال پیام جدید در آن وجود ندارد. در صورت نیاز تیکت جدید ثبت کنید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $targetTck = $normalizeTicketThreadPhp($targetTck);
        $nowFa = formatMysqlTimestampToJalaliTehran(null, true);
        $targetTck['messages'][] = [
            'id'         => 'msg-' . bin2hex(random_bytes(5)),
            'sender'     => 'customer',
            'senderName' => $myName,
            'text'       => $replyMsg,
            'createdAt'  => $nowFa,
        ];
        if ($tckCid === '' && $myCid !== '') {
            $targetTck['customerId'] = $myCid;
        }
        $targetTck['status'] = 'pending';
        $targetTck['updatedAt'] = $nowFa;

        // Move active conversation to top of Admin queue
        array_splice($tickets, $foundIndex, 1);
        array_unshift($tickets, $targetTck);
        pdoSetSetting($pdo, $dbDriver, 'tickets', $tickets);

        echo json_encode([
            'ok'     => true,
            'ticket' => $targetTck,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7G-2. ATOMIC DATABASE BACKUP & ROLLBACK IN PDO (?action=create_backup & ?action=restore_backup)
    if ($action === 'create_backup') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $snapshotState = loadFullStoreStateFromPdo($pdo, $appConfig);
        $rawJson = (string)json_encode($snapshotState, JSON_UNESCAPED_UNICODE);
        $hash = hash('sha256', $rawJson);
        pdoSetSetting($pdo, $dbDriver, 'atomic_backup_snapshot', [
            'state'     => $snapshotState,
            'hash'      => $hash,
            'createdAt' => date('c'),
        ]);
        echo json_encode([
            'ok'            => true,
            'backupBytes'   => strlen($rawJson),
            'backupHash'    => $hash,
            'productsCount' => count($snapshotState['products'] ?? []),
            'ordersCount'   => count($snapshotState['orders'] ?? []),
            'createdAt'     => date('c'),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    if ($action === 'restore_backup') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $snap = pdoGetSetting($pdo, 'atomic_backup_snapshot', null);
        if (!is_array($snap) || empty($snap['state']) || !is_array($snap['state'])) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'نسخه پشتیبان در دیتابیس یافت نشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        runIdempotentJsonToMysqlMigration($pdo, $dbDriver, $snap['state']);
        $rawJson = (string)json_encode($snap['state'], JSON_UNESCAPED_UNICODE);
        echo json_encode([
            'ok'            => true,
            'restoredBytes' => strlen($rawJson),
            'restoredHash'  => $snap['hash'] ?? hash('sha256', $rawJson),
            'productsCount' => count($snap['state']['products'] ?? []),
            'ordersCount'   => count($snap['state']['orders'] ?? []),
            'restoredAt'    => date('c'),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H. AUTHENTICATED OTA AUTO-DEPLOYER (?action=ota_deploy) — DISABLED BY DEFAULT IN PRODUCTION
    if ($action === 'ota_deploy') {
        if (empty($appConfig['security']['ALLOW_OTA_DEPLOY'])) {
            http_response_code(403);
            echo json_encode([
                'ok'    => false,
                'code'  => 'ENDPOINT_DISABLED_IN_PRODUCTION',
                'error' => 'انتشار فایل از طریق وب (ota_deploy) به دلایل امنیتی در محیط پروداکشن غیرفعال است. لطفاً از GitHub Actions یا پنل هاست استفاده نمایید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(403);
            echo json_encode([
                'ok'    => false,
                'error' => 'برای انتشار خودکار روی هاست، ابتدا با رمز مدیر وارد پنل مدیریت شوید.',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $publicHtmlRoot = realpath(__DIR__ . '/..') ?: dirname(__DIR__);
        $files = $body['files'] ?? [];
        $writtenCount = 0;

        $allowedExtensions = [
            'html', 'js', 'css', 'svg', 'json', 'txt', 'xml', 'ico',
            'jpg', 'jpeg', 'png', 'webp', 'woff', 'woff2', 'htaccess', 'sql',
        ];
        // Explicitly allow only safe PHP scripts; NEVER allow overwriting `api/config.php`
        $allowedPhpPaths = [
            'index.php',
            'api/store.php',
            'api/payment.php',
            'api/config.example.php',
            'api/migrate_json_to_mysql.php',
            'api/sync_mihanstore.php',
            'api/sync_webhook.php',
            'api/localize_images.php',
            'api/torob_products.php',
            'api/sitemap.php',
            'api/sms_service.php',
        ];

        if (is_array($files)) {
            foreach ($files as $relPath => $base64Content) {
                $cleanRel = ltrim(str_replace(['..', '\\'], ['', '/'], (string)$relPath), '/');
                if ($cleanRel === '' || $cleanRel === 'cpanel-files-manifest.json' || $cleanRel === 'api/config.php') {
                    continue;
                }

                $ext = strtolower(pathinfo($cleanRel, PATHINFO_EXTENSION));
                $isHtaccess = basename($cleanRel) === '.htaccess';
                $isAllowedPhp = in_array($cleanRel, $allowedPhpPaths, true);

                if (!$isHtaccess && !$isAllowedPhp && !in_array($ext, $allowedExtensions, true)) {
                    continue;
                }

                $targetPath = $publicHtmlRoot . '/' . $cleanRel;
                $targetDir = dirname($targetPath);
                if (!is_dir($targetDir)) {
                    @mkdir($targetDir, 0755, true);
                }
                $decodedBytes = base64_decode((string)$base64Content, true);
                if ($decodedBytes !== false) {
                    if (@file_put_contents($targetPath, $decodedBytes) !== false) {
                        $writtenCount++;
                    }
                }
            }
        }

        if (isset($body['storeData']) && is_array($body['storeData'])) {
            runIdempotentJsonToMysqlMigration($pdo, $dbDriver, $body['storeData']);
        }

        echo json_encode([
            'ok'            => true,
            'deployedFiles' => $writtenCount,
            'updatedAt'     => date('c'),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1. APPROVE FLAGGED PRODUCT PRICE (?action=approve_flagged_price)
    if ($action === 'approve_flagged_price') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $pid = trim((string)($body['productId'] ?? ''));
        if ($pid === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'شناسه محصول نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $stmt = $pdo->prepare("SELECT * FROM products WHERE id = :id LIMIT 1");
        $stmt->execute([':id' => $pid]);
        $row = $stmt->fetch();
        if (!$row) {
            http_response_code(404);
            echo json_encode(['ok' => false, 'error' => 'محصول یافت نشد.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $rawApproved = isset($body['approvedSourcePrice']) && (int)$body['approvedSourcePrice'] > 0
            ? (int)$body['approvedSourcePrice']
            : (isset($body['newSourcePrice']) && (int)$body['newSourcePrice'] > 0 ? (int)$body['newSourcePrice'] : 0);
        $newSourcePrice = $rawApproved > 0
            ? $rawApproved
            : ((int)($row['pending_source_price'] ?? 0) > 0 ? (int)$row['pending_source_price'] : (int)($row['source_price'] ?? 0));
        $marginPct = isset($body['cashMarginPercent']) ? (float)$body['cashMarginPercent'] : (float)($row['cash_margin_percent'] ?? 40.0);
        if ($marginPct <= 0) {
            $marginPct = 40.0;
        }
        $roundStep = max(100, isset($body['roundStep']) ? (int)$body['roundStep'] : (int)($row['round_step'] ?? 10000));
        $newFinalPrice = $newSourcePrice > 0
            ? (int)(ceil(($newSourcePrice * (1.0 + ($marginPct / 100.0))) / $roundStep) * $roundStep)
            : (int)($row['final_price'] ?? 0);

        $upd = $pdo->prepare("
            UPDATE products
            SET source_price = :sp,
                pending_source_price = NULL,
                cash_margin_percent = :margin,
                round_step = :step,
                final_price = :fp,
                needs_review = 0
            WHERE id = :id
        ");
        $upd->execute([
            ':sp'     => $newSourcePrice,
            ':margin' => $marginPct,
            ':step'   => $roundStep,
            ':fp'     => $newFinalPrice,
            ':id'     => $pid,
        ]);

        echo json_encode([
            'ok'             => true,
            'productId'      => $pid,
            'newSourcePrice' => $newSourcePrice,
            'newFinalPrice'  => $newFinalPrice,
            'needsReview'    => false,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1B. DISMISS / REJECT FLAGGED PRODUCT PRICE (?action=dismiss_flagged_price)
    if ($action === 'dismiss_flagged_price') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $pid = trim((string)($body['productId'] ?? ''));
        if ($pid === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'شناسه محصول نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $pdo->prepare("UPDATE products SET needs_review = 0, pending_source_price = NULL WHERE id = :id")
            ->execute([':id' => $pid]);
        echo json_encode(['ok' => true, 'productId' => $pid, 'needsReview' => false], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1C. PUBLIC LIVE COUPON VALIDATION WITH USAGE LIMITS (POST ?action=validate_coupon)
    if ($action === 'validate_coupon') {
        $code = (string)($body['code'] ?? '');
        $subtotalToman = max(0, (int)($body['subtotalToman'] ?? 0));
        $custPhone = normalizeIranPhonePhp((string)($body['customerPhone'] ?? $body['phone'] ?? ''));
        if ($custPhone === '') {
            $cSecret = getCustomerJwtSecret($appConfig);
            $authH = trim((string)($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? ''));
            $bTok = stripos($authH, 'Bearer ') === 0 ? trim(substr($authH, 7)) : '';
            $cTok = $bTok !== '' ? $bTok : trim((string)($_COOKIE['vrv_customer_session'] ?? ''));
            if ($cTok !== '' && strpos($cTok, '.') !== false) {
                [$pB64, $sig] = explode('.', $cTok, 2);
                if (hash_equals(hash_hmac('sha256', $pB64, $cSecret), $sig)) {
                    $decC = json_decode((string)base64_decode(strtr($pB64, '-_', '+/'), true), true);
                    if (is_array($decC) && !empty($decC['phone']) && (int)($decC['exp'] ?? 0) >= time()) {
                        $custPhone = normalizeIranPhonePhp((string)$decC['phone']);
                    }
                }
            }
        }
        $eval = evaluateCouponForOrderPdo($pdo, $code, $custPhone, $subtotalToman);
        echo json_encode($eval, JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1D. DEDICATED ATOMIC ADMIN COUPONS SAVE WITH LIMITS & LIVE STATS (?action=admin_save_coupons)
    if ($action === 'admin_save_coupons') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $rawList = isset($body['coupons']) && is_array($body['coupons']) ? $body['coupons'] : [];
        $cleanList = [];
        $seenCodes = [];
        foreach ($rawList as $c) {
            if (!is_array($c)) continue;
            $cleanItem = sanitizeCouponConfigItemPhp($c);
            if (!$cleanItem || isset($seenCodes[$cleanItem['code']])) continue;
            $seenCodes[$cleanItem['code']] = true;
            $cleanList[] = $cleanItem;
        }
        pdoSetSetting($pdo, $dbDriver, 'coupons', $cleanList);

        // Return saved coupons enriched with real live MySQL usage analytics
        $usageMap = computeCouponUsageStatsPdo($pdo);
        $outList = [];
        foreach ($cleanList as $item) {
            $st = $usageMap[$item['code']] ?? null;
            $item['usedCount'] = $st ? (int)$st['usedCount'] : 0;
            $item['uniqueCustomersCount'] = $st ? (int)$st['uniqueCustomersCount'] : 0;
            $item['totalDiscountGiven'] = $st ? (int)$st['totalDiscountGiven'] : 0;
            $item['totalSalesGenerated'] = $st ? (int)$st['totalSalesGenerated'] : 0;
            $item['recentUsages'] = $st ? $st['recentUsages'] : [];
            $outList[] = $item;
        }
        echo json_encode(['ok' => true, 'coupons' => $outList, 'count' => count($outList)], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1E. DEDICATED ATOMIC ADMIN CATEGORIES SAVE (?action=admin_save_categories)
    if ($action === 'admin_save_categories') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $rawCats = isset($body['categories']) && is_array($body['categories']) ? $body['categories'] : [];
        if (empty($rawCats)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'حداقل یک دسته‌بندی اصلی لازم است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $cleanCats = [];
        foreach ($rawCats as $cat) {
            if (!is_array($cat)) continue;
            $cid = trim((string)($cat['id'] ?? ''));
            $ctitle = mb_substr(trim((string)($cat['title'] ?? '')), 0, 120);
            if ($cid === '' || $ctitle === '') continue;
            $subs = isset($cat['subcategories']) && is_array($cat['subcategories'])
                ? array_values(array_filter(array_map(fn($s) => mb_substr(trim((string)$s), 0, 80), $cat['subcategories'])))
                : [];
            $cleanCats[] = [
                'id'            => $cid,
                'title'         => $ctitle,
                'description'   => mb_substr(trim((string)($cat['description'] ?? '')), 0, 260),
                'visualKey'     => trim((string)($cat['visualKey'] ?? 'cat-home')) ?: 'cat-home',
                'subcategories' => !empty($subs) ? $subs : ['کالاهای منتخب'],
            ];
        }
        if (empty($cleanCats)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'دسته‌بندی معتبری ارسال نشده است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        pdoSetSetting($pdo, $dbDriver, 'categories', $cleanCats);
        echo json_encode(['ok' => true, 'categories' => $cleanCats, 'count' => count($cleanCats)], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1F. DEDICATED ATOMIC ADMIN GATEWAY & CARD-TO-CARD CONFIG SAVE (?action=admin_save_gateway_config)
    if ($action === 'admin_save_gateway_config') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $incomingGw = isset($body['gatewayConfig']) && is_array($body['gatewayConfig']) ? $body['gatewayConfig'] : $body;
        $existingGw = pdoGetSetting($pdo, 'gatewayConfig', []);
        if (!is_array($existingGw)) $existingGw = [];

        $cleanCardNum = preg_replace('/[^0-9]/', '', toEnglishDigitsPhp((string)($incomingGw['cardToCardNumber'] ?? $existingGw['cardToCardNumber'] ?? '')));
        if ($cleanCardNum !== '' && strlen($cleanCardNum) !== 16) {
            http_response_code(400);
            echo json_encode([
                'ok'    => false,
                'error' => 'شماره کارت بانکی باید دقیقاً ۱۶ رقم کامل باشد (یا برای حذف آن، فیلد را خالی بگذارید).',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $cleanSheba = strtoupper(preg_replace('/\s+/', '', toEnglishDigitsPhp((string)($incomingGw['cardToCardSheba'] ?? $existingGw['cardToCardSheba'] ?? ''))));

        $mergedGw = array_merge($existingGw, [
            'activeProvider'     => in_array($incomingGw['activeProvider'] ?? '', ['zibal', 'zarinpal', 'idpay'], true)
                ? (string)$incomingGw['activeProvider']
                : (string)($existingGw['activeProvider'] ?? 'zibal'),
            'ipgMode'            => (($incomingGw['ipgMode'] ?? $existingGw['ipgMode'] ?? 'live') === 'sandbox') ? 'sandbox' : 'live',
            'zarinpalMerchantId' => trim((string)($incomingGw['zarinpalMerchantId'] ?? $existingGw['zarinpalMerchantId'] ?? '')),
            'zibalMerchantId'    => trim((string)($incomingGw['zibalMerchantId'] ?? $existingGw['zibalMerchantId'] ?? '')),
            'idpayApiKey'        => trim((string)($incomingGw['idpayApiKey'] ?? $existingGw['idpayApiKey'] ?? '')),
            'enableCodPayment'   => array_key_exists('enableCodPayment', $incomingGw) ? (bool)$incomingGw['enableCodPayment'] : (bool)($existingGw['enableCodPayment'] ?? false),
            'enableCardToCard'   => array_key_exists('enableCardToCard', $incomingGw) ? (bool)$incomingGw['enableCardToCard'] : (bool)($existingGw['enableCardToCard'] ?? true),
            'cardToCardNumber'   => substr($cleanCardNum, 0, 16),
            'cardToCardHolder'   => mb_substr(trim((string)($incomingGw['cardToCardHolder'] ?? $existingGw['cardToCardHolder'] ?? 'فروشگاه اینترنتی وروسایل')), 0, 100),
            'cardToCardBank'     => mb_substr(trim((string)($incomingGw['cardToCardBank'] ?? $existingGw['cardToCardBank'] ?? '')), 0, 60),
            'cardToCardSheba'    => substr($cleanSheba, 0, 26),
        ]);
        pdoSetSetting($pdo, $dbDriver, 'gatewayConfig', $mergedGw);
        echo json_encode(['ok' => true, 'gatewayConfig' => $mergedGw], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-1G. ADMIN REVIEW CARD-TO-CARD RECEIPT (APPROVE / REJECT) (?action=review_card_receipt)
    if ($action === 'review_card_receipt') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $orderCode = trim((string)($body['orderCode'] ?? ''));
        $decision = strtolower(trim((string)($body['decision'] ?? '')));
        $note = mb_substr(trim(strip_tags((string)($body['note'] ?? ''))), 0, 300);

        if ($orderCode === '' || !in_array($decision, ['approve', 'reject'], true)) {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'کد سفارش یا نوع عملیات (approve/reject) نامعتبر است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $pdo->beginTransaction();
        try {
            $forUpdate = ($dbDriver === 'mysql') ? ' FOR UPDATE' : '';
            $ordStmt = $pdo->prepare("SELECT * FROM orders WHERE order_code = :c LIMIT 1" . $forUpdate);
            $ordStmt->execute([':c' => $orderCode]);
            $ordRow = $ordStmt->fetch(PDO::FETCH_ASSOC);
            if (!$ordRow) {
                $pdo->rollBack();
                http_response_code(404);
                echo json_encode(['ok' => false, 'error' => 'سفارش یافت نشد.'], JSON_UNESCAPED_UNICODE);
                exit;
            }
            $orderDbId = (int)$ordRow['id'];
            $prevPayStatus = (string)($ordRow['payment_status'] ?? '');
            $smsSent = false;

            if ($decision === 'approve') {
                // Atomic idempotent stock deduction ONLY if not already marked paid
                if ($prevPayStatus !== 'paid') {
                    $itStmt = $pdo->prepare("SELECT product_id, quantity FROM order_items WHERE order_id = :oid");
                    $itStmt->execute([':oid' => $orderDbId]);
                    $ordItems = $itStmt->fetchAll(PDO::FETCH_ASSOC);
                    $deductStmt = $pdo->prepare("
                        UPDATE products
                        SET stock_qty = CASE WHEN stock_qty >= :q THEN stock_qty - :q ELSE 0 END,
                            in_stock = CASE WHEN (stock_qty - :q2) > 0 THEN 1 ELSE 0 END
                        WHERE id = :pid
                    ");
                    foreach ($ordItems as $oit) {
                        $q = max(1, (int)($oit['quantity'] ?? 1));
                        $deductStmt->execute([':q' => $q, ':q2' => $q, ':pid' => (string)$oit['product_id']]);
                    }
                    $pdo->prepare("DELETE FROM stock_reservations WHERE reservation_id = :rc")->execute([':rc' => $orderCode]);
                }

                $nextOrderStatus = in_array((string)($ordRow['status'] ?? ''), ['shipped', 'delivered'], true)
                    ? (string)$ordRow['status']
                    : 'processing';
                $upd = $pdo->prepare("
                    UPDATE orders
                    SET payment_status = 'paid',
                        status = :st,
                        receipt_note = :note
                    WHERE id = :id
                ");
                $upd->execute([
                    ':st'   => $nextOrderStatus,
                    ':note' => $note !== '' ? $note : 'رسید واریز کارت‌به‌کارت توسط مدیریت تایید شد ✓',
                    ':id'   => $orderDbId,
                ]);
                $pdo->commit();

                // Send order confirmation SMS if customer phone is present
                $custPhone = normalizeIranPhonePhp((string)($ordRow['phone'] ?? ''));
                if ($custPhone !== '' && file_exists(__DIR__ . '/sms_service.php')) {
                    try {
                        require_once __DIR__ . '/sms_service.php';
                        $smsSvc = new VarvasayelSmsService($appConfig, $pdo);
                        $smsRes = $smsSvc->sendOrderConfirmation($custPhone, $orderCode, (int)($ordRow['total_amount'] ?? 0));
                        $smsSent = !empty($smsRes['ok']);
                    } catch (Throwable $eSms) {
                        // Ignore non-critical SMS failures
                    }
                }

                echo json_encode([
                    'ok'            => true,
                    'orderCode'     => $orderCode,
                    'paymentStatus' => 'paid',
                    'status'        => $nextOrderStatus,
                    'receiptNote'   => $note !== '' ? $note : 'رسید واریز کارت‌به‌کارت توسط مدیریت تایید شد ✓',
                    'smsSent'       => $smsSent,
                ], JSON_UNESCAPED_UNICODE);
                exit;
            } else {
                $rejectReason = $note !== '' ? $note : 'فیش واریزی تایید نشد؛ لطفاً تصویر واضح فیش یا اطلاعات صحیح واریز را مجدداً ارسال فرمایید.';
                $upd = $pdo->prepare("
                    UPDATE orders
                    SET payment_status = 'receipt_rejected',
                        receipt_note = :note
                    WHERE id = :id
                ");
                $upd->execute([
                    ':note' => $rejectReason,
                    ':id'   => $orderDbId,
                ]);
                $pdo->commit();

                echo json_encode([
                    'ok'            => true,
                    'orderCode'     => $orderCode,
                    'paymentStatus' => 'receipt_rejected',
                    'status'        => (string)($ordRow['status'] ?? 'pending'),
                    'receiptNote'   => $rejectReason,
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        } catch (Throwable $eRev) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'خطا در بررسی فیش کارت‌به‌کارت: ' . $eRev->getMessage()], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }

    // 7H-2. UPDATE CHEQUE INSTALLMENT REQUEST STATUS (?action=update_installment_request)
    if ($action === 'update_installment_request') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $orderCode = trim((string)($body['orderCode'] ?? ''));
        $chequeStatus = in_array($body['chequeStatus'] ?? '', ['pending_verification', 'approved', 'rejected'], true)
            ? (string)$body['chequeStatus']
            : 'pending_verification';
        $adminNote = mb_substr(trim((string)($body['adminNote'] ?? '')), 0, 500);

        $ordStmt = $pdo->prepare("SELECT id FROM orders WHERE order_code = :code LIMIT 1");
        $ordStmt->execute([':code' => $orderCode]);
        $ordRow = $ordStmt->fetch();
        if ($ordRow) {
            $oid = (int)$ordRow['id'];
            $updInst = $pdo->prepare("
                UPDATE installment_requests
                SET cheque_status = :st,
                    admin_note = :note
                WHERE order_id = :oid
            ");
            $updInst->execute([
                ':st'   => $chequeStatus,
                ':note' => $adminNote,
                ':oid'  => $oid,
            ]);

            $newPayStatus = $chequeStatus === 'approved'
                ? 'paid'
                : ($chequeStatus === 'rejected' ? 'failed' : 'pending_cheque_verification');
            $updOrd = $pdo->prepare("UPDATE orders SET payment_status = :ps WHERE id = :oid");
            $updOrd->execute([':ps' => $newPayStatus, ':oid' => $oid]);
        }

        echo json_encode([
            'ok'           => true,
            'orderCode'    => $orderCode,
            'chequeStatus' => $chequeStatus,
            'adminNote'    => $adminNote,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-3. UPDATE ORDER STATUS & POSTAL TRACKING CODE (?action=update_order_tracking)
    if ($action === 'update_order_tracking') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $orderCode = trim((string)($body['orderCode'] ?? $body['trackingCode'] ?? ''));
        $status = in_array($body['status'] ?? '', ['pending', 'processing', 'shipped', 'delivered'], true)
            ? (string)$body['status']
            : null;
        $postalCodeTrack = trim((string)($body['postalTrackingCode'] ?? ''));
        $shippingSmsSent = false;
        $smsChannel = null;
        $smsError = null;

        if ($orderCode !== '') {
            $prevStmt = $pdo->prepare("SELECT status, phone, tracking_code, shipping_method FROM orders WHERE order_code = :code LIMIT 1");
            $prevStmt->execute([':code' => $orderCode]);
            $prevOrderRow = $prevStmt->fetch(PDO::FETCH_ASSOC) ?: null;
            $prevStatus = trim((string)($prevOrderRow['status'] ?? ''));
            $prevTrackingCode = trim((string)($prevOrderRow['tracking_code'] ?? ''));
            if (strcasecmp($prevTrackingCode, $orderCode) === 0) {
                $prevTrackingCode = '';
            }
            $custPhone = trim((string)($prevOrderRow['phone'] ?? ''));
            $shippingMethod = trim((string)($prevOrderRow['shipping_method'] ?? 'pishtaz')) ?: 'pishtaz';

            if ($status !== null && $postalCodeTrack !== '') {
                $stmt = $pdo->prepare("UPDATE orders SET status = :st, tracking_code = :tc WHERE order_code = :code");
                $stmt->execute([':st' => $status, ':tc' => $postalCodeTrack, ':code' => $orderCode]);
            } elseif ($status !== null) {
                $stmt = $pdo->prepare("UPDATE orders SET status = :st WHERE order_code = :code");
                $stmt->execute([':st' => $status, ':code' => $orderCode]);
            } elseif ($postalCodeTrack !== '') {
                $stmt = $pdo->prepare("UPDATE orders SET tracking_code = :tc WHERE order_code = :code");
                $stmt->execute([':tc' => $postalCodeTrack, ':code' => $orderCode]);
            }

            $statusChanged = ($status !== null && $status !== $prevStatus);
            $hasRealNewPostal = ($postalCodeTrack !== '' && strcasecmp($postalCodeTrack, $orderCode) !== 0);
            $trackingChanged = ($hasRealNewPostal && $postalCodeTrack !== $prevTrackingCode);
            $effectiveStatus = $status ?? ($prevStatus !== '' ? $prevStatus : 'shipped');
            $effectivePostal = $hasRealNewPostal ? $postalCodeTrack : $prevTrackingCode;

            // Dispatch the exact customer SMS matching what Admin actually changed:
            //   - 'tracking_saved' when Admin entered/updated a real postal/Tipax tracking code in tracking_code
            //   - 'status_change'  when Admin changed order status (pending/processing/shipped/delivered) without new tracking code
            if (($statusChanged || $trackingChanged) && $custPhone !== '') {
                try {
                    require_once __DIR__ . '/sms_service.php';
                    $smsSvc = new VarvasayelSmsService($appConfig, $pdo);
                    $triggerEvent = $trackingChanged ? 'tracking_saved' : 'status_change';
                    $smsRes = $smsSvc->sendOrderStatusUpdate(
                        $custPhone,
                        $orderCode,
                        $effectiveStatus,
                        $effectivePostal,
                        $shippingMethod,
                        $triggerEvent
                    );
                    $shippingSmsSent = !empty($smsRes['ok']);
                    $smsChannel = $smsRes['channel'] ?? null;
                    if (!$shippingSmsSent && !empty($smsRes['error'])) {
                        $smsError = (string)$smsRes['error'];
                    }
                } catch (Throwable $eTrackSms) {
                    $smsError = 'خطا در اتصال به سرویس پیامک';
                }
            }
        }

        echo json_encode([
            'ok'                 => true,
            'orderCode'          => $orderCode,
            'status'             => $status,
            'postalTrackingCode' => $postalCodeTrack,
            'shippingSmsSent'    => $shippingSmsSent,
            'smsNotified'        => $shippingSmsSent,
            'smsChannel'         => $smsChannel,
            'smsError'           => $smsError,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-2) ADMIN-ONLY SMS.IR READINESS & TEMPLATE STATUS (?action=sms_status)
    if ($action === 'sms_status') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'Unauthorized'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        require_once __DIR__ . '/sms_service.php';
        $smsSvc = new VarvasayelSmsService($appConfig, $pdo);
        echo json_encode([
            'ok'  => true,
            'sms' => $smsSvc->getStatusSummary(true),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-3) ADMIN-ONLY SECURE SMS.IR CONFIG UPDATE IN MYSQL SETTINGS (?action=admin_update_sms_config)
    if ($action === 'admin_update_sms_config') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $existingDbSms = pdoGetSetting($pdo, 'sms_config', []);
        if (!is_array($existingDbSms)) $existingDbSms = [];

        $incomingKey = trim((string)($body['apiKey'] ?? $body['api_key'] ?? ''));
        $preservedKey = $incomingKey !== '' ? $incomingKey : trim((string)($existingDbSms['api_key'] ?? ''));
        $statusTplRaw = (int)($body['statusTemplateId'] ?? $body['status_template_id'] ?? ($existingDbSms['status_template_id'] ?? 474098));
        $senderRaw = trim((string)($body['sender'] ?? ($existingDbSms['sender'] ?? '')));

        $smsCfg = [
            'enabled'              => array_key_exists('enabled', $body) ? (bool)$body['enabled'] : true,
            'provider'             => strtolower(trim((string)($body['provider'] ?? ($existingDbSms['provider'] ?? 'smsir')))) ?: 'smsir',
            'api_key'              => $preservedKey,
            'template_id'          => max(1, (int)($body['templateId'] ?? $body['template_id'] ?? ($existingDbSms['template_id'] ?? 368274))),
            'order_template_id'    => max(1, (int)($body['orderTemplateId'] ?? $body['order_template_id'] ?? ($existingDbSms['order_template_id'] ?? 169959))),
            'shipping_template_id' => max(1, (int)($body['shippingTemplateId'] ?? $body['shipping_template_id'] ?? ($existingDbSms['shipping_template_id'] ?? 316905))),
            'status_template_id'   => max(0, $statusTplRaw),
            'otp_param_name'       => trim((string)($body['otpParamName'] ?? $body['otp_param_name'] ?? ($existingDbSms['otp_param_name'] ?? 'CODE'))) ?: 'CODE',
            'sender'               => $senderRaw,
        ];
        pdoSetSetting($pdo, $dbDriver, 'sms_config', $smsCfg);
        require_once __DIR__ . '/sms_service.php';
        $smsSvc = new VarvasayelSmsService($appConfig, $pdo);
        echo json_encode([
            'ok'  => true,
            'sms' => $smsSvc->getStatusSummary(true),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-4) ADMIN-ONLY ATOMIC SINGLE-PRODUCT UPSERT (?action=admin_upsert_product)
    // Creates or updates ONE product (standalone or MihanStore-linked) directly in MySQL
    // without touching or risking any other product row in the catalog.
    if ($action === 'admin_upsert_product') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $prodIn = isset($body['product']) && is_array($body['product']) ? $body['product'] : null;
        if (!$prodIn || trim((string)($prodIn['title'] ?? '')) === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'اطلاعات محصول (از جمله نام کالا) ناقص است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $pid = trim((string)($prodIn['id'] ?? ''));
        if ($pid === '') {
            $pid = 'vrv-prod-' . time() . '-' . random_int(100, 999);
        }
        $prodIn['id'] = $pid;

        // Enforce strict standalone isolation when mode is standalone / autoSync=false / sourceUrl empty
        $rawSrc = trim((string)($prodIn['sourceUrl'] ?? ''));
        $lowSrc = strtolower(rtrim($rawSrc, '/'));
        $validSupplier = (
            $rawSrc !== ''
            && preg_match('/^https?:\/\/[^\/]+\/.+/i', $rawSrc) === 1
            && $lowSrc !== 'https://mihanstore.net'
            && $lowSrc !== 'http://mihanstore.net'
            && $lowSrc !== 'https://www.mihanstore.net'
            && $lowSrc !== 'http://www.mihanstore.net'
        );
        $autoSyncFlag = !empty($prodIn['autoSync']) && $validSupplier;
        $prodIn['autoSync'] = $autoSyncFlag;
        $prodIn['sourceUrl'] = $autoSyncFlag ? $rawSrc : '';
        if (!$autoSyncFlag) {
            $prodIn['needsReview'] = false;
            $prodIn['pendingSourcePrice'] = null;
        }

        $priceInt = max(1000, (int)($prodIn['price'] ?? 0));
        $prodIn['price'] = $priceInt;
        $stockInt = max(0, (int)($prodIn['stock'] ?? 0));
        $prodIn['stock'] = $stockInt;
        $prodIn['inStock'] = $stockInt > 0;

        runIdempotentJsonToMysqlMigration($pdo, $dbDriver, ['products' => [$prodIn]]);

        // Reload canonical persisted product row from MySQL
        $allReloaded = loadAllProductsFromPdo($pdo);
        $savedProd = null;
        foreach ($allReloaded as $rp) {
            if (($rp['id'] ?? '') === $pid) {
                $savedProd = $rp;
                break;
            }
        }

        echo json_encode([
            'ok'      => true,
            'product' => $savedProd ?? $prodIn,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-5) ADMIN-ONLY ATOMIC TICKET REPLY / CLOSE / REOPEN / STATUS / DELETE (?action=admin_reply_ticket)
    if ($action === 'admin_reply_ticket') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $ticketId = trim((string)($body['ticketId'] ?? ''));
        $mode = trim((string)($body['mode'] ?? 'reply'));
        $replyText = mb_substr(trim(strip_tags((string)($body['adminReply'] ?? ''))), 0, 2000);
        $nextStatus = in_array($body['status'] ?? '', ['pending', 'answered', 'closed'], true)
            ? (string)$body['status']
            : ($replyText !== '' ? 'answered' : 'pending');

        if ($ticketId === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'شناسه تیکت مشخص نشده است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        if ($mode === 'reply' && $replyText === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'لطفاً متن پاسخ را وارد نمایید.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $existingTickets = pdoGetSetting($pdo, 'tickets', []);
        if (!is_array($existingTickets)) {
            $existingTickets = [];
        }

        $nowFa = formatMysqlTimestampToJalaliTehran(date('Y-m-d H:i:s'), true);
        $applyAdminMutation = static function (array $tck) use ($mode, $replyText, $nextStatus, $nowFa, $normalizeTicketThreadPhp): array {
            $tck = $normalizeTicketThreadPhp($tck);
            if ($mode === 'reply') {
                $tck['messages'][] = [
                    'id'         => 'msg-' . bin2hex(random_bytes(5)),
                    'sender'     => 'admin',
                    'senderName' => 'واحد پشتیبانی وروسایل',
                    'text'       => $replyText,
                    'createdAt'  => $nowFa,
                ];
                $tck['adminReply'] = $replyText;
                $tck['status'] = 'answered';
                $tck['repliedAt'] = $nowFa;
                unset($tck['closedAt']);
            } elseif ($mode === 'close') {
                if ($replyText !== '') {
                    $tck['messages'][] = [
                        'id'         => 'msg-' . bin2hex(random_bytes(5)),
                        'sender'     => 'admin',
                        'senderName' => 'واحد پشتیبانی وروسایل',
                        'text'       => $replyText,
                        'createdAt'  => $nowFa,
                    ];
                    $tck['adminReply'] = $replyText;
                    $tck['repliedAt'] = $nowFa;
                }
                $tck['status'] = 'closed';
                $tck['closedAt'] = $nowFa;
            } elseif ($mode === 'reopen') {
                $tck['status'] = 'pending';
                unset($tck['closedAt']);
            } elseif ($mode === 'status') {
                $tck['status'] = $nextStatus;
                if ($nextStatus === 'closed') {
                    $tck['closedAt'] = $nowFa;
                } else {
                    unset($tck['closedAt']);
                }
            }
            return $tck;
        };

        $found = false;
        $updatedTickets = [];
        foreach ($existingTickets as $tck) {
            if (!is_array($tck) || empty($tck['id'])) continue;
            if ((string)$tck['id'] === $ticketId) {
                $found = true;
                if ($mode === 'delete') {
                    continue;
                }
                $tck = $applyAdminMutation($tck);
            }
            $updatedTickets[] = $tck;
        }

        // If ticket existed only in admin memory (e.g. submitted just now), upsert full ticket payload if supplied
        if (!$found && $mode !== 'delete' && isset($body['ticket']) && is_array($body['ticket']) && !empty($body['ticket']['id'])) {
            $incomingTck = $applyAdminMutation($body['ticket']);
            array_unshift($updatedTickets, $incomingTck);
        }

        pdoSetSetting($pdo, $dbDriver, 'tickets', $updatedTickets);

        echo json_encode([
            'ok'      => true,
            'tickets' => $updatedTickets,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-6) ADMIN-ONLY ATOMIC SHIPPING & FREE-SHIPPING CAMPAIGN CONFIG (?action=admin_save_shipping_config)
    if ($action === 'admin_save_shipping_config') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $existingCfg = pdoGetSetting($pdo, 'config', []);
        if (!is_array($existingCfg)) {
            $existingCfg = [];
        }

        $campaignEnabled = !empty($body['freeShippingCampaignEnabled']);
        $campaignScope = (($body['freeShippingCampaignScope'] ?? 'pishtaz') === 'all') ? 'all' : 'pishtaz';
        $campaignLabel = mb_substr(trim(strip_tags((string)($body['freeShippingCampaignLabel'] ?? ''))), 0, 120);
        if ($campaignLabel === '') {
            $campaignLabel = 'جشنواره ارسال رایگان وروسایل';
        }
        $threshold = isset($body['freeShippingThreshold'])
            ? max(0, (int)$body['freeShippingThreshold'])
            : (int)($existingCfg['freeShippingThreshold'] ?? 3500000);
        $baseCost = isset($body['baseShippingCost'])
            ? max(0, (int)$body['baseShippingCost'])
            : (int)($existingCfg['baseShippingCost'] ?? 65000);

        $existingCfg['freeShippingCampaignEnabled'] = $campaignEnabled;
        $existingCfg['freeShippingCampaignScope'] = $campaignScope;
        $existingCfg['freeShippingCampaignLabel'] = $campaignLabel;
        $existingCfg['freeShippingThreshold'] = $threshold;
        $existingCfg['baseShippingCost'] = $baseCost;

        pdoSetSetting($pdo, $dbDriver, 'config', $existingCfg);

        echo json_encode([
            'ok'     => true,
            'config' => $existingCfg,
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // 7H-7) ADMIN-ONLY ATOMIC ORDER DELETION (?action=admin_delete_order)
    if ($action === 'admin_delete_order') {
        $token = getRequestAdminToken($body);
        if (!verifyAdminJwtToken($pdo, $appConfig, $token, true)) {
            http_response_code(401);
            echo json_encode(['ok' => false, 'error' => 'نیازمند احراز هویت مدیر'], JSON_UNESCAPED_UNICODE);
            exit;
        }
        $orderCode = strtoupper(trim((string)($body['orderCode'] ?? $body['trackingCode'] ?? '')));
        if ($orderCode === '') {
            http_response_code(400);
            echo json_encode(['ok' => false, 'error' => 'کد سفارش برای حذف مشخص نشده است.'], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $pdo->beginTransaction();
        try {
            $findSt = $pdo->prepare("SELECT id FROM orders WHERE order_code = :c LIMIT 1");
            $findSt->execute([':c' => $orderCode]);
            $ordRow = $findSt->fetch(PDO::FETCH_ASSOC);
            $deleted = false;
            if ($ordRow) {
                $oid = (int)$ordRow['id'];
                $pdo->prepare("DELETE FROM transactions WHERE order_id = :oid")->execute([':oid' => $oid]);
                $pdo->prepare("DELETE FROM installment_requests WHERE order_id = :oid")->execute([':oid' => $oid]);
                $pdo->prepare("DELETE FROM order_items WHERE order_id = :oid")->execute([':oid' => $oid]);
                $pdo->prepare("DELETE FROM orders WHERE id = :oid")->execute([':oid' => $oid]);
                $deleted = true;
            }
            $pdo->prepare("DELETE FROM stock_reservations WHERE reservation_id = :rc")->execute([':rc' => $orderCode]);
            $pdo->commit();

            echo json_encode([
                'ok'        => true,
                'deleted'   => $deleted,
                'orderCode' => $orderCode,
            ], JSON_UNESCAPED_UNICODE);
            exit;
        } catch (Throwable $eDel) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            http_response_code(500);
            echo json_encode(['ok' => false, 'error' => 'خطا در حذف سفارش از دیتابیس: ' . $eDel->getMessage()], JSON_UNESCAPED_UNICODE);
            exit;
        }
    }

    // 7I. STATE SYNCHRONIZATION IN PDO (?action=save)
    $token = getRequestAdminToken($body);
    $isAdmin = verifyAdminJwtToken($pdo, $appConfig, $token, true);

    if ($isAdmin) {
        if ((!empty($body['forceOverwriteOrders']) || (!empty($body['forceOverwrite']) && !empty($body['allowBulkOrderDelete']))) && isset($body['orders']) && is_array($body['orders'])) {
            $keepCodes = array_values(array_filter(array_map(fn($o) => (string)($o['trackingCode'] ?? ''), $body['orders'])));
            if (empty($keepCodes)) {
                $pdo->exec("DELETE FROM order_items");
                $pdo->exec("DELETE FROM transactions");
                $pdo->exec("DELETE FROM installment_requests");
                $pdo->exec("DELETE FROM orders");
            } else {
                $placeholders = implode(',', array_fill(0, count($keepCodes), '?'));
                $delOrdStmt = $pdo->prepare("DELETE FROM orders WHERE order_code NOT IN ($placeholders)");
                $delOrdStmt->execute($keepCodes);
            }
        }

        if (!empty($body['forceOverwrite']) && isset($body['products']) && is_array($body['products']) && count($body['products']) > 0) {
            $keepProductIds = array_values(array_filter(array_map(fn($p) => is_array($p) ? trim((string)($p['id'] ?? '')) : '', $body['products'])));
            if (!empty($keepProductIds)) {
                $pPlaceholders = implode(',', array_fill(0, count($keepProductIds), '?'));
                $delProdStmt = $pdo->prepare("DELETE FROM products WHERE id NOT IN ($pPlaceholders)");
                $delProdStmt->execute($keepProductIds);
            }
        }

        // NEVER allow stale debounced bulk ?action=save echoes to resurrect deleted orders or overwrite atomic settings
        // (orders, tickets, coupons & gatewayConfig are managed exclusively by dedicated atomic endpoints!).
        if (isset($body['orders']) && empty($body['forceOverwriteOrders'])) {
            unset($body['orders']);
        }
        if (isset($body['tickets']) && empty($body['forceOverwriteTickets'])) {
            unset($body['tickets']);
        }
        if (isset($body['coupons']) && empty($body['forceOverwriteCoupons'])) {
            unset($body['coupons']);
        }
        if (isset($body['gatewayConfig']) && empty($body['forceOverwriteGateway'])) {
            unset($body['gatewayConfig']);
        }
        if (isset($body['registeredAccounts'])) {
            unset($body['registeredAccounts']);
        }

        runIdempotentJsonToMysqlMigration($pdo, $dbDriver, $body);

        if (isset($body['orders']) && is_array($body['orders'])) {
            $updOrdStmt = $pdo->prepare("UPDATE orders SET status = :st, tracking_code = :tc WHERE order_code = :code");
            foreach ($body['orders'] as $ordItem) {
                if (!is_array($ordItem) || empty($ordItem['trackingCode'])) continue;
                $oCode = trim((string)$ordItem['trackingCode']);
                $oStatus = in_array($ordItem['status'] ?? '', ['pending', 'processing', 'shipped', 'delivered'], true)
                    ? (string)$ordItem['status']
                    : 'pending';
                $oPostal = trim((string)($ordItem['postalTrackingCode'] ?? $oCode));
                $updOrdStmt->execute([
                    ':st'   => $oStatus,
                    ':tc'   => $oPostal !== '' ? $oPostal : $oCode,
                    ':code' => $oCode,
                ]);
            }
        }
    } else {
        // Non-admin customer sessions can NEVER mutate products, prices, stock, config, gatewayConfig, orders,
        // customer accounts, or overwrite adminReply/status on existing tickets, reviews, or questions!
        $safeKeys = ['reviews', 'questions'];
        foreach ($safeKeys as $sKey) {
            if (isset($body[$sKey]) && is_array($body[$sKey])) {
                $existingList = pdoGetSetting($pdo, $sKey, []);
                if (!is_array($existingList)) $existingList = [];
                $idField = ($sKey === 'registeredAccounts') ? 'phone' : 'id';

                if ($sKey === 'tickets' || $sKey === 'reviews' || $sKey === 'questions') {
                    // Server-authoritative preservation: NEVER let customer stale localStorage overwrite adminReply/status
                    $existingIds = [];
                    foreach ($existingList as $exItem) {
                        if (is_array($exItem) && !empty($exItem[$idField])) {
                            $existingIds[(string)$exItem[$idField]] = true;
                        }
                    }
                    $newCustomerItems = [];
                    foreach ($body[$sKey] as $inItem) {
                        if (!is_array($inItem) || empty($inItem[$idField])) continue;
                        $val = (string)$inItem[$idField];
                        if (!isset($existingIds[$val])) {
                            $existingIds[$val] = true;
                            // Strip forged adminReply on brand-new customer-submitted items
                            unset($inItem['adminReply']);
                            if ($sKey === 'tickets') {
                                $inItem['status'] = 'pending';
                            }
                            $newCustomerItems[] = $inItem;
                        }
                    }
                    $merged = array_merge($newCustomerItems, $existingList);
                    pdoSetSetting($pdo, $dbDriver, $sKey, $merged);
                } else {
                    $seen = [];
                    $merged = [];
                    foreach (array_merge($body[$sKey], $existingList) as $item) {
                        if (is_array($item) && !empty($item[$idField])) {
                            $val = (string)$item[$idField];
                            if (!isset($seen[$val])) {
                                $seen[$val] = true;
                                $merged[] = $item;
                            }
                        }
                    }
                    pdoSetSetting($pdo, $dbDriver, $sKey, $merged);
                }
            }
        }
    }

    $ordCountStmt = $pdo->query("SELECT COUNT(*) AS cnt FROM orders");
    $ordCountRow = $ordCountStmt ? $ordCountStmt->fetch() : null;

    echo json_encode([
        'ok'          => true,
        'role'        => $isAdmin ? 'admin' : 'public',
        'engine'      => $dbDriver,
        'updatedAt'   => date('c'),
        'ordersCount' => (int)($ordCountRow['cnt'] ?? 0),
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

http_response_code(405);
echo json_encode(['ok' => false, 'error' => 'Method not allowed']);
