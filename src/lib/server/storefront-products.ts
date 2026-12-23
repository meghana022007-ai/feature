import { and, eq, inArray, or } from "drizzle-orm";
import { getProductBySlug, type Product, type ProductCategory } from "@/data/products";
import { getDb, schema } from "@/db";
import { ensureDbReady } from "@/db/bootstrap";
import type { FilterableProduct } from "@/lib/collectionFilter";
import { getProductRatingSummaryMap } from "@/lib/reviews";
import {
  PREVIEW_DRAFT_BADGE,
  SHOWCASE_VIEW_ONLY_BADGE,
  isCatalogPreviewEnabled,
  isDevPreviewBuyableEnabled,
} from "@/lib/server/catalog-preview";
import { getDevReferenceEntry, getDevReferenceImageUrl } from "@/lib/server/dev-reference-images";
import { computeAvailableOnline } from "@/lib/server/inventory-math";
import { computePromotionForProduct, listPromotions } from "@/lib/server/promotions-service";

export interface StorefrontQueryOptions {
  /** Opt-in for SSR routes; still fail-closed unless dev env + cookie + admin session. */
  allowPreview?: boolean;
  /** Explicit override when a Route Handler already verified isCatalogPreviewEnabledForRequest(). */
  previewActive?: boolean;
  /** Include non-purchasable public showcase rows (`catalogue_visible = true`). Default true; set false for sitemap.xml. */
  includeShowcase?: boolean;
}

function hasApprovedPublicImages(
  specs: { internalMeta?: { imageRightsStatus?: string } } | null | undefined
): boolean {
  const status = specs?.internalMeta?.imageRightsStatus;
  return status === "approved" || status === "owner_attested_public_showcase";
}

function getSafeImageTransform(
  specs: { internalMeta?: Record<string, unknown> } | null | undefined
): FilterableProduct["devImageTransform"] | undefined {
  const raw = specs?.internalMeta?.imageTransform;
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const rotateDeg = typeof obj.rotateDeg === "number" ? obj.rotateDeg : 0;
  const scale = typeof obj.scale === "number" ? obj.scale : undefined;
  const whiteLift = obj.whiteLift === true ? true : undefined;
  if (rotateDeg === 0 && (scale === undefined || scale === 1) && !whiteLift) {
    return undefined;
  }
  return {
    rotateDeg,
    ...(scale !== undefined ? { scale } : {}),
    ...(whiteLift ? { whiteLift: true } : {}),
  };
}

export interface PublicVariantDto {
  id: string;
  productId: string;
  sku: string;
  title: string;
  colourName: string;
  colourHex: string;
  sizeLabel: string;
  pricePaise: number;
  compareAtPricePaise: number | null;
  inStock: boolean;
  availableOnline: number;
  lowStockThreshold: number;
  /** Strictly populated only in dev-only draft preview mode; never on public storefront. */
  previewPhysicalStock?: number;
}

export interface LiveStorefrontProductDetail {
  product: Product;
  liveMeta: {
    id: string;
    slug: string;
    name: string;
    brand: string;
    series: string;
    category: Product["category"];
    subcategory: string;
    description: string;
    highlights: string[];
    specs: Product["specs"];
    pricePaise: number;
    compareAtPricePaise: number | null;
    discountPercent: number | null;
    hsnCode: string;
    gstRateBps: number;
    images: string[];
    model3dUrl: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    ratingAverage: number | null;
    ratingCount: number;
    variants: PublicVariantDto[];
  };
}

function normalizeStorefrontCategory(raw: string): ProductCategory {
  switch (raw) {
    case "racquets":
    case "shoes":
    case "bags":
    case "apparel":
      return raw;
    case "grips":
    case "accessories":
    default:
      return "accessories";
  }
}

function normalizeLevel(raw: string | undefined): Product["specs"]["level"] {
  if (raw === "Beginner" || raw === "Intermediate" || raw === "Advanced" || raw === "Pro") {
    return raw;
  }
  return "";
}

function normalizePlayStyle(raw: string | undefined): Product["specs"]["playStyle"] {
  if (raw === "Attacking" || raw === "Speed" || raw === "Balanced") {
    return raw;
  }
  return undefined;
}

function normalizeAccessoryGroup(
  raw: string | undefined
): Product["specs"]["accessoryGroup"] {
  if (
    raw === "Shuttles" ||
    raw === "Grips" ||
    raw === "Strings" ||
    raw === "Bands" ||
    raw === "Bottles"
  ) {
    return raw;
  }
  return undefined;
}

function toPublicVariantDto(v: typeof schema.productVariants.$inferSelect): PublicVariantDto {
  const availableOnline = v.isArchived ? 0 : computeAvailableOnline(v);
  return {
    id: v.id,
    productId: v.productId,
    sku: v.sku,
    title: v.title,
    colourName: v.colourName,
    colourHex: v.colourHex,
    sizeLabel: v.sizeLabel,
    pricePaise: v.pricePaise,
    compareAtPricePaise: v.compareAtPricePaise ?? null,
    inStock: availableOnline > 0,
    availableOnline,
    lowStockThreshold: v.lowStockThreshold,
  };
}

function buildExtendedStorefrontSpecs(
  raw: schema.ProductSpecsJson | null | undefined,
  category: string
): FilterableProduct["specs"] {
  const specs: FilterableProduct["specs"] = {
    weight: raw?.weight !== undefined && raw?.weight !== null ? String(raw.weight) : "",
    balance: raw?.balance !== undefined && raw?.balance !== null ? String(raw.balance) : "",
    flex: raw?.flex !== undefined && raw?.flex !== null ? String(raw.flex) : "",
    level: raw?.level !== undefined && raw?.level !== null ? String(raw.level) : "",
    playStyle: raw?.playStyle ? String(raw.playStyle) : undefined,
    accessoryGroup: raw?.accessoryGroup
      ? String(raw.accessoryGroup)
      : category === "grips"
      ? "Grips"
      : undefined,
  };
  if (raw?.factoryStringing) specs.factoryStringing = raw.factoryStringing;
  if (typeof raw?.minTensionLbs === "number") specs.minTensionLbs = raw.minTensionLbs;
  if (typeof raw?.maxTensionLbs === "number") specs.maxTensionLbs = raw.maxTensionLbs;
  if (raw?.recommendedTension) specs.recommendedTension = String(raw.recommendedTension);
  if (raw?.variantTensionLimits && typeof raw.variantTensionLimits === "object") {
    specs.variantTensionLimits = raw.variantTensionLimits;
  }
  if (raw?.frameMaterial) specs.frameMaterial = String(raw.frameMaterial);
  if (raw?.shaftMaterial) specs.shaftMaterial = String(raw.shaftMaterial);
  if (raw?.cushioning) specs.cushioning = String(raw.cushioning);
  if (raw?.stability) specs.stability = String(raw.stability);
  if (raw?.fit) specs.fit = String(raw.fit);
  if (raw?.outsole) specs.outsole = String(raw.outsole);
  if (raw?.upperMaterial) specs.upperMaterial = String(raw.upperMaterial);
  if (raw?.dimensions) specs.dimensions = String(raw.dimensions);
  if (raw?.compartments) specs.compartments = String(raw.compartments);
  if (raw?.material) specs.material = String(raw.material);
  if (raw?.shoeCompartment) specs.shoeCompartment = String(raw.shoeCompartment);
  if (raw?.thermalProtection) specs.thermalProtection = String(raw.thermalProtection);
  if (raw?.intendedUsage) specs.intendedUsage = String(raw.intendedUsage);
  if (raw?.featherType) specs.featherType = String(raw.featherType);
  if (raw?.corkType) specs.corkType = String(raw.corkType);
  if (raw?.speed) specs.speed = String(raw.speed);
  if (raw?.gauge) specs.gauge = String(raw.gauge);
  if (raw?.length) specs.length = String(raw.length);
  if (typeof raw?.taxConfirmed === "boolean") specs.taxConfirmed = raw.taxConfirmed;
  return specs;
}

export async function listPublishedStorefrontProducts(
  options: StorefrontQueryOptions = {}
): Promise<FilterableProduct[]> {
  await ensureDbReady();
  const db = getDb();
  const previewActive =
    options.previewActive === true
      ? true
      : options.allowPreview === true
      ? await isCatalogPreviewEnabled()
      : false;

  const includeShowcase = options.includeShowcase !== false;

  const [publishedProducts, allVariants, ratingMap, activePromotions] = await Promise.all([
    db
      .select()
      .from(schema.products)
      .where(
        previewActive
          ? inArray(schema.products.status, ["published", "draft"])
          : includeShowcase
          ? or(
              eq(schema.products.status, "published"),
              and(
                eq(schema.products.status, "draft"),
                eq(schema.products.catalogueVisible, true)
              )
            )
          : eq(schema.products.status, "published")
      ),
    db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.isArchived, false)),
    getProductRatingSummaryMap(),
    listPromotions(true),
  ]);

  const variantsByProduct = new Map<string, Array<typeof schema.productVariants.$inferSelect>>();
  for (const v of allVariants) {
    const arr = variantsByProduct.get(v.productId) ?? [];
    arr.push(v);
    variantsByProduct.set(v.productId, arr);
  }

  const mapped = publishedProducts.map((p) => {
    const isDraftPreview = previewActive && p.status === "draft";
    const isShowcaseOnly = !previewActive && p.status !== "published" && Boolean(p.catalogueVisible);
    const isNonPublished = isDraftPreview || isShowcaseOnly;
    const sandboxBuyable = isDraftPreview && isDevPreviewBuyableEnabled();
    const baseVars = (variantsByProduct.get(p.id) ?? []).map((v) => {
      const dto = toPublicVariantDto(v);
      if (!isNonPublished) return dto;
      if (isShowcaseOnly) {
        // Public showcase: NEVER expose physical stock or enable online purchase.
        return { ...dto, availableOnline: 0, inStock: false };
      }
      if (sandboxBuyable) {
        const sandboxAvail = Math.max(0, v.physicalStock - v.reservedStock);
        return {
          ...dto,
          availableOnline: sandboxAvail,
          inStock: sandboxAvail > 0,
          previewPhysicalStock: v.physicalStock,
        };
      }
      return { ...dto, availableOnline: 0, inStock: false, previewPhysicalStock: v.physicalStock };
    });
    const vars = baseVars.map((v) => {
      if (isNonPublished) return v;
      const promo = computePromotionForProduct({
        unitPricePaise: v.pricePaise,
        productId: p.id,
        productSlug: p.slug,
        category: p.category,
        brand: p.brand,
        promotions: activePromotions,
      });
      if (promo.promoDiscountPaise > 0) {
        return {
          ...v,
          compareAtPricePaise: Math.max(v.compareAtPricePaise ?? v.pricePaise, v.pricePaise),
          pricePaise: promo.effectivePricePaise,
        };
      }
      return v;
    });
    const totalAvailable =
      isNonPublished && !sandboxBuyable
        ? 0
        : vars.reduce((s, v) => s + v.availableOnline, 0);
    const ratingInfo = ratingMap.get(p.id);
    const productPromo = isNonPublished
      ? { effectivePricePaise: p.pricePaise, promoDiscountPaise: 0, appliedPromotion: null }
      : computePromotionForProduct({
          unitPricePaise: p.pricePaise,
          productId: p.id,
          productSlug: p.slug,
          category: p.category,
          brand: p.brand,
          promotions: activePromotions,
        });
    const minPricePaise =
      vars.length > 0 ? Math.min(...vars.map((v) => v.pricePaise)) : productPromo.effectivePricePaise;
    const compareAtPaise =
      productPromo.promoDiscountPaise > 0
        ? Math.max(
            p.compareAtPricePaise ?? p.pricePaise,
            vars.length > 0 ? Math.min(...baseVars.map((v) => v.pricePaise)) : p.pricePaise
          )
        : p.compareAtPricePaise ??
          vars.find((v) => v.compareAtPricePaise && v.compareAtPricePaise > v.pricePaise)
            ?.compareAtPricePaise ??
          null;
    const promoBadge = productPromo.appliedPromotion?.badgeText;
    const baseBadges = promoBadge && !p.badges.includes(promoBadge)
      ? [promoBadge, ...p.badges]
      : p.badges;
    const mergedBadges = isShowcaseOnly
      ? baseBadges.includes(SHOWCASE_VIEW_ONLY_BADGE)
        ? baseBadges
        : [SHOWCASE_VIEW_ONLY_BADGE, ...baseBadges]
      : isDraftPreview && !sandboxBuyable && !baseBadges.includes(PREVIEW_DRAFT_BADGE)
      ? [PREVIEW_DRAFT_BADGE, ...baseBadges]
      : baseBadges;

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      series: p.series,
      category: normalizeStorefrontCategory(p.category),
      description: p.description,
      pricePaise: minPricePaise,
      compareAtPricePaise: compareAtPaise,
      hsnCode: p.hsnCode,
      gstRateBps: p.gstRateBps,
      theme: p.theme,
      badges: mergedBadges,
      specs: buildExtendedStorefrontSpecs(p.specs, p.category),
      ...(() => {
        if (isShowcaseOnly) {
          if (!hasApprovedPublicImages(p.specs) || p.images.length === 0) {
            return { images: [] };
          }
          const tf = getSafeImageTransform(p.specs);
          return {
            images: p.images,
            ...(tf ? { devImageTransform: tf } : {}),
          };
        }
        if (p.images.length > 0) {
          const tf = getSafeImageTransform(p.specs);
          return {
            images: p.images,
            ...(tf ? { devImageTransform: tf } : {}),
          };
        }
        if (isDraftPreview) {
          const ref = getDevReferenceEntry(p.slug, { previewActive: true });
          if (ref) {
            return {
              images: [ref.url],
              ...((typeof ref.rotateDeg === "number" && ref.rotateDeg !== 0) ||
              (typeof ref.scale === "number" && ref.scale !== 1) ||
              ref.whiteLift
                ? {
                    devImageTransform: {
                      rotateDeg: typeof ref.rotateDeg === "number" ? ref.rotateDeg : 0,
                      ...(typeof ref.scale === "number" ? { scale: ref.scale } : {}),
                      ...(ref.whiteLift ? { whiteLift: true } : {}),
                    },
                  }
                : {}),
            };
          }
          return { images: [] };
        }
        return { images: p.images };
      })(),
      variants: vars,
      totalAvailable,
      inStock: (!isNonPublished || sandboxBuyable) && totalAvailable > 0,
      ratingAverage: ratingInfo ? ratingInfo.ratingAverage : null,
      ratingCount: ratingInfo ? ratingInfo.ratingCount : 0,
      createdAt: p.createdAt ? p.createdAt.toISOString() : null,
    };
  });

  const hasImportedCatalogRows = mapped.some(
    (m) =>
      m.badges.includes(PREVIEW_DRAFT_BADGE) ||
      m.badges.includes(SHOWCASE_VIEW_ONLY_BADGE) ||
      /-p\d{4}$/i.test(m.slug)
  );
  if (!previewActive && !hasImportedCatalogRows) return mapped;
  return collapseDuplicatePreviewModels(mapped);
}

function extractBaseModelDisplayName(rawName: string): {
  baseName: string;
  variantHint: string;
} {
  const m = rawName.trim().match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (m) {
    return { baseName: m[1].trim(), variantHint: m[2].trim() };
  }
  return { baseName: rawName.trim(), variantHint: "" };
}

interface CanonicalModelRule {
  groupKey: string;
  displayName: string;
  displayBrand?: string;
  displayCategory?: string;
  sizeHint?: string;
  colourHint?: string;
}

/**
 * Maps known typoed / reversed / colourway-split / misclassified draft inventory names
 * to one clean customer-facing model card while keeping original DB records intact.
 */
function resolveCanonicalPreviewModel(p: {
  slug: string;
  category: string;
  brand: string;
  name: string;
}): CanonicalModelRule | null {
  const low = p.name.trim().toLowerCase();

  // Fix typo: "AXFORCE Boast" -> "AXFORCE Blast"
  if (p.slug === "axforce-boast-p0062" || low === "li-ning axforce boast") {
    return {
      groupKey: "racquets::li-ning::axforce blast",
      displayName: "Li-Ning AXFORCE Blast",
      displayBrand: "Li-Ning",
    };
  }

  // Merge misclassified shoe/insole duplicates into one accessories card
  if (
    p.slug === "goft-glide-uk8-p0183" ||
    low.startsWith("soft glide insoles")
  ) {
    return {
      groupKey: "accessories::hundred::soft glide insoles",
      displayName: "Hundred Soft Glide Insoles",
      displayBrand: "Hundred",
      displayCategory: "accessories",
      sizeHint: /uk\s*8/i.test(p.name) ? "UK 8" : /uk/i.test(p.name) ? "UK" : undefined,
    };
  }

  // Merge Ankle Support L / S / XL
  const ankleMatch = low.match(/^ankle support\s+(s|m|l|xl|xxl)$/i);
  if (ankleMatch) {
    return {
      groupKey: "accessories::brand pending::ankle support",
      displayName: "Ankle Support",
      sizeHint: ankleMatch[1].toUpperCase(),
    };
  }

  // Merge CHAMP SHUTTLECOCK / SHUTTLECOCK CHAMP
  if (low === "champ shuttlecock" || low === "shuttlecock champ") {
    return {
      groupKey: "accessories::li-ning::champ shuttlecock",
      displayName: "Li-Ning Champ Shuttlecock",
      displayBrand: "Li-Ning",
    };
  }

  // Merge X BOLT 63 / 65 / 68 with Yonex EXBOLT 63 / 65 / 68
  if (/^x\s*bolt\s*65$/i.test(low) || low === "yonex exbolt 65") {
    return {
      groupKey: "accessories::yonex::exbolt 65",
      displayName: "Yonex EXBOLT 65",
      displayBrand: "Yonex",
    };
  }
  if (/^x\s*bolt\s*63$/i.test(low)) {
    return {
      groupKey: "accessories::yonex::exbolt 63",
      displayName: "Yonex EXBOLT 63",
      displayBrand: "Yonex",
    };
  }
  if (/^x\s*bolt\s*68$/i.test(low)) {
    return {
      groupKey: "accessories::yonex::exbolt 68",
      displayName: "Yonex EXBOLT 68",
      displayBrand: "Yonex",
    };
  }

  // Merge Hundred JP string colourways (one card per model, colour variants inside)
  const jpPower = p.name.match(/^JP\s*70\s*POWER\s*(.*)$/i);
  if (jpPower) {
    return {
      groupKey: "accessories::hundred::jp 70 power",
      displayName: "Hundred JP 70 Power",
      displayBrand: "Hundred",
      colourHint: jpPower[1].trim() || undefined,
    };
  }
  const jp70Mag = p.name.match(/^JP\s*70\s*MAGN(?:ITE|ET)\s*(.*)$/i);
  if (jp70Mag) {
    return {
      groupKey: "accessories::hundred::jp 70 magnite",
      displayName: "Hundred JP 70 Magnite",
      displayBrand: "Hundred",
      colourHint: jp70Mag[1].trim() || undefined,
    };
  }
  const jp65Mag = p.name.match(/^JP\s*65\s*MAGN(?:ITE|ET)\s*(.*)$/i);
  if (jp65Mag) {
    return {
      groupKey: "accessories::hundred::jp 65 magnite",
      displayName: "Hundred JP 65 Magnite",
      displayBrand: "Hundred",
      colourHint: jp65Mag[1].trim() || undefined,
    };
  }
  const jp63Hunter = p.name.match(/^JP\s*63\s*HUNTER\s*(.*)$/i);
  if (jp63Hunter) {
    return {
      groupKey: "accessories::hundred::jp 63 hunter",
      displayName: "Hundred JP 63 Hunter",
      displayBrand: "Hundred",
      colourHint: jp63Hunter[1].trim() || undefined,
    };
  }
  const jp70 = p.name.match(/^JP\s*70\s+(.+)$/i);
  if (jp70) {
    return {
      groupKey: "accessories::hundred::jp 70",
      displayName: "Hundred JP 70",
      displayBrand: "Hundred",
      colourHint: jp70[1].trim() || undefined,
    };
  }

  return null;
}

function normalizeModelGroupKey(p: {
  slug: string;
  category: string;
  brand: string;
  name: string;
}): string {
  const canon = resolveCanonicalPreviewModel(p);
  if (canon) return canon.groupKey;
  const { baseName } = extractBaseModelDisplayName(p.name);
  const clean = baseName
    .replace(/\s*[-–]\s*(?:UK\s*\d+(?:\.\d+)?|\dU|S|M|L|XL|XXL)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  return `${normalizeStorefrontCategory(p.category)}::${p.brand.toLowerCase()}::${clean}`;
}

function parseVariantHint(hint: string): { sizeLabel?: string; colourName?: string } {
  if (!hint) return {};
  const parts = hint.split("·").map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return { sizeLabel: parts[0], colourName: parts.slice(1).join(" · ") };
  }
  const single = parts[0];
  if (/^(?:UK\s*\d+(?:\.\d+)?|\dU(?:\/G\d)?|Big|Small|Medium|Large|XL|XXL|S|M|L)$/i.test(single)) {
    return { sizeLabel: single };
  }
  if (/^AC\d+$/i.test(single)) {
    return {};
  }
  return { colourName: single };
}

/**
 * Collapses duplicate draft-preview parent rows (e.g. 17 Hundred Court Champions size/colour rows)
 * into a single storefront card per model while preserving every real variant, exact price, and
 * physical stock quantity for display and filtering. Never modifies the DB or published catalogue.
 */
function collapseDuplicatePreviewModels(
  items: FilterableProduct[]
): FilterableProduct[] {
  const result: FilterableProduct[] = [];
  const draftGroups = new Map<string, { index: number; members: FilterableProduct[] }>();

  const sandboxBuyableGlobal = isDevPreviewBuyableEnabled();
  for (const item of items) {
    const isGroupedCandidate =
      item.badges.includes(PREVIEW_DRAFT_BADGE) ||
      item.badges.includes(SHOWCASE_VIEW_ONLY_BADGE) ||
      /-p\d{4}$/i.test(item.slug) ||
      (sandboxBuyableGlobal &&
        item.variants.some((v) => typeof v.previewPhysicalStock === "number"));
    if (!isGroupedCandidate) {
      result.push(item);
      continue;
    }
    const key = normalizeModelGroupKey(item);
    const existing = draftGroups.get(key);
    if (!existing) {
      draftGroups.set(key, { index: result.length, members: [item] });
      result.push(item);
    } else {
      existing.members.push(item);
    }
  }

  for (const { index, members } of draftGroups.values()) {
    const canon = resolveCanonicalPreviewModel(members[0]);
    if (members.length <= 1) {
      if (canon) {
        result[index] = {
          ...members[0],
          name: canon.displayName,
          brand: canon.displayBrand ?? members[0].brand,
          category: canon.displayCategory ?? members[0].category,
        };
      }
      continue;
    }

    // Prefer record with an image (local or verified HTTPS ref), then lowest positive price
    const sorted = [...members].sort((a, b) => {
      const aImg = a.images.length > 0 ? 0 : 1;
      const bImg = b.images.length > 0 ? 0 : 1;
      if (aImg !== bImg) return aImg - bImg;
      return a.pricePaise - b.pricePaise;
    });
    const primary = sorted[0];

    const hints = members.map((m) => extractBaseModelDisplayName(m.name));
    const distinctHints = new Set(hints.map((h) => h.variantHint).filter(Boolean));
    const keepParenthetical =
      distinctHints.size === 1 && /^AC\d+$/i.test(Array.from(distinctHints)[0] || "");
    const cleanName = canon
      ? canon.displayName
      : keepParenthetical
      ? primary.name
      : hints[0].baseName;

    const mergedVariants: FilterableProduct["variants"] = [];
    for (const member of members) {
      const memberCanon = resolveCanonicalPreviewModel(member);
      const { variantHint } = extractBaseModelDisplayName(member.name);
      const parsedHint = parseVariantHint(variantHint);
      for (const v of member.variants) {
        const sizeLabel =
          (!v.sizeLabel || v.sizeLabel === "Standard") &&
          (memberCanon?.sizeHint || parsedHint.sizeLabel)
            ? (memberCanon?.sizeHint || parsedHint.sizeLabel || v.sizeLabel)
            : v.sizeLabel;
        const colourName =
          (!v.colourName || v.colourName === "Standard") &&
          (memberCanon?.colourHint || parsedHint.colourName)
            ? (memberCanon?.colourHint || parsedHint.colourName || v.colourName)
            : v.colourName;
        mergedVariants.push({ ...v, sizeLabel, colourName });
      }
    }

    const minPricePaise = Math.min(...members.map((m) => m.pricePaise));
    const firstWithImage = sorted.find((m) => m.images.length > 0);
    const mergedAvail = mergedVariants.reduce((s, v) => s + v.availableOnline, 0);
    const isNonPurchasableGroup =
      primary.badges.includes(SHOWCASE_VIEW_ONLY_BADGE) ||
      (primary.badges.includes(PREVIEW_DRAFT_BADGE) && !sandboxBuyableGlobal);

    result[index] = {
      ...primary,
      name: cleanName,
      brand: canon?.displayBrand ?? primary.brand,
      category: canon?.displayCategory ?? primary.category,
      pricePaise: minPricePaise,
      images: firstWithImage ? firstWithImage.images : primary.images,
      devImageTransform:
        firstWithImage?.devImageTransform ?? primary.devImageTransform,
      variants: mergedVariants,
      totalAvailable: isNonPurchasableGroup ? 0 : mergedAvail,
      inStock: isNonPurchasableGroup ? false : mergedAvail > 0,
    };
  }

  return result;
}

export async function getPublishedStorefrontProductBySlug(
  slug: string,
  options: StorefrontQueryOptions = {}
): Promise<LiveStorefrontProductDetail | null> {
  await ensureDbReady();
  const db = getDb();
  const previewActive =
    options.previewActive === true
      ? true
      : options.allowPreview === true
      ? await isCatalogPreviewEnabled()
      : false;
  const includeShowcase = options.includeShowcase !== false;

  const [product] = await db
    .select()
    .from(schema.products)
    .where(
      and(
        eq(schema.products.slug, slug),
        previewActive
          ? inArray(schema.products.status, ["published", "draft"])
          : includeShowcase
          ? or(
              eq(schema.products.status, "published"),
              and(
                eq(schema.products.status, "draft"),
                eq(schema.products.catalogueVisible, true)
              )
            )
          : eq(schema.products.status, "published")
      )
    )
    .limit(1);

  if (!product) return null;
  const isDraftPreview = previewActive && product.status === "draft";
  const isShowcaseOnly =
    !previewActive && product.status !== "published" && Boolean(product.catalogueVisible);
  const isNonPublished = isDraftPreview || isShowcaseOnly;

  let variants: Array<typeof schema.productVariants.$inferSelect>;
  let displayProductName = product.name;
  let displayBrand = product.brand;
  let displayCategory = product.category;
  let siblingImages: string[] = [];

  const [ownVariants, ratingMap, activePromotions] = await Promise.all([
    db
      .select()
      .from(schema.productVariants)
      .where(
        and(
          eq(schema.productVariants.productId, product.id),
          eq(schema.productVariants.isArchived, false)
        )
      ),
    getProductRatingSummaryMap(),
    listPromotions(true),
  ]);
  variants = ownVariants;

  const isImportedSlug = /-p\d{4}$/i.test(product.slug);
  if (isNonPublished || isImportedSlug) {
    const canon = resolveCanonicalPreviewModel(product);
    if (canon) {
      displayProductName = canon.displayName;
      displayBrand = canon.displayBrand ?? product.brand;
      displayCategory = canon.displayCategory ?? product.category;
    }
    const groupKey = normalizeModelGroupKey(product);
    const candidates = await db
      .select()
      .from(schema.products)
      .where(
        isShowcaseOnly
          ? and(
              eq(schema.products.status, "draft"),
              eq(schema.products.catalogueVisible, true)
            )
          : isDraftPreview
          ? eq(schema.products.status, "draft")
          : eq(schema.products.status, "published")
      );
    const siblings = candidates.filter((c) => normalizeModelGroupKey(c) === groupKey);
    if (siblings.length > 1) {
      const siblingIds = siblings.map((s) => s.id);
      const siblingMap = new Map(siblings.map((s) => [s.id, s]));
      const allVars = await db
        .select()
        .from(schema.productVariants)
        .where(
          and(
            inArray(schema.productVariants.productId, siblingIds),
            eq(schema.productVariants.isArchived, false)
          )
        );
      variants = allVars.map((v) => {
        const owner = siblingMap.get(v.productId);
        const ownerCanon = owner ? resolveCanonicalPreviewModel(owner) : null;
        const { variantHint } = extractBaseModelDisplayName(owner?.name ?? "");
        const parsedHint = parseVariantHint(variantHint);
        return {
          ...v,
          sizeLabel:
            (!v.sizeLabel || v.sizeLabel === "Standard") &&
            (ownerCanon?.sizeHint || parsedHint.sizeLabel)
              ? (ownerCanon?.sizeHint || parsedHint.sizeLabel || v.sizeLabel)
              : v.sizeLabel,
          colourName:
            (!v.colourName || v.colourName === "Standard") &&
            (ownerCanon?.colourHint || parsedHint.colourName)
              ? (ownerCanon?.colourHint || parsedHint.colourName || v.colourName)
              : v.colourName,
        };
      });
      if (!canon) {
        const distinctHints = new Set(
          siblings
            .map((s) => extractBaseModelDisplayName(s.name).variantHint)
            .filter(Boolean)
        );
        const keepParenthetical =
          distinctHints.size === 1 && /^AC\d+$/i.test(Array.from(distinctHints)[0] || "");
        if (!keepParenthetical) {
          displayProductName = extractBaseModelDisplayName(product.name).baseName;
        }
      }
      if (product.images.length === 0) {
        if (isShowcaseOnly) {
          const withApprovedImg = siblings.find(
            (s) => s.images.length > 0 && hasApprovedPublicImages(s.specs)
          );
          if (withApprovedImg) siblingImages = withApprovedImg.images;
        } else {
          const withImg = siblings.find((s) => s.images.length > 0);
          if (withImg) siblingImages = withImg.images;
        }
      }
    }
  }

  const sandboxBuyableDetail = isDraftPreview && isDevPreviewBuyableEnabled();
  const rawVariants = variants.map((v) => {
    const dto = toPublicVariantDto(v);
    if (!isNonPublished) return dto;
    if (isShowcaseOnly) {
      // Public showcase: NEVER expose physical stock or enable online purchase.
      return { ...dto, availableOnline: 0, inStock: false };
    }
    if (sandboxBuyableDetail) {
      const sandboxAvail = Math.max(0, v.physicalStock - v.reservedStock);
      return {
        ...dto,
        availableOnline: sandboxAvail,
        inStock: sandboxAvail > 0,
        previewPhysicalStock: v.physicalStock,
      };
    }
    return { ...dto, availableOnline: 0, inStock: false, previewPhysicalStock: v.physicalStock };
  });
  const publicVariants = rawVariants.map((v) => {
    if (isNonPublished) return v;
    const promo = computePromotionForProduct({
      unitPricePaise: v.pricePaise,
      productId: product.id,
      productSlug: product.slug,
      category: product.category,
      brand: product.brand,
      promotions: activePromotions,
    });
    if (promo.promoDiscountPaise > 0) {
      return {
        ...v,
        compareAtPricePaise: Math.max(v.compareAtPricePaise ?? v.pricePaise, v.pricePaise),
        pricePaise: promo.effectivePricePaise,
      };
    }
    return v;
  });
  const ratingInfo = ratingMap.get(product.id);
  const staticSeed = isShowcaseOnly ? undefined : getProductBySlug(slug);
  const productPromo = isNonPublished
    ? { effectivePricePaise: product.pricePaise, promoDiscountPaise: 0, appliedPromotion: null }
    : computePromotionForProduct({
        unitPricePaise: product.pricePaise,
        productId: product.id,
        productSlug: product.slug,
        category: product.category,
        brand: product.brand,
        promotions: activePromotions,
      });

  const minPricePaise =
    publicVariants.length > 0
      ? Math.min(...publicVariants.map((v) => v.pricePaise))
      : productPromo.effectivePricePaise;
  const compareAtPaise =
    productPromo.promoDiscountPaise > 0
      ? Math.max(
          product.compareAtPricePaise ?? product.pricePaise,
          rawVariants.length > 0
            ? Math.min(...rawVariants.map((v) => v.pricePaise))
            : product.pricePaise
        )
      : product.compareAtPricePaise ??
        publicVariants.find(
          (v) => v.compareAtPricePaise && v.compareAtPricePaise > v.pricePaise
        )?.compareAtPricePaise ??
        null;

  const discountPercent =
    compareAtPaise && compareAtPaise > minPricePaise
      ? Math.round(((compareAtPaise - minPricePaise) / compareAtPaise) * 100)
      : null;

  const colourMap = new Map<
    string,
    { name: string; hex: string; front?: string; back?: string }
  >();
  for (const v of publicVariants) {
    if (!colourMap.has(v.colourName)) {
      const staticCol = staticSeed?.colours.find((c) => c.name === v.colourName);
      colourMap.set(v.colourName, {
        name: v.colourName,
        hex: v.colourHex || staticCol?.hex || "#161B19",
        front: staticCol?.front,
        back: staticCol?.back,
      });
    }
  }

  const sizeMap = new Map<string, boolean>();
  for (const v of publicVariants) {
    const prev = sizeMap.get(v.sizeLabel) ?? false;
    sizeMap.set(v.sizeLabel, prev || v.inStock);
  }

  const images = isShowcaseOnly
    ? hasApprovedPublicImages(product.specs) && product.images.length > 0
      ? product.images
      : siblingImages
    : product.images.length > 0
    ? product.images
    : siblingImages.length > 0
    ? siblingImages
    : isDraftPreview
    ? (() => {
        const ref = getDevReferenceImageUrl(product.slug, { previewActive: true });
        return ref ? [ref] : [];
      })()
    : staticSeed?.gallery ?? [staticSeed?.front ?? ""].filter(Boolean);

  const frontImg = images[0] || staticSeed?.front || "";
  const backImg = images[1] || staticSeed?.back || frontImg;

  const specs: Product["specs"] = {
    weight: String(product.specs?.weight ?? staticSeed?.specs.weight ?? ""),
    balance: String(product.specs?.balance ?? staticSeed?.specs.balance ?? ""),
    flex: String(product.specs?.flex ?? staticSeed?.specs.flex ?? ""),
    level: normalizeLevel(product.specs?.level ?? staticSeed?.specs.level),
    playStyle: normalizePlayStyle(
      product.specs?.playStyle ?? staticSeed?.specs.playStyle
    ),
    accessoryGroup: normalizeAccessoryGroup(
      product.specs?.accessoryGroup ??
        (product.category === "grips" ? "Grips" : undefined) ??
        staticSeed?.specs.accessoryGroup
    ),
    maxTensionLbs:
      typeof product.specs?.maxTensionLbs === "number"
        ? product.specs.maxTensionLbs
        : staticSeed?.specs.maxTensionLbs,
    minTensionLbs:
      typeof product.specs?.minTensionLbs === "number"
        ? product.specs.minTensionLbs
        : staticSeed?.specs.minTensionLbs,
    recommendedTension:
      product.specs?.recommendedTension ?? staticSeed?.specs.recommendedTension,
    factoryStringing:
      product.specs?.factoryStringing ?? staticSeed?.specs.factoryStringing,
    variantTensionLimits:
      product.specs?.variantTensionLimits ??
      staticSeed?.specs.variantTensionLimits,
    material: product.specs?.material ?? staticSeed?.specs.material,
    frameMaterial:
      product.specs?.frameMaterial ?? staticSeed?.specs.frameMaterial,
    shaftMaterial:
      product.specs?.shaftMaterial ?? staticSeed?.specs.shaftMaterial,
    cushioning: product.specs?.cushioning ?? staticSeed?.specs.cushioning,
    stability: product.specs?.stability ?? staticSeed?.specs.stability,
    fit: product.specs?.fit ?? staticSeed?.specs.fit,
    outsole: product.specs?.outsole ?? staticSeed?.specs.outsole,
    upperMaterial:
      product.specs?.upperMaterial ?? staticSeed?.specs.upperMaterial,
    dimensions: product.specs?.dimensions ?? staticSeed?.specs.dimensions,
    compartments:
      product.specs?.compartments ?? staticSeed?.specs.compartments,
    shoeCompartment:
      product.specs?.shoeCompartment ?? staticSeed?.specs.shoeCompartment,
    thermalProtection:
      product.specs?.thermalProtection ?? staticSeed?.specs.thermalProtection,
    intendedUsage:
      product.specs?.intendedUsage ?? staticSeed?.specs.intendedUsage,
    featherType: product.specs?.featherType ?? staticSeed?.specs.featherType,
    corkType: product.specs?.corkType ?? staticSeed?.specs.corkType,
    speed: product.specs?.speed ?? staticSeed?.specs.speed,
    gauge: product.specs?.gauge ?? staticSeed?.specs.gauge,
    length: product.specs?.length ?? staticSeed?.specs.length,
    taxConfirmed: product.specs?.taxConfirmed,
  };

  const category = normalizeStorefrontCategory(displayCategory);
  const priceInr = minPricePaise / 100;
  const compareAtInr =
    compareAtPaise && compareAtPaise > minPricePaise
      ? compareAtPaise / 100
      : undefined;

  const storefrontProduct: Product = {
    slug: product.slug,
    name: displayProductName,
    brand: displayBrand,
    series: product.series,
    category,
    description: product.description,
    price: priceInr,
    compareAtPrice: compareAtInr,
    front: frontImg,
    back: backImg,
    gallery: images,
    colours:
      colourMap.size > 0
        ? Array.from(colourMap.values())
        : staticSeed?.colours ?? [{ name: "Standard", hex: "#161B19" }],
    sizes:
      sizeMap.size > 0
        ? Array.from(sizeMap.entries()).map(([label, inStock]) => ({
            label,
            inStock,
          }))
        : staticSeed?.sizes ?? [{ label: "Standard", inStock: true }],
    specs,
    theme: product.theme === "dark" ? "dark" : "light",
    badges: isShowcaseOnly
      ? (product.badges ?? []).includes(SHOWCASE_VIEW_ONLY_BADGE)
        ? product.badges ?? []
        : [SHOWCASE_VIEW_ONLY_BADGE, ...(product.badges ?? [])]
      : isDraftPreview &&
        !sandboxBuyableDetail &&
        !(product.badges ?? []).includes(PREVIEW_DRAFT_BADGE)
      ? [PREVIEW_DRAFT_BADGE, ...(product.badges ?? [])]
      : product.badges ?? [],
    inStock:
      (!isNonPublished || sandboxBuyableDetail) &&
      publicVariants.some((v) => v.inStock),
  };

  return {
    product: storefrontProduct,
    liveMeta: {
      id: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      series: product.series,
      category,
      subcategory: product.subcategory || "",
      description: product.description,
      highlights: Array.isArray(product.highlights) ? product.highlights : [],
      specs,
      pricePaise: minPricePaise,
      compareAtPricePaise: compareAtPaise,
      discountPercent,
      hsnCode: product.hsnCode,
      gstRateBps: product.gstRateBps,
      images,
      model3dUrl: product.model3dUrl ?? null,
      seoTitle: product.seoTitle ?? null,
      seoDescription: product.seoDescription ?? null,
      ratingAverage: ratingInfo ? ratingInfo.ratingAverage : null,
      ratingCount: ratingInfo ? ratingInfo.ratingCount : 0,
      variants: publicVariants,
    },
  };
}
