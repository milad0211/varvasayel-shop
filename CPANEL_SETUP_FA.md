# راهنمای جامع استقرار، امنیت و راه‌اندازی نسخه پروداکشن فروشگاه وروسایل (`varvasayel.ir`) — نسخه v5.2

این راهنما نحوه استقرار امن دیتابیس **MySQL PDO**، پیکربندی رمز و پین اولیه پنل مدیریت در `api/config.php`، بومی‌سازی تصاویر روی هاست، اتصال درگاه رسمی **شاپرک (زیبال / زرین‌پال)** و همگام‌سازی خودکار روزانه با **میهن‌استور** را در ۶ گام دقیق توضیح می‌دهد.

---

## گام ۱: ساخت دیتابیس MySQL و تنظیم الزامی `api/config.php`
1. وارد پنل هاست سی‌پنل (`cPanel`) خود شوید و از بخش **MySQL® Database Wizard** یک دیتابیس و یک کاربر دیتابیس با دسترسی کامل (`ALL PRIVILEGES`) بسازید.
2. در **File Manager** به مسیر `public_html/api/` بروید و یک کپی از فایل `config.example.php` با نام **`config.php`** ایجاد کنید.
3. مقادیر زیر را در `public_html/api/config.php` مقداردهی نمایید:
   * **`db`**: مشخصات دیتابیس MySQL و اطمینان از فعال بودن `'strict_mysql' => true` (برای جلوگیری از سوییچ خاموش روی SQLite در محیط پروداکشن).
   * **`security`**:
     * سه کلید تصادفی ۶۴ کاراکتری (تولیدشده با دستور `openssl rand -hex 32`) برای `ADMIN_JWT_SECRET`، `CUSTOMER_JWT_SECRET` و `CRON_SECRET_KEY`.
     * رمز عبور اولیه مدیر در `ADMIN_DEFAULT_PASSWORD` (حداقل ۱۲ کاراکتر) و پین ۶ رقمی مدیر در `ADMIN_DEFAULT_PIN` (در کد منبع هیچ رمز یا پین پیش‌فرضی هاردکد نشده است؛ ورود اولیه به پنل مدیریت منوط به تنظیم این دو مقدار در `api/config.php` است).
     * حفظ مقدار `'ALLOW_OTA_DEPLOY' => false` در محیط Production جهت مسدود بودن بازنویسی فایل از طریق HTTP.
   * **`gateways`**: کد مرچنت درگاه رسمی زیبال (`zibal_merchant_id`) یا زرین‌پال (`zarinpal_merchant_id`). تسویه سفارش‌ها به‌طور پیش‌فرض صرفاً از طریق درگاه آنلاین شاپرک (`online`) قفل شده است (`'enable_cod_payment' => false`).
   * **`commerce`**: فرمول قیمت‌گذاری پیش‌فرض روی `'pricing_mode' => 'markup'` (حاشیه سود ۳۵٪ تا ۴۵٪ روی قیمت خرید + کف سود ناخالص حداقل ۱۵۰,۰۰۰ تومان و ارسال رایگان برای سفارش‌های بالای ۳,۵۰۰,۰۰۰ تومان) تنظیم شده است.
   > **نکته امنیتی:** فایل `api/config.php` توسط `.htaccess` در برابر هرگونه دسترسی مستقیم وب محافظت شده است.

---

## گام ۲: ایمپورت اسکیمای جداول دیتابیس (`api/varvasayel-mysql-schema.sql`)
1. در سی‌پنل وارد **phpMyAdmin** شوید و دیتابیس ساخته‌شده در گام اول را انتخاب کنید.
2. از تب **Import** فایل زیر را انتخاب و ایمپورت نمایید:
   ```text
   public_html/api/varvasayel-mysql-schema.sql
   ```
3. با این کار ۹ جدول استاندارد با موتور `InnoDB` و یونیکد فارسی `utf8mb4_unicode_ci` (`products`, `orders`, `order_items`, `transactions`, `installment_requests`, `sync_logs`, `settings`, `admin_users`, `stock_reservations`) ایجاد می‌شوند.

---

## گام ۳: اجرای یک‌باره اسکریپت مهاجرت داده‌ها (`migrate_json_to_mysql.php`)
برای انتقال اولیه و بدون تکرار (Idempotent) تمامی ۱۳۹ محصول پاک‌سازی‌شده، دسته‌بندی‌ها و تنظیمات از فایل `api/storage/varvasayel_store_db.json` به جداول MySQL، یک بار دستور زیر را در ترمینال سی‌پنل اجرا کنید (یا با هدر `X-Cron-Secret` فراخوانی نمایید):

```bash
/usr/local/bin/php /home/USERNAME/public_html/api/migrate_json_to_mysql.php
```
یا از طریق HTTPS با کلید `CRON_SECRET_KEY`:
```bash
curl -H "X-Cron-Secret: YOUR_CRON_SECRET_KEY" "https://varvasayel.ir/api/migrate_json_to_mysql.php"
```

---

## گام ۴: بومی‌سازی یک‌باره تصاویر کالاها روی هاست (`api/localize_images.php`)
برای دانلود خودکار تصاویر خارجی محصولات و ذخیره آن‌ها در پوشه محلی `public_html/uploads/products/` (که توسط `public_html/uploads/.htaccess` در برابر اجرای هرگونه اسکریپت PHP محافظت شده است)، یک بار دستور زیر را در **Terminal / SSH** سی‌پنل اجرا کنید:

```bash
/usr/local/bin/php /home/USERNAME/public_html/api/localize_images.php
```
> **توصیه امنیتی پس از اتمام دانلود:** پس از اجرای موفقیت‌آمیز و بومی‌سازی تصاویر در `uploads/products/`، فایل `public_html/api/localize_images.php` را از روی هاست حذف کنید.

---

## گام ۵: تنظیم کرون‌جاب روزانه همگام‌سازی قیمت و موجودی (`api/sync_mihanstore.php`)
1. در سی‌پنل وارد بخش **Cron Jobs** شوید.
2. زمان اجرا را روی **Once Per Day** (مثلاً ساعت `03:30` بامداد: `30 3 * * *`) تنظیم کنید.
3. در فیلد **Command** دستور زیر را قرار دهید:
   ```bash
   /usr/local/bin/php /home/USERNAME/public_html/api/sync_mihanstore.php >/dev/null 2>&1
   ```
   * این اسکریپت فقط ۱۲۱ محصول دارای شناسه عددی معتبر میهن‌استور (`auto_sync = 1`) را بررسی می‌کند (۱۸ کالای غیرعددی `sup-*` و `src-*` روی `auto_sync = 0` قفل هستند)، سپر نوسان ±۲۵٪ را اعمال می‌نماید و خلاصه اجرا را به تلگرام مدیر ارسال می‌کند.

---

## گام ۶: نقشه سایت پویا برای Google Search Console
* **آدرس نقشه سایت پویا (نگاشت‌شده در `.htaccess` به `api/sitemap.php`):**
  `https://varvasayel.ir/sitemap.xml`
* توجه داشته باشید هیچ فایل ایستایی با نام `sitemap.xml` نباید در ریشه `public_html` وجود داشته باشد تا قانون Rewrite به `api/sitemap.php` همیشه لیست زنده محصولات MySQL را به گوگل تحویل دهد.

