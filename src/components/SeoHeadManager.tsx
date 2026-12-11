import { useEffect } from 'react';
import { FAQ_ITEMS, getCategoryLabel } from '../data/initialStoreData';
import { SEO_PRODUCT_META_OVERRIDES } from '../data/seoProductMetaOverrides';
import {
  AppView,
  BlogPost,
  CategoryId,
  CategoryMeta,
  Product,
  StaticPageId,
  ThemeConfig,
} from '../types';
import {
  getProductRatingMeta,
  getSeededProductQuestions,
  getSeededProductReviews,
} from '../utils/productSocialProof';
import { getCategoryHref, getProductHref } from '../utils/urlRouter';

interface SeoHeadManagerProps {
  activeView: AppView;
  config: ThemeConfig;
  selectedProduct: Product;
  selectedBlogPost?: BlogPost | null;
  shopCategory: CategoryId;
  shopSubcategory: string;
  activeStaticPage: StaticPageId;
  categories: CategoryMeta[];
  products: Product[];
}

function setMetaTag(attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonicalLink(url: string) {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function toAbsoluteUrl(baseUrl: string, rawPath: string): string {
  if (!rawPath) return `${baseUrl}/assets/images/varvasayel_luxury_logo_1795549406078.jpg`;
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://')) {
    return rawPath;
  }
  return `${baseUrl}${rawPath.startsWith('/') ? '' : '/'}${rawPath}`;
}

export function SeoHeadManager({
  activeView,
  config,
  selectedProduct,
  selectedBlogPost,
  shopCategory,
  shopSubcategory,
  activeStaticPage,
  categories,
  products,
}: SeoHeadManagerProps) {
  useEffect(() => {
    const baseUrl = `https://${config.storeSlug ? (config.storeSlug.includes('.') ? config.storeSlug : `${config.storeSlug}.ir`) : 'varvasayel.ir'}`;
    const logoUrl = `${baseUrl}/assets/images/varvasayel_luxury_logo_1795549406078.jpg`;
    const paymentHeadline = 'با پرداخت امن شاپرک و ارسال سریع سراسری';
    let pageTitle = `${config.storeName} — فروشگاه تخصصی لوازم خانه، آشپزخانه، دیجیتال و گجت ${paymentHeadline}`;
    let pageDescription = `فروشگاه اینترنتی ${config.storeName} (varvasayel.ir)؛ مرجع خرید آنلاین لوازم خانه و آشپزخانه، ابزار، گجت دیجیتال، سلامت و لوازم خودرو با ضمانت اصالت، ارسال سریع سراسری و تسویه امن از طریق درگاه بانکی شاپرک.`;
    let pageKeywords =
      'وروسایل, فروشگاه اینترنتی وروسایل, لوازم خانه و آشپزخانه, گجت هوشمند, لوازم خودرو, ابزار کاربردی, خرید آنلاین لوازم منزل';
    let canonicalUrl = `${baseUrl}/`;
    let ogType = 'website';
    let ogImage = logoUrl;
    const isPrivateView =
      activeView === 'account' ||
      activeView === 'admin' ||
      activeView === 'compare' ||
      activeView === 'tracking';

    const jsonLdGraph: Record<string, unknown>[] = [
      {
        '@type': 'OnlineStore',
        '@id': `${baseUrl}/#organization`,
        name: config.storeName,
        alternateName: 'Varvasayel Online Store',
        url: baseUrl,
        logo: {
          '@type': 'ImageObject',
          url: logoUrl,
        },
        image: logoUrl,
        telephone: config.supportPhone,
        email: config.supportEmail,
        sameAs: [
          'https://virgool.ir/@milad.mashayekhi1',
          'https://github.com/milad0211/varvasayel-shop',
        ],
        priceRange: '$$',
        currenciesAccepted: 'IRR',
        areaServed: 'IR',
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: config.supportPhone,
          contactType: 'customer service',
          areaServed: 'IR',
          availableLanguage: 'Persian',
        },
        address: {
          '@type': 'PostalAddress',
          addressLocality: config.cityLabel,
          streetAddress: config.storeAddress,
          addressCountry: 'IR',
        },
      },
      {
        '@type': 'WebSite',
        '@id': `${baseUrl}/#website`,
        url: baseUrl,
        name: config.storeName,
        inLanguage: 'fa-IR',
        publisher: { '@id': `${baseUrl}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${baseUrl}/shop/all?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
    ];

    if (activeView === 'store') {
      jsonLdGraph.push({
        '@type': 'ItemList',
        name: `محصولات پرفروش ${config.storeName}`,
        itemListElement: products.slice(0, 12).map((p, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${baseUrl}${getProductHref(p)}`,
          name: p.title,
        })),
      });

      jsonLdGraph.push({
        '@type': 'FAQPage',
        mainEntity: FAQ_ITEMS.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: {
            '@type': 'Answer',
            text: item.a,
          },
        })),
      });
    } else if (activeView === 'product' && selectedProduct) {
      const catLabel = getCategoryLabel(selectedProduct.category, categories);
      const ratingMeta = getProductRatingMeta(selectedProduct);
      const seededReviews = getSeededProductReviews(selectedProduct);
      const seededQuestions = getSeededProductQuestions(
        selectedProduct,
        config.storeName
      );

      const ctrMeta = SEO_PRODUCT_META_OVERRIDES[selectedProduct.id];
      pageTitle =
        ctrMeta?.metaTitle ||
        `خرید ${selectedProduct.title} | قیمت، مشخصات و ضمانت اصالت — ${config.storeName}`;
      pageDescription =
        ctrMeta?.metaDescription ||
        `خرید اینترنتی ${selectedProduct.title} از برند ${selectedProduct.brand} در دسته ${catLabel} (${selectedProduct.subcategory}) با قیمت ${selectedProduct.price.toLocaleString('fa-IR')} تومان، پرداخت امن شاپرک و ${selectedProduct.warranty} در فروشگاه ${config.storeName}.`;
      pageKeywords = [
        selectedProduct.title,
        `خرید ${selectedProduct.title}`,
        `قیمت ${selectedProduct.title}`,
        selectedProduct.subcategory,
        catLabel,
        selectedProduct.brand,
        config.storeName,
      ].join(', ');
      canonicalUrl = `${baseUrl}${getProductHref(selectedProduct)}`;
      ogType = 'product';
      ogImage = toAbsoluteUrl(baseUrl, selectedProduct.image);

      const productImages =
        selectedProduct.images && selectedProduct.images.length > 0
          ? selectedProduct.images.map((img) => toAbsoluteUrl(baseUrl, img))
          : [ogImage];

      jsonLdGraph.push({
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'خانه', item: `${baseUrl}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: catLabel,
            item: `${baseUrl}${getCategoryHref(selectedProduct.category)}`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: selectedProduct.subcategory,
            item: `${baseUrl}${getCategoryHref(selectedProduct.category, selectedProduct.subcategory)}`,
          },
          {
            '@type': 'ListItem',
            position: 4,
            name: selectedProduct.title,
            item: canonicalUrl,
          },
        ],
      });

      const googleCategoryMap: Record<string, string> = {
        home_living: 'Home & Garden',
        digital: 'Electronics',
        personal_care: 'Health & Beauty',
        fashion: 'Apparel & Accessories',
        sports_leisure: 'Sporting Goods',
        automotive: 'Vehicles & Parts > Vehicle Parts & Accessories',
      };
      const googleCategory =
        googleCategoryMap[selectedProduct.category] || 'Home & Garden';
      const cleanPlainDesc = (
        selectedProduct.shortDescription ||
        selectedProduct.description ||
        pageDescription
      )
        .replace(/##\s*/g, '')
        .replace(/•\s*/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);
      const validFromDate = new Date().toISOString().slice(0, 10);
      const validUntilDate = new Date(Date.now() + 180 * 86400 * 1000)
        .toISOString()
        .slice(0, 10);
      const freeShipThreshold = Number(config.freeShippingThreshold || 3500000);
      const baseShipCost = Number(config.baseShippingCost || 65000);
      const isFreeShipping =
        Boolean(config.freeShippingCampaignEnabled) ||
        selectedProduct.price >= freeShipThreshold;
      const shippingRateIrr = isFreeShipping ? 0 : Math.max(0, baseShipCost * 10);
      const cleanSku = (selectedProduct.sku || selectedProduct.id || '').trim();
      const cleanBrand = (selectedProduct.brand || config.storeName || 'وروسایل').trim();

      const productSchema: Record<string, unknown> = {
        '@type': 'Product',
        '@id': `${canonicalUrl}#product`,
        name: selectedProduct.title,
        sku: cleanSku,
        mpn: cleanSku,
        description: cleanPlainDesc,
        category: googleCategory,
        image: productImages,
        brand: {
          '@type': 'Brand',
          name: cleanBrand,
        },
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: ratingMeta.score.toFixed(1),
          reviewCount: String(ratingMeta.totalCount),
          bestRating: '5',
          worstRating: '1',
        },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'IRR',
          price: selectedProduct.price * 10,
          validFrom: validFromDate,
          priceValidUntil: validUntilDate,
          availability:
            selectedProduct.stock > 0 && selectedProduct.inStock !== false
              ? 'https://schema.org/InStock'
              : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: {
            '@type': 'Organization',
            name: 'فروشگاه اینترنتی وروسایل',
            url: baseUrl,
          },
          shippingDetails: {
            '@type': 'OfferShippingDetails',
            shippingRate: {
              '@type': 'MonetaryAmount',
              value: shippingRateIrr,
              currency: 'IRR',
            },
            shippingDestination: {
              '@type': 'DefinedRegion',
              addressCountry: 'IR',
            },
            deliveryTime: {
              '@type': 'ShippingDeliveryTime',
              handlingTime: {
                '@type': 'QuantitativeValue',
                minValue: 1,
                maxValue: 2,
                unitCode: 'DAY',
              },
              transitTime: {
                '@type': 'QuantitativeValue',
                minValue: 2,
                maxValue: 5,
                unitCode: 'DAY',
              },
            },
          },
          hasMerchantReturnPolicy: {
            '@type': 'MerchantReturnPolicy',
            applicableCountry: 'IR',
            returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
            merchantReturnDays: 7,
            returnMethod: 'https://schema.org/ReturnByMail',
            returnFees: 'https://schema.org/FreeReturn',
          },
        },
        review: seededReviews.map((rev) => ({
          '@type': 'Review',
          author: { '@type': 'Person', name: rev.author },
          datePublished: '2026-05-10',
          reviewBody: rev.comment,
          reviewRating: {
            '@type': 'Rating',
            ratingValue: String(rev.rating),
            bestRating: '5',
            worstRating: '1',
          },
        })),
      };
      if (selectedProduct.englishSubtitle?.trim()) {
        productSchema.alternateName = selectedProduct.englishSubtitle.trim();
      }
      jsonLdGraph.push(productSchema);

      jsonLdGraph.push({
        '@type': 'FAQPage',
        mainEntity: seededQuestions.map((q) => ({
          '@type': 'Question',
          name: q.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: q.answer,
          },
        })),
      });
    } else if (activeView === 'blog') {
      if (selectedBlogPost) {
        pageTitle = `${selectedBlogPost.title} | مجله تخصصی راهنمای خرید ${config.storeName}`;
        pageDescription = selectedBlogPost.excerpt;
        pageKeywords = selectedBlogPost.seoKeywords.join(', ');
        canonicalUrl = `${baseUrl}/blog/${encodeURIComponent(selectedBlogPost.slug)}`;
        ogType = 'article';

        const blogImageUrl = toAbsoluteUrl(baseUrl, selectedBlogPost.visualKey);
        ogImage = blogImageUrl;

        jsonLdGraph.push({
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'خانه', item: `${baseUrl}/` },
            { '@type': 'ListItem', position: 2, name: 'مجله تخصصی', item: `${baseUrl}/blog` },
            { '@type': 'ListItem', position: 3, name: selectedBlogPost.title, item: canonicalUrl },
          ],
        });

        const stripTokens = (txt: string) =>
          (txt || '').replace(/\[\[product:[^|\]]+\|([^\]]+)\]\]/g, '$1');
        const allProseText = [
          selectedBlogPost.title,
          selectedBlogPost.excerpt,
          selectedBlogPost.content,
          selectedBlogPost.conclusion,
          selectedBlogPost.quote?.text || '',
          ...selectedBlogPost.sections.flatMap((s) => [
            s.heading,
            s.body,
            ...(s.bullets || []),
            ...(s.specTable ? [s.specTable.title, ...s.specTable.rows.flatMap((r) => [r.label, r.value])] : []),
          ]),
          ...selectedBlogPost.faqs.flatMap((f) => [f.q, f.a]),
        ]
          .map(stripTokens)
          .join(' ');
        const computedWordCount = allProseText.trim().split(/\s+/).filter(Boolean).length;

        jsonLdGraph.push({
          '@type': 'BlogPosting',
          headline: selectedBlogPost.title,
          description: stripTokens(selectedBlogPost.excerpt),
          image: [blogImageUrl],
          datePublished: selectedBlogPost.dateIso || '2026-12-11T08:00:00+03:30',
          dateModified: selectedBlogPost.dateIso || '2026-12-11T08:00:00+03:30',
          articleSection: selectedBlogPost.category,
          keywords: selectedBlogPost.seoKeywords.join(', '),
          wordCount: computedWordCount,
          author: {
            '@type': 'Person',
            name: selectedBlogPost.author,
            jobTitle: selectedBlogPost.authorRole,
          },
          publisher: { '@id': `${baseUrl}/#organization` },
          mainEntityOfPage: canonicalUrl,
          inLanguage: 'fa-IR',
        });

        if (selectedBlogPost.faqs.length > 0) {
          jsonLdGraph.push({
            '@type': 'FAQPage',
            mainEntity: selectedBlogPost.faqs.map((f) => ({
              '@type': 'Question',
              name: stripTokens(f.q),
              acceptedAnswer: {
                '@type': 'Answer',
                text: stripTokens(f.a),
              },
            })),
          });
        }
      } else {
        pageTitle = `مجله تخصصی و راهنمای خرید هوشمند لوازم خانه، دیجیتال و خودرو | ${config.storeName}`;
        pageDescription = `مقالات تخصصی بررسی، مقایسه فنی و راهنمای خرید لوازم خانه و آشپزخانه، گجت‌های هوشمند، ابزار و لوازم جانبی خودرو در مجله ${config.storeName}.`;
        canonicalUrl = `${baseUrl}/blog`;
      }
    } else if (activeView === 'yalda') {
      pageTitle = `جشنواره فروش ویژه شب یلدا ۱۴۰۵ | تخفیف و ارسال سریع — ${config.storeName}`;
      pageDescription =
        'منتخب پرفروش‌ترین هدایای شب یلدا، لوازم گرمایشی و زمستانی، گجت‌های کاربردی و تجهیزات سلامت در جشنواره ویژه وروسایل با کد تخفیف، پرداخت امن شاپرک و ۷ روز ضمانت بازگشت.';
      pageKeywords =
        'جشنواره یلدا, تخفیف شب یلدا, خرید هدیه یلدا, فروش ویژه یلدا وروسایل, خرید آنلاین هدیه زمستانی';
      canonicalUrl = `${baseUrl}/yalda`;
      jsonLdGraph.push({
        '@type': 'CollectionPage',
        name: 'جشنواره فروش ویژه شب یلدا ۱۴۰۵ وروسایل',
        description: pageDescription,
        url: canonicalUrl,
        inLanguage: 'fa-IR',
      });
      jsonLdGraph.push({
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'صفحه اصلی', item: `${baseUrl}/` },
          { '@type': 'ListItem', position: 2, name: 'جشنواره شب یلدا ۱۴۰۵', item: canonicalUrl },
        ],
      });
    } else if (activeView === 'shop') {
      const catLabel =
        shopCategory === 'all'
          ? 'همه دسته‌بندی‌ها'
          : getCategoryLabel(shopCategory, categories);
      const subText = shopSubcategory ? ` — ${shopSubcategory}` : '';
      pageTitle = `خرید اینترنتی ${catLabel}${subText} | لیست قیمت و مشخصات در ${config.storeName}`;
      pageDescription = `مشاهده لیست قیمت، مقایسه تخصصی و خرید آنلاین انواع ${catLabel}${subText} با ضمانت اصالت، ارسال سریع سراسری و پرداخت امن شاپرک در فروشگاه ${config.storeName}.`;
      canonicalUrl = `${baseUrl}${getCategoryHref(shopCategory, shopSubcategory)}`;

      const filteredProds =
        shopCategory === 'all'
          ? products
          : products.filter((p) => p.category === shopCategory);

      jsonLdGraph.push({
        '@type': 'CollectionPage',
        name: pageTitle,
        description: pageDescription,
        url: canonicalUrl,
        inLanguage: 'fa-IR',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: filteredProds.slice(0, 12).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: `${baseUrl}${getProductHref(p)}`,
            name: p.title,
          })),
        },
      });
    } else if (activeView === 'tracking') {
      pageTitle = `سامانه پیگیری لحظه‌ای سفارش و مرسولات پستی | ${config.storeName}`;
      pageDescription = `پیگیری آنلاین وضعیت پردازش، بسته‌بندی و ارسال پستی یا تیپاکس سفارش‌های فروشگاه اینترنتی ${config.storeName} با کد رهگیری.`;
      canonicalUrl = `${baseUrl}/account/orders`;
    } else if (activeView === 'pages') {
      const pageTitles: Record<StaticPageId, string> = {
        about: `درباره ما و داستان شکل‌گیری ${config.storeName}`,
        contact: `تماس با پشتیبانی و آدرس دفتر مرکزی ${config.storeName}`,
        faq: `پرسش‌های متداول خرید، ارسال و تسویه آنلاین شاپرک | ${config.storeName}`,
        shipping: `شرایط و تعرفه ارسال سریع به سراسر ایران | ${config.storeName}`,
        returns: `شرایط ۷ روز ضمانت بازگشت و تعویض بی‌قید و شرط | ${config.storeName}`,
        privacy: `قوانین، مقررات و حریم خصوصی کاربران | ${config.storeName}`,
      };
      pageTitle = pageTitles[activeStaticPage];
      canonicalUrl = `${baseUrl}/${activeStaticPage}`;

      if (activeStaticPage === 'faq') {
        jsonLdGraph.push({
          '@type': 'FAQPage',
          mainEntity: FAQ_ITEMS.map((item) => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: {
              '@type': 'Answer',
              text: item.a,
            },
          })),
        });
      }
    }

    document.title = pageTitle;
    setMetaTag('name', 'description', pageDescription);
    setMetaTag('name', 'keywords', pageKeywords);
    setMetaTag(
      'name',
      'robots',
      isPrivateView
        ? 'noindex, nofollow'
        : 'index, follow, max-image-preview:large, max-snippet:-1'
    );
    setMetaTag('property', 'og:title', pageTitle);
    setMetaTag('property', 'og:description', pageDescription);
    setMetaTag('property', 'og:type', ogType);
    setMetaTag('property', 'og:url', canonicalUrl);
    setMetaTag('property', 'og:image', ogImage);
    setMetaTag('property', 'og:site_name', config.storeName);
    setMetaTag('property', 'og:locale', 'fa_IR');
    setMetaTag('name', 'twitter:card', 'summary_large_image');
    setMetaTag('name', 'twitter:title', pageTitle);
    setMetaTag('name', 'twitter:description', pageDescription);
    setMetaTag('name', 'twitter:image', ogImage);
    setCanonicalLink(canonicalUrl);

    if (activeView === 'product' && selectedProduct) {
      const isAvailable =
        selectedProduct.stock > 0 && selectedProduct.inStock !== false;
      const currentPriceToman = String(Math.max(0, selectedProduct.price));

      setMetaTag('property', 'product:price:amount', currentPriceToman);
      setMetaTag('property', 'product:price:currency', 'IRT');
      setMetaTag(
        'property',
        'product:availability',
        isAvailable ? 'instock' : 'out of stock'
      );
    }

    // Remove any SSR/static JSON-LD scripts before updating our single authoritative graph so Google never merges duplicate @id nodes (e.g. duplicate "brand" / "offers" / "BreadcrumbList")
    document.head
      .querySelectorAll('script[type="application/ld+json"]')
      .forEach((node) => {
        if (node.id !== 'vrv-dynamic-jsonld') {
          node.parentNode?.removeChild(node);
        }
      });

    let scriptEl = document.getElementById('vrv-dynamic-jsonld') as HTMLScriptElement | null;
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = 'vrv-dynamic-jsonld';
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': jsonLdGraph,
    });
  }, [
    activeView,
    config,
    selectedProduct,
    selectedBlogPost,
    shopCategory,
    shopSubcategory,
    activeStaticPage,
    categories,
    products,
  ]);

  return null;
}
