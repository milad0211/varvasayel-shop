import {
  CheckCircle2,
  Database,
  Download,
  FileCode2,
  KeyRound,
  Layers,
  Search,
  Table2,
} from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  CategoryMeta,
  Coupon,
  Order,
  PaymentGatewayConfig,
  Product,
  ProductQuestion,
  ProductReview,
  SupportTicket,
  ThemeConfig,
} from '../types';
import { formatToman, toPersianDigits } from '../utils/format';
import { RegisteredCustomerAccount } from './CustomerAuthView';

interface RelationalDbExplorerProps {
  config: ThemeConfig;
  gatewayConfig: PaymentGatewayConfig;
  categories: CategoryMeta[];
  products: Product[];
  orders: Order[];
  coupons: Coupon[];
  tickets: SupportTicket[];
  reviews: ProductReview[];
  questions: ProductQuestion[];
  registeredAccounts: RegisteredCustomerAccount[];
  onShowToast?: (msg: string) => void;
}

type RelationalTableId =
  | 'users'
  | 'customer_addresses'
  | 'categories'
  | 'products'
  | 'orders'
  | 'order_items'
  | 'payment_transactions'
  | 'coupons'
  | 'support_tickets'
  | 'product_reviews'
  | 'product_questions'
  | 'store_settings';

interface TableSchemaMeta {
  id: RelationalTableId;
  sqlName: string;
  persianTitle: string;
  primaryKey: string;
  foreignKeys: string;
  columns: string[];
}

const RELATIONAL_TABLES_META: TableSchemaMeta[] = [
  {
    id: 'orders',
    sqlName: 'orders',
    persianTitle: '۱. جدول سفارش‌ها (orders)',
    primaryKey: 'id / tracking_code (UNIQUE)',
    foreignKeys: 'user_id -> users(id)',
    columns: [
      'tracking_code',
      'customer_name',
      'customer_phone',
      'city',
      'shipping_method',
      'total',
      'payment_method',
      'payment_status',
      'payment_ref_id',
      'status',
      'created_at',
    ],
  },
  {
    id: 'order_items',
    sqlName: 'order_items',
    persianTitle: '۲. جدول ریز اقلام سفارش (order_items)',
    primaryKey: 'id (AUTO_INCREMENT)',
    foreignKeys: 'order_tracking_code -> orders(tracking_code), product_id -> products(id)',
    columns: [
      'id',
      'order_tracking_code',
      'product_id',
      'title',
      'variant_name',
      'quantity',
      'unit_price',
      'line_total',
    ],
  },
  {
    id: 'payment_transactions',
    sqlName: 'payment_transactions',
    persianTitle: '۳. جدول تراکنش‌های بانکی شاپرک (payment_transactions)',
    primaryKey: 'id (AUTO_INCREMENT)',
    foreignKeys: 'order_tracking_code -> orders(tracking_code)',
    columns: [
      'id',
      'order_tracking_code',
      'gateway',
      'amount_toman',
      'amount_rials',
      'authority',
      'ref_id',
      'status',
    ],
  },
  {
    id: 'users',
    sqlName: 'users',
    persianTitle: '۴. جدول مشتریان و حساب‌های کاربری (users)',
    primaryKey: 'id / uid (UNIQUE)',
    foreignKeys: '—',
    columns: [
      'uid',
      'phone',
      'full_name',
      'city',
      'password_hash',
      'loyalty_points',
      'member_since',
    ],
  },
  {
    id: 'customer_addresses',
    sqlName: 'customer_addresses',
    persianTitle: '۵. جدول دفترچه آدرس مشتریان (customer_addresses)',
    primaryKey: 'id',
    foreignKeys: 'user_phone -> users(phone)',
    columns: [
      'id',
      'user_phone',
      'title',
      'recipient_name',
      'city',
      'postal_code',
      'full_address',
      'is_default',
    ],
  },
  {
    id: 'categories',
    sqlName: 'categories',
    persianTitle: '۶. جدول دپارتمان‌های کالا (categories)',
    primaryKey: 'id',
    foreignKeys: '—',
    columns: ['id', 'title', 'description', 'visual_key', 'subcategories_count'],
  },
  {
    id: 'products',
    sqlName: 'products',
    persianTitle: '۷. جدول محصولات و موجودی انبار (products)',
    primaryKey: 'id / sku',
    foreignKeys: 'category_id -> categories(id)',
    columns: [
      'id',
      'sku',
      'title',
      'category_id',
      'subcategory',
      'brand',
      'price',
      'compare_at_price',
      'stock',
    ],
  },
  {
    id: 'coupons',
    sqlName: 'coupons',
    persianTitle: '۸. جدول کدهای تخفیف (coupons)',
    primaryKey: 'code',
    foreignKeys: '—',
    columns: ['code', 'percent', 'label', 'is_active'],
  },
  {
    id: 'support_tickets',
    sqlName: 'support_tickets',
    persianTitle: '۹. جدول تیکت‌های پشتیبانی (support_tickets)',
    primaryKey: 'id',
    foreignKeys: 'user_id -> users(id)',
    columns: ['id', 'subject', 'department', 'status', 'created_at', 'last_message'],
  },
  {
    id: 'product_reviews',
    sqlName: 'product_reviews',
    persianTitle: '۱۰. جدول دیدگاه‌های خریداران (product_reviews)',
    primaryKey: 'id',
    foreignKeys: 'product_id -> products(id)',
    columns: ['id', 'product_id', 'author', 'city', 'rating', 'status', 'comment'],
  },
  {
    id: 'product_questions',
    sqlName: 'product_questions',
    persianTitle: '۱۱. جدول پرسش و پاسخ فنی (product_questions)',
    primaryKey: 'id',
    foreignKeys: 'product_id -> products(id)',
    columns: ['id', 'product_id', 'author', 'status', 'question', 'answer'],
  },
  {
    id: 'store_settings',
    sqlName: 'store_settings',
    persianTitle: '۱۲. جدول تنظیمات فروشگاه و درگاه‌ها (store_settings)',
    primaryKey: 'setting_key',
    foreignKeys: '—',
    columns: ['setting_key', 'summary', 'updated_at'],
  },
];

function sqlEsc(val: unknown): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return val ? '1' : '0';
  const s = String(val)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, '\\n');
  return `'${s}'`;
}

export const RelationalDbExplorer: React.FC<RelationalDbExplorerProps> = ({
  config,
  gatewayConfig,
  categories,
  products,
  orders,
  coupons,
  tickets,
  reviews,
  questions,
  registeredAccounts,
  onShowToast,
}) => {
  const [selectedTable, setSelectedTable] = useState<RelationalTableId>('orders');
  const [searchQuery, setSearchQuery] = useState('');

  // Build normalized rows for all 12 tables
  const tableRowsMap = useMemo<Record<RelationalTableId, Record<string, string>[]>>(() => {
    const orderItemsRows: Record<string, string>[] = [];
    const paymentTxRows: Record<string, string>[] = [];
    let itemAutoId = 1;
    let txAutoId = 1;

    for (const ord of orders) {
      for (const it of ord.items) {
        orderItemsRows.push({
          id: String(itemAutoId++),
          order_tracking_code: ord.trackingCode,
          product_id: it.productId,
          title: it.title,
          variant_name: it.variantName,
          quantity: toPersianDigits(it.quantity),
          unit_price: `${formatToman(it.unitPrice)} تومان`,
          line_total: `${formatToman(it.unitPrice * it.quantity)} تومان`,
        });
      }
      paymentTxRows.push({
        id: String(txAutoId++),
        order_tracking_code: ord.trackingCode,
        gateway: ord.paymentGateway || ord.paymentMethod,
        amount_toman: `${formatToman(ord.total)} تومان`,
        amount_rials: `${formatToman(ord.total * 10)} ریال`,
        authority: ord.paymentAuthority || `A0000${ord.trackingCode}`,
        ref_id: ord.paymentRefId || `REF-${ord.trackingCode}`,
        status: ord.paymentStatus || 'paid',
      });
    }

    const addressRows: Record<string, string>[] = [];
    for (const acc of registeredAccounts) {
      for (const addr of acc.profile.addresses || []) {
        addressRows.push({
          id: addr.id,
          user_phone: acc.phone,
          title: addr.title,
          recipient_name: addr.recipientName,
          city: addr.city,
          postal_code: addr.postalCode,
          full_address: addr.fullAddress,
          is_default: addr.isDefault ? 'بله (۱)' : 'خیر (۰)',
        });
      }
    }

    // Also include addresses from orders if not yet in registeredAccounts
    for (const ord of orders) {
      if (!addressRows.some((a) => a.user_phone === ord.customerPhone)) {
        addressRows.push({
          id: `addr_${ord.trackingCode}`,
          user_phone: ord.customerPhone,
          title: 'آدرس ثبت‌شده در سفارش',
          recipient_name: ord.customerName,
          city: ord.city,
          postal_code: ord.postalCode,
          full_address: ord.address,
          is_default: 'بله (۱)',
        });
      }
    }

    const usersRows: Record<string, string>[] = registeredAccounts.map((acc) => ({
      uid: acc.id,
      phone: acc.phone,
      full_name: acc.profile.fullName,
      city: acc.profile.city,
      password_hash: acc.passwordHash.slice(0, 14) + '...',
      loyalty_points: toPersianDigits(acc.profile.loyaltyPoints),
      member_since: acc.profile.memberSince,
    }));

    for (const ord of orders) {
      if (!usersRows.some((u) => u.phone === ord.customerPhone)) {
        usersRows.push({
          uid: `cust_${ord.customerPhone}`,
          phone: ord.customerPhone,
          full_name: ord.customerName,
          city: ord.city,
          password_hash: 'vrv2$salted...',
          loyalty_points: toPersianDigits(50),
          member_since: '۱۴۰۵',
        });
      }
    }

    return {
      orders: orders.map((o) => ({
        tracking_code: o.trackingCode,
        customer_name: o.customerName,
        customer_phone: o.customerPhone,
        city: o.city,
        shipping_method: o.shippingMethod === 'tipax' ? 'تیپاکس' : 'پست پیشتاز',
        total: `${formatToman(o.total)} تومان`,
        payment_method: o.paymentMethod,
        payment_status: o.paymentStatus || 'paid',
        payment_ref_id: o.paymentRefId || '—',
        status: o.status,
        created_at: o.createdAt,
      })),
      order_items: orderItemsRows,
      payment_transactions: paymentTxRows,
      users: usersRows,
      customer_addresses: addressRows,
      categories: categories.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        visual_key: c.visualKey,
        subcategories_count: `${toPersianDigits(c.subcategories.length)} زیردسته`,
      })),
      products: products.map((p) => ({
        id: p.id,
        sku: p.sku,
        title: p.title,
        category_id: p.category,
        subcategory: p.subcategory,
        brand: p.brand,
        price: `${formatToman(p.price)} تومان`,
        compare_at_price: p.compareAtPrice ? `${formatToman(p.compareAtPrice)} تومان` : '—',
        stock: toPersianDigits(p.stock),
      })),
      coupons: coupons.map((c) => ({
        code: c.code,
        percent: `${toPersianDigits(c.percent)}٪`,
        label: c.label,
        is_active: 'فعال (۱)',
      })),
      support_tickets: tickets.map((t) => ({
        id: t.id,
        subject: t.subject,
        department: t.department,
        status: t.status,
        created_at: t.createdAt,
        last_message: t.userMessage,
      })),
      product_reviews: reviews.map((r) => ({
        id: r.id,
        product_id: r.productId,
        author: r.author,
        city: r.city,
        rating: `${toPersianDigits(r.rating)} از ۵`,
        status: r.status || 'approved',
        comment: r.comment,
      })),
      product_questions: questions.map((q) => ({
        id: q.id,
        product_id: q.productId,
        author: q.asker,
        status: q.status || 'approved',
        question: q.question,
        answer: q.answer || 'در انتظار پاسخ',
      })),
      store_settings: [
        {
          setting_key: 'theme_config',
          summary: `${config.storeName} | پشتیبانی: ${config.supportPhone}`,
          updated_at: 'همگام‌سازی زنده',
        },
        {
          setting_key: 'gateway_config',
          summary: `درگاه فعال شاپرک: ${gatewayConfig.activeProvider} (${gatewayConfig.ipgMode})`,
          updated_at: 'همگام‌سازی زنده',
        },
      ],
    };
  }, [
    orders,
    registeredAccounts,
    categories,
    products,
    coupons,
    tickets,
    reviews,
    questions,
    config,
    gatewayConfig,
  ]);

  const activeMeta =
    RELATIONAL_TABLES_META.find((t) => t.id === selectedTable) ||
    RELATIONAL_TABLES_META[0];

  const activeRows = useMemo(() => {
    const rows = tableRowsMap[selectedTable] || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      Object.values(row).some((val) => String(val).toLowerCase().includes(q))
    );
  }, [tableRowsMap, selectedTable, searchQuery]);

  // Generate complete MySQL / MariaDB .sql file for cPanel phpMyAdmin
  const handleDownloadMysqlSqlDump = () => {
    const lines: string[] = [
      '-- ============================================================================',
      '-- Varvasayel (varvasayel.ir) — Full Relational MySQL / MariaDB Database Dump',
      `-- Generated At: ${new Date().toISOString()}`,
      '-- Compatible with cPanel phpMyAdmin (UTF8MB4 + Foreign Keys)',
      '-- ============================================================================',
      'SET NAMES utf8mb4;',
      'SET FOREIGN_KEY_CHECKS = 0;',
      '',
      'CREATE TABLE IF NOT EXISTS `users` (',
      '  `id` INT AUTO_INCREMENT PRIMARY KEY,',
      '  `uid` VARCHAR(128) NOT NULL UNIQUE,',
      '  `phone` VARCHAR(32) NOT NULL UNIQUE,',
      '  `full_name` VARCHAR(191) NOT NULL,',
      '  `email` VARCHAR(191) NOT NULL DEFAULT "",',
      '  `password_hash` VARCHAR(255) NOT NULL DEFAULT "",',
      '  `national_code` VARCHAR(32) NOT NULL DEFAULT "—",',
      '  `city` VARCHAR(96) NOT NULL DEFAULT "تهران",',
      '  `loyalty_points` INT NOT NULL DEFAULT 50,',
      '  `member_since` VARCHAR(64) NOT NULL DEFAULT "۱۴۰۵",',
      '  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `customer_addresses` (',
      '  `id` VARCHAR(96) PRIMARY KEY,',
      '  `user_phone` VARCHAR(32) NOT NULL,',
      '  `title` VARCHAR(128) NOT NULL,',
      '  `recipient_name` VARCHAR(191) NOT NULL,',
      '  `phone` VARCHAR(32) NOT NULL,',
      '  `city` VARCHAR(96) NOT NULL,',
      '  `postal_code` VARCHAR(32) NOT NULL,',
      '  `full_address` TEXT NOT NULL,',
      '  `is_default` TINYINT(1) NOT NULL DEFAULT 1',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `categories` (',
      '  `id` VARCHAR(64) PRIMARY KEY,',
      '  `title` VARCHAR(191) NOT NULL,',
      '  `description` TEXT NOT NULL,',
      '  `visual_key` VARCHAR(64) NOT NULL,',
      '  `subcategories_json` TEXT NOT NULL',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `products` (',
      '  `id` VARCHAR(96) PRIMARY KEY,',
      '  `sku` VARCHAR(64) NOT NULL,',
      '  `title` VARCHAR(255) NOT NULL,',
      '  `category_id` VARCHAR(64) NOT NULL,',
      '  `subcategory` VARCHAR(191) NOT NULL,',
      '  `brand` VARCHAR(191) NOT NULL,',
      '  `price` BIGINT NOT NULL,',
      '  `compare_at_price` BIGINT NULL,',
      '  `stock` INT NOT NULL DEFAULT 10,',
      '  `image` TEXT NOT NULL,',
      '  CONSTRAINT `fk_products_category` FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON DELETE CASCADE',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `coupons` (',
      '  `code` VARCHAR(64) PRIMARY KEY,',
      '  `percent` INT NOT NULL,',
      '  `label` VARCHAR(255) NOT NULL,',
      '  `is_active` TINYINT(1) NOT NULL DEFAULT 1',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `orders` (',
      '  `id` INT AUTO_INCREMENT PRIMARY KEY,',
      '  `tracking_code` VARCHAR(64) NOT NULL UNIQUE,',
      '  `customer_name` VARCHAR(191) NOT NULL,',
      '  `customer_phone` VARCHAR(32) NOT NULL,',
      '  `city` VARCHAR(96) NOT NULL,',
      '  `address` TEXT NOT NULL,',
      '  `postal_code` VARCHAR(32) NOT NULL,',
      '  `shipping_method` VARCHAR(32) NOT NULL DEFAULT "pishtaz",',
      '  `subtotal` BIGINT NOT NULL,',
      '  `discount_amount` BIGINT NOT NULL DEFAULT 0,',
      '  `shipping_cost` BIGINT NOT NULL DEFAULT 0,',
      '  `total` BIGINT NOT NULL,',
      '  `coupon_code` VARCHAR(64) NULL,',
      '  `payment_method` VARCHAR(32) NOT NULL,',
      '  `payment_status` VARCHAR(32) NOT NULL DEFAULT "paid",',
      '  `payment_gateway` VARCHAR(64) NOT NULL DEFAULT "zarinpal",',
      '  `payment_authority` VARCHAR(128) NULL,',
      '  `payment_ref_id` VARCHAR(128) NULL,',
      '  `status` VARCHAR(32) NOT NULL DEFAULT "pending",',
      '  `created_at_label` VARCHAR(64) NOT NULL,',
      '  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `order_items` (',
      '  `id` INT AUTO_INCREMENT PRIMARY KEY,',
      '  `order_tracking_code` VARCHAR(64) NOT NULL,',
      '  `product_id` VARCHAR(96) NOT NULL,',
      '  `title` VARCHAR(255) NOT NULL,',
      '  `variant_name` VARCHAR(191) NOT NULL,',
      '  `quantity` INT NOT NULL,',
      '  `unit_price` BIGINT NOT NULL,',
      '  `image` TEXT NOT NULL,',
      '  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_tracking_code`) REFERENCES `orders`(`tracking_code`) ON DELETE CASCADE',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `payment_transactions` (',
      '  `id` INT AUTO_INCREMENT PRIMARY KEY,',
      '  `order_tracking_code` VARCHAR(64) NOT NULL,',
      '  `gateway` VARCHAR(64) NOT NULL,',
      '  `amount_toman` BIGINT NOT NULL,',
      '  `amount_rials` BIGINT NOT NULL,',
      '  `authority` VARCHAR(128) NOT NULL,',
      '  `ref_id` VARCHAR(128) NOT NULL,',
      '  `status` VARCHAR(32) NOT NULL DEFAULT "verified",',
      '  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,',
      '  CONSTRAINT `fk_tx_order` FOREIGN KEY (`order_tracking_code`) REFERENCES `orders`(`tracking_code`) ON DELETE CASCADE',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `support_tickets` (',
      '  `id` VARCHAR(64) PRIMARY KEY,',
      '  `subject` VARCHAR(255) NOT NULL,',
      '  `department` VARCHAR(64) NOT NULL,',
      '  `status` VARCHAR(32) NOT NULL DEFAULT "pending",',
      '  `created_at` VARCHAR(64) NOT NULL,',
      '  `last_message` TEXT NOT NULL,',
      '  `admin_reply` TEXT NULL',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `product_reviews` (',
      '  `id` VARCHAR(96) PRIMARY KEY,',
      '  `product_id` VARCHAR(96) NOT NULL,',
      '  `author` VARCHAR(191) NOT NULL,',
      '  `city` VARCHAR(96) NOT NULL,',
      '  `rating` INT NOT NULL DEFAULT 5,',
      '  `comment` TEXT NOT NULL,',
      '  `status` VARCHAR(32) NOT NULL DEFAULT "approved",',
      '  `created_at` VARCHAR(64) NOT NULL',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `product_questions` (',
      '  `id` VARCHAR(96) PRIMARY KEY,',
      '  `product_id` VARCHAR(96) NOT NULL,',
      '  `author` VARCHAR(191) NOT NULL,',
      '  `question` TEXT NOT NULL,',
      '  `answer` TEXT NULL,',
      '  `status` VARCHAR(32) NOT NULL DEFAULT "approved",',
      '  `created_at` VARCHAR(64) NOT NULL',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
      'CREATE TABLE IF NOT EXISTS `store_settings` (',
      '  `setting_key` VARCHAR(96) PRIMARY KEY,',
      '  `setting_value` LONGTEXT NOT NULL,',
      '  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;',
      '',
    ];

    for (const c of categories) {
      lines.push(
        `REPLACE INTO \`categories\` (\`id\`, \`title\`, \`description\`, \`visual_key\`, \`subcategories_json\`) VALUES (${sqlEsc(
          c.id
        )}, ${sqlEsc(c.title)}, ${sqlEsc(c.description)}, ${sqlEsc(
          c.visualKey
        )}, ${sqlEsc(JSON.stringify(c.subcategories))});`
      );
    }

    for (const p of products) {
      lines.push(
        `REPLACE INTO \`products\` (\`id\`, \`sku\`, \`title\`, \`category_id\`, \`subcategory\`, \`brand\`, \`price\`, \`compare_at_price\`, \`stock\`, \`image\`) VALUES (${sqlEsc(
          p.id
        )}, ${sqlEsc(p.sku)}, ${sqlEsc(p.title)}, ${sqlEsc(p.category)}, ${sqlEsc(
          p.subcategory
        )}, ${sqlEsc(p.brand)}, ${p.price}, ${
          p.compareAtPrice ?? 'NULL'
        }, ${p.stock}, ${sqlEsc(p.image)});`
      );
    }

    for (const cp of coupons) {
      lines.push(
        `REPLACE INTO \`coupons\` (\`code\`, \`percent\`, \`label\`, \`is_active\`) VALUES (${sqlEsc(
          cp.code
        )}, ${cp.percent}, ${sqlEsc(cp.label)}, 1);`
      );
    }

    for (const o of orders) {
      lines.push(
        `REPLACE INTO \`orders\` (\`tracking_code\`, \`customer_name\`, \`customer_phone\`, \`city\`, \`address\`, \`postal_code\`, \`shipping_method\`, \`subtotal\`, \`discount_amount\`, \`shipping_cost\`, \`total\`, \`coupon_code\`, \`payment_method\`, \`payment_status\`, \`payment_gateway\`, \`payment_authority\`, \`payment_ref_id\`, \`status\`, \`created_at_label\`) VALUES (${sqlEsc(
          o.trackingCode
        )}, ${sqlEsc(o.customerName)}, ${sqlEsc(o.customerPhone)}, ${sqlEsc(
          o.city
        )}, ${sqlEsc(o.address)}, ${sqlEsc(o.postalCode)}, ${sqlEsc(
          o.shippingMethod || 'pishtaz'
        )}, ${o.subtotal}, ${o.discountAmount}, ${o.shippingCost}, ${o.total}, ${sqlEsc(
          o.couponCode ?? null
        )}, ${sqlEsc(o.paymentMethod)}, ${sqlEsc(
          o.paymentStatus || 'paid'
        )}, ${sqlEsc(o.paymentGateway || 'zarinpal')}, ${sqlEsc(
          o.paymentAuthority ?? null
        )}, ${sqlEsc(o.paymentRefId ?? null)}, ${sqlEsc(o.status)}, ${sqlEsc(
          o.createdAt
        )});`
      );
      for (const it of o.items) {
        lines.push(
          `INSERT INTO \`order_items\` (\`order_tracking_code\`, \`product_id\`, \`title\`, \`variant_name\`, \`quantity\`, \`unit_price\`, \`image\`) VALUES (${sqlEsc(
            o.trackingCode
          )}, ${sqlEsc(it.productId)}, ${sqlEsc(it.title)}, ${sqlEsc(
            it.variantName
          )}, ${it.quantity}, ${it.unitPrice}, ${sqlEsc(it.image)});`
        );
      }
      lines.push(
        `INSERT INTO \`payment_transactions\` (\`order_tracking_code\`, \`gateway\`, \`amount_toman\`, \`amount_rials\`, \`authority\`, \`ref_id\`, \`status\`) VALUES (${sqlEsc(
          o.trackingCode
        )}, ${sqlEsc(o.paymentGateway || o.paymentMethod)}, ${o.total}, ${
          o.total * 10
        }, ${sqlEsc(o.paymentAuthority || `AUTH-${o.trackingCode}`)}, ${sqlEsc(
          o.paymentRefId || `REF-${o.trackingCode}`
        )}, ${sqlEsc(o.paymentStatus || 'paid')});`
      );
    }

    lines.push('SET FOREIGN_KEY_CHECKS = 1;');

    const blob = new Blob([lines.join('\n')], {
      type: 'application/sql;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `varvasayel_mysql_relational_db_${Date.now()}.sql`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    onShowToast?.(
      'فایل دیتابیس رابطه‌ای MySQL (.sql) شامل هر ۱۲ جدول و کلیدهای خارجی دانلود شد ✓'
    );
  };

  return (
    <div className="rounded-[28px] bg-white border border-[#E2E8F0] p-5 sm:p-7 space-y-5 shadow-2xs">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-extrabold text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              موتور دیتابیس رابطه‌ای خودکار (Self-Initializing Relational SQL) — بدون نیاز به ساخت دستی در سی‌پنل
            </span>
          </div>
          <h2 className="text-lg font-black text-[#141229]">
            کاوشگر زنده ۱۲ جدول دیتابیس رابطه‌ای فروشگاه (Relational Database Explorer)
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
            در هاست سی‌پنل نیازی به ساخت دستی دیتابیس ندارید؛ فایل <code className="font-mono text-[#6D28D9]">api/store.php</code> به‌طور خودکار پایگاه داده رابطه‌ای <code className="font-mono text-[#0D9488]">api/storage/varvasayel_relational.sqlite</code> را با ۱۲ جدول استاندارد و کلیدهای خارجی (<code className="font-mono">FOREIGN KEY</code>) می‌سازد. در زیر می‌توانید تمام ۱۲ جدول و رکوردهای زنده را مستقیماً مشاهده و مدیریت کنید یا خروجی <code className="font-mono">.sql</code> مخصوص phpMyAdmin دریافت نمایید:
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadMysqlSqlDump}
          className="inline-flex items-center gap-2 rounded-2xl bg-[#141229] hover:bg-[#6D28D9] text-white px-4 py-2.5 text-xs font-black transition-colors shadow-xs cursor-pointer shrink-0"
        >
          <FileCode2 className="w-4 h-4 text-emerald-400" />
          <span>دانلود خروجی کامل SQL برای phpMyAdmin (.sql)</span>
        </button>
      </div>

      {/* 12 Relational Table Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {RELATIONAL_TABLES_META.map((tbl) => {
          const count = (tableRowsMap[tbl.id] || []).length;
          const isSelected = selectedTable === tbl.id;
          return (
            <button
              key={tbl.id}
              type="button"
              onClick={() => {
                setSelectedTable(tbl.id);
                setSearchQuery('');
              }}
              className={`rounded-2xl border p-3 text-right transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                isSelected
                  ? 'bg-[#141229] text-white border-[#141229] shadow-sm'
                  : 'bg-[#FAF9F6] hover:bg-slate-100 text-slate-700 border-slate-200/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-[11px] font-bold text-[#0D9488] bg-white/90 rounded-md px-1.5 py-0.5">
                  {tbl.sqlName}
                </span>
                <span
                  className={`text-[11px] font-black tabular-nums rounded-full px-2 py-0.5 ${
                    isSelected
                      ? 'bg-[#6D28D9] text-white'
                      : 'bg-slate-200/80 text-slate-700'
                  }`}
                >
                  {toPersianDigits(count)} رکورد
                </span>
              </div>
              <span className="text-xs font-extrabold leading-snug">
                {tbl.persianTitle}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Table Schema & Search Bar */}
      <div className="rounded-2xl bg-[#FAF9F6] border border-slate-200 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 font-black text-[#141229]">
              <Table2 className="w-4 h-4 text-[#6D28D9]" />
              <span>جدول فعال: {activeMeta.persianTitle}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-mono text-slate-700">
              <KeyRound className="w-3 h-3 text-amber-600" />
              <span>PK: {activeMeta.primaryKey}</span>
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-mono text-slate-700">
              <Layers className="w-3 h-3 text-[#0D9488]" />
              <span>FK: {activeMeta.foreignKeys}</span>
            </span>
          </div>

          <div className="relative w-full sm:w-64">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`جستجو در جدول ${activeMeta.sqlName}...`}
              className="ds-input w-full !bg-white pr-8 pl-3 py-1.5 text-xs"
            />
            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Live Records Data Grid */}
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto max-h-96">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-100 text-slate-700 font-black border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-2.5 px-3 text-center w-12">#</th>
                {activeMeta.columns.map((col) => (
                  <th key={col} className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeMeta.columns.length + 1}
                    className="py-8 text-center text-slate-400 font-bold"
                  >
                    رکوردی در این جدول با عبارت جستجوشده یافت نشد.
                  </td>
                </tr>
              ) : (
                activeRows.slice(0, 60).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/90 transition-colors">
                    <td className="py-2.5 px-3 text-center font-mono-num text-slate-400 font-bold">
                      {toPersianDigits(idx + 1)}
                    </td>
                    {activeMeta.columns.map((col) => (
                      <td
                        key={col}
                        className="py-2.5 px-3 text-slate-700 font-medium max-w-xs truncate"
                        title={row[col] || ''}
                      >
                        {row[col] || '—'}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
