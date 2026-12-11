-- ============================================================================
-- Varvasayel (varvasayel.ir) — Production E-Commerce MySQL 8.0+ / MariaDB Schema
-- Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci
-- ============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. جدول محصولات (products)
CREATE TABLE IF NOT EXISTS `products` (
  `id` VARCHAR(64) NOT NULL,
  `sku` VARCHAR(64) NOT NULL DEFAULT '',
  `slug` VARCHAR(191) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `english_subtitle` VARCHAR(255) NOT NULL DEFAULT '',
  `category` VARCHAR(100) NOT NULL DEFAULT 'home_living',
  `subcategory` VARCHAR(120) NOT NULL DEFAULT '',
  `brand` VARCHAR(120) NOT NULL DEFAULT 'Varvasayel Original',
  `short_description` TEXT NULL,
  `description` LONGTEXT NULL,
  `image_url` TEXT NOT NULL,
  `images_json` LONGTEXT NULL,
  `source_url` TEXT NULL,
  `source_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `pending_source_price` BIGINT UNSIGNED NULL DEFAULT NULL,
  `cash_margin_percent` DECIMAL(6,2) NOT NULL DEFAULT 40.00,
  `round_step` INT UNSIGNED NOT NULL DEFAULT 10000,
  `final_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `compare_at_price` BIGINT UNSIGNED NULL DEFAULT NULL,
  `stock_qty` INT NOT NULL DEFAULT 0,
  `in_stock` TINYINT(1) NOT NULL DEFAULT 1,
  `featured` TINYINT(1) NOT NULL DEFAULT 0,
  `warranty` VARCHAR(191) NOT NULL DEFAULT 'گارانتی اصالت و سلامت فیزیکی وروسایل',
  `variants_json` LONGTEXT NULL,
  `specs_json` LONGTEXT NULL,
  `auto_sync` TINYINT(1) NOT NULL DEFAULT 1,
  `needs_review` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_products_slug` (`slug`),
  KEY `idx_products_category` (`category`),
  KEY `idx_products_in_stock` (`in_stock`),
  KEY `idx_products_sku` (`sku`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. جدول سفارش‌ها (orders)
CREATE TABLE IF NOT EXISTS `orders` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_code` VARCHAR(64) NOT NULL,
  `owner_customer_id` VARCHAR(80) NULL DEFAULT NULL,
  `account_phone` VARCHAR(20) NULL DEFAULT NULL,
  `customer_name` VARCHAR(120) NOT NULL,
  `phone` VARCHAR(32) NOT NULL,
  `city` VARCHAR(80) NOT NULL DEFAULT '',
  `address` TEXT NOT NULL,
  `postal_code` VARCHAR(32) NOT NULL DEFAULT '',
  `shipping_method` VARCHAR(32) NOT NULL DEFAULT 'pishtaz',
  `payment_type` ENUM('cash','installment','bnpl') NOT NULL DEFAULT 'cash',
  `payment_method_raw` VARCHAR(32) NOT NULL DEFAULT 'online',
  `payment_status` VARCHAR(64) NOT NULL DEFAULT 'pending',
  `payment_gateway` VARCHAR(32) NOT NULL DEFAULT 'zibal',
  `coupon_code` VARCHAR(64) NULL DEFAULT NULL,
  `discount_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `subtotal` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `shipping_cost` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `total_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `tracking_code` VARCHAR(64) NOT NULL,
  `created_at_label` VARCHAR(64) NOT NULL DEFAULT 'هم‌اکنون',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_order_code` (`order_code`),
  KEY `idx_orders_owner_customer` (`owner_customer_id`),
  KEY `idx_orders_tracking_code` (`tracking_code`),
  KEY `idx_orders_phone` (`phone`),
  KEY `idx_orders_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. جدول اقلام سفارش (order_items)
CREATE TABLE IF NOT EXISTS `order_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `product_id` VARCHAR(64) NOT NULL,
  `product_title` VARCHAR(255) NOT NULL,
  `variant_name` VARCHAR(120) NOT NULL DEFAULT 'نسخه اصلی',
  `unit_price` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `quantity` INT UNSIGNED NOT NULL DEFAULT 1,
  `image_url` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_order_items_order_id` (`order_id`),
  KEY `idx_order_items_product_id` (`product_id`),
  CONSTRAINT `fk_order_items_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. جدول تراکنش‌های بانکی شاپرک (transactions)
CREATE TABLE IF NOT EXISTS `transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `gateway` VARCHAR(32) NOT NULL,
  `authority` VARCHAR(128) NOT NULL,
  `ref_id` VARCHAR(128) NULL DEFAULT NULL,
  `amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `status` VARCHAR(32) NOT NULL DEFAULT 'pending',
  `raw_response` LONGTEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_transactions_gateway_authority` (`gateway`, `authority`),
  KEY `idx_transactions_order_id` (`order_id`),
  KEY `idx_transactions_status` (`status`),
  CONSTRAINT `fk_transactions_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. جدول درخواست‌های خرید اقساطی و چکی (installment_requests)
CREATE TABLE IF NOT EXISTS `installment_requests` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` BIGINT UNSIGNED NOT NULL,
  `down_payment` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `remaining_amount` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `months` INT UNSIGNED NOT NULL DEFAULT 4,
  `monthly_rate` DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  `monthly_payment` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `cheque_status` VARCHAR(64) NOT NULL DEFAULT 'pending_review',
  `admin_note` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_installments_order_id` (`order_id`),
  CONSTRAINT `fk_installments_order`
    FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. جدول گزارش‌های همگام‌سازی خودکار قیمت و موجودی (sync_logs)
CREATE TABLE IF NOT EXISTS `sync_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `ran_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `checked_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `flagged_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `error_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `details_json` LONGTEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_sync_logs_ran_at` (`ran_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. جدول تنظیمات کلیدی سیستم و داده‌های پیکربندی (settings)
CREATE TABLE IF NOT EXISTS `settings` (
  `setting_key` VARCHAR(100) NOT NULL,
  `setting_value` LONGTEXT NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. جدول مدیران سیستم (admin_users)
CREATE TABLE IF NOT EXISTS `admin_users` (
  `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `username` VARCHAR(64) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` VARCHAR(32) NOT NULL DEFAULT 'superadmin',
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_admin_users_username` (`username`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. جدول رزروهای موقت ۱۵ دقیقه‌ای موجودی درگاه (stock_reservations)
CREATE TABLE IF NOT EXISTS `stock_reservations` (
  `reservation_id` VARCHAR(64) NOT NULL,
  `items_json` LONGTEXT NOT NULL,
  `amount_toman` BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` BIGINT UNSIGNED NOT NULL,
  `expires_at` BIGINT UNSIGNED NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'reserved',
  PRIMARY KEY (`reservation_id`),
  KEY `idx_stock_reservations_expires` (`expires_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. جدول مشتریان فروشگاه (customers)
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
  `loyalty_points` INT UNSIGNED NOT NULL DEFAULT 0,
  `session_version` INT UNSIGNED NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_customers_phone` (`phone`),
  KEY `idx_customers_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. جدول کدهای یک‌بارمصرف پیامکی و محافظت ضدبمباران (otp_challenges)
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
