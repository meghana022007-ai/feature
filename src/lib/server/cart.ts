import { z } from "zod";
import { eq } from "drizzle-orm";
import type { AppDb } from "@/db";
import * as schema from "@/db/schema";
import type { StoredCartStringingJson } from "@/db/schema";
import { PRODUCTS } from "@/data/products";
import { isDevPreviewBuyableEnabled } from "@/lib/server/catalog-preview";
import { getDevReferenceImageUrl } from "@/lib/server/dev-reference-images";
import {
  buildTensionOptionsInRange,
  getPublishedStringCatalog,
  resolveRacketVariantTensionBounds,
  resolveStoreStringingConfig,
} from "@/lib/server/stringing";
import type { BagItemInput } from "@/providers/MotionProvider";

const STATIC_BY_SLUG = new Map(PRODUCTS.map((p) => [p.slug, p]));

export const CartItemInputSchema = z.object({
  slug: z.string().trim().min(1),
  variantId: z.string().trim().optional(),
  sku: z.string().trim().optional(),
  category: z.string().trim().optional(),
  name: z.string().trim().min(1),
  brand: z.string().trim().min(1),
  price: z.number().nonnegative(),
  racketPrice: z.number().nonnegative().optional(),
  image: z.string(),
  size: z.string().trim().min(1),
  colour: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(20),
  stringing: z
    .object({
      mode: z.enum(["standard", "custom"]),
      stringSlug: z.string().trim().optional(),
      stringVariantId: z.string().trim().optional(),
      stringSku: z.string().trim().optional(),
      stringName: z.string().trim().optional(),
      stringGauge: z.string().trim().optional(),
      stringPrice: z.number().nonnegative().optional(),
      tensionLbs: z.number().int().min(10).max(40).nullable().optional(),
      serviceCharge: z.number().nonnegative().nullable().optional(),
    })
    .optional(),
});

export interface CartClientItemPayload {
  slug: string;
  variantId?: string;
  sku?: string;
  colour?: string;
  size?: string;
  quantity: number;
  clientPriceInr?: number;
  stringing?: StoredCartStringingJson | null;
}

export type RevalidatedLineStatus =
  | "ok"
  | "low_stock"
  | "insufficient_stock"
  | "out_of_stock"
  | "unavailable"
  | "invalid_variant"
  | "stringing_unavailable";

export interface RevalidatedVariantOption {
  id: string;
  sku: string;
  title: string;
  colourName: string;
  colourHex: string;
  sizeLabel: string;
  pricePaise: number;
  availableOnline: number;
  lowStockThreshold: number;
  inStock: boolean;
}

export interface RevalidatedCartItem {
  index: number;
  signature: string;
  slug: string;
  category: string;
  name: string;
  brand: string;
  series: string;
  image: string;
  variantId: string | null;
  sku: string | null;
  colour: string;
  size: string;
  quantity: number;
  unitBasePricePaise: number;
  compareAtPricePaise: number | null;
  stringPricePaise: number;
  serviceChargePaise: number;
  configuredUnitPricePaise: number;
  lineTotalPaise: number;
  lineBaseTotalPaise: number;
  lineStringingTotalPaise: number;
  lineSavingsPaise: number;
  priceChanged: boolean;
  previousUnitPriceInr: number | null;
  availableRacketStock: number;
  availableStringStock: number | null;
  maxAllowedQuantity: number;
  lowStockThreshold: number;
  inStock: boolean;
  status: RevalidatedLineStatus;
  issueMessage: string | null;
  isRacket: boolean;
  customStringingConfigured: boolean;
  stringing: {
    mode: "custom";
    stringSlug: string;
    stringVariantId: string;
    stringSku: string;
    stringName: string;
    stringGauge: string;
    stringPricePaise: number;
    tensionLbs: number;
    serviceChargePaise: number;
  } | null;
  availableVariants: RevalidatedVariantOption[];
}

export interface RevalidatedCartSummary {
  items: RevalidatedCartItem[];
  hasBlockingIssues: boolean;
  merchandiseSubtotalPaise: number;
  stringingTotalPaise: number;
  itemsSubtotalPaise: number;
  totalSavingsPaise: number;
  estimatedGstPaise: number;
  freeShippingThresholdPaise: number;
  defaultShippingPaise: number;
  estimatedDays: string;
}

export function buildServerBagSignature(item: {
  slug: string;
  colour: string;
  size: string;
  stringing?: StoredCartStringingJson | null;
}): string {
  const strPart = item.stringing
    ? `${item.stringing.mode}:${item.stringing.stringSlug ?? ""}:${
        item.stringing.tensionLbs ?? ""
      }`
    : "standard";
  return `${item.slug}::${item.colour}::${item.size}::${strPart}`;
}

export async function revalidateCartItems(
  db: AppDb,
  clientItems: CartClientItemPayload[]
): Promise<RevalidatedCartSummary> {
  const [settingsRows, allProducts, allVariants, stringCatalog] =
    await Promise.all([
      db
        .select()
        .from(schema.storeSettings)
        .where(eq(schema.storeSettings.id, 1))
        .limit(1),
      db.select().from(schema.products),
      db.select().from(schema.productVariants),
      getPublishedStringCatalog(db),
    ]);

  const settings = settingsRows[0] ?? null;
  const storeCfg = resolveStoreStringingConfig(settings);
  const productsBySlug = new Map(allProducts.map((p) => [p.slug, p]));
  const variantsByProduct = new Map<string, (typeof allVariants)[number][]>();
  const variantsBySku = new Map<string, (typeof allVariants)[number]>();

  for (const v of allVariants) {
    variantsBySku.set(v.sku, v);
    const arr = variantsByProduct.get(v.productId) ?? [];
    arr.push(v);
    variantsByProduct.set(v.productId, arr);
  }

  let merchandiseSubtotalPaise = 0;
  let stringingTotalPaise = 0;
  let itemsSubtotalPaise = 0;
  let totalSavingsPaise = 0;
  let estimatedGstPaise = 0;
  let hasBlockingIssues = false;

  const revalidated: RevalidatedCartItem[] = [];

  for (let index = 0; index < clientItems.length; index++) {
    const req = clientItems[index];
    const colour = (req.colour || "Standard").trim() || "Standard";
    const size = (req.size || "Standard").trim() || "Standard";
    const signature = buildServerBagSignature({
      slug: req.slug,
      colour,
      size,
      stringing: req.stringing ?? null,
    });

    const staticFallback = STATIC_BY_SLUG.get(req.slug);
    const skuVariant = req.sku ? variantsBySku.get(req.sku) : undefined;
    const dbProduct =
      productsBySlug.get(req.slug) ??
      (skuVariant
        ? allProducts.find((p) => p.id === skuVariant.productId)
        : undefined);

    const allowDraftSandbox = isDevPreviewBuyableEnabled();
    if (!dbProduct || (dbProduct.status !== "published" && !(allowDraftSandbox && dbProduct.status === "draft"))) {
      hasBlockingIssues = true;
      revalidated.push({
        index,
        signature,
        slug: req.slug,
        category: staticFallback?.category ?? "accessories",
        name: staticFallback?.name ?? req.slug,
        brand: staticFallback?.brand ?? "FEATHERS",
        series: staticFallback?.series ?? "",
        image: staticFallback?.front ?? "",
        variantId: req.variantId ?? null,
        sku: req.sku ?? null,
        colour,
        size,
        quantity: req.quantity,
        unitBasePricePaise: (req.clientPriceInr ?? 0) * 100,
        compareAtPricePaise: null,
        stringPricePaise: 0,
        serviceChargePaise: 0,
        configuredUnitPricePaise: (req.clientPriceInr ?? 0) * 100,
        lineTotalPaise: 0,
        lineBaseTotalPaise: 0,
        lineStringingTotalPaise: 0,
        lineSavingsPaise: 0,
        priceChanged: false,
        previousUnitPriceInr: req.clientPriceInr ?? null,
        availableRacketStock: 0,
        availableStringStock: null,
        maxAllowedQuantity: 0,
        lowStockThreshold: 2,
        inStock: false,
        status: "unavailable",
        issueMessage: "This product is no longer available in the catalogue.",
        isRacket: staticFallback?.category === "racquets",
        customStringingConfigured: false,
        stringing: null,
        availableVariants: [],
      });
      continue;
    }

    const rawVars = variantsByProduct.get(dbProduct.id) ?? [];
    const isDraftSandboxItem = dbProduct.status === "draft" && allowDraftSandbox;
    const availableVariants: RevalidatedVariantOption[] = rawVars.map((v) => {
      const avail = isDraftSandboxItem
        ? Math.max(0, v.physicalStock - v.reservedStock)
        : Math.max(0, v.onlineAllocation - v.safetyBuffer - v.reservedStock);
      return {
        id: v.id,
        sku: v.sku,
        title: v.title,
        colourName: v.colourName,
        colourHex: v.colourHex,
        sizeLabel: v.sizeLabel,
        pricePaise: v.pricePaise,
        availableOnline: avail,
        lowStockThreshold: v.lowStockThreshold,
        inStock: avail > 0,
      };
    });

    const exactVariant =
      (req.sku
        ? availableVariants.find((v) => v.sku === req.sku)
        : undefined) ??
      availableVariants.find(
        (v) =>
          v.colourName.toLowerCase() === colour.toLowerCase() &&
          v.sizeLabel.toLowerCase() === size.toLowerCase()
      ) ??
      (availableVariants.length === 1 &&
      colour === "Standard" &&
      size === "Standard"
        ? availableVariants[0]
        : undefined);

    const staticColour = staticFallback?.colours.find(
      (c) => c.name.toLowerCase() === colour.toLowerCase()
    );
    const resolvedImage =
      staticColour?.front ||
      dbProduct.images?.[0] ||
      (isDraftSandboxItem ? getDevReferenceImageUrl(dbProduct.slug) : null) ||
      staticFallback?.front ||
      "";

    if (!exactVariant) {
      hasBlockingIssues = true;
      revalidated.push({
        index,
        signature,
        slug: dbProduct.slug,
        category: dbProduct.category,
        name: dbProduct.name,
        brand: dbProduct.brand,
        series: dbProduct.series,
        image: resolvedImage,
        variantId: null,
        sku: req.sku ?? null,
        colour,
        size,
        quantity: req.quantity,
        unitBasePricePaise: dbProduct.pricePaise,
        compareAtPricePaise: dbProduct.compareAtPricePaise ?? null,
        stringPricePaise: 0,
        serviceChargePaise: 0,
        configuredUnitPricePaise: dbProduct.pricePaise,
        lineTotalPaise: 0,
        lineBaseTotalPaise: 0,
        lineStringingTotalPaise: 0,
        lineSavingsPaise: 0,
        priceChanged: false,
        previousUnitPriceInr: req.clientPriceInr ?? null,
        availableRacketStock: 0,
        availableStringStock: null,
        maxAllowedQuantity: 0,
        lowStockThreshold: 2,
        inStock: false,
        status: "invalid_variant",
        issueMessage:
          "Selected colour or size is no longer available. Choose an option below.",
        isRacket: dbProduct.category === "racquets",
        customStringingConfigured: false,
        stringing: null,
        availableVariants,
      });
      continue;
    }

    const unitBasePricePaise = exactVariant.pricePaise;
    const compareAtPricePaise =
      dbProduct.compareAtPricePaise &&
      dbProduct.compareAtPricePaise > unitBasePricePaise
        ? dbProduct.compareAtPricePaise
        : null;

    let stringPricePaise = 0;
    let serviceChargePaise = 0;
    let availableStringStock: number | null = null;
    let verifiedStringing: RevalidatedCartItem["stringing"] = null;
    let status: RevalidatedLineStatus =
      exactVariant.availableOnline <= 0
        ? "out_of_stock"
        : exactVariant.availableOnline <= exactVariant.lowStockThreshold
        ? "low_stock"
        : "ok";
    let issueMessage: string | null =
      exactVariant.availableOnline <= 0
        ? "Currently out of stock. Choose another variant or save to wishlist."
        : null;

    if (req.stringing?.mode === "custom") {
      if (
        dbProduct.category !== "racquets" ||
        !storeCfg.serviceAvailable ||
        storeCfg.chargePaise === null
      ) {
        status = "stringing_unavailable";
        issueMessage =
          "Custom stringing is currently unavailable for this item. Switch to Standard racket to continue.";
        hasBlockingIssues = true;
      } else {
        const bounds = resolveRacketVariantTensionBounds(
          dbProduct.specs,
          exactVariant.sizeLabel
        );
        const supportedTensions = buildTensionOptionsInRange(bounds);
        const tension = req.stringing.tensionLbs;
        const matchedStr = stringCatalog.find(
          (s) =>
            (req.stringing?.stringSku && s.sku === req.stringing.stringSku) ||
            (req.stringing?.stringSlug && s.slug === req.stringing.stringSlug)
        );

        if (!bounds || !tension || !supportedTensions.includes(tension)) {
          status = "stringing_unavailable";
          issueMessage = bounds
            ? `Tension must be within ${bounds.minLbs}–${bounds.maxLbs} lbs for ${exactVariant.sizeLabel}. Edit configuration below.`
            : `Custom stringing is unavailable for ${exactVariant.sizeLabel}. Switch to Standard racket below.`;
          hasBlockingIssues = true;
        } else if (!matchedStr || !matchedStr.inStock || matchedStr.availableOnline <= 0) {
          status = "stringing_unavailable";
          issueMessage = `${
            matchedStr?.name ?? req.stringing.stringName ?? "Selected string"
          } is out of stock. Select another string or switch to Standard racket.`;
          availableStringStock = 0;
          hasBlockingIssues = true;
        } else {
          stringPricePaise = matchedStr.pricePaise;
          serviceChargePaise = storeCfg.chargePaise;
          availableStringStock = matchedStr.availableOnline;
          verifiedStringing = {
            mode: "custom",
            stringSlug: matchedStr.slug,
            stringVariantId: matchedStr.variantId,
            stringSku: matchedStr.sku,
            stringName: matchedStr.name,
            stringGauge: matchedStr.thickness,
            stringPricePaise: matchedStr.pricePaise,
            tensionLbs: tension,
            serviceChargePaise: storeCfg.chargePaise,
          };
        }
      }
    }

    const maxAllowedQuantity =
      availableStringStock !== null
        ? Math.min(exactVariant.availableOnline, availableStringStock)
        : exactVariant.availableOnline;

    if (status === "out_of_stock") {
      hasBlockingIssues = true;
    } else if (
      status !== "stringing_unavailable" &&
      req.quantity > maxAllowedQuantity
    ) {
      status = "insufficient_stock";
      issueMessage =
        availableStringStock !== null &&
        availableStringStock < exactVariant.availableOnline
          ? `Only ${maxAllowedQuantity} unit(s) of ${verifiedStringing?.stringName ?? "selected string"} available.`
          : `Only ${maxAllowedQuantity} unit(s) available in stock.`;
      hasBlockingIssues = true;
    }

    const configuredUnitPricePaise =
      unitBasePricePaise + stringPricePaise + serviceChargePaise;

    const clientPaise =
      typeof req.clientPriceInr === "number" ? Math.round(req.clientPriceInr * 100) : null;
    const priceChanged =
      clientPaise !== null &&
      Math.abs(clientPaise - configuredUnitPricePaise) >= 100;

    const billableQty = Math.max(0, Math.min(req.quantity, maxAllowedQuantity));
    const lineBaseTotalPaise = unitBasePricePaise * req.quantity;
    const lineStringingTotalPaise =
      (stringPricePaise + serviceChargePaise) * req.quantity;
    const lineTotalPaise = configuredUnitPricePaise * req.quantity;
    const lineSavingsPaise = compareAtPricePaise
      ? (compareAtPricePaise - unitBasePricePaise) * req.quantity
      : 0;

    if (maxAllowedQuantity > 0 && status !== "stringing_unavailable") {
      const effectiveQty = req.quantity <= maxAllowedQuantity ? req.quantity : billableQty;
      const effBase = unitBasePricePaise * effectiveQty;
      const effStr = (stringPricePaise + serviceChargePaise) * effectiveQty;
      const effLine = configuredUnitPricePaise * effectiveQty;
      const lineGst = Math.round(
        (effLine * dbProduct.gstRateBps) / (10000 + dbProduct.gstRateBps)
      );

      merchandiseSubtotalPaise += effBase;
      stringingTotalPaise += effStr;
      itemsSubtotalPaise += effLine;
      totalSavingsPaise += compareAtPricePaise
        ? (compareAtPricePaise - unitBasePricePaise) * effectiveQty
        : 0;
      estimatedGstPaise += lineGst;
    }

    revalidated.push({
      index,
      signature,
      slug: dbProduct.slug,
      category: dbProduct.category,
      name: dbProduct.name,
      brand: dbProduct.brand,
      series: dbProduct.series,
      image: resolvedImage,
      variantId: exactVariant.id,
      sku: exactVariant.sku,
      colour: exactVariant.colourName,
      size: exactVariant.sizeLabel,
      quantity: req.quantity,
      unitBasePricePaise,
      compareAtPricePaise,
      stringPricePaise,
      serviceChargePaise,
      configuredUnitPricePaise,
      lineTotalPaise,
      lineBaseTotalPaise,
      lineStringingTotalPaise,
      lineSavingsPaise,
      priceChanged,
      previousUnitPriceInr: req.clientPriceInr ?? null,
      availableRacketStock: exactVariant.availableOnline,
      availableStringStock,
      maxAllowedQuantity,
      lowStockThreshold: exactVariant.lowStockThreshold,
      inStock: maxAllowedQuantity > 0,
      status,
      issueMessage,
      isRacket: dbProduct.category === "racquets",
      customStringingConfigured: verifiedStringing !== null,
      stringing: verifiedStringing,
      availableVariants,
    });
  }

  return {
    items: revalidated,
    hasBlockingIssues,
    merchandiseSubtotalPaise,
    stringingTotalPaise,
    itemsSubtotalPaise,
    totalSavingsPaise,
    estimatedGstPaise,
    freeShippingThresholdPaise: settings?.freeShippingThresholdPaise ?? 499900,
    defaultShippingPaise: settings?.defaultShippingPaise ?? 14900,
    estimatedDays: "3–5",
  };
}

export async function getCustomerCartItems(
  db: AppDb,
  userId: string
): Promise<BagItemInput[]> {
  const rows = await db
    .select()
    .from(schema.customerCartItems)
    .where(eq(schema.customerCartItems.userId, userId));

  if (rows.length === 0) return [];

  const summary = await revalidateCartItems(
    db,
    rows.map((r) => ({
      slug: r.slug,
      variantId: r.variantId ?? undefined,
      sku: r.sku ?? undefined,
      colour: r.colour,
      size: r.size,
      quantity: r.quantity,
      stringing: r.stringingJson,
    }))
  );

  return summary.items.map((item, idx) => {
    const raw = rows[idx];
    return {
      slug: item.slug,
      variantId: item.variantId ?? raw.variantId ?? undefined,
      sku: item.sku ?? raw.sku ?? undefined,
      category: item.category,
      name: item.name,
      brand: item.brand,
      price: Math.round(item.configuredUnitPricePaise / 100),
      racketPrice: Math.round(item.unitBasePricePaise / 100),
      image: item.image,
      size: item.size,
      colour: item.colour,
      quantity: Math.max(1, Math.min(20, raw.quantity)),
      ...(item.stringing
        ? {
            stringing: {
              mode: "custom" as const,
              stringSlug: item.stringing.stringSlug,
              stringVariantId: item.stringing.stringVariantId,
              stringSku: item.stringing.stringSku,
              stringName: item.stringing.stringName,
              stringGauge: item.stringing.stringGauge,
              stringPrice: Math.round(item.stringing.stringPricePaise / 100),
              tensionLbs: item.stringing.tensionLbs,
              serviceCharge: Math.round(item.stringing.serviceChargePaise / 100),
            },
          }
        : {}),
    };
  });
}

export async function replaceCustomerCartItems(
  db: AppDb,
  userId: string,
  items: BagItemInput[]
): Promise<BagItemInput[]> {
  await db
    .delete(schema.customerCartItems)
    .where(eq(schema.customerCartItems.userId, userId));

  if (items.length === 0) return [];

  const deduped = new Map<string, BagItemInput>();
  for (const item of items.slice(0, 50)) {
    const sig = buildServerBagSignature({
      slug: item.slug,
      colour: item.colour || "Standard",
      size: item.size || "Standard",
      stringing: item.stringing ?? null,
    });
    const prev = deduped.get(sig);
    if (prev) {
      prev.quantity = Math.min(20, prev.quantity + Math.max(1, item.quantity));
    } else {
      deduped.set(sig, {
        ...item,
        colour: item.colour || "Standard",
        size: item.size || "Standard",
        quantity: Math.max(1, Math.min(20, item.quantity)),
      });
    }
  }

  for (const [signature, item] of deduped) {
    await db.insert(schema.customerCartItems).values({
      userId,
      signature,
      slug: item.slug,
      variantId: item.variantId ?? null,
      sku: item.sku ?? null,
      colour: item.colour,
      size: item.size,
      quantity: item.quantity,
      stringingJson: item.stringing ?? null,
    });
  }

  return getCustomerCartItems(db, userId);
}

export async function mergeCustomerCartItems(
  db: AppDb,
  userId: string,
  guestItems: BagItemInput[]
): Promise<BagItemInput[]> {
  const existingRows = await db
    .select()
    .from(schema.customerCartItems)
    .where(eq(schema.customerCartItems.userId, userId));

  if (guestItems.length === 0) {
    return getCustomerCartItems(db, userId);
  }

  const mergedMap = new Map<
    string,
    {
      slug: string;
      variantId: string | null;
      sku: string | null;
      colour: string;
      size: string;
      quantity: number;
      stringingJson: StoredCartStringingJson | null;
    }
  >();

  for (const r of existingRows) {
    mergedMap.set(r.signature, {
      slug: r.slug,
      variantId: r.variantId,
      sku: r.sku,
      colour: r.colour,
      size: r.size,
      quantity: Math.max(1, Math.min(20, r.quantity)),
      stringingJson: r.stringingJson,
    });
  }

  for (const g of guestItems.slice(0, 50)) {
    const colour = g.colour || "Standard";
    const size = g.size || "Standard";
    const sig = buildServerBagSignature({
      slug: g.slug,
      colour,
      size,
      stringing: g.stringing ?? null,
    });
    const prev = mergedMap.get(sig);
    if (prev) {
      prev.quantity = Math.min(20, prev.quantity + Math.max(1, g.quantity));
    } else {
      mergedMap.set(sig, {
        slug: g.slug,
        variantId: g.variantId ?? null,
        sku: g.sku ?? null,
        colour,
        size,
        quantity: Math.max(1, Math.min(20, g.quantity)),
        stringingJson: g.stringing ?? null,
      });
    }
  }

  await db
    .delete(schema.customerCartItems)
    .where(eq(schema.customerCartItems.userId, userId));

  for (const [signature, item] of mergedMap) {
    await db.insert(schema.customerCartItems).values({
      userId,
      signature,
      slug: item.slug,
      variantId: item.variantId,
      sku: item.sku,
      colour: item.colour,
      size: item.size,
      quantity: item.quantity,
      stringingJson: item.stringingJson,
    });
  }

  return getCustomerCartItems(db, userId);
}
