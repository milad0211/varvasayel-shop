<?php
/**
 * Varvasayel (varvasayel.ir) — Idempotent JSON-to-MySQL PDO Migration Script & Endpoint
 *
 * ویژگی‌ها:
 * ۱. محافظت‌شده با کلید امنیتی `CRON_SECRET_KEY` تعریف‌شده در `api/config.php`
 *    (ارسال از طریق هدر `X-Cron-Secret`، هدر `Authorization: Bearer <CRON_SECRET_KEY>` یا پارامتر `?secret=...`).
 * ۲. اجرای خودکار اسکیمای normalized InnoDB (`utf8mb4_unicode_ci`) از فایل `varvasayel-mysql-schema.sql`.
 * ۳. انتقال ۱۰۰٪ Idempotent (بدون ایجاد رکورد تکراری در اجراهای مجدد) از فایل
 *    `api/storage/varvasayel_store_db.json` به جداول MySQL (`products`, `orders`, `order_items`,
 *    `transactions`, `installment_requests`, `settings`, `admin_users`) با استفاده از Prepared Statements و تراکنش اتمیک PDO.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

/**
 * Loads configuration from `api/config.php` if present, falling back to `api/config.example.php`.
 */
function loadVarvasayelAppConfig(): array {
    $liveConfigPath = __DIR__ . '/config.php';
    $exampleConfigPath = __DIR__ . '/config.example.php';
    $cfg = [];
    if (file_exists($exampleConfigPath)) {
        $loadedExample = require $exampleConfigPath;
        if (is_array($loadedExample)) {
            $cfg = $loadedExample;
        }
    }
    if (file_exists($liveConfigPath)) {
        $loadedLive = require $liveConfigPath;
        if (is_array($loadedLive)) {
            $cfg = array_replace_recursive($cfg, $loadedLive);
        }
    }
    return $cfg;
}

/**
 * Establishes a MySQL PDO connection (InnoDB utf8mb4_unicode_ci) with prepared statements.
 * If MySQL credentials are not yet configured on a staging/local environment, falls back to PDO SQLite
 * outside webroot so all operations still execute via 100% PDO prepared statements & SQL transactions.
 */
function connectVarvasayelPdo(array $appConfig): array {
    $dbCfg = $appConfig['db'] ?? [];
    $host = trim((string)($dbCfg['host'] ?? 'localhost'));
    $port = (int)($dbCfg['port'] ?? 3306);
    $dbname = trim((string)($dbCfg['database'] ?? ''));
    $user = trim((string)($dbCfg['username'] ?? ''));
    $pass = (string)($dbCfg['password'] ?? '');
    $charset = trim((string)($dbCfg['charset'] ?? 'utf8mb4')) ?: 'utf8mb4';

    $pdoOptions = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];

    $strictMysql = (bool)($dbCfg['strict_mysql'] ?? false);
    $hasLiveConfigFile = file_exists(__DIR__ . '/config.php');

    if ($dbname !== '' && $user !== '' && ($pass !== '' || $user === 'root')) {
        try {
            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s', $host, $port, $dbname, $charset);
            $pdo = new PDO($dsn, $user, $pass, $pdoOptions);
            $pdo->exec("SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci");
            return ['pdo' => $pdo, 'driver' => 'mysql', 'database' => $dbname];
        } catch (PDOException $e) {
            $mysqlError = $e->getMessage();
            if ($strictMysql && $hasLiveConfigFile) {
                http_response_code(503);
                echo json_encode([
                    'ok'    => false,
                    'code'  => 'DATABASE_TEMPORARILY_UNAVAILABLE',
                    'error' => 'ارتباط با دیتابیس اصلی فروشگاه موقتاً برقرار نیست. لطفاً چند لحظه دیگر مجدداً تلاش کنید.',
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }
    } elseif ($strictMysql && $hasLiveConfigFile) {
        http_response_code(503);
        echo json_encode([
            'ok'    => false,
            'code'  => 'MYSQL_CONFIG_INCOMPLETE',
            'error' => 'تنظیمات اتصال به دیتابیس MySQL در فایل api/config.php کامل نیست.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    // Secure PDO SQLite fallback outside webroot (still 100% PDO prepared statements & atomic SQL transactions)
    $parentDir = @dirname(__DIR__, 2);
    $storageDir = ($parentDir && $parentDir !== '/' && @is_writable($parentDir))
        ? ($parentDir . '/.varvasayel_private_data')
        : (__DIR__ . '/storage');
    if (!is_dir($storageDir)) {
        @mkdir($storageDir, 0700, true);
    }
    $sqlitePath = $storageDir . '/varvasayel_pdo.sqlite';
    $pdo = new PDO('sqlite:' . $sqlitePath, null, null, $pdoOptions);
    $pdo->exec('PRAGMA journal_mode = WAL;');
    $pdo->exec('PRAGMA synchronous = NORMAL;');
    $pdo->exec('PRAGMA foreign_keys = ON;');
    $pdo->exec('PRAGMA busy_timeout = 5000;');

    return [
        'pdo' => $pdo,
        'driver' => 'sqlite',
        'database' => $sqlitePath,
        'mysqlPendingReason' => $mysqlError ?? 'MySQL password not yet set in api/config.php; using PDO SQLite WAL engine',
    ];
}

/**
 * Ensures all 11 normalized tables (`products`, `orders`, `order_items`, `transactions`,
 * `installment_requests`, `sync_logs`, `settings`, `admin_users`, `stock_reservations`,
 * `customers`, `otp_challenges`) exist automatically on first request without altering existing rows.
 */
function ensureVarvasayelNormalizedSchema(PDO $pdo, string $driver): void {
    if ($driver === 'mysql') {
        // Fast-path: if latest tables (`customers` and `otp_challenges`) already exist, skip full DDL scan
        try {
            $stC = $pdo->query("SHOW TABLES LIKE 'customers'");
            $stO = $pdo->query("SHOW TABLES LIKE 'otp_challenges'");
            if ($stC && $stC->fetch() && $stO && $stO->fetch()) {
                ensureMargin40MigrationOnce($pdo, $driver);
                return;
            }
        } catch (Throwable $eCheck) {
            // Proceed to schema bootstrap
        }

        $sqlFile = __DIR__ . '/varvasayel-mysql-schema.sql';
        if (file_exists($sqlFile)) {
            $rawSql = (string)file_get_contents($sqlFile);
            // Strip single-line SQL comments BEFORE splitting on ';' so commented CREATE TABLE blocks are never skipped
            $cleanSql = preg_replace('/^\s*--[^\r\n]*(\r?\n|$)/m', '', $rawSql) ?? $rawSql;
            $statements = array_filter(array_map('trim', explode(';', $cleanSql)));
            foreach ($statements as $stmt) {
                if ($stmt !== '') {
                    $pdo->exec($stmt);
                }
            }
        }

        // Explicit InnoDB fallback ensuring customers & otp_challenges are created even if schema file was older
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `customers` (
                `id` VARCHAR(64) NOT NULL,
                `phone` VARCHAR(20) NOT NULL,
                `full_name` VARCHAR(120) NOT NULL DEFAULT 'کاربر وروسایل',
                `email` VARCHAR(191) NOT NULL DEFAULT '',
                `national_code` VARCHAR(20) NOT NULL DEFAULT '',
                `city` VARCHAR(80) NOT NULL DEFAULT '',
                `password_hash` VARCHAR(255) NOT NULL DEFAULT '',
                `addresses_json` LONGTEXT NULL,
                `wishlist_json` LONGTEXT NULL,
                `avatar_url` VARCHAR(500) NOT NULL DEFAULT '',
                `loyalty_points` INT UNSIGNED NOT NULL DEFAULT 0,
                `session_version` INT UNSIGNED NOT NULL DEFAULT 1,
                `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (`id`),
                UNIQUE KEY `uq_customers_phone` (`phone`),
                KEY `idx_customers_email` (`email`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS `otp_challenges` (
                `id` VARCHAR(64) NOT NULL,
                `phone` VARCHAR(20) NOT NULL,
                `purpose` VARCHAR(32) NOT NULL DEFAULT 'login',
                `code_hash` VARCHAR(128) NOT NULL,
                `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
                `max_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 5,
                `used` TINYINT UNSIGNED NOT NULL DEFAULT 0,
                `ip_address` VARCHAR(64) NOT NULL DEFAULT '',
                `expires_at` BIGINT UNSIGNED NOT NULL,
                `created_at` BIGINT UNSIGNED NOT NULL,
                PRIMARY KEY (`id`),
                KEY `idx_otp_phone_created` (`phone`, `created_at`),
                KEY `idx_otp_ip_created` (`ip_address`, `created_at`),
                KEY `idx_otp_expires` (`expires_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        ");

        try {
            $colCheck = $pdo->query("SHOW COLUMNS FROM `products` LIKE 'pending_source_price'");
            if (!$colCheck || !$colCheck->fetch()) {
                $pdo->exec("ALTER TABLE `products` ADD COLUMN `pending_source_price` BIGINT UNSIGNED NULL DEFAULT NULL AFTER `source_price`");
            }
        } catch (Throwable $e) {
            // Ignore if already exists
        }
        ensureMargin40MigrationOnce($pdo, $driver);
        return;
    }

    // Compatible DDL for PDO SQLite fallback engine
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY,
            sku TEXT NOT NULL DEFAULT '',
            slug TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            english_subtitle TEXT NOT NULL DEFAULT '',
            category TEXT NOT NULL DEFAULT 'home_living',
            subcategory TEXT NOT NULL DEFAULT '',
            brand TEXT NOT NULL DEFAULT 'Varvasayel Original',
            short_description TEXT NULL,
            description TEXT NULL,
            image_url TEXT NOT NULL,
            images_json TEXT NULL,
            source_url TEXT NULL,
            source_price INTEGER NOT NULL DEFAULT 0,
            pending_source_price INTEGER NULL DEFAULT NULL,
            cash_margin_percent REAL NOT NULL DEFAULT 40.00,
            round_step INTEGER NOT NULL DEFAULT 10000,
            final_price INTEGER NOT NULL DEFAULT 0,
            compare_at_price INTEGER NULL DEFAULT NULL,
            stock_qty INTEGER NOT NULL DEFAULT 0,
            in_stock INTEGER NOT NULL DEFAULT 1,
            featured INTEGER NOT NULL DEFAULT 0,
            warranty TEXT NOT NULL DEFAULT 'گارانتی اصالت و سلامت فیزیکی وروسایل',
            variants_json TEXT NULL,
            specs_json TEXT NULL,
            auto_sync INTEGER NOT NULL DEFAULT 1,
            needs_review INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_code TEXT NOT NULL UNIQUE,
            customer_name TEXT NOT NULL,
            phone TEXT NOT NULL,
            city TEXT NOT NULL DEFAULT '',
            address TEXT NOT NULL,
            postal_code TEXT NOT NULL DEFAULT '',
            shipping_method TEXT NOT NULL DEFAULT 'pishtaz',
            payment_type TEXT NOT NULL DEFAULT 'cash',
            payment_method_raw TEXT NOT NULL DEFAULT 'online',
            payment_status TEXT NOT NULL DEFAULT 'pending',
            payment_gateway TEXT NOT NULL DEFAULT 'zibal',
            coupon_code TEXT NULL DEFAULT NULL,
            discount_amount INTEGER NOT NULL DEFAULT 0,
            subtotal INTEGER NOT NULL DEFAULT 0,
            shipping_cost INTEGER NOT NULL DEFAULT 0,
            total_amount INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'pending',
            tracking_code TEXT NOT NULL,
            created_at_label TEXT NOT NULL DEFAULT 'هم‌اکنون',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            product_id TEXT NOT NULL,
            product_title TEXT NOT NULL,
            variant_name TEXT NOT NULL DEFAULT 'نسخه اصلی',
            unit_price INTEGER NOT NULL DEFAULT 0,
            quantity INTEGER NOT NULL DEFAULT 1,
            image_url TEXT NULL,
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            gateway TEXT NOT NULL,
            authority TEXT NOT NULL,
            ref_id TEXT NULL DEFAULT NULL,
            amount INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'pending',
            raw_response TEXT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (gateway, authority),
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS installment_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL,
            down_payment INTEGER NOT NULL DEFAULT 0,
            remaining_amount INTEGER NOT NULL DEFAULT 0,
            months INTEGER NOT NULL DEFAULT 4,
            monthly_rate REAL NOT NULL DEFAULT 0.00,
            monthly_payment INTEGER NOT NULL DEFAULT 0,
            cheque_status TEXT NOT NULL DEFAULT 'pending_review',
            admin_note TEXT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
        );
        CREATE TABLE IF NOT EXISTS sync_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ran_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            checked_count INTEGER NOT NULL DEFAULT 0,
            updated_count INTEGER NOT NULL DEFAULT 0,
            flagged_count INTEGER NOT NULL DEFAULT 0,
            error_count INTEGER NOT NULL DEFAULT 0,
            details_json TEXT NULL
        );
        CREATE TABLE IF NOT EXISTS settings (
            setting_key TEXT PRIMARY KEY,
            setting_value TEXT NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS admin_users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'superadmin',
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS stock_reservations (
            reservation_id TEXT PRIMARY KEY,
            items_json TEXT NOT NULL,
            amount_toman INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL,
            expires_at INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'reserved'
        );
        CREATE TABLE IF NOT EXISTS customers (
            id TEXT PRIMARY KEY,
            phone TEXT NOT NULL UNIQUE,
            full_name TEXT NOT NULL DEFAULT 'کاربر وروسایل',
            email TEXT NOT NULL DEFAULT '',
            national_code TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '',
            password_hash TEXT NOT NULL DEFAULT '',
            addresses_json TEXT NULL,
            wishlist_json TEXT NULL,
            avatar_url TEXT NOT NULL DEFAULT '',
            loyalty_points INTEGER NOT NULL DEFAULT 0,
            session_version INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS otp_challenges (
            id TEXT PRIMARY KEY,
            phone TEXT NOT NULL,
            purpose TEXT NOT NULL DEFAULT 'login',
            code_hash TEXT NOT NULL,
            attempts INTEGER NOT NULL DEFAULT 0,
            max_attempts INTEGER NOT NULL DEFAULT 5,
            used INTEGER NOT NULL DEFAULT 0,
            ip_address TEXT NOT NULL DEFAULT '',
            expires_at INTEGER NOT NULL,
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_otp_phone_created ON otp_challenges (phone, created_at);
        CREATE INDEX IF NOT EXISTS idx_otp_ip_created ON otp_challenges (ip_address, created_at);
    ");
    try {
        $pdo->exec("ALTER TABLE products ADD COLUMN pending_source_price INTEGER NULL DEFAULT NULL");
    } catch (Throwable $e) {
        // Ignore if column already exists in SQLite
    }
    ensureMargin40MigrationOnce($pdo, $driver);
}

/**
 * One-time idempotent migration that brings all existing live DB products & store config
 * onto the exact 40% profit margin formula (ceil((source_price * 1.40) / 10000) * 10000)
 * without requiring manual phpMyAdmin or api/config.php edits on the live host.
 */
function ensureMargin40MigrationOnce(PDO $pdo, string $driver): void {
    static $checkedInProcess = false;
    if ($checkedInProcess) {
        return;
    }
    $checkedInProcess = true;

    try {
        $chk = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'margin_40_exact_v1' LIMIT 1");
        $chk->execute();
        if ($chk->fetchColumn() !== false) {
            // Also run one-time canonical MihanStore URL normalization & customers.wishlist_json column migration
            $chkUrl = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'mihan_url_norm_v1' LIMIT 1");
            $chkUrl->execute();
            if ($chkUrl->fetchColumn() === false) {
                $pdo->exec("UPDATE products SET source_url = REPLACE(REPLACE(source_url, 'https://www.mihanstore.net', 'https://mihanstore.net'), 'http://www.mihanstore.net', 'https://mihanstore.net') WHERE source_url LIKE '%www.mihanstore.net%'");
                $pdo->exec("UPDATE products SET source_url = REPLACE(source_url, 'http://mihanstore.net', 'https://mihanstore.net') WHERE source_url LIKE 'http://mihanstore.net%'");
                $uSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('mihan_url_norm_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('mihan_url_norm_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $uStmt = $pdo->prepare($uSql);
                $uStmt->execute([':v' => json_encode(['normalizedAt' => date('c')], JSON_UNESCAPED_UNICODE)]);
            }
            $chkWish = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'customer_wishlist_col_v1' LIMIT 1");
            $chkWish->execute();
            if ($chkWish->fetchColumn() === false) {
                try {
                    if ($driver === 'mysql') {
                        $wCol = $pdo->query("SHOW COLUMNS FROM `customers` LIKE 'wishlist_json'");
                        if (!$wCol || !$wCol->fetch()) {
                            $pdo->exec("ALTER TABLE `customers` ADD COLUMN `wishlist_json` LONGTEXT NULL AFTER `addresses_json`");
                        }
                    } else {
                        $pdo->exec("ALTER TABLE customers ADD COLUMN wishlist_json TEXT NULL");
                    }
                } catch (Throwable $eWish) {
                    // Ignore if column already exists
                }
                $wSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('customer_wishlist_col_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('customer_wishlist_col_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $wStmt = $pdo->prepare($wSql);
                $wStmt->execute([':v' => json_encode(['migratedAt' => date('c')], JSON_UNESCAPED_UNICODE)]);
            }
            $chkOosRev = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'clear_stale_oos_reviews_v1' LIMIT 1");
            $chkOosRev->execute();
            if ($chkOosRev->fetchColumn() === false) {
                $pdo->exec("UPDATE products SET needs_review = 0, pending_source_price = NULL WHERE (in_stock = 0 OR stock_qty <= 0) AND needs_review = 1");
                $rSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('clear_stale_oos_reviews_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('clear_stale_oos_reviews_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $rStmt = $pdo->prepare($rSql);
                $rStmt->execute([':v' => json_encode(['cleanedAt' => date('c')], JSON_UNESCAPED_UNICODE)]);
            }
            $chkCardCols = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'card_to_card_cols_v1' LIMIT 1");
            $chkCardCols->execute();
            if ($chkCardCols->fetchColumn() === false) {
                $cardCols = [
                    'receipt_image_url'   => $driver === 'mysql' ? "VARCHAR(500) NULL" : "TEXT NULL",
                    'receipt_ref'         => $driver === 'mysql' ? "VARCHAR(120) NULL" : "TEXT NULL",
                    'receipt_note'        => $driver === 'mysql' ? "TEXT NULL" : "TEXT NULL",
                    'receipt_uploaded_at' => $driver === 'mysql' ? "VARCHAR(64) NULL" : "TEXT NULL",
                ];
                foreach ($cardCols as $colName => $colDef) {
                    try {
                        if ($driver === 'mysql') {
                            $cCheck = $pdo->query("SHOW COLUMNS FROM `orders` LIKE '{$colName}'");
                            if (!$cCheck || !$cCheck->fetch()) {
                                $pdo->exec("ALTER TABLE `orders` ADD COLUMN `{$colName}` {$colDef}");
                            }
                        } else {
                            $pdo->exec("ALTER TABLE orders ADD COLUMN {$colName} {$colDef}");
                        }
                    } catch (Throwable $eCardCol) {
                        // Ignore if column already exists
                    }
                }
                $cSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('card_to_card_cols_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('card_to_card_cols_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $cStmt = $pdo->prepare($cSql);
                $cStmt->execute([':v' => json_encode(['migratedAt' => date('c')], JSON_UNESCAPED_UNICODE)]);
            }
            $chkAvatarCol = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'customer_avatar_col_v1' LIMIT 1");
            $chkAvatarCol->execute();
            if ($chkAvatarCol->fetchColumn() === false) {
                try {
                    if ($driver === 'mysql') {
                        $aCol = $pdo->query("SHOW COLUMNS FROM `customers` LIKE 'avatar_url'");
                        if (!$aCol || !$aCol->fetch()) {
                            $pdo->exec("ALTER TABLE `customers` ADD COLUMN `avatar_url` VARCHAR(500) NOT NULL DEFAULT '' AFTER `wishlist_json`");
                        }
                    } else {
                        $pdo->exec("ALTER TABLE customers ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''");
                    }
                } catch (Throwable $eAvtCol) {
                    // Ignore if column already exists
                }
                $aSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('customer_avatar_col_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('customer_avatar_col_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $aStmt = $pdo->prepare($aSql);
                $aStmt->execute([':v' => json_encode(['migratedAt' => date('c')], JSON_UNESCAPED_UNICODE)]);
            }
            $chkRmTestProd = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'cleanup_test_prod_1796845673501_v1' LIMIT 1");
            $chkRmTestProd->execute();
            if ($chkRmTestProd->fetchColumn() === false) {
                $rmSt = $pdo->prepare("DELETE FROM products WHERE id = :pid");
                $rmSt->execute([':pid' => 'vrv-prod-1796845673501']);
                $rmSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('cleanup_test_prod_1796845673501_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('cleanup_test_prod_1796845673501_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $rmFlag = $pdo->prepare($rmSql);
                $rmFlag->execute([':v' => json_encode(['removedAt' => date('c')], JSON_UNESCAPED_UNICODE)]);
            }
            $chkSeoCopy = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'seo_unique_copy_v1' LIMIT 1");
            $chkSeoCopy->execute();
            if ($chkSeoCopy->fetchColumn() === false) {
                $seoFile = __DIR__ . '/seo_product_copy_v1.json';
                $seoUpdated = 0;
                if (is_file($seoFile)) {
                    $seoRaw = @file_get_contents($seoFile);
                    $seoMap = is_string($seoRaw) ? json_decode($seoRaw, true) : null;
                    if (is_array($seoMap) && !empty($seoMap)) {
                        $updSeo = $pdo->prepare("UPDATE products SET short_description = :sd, description = :desc WHERE id = :pid");
                        foreach ($seoMap as $spid => $scopy) {
                            if (!is_array($scopy)) continue;
                            $sdTxt = trim((string)($scopy['shortDescription'] ?? ''));
                            $descTxt = trim((string)($scopy['description'] ?? ''));
                            if ($sdTxt === '' || $descTxt === '') continue;
                            $updSeo->execute([
                                ':sd'   => $sdTxt,
                                ':desc' => $descTxt,
                                ':pid'  => (string)$spid,
                            ]);
                            $seoUpdated += $updSeo->rowCount();
                        }
                    }
                }
                $seoSql = ($driver === 'mysql')
                    ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES ('seo_unique_copy_v1', :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
                    : "INSERT INTO settings (setting_key, setting_value) VALUES ('seo_unique_copy_v1', :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
                $seoFlag = $pdo->prepare($seoSql);
                $seoFlag->execute([':v' => json_encode(['migratedAt' => date('c'), 'updatedRows' => $seoUpdated], JSON_UNESCAPED_UNICODE)]);
            }
            return;
        }

        $rows = $pdo->query("SELECT id, source_price, final_price, compare_at_price FROM products")->fetchAll(PDO::FETCH_ASSOC);
        $updatedCount = 0;

        $startedTx = false;
        if (!$pdo->inTransaction()) {
            $pdo->beginTransaction();
            $startedTx = true;
        }

        $upd = $pdo->prepare("
            UPDATE products
            SET cash_margin_percent = 40.00,
                round_step = 10000,
                final_price = :fp,
                compare_at_price = :cap
            WHERE id = :id
        ");

        foreach ($rows as $row) {
            $src = (int)($row['source_price'] ?? 0);
            $curFinal = (int)($row['final_price'] ?? 0);
            $newFinal = $src > 0
                ? (int)(ceil(($src * 1.40) / 10000.0) * 10000)
                : $curFinal;
            $rawCap = isset($row['compare_at_price']) && $row['compare_at_price'] !== null
                ? (int)$row['compare_at_price']
                : null;
            $cleanCap = ($rawCap !== null && $rawCap > $newFinal) ? $rawCap : null;

            $upd->execute([
                ':fp'  => $newFinal,
                ':cap' => $cleanCap,
                ':id'  => (string)$row['id'],
            ]);
            $updatedCount++;
        }

        // Align stored store config JSON with exact 40% margin & shipping defaults
        $cfgStmt = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'config' LIMIT 1");
        $cfgStmt->execute();
        $cfgRaw = $cfgStmt->fetchColumn();
        $cfgArr = is_string($cfgRaw) ? json_decode($cfgRaw, true) : null;
        if (!is_array($cfgArr)) {
            $cfgArr = [];
        }
        $cfgArr['defaultCashMarginPercent'] = 40;
        $cfgArr['competitiveGadgetMarginPercent'] = 40;
        $cfgArr['accessoryMarginPercent'] = 40;
        $cfgArr['defaultRoundStep'] = 10000;
        $cfgArr['freeShippingThreshold'] = (int)($cfgArr['freeShippingThreshold'] ?? 3500000);
        if ($cfgArr['freeShippingThreshold'] <= 1500000) {
            $cfgArr['freeShippingThreshold'] = 3500000;
        }
        $cfgArr['baseShippingCost'] = 65000;
        $cfgArr['bnplGatewayBadgeEnabled'] = false;
        $cfgArr['directChequeInstallmentEnabled'] = false;

        $upsertSettingSql = ($driver === 'mysql')
            ? "INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES (:k, :v) ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`), `updated_at` = CURRENT_TIMESTAMP"
            : "INSERT INTO settings (setting_key, setting_value) VALUES (:k, :v) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = CURRENT_TIMESTAMP";
        $setStmt = $pdo->prepare($upsertSettingSql);
        $setStmt->execute([
            ':k' => 'config',
            ':v' => json_encode($cfgArr, JSON_UNESCAPED_UNICODE),
        ]);
        $setStmt->execute([
            ':k' => 'margin_40_exact_v1',
            ':v' => json_encode([
                'migratedAt' => date('c'),
                'updatedProducts' => $updatedCount,
                'formula' => 'ceil((source_price * 1.40) / 10000) * 10000',
            ], JSON_UNESCAPED_UNICODE),
        ]);

        if ($startedTx) {
            $pdo->commit();
        }
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            try {
                $pdo->rollBack();
            } catch (Throwable $rbErr) {
                // Ignore rollback errors
            }
        }
    }
}

/**
 * Pure PHP Gregorian -> Persian Jalali converter + Asia/Tehran date-time formatter.
 * Works reliably on every cPanel PHP 8 host regardless of ext-intl availability.
 */
function gregorianToJalaliYmd(int $gy, int $gm, int $gd): array {
    $gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    $gy2 = ($gm > 2) ? ($gy + 1) : $gy;
    $days = 355666 + (365 * $gy) + (int)(($gy2 + 3) / 4) - (int)(($gy2 + 99) / 100) + (int)(($gy2 + 399) / 400) + $gd + $gdm[$gm - 1];
    $jy = -1595 + (33 * (int)($days / 12053));
    $days %= 12053;
    $jy += 4 * (int)($days / 1461);
    $days %= 1461;
    if ($days > 365) {
        $jy += (int)(($days - 1) / 365);
        $days = ($days - 1) % 365;
    }
    if ($days < 186) {
        $jm = 1 + (int)($days / 31);
        $jd = 1 + ($days % 31);
    } else {
        $jm = 7 + (int)(($days - 186) / 30);
        $jd = 1 + (($days - 186) % 30);
    }
    return [$jy, $jm, $jd];
}

function toPersianDigitsPhp(string $str): string {
    return str_replace(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'], $str);
}

function formatMysqlTimestampToJalaliTehran(?string $rawTs = null, bool $includeTime = true): string {
    $months = [
        1 => 'فروردین', 2 => 'اردیبهشت', 3 => 'خرداد', 4 => 'تیر',
        5 => 'مرداد', 6 => 'شهریور', 7 => 'مهر', 8 => 'آبان',
        9 => 'آذر', 10 => 'دی', 11 => 'بهمن', 12 => 'اسفند',
    ];
    try {
        $tzTehran = new DateTimeZone('Asia/Tehran');
        $clean = trim((string)($rawTs ?? ''));
        if ($clean === '' || $clean === '0000-00-00 00:00:00') {
            $dt = new DateTimeImmutable('now', $tzTehran);
        } else {
            $dt = (new DateTimeImmutable($clean))->setTimezone($tzTehran);
        }
        [$jy, $jm, $jd] = gregorianToJalaliYmd((int)$dt->format('Y'), (int)$dt->format('n'), (int)$dt->format('j'));
        $monthName = $months[$jm] ?? (string)$jm;
        $datePart = toPersianDigitsPhp((string)$jd) . ' ' . $monthName . ' ' . toPersianDigitsPhp((string)$jy);
        if (!$includeTime) {
            return $datePart;
        }
        $timePart = toPersianDigitsPhp($dt->format('H:i'));
        return $datePart . ' — ساعت ' . $timePart;
    } catch (Throwable $e) {
        return toPersianDigitsPhp(date('Y/m/d H:i'));
    }
}

function isPlaceholderNowLabel(?string $label): bool {
    $t = trim((string)($label ?? ''));
    return $t === '' || $t === 'هم‌اکنون' || $t === 'هم اکنون' || $t === 'لحظاتی پیش';
}

function toEnglishDigitsPhp(string $str): string {
    $persian = ['۰','۱','۲','۳','۴','۵','۶','۷','۸','۹'];
    $arabic  = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
    $english = ['0','1','2','3','4','5','6','7','8','9'];
    return str_replace($arabic, $english, str_replace($persian, $english, $str));
}

function normalizeIranPhonePhp(?string $raw): string {
    $digits = preg_replace('/[^0-9]/', '', toEnglishDigitsPhp((string)($raw ?? '')));
    if ($digits === '') return '';
    if (strpos($digits, '0098') === 0 && strlen($digits) >= 14) {
        $digits = '0' . substr($digits, 4);
    } elseif (strpos($digits, '98') === 0 && strlen($digits) === 12) {
        $digits = '0' . substr($digits, 2);
    } elseif (strlen($digits) === 10 && strpos($digits, '9') === 0) {
        $digits = '0' . $digits;
    }
    return $digits;
}

function normalizeCouponCodePhp(?string $raw): string {
    $clean = trim(toEnglishDigitsPhp((string)($raw ?? '')));
    return function_exists('mb_strtoupper') ? mb_strtoupper($clean, 'UTF-8') : strtoupper($clean);
}

/**
 * Sanitizes a single coupon definition with full usage limits & financial guardrails.
 */
function sanitizeCouponConfigItemPhp(array $c): ?array {
    $normCode = normalizeCouponCodePhp((string)($c['code'] ?? ''));
    if ($normCode === '') {
        return null;
    }
    $pct = max(1, min(90, (int)($c['percent'] ?? 10)));
    $lbl = mb_substr(trim((string)($c['label'] ?? '')), 0, 120);
    if ($lbl === '') {
        $lbl = 'کد تخفیف ' . toPersianDigitsPhp((string)$pct) . ' درصدی ویژه';
    }
    $active = array_key_exists('active', $c) ? (bool)$c['active'] : true;

    $rawMaxTotal = isset($c['maxTotalUses']) && $c['maxTotalUses'] !== '' && $c['maxTotalUses'] !== null
        ? (int)$c['maxTotalUses']
        : 0;
    $maxTotalUses = $rawMaxTotal > 0 ? min(1000000, $rawMaxTotal) : null;

    $rawMaxPerCust = isset($c['maxUsesPerCustomer']) && $c['maxUsesPerCustomer'] !== '' && $c['maxUsesPerCustomer'] !== null
        ? (int)$c['maxUsesPerCustomer']
        : 0;
    $maxUsesPerCustomer = $rawMaxPerCust > 0 ? min(1000, $rawMaxPerCust) : null;

    $rawMinOrder = isset($c['minOrderAmount']) && $c['minOrderAmount'] !== '' && $c['minOrderAmount'] !== null
        ? (int)$c['minOrderAmount']
        : 0;
    $minOrderAmount = $rawMinOrder > 0 ? $rawMinOrder : null;

    $rawMaxDisc = isset($c['maxDiscountAmount']) && $c['maxDiscountAmount'] !== '' && $c['maxDiscountAmount'] !== null
        ? (int)$c['maxDiscountAmount']
        : 0;
    $maxDiscountAmount = $rawMaxDisc > 0 ? $rawMaxDisc : null;

    $rawExp = trim(toEnglishDigitsPhp((string)($c['expiresAt'] ?? '')));
    $expiresAt = preg_match('/^\d{4}-\d{2}-\d{2}$/', $rawExp) ? $rawExp : null;

    return [
        'code'               => $normCode,
        'percent'            => $pct,
        'label'              => $lbl,
        'active'             => $active,
        'maxTotalUses'       => $maxTotalUses,
        'maxUsesPerCustomer' => $maxUsesPerCustomer,
        'minOrderAmount'     => $minOrderAmount,
        'maxDiscountAmount'  => $maxDiscountAmount,
        'expiresAt'          => $expiresAt,
    ];
}

/**
 * Determines whether an order row in MySQL should count toward active coupon usage limits.
 * - Counts paid, pending_receipt_review, awaiting_receipt, pending_cod, pending_cheque_verification
 * - Counts pending_payment ONLY if initiated within the last 15 minutes (active gateway attempt)
 * - Never counts failed, refunded, or receipt_rejected orders
 */
function isOrderCountingTowardCouponUsagePhp(array $row, int $nowTs): bool {
    $ps = strtolower(trim((string)($row['payment_status'] ?? '')));
    if (in_array($ps, ['failed', 'refunded', 'receipt_rejected', 'cancelled'], true)) {
        return false;
    }
    if ($ps === 'pending_payment') {
        $rawCreated = trim((string)($row['created_at'] ?? ''));
        $createdTs = $rawCreated !== '' ? strtotime($rawCreated) : false;
        if ($createdTs === false) {
            return false;
        }
        return ($nowTs - $createdTs) <= 900; // 15-minute active checkout lock
    }
    return true;
}

/**
 * Computes authoritative live usage statistics for all coupons directly from MySQL `orders`.
 */
function computeCouponUsageStatsPdo(PDO $pdo, string $excludeOrderCode = ''): array {
    $stats = [];
    $nowTs = time();
    try {
        $stmt = $pdo->query("
            SELECT order_code, customer_name, phone, coupon_code, discount_amount,
                   total_amount, payment_status, status, created_at, created_at_label
            FROM orders
            WHERE coupon_code IS NOT NULL AND TRIM(coupon_code) != ''
            ORDER BY id DESC
        ");
        $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
    } catch (Throwable $e) {
        return $stats;
    }

    foreach ($rows as $r) {
        $ordCode = trim((string)($r['order_code'] ?? ''));
        if ($excludeOrderCode !== '' && $ordCode === $excludeOrderCode) {
            continue;
        }
        if (!isOrderCountingTowardCouponUsagePhp($r, $nowTs)) {
            continue;
        }
        $code = normalizeCouponCodePhp((string)($r['coupon_code'] ?? ''));
        if ($code === '') {
            continue;
        }
        if (!isset($stats[$code])) {
            $stats[$code] = [
                'usedCount'            => 0,
                'uniqueCustomersCount' => 0,
                'totalDiscountGiven'   => 0,
                'totalSalesGenerated'  => 0,
                'byPhone'              => [],
                'recentUsages'         => [],
            ];
        }
        $normPhone = normalizeIranPhonePhp((string)($r['phone'] ?? ''));
        $stats[$code]['usedCount']++;
        $stats[$code]['totalDiscountGiven'] += max(0, (int)($r['discount_amount'] ?? 0));
        $stats[$code]['totalSalesGenerated'] += max(0, (int)($r['total_amount'] ?? 0));

        if ($normPhone !== '') {
            if (!isset($stats[$code]['byPhone'][$normPhone])) {
                $stats[$code]['byPhone'][$normPhone] = 0;
                $stats[$code]['uniqueCustomersCount']++;
            }
            $stats[$code]['byPhone'][$normPhone]++;
        } else {
            $stats[$code]['uniqueCustomersCount']++;
        }

        if (count($stats[$code]['recentUsages']) < 50) {
            $createdFa = !isPlaceholderNowLabel($r['created_at_label'] ?? null)
                ? (string)$r['created_at_label']
                : formatMysqlTimestampToJalaliTehran((string)($r['created_at'] ?? ''), true);
            $stats[$code]['recentUsages'][] = [
                'orderCode'      => $ordCode,
                'customerName'   => (string)($r['customer_name'] ?? 'خریدار'),
                'customerPhone'  => $normPhone !== '' ? $normPhone : (string)($r['phone'] ?? ''),
                'discountAmount' => max(0, (int)($r['discount_amount'] ?? 0)),
                'total'          => max(0, (int)($r['total_amount'] ?? 0)),
                'paymentStatus'  => (string)($r['payment_status'] ?? 'paid'),
                'createdAt'      => $createdFa,
            ];
        }
    }

    return $stats;
}

/**
 * Single authoritative server-side coupon evaluator used by CartDrawer validation,
 * Zibal/ZarinPal checkout, Card-to-Card checkout, and place_order.
 */
function evaluateCouponForOrderPdo(
    PDO $pdo,
    string $rawCode,
    ?string $rawPhone = null,
    int $subtotalToman = 0,
    string $excludeOrderCode = ''
): array {
    $code = normalizeCouponCodePhp($rawCode);
    if ($code === '') {
        return ['ok' => true, 'valid' => false, 'code' => 'EMPTY_CODE', 'error' => 'لطفاً کد تخفیف را وارد نمایید.', 'discountAmount' => 0];
    }

    $stmt = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'coupons' LIMIT 1");
    $stmt->execute();
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    $coupons = ($row && isset($row['setting_value'])) ? json_decode((string)$row['setting_value'], true) : [];
    if (!is_array($coupons)) {
        $coupons = [];
    }

    $matched = null;
    foreach ($coupons as $c) {
        if (!is_array($c)) continue;
        $cleanC = sanitizeCouponConfigItemPhp($c);
        if ($cleanC && $cleanC['code'] === $code) {
            $matched = $cleanC;
            break;
        }
    }

    if (!$matched) {
        return ['ok' => true, 'valid' => false, 'code' => 'NOT_FOUND', 'error' => 'کد تخفیف واردشده معتبر نیست.', 'discountAmount' => 0];
    }

    if (!$matched['active']) {
        return ['ok' => true, 'valid' => false, 'code' => 'INACTIVE', 'error' => 'این کد تخفیف در حال حاضر توسط مدیریت غیرفعال شده است.', 'discountAmount' => 0];
    }

    if (!empty($matched['expiresAt'])) {
        try {
            $todayTehran = (new DateTimeImmutable('now', new DateTimeZone('Asia/Tehran')))->format('Y-m-d');
            if ($todayTehran > $matched['expiresAt']) {
                return ['ok' => true, 'valid' => false, 'code' => 'EXPIRED', 'error' => 'مهلت استفاده از این کد تخفیف به پایان رسیده است.', 'discountAmount' => 0];
            }
        } catch (Throwable $eDate) {
            // Ignore date error
        }
    }

    if (!empty($matched['minOrderAmount']) && $subtotalToman > 0 && $subtotalToman < (int)$matched['minOrderAmount']) {
        $minFa = toPersianDigitsPhp(number_format((int)$matched['minOrderAmount']));
        return [
            'ok'             => true,
            'valid'          => false,
            'code'           => 'MIN_ORDER_NOT_MET',
            'error'          => "حداقل مبلغ سبد خرید برای استفاده از این کد تخفیف {$minFa} تومان است.",
            'discountAmount' => 0,
        ];
    }

    $allStats = computeCouponUsageStatsPdo($pdo, $excludeOrderCode);
    $cStat = $allStats[$code] ?? [
        'usedCount'            => 0,
        'uniqueCustomersCount' => 0,
        'totalDiscountGiven'   => 0,
        'totalSalesGenerated'  => 0,
        'byPhone'              => [],
    ];
    $usedCount = (int)$cStat['usedCount'];

    if (!empty($matched['maxTotalUses']) && $usedCount >= (int)$matched['maxTotalUses']) {
        $limFa = toPersianDigitsPhp((string)$matched['maxTotalUses']);
        return [
            'ok'             => true,
            'valid'          => false,
            'code'           => 'GLOBAL_LIMIT_REACHED',
            'error'          => "ظرفیت کل استفاده از این کد تخفیف ({$limFa} مرتبه) تکمیل شده است.",
            'discountAmount' => 0,
        ];
    }

    $normPhone = normalizeIranPhonePhp($rawPhone);
    $customerUsed = ($normPhone !== '' && isset($cStat['byPhone'][$normPhone]))
        ? (int)$cStat['byPhone'][$normPhone]
        : 0;

    if (!empty($matched['maxUsesPerCustomer']) && $normPhone !== '' && $customerUsed >= (int)$matched['maxUsesPerCustomer']) {
        $perFa = toPersianDigitsPhp((string)$matched['maxUsesPerCustomer']);
        return [
            'ok'             => true,
            'valid'          => false,
            'code'           => 'CUSTOMER_LIMIT_REACHED',
            'error'          => "شما قبلاً به سقف مجاز ({$perFa} بار برای هر مشتری) از این کد تخفیف استفاده کرده‌اید.",
            'discountAmount' => 0,
        ];
    }

    $discountAmount = 0;
    if ($subtotalToman > 0) {
        $discountAmount = (int)round(($subtotalToman * (int)$matched['percent']) / 100);
        if (!empty($matched['maxDiscountAmount'])) {
            $discountAmount = min($discountAmount, (int)$matched['maxDiscountAmount']);
        }
        $discountAmount = max(0, min($subtotalToman, $discountAmount));
    }

    $remainingTotal = !empty($matched['maxTotalUses'])
        ? max(0, (int)$matched['maxTotalUses'] - $usedCount)
        : null;
    $remainingCustomer = !empty($matched['maxUsesPerCustomer'])
        ? max(0, (int)$matched['maxUsesPerCustomer'] - $customerUsed)
        : null;

    return [
        'ok'                    => true,
        'valid'                 => true,
        'coupon'                => $matched,
        'discountAmount'        => $discountAmount,
        'usedCount'             => $usedCount,
        'remainingTotalUses'    => $remainingTotal,
        'remainingCustomerUses' => $remainingCustomer,
    ];
}

/**
 * Generates a URL-safe unique slug for a product.
 */
function buildProductUniqueSlug(string $id, string $sku, string $title): string {
    $cleanId = preg_replace('/[^a-zA-Z0-9_-]/', '-', strtolower(trim($id)));
    $cleanSku = preg_replace('/[^a-zA-Z0-9_-]/', '-', strtolower(trim($sku)));
    $base = $cleanSku !== '' ? ($cleanId . '-' . $cleanSku) : $cleanId;
    return substr($base ?: ('prod-' . md5($title)), 0, 180);
}

/**
 * Idempotently imports JSON store data (`varvasayel_store_db.json`) into normalized MySQL PDO tables.
 */
/**
 * Loads legacy JSON store state from storage/varvasayel_store_db.json if present.
 */
function loadVarvasayelLegacyJsonState(): array {
    $jsonFile = __DIR__ . "/storage/varvasayel_store_db.json";
    if (!is_file($jsonFile)) {
        return [];
    }
    $raw = @file_get_contents($jsonFile);
    if (!is_string($raw) || trim($raw) === "") {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function runIdempotentJsonToMysqlMigration(PDO $pdo, string $driver, array $jsonState): array {
    ensureVarvasayelNormalizedSchema($pdo, $driver);

    if (!isset($jsonState["products"]) && isset($jsonState["db"])) {
        $jsonState = loadVarvasayelLegacyJsonState();
    }

    $products = isset($jsonState['products']) && is_array($jsonState['products']) ? $jsonState['products'] : [];
    $orders = isset($jsonState['orders']) && is_array($jsonState['orders']) ? $jsonState['orders'] : [];

    $migratedProducts = 0;
    $migratedOrders = 0;
    $migratedItems = 0;
    $migratedSettings = 0;

    $pdo->beginTransaction();
    try {
        // 1. Idempotent Products Upsert (with server-side Smart Pricing Engine auto-calculation)
        if ($driver === 'mysql') {
            $prodStmt = $pdo->prepare("
                INSERT INTO `products` (
                    `id`, `sku`, `slug`, `title`, `english_subtitle`, `category`, `subcategory`,
                    `brand`, `short_description`, `description`, `image_url`, `images_json`,
                    `source_url`, `source_price`, `pending_source_price`, `cash_margin_percent`, `round_step`,
                    `final_price`, `compare_at_price`, `stock_qty`, `in_stock`, `featured`,
                    `warranty`, `variants_json`, `specs_json`, `auto_sync`, `needs_review`
                ) VALUES (
                    :id, :sku, :slug, :title, :english_subtitle, :category, :subcategory,
                    :brand, :short_description, :description, :image_url, :images_json,
                    :source_url, :source_price, :pending_source_price, :cash_margin_percent, :round_step,
                    :final_price, :compare_at_price, :stock_qty, :in_stock, :featured,
                    :warranty, :variants_json, :specs_json, :auto_sync, :needs_review
                )
                ON DUPLICATE KEY UPDATE
                    `sku` = VALUES(`sku`),
                    `title` = VALUES(`title`),
                    `english_subtitle` = VALUES(`english_subtitle`),
                    `category` = VALUES(`category`),
                    `subcategory` = VALUES(`subcategory`),
                    `brand` = VALUES(`brand`),
                    `short_description` = VALUES(`short_description`),
                    `description` = VALUES(`description`),
                    `image_url` = VALUES(`image_url`),
                    `images_json` = VALUES(`images_json`),
                    `source_url` = VALUES(`source_url`),
                    `source_price` = VALUES(`source_price`),
                    `pending_source_price` = VALUES(`pending_source_price`),
                    `cash_margin_percent` = VALUES(`cash_margin_percent`),
                    `round_step` = VALUES(`round_step`),
                    `final_price` = VALUES(`final_price`),
                    `compare_at_price` = VALUES(`compare_at_price`),
                    `stock_qty` = VALUES(`stock_qty`),
                    `in_stock` = VALUES(`in_stock`),
                    `featured` = VALUES(`featured`),
                    `warranty` = VALUES(`warranty`),
                    `variants_json` = VALUES(`variants_json`),
                    `specs_json` = VALUES(`specs_json`),
                    `auto_sync` = VALUES(`auto_sync`),
                    `needs_review` = VALUES(`needs_review`)
            ");
        } else {
            $prodStmt = $pdo->prepare("
                INSERT INTO products (
                    id, sku, slug, title, english_subtitle, category, subcategory,
                    brand, short_description, description, image_url, images_json,
                    source_url, source_price, pending_source_price, cash_margin_percent, round_step,
                    final_price, compare_at_price, stock_qty, in_stock, featured,
                    warranty, variants_json, specs_json, auto_sync, needs_review
                ) VALUES (
                    :id, :sku, :slug, :title, :english_subtitle, :category, :subcategory,
                    :brand, :short_description, :description, :image_url, :images_json,
                    :source_url, :source_price, :pending_source_price, :cash_margin_percent, :round_step,
                    :final_price, :compare_at_price, :stock_qty, :in_stock, :featured,
                    :warranty, :variants_json, :specs_json, :auto_sync, :needs_review
                )
                ON CONFLICT(id) DO UPDATE SET
                    sku = excluded.sku,
                    title = excluded.title,
                    english_subtitle = excluded.english_subtitle,
                    category = excluded.category,
                    subcategory = excluded.subcategory,
                    brand = excluded.brand,
                    short_description = excluded.short_description,
                    description = excluded.description,
                    image_url = excluded.image_url,
                    images_json = excluded.images_json,
                    source_url = excluded.source_url,
                    source_price = excluded.source_price,
                    pending_source_price = excluded.pending_source_price,
                    cash_margin_percent = excluded.cash_margin_percent,
                    round_step = excluded.round_step,
                    final_price = excluded.final_price,
                    compare_at_price = excluded.compare_at_price,
                    stock_qty = excluded.stock_qty,
                    in_stock = excluded.in_stock,
                    featured = excluded.featured,
                    warranty = excluded.warranty,
                    variants_json = excluded.variants_json,
                    specs_json = excluded.specs_json,
                    auto_sync = excluded.auto_sync,
                    needs_review = excluded.needs_review
            ");
        }

        foreach ($products as $p) {
            if (!is_array($p) || empty($p['id'])) continue;
            $pid = trim((string)$p['id']);
            $sku = trim((string)($p['sku'] ?? ''));
            $title = trim((string)($p['title'] ?? ''));
            $rawIncomingPrice = max(0, (int)($p['price'] ?? $p['final_price'] ?? 0));

            $cashMarginPercent = isset($p['cashMarginPercent'])
                ? (float)$p['cashMarginPercent']
                : (isset($p['cash_margin_percent']) ? (float)$p['cash_margin_percent'] : 40.00);
            $roundStep = max(100, (int)($p['roundStep'] ?? $p['round_step'] ?? 10000));

            $rawSourceUrl = trim((string)($p['sourceUrl'] ?? $p['source_url'] ?? ''));
            $normalizedSourceLower = strtolower(rtrim($rawSourceUrl, '/'));
            $hasRealSupplierUrl = (
                $rawSourceUrl !== ''
                && preg_match('/^https?:\/\/[^\/]+\/.+/i', $rawSourceUrl) === 1
                && $normalizedSourceLower !== 'https://mihanstore.net'
                && $normalizedSourceLower !== 'http://mihanstore.net'
                && $normalizedSourceLower !== 'https://www.mihanstore.net'
                && $normalizedSourceLower !== 'http://www.mihanstore.net'
            );

            $autoSyncVal = array_key_exists('autoSync', $p)
                ? ((int)(bool)$p['autoSync'])
                : (array_key_exists('auto_sync', $p) ? ((int)(bool)$p['auto_sync']) : ($hasRealSupplierUrl ? 1 : 0));

            // Strict isolation: standalone products (autoSync=0 or empty/root URL) NEVER get fabricated MihanStore links
            if (!$hasRealSupplierUrl) {
                $autoSyncVal = 0;
                $cleanSourceUrl = '';
            } else {
                $cleanSourceUrl = $rawSourceUrl;
            }

            $explicitSourcePrice = isset($p['sourcePrice'])
                ? (int)$p['sourcePrice']
                : (isset($p['source_price']) ? (int)$p['source_price'] : 0);

            if ($autoSyncVal === 1 && $explicitSourcePrice > 0 && !empty($p['recalculateFromSource'])) {
                $sourcePrice = $explicitSourcePrice;
                $finalPrice = (int)(ceil(($sourcePrice * (1.0 + ($cashMarginPercent / 100.0))) / $roundStep) * $roundStep);
            } elseif ($autoSyncVal === 1 && $explicitSourcePrice > 0 && $rawIncomingPrice <= 0) {
                $sourcePrice = $explicitSourcePrice;
                $finalPrice = (int)(ceil(($sourcePrice * (1.0 + ($cashMarginPercent / 100.0))) / $roundStep) * $roundStep);
            } else {
                $finalPrice = $rawIncomingPrice;
                $sourcePrice = $explicitSourcePrice > 0
                    ? $explicitSourcePrice
                    : ($autoSyncVal === 1
                        ? (int)(round(($finalPrice / (1.0 + ($cashMarginPercent / 100.0))) / 1000) * 1000)
                        : 0);
            }

            $pendingSourcePrice = array_key_exists('pendingSourcePrice', $p)
                ? ($p['pendingSourcePrice'] !== null ? (int)$p['pendingSourcePrice'] : null)
                : (array_key_exists('pending_source_price', $p) && $p['pending_source_price'] !== null ? (int)$p['pending_source_price'] : null);

            $stockQty = max(0, (int)($p['stock'] ?? $p['stock_qty'] ?? 0));
            $imageUrl = (string)($p['image'] ?? $p['image_url'] ?? '');
            $imagesArr = isset($p['images']) && is_array($p['images']) && count($p['images']) > 0
                ? array_values(array_filter(array_map(fn($u) => trim((string)$u), $p['images'])))
                : ($imageUrl !== '' ? [$imageUrl] : []);

            $needsReviewVal = $autoSyncVal === 0
                ? 0
                : (array_key_exists('needsReview', $p)
                    ? ((int)(bool)$p['needsReview'])
                    : (!empty($p['needs_review']) ? 1 : 0));

            $slug = buildProductUniqueSlug($pid, $sku, $title);
            $prodStmt->execute([
                ':id'                   => $pid,
                ':sku'                  => $sku,
                ':slug'                 => $slug,
                ':title'                => $title,
                ':english_subtitle'     => (string)($p['englishSubtitle'] ?? ''),
                ':category'             => (string)($p['category'] ?? 'home_living'),
                ':subcategory'          => (string)($p['subcategory'] ?? ''),
                ':brand'                => (string)($p['brand'] ?? 'Varvasayel Original'),
                ':short_description'    => (string)($p['shortDescription'] ?? ''),
                ':description'          => (string)($p['description'] ?? ''),
                ':image_url'            => $imageUrl,
                ':images_json'          => json_encode($imagesArr, JSON_UNESCAPED_UNICODE),
                ':source_url'           => $cleanSourceUrl,
                ':source_price'         => $sourcePrice,
                ':pending_source_price' => $autoSyncVal === 0 ? null : $pendingSourcePrice,
                ':cash_margin_percent'  => $cashMarginPercent,
                ':round_step'           => $roundStep,
                ':final_price'          => $finalPrice,
                ':compare_at_price'     => !empty($p['compareAtPrice']) ? (int)$p['compareAtPrice'] : null,
                ':stock_qty'            => $stockQty,
                ':in_stock'             => $stockQty > 0 ? 1 : 0,
                ':featured'             => !empty($p['featured']) ? 1 : 0,
                ':warranty'             => (string)($p['warranty'] ?? 'گارانتی اصالت و سلامت فیزیکی وروسایل'),
                ':variants_json'        => json_encode($p['variants'] ?? [], JSON_UNESCAPED_UNICODE),
                ':specs_json'           => json_encode($p['specs'] ?? [], JSON_UNESCAPED_UNICODE),
                ':auto_sync'            => $autoSyncVal,
                ':needs_review'         => $needsReviewVal,
            ]);
            $migratedProducts++;
        }

        // 2. Idempotent Orders, Order Items & Transactions Upsert
        $checkOrderStmt = $pdo->prepare("SELECT id FROM orders WHERE order_code = :order_code LIMIT 1");
        $insertOrderStmt = $pdo->prepare("
            INSERT INTO orders (
                order_code, customer_name, phone, city, address, postal_code,
                shipping_method, payment_type, payment_method_raw, payment_status,
                payment_gateway, coupon_code, discount_amount, subtotal,
                shipping_cost, total_amount, status, tracking_code, created_at_label
            ) VALUES (
                :order_code, :customer_name, :phone, :city, :address, :postal_code,
                :shipping_method, :payment_type, :payment_method_raw, :payment_status,
                :payment_gateway, :coupon_code, :discount_amount, :subtotal,
                :shipping_cost, :total_amount, :status, :tracking_code, :created_at_label
            )
        ");
        $insertItemStmt = $pdo->prepare("
            INSERT INTO order_items (
                order_id, product_id, product_title, variant_name, unit_price, quantity, image_url
            ) VALUES (
                :order_id, :product_id, :product_title, :variant_name, :unit_price, :quantity, :image_url
            )
        ");
        $insertTxStmt = $pdo->prepare("
            INSERT INTO transactions (
                order_id, gateway, authority, ref_id, amount, status, raw_response
            ) VALUES (
                :order_id, :gateway, :authority, :ref_id, :amount, :status, :raw_response
            )
        ");

        foreach ($orders as $ord) {
            if (!is_array($ord)) continue;
            $orderCode = trim((string)($ord['trackingCode'] ?? $ord['order_code'] ?? ''));
            if ($orderCode === '') continue;

            $checkOrderStmt->execute([':order_code' => $orderCode]);
            $existingRow = $checkOrderStmt->fetch();
            if ($existingRow) {
                continue; // Idempotent: skip already migrated order
            }

            $rawPayMethod = (string)($ord['paymentMethod'] ?? 'online');
            $paymentType = $rawPayMethod === 'snapppay'
                ? 'bnpl'
                : ($rawPayMethod === 'installment' ? 'installment' : 'cash');

            $insertOrderStmt->execute([
                ':order_code'         => $orderCode,
                ':customer_name'      => (string)($ord['customerName'] ?? ''),
                ':phone'              => normalizeIranPhonePhp((string)($ord['customerPhone'] ?? $ord['phone'] ?? '')),
                ':city'               => (string)($ord['city'] ?? ''),
                ':address'            => (string)($ord['address'] ?? ''),
                ':postal_code'        => (string)($ord['postalCode'] ?? ''),
                ':shipping_method'    => (string)($ord['shippingMethod'] ?? 'pishtaz'),
                ':payment_type'       => $paymentType,
                ':payment_method_raw' => $rawPayMethod,
                ':payment_status'     => (string)($ord['paymentStatus'] ?? 'paid'),
                ':payment_gateway'    => (string)($ord['paymentGateway'] ?? 'zibal'),
                ':coupon_code'        => !empty($ord['couponCode']) ? (string)$ord['couponCode'] : null,
                ':discount_amount'    => max(0, (int)($ord['discountAmount'] ?? 0)),
                ':subtotal'           => max(0, (int)($ord['subtotal'] ?? 0)),
                ':shipping_cost'      => max(0, (int)($ord['shippingCost'] ?? 0)),
                ':total_amount'       => max(0, (int)($ord['total'] ?? 0)),
                ':status'             => (string)($ord['status'] ?? 'pending'),
                ':tracking_code'      => $orderCode,
                ':created_at_label'   => (string)($ord['createdAt'] ?? 'هم‌اکنون'),
            ]);

            $orderId = (int)$pdo->lastInsertId();
            $migratedOrders++;

            $items = isset($ord['items']) && is_array($ord['items']) ? $ord['items'] : [];
            foreach ($items as $it) {
                if (!is_array($it)) continue;
                $insertItemStmt->execute([
                    ':order_id'      => $orderId,
                    ':product_id'    => (string)($it['productId'] ?? ''),
                    ':product_title' => (string)($it['title'] ?? ''),
                    ':variant_name'  => (string)($it['variantName'] ?? 'نسخه اصلی'),
                    ':unit_price'    => max(0, (int)($it['unitPrice'] ?? 0)),
                    ':quantity'      => max(1, (int)($it['quantity'] ?? 1)),
                    ':image_url'     => (string)($it['image'] ?? ''),
                ]);
                $migratedItems++;
            }

            $authority = trim((string)($ord['paymentAuthority'] ?? ''));
            if ($authority !== '') {
                try {
                    $insertTxStmt->execute([
                        ':order_id'     => $orderId,
                        ':gateway'      => (string)($ord['paymentGateway'] ?? 'zibal'),
                        ':authority'    => $authority,
                        ':ref_id'       => (string)($ord['paymentRefId'] ?? ''),
                        ':amount'       => max(0, (int)($ord['total'] ?? 0)) * 10,
                        ':status'       => ($ord['paymentStatus'] ?? '') === 'paid' ? 'verified' : 'pending',
                        ':raw_response' => json_encode(['migratedFromJson' => true], JSON_UNESCAPED_UNICODE),
                    ]);
                } catch (Throwable $ignoreDuplicateTx) {
                }
            }
        }

        // 3. Idempotent Settings Upsert (config, gatewayConfig, categories, coupons, tickets, reviews, questions, registeredAccounts)
        $settingsKeys = [
            'config',
            'gatewayConfig',
            'categories',
            'coupons',
            'tickets',
            'reviews',
            'questions',
            'registeredAccounts',
        ];
        if ($driver === 'mysql') {
            $settingStmt = $pdo->prepare("
                INSERT INTO `settings` (`setting_key`, `setting_value`)
                VALUES (:k, :v)
                ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`)
            ");
        } else {
            $settingStmt = $pdo->prepare("
                INSERT INTO settings (setting_key, setting_value)
                VALUES (:k, :v)
                ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value
            ");
        }

        foreach ($settingsKeys as $sKey) {
            if (array_key_exists($sKey, $jsonState)) {
                $settingStmt->execute([
                    ':k' => $sKey,
                    ':v' => json_encode($jsonState[$sKey], JSON_UNESCAPED_UNICODE),
                ]);
                $migratedSettings++;
            }
        }

        // 4. Ensure default SuperAdmin exists in `admin_users` table ONLY if explicitly provided in config
        $checkAdminStmt = $pdo->prepare("SELECT id FROM admin_users WHERE username = :u LIMIT 1");
        $checkAdminStmt->execute([':u' => 'admin']);
        if (!$checkAdminStmt->fetch()) {
            $cfgForAdmin = loadVarvasayelAppConfig();
            $initPass = trim((string)($cfgForAdmin['security']['ADMIN_INITIAL_PASSWORD'] ?? $cfgForAdmin['security']['ADMIN_DEFAULT_PASSWORD'] ?? ''));
            $initPin = trim((string)($cfgForAdmin['security']['ADMIN_DEFAULT_PIN'] ?? '0000')) ?: '0000';
            if ($initPass !== '') {
                $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT;
                $defaultCompositeHash = password_hash('vrv_pepper_v5:admin:' . $initPass . ':' . $initPin, $algo);
                $insAdmin = $pdo->prepare("
                    INSERT INTO admin_users (username, password_hash, role)
                    VALUES (:u, :h, 'superadmin')
                ");
                $insAdmin->execute([
                    ':u' => 'admin',
                    ':h' => $defaultCompositeHash,
                ]);
            }
        }

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }

    return [
        'ok'               => true,
        'driver'           => $driver,
        'migratedProducts' => $migratedProducts,
        'migratedOrders'   => $migratedOrders,
        'migratedItems'    => $migratedItems,
        'migratedSettings' => $migratedSettings,
        'timestamp'        => date('c'),
    ];
}

// ============================================================================
// Direct HTTP / CLI Execution Handler (Protected by CRON_SECRET_KEY)
// ============================================================================
if (realpath($_SERVER['SCRIPT_FILENAME'] ?? '') === __FILE__) {
    $appConfig = loadVarvasayelAppConfig();
    $expectedSecret = trim((string)($appConfig['security']['CRON_SECRET_KEY'] ?? ''));

    $providedSecret = trim((string)(
        $_SERVER['HTTP_X_CRON_SECRET']
        ?? $_GET['secret']
        ?? $_POST['secret']
        ?? ''
    ));
    if ($providedSecret === '') {
        $authHeader = (string)($_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
        if (stripos($authHeader, 'Bearer ') === 0) {
            $providedSecret = trim(substr($authHeader, 7));
        }
    }

    $isCli = (PHP_SAPI === 'cli');
    if (!$isCli && ($expectedSecret === '' || $providedSecret === '' || !hash_equals($expectedSecret, $providedSecret))) {
        http_response_code(403);
        echo json_encode([
            'ok'    => false,
            'code'  => 'FORBIDDEN_MIGRATION_KEY',
            'error' => 'دسترسی غیرمجاز: اجرای اسکریپت مهاجرت دیتابیس نیازمند کلید امنیتی CRON_SECRET_KEY معتبر است.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {
        $conn = connectVarvasayelPdo($appConfig);
        /** @var PDO $pdo */
        $pdo = $conn['pdo'];
        $driver = (string)$conn['driver'];

        // Locate existing JSON store file
        $parentDir = @dirname(__DIR__, 2);
        $candidatePaths = [
            ($parentDir ? $parentDir . '/.varvasayel_private_data/varvasayel_store_db.json' : ''),
            __DIR__ . '/storage/varvasayel_store_db.json',
            __DIR__ . '/storage/store_data.json',
        ];

        $sourceJsonFile = null;
        $jsonState = [];
        foreach ($candidatePaths as $path) {
            if ($path !== '' && file_exists($path)) {
                $raw = @file_get_contents($path);
                $dec = $raw ? json_decode($raw, true) : null;
                if (is_array($dec)) {
                    $sourceJsonFile = $path;
                    $jsonState = $dec;
                    break;
                }
            }
        }

        $result = runIdempotentJsonToMysqlMigration($pdo, $driver, $jsonState);
        $result['sourceJsonFound'] = $sourceJsonFile !== null;
        $result['database'] = $conn['database'];
        echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    } catch (Throwable $err) {
        http_response_code(500);
        echo json_encode([
            'ok'    => false,
            'error' => 'خطا در مهاجرت داده‌ها به دیتابیس MySQL PDO: ' . $err->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
    }
    exit;
}
