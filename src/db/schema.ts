import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Users & Registered Customers Table
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase UID or phone-based UID
  phone: text('phone').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().default(''),
  passwordHash: text('password_hash').notNull().default(''),
  passwordSalt: text('password_salt').notNull().default(''),
  nationalCode: text('national_code').notNull().default('—'),
  city: text('city').notNull().default('تهران'),
  role: text('role').notNull().default('customer'),
  loyaltyPoints: integer('loyalty_points').notNull().default(50),
  snappPayCreditLimit: integer('snapp_pay_credit_limit').notNull().default(15000000),
  memberSince: text('member_since').notNull().default('۱۴۰۵'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 2. Product Categories / Departments Table
export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  visualKey: text('visual_key').notNull(),
  subcategoriesJson: text('subcategories_json').notNull().default('[]'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow(),
});

// 3. Products & Inventory Table (Foreign Key -> categories.id)
export const products = pgTable('products', {
  id: text('id').primaryKey(),
  sku: text('sku').notNull(),
  title: text('title').notNull(),
  englishSubtitle: text('english_subtitle').notNull().default(''),
  categoryId: text('category_id')
    .references(() => categories.id)
    .notNull(),
  subcategory: text('subcategory').notNull(),
  brand: text('brand').notNull(),
  price: integer('price').notNull(),
  compareAtPrice: integer('compare_at_price'),
  stock: integer('stock').notNull().default(10),
  featured: boolean('featured').notNull().default(false),
  image: text('image').notNull(),
  imagesJson: text('images_json').notNull().default('[]'),
  shortDescription: text('short_description').notNull(),
  description: text('description').notNull(),
  warranty: text('warranty').notNull(),
  variantsJson: text('variants_json').notNull().default('[]'),
  specsJson: text('specs_json').notNull().default('[]'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 4. Customer Postal Addresses Table (Foreign Key -> users.id)
export const customerAddresses = pgTable('customer_addresses', {
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  customerPhone: text('customer_phone').notNull(),
  label: text('label').notNull(),
  recipientName: text('recipient_name').notNull(),
  phone: text('phone').notNull(),
  city: text('city').notNull(),
  fullAddress: text('full_address').notNull(),
  postalCode: text('postal_code').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// 5. Discount Coupons Table
export const coupons = pgTable('coupons', {
  code: text('code').primaryKey(),
  discountPercent: integer('discount_percent').notNull(),
  description: text('description').notNull(),
  active: boolean('active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow(),
});

// 6. Customer Orders Table (Foreign Key -> users.id)
export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  trackingCode: text('tracking_code').notNull().unique(),
  userId: integer('user_id').references(() => users.id),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  city: text('city').notNull(),
  address: text('address').notNull(),
  postalCode: text('postal_code').notNull(),
  shippingMethod: text('shipping_method').notNull().default('pishtaz'),
  subtotal: integer('subtotal').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  shippingCost: integer('shipping_cost').notNull().default(0),
  total: integer('total').notNull(),
  couponCode: text('coupon_code'),
  paymentMethod: text('payment_method').notNull(),
  paymentStatus: text('payment_status').notNull().default('paid'),
  paymentGateway: text('payment_gateway').notNull().default('zarinpal'),
  paymentAuthority: text('payment_authority'),
  paymentRefId: text('payment_ref_id'),
  snappPayToken: text('snapp_pay_token'),
  status: text('status').notNull().default('pending'),
  createdAtLabel: text('created_at_label').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

// 7. Order Line Items Table (Foreign Keys -> orders.id, products.id)
export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  trackingCode: text('tracking_code').notNull(),
  productId: text('product_id')
    .references(() => products.id)
    .notNull(),
  title: text('title').notNull(),
  variantName: text('variant_name').notNull(),
  quantity: integer('quantity').notNull(),
  unitPrice: integer('unit_price').notNull(),
  lineTotal: integer('line_total').notNull(),
  image: text('image'),
});

// 8. Payment Gateway & SnappPay Transactions Audit Log Table (Foreign Key -> orders.id)
export const paymentTransactions = pgTable('payment_transactions', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id').references(() => orders.id),
  trackingCode: text('tracking_code').notNull(),
  gateway: text('gateway').notNull(), // 'zarinpal' | 'zibal' | 'snapppay' | 'cod'
  method: text('method').notNull(), // 'online' | 'snapppay' | 'cod'
  amountRials: integer('amount_rials').notNull(),
  authority: text('authority').notNull(),
  refId: text('ref_id'),
  status: text('status').notNull(), // 'initiated' | 'verified' | 'settled' | 'failed' | 'reverted'
  rawPayloadJson: text('raw_payload_json').notNull().default('{}'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 9. Support Tickets Table (Foreign Key -> users.id)
export const supportTickets = pgTable('support_tickets', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  customerPhone: text('customer_phone').notNull().default(''),
  customerName: text('customer_name').notNull().default(''),
  subject: text('subject').notNull(),
  department: text('department').notNull(),
  orderCode: text('order_code'),
  status: text('status').notNull().default('pending'),
  createdAtLabel: text('created_at_label').notNull(),
  userMessage: text('user_message').notNull(),
  adminReply: text('admin_reply'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 10. Product Reviews Table (Foreign Key -> products.id)
export const productReviews = pgTable('product_reviews', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .references(() => products.id)
    .notNull(),
  author: text('author').notNull(),
  rating: integer('rating').notNull(),
  dateLabel: text('date_label').notNull(),
  comment: text('comment').notNull(),
  prosJson: text('pros_json').notNull().default('[]'),
  recommend: boolean('recommend').notNull().default(true),
  status: text('status').notNull().default('pending'),
  adminReply: text('admin_reply'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 11. Product Q&A Table (Foreign Key -> products.id)
export const productQuestions = pgTable('product_questions', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .references(() => products.id)
    .notNull(),
  author: text('author').notNull(),
  dateLabel: text('date_label').notNull(),
  question: text('question').notNull(),
  answer: text('answer').notNull().default(''),
  responder: text('responder').notNull().default('پشتیبانی فنی وروسایل'),
  status: text('status').notNull().default('pending'),
  createdAt: timestamp('created_at').defaultNow(),
});

// 12. Storefront & Payment Gateway Configuration Table
export const storeSettings = pgTable('store_settings', {
  id: text('id').primaryKey(),
  configJson: text('config_json').notNull(),
  gatewayConfigJson: text('gateway_config_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// ============================================================================
// DRIZZLE RELATIONAL DEFINITIONS
// ============================================================================
export const usersRelations = relations(users, ({ many }) => ({
  addresses: many(customerAddresses),
  orders: many(orders),
  tickets: many(supportTickets),
}));

export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  orderItems: many(orderItems),
  reviews: many(productReviews),
  questions: many(productQuestions),
}));

export const customerAddressesRelations = relations(
  customerAddresses,
  ({ one }) => ({
    user: one(users, {
      fields: [customerAddresses.userId],
      references: [users.id],
    }),
  })
);

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  items: many(orderItems),
  transactions: many(paymentTransactions),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));

export const paymentTransactionsRelations = relations(
  paymentTransactions,
  ({ one }) => ({
    order: one(orders, {
      fields: [paymentTransactions.orderId],
      references: [orders.id],
    }),
  })
);

export const supportTicketsRelations = relations(supportTickets, ({ one }) => ({
  user: one(users, {
    fields: [supportTickets.userId],
    references: [users.id],
  }),
}));

export const productReviewsRelations = relations(productReviews, ({ one }) => ({
  product: one(products, {
    fields: [productReviews.productId],
    references: [products.id],
  }),
}));

export const productQuestionsRelations = relations(
  productQuestions,
  ({ one }) => ({
    product: one(products, {
      fields: [productQuestions.productId],
      references: [products.id],
    }),
  })
);
