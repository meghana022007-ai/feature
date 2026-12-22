import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { NextRequest, NextResponse } from "next/server";
import { getDb, schema } from "@/db";
import type { CartKitContextJson, CartStringingConfigJson } from "@/db/schema";
import { computeAvailableOnline } from "./inventory-math";
import { isDevPreviewBuyableEnabled } from "./catalog-preview";
import {
  CheckoutServiceError,
  priceCheckoutItems,
  type CheckoutRequestedItem,
} from "./checkout-service";
import { getRuntimeSecret } from "./secret";

export const GUEST_CART_COOKIE_NAME = "feathers_guest_cart";
const GUEST_CART_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface CartIdentity {
  userId: string | null;
  guestTokenHash: string | null;
  newGuestCookieValue: string | null;
}

export interface CartItemInputDto {
  sku?: string;
  slug?: string;
  colour?: string;
  size?: string;
  quantity: number;
  stringing?: CartStringingConfigJson;
  kitContext?: CartKitContextJson;
}

export interface HydratedCartItemDto {
  id: string;
  variantId: string;
  productId: string;
  slug: string;
  sku: string;
  name: string;
  brand: string;
  image: string;
  colour: string;
  size: string;
  quantity: number;
  unitPricePaise: number;
  unitMrpPaise: number;
  lineTotalPaise: number;
  lineSavingsPaise: number;
  unitPriceSnapshotPaise: number;
  priceChanged: boolean;
  availableOnline: number;
  inStock: boolean;
  issue?: string;
  signature: string;
  stringing?: CartStringingConfigJson | null;
  kitContext?: CartKitContextJson | null;
}

export interface CartSummaryResponse {
  cartId: string | null;
  items: HydratedCartItemDto[];
  itemCount: number;
  subtotalPaise: number;
  mrpTotalPaise: number;
  mrpSavingsPaise: number;
  gstIncludedPaise: number;
  discountPaise: number;
  couponCode: string | null;
  couponDescription: string | null;
  couponError: string | null;
  shippingPaise: number;
  freeShippingThresholdPaise: number;
  remainingForFreeShippingPaise: number;
  totalPaise: number;
  hasUnavailableItems: boolean;
  warnings: string[];
  priceChanges: Array<{
    sku: string;
    productName: string;
    previousUnitPricePaise: number;
    currentUnitPricePaise: number;
  }>;
}

function hashGuestToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function signGuestToken(rawToken: string): string {
  const sig = createHmac("sha256", getRuntimeSecret())
    .update(`guest-cart:${rawToken}`)
    .digest("hex");
  return `${rawToken}.${sig}`;
}

export function verifySignedGuestCartCookie(
  cookieValue: string | undefined | null
): string | null {
  if (!cookieValue) return null;
  const dot = cookieValue.indexOf(".");
  if (dot <= 0) return null;
  const rawToken = cookieValue.slice(0, dot);
  const sig = cookieValue.slice(dot + 1);
  if (!rawToken || !sig) return null;

  try {
    const expected = createHmac("sha256", getRuntimeSecret())
      .update(`guest-cart:${rawToken}`)
      .digest("hex");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return hashGuestToken(rawToken);
  } catch {
    return null;
  }
}

export function buildCartItemSignature(params: {
  variantId: string;
  stringing?: CartStringingConfigJson | null;
  kitContext?: CartKitContextJson | null;
}): string {
  const strPart = params.stringing
    ? `${params.stringing.mode}:${params.stringing.stringSlug ?? ""}:${
        params.stringing.tensionLbs ?? ""
      }`
    : "standard";
  const kitPart = params.kitContext?.slot
    ? `${params.kitContext.kitId ?? ""}:${params.kitContext.slot}`
    : "single";
  return `${params.variantId}::${strPart}::${kitPart}`;
}

export function resolveCartIdentity(
  request: NextRequest,
  userId: string | null,
  options?: { issueGuestCookieIfMissing?: boolean }
): CartIdentity {
  const cookieHash = verifySignedGuestCartCookie(
    request.cookies.get(GUEST_CART_COOKIE_NAME)?.value
  );

  if (userId) {
    return {
      userId,
      guestTokenHash: cookieHash,
      newGuestCookieValue: null,
    };
  }

  if (cookieHash) {
    return {
      userId: null,
      guestTokenHash: cookieHash,
      newGuestCookieValue: null,
    };
  }

  if (options?.issueGuestCookieIfMissing) {
    const rawToken = randomBytes(24).toString("hex");
    return {
      userId: null,
      guestTokenHash: hashGuestToken(rawToken),
      newGuestCookieValue: signGuestToken(rawToken),
    };
  }

  return {
    userId: null,
    guestTokenHash: null,
    newGuestCookieValue: null,
  };
}

function shouldUseSecureCookie(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const host = request.headers.get("host") || request.nextUrl.host || "";
  if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) return false;
  const proto = request.headers.get("x-forwarded-proto") || request.nextUrl.protocol;
  return proto.includes("https");
}

export function attachGuestCartCookie(
  response: NextResponse,
  request: NextRequest,
  cookieValue: string | null
): void {
  if (!cookieValue) return;
  response.cookies.set(GUEST_CART_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_CART_MAX_AGE_SECONDS,
    secure: shouldUseSecureCookie(request),
  });
}

export function clearGuestCartCookie(
  response: NextResponse,
  request: NextRequest
): void {
  response.cookies.set(GUEST_CART_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: shouldUseSecureCookie(request),
  });
}

async function findCartRow(identity: CartIdentity) {
  const db = getDb();
  if (identity.userId) {
    const [row] = await db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.userId, identity.userId))
      .limit(1);
    return row ?? null;
  }
  if (identity.guestTokenHash) {
    const [row] = await db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.guestTokenHash, identity.guestTokenHash))
      .limit(1);
    if (!row) return null;
    if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
      await db.delete(schema.carts).where(eq(schema.carts.id, row.id));
      return null;
    }
    return row;
  }
  return null;
}

async function getOrCreateCartRow(identity: CartIdentity) {
  const existing = await findCartRow(identity);
  if (existing) return existing;

  const db = getDb();
  const now = new Date();
  if (identity.userId) {
    await db
      .insert(schema.carts)
      .values({
        userId: identity.userId,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    const [row] = await db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.userId, identity.userId))
      .limit(1);
    if (row) return row;
  }

  if (identity.guestTokenHash) {
    const expiresAt = new Date(Date.now() + GUEST_CART_MAX_AGE_SECONDS * 1000);
    await db
      .insert(schema.carts)
      .values({
        guestTokenHash: identity.guestTokenHash,
        expiresAt,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    const [row] = await db
      .select()
      .from(schema.carts)
      .where(eq(schema.carts.guestTokenHash, identity.guestTokenHash))
      .limit(1);
    if (row) return row;
  }

  throw new CheckoutServiceError(400, "CART_IDENTITY_MISSING", "Unable to resolve cart identity.");
}

async function resolveTargetVariantForCart(item: CartItemInputDto) {
  const db = getDb();
  let variant: typeof schema.productVariants.$inferSelect | undefined;
  let product: typeof schema.products.$inferSelect | undefined;

  if (item.sku?.trim()) {
    const [v] = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.sku, item.sku.trim()))
      .limit(1);
    if (v) {
      variant = v;
      const [p] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, v.productId))
        .limit(1);
      product = p;
    }
  } else if (item.slug?.trim()) {
    const [p] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.slug, item.slug.trim()))
      .limit(1);
    product = p;
    if (p) {
      const vars = await db
        .select()
        .from(schema.productVariants)
        .where(eq(schema.productVariants.productId, p.id))
        .orderBy(asc(schema.productVariants.sku));
      variant =
        vars.find(
          (v) =>
            !v.isArchived &&
            (!item.colour || v.colourName === item.colour) &&
            (!item.size || v.sizeLabel === item.size)
        ) ??
        vars.find((v) => !v.isArchived && (!item.size || v.sizeLabel === item.size)) ??
        vars.find((v) => !v.isArchived) ??
        vars[0];
    }
  }

  if (!variant || !product) {
    throw new CheckoutServiceError(404, "ITEM_NOT_FOUND", "Product or variant not found.");
  }
  const allowDraftSandbox = isDevPreviewBuyableEnabled();
  if (product.status !== "published" && !(allowDraftSandbox && product.status === "draft")) {
    throw new CheckoutServiceError(
      409,
      "PRODUCT_UNPUBLISHED",
      `${product.name} is not currently available for purchase.`
    );
  }
  if (variant.isArchived) {
    throw new CheckoutServiceError(
      409,
      "VARIANT_ARCHIVED",
      `${product.name} (${variant.title}) has been archived and cannot be added.`
    );
  }

  return { product, variant };
}

export async function getHydratedCart(
  identity: CartIdentity,
  options?: { pincode?: string; couponCodeOverride?: string | null }
): Promise<CartSummaryResponse> {
  const cart = await findCartRow(identity);
  if (!cart) {
    const emptyPriced = await priceCheckoutItems({
      items: [],
      pincode: options?.pincode,
    });
    return {
      cartId: null,
      items: [],
      itemCount: 0,
      subtotalPaise: 0,
      mrpTotalPaise: 0,
      mrpSavingsPaise: 0,
      gstIncludedPaise: 0,
      discountPaise: 0,
      couponCode: null,
      couponDescription: null,
      couponError: null,
      shippingPaise: 0,
      freeShippingThresholdPaise: emptyPriced.freeShippingThresholdPaise,
      remainingForFreeShippingPaise: emptyPriced.freeShippingThresholdPaise,
      totalPaise: 0,
      hasUnavailableItems: false,
      warnings: [],
      priceChanges: [],
    };
  }

  const db = getDb();
  const rows = await db
    .select({
      cartItem: schema.cartItems,
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.cartItems)
    .innerJoin(
      schema.productVariants,
      eq(schema.cartItems.variantId, schema.productVariants.id)
    )
    .innerJoin(
      schema.products,
      eq(schema.cartItems.productId, schema.products.id)
    )
    .where(eq(schema.cartItems.cartId, cart.id))
    .orderBy(asc(schema.cartItems.createdAt));

  if (rows.length === 0) {
    const emptyPriced = await priceCheckoutItems({
      items: [],
      pincode: options?.pincode,
    });
    return {
      cartId: cart.id,
      items: [],
      itemCount: 0,
      subtotalPaise: 0,
      mrpTotalPaise: 0,
      mrpSavingsPaise: 0,
      gstIncludedPaise: 0,
      discountPaise: 0,
      couponCode: null,
      couponDescription: null,
      couponError: null,
      shippingPaise: 0,
      freeShippingThresholdPaise: emptyPriced.freeShippingThresholdPaise,
      remainingForFreeShippingPaise: emptyPriced.freeShippingThresholdPaise,
      totalPaise: 0,
      hasUnavailableItems: false,
      warnings: [],
      priceChanges: [],
    };
  }

  const reqItems: CheckoutRequestedItem[] = rows.map((r) => ({
    sku: r.variant.sku,
    slug: r.product.slug,
    colour: r.variant.colourName,
    size: r.variant.sizeLabel,
    quantity: r.cartItem.quantity,
    unitPriceSnapshotPaise: r.cartItem.unitPriceSnapshotPaise,
    stringing: r.cartItem.stringingConfig ?? undefined,
    kitContext: r.cartItem.kitContext ?? undefined,
  }));

  const activeCoupon =
    options?.couponCodeOverride !== undefined
      ? options.couponCodeOverride
      : cart.couponCode;

  const priced = await priceCheckoutItems({
    items: reqItems,
    couponCode: activeCoupon,
    pincode: options?.pincode,
  });

  const hydratedItems: HydratedCartItemDto[] = rows.map((row, idx) => {
    const line = priced.resolvedLines[idx];
    const unitPrice = line?.unitPricePaise ?? row.variant.pricePaise;
    const unitMrp =
      line?.unitMrpPaise ??
      Math.max(
        unitPrice,
        row.variant.compareAtPricePaise ??
          row.product.compareAtPricePaise ??
          unitPrice
      );
    const availableOnline =
      line?.availableOnline ??
      (row.variant.isArchived ? 0 : computeAvailableOnline(row.variant));

    return {
      id: row.cartItem.id,
      variantId: row.variant.id,
      productId: row.product.id,
      slug: row.product.slug,
      sku: row.variant.sku,
      name: row.product.name,
      brand: row.product.brand,
      image: Array.isArray(row.product.images) ? row.product.images[0] ?? "" : "",
      colour: row.variant.colourName,
      size: row.variant.sizeLabel,
      quantity: row.cartItem.quantity,
      unitPricePaise: unitPrice,
      unitMrpPaise: unitMrp,
      lineTotalPaise: unitPrice * row.cartItem.quantity,
      lineSavingsPaise: Math.max(0, unitMrp - unitPrice) * row.cartItem.quantity,
      unitPriceSnapshotPaise: row.cartItem.unitPriceSnapshotPaise,
      priceChanged: Boolean(line?.priceChanged),
      availableOnline,
      inStock: Boolean(line?.inStock),
      issue: line?.issue,
      signature: row.cartItem.signature,
      stringing: row.cartItem.stringingConfig,
      kitContext: row.cartItem.kitContext,
    };
  });

  return {
    cartId: cart.id,
    items: hydratedItems,
    itemCount: priced.itemCount,
    subtotalPaise: priced.grossItemsTotalPaise,
    mrpTotalPaise: priced.mrpTotalPaise,
    mrpSavingsPaise: priced.mrpSavingsPaise,
    gstIncludedPaise: priced.gstPaise,
    discountPaise: priced.discountPaise,
    couponCode: priced.couponCode ?? activeCoupon ?? null,
    couponDescription: priced.couponDescription,
    couponError: priced.couponError,
    shippingPaise: priced.shippingPaise,
    freeShippingThresholdPaise: priced.freeShippingThresholdPaise,
    remainingForFreeShippingPaise: priced.remainingForFreeShippingPaise,
    totalPaise: priced.totalPaise,
    hasUnavailableItems: priced.hasUnavailableItems,
    warnings: priced.issues,
    priceChanges: priced.priceChanges,
  };
}

export async function addItemToCart(
  identity: CartIdentity,
  input: CartItemInputDto
): Promise<CartSummaryResponse> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 20) {
    throw new CheckoutServiceError(
      400,
      "INVALID_QUANTITY",
      "Quantity must be a whole number between 1 and 20."
    );
  }
  if (input.stringing?.mode === "custom") {
    throw new CheckoutServiceError(
      400,
      "STRINGING_DISABLED",
      "Custom pre-stringing service is not enabled. Add the Standard Racket and string pack separately."
    );
  }

  const { product, variant } = await resolveTargetVariantForCart(input);
  const availableOnline =
    product.status === "draft" && isDevPreviewBuyableEnabled()
      ? Math.max(0, variant.physicalStock - variant.reservedStock)
      : computeAvailableOnline(variant);
  if (availableOnline <= 0) {
    throw new CheckoutServiceError(
      409,
      "OUT_OF_STOCK",
      `${product.name} (${variant.title}) is currently out of stock.`
    );
  }

  const cart = await getOrCreateCartRow(identity);
  const db = getDb();
  const signature = buildCartItemSignature({
    variantId: variant.id,
    stringing: input.stringing ?? null,
    kitContext: input.kitContext ?? null,
  });

  const existingItems = await db
    .select()
    .from(schema.cartItems)
    .where(eq(schema.cartItems.cartId, cart.id));

  const sameSig = existingItems.find((i) => i.signature === signature);
  const otherQtySameVariant = existingItems
    .filter((i) => i.variantId === variant.id && i.id !== sameSig?.id)
    .reduce((sum, i) => sum + i.quantity, 0);

  const nextQtyForLine = (sameSig?.quantity ?? 0) + input.quantity;
  const totalVariantQty = otherQtySameVariant + nextQtyForLine;

  if (nextQtyForLine > 20) {
    throw new CheckoutServiceError(
      400,
      "MAX_QTY_EXCEEDED",
      "Maximum 20 units per line item allowed."
    );
  }
  if (totalVariantQty > availableOnline) {
    throw new CheckoutServiceError(
      409,
      "INSUFFICIENT_STOCK",
      `Only ${availableOnline} unit(s) of ${product.name} (${variant.title}) available online.`
    );
  }

  const now = new Date();
  if (sameSig) {
    await db
      .update(schema.cartItems)
      .set({
        quantity: nextQtyForLine,
        unitPriceSnapshotPaise: variant.pricePaise,
        updatedAt: now,
      })
      .where(eq(schema.cartItems.id, sameSig.id));
  } else {
    await db.insert(schema.cartItems).values({
      cartId: cart.id,
      productId: product.id,
      variantId: variant.id,
      quantity: input.quantity,
      signature,
      stringingConfig: input.stringing ?? null,
      kitContext: input.kitContext ?? null,
      unitPriceSnapshotPaise: variant.pricePaise,
      createdAt: now,
      updatedAt: now,
    });
  }

  await db
    .update(schema.carts)
    .set({ updatedAt: now })
    .where(eq(schema.carts.id, cart.id));

  return getHydratedCart(identity);
}

export async function updateCartItemQuantity(
  identity: CartIdentity,
  params: { itemId?: string; signature?: string; quantity: number }
): Promise<CartSummaryResponse> {
  if (!Number.isInteger(params.quantity) || params.quantity < 0 || params.quantity > 20) {
    throw new CheckoutServiceError(
      400,
      "INVALID_QUANTITY",
      "Quantity must be a whole number between 0 and 20."
    );
  }

  const cart = await findCartRow(identity);
  if (!cart) {
    throw new CheckoutServiceError(404, "CART_NOT_FOUND", "Cart not found.");
  }

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.cartItems)
    .where(eq(schema.cartItems.cartId, cart.id));

  const target = rows.find(
    (r) =>
      (params.itemId && r.id === params.itemId) ||
      (params.signature && r.signature === params.signature)
  );

  if (!target) {
    throw new CheckoutServiceError(404, "CART_ITEM_NOT_FOUND", "Cart item not found.");
  }

  if (params.quantity === 0) {
    await db
      .delete(schema.cartItems)
      .where(and(eq(schema.cartItems.id, target.id), eq(schema.cartItems.cartId, cart.id)));
  } else {
    const [variant] = await db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, target.variantId))
      .limit(1);
    const [product] = variant
      ? await db
          .select()
          .from(schema.products)
          .where(eq(schema.products.id, variant.productId))
          .limit(1)
      : [];

    const allowDraftSandbox = isDevPreviewBuyableEnabled();
    if (
      !variant ||
      !product ||
      (product.status !== "published" && !(allowDraftSandbox && product.status === "draft")) ||
      variant.isArchived
    ) {
      throw new CheckoutServiceError(
        409,
        "ITEM_UNAVAILABLE",
        "This item is no longer available. Please remove it from your bag."
      );
    }

    const availableOnline =
      product.status === "draft" && allowDraftSandbox
        ? Math.max(0, variant.physicalStock - variant.reservedStock)
        : computeAvailableOnline(variant);
    const otherQty = rows
      .filter((r) => r.variantId === target.variantId && r.id !== target.id)
      .reduce((s, r) => s + r.quantity, 0);

    if (otherQty + params.quantity > availableOnline) {
      throw new CheckoutServiceError(
        409,
        "INSUFFICIENT_STOCK",
        `Only ${availableOnline} unit(s) of ${product.name} (${variant.title}) available online.`
      );
    }

    await db
      .update(schema.cartItems)
      .set({
        quantity: params.quantity,
        unitPriceSnapshotPaise: variant.pricePaise,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.cartItems.id, target.id), eq(schema.cartItems.cartId, cart.id)));
  }

  await db
    .update(schema.carts)
    .set({ updatedAt: new Date() })
    .where(eq(schema.carts.id, cart.id));

  return getHydratedCart(identity);
}

export async function removeCartItem(
  identity: CartIdentity,
  params: { itemId?: string; signature?: string }
): Promise<CartSummaryResponse> {
  const cart = await findCartRow(identity);
  if (!cart) return getHydratedCart(identity);

  const db = getDb();
  if (params.itemId) {
    await db
      .delete(schema.cartItems)
      .where(and(eq(schema.cartItems.id, params.itemId), eq(schema.cartItems.cartId, cart.id)));
  } else if (params.signature) {
    await db
      .delete(schema.cartItems)
      .where(
        and(eq(schema.cartItems.signature, params.signature), eq(schema.cartItems.cartId, cart.id))
      );
  }

  await db
    .update(schema.carts)
    .set({ updatedAt: new Date() })
    .where(eq(schema.carts.id, cart.id));

  return getHydratedCart(identity);
}

export async function clearCart(identity: CartIdentity): Promise<CartSummaryResponse> {
  const cart = await findCartRow(identity);
  if (cart) {
    const db = getDb();
    await db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
    await db
      .update(schema.carts)
      .set({ couponCode: null, updatedAt: new Date() })
      .where(eq(schema.carts.id, cart.id));
  }
  return getHydratedCart(identity);
}

export async function setCartCoupon(
  identity: CartIdentity,
  couponCode: string | null
): Promise<CartSummaryResponse> {
  const cart = await getOrCreateCartRow(identity);
  const normalized = couponCode?.trim() ? couponCode.trim().toUpperCase() : null;

  if (normalized) {
    const current = await getHydratedCart(identity, {
      couponCodeOverride: normalized,
    });
    if (current.couponError) {
      throw new CheckoutServiceError(400, "INVALID_COUPON", current.couponError);
    }
  }

  const db = getDb();
  await db
    .update(schema.carts)
    .set({ couponCode: normalized, updatedAt: new Date() })
    .where(eq(schema.carts.id, cart.id));

  return getHydratedCart(identity);
}

/**
 * Merges a guest DB cart (and optional validated client fallback items) into an authenticated customer cart.
 */
export async function mergeGuestCartIntoCustomer(params: {
  userId: string;
  guestTokenHash?: string | null;
  guestItems?: CartItemInputDto[];
}): Promise<CartSummaryResponse> {
  const db = getDb();
  const now = new Date();

  const guestCart = params.guestTokenHash
    ? (
        await db
          .select()
          .from(schema.carts)
          .where(eq(schema.carts.guestTokenHash, params.guestTokenHash))
          .limit(1)
      )[0] ?? null
    : null;

  const guestDbItems = guestCart
    ? await db
        .select()
        .from(schema.cartItems)
        .where(eq(schema.cartItems.cartId, guestCart.id))
    : [];

  // Resolve any unpersisted client guest items safely against DB
  const resolvedClientItems: Array<{
    productId: string;
    variantId: string;
    quantity: number;
    signature: string;
    stringingConfig: CartStringingConfigJson | null;
    kitContext: CartKitContextJson | null;
    unitPriceSnapshotPaise: number;
    availableOnline: number;
  }> = [];

  for (const raw of params.guestItems ?? []) {
    if (!Number.isInteger(raw.quantity) || raw.quantity < 1 || raw.quantity > 20) {
      continue;
    }
    try {
      const { product, variant } = await resolveTargetVariantForCart(raw);
      const signature = buildCartItemSignature({
        variantId: variant.id,
        stringing: raw.stringing ?? null,
        kitContext: raw.kitContext ?? null,
      });
      resolvedClientItems.push({
        productId: product.id,
        variantId: variant.id,
        quantity: raw.quantity,
        signature,
        stringingConfig: raw.stringing ?? null,
        kitContext: raw.kitContext ?? null,
        unitPriceSnapshotPaise: variant.pricePaise,
        availableOnline: computeAvailableOnline(variant),
      });
    } catch {
      // Ignore invalid or archived guest snapshot items cleanly during merge
    }
  }

  if (guestDbItems.length === 0 && resolvedClientItems.length === 0 && !guestCart) {
    return getHydratedCart({
      userId: params.userId,
      guestTokenHash: null,
      newGuestCookieValue: null,
    });
  }

  const userCart = await getOrCreateCartRow({
    userId: params.userId,
    guestTokenHash: null,
    newGuestCookieValue: null,
  });

  await db.transaction(async (tx) => {
    const existingCustomerItems = await tx
      .select()
      .from(schema.cartItems)
      .where(eq(schema.cartItems.cartId, userCart.id));
    const existingBySig = new Map(
      existingCustomerItems.map((i) => [i.signature, i])
    );

    const mergeQueue: Array<{
      productId: string;
      variantId: string;
      quantity: number;
      signature: string;
      stringingConfig: CartStringingConfigJson | null;
      kitContext: CartKitContextJson | null;
      unitPriceSnapshotPaise: number;
    }> = [
      ...guestDbItems.map((g) => ({
        productId: g.productId,
        variantId: g.variantId,
        quantity: g.quantity,
        signature: g.signature,
        stringingConfig: g.stringingConfig,
        kitContext: g.kitContext,
        unitPriceSnapshotPaise: g.unitPriceSnapshotPaise,
      })),
      // Only add client snapshot items if no guest DB row has that signature
      ...resolvedClientItems.filter(
        (ci) => !guestDbItems.some((g) => g.signature === ci.signature)
      ),
    ];

    for (const incoming of mergeQueue) {
      const [variant] = await tx
        .select()
        .from(schema.productVariants)
        .where(eq(schema.productVariants.id, incoming.variantId))
        .limit(1);
      if (!variant || variant.isArchived) continue;
      const available = computeAvailableOnline(variant);

      const existing = existingBySig.get(incoming.signature);
      if (existing) {
        const combined = Math.min(20, existing.quantity + incoming.quantity);
        const capped = available > 0 ? Math.min(combined, available) : existing.quantity;
        await tx
          .update(schema.cartItems)
          .set({
            quantity: capped,
            unitPriceSnapshotPaise: variant.pricePaise,
            updatedAt: now,
          })
          .where(eq(schema.cartItems.id, existing.id));
        existing.quantity = capped;
      } else {
        const initialQty = Math.min(20, Math.max(1, available > 0 ? Math.min(incoming.quantity, available) : incoming.quantity));
        const [inserted] = await tx
          .insert(schema.cartItems)
          .values({
            cartId: userCart.id,
            productId: incoming.productId,
            variantId: incoming.variantId,
            quantity: initialQty,
            signature: incoming.signature,
            stringingConfig: incoming.stringingConfig,
            kitContext: incoming.kitContext,
            unitPriceSnapshotPaise: incoming.unitPriceSnapshotPaise,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        existingBySig.set(incoming.signature, inserted);
      }
    }

    if (guestCart?.couponCode && !userCart.couponCode) {
      await tx
        .update(schema.carts)
        .set({ couponCode: guestCart.couponCode, updatedAt: now })
        .where(eq(schema.carts.id, userCart.id));
    }

    if (guestCart) {
      await tx.delete(schema.carts).where(eq(schema.carts.id, guestCart.id));
    }
  });

  return getHydratedCart({
    userId: params.userId,
    guestTokenHash: null,
    newGuestCookieValue: null,
  });
}

export async function clearUserCartAfterPayment(userId: string): Promise<void> {
  const db = getDb();
  const [cart] = await db
    .select({ id: schema.carts.id })
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1);
  if (!cart) return;

  await db.delete(schema.cartItems).where(eq(schema.cartItems.cartId, cart.id));
  await db
    .update(schema.carts)
    .set({ couponCode: null, updatedAt: new Date() })
    .where(eq(schema.carts.id, cart.id));
}
