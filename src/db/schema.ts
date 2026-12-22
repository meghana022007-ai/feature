import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "owner",
  "manager",
  "staff",
  "viewer",
  "customer",
]);

export const productStatusEnum = pgEnum("product_status", [
  "draft",
  "published",
  "archived",
]);

export const orderStatusEnum = pgEnum("order_status", [
  "pending_payment",
  "payment_failed",
  "placed",
  "paid",
  "confirmed",
  "processing",
  "invoiced",
  "packed",
  "ready_for_dispatch",
  "shipped",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "return_requested",
  "returned",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "upi",
  "netbanking",
  "card",
  "cod",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "paid",
  "failed",
  "partially_refunded",
  "refunded",
]);

export const billingModeEnum = pgEnum("billing_mode", [
  "case_a_api",
  "case_a_file",
  "case_b_allocated",
  "case_c_builtin",
]);

export const billingSyncStatusEnum = pgEnum("billing_sync_status", [
  "not_applicable",
  "pending",
  "synced",
  "failed",
  "manual_pending",
]);

export const stockMovementReasonEnum = pgEnum("stock_movement_reason", [
  "initial_seed",
  "admin_adjustment",
  "stock_received",
  "count_correction",
  "allocation_change",
  "damage",
  "loss",
  "supplier_return",
  "safety_buffer_change",
  "checkout_reserve",
  "checkout_release",
  "order_commit",
  "order_cancellation",
  "return_restock",
  "billing_sync",
]);

export const reservationStatusEnum = pgEnum("reservation_status", [
  "active",
  "committed",
  "released",
  "expired",
]);

export const discountTypeEnum = pgEnum("discount_type", [
  "percent",
  "flat",
  "free_shipping",
]);

export const returnStatusEnum = pgEnum("return_status", [
  "requested",
  "approved",
  "pickup_scheduled",
  "received",
  "inspected",
  "completed",
  "rejected",
  "refunded_restocked",
]);

export const reviewStatusEnum = pgEnum("review_status", [
  "pending",
  "approved",
  "rejected",
  "hidden",
]);

export const authTokenPurposeEnum = pgEnum("auth_token_purpose", [
  "password_reset",
  "email_verification",
]);

export const notificationChannelEnum = pgEnum("notification_channel", [
  "email",
  "sms",
  "whatsapp",
]);

export const notificationStatusEnum = pgEnum("notification_status", [
  "queued",
  "sent",
  "failed",
]);

export interface AddressSnapshot {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  gstin?: string;
}

export interface VariantTensionBound {
  minLbs: number;
  maxLbs: number;
}

export interface ProductSpecsJson {
  weight: string;
  balance: string;
  flex: string;
  level: string;
  playStyle?: string;
  accessoryGroup?: string;
  minTensionLbs?: number;
  maxTensionLbs?: number;
  recommendedTension?: string;
  material?: string;
  frameMaterial?: string;
  shaftMaterial?: string;
  cushioning?: string;
  stability?: string;
  outsole?: string;
  upperMaterial?: string;
  dimensions?: string;
  compartments?: string;
  shoeCompartment?: string;
  thermalProtection?: string;
  intendedUsage?: string;
  featherType?: string;
  corkType?: string;
  speed?: string;
  gauge?: string;
  length?: string;
  sizeRange?: string;
  width?: string;
  courtType?: string;
  fit?: string;
  capacity?: string;
  gripType?: string;
  spec?: string;
  attributes?: Record<string, string>;
  factoryStringing?: "unstrung" | "strung";
  variantTensionLimits?: Record<string, VariantTensionBound>;
  externalRef?: string;
  taxConfirmed?: boolean;
  /** Internal research / compliance metadata — never exposed in storefront APIs. */
  internalMeta?: {
    rawNameBackup?: string;
    imageRightsStatus?: string;
    previousUnverifiedImages?: string[];
    [key: string]: unknown;
  };
}

export interface OrderItemCustomizationSnapshot {
  mode: "custom";
  stringProductId: string;
  stringSlug: string;
  stringVariantId: string;
  stringSku: string;
  stringName: string;
  stringThickness: string;
  tensionLbs: number;
  racketUnitPricePaise: number;
  stringUnitPricePaise: number;
  stringingChargePaise: number;
}

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("customer"),
  isActive: boolean("is_active").notNull().default(true),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  twoFactorSecret: text("two_factor_secret"),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastActivityAt: timestamp("last_activity_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("sessions_user_idx").on(table.userId),
    index("sessions_expires_idx").on(table.expiresAt),
  ]
);

export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: authTokenPurposeEnum("purpose").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("auth_tokens_user_purpose_idx").on(table.userId, table.purpose),
  ]
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    brand: text("brand").notNull(),
    series: text("series").notNull(),
    category: text("category").notNull(),
    subcategory: text("subcategory").notNull().default(""),
    description: text("description").notNull().default(""),
    highlights: jsonb("highlights").$type<string[]>().notNull().default([]),
    pricePaise: integer("price_paise").notNull(),
    compareAtPricePaise: integer("compare_at_price_paise"),
    hsnCode: text("hsn_code").notNull().default("9506"),
    gstRateBps: integer("gst_rate_bps").notNull().default(1800),
    theme: text("theme").notNull().default("light"),
    badges: jsonb("badges").$type<string[]>().notNull().default([]),
    specs: jsonb("specs").$type<ProductSpecsJson>().notNull(),
    images: jsonb("images").$type<string[]>().notNull().default([]),
    model3dUrl: text("model_3d_url"),
    seoTitle: text("seo_title"),
    seoDescription: text("seo_description"),
    catalogueVisible: boolean("catalogue_visible").notNull().default(false),
    status: productStatusEnum("status").notNull().default("published"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("products_status_category_idx").on(table.status, table.category),
  ]
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    sku: text("sku").notNull().unique(),
    barcode: text("barcode"),
    billingCode: text("billing_code"),
    title: text("title").notNull(),
    colourName: text("colour_name").notNull().default("Standard"),
    colourHex: text("colour_hex").notNull().default("#000000"),
    sizeLabel: text("size_label").notNull().default("Standard"),
    pricePaise: integer("price_paise").notNull(),
    compareAtPricePaise: integer("compare_at_price_paise"),
    costPricePaise: integer("cost_price_paise").notNull().default(0),
    physicalStock: integer("physical_stock").notNull().default(0),
    onlineAllocation: integer("online_allocation").notNull().default(0),
    safetyBuffer: integer("safety_buffer").notNull().default(1),
    reservedStock: integer("reserved_stock").notNull().default(0),
    lowStockThreshold: integer("low_stock_threshold").notNull().default(3),
    inStock: boolean("in_stock").notNull().default(true),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("product_variants_product_idx").on(table.productId)]
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    delta: integer("delta").notNull(),
    previousQty: integer("previous_qty"),
    newQty: integer("new_qty"),
    fieldAffected: text("field_affected")
      .notNull()
      .default("online_allocation"),
    reason: stockMovementReasonEnum("reason").notNull(),
    referenceId: text("reference_id"),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("stock_movements_variant_idx").on(table.variantId, table.createdAt),
  ]
);

export const stockReservations = pgTable(
  "stock_reservations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    referenceKey: text("reference_key").notNull(),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "cascade",
    }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    status: reservationStatusEnum("status").notNull().default("active"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    committedAt: timestamp("committed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("stock_reservations_ref_variant_uidx").on(
      table.referenceKey,
      table.variantId
    ),
    index("stock_reservations_status_expires_idx").on(
      table.status,
      table.expiresAt
    ),
    index("stock_reservations_variant_idx").on(table.variantId),
  ]
);

export interface CartStringingConfigJson {
  mode: "standard" | "custom";
  stringSlug?: string;
  stringSku?: string;
  stringName?: string;
  tensionLbs?: number;
}

export interface CartKitContextJson {
  kitId?: string;
  slot?: string;
  kitName?: string;
}

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: text("order_number").notNull().unique(),
    checkoutRef: text("checkout_ref"),
    idempotencyKey: text("idempotency_key").unique(),
    sessionScope: text("session_scope"),
    customerId: uuid("customer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    customerName: text("customer_name").notNull(),
    customerEmail: text("customer_email").notNull(),
    customerPhone: text("customer_phone").notNull(),
    shippingAddress: jsonb("shipping_address").$type<AddressSnapshot>().notNull(),
    billingAddress: jsonb("billing_address").$type<AddressSnapshot>(),
    status: orderStatusEnum("status").notNull().default("pending_payment"),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    paymentStatus: paymentStatusEnum("payment_status")
      .notNull()
      .default("pending"),
    paymentGatewayRef: text("payment_gateway_ref"),
    appliedCouponId: uuid("applied_coupon_id"),
    couponCode: text("coupon_code"),
    couponReleased: boolean("coupon_released").notNull().default(false),
    subtotalPaise: integer("subtotal_paise").notNull(),
    gstPaise: integer("gst_paise").notNull().default(0),
    shippingPaise: integer("shipping_paise").notNull().default(0),
    discountPaise: integer("discount_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    refundedPaise: integer("refunded_paise").notNull().default(0),
    billingSyncStatus: billingSyncStatusEnum("billing_sync_status")
      .notNull()
      .default("manual_pending"),
    billingInvoiceNumber: text("billing_invoice_number"),
    billingInvoiceUrl: text("billing_invoice_url"),
    courierName: text("courier_name"),
    trackingNumber: text("tracking_number"),
    notes: text("notes"),
    reservedUntil: timestamp("reserved_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("orders_created_idx").on(table.createdAt),
    index("orders_status_payment_idx").on(table.status, table.paymentStatus),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    sku: text("sku").notNull(),
    productName: text("product_name").notNull(),
    variantLabel: text("variant_label").notNull(),
    hsnCode: text("hsn_code").notNull().default("9506"),
    gstRateBps: integer("gst_rate_bps").notNull().default(1800),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    costPricePaise: integer("cost_price_paise"),
    gstPaise: integer("gst_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    customizationJson: jsonb("customization_json").$type<OrderItemCustomizationSnapshot | null>(),
  },
  (table) => [
    index("order_items_order_idx").on(table.orderId),
    index("order_items_variant_idx").on(table.variantId),
  ]
);

export interface HsnRateSettingJson {
  hsnCode: string;
  description: string;
  gstRateBps: number;
}

export const storeSettings = pgTable("store_settings", {
  id: integer("id").primaryKey().default(1),
  storeName: text("store_name").notNull().default("FEATHERS BADMINTON"),
  supportPhone: text("support_phone").notNull().default("+91 80 4123 9988"),
  supportEmail: text("support_email").notNull().default("support@feathers.in"),
  codEnabled: boolean("cod_enabled").notNull().default(true),
  codMaxOrderPaise: integer("cod_max_order_paise").notNull().default(1500000),
  codAllowedPincodes: jsonb("cod_allowed_pincodes")
    .$type<string[]>()
    .notNull()
    .default([]),
  codAllowedPinPrefixes: text("cod_allowed_pin_prefixes").notNull().default("560,400,110,500,600"),
  freeShippingThresholdPaise: integer("free_shipping_threshold_paise")
    .notNull()
    .default(499900),
  defaultShippingPaise: integer("default_shipping_paise")
    .notNull()
    .default(14900),
  localDeliveryPincodes: text("local_delivery_pincodes").notNull().default("560038,560008,560001"),
  customStringingEnabled: boolean("custom_stringing_enabled")
    .notNull()
    .default(false),
  customStringingChargePaise: integer("custom_stringing_charge_paise"),
  defaultSafetyBuffer: integer("default_safety_buffer").notNull().default(1),
  reservationMinutes: integer("reservation_minutes").notNull().default(15),
  returnWindowDays: integer("return_window_days").notNull().default(14),
  allowPromotionCouponStacking: boolean("allow_promotion_coupon_stacking")
    .notNull()
    .default(false),
  upiEnabled: boolean("upi_enabled").notNull().default(true),
  netbankingEnabled: boolean("netbanking_enabled").notNull().default(true),
  cardEnabled: boolean("card_enabled").notNull().default(true),
  hsnRatesJson: jsonb("hsn_rates_json")
    .$type<HsnRateSettingJson[]>()
    .notNull()
    .default([
      { hsnCode: "9506", description: "Badminton racquets, shuttles, grips", gstRateBps: 1200 },
      { hsnCode: "6404", description: "Non-marking indoor footwear", gstRateBps: 1200 },
      { hsnCode: "4202", description: "Badminton kit bags & covers", gstRateBps: 1800 },
      { hsnCode: "6109", description: "Tournament court apparel", gstRateBps: 500 },
    ]),
  smsTemplate: text("sms_template")
    .notNull()
    .default("Hi {{name}}, Feathers order {{order}} of {{total}} is confirmed."),
  whatsappTemplate: text("whatsapp_template")
    .notNull()
    .default("Your Feathers gear {{order}} shipped via {{courier}} ({{tracking}})."),
  invoiceEmailSubject: text("invoice_email_subject")
    .notNull()
    .default("Feathers Tax Invoice {{invoice}} for {{order}}"),
  gatewayProvider: text("gateway_provider").notNull().default("Razorpay"),
  courierProvider: text("courier_provider").notNull().default("Delhivery"),
  operatingHours: text("operating_hours").notNull().default("Mon-Sat 09:30-20:30 IST"),
  billingMode: billingModeEnum("billing_mode")
    .notNull()
    .default("case_b_allocated"),
  sellerName: text("seller_name")
    .notNull()
    .default("Feathers Badminton Pvt. Ltd."),
  sellerGstin: text("seller_gstin").notNull().default("29AAACF1234K1Z9"),
  sellerState: text("seller_state").notNull().default("Karnataka"),
  sellerAddress: text("seller_address")
    .notNull()
    .default("100ft Road, Indiranagar, Bengaluru 560038"),
  invoicePrefix: text("invoice_prefix").notNull().default("FB/26-27/"),
  nextInvoiceSeq: integer("next_invoice_seq").notNull().default(105),
  billingSyncLastSuccessAt: timestamp("billing_sync_last_success_at", {
    withTimezone: true,
  }),
  billingSyncLastError: text("billing_sync_last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorUserId: uuid("actor_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  actorEmail: text("actor_email").notNull(),
  actorRole: text("actor_role").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  beforeData: jsonb("before_data").$type<Record<string, unknown> | null>(),
  afterData: jsonb("after_data").$type<Record<string, unknown> | null>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const coupons = pgTable("coupons", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  description: text("description").notNull().default(""),
  discountType: discountTypeEnum("discount_type").notNull().default("percent"),
  discountValue: integer("discount_value").notNull(), // percent (1..100) or paise if flat
  minOrderPaise: integer("min_order_paise").notNull().default(0),
  maxDiscountPaise: integer("max_discount_paise"),
  categoryFilter: text("category_filter"), // null = all categories
  brandFilter: text("brand_filter"), // null = all brands
  productIds: jsonb("product_ids").$type<string[]>().notNull().default([]),
  customerEmails: jsonb("customer_emails").$type<string[]>().notNull().default([]),
  firstOrderOnly: boolean("first_order_only").notNull().default(false),
  isActive: boolean("is_active").notNull().default(true),
  usageCount: integer("usage_count").notNull().default(0),
  maxUsageCount: integer("max_usage_count"),
  perCustomerLimit: integer("per_customer_limit"),
  startsAt: timestamp("starts_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const couponRedemptions = pgTable(
  "coupon_redemptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    couponId: uuid("coupon_id")
      .notNull()
      .references(() => coupons.id, { onDelete: "cascade" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    customerEmail: text("customer_email").notNull(),
    discountPaise: integer("discount_paise").notNull().default(0),
    status: text("status").notNull().default("applied"), // applied | released
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("coupon_redemptions_coupon_order_uidx").on(
      table.couponId,
      table.orderId
    ),
    index("coupon_redemptions_email_idx").on(table.couponId, table.customerEmail),
  ]
);

export const promotions = pgTable(
  "promotions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description").notNull().default(""),
    scopeType: text("scope_type").notNull().default("storewide"), // product | category | brand | storewide
    scopeValues: jsonb("scope_values").$type<string[]>().notNull().default([]),
    discountType: discountTypeEnum("discount_type").notNull().default("percent"),
    discountValue: integer("discount_value").notNull(),
    maxDiscountPaise: integer("max_discount_paise"),
    stackableWithCoupons: boolean("stackable_with_coupons").notNull().default(false),
    priority: integer("priority").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    isVisible: boolean("is_visible").notNull().default(true),
    badgeText: text("badge_text").notNull().default(""),
    startsAt: timestamp("starts_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("promotions_active_dates_idx").on(table.isActive, table.startsAt, table.endsAt),
  ]
);

export const returnRequests = pgTable("return_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  returnNumber: text("return_number").unique(),
  orderNumber: text("order_number").notNull(),
  customerEmail: text("customer_email").notNull(),
  reason: text("reason").notNull(),
  evidenceKeys: jsonb("evidence_keys").$type<string[]>().notNull().default([]),
  status: returnStatusEnum("status").notNull().default("requested"),
  pickupCourier: text("pickup_courier"),
  pickupTrackingNumber: text("pickup_tracking_number"),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  inspectedByUserId: uuid("inspected_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  inspectedAt: timestamp("inspected_at", { withTimezone: true }),
  inspectionOutcome: text("inspection_outcome"),
  inspectionNote: text("inspection_note"),
  approvedRestockQty: integer("approved_restock_qty").notNull().default(0),
  restocked: boolean("restocked").notNull().default(false),
  restockedAt: timestamp("restocked_at", { withTimezone: true }),
  refundAmountPaise: integer("refund_amount_paise").notNull().default(0),
  refundedPaise: integer("refunded_paise").notNull().default(0),
  refundStatus: text("refund_status").notNull().default("not_applicable"),
  adminNote: text("admin_note"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const returnItems = pgTable(
  "return_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    returnRequestId: uuid("return_request_id")
      .notNull()
      .references(() => returnRequests.id, { onDelete: "cascade" }),
    orderItemId: uuid("order_item_id")
      .notNull()
      .references(() => orderItems.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id").references(() => productVariants.id, {
      onDelete: "set null",
    }),
    sku: text("sku").notNull(),
    productName: text("product_name").notNull(),
    variantLabel: text("variant_label").notNull(),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    gstPaise: integer("gst_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    inspectionOutcome: text("inspection_outcome"),
    resellableQty: integer("resellable_qty").notNull().default(0),
    damagedQty: integer("damaged_qty").notNull().default(0),
    restockedQty: integer("restocked_qty").notNull().default(0),
  },
  (table) => [
    index("return_items_request_idx").on(table.returnRequestId),
    index("return_items_order_item_idx").on(table.orderItemId),
  ]
);

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    channel: notificationChannelEnum("channel").notNull().default("email"),
    recipient: text("recipient").notNull(),
    eventType: text("event_type").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    dedupeKey: text("dedupe_key"),
    status: notificationStatusEnum("status").notNull().default("queued"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("notifications_order_idx").on(table.orderId),
    uniqueIndex("notifications_dedupe_uidx")
      .on(table.dedupeKey)
      .where(sql`${table.dedupeKey} IS NOT NULL`),
  ]
);

export interface ShipmentEventJson {
  status: string;
  note: string;
  at: string;
}

export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    previousStatus: text("previous_status"),
    newStatus: text("new_status"),
    customerVisible: boolean("customer_visible").notNull().default(true),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorName: text("actor_name").notNull().default("System"),
    note: text("note").notNull(),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("order_events_order_created_idx").on(table.orderId, table.createdAt),
  ]
);

export const orderShipments = pgTable("order_shipments", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .notNull()
    .unique()
    .references(() => orders.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("manual"),
  courier: text("courier"),
  trackingNumber: text("tracking_number"),
  trackingUrl: text("tracking_url"),
  labelUrl: text("label_url"),
  shipmentStatus: text("shipment_status").notNull().default("pending"),
  events: jsonb("events").$type<ShipmentEventJson[]>().notNull().default([]),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const orderCancellations = pgTable("order_cancellations", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .notNull()
    .unique()
    .references(() => orders.id, { onDelete: "cascade" }),
  requestedBy: text("requested_by").notNull().default("customer"),
  actorUserId: uuid("actor_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("approved"),
  refundRequired: boolean("refund_required").notNull().default(false),
  refundAmountPaise: integer("refund_amount_paise").notNull().default(0),
  refundStatus: text("refund_status").notNull().default("not_applicable"),
  inventoryAction: text("inventory_action").notNull().default("none"),
  approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const paymentIntents = pgTable(
  "payment_intents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    provider: text("provider").notNull().default("sandbox"),
    providerOrderId: text("provider_order_id").unique(),
    attemptNumber: integer("attempt_number").notNull().default(1),
    amountPaise: integer("amount_paise").notNull(),
    currency: text("currency").notNull().default("INR"),
    method: paymentMethodEnum("method").notNull(),
    status: text("status").notNull().default("created"),
    idempotencyKey: text("idempotency_key").unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payment_intents_order_idx").on(table.orderId, table.attemptNumber),
    index("payment_intents_status_idx").on(table.status),
  ]
);

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    paymentIntentId: uuid("payment_intent_id").references(
      () => paymentIntents.id,
      { onDelete: "set null" }
    ),
    provider: text("provider").notNull().default("sandbox"),
    providerTransactionRef: text("provider_transaction_ref").unique(),
    idempotencyKey: text("idempotency_key").unique(),
    transactionType: text("transaction_type").notNull(), // capture | failure | refund | cod_collection | reconciliation
    paymentMethod: text("payment_method").notNull(),
    status: text("status").notNull().default("pending"), // pending | processing | succeeded | failed | requires_action
    amountPaise: integer("amount_paise").notNull(),
    refundAmountPaise: integer("refund_amount_paise").notNull().default(0),
    currency: text("currency").notNull().default("INR"),
    failureReason: text("failure_reason"),
    rawEventId: text("raw_event_id"),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payment_transactions_order_idx").on(table.orderId, table.createdAt),
    index("payment_transactions_status_idx").on(table.status, table.transactionType),
  ]
);

export const paymentWebhookEvents = pgTable(
  "payment_webhook_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    provider: text("provider").notNull().default("sandbox"),
    eventKey: text("event_key").notNull().unique(),
    eventType: text("event_type").notNull(),
    payloadHash: text("payload_hash").notNull(),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("processed"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("payment_webhook_events_order_idx").on(table.orderId)]
);

export const refundRequests = pgTable(
  "refund_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    returnRequestId: uuid("return_request_id").references(
      () => returnRequests.id,
      { onDelete: "set null" }
    ),
    cancellationId: uuid("cancellation_id").references(
      () => orderCancellations.id,
      { onDelete: "set null" }
    ),
    sourceType: text("source_type").notNull(), // cancellation | return | late_capture_reconciliation | manual_adjustment
    reason: text("reason").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    gstPaise: integer("gst_paise").notNull().default(0),
    status: text("status").notNull().default("pending_refund"), // pending_refund | approved | processing | refunded | failed
    provider: text("provider").notNull().default("sandbox"),
    providerRefundRef: text("provider_refund_ref").unique(),
    failureReason: text("failure_reason"),
    idempotencyKey: text("idempotency_key").unique(),
    requestedByUserId: uuid("requested_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    authorizedByUserId: uuid("authorized_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("refund_requests_order_idx").on(table.orderId, table.status),
    index("refund_requests_return_idx").on(table.returnRequestId),
  ]
);

export const documentSequences = pgTable("document_sequences", {
  key: text("key").primaryKey(),
  lastSeq: integer("last_seq").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export interface InvoiceLineItemSnapshotJson {
  orderItemId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  hsnCode: string;
  gstRateBps: number;
  quantity: number;
  unitPricePaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
}

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    invoiceNumber: text("invoice_number").notNull().unique(),
    financialYear: text("financial_year").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    sellerName: text("seller_name").notNull(),
    sellerGstin: text("seller_gstin").notNull(),
    sellerState: text("seller_state").notNull(),
    sellerAddress: text("seller_address").notNull(),
    customerName: text("customer_name").notNull(),
    customerEmail: text("customer_email").notNull(),
    customerGstin: text("customer_gstin"),
    billingAddress: jsonb("billing_address").$type<AddressSnapshot>().notNull(),
    shippingAddress: jsonb("shipping_address").$type<AddressSnapshot>().notNull(),
    lineItems: jsonb("line_items")
      .$type<InvoiceLineItemSnapshotJson[]>()
      .notNull()
      .default([]),
    taxablePaise: integer("taxable_paise").notNull(),
    discountPaise: integer("discount_paise").notNull().default(0),
    shippingPaise: integer("shipping_paise").notNull().default(0),
    cgstPaise: integer("cgst_paise").notNull().default(0),
    sgstPaise: integer("sgst_paise").notNull().default(0),
    igstPaise: integer("igst_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    status: text("status").notNull().default("issued"), // issued | cancelled_by_credit_note
    storageKey: text("storage_key"),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("invoices_fy_idx").on(table.financialYear, table.issuedAt),
    index("invoices_order_number_idx").on(table.orderNumber),
  ]
);

export const creditNotes = pgTable(
  "credit_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    creditNoteNumber: text("credit_note_number").notNull().unique(),
    financialYear: text("financial_year").notNull(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    invoiceNumber: text("invoice_number").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    refundRequestId: uuid("refund_request_id").references(
      () => refundRequests.id,
      { onDelete: "set null" }
    ),
    reason: text("reason").notNull(),
    taxablePaise: integer("taxable_paise").notNull().default(0),
    cgstPaise: integer("cgst_paise").notNull().default(0),
    sgstPaise: integer("sgst_paise").notNull().default(0),
    igstPaise: integer("igst_paise").notNull().default(0),
    gstPaise: integer("gst_paise").notNull().default(0),
    amountPaise: integer("amount_paise").notNull(),
    issuedByUserId: uuid("issued_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("credit_notes_invoice_idx").on(table.invoiceId),
    index("credit_notes_order_idx").on(table.orderId),
  ]
);

export const debitNotes = pgTable(
  "debit_notes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    debitNoteNumber: text("debit_note_number").notNull().unique(),
    financialYear: text("financial_year").notNull(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    invoiceNumber: text("invoice_number").notNull(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    orderNumber: text("order_number").notNull(),
    reason: text("reason").notNull(),
    gstPaise: integer("gst_paise").notNull().default(0),
    amountPaise: integer("amount_paise").notNull(),
    issuedByUserId: uuid("issued_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    issuedAt: timestamp("issued_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("debit_notes_invoice_idx").on(table.invoiceId)]
);

export const customerProfiles = pgTable("customer_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  defaultCity: text("default_city").notNull().default(""),
  defaultState: text("default_state").notNull().default(""),
  defaultPincode: text("default_pincode").notNull().default(""),
  gstin: text("gstin"),
  adminNotes: text("admin_notes"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const billingSyncJobs = pgTable("billing_sync_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  mode: billingModeEnum("mode").notNull(),
  jobType: text("job_type").notNull().default("billing_invoice_push"), // billing_invoice_push | stock_sync | courier_webhook | settlement_reconcile
  reference: text("reference").notNull().default(""),
  direction: text("direction").notNull(), // inbound | outbound | reconciliation | stock_diff
  status: text("status").notNull(), // success | completed | queued | failed | partial
  attempts: integer("attempts").notNull().default(1),
  lastError: text("last_error"),
  itemsProcessed: integer("items_processed").notNull().default(0),
  summary: text("summary").notNull().default(""),
  actorUserId: uuid("actor_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export interface TournamentDrawMatchJson {
  id: string;
  round: string;
  court: string;
  playerA: string;
  playerB: string;
  score: string;
  winner: string | null;
}

export const tournaments = pgTable("tournaments", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  city: text("city").notNull(),
  venue: text("venue").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
  registrationOpenAt: text("registration_open_at"),
  registrationCloseAt: text("registration_close_at"),
  category: text("category").notNull(),
  categoriesJson: jsonb("categories_json").$type<string[]>().notNull().default([]),
  rules: text("rules").notNull().default(""),
  status: text("status").notNull().default("open"), // draft | open | closed | completed
  draws: jsonb("draws").$type<TournamentDrawMatchJson[]>().notNull().default([]),
  galleryUrls: jsonb("gallery_urls").$type<string[]>().notNull().default([]),
  entryFeePaise: integer("entry_fee_paise").notNull().default(0),
  maxSlots: integer("max_slots").notNull().default(64),
  registeredCount: integer("registered_count").notNull().default(0),
  isOpen: boolean("is_open").notNull().default(true),
  isPublished: boolean("is_published").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const tournamentRegistrations = pgTable("tournament_registrations", {
  id: uuid("id").defaultRandom().primaryKey(),
  tournamentId: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  playerName: text("player_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  division: text("division").notNull(),
  clubName: text("club_name").notNull().default(""),
  paymentStatus: text("payment_status").notNull().default("pending"), // pending | paid
  paymentMethod: text("payment_method").notNull().default("offline"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    gstin: text("gstin").notNull().unique(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    city: text("city").notNull(),
    address: text("address").notNull().default(""),
    contactPerson: text("contact_person").notNull().default(""),
    status: text("status").notNull().default("active"), // active | inactive
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("suppliers_status_idx").on(table.status)]
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    poNumber: text("po_number").notNull().unique(),
    supplierId: uuid("supplier_id")
      .notNull()
      .references(() => suppliers.id, { onDelete: "restrict" }),
    status: text("status").notNull().default("draft"), // draft | approved | ordered | partial_received | received | cancelled
    subtotalPaise: integer("subtotal_paise").notNull().default(0),
    taxPaise: integer("tax_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull().default(0),
    expectedDeliveryDate: text("expected_delivery_date"),
    notes: text("notes").notNull().default(""),
    supplierInvoiceNo: text("supplier_invoice_no"),
    supplierGstin: text("supplier_gstin"),
    approvedByUserId: uuid("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("purchase_orders_supplier_idx").on(table.supplierId, table.status),
  ]
);

export const purchaseOrderItems = pgTable(
  "purchase_order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    sku: text("sku").notNull(),
    productName: text("product_name").notNull(),
    variantLabel: text("variant_label").notNull(),
    orderedQty: integer("ordered_qty").notNull(),
    receivedQty: integer("received_qty").notNull().default(0),
    damagedQty: integer("damaged_qty").notNull().default(0),
    unitCostPaise: integer("unit_cost_paise").notNull(),
    gstRateBps: integer("gst_rate_bps").notNull().default(1200),
    gstPaise: integer("gst_paise").notNull().default(0),
    lineTotalPaise: integer("line_total_paise").notNull(),
  },
  (table) => [index("po_items_po_idx").on(table.purchaseOrderId)]
);

export const goodsReceipts = pgTable(
  "goods_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    receiptNumber: text("receipt_number").notNull().unique(),
    purchaseOrderId: uuid("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    supplierInvoiceNo: text("supplier_invoice_no").notNull(),
    supplierGstin: text("supplier_gstin").notNull(),
    idempotencyKey: text("idempotency_key").unique(),
    note: text("note").notNull().default(""),
    receivedByUserId: uuid("received_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("goods_receipts_po_idx").on(table.purchaseOrderId)]
);

export const goodsReceiptItems = pgTable(
  "goods_receipt_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    goodsReceiptId: uuid("goods_receipt_id")
      .notNull()
      .references(() => goodsReceipts.id, { onDelete: "cascade" }),
    purchaseOrderItemId: uuid("purchase_order_item_id")
      .notNull()
      .references(() => purchaseOrderItems.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "restrict" }),
    acceptedQty: integer("accepted_qty").notNull().default(0),
    damagedQty: integer("damaged_qty").notNull().default(0),
  },
  (table) => [index("goods_receipt_items_gr_idx").on(table.goodsReceiptId)]
);

export const catalogCategories = pgTable("catalog_categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  parentSlug: text("parent_slug"),
  description: text("description").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  displayOrder: integer("display_order").notNull().default(0),
  isVisible: boolean("is_visible").notNull().default(true),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const catalogBrands = pgTable("catalog_brands", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  logoUrl: text("logo_url").notNull().default(""),
  displayOrder: integer("display_order").notNull().default(0),
  isVisible: boolean("is_visible").notNull().default(true),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const storeBanners = pgTable("store_banners", {
  id: uuid("id").defaultRandom().primaryKey(),
  externalKey: text("external_key").unique(),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull().default(""),
  ctaLabel: text("cta_label").notNull().default("Shop Now"),
  ctaHref: text("cta_href").notNull().default("/collections/racquets"),
  imageUrl: text("image_url").notNull().default("/hero/scene-1.jpg"),
  placement: text("placement").notNull().default("hero"), // hero | announcement | promo
  seoTitle: text("seo_title"),
  seoDescription: text("seo_description"),
  scheduledPublishAt: timestamp("scheduled_publish_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  isActive: boolean("is_active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const storeCuratedRails = pgTable("store_curated_rails", {
  id: uuid("id").defaultRandom().primaryKey(),
  railKey: text("rail_key").notNull().unique(), // new_arrivals | best_sellers
  title: text("title").notNull(),
  scheduledPublishAt: timestamp("scheduled_publish_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  productIds: jsonb("product_ids").$type<string[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const cmsBlocks = pgTable("cms_blocks", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  bodyText: text("body_text").notNull().default(""),
  seoTitle: text("seo_title"),
  seoDescription: text("seo_description"),
  isPublished: boolean("is_published").notNull().default(true),
  scheduledPublishAt: timestamp("scheduled_publish_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export interface PosBillPaymentJson {
  method: "cash" | "upi" | "card" | "pending";
  amountPaise: number;
  reference?: string;
}

export interface PosBillItemJson {
  variantId: string;
  productId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  hsnCode: string;
  gstRateBps: number;
  quantity: number;
  unitPricePaise: number;
  costPricePaise: number | null;
  gstPaise: number;
  totalPaise: number;
}

export const posBills = pgTable(
  "pos_bills",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    billNumber: text("bill_number").notNull().unique(),
    orderId: uuid("order_id").references(() => orders.id, {
      onDelete: "set null",
    }),
    invoiceId: uuid("invoice_id").references(() => invoices.id, {
      onDelete: "set null",
    }),
    customerId: uuid("customer_id").references(() => users.id, {
      onDelete: "set null",
    }),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    customerGstin: text("customer_gstin"),
    customerState: text("customer_state").notNull().default("Karnataka"),
    items: jsonb("items").$type<PosBillItemJson[]>().notNull().default([]),
    subtotalPaise: integer("subtotal_paise").notNull(),
    discountPaise: integer("discount_paise").notNull().default(0),
    gstPaise: integer("gst_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    payments: jsonb("payments").$type<PosBillPaymentJson[]>().notNull().default([]),
    paymentEvidence: text("payment_evidence"),
    status: text("status").notNull().default("completed"), // completed | refunded | cancelled
    cashierUserId: uuid("cashier_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("pos_bills_created_idx").on(table.createdAt)]
);

export const wishlistCollections = pgTable("wishlist_collections", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  shareToken: text("share_token").unique(),
  isPublic: boolean("is_public").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const customerWishlists = pgTable(
  "customer_wishlists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    collectionId: uuid("collection_id").references(() => wishlistCollections.id, {
      onDelete: "cascade",
    }),
    productSlug: text("product_slug").notNull(),
    savedPricePaise: integer("saved_price_paise"),
    preferredColour: text("preferred_colour"),
    preferredSize: text("preferred_size"),
    alertBackInStock: boolean("alert_back_in_stock").notNull().default(false),
    alertPriceDrop: boolean("alert_price_drop").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("customer_wishlists_user_slug_idx").on(t.userId, t.productSlug)]
);

export interface StoredCartStringingJson {
  mode: "custom" | "standard";
  stringSlug?: string;
  stringVariantId?: string;
  stringSku?: string;
  stringName?: string;
  stringGauge?: string;
  stringPrice?: number;
  tensionLbs?: number | null;
  serviceCharge?: number | null;
}

export const customerCartItems = pgTable(
  "customer_cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    signature: text("signature").notNull(),
    slug: text("slug").notNull(),
    variantId: text("variant_id"),
    sku: text("sku"),
    colour: text("colour").notNull().default("Standard"),
    size: text("size").notNull().default("Standard"),
    quantity: integer("quantity").notNull().default(1),
    stringingJson: jsonb("stringing_json").$type<StoredCartStringingJson | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("customer_cart_user_sig_idx").on(t.userId, t.signature)]
);

export const customerAddresses = pgTable("customer_addresses", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull().default("Home"),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull(),
  line1: text("line1").notNull(),
  line2: text("line2").notNull().default(""),
  city: text("city").notNull(),
  state: text("state").notNull(),
  pincode: text("pincode").notNull(),
  gstin: text("gstin").notNull().default(""),
  isDefault: boolean("is_default").notNull().default(false),
  isDefaultBilling: boolean("is_default_billing").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const carts = pgTable(
  "carts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    guestTokenHash: text("guest_token_hash").unique(),
    couponCode: text("coupon_code"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("carts_expires_idx").on(table.expiresAt),
  ]
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    variantId: uuid("variant_id")
      .notNull()
      .references(() => productVariants.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    signature: text("signature").notNull(),
    stringingConfig: jsonb("stringing_config").$type<CartStringingConfigJson | null>(),
    kitContext: jsonb("kit_context").$type<CartKitContextJson | null>(),
    unitPriceSnapshotPaise: integer("unit_price_snapshot_paise").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("cart_items_cart_signature_uidx").on(
      table.cartId,
      table.signature
    ),
    index("cart_items_cart_idx").on(table.cartId),
  ]
);

export const customerNotificationPreferences = pgTable(
  "customer_notification_preferences",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    orderStatusUpdates: boolean("order_status_updates").notNull().default(true),
    backInStockAlerts: boolean("back_in_stock_alerts").notNull().default(false),
    wishlistAvailabilityAlerts: boolean("wishlist_availability_alerts")
      .notNull()
      .default(false),
    priceDropAlerts: boolean("price_drop_alerts").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  }
);

export const customerEquipment = pgTable("customer_equipment", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  productSlug: text("product_slug"),
  orderNumber: text("order_number"),
  modelName: text("model_name").notNull(),
  variantLabel: text("variant_label").notNull().default("Standard"),
  purchaseDate: text("purchase_date").notNull(),
  purchasedFromFeathers: boolean("purchased_from_feathers")
    .notNull()
    .default(false),
  warrantyNote: text("warranty_note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const racketMaintenanceLogs = pgTable("racket_maintenance_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  equipmentId: uuid("equipment_id").references(() => customerEquipment.id, {
    onDelete: "set null",
  }),
  racketName: text("racket_name").notNull(),
  stringType: text("string_type").notNull(),
  tensionLbs: integer("tension_lbs").notNull(),
  restringDate: text("restring_date").notNull(),
  reminderIntervalDays: integer("reminder_interval_days"),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const customerGearPreferences = pgTable("customer_gear_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(true),
  playingLevel: text("playing_level"),
  playingStyle: text("playing_style"),
  preferredBrand: text("preferred_brand"),
  budgetMaxInr: integer("budget_max_inr"),
  shoeSizeUk: text("shoe_size_uk"),
  racketBalance: text("racket_balance"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const customerSupportTickets = pgTable("customer_support_tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  customerEmail: text("customer_email").notNull(),
  orderNumber: text("order_number"),
  topic: text("topic").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export interface SavedKitItemJson {
  slot: string;
  slug: string;
  sku?: string;
  colour: string;
  size: string;
  quantity: number;
}

export const customerKits = pgTable("customer_kits", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mode: text("mode").notNull().default("custom"),
  items: jsonb("items").$type<SavedKitItemJson[]>().notNull().default([]),
  couponCode: text("coupon_code"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const productReviews = pgTable(
  "product_reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    title: text("title").notNull(),
    reviewText: text("review_text").notNull(),
    status: reviewStatusEnum("status").notNull().default("pending"),
    verifiedPurchase: boolean("verified_purchase").notNull().default(false),
    moderationNote: text("moderation_note"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("product_reviews_product_customer_uidx").on(
      table.productId,
      table.customerId
    ),
    index("product_reviews_product_status_idx").on(
      table.productId,
      table.status
    ),
  ]
);

export const reviewVotes = pgTable(
  "review_votes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => productReviews.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("review_votes_review_customer_uidx").on(
      table.reviewId,
      table.customerId
    ),
  ]
);

export const reviewImages = pgTable(
  "review_images",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => productReviews.id, { onDelete: "cascade" }),
    imageUrl: text("image_url").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("review_images_review_idx").on(table.reviewId)]
);

export const reviewReports = pgTable(
  "review_reports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reviewId: uuid("review_id")
      .notNull()
      .references(() => productReviews.id, { onDelete: "cascade" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("review_reports_review_reporter_uidx").on(
      table.reviewId,
      table.reporterId
    ),
  ]
);

export type ReviewStatus = (typeof reviewStatusEnum.enumValues)[number];
export type AuthTokenPurpose = (typeof authTokenPurposeEnum.enumValues)[number];

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type ProductStatus = (typeof productStatusEnum.enumValues)[number];
export type OrderStatus = (typeof orderStatusEnum.enumValues)[number];
export type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];
export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];
export type BillingMode = (typeof billingModeEnum.enumValues)[number];
