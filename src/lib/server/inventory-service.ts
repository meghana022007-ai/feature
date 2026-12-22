import { and, asc, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { recordAuditLog } from "@/lib/audit";
import type { AuthUser } from "@/lib/auth";
import type {
  InventoryAdjustmentInput,
  InventoryAlertItem,
  InventorySummary,
  PaginatedQuery,
  PaginatedResult,
  StockMovement,
  Variant,
  VariantWithProduct,
} from "@/lib/api/types";
import { queueNotification } from "@/lib/notifications";
import { isDevPreviewBuyableEnabled } from "@/lib/server/catalog-preview";
import {
  assertStockInvariants,
  computeAvailableOnline,
  computeRecommendedReorderQty,
  computeStockHealth,
  InventoryServiceError,
} from "./inventory-math";
import { recordOrderEventTx } from "./order-events";
import { revalidateStorefrontCatalogue } from "./storefront-revalidate";

type AppDb = ReturnType<typeof getDb>;
export type DbExecutor = AppDb | Parameters<Parameters<AppDb["transaction"]>[0]>[0];
export type StockMovementReasonDb =
  (typeof schema.stockMovementReasonEnum.enumValues)[number];

export interface AdjustmentTargetItem {
  variantId: string;
  mode: InventoryAdjustmentInput["mode"];
  quantity: number;
  target?: InventoryAdjustmentInput["target"];
}

export interface VariantConfigUpdateInput {
  variantId: string;
  physicalStock?: number;
  onlineAllocation?: number;
  safetyBuffer?: number;
  lowStockThreshold?: number;
  reason?: InventoryAdjustmentInput["reason"] | "allocation_change" | "safety_buffer_change";
  note: string;
}

export interface ReservationItemInput {
  variantId: string;
  quantity: number;
}

export interface ReserveStockOptions {
  referenceKey: string;
  orderId?: string | null;
  ttlMinutes?: number;
  expiresAt?: Date;
  actorUserId?: string | null;
  note?: string;
}

export interface ReservationResult {
  deduplicated: boolean;
  referenceKey: string;
  expiresAt: Date;
  reservations: Array<typeof schema.stockReservations.$inferSelect>;
}

function getDbTxRunner(externalTx?: DbExecutor) {
  return async <T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> => {
    if (externalTx) {
      return fn(externalTx);
    }
    const db = getDb();
    return db.transaction(async (tx) => fn(tx));
  };
}

function mapVariantRowToDto(
  v: typeof schema.productVariants.$inferSelect,
  canViewCost: boolean
): Variant {
  return {
    id: v.id,
    productId: v.productId,
    sku: v.sku,
    barcode: v.barcode ?? "",
    optionSummary: v.title,
    colour: v.colourName,
    sizeOrSpec: v.sizeLabel,
    pricePaise: v.pricePaise,
    compareAtPricePaise: v.compareAtPricePaise ?? null,
    costPricePaise: canViewCost ? v.costPricePaise : 0,
    stockQty: v.onlineAllocation,
    physicalStock: v.physicalStock,
    onlineAllocation: v.onlineAllocation,
    safetyBuffer: v.safetyBuffer,
    reservedQty: v.reservedStock,
    lowStockThreshold: v.lowStockThreshold,
    isArchived: v.isArchived,
  };
}

function buildVariantWithProductDto(
  v: typeof schema.productVariants.$inferSelect,
  p: typeof schema.products.$inferSelect,
  canViewCost: boolean
): VariantWithProduct {
  const availableQty = computeAvailableOnline(v);
  const stockHealth = computeStockHealth(availableQty, v.lowStockThreshold);
  return {
    variant: mapVariantRowToDto(v, canViewCost),
    productId: p.id,
    productName: p.name,
    brand: p.brand,
    category: p.category,
    hsnCode: p.hsnCode,
    gstRateBps: p.gstRateBps,
    availableQty,
    stockHealth,
    productStatus: p.status,
    imageUrl: Array.isArray(p.images) && p.images.length > 0 ? p.images[0] : undefined,
    recommendedReorderQty: computeRecommendedReorderQty({
      availableOnline: availableQty,
      physicalStock: v.physicalStock,
      lowStockThreshold: v.lowStockThreshold,
    }),
    updatedAt: v.updatedAt.toISOString(),
  };
}

export async function recordStockMovementTx(
  tx: DbExecutor,
  params: {
    variantId: string;
    delta: number;
    previousQty: number;
    newQty: number;
    fieldAffected:
      | "physical_stock"
      | "online_allocation"
      | "reserved_stock"
      | "safety_buffer"
      | "low_stock_threshold"
      | "available_online";
    reason: StockMovementReasonDb;
    referenceId?: string | null;
    actorUserId?: string | null;
    note?: string | null;
  }
): Promise<void> {
  await tx.insert(schema.stockMovements).values({
    variantId: params.variantId,
    delta: params.delta,
    previousQty: params.previousQty,
    newQty: params.newQty,
    fieldAffected: params.fieldAffected,
    reason: params.reason,
    referenceId: params.referenceId ?? null,
    actorUserId: params.actorUserId ?? null,
    note: params.note ?? null,
  });
}

function applyMode(
  current: number,
  mode: "add" | "remove" | "set",
  quantity: number
): number {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "Quantity must be a non-negative integer.",
      400
    );
  }
  if (mode === "add") return current + quantity;
  if (mode === "remove") return current - quantity;
  return quantity;
}

export async function getInventorySummaryAndAlerts(): Promise<{
  summary: InventorySummary;
  alerts: InventoryAlertItem[];
}> {
  const db = getDb();
  const rows = await db
    .select({
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.productVariants)
    .innerJoin(
      schema.products,
      eq(schema.productVariants.productId, schema.products.id)
    );

  const summary: InventorySummary = {
    totalSkus: 0,
    totalPhysical: 0,
    totalOnlineAllocation: 0,
    totalReserved: 0,
    totalAvailable: 0,
    healthyCount: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    mismatchCount: 0,
    archivedCount: 0,
  };

  const alerts: InventoryAlertItem[] = [];

  for (const { variant: v, product: p } of rows) {
    if (v.isArchived || p.status === "archived") {
      summary.archivedCount += 1;
      continue;
    }

    const availableQty = computeAvailableOnline(v);
    const stockHealth = computeStockHealth(availableQty, v.lowStockThreshold);

    summary.totalSkus += 1;
    summary.totalPhysical += v.physicalStock;
    summary.totalOnlineAllocation += v.onlineAllocation;
    summary.totalReserved += v.reservedStock;
    summary.totalAvailable += availableQty;

    if (v.onlineAllocation > v.physicalStock) {
      summary.mismatchCount += 1;
    }

    if (stockHealth === "out_of_stock") {
      summary.outOfStockCount += 1;
    } else if (stockHealth === "low_stock") {
      summary.lowStockCount += 1;
    } else {
      summary.healthyCount += 1;
    }

    if (stockHealth !== "in_stock") {
      alerts.push({
        variantId: v.id,
        productId: p.id,
        sku: v.sku,
        productName: p.name,
        brand: p.brand,
        optionSummary: v.title,
        physicalStock: v.physicalStock,
        onlineAllocation: v.onlineAllocation,
        reservedStock: v.reservedStock,
        safetyBuffer: v.safetyBuffer,
        availableQty,
        lowStockThreshold: v.lowStockThreshold,
        stockHealth,
        recommendedReorderQty: computeRecommendedReorderQty({
          availableOnline: availableQty,
          physicalStock: v.physicalStock,
          lowStockThreshold: v.lowStockThreshold,
        }),
      });
    }
  }

  alerts.sort((a, b) => {
    if (a.stockHealth !== b.stockHealth) {
      return a.stockHealth === "out_of_stock" ? -1 : 1;
    }
    if (a.availableQty !== b.availableQty) {
      return a.availableQty - b.availableQty;
    }
    return a.sku.localeCompare(b.sku);
  });

  return { summary, alerts };
}

export async function listInventoryVariants(
  query: PaginatedQuery,
  options: { canViewCost: boolean }
): Promise<PaginatedResult<VariantWithProduct> & { summary: InventorySummary }> {
  const db = getDb();
  const rows = await db
    .select({
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.productVariants)
    .innerJoin(
      schema.products,
      eq(schema.productVariants.productId, schema.products.id)
    )
    .orderBy(asc(schema.productVariants.sku));

  const includeArchived = query.filters?.includeArchived === "1";

  const summary: InventorySummary = {
    totalSkus: 0,
    totalPhysical: 0,
    totalOnlineAllocation: 0,
    totalReserved: 0,
    totalAvailable: 0,
    healthyCount: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    mismatchCount: 0,
    archivedCount: 0,
  };

  const activeItems: VariantWithProduct[] = [];

  for (const { variant: v, product: p } of rows) {
    const isArchivedRow = v.isArchived || p.status === "archived";
    if (isArchivedRow) {
      summary.archivedCount += 1;
      if (!includeArchived) continue;
    } else {
      const availableQty = computeAvailableOnline(v);
      const health = computeStockHealth(availableQty, v.lowStockThreshold);
      summary.totalSkus += 1;
      summary.totalPhysical += v.physicalStock;
      summary.totalOnlineAllocation += v.onlineAllocation;
      summary.totalReserved += v.reservedStock;
      summary.totalAvailable += availableQty;
      if (v.onlineAllocation > v.physicalStock) summary.mismatchCount += 1;
      if (health === "out_of_stock") summary.outOfStockCount += 1;
      else if (health === "low_stock") summary.lowStockCount += 1;
      else summary.healthyCount += 1;
    }

    activeItems.push(buildVariantWithProductDto(v, p, options.canViewCost));
  }

  let filtered = activeItems;

  const search = query.search?.trim().toLowerCase();
  if (search) {
    filtered = filtered.filter(
      (item) =>
        item.variant.sku.toLowerCase().includes(search) ||
        item.variant.barcode.toLowerCase().includes(search) ||
        item.productName.toLowerCase().includes(search) ||
        item.brand.toLowerCase().includes(search) ||
        item.variant.optionSummary.toLowerCase().includes(search)
    );
  }

  const healthFilter = query.filters?.stockHealth;
  if (healthFilter) {
    if (healthFilter === "mismatch") {
      filtered = filtered.filter(
        (item) =>
          (item.variant.onlineAllocation ?? item.variant.stockQty) >
          (item.variant.physicalStock ?? item.variant.stockQty)
      );
    } else {
      filtered = filtered.filter((item) => item.stockHealth === healthFilter);
    }
  }

  const categoryFilter = query.filters?.category;
  if (categoryFilter) {
    filtered = filtered.filter((item) => item.category === categoryFilter);
  }

  const brandFilter = query.filters?.brand;
  if (brandFilter) {
    filtered = filtered.filter(
      (item) => item.brand.toLowerCase() === brandFilter.toLowerCase()
    );
  }

  const [sortField, sortDirRaw] = (query.sort || "sku:asc").split(":");
  const dir = sortDirRaw === "desc" ? -1 : 1;

  filtered.sort((a, b) => {
    switch (sortField) {
      case "stockQty":
        return (a.variant.stockQty - b.variant.stockQty) * dir;
      case "physicalStock":
        return (
          ((a.variant.physicalStock ?? a.variant.stockQty) -
            (b.variant.physicalStock ?? b.variant.stockQty)) *
          dir
        );
      case "availableQty":
        return (a.availableQty - b.availableQty) * dir;
      case "reservedQty":
        return (a.variant.reservedQty - b.variant.reservedQty) * dir;
      case "productName":
        return a.productName.localeCompare(b.productName) * dir;
      case "updatedAt":
        return (a.updatedAt ?? "").localeCompare(b.updatedAt ?? "") * dir;
      case "sku":
      default:
        return a.variant.sku.localeCompare(b.variant.sku) * dir;
    }
  });

  const page = Math.max(1, query.page || 1);
  const pageSize = Math.min(100, Math.max(1, query.pageSize || 25));
  const total = filtered.length;
  const start = (page - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    total,
    nextCursor: start + pageSize < total ? page + 1 : null,
    summary,
  };
}

export async function listStockMovements(options?: {
  variantId?: string;
  reason?: string;
  limit?: number;
}): Promise<StockMovement[]> {
  const db = getDb();
  const limit = Math.min(250, Math.max(1, options?.limit ?? 120));

  const conditions = [];
  if (options?.variantId) {
    conditions.push(eq(schema.stockMovements.variantId, options.variantId));
  }
  if (
    options?.reason &&
    (schema.stockMovementReasonEnum.enumValues as readonly string[]).includes(
      options.reason
    )
  ) {
    conditions.push(
      eq(
        schema.stockMovements.reason,
        options.reason as StockMovementReasonDb
      )
    );
  }

  const rows = await db
    .select({
      movement: schema.stockMovements,
      sku: schema.productVariants.sku,
      productName: schema.products.name,
      actorName: schema.users.name,
    })
    .from(schema.stockMovements)
    .innerJoin(
      schema.productVariants,
      eq(schema.stockMovements.variantId, schema.productVariants.id)
    )
    .innerJoin(
      schema.products,
      eq(schema.productVariants.productId, schema.products.id)
    )
    .leftJoin(
      schema.users,
      eq(schema.stockMovements.actorUserId, schema.users.id)
    )
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.stockMovements.createdAt))
    .limit(limit);

  return rows.map((row) => ({
    id: row.movement.id,
    variantId: row.movement.variantId,
    sku: row.sku,
    productName: row.productName,
    delta: row.movement.delta,
    previousQty: row.movement.previousQty ?? undefined,
    newQty: row.movement.newQty ?? undefined,
    fieldAffected: row.movement.fieldAffected ?? undefined,
    reason: row.movement.reason,
    reference:
      row.movement.referenceId ?? row.movement.note ?? row.movement.reason,
    note: row.movement.note ?? undefined,
    actorName: row.actorName ?? "System",
    createdAt: row.movement.createdAt.toISOString(),
  }));
}

export async function applyVariantAdjustmentTx(
  tx: DbExecutor,
  params: AdjustmentTargetItem & {
    reason: StockMovementReasonDb;
    note: string;
    actor: Pick<AuthUser, "id" | "email" | "role">;
    referenceId?: string;
  }
): Promise<{
  item: VariantWithProduct;
  slug: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}> {
  const [row] = await tx
    .select({
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.productVariants)
    .innerJoin(
      schema.products,
      eq(schema.productVariants.productId, schema.products.id)
    )
    .where(eq(schema.productVariants.id, params.variantId))
    .limit(1);

  if (!row) {
    throw new InventoryServiceError("NOT_FOUND", "Variant not found.", 404);
  }

  const { variant: v, product: p } = row;
  if (v.isArchived || p.status === "archived") {
    throw new InventoryServiceError(
      "CONFLICT",
      `Archived SKU "${v.sku}" cannot accept stock adjustments.`,
      409
    );
  }

  const target = params.target ?? "both";
  let nextPhysical = v.physicalStock;
  let nextOnline = v.onlineAllocation;
  let nextSafety = v.safetyBuffer;
  let nextThreshold = v.lowStockThreshold;

  if (target === "both") {
    nextOnline = applyMode(v.onlineAllocation, params.mode, params.quantity);
    const deltaOnline = nextOnline - v.onlineAllocation;
    nextPhysical = v.physicalStock + deltaOnline;
  } else if (target === "online_allocation") {
    nextOnline = applyMode(v.onlineAllocation, params.mode, params.quantity);
  } else if (target === "physical_stock") {
    nextPhysical = applyMode(v.physicalStock, params.mode, params.quantity);
  } else if (target === "safety_buffer") {
    nextSafety = applyMode(v.safetyBuffer, params.mode, params.quantity);
  } else if (target === "low_stock_threshold") {
    nextThreshold = applyMode(
      v.lowStockThreshold,
      params.mode,
      params.quantity
    );
  }

  assertStockInvariants({
    physicalStock: nextPhysical,
    onlineAllocation: nextOnline,
    reservedStock: v.reservedStock,
    safetyBuffer: nextSafety,
    lowStockThreshold: nextThreshold,
  });

  const nextAvailable = computeAvailableOnline({
    onlineAllocation: nextOnline,
    reservedStock: v.reservedStock,
    safetyBuffer: nextSafety,
  });

  const now = new Date();
  const [updatedVariant] = await tx
    .update(schema.productVariants)
    .set({
      physicalStock: nextPhysical,
      onlineAllocation: nextOnline,
      safetyBuffer: nextSafety,
      lowStockThreshold: nextThreshold,
      inStock: nextAvailable > 0,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.productVariants.id, v.id),
        eq(schema.productVariants.reservedStock, v.reservedStock)
      )
    )
    .returning();

  if (!updatedVariant) {
    throw new InventoryServiceError(
      "CONFLICT",
      `Concurrent reservation modified SKU "${v.sku}"; please retry.`,
      409
    );
  }

  const refId = params.referenceId ?? `ADJ-${Date.now()}`;

  if (target === "both" || target === "online_allocation") {
    const delta = nextOnline - v.onlineAllocation;
    if (delta !== 0) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta,
        previousQty: v.onlineAllocation,
        newQty: nextOnline,
        fieldAffected: "online_allocation",
        reason: params.reason,
        referenceId: refId,
        actorUserId: params.actor.id,
        note: params.note,
      });
    }
  } else if (target === "physical_stock") {
    const delta = nextPhysical - v.physicalStock;
    if (delta !== 0) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta,
        previousQty: v.physicalStock,
        newQty: nextPhysical,
        fieldAffected: "physical_stock",
        reason: params.reason,
        referenceId: refId,
        actorUserId: params.actor.id,
        note: params.note,
      });
    }
  } else if (target === "safety_buffer") {
    const delta = nextSafety - v.safetyBuffer;
    if (delta !== 0) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta,
        previousQty: v.safetyBuffer,
        newQty: nextSafety,
        fieldAffected: "safety_buffer",
        reason: "safety_buffer_change",
        referenceId: refId,
        actorUserId: params.actor.id,
        note: params.note,
      });
    }
  } else if (target === "low_stock_threshold") {
    const delta = nextThreshold - v.lowStockThreshold;
    if (delta !== 0) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta,
        previousQty: v.lowStockThreshold,
        newQty: nextThreshold,
        fieldAffected: "low_stock_threshold",
        reason: params.reason,
        referenceId: refId,
        actorUserId: params.actor.id,
        note: params.note,
      });
    }
  }

  return {
    item: buildVariantWithProductDto(updatedVariant, p, true),
    slug: p.slug,
    before: {
      physicalStock: v.physicalStock,
      onlineAllocation: v.onlineAllocation,
      safetyBuffer: v.safetyBuffer,
      lowStockThreshold: v.lowStockThreshold,
      reservedStock: v.reservedStock,
    },
    after: {
      physicalStock: nextPhysical,
      onlineAllocation: nextOnline,
      safetyBuffer: nextSafety,
      lowStockThreshold: nextThreshold,
      reservedStock: updatedVariant.reservedStock,
    },
  };
}

export async function adjustVariantStock(
  actor: Pick<AuthUser, "id" | "email" | "role">,
  input: InventoryAdjustmentInput,
  options?: { canViewCost?: boolean }
): Promise<VariantWithProduct> {
  const note = input.note.trim();
  if (note.length < 2) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "A clear adjustment reason note is required.",
      400
    );
  }

  const result = await getDb().transaction((tx) =>
    applyVariantAdjustmentTx(tx, {
      ...input,
      note,
      actor,
    })
  );

  await recordAuditLog({
    actor,
    action: "inventory.adjusted",
    entityType: "product_variant",
    entityId: input.variantId,
    beforeData: result.before,
    afterData: {
      ...result.after,
      reason: input.reason,
      note,
      mode: input.mode,
      target: input.target ?? "both",
    },
  });

  revalidateStorefrontCatalogue([result.slug]);

  if (!options?.canViewCost) {
    return {
      ...result.item,
      variant: { ...result.item.variant, costPricePaise: 0 },
    };
  }
  return result.item;
}

/**
 * Deducts physical stock for an in-store manual/POS bill while guaranteeing
 * online reserved stock cannot be consumed. Re-aligns onlineAllocation <= physicalStock.
 */
export async function consumePhysicalStockForPosTx(
  tx: DbExecutor,
  params: {
    variantId: string;
    quantity: number;
    referenceId: string;
    actor: Pick<AuthUser, "id" | "email" | "role">;
    note?: string;
  }
): Promise<{ slug: string; variant: typeof schema.productVariants.$inferSelect }> {
  if (!Number.isInteger(params.quantity) || params.quantity <= 0) {
    throw new InventoryServiceError("BAD_REQUEST", "POS quantity must be a positive integer.", 400);
  }

  const [row] = await tx
    .select({
      variant: schema.productVariants,
      product: schema.products,
    })
    .from(schema.productVariants)
    .innerJoin(
      schema.products,
      eq(schema.productVariants.productId, schema.products.id)
    )
    .where(eq(schema.productVariants.id, params.variantId))
    .limit(1);

  if (!row) {
    throw new InventoryServiceError("NOT_FOUND", "Variant not found.", 404);
  }

  const { variant: v, product: p } = row;
  if (v.isArchived || p.status === "archived") {
    throw new InventoryServiceError(
      "CONFLICT",
      `Archived SKU "${v.sku}" cannot be billed in POS.`,
      409
    );
  }

  const unreservedPhysical = Math.max(0, v.physicalStock - v.reservedStock);
  if (params.quantity > unreservedPhysical) {
    throw new InventoryServiceError(
      "CONFLICT",
      `Insufficient unreserved physical stock for SKU "${v.sku}": ${unreservedPhysical} sellable in store (${v.reservedStock} reserved for online orders).`,
      409
    );
  }

  const nextPhysical = v.physicalStock - params.quantity;
  const nextOnline = Math.min(v.onlineAllocation, nextPhysical);

  assertStockInvariants({
    physicalStock: nextPhysical,
    onlineAllocation: nextOnline,
    reservedStock: v.reservedStock,
    safetyBuffer: v.safetyBuffer,
    lowStockThreshold: v.lowStockThreshold,
  });

  const nextAvailable = computeAvailableOnline({
    onlineAllocation: nextOnline,
    reservedStock: v.reservedStock,
    safetyBuffer: v.safetyBuffer,
  });

  const now = new Date();
  const [updated] = await tx
    .update(schema.productVariants)
    .set({
      physicalStock: nextPhysical,
      onlineAllocation: nextOnline,
      inStock: nextAvailable > 0,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.productVariants.id, v.id),
        sql`${schema.productVariants.physicalStock} - ${params.quantity} >= ${schema.productVariants.reservedStock}`
      )
    )
    .returning();

  if (!updated) {
    throw new InventoryServiceError(
      "CONFLICT",
      `Concurrent online reservation blocked POS consumption for SKU "${v.sku}".`,
      409
    );
  }

  await recordStockMovementTx(tx, {
    variantId: v.id,
    delta: -params.quantity,
    previousQty: v.physicalStock,
    newQty: nextPhysical,
    fieldAffected: "physical_stock",
    reason: "billing_sync",
    referenceId: params.referenceId,
    actorUserId: params.actor.id,
    note: params.note ?? `In-store billing sale (${params.referenceId})`,
  });

  if (nextOnline !== v.onlineAllocation) {
    await recordStockMovementTx(tx, {
      variantId: v.id,
      delta: nextOnline - v.onlineAllocation,
      previousQty: v.onlineAllocation,
      newQty: nextOnline,
      fieldAffected: "online_allocation",
      reason: "allocation_change",
      referenceId: params.referenceId,
      actorUserId: params.actor.id,
      note: `Online allocation synced after in-store sale (${params.referenceId})`,
    });
  }

  return { slug: p.slug, variant: updated };
}

export async function updateVariantStockConfig(
  actor: Pick<AuthUser, "id" | "email" | "role">,
  input: VariantConfigUpdateInput,
  options?: { canViewCost?: boolean }
): Promise<VariantWithProduct> {
  const note = input.note.trim();
  if (note.length < 2) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "A reason note is required to update inventory configuration.",
      400
    );
  }

  const result = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .select({
        variant: schema.productVariants,
        product: schema.products,
      })
      .from(schema.productVariants)
      .innerJoin(
        schema.products,
        eq(schema.productVariants.productId, schema.products.id)
      )
      .where(eq(schema.productVariants.id, input.variantId))
      .limit(1);

    if (!row) {
      throw new InventoryServiceError("NOT_FOUND", "Variant not found.", 404);
    }

    const { variant: v, product: p } = row;
    if (v.isArchived || p.status === "archived") {
      throw new InventoryServiceError(
        "CONFLICT",
        `Archived SKU "${v.sku}" cannot accept stock configuration updates.`,
        409
      );
    }

    const nextPhysical = input.physicalStock ?? v.physicalStock;
    const nextOnline = input.onlineAllocation ?? v.onlineAllocation;
    const nextSafety = input.safetyBuffer ?? v.safetyBuffer;
    const nextThreshold = input.lowStockThreshold ?? v.lowStockThreshold;

    assertStockInvariants({
      physicalStock: nextPhysical,
      onlineAllocation: nextOnline,
      reservedStock: v.reservedStock,
      safetyBuffer: nextSafety,
      lowStockThreshold: nextThreshold,
    });

    const nextAvailable = computeAvailableOnline({
      onlineAllocation: nextOnline,
      reservedStock: v.reservedStock,
      safetyBuffer: nextSafety,
    });

    const [updated] = await tx
      .update(schema.productVariants)
      .set({
        physicalStock: nextPhysical,
        onlineAllocation: nextOnline,
        safetyBuffer: nextSafety,
        lowStockThreshold: nextThreshold,
        inStock: nextAvailable > 0,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.productVariants.id, v.id),
          eq(schema.productVariants.reservedStock, v.reservedStock)
        )
      )
      .returning();

    if (!updated) {
      throw new InventoryServiceError(
        "CONFLICT",
        `Concurrent reservation modified SKU "${v.sku}"; please retry.`,
        409
      );
    }

    const refId = `CFG-${Date.now()}`;
    if (nextPhysical !== v.physicalStock) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta: nextPhysical - v.physicalStock,
        previousQty: v.physicalStock,
        newQty: nextPhysical,
        fieldAffected: "physical_stock",
        reason: input.reason ?? "admin_adjustment",
        referenceId: refId,
        actorUserId: actor.id,
        note,
      });
    }
    if (nextOnline !== v.onlineAllocation) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta: nextOnline - v.onlineAllocation,
        previousQty: v.onlineAllocation,
        newQty: nextOnline,
        fieldAffected: "online_allocation",
        reason: input.reason ?? "allocation_change",
        referenceId: refId,
        actorUserId: actor.id,
        note,
      });
    }
    if (nextSafety !== v.safetyBuffer) {
      await recordStockMovementTx(tx, {
        variantId: v.id,
        delta: nextSafety - v.safetyBuffer,
        previousQty: v.safetyBuffer,
        newQty: nextSafety,
        fieldAffected: "safety_buffer",
        reason: "safety_buffer_change",
        referenceId: refId,
        actorUserId: actor.id,
        note,
      });
    }

    return {
      item: buildVariantWithProductDto(updated, p, Boolean(options?.canViewCost)),
      slug: p.slug,
      before: {
        physicalStock: v.physicalStock,
        onlineAllocation: v.onlineAllocation,
        safetyBuffer: v.safetyBuffer,
        lowStockThreshold: v.lowStockThreshold,
      },
      after: {
        physicalStock: nextPhysical,
        onlineAllocation: nextOnline,
        safetyBuffer: nextSafety,
        lowStockThreshold: nextThreshold,
      },
    };
  });

  await recordAuditLog({
    actor,
    action: "inventory.config_updated",
    entityType: "product_variant",
    entityId: input.variantId,
    beforeData: result.before,
    afterData: { ...result.after, note },
  });

  revalidateStorefrontCatalogue([result.slug]);
  return result.item;
}

export async function bulkAdjustStock(
  actor: Pick<AuthUser, "id" | "email" | "role">,
  input: {
    items: AdjustmentTargetItem[];
    reason: InventoryAdjustmentInput["reason"];
    note: string;
  }
): Promise<{ adjustedCount: number; updatedVariantIds: string[] }> {
  const note = input.note.trim();
  if (note.length < 2) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "A clear adjustment reason note is required for bulk adjustments.",
      400
    );
  }
  if (input.items.length === 0) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "At least one variant adjustment item is required.",
      400
    );
  }

  const seenIds = new Set<string>();
  for (const item of input.items) {
    if (seenIds.has(item.variantId)) {
      throw new InventoryServiceError(
        "BAD_REQUEST",
        `Duplicate variantId "${item.variantId}" in bulk stock adjustment.`,
        400
      );
    }
    seenIds.add(item.variantId);
  }

  const sortedItems = [...input.items].sort((a, b) =>
    a.variantId.localeCompare(b.variantId)
  );
  const batchRef = `BULK-${Date.now()}`;

  const result = await getDb().transaction(async (tx) => {
    const slugs = new Set<string>();
    const updatedVariantIds: string[] = [];

    for (const item of sortedItems) {
      const res = await applyVariantAdjustmentTx(tx, {
        ...item,
        reason: input.reason,
        note,
        actor,
        referenceId: batchRef,
      });
      slugs.add(res.slug);
      updatedVariantIds.push(item.variantId);
    }

    return {
      adjustedCount: updatedVariantIds.length,
      updatedVariantIds,
      slugs: Array.from(slugs),
    };
  });

  await recordAuditLog({
    actor,
    action: "inventory.bulk_adjusted",
    entityType: "product_variant",
    entityId: batchRef,
    afterData: {
      adjustedCount: result.adjustedCount,
      variantIds: result.updatedVariantIds,
      reason: input.reason,
      note,
    },
  });

  revalidateStorefrontCatalogue(result.slugs);
  return {
    adjustedCount: result.adjustedCount,
    updatedVariantIds: result.updatedVariantIds,
  };
}

export async function applyStockTake(
  actor: Pick<AuthUser, "id" | "email" | "role">,
  input: {
    entries: Array<{ variantId: string; countedQty: number }>;
    note: string;
    applyToOnline?: boolean;
  }
): Promise<{ adjustedCount: number; unchangedCount: number }> {
  const note = input.note.trim();
  if (note.length < 2) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "A stock-take note is required for auditability.",
      400
    );
  }
  if (input.entries.length === 0) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "At least one counted SKU entry is required.",
      400
    );
  }

  const seenIds = new Set<string>();
  for (const entry of input.entries) {
    if (!Number.isInteger(entry.countedQty) || entry.countedQty < 0) {
      throw new InventoryServiceError(
        "BAD_REQUEST",
        "Counted quantity must be a non-negative integer.",
        400
      );
    }
    if (seenIds.has(entry.variantId)) {
      throw new InventoryServiceError(
        "BAD_REQUEST",
        `Duplicate variantId "${entry.variantId}" in stock take.`,
        400
      );
    }
    seenIds.add(entry.variantId);
  }

  const sortedEntries = [...input.entries].sort((a, b) =>
    a.variantId.localeCompare(b.variantId)
  );
  const stockTakeRef = `STKTAKE-${Date.now()}`;

  const summary = await getDb().transaction(async (tx) => {
    let adjustedCount = 0;
    let unchangedCount = 0;
    const slugs = new Set<string>();

    for (const entry of sortedEntries) {
      const [row] = await tx
        .select({
          variant: schema.productVariants,
          product: schema.products,
        })
        .from(schema.productVariants)
        .innerJoin(
          schema.products,
          eq(schema.productVariants.productId, schema.products.id)
        )
        .where(eq(schema.productVariants.id, entry.variantId))
        .limit(1);

      if (!row) {
        throw new InventoryServiceError(
          "NOT_FOUND",
          `Variant "${entry.variantId}" not found.`,
          404
        );
      }

      const { variant: v, product: p } = row;
      if (v.isArchived || p.status === "archived") {
        throw new InventoryServiceError(
          "CONFLICT",
          `Archived SKU "${v.sku}" cannot be reconciled in stock take.`,
          409
        );
      }

      if (entry.countedQty < v.reservedStock) {
        throw new InventoryServiceError(
          "CONFLICT",
          `Physical count (${entry.countedQty}) for SKU "${v.sku}" cannot be below active reserved stock (${v.reservedStock}).`,
          409
        );
      }

      const isAligned = v.physicalStock === v.onlineAllocation;
      const nextPhysical = entry.countedQty;
      let nextOnline = v.onlineAllocation;

      if (isAligned) {
        nextOnline = entry.countedQty;
      } else if (entry.countedQty < v.onlineAllocation) {
        if (!input.applyToOnline) {
          throw new InventoryServiceError(
            "INVALID_INVARIANT",
            `Physical count (${entry.countedQty}) for SKU "${v.sku}" is lower than online allocation (${v.onlineAllocation}). Reduce online allocation or enable applyToOnline.`,
            400
          );
        }
        nextOnline = entry.countedQty;
      }

      if (
        nextPhysical === v.physicalStock &&
        nextOnline === v.onlineAllocation
      ) {
        unchangedCount += 1;
        continue;
      }

      assertStockInvariants({
        physicalStock: nextPhysical,
        onlineAllocation: nextOnline,
        reservedStock: v.reservedStock,
        safetyBuffer: v.safetyBuffer,
        lowStockThreshold: v.lowStockThreshold,
      });

      const nextAvailable = computeAvailableOnline({
        onlineAllocation: nextOnline,
        reservedStock: v.reservedStock,
        safetyBuffer: v.safetyBuffer,
      });

      const [updated] = await tx
        .update(schema.productVariants)
        .set({
          physicalStock: nextPhysical,
          onlineAllocation: nextOnline,
          inStock: nextAvailable > 0,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.productVariants.id, v.id),
            eq(schema.productVariants.reservedStock, v.reservedStock)
          )
        )
        .returning({ id: schema.productVariants.id });

      if (!updated) {
        throw new InventoryServiceError(
          "CONFLICT",
          `Concurrent reservation modified SKU "${v.sku}" during stock take.`,
          409
        );
      }

      if (nextPhysical !== v.physicalStock) {
        await recordStockMovementTx(tx, {
          variantId: v.id,
          delta: nextPhysical - v.physicalStock,
          previousQty: v.physicalStock,
          newQty: nextPhysical,
          fieldAffected: "physical_stock",
          reason: "count_correction",
          referenceId: stockTakeRef,
          actorUserId: actor.id,
          note,
        });
      }

      if (nextOnline !== v.onlineAllocation && !isAligned) {
        await recordStockMovementTx(tx, {
          variantId: v.id,
          delta: nextOnline - v.onlineAllocation,
          previousQty: v.onlineAllocation,
          newQty: nextOnline,
          fieldAffected: "online_allocation",
          reason: "allocation_change",
          referenceId: stockTakeRef,
          actorUserId: actor.id,
          note: `${note} (capped online allocation to physical count)`,
        });
      }

      adjustedCount += 1;
      slugs.add(p.slug);
    }

    return {
      adjustedCount,
      unchangedCount,
      slugs: Array.from(slugs),
    };
  });

  if (summary.adjustedCount > 0) {
    await recordAuditLog({
      actor,
      action: "inventory.stock_take_applied",
      entityType: "product_variant",
      entityId: stockTakeRef,
      afterData: {
        adjustedCount: summary.adjustedCount,
        unchangedCount: summary.unchangedCount,
        note,
      },
    });
    revalidateStorefrontCatalogue(summary.slugs);
  }

  return {
    adjustedCount: summary.adjustedCount,
    unchangedCount: summary.unchangedCount,
  };
}

/**
 * Integrated Phase 04 helper for seeding initial stock when creating or importing variants.
 */
export async function seedVariantInitialStockTx(
  tx: DbExecutor,
  params: {
    variantId: string;
    initialQty: number;
    actorUserId: string | null;
    referenceId?: string;
    note: string;
    fieldAffected?: "physical_stock" | "online_allocation";
  }
): Promise<void> {
  if (params.initialQty <= 0) return;
  await recordStockMovementTx(tx, {
    variantId: params.variantId,
    delta: params.initialQty,
    previousQty: 0,
    newQty: params.initialQty,
    fieldAffected: params.fieldAffected ?? "online_allocation",
    reason: "initial_seed",
    referenceId: params.referenceId ?? null,
    actorUserId: params.actorUserId,
    note: params.note,
  });
}

/**
 * Integrated Phase 04 helper for updating variant stock during product editing / CSV import / bulk updates.
 */
export async function syncVariantStockFromProductTx(
  tx: DbExecutor,
  params: {
    variant: typeof schema.productVariants.$inferSelect;
    nextOnlineQty: number;
    isArchived: boolean;
    actorUserId: string | null;
    referenceId: string;
    note: string;
    reason?: StockMovementReasonDb;
  }
): Promise<{ nextPhysical: number; nextOnline: number; inStock: boolean }> {
  const { variant: v, nextOnlineQty, isArchived } = params;

  if (!Number.isInteger(nextOnlineQty) || nextOnlineQty < 0) {
    throw new InventoryServiceError(
      "INVALID_INVARIANT",
      `Stock quantity for SKU "${v.sku}" cannot be negative.`,
      400
    );
  }

  if (nextOnlineQty < v.reservedStock) {
    throw new InventoryServiceError(
      "CONFLICT",
      `Cannot set stock for SKU "${v.sku}" to ${nextOnlineQty} while ${v.reservedStock} unit(s) are reserved.`,
      409
    );
  }

  const deltaOnline = nextOnlineQty - v.onlineAllocation;
  const nextPhysical = Math.max(nextOnlineQty, v.physicalStock + deltaOnline);

  assertStockInvariants({
    physicalStock: nextPhysical,
    onlineAllocation: nextOnlineQty,
    reservedStock: v.reservedStock,
    safetyBuffer: v.safetyBuffer,
    lowStockThreshold: v.lowStockThreshold,
  });

  const nextAvailable = computeAvailableOnline({
    onlineAllocation: nextOnlineQty,
    reservedStock: v.reservedStock,
    safetyBuffer: v.safetyBuffer,
  });

  const nextInStock = !isArchived && nextAvailable > 0;

  const [updated] = await tx
    .update(schema.productVariants)
    .set({
      physicalStock: nextPhysical,
      onlineAllocation: nextOnlineQty,
      inStock: nextInStock,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.productVariants.id, v.id),
        eq(schema.productVariants.reservedStock, v.reservedStock)
      )
    )
    .returning({ id: schema.productVariants.id });

  if (!updated) {
    throw new InventoryServiceError(
      "CONFLICT",
      `Concurrent reservation modified SKU "${v.sku}"; please retry.`,
      409
    );
  }

  if (deltaOnline !== 0) {
    await recordStockMovementTx(tx, {
      variantId: v.id,
      delta: deltaOnline,
      previousQty: v.onlineAllocation,
      newQty: nextOnlineQty,
      fieldAffected: "online_allocation",
      reason: params.reason ?? "admin_adjustment",
      referenceId: params.referenceId,
      actorUserId: params.actorUserId,
      note: params.note,
    });
  }

  return {
    nextPhysical,
    nextOnline: nextOnlineQty,
    inStock: nextInStock,
  };
}

/**
 * Atomic, idempotent checkout stock reservation engine.
 * Safe under concurrency via row-level conditional UPDATE and deterministic variant ordering.
 */
export async function reserveStock(
  items: ReservationItemInput[],
  options: ReserveStockOptions,
  externalTx?: DbExecutor
): Promise<ReservationResult> {
  const refKey = options.referenceKey.trim();
  if (!refKey) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "Reservation referenceKey is required.",
      400
    );
  }
  if (!items.length) {
    throw new InventoryServiceError(
      "BAD_REQUEST",
      "At least one variant item is required to reserve stock.",
      400
    );
  }

  // Aggregate duplicate variant lines in a single request and sort deterministically
  const aggregatedMap = new Map<string, number>();
  for (const item of items) {
    if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
      throw new InventoryServiceError(
        "BAD_REQUEST",
        "Reservation quantity must be a positive integer.",
        400
      );
    }
    aggregatedMap.set(
      item.variantId,
      (aggregatedMap.get(item.variantId) ?? 0) + item.quantity
    );
  }

  const orderedItems = Array.from(aggregatedMap.entries())
    .map(([variantId, quantity]) => ({ variantId, quantity }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId));

  const runTx = getDbTxRunner(externalTx);
  const res = await runTx(async (tx) => {
    const existingRows = await tx
      .select()
      .from(schema.stockReservations)
      .where(eq(schema.stockReservations.referenceKey, refKey));

    if (existingRows.length > 0) {
      const existingByVariant = new Map(
        existingRows.map((r) => [r.variantId, r])
      );
      const exactActiveMatch =
        existingRows.length === orderedItems.length &&
        orderedItems.every((item) => {
          const r = existingByVariant.get(item.variantId);
          return (
            r &&
            r.status === "active" &&
            r.quantity === item.quantity
          );
        });

      if (exactActiveMatch) {
        return {
          deduplicated: true,
          referenceKey: refKey,
          expiresAt: existingRows[0].expiresAt,
          reservations: existingRows,
          slugs: [] as string[],
        };
      }

      throw new InventoryServiceError(
        "CONFLICT",
        `Reservation reference "${refKey}" already exists in state "${existingRows[0].status}".`,
        409
      );
    }

    let ttlMinutes = options.ttlMinutes;
    if (ttlMinutes === undefined && !options.expiresAt) {
      const [settings] = await tx
        .select({ reservationMinutes: schema.storeSettings.reservationMinutes })
        .from(schema.storeSettings)
        .where(eq(schema.storeSettings.id, 1))
        .limit(1);
      ttlMinutes = settings?.reservationMinutes ?? 15;
    }

    const now = new Date();
    const expiresAt =
      options.expiresAt ??
      new Date(now.getTime() + (ttlMinutes ?? 15) * 60 * 1000);

    const insertedReservations: Array<typeof schema.stockReservations.$inferSelect> = [];
    const touchedSlugs = new Set<string>();

    for (const item of orderedItems) {
      const [meta] = await tx
        .select({
          id: schema.productVariants.id,
          sku: schema.productVariants.sku,
          title: schema.productVariants.title,
          isArchived: schema.productVariants.isArchived,
          productName: schema.products.name,
          productSlug: schema.products.slug,
          productStatus: schema.products.status,
        })
        .from(schema.productVariants)
        .innerJoin(
          schema.products,
          eq(schema.productVariants.productId, schema.products.id)
        )
        .where(eq(schema.productVariants.id, item.variantId))
        .limit(1);

      if (!meta) {
        throw new InventoryServiceError(
          "NOT_FOUND",
          `Variant "${item.variantId}" not found.`,
          404
        );
      }

      if (meta.isArchived || meta.productStatus === "archived") {
        throw new InventoryServiceError(
          "CONFLICT",
          `Archived variant "${meta.sku}" cannot accept reservations.`,
          409
        );
      }

      const allowDraftSandboxRes =
        meta.productStatus === "draft" && isDevPreviewBuyableEnabled();

      const [updated] = await tx
        .update(schema.productVariants)
        .set({
          reservedStock: sql`${schema.productVariants.reservedStock} + ${item.quantity}`,
          inStock: allowDraftSandboxRes
            ? sql`(${schema.productVariants.physicalStock} - (${schema.productVariants.reservedStock} + ${item.quantity})) > 0`
            : sql`(${schema.productVariants.onlineAllocation} - ${schema.productVariants.safetyBuffer} - (${schema.productVariants.reservedStock} + ${item.quantity})) > 0`,
          updatedAt: now,
        })
        .where(
          allowDraftSandboxRes
            ? and(
                eq(schema.productVariants.id, item.variantId),
                eq(schema.productVariants.isArchived, false),
                sql`(${schema.productVariants.physicalStock} - ${schema.productVariants.reservedStock}) >= ${item.quantity}`
              )
            : and(
                eq(schema.productVariants.id, item.variantId),
                eq(schema.productVariants.isArchived, false),
                sql`(${schema.productVariants.onlineAllocation} - ${schema.productVariants.safetyBuffer} - ${schema.productVariants.reservedStock}) >= ${item.quantity}`,
                sql`(${schema.productVariants.reservedStock} + ${item.quantity}) <= ${schema.productVariants.onlineAllocation}`
              )
        )
        .returning();

      if (!updated) {
        throw new InventoryServiceError(
          "CONFLICT",
          `Just sold out: ${meta.productName} (${meta.title}) does not have ${item.quantity} available unit(s).`,
          409
        );
      }

      const [insertedRes] = await tx
        .insert(schema.stockReservations)
        .values({
          referenceKey: refKey,
          orderId: options.orderId ?? null,
          variantId: item.variantId,
          quantity: item.quantity,
          status: "active",
          expiresAt,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      insertedReservations.push(insertedRes);
      touchedSlugs.add(meta.productSlug);

      const availAfter = computeAvailableOnline(updated);
      const availBefore = availAfter + item.quantity;
      await recordStockMovementTx(tx, {
        variantId: item.variantId,
        delta: -item.quantity,
        previousQty: availBefore,
        newQty: availAfter,
        fieldAffected: "available_online",
        reason: "checkout_reserve",
        referenceId: refKey,
        actorUserId: options.actorUserId ?? null,
        note:
          options.note ??
          `Reserved ${item.quantity} unit(s) until ${expiresAt.toISOString()}`,
      });
    }

    return {
      deduplicated: false,
      referenceKey: refKey,
      expiresAt,
      reservations: insertedReservations,
      slugs: Array.from(touchedSlugs),
    };
  });

  if (!externalTx && !res.deduplicated) {
    revalidateStorefrontCatalogue(res.slugs);
  }

  return {
    deduplicated: res.deduplicated,
    referenceKey: res.referenceKey,
    expiresAt: res.expiresAt,
    reservations: res.reservations,
  };
}

/**
 * Commits an active reservation (on payment confirmation), deducting physical stock & online allocation.
 * Safe and idempotent across retries. Falls back gracefully for legacy orders without stock_reservations rows.
 */
export async function commitReservation(
  params: {
    referenceKey: string;
    orderId?: string | null;
    legacyItems?: ReservationItemInput[];
    actorUserId?: string | null;
    note?: string;
  },
  externalTx?: DbExecutor
): Promise<{ ok: true; deduplicated: boolean; committedCount: number }> {
  const refKey = params.referenceKey.trim();
  const runTx = getDbTxRunner(externalTx);

  const outcome = await runTx(async (tx) => {
    const existingRows = await tx
      .select()
      .from(schema.stockReservations)
      .where(
        params.orderId
          ? sql`(${schema.stockReservations.referenceKey} = ${refKey} OR ${schema.stockReservations.orderId} = ${params.orderId})`
          : eq(schema.stockReservations.referenceKey, refKey)
      );

    const slugs = new Set<string>();

    if (existingRows.length > 0) {
      const allCommitted = existingRows.every((r) => r.status === "committed");
      if (allCommitted) {
        return { ok: true as const, deduplicated: true, committedCount: 0, slugs: [] as string[] };
      }

      const activeRows = existingRows
        .filter((r) => r.status === "active")
        .sort((a, b) => a.variantId.localeCompare(b.variantId));

      if (activeRows.length === 0) {
        throw new InventoryServiceError(
          "CONFLICT",
          `Reservation "${refKey}" cannot be committed because its status is "${existingRows[0].status}".`,
          409
        );
      }

      const now = new Date();
      let committedCount = 0;

      for (const resRow of activeRows) {
        const [claimed] = await tx
          .update(schema.stockReservations)
          .set({
            status: "committed",
            committedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.stockReservations.id, resRow.id),
              eq(schema.stockReservations.status, "active")
            )
          )
          .returning();

        if (!claimed) continue;

        const [variantMeta] = await tx
          .select({
            variant: schema.productVariants,
            productSlug: schema.products.slug,
          })
          .from(schema.productVariants)
          .innerJoin(
            schema.products,
            eq(schema.productVariants.productId, schema.products.id)
          )
          .where(eq(schema.productVariants.id, resRow.variantId))
          .limit(1);

        if (!variantMeta) continue;
        const v = variantMeta.variant;

        const [updatedVariant] = await tx
          .update(schema.productVariants)
          .set({
            reservedStock: sql`GREATEST(0, ${schema.productVariants.reservedStock} - ${resRow.quantity})`,
            onlineAllocation: sql`GREATEST(0, ${schema.productVariants.onlineAllocation} - ${resRow.quantity})`,
            physicalStock: sql`GREATEST(0, ${schema.productVariants.physicalStock} - ${resRow.quantity})`,
            inStock: sql`((NOT ${schema.productVariants.isArchived}) AND (GREATEST(0, ${schema.productVariants.onlineAllocation} - ${resRow.quantity}) - ${schema.productVariants.safetyBuffer} - GREATEST(0, ${schema.productVariants.reservedStock} - ${resRow.quantity})) > 0)`,
            updatedAt: now,
          })
          .where(eq(schema.productVariants.id, v.id))
          .returning();

        if (updatedVariant) {
          await recordStockMovementTx(tx, {
            variantId: v.id,
            delta: -resRow.quantity,
            previousQty: v.physicalStock,
            newQty: updatedVariant.physicalStock,
            fieldAffected: "physical_stock",
            reason: "order_commit",
            referenceId: refKey,
            actorUserId: params.actorUserId ?? null,
            note: params.note ?? `Order committed (${refKey})`,
          });
          slugs.add(variantMeta.productSlug);
          committedCount += 1;
        }
      }

      return {
        ok: true as const,
        deduplicated: committedCount === 0,
        committedCount,
        slugs: Array.from(slugs),
      };
    }

    // Legacy fallback when order pre-dated stock_reservations table
    const legacy = [...(params.legacyItems ?? [])].sort((a, b) =>
      a.variantId.localeCompare(b.variantId)
    );
    const [alreadyCommitted] = await tx
      .select({ id: schema.stockMovements.id })
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.referenceId, refKey),
          eq(schema.stockMovements.reason, "order_commit")
        )
      )
      .limit(1);

    if (alreadyCommitted) {
      return { ok: true as const, deduplicated: true, committedCount: 0, slugs: [] as string[] };
    }

    let committedCount = 0;
    const now = new Date();
    for (const item of legacy) {
      const [meta] = await tx
        .select({
          variant: schema.productVariants,
          productSlug: schema.products.slug,
        })
        .from(schema.productVariants)
        .innerJoin(
          schema.products,
          eq(schema.productVariants.productId, schema.products.id)
        )
        .where(eq(schema.productVariants.id, item.variantId))
        .limit(1);

      if (!meta) continue;
      const v = meta.variant;
      const [updatedVariant] = await tx
        .update(schema.productVariants)
        .set({
          reservedStock: sql`GREATEST(0, ${schema.productVariants.reservedStock} - ${item.quantity})`,
          onlineAllocation: sql`GREATEST(0, ${schema.productVariants.onlineAllocation} - ${item.quantity})`,
          physicalStock: sql`GREATEST(0, ${schema.productVariants.physicalStock} - ${item.quantity})`,
          inStock: sql`((NOT ${schema.productVariants.isArchived}) AND (GREATEST(0, ${schema.productVariants.onlineAllocation} - ${item.quantity}) - ${schema.productVariants.safetyBuffer} - GREATEST(0, ${schema.productVariants.reservedStock} - ${item.quantity})) > 0)`,
          updatedAt: now,
        })
        .where(eq(schema.productVariants.id, v.id))
        .returning();

      if (updatedVariant) {
        await recordStockMovementTx(tx, {
          variantId: v.id,
          delta: -item.quantity,
          previousQty: v.physicalStock,
          newQty: updatedVariant.physicalStock,
          fieldAffected: "physical_stock",
          reason: "order_commit",
          referenceId: refKey,
          actorUserId: params.actorUserId ?? null,
          note: params.note ?? `Order committed (${refKey})`,
        });
        slugs.add(meta.productSlug);
        committedCount += 1;
      }
    }

    return {
      ok: true as const,
      deduplicated: false,
      committedCount,
      slugs: Array.from(slugs),
    };
  });

  if (!externalTx && outcome.committedCount > 0) {
    revalidateStorefrontCatalogue(outcome.slugs);
  }

  return {
    ok: outcome.ok,
    deduplicated: outcome.deduplicated,
    committedCount: outcome.committedCount,
  };
}

/**
 * Releases active reserved stock back to available pool (cancellation prior to capture, payment failure, or expiry).
 * Safe and idempotent across repeated invocations.
 */
export async function releaseReservation(
  params: {
    referenceKey: string;
    orderId?: string | null;
    legacyItems?: ReservationItemInput[];
    targetStatus?: "released" | "expired";
    movementReason?: StockMovementReasonDb;
    actorUserId?: string | null;
    note?: string;
  },
  externalTx?: DbExecutor
): Promise<{ ok: true; deduplicated: boolean; releasedCount: number }> {
  const refKey = params.referenceKey.trim();
  const nextResStatus = params.targetStatus ?? "released";
  const reason: StockMovementReasonDb = params.movementReason ?? "checkout_release";
  const runTx = getDbTxRunner(externalTx);

  const outcome = await runTx(async (tx) => {
    const existingRows = await tx
      .select()
      .from(schema.stockReservations)
      .where(
        params.orderId
          ? sql`(${schema.stockReservations.referenceKey} = ${refKey} OR ${schema.stockReservations.orderId} = ${params.orderId})`
          : eq(schema.stockReservations.referenceKey, refKey)
      );

    const slugs = new Set<string>();

    if (existingRows.length > 0) {
      const allReleasedOrExpired = existingRows.every(
        (r) => r.status === "released" || r.status === "expired"
      );
      if (allReleasedOrExpired) {
        return { ok: true as const, deduplicated: true, releasedCount: 0, slugs: [] as string[] };
      }

      const activeRows = existingRows
        .filter((r) => r.status === "active")
        .sort((a, b) => a.variantId.localeCompare(b.variantId));

      if (activeRows.length === 0) {
        throw new InventoryServiceError(
          "CONFLICT",
          `Reservation "${refKey}" is already "${existingRows[0].status}" and cannot be released.`,
          409
        );
      }

      const now = new Date();
      let releasedCount = 0;

      for (const resRow of activeRows) {
        const [claimed] = await tx
          .update(schema.stockReservations)
          .set({
            status: nextResStatus,
            releasedAt: now,
            updatedAt: now,
          })
          .where(
            and(
              eq(schema.stockReservations.id, resRow.id),
              eq(schema.stockReservations.status, "active")
            )
          )
          .returning();

        if (!claimed) continue;

        const [meta] = await tx
          .select({
            variant: schema.productVariants,
            productSlug: schema.products.slug,
          })
          .from(schema.productVariants)
          .innerJoin(
            schema.products,
            eq(schema.productVariants.productId, schema.products.id)
          )
          .where(eq(schema.productVariants.id, resRow.variantId))
          .limit(1);

        if (!meta) continue;
        const v = meta.variant;
        const availBefore = computeAvailableOnline(v);

        const [updatedVariant] = await tx
          .update(schema.productVariants)
          .set({
            reservedStock: sql`GREATEST(0, ${schema.productVariants.reservedStock} - ${resRow.quantity})`,
            inStock: sql`((NOT ${schema.productVariants.isArchived}) AND (${schema.productVariants.onlineAllocation} - ${schema.productVariants.safetyBuffer} - GREATEST(0, ${schema.productVariants.reservedStock} - ${resRow.quantity})) > 0)`,
            updatedAt: now,
          })
          .where(eq(schema.productVariants.id, v.id))
          .returning();

        if (updatedVariant) {
          const availAfter = computeAvailableOnline(updatedVariant);
          await recordStockMovementTx(tx, {
            variantId: v.id,
            delta: resRow.quantity,
            previousQty: availBefore,
            newQty: availAfter,
            fieldAffected: "available_online",
            reason,
            referenceId: refKey,
            actorUserId: params.actorUserId ?? null,
            note: params.note ?? `Reservation ${nextResStatus} (${refKey})`,
          });
          slugs.add(meta.productSlug);
          releasedCount += 1;
        }
      }

      return {
        ok: true as const,
        deduplicated: releasedCount === 0,
        releasedCount,
        slugs: Array.from(slugs),
      };
    }

    // Legacy fallback when order pre-dated stock_reservations
    const legacy = [...(params.legacyItems ?? [])].sort((a, b) =>
      a.variantId.localeCompare(b.variantId)
    );
    const [alreadyReleased] = await tx
      .select({ id: schema.stockMovements.id })
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.referenceId, refKey),
          inArray(schema.stockMovements.reason, [
            "checkout_release",
            "order_cancellation",
          ])
        )
      )
      .limit(1);

    if (alreadyReleased) {
      return { ok: true as const, deduplicated: true, releasedCount: 0, slugs: [] as string[] };
    }

    let releasedCount = 0;
    const now = new Date();
    for (const item of legacy) {
      const [meta] = await tx
        .select({
          variant: schema.productVariants,
          productSlug: schema.products.slug,
        })
        .from(schema.productVariants)
        .innerJoin(
          schema.products,
          eq(schema.productVariants.productId, schema.products.id)
        )
        .where(eq(schema.productVariants.id, item.variantId))
        .limit(1);

      if (!meta) continue;
      const v = meta.variant;
      const availBefore = computeAvailableOnline(v);

      const [updatedVariant] = await tx
        .update(schema.productVariants)
        .set({
          reservedStock: sql`GREATEST(0, ${schema.productVariants.reservedStock} - ${item.quantity})`,
          inStock: sql`((NOT ${schema.productVariants.isArchived}) AND (${schema.productVariants.onlineAllocation} - ${schema.productVariants.safetyBuffer} - GREATEST(0, ${schema.productVariants.reservedStock} - ${item.quantity})) > 0)`,
          updatedAt: now,
        })
        .where(eq(schema.productVariants.id, v.id))
        .returning();

      if (updatedVariant) {
        const availAfter = computeAvailableOnline(updatedVariant);
        await recordStockMovementTx(tx, {
          variantId: v.id,
          delta: item.quantity,
          previousQty: availBefore,
          newQty: availAfter,
          fieldAffected: "available_online",
          reason,
          referenceId: refKey,
          actorUserId: params.actorUserId ?? null,
          note: params.note ?? `Reservation ${nextResStatus} (${refKey})`,
        });
        slugs.add(meta.productSlug);
        releasedCount += 1;
      }
    }

    return {
      ok: true as const,
      deduplicated: false,
      releasedCount,
      slugs: Array.from(slugs),
    };
  });

  if (!externalTx && outcome.releasedCount > 0) {
    revalidateStorefrontCatalogue(outcome.slugs);
  }

  return {
    ok: outcome.ok,
    deduplicated: outcome.deduplicated,
    releasedCount: outcome.releasedCount,
  };
}

/**
 * Idempotent restock interface for post-payment order cancellations or approved returns.
 */
export async function restockCommittedItems(
  params: {
    referenceKey: string;
    items: ReservationItemInput[];
    reason: "order_cancellation" | "return_restock";
    actorUserId?: string | null;
    note: string;
  },
  externalTx?: DbExecutor
): Promise<{ ok: true; deduplicated: boolean; restockedCount: number }> {
  const refKey = params.referenceKey.trim();
  const ordered = [...params.items].sort((a, b) =>
    a.variantId.localeCompare(b.variantId)
  );
  const runTx = getDbTxRunner(externalTx);

  const outcome = await runTx(async (tx) => {
    const [existing] = await tx
      .select({ id: schema.stockMovements.id })
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.referenceId, refKey),
          eq(schema.stockMovements.reason, params.reason)
        )
      )
      .limit(1);

    if (existing) {
      return { ok: true as const, deduplicated: true, restockedCount: 0, slugs: [] as string[] };
    }

    let restockedCount = 0;
    const slugs = new Set<string>();
    const now = new Date();

    for (const item of ordered) {
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) continue;
      const [meta] = await tx
        .select({
          variant: schema.productVariants,
          productSlug: schema.products.slug,
        })
        .from(schema.productVariants)
        .innerJoin(
          schema.products,
          eq(schema.productVariants.productId, schema.products.id)
        )
        .where(eq(schema.productVariants.id, item.variantId))
        .limit(1);

      if (!meta) continue;
      const v = meta.variant;

      const [updated] = await tx
        .update(schema.productVariants)
        .set({
          physicalStock: sql`${schema.productVariants.physicalStock} + ${item.quantity}`,
          onlineAllocation: sql`${schema.productVariants.onlineAllocation} + ${item.quantity}`,
          inStock: sql`((NOT ${schema.productVariants.isArchived}) AND (${schema.productVariants.onlineAllocation} + ${item.quantity} - ${schema.productVariants.safetyBuffer} - ${schema.productVariants.reservedStock}) > 0)`,
          updatedAt: now,
        })
        .where(eq(schema.productVariants.id, v.id))
        .returning();

      if (updated) {
        await recordStockMovementTx(tx, {
          variantId: v.id,
          delta: item.quantity,
          previousQty: v.physicalStock,
          newQty: updated.physicalStock,
          fieldAffected: "physical_stock",
          reason: params.reason,
          referenceId: refKey,
          actorUserId: params.actorUserId ?? null,
          note: params.note,
        });
        slugs.add(meta.productSlug);
        restockedCount += 1;
      }
    }

    return {
      ok: true as const,
      deduplicated: false,
      restockedCount,
      slugs: Array.from(slugs),
    };
  });

  if (!externalTx && outcome.restockedCount > 0) {
    revalidateStorefrontCatalogue(outcome.slugs);
  }

  return {
    ok: outcome.ok,
    deduplicated: outcome.deduplicated,
    restockedCount: outcome.restockedCount,
  };
}

/**
 * Sweeps expired checkout reservations across both `stock_reservations` and pending non-COD orders,
 * safely releasing stock and flagging any physical/online allocation mismatches.
 */
export async function sweepExpiredReservations(params?: {
  actor?: Pick<AuthUser, "id" | "email" | "role"> | null;
}): Promise<{
  expiredOrdersReleased: string[];
  expiredStandaloneReservationsReleased: string[];
  allocationMismatchCount: number;
  allocationMismatches: Array<{
    sku: string;
    onlineAllocation: number;
    physicalStock: number;
  }>;
}> {
  const db = getDb();
  const now = new Date();
  const actor = params?.actor ?? null;

  // 1. Release expired orders awaiting non-COD payment
  const expiredOrders = await db
    .select()
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.status, "pending_payment"),
        ne(schema.orders.paymentMethod, "cod"),
        lt(schema.orders.reservedUntil, now)
      )
    );

  const expiredOrdersReleased: string[] = [];

  for (const order of expiredOrders) {
    const items = await db
      .select()
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, order.id));

    const didExpire = await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(schema.orders)
        .set({
          status: "payment_failed",
          paymentStatus: "failed",
          reservedUntil: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.orders.id, order.id),
            eq(schema.orders.status, "pending_payment")
          )
        )
        .returning({ id: schema.orders.id });

      if (!claimed) return false;

      await releaseReservation(
        {
          referenceKey: order.orderNumber,
          orderId: order.id,
          legacyItems: items
            .filter((i): i is typeof i & { variantId: string } => Boolean(i.variantId))
            .map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          targetStatus: "expired",
          movementReason: "checkout_release",
          actorUserId: actor?.id ?? null,
          note: "15m checkout reservation expired — stock released",
        },
        tx
      );

      const [couponClaim] = await tx
        .update(schema.orders)
        .set({ couponReleased: true, updatedAt: now })
        .where(
          and(
            eq(schema.orders.id, order.id),
            sql`${schema.orders.appliedCouponId} IS NOT NULL`,
            eq(schema.orders.couponReleased, false)
          )
        )
        .returning({ appliedCouponId: schema.orders.appliedCouponId });

      if (couponClaim?.appliedCouponId) {
        await tx
          .update(schema.coupons)
          .set({
            usageCount: sql`GREATEST(0, ${schema.coupons.usageCount} - 1)`,
          })
          .where(eq(schema.coupons.id, couponClaim.appliedCouponId));
      }

      await recordOrderEventTx(tx, {
        orderId: order.id,
        eventType: "reservation.expired",
        previousStatus: "pending_payment",
        newStatus: "payment_failed",
        customerVisible: true,
        actorUserId: actor?.id ?? null,
        actorName: actor ? actor.email : "System",
        note: "15m checkout reservation expired — stock released",
        referenceId: order.orderNumber,
      });

      return true;
    });

    if (didExpire) {
      await queueNotification({
        orderId: order.id,
        channel: "email",
        recipient: order.customerEmail,
        eventType: "reservation_expired",
        subject: `Reservation expired for order ${order.orderNumber}`,
        body: `Your checkout reservation for order ${order.orderNumber} expired before payment completed. Reserved items have been returned to stock.`,
        dedupeKey: `reservation_expired:${order.id}:email`,
      });
      expiredOrdersReleased.push(order.orderNumber);
    }
  }

  // 2. Release any standalone active `stock_reservations` whose TTL elapsed
  const expiredStandaloneRows = await db
    .select({
      referenceKey: schema.stockReservations.referenceKey,
    })
    .from(schema.stockReservations)
    .where(
      and(
        isNull(schema.stockReservations.orderId),
        eq(schema.stockReservations.status, "active"),
        lt(schema.stockReservations.expiresAt, now)
      )
    );

  const uniqueRefs = Array.from(
    new Set(expiredStandaloneRows.map((r) => r.referenceKey))
  );
  const expiredStandaloneReleased: string[] = [];

  for (const refKey of uniqueRefs) {
    const res = await releaseReservation({
      referenceKey: refKey,
      targetStatus: "expired",
      movementReason: "checkout_release",
      actorUserId: actor?.id ?? null,
      note: "Reservation TTL expired — swept back to available stock",
    });
    if (res.releasedCount > 0) {
      expiredStandaloneReleased.push(refKey);
    }
  }

  // 3. Reconcile physical vs online allocation mismatches
  const variants = await db
    .select({
      sku: schema.productVariants.sku,
      onlineAllocation: schema.productVariants.onlineAllocation,
      physicalStock: schema.productVariants.physicalStock,
    })
    .from(schema.productVariants);

  const mismatches = variants.filter(
    (v) => v.onlineAllocation > v.physicalStock
  );

  if (
    expiredOrdersReleased.length > 0 ||
    expiredStandaloneReleased.length > 0
  ) {
    revalidateStorefrontCatalogue();
  }

  await recordAuditLog({
    actor,
    action: "jobs.sweep_reservations",
    entityType: "system",
    entityId: "sweep",
    afterData: {
      expiredOrdersReleased,
      expiredStandaloneReservationsReleased: expiredStandaloneReleased,
      allocationMismatchCount: mismatches.length,
    },
  });

  return {
    expiredOrdersReleased,
    expiredStandaloneReservationsReleased: expiredStandaloneReleased,
    allocationMismatchCount: mismatches.length,
    allocationMismatches: mismatches.map((m) => ({
      sku: m.sku,
      onlineAllocation: m.onlineAllocation,
      physicalStock: m.physicalStock,
    })),
  };
}
