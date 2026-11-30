import { desc, eq } from 'drizzle-orm';
import {
  CATEGORIES_META,
  INITIAL_COUPONS,
  INITIAL_CUSTOMER_PROFILE,
  INITIAL_GATEWAY_CONFIG,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_THEME_CONFIG,
} from '../data/initialStoreData.ts';
import {
  CategoryMeta,
  Coupon,
  Order,
  OrderItemSnapshot,
  PaymentGatewayConfig,
  Product,
  ProductQuestion,
  ProductReview,
  SupportTicket,
  ThemeConfig,
} from '../types.ts';
import {
  buildInitialPendingQuestions,
  buildInitialPendingReviews,
} from '../utils/productSocialProof.ts';
import { db } from './index.ts';
import {
  categories,
  coupons,
  customerAddresses,
  orderItems,
  orders,
  paymentTransactions,
  productQuestions,
  productReviews,
  products,
  storeSettings,
  supportTickets,
  users,
} from './schema.ts';

let isSeeded = false;

export async function ensureRelationalDatabaseSeeded(): Promise<void> {
  if (isSeeded) return;
  try {
    const existingCats = await db.select().from(categories);
    if (existingCats.length === 0) {
      // 1. Seed Categories
      for (let i = 0; i < CATEGORIES_META.length; i++) {
        const c = CATEGORIES_META[i];
        await db
          .insert(categories)
          .values({
            id: c.id,
            title: c.title,
            description: c.description,
            visualKey: c.visualKey,
            subcategoriesJson: JSON.stringify(c.subcategories),
            sortOrder: i,
          })
          .onConflictDoNothing();
      }

      // 2. Seed Products (linked to categories.id)
      const validCatIds = new Set(CATEGORIES_META.map((c) => c.id));
      for (const p of INITIAL_PRODUCTS) {
        const catId = validCatIds.has(p.category)
          ? p.category
          : CATEGORIES_META[0].id;
        await db
          .insert(products)
          .values({
            id: p.id,
            sku: p.sku,
            title: p.title,
            englishSubtitle: p.englishSubtitle || '',
            categoryId: catId,
            subcategory: p.subcategory,
            brand: p.brand,
            price: p.price,
            compareAtPrice: p.compareAtPrice ?? null,
            stock: p.stock,
            featured: Boolean(p.featured),
            image: p.image,
            imagesJson: JSON.stringify(p.images ?? [p.image]),
            shortDescription: p.shortDescription,
            description: p.description,
            warranty: p.warranty,
            variantsJson: JSON.stringify(p.variants ?? []),
            specsJson: JSON.stringify(p.specs ?? []),
          })
          .onConflictDoNothing();
      }

      // 3. Seed Coupons
      for (const cp of INITIAL_COUPONS) {
        await db
          .insert(coupons)
          .values({
            code: cp.code,
            discountPercent: cp.percent,
            description: cp.label,
            active: true,
          })
          .onConflictDoNothing();
      }

      // 4. Seed Default Customer User + Addresses
      const [seededUser] = await db
        .insert(users)
        .values({
          uid: `cust_${INITIAL_CUSTOMER_PROFILE.phone}`,
          phone: INITIAL_CUSTOMER_PROFILE.phone,
          fullName: INITIAL_CUSTOMER_PROFILE.fullName,
          email: INITIAL_CUSTOMER_PROFILE.email,
          passwordHash: '3602b360',
          passwordSalt: 'vrv-salt-default-1405',
          nationalCode: INITIAL_CUSTOMER_PROFILE.nationalCode,
          city: INITIAL_CUSTOMER_PROFILE.city,
          role: 'customer',
          loyaltyPoints: INITIAL_CUSTOMER_PROFILE.loyaltyPoints,
          snappPayCreditLimit: 0,
          memberSince: INITIAL_CUSTOMER_PROFILE.memberSince,
        })
        .onConflictDoUpdate({
          target: users.phone,
          set: { fullName: INITIAL_CUSTOMER_PROFILE.fullName },
        })
        .returning();

      if (seededUser) {
        for (const addr of INITIAL_CUSTOMER_PROFILE.addresses) {
          await db
            .insert(customerAddresses)
            .values({
              id: addr.id,
              userId: seededUser.id,
              customerPhone: seededUser.phone,
              label: addr.title,
              recipientName: addr.recipientName,
              phone: addr.phone,
              city: addr.city,
              fullAddress: addr.fullAddress,
              postalCode: addr.postalCode,
            })
            .onConflictDoNothing();
        }
      }

      // 5. Seed Initial Orders + Relational Order Items + Payment Transactions
      const validProdIds = new Set(INITIAL_PRODUCTS.map((p) => p.id));
      const fallbackProdId = INITIAL_PRODUCTS[0].id;
      for (const ord of INITIAL_ORDERS) {
        const refId = `482910${Math.floor(100000 + Math.random() * 899999)}`;
        const authority = `A00000000000000000000000000${ord.trackingCode.replace(/\D/g, '')}`;
        const [insertedOrd] = await db
          .insert(orders)
          .values({
            trackingCode: ord.trackingCode,
            userId:
              ord.customerPhone === INITIAL_CUSTOMER_PROFILE.phone
                ? seededUser?.id ?? null
                : null,
            customerName: ord.customerName,
            customerPhone: ord.customerPhone,
            city: ord.city,
            address: ord.address,
            postalCode: ord.postalCode,
            shippingMethod: 'pishtaz',
            subtotal: ord.subtotal,
            discountAmount: ord.discountAmount,
            shippingCost: ord.shippingCost,
            total: ord.total,
            couponCode: ord.couponCode ?? null,
            paymentMethod: ord.paymentMethod === 'snapppay' ? 'online' : ord.paymentMethod,
            paymentStatus: 'paid',
            paymentGateway: 'zarinpal',
            paymentAuthority: authority,
            paymentRefId: refId,
            status: ord.status,
            createdAtLabel: ord.createdAt,
          })
          .onConflictDoNothing()
          .returning();

        if (insertedOrd) {
          for (const item of ord.items) {
            const safeProdId = validProdIds.has(item.productId)
              ? item.productId
              : fallbackProdId;
            await db.insert(orderItems).values({
              orderId: insertedOrd.id,
              trackingCode: insertedOrd.trackingCode,
              productId: safeProdId,
              title: item.title,
              variantName: item.variantName,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              lineTotal: item.unitPrice * item.quantity,
              image: item.image,
            });
          }

          await db.insert(paymentTransactions).values({
            orderId: insertedOrd.id,
            trackingCode: insertedOrd.trackingCode,
            gateway: 'zarinpal',
            method: 'online',
            amountRials: ord.total * 10,
            authority,
            refId,
            status: 'verified',
            rawPayloadJson: JSON.stringify({
              seeded: true,
              trackingCode: ord.trackingCode,
            }),
          });
        }
      }

      // 6. Seed Support Tickets
      for (const tck of INITIAL_CUSTOMER_PROFILE.tickets) {
        await db
          .insert(supportTickets)
          .values({
            id: tck.id,
            userId: seededUser?.id ?? null,
            customerPhone: tck.customerPhone || INITIAL_CUSTOMER_PROFILE.phone,
            customerName: tck.customerName || INITIAL_CUSTOMER_PROFILE.fullName,
            subject: tck.subject,
            department: tck.department,
            orderCode: tck.orderCode ?? null,
            status: tck.status,
            createdAtLabel: tck.createdAt,
            userMessage: tck.userMessage,
            adminReply: tck.adminReply ?? null,
          })
          .onConflictDoNothing();
      }

      // 7. Seed Reviews & Questions
      const initReviews = buildInitialPendingReviews(INITIAL_PRODUCTS);
      for (const rev of initReviews) {
        if (!validProdIds.has(rev.productId)) continue;
        await db
          .insert(productReviews)
          .values({
            id: rev.id,
            productId: rev.productId,
            author: rev.author,
            rating: rev.rating,
            dateLabel: rev.date,
            comment: rev.comment,
            prosJson: JSON.stringify(rev.pros ?? []),
            recommend: true,
            status: rev.status,
            adminReply: rev.adminReply ?? null,
          })
          .onConflictDoNothing();
      }

      const initQuestions = buildInitialPendingQuestions(INITIAL_PRODUCTS);
      for (const q of initQuestions) {
        if (!validProdIds.has(q.productId)) continue;
        await db
          .insert(productQuestions)
          .values({
            id: q.id,
            productId: q.productId,
            author: q.asker,
            dateLabel: q.date,
            question: q.question,
            answer: q.answer,
            responder: 'پشتیبانی فنی وروسایل',
            status: q.status,
          })
          .onConflictDoNothing();
      }

      // 8. Seed Store Settings & Payment Gateway Config
      await db
        .insert(storeSettings)
        .values({
          id: 'main',
          configJson: JSON.stringify(INITIAL_THEME_CONFIG),
          gatewayConfigJson: JSON.stringify(INITIAL_GATEWAY_CONFIG),
        })
        .onConflictDoNothing();
    }
    isSeeded = true;
  } catch (error) {
    console.error('Failed to seed relational database:', error);
    throw new Error('Failed to initialize relational database.', {
      cause: error,
    });
  }
}

export async function loadFullRelationalStoreState() {
  try {
    await ensureRelationalDatabaseSeeded();

    const [
      settingsRows,
      catRows,
      prodRows,
      orderRows,
      orderItemRows,
      couponRows,
      ticketRows,
      reviewRows,
      questionRows,
      userRows,
      addrRows,
    ] = await Promise.all([
      db.select().from(storeSettings).where(eq(storeSettings.id, 'main')),
      db.select().from(categories),
      db.select().from(products),
      db.select().from(orders).orderBy(desc(orders.id)),
      db.select().from(orderItems),
      db.select().from(coupons),
      db.select().from(supportTickets),
      db.select().from(productReviews),
      db.select().from(productQuestions),
      db.select().from(users),
      db.select().from(customerAddresses),
    ]);

    const mainSetting = settingsRows[0];
    const parsedConfig = mainSetting
      ? JSON.parse(mainSetting.configJson || '{}')
      : {};
    const config: ThemeConfig = {
      ...INITIAL_THEME_CONFIG,
      ...parsedConfig,
    };
    const parsedGw = mainSetting
      ? JSON.parse(mainSetting.gatewayConfigJson || '{}')
      : {};
    const gatewayConfig: PaymentGatewayConfig = {
      ...INITIAL_GATEWAY_CONFIG,
      ...parsedGw,
      zibalMerchantId:
        parsedGw?.zibalMerchantId && parsedGw.zibalMerchantId !== 'zibal'
          ? parsedGw.zibalMerchantId
          : INITIAL_GATEWAY_CONFIG.zibalMerchantId,
    };

    const mappedCategories: CategoryMeta[] = catRows
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        visualKey: c.visualKey,
        subcategories: JSON.parse(c.subcategoriesJson || '[]'),
      }));

    const mappedProducts: Product[] = prodRows.map((p) => ({
      id: p.id,
      sku: p.sku,
      title: p.title,
      englishSubtitle: p.englishSubtitle,
      category: p.categoryId,
      subcategory: p.subcategory,
      brand: p.brand,
      price: p.price,
      compareAtPrice: p.compareAtPrice ?? undefined,
      stock: p.stock,
      featured: p.featured,
      image: p.image,
      images: JSON.parse(p.imagesJson || '[]'),
      shortDescription: p.shortDescription,
      description: p.description,
      warranty: p.warranty,
      variants: JSON.parse(p.variantsJson || '[]'),
      specs: JSON.parse(p.specsJson || '[]'),
    }));

    const itemsByTracking = new Map<string, OrderItemSnapshot[]>();
    for (const it of orderItemRows) {
      const list = itemsByTracking.get(it.trackingCode) ?? [];
      list.push({
        productId: it.productId,
        title: it.title,
        variantName: it.variantName,
        unitPrice: it.unitPrice,
        quantity: it.quantity,
        image: it.image || '/assets/products/prod-01.jpg',
      });
      itemsByTracking.set(it.trackingCode, list);
    }

    const mappedOrders: Order[] = orderRows.map((o) => ({
      trackingCode: o.trackingCode,
      createdAt: o.createdAtLabel,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      city: o.city,
      address: o.address,
      postalCode: o.postalCode,
      shippingMethod: (o.shippingMethod as Order['shippingMethod']) || 'pishtaz',
      paymentMethod: o.paymentMethod as Order['paymentMethod'],
      paymentStatus: (o.paymentStatus as Order['paymentStatus']) || 'paid',
      paymentGateway: o.paymentGateway,
      paymentAuthority: o.paymentAuthority ?? undefined,
      paymentRefId: o.paymentRefId ?? undefined,
      status: o.status as Order['status'],
      subtotal: o.subtotal,
      discountAmount: o.discountAmount,
      shippingCost: o.shippingCost,
      total: o.total,
      couponCode: o.couponCode ?? undefined,
      items: itemsByTracking.get(o.trackingCode) ?? [],
    }));

    const mappedCoupons: Coupon[] = couponRows.map((c) => ({
      code: c.code,
      percent: c.discountPercent,
      label: c.description,
    }));

    const mappedTickets: SupportTicket[] = ticketRows.map((t) => ({
      id: t.id,
      customerName: t.customerName,
      customerPhone: t.customerPhone,
      subject: t.subject,
      department: t.department as SupportTicket['department'],
      orderCode: t.orderCode ?? undefined,
      status: t.status as SupportTicket['status'],
      createdAt: t.createdAtLabel,
      userMessage: t.userMessage,
      adminReply: t.adminReply ?? undefined,
    }));

    const prodMap = new Map(mappedProducts.map((p) => [p.id, p]));

    const mappedReviews: ProductReview[] = reviewRows.map((r) => {
      const prod = prodMap.get(r.productId);
      return {
        id: r.id,
        productId: r.productId,
        productTitle: prod?.title || 'محصول وروسایل',
        productImage: prod?.image,
        author: r.author,
        city: 'تهران',
        date: r.dateLabel,
        rating: r.rating,
        verified: true,
        variantName: 'نسخه اصلی اورجینال',
        comment: r.comment,
        pros: JSON.parse(r.prosJson || '[]'),
        status: r.status as ProductReview['status'],
        adminReply: r.adminReply ?? undefined,
      };
    });

    const mappedQuestions: ProductQuestion[] = questionRows.map((q) => {
      const prod = prodMap.get(q.productId);
      return {
        id: q.id,
        productId: q.productId,
        productTitle: prod?.title || 'محصول وروسایل',
        asker: q.author,
        city: 'تهران',
        date: q.dateLabel,
        question: q.question,
        answer: q.answer,
        status: q.status as ProductQuestion['status'],
      };
    });

    const registeredAccounts = userRows.map((u) => {
      const userAddrs = addrRows
        .filter((a) => a.userId === u.id || a.customerPhone === u.phone)
        .map((a, idx) => ({
          id: a.id,
          title: a.label,
          recipientName: a.recipientName,
          phone: a.phone,
          city: a.city,
          postalCode: a.postalCode,
          fullAddress: a.fullAddress,
          isDefault: idx === 0,
        }));

      const userTickets = mappedTickets.filter(
        (t) => t.customerPhone === u.phone
      );

      return {
        phone: u.phone,
        passwordHash: u.passwordHash,
        salt: u.passwordSalt,
        createdAt: u.memberSince,
        profile: {
          id: `cust_${u.phone}`,
          fullName: u.fullName,
          phone: u.phone,
          email: u.email,
          nationalCode: u.nationalCode,
          city: u.city,
          memberSince: u.memberSince,
          loyaltyPoints: u.loyaltyPoints,
          snappPayCreditLimit: u.snappPayCreditLimit,
          addresses: userAddrs,
          tickets: userTickets,
        },
      };
    });

    return {
      config,
      gatewayConfig,
      categories: mappedCategories,
      products: mappedProducts,
      orders: mappedOrders,
      coupons: mappedCoupons,
      tickets: mappedTickets,
      reviews: mappedReviews,
      questions: mappedQuestions,
      registeredAccounts,
    };
  } catch (error) {
    console.error('Failed to load relational store state:', error);
    throw new Error('Failed to load store state from database.', {
      cause: error,
    });
  }
}

export async function syncStorePayloadToRelationalDb(payload: {
  config?: ThemeConfig;
  gatewayConfig?: PaymentGatewayConfig;
  categories?: CategoryMeta[];
  products?: Product[];
  orders?: Order[];
  coupons?: Coupon[];
  tickets?: SupportTicket[];
  reviews?: ProductReview[];
  questions?: ProductQuestion[];
  registeredAccounts?: Array<{
    phone: string;
    passwordHash: string;
    salt: string;
    createdAt: string;
    profile: {
      id: string;
      fullName: string;
      phone: string;
      email: string;
      nationalCode: string;
      city: string;
      memberSince: string;
      loyaltyPoints: number;
      snappPayCreditLimit: number;
      addresses: Array<{
        id: string;
        title: string;
        recipientName: string;
        phone: string;
        city: string;
        postalCode: string;
        fullAddress: string;
      }>;
    };
  }>;
  forceOverwrite?: boolean;
}) {
  try {
    await ensureRelationalDatabaseSeeded();

    // 1. Update Store Settings & Gateway Config
    if (payload.config || payload.gatewayConfig) {
      const existingSettings = await db
        .select()
        .from(storeSettings)
        .where(eq(storeSettings.id, 'main'));
      const currentConfig = payload.config
        ? JSON.stringify(payload.config)
        : existingSettings[0]?.configJson || JSON.stringify(INITIAL_THEME_CONFIG);
      const currentGateway = payload.gatewayConfig
        ? JSON.stringify(payload.gatewayConfig)
        : existingSettings[0]?.gatewayConfigJson ||
          JSON.stringify(INITIAL_GATEWAY_CONFIG);

      await db
        .insert(storeSettings)
        .values({
          id: 'main',
          configJson: currentConfig,
          gatewayConfigJson: currentGateway,
        })
        .onConflictDoUpdate({
          target: storeSettings.id,
          set: {
            configJson: currentConfig,
            gatewayConfigJson: currentGateway,
          },
        });
    }

    // 2. Sync Categories
    if (Array.isArray(payload.categories) && payload.categories.length > 0) {
      for (let i = 0; i < payload.categories.length; i++) {
        const c = payload.categories[i];
        await db
          .insert(categories)
          .values({
            id: c.id,
            title: c.title,
            description: c.description,
            visualKey: c.visualKey,
            subcategoriesJson: JSON.stringify(c.subcategories ?? []),
            sortOrder: i,
          })
          .onConflictDoUpdate({
            target: categories.id,
            set: {
              title: c.title,
              description: c.description,
              visualKey: c.visualKey,
              subcategoriesJson: JSON.stringify(c.subcategories ?? []),
              sortOrder: i,
            },
          });
      }
    }

    // 3. Sync Products
    if (Array.isArray(payload.products) && payload.products.length > 0) {
      const dbCats = await db.select().from(categories);
      const validCatIds = new Set(dbCats.map((c) => c.id));
      const fallbackCat = dbCats[0]?.id ?? 'home_living';

      for (const p of payload.products) {
        const catId = validCatIds.has(p.category) ? p.category : fallbackCat;
        await db
          .insert(products)
          .values({
            id: p.id,
            sku: p.sku,
            title: p.title,
            englishSubtitle: p.englishSubtitle || '',
            categoryId: catId,
            subcategory: p.subcategory,
            brand: p.brand,
            price: p.price,
            compareAtPrice: p.compareAtPrice ?? null,
            stock: p.stock,
            featured: Boolean(p.featured),
            image: p.image,
            imagesJson: JSON.stringify(p.images ?? [p.image]),
            shortDescription: p.shortDescription,
            description: p.description,
            warranty: p.warranty,
            variantsJson: JSON.stringify(p.variants ?? []),
            specsJson: JSON.stringify(p.specs ?? []),
          })
          .onConflictDoUpdate({
            target: products.id,
            set: {
              title: p.title,
              categoryId: catId,
              subcategory: p.subcategory,
              price: p.price,
              compareAtPrice: p.compareAtPrice ?? null,
              stock: p.stock,
              featured: Boolean(p.featured),
              image: p.image,
              shortDescription: p.shortDescription,
              description: p.description,
            },
          });
      }
    }

    // 4. Sync Registered Customer Accounts & Addresses
    if (
      Array.isArray(payload.registeredAccounts) &&
      payload.registeredAccounts.length > 0
    ) {
      for (const acc of payload.registeredAccounts) {
        if (!acc?.phone || !acc?.profile) continue;
        const [upsertedUser] = await db
          .insert(users)
          .values({
            uid: `cust_${acc.phone}`,
            phone: acc.phone,
            fullName: acc.profile.fullName || 'مشتری وروسایل',
            email: acc.profile.email || '',
            passwordHash: acc.passwordHash || '',
            passwordSalt: acc.salt || '',
            nationalCode: acc.profile.nationalCode || '',
            city: acc.profile.city || '',
            loyaltyPoints: acc.profile.loyaltyPoints ?? 0,
            snappPayCreditLimit: 0,
            memberSince: acc.profile.memberSince || '۱۴۰۵',
          })
          .onConflictDoUpdate({
            target: users.phone,
            set: {
              fullName: acc.profile.fullName || 'مشتری وروسایل',
              email: acc.profile.email || '',
              passwordHash: acc.passwordHash || '',
              passwordSalt: acc.salt || '',
              nationalCode: acc.profile.nationalCode || '',
              city: acc.profile.city || '',
              loyaltyPoints: acc.profile.loyaltyPoints ?? 0,
            },
          })
          .returning();

        if (upsertedUser && Array.isArray(acc.profile.addresses)) {
          for (const addr of acc.profile.addresses) {
            await db
              .insert(customerAddresses)
              .values({
                id: addr.id,
                userId: upsertedUser.id,
                customerPhone: upsertedUser.phone,
                label: addr.title || 'آدرس منتخب',
                recipientName: addr.recipientName || upsertedUser.fullName,
                phone: addr.phone || upsertedUser.phone,
                city: addr.city || '',
                fullAddress: addr.fullAddress,
                postalCode: addr.postalCode || '',
              })
              .onConflictDoUpdate({
                target: customerAddresses.id,
                set: {
                  label: addr.title || 'آدرس منتخب',
                  recipientName: addr.recipientName || upsertedUser.fullName,
                  phone: addr.phone || upsertedUser.phone,
                  city: addr.city || '',
                  fullAddress: addr.fullAddress,
                  postalCode: addr.postalCode || '',
                },
              });
          }
        }
      }
    }

    // 5. Sync Orders & Relational Order Items
    if (Array.isArray(payload.orders)) {
      const dbUsers = await db.select().from(users);
      const userByPhone = new Map(dbUsers.map((u) => [u.phone, u]));
      const dbProds = await db.select().from(products);
      const validProdIds = new Set(dbProds.map((p) => p.id));
      const fallbackProdId = dbProds[0]?.id ?? INITIAL_PRODUCTS[0].id;

      // If forceOverwrite is true (Admin deleted an order), remove orders not in payload
      if (payload.forceOverwrite) {
        const incomingCodes = new Set(payload.orders.map((o) => o.trackingCode));
        const existingOrders = await db.select().from(orders);
        for (const ex of existingOrders) {
          if (!incomingCodes.has(ex.trackingCode)) {
            await db
              .delete(orderItems)
              .where(eq(orderItems.orderId, ex.id));
            await db
              .delete(paymentTransactions)
              .where(eq(paymentTransactions.orderId, ex.id));
            await db.delete(orders).where(eq(orders.id, ex.id));
          }
        }
      }

      for (const ord of payload.orders) {
        if (!ord?.trackingCode) continue;
        const matchedUser = userByPhone.get(ord.customerPhone);
        const existingOrdRows = await db
          .select()
          .from(orders)
          .where(eq(orders.trackingCode, ord.trackingCode));

        if (existingOrdRows.length > 0) {
          await db
            .update(orders)
            .set({
              status: ord.status,
              paymentStatus: ord.paymentStatus || 'paid',
              paymentRefId: ord.paymentRefId ?? existingOrdRows[0].paymentRefId,
              paymentAuthority:
                ord.paymentAuthority ?? existingOrdRows[0].paymentAuthority,
            })
            .where(eq(orders.trackingCode, ord.trackingCode));
        } else {
          const refId =
            ord.paymentRefId ||
            `482910${Math.floor(100000 + Math.random() * 899999)}`;
          const authority =
            ord.paymentAuthority ||
            `A00000000000000000000000000${Date.now().toString().slice(-9)}`;

          const [insertedOrd] = await db
            .insert(orders)
            .values({
              trackingCode: ord.trackingCode,
              userId: matchedUser?.id ?? null,
              customerName: ord.customerName,
              customerPhone: ord.customerPhone,
              city: ord.city,
              address: ord.address,
              postalCode: ord.postalCode,
              shippingMethod: ord.shippingMethod || 'pishtaz',
              subtotal: ord.subtotal,
              discountAmount: ord.discountAmount,
              shippingCost: ord.shippingCost,
              total: ord.total,
              couponCode: ord.couponCode ?? null,
              paymentMethod: ord.paymentMethod,
              paymentStatus:
                ord.paymentStatus ||
                (ord.paymentMethod === 'cod' ? 'pending_cod' : 'paid'),
              paymentGateway: ord.paymentGateway || 'zarinpal',
              paymentAuthority: authority,
              paymentRefId: refId,
              snappPayToken: null,
              status: ord.status || 'pending',
              createdAtLabel: ord.createdAt || 'هم‌اکنون',
            })
            .returning();

          if (insertedOrd && Array.isArray(ord.items)) {
            for (const item of ord.items) {
              const safeProdId = validProdIds.has(item.productId)
                ? item.productId
                : fallbackProdId;
              await db.insert(orderItems).values({
                orderId: insertedOrd.id,
                trackingCode: insertedOrd.trackingCode,
                productId: safeProdId,
                title: item.title,
                variantName: item.variantName,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
                lineTotal: item.unitPrice * item.quantity,
                image: item.image,
              });
            }

            await db.insert(paymentTransactions).values({
              orderId: insertedOrd.id,
              trackingCode: insertedOrd.trackingCode,
              gateway: ord.paymentGateway || 'zarinpal',
              method: ord.paymentMethod,
              amountRials: ord.total * 10,
              authority,
              refId,
              status: ord.paymentMethod === 'cod' ? 'pending_cod' : 'verified',
              rawPayloadJson: JSON.stringify({
                customerPhone: ord.customerPhone,
                totalToman: ord.total,
              }),
            });
          }
        }
      }
    }

    // 6. Sync Support Tickets
    if (Array.isArray(payload.tickets)) {
      for (const tck of payload.tickets) {
        if (!tck?.id) continue;
        await db
          .insert(supportTickets)
          .values({
            id: tck.id,
            customerPhone: tck.customerPhone || '',
            customerName: tck.customerName || 'مشتری وروسایل',
            subject: tck.subject,
            department: tck.department,
            orderCode: tck.orderCode ?? null,
            status: tck.status,
            createdAtLabel: tck.createdAt,
            userMessage: tck.userMessage,
            adminReply: tck.adminReply ?? null,
          })
          .onConflictDoUpdate({
            target: supportTickets.id,
            set: {
              status: tck.status,
              adminReply: tck.adminReply ?? null,
            },
          });
      }
    }

    // 7. Sync Coupons
    if (Array.isArray(payload.coupons)) {
      for (const cp of payload.coupons) {
        if (!cp?.code) continue;
        await db
          .insert(coupons)
          .values({
            code: cp.code,
            discountPercent: cp.percent,
            description: cp.label,
            active: true,
          })
          .onConflictDoUpdate({
            target: coupons.code,
            set: {
              discountPercent: cp.percent,
              description: cp.label,
            },
          });
      }
    }

    // 8. Sync Reviews & Questions
    if (Array.isArray(payload.reviews)) {
      const dbProds = await db.select().from(products);
      const validProdIds = new Set(dbProds.map((p) => p.id));
      for (const rev of payload.reviews) {
        if (!rev?.id || !validProdIds.has(rev.productId)) continue;
        await db
          .insert(productReviews)
          .values({
            id: rev.id,
            productId: rev.productId,
            author: rev.author,
            rating: rev.rating,
            dateLabel: rev.date,
            comment: rev.comment,
            prosJson: JSON.stringify(rev.pros ?? []),
            recommend: true,
            status: rev.status,
            adminReply: rev.adminReply ?? null,
          })
          .onConflictDoUpdate({
            target: productReviews.id,
            set: {
              status: rev.status,
              adminReply: rev.adminReply ?? null,
            },
          });
      }
    }

    if (Array.isArray(payload.questions)) {
      const dbProds = await db.select().from(products);
      const validProdIds = new Set(dbProds.map((p) => p.id));
      for (const q of payload.questions) {
        if (!q?.id || !validProdIds.has(q.productId)) continue;
        await db
          .insert(productQuestions)
          .values({
            id: q.id,
            productId: q.productId,
            author: q.asker,
            dateLabel: q.date,
            question: q.question,
            answer: q.answer,
            responder: 'پشتیبانی فنی وروسایل',
            status: q.status,
          })
          .onConflictDoUpdate({
            target: productQuestions.id,
            set: {
              answer: q.answer,
              status: q.status,
            },
          });
      }
    }
  } catch (error) {
    console.error('Failed to sync store payload to relational database:', error);
    throw new Error('Failed to save store data to relational database.', {
      cause: error,
    });
  }
}
