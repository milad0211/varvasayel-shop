<?php
/**
 * Varvasayel (varvasayel.ir) — Production SMS Service Dispatcher v5.4 (SMS.ir Fast Send Ready)
 * Pre-configured for Varvasayel's 3 approved SMS.ir Verify templates:
 *   - OTP (ورود وروسایل):            368274
 *   - Order Confirmation (ثبت سفارش): 169959
 *   - Shipping Tracking (ارسال مرسوله): 316905
 * Also supports Kavenegar and Melipayamak if configured in api/config.php.
 *
 * Security & Reliability Guarantees:
 * - Fail-closed on OTP delivery: never claims success if SMS is disabled or API key is missing.
 * - Normalizes Persian/Arabic digits and +98/0098/98/9 prefixes strictly to 09xxxxxxxxx.
 * - Case-resilient SMS.ir parameter delivery with automatic single-param retry on status 114/115/116/117.
 * - Never leaks API keys or raw credentials in returned error payloads.
 */
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'sms_service.php') {
    http_response_code(403);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => 'Direct access forbidden']);
    exit;
}

class VarvasayelSmsService
{
    public const DEFAULT_SMSIR_OTP_TEMPLATE_ID      = 368274; // ورود وروسایل (OTP)
    public const DEFAULT_SMSIR_ORDER_TEMPLATE_ID    = 169959; // ثبت سفارش وروسایل (ثبت سفارش)
    public const DEFAULT_SMSIR_SHIPPING_TEMPLATE_ID = 316905; // ارسال مرسوله وروسایل (کد رهگیری پستی)
    public const DEFAULT_SMSIR_STATUS_TEMPLATE_ID   = 474098; // وضعیت سفارش وروسایل (تغییر وضعیت)

    private array $config;

    public function __construct(array $appConfig, ?PDO $pdo = null)
    {
        $baseCfg = is_array($appConfig['sms'] ?? null) ? $appConfig['sms'] : [];
        $merged = $baseCfg;

        // Layer 2: Dedicated gitignored runtime secrets file generated safely by CI/CD (api/sms_secrets.php)
        $secretsFile = __DIR__ . '/sms_secrets.php';
        if (is_file($secretsFile)) {
            $loaded = @include $secretsFile;
            if (is_array($loaded) && !empty($loaded['api_key'])) {
                $baseKey = trim((string)($merged['api_key'] ?? ''));
                if ($baseKey === '' || empty($merged['enabled'])) {
                    $merged = array_merge($merged, $loaded);
                }
            }
        }

        // Layer 3: Environment variables (VRV_SMS_API_KEY or SMS_IR_API_KEY)
        if (trim((string)($merged['api_key'] ?? '')) === '' || (array_key_exists('enabled', $merged) && !$merged['enabled'])) {
            $envKey = trim((string)(getenv('VRV_SMS_API_KEY') ?: getenv('SMS_IR_API_KEY') ?: ''));
            if ($envKey !== '') {
                $merged['enabled'] = true;
                $merged['provider'] = trim((string)($merged['provider'] ?? '')) ?: 'smsir';
                $merged['api_key'] = $envKey;
            }
        }

        // Layer 4: MySQL `settings` table (`sms_config`) managed by authenticated admin
        // Always merge non-empty admin overrides (status_template_id, sender, template IDs) without wiping GitHub-Secret api_key
        if ($pdo instanceof PDO) {
            try {
                $st = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'sms_config' LIMIT 1");
                $st->execute();
                $row = $st->fetch(PDO::FETCH_ASSOC);
                if ($row && !empty($row['setting_value'])) {
                    $dbCfg = json_decode((string)$row['setting_value'], true);
                    if (is_array($dbCfg)) {
                        $existingKey = trim((string)($merged['api_key'] ?? ''));
                        $dbKey = trim((string)($dbCfg['api_key'] ?? ''));
                        if ($existingKey === '' && $dbKey !== '') {
                            $merged = array_merge($merged, $dbCfg);
                        } else {
                            // Preserve existing api_key/enabled while honoring admin-saved template IDs and sender line
                            foreach (['template_id', 'order_template_id', 'shipping_template_id', 'status_template_id'] as $intKey) {
                                if (isset($dbCfg[$intKey]) && (int)$dbCfg[$intKey] > 0) {
                                    $merged[$intKey] = (int)$dbCfg[$intKey];
                                }
                            }
                            if (isset($dbCfg['sender']) && trim((string)$dbCfg['sender']) !== '') {
                                $merged['sender'] = trim((string)$dbCfg['sender']);
                            }
                            if ($dbKey !== '' && $existingKey === '') {
                                $merged['api_key'] = $dbKey;
                            }
                        }
                    }
                }
            } catch (Throwable $e) {
                // Ignore if settings table is unavailable
            }
        }

        $this->config = $merged;
    }

    public function isEnabled(): bool
    {
        // Respect explicit false (fail-closed), while allowing older configs that set api_key without an 'enabled' flag
        if (array_key_exists('enabled', $this->config) && !$this->config['enabled']) {
            return false;
        }
        $apiKey = trim((string)($this->config['api_key'] ?? ''));
        $provider = strtolower(trim((string)($this->config['provider'] ?? 'smsir')));

        if ($provider === 'melipayamak') {
            return trim((string)($this->config['username'] ?? '')) !== ''
                && (trim((string)($this->config['password'] ?? '')) !== '' || $apiKey !== '');
        }
        return $apiKey !== '';
    }

    public function getStatusSummary(bool $includeLines = false): array
    {
        $provider = strtolower(trim((string)($this->config['provider'] ?? 'smsir')));
        $apiKey = trim((string)($this->config['api_key'] ?? ''));
        $discoveredLines = [];
        if ($includeLines && $apiKey !== '' && ($provider === 'smsir' || $provider === 'sms.ir')) {
            $discoveredLines = $this->discoverSmsIrLines($apiKey);
        }
        return [
            'enabled'            => $this->isEnabled(),
            'provider'           => $provider ?: 'smsir',
            'hasApiKey'          => $apiKey !== '',
            'otpTemplateId'      => $this->resolveOtpTemplateId(),
            'orderTemplateId'    => $this->resolveOrderTemplateId(),
            'shippingTemplateId' => $this->resolveShippingTemplateId(),
            'statusTemplateId'   => $this->resolveStatusTemplateId(),
            'otpParamName'       => $this->resolveOtpParamName(),
            'sender'             => trim((string)($this->config['sender'] ?? $this->config['line_number'] ?? '')),
            'discoveredLines'    => $discoveredLines,
        ];
    }

    private function resolveStatusTemplateId(): int
    {
        $id = (int)($this->config['status_template_id'] ?? 0);
        return $id > 0 ? $id : self::DEFAULT_SMSIR_STATUS_TEMPLATE_ID;
    }

    private function resolveOtpTemplateId(): int
    {
        $id = (int)($this->config['template_id'] ?? $this->config['otp_template_id'] ?? 0);
        return $id > 0 ? $id : self::DEFAULT_SMSIR_OTP_TEMPLATE_ID;
    }

    private function resolveOrderTemplateId(): int
    {
        $id = (int)($this->config['order_template_id'] ?? 0);
        return $id > 0 ? $id : self::DEFAULT_SMSIR_ORDER_TEMPLATE_ID;
    }

    private function resolveShippingTemplateId(): int
    {
        $id = (int)($this->config['shipping_template_id'] ?? 0);
        return $id > 0 ? $id : self::DEFAULT_SMSIR_SHIPPING_TEMPLATE_ID;
    }

    private function resolveOtpParamName(): string
    {
        $name = trim((string)($this->config['otp_param_name'] ?? 'CODE'));
        return $name !== '' ? $name : 'CODE';
    }

    public static function normalizeIranMobile(string $raw): string
    {
        $persian = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
        $arabic  = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
        $english = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
        $converted = str_replace($arabic, $english, str_replace($persian, $english, $raw));
        $digits = preg_replace('/[^0-9]/', '', $converted) ?? '';

        if (substr($digits, 0, 4) === '0098' && strlen($digits) === 14) {
            $digits = '0' . substr($digits, 4);
        } elseif (substr($digits, 0, 2) === '98' && strlen($digits) === 12) {
            $digits = '0' . substr($digits, 2);
        } elseif (substr($digits, 0, 1) === '9' && strlen($digits) === 10) {
            $digits = '0' . $digits;
        }
        return $digits;
    }

    /**
     * Sends a 5-digit OTP Verification Code via SMS.ir template 368274 (ورود وروسایل).
     * Fail-closed: returns ok=false if SMS service is disabled or unconfigured so UI never displays false success.
     */
    public function sendOtp(string $receptorMobile, string $token): array
    {
        $receptor = self::normalizeIranMobile($receptorMobile);
        if (!preg_match('/^09\d{9}$/', $receptor)) {
            return [
                'ok'    => false,
                'code'  => 'INVALID_MOBILE',
                'error' => 'شماره موبایل گیرنده نامعتبر است (باید ۱۱ رقم و با ۰۹ شروع شود).',
            ];
        }

        if (!$this->isEnabled()) {
            return [
                'ok'    => false,
                'mode'  => 'disabled',
                'code'  => 'SMS_SERVICE_DISABLED',
                'error' => 'سرویس ارسال پیامک روی سرور فعال نیست. لطفاً کلید API سامانه SMS.ir را در فایل api/config.php سرور تنظیم و فعال نمایید.',
            ];
        }

        $provider = strtolower(trim((string)($this->config['provider'] ?? 'smsir')));
        $apiKey   = trim((string)($this->config['api_key'] ?? ''));
        $template = trim((string)($this->config['otp_template'] ?? 'varvasayel-verify'));

        if ($provider === 'kavenegar') {
            $url = 'https://api.kavenegar.com/v1/' . rawurlencode($apiKey) . '/verify/lookup.json';
            $params = [
                'receptor' => $receptor,
                'token'    => $token,
                'template' => $template,
            ];
            $res = $this->postHttp($url, $params);
            $kvStatus = (int)($res['json']['return']['status'] ?? 0);
            if ($res['ok'] && $kvStatus === 200) {
                return ['ok' => true, 'provider' => 'kavenegar', 'status' => $res['status']];
            }
            return [
                'ok'       => false,
                'provider' => 'kavenegar',
                'status'   => $res['status'],
                'error'    => 'ارسال پیامک از طریق کاوه‌نگار ناموفق بود. لطفاً اعتبار پنل و نام قالب را بررسی نمایید.',
            ];
        }

        if ($provider === 'smsir' || $provider === 'sms.ir') {
            $templateId = $this->resolveOtpTemplateId();
            $primaryName = $this->resolveOtpParamName();
            $altName = ($primaryName === 'CODE') ? 'Code' : 'CODE';
            $tokenStr = (string)$token;

            // Primary attempt includes both configured case and alternate case (proven compatible with SMS.ir Fast Send),
            // followed by clean single-parameter fallbacks if SMS.ir rejects extra parameters.
            $attempts = [
                [
                    ['name' => $primaryName, 'value' => $tokenStr],
                    ['name' => $altName, 'value' => $tokenStr],
                ],
                [
                    ['name' => $primaryName, 'value' => $tokenStr],
                ],
                [
                    ['name' => $altName, 'value' => $tokenStr],
                ],
            ];

            return $this->sendSmsIrVerify($apiKey, $receptor, $templateId, $attempts);
        }

        if ($provider === 'melipayamak') {
            $bodyId = (int)($this->config['body_id'] ?? $this->config['template_id'] ?? 0);
            if ($bodyId <= 0) {
                return [
                    'ok'    => false,
                    'code'  => 'MISSING_BODY_ID',
                    'error' => 'کد متن خدماتی (body_id) ملی‌پیامک در api/config.php تنظیم نشده است.',
                ];
            }
            $url = 'https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber';
            $params = [
                'username' => trim((string)($this->config['username'] ?? '')),
                'password' => trim((string)($this->config['password'] ?? $apiKey)),
                'text'     => (string)$token,
                'to'       => $receptor,
                'bodyId'   => $bodyId,
            ];
            $res = $this->postJson($url, $params);
            $retStatus = (int)($res['json']['RetStatus'] ?? 0);
            if ($res['ok'] && $retStatus === 1) {
                return ['ok' => true, 'provider' => 'melipayamak', 'status' => $res['status']];
            }
            return [
                'ok'       => false,
                'provider' => 'melipayamak',
                'status'   => $res['status'],
                'error'    => 'ارسال پیامک از طریق ملی‌پیامک ناموفق بود. لطفاً تنظیمات پنل را بررسی نمایید.',
            ];
        }

        return ['ok' => false, 'error' => 'سرویس‌دهنده پیامکی پشتیبانی‌نشده: ' . $provider];
    }

    /**
     * Sends an Order Success Notification via SMS.ir template 169959 (ثبت سفارش وروسایل).
     */
    public function sendOrderConfirmation(string $receptorMobile, string $orderCode, int $totalToman): array
    {
        $receptor = self::normalizeIranMobile($receptorMobile);
        if (!preg_match('/^09\d{9}$/', $receptor)) {
            return ['ok' => false, 'code' => 'INVALID_MOBILE'];
        }
        if (!$this->isEnabled()) {
            return ['ok' => false, 'mode' => 'disabled'];
        }

        $provider = strtolower(trim((string)($this->config['provider'] ?? 'smsir')));
        $apiKey   = trim((string)($this->config['api_key'] ?? ''));
        $template = trim((string)($this->config['order_template'] ?? 'varvasayel-order'));

        if ($provider === 'smsir' || $provider === 'sms.ir') {
            $templateId = $this->resolveOrderTemplateId();
            $codeStr = (string)$orderCode;
            $totalStr = (string)number_format($totalToman);

            $attempts = [
                [
                    ['name' => 'OrderCode', 'value' => $codeStr],
                    ['name' => 'ORDERCODE', 'value' => $codeStr],
                    ['name' => 'Total', 'value' => $totalStr],
                    ['name' => 'TOTAL', 'value' => $totalStr],
                ],
                [
                    ['name' => 'ORDERCODE', 'value' => $codeStr],
                    ['name' => 'TOTAL', 'value' => $totalStr],
                ],
                [
                    ['name' => 'OrderCode', 'value' => $codeStr],
                    ['name' => 'Total', 'value' => $totalStr],
                ],
            ];

            return $this->sendSmsIrVerify($apiKey, $receptor, $templateId, $attempts);
        }

        if ($provider === 'kavenegar') {
            $url = 'https://api.kavenegar.com/v1/' . rawurlencode($apiKey) . '/verify/lookup.json';
            $params = [
                'receptor' => $receptor,
                'token'    => $orderCode,
                'token2'   => (string)number_format($totalToman),
                'template' => $template,
            ];
            return $this->postHttp($url, $params);
        }

        return ['ok' => false, 'error' => 'Unsupported provider'];
    }

    /**
     * Sends a Shipping / Postal Tracking Notification via SMS.ir template 316905 (ارسال مرسوله وروسایل).
     */
    public function sendShippingNotification(string $receptorMobile, string $orderCode, string $postalTrackingCode): array
    {
        $receptor = self::normalizeIranMobile($receptorMobile);
        if (!preg_match('/^09\d{9}$/', $receptor)) {
            return ['ok' => false, 'code' => 'INVALID_MOBILE'];
        }
        if (!$this->isEnabled()) {
            return ['ok' => false, 'mode' => 'disabled'];
        }

        $provider = strtolower(trim((string)($this->config['provider'] ?? 'smsir')));
        $apiKey   = trim((string)($this->config['api_key'] ?? ''));

        if ($provider === 'smsir' || $provider === 'sms.ir') {
            $templateId = $this->resolveShippingTemplateId();
            $postalStr = (string)$postalTrackingCode;
            $codeStr = (string)$orderCode;

            $attempts = [
                [
                    ['name' => 'PostalCode', 'value' => $postalStr],
                    ['name' => 'POSTALCODE', 'value' => $postalStr],
                    ['name' => 'OrderCode', 'value' => $codeStr],
                    ['name' => 'ORDERCODE', 'value' => $codeStr],
                ],
                [
                    ['name' => 'POSTALCODE', 'value' => $postalStr],
                    ['name' => 'ORDERCODE', 'value' => $codeStr],
                ],
                [
                    ['name' => 'PostalCode', 'value' => $postalStr],
                    ['name' => 'OrderCode', 'value' => $codeStr],
                ],
            ];

            return $this->sendSmsIrVerify($apiKey, $receptor, $templateId, $attempts);
        }

        return ['ok' => false, 'error' => 'Unsupported provider'];
    }

    /**
     * Queries SMS.ir GET /v1/line to auto-discover real active line numbers owned by this API key.
     */
    private function discoverSmsIrLines(string $apiKey): array
    {
        if (!function_exists('curl_init') || $apiKey === '') {
            return [];
        }
        $ch = curl_init('https://api.sms.ir/v1/line');
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER     => [
                'x-api-key: ' . $apiKey,
                'Accept: application/json',
            ],
            CURLOPT_TIMEOUT        => 8,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $resp = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($status < 200 || $status >= 300 || !is_string($resp)) {
            return [];
        }
        $json = json_decode($resp, true);
        $data = is_array($json['data'] ?? null) ? $json['data'] : [];
        $lines = [];
        foreach ($data as $item) {
            $raw = is_array($item) ? (string)($item['lineNumber'] ?? $item['number'] ?? '') : (string)$item;
            $digits = preg_replace('/[^0-9]/', '', $raw) ?? '';
            if ($digits !== '' && !in_array($digits, $lines, true)) {
                $lines[] = $digits;
            }
        }
        return $lines;
    }

    /**
     * Sends a plain Persian SMS via SMS.ir dedicated line (/v1/send/bulk) for rich order status updates.
     * Automatically discovers the account's real active SMS.ir line(s) via GET /v1/line if the configured line fails.
     */
    private function sendPlainTextSmsIr(string $apiKey, string $receptor, string $messageText): array
    {
        $configuredRaw = trim((string)($this->config['sender'] ?? $this->config['line_number'] ?? ''));
        $configuredDigits = preg_replace('/[^0-9]/', '', $configuredRaw) ?? '';
        $defaultPlaceholderLine = '500033243106671';

        $discoveredLines = $this->discoverSmsIrLines($apiKey);
        $candidateLines = [];

        // 1. Prioritize explicitly configured custom line (if not the placeholder default)
        if ($configuredDigits !== '' && $configuredDigits !== $defaultPlaceholderLine) {
            $candidateLines[] = $configuredDigits;
        }
        // 2. Try every real active line discovered directly from SMS.ir GET /v1/line
        foreach ($discoveredLines as $discLine) {
            if (!in_array($discLine, $candidateLines, true)) {
                $candidateLines[] = $discLine;
            }
        }
        // 3. Only fall back to default line if no custom or discovered lines exist
        if (empty($candidateLines)) {
            $candidateLines[] = $configuredDigits !== '' ? $configuredDigits : $defaultPlaceholderLine;
        }

        $url = 'https://api.sms.ir/v1/send/bulk';
        $headers = [
            'x-api-key: ' . $apiKey,
            'Content-Type: application/json',
            'Accept: application/json',
        ];

        $lastRes = ['ok' => false, 'status' => 0, 'json' => null];
        foreach ($candidateLines as $lineDigits) {
            $payload = [
                'lineNumber'  => (int)$lineDigits,
                'messageText' => $messageText,
                'mobiles'     => [$receptor],
            ];
            $res = $this->postJson($url, $payload, $headers);
            $lastRes = $res;
            if ($res['ok']) {
                return [
                    'ok'         => true,
                    'provider'   => 'smsir',
                    'channel'    => 'bulk_line',
                    'lineNumber' => $lineDigits,
                    'status'     => $res['status'],
                    'packId'     => $res['json']['data']['packId'] ?? null,
                ];
            }
        }

        $smsStatus = (int)($lastRes['json']['status'] ?? 0);
        $msg = trim((string)($lastRes['json']['message'] ?? ''));
        if (in_array($smsStatus, [107, 108, 109, 110], true) || stripos($msg, 'فعال') !== false) {
            $msg = 'خط ارسال عادی در پنل SMS.ir فعال نیست؛ جهت ارسال فوری پیامک تغییر وضعیت (با عبور از بلک‌لیست)، شناسه قالب خدماتی تغییر وضعیت را در «تخفیف‌ها و تنظیمات ← تنظیمات پیامک» ثبت کنید.';
        }
        return [
            'ok'              => false,
            'provider'        => 'smsir',
            'channel'         => 'bulk_line',
            'status'          => $lastRes['status'],
            'smsStatus'       => $smsStatus,
            'discoveredLines' => $discoveredLines,
            'error'           => $msg !== '' ? $msg : 'خط ارسال اختصاصی پیامک روی پنل SMS.ir فعال نیست.',
        ];
    }

    /**
     * Dispatches an accurate, copywritten customer SMS whenever Admin changes an order status
     * (pending / processing / shipped / delivered) OR saves a real postal/Tipax tracking code (`tracking_code`).
     *
     * CRITICAL INTEGRITY RULE:
     *   Verify Template 316905 ("سفارش شما ارسال شد / کد رهگیری پستی: ...") is STRICTLY reserved for real
     *   postal tracking codes (`triggerEvent === 'tracking_saved'`) and is NEVER abused as a fallback for
     *   status labels such as "در حال بسته‌بندی".
     */
    public function sendOrderStatusUpdate(
        string $receptorMobile,
        string $orderCode,
        string $statusKey,
        string $postalTrackingCode = '',
        string $shippingMethod = 'pishtaz',
        string $triggerEvent = 'status_change'
    ): array {
        $receptor = self::normalizeIranMobile($receptorMobile);
        if (!preg_match('/^09\d{9}$/', $receptor)) {
            return ['ok' => false, 'code' => 'INVALID_MOBILE', 'error' => 'شماره موبایل مشتری معتبر نیست.'];
        }
        if (!$this->isEnabled()) {
            return ['ok' => false, 'mode' => 'disabled', 'error' => 'سرویس پیامک فعال نیست.'];
        }

        $cleanOrderCode = trim($orderCode);
        $cleanPostal = trim($postalTrackingCode);
        $hasRealPostalCode = ($cleanPostal !== '' && strcasecmp($cleanPostal, $cleanOrderCode) !== 0);
        $isTipax = (strtolower(trim($shippingMethod)) === 'tipax');

        // Professionally copywritten Persian SMS templates — strictly aligned with exact order state
        $trackingMessageText = $isTipax
            ? "مشتری گرامی، سفارش شما با کد {$cleanOrderCode} از طریق تیپاکس ارسال شد.\nکد رهگیری تیپاکس: {$cleanPostal}\nسامانه رهگیری: tipaxco.com\nفروشگاه وروسایل | varvasayel.ir"
            : "مشتری گرامی، سفارش شما با کد {$cleanOrderCode} از طریق پست پیشتاز ارسال شد.\nکد رهگیری پستی: {$cleanPostal}\nسامانه رهگیری پست: tracking.post.ir\nفروشگاه وروسایل | varvasayel.ir";

        $statusMessages = [
            'pending'    => "مشتری گرامی، وضعیت سفارش شما با کد {$cleanOrderCode} در فروشگاه وروسایل به «ثبت اولیه و در انتظار بررسی» بروزرسانی شد.\nپیگیری سفارش: varvasayel.ir",
            'processing' => "مشتری گرامی، سفارش شما با کد {$cleanOrderCode} در فروشگاه وروسایل وارد مرحله «بسته‌بندی و آماده‌سازی» شد.\nپس از تحویل به شرکت حمل‌ونقل، کد رهگیری برای شما ارسال خواهد شد.\nvarvasayel.ir",
            'shipped'    => $hasRealPostalCode
                ? $trackingMessageText
                : "مشتری گرامی، سفارش شما با کد {$cleanOrderCode} از انبار وروسایل خارج و تحویل شرکت حمل‌ونقل شد.\nکد رهگیری مرسوله پس از ثبت در سامانه، برای شما پیامک می‌شود.\nvarvasayel.ir",
            'delivered'  => "مشتری گرامی، سفارش شما با کد {$cleanOrderCode} با موفقیت تحویل داده شد.\nاز خرید و اعتماد شما به فروشگاه وروسایل سپاسگزاریم.\nvarvasayel.ir",
        ];

        $messageText = ($triggerEvent === 'tracking_saved' && $hasRealPostalCode)
            ? $trackingMessageText
            : ($statusMessages[$statusKey] ?? "مشتری گرامی، وضعیت سفارش شما با کد {$cleanOrderCode} در فروشگاه وروسایل بروزرسانی شد.\nپیگیری سفارش: varvasayel.ir");

        $provider = strtolower(trim((string)($this->config['provider'] ?? 'smsir')));
        $apiKey   = trim((string)($this->config['api_key'] ?? ''));

        if ($provider === 'smsir' || $provider === 'sms.ir') {
            // 1. REAL TRACKING CODE SAVED IN `tracking_code` FIELD:
            //    - For Post Pishtaz: prioritize Verify Template 316905 (guaranteed bypass of Iran DND blacklist + exact tracking text),
            //      then fall back to active dedicated line with clean Persian tracking message.
            //    - For Tipax: prioritize active dedicated line (includes tipaxco.com), with Verify fallback if line unavailable.
            if ($triggerEvent === 'tracking_saved' && $hasRealPostalCode) {
                if (!$isTipax) {
                    $verifyRes = $this->sendShippingNotification($receptor, $cleanOrderCode, $cleanPostal);
                    if (!empty($verifyRes['ok'])) {
                        $verifyRes['channel'] = 'verify_tracking_template';
                        return $verifyRes;
                    }
                    return $this->sendPlainTextSmsIr($apiKey, $receptor, $trackingMessageText);
                }
                $tipaxBulk = $this->sendPlainTextSmsIr($apiKey, $receptor, $trackingMessageText);
                if (!empty($tipaxBulk['ok'])) {
                    return $tipaxBulk;
                }
                $verifyTipax = $this->sendShippingNotification($receptor, $cleanOrderCode, $cleanPostal);
                if (!empty($verifyTipax['ok'])) {
                    $verifyTipax['channel'] = 'verify_tracking_template';
                    return $verifyTipax;
                }
                return $tipaxBulk;
            }

            // 2. ORDER STATUS CHANGED (pending / processing / shipped without tracking / delivered):
            //    Send the exact copywritten Persian status message via optional dedicated status verify template
            //    or the account's real active SMS.ir line. NEVER fall back to shipping template 316905!
            $statusTemplateId = $this->resolveStatusTemplateId();
            $verifyStatusRes = null;
            if ($statusTemplateId > 0) {
                $statusLabels = [
                    'pending'    => 'ثبت اولیه و بررسی',
                    'processing' => 'بسته‌بندی و آماده‌سازی',
                    'shipped'    => 'تحویل به پست و ارسال',
                    'delivered'  => 'تحویل داده شده',
                ];
                $stLabel = $statusLabels[$statusKey] ?? 'بروزرسانی شد';
                $verifyStatusRes = $this->sendSmsIrVerify($apiKey, $receptor, $statusTemplateId, [
                    [
                        ['name' => 'ORDERCODE', 'value' => $cleanOrderCode],
                        ['name' => 'STATUS', 'value' => $stLabel],
                    ],
                    [
                        ['name' => 'ORDERCODE', 'value' => $cleanOrderCode],
                        ['name' => 'OrderCode', 'value' => $cleanOrderCode],
                        ['name' => 'STATUS', 'value' => $stLabel],
                        ['name' => 'Status', 'value' => $stLabel],
                    ],
                    [
                        ['name' => 'OrderCode', 'value' => $cleanOrderCode],
                        ['name' => 'Status', 'value' => $stLabel],
                    ],
                ]);
                if (!empty($verifyStatusRes['ok'])) {
                    $verifyStatusRes['channel'] = 'verify_status_template';
                    return $verifyStatusRes;
                }
            }

            $bulkRes = $this->sendPlainTextSmsIr($apiKey, $receptor, $messageText);
            if (!empty($bulkRes['ok'])) {
                return $bulkRes;
            }
            // If verify status template was attempted and failed (e.g. still pending approval in SMS.ir), surface its exact clear message
            if (is_array($verifyStatusRes) && !empty($verifyStatusRes['error'])) {
                return $verifyStatusRes;
            }
            return $bulkRes;
        }

        // Non-SMS.ir fallback: only send shipping template when a real postal tracking code was saved
        if ($triggerEvent === 'tracking_saved' && $hasRealPostalCode) {
            return $this->sendShippingNotification($receptor, $cleanOrderCode, $cleanPostal);
        }
        return ['ok' => false, 'error' => 'ارسال پیامک تغییر وضعیت برای این سرویس‌دهنده پیکربندی نشده است.'];
    }

    /**
     * Shared SMS.ir v1/send/verify dispatcher
 with automatic fallback across parameter casing attempts.
     */
    private function sendSmsIrVerify(string $apiKey, string $receptor, int $templateId, array $parameterAttempts): array
    {
        $url = 'https://api.sms.ir/v1/send/verify';
        $headers = [
            'x-api-key: ' . $apiKey,
            'Content-Type: application/json',
            'Accept: application/json',
        ];

        $lastRes = ['ok' => false, 'status' => 0, 'json' => null];

        foreach ($parameterAttempts as $index => $parameters) {
            $payload = [
                'mobile'     => $receptor,
                'templateId' => $templateId,
                'parameters' => $parameters,
            ];
            $res = $this->postJson($url, $payload, $headers);
            $lastRes = $res;

            if ($res['ok']) {
                return [
                    'ok'         => true,
                    'provider'   => 'smsir',
                    'templateId' => $templateId,
                    'status'     => $res['status'],
                    'messageId'  => $res['json']['data']['messageId'] ?? null,
                ];
            }

            $smsStatus = (int)($res['json']['status'] ?? 0);
            // Retry with next parameter shape ONLY on parameter/validation rejections (400 or SMS.ir 114/115/116/117)
            $isParamError = ($res['status'] === 400 || in_array($smsStatus, [114, 115, 116, 117], true));
            if (!$isParamError || $index === count($parameterAttempts) - 1) {
                break;
            }
        }

        $smsStatus = (int)($lastRes['json']['status'] ?? 0);
        $friendlyError = 'خطا در ارسال پیامک از طریق SMS.ir. لطفاً لحظاتی بعد مجدداً تلاش کنید.';
        if ($smsStatus === 10 || $smsStatus === 11 || $lastRes['status'] === 401) {
            $friendlyError = 'کلید API سامانه پیامکی (SMS.ir) نامعتبر یا غیرفعال است.';
        } elseif ($smsStatus === 14 || $smsStatus === 15) {
            $friendlyError = 'اعتبار پنل پیامکی فروشگاه به پایان رسیده است.';
        } elseif ($smsStatus === 113) {
            $friendlyError = "قالب پیامک شماره {$templateId} در پنل SMS.ir یافت نشد یا هنوز تایید نشده است.";
        } elseif (in_array($smsStatus, [114, 115, 116, 117], true)) {
            $friendlyError = "پارامترهای ارسالی با قالب شماره {$templateId} در پنل SMS.ir تطابق ندارد.";
        } elseif ($smsStatus === 118 || $smsStatus === 119) {
            $friendlyError = 'خط خدماتی یا پلن ارسال سریع پنل SMS.ir نیاز به فعال‌سازی دارد.';
        }

        return [
            'ok'         => false,
            'provider'   => 'smsir',
            'templateId' => $templateId,
            'status'     => $lastRes['status'],
            'smsStatus'  => $smsStatus,
            'error'      => $friendlyError,
        ];
    }

    private function postHttp(string $url, array $params): array
    {
        if (!function_exists('curl_init')) {
            return ['ok' => false, 'status' => 0, 'error' => 'افزونه cURL روی سرور PHP فعال نیست.'];
        }
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => http_build_query($params),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 10,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $resp = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        $json = is_string($resp) ? json_decode($resp, true) : null;
        return [
            'ok'        => ($status >= 200 && $status < 300),
            'status'    => $status,
            'json'      => $json,
            'curlError' => $curlErr ?: null,
        ];
    }

    private function postJson(string $url, array $payload, array $headers = ['Content-Type: application/json']): array
    {
        if (!function_exists('curl_init')) {
            return ['ok' => false, 'status' => 0, 'error' => 'افزونه cURL روی سرور PHP فعال نیست.'];
        }
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => json_encode($payload, JSON_UNESCAPED_UNICODE),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER     => $headers,
            CURLOPT_TIMEOUT        => 10,
            CURLOPT_CONNECTTIMEOUT => 5,
            CURLOPT_SSL_VERIFYPEER => true,
        ]);
        $resp = curl_exec($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        $json = is_string($resp) ? json_decode($resp, true) : null;
        $isOk = ($status >= 200 && $status < 300 && (!is_array($json) || !isset($json['status']) || (int)$json['status'] === 1));

        return [
            'ok'        => $isOk,
            'status'    => $status,
            'json'      => $json,
            'curlError' => $curlErr ?: null,
        ];
    }
}
