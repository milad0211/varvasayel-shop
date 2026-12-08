<?php
/**
 * Varvasayel (varvasayel.ir) — Cloudflare Fallback Synchronization Webhook
 *
 * کاربرد:
 * در صورتی که آی‌پی هاست اشتراکی سی‌پنل هنگام اسکرپ مستقیم `mihanstore.net` توسط فایروال Cloudflare
 * محدود شود، اسکریپت `scripts/external-sync.mjs` از طریق GitHub Actions (`.github/workflows/daily-sync.yml`)
 * اجرا شده و لیست کالاهای نیازمند همگام‌سازی را دریافت و نتیجه قیمت و موجودی را به صورت امضاشده
 * با `CRON_SECRET_KEY` به این وب‌هوک ارسال می‌نماید.
 *
 * اکشن‌ها:
 * ۱. `GET /api/sync_webhook.php?action=list_targets` (محافظت‌شده با `CRON_SECRET_KEY`):
 *    دریافت لیست کالاهایی که `auto_sync = 1` و دارای `source_url` هستند.
 * ۲. `POST /api/sync_webhook.php?action=apply_updates` (محافظت‌شده با `CRON_SECRET_KEY` و امضای اختیاری HMAC-SHA256):
 *    دریافت آرایه `updates` شامل قیمت/موجودی یا HTML خام صفحه و اعمال دقیق گاردریل‌های مالی
 *    (محافظ نوسان ±۲۵٪، عدم صفر کردن قیمت در خطا، صفر کردن موجودی در اتمام کالا، ثبت در `sync_logs` و ارسال پیام تلگرام).
 */

declare(strict_types=1);

require_once __DIR__ . '/sync_mihanstore.php';

/**
 * Verifies CRON_SECRET_KEY and optional X-Webhook-Signature (HMAC-SHA256) on incoming webhook requests.
 */
function verifySyncWebhookAuth(array $appConfig, string $rawBody): bool
{
    $expectedSecrets = resolveAcceptedCronSecrets($appConfig);
    if (empty($expectedSecrets)) {
        return false;
    }

    // 1. Check HMAC-SHA256 signature if provided via X-Webhook-Signature
    $hmacHeader = trim((string)($_SERVER['HTTP_X_WEBHOOK_SIGNATURE'] ?? ''));
    if ($hmacHeader !== '' && $rawBody !== '') {
        $cleanProvided = preg_replace('/^sha256=/i', '', $hmacHeader) ?? $hmacHeader;
        foreach ($expectedSecrets as $secret) {
            $computed = hash_hmac('sha256', $rawBody, $secret);
            if (hash_equals($computed, $cleanProvided)) {
                return true;
            }
        }
    }

    // 2. Check X-Cron-Secret header, Authorization: Bearer <CRON_SECRET_KEY>, or query/body secret
    return verifyCronOrCliAuthorization($appConfig);
}

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'sync_webhook.php') {
    $appConfig = loadVarvasayelAppConfig();
    $rawBody = (string)file_get_contents('php://input');

    if (!verifySyncWebhookAuth($appConfig, $rawBody)) {
        http_response_code(403);
        echo json_encode([
            'ok' => false,
            'error' => 'دسترسی غیرمجاز به وب‌هوک همگام‌سازی: کلید CRON_SECRET_KEY یا امضای HMAC معتبر نیست.',
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    try {
        $conn = connectVarvasayelPdo($appConfig);
        /** @var PDO $pdo */
        $pdo = $conn['pdo'];
        $driver = (string)$conn['driver'];
        ensureVarvasayelNormalizedSchema($pdo, $driver);

        $countCheck = (int)$pdo->query("SELECT COUNT(*) FROM products")->fetchColumn();
        if ($countCheck === 0) {
            runIdempotentJsonToMysqlMigration($pdo, $driver, loadVarvasayelLegacyJsonState());
        }

        $action = trim((string)($_GET['action'] ?? ''));
        if ($action === '' && $_SERVER['REQUEST_METHOD'] === 'GET') {
            $action = 'list_targets';
        } elseif ($action === '') {
            $action = 'apply_updates';
        }

        // ACTION 1: Return list of products with auto_sync = 1 and non-empty source_url
        if ($action === 'list_targets') {
            $stmt = $pdo->query("
                SELECT id, sku, slug, title, source_url, source_price, cash_margin_percent, round_step, final_price, stock_qty, in_stock
                FROM products
                WHERE auto_sync = 1
                  AND source_url IS NOT NULL
                  AND TRIM(source_url) != ''
                ORDER BY id ASC
            ");
            $targets = $stmt ? $stmt->fetchAll() : [];

            echo json_encode([
                'ok' => true,
                'count' => count($targets),
                'products' => $targets,
                'parser_config' => MihanStoreParser::PARSER_CONFIG,
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        // ACTION 2: Receive external sync results & apply strict financial guardrails inside a MySQL transaction
        $payload = json_decode($rawBody, true);
        if (!is_array($payload) || empty($payload['updates']) || !is_array($payload['updates'])) {
            http_response_code(400);
            echo json_encode([
                'ok' => false,
                'error' => 'ساختار JSON ارسالی به وب‌هوک نامعتبر است (فیلد آرایه‌ای updates الزامی است).',
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }

        $updates = $payload['updates'];
        $checkedCount = 0;
        $updatedCount = 0;
        $outOfStockCount = 0;
        $flaggedCount = 0;
        $errorCount = 0;
        $details = [];

        $findStmt = $pdo->prepare("
            SELECT id, sku, slug, title, source_url, source_price, pending_source_price,
                   cash_margin_percent, round_step, final_price, stock_qty, in_stock,
                   auto_sync, needs_review
            FROM products
            WHERE id = :id OR source_url = :source_url
            LIMIT 1
        ");

        $pdo->beginTransaction();
        try {
            foreach ($updates as $item) {
                if (!is_array($item)) {
                    continue;
                }
                $prodId = trim((string)($item['id'] ?? $item['product_id'] ?? ''));
                $sourceUrl = trim((string)($item['source_url'] ?? ''));
                if ($prodId === '' && $sourceUrl === '') {
                    continue;
                }

                $findStmt->execute([
                    ':id' => $prodId,
                    ':source_url' => $sourceUrl,
                ]);
                $productRow = $findStmt->fetch();
                $isForced = !empty($item['force_update']);
                if (!$productRow || (!$isForced && (int)($productRow['auto_sync'] ?? 1) !== 1)) {
                    continue;
                }

                $checkedCount++;

                // If authorized admin/cron sends a forced update with explicit price/url/stock
                if ($isForced) {
                    $newPrice = (int)($item['final_price'] ?? $item['price'] ?? 0);
                    $newSourcePrice = (int)($item['source_price'] ?? $item['price_toman'] ?? $productRow['source_price']);
                    $newStock = (int)($item['stock_qty'] ?? $item['stock'] ?? 14);
                    $newInStock = isset($item['in_stock']) ? ((int)$item['in_stock'] ? 1 : 0) : 1;
                    $newSourceUrl = trim((string)($item['source_url'] ?? $productRow['source_url']));
                    $newTitle = !empty($item['title']) ? trim((string)$item['title']) : (string)$productRow['title'];
                    $newAutoSync = isset($item['auto_sync']) ? ((int)$item['auto_sync'] ? 1 : 0) : (int)$productRow['auto_sync'];

                    $updForce = $pdo->prepare("
                        UPDATE products
                        SET title = :title,
                            source_url = :source_url,
                            source_price = :source_price,
                            pending_source_price = NULL,
                            final_price = :final_price,
                            stock_qty = :stock_qty,
                            in_stock = :in_stock,
                            auto_sync = :auto_sync,
                            needs_review = 0,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = :id
                    ");
                    $updForce->execute([
                        ':title'        => $newTitle,
                        ':source_url'   => $newSourceUrl,
                        ':source_price' => $newSourcePrice,
                        ':final_price'  => $newPrice > 0 ? $newPrice : (int)$productRow['final_price'],
                        ':stock_qty'    => $newStock,
                        ':in_stock'     => $newInStock,
                        ':auto_sync'    => $newAutoSync,
                        ':id'           => $productRow['id'],
                    ]);
                    $updatedCount++;
                    $details[] = [
                        'status'           => 'force_updated',
                        'product_id'       => (string)$productRow['id'],
                        'title'            => (string)$productRow['title'],
                        'message'          => 'مشخصات، لینک تأمین‌کننده، قیمت و موجودی کالا توسط مدیر با موفقیت به‌روزرسانی شد.',
                        'old_source_price' => (int)$productRow['source_price'],
                        'new_source_price' => $newSourcePrice,
                        'old_final_price'  => (int)$productRow['final_price'],
                        'new_final_price'  => $newPrice,
                        'in_stock'         => $newInStock,
                    ];
                    continue;
                }

                // Support either raw HTML passed from runner OR pre-parsed price_toman/in_stock
                if (!empty($item['raw_html']) && is_string($item['raw_html'])) {
                    $parsed = MihanStoreParser::parseProductHtml($item['raw_html']);
                    $detectedPrice = (int)$parsed['price_toman'];
                    $detectedInStock = (bool)$parsed['in_stock'];
                    $parseOk = (bool)$parsed['ok'];
                    $parseErr = (string)($parsed['error'] ?? '');
                    $detectedTitle = (string)($parsed['detected_title'] ?? '');
                } else {
                    $rawPriceVal = $item['price_toman'] ?? $item['source_price'] ?? 0;
                    $detectedPrice = is_string($rawPriceVal)
                        ? MihanStoreParser::normalizePersianDigitsToInt($rawPriceVal)
                        : (int)$rawPriceVal;
                    $detectedInStock = isset($item['in_stock']) ? (bool)$item['in_stock'] : true;
                    $parseOk = isset($item['ok'])
                        ? (bool)$item['ok']
                        : (!$detectedInStock || $detectedPrice >= MihanStoreParser::PARSER_CONFIG['min_valid_toman']);
                    $parseErr = trim((string)($item['error'] ?? ''));
                    $detectedTitle = (string)($item['detected_title'] ?? $item['title'] ?? '');
                }

                $resItem = applyProductSyncWithFinancialGuardrails(
                    $pdo,
                    $productRow,
                    $detectedPrice,
                    $detectedInStock,
                    $parseOk,
                    $parseErr,
                    $detectedTitle
                );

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
            $pdo->commit();
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $txErr;
        }

        $triggerSource = trim((string)($payload['source'] ?? 'github_actions_webhook'));
        $logId = recordSyncLogAndSendTelegramAlert(
            $pdo,
            $appConfig,
            $checkedCount,
            $updatedCount,
            $outOfStockCount,
            $flaggedCount,
            $errorCount,
            $details,
            $triggerSource
        );

        echo json_encode([
            'ok' => true,
            'log_id' => $logId,
            'trigger_mode' => $triggerSource,
            'summary' => [
                'checked_count' => $checkedCount,
                'updated_count' => $updatedCount,
                'out_of_stock_count' => $outOfStockCount,
                'flagged_count' => $flaggedCount,
                'error_count' => $errorCount,
            ],
            'details' => $details,
            'ran_at' => date('c'),
        ], JSON_UNESCAPED_UNICODE);
    } catch (Throwable $e) {
        http_response_code(500);
        echo json_encode([
            'ok' => false,
            'error' => 'خطا در پردازش وب‌هوک همگام‌سازی: ' . $e->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
    }
}
