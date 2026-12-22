import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { ROLE_PERMISSIONS } from "@/config/admin";
import { getDb, schema } from "@/db";
import type { ProductSpecsJson } from "@/db/schema";
import type {
  BulkProductUpdateInput,
  Product,
  ProductUpsertInput,
  User,
} from "@/lib/api/types";
import { recordAuditLog } from "@/lib/audit";
import type { ImportNormalizedRow } from "@/lib/domain/import-csv";
import { rupeesToPaise } from "@/lib/format";
import { adminDb } from "./admin-db";
import {
  computeAvailableOnline,
  InventoryServiceError,
} from "./inventory-math";
import {
  seedVariantInitialStockTx,
  syncVariantStockFromProductTx,
} from "./inventory-service";
import { revalidateStorefrontCatalogue } from "./storefront-revalidate";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_GST_BPS = new Set([0, 500, 1200, 1800, 2800]);
const VALID_HSN_RE = /^[a-z0-9]{4,8}$/i;
const VALID_CATEGORIES = new Set([
  "racquets",
  "shoes",
  "bags",
  "apparel",
  "grips",
  "accessories",
]);

function assertTaxConfirmedForPublish(params: {
  hsnCode: string;
  gstRateBps: number;
  specs?: ProductSpecsJson | null;
  productLabel?: string;
}): void {
  const label = params.productLabel ? ` for "${params.productLabel}"` : "";
  if (params.specs?.taxConfirmed === false) {
    throw new ProductAdminError(
      400,
      `Cannot publish${label}: HSN and GST tax details are marked unconfirmed. Client/accountant confirmation is required.`
    );
  }
  if (!VALID_HSN_RE.test(params.hsnCode.trim())) {
    throw new ProductAdminError(
      400,
      `Cannot publish${label}: a confirmed 4–8 digit HSN code is required.`
    );
  }
  if (!ALLOWED_GST_BPS.has(params.gstRateBps)) {
    throw new ProductAdminError(
      400,
      `Cannot publish${label}: a confirmed GST rate (0, 5, 12, 18, or 28%) is required.`
    );
  }
}

export class ProductAdminError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function slugifyName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || `product-${Date.now()}`;
}

function buildSpecsJson(
  attributes: Record<string, string>,
  existing?: ProductSpecsJson | null
): ProductSpecsJson {
  const base: ProductSpecsJson = {
    weight: attributes.weight?.trim() ?? existing?.weight ?? "",
    balance: attributes.balance?.trim() ?? existing?.balance ?? "",
    flex: attributes.flex?.trim() ?? existing?.flex ?? "",
    level: attributes.level?.trim() ?? existing?.level ?? "",
  };
  const optionalStringKeys: Array<
    keyof Pick<
      ProductSpecsJson,
      | "playStyle"
      | "accessoryGroup"
      | "recommendedTension"
      | "material"
      | "frameMaterial"
      | "shaftMaterial"
      | "cushioning"
      | "stability"
      | "outsole"
      | "upperMaterial"
      | "dimensions"
      | "compartments"
      | "shoeCompartment"
      | "thermalProtection"
      | "intendedUsage"
      | "featherType"
      | "corkType"
      | "speed"
      | "gauge"
      | "length"
      | "sizeRange"
      | "width"
      | "courtType"
      | "fit"
      | "capacity"
      | "gripType"
      | "spec"
      | "externalRef"
    >
  > = [
    "playStyle",
    "accessoryGroup",
    "recommendedTension",
    "material",
    "frameMaterial",
    "shaftMaterial",
    "cushioning",
    "stability",
    "outsole",
    "upperMaterial",
    "dimensions",
    "compartments",
    "shoeCompartment",
    "thermalProtection",
    "intendedUsage",
    "featherType",
    "corkType",
    "speed",
    "gauge",
    "length",
    "sizeRange",
    "width",
    "courtType",
    "fit",
    "capacity",
    "gripType",
    "spec",
    "externalRef",
  ];
  for (const key of optionalStringKeys) {
    const val = attributes[key]?.trim() ?? existing?.[key];
    if (val) base[key] = val;
  }
  if (
    attributes.minTensionLbs?.trim() &&
    Number.isFinite(Number(attributes.minTensionLbs.trim()))
  ) {
    base.minTensionLbs = Number(attributes.minTensionLbs.trim());
  } else if (typeof existing?.minTensionLbs === "number") {
    base.minTensionLbs = existing.minTensionLbs;
  }
  if (
    attributes.maxTensionLbs?.trim() &&
    Number.isFinite(Number(attributes.maxTensionLbs.trim()))
  ) {
    base.maxTensionLbs = Number(attributes.maxTensionLbs.trim());
  } else if (typeof existing?.maxTensionLbs === "number") {
    base.maxTensionLbs = existing.maxTensionLbs;
  }
  if (
    attributes.factoryStringing === "unstrung" ||
    attributes.factoryStringing === "strung"
  ) {
    base.factoryStringing = attributes.factoryStringing;
  } else if (existing?.factoryStringing) {
    base.factoryStringing = existing.factoryStringing;
  }
  if (attributes.taxConfirmed === "true") {
    base.taxConfirmed = true;
  } else if (attributes.taxConfirmed === "false") {
    base.taxConfirmed = false;
  } else if (typeof existing?.taxConfirmed === "boolean") {
    base.taxConfirmed = existing.taxConfirmed;
  }
  if (existing?.variantTensionLimits) {
    base.variantTensionLimits = existing.variantTensionLimits;
  }

  const knownKeys = new Set<string>([
    "weight",
    "balance",
    "flex",
    "level",
    "minTensionLbs",
    "maxTensionLbs",
    "factoryStringing",
    "taxConfirmed",
    "variantTensionLimits",
    ...optionalStringKeys,
  ]);
  const extra: Record<string, string> = {};
  for (const [k, v] of Object.entries(attributes)) {
    const trimmed = v?.trim();
    if (trimmed && !knownKeys.has(k)) {
      extra[k] = trimmed;
    }
  }
  if (Object.keys(extra).length > 0) {
    base.attributes = extra;
  }
  return base;
}

function validatePricingAndTax(input: ProductUpsertInput): void {
  if (!ALLOWED_GST_BPS.has(input.gstRateBps)) {
    throw new ProductAdminError(
      400,
      "GST rate must be 0%, 5%, 12%, 18%, or 28% (0, 500, 1200, 1800, 2800 bps)."
    );
  }
  if (!/^[a-z0-9]{4,8}$/i.test(input.hsnCode.trim())) {
    throw new ProductAdminError(400, "HSN code must be 4 to 8 alphanumeric digits.");
  }
  if (!input.variants || input.variants.length === 0) {
    throw new ProductAdminError(400, "At least one variant is required.");
  }

  const seenSkus = new Set<string>();
  const seenCombos = new Set<string>();

  for (const v of input.variants) {
    const skuKey = v.sku.trim().toUpperCase();
    if (!skuKey || skuKey.length < 2) {
      throw new ProductAdminError(400, "Each variant requires a valid SKU.");
    }
    if (seenSkus.has(skuKey)) {
      throw new ProductAdminError(409, `Duplicate SKU "${v.sku.trim()}" in payload.`);
    }
    seenSkus.add(skuKey);

    const comboKey = `${v.colour.trim().toLowerCase()}::${v.sizeOrSpec.trim().toLowerCase()}`;
    if (!v.isArchived && seenCombos.has(comboKey)) {
      throw new ProductAdminError(
        400,
        `Duplicate active variant combination (${v.colour} / ${v.sizeOrSpec}).`
      );
    }
    seenCombos.add(comboKey);

    if (!Number.isInteger(v.pricePaise) || v.pricePaise <= 0) {
      throw new ProductAdminError(
        400,
        `Selling price for SKU "${v.sku}" must be greater than 0 paise.`
      );
    }
    if (
      v.compareAtPricePaise !== null &&
      (!Number.isInteger(v.compareAtPricePaise) || v.compareAtPricePaise < v.pricePaise)
    ) {
      throw new ProductAdminError(
        400,
        `MRP (compare-at price) for SKU "${v.sku}" cannot be less than selling price.`
      );
    }
    if (!Number.isInteger(v.costPricePaise) || v.costPricePaise < 0) {
      throw new ProductAdminError(
        400,
        `Cost price for SKU "${v.sku}" cannot be negative.`
      );
    }
    if (!Number.isInteger(v.stockQty) || v.stockQty < 0) {
      throw new ProductAdminError(400, `Stock quantity for SKU "${v.sku}" cannot be negative.`);
    }
  }
}

function rethrowInventoryAsProductError(err: unknown): never {
  if (err instanceof InventoryServiceError) {
    throw new ProductAdminError(err.status, err.message);
  }
  throw err;
}

export async function upsertAdminProduct(
  actor: User,
  input: ProductUpsertInput
): Promise<{ product: Product; created: boolean }> {
  const perms = ROLE_PERMISSIONS[actor.role];
  if (!perms.canManageProducts) {
    throw new ProductAdminError(403, "Forbidden: lacks permission to manage products.");
  }
  const specsJsonPreview = buildSpecsJson(input.attributes, null);
  if (input.status === "published") {
    assertTaxConfirmedForPublish({
      hsnCode: input.hsnCode,
      gstRateBps: input.gstRateBps,
      specs: specsJsonPreview,
      productLabel: input.name,
    });
  }
  validatePricingAndTax(input);

  const db = getDb();
  const canEditPrices = perms.canEditPrices;
  const canViewCost = perms.canViewCostAndProfit;
  const actorUserId = UUID_RE.test(actor.id) ? actor.id : null;

  const result = await db.transaction(async (tx) => {
    let existingProduct: typeof schema.products.$inferSelect | null = null;
    let existingVariants: Array<typeof schema.productVariants.$inferSelect> = [];

    if (input.id) {
      if (!UUID_RE.test(input.id)) {
        throw new ProductAdminError(404, "Product not found.");
      }
      const [found] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, input.id))
        .limit(1);
      if (!found) {
        throw new ProductAdminError(404, "Product not found.");
      }
      if (
        input.expectedUpdatedAt &&
        found.updatedAt.toISOString() !== input.expectedUpdatedAt
      ) {
        throw new ProductAdminError(
          409,
          "This product was modified by another administrator. Reload and retry."
        );
      }
      existingProduct = found;
      existingVariants = await tx
        .select()
        .from(schema.productVariants)
        .where(eq(schema.productVariants.productId, found.id));

      if (!canEditPrices) {
        const existingById = new Map(existingVariants.map((ev) => [ev.id, ev]));
        for (const v of input.variants) {
          const prev = v.id ? existingById.get(v.id) : undefined;
          if (
            !prev ||
            prev.pricePaise !== v.pricePaise ||
            (prev.compareAtPricePaise ?? null) !== (v.compareAtPricePaise ?? null)
          ) {
            throw new ProductAdminError(
              403,
              "Forbidden: insufficient permissions to modify product prices."
            );
          }
        }
      }
    } else if (!canEditPrices) {
      throw new ProductAdminError(
        403,
        "Forbidden: setting product pricing requires price-editing permission."
      );
    }

    // Check SKU collisions against other products in DB
    const submittedSkus = input.variants.map((v) => v.sku.trim());
    const conflictingVariants = await tx
      .select({
        id: schema.productVariants.id,
        sku: schema.productVariants.sku,
        productId: schema.productVariants.productId,
      })
      .from(schema.productVariants)
      .where(
        existingProduct
          ? and(
              inArray(schema.productVariants.sku, submittedSkus),
              ne(schema.productVariants.productId, existingProduct.id)
            )
          : inArray(schema.productVariants.sku, submittedSkus)
      );

    if (conflictingVariants.length > 0) {
      throw new ProductAdminError(
        409,
        `SKU "${conflictingVariants[0].sku}" is already used by another product.`
      );
    }

    // Slug resolution & uniqueness check
    const explicitSlug = input.slug?.trim();
    let finalSlug = explicitSlug
      ? slugifyName(explicitSlug)
      : existingProduct?.slug ?? slugifyName(input.name);

    const [slugConflict] = await tx
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(
        existingProduct
          ? and(
              eq(schema.products.slug, finalSlug),
              ne(schema.products.id, existingProduct.id)
            )
          : eq(schema.products.slug, finalSlug)
      )
      .limit(1);

    if (slugConflict) {
      if (explicitSlug) {
        throw new ProductAdminError(
          409,
          `Slug "${finalSlug}" is already assigned to another product.`
        );
      }
      finalSlug = `${finalSlug}-${Date.now().toString().slice(-4)}`;
    }

    const activePayloadVariants = input.variants.filter((v) => !v.isArchived);
    const pricingVariants =
      activePayloadVariants.length > 0 ? activePayloadVariants : input.variants;
    const minPricePaise = Math.min(...pricingVariants.map((v) => v.pricePaise));
    const minVariantWithMrp = pricingVariants.find(
      (v) => v.compareAtPricePaise && v.compareAtPricePaise > v.pricePaise
    );
    const productCompareAt = minVariantWithMrp?.compareAtPricePaise ?? null;

    const cleanImages = Array.from(
      new Set(input.images.map((s) => s.trim()).filter(Boolean))
    ).slice(0, 10);
    const cleanHighlights = (input.highlights ?? [])
      .map((h) => h.trim())
      .filter(Boolean)
      .slice(0, 12);
    const specsJson = buildSpecsJson(input.attributes, existingProduct?.specs);
    const now = new Date();

    let savedProductId: string;
    let isNewProduct = false;

    if (existingProduct) {
      const [updated] = await tx
        .update(schema.products)
        .set({
          slug: finalSlug,
          name: input.name.trim(),
          brand: input.brand.trim(),
          series: input.series.trim(),
          category: input.category,
          subcategory: input.subcategory?.trim() ?? "",
          description: input.description.trim(),
          highlights: cleanHighlights,
          pricePaise: minPricePaise,
          compareAtPricePaise: productCompareAt,
          hsnCode: input.hsnCode.trim(),
          gstRateBps: input.gstRateBps,
          specs: specsJson,
          images: cleanImages,
          model3dUrl: input.model3dUrl?.trim() || null,
          seoTitle: input.seoTitle?.trim() || `${input.name.trim()} | Feathers Badminton`,
          seoDescription: input.seoDescription?.trim() || input.description.trim().slice(0, 160),
          status: input.status,
          updatedAt: now,
        })
        .where(eq(schema.products.id, existingProduct.id))
        .returning({ id: schema.products.id });
      savedProductId = updated.id;
    } else {
      isNewProduct = true;
      const [created] = await tx
        .insert(schema.products)
        .values({
          slug: finalSlug,
          name: input.name.trim(),
          brand: input.brand.trim(),
          series: input.series.trim(),
          category: input.category,
          subcategory: input.subcategory?.trim() ?? "",
          description: input.description.trim(),
          highlights: cleanHighlights,
          pricePaise: minPricePaise,
          compareAtPricePaise: productCompareAt,
          hsnCode: input.hsnCode.trim(),
          gstRateBps: input.gstRateBps,
          theme: "light",
          badges: [],
          specs: specsJson,
          images: cleanImages,
          model3dUrl: input.model3dUrl?.trim() || null,
          seoTitle: input.seoTitle?.trim() || `${input.name.trim()} | Feathers Badminton`,
          seoDescription: input.seoDescription?.trim() || input.description.trim().slice(0, 160),
          status: input.status,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.products.id });
      savedProductId = created.id;
    }

    const existingVariantById = new Map(existingVariants.map((ev) => [ev.id, ev]));
    const existingVariantBySku = new Map(
      existingVariants.map((ev) => [ev.sku.trim().toUpperCase(), ev])
    );
    const retainedVariantIds = new Set<string>();

    for (const v of input.variants) {
      const matched =
        (v.id ? existingVariantById.get(v.id) : undefined) ??
        existingVariantBySku.get(v.sku.trim().toUpperCase());

      if (matched) {
        retainedVariantIds.add(matched.id);
        if (v.isArchived && matched.reservedStock > 0) {
          throw new ProductAdminError(
            409,
            `Cannot archive variant "${v.sku}" while ${matched.reservedStock} unit(s) are reserved.`
          );
        }

        await tx
          .update(schema.productVariants)
          .set({
            sku: v.sku.trim(),
            barcode: v.barcode.trim(),
            billingCode: matched.billingCode ?? v.sku.trim(),
            title: `${v.colour.trim()} · ${v.sizeOrSpec.trim()}`,
            colourName: v.colour.trim(),
            sizeLabel: v.sizeOrSpec.trim(),
            pricePaise: v.pricePaise,
            compareAtPricePaise: v.compareAtPricePaise,
            costPricePaise: canViewCost ? v.costPricePaise : matched.costPricePaise,
            lowStockThreshold: v.lowStockThreshold,
            isArchived: Boolean(v.isArchived),
            updatedAt: now,
          })
          .where(eq(schema.productVariants.id, matched.id));

        try {
          await syncVariantStockFromProductTx(tx, {
            variant: matched,
            nextOnlineQty: v.stockQty,
            isArchived: Boolean(v.isArchived),
            actorUserId,
            referenceId: savedProductId,
            note: `Product editor variant update (${v.sku.trim()})`,
            reason: "admin_adjustment",
          });
        } catch (err) {
          rethrowInventoryAsProductError(err);
        }
      } else {
        const initialAvail = computeAvailableOnline({
          onlineAllocation: v.stockQty,
          reservedStock: 0,
          safetyBuffer: 1,
        });
        const [insertedVar] = await tx
          .insert(schema.productVariants)
          .values({
            productId: savedProductId,
            sku: v.sku.trim(),
            barcode: v.barcode.trim(),
            billingCode: v.sku.trim(),
            title: `${v.colour.trim()} · ${v.sizeOrSpec.trim()}`,
            colourName: v.colour.trim(),
            colourHex: "#161B19",
            sizeLabel: v.sizeOrSpec.trim(),
            pricePaise: v.pricePaise,
            compareAtPricePaise: v.compareAtPricePaise,
            costPricePaise: canViewCost ? v.costPricePaise : 0,
            physicalStock: v.stockQty,
            onlineAllocation: v.stockQty,
            safetyBuffer: 1,
            reservedStock: 0,
            lowStockThreshold: v.lowStockThreshold,
            inStock: !v.isArchived && initialAvail > 0,
            isArchived: Boolean(v.isArchived),
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: schema.productVariants.id });
        retainedVariantIds.add(insertedVar.id);

        await seedVariantInitialStockTx(tx, {
          variantId: insertedVar.id,
          initialQty: v.stockQty,
          actorUserId,
          referenceId: savedProductId,
          note: isNewProduct
            ? `Initial stock on product creation (${v.sku.trim()})`
            : `Initial stock on new variant (${v.sku.trim()})`,
        });
      }
    }

    // Safely archive or remove omitted existing variants while preserving order references
    const removedVariants = existingVariants.filter(
      (ev) => !retainedVariantIds.has(ev.id)
    );
    if (removedVariants.length > 0) {
      const removedIds = removedVariants.map((rv) => rv.id);
      const referencedRows = await tx
        .select({ variantId: schema.orderItems.variantId })
        .from(schema.orderItems)
        .where(inArray(schema.orderItems.variantId, removedIds));
      const referencedSet = new Set(
        referencedRows.map((r) => r.variantId).filter((x): x is string => Boolean(x))
      );

      for (const rv of removedVariants) {
        if (referencedSet.has(rv.id) || rv.reservedStock > 0) {
          await tx
            .update(schema.productVariants)
            .set({ isArchived: true, inStock: false, updatedAt: now })
            .where(eq(schema.productVariants.id, rv.id));
        } else {
          await tx
            .delete(schema.productVariants)
            .where(eq(schema.productVariants.id, rv.id));
        }
      }
    }

    return {
      savedProductId,
      isNewProduct,
      finalSlug,
      beforeSummary: existingProduct
        ? {
            name: existingProduct.name,
            status: existingProduct.status,
            pricePaise: existingProduct.pricePaise,
          }
        : null,
    };
  });

  await recordAuditLog({
    actor,
    action: result.isNewProduct ? "product.created" : "product.updated",
    entityType: "product",
    entityId: result.savedProductId,
    beforeData: result.beforeSummary,
    afterData: {
      slug: result.finalSlug,
      name: input.name.trim(),
      status: input.status,
      variantsCount: input.variants.length,
    },
  });

  revalidateStorefrontCatalogue([result.finalSlug], [slugifyName(input.brand)]);

  const dto = await adminDb.products.getById(result.savedProductId, {
    canViewCost: perms.canViewCostAndProfit,
  });
  if (!dto) {
    throw new ProductAdminError(500, "Saved product could not be reloaded.");
  }
  return { product: dto, created: result.isNewProduct };
}

export async function mutateAdminProduct(
  actor: User,
  id: string,
  action: "duplicate" | "archive" | "restore" | "publish" | "unpublish",
  reason?: string
): Promise<Product> {
  const perms = ROLE_PERMISSIONS[actor.role];
  if (!perms.canManageProducts) {
    throw new ProductAdminError(403, "Forbidden: lacks permission to manage products.");
  }
  if (!UUID_RE.test(id)) {
    throw new ProductAdminError(404, "Product not found.");
  }

  const db = getDb();
  const [src] = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, id))
    .limit(1);
  if (!src) {
    throw new ProductAdminError(404, "Product not found.");
  }

  const srcVariants = await db
    .select()
    .from(schema.productVariants)
    .where(eq(schema.productVariants.productId, id))
    .orderBy(asc(schema.productVariants.sku));

  const now = new Date();

  if (action === "duplicate") {
    const suffix = Date.now().toString().slice(-5);
    const copySlug = `${src.slug}-copy-${suffix}`;

    const copyId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(schema.products)
        .values({
          slug: copySlug,
          name: `${src.name} (Copy)`,
          brand: src.brand,
          series: src.series,
          category: src.category,
          subcategory: src.subcategory,
          description: src.description,
          highlights: src.highlights,
          pricePaise: src.pricePaise,
          compareAtPricePaise: src.compareAtPricePaise,
          hsnCode: src.hsnCode,
          gstRateBps: src.gstRateBps,
          theme: src.theme,
          badges: src.badges,
          specs: src.specs,
          images: src.images,
          model3dUrl: src.model3dUrl,
          seoTitle: src.seoTitle,
          seoDescription: src.seoDescription,
          status: "draft",
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.products.id });

      const activeVars = srcVariants.filter((v) => !v.isArchived);
      for (let i = 0; i < activeVars.length; i++) {
        const v = activeVars[i];
        await tx.insert(schema.productVariants).values({
          productId: created.id,
          sku: `${v.sku}-COPY-${suffix}-${i + 1}`,
          barcode: v.barcode ? `${v.barcode}${suffix.slice(-2)}` : null,
          billingCode: `${v.sku}-COPY-${suffix}-${i + 1}`,
          title: v.title,
          colourName: v.colourName,
          colourHex: v.colourHex,
          sizeLabel: v.sizeLabel,
          pricePaise: v.pricePaise,
          compareAtPricePaise: v.compareAtPricePaise,
          costPricePaise: v.costPricePaise,
          physicalStock: 0,
          onlineAllocation: 0,
          safetyBuffer: v.safetyBuffer,
          reservedStock: 0,
          lowStockThreshold: v.lowStockThreshold,
          inStock: false,
          isArchived: false,
          createdAt: now,
          updatedAt: now,
        });
      }
      return created.id;
    });

    await recordAuditLog({
      actor,
      action: "product.duplicated",
      entityType: "product",
      entityId: copyId,
      beforeData: { sourceProductId: src.id, sourceSlug: src.slug },
      afterData: { slug: copySlug, status: "draft" },
    });

    const dto = await adminDb.products.getById(copyId, {
      canViewCost: perms.canViewCostAndProfit,
    });
    if (!dto) throw new ProductAdminError(500, "Duplicated product not found.");
    return dto;
  }

  const nextStatus =
    action === "archive"
      ? "archived"
      : action === "publish"
      ? "published"
      : "draft";

  if (nextStatus === "published") {
    assertTaxConfirmedForPublish({
      hsnCode: src.hsnCode,
      gstRateBps: src.gstRateBps,
      specs: src.specs,
      productLabel: src.name,
    });
    const validVariant = srcVariants.some((v) => !v.isArchived && v.pricePaise > 0);
    if (!validVariant) {
      throw new ProductAdminError(
        400,
        "Cannot publish a product without an active positively priced variant."
      );
    }
  }

  await db
    .update(schema.products)
    .set({ status: nextStatus, updatedAt: now })
    .where(eq(schema.products.id, id));

  await recordAuditLog({
    actor,
    action: `product.${action}`,
    entityType: "product",
    entityId: id,
    beforeData: { status: src.status },
    afterData: { status: nextStatus, reason: reason ?? null },
  });

  revalidateStorefrontCatalogue([src.slug], [slugifyName(src.brand)]);

  const dto = await adminDb.products.getById(id, {
    canViewCost: perms.canViewCostAndProfit,
  });
  if (!dto) throw new ProductAdminError(404, "Product not found.");
  return dto;
}

export async function deleteAdminProductSafely(
  actor: User,
  id: string
): Promise<{ deleted: true; slug: string }> {
  const perms = ROLE_PERMISSIONS[actor.role];
  if (!perms.canManageProducts) {
    throw new ProductAdminError(403, "Forbidden: lacks permission to manage products.");
  }
  if (!UUID_RE.test(id)) {
    throw new ProductAdminError(404, "Product not found.");
  }

  const db = getDb();
  const [src] = await db
    .select({
      id: schema.products.id,
      slug: schema.products.slug,
      name: schema.products.name,
      brand: schema.products.brand,
    })
    .from(schema.products)
    .where(eq(schema.products.id, id))
    .limit(1);
  if (!src) {
    throw new ProductAdminError(404, "Product not found.");
  }

  const variants = await db
    .select({ id: schema.productVariants.id })
    .from(schema.productVariants)
    .where(eq(schema.productVariants.productId, id));

  if (variants.length > 0) {
    const varIds = variants.map((v) => v.id);
    const [orderRef] = await db
      .select({ id: schema.orderItems.id })
      .from(schema.orderItems)
      .where(inArray(schema.orderItems.variantId, varIds))
      .limit(1);

    if (orderRef) {
      throw new ProductAdminError(
        409,
        "Cannot delete product referenced by existing orders. Archive the product instead."
      );
    }
  }

  await db.delete(schema.products).where(eq(schema.products.id, id));

  await recordAuditLog({
    actor,
    action: "product.deleted",
    entityType: "product",
    entityId: id,
    beforeData: { slug: src.slug, name: src.name },
  });

  revalidateStorefrontCatalogue([src.slug], [slugifyName(src.brand)]);
  return { deleted: true, slug: src.slug };
}

export async function bulkUpdateAdminProducts(
  actor: User,
  input: BulkProductUpdateInput
): Promise<{ updatedCount: number }> {
  const perms = ROLE_PERMISSIONS[actor.role];
  if (!perms.canManageProducts) {
    throw new ProductAdminError(403, "Forbidden: lacks permission to manage products.");
  }
  if (input.action === "price_percent" && !perms.canEditPrices) {
    throw new ProductAdminError(
      403,
      "Forbidden: insufficient permissions to edit prices."
    );
  }
  if (input.action === "stock_delta" && !perms.canAdjustStock) {
    throw new ProductAdminError(
      403,
      "Forbidden: insufficient permissions to adjust stock."
    );
  }
  if (input.action === "category") {
    if (typeof input.value !== "string" || !VALID_CATEGORIES.has(input.value)) {
      throw new ProductAdminError(400, "Invalid target category.");
    }
  }

  const validIds = input.productIds.filter((id) => UUID_RE.test(id));
  if (validIds.length === 0) {
    return { updatedCount: 0 };
  }

  const db = getDb();
  const actorUserId = UUID_RE.test(actor.id) ? actor.id : null;
  const now = new Date();
  const affectedSlugs: string[] = [];

  const updatedCount = await db.transaction(async (tx) => {
    const prods = await tx
      .select()
      .from(schema.products)
      .where(inArray(schema.products.id, validIds));

    if (prods.length === 0) return 0;

    for (const p of prods) {
      affectedSlugs.push(p.slug);
      if (input.action === "publish" || input.action === "draft" || input.action === "archive") {
        const nextStatus =
          input.action === "publish"
            ? "published"
            : input.action === "draft"
            ? "draft"
            : "archived";
        if (nextStatus === "published") {
          assertTaxConfirmedForPublish({
            hsnCode: p.hsnCode,
            gstRateBps: p.gstRateBps,
            specs: p.specs,
            productLabel: p.name,
          });
        }
        await tx
          .update(schema.products)
          .set({ status: nextStatus, updatedAt: now })
          .where(eq(schema.products.id, p.id));
      } else if (input.action === "category" && typeof input.value === "string") {
        await tx
          .update(schema.products)
          .set({ category: input.value, updatedAt: now })
          .where(eq(schema.products.id, p.id));
      } else if (input.action === "price_percent" && typeof input.value === "number") {
        if (!Number.isFinite(input.value) || input.value <= -99 || input.value > 500) {
          throw new ProductAdminError(400, "Price percentage must be between -99% and +500%.");
        }
        const factor = 1 + input.value / 100;
        const vars = await tx
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.productId, p.id));

        let minPrice = p.pricePaise;
        if (vars.length > 0) {
          const nextPrices: number[] = [];
          for (const v of vars) {
            const nextPrice = Math.max(100, Math.round(v.pricePaise * factor));
            const nextMrp =
              v.compareAtPricePaise !== null && v.compareAtPricePaise >= nextPrice
                ? v.compareAtPricePaise
                : v.compareAtPricePaise !== null
                ? nextPrice
                : null;
            await tx
              .update(schema.productVariants)
              .set({
                pricePaise: nextPrice,
                compareAtPricePaise: nextMrp,
                updatedAt: now,
              })
              .where(eq(schema.productVariants.id, v.id));
            if (!v.isArchived) nextPrices.push(nextPrice);
          }
          if (nextPrices.length > 0) minPrice = Math.min(...nextPrices);
        } else {
          minPrice = Math.max(100, Math.round(p.pricePaise * factor));
        }

        await tx
          .update(schema.products)
          .set({ pricePaise: minPrice, updatedAt: now })
          .where(eq(schema.products.id, p.id));
      } else if (input.action === "stock_delta" && typeof input.value === "number") {
        const delta = Math.trunc(input.value);
        const vars = await tx
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.productId, p.id));
        for (const v of vars) {
          if (v.isArchived) continue;
          const nextQty = v.onlineAllocation + delta;
          if (nextQty < 0) {
            throw new ProductAdminError(
              400,
              `Bulk stock delta (${delta}) would make SKU "${v.sku}" negative.`
            );
          }
          try {
            await syncVariantStockFromProductTx(tx, {
              variant: v,
              nextOnlineQty: nextQty,
              isArchived: v.isArchived,
              actorUserId,
              referenceId: p.slug,
              note: `Bulk adjustment: ${input.reason.trim()}`,
              reason: "admin_adjustment",
            });
          } catch (err) {
            rethrowInventoryAsProductError(err);
          }
        }
        await tx
          .update(schema.products)
          .set({ updatedAt: now })
          .where(eq(schema.products.id, p.id));
      }
    }

    return prods.length;
  });

  await recordAuditLog({
    actor,
    action: "product.bulk_updated",
    entityType: "product",
    entityId: `${updatedCount} products`,
    afterData: {
      bulkAction: input.action,
      value: input.value ?? null,
      reason: input.reason.trim(),
      productIds: validIds,
    },
  });

  revalidateStorefrontCatalogue(affectedSlugs);
  return { updatedCount };
}

export interface ImportProductsOptions {
  dryRun?: boolean;
  defaultSafetyBuffer?: number;
  defaultLowStockThreshold?: number;
  /**
   * When false, newly imported variants preserve physicalStock while setting
   * onlineAllocation = 0 (unless a row explicitly specifies onlineAllocation).
   */
  allocateOnlineStock?: boolean;
}

function resolveImportedOnlineAllocation(
  row: ImportNormalizedRow,
  options: ImportProductsOptions
): number {
  if (row.onlineAllocation !== undefined) {
    return Math.min(Math.max(0, row.onlineAllocation), row.stockQty);
  }
  if (options.allocateOnlineStock === false) {
    return 0;
  }
  return row.stockQty;
}

export interface ImportProductsResult {
  createdCount: number;
  updatedCount: number;
  createdVariantsCount: number;
  updatedVariantsCount: number;
  dryRun: boolean;
  brandsToCreate: string[];
  warnings: string[];
  conflicts: string[];
}

function mergeImportedSpecs(
  lead: ImportNormalizedRow,
  existing?: ProductSpecsJson | null
): ProductSpecsJson {
  const incoming = lead.specs;
  const base: ProductSpecsJson = {
    weight: incoming?.weight ?? existing?.weight ?? "",
    balance: incoming?.balance ?? existing?.balance ?? "",
    flex: incoming?.flex ?? existing?.flex ?? "",
    level: incoming?.level ?? existing?.level ?? "",
  };
  if (existing) {
    Object.assign(base, existing, {
      weight: incoming?.weight ?? existing.weight ?? "",
      balance: incoming?.balance ?? existing.balance ?? "",
      flex: incoming?.flex ?? existing.flex ?? "",
      level: incoming?.level ?? existing.level ?? "",
    });
  }
  if (incoming) {
    for (const [k, v] of Object.entries(incoming)) {
      if (k === "internalMeta") continue;
      if (v !== undefined && v !== null && v !== "") {
        if (k === "attributes" && typeof v === "object") {
          base.attributes = { ...(existing?.attributes ?? {}), ...(v as Record<string, string>) };
        } else {
          (base as unknown as Record<string, unknown>)[k] = v;
        }
      }
    }
  }
  if (lead.internalMeta && Object.keys(lead.internalMeta).length > 0) {
    base.internalMeta = {
      ...(existing?.internalMeta ?? {}),
      ...lead.internalMeta,
    };
  }
  if (lead.externalRef) {
    base.externalRef = lead.externalRef;
  }
  return base;
}

export async function importAdminProductRows(
  actor: User,
  rows: ImportNormalizedRow[],
  options: ImportProductsOptions = {}
): Promise<ImportProductsResult> {
  const perms = ROLE_PERMISSIONS[actor.role];
  if (!perms.canManageProducts) {
    throw new ProductAdminError(403, "Forbidden: lacks permission to manage products.");
  }
  if (!perms.canEditPrices) {
    throw new ProductAdminError(403, "Forbidden: CSV import requires price editing permission.");
  }

  const dryRun = Boolean(options.dryRun);
  const defaultSafetyBuffer = options.defaultSafetyBuffer ?? 1;
  const defaultLowStockThreshold = options.defaultLowStockThreshold ?? 3;
  const canViewCost = perms.canViewCostAndProfit;

  const seenSkus = new Set<string>();
  for (const row of rows) {
    const skuKey = row.sku.trim().toUpperCase();
    if (seenSkus.has(skuKey)) {
      throw new ProductAdminError(409, `Duplicate SKU "${row.sku}" in import rows.`);
    }
    seenSkus.add(skuKey);
    if (
      row.compareAtPriceRs !== undefined &&
      row.compareAtPriceRs !== null &&
      row.compareAtPriceRs < row.priceRs
    ) {
      throw new ProductAdminError(
        400,
        `MRP (compare-at price) for SKU "${row.sku}" cannot be less than selling price.`
      );
    }
  }

  const warnings: string[] = [];
  const conflicts: string[] = [];

  for (const row of rows) {
    const buf = row.safetyBuffer ?? defaultSafetyBuffer;
    const onlineAlloc = resolveImportedOnlineAllocation(row, options);
    if (onlineAlloc > 0 && row.stockQty === 1 && buf >= 1) {
      warnings.push(
        `SKU "${row.sku}": stockQty=1 with safetyBuffer=${buf} will display as out of stock online (availableOnline=0).`
      );
    } else if (onlineAlloc > 0 && row.stockQty === 1 && buf === 0) {
      warnings.push(
        `SKU "${row.sku}": single-unit SKU allocated online (safetyBuffer=0) requires explicit owner approval for real inventory.`
      );
    }
    const rowHasTax =
      Boolean(row.hsnCode?.trim()) && row.gstRatePercent !== undefined;
    if (!rowHasTax || row.taxConfirmed === false) {
      if (row.status === "published") {
        throw new ProductAdminError(
          400,
          `Cannot publish SKU "${row.sku}": HSN and GST tax details are missing or unconfirmed. Import as draft first.`
        );
      }
      warnings.push(
        `SKU "${row.sku}": tax details missing/unconfirmed — forced to draft and blocked from publishing until confirmed.`
      );
    }
  }

  // Group rows by explicit parentKey / slug when supplied, otherwise product identity
  const groups = new Map<string, ImportNormalizedRow[]>();
  for (const r of rows) {
    const key = r.parentKey?.trim()
      ? `parent::${r.parentKey.trim().toLowerCase()}`
      : r.slug?.trim()
      ? `slug::${slugifyName(r.slug)}`
      : `${r.productName.trim().toLowerCase()}::${r.brand.trim().toLowerCase()}::${r.category}`;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }

  const db = getDb();

  // Check brand taxonomy additions up front
  const existingBrands = await db
    .select({ name: schema.catalogBrands.name, slug: schema.catalogBrands.slug })
    .from(schema.catalogBrands);
  const existingBrandNames = new Set(existingBrands.map((b) => b.name.toLowerCase()));
  const existingBrandSlugs = new Set(existingBrands.map((b) => b.slug.toLowerCase()));
  const brandsToCreateMap = new Map<string, string>();
  for (const r of rows) {
    const trimmed = r.brand.trim();
    const bSlug = slugifyName(trimmed);
    if (!existingBrandNames.has(trimmed.toLowerCase()) && !existingBrandSlugs.has(bSlug)) {
      brandsToCreateMap.set(bSlug, trimmed);
    }
  }
  const brandsToCreate = Array.from(brandsToCreateMap.values());

  if (dryRun) {
    let createdCount = 0;
    let updatedCount = 0;
    let createdVariantsCount = 0;
    let updatedVariantsCount = 0;

    for (const groupRows of groups.values()) {
      const lead = groupRows[0];
      const skus = groupRows.map((g) => g.sku.trim());
      const existingVars = await db
        .select()
        .from(schema.productVariants)
        .where(inArray(schema.productVariants.sku, skus));
      const distinctProductIds = new Set(existingVars.map((v) => v.productId));

      if (distinctProductIds.size > 1) {
        conflicts.push(
          `Group "${lead.productName}" references SKUs belonging to ${distinctProductIds.size} different products.`
        );
        continue;
      }

      if (existingVars.length > 0) {
        updatedCount += 1;
        updatedVariantsCount += existingVars.length;
        createdVariantsCount += groupRows.length - existingVars.length;
      } else {
        createdCount += 1;
        createdVariantsCount += groupRows.length;
        if (lead.slug?.trim()) {
          const desiredSlug = slugifyName(lead.slug);
          const [slugTaken] = await db
            .select({ id: schema.products.id })
            .from(schema.products)
            .where(eq(schema.products.slug, desiredSlug))
            .limit(1);
          if (slugTaken) {
            warnings.push(
              `Slug "${desiredSlug}" for "${lead.productName}" already exists; a suffixed slug would be generated on commit.`
            );
          }
        }
      }
    }

    return {
      createdCount,
      updatedCount,
      createdVariantsCount,
      updatedVariantsCount,
      dryRun: true,
      brandsToCreate,
      warnings,
      conflicts,
    };
  }

  const actorUserId = UUID_RE.test(actor.id) ? actor.id : null;
  const now = new Date();
  const touchedSlugs: string[] = [];
  const touchedBrandSlugs = new Set<string>();

  const counts = await db.transaction(async (tx) => {
    let createdCount = 0;
    let updatedCount = 0;
    let createdVariantsCount = 0;
    let updatedVariantsCount = 0;

    // Ensure referenced brands exist in catalog_brands
    for (const [bSlug, bName] of brandsToCreateMap.entries()) {
      await tx
        .insert(schema.catalogBrands)
        .values({
          slug: bSlug,
          name: bName,
          displayOrder: 99,
          isVisible: true,
          isArchived: false,
          updatedAt: now,
        })
        .onConflictDoNothing();
    }

    for (const groupRows of groups.values()) {
      const lead = groupRows[0];
      const skus = groupRows.map((g) => g.sku.trim());
      const existingVars = await tx
        .select()
        .from(schema.productVariants)
        .where(inArray(schema.productVariants.sku, skus));

      const existingBySku = new Map(existingVars.map((v) => [v.sku, v]));
      const distinctProductIds = new Set(existingVars.map((v) => v.productId));

      if (distinctProductIds.size > 1) {
        throw new ProductAdminError(
          409,
          `SKUs in group "${lead.productName}" belong to multiple different existing products.`
        );
      }

      if (existingVars.length > 0) {
        const targetProductId = existingVars[0].productId;
        const [targetProduct] = await tx
          .select()
          .from(schema.products)
          .where(eq(schema.products.id, targetProductId))
          .limit(1);

        if (!targetProduct) {
          throw new ProductAdminError(404, "Target product for SKU update was not found.");
        }
        touchedSlugs.push(targetProduct.slug);
        touchedBrandSlugs.add(slugifyName(targetProduct.brand));

        for (const r of groupRows) {
          const ev = existingBySku.get(r.sku.trim());
          const pricePaise = rupeesToPaise(r.priceRs);
          const compareAtPricePaise =
            r.compareAtPriceRs !== undefined
              ? r.compareAtPriceRs === null
                ? null
                : rupeesToPaise(r.compareAtPriceRs)
              : undefined;
          const costPaise =
            canViewCost && r.costPriceRs !== undefined
              ? rupeesToPaise(r.costPriceRs)
              : undefined;
          const colourName = r.colour?.trim() || "Standard";
          const sizeLabel = r.sizeOrSpec?.trim() || "Standard";

          if (ev) {
            const desiredOnline = resolveImportedOnlineAllocation(r, options);
            const nextSafetyBuffer = r.safetyBuffer ?? ev.safetyBuffer;
            const explicitAllocationMode =
              options.allocateOnlineStock === false || r.onlineAllocation !== undefined;

            await tx
              .update(schema.productVariants)
              .set({
                pricePaise,
                ...(compareAtPricePaise !== undefined ? { compareAtPricePaise } : {}),
                ...(costPaise !== undefined ? { costPricePaise: costPaise } : {}),
                ...(r.barcode?.trim() ? { barcode: r.barcode.trim() } : {}),
                ...(r.colour?.trim() ? { colourName } : {}),
                ...(r.colourHex ? { colourHex: r.colourHex } : {}),
                ...(r.sizeOrSpec?.trim() ? { sizeLabel } : {}),
                ...(r.colour?.trim() || r.sizeOrSpec?.trim()
                  ? { title: `${r.colour?.trim() || ev.colourName} · ${r.sizeOrSpec?.trim() || ev.sizeLabel}` }
                  : {}),
                ...(r.safetyBuffer !== undefined ? { safetyBuffer: r.safetyBuffer } : {}),
                ...(r.lowStockThreshold !== undefined
                  ? { lowStockThreshold: r.lowStockThreshold }
                  : {}),
                updatedAt: now,
              })
              .where(eq(schema.productVariants.id, ev.id));

            if (explicitAllocationMode) {
              if (desiredOnline < ev.reservedStock) {
                throw new ProductAdminError(
                  409,
                  `Cannot set online allocation for SKU "${ev.sku}" to ${desiredOnline} while ${ev.reservedStock} unit(s) are reserved.`
                );
              }
              const nextPhysical = Math.max(r.stockQty, desiredOnline);
              const nextAvailable = computeAvailableOnline({
                onlineAllocation: desiredOnline,
                reservedStock: ev.reservedStock,
                safetyBuffer: nextSafetyBuffer,
              });
              await tx
                .update(schema.productVariants)
                .set({
                  physicalStock: nextPhysical,
                  onlineAllocation: desiredOnline,
                  inStock: !ev.isArchived && nextAvailable > 0,
                  updatedAt: now,
                })
                .where(eq(schema.productVariants.id, ev.id));

              if (nextPhysical !== ev.physicalStock) {
                await seedVariantInitialStockTx(tx, {
                  variantId: ev.id,
                  initialQty: Math.abs(nextPhysical - ev.physicalStock),
                  actorUserId,
                  referenceId: targetProductId,
                  fieldAffected: "physical_stock",
                  note: `Catalogue import physical stock sync (${r.sku.trim()}: ${ev.physicalStock} -> ${nextPhysical})`,
                });
              }
            } else {
              try {
                await syncVariantStockFromProductTx(tx, {
                  variant: {
                    ...ev,
                    safetyBuffer: nextSafetyBuffer,
                  },
                  nextOnlineQty: desiredOnline,
                  isArchived: ev.isArchived,
                  actorUserId,
                  referenceId: targetProductId,
                  note: `Catalogue import stock update (${r.sku.trim()})`,
                  reason: "stock_received",
                });
              } catch (err) {
                rethrowInventoryAsProductError(err);
              }
            }
            updatedVariantsCount += 1;
          } else {
            const safetyBuffer = r.safetyBuffer ?? defaultSafetyBuffer;
            const lowStockThreshold = r.lowStockThreshold ?? defaultLowStockThreshold;
            const desiredOnline = resolveImportedOnlineAllocation(r, options);
            const avail = computeAvailableOnline({
              onlineAllocation: desiredOnline,
              reservedStock: 0,
              safetyBuffer,
            });
            const [createdVar] = await tx
              .insert(schema.productVariants)
              .values({
                productId: targetProductId,
                sku: r.sku.trim(),
                barcode: r.barcode?.trim() || null,
                billingCode: r.sku.trim(),
                title: `${colourName} · ${sizeLabel}`,
                colourName,
                colourHex: r.colourHex ?? "#161B19",
                sizeLabel,
                pricePaise,
                compareAtPricePaise: compareAtPricePaise ?? null,
                costPricePaise: costPaise ?? 0,
                physicalStock: r.stockQty,
                onlineAllocation: desiredOnline,
                safetyBuffer,
                reservedStock: 0,
                lowStockThreshold,
                inStock: avail > 0,
                isArchived: false,
                createdAt: now,
                updatedAt: now,
              })
              .returning({ id: schema.productVariants.id });

            await seedVariantInitialStockTx(tx, {
              variantId: createdVar.id,
              initialQty: r.stockQty,
              actorUserId,
              referenceId: targetProduct.slug,
              fieldAffected: desiredOnline > 0 ? "online_allocation" : "physical_stock",
              note: `Catalogue import variant added (${r.sku.trim()})`,
            });
            createdVariantsCount += 1;
          }
        }

        // Refresh parent metadata & min price without overwriting existing fields with blanks
        const allProductVars = await tx
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.productId, targetProductId));
        const activeVars = allProductVars.filter((v) => !v.isArchived);
        const pricePool = activeVars.length > 0 ? activeVars : allProductVars;
        const nextMinPrice = Math.min(...pricePool.map((v) => v.pricePaise));
        const nextSpecs = mergeImportedSpecs(lead, targetProduct.specs);
        const leadHasTax =
          Boolean(lead.hsnCode?.trim()) && lead.gstRatePercent !== undefined;
        if (lead.taxConfirmed === false || !leadHasTax) {
          nextSpecs.taxConfirmed =
            lead.taxConfirmed === false
              ? false
              : VALID_HSN_RE.test(targetProduct.hsnCode) &&
                ALLOWED_GST_BPS.has(targetProduct.gstRateBps) &&
                targetProduct.specs?.taxConfirmed !== false
              ? targetProduct.specs?.taxConfirmed
              : false;
        } else if (lead.taxConfirmed === true) {
          nextSpecs.taxConfirmed = true;
        }

        await tx
          .update(schema.products)
          .set({
            series: lead.series?.trim() || targetProduct.series,
            subcategory:
              lead.subcategory !== undefined
                ? lead.subcategory.trim()
                : targetProduct.subcategory,
            description:
              lead.description !== undefined
                ? lead.description.trim()
                : targetProduct.description,
            highlights:
              lead.highlights !== undefined
                ? lead.highlights
                : targetProduct.highlights,
            images:
              lead.images !== undefined && lead.images.length > 0
                ? Array.from(new Set(lead.images)).slice(0, 10)
                : targetProduct.images,
            specs: nextSpecs,
            hsnCode: lead.hsnCode?.trim() || targetProduct.hsnCode,
            gstRateBps:
              lead.gstRatePercent !== undefined
                ? Math.round(lead.gstRatePercent * 100)
                : targetProduct.gstRateBps,
            pricePaise: nextMinPrice,
            seoTitle:
              lead.seoTitle !== undefined
                ? lead.seoTitle.trim() || null
                : targetProduct.seoTitle,
            seoDescription:
              lead.seoDescription !== undefined
                ? lead.seoDescription.trim() || null
                : targetProduct.seoDescription,
            updatedAt: now,
          })
          .where(eq(schema.products.id, targetProductId));

        updatedCount += 1;
        continue;
      }

      let baseSlug = lead.slug?.trim()
        ? slugifyName(lead.slug)
        : slugifyName(lead.productName);
      const [slugTaken] = await tx
        .select({ id: schema.products.id })
        .from(schema.products)
        .where(eq(schema.products.slug, baseSlug))
        .limit(1);
      if (slugTaken) {
        baseSlug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
      }
      touchedSlugs.push(baseSlug);
      touchedBrandSlugs.add(slugifyName(lead.brand));

      const minPricePaise = Math.min(
        ...groupRows.map((g) => rupeesToPaise(g.priceRs))
      );
      const firstCompareAt = groupRows.find(
        (g) => g.compareAtPriceRs != null && g.compareAtPriceRs > g.priceRs
      )?.compareAtPriceRs;
      const leadHasTax =
        Boolean(lead.hsnCode?.trim()) && lead.gstRatePercent !== undefined;
      const createdSpecs = mergeImportedSpecs(lead, null);
      if (!leadHasTax || lead.taxConfirmed === false) {
        createdSpecs.taxConfirmed = false;
      } else if (lead.taxConfirmed === true) {
        createdSpecs.taxConfirmed = true;
      }
      const createdStatus =
        leadHasTax && lead.taxConfirmed !== false
          ? lead.status ?? "draft"
          : "draft";

      const [createdProd] = await tx
        .insert(schema.products)
        .values({
          slug: baseSlug,
          name: lead.productName.trim(),
          brand: lead.brand.trim(),
          series: lead.series?.trim() ?? "",
          category: lead.category,
          subcategory: lead.subcategory?.trim() ?? "",
          description: lead.description?.trim() ?? "",
          highlights: lead.highlights ?? [],
          pricePaise: minPricePaise,
          compareAtPricePaise:
            firstCompareAt != null ? rupeesToPaise(firstCompareAt) : null,
          hsnCode: lead.hsnCode?.trim() ?? "",
          gstRateBps:
            lead.gstRatePercent !== undefined
              ? Math.round(lead.gstRatePercent * 100)
              : 0,
          theme: "light",
          badges: [],
          specs: createdSpecs,
          images: lead.images ? Array.from(new Set(lead.images)).slice(0, 10) : [],
          seoTitle: lead.seoTitle?.trim() || null,
          seoDescription: lead.seoDescription?.trim() || null,
          status: createdStatus,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.products.id });

      for (const r of groupRows) {
        const pricePaise = rupeesToPaise(r.priceRs);
        const compareAtPricePaise =
          r.compareAtPriceRs != null ? rupeesToPaise(r.compareAtPriceRs) : null;
        const costPaise =
          canViewCost && r.costPriceRs !== undefined
            ? rupeesToPaise(r.costPriceRs)
            : 0;
        const colourName = r.colour?.trim() || "Standard";
        const sizeLabel = r.sizeOrSpec?.trim() || "Standard";
        const safetyBuffer = r.safetyBuffer ?? defaultSafetyBuffer;
        const lowStockThreshold = r.lowStockThreshold ?? defaultLowStockThreshold;
        const desiredOnline = resolveImportedOnlineAllocation(r, options);
        const avail = computeAvailableOnline({
          onlineAllocation: desiredOnline,
          reservedStock: 0,
          safetyBuffer,
        });
        const [createdVar] = await tx
          .insert(schema.productVariants)
          .values({
            productId: createdProd.id,
            sku: r.sku.trim(),
            barcode: r.barcode?.trim() || null,
            billingCode: r.sku.trim(),
            title: `${colourName} · ${sizeLabel}`,
            colourName,
            colourHex: r.colourHex ?? "#161B19",
            sizeLabel,
            pricePaise,
            compareAtPricePaise,
            costPricePaise: costPaise,
            physicalStock: r.stockQty,
            onlineAllocation: desiredOnline,
            safetyBuffer,
            reservedStock: 0,
            lowStockThreshold,
            inStock: avail > 0,
            isArchived: false,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: schema.productVariants.id });

        await seedVariantInitialStockTx(tx, {
          variantId: createdVar.id,
          initialQty: r.stockQty,
          actorUserId,
          referenceId: baseSlug,
          fieldAffected: desiredOnline > 0 ? "online_allocation" : "physical_stock",
          note: `Catalogue import (${r.sku.trim()})`,
        });
        createdVariantsCount += 1;
      }
      createdCount += 1;
    }

    return {
      createdCount,
      updatedCount,
      createdVariantsCount,
      updatedVariantsCount,
    };
  });

  await recordAuditLog({
    actor,
    action: "product.csv_imported",
    entityType: "product",
    entityId: `${rows.length} rows`,
    afterData: {
      ...counts,
      brandsToCreate,
      warningsCount: warnings.length,
    },
  });

  revalidateStorefrontCatalogue(touchedSlugs, Array.from(touchedBrandSlugs));
  return {
    ...counts,
    dryRun: false,
    brandsToCreate,
    warnings,
    conflicts,
  };
}
