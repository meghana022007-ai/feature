import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { AddressSnapshot } from "@/db/schema";
import { recordAuditLog } from "@/lib/audit";
import { validateCouponForOrder } from "@/lib/coupons";
import type { CustomerPublicUser } from "@/lib/customerAuth";
import { queueNotification } from "@/lib/notifications";
import {
  computeAvailableOnline,
  InventoryServiceError,
} from "./inventory-math";
import { isDevPreviewBuyableEnabled } from "./catalog-preview";
import {
  releaseReservation,
  reserveStock,
  type DbExecutor,
} from "./inventory-service";
import {
  calculateShippingQuote,
  isValidIndianPhone,
  isValidIndianPincode,
} from "./shipping-service";
import { recordOrderEventTx } from "./order-events";
import { computePromotionForProduct, listPromotions } from "./promotions-service";
import { revalidateStorefrontCatalogue } from "./storefront-revalidate";

export class CheckoutServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "CheckoutServiceError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface CheckoutRequestedItem {
  sku?: string;
  slug?: string;
  colour?: string;
  size?: string;
  quantity: number;
  unitPriceSnapshotPaise?: number;
  stringing?: {
    mode: "standard" | "custom";
    stringSlug?: string;
    tensionLbs?: number;
  };
  kitContext?: {
    kitId?: string;
    slot?: string;
    kitName?: string;
  };
}

export interface ResolvedCheckoutLine {
  product: typeof schema.products.$inferSelect;
  variant: typeof schema.productVariants.$inferSelect;
  quantity: number;
  availableOnline: number;
  inStock: boolean;
  unitPricePaise: number;
  unitMrpPaise: number;
  hasNonStackablePromo?: boolean;
  lineTotalPaise: number;
  lineMrpTotalPaise: number;
  lineSavingsPaise: number;
  lineGstPaise: number;
  priceChanged: boolean;
  previousUnitPricePaise: number | null;
  stringing?: CheckoutRequestedItem["stringing"];
  kitContext?: CheckoutRequestedItem["kitContext"];
  issue?: string;
}

export interface PricedCheckoutSummary {
  valid: boolean;
  issues: string[];
  priceChanges: Array<{
    sku: string;
    productName: string;
    previousUnitPricePaise: number;
    currentUnitPricePaise: number;
  }>;
  hasUnavailableItems: boolean;
  resolvedLines: ResolvedCheckoutLine[];
  itemCount: number;
  grossItemsTotalPaise: number;
  mrpTotalPaise: number;
  mrpSavingsPaise: number;
  subtotalExclGstPaise: number;
  gstPaise: number;
  discountPaise: number;
  appliedCouponId: string | null;
  couponCode: string | null;
  couponDescription: string | null;
  couponError: string | null;
  shippingPaise: number;
  freeShippingThresholdPaise: number;
  remainingForFreeShippingPaise: number;
  totalPaise: number;
  codEnabled: boolean;
  codMaxOrderPaise: number;
  codEligibleForPincode: boolean;
  codEligibleForOrder: boolean;
  codUnavailableReason?: string;
  reservationMinutes: number;
}

export interface AddressInputPayload {
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  gstin?: string;
}

export function validateAddressSnapshot(
  addr: AddressInputPayload,
  label = "Shipping"
): AddressSnapshot {
  if (!addr.fullName || addr.fullName.trim().length < 2) {
    throw new CheckoutServiceError(
      400,
      "INVALID_ADDRESS",
      `${label} recipient full name is required.`
    );
  }
  if (!isValidIndianPhone(addr.phone)) {
    throw new CheckoutServiceError(
      400,
      "INVALID_PHONE",
      `${label} contact phone must be a valid 10-digit Indian mobile number.`
    );
  }
  if (!addr.line1 || addr.line1.trim().length < 4) {
    throw new CheckoutServiceError(
      400,
      "INVALID_ADDRESS",
      `${label} street/building address is required.`
    );
  }
  if (!addr.city || addr.city.trim().length < 2) {
    throw new CheckoutServiceError(
      400,
      "INVALID_ADDRESS",
      `${label} city is required.`
    );
  }
  if (!addr.state || addr.state.trim().length < 2) {
    throw new CheckoutServiceError(
      400,
      "INVALID_ADDRESS",
      `${label} state is required.`
    );
  }
  if (!isValidIndianPincode(addr.pincode)) {
    throw new CheckoutServiceError(
      400,
      "INVALID_PINCODE",
      `${label} PIN code "${addr.pincode}" must be a valid 6-digit Indian PIN code.`
    );
  }

  return {
    fullName: addr.fullName.trim(),
    phone: addr.phone.trim(),
    line1: addr.line1.trim(),
    line2: addr.line2?.trim() || undefined,
    city: addr.city.trim(),
    state: addr.state.trim(),
    pincode: addr.pincode.trim(),
    gstin: addr.gstin?.trim() ? addr.gstin.trim().toUpperCase() : undefined,
  };
}

/**
 * Authoritative DB-driven cart & checkout pricing calculator.
 * Never trusts client-supplied unit prices, discounts, shipping fees, or taxes.
 */
export async function priceCheckoutItems(params: {
  items: CheckoutRequestedItem[];
  couponCode?: string | null;
  pincode?: string;
  paymentMethod?: "upi" | "netbanking" | "card" | "cod";
  customerId?: string | null;
  customerEmail?: string | null;
}): Promise<PricedCheckoutSummary> {
  const db = getDb();
  const [settingsRows, activePromotions] = await Promise.all([
    db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 1))
      .limit(1),
    listPromotions(true),
  ]);
  const settings = settingsRows[0];

  const issues: string[] = [];
  const priceChanges: PricedCheckoutSummary["priceChanges"] = [];
  const resolvedLines: ResolvedCheckoutLine[] = [];

  // Preload matching variants/products cleanly
  const reqSkus = Array.from(
    new Set(params.items.map((i) => i.sku?.trim()).filter(Boolean) as string[])
  );
  const reqSlugs = Array.from(
    new Set(params.items.map((i) => i.slug?.trim()).filter(Boolean) as string[])
  );

  const [skuVariants, slugProducts] = await Promise.all([
    reqSkus.length > 0
      ? db
          .select()
          .from(schema.productVariants)
          .where(inArray(schema.productVariants.sku, reqSkus))
      : Promise.resolve([]),
    reqSlugs.length > 0
      ? db
          .select()
          .from(schema.products)
          .where(inArray(schema.products.slug, reqSlugs))
      : Promise.resolve([]),
  ]);

  const variantBySku = new Map(skuVariants.map((v) => [v.sku, v]));
  const productBySlug = new Map(slugProducts.map((p) => [p.slug, p]));

  const skuProductIds = Array.from(new Set(skuVariants.map((v) => v.productId)));
  const missingProdIds = skuProductIds.filter(
    (pid) => !slugProducts.some((p) => p.id === pid)
  );
  const slugProductIds = slugProducts.map((p) => p.id);

  const [extraProducts, slugVariants] = await Promise.all([
    missingProdIds.length > 0
      ? db
          .select()
          .from(schema.products)
          .where(inArray(schema.products.id, missingProdIds))
      : Promise.resolve([]),
    slugProductIds.length > 0
      ? db
          .select()
          .from(schema.productVariants)
          .where(inArray(schema.productVariants.productId, slugProductIds))
      : Promise.resolve([]),
  ]);

  const allProducts = [...slugProducts, ...extraProducts];
  const productById = new Map(allProducts.map((p) => [p.id, p]));
  const variantsByProductId = new Map<
    string,
    Array<typeof schema.productVariants.$inferSelect>
  >();
  for (const v of [...skuVariants, ...slugVariants]) {
    const arr = variantsByProductId.get(v.productId) ?? [];
    if (!arr.some((x) => x.id === v.id)) arr.push(v);
    variantsByProductId.set(v.productId, arr);
  }

  // Track cumulative quantity per variantId across multiple lines (e.g. kit + single)
  const totalQtyByVariant = new Map<string, number>();

  for (const reqItem of params.items) {
    if (!Number.isInteger(reqItem.quantity) || reqItem.quantity < 1 || reqItem.quantity > 20) {
      issues.push("Requested quantity must be between 1 and 20.");
      continue;
    }

    let variant: typeof schema.productVariants.$inferSelect | undefined;
    let product: typeof schema.products.$inferSelect | undefined;

    if (reqItem.sku?.trim()) {
      variant = variantBySku.get(reqItem.sku.trim());
      if (variant) product = productById.get(variant.productId);
    }
    if ((!variant || !product) && reqItem.slug?.trim()) {
      product = productBySlug.get(reqItem.slug.trim());
      if (product) {
        const pVars = variantsByProductId.get(product.id) ?? [];
        variant =
          pVars.find(
            (v) =>
              !v.isArchived &&
              (!reqItem.colour || v.colourName === reqItem.colour) &&
              (!reqItem.size || v.sizeLabel === reqItem.size)
          ) ??
          pVars.find(
            (v) => !v.isArchived && (!reqItem.size || v.sizeLabel === reqItem.size)
          ) ??
          pVars.find((v) => !v.isArchived) ??
          pVars[0];
      }
    }

    if (!variant || !product) {
      issues.push(
        `Requested item (${reqItem.sku || reqItem.slug || "unknown"}) could not be found.`
      );
      continue;
    }

    const allowDraftSandbox = isDevPreviewBuyableEnabled();
    const statusBuyable =
      product.status === "published" ||
      (allowDraftSandbox && product.status === "draft");
    let lineIssue: string | undefined;
    if (!statusBuyable) {
      lineIssue = `${product.name} is currently unavailable for purchase.`;
      issues.push(lineIssue);
    } else if (variant.isArchived) {
      lineIssue = `${product.name} (${variant.title}) has been archived and cannot be purchased.`;
      issues.push(lineIssue);
    }

    if (reqItem.stringing?.mode === "custom") {
      lineIssue =
        "Custom pre-stringing service is not currently enabled on the store backend. Order the Standard Racket and string pack separately.";
      issues.push(lineIssue);
    }

    const availableOnline = variant.isArchived
      ? 0
      : product.status === "draft" && allowDraftSandbox
      ? Math.max(0, variant.physicalStock - variant.reservedStock)
      : computeAvailableOnline(variant);

    const cumulativeQty = (totalQtyByVariant.get(variant.id) ?? 0) + reqItem.quantity;
    totalQtyByVariant.set(variant.id, cumulativeQty);

    const inStock =
      statusBuyable &&
      !variant.isArchived &&
      availableOnline >= cumulativeQty;

    if (!lineIssue && availableOnline < cumulativeQty) {
      lineIssue =
        availableOnline <= 0
          ? `${product.name} (${variant.title}) is out of stock.`
          : `Only ${availableOnline} unit(s) of ${product.name} (${variant.title}) available online.`;
      issues.push(lineIssue);
    }

    const promo = computePromotionForProduct({
      unitPricePaise: variant.pricePaise,
      productId: product.id,
      productSlug: product.slug,
      category: product.category,
      brand: product.brand,
      promotions: activePromotions,
    });
    const unitPricePaise = promo.effectivePricePaise;
    const rawMrp =
      variant.compareAtPricePaise ?? product.compareAtPricePaise ?? variant.pricePaise;
    const unitMrpPaise = Math.max(variant.pricePaise, rawMrp);
    const lineTotalPaise = unitPricePaise * reqItem.quantity;
    const lineMrpTotalPaise = unitMrpPaise * reqItem.quantity;
    const lineSavingsPaise = Math.max(0, lineMrpTotalPaise - lineTotalPaise);
    const lineGstPaise = Math.round(
      (lineTotalPaise * product.gstRateBps) / (10000 + product.gstRateBps)
    );

    const priceChanged =
      typeof reqItem.unitPriceSnapshotPaise === "number" &&
      reqItem.unitPriceSnapshotPaise !== unitPricePaise;
    if (priceChanged) {
      priceChanges.push({
        sku: variant.sku,
        productName: product.name,
        previousUnitPricePaise: reqItem.unitPriceSnapshotPaise as number,
        currentUnitPricePaise: unitPricePaise,
      });
    }

    resolvedLines.push({
      product,
      variant,
      quantity: reqItem.quantity,
      availableOnline,
      inStock,
      unitPricePaise,
      unitMrpPaise,
      hasNonStackablePromo: Boolean(
        promo.appliedPromotion && !promo.appliedPromotion.stackableWithCoupons
      ),
      lineTotalPaise,
      lineMrpTotalPaise,
      lineSavingsPaise,
      lineGstPaise,
      priceChanged,
      previousUnitPricePaise: priceChanged
        ? (reqItem.unitPriceSnapshotPaise as number)
        : null,
      stringing: reqItem.stringing,
      kitContext: reqItem.kitContext,
      issue: lineIssue,
    });
  }

  const grossItemsTotalPaise = resolvedLines.reduce(
    (sum, l) => sum + l.lineTotalPaise,
    0
  );
  const mrpTotalPaise = resolvedLines.reduce(
    (sum, l) => sum + l.lineMrpTotalPaise,
    0
  );
  const mrpSavingsPaise = Math.max(0, mrpTotalPaise - grossItemsTotalPaise);
  const totalGstPaise = resolvedLines.reduce((sum, l) => sum + l.lineGstPaise, 0);
  const itemCount = resolvedLines.reduce((sum, l) => sum + l.quantity, 0);

  let discountPaise = 0;
  let appliedCouponId: string | null = null;
  let couponCode: string | null = null;
  let couponDescription: string | null = null;
  let couponError: string | null = null;

  let freeShippingFromCoupon = false;

  if (params.couponCode?.trim()) {
    const categories = resolvedLines.map((l) => l.product.category);
    const brands = resolvedLines.map((l) => l.product.brand);
    const productIds = resolvedLines.map((l) => l.product.id);
    const couponCheck = await validateCouponForOrder({
      code: params.couponCode,
      eligibleSubtotalPaise: grossItemsTotalPaise,
      categories,
      brands,
      productIds,
      customerId: params.customerId,
      customerEmail: params.customerEmail,
      allowPromotionCouponStacking: settings?.allowPromotionCouponStacking ?? false,
      items: resolvedLines.map((l) => ({
        productId: l.product.id,
        category: l.product.category,
        brand: l.product.brand,
        lineTotalPaise: l.lineTotalPaise,
        hasNonStackablePromo: l.hasNonStackablePromo,
      })),
    });

    if (!couponCheck.valid) {
      couponError = couponCheck.error || "Invalid coupon code.";
    } else {
      discountPaise = couponCheck.discountPaise;
      freeShippingFromCoupon = Boolean(couponCheck.freeShipping);
      appliedCouponId = couponCheck.couponId ?? null;
      couponCode = couponCheck.code ?? null;
      couponDescription = couponCheck.description ?? null;
    }
  }

  const discountedItemsTotal = Math.max(0, grossItemsTotalPaise - discountPaise);
  const adjustedGstPaise =
    grossItemsTotalPaise > 0
      ? Math.round((totalGstPaise * discountedItemsTotal) / grossItemsTotalPaise)
      : 0;
  const subtotalExclGstPaise = Math.max(0, discountedItemsTotal - adjustedGstPaise);

  const shippingQuote = await calculateShippingQuote({
    pincode: params.pincode,
    itemsCount: resolvedLines.length,
    subtotalAfterDiscountPaise: discountedItemsTotal,
    paymentMethod: params.paymentMethod,
    settings,
  });

  if (params.pincode && !shippingQuote.serviceable) {
    issues.push(
      shippingQuote.serviceabilityReason || "Shipping PIN code is not serviceable."
    );
  }

  const effectiveShippingPaise = freeShippingFromCoupon ? 0 : shippingQuote.shippingPaise;
  const totalPaise = discountedItemsTotal + effectiveShippingPaise;
  const hasUnavailableItems = resolvedLines.some((l) => !l.inStock || Boolean(l.issue));

  return {
    valid:
      issues.length === 0 &&
      resolvedLines.length > 0 &&
      !couponError &&
      shippingQuote.serviceable,
    issues: Array.from(new Set(issues)),
    priceChanges,
    hasUnavailableItems,
    resolvedLines,
    itemCount,
    grossItemsTotalPaise,
    mrpTotalPaise,
    mrpSavingsPaise,
    subtotalExclGstPaise,
    gstPaise: adjustedGstPaise,
    discountPaise,
    appliedCouponId,
    couponCode,
    couponDescription,
    couponError,
    shippingPaise: effectiveShippingPaise,
    freeShippingThresholdPaise: shippingQuote.freeShippingThresholdPaise,
    remainingForFreeShippingPaise: shippingQuote.remainingForFreeShippingPaise,
    totalPaise,
    codEnabled: shippingQuote.codEnabled,
    codMaxOrderPaise: shippingQuote.codMaxOrderPaise,
    codEligibleForPincode: shippingQuote.codEligibleForPincode,
    codEligibleForOrder: shippingQuote.codEligibleForOrder,
    codUnavailableReason: shippingQuote.codUnavailableReason,
    reservationMinutes: settings?.reservationMinutes ?? 15,
  };
}

/**
 * Idempotently restores coupon usage count if an order still holds an un-released coupon.
 */
export async function releaseOrderCouponTx(
  tx: DbExecutor,
  orderId: string
): Promise<boolean> {
  const [claimed] = await tx
    .update(schema.orders)
    .set({
      couponReleased: true,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.orders.id, orderId),
        sql`${schema.orders.appliedCouponId} IS NOT NULL`,
        eq(schema.orders.couponReleased, false)
      )
    )
    .returning({ appliedCouponId: schema.orders.appliedCouponId });

  if (!claimed?.appliedCouponId) return false;

  await tx
    .update(schema.coupons)
    .set({
      usageCount: sql`GREATEST(0, ${schema.coupons.usageCount} - 1)`,
    })
    .where(eq(schema.coupons.id, claimed.appliedCouponId));

  await tx
    .update(schema.couponRedemptions)
    .set({
      status: "released",
      releasedAt: new Date(),
    })
    .where(
      and(
        eq(schema.couponRedemptions.couponId, claimed.appliedCouponId),
        eq(schema.couponRedemptions.orderId, orderId)
      )
    );

  return true;
}

export async function placeCheckoutOrder(params: {
  sessionCustomer: CustomerPublicUser | null;
  guestTokenHash?: string | null;
  idempotencyKey?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  paymentMethod: "upi" | "netbanking" | "card" | "cod";
  couponCode?: string;
  shippingAddressId?: string;
  billingAddressId?: string;
  billingSameAsShipping?: boolean;
  shippingAddress?: AddressInputPayload;
  billingAddress?: AddressInputPayload;
  items: CheckoutRequestedItem[];
  expectedTotalPaise?: number;
  confirmPriceChanges?: boolean;
}): Promise<{
  order: typeof schema.orders.$inferSelect;
  idempotent: boolean;
  gatewayOrderId: string;
}> {
  const db = getDb();
  const normalizedEmail = params.customerEmail.trim().toLowerCase();

  if (!isValidIndianPhone(params.customerPhone)) {
    throw new CheckoutServiceError(
      400,
      "INVALID_PHONE",
      "Customer contact phone must be a valid 10-digit Indian mobile number."
    );
  }

  // Scope idempotency strictly to the customer/guest session or email
  const sessionScope = params.sessionCustomer
    ? `customer:${params.sessionCustomer.id}`
    : params.guestTokenHash
    ? `guest:${params.guestTokenHash}`
    : `email:${normalizedEmail}`;

  if (params.idempotencyKey?.trim()) {
    const [existingOrder] = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.idempotencyKey, params.idempotencyKey.trim()))
      .limit(1);

    if (existingOrder) {
      if (
        existingOrder.sessionScope &&
        existingOrder.sessionScope !== sessionScope
      ) {
        throw new CheckoutServiceError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency key belongs to a different checkout session."
        );
      }
      if (existingOrder.customerEmail.toLowerCase() !== normalizedEmail) {
        throw new CheckoutServiceError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "Idempotency key conflict."
        );
      }
      return {
        order: existingOrder,
        idempotent: true,
        gatewayOrderId: `gw_${existingOrder.orderNumber}`,
      };
    }
  }

  // Resolve and authorize saved addresses vs payload addresses
  let resolvedShipping: AddressSnapshot;
  if (params.shippingAddressId) {
    if (!params.sessionCustomer) {
      throw new CheckoutServiceError(
        401,
        "AUTH_REQUIRED",
        "Sign in required to use a saved shipping address."
      );
    }
    const [owned] = await db
      .select()
      .from(schema.customerAddresses)
      .where(
        and(
          eq(schema.customerAddresses.id, params.shippingAddressId),
          eq(schema.customerAddresses.userId, params.sessionCustomer.id)
        )
      )
      .limit(1);
    if (!owned) {
      throw new CheckoutServiceError(
        404,
        "ADDRESS_NOT_FOUND",
        "Selected shipping address does not exist on your account."
      );
    }
    resolvedShipping = validateAddressSnapshot(owned, "Shipping");
  } else if (params.shippingAddress) {
    resolvedShipping = validateAddressSnapshot(
      params.shippingAddress,
      "Shipping"
    );
  } else {
    throw new CheckoutServiceError(
      400,
      "MISSING_ADDRESS",
      "A shipping address is required."
    );
  }

  let resolvedBilling: AddressSnapshot = resolvedShipping;
  if (params.billingSameAsShipping === false) {
    if (params.billingAddressId) {
      if (!params.sessionCustomer) {
        throw new CheckoutServiceError(
          401,
          "AUTH_REQUIRED",
          "Sign in required to use a saved billing address."
        );
      }
      const [owned] = await db
        .select()
        .from(schema.customerAddresses)
        .where(
          and(
            eq(schema.customerAddresses.id, params.billingAddressId),
            eq(schema.customerAddresses.userId, params.sessionCustomer.id)
          )
        )
        .limit(1);
      if (!owned) {
        throw new CheckoutServiceError(
          404,
          "ADDRESS_NOT_FOUND",
          "Selected billing address does not exist on your account."
        );
      }
      resolvedBilling = validateAddressSnapshot(owned, "Billing");
    } else if (params.billingAddress) {
      resolvedBilling = validateAddressSnapshot(
        params.billingAddress,
        "Billing"
      );
    } else {
      throw new CheckoutServiceError(
        400,
        "MISSING_BILLING_ADDRESS",
        "Provide a billing address or select billing same as shipping."
      );
    }
  }

  const priced = await priceCheckoutItems({
    items: params.items,
    couponCode: params.couponCode,
    pincode: resolvedShipping.pincode,
    paymentMethod: params.paymentMethod,
    customerId: params.sessionCustomer?.id ?? null,
    customerEmail: normalizedEmail,
  });

  if (priced.couponError) {
    throw new CheckoutServiceError(400, "INVALID_COUPON", priced.couponError);
  }

  if (priced.issues.length > 0 || priced.resolvedLines.length === 0) {
    throw new CheckoutServiceError(
      priced.hasUnavailableItems ? 409 : 400,
      priced.hasUnavailableItems ? "STOCK_UNAVAILABLE" : "INVALID_CHECKOUT",
      priced.issues[0] || "Checkout validation failed.",
      { issues: priced.issues }
    );
  }

  if (
    (priced.priceChanges.length > 0 && !params.confirmPriceChanges) ||
    (typeof params.expectedTotalPaise === "number" &&
      params.expectedTotalPaise !== priced.totalPaise)
  ) {
    throw new CheckoutServiceError(
      409,
      "PRICE_CHANGED",
      "Prices or order totals have updated. Confirm the revised total before placing your order.",
      {
        priceChanges: priced.priceChanges,
        expectedTotalPaise: params.expectedTotalPaise ?? null,
        currentTotalPaise: priced.totalPaise,
        summary: {
          grossItemsTotalPaise: priced.grossItemsTotalPaise,
          discountPaise: priced.discountPaise,
          shippingPaise: priced.shippingPaise,
          gstPaise: priced.gstPaise,
          totalPaise: priced.totalPaise,
        },
      }
    );
  }

  if (params.paymentMethod === "cod" && !priced.codEligibleForOrder) {
    throw new CheckoutServiceError(
      400,
      "COD_UNAVAILABLE",
      priced.codUnavailableReason ||
        "Cash on Delivery is not available for this order."
    );
  }

  const [settings] = await db
    .select()
    .from(schema.storeSettings)
    .where(eq(schema.storeSettings.id, 1))
    .limit(1);

  const reservationMinutes = settings?.reservationMinutes ?? priced.reservationMinutes ?? 15;
  const reservedUntil = new Date(Date.now() + reservationMinutes * 60 * 1000);
  const orderNumber = `FB-${new Date().getFullYear()}-${randomBytes(4)
    .toString("hex")
    .toUpperCase()}`;
  const checkoutRef = `CHK-${randomBytes(6).toString("hex").toUpperCase()}`;

  const billingSyncStatus =
    settings?.billingMode === "case_b_allocated"
      ? "manual_pending"
      : "pending";

  let createdOrder: typeof schema.orders.$inferSelect;
  try {
    createdOrder = await db.transaction(async (tx) => {
      let claimedCouponPerCustomerLimit: number | null = null;
      if (priced.appliedCouponId) {
        const couponRows = await tx
          .update(schema.coupons)
          .set({ usageCount: sql`${schema.coupons.usageCount} + 1` })
          .where(
            and(
              eq(schema.coupons.id, priced.appliedCouponId),
              eq(schema.coupons.isActive, true),
              sql`${schema.coupons.startsAt} <= now()`,
              sql`(${schema.coupons.expiresAt} IS NULL OR ${schema.coupons.expiresAt} > now())`,
              sql`(${schema.coupons.maxUsageCount} IS NULL OR ${schema.coupons.usageCount} < ${schema.coupons.maxUsageCount})`
            )
          )
          .returning({
            id: schema.coupons.id,
            perCustomerLimit: schema.coupons.perCustomerLimit,
          });

        if (couponRows.length === 0) {
          throw new CheckoutServiceError(
            409,
            "COUPON_EXHAUSTED",
            "Coupon usage limit reached or expired."
          );
        }
        claimedCouponPerCustomerLimit = couponRows[0].perCustomerLimit ?? null;
        if (claimedCouponPerCustomerLimit !== null && claimedCouponPerCustomerLimit > 0) {
          const [{ usedCount }] = await tx
            .select({ usedCount: sql<number>`count(*)::int` })
            .from(schema.couponRedemptions)
            .where(
              and(
                eq(schema.couponRedemptions.couponId, priced.appliedCouponId),
                eq(schema.couponRedemptions.status, "applied"),
                params.sessionCustomer
                  ? eq(schema.couponRedemptions.customerId, params.sessionCustomer.id)
                  : eq(schema.couponRedemptions.customerEmail, normalizedEmail)
              )
            );
          if (Number(usedCount ?? 0) >= claimedCouponPerCustomerLimit) {
            throw new CheckoutServiceError(
              409,
              "COUPON_EXHAUSTED",
              "Per-customer coupon redemption limit reached."
            );
          }
        }
      }

      const [insertedOrder] = await tx
        .insert(schema.orders)
        .values({
          orderNumber,
          checkoutRef,
          idempotencyKey: params.idempotencyKey?.trim() || null,
          sessionScope,
          customerId: params.sessionCustomer?.id ?? null,
          customerName: params.customerName.trim(),
          customerEmail: normalizedEmail,
          customerPhone: params.customerPhone.trim(),
          shippingAddress: resolvedShipping,
          billingAddress: resolvedBilling,
          status: params.paymentMethod === "cod" ? "placed" : "pending_payment",
          paymentMethod: params.paymentMethod,
          paymentStatus: "pending",
          subtotalPaise: priced.subtotalExclGstPaise,
          gstPaise: priced.gstPaise,
          shippingPaise: priced.shippingPaise,
          discountPaise: priced.discountPaise,
          appliedCouponId: priced.appliedCouponId,
          couponCode: priced.couponCode,
          couponReleased: false,
          totalPaise: priced.totalPaise,
          billingSyncStatus,
          reservedUntil,
        })
        .returning();

      if (priced.appliedCouponId) {
        await tx.insert(schema.couponRedemptions).values({
          couponId: priced.appliedCouponId,
          orderId: insertedOrder.id,
          customerId: params.sessionCustomer?.id ?? null,
          customerEmail: normalizedEmail,
          discountPaise: priced.discountPaise,
          status: "applied",
        });
      }

      for (const line of priced.resolvedLines) {
        await tx.insert(schema.orderItems).values({
          orderId: insertedOrder.id,
          variantId: line.variant.id,
          sku: line.variant.sku,
          productName: line.product.name,
          variantLabel: line.variant.title,
          hsnCode: line.product.hsnCode,
          gstRateBps: line.product.gstRateBps,
          quantity: line.quantity,
          unitPricePaise: line.unitPricePaise,
          costPricePaise: line.variant.costPricePaise,
          gstPaise: line.lineGstPaise,
          totalPaise: line.lineTotalPaise,
        });
      }

      await reserveStock(
        priced.resolvedLines.map((line) => ({
          variantId: line.variant.id,
          quantity: line.quantity,
        })),
        {
          referenceKey: insertedOrder.orderNumber,
          orderId: insertedOrder.id,
          ttlMinutes: reservationMinutes,
          expiresAt: reservedUntil,
          actorUserId: params.sessionCustomer?.id ?? null,
          note: `Reserved for ${reservationMinutes}m during checkout (${checkoutRef})`,
        },
        tx
      );

      await recordOrderEventTx(tx, {
        orderId: insertedOrder.id,
        eventType: "order.created",
        previousStatus: null,
        newStatus: insertedOrder.status,
        customerVisible: true,
        actorUserId: params.sessionCustomer?.id ?? null,
        actorName: params.customerName.trim(),
        note:
          params.paymentMethod === "cod"
            ? "Cash on Delivery order placed."
            : `Checkout initiated (${checkoutRef}) — awaiting online payment.`,
        referenceId: checkoutRef,
      });

      if (params.paymentMethod !== "cod") {
        await tx.insert(schema.paymentIntents).values({
          orderId: insertedOrder.id,
          provider: process.env.NODE_ENV === "production" ? "razorpay" : "sandbox",
          providerOrderId: `gw_${insertedOrder.orderNumber}`,
          attemptNumber: 1,
          amountPaise: insertedOrder.totalPaise,
          currency: "INR",
          method: params.paymentMethod,
          status: "created",
          idempotencyKey: params.idempotencyKey?.trim()
            ? `pi:${params.idempotencyKey.trim()}`
            : null,
          expiresAt: reservedUntil,
          metadata: { checkoutRef },
        });
      }

      // Clear customer/guest DB cart on synchronous COD placement; keep intact on online payment until paid
      if (params.paymentMethod === "cod") {
        if (params.sessionCustomer) {
          const [userCart] = await tx
            .select({ id: schema.carts.id })
            .from(schema.carts)
            .where(eq(schema.carts.userId, params.sessionCustomer.id))
            .limit(1);
          if (userCart) {
            await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, userCart.id));
            await tx
              .update(schema.carts)
              .set({ couponCode: null, updatedAt: new Date() })
              .where(eq(schema.carts.id, userCart.id));
          }
        } else if (params.guestTokenHash) {
          const [guestCart] = await tx
            .select({ id: schema.carts.id })
            .from(schema.carts)
            .where(eq(schema.carts.guestTokenHash, params.guestTokenHash))
            .limit(1);
          if (guestCart) {
            await tx.delete(schema.cartItems).where(eq(schema.cartItems.cartId, guestCart.id));
            await tx
              .update(schema.carts)
              .set({ couponCode: null, updatedAt: new Date() })
              .where(eq(schema.carts.id, guestCart.id));
          }
        }
      }

      return insertedOrder;
    });
  } catch (err) {
    if (err instanceof CheckoutServiceError) throw err;
    if (err instanceof InventoryServiceError) {
      throw new CheckoutServiceError(err.status, err.code, err.message);
    }
    throw err;
  }

  revalidateStorefrontCatalogue(
    Array.from(new Set(priced.resolvedLines.map((l) => l.product.slug)))
  );

  await queueNotification({
    orderId: createdOrder.id,
    channel: "email",
    recipient: createdOrder.customerEmail,
    eventType: "order_placed",
    subject: `Order ${createdOrder.orderNumber} created`,
    body: `Hi ${createdOrder.customerName}, your order ${createdOrder.orderNumber} for ₹${Math.round(
      createdOrder.totalPaise / 100
    ).toLocaleString("en-IN")} has been created (${createdOrder.paymentMethod.toUpperCase()}).`,
    dedupeKey: `order_placed:${createdOrder.id}:email`,
  });

  await recordAuditLog({
    actor: params.sessionCustomer
      ? {
          id: params.sessionCustomer.id,
          email: params.sessionCustomer.email,
          role: "customer",
        }
      : null,
    action: "order.checkout_created",
    entityType: "order",
    entityId: createdOrder.id,
    afterData: {
      orderNumber: createdOrder.orderNumber,
      checkoutRef: createdOrder.checkoutRef,
      paymentMethod: createdOrder.paymentMethod,
      totalPaise: createdOrder.totalPaise,
      discountPaise: createdOrder.discountPaise,
      couponCode: createdOrder.couponCode,
    },
  });

  return {
    order: createdOrder,
    idempotent: false,
    gatewayOrderId: `gw_${createdOrder.orderNumber}`,
  };
}

/**
 * Cancels an unpaid pending checkout order, releases its stock reservations,
 * and reconciles/releases any applied coupon usage while leaving the customer cart intact.
 */
export async function cancelPendingCheckoutOrder(params: {
  orderNumber: string;
  checkoutRef?: string;
  customerEmail?: string;
  sessionCustomer: CustomerPublicUser | null;
  guestTokenHash?: string | null;
}): Promise<{ order: typeof schema.orders.$inferSelect; deduplicated: boolean }> {
  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.orderNumber, params.orderNumber.trim()))
    .limit(1);

  if (!order) {
    throw new CheckoutServiceError(404, "ORDER_NOT_FOUND", "Order not found.");
  }

  // Ownership authorization check
  const ownsAsCustomer =
    params.sessionCustomer && order.customerId === params.sessionCustomer.id;
  const ownsByGuestToken =
    params.guestTokenHash && order.sessionScope === `guest:${params.guestTokenHash}`;
  const ownsByRef =
    params.checkoutRef &&
    order.checkoutRef === params.checkoutRef.trim() &&
    (!params.customerEmail ||
      order.customerEmail.toLowerCase() === params.customerEmail.trim().toLowerCase());

  if (!ownsAsCustomer && !ownsByGuestToken && !ownsByRef) {
    throw new CheckoutServiceError(
      403,
      "FORBIDDEN",
      "You are not authorized to cancel this checkout."
    );
  }

  if (order.status === "cancelled") {
    return { order, deduplicated: true };
  }

  if (
    order.status !== "pending_payment" &&
    !(order.status === "placed" && order.paymentMethod === "cod")
  ) {
    throw new CheckoutServiceError(
      409,
      "INVALID_ORDER_STATE",
      `Checkout cannot be cancelled because its status is "${order.status}".`
    );
  }

  const items = await db
    .select()
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, order.id));

  const updated = await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(schema.orders)
      .set({
        status: "cancelled",
        reservedUntil: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.orders.id, order.id),
          eq(schema.orders.status, order.status)
        )
      )
      .returning();

    if (!claimed) return null;

    await releaseReservation(
      {
        referenceKey: order.orderNumber,
        orderId: order.id,
        legacyItems: items
          .filter((i): i is typeof i & { variantId: string } => Boolean(i.variantId))
          .map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        targetStatus: "released",
        movementReason: "order_cancellation",
        actorUserId: params.sessionCustomer?.id ?? null,
        note: `Checkout cancelled by customer (${order.checkoutRef ?? order.orderNumber})`,
      },
      tx
    );

    await releaseOrderCouponTx(tx, order.id);

    await tx
      .insert(schema.orderCancellations)
      .values({
        orderId: order.id,
        requestedBy: "customer",
        actorUserId: params.sessionCustomer?.id ?? null,
        reason: "Checkout cancelled before payment/confirmation",
        status: "approved",
        refundRequired: false,
        refundAmountPaise: 0,
        refundStatus: "not_applicable",
        inventoryAction: "reservation_released",
        approvedAt: new Date(),
      })
      .onConflictDoNothing();

    await recordOrderEventTx(tx, {
      orderId: order.id,
      eventType: "order.cancelled",
      previousStatus: order.status,
      newStatus: "cancelled",
      customerVisible: true,
      actorUserId: params.sessionCustomer?.id ?? null,
      actorName: order.customerName,
      note: "Checkout cancelled by customer before confirmation.",
      referenceId: order.checkoutRef ?? order.orderNumber,
    });

    return claimed;
  });

  if (!updated) {
    throw new CheckoutServiceError(
      409,
      "CONCURRENT_MODIFICATION",
      "Order state changed concurrently."
    );
  }

  revalidateStorefrontCatalogue();
  await recordAuditLog({
    actor: params.sessionCustomer
      ? {
          id: params.sessionCustomer.id,
          email: params.sessionCustomer.email,
          role: "customer",
        }
      : null,
    action: "checkout.cancelled",
    entityType: "order",
    entityId: updated.id,
    afterData: {
      orderNumber: updated.orderNumber,
      checkoutRef: updated.checkoutRef,
    },
  });

  return { order: updated, deduplicated: false };
}
