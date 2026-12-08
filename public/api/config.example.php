<?php
/**
 * Varvasayel (varvasayel.ir) — Production Configuration Template (PHP 8.2+ / MySQL PDO) v5.1
 *
 * راهنمای استقرار امن روی هاست سی‌پنل:
 * ۱. این فایل را به نام `config.php` در همین پوشه (`public_html/api/config.php`) کپی کنید.
 * ۲. سه کلید تصادفی ۶۴ کاراکتری با دستور `openssl rand -hex 32` تولید کرده و در بخش security قرار دهید.
 * ۳. مشخصات دیتابیس MySQL سی‌پنل، کلید درگاه زیبال/زرین‌پال و رمز و پین ادمین خود را در `config.php` وارد نمایید.
 * ۴. فایل `api/config.php` توسط `.htaccess` در برابر هرگونه دسترسی مستقیم وب مسدود شده است.
 */

return [
    // ۱. تنظیمات دیتابیس MySQL / MariaDB (PDO InnoDB utf8mb4_unicode_ci)
    'db' => [
        'host'         => getenv('VRV_DB_HOST') ?: 'localhost',
        'port'         => (int)(getenv('VRV_DB_PORT') ?: 3306),
        'database'     => getenv('VRV_DB_NAME') ?: 'CHANGE_ME_DB_NAME',
        'username'     => getenv('VRV_DB_USER') ?: 'CHANGE_ME_DB_USER',
        'password'     => getenv('VRV_DB_PASS') ?: '',
        'charset'      => 'utf8mb4',
        'collation'    => 'utf8mb4_unicode_ci',
        'strict_mysql' => true, // جلوگیری از سوییچ خاموش روی SQLite در صورت خطای اتصال MySQL در محیط Production
    ],

    // ۲. کلیدهای رمزنگاری نشست مدیر، مشتری و کرون‌جاب (در api/config.php مقادیر تصادفی ۶۴ کاراکتری قرار دهید)
    'security' => [
        'ADMIN_JWT_SECRET'       => getenv('VRV_ADMIN_JWT_SECRET') ?: '',
        'CUSTOMER_JWT_SECRET'    => getenv('VRV_CUSTOMER_JWT_SECRET') ?: '',
        'CRON_SECRET_KEY'        => getenv('VRV_CRON_SECRET_KEY') ?: '',
        'ADMIN_DEFAULT_USER'     => getenv('VRV_ADMIN_USER') ?: 'admin',
        'ADMIN_DEFAULT_PASSWORD' => getenv('VRV_ADMIN_PASS') ?: '', // حداقل ۱۲ کاراکتر (فقط در api/config.php وارد شود)
        'ADMIN_DEFAULT_PIN'      => getenv('VRV_ADMIN_PIN') ?: '',  // پین ۶ رقمی اختصاصی مدیر
        'ALLOW_OTA_DEPLOY'       => false, // در محیط Production غیرفعال بماند تا امکان بازنویسی فایل از طریق HTTP بسته باشد
        'SESSION_TTL_SECONDS'    => 28800, // ۸ ساعت
        'MAX_LOGIN_ATTEMPTS'     => 5,
        'LOCKOUT_SECONDS'        => 900,   // ۱۵ دقیقه
    ],

    // ۳. تنظیمات درگاه‌های پرداخت رسمی شاپرک (زیبال v1، زرین‌پال v4، آیدی‌پی و اسنپ‌پی)
    'gateways' => [
        'active_provider'      => getenv('VRV_ACTIVE_GATEWAY') ?: 'zibal', // 'zibal' | 'zarinpal' | 'idpay'
        'sandbox_mode'         => (bool)(getenv('VRV_GATEWAY_SANDBOX') ?: false),
        'zarinpal_merchant_id' => getenv('VRV_ZARINPAL_MERCHANT_ID') ?: '',
        'zibal_merchant_id'    => getenv('VRV_ZIBAL_MERCHANT_ID') ?: '', // کد مرچنت زیبال را فقط در api/config.php وارد نمایید
        'idpay_api_key'        => getenv('VRV_IDPAY_API_KEY') ?: '',
        'enable_cod_payment'   => false,
        'snapppay' => [
            'mode'          => getenv('VRV_SNAPPAY_MODE') ?: 'disabled_notice', // 'live' | 'sandbox' | 'disabled_notice'
            'base_url'      => getenv('VRV_SNAPPAY_BASE_URL') ?: 'https://api.snapppay.ir',
            'client_id'     => getenv('VRV_SNAPPAY_CLIENT_ID') ?: '',
            'client_secret' => getenv('VRV_SNAPPAY_CLIENT_SECRET') ?: '',
            'username'      => getenv('VRV_SNAPPAY_USERNAME') ?: '',
            'password'      => getenv('VRV_SNAPPAY_PASSWORD') ?: '',
        ],
    ],

    // ۴. وب‌سرویس پیامک خدماتی (SMS.ir v2 / کاوه‌نگار / ملی‌پیامک)
    'sms' => [
        'enabled'              => (bool)(getenv('VRV_SMS_ENABLED') ?: false),
        'provider'             => getenv('VRV_SMS_PROVIDER') ?: 'smsir', // smsir, kavenegar, melipayamak
        'api_key'              => getenv('VRV_SMS_API_KEY') ?: '',
        'template_id'          => (int)(getenv('VRV_SMS_TEMPLATE_ID') ?: 368274),
        'order_template_id'    => (int)(getenv('VRV_SMS_ORDER_TEMPLATE_ID') ?: 169959),
        'shipping_template_id' => (int)(getenv('VRV_SMS_SHIPPING_TEMPLATE_ID') ?: 316905),
        'otp_param_name'       => getenv('VRV_SMS_OTP_PARAM') ?: 'CODE',
        'sender'               => getenv('VRV_SMS_SENDER') ?: '500033243106671',
        'otp_template'         => getenv('VRV_SMS_OTP_TEMPLATE') ?: 'varvasayel-verify',
        'order_template'       => getenv('VRV_SMS_ORDER_TEMPLATE') ?: 'varvasayel-order',
    ],

    // ۵. اطلاع‌رسانی آنی سفارش‌های جدید در تلگرام مدیر
    'telegram' => [
        'enabled'   => (bool)(getenv('VRV_TELEGRAM_ENABLED') ?: false),
        'bot_token' => getenv('VRV_TELEGRAM_BOT_TOKEN') ?: '',
        'chat_id'   => getenv('VRV_TELEGRAM_CHAT_ID') ?: '',
    ],

    // ۵. تنظیمات پایه ارسال و موتور قیمت‌گذاری هوشمند
    'commerce' => [
        'free_shipping_threshold_toman'     => 3500000,
        'pishtaz_shipping_cost_toman'       => 65000,
        'tipax_shipping_cost_toman'         => 95000,
        // 'markup' = source * (1 + pct/100) | 'target_net_margin' = source / (1 - (pct + opCost)/100)
        'pricing_mode'                      => 'markup',
        'operating_cost_ratio_percent'      => 5.0,
        'default_cash_margin_percent'       => 40.0,
        'competitive_margin_percent'        => 40.0,
        'accessory_margin_percent'          => 40.0,
        'min_profit_toman'                  => 0,
        'default_round_step_toman'          => 10000,
        'volatility_shield_percent'         => 25.0,
        'direct_cheque_installment_enabled' => false,
    ],
];
