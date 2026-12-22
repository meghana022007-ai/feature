import { type Product } from "@/data/products";
import { formatInrSmart } from "@/lib/format";
import {
  type FilterableProduct,
  type FilterableVariant,
  SHOE_UK_TO_CM,
} from "@/lib/collectionFilter";

export const MAX_COMPARE_ITEMS = 4;
export const COMPARE_STORAGE_KEY = "feathers_compare_v1";

export type CompareCategoryKind =
  | "racquets"
  | "shoes"
  | "bags"
  | "shuttles"
  | "strings"
  | "apparel"
  | "accessories";

export interface CompareSpecRow {
  key: string;
  label: string;
  values: string[];
  isDifferent: boolean;
}

export interface CompareSpecSection {
  id: string;
  title: string;
  kind: "common" | CompareCategoryKind;
  rows: CompareSpecRow[];
}

export interface CompareMatrixResult {
  isMixedCategory: boolean;
  distinctCategoryLabels: string[];
  commonRows: CompareSpecRow[];
  categorySections: CompareSpecSection[];
}

export interface CompareVariantResolution {
  colourOptions: Array<{ name: string; hex: string }>;
  sizeOptions: Array<{
    label: string;
    existsInColour: boolean;
    inStock: boolean;
  }>;
  requiresColourSelection: boolean;
  requiresSizeSelection: boolean;
  selectedColour: string;
  selectedSize: string;
  resolvedVariant: FilterableVariant | null;
  variantInvalidForColour: boolean;
  canAddToBag: boolean;
  actionHint: string | null;
  stockStatus: "in_stock" | "low_stock" | "out_of_stock" | "select_variant";
  unitPricePaise: number;
}

export function parseCompareSlugs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const slug = item.trim();
    if (!slug || seen.has(slug)) continue;
    // Basic slug sanity check
    if (!/^[a-z0-9][a-z0-9-_]*$/i.test(slug) || slug.length > 120) continue;
    seen.add(slug);
    unique.push(slug);
    if (unique.length >= MAX_COMPARE_ITEMS) break;
  }
  return unique;
}

export function parseCompareItemsQueryParam(
  itemsParam: string | null
): string[] {
  if (!itemsParam) return [];
  const parts = itemsParam.split(",").map((s) => s.trim());
  return parseCompareSlugs(parts);
}

export function getCompareCategoryKind(
  product: FilterableProduct
): CompareCategoryKind {
  const cat = product.category.toLowerCase();
  if (cat === "racquets") return "racquets";
  if (cat === "shoes") return "shoes";
  if (cat === "bags") return "bags";
  if (cat === "apparel") return "apparel";
  if (cat === "accessories") {
    const group = product.specs.accessoryGroup?.toLowerCase() ?? "";
    if (group === "shuttles") return "shuttles";
    if (group === "strings") return "strings";
    return "accessories";
  }
  return "accessories";
}

export function getCompareCategoryLabel(kind: CompareCategoryKind): string {
  switch (kind) {
    case "racquets":
      return "Rackets";
    case "shoes":
      return "Shoes";
    case "bags":
      return "Bags";
    case "shuttles":
      return "Shuttlecocks";
    case "strings":
      return "Strings";
    case "apparel":
      return "Apparel";
    case "accessories":
      return "Accessories";
  }
}

export function normalizeCompareTerm(raw: string | undefined | null): string {
  const clean = raw?.trim();
  if (!clean) return "Not specified";
  const lower = clean.toLowerCase();
  if (lower === "head heavy") return "Head-heavy";
  if (lower === "head light") return "Head-light";
  if (lower === "even balance") return "Even balance";
  if (lower === "extra stiff") return "Extra stiff";
  return clean;
}

export function getFriendlyAvailabilityLabel(
  product: FilterableProduct,
  variant?: FilterableVariant | null
): { status: "in_stock" | "low_stock" | "out_of_stock"; label: string } {
  if (variant) {
    if (!variant.inStock || variant.availableOnline <= 0) {
      return { status: "out_of_stock", label: "Out of stock" };
    }
    if (
      typeof variant.lowStockThreshold === "number" &&
      variant.availableOnline <= variant.lowStockThreshold
    ) {
      return { status: "low_stock", label: "Low stock" };
    }
    return { status: "in_stock", label: "In stock" };
  }

  if (!product.inStock || product.totalAvailable <= 0) {
    return { status: "out_of_stock", label: "Out of stock" };
  }

  const inStockVariants = product.variants.filter(
    (v) => v.inStock && v.availableOnline > 0
  );
  if (
    inStockVariants.length > 0 &&
    inStockVariants.every(
      (v) =>
        typeof v.lowStockThreshold === "number" &&
        v.availableOnline <= v.lowStockThreshold
    )
  ) {
    return { status: "low_stock", label: "Low stock" };
  }

  return { status: "in_stock", label: "In stock" };
}

function getUniqueVariantSizes(product: FilterableProduct): string[] {
  return Array.from(
    new Set(
      product.variants
        .map((v) => v.sizeLabel.trim())
        .filter((s) => Boolean(s) && s !== "Standard")
    )
  );
}

function getInStockVariantSizes(product: FilterableProduct): string[] {
  return Array.from(
    new Set(
      product.variants
        .filter((v) => v.inStock && v.availableOnline > 0)
        .map((v) => v.sizeLabel.trim())
        .filter((s) => Boolean(s) && s !== "Standard")
    )
  );
}

function extractGripSizes(product: FilterableProduct): string {
  const sizes = getUniqueVariantSizes(product);
  const grips = Array.from(
    new Set(
      sizes
        .map((s) => {
          const match = s.match(/\bG[3-6]\b/i);
          return match ? match[0].toUpperCase() : s;
        })
        .filter(Boolean)
    )
  );
  return grips.length > 0 ? grips.join(", ") : "Not specified";
}

function formatRacketTension(product: FilterableProduct): string {
  if (product.specs.recommendedTension?.trim()) {
    return product.specs.recommendedTension.trim();
  }
  const limits = product.specs.variantTensionLimits;
  if (limits && Object.keys(limits).length > 0) {
    return Object.entries(limits)
      .map(([weight, bound]) => `${weight}: ${bound.minLbs}–${bound.maxLbs} lbs`)
      .join(" · ");
  }
  if (
    typeof product.specs.minTensionLbs === "number" &&
    typeof product.specs.maxTensionLbs === "number"
  ) {
    return `${product.specs.minTensionLbs}–${product.specs.maxTensionLbs} lbs`;
  }
  if (typeof product.specs.maxTensionLbs === "number") {
    return `Up to ${product.specs.maxTensionLbs} lbs`;
  }
  return "Not specified";
}

function computeRowDifference(
  values: string[],
  applicableMask?: boolean[]
): boolean {
  const comparable: string[] = [];
  for (let i = 0; i < values.length; i += 1) {
    if (applicableMask && !applicableMask[i]) continue;
    comparable.push(values[i].trim().toLowerCase());
  }
  if (comparable.length < 2) return false;
  return new Set(comparable).size > 1;
}

function makeRow(
  key: string,
  label: string,
  items: FilterableProduct[],
  getter: (product: FilterableProduct) => string,
  applicableMask?: boolean[]
): CompareSpecRow {
  const values = items.map((item, idx) =>
    applicableMask && !applicableMask[idx] ? "—" : getter(item)
  );
  return {
    key,
    label,
    values,
    isDifferent: computeRowDifference(values, applicableMask),
  };
}

export function buildComparisonMatrix(
  items: FilterableProduct[]
): CompareMatrixResult {
  if (items.length === 0) {
    return {
      isMixedCategory: false,
      distinctCategoryLabels: [],
      commonRows: [],
      categorySections: [],
    };
  }

  const kinds = items.map(getCompareCategoryKind);
  const uniqueKinds = Array.from(new Set(kinds));
  const isMixedCategory = uniqueKinds.length > 1;
  const distinctCategoryLabels = uniqueKinds.map(getCompareCategoryLabel);

  const anyHasRatings = items.some(
    (p) => (p.ratingCount ?? 0) > 0 && p.ratingAverage != null
  );

  const commonRows: CompareSpecRow[] = [
    makeRow("brand", "Brand", items, (p) => p.brand || "Not specified"),
    makeRow("category", "Category", items, (p) =>
      getCompareCategoryLabel(getCompareCategoryKind(p))
    ),
    makeRow("price", "Selling price", items, (p) =>
      formatInrSmart(p.pricePaise)
    ),
    makeRow("availability", "Availability", items, (p) =>
      getFriendlyAvailabilityLabel(p).label
    ),
  ];

  if (anyHasRatings) {
    commonRows.push(
      makeRow("rating", "Customer rating", items, (p) =>
        (p.ratingCount ?? 0) > 0 && p.ratingAverage != null
          ? `${p.ratingAverage.toFixed(1)} ★ (${p.ratingCount})`
          : "No reviews yet"
      )
    );
  }

  const categorySections: CompareSpecSection[] = [];

  for (const kind of uniqueKinds) {
    const mask = kinds.map((k) => k === kind);

    if (kind === "racquets") {
      const rows: CompareSpecRow[] = [
        makeRow(
          "racket_weight",
          "Weight",
          items,
          (p) => p.specs.weight || "Not specified",
          mask
        ),
        makeRow(
          "racket_balance",
          "Balance",
          items,
          (p) => normalizeCompareTerm(p.specs.balance),
          mask
        ),
        makeRow(
          "racket_flex",
          "Shaft flexibility",
          items,
          (p) => normalizeCompareTerm(p.specs.flex),
          mask
        ),
        makeRow("racket_grip", "Grip size", items, extractGripSizes, mask),
        makeRow(
          "racket_frame_mat",
          "Frame material",
          items,
          (p) => p.specs.frameMaterial?.trim() || "Not specified",
          mask
        ),
        makeRow(
          "racket_shaft_mat",
          "Shaft material",
          items,
          (p) => p.specs.shaftMaterial?.trim() || "Not specified",
          mask
        ),
        makeRow(
          "racket_tension",
          "Recommended string tension",
          items,
          formatRacketTension,
          mask
        ),
        makeRow(
          "racket_level",
          "Playing level",
          items,
          (p) => p.specs.level || "Not specified",
          mask
        ),
        makeRow(
          "racket_style",
          "Playing style",
          items,
          (p) => p.specs.playStyle || "Not specified",
          mask
        ),
      ];

      categorySections.push({
        id: "section-racquets",
        title: "Racket specifications",
        kind: "racquets",
        rows,
      });
    } else if (kind === "shoes") {
      const rows: CompareSpecRow[] = [
        makeRow(
          "shoe_sizes",
          "Available sizes",
          items,
          (p) => {
            const avail = getInStockVariantSizes(p);
            if (avail.length === 0) return "Out of stock";
            return avail
              .map((sz) => (SHOE_UK_TO_CM[sz] ? `${sz}` : sz))
              .join(", ");
          },
          mask
        ),
        makeRow(
          "shoe_weight",
          "Weight",
          items,
          (p) => p.specs.weight || "Not specified",
          mask
        ),
        makeRow(
          "shoe_cushioning",
          "Cushioning",
          items,
          (p) => p.specs.cushioning?.trim() || p.specs.flex || "Not specified",
          mask
        ),
        makeRow(
          "shoe_stability",
          "Stability",
          items,
          (p) => p.specs.stability?.trim() || p.specs.balance || "Not specified",
          mask
        ),
        makeRow(
          "shoe_fit",
          "Fit",
          items,
          (p) => p.specs.fit?.trim() || "Not specified",
          mask
        ),
        makeRow(
          "shoe_outsole",
          "Outsole",
          items,
          (p) => p.specs.outsole?.trim() || "Not specified",
          mask
        ),
        makeRow(
          "shoe_upper",
          "Upper material",
          items,
          (p) => p.specs.upperMaterial?.trim() || "Not specified",
          mask
        ),
      ];

      categorySections.push({
        id: "section-shoes",
        title: "Shoe specifications",
        kind: "shoes",
        rows,
      });
    } else if (kind === "bags") {
      const rows: CompareSpecRow[] = [
        makeRow(
          "bag_capacity",
          "Racket capacity",
          items,
          (p) => {
            const caps = getUniqueVariantSizes(p);
            return caps.length > 0 ? caps.join(", ") : "Not specified";
          },
          mask
        ),
        makeRow(
          "bag_dimensions",
          "Dimensions",
          items,
          (p) => p.specs.dimensions?.trim() || "Not specified",
          mask
        ),
        makeRow(
          "bag_compartments",
          "Compartments",
          items,
          (p) => p.specs.compartments?.trim() || p.specs.balance || "Not specified",
          mask
        ),
        makeRow(
          "bag_material",
          "Material",
          items,
          (p) => p.specs.material?.trim() || p.specs.flex || "Not specified",
          mask
        ),
        makeRow(
          "bag_shoe_compartment",
          "Shoe compartment",
          items,
          (p) => {
            if (p.specs.shoeCompartment) return p.specs.shoeCompartment;
            if (/shoe/i.test(p.specs.balance || "")) return "Dedicated shoe compartment";
            return "Not specified";
          },
          mask
        ),
        makeRow(
          "bag_thermal",
          "Thermal protection",
          items,
          (p) => {
            if (p.specs.thermalProtection) return p.specs.thermalProtection;
            if (/thermo/i.test(p.specs.balance || "")) return "Thermo-lined compartment";
            return "Not specified";
          },
          mask
        ),
      ];

      categorySections.push({
        id: "section-bags",
        title: "Bag specifications",
        kind: "bags",
        rows,
      });
    } else if (kind === "shuttles") {
      const rows: CompareSpecRow[] = [
        makeRow(
          "shuttle_material",
          "Material",
          items,
          (p) => {
            const firstCol = p.variants[0]?.colourName || "";
            const mat = firstCol.includes("/")
              ? firstCol.split("/")[0].trim()
              : "";
            const combined = [
              p.specs.featherType,
              p.specs.corkType ? `${p.specs.corkType} cork` : "",
              mat,
              p.specs.flex,
            ].filter(Boolean);
            return combined.length > 0
              ? Array.from(new Set(combined)).join(" · ")
              : "Not specified";
          },
          mask
        ),
        makeRow(
          "shuttle_speed",
          "Speed",
          items,
          (p) => {
            const speeds = getUniqueVariantSizes(p);
            if (speeds.length > 0) return speeds.join(", ");
            return p.specs.speed?.trim() || "Not specified";
          },
          mask
        ),
        makeRow(
          "shuttle_qty",
          "Quantity per tube",
          items,
          (p) => p.specs.weight || "Not specified",
          mask
        ),
        makeRow(
          "shuttle_usage",
          "Intended usage",
          items,
          (p) => {
            const parts = [
              p.specs.intendedUsage,
              p.specs.balance,
              p.specs.level ? `${p.specs.level} play` : "",
            ].filter(Boolean);
            return parts.length > 0 ? parts.join(" · ") : "Not specified";
          },
          mask
        ),
        makeRow(
          "shuttle_variants",
          "Available variants",
          items,
          (p) => {
            const avail = p.variants
              .filter((v) => v.inStock && v.availableOnline > 0)
              .map((v) => v.sizeLabel);
            const unique = Array.from(new Set(avail));
            return unique.length > 0 ? unique.join(", ") : "Out of stock";
          },
          mask
        ),
      ];

      categorySections.push({
        id: "section-shuttles",
        title: "Shuttlecock specifications",
        kind: "shuttles",
        rows,
      });
    } else if (kind === "strings") {
      const rows: CompareSpecRow[] = [
        makeRow(
          "string_gauge",
          "Gauge",
          items,
          (p) => p.specs.gauge?.trim() || p.specs.weight || "Not specified",
          mask
        ),
        makeRow(
          "string_material",
          "Material",
          items,
          (p) => p.specs.material || p.specs.flex || "Not specified",
          mask
        ),
        makeRow(
          "string_length",
          "Length",
          items,
          (p) => {
            if (p.specs.length?.trim()) return p.specs.length.trim();
            const rawSize = p.variants[0]?.sizeLabel || "";
            if (!rawSize) return "Not specified";
            if (rawSize.includes("×")) {
              return rawSize.split("×")[1]?.trim() || rawSize;
            }
            return rawSize;
          },
          mask
        ),
        makeRow(
          "string_perf",
          "Performance characteristics",
          items,
          (p) => p.specs.balance || "Not specified",
          mask
        ),
      ];

      categorySections.push({
        id: "section-strings",
        title: "String specifications",
        kind: "strings",
        rows,
      });
    } else if (kind === "apparel") {
      const rows: CompareSpecRow[] = [
        makeRow(
          "apparel_sizes",
          "Available sizes",
          items,
          (p) => {
            const avail = getInStockVariantSizes(p);
            return avail.length > 0 ? avail.join(", ") : "Out of stock";
          },
          mask
        ),
        makeRow(
          "apparel_fabric",
          "Material / weight",
          items,
          (p) =>
            [p.specs.material || p.specs.flex, p.specs.weight]
              .filter(Boolean)
              .join(" · ") || "Not specified",
          mask
        ),
        makeRow(
          "apparel_tech",
          "Comfort & cooling",
          items,
          (p) => p.specs.balance || "Not specified",
          mask
        ),
        makeRow(
          "apparel_level",
          "Playing level",
          items,
          (p) => p.specs.level || "Not specified",
          mask
        ),
      ];

      categorySections.push({
        id: "section-apparel",
        title: "Apparel specifications",
        kind: "apparel",
        rows,
      });
    } else {
      const rows: CompareSpecRow[] = [
        makeRow(
          "acc_group",
          "Product type",
          items,
          (p) => p.specs.accessoryGroup || "Accessory",
          mask
        ),
        makeRow(
          "acc_spec",
          "Dimensions / specification",
          items,
          (p) => {
            const sizes = getUniqueVariantSizes(p);
            return (
              [p.specs.weight, sizes[0]].filter(Boolean).join(" · ") ||
              "Not specified"
            );
          },
          mask
        ),
        makeRow(
          "acc_feature",
          "Feature / profile",
          items,
          (p) => p.specs.balance || "Not specified",
          mask
        ),
        makeRow(
          "acc_material",
          "Material",
          items,
          (p) => p.specs.material || p.specs.flex || "Not specified",
          mask
        ),
      ];

      categorySections.push({
        id: "section-accessories",
        title: "Accessory specifications",
        kind: "accessories",
        rows,
      });
    }
  }

  return {
    isMixedCategory,
    distinctCategoryLabels,
    commonRows,
    categorySections,
  };
}

export function getVariantHeadingForProduct(product: FilterableProduct): string {
  const cat = product.category.toLowerCase();
  if (cat === "shoes") return "Size (UK)";
  if (cat === "racquets") return "Weight & grip";
  if (cat === "bags") return "Capacity";
  if (cat === "apparel") return "Size";
  if (
    cat === "accessories" &&
    product.specs.accessoryGroup?.toLowerCase() === "shuttles"
  ) {
    return "Speed";
  }
  return "Option";
}

function getCategoryVariantInstruction(
  product: FilterableProduct,
  missingColour: boolean,
  missingSize: boolean
): string {
  const cat = product.category.toLowerCase();
  const group = product.specs.accessoryGroup?.toLowerCase() ?? "";

  if (cat === "racquets") {
    if (missingColour && missingSize) return "Choose your racket variant";
    if (missingColour) return "Choose a racket colour";
    return "Choose weight & grip";
  }

  if (cat === "shoes") {
    if (missingColour && missingSize) return "Choose your shoe size and colour";
    if (missingColour) return "Choose a shoe colour";
    return "Choose UK shoe size";
  }

  if (cat === "bags") {
    if (missingColour && missingSize) return "Choose your bag option";
    if (missingColour) return "Choose a bag colour";
    return "Choose bag capacity";
  }

  if (cat === "apparel") {
    if (missingColour && missingSize) return "Choose your size and colour";
    if (missingColour) return "Choose a colour";
    return "Choose your size";
  }

  if (cat === "accessories" && group === "shuttles") {
    if (missingColour && missingSize) return "Choose shuttle speed and variant";
    if (missingColour) return "Choose shuttle variant";
    return "Choose shuttle speed";
  }

  if (cat === "accessories" && group === "strings") {
    if (missingColour && missingSize) return "Choose string option";
    if (missingColour) return "Choose string colour";
    return "Choose string length";
  }

  if (missingColour && missingSize) return "Choose accessory option";
  if (missingColour) return "Choose a colour";
  return "Choose an option";
}

/**
 * Resolves explicit colour and size selections against live backend variants.
 * Never auto-selects an arbitrary variant when multiple choices exist;
 * requires deliberate customer selection before Add to Bag.
 */
export function resolveCompareVariantSelection(
  product: FilterableProduct,
  chosenColour?: string,
  chosenSize?: string
): CompareVariantResolution {
  const variants = product.variants ?? [];

  const colourMap = new Map<string, string>();
  for (const v of variants) {
    if (!colourMap.has(v.colourName)) {
      colourMap.set(v.colourName, v.colourHex || "#162332");
    }
  }
  const colourOptions = Array.from(colourMap.entries()).map(([name, hex]) => ({
    name,
    hex,
  }));

  const uniqueSizes = Array.from(new Set(variants.map((v) => v.sizeLabel)));

  const requiresColourSelection = colourOptions.length > 1;
  const requiresSizeSelection = uniqueSizes.length > 1;

  const selectedColour = requiresColourSelection
    ? chosenColour && colourOptions.some((c) => c.name === chosenColour)
      ? chosenColour
      : ""
    : colourOptions[0]?.name ?? "";

  const selectedSize = requiresSizeSelection
    ? chosenSize && uniqueSizes.includes(chosenSize)
      ? chosenSize
      : ""
    : uniqueSizes[0] ?? "";

  const sizeOptions = uniqueSizes.map((label) => {
    if (selectedColour) {
      const match = variants.find(
        (v) => v.colourName === selectedColour && v.sizeLabel === label
      );
      return {
        label,
        existsInColour: Boolean(match),
        inStock: Boolean(match && match.inStock && match.availableOnline > 0),
      };
    }
    const anyForSize = variants.filter((v) => v.sizeLabel === label);
    return {
      label,
      existsInColour: anyForSize.length > 0,
      inStock: anyForSize.some((v) => v.inStock && v.availableOnline > 0),
    };
  });

  const resolvedVariant =
    selectedColour && selectedSize
      ? variants.find(
          (v) =>
            v.colourName === selectedColour && v.sizeLabel === selectedSize
        ) ?? null
      : null;

  const variantInvalidForColour = Boolean(
    selectedColour && selectedSize && !resolvedVariant
  );

  const missingColour = requiresColourSelection && !selectedColour;
  const missingSize = requiresSizeSelection && !selectedSize;

  let actionHint: string | null = null;
  let canAddToBag = false;
  let stockStatus: CompareVariantResolution["stockStatus"] = "select_variant";

  if (!product.inStock || product.totalAvailable <= 0) {
    stockStatus = "out_of_stock";
    actionHint = "Out of stock";
  } else if (missingColour || missingSize) {
    stockStatus = "select_variant";
    actionHint = getCategoryVariantInstruction(
      product,
      missingColour,
      missingSize
    );
  } else if (variantInvalidForColour || !resolvedVariant) {
    stockStatus = "out_of_stock";
    actionHint = "Unavailable combination";
  } else {
    const avail = getFriendlyAvailabilityLabel(product, resolvedVariant);
    stockStatus = avail.status;
    canAddToBag = avail.status !== "out_of_stock";
    if (!canAddToBag) {
      actionHint = "Out of stock";
    }
  }

  return {
    colourOptions,
    sizeOptions,
    requiresColourSelection,
    requiresSizeSelection,
    selectedColour,
    selectedSize,
    resolvedVariant,
    variantInvalidForColour,
    canAddToBag,
    actionHint,
    stockStatus,
    unitPricePaise: resolvedVariant
      ? resolvedVariant.pricePaise
      : product.pricePaise,
  };
}

export function resolveProductThumbnail(
  product: FilterableProduct,
  staticProduct?: Product,
  selectedColour?: string
): string {
  if (selectedColour && staticProduct) {
    const matched = staticProduct.colours.find(
      (c) => c.name === selectedColour
    );
    if (matched?.front) return matched.front;
  }
  return product.images[0] || staticProduct?.front || "";
}
