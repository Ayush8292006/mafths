// MAFTH schema (MySQL 8, utf8mb4). ALL money columns are integer PAISE (INR). Never floats.
import {
  mysqlTable, int, bigint, varchar, text, json, boolean, timestamp, mysqlEnum, index, uniqueIndex, decimal, datetime,
} from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';

const id = () => bigint('id', { mode: 'number', unsigned: true }).primaryKey().autoincrement();
const fk = (name) => bigint(name, { mode: 'number', unsigned: true });
const paise = (name) => int(name).notNull().default(0);
const created = () => timestamp('created_at').notNull().defaultNow();
const updated = () => timestamp('updated_at').notNull().defaultNow().onUpdateNow();
const deleted = () => timestamp('deleted_at');

export const ROLE = ['SUPER_ADMIN', 'ADMIN', 'VENDOR', 'CUSTOMER'];

export const users = mysqlTable('users', {
  id: id(),
  role: mysqlEnum('role', ROLE).notNull(),
  status: mysqlEnum('status', ['ACTIVE', 'SUSPENDED', 'BLOCKED']).notNull().default('ACTIVE'),
  name: varchar('name', { length: 150 }).notNull(),
  email: varchar('email', { length: 190 }).notNull(),
  phone: varchar('phone', { length: 20 }),
  passwordHash: varchar('password_hash', { length: 100 }).notNull(),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: created(), updatedAt: updated(), deletedAt: deleted(),
}, (t) => ({ email: uniqueIndex('uq_users_email').on(t.email), role: index('ix_users_role').on(t.role) }));

export const customers = mysqlTable('customers', {
  id: id(),
  userId: fk('user_id').notNull().references(() => users.id),
  coinBalance: int('coin_balance').notNull().default(0),
  consecutiveCancellations: int('consecutive_cancellations').notNull().default(0),
  blockedReason: varchar('blocked_reason', { length: 255 }),
  blockedAt: timestamp('blocked_at'),
  autoBlocked: boolean('auto_blocked').notNull().default(false),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ user: uniqueIndex('uq_customers_user').on(t.userId) }));

export const addresses = mysqlTable('addresses', {
  id: id(),
  userId: fk('user_id').notNull().references(() => users.id),
  label: varchar('label', { length: 40 }).notNull().default('Home'),
  name: varchar('name', { length: 150 }).notNull(),
  phone: varchar('phone', { length: 20 }).notNull(),
  line1: varchar('line1', { length: 255 }).notNull(),
  city: varchar('city', { length: 80 }).notNull(),
  state: varchar('state', { length: 80 }).notNull(),
  pincode: varchar('pincode', { length: 10 }).notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: created(), updatedAt: updated(), deletedAt: deleted(),
}, (t) => ({ user: index('ix_addr_user').on(t.userId) }));

export const vendors = mysqlTable('vendors', {
  id: id(),
  userId: fk('user_id').references(() => users.id),
  slug: varchar('slug', { length: 120 }).notNull(),
  legacyId: varchar('legacy_id', { length: 60 }),
  name: varchar('name', { length: 150 }).notNull(),
  status: mysqlEnum('status', ['PENDING', 'ACTIVE', 'SUSPENDED', 'REJECTED']).notNull().default('PENDING'),
  commissionBps: int('commission_bps').notNull().default(1200), // 1200 = 12.00%
  allowedCategories: json('allowed_categories').notNull().default(sql`('[]')`),
  location: varchar('location', { length: 150 }),
  tagline: varchar('tagline', { length: 255 }),
  originStory: text('origin_story'),
  description: text('description'),
  logo: varchar('logo', { length: 500 }), banner: varchar('banner', { length: 500 }),
  badges: json('badges'), verified: boolean('verified').notNull().default(false),
  rating: int('rating_x100').notNull().default(0), reviewsCount: int('reviews_count').notNull().default(0),
  metrics: json('metrics'),
  createdAt: created(), updatedAt: updated(), deletedAt: deleted(),
}, (t) => ({ slug: uniqueIndex('uq_vendors_slug').on(t.slug), user: index('ix_vendors_user').on(t.userId) }));

export const vendorApplications = mysqlTable('vendor_applications', {
  id: id(),
  businessName: varchar('business_name', { length: 150 }).notNull(),
  ownerName: varchar('owner_name', { length: 150 }).notNull(),
  email: varchar('email', { length: 190 }).notNull(),
  phone: varchar('phone', { length: 20 }),
  city: varchar('city', { length: 80 }),
  categories: json('categories').notNull(),
  originStory: text('origin_story'),
  passwordHash: varchar('password_hash', { length: 100 }).notNull(),
  status: mysqlEnum('status', ['PENDING', 'APPROVED', 'REJECTED']).notNull().default('PENDING'),
  decisionNote: varchar('decision_note', { length: 500 }),
  decidedBy: fk('decided_by').references(() => users.id),
  vendorId: fk('vendor_id').references(() => vendors.id),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ status: index('ix_vapp_status').on(t.status) }));

export const departments = mysqlTable('departments', {
  id: id(), slug: varchar('slug', { length: 100 }).notNull(), name: varchar('name', { length: 120 }).notNull(),
  icon: varchar('icon', { length: 40 }), image: varchar('image', { length: 500 }), description: varchar('description', { length: 500 }),
  enabled: boolean('enabled').notNull().default(true), sort: int('sort').notNull().default(0),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ slug: uniqueIndex('uq_dept_slug').on(t.slug) }));

export const categories = mysqlTable('categories', {
  id: id(), departmentId: fk('department_id').notNull().references(() => departments.id),
  slug: varchar('slug', { length: 120 }).notNull(), name: varchar('name', { length: 120 }).notNull(),
  enabled: boolean('enabled').notNull().default(true), sort: int('sort').notNull().default(0),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ dept: index('ix_cat_dept').on(t.departmentId), slug: uniqueIndex('uq_cat').on(t.departmentId, t.slug) }));

export const subcategories = mysqlTable('subcategories', {
  id: id(), categoryId: fk('category_id').notNull().references(() => categories.id),
  slug: varchar('slug', { length: 120 }).notNull(), name: varchar('name', { length: 120 }).notNull(),
  enabled: boolean('enabled').notNull().default(true), sort: int('sort').notNull().default(0),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ cat: index('ix_sub_cat').on(t.categoryId), slug: uniqueIndex('uq_sub').on(t.categoryId, t.slug) }));

export const products = mysqlTable('products', {
  id: id(),
  vendorId: fk('vendor_id').notNull().references(() => vendors.id),
  departmentId: fk('department_id').notNull().references(() => departments.id),
  subcategoryId: fk('subcategory_id').references(() => subcategories.id),
  legacyId: varchar('legacy_id', { length: 40 }),
  slug: varchar('slug', { length: 190 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  brand: varchar('brand', { length: 120 }),
  description: text('description'),
  pricePaise: paise('price_paise'), mrpPaise: paise('mrp_paise'),
  stock: int('stock').notNull().default(0),
  reservedStock: int('reserved_stock').notNull().default(0),
  variants: json('variants'), images: json('images'), specs: json('specs'),
  rating: int('rating_x100').notNull().default(0), reviewsCount: int('reviews_count').notNull().default(0),
  isDeal: boolean('is_deal').notNull().default(false), isFeatured: boolean('is_featured').notNull().default(false),
  isBestSeller: boolean('is_best_seller').notNull().default(false), isNew: boolean('is_new').notNull().default(false),
  deliveryEstimate: varchar('delivery_estimate', { length: 80 }),
  status: mysqlEnum('status', ['PENDING', 'APPROVED', 'REJECTED', 'DISABLED']).notNull().default('PENDING'),
  rejectionNote: varchar('rejection_note', { length: 500 }),
  seoTitle: varchar('seo_title', { length: 200 }), seoDescription: varchar('seo_description', { length: 400 }),
  createdAt: created(), updatedAt: updated(), deletedAt: deleted(),
}, (t) => ({
  slug: uniqueIndex('uq_prod_slug').on(t.slug), vendor: index('ix_prod_vendor').on(t.vendorId),
  dept: index('ix_prod_dept').on(t.departmentId), status: index('ix_prod_status').on(t.status),
}));

export const productReviews = mysqlTable('product_reviews', {
  id: id(), productId: fk('product_id').notNull().references(() => products.id), userId: fk('user_id').notNull().references(() => users.id),
  rating: int('rating').notNull(), body: text('body'), createdAt: created(),
}, (t) => ({ p: index('ix_rev_prod').on(t.productId) }));

export const wishlists = mysqlTable('wishlists', {
  id: id(), userId: fk('user_id').notNull().references(() => users.id), productId: fk('product_id').notNull().references(() => products.id), createdAt: created(),
}, (t) => ({ u: uniqueIndex('uq_wish').on(t.userId, t.productId) }));

export const carts = mysqlTable('carts', {
  id: id(), userId: fk('user_id').notNull().references(() => users.id), couponCode: varchar('coupon_code', { length: 40 }), createdAt: created(), updatedAt: updated(),
}, (t) => ({ u: uniqueIndex('uq_cart_user').on(t.userId) }));

export const cartItems = mysqlTable('cart_items', {
  id: id(), cartId: fk('cart_id').notNull().references(() => carts.id), productId: fk('product_id').notNull().references(() => products.id),
  size: varchar('size', { length: 40 }).notNull().default('Standard'), color: varchar('color', { length: 60 }).notNull().default('Default'),
  quantity: int('quantity').notNull().default(1), createdAt: created(), updatedAt: updated(),
}, (t) => ({ line: uniqueIndex('uq_cart_line').on(t.cartId, t.productId, t.size, t.color) }));

export const orders = mysqlTable('orders', {
  id: id(),
  orderNo: varchar('order_no', { length: 30 }).notNull(),
  customerUserId: fk('customer_user_id').notNull().references(() => users.id),
  address: json('address').notNull(),
  subtotalPaise: paise('subtotal_paise'), discountPaise: paise('discount_paise'), shippingPaise: paise('shipping_paise'),
  platformFeePaise: paise('platform_fee_paise'), offerFeePaise: paise('offer_fee_paise'), gstPaise: paise('gst_paise'),
  coinsRedeemed: int('coins_redeemed').notNull().default(0), totalPaidPaise: paise('total_paid_paise'),
  paymentMethod: mysqlEnum('payment_method', ['ONLINE', 'COD']).notNull().default('ONLINE'),
  paymentStatus: mysqlEnum('payment_status', ['PENDING', 'PAID', 'FAILED', 'COD_PENDING', 'COD_COLLECTED', 'REFUNDED', 'PARTIALLY_REFUNDED']).notNull().default('PENDING'),
  status: mysqlEnum('status', ['PENDING_PAYMENT', 'PLACED', 'CANCELLED', 'COMPLETED']).notNull().default('PENDING_PAYMENT'),
  razorpayOrderId: varchar('razorpay_order_id', { length: 60 }),
  reservedUntil: timestamp('reserved_until'),
  walletPaidPaise: paise('wallet_paid_paise'),
  coinsEarned: int('coins_earned').notNull().default(0), coinsEarnedCredited: boolean('coins_earned_credited').notNull().default(false),
  cancelReasonCode: varchar('cancel_reason_code', { length: 50 }),
  cancelReasonText: varchar('cancel_reason_text', { length: 500 }),
  cancelledBy: mysqlEnum('cancelled_by', ['CUSTOMER', 'ADMIN', 'VENDOR', 'SYSTEM']),
  cancelledAt: timestamp('cancelled_at'),
  refundStatus: mysqlEnum('refund_status', ['NONE', 'PENDING', 'PARTIAL', 'COMPLETE', 'FAILED']).notNull().default('NONE'),
  influencerId: fk('influencer_id'),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ no: uniqueIndex('uq_order_no').on(t.orderNo), cust: index('ix_order_cust').on(t.customerUserId), rzp: index('ix_order_rzp').on(t.razorpayOrderId), st: index('ix_order_status').on(t.status, t.reservedUntil) }));

export const subOrders = mysqlTable('sub_orders', {
  id: id(), orderId: fk('order_id').notNull().references(() => orders.id), vendorId: fk('vendor_id').notNull().references(() => vendors.id),
  subNo: varchar('sub_no', { length: 40 }).notNull(),
  status: mysqlEnum('status', ['PLACED', 'PACKED', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED']).notNull().default('PLACED'),
  itemsTotalPaise: paise('items_total_paise'), shippingPaise: paise('shipping_paise'),
  commissionPaise: paise('commission_paise'), vendorPayoutPaise: paise('vendor_payout_paise'),
  cancelReasonCode: varchar('cancel_reason_code', { length: 50 }),
  cancelReasonText: varchar('cancel_reason_text', { length: 500 }),
  cancelledBy: mysqlEnum('cancelled_by', ['CUSTOMER', 'ADMIN', 'VENDOR', 'SYSTEM']),
  cancelledAt: timestamp('cancelled_at'),
  deliveredAt: timestamp('delivered_at'), createdAt: created(), updatedAt: updated(),
}, (t) => ({ o: index('ix_sub_order').on(t.orderId), v: index('ix_sub_vendor').on(t.vendorId), no: uniqueIndex('uq_sub_no').on(t.subNo) }));

export const orderItems = mysqlTable('order_items', {
  id: id(), orderId: fk('order_id').notNull().references(() => orders.id), subOrderId: fk('sub_order_id').references(() => subOrders.id),
  productId: fk('product_id').notNull().references(() => products.id), vendorId: fk('vendor_id').notNull().references(() => vendors.id),
  title: varchar('title', { length: 255 }).notNull(), image: varchar('image', { length: 500 }),
  size: varchar('size', { length: 40 }), color: varchar('color', { length: 60 }),
  unitPricePaise: paise('unit_price_paise'), quantity: int('quantity').notNull(),
  lineTotalPaise: paise('line_total_paise'), discountSharePaise: paise('discount_share_paise'),
  refundedQty: int('refunded_qty').notNull().default(0), createdAt: created(),
}, (t) => ({ o: index('ix_oi_order').on(t.orderId), s: index('ix_oi_sub').on(t.subOrderId) }));

export const orderStatusHistory = mysqlTable('order_status_history', {
  id: id(), orderId: fk('order_id').notNull().references(() => orders.id), subOrderId: fk('sub_order_id'),
  status: varchar('status', { length: 40 }).notNull(), note: varchar('note', { length: 500 }), actorUserId: fk('actor_user_id'), createdAt: created(),
}, (t) => ({ o: index('ix_osh_order').on(t.orderId) }));

export const payments = mysqlTable('payments', {
  id: id(), orderId: fk('order_id').notNull().references(() => orders.id),
  razorpayOrderId: varchar('razorpay_order_id', { length: 60 }), razorpayPaymentId: varchar('razorpay_payment_id', { length: 60 }),
  signatureVerified: boolean('signature_verified').notNull().default(false), method: varchar('method', { length: 30 }),
  amountPaise: paise('amount_paise'), status: mysqlEnum('status', ['CREATED', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED']).notNull().default('CREATED'),
  raw: json('raw'), createdAt: created(), updatedAt: updated(),
}, (t) => ({ o: index('ix_pay_order').on(t.orderId), pid: uniqueIndex('uq_pay_rzp').on(t.razorpayPaymentId) }));

export const refunds = mysqlTable('refunds', {
  id: id(), orderId: fk('order_id').notNull().references(() => orders.id), subOrderId: fk('sub_order_id'), orderItemId: fk('order_item_id'),
  returnId: fk('return_id'), amountPaise: paise('amount_paise'),
  destination: mysqlEnum('destination', ['SOURCE', 'WALLET', 'BANK', 'COINS']).notNull(),
  status: mysqlEnum('status', ['INITIATED', 'PENDING', 'PROCESSED', 'FAILED']).notNull().default('INITIATED'),
  bankAccountId: fk('bank_account_id'),
  payoutReference: varchar('payout_reference', { length: 100 }),
  processedBy: fk('processed_by'),
  processedAt: timestamp('processed_at'),
  failureReason: varchar('failure_reason', { length: 500 }),
  attempts: int('attempts').notNull().default(0),
  razorpayRefundId: varchar('razorpay_refund_id', { length: 60 }), idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  reason: varchar('reason', { length: 500 }), breakdown: json('breakdown'), createdAt: created(), updatedAt: updated(),
}, (t) => ({ idem: uniqueIndex('uq_refund_idem').on(t.idempotencyKey), o: index('ix_ref_order').on(t.orderId), st: index('ix_ref_status').on(t.status) }));

export const returns = mysqlTable('returns', {
  id: id(), orderId: fk('order_id').notNull().references(() => orders.id), subOrderId: fk('sub_order_id').notNull(), orderItemId: fk('order_item_id').notNull(),
  quantity: int('quantity').notNull().default(1),
  reasonCode: varchar('reason_code', { length: 50 }),
  reasonText: varchar('reason_text', { length: 500 }),
  reason: varchar('reason', { length: 500 }).notNull(), images: json('images'),
  status: mysqlEnum('status', ['REQUESTED', 'APPROVED', 'REJECTED', 'PICKUP_SCHEDULED', 'RECEIVED', 'REFUNDED', 'CANCELLED']).notNull().default('REQUESTED'),
  decisionNote: varchar('decision_note', { length: 500 }), decidedBy: fk('decided_by'), pickupAt: timestamp('pickup_at'), receivedAt: timestamp('received_at'),
  pickupAwb: varchar('pickup_awb', { length: 80 }),
  qcStatus: mysqlEnum('qc_status', ['PENDING', 'PASSED', 'FAILED']).notNull().default('PENDING'),
  qcNote: varchar('qc_note', { length: 500 }),
  refundDestination: mysqlEnum('refund_destination', ['SOURCE', 'WALLET', 'BANK', 'COINS']),
  bankAccountId: fk('bank_account_id'),
  resellable: boolean('resellable').notNull().default(true),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ o: index('ix_ret_order').on(t.orderId) }));

export const coinLedger = mysqlTable('coin_ledger', {
  id: id(), userId: fk('user_id').notNull().references(() => users.id),
  type: mysqlEnum('type', ['EARN', 'REDEEM', 'REFUND_CREDIT', 'REVERSE', 'EXPIRE', 'ADMIN_ADJUST', 'BONUS']).notNull(),
  amount: int('amount').notNull(), // signed coins; 1 coin = INR 1
  orderId: fk('order_id'), balanceAfter: int('balance_after').notNull(), reason: varchar('reason', { length: 255 }),
  expiresAt: timestamp('expires_at'), refKey: varchar('ref_key', { length: 120 }), createdAt: created(),
}, (t) => ({ u: index('ix_coin_user').on(t.userId), ref: uniqueIndex('uq_coin_ref').on(t.refKey) }));

export const supportTickets = mysqlTable('support_tickets', {
  id: id(), ticketNo: varchar('ticket_no', { length: 30 }).notNull(), orderId: fk('order_id'), customerUserId: fk('customer_user_id').notNull(),
  email: varchar('email', { length: 190 }).notNull(),
  issueType: mysqlEnum('issue_type', ['DELIVERY', 'PRODUCT_ISSUE', 'PAYMENT', 'REFUND', 'RETURN', 'OTHER']).notNull(),
  subject: varchar('subject', { length: 200 }).notNull(), status: mysqlEnum('status', ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).notNull().default('OPEN'),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ no: uniqueIndex('uq_ticket_no').on(t.ticketNo), o: index('ix_ticket_order').on(t.orderId) }));

export const ticketMessages = mysqlTable('ticket_messages', {
  id: id(), ticketId: fk('ticket_id').notNull().references(() => supportTickets.id), authorUserId: fk('author_user_id').notNull(),
  authorRole: mysqlEnum('author_role', ROLE).notNull(), body: text('body').notNull(), createdAt: created(),
}, (t) => ({ t: index('ix_tm_ticket').on(t.ticketId) }));

export const ticketAttachments = mysqlTable('ticket_attachments', {
  id: id(), ticketId: fk('ticket_id').notNull().references(() => supportTickets.id), messageId: fk('message_id'),
  originalName: varchar('original_name', { length: 255 }).notNull(), storedName: varchar('stored_name', { length: 120 }).notNull(),
  mime: varchar('mime', { length: 80 }).notNull(), sizeBytes: int('size_bytes').notNull(), createdAt: created(),
}, (t) => ({ t: index('ix_ta_ticket').on(t.ticketId) }));

export const emailOutbox = mysqlTable('email_outbox', {
  id: id(), toEmail: varchar('to_email', { length: 190 }).notNull(), subject: varchar('subject', { length: 255 }).notNull(), body: text('body').notNull(),
  template: varchar('template', { length: 60 }), status: mysqlEnum('status', ['QUEUED', 'SENT', 'FAILED', 'PREVIEW']).notNull().default('QUEUED'),
  error: varchar('error', { length: 500 }), sentAt: timestamp('sent_at'), createdAt: created(),
}, (t) => ({ s: index('ix_mail_status').on(t.status) }));

export const payouts = mysqlTable('payouts', {
  id: id(), vendorId: fk('vendor_id').notNull().references(() => vendors.id), amountPaise: paise('amount_paise'),
  status: mysqlEnum('status', ['PENDING', 'PAID']).notNull().default('PENDING'), periodStart: timestamp('period_start'), periodEnd: timestamp('period_end'),
  paidAt: timestamp('paid_at'), reference: varchar('reference', { length: 80 }), createdAt: created(),
}, (t) => ({ v: index('ix_payout_vendor').on(t.vendorId) }));

export const settings = mysqlTable('settings', {
  key: varchar('key', { length: 80 }).primaryKey(), value: json('value').notNull(), updatedAt: updated(),
});

export const rolePermissions = mysqlTable('role_permissions', {
  id: id(), role: mysqlEnum('role', ROLE).notNull(), module: varchar('module', { length: 40 }).notNull(),
  canView: boolean('can_view').notNull().default(false), canCreate: boolean('can_create').notNull().default(false),
  canEdit: boolean('can_edit').notNull().default(false), canDelete: boolean('can_delete').notNull().default(false),
  canApprove: boolean('can_approve').notNull().default(false),
}, (t) => ({ rm: uniqueIndex('uq_role_module').on(t.role, t.module) }));

export const keywords = mysqlTable('keywords', {
  id: id(), term: varchar('term', { length: 120 }).notNull(), pinned: boolean('pinned').notNull().default(false), hidden: boolean('hidden').notNull().default(false),
}, (t) => ({ t: uniqueIndex('uq_kw').on(t.term) }));

export const searchLogs = mysqlTable('search_logs', {
  id: id(), userId: fk('user_id'), term: varchar('term', { length: 160 }).notNull(), resultCount: int('result_count').notNull().default(0), createdAt: created(),
}, (t) => ({ t: index('ix_sl_term').on(t.term) }));

export const auditLogs = mysqlTable('audit_logs', {
  id: id(), actorUserId: fk('actor_user_id'), actorRole: varchar('actor_role', { length: 20 }), action: varchar('action', { length: 80 }).notNull(),
  entity: varchar('entity', { length: 60 }), entityId: varchar('entity_id', { length: 60 }), detail: json('detail'), createdAt: created(),
}, (t) => ({ a: index('ix_audit_action').on(t.action) }));

export const webhookEvents = mysqlTable('webhook_events', {
  id: id(), eventId: varchar('event_id', { length: 120 }).notNull(), type: varchar('type', { length: 60 }).notNull(), payload: json('payload'), createdAt: created(),
}, (t) => ({ e: uniqueIndex('uq_webhook_event').on(t.eventId) }));

export const refreshTokens = mysqlTable('refresh_tokens', {
  id: id(), userId: fk('user_id').notNull().references(() => users.id), tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(), revokedAt: timestamp('revoked_at'), createdAt: created(),
}, (t) => ({ h: uniqueIndex('uq_rt_hash').on(t.tokenHash) }));

export const passwordResets = mysqlTable('password_resets', {
  id: id(), userId: fk('user_id').notNull().references(() => users.id), tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(), usedAt: timestamp('used_at'), createdAt: created(),
}, (t) => ({ h: uniqueIndex('uq_pr_hash').on(t.tokenHash) }));

export const wallets = mysqlTable('wallets', {
  id: id(),
  userId: fk('user_id').notNull().references(() => users.id),
  balancePaise: paise('balance_paise'),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ u: uniqueIndex('uq_wallet_user').on(t.userId) }));

export const walletTransactions = mysqlTable('wallet_transactions', {
  id: id(),
  userId: fk('user_id').notNull().references(() => users.id),
  type: mysqlEnum('type', ['REFUND_CREDIT', 'ORDER_PAYMENT', 'ORDER_PAYMENT_REVERSAL', 'ADMIN_ADJUST', 'WITHDRAWAL_HOLD', 'WITHDRAWAL_REVERSAL']).notNull(),
  amountPaise: int('amount_paise').notNull(),
  balanceAfterPaise: int('balance_after_paise').notNull(),
  orderId: fk('order_id'),
  refundId: fk('refund_id'),
  refKey: varchar('ref_key', { length: 120 }).notNull(),
  reason: varchar('reason', { length: 255 }),
  createdAt: created(),
}, (t) => ({ u: index('ix_wtx_user').on(t.userId), ref: uniqueIndex('uq_wtx_ref').on(t.refKey) }));

export const customerBankAccounts = mysqlTable('customer_bank_accounts', {
  id: id(),
  userId: fk('user_id').notNull().references(() => users.id),
  type: mysqlEnum('type', ['BANK', 'UPI']).notNull(),
  holderName: varchar('holder_name', { length: 150 }).notNull(),
  bankName: varchar('bank_name', { length: 120 }),
  accountNumberEnc: text('account_number_enc'),
  accountLast4: varchar('account_last4', { length: 8 }),
  ifsc: varchar('ifsc', { length: 20 }),
  upiIdEnc: text('upi_id_enc'),
  isDefault: boolean('is_default').notNull().default(false),
  verifiedAt: timestamp('verified_at'),
  createdAt: created(), deletedAt: deleted(),
}, (t) => ({ u: index('ix_cba_user').on(t.userId) }));

// Wallet -> bank/UPI withdrawals (COD refunds). Amount is HELD (debited) at request time; reversed on reject/cancel/fail.
export const withdrawalRequests = mysqlTable('withdrawal_requests', {
  id: id(),
  userId: fk('user_id').notNull(),
  bankAccountId: fk('bank_account_id').notNull(),
  amountPaise: paise('amount_paise'),
  bankSnapshot: text('bank_snapshot').notNull(), // AES-256-GCM encrypted JSON of the destination at request time
  bankSummary: varchar('bank_summary', { length: 200 }).notNull(), // masked, safe to show (e.g. "HDFC ••••1234 · Asha Rao")
  status: mysqlEnum('status', ['PENDING', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED', 'CANCELLED']).notNull().default('PENDING'),
  provider: varchar('provider', { length: 20 }),
  utr: varchar('utr', { length: 60 }),
  providerRef: varchar('provider_ref', { length: 80 }),
  processedBy: fk('processed_by'),
  processedAt: timestamp('processed_at'),
  note: varchar('note', { length: 300 }),
  idempotencyKey: varchar('idempotency_key', { length: 120 }).notNull(),
  createdAt: created(), updatedAt: updated(),
}, (t) => ({ idem: uniqueIndex('uq_wd_idem').on(t.idempotencyKey), u: index('ix_wd_user').on(t.userId), st: index('ix_wd_status').on(t.status) }));

export const cancelReasons = mysqlTable('cancel_reasons', {
  id: id(),
  code: varchar('code', { length: 50 }).notNull(),
  label: varchar('label', { length: 200 }).notNull(),
  requiresNote: boolean('requires_note').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  sort: int('sort').notNull().default(0),
}, (t) => ({ c: uniqueIndex('uq_cr_code').on(t.code) }));

export const returnReasons = mysqlTable('return_reasons', {
  id: id(),
  code: varchar('code', { length: 50 }).notNull(),
  label: varchar('label', { length: 200 }).notNull(),
  requiresPhoto: boolean('requires_photo').notNull().default(false),
  requiresNote: boolean('requires_note').notNull().default(false),
  enabled: boolean('enabled').notNull().default(true),
  sort: int('sort').notNull().default(0),
}, (t) => ({ c: uniqueIndex('uq_rr_code').on(t.code) }));

export const vendorLedger = mysqlTable('vendor_ledger', {
  id: id(),
  vendorId: fk('vendor_id').notNull().references(() => vendors.id),
  subOrderId: fk('sub_order_id'),
  type: mysqlEnum('type', ['SALE', 'COMMISSION', 'REFUND_CLAWBACK', 'PAYOUT']).notNull(),
  amountPaise: int('amount_paise').notNull(),
  refKey: varchar('ref_key', { length: 120 }).notNull(),
  note: varchar('note', { length: 255 }),
  createdAt: created(),
}, (t) => ({ v: index('ix_vl_vendor').on(t.vendorId), ref: uniqueIndex('uq_vl_ref').on(t.refKey) }));

export const influencers = mysqlTable('influencers', {
  id: id(),
  name: varchar('name', { length: 150 }).notNull(),
  code: varchar('code', { length: 20 }).notNull(),
  status: mysqlEnum('status', ['ACTIVE', 'PAUSED']).notNull().default('ACTIVE'),
  notes: text('notes'),
  createdBy: fk('created_by'),
  createdAt: created(),
}, (t) => ({ codeIdx: uniqueIndex('uq_influencer_code').on(t.code) }));

export const referralVisits = mysqlTable('referral_visits', {
  id: id(),
  influencerId: fk('influencer_id').notNull().references(() => influencers.id),
  visitorId: varchar('visitor_id', { length: 80 }).notNull(),
  landingPath: varchar('landing_path', { length: 300 }).notNull().default('/'),
  createdAt: created(),
}, (t) => ({ infDt: index('ix_ref_visit_inf_dt').on(t.influencerId, t.createdAt) }));
