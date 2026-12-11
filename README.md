# Varvasayel — فروشگاه اینترنتی وروسایل (`varvasayel.ir`)

[![Website](https://img.shields.io/badge/Website-varvasayel.ir-6D28D9?style=for-the-badge)](https://varvasayel.ir/)
[![Blog](https://img.shields.io/badge/Magazine-Buying%20Guides-0D9488?style=for-the-badge)](https://varvasayel.ir/blog)
[![RSS](https://img.shields.io/badge/RSS-Feed-F97316?style=for-the-badge)](https://varvasayel.ir/feed.xml)

**فروشگاه اینترنتی وروسایل ([varvasayel.ir](https://varvasayel.ir/))** پلتفرم تخصصی فروش آنلاین لوازم کاربردی خانه و آشپزخانه، ابزار شارژی و تعمیرات، گجت‌های دیجیتال و امنیتی، تجهیزات پایش سلامت خانگی، لوازم جانبی خودرو و تجهیزات سفر در ایران با پرداخت امن شاپرک، ارسال سریع سراسری و ۷ روز ضمانت بازگشت کالا است.

## لینک‌های رسمی و بخش‌های کلیدی
- **صفحه اصلی فروشگاه:** https://varvasayel.ir/
- **جشنواره فروش ویژه شب یلدا ۱۴۰۵:** https://varvasayel.ir/yalda
- **مجله تخصصی و راهنمای خرید (۱۶ راهنمای جامع):** https://varvasayel.ir/blog
  - [راهنمای جامع خرید جت فن شارژی توربو ۴۸ ولت](https://varvasayel.ir/blog/turbo-jet-fan-48v-buying-guide-car-home-cleaning)
  - [راهنمای خرید و نصب دوربین مداربسته لامپی بی‌سیم V380 و مینی A9](https://varvasayel.ir/blog/wireless-bulb-security-camera-v380-a9-buying-setup-guide)
  - [راهنمای خرید دریل شارژی ۴۷ تکه و جعبه بکس ۴۶ پارچه خانگی](https://varvasayel.ir/blog/home-cordless-drill-47pcs-socket-wrench-toolbox-buying-guide)
- **دسته‌بندی‌های فروشگاه:**
  - [لوازم خانه، آشپزخانه و ابزار](https://varvasayel.ir/shop/home_living)
  - [لوازم دیجیتال و گجت هوشمند](https://varvasayel.ir/shop/digital)
  - [سلامت و مراقبت شخصی](https://varvasayel.ir/shop/personal_care)
  - [تجهیزات و لوازم خودرو](https://varvasayel.ir/shop/automotive)
  - [مد، پوشاک و اکسسوری](https://varvasayel.ir/shop/fashion)
  - [ورزش، سفر و کمپینگ](https://varvasayel.ir/shop/sports_leisure)
- **فیدها و منابع ماشینی:**
  - Sitemap XML: https://varvasayel.ir/sitemap.xml
  - RSS 2.0 Feed: https://varvasayel.ir/feed.xml
  - AI / GEO Directory (`llms.txt`): https://varvasayel.ir/llms.txt
  - Torob & Emalls Feed API: https://varvasayel.ir/api/torob/products
- **صفحه رسمی برند در ویرگول:** https://virgool.ir/@milad.mashayekhi1
- **یادداشت‌های منتشرشده در تلگراف (Telegra.ph):**
  - [راهنمای خشک‌کردن بی‌تماس خودرو و جت فن شارژی ۴۸ ولت](https://telegra.ph/راهنمای-سریع-خشک‌کردن-بدون-خط‌وخش-خودرو-و-کاربرد-جت-فن-شارژی-۴۸-ولت-12-11)
  - [مقایسه دوربین لامپی بی‌سیم V380 با مینی دوربین A9](https://telegra.ph/مقایسه-سریع-دوربین-مداربسته-لامپی-بی‌سیم-V380-با-مینی-دوربین-A9-بدون-سیم‌کشی-12-11)
  - [چک‌لیست جعبه ابزار خانگی: دریل شارژی ۴۷ تکه و بکس ۴۶ پارچه CR-V](https://telegra.ph/چک‌لیست-چیدمان-جعبه-ابزار-خانگی-دریل-شارژی-۴۷-تکه-تاشو-و-جعبه-بکس-۴۶-پارچه-CR-V-12-11)
  - [راهنمای هدیه کاربردی شب یلدا ۱۴۰۵ و لوازم زمستانی](https://telegra.ph/راهنمای-انتخاب-هدیه-کاربردی-شب-یلدا-۱۴۰۵-و-لوازم-ضروری-زمستان-بر-اساس-بودجه-12-11)

## معماری فنی پروژه
- **Frontend:** React 19 + TypeScript + Vite 6 + Tailwind CSS v4 (RTL `fa-IR`, Code-Split, Instant SSR Hero Shell)
- **Backend & SSR SEO Layer:** PHP 8.2+ + MySQL PDO (Full Server-Side Canonical, OpenGraph, `Product` / `Merchant Listings` / `BlogPosting` / `FAQPage` JSON-LD)
- **Integrations:** Zibal/Shaparak IPG, Card-to-Card Receipt Workflow, SMS.ir Verification & Order Notifications, Automated 4x Daily MihanStore Stock & Price Sync via GitHub Actions.
