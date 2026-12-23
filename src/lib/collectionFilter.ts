import { PRODUCTS, Product } from "@/data/products";

export type SortOption =
  | "featured"
  | "newest"
  | "price_asc"
  | "price_desc"
  | "name_asc"
  | "rating_desc"
  | "discount_desc";

export interface FilterableVariant {
  id: string;
  productId?: string;
  sku: string;
  title: string;
  colourName: string;
  colourHex: string;
  sizeLabel: string;
  pricePaise: number;
  inStock: boolean;
  availableOnline: number;
  lowStockThreshold?: number;
  /** Strictly populated only in dev-only draft preview mode; never on public storefront. */
  previewPhysicalStock?: number;
}

export interface FilterableProduct {
  id: string;
  slug: string;
  name: string;
  brand: string;
  series: string;
  category: string;
  description?: string;
  pricePaise: number;
  compareAtPricePaise: number | null;
  hsnCode?: string;
  gstRateBps?: number;
  theme?: string;
  badges: string[];
  specs: {
    weight: string;
    balance: string;
    flex: string;
    level: string;
    playStyle?: string;
    accessoryGroup?: string;
    factoryStringing?: string;
    minTensionLbs?: number;
    maxTensionLbs?: number;
    recommendedTension?: string;
    variantTensionLimits?: Record<string, { minLbs: number; maxLbs: number }>;
    frameMaterial?: string;
    shaftMaterial?: string;
    cushioning?: string;
    stability?: string;
    fit?: string;
    outsole?: string;
    upperMaterial?: string;
    dimensions?: string;
    compartments?: string;
    material?: string;
    shoeCompartment?: string;
    thermalProtection?: string;
    intendedUsage?: string;
    featherType?: string;
    corkType?: string;
    speed?: string;
    gauge?: string;
    length?: string;
    taxConfirmed?: boolean;
  };
  images: string[];
  /** Strictly dev-only reference alignment transform; never set in production. */
  devImageTransform?: { rotateDeg: number; scale?: number; whiteLift?: boolean };
  variants: FilterableVariant[];
  totalAvailable: number;
  inStock: boolean;
  ratingAverage?: number | null;
  ratingCount?: number;
  createdAt?: string | null;
}

export interface CollectionFilterState {
  q: string;
  category: string;
  brands: string[];
  series: string[];
  weights: string[];
  balances: string[];
  flexes: string[];
  levels: string[];
  playStyles: string[];
  gripSizes: string[];
  sizes: string[];
  cms: string[];
  colours: string[];
  groups: string[];
  features: string[];
  minPrice?: number;
  maxPrice?: number;
  inStockOnly: boolean;
  sort: SortOption;
}

export interface CollectionFacets {
  categories: Record<string, number>;
  brands: Record<string, number>;
  series: Record<string, number>;
  weights: Record<string, number>;
  balances: Record<string, number>;
  flexes: Record<string, number>;
  levels: Record<string, number>;
  playStyles: Record<string, number>;
  gripSizes: Record<string, number>;
  sizes: Record<string, number>;
  cms: Record<string, number>;
  colours: Record<string, number>;
  groups: Record<string, number>;
  features: Record<string, number>;
  priceRange: { min: number; max: number };
  inStockCount: number;
  totalMatched: number;
  hasRatings: boolean;
  hasDiscounts: boolean;
}

export const SHOE_UK_TO_CM: Record<string, string> = {
  "UK 6": "24.5 cm",
  "UK 6.5": "25.0 cm",
  "UK 7": "25.5 cm",
  "UK 7.5": "26.0 cm",
  "UK 8": "26.5 cm",
  "UK 8.5": "27.0 cm",
  "UK 9": "27.5 cm",
  "UK 9.5": "28.0 cm",
  "UK 10": "28.5 cm",
  "UK 10.5": "29.0 cm",
  "UK 11": "29.5 cm",
  "UK 12": "30.5 cm",
};

const CATALOG_INDEX_MAP = new Map<string, number>(
  PRODUCTS.map((p, idx) => [p.slug, idx])
);

export function createEmptyFilterState(
  category = "all"
): CollectionFilterState {
  return {
    q: "",
    category,
    brands: [],
    series: [],
    weights: [],
    balances: [],
    flexes: [],
    levels: [],
    playStyles: [],
    gripSizes: [],
    sizes: [],
    cms: [],
    colours: [],
    groups: [],
    features: [],
    minPrice: undefined,
    maxPrice: undefined,
    inStockOnly: false,
    sort: "featured",
  };
}

function splitParamValues(val: string | null): string[] {
  if (!val) return [];
  return val
    .split(",")
    .map((s) => s.trim())
    .filter((s) => Boolean(s) && s.toLowerCase() !== "all");
}

function uniqueStrings(arr: string[]): string[] {
  return Array.from(new Set(arr.filter(Boolean)));
}

export function isPreviewDraftProduct(p: FilterableProduct): boolean {
  return (
    p.badges.includes("PREVIEW · DRAFT") || p.badges.includes("IN-STORE ONLY")
  );
}

/**
 * In normal public/production mode, uses actual available online stock (p.inStock).
 * In isolated dev preview mode only, reflects positive physical stock so the
 * "In Stock Only" filter matches displayed preview quantities without enabling purchases.
 */
export function hasDisplayableStock(p: FilterableProduct): boolean {
  if (p.badges.includes("IN-STORE ONLY")) {
    return false;
  }
  if (p.badges.includes("PREVIEW · DRAFT")) {
    return p.variants.some((v) => (v.previewPhysicalStock ?? 0) > 0);
  }
  return p.inStock;
}

export function variantHasDisplayableStock(
  p: FilterableProduct,
  v: FilterableVariant
): boolean {
  if (isPreviewDraftProduct(p)) {
    return (v.previewPhysicalStock ?? 0) > 0;
  }
  return v.inStock;
}

export function extractRacquetWeightClasses(p: FilterableProduct): string[] {
  const classes = new Set<string>();
  const sources = [
    p.specs.weight,
    ...p.variants.map((v) => v.sizeLabel),
  ];
  for (const src of sources) {
    const matches = src.match(/\b([2-6]U)\b/gi);
    if (matches) {
      matches.forEach((m) => classes.add(m.toUpperCase()));
    }
  }
  return Array.from(classes);
}

export function extractRacquetGripSizes(p: FilterableProduct): string[] {
  const grips = new Set<string>();
  for (const v of p.variants) {
    const matches = v.sizeLabel.match(/\b(G[4-6])\b/gi);
    if (matches) {
      matches.forEach((m) => grips.add(m.toUpperCase()));
    }
  }
  return Array.from(grips);
}

export function extractProductSizes(p: FilterableProduct): string[] {
  const set = new Set<string>();
  for (const v of p.variants) {
    if (v.sizeLabel) set.add(v.sizeLabel);
  }
  return Array.from(set);
}

export function extractProductColours(p: FilterableProduct): string[] {
  const set = new Set<string>();
  for (const v of p.variants) {
    if (v.colourName) set.add(v.colourName);
  }
  return Array.from(set);
}

export function extractShoeCentimetres(p: FilterableProduct): string[] {
  const set = new Set<string>();
  for (const v of p.variants) {
    const cm = SHOE_UK_TO_CM[v.sizeLabel];
    if (cm) set.add(cm);
  }
  return Array.from(set);
}

export function extractProductFeatures(p: FilterableProduct): string[] {
  const cat = p.category.toLowerCase();
  if (cat === "shoes" || cat === "bags") {
    return uniqueStrings([p.specs.balance, p.specs.flex]);
  }
  return [];
}

export function extractProductGroup(p: FilterableProduct): string | null {
  const cat = p.category.toLowerCase();
  if (cat === "accessories") {
    return p.specs.accessoryGroup || p.series || null;
  }
  if (cat === "bags") {
    return p.series || null;
  }
  return null;
}

export function parseCollectionFilterParams(
  params: URLSearchParams,
  fallbackCategory = "all"
): CollectionFilterState {
  const category = (
    params.get("category") ?? fallbackCategory
  ).trim().toLowerCase() || "all";

  const brands = splitParamValues(params.get("brand"));
  const series = splitParamValues(params.get("series"));
  const weights = splitParamValues(params.get("weight")).map((w) =>
    w.toUpperCase()
  );
  const balances = splitParamValues(params.get("balance"));
  const flexes = splitParamValues(params.get("flex"));
  const levels = splitParamValues(params.get("level"));
  const playStyles = splitParamValues(params.get("playStyle"));
  const gripSizes = splitParamValues(params.get("grip")).map((g) =>
    g.toUpperCase()
  );
  const sizes = splitParamValues(params.get("size"));
  const cms = splitParamValues(params.get("cm"));
  const colours = splitParamValues(params.get("colour"));
  const groups = splitParamValues(params.get("group"));
  const features = splitParamValues(params.get("feature"));

  // Map mega-menu & legacy query params seamlessly
  const styleParam = splitParamValues(params.get("style"));
  for (const s of styleParam) {
    const lower = s.toLowerCase();
    if (category === "shoes") {
      if (lower === "speed") features.push("Featherweight");
      else if (lower === "balanced")
        features.push("All-Round", "Locked Stability");
      else if (lower === "cushion") features.push("Max Cushion");
      else features.push(s);
    } else {
      if (lower === "attacking") playStyles.push("Attacking");
      else if (lower === "speed") playStyles.push("Speed");
      else if (lower === "balanced" || lower === "all-round")
        playStyles.push("Balanced");
      else if (lower === "defensive") playStyles.push("Defensive");
      else playStyles.push(s);
    }
  }

  const capacityParam = splitParamValues(params.get("capacity"));
  for (const cap of capacityParam) {
    if (/^\d+$/.test(cap)) sizes.push(`${cap}-Racquet`);
    else sizes.push(cap);
  }

  // Handle legacy feature/finish values from mega menu
  const normalizedFeatures: string[] = [];
  for (const f of features) {
    const fl = f.toLowerCase();
    if (fl === "thermo") normalizedFeatures.push("Thermo Lined", "Thermo Guard");
    else if (fl === "shoe-pocket") normalizedFeatures.push("Shoe Tunnel");
    else normalizedFeatures.push(f);
  }
  const finishParam = splitParamValues(params.get("finish"));
  for (const fin of finishParam) {
    const fl = fin.toLowerCase();
    if (fl === "molded") normalizedFeatures.push("Molded Shell");
    else if (fl === "canvas")
      normalizedFeatures.push("Soft Carry", "Structured", "Reinforced");
    else normalizedFeatures.push(fin);
  }

  // Handle FindYourGear `?series=Shuttles` on accessories
  const normalizedSeries: string[] = [];
  for (const sr of series) {
    if (category === "accessories") {
      groups.push(sr);
    } else {
      normalizedSeries.push(sr);
    }
  }

  const minRaw = params.get("minPrice");
  const maxRaw = params.get("maxPrice");
  const minPrice =
    minRaw && !Number.isNaN(Number(minRaw)) && Number(minRaw) > 0
      ? Number(minRaw)
      : undefined;
  const maxPrice =
    maxRaw && !Number.isNaN(Number(maxRaw)) && Number(maxRaw) > 0
      ? Number(maxRaw)
      : undefined;

  const rawSort = (params.get("sort") ?? "featured").trim() as SortOption;
  const validSorts: SortOption[] = [
    "featured",
    "newest",
    "price_asc",
    "price_desc",
    "name_asc",
    "rating_desc",
    "discount_desc",
  ];

  return {
    q: (params.get("q") ?? "").trim().slice(0, 100),
    category,
    brands: uniqueStrings(brands),
    series: uniqueStrings(normalizedSeries),
    weights: uniqueStrings(weights),
    balances: uniqueStrings(balances),
    flexes: uniqueStrings(flexes),
    levels: uniqueStrings(levels),
    playStyles: uniqueStrings(playStyles),
    gripSizes: uniqueStrings(gripSizes),
    sizes: uniqueStrings(sizes),
    cms: uniqueStrings(cms),
    colours: uniqueStrings(colours),
    groups: uniqueStrings(groups),
    features: uniqueStrings(normalizedFeatures),
    minPrice,
    maxPrice,
    inStockOnly: params.get("inStock") === "true",
    sort: validSorts.includes(rawSort) ? rawSort : "featured",
  };
}

export function serializeCollectionFilterParams(
  state: CollectionFilterState,
  includeCategory = false
): URLSearchParams {
  const params = new URLSearchParams();
  if (includeCategory && state.category && state.category !== "all") {
    params.set("category", state.category);
  }
  if (state.q) params.set("q", state.q);
  if (state.brands.length) params.set("brand", state.brands.join(","));
  if (state.series.length) params.set("series", state.series.join(","));
  if (state.weights.length) params.set("weight", state.weights.join(","));
  if (state.balances.length) params.set("balance", state.balances.join(","));
  if (state.flexes.length) params.set("flex", state.flexes.join(","));
  if (state.levels.length) params.set("level", state.levels.join(","));
  if (state.playStyles.length)
    params.set("playStyle", state.playStyles.join(","));
  if (state.gripSizes.length)
    params.set("grip", state.gripSizes.join(","));
  if (state.sizes.length) params.set("size", state.sizes.join(","));
  if (state.cms.length) params.set("cm", state.cms.join(","));
  if (state.colours.length) params.set("colour", state.colours.join(","));
  if (state.groups.length) params.set("group", state.groups.join(","));
  if (state.features.length) params.set("feature", state.features.join(","));
  if (state.minPrice !== undefined)
    params.set("minPrice", String(Math.round(state.minPrice)));
  if (state.maxPrice !== undefined)
    params.set("maxPrice", String(Math.round(state.maxPrice)));
  if (state.inStockOnly) params.set("inStock", "true");
  if (state.sort && state.sort !== "featured") params.set("sort", state.sort);
  return params;
}

export function computeFacets(
  pool: FilterableProduct[],
  category: string
): CollectionFacets {
  const categories: Record<string, number> = {};
  const brands: Record<string, number> = {};
  const series: Record<string, number> = {};
  const weights: Record<string, number> = {};
  const balances: Record<string, number> = {};
  const flexes: Record<string, number> = {};
  const levels: Record<string, number> = {};
  const playStyles: Record<string, number> = {};
  const gripSizes: Record<string, number> = {};
  const sizes: Record<string, number> = {};
  const cms: Record<string, number> = {};
  const colours: Record<string, number> = {};
  const groups: Record<string, number> = {};
  const features: Record<string, number> = {};

  let minPrice = Infinity;
  let maxPrice = 0;
  let inStockCount = 0;
  let hasRatings = false;
  let hasDiscounts = false;

  const targetPool =
    category && category !== "all"
      ? pool.filter((p) => p.category.toLowerCase() === category)
      : pool;

  for (const p of pool) {
    categories[p.category] = (categories[p.category] ?? 0) + 1;
  }

  for (const p of targetPool) {
    const rawBrand = p.brand.trim();
    const normBrand =
      rawBrand.toLowerCase() === "lining" || rawBrand.toLowerCase() === "li-ning"
        ? "Li-Ning"
        : rawBrand;
    if (normBrand && normBrand.toLowerCase() !== "brand pending") {
      brands[normBrand] = (brands[normBrand] ?? 0) + 1;
    }
    if (p.series && p.series.trim()) {
      series[p.series] = (series[p.series] ?? 0) + 1;
    }
    if (p.specs.level) {
      levels[p.specs.level] = (levels[p.specs.level] ?? 0) + 1;
    }
    if (p.category === "racquets") {
      for (const w of extractRacquetWeightClasses(p)) {
        weights[w] = (weights[w] ?? 0) + 1;
      }
      if (p.specs.balance) {
        balances[p.specs.balance] = (balances[p.specs.balance] ?? 0) + 1;
      }
      if (p.specs.flex) {
        flexes[p.specs.flex] = (flexes[p.specs.flex] ?? 0) + 1;
      }
      if (p.specs.playStyle) {
        playStyles[p.specs.playStyle] =
          (playStyles[p.specs.playStyle] ?? 0) + 1;
      }
      for (const g of extractRacquetGripSizes(p)) {
        gripSizes[g] = (gripSizes[g] ?? 0) + 1;
      }
    }

    for (const sz of extractProductSizes(p)) {
      sizes[sz] = (sizes[sz] ?? 0) + 1;
    }
    for (const cm of extractShoeCentimetres(p)) {
      cms[cm] = (cms[cm] ?? 0) + 1;
    }
    for (const col of extractProductColours(p)) {
      colours[col] = (colours[col] ?? 0) + 1;
    }
    const grp = extractProductGroup(p);
    if (grp) {
      groups[grp] = (groups[grp] ?? 0) + 1;
    }
    for (const ft of extractProductFeatures(p)) {
      features[ft] = (features[ft] ?? 0) + 1;
    }

    const priceInr = p.pricePaise / 100;
    if (priceInr < minPrice) minPrice = priceInr;
    if (priceInr > maxPrice) maxPrice = priceInr;
    if (hasDisplayableStock(p)) inStockCount += 1;
    if ((p.ratingCount ?? 0) > 0 && p.ratingAverage != null) {
      hasRatings = true;
    }
    if (p.compareAtPricePaise && p.compareAtPricePaise > p.pricePaise) {
      hasDiscounts = true;
    }
  }

  return {
    categories,
    brands,
    series,
    weights,
    balances,
    flexes,
    levels,
    playStyles,
    gripSizes,
    sizes,
    cms,
    colours,
    groups,
    features,
    priceRange: {
      min: Number.isFinite(minPrice) ? minPrice : 0,
      max: maxPrice,
    },
    inStockCount,
    totalMatched: targetPool.length,
    hasRatings,
    hasDiscounts,
  };
}

function matchesAnyCaseInsensitive(
  candidate: string | undefined | null,
  selected: string[]
): boolean {
  if (!selected.length) return true;
  if (!candidate) return false;
  const cLower = candidate.toLowerCase();
  return selected.some((s) => s.toLowerCase() === cLower);
}

function arrayIntersectsCaseInsensitive(
  candidates: string[],
  selected: string[]
): boolean {
  if (!selected.length) return true;
  if (!candidates.length) return false;
  const lowerSet = new Set(candidates.map((c) => c.toLowerCase()));
  return selected.some((s) => lowerSet.has(s.toLowerCase()));
}

export function filterAndSortProducts(
  searchMatchedPool: FilterableProduct[],
  state: CollectionFilterState
): {
  products: FilterableProduct[];
  facets: CollectionFacets;
} {
  // Deduplicate by slug
  const uniqueMap = new Map<string, FilterableProduct>();
  for (const p of searchMatchedPool) {
    if (!uniqueMap.has(p.slug)) uniqueMap.set(p.slug, p);
  }
  const dedupedPool = Array.from(uniqueMap.values());

  const facets = computeFacets(dedupedPool, state.category);

  let filtered = dedupedPool.filter((p) => {
    if (
      state.category &&
      state.category !== "all" &&
      p.category.toLowerCase() !== state.category
    ) {
      return false;
    }
    const normBrandForFilter =
      p.brand.trim().toLowerCase() === "lining" ? "Li-Ning" : p.brand;
    if (!matchesAnyCaseInsensitive(normBrandForFilter, state.brands)) return false;
    if (!matchesAnyCaseInsensitive(p.series, state.series)) return false;
    if (!matchesAnyCaseInsensitive(p.specs.level, state.levels)) return false;

    if (state.weights.length) {
      const weightPattern = /\b([2-6]U)\b/i;
      const weightVariants = p.variants.filter((v) => {
        const m = v.sizeLabel.match(weightPattern);
        return m ? state.weights.some((w) => w.toUpperCase() === m[1].toUpperCase()) : false;
      });
      if (weightVariants.length > 0) {
        if (state.inStockOnly && !weightVariants.some((v) => variantHasDisplayableStock(p, v))) {
          return false;
        }
      } else {
        const pWeights = extractRacquetWeightClasses(p);
        if (!arrayIntersectsCaseInsensitive(pWeights, state.weights)) {
          return false;
        }
      }
    }

    if (state.gripSizes.length) {
      const gripPattern = /\b(G[4-6])\b/i;
      const gripVariants = p.variants.filter((v) => {
        const m = v.sizeLabel.match(gripPattern);
        return m ? state.gripSizes.some((g) => g.toUpperCase() === m[1].toUpperCase()) : false;
      });
      if (!gripVariants.length) return false;
      if (state.inStockOnly && !gripVariants.some((v) => variantHasDisplayableStock(p, v))) {
        return false;
      }
    }

    if (
      state.balances.length &&
      !matchesAnyCaseInsensitive(p.specs.balance, state.balances)
    ) {
      return false;
    }

    if (
      state.flexes.length &&
      !matchesAnyCaseInsensitive(p.specs.flex, state.flexes)
    ) {
      return false;
    }

    if (
      state.playStyles.length &&
      !matchesAnyCaseInsensitive(p.specs.playStyle, state.playStyles)
    ) {
      return false;
    }

    if (state.sizes.length) {
      const matchingVariants = p.variants.filter((v) =>
        state.sizes.some(
          (s) => s.toLowerCase() === v.sizeLabel.toLowerCase()
        )
      );
      if (!matchingVariants.length) return false;
      if (state.inStockOnly && !matchingVariants.some((v) => variantHasDisplayableStock(p, v))) {
        return false;
      }
    }

    if (state.cms.length) {
      const matchingCmVariants = p.variants.filter((v) => {
        const cm = SHOE_UK_TO_CM[v.sizeLabel];
        return cm
          ? state.cms.some((sel) => sel.toLowerCase() === cm.toLowerCase())
          : false;
      });
      if (!matchingCmVariants.length) return false;
      if (state.inStockOnly && !matchingCmVariants.some((v) => variantHasDisplayableStock(p, v))) {
        return false;
      }
    }

    if (state.colours.length) {
      const pCols = extractProductColours(p);
      if (!arrayIntersectsCaseInsensitive(pCols, state.colours)) return false;
    }

    if (state.groups.length) {
      const grp = extractProductGroup(p);
      if (!matchesAnyCaseInsensitive(grp, state.groups)) return false;
    }

    if (state.features.length) {
      const pFeatures = extractProductFeatures(p);
      if (!arrayIntersectsCaseInsensitive(pFeatures, state.features)) {
        return false;
      }
    }

    const priceInr = p.pricePaise / 100;
    if (state.minPrice !== undefined && priceInr < state.minPrice) return false;
    if (state.maxPrice !== undefined && priceInr > state.maxPrice) return false;

    if (state.inStockOnly && !hasDisplayableStock(p)) return false;

    return true;
  });

  if (state.sort === "price_asc") {
    filtered = [...filtered].sort((a, b) => a.pricePaise - b.pricePaise);
  } else if (state.sort === "price_desc") {
    filtered = [...filtered].sort((a, b) => b.pricePaise - a.pricePaise);
  } else if (state.sort === "name_asc") {
    filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
  } else if (state.sort === "newest") {
    filtered = [...filtered].sort((a, b) => {
      if (a.createdAt && b.createdAt) {
        const diff =
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        if (diff !== 0) return diff;
      }
      const idxA = CATALOG_INDEX_MAP.get(a.slug) ?? 0;
      const idxB = CATALOG_INDEX_MAP.get(b.slug) ?? 0;
      return idxB - idxA;
    });
  } else if (state.sort === "rating_desc" && facets.hasRatings) {
    filtered = [...filtered].sort(
      (a, b) => (b.ratingAverage ?? 0) - (a.ratingAverage ?? 0)
    );
  } else if (state.sort === "discount_desc" && facets.hasDiscounts) {
    filtered = [...filtered].sort((a, b) => {
      const pctA =
        a.compareAtPricePaise && a.compareAtPricePaise > a.pricePaise
          ? (a.compareAtPricePaise - a.pricePaise) / a.compareAtPricePaise
          : 0;
      const pctB =
        b.compareAtPricePaise && b.compareAtPricePaise > b.pricePaise
          ? (b.compareAtPricePaise - b.pricePaise) / b.compareAtPricePaise
          : 0;
      if (Math.abs(pctB - pctA) > 0.0001) return pctB - pctA;
      const saveA = a.compareAtPricePaise ? a.compareAtPricePaise - a.pricePaise : 0;
      const saveB = b.compareAtPricePaise ? b.compareAtPricePaise - b.pricePaise : 0;
      return saveB - saveA;
    });
  } else {
    // Featured order: preserve curated catalog order
    filtered = [...filtered].sort((a, b) => {
      const idxA = CATALOG_INDEX_MAP.get(a.slug) ?? 9999;
      const idxB = CATALOG_INDEX_MAP.get(b.slug) ?? 9999;
      return idxA - idxB;
    });
  }

  return { products: filtered, facets };
}

export function mapStaticProductToFilterable(p: Product): FilterableProduct {
  const colours = p.colours.length
    ? p.colours
    : [{ name: "Standard", hex: "#000000" }];
  const sizes = p.sizes.length
    ? p.sizes
    : [{ label: "Standard", inStock: p.inStock }];

  const variants: FilterableVariant[] = [];
  for (const c of colours) {
    for (const s of sizes) {
      variants.push({
        id: `${p.slug}-${c.name}-${s.label}`,
        sku: `${p.slug}-${s.label}`.toUpperCase(),
        title: `${c.name} · ${s.label}`,
        colourName: c.name,
        colourHex: c.hex,
        sizeLabel: s.label,
        pricePaise: p.price * 100,
        inStock: p.inStock && s.inStock,
        availableOnline: p.inStock && s.inStock ? 6 : 0,
      });
    }
  }

  const totalAvailable = variants.reduce(
    (sum, v) => sum + v.availableOnline,
    0
  );

  return {
    id: p.slug,
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    series: p.series,
    category: p.category,
    description: p.description,
    pricePaise: p.price * 100,
    compareAtPricePaise: p.compareAtPrice ? p.compareAtPrice * 100 : null,
    theme: p.theme,
    badges: p.badges,
    specs: p.specs,
    images: Array.from(
      new Set([p.front, p.back, ...p.gallery].filter(Boolean))
    ),
    variants,
    totalAvailable,
    inStock: p.inStock && totalAvailable > 0,
    ratingAverage: null,
    ratingCount: 0,
  };
}

/**
 * Converts a live DB-backed FilterableProduct into the Product shape consumed by
 * QuickViewDrawer so Quick View works on EVERY imported product (not only static demos).
 */
export function mapFilterableToQuickViewProduct(p: FilterableProduct): Product {
  const catRaw = p.category.toLowerCase();
  const category: Product["category"] =
    catRaw === "racquets" ||
    catRaw === "shoes" ||
    catRaw === "bags" ||
    catRaw === "apparel"
      ? catRaw
      : "accessories";

  const theme: Product["theme"] = p.theme === "dark" ? "dark" : "light";

  const colourMap = new Map<string, { name: string; hex: string }>();
  const sizeMap = new Map<string, boolean>();
  for (const v of p.variants) {
    if (v.colourName && !colourMap.has(v.colourName)) {
      colourMap.set(v.colourName, {
        name: v.colourName,
        hex: v.colourHex || "#162332",
      });
    }
    if (v.sizeLabel) {
      const prev = sizeMap.get(v.sizeLabel) ?? false;
      sizeMap.set(v.sizeLabel, prev || v.inStock);
    }
  }

  return {
    slug: p.slug,
    name: p.name,
    brand: p.brand,
    series: p.series,
    category,
    price: p.pricePaise / 100,
    compareAtPrice:
      p.compareAtPricePaise && p.compareAtPricePaise > p.pricePaise
        ? p.compareAtPricePaise / 100
        : undefined,
    front: p.images[0] || "",
    back: p.images[1] || p.images[0] || "",
    gallery: p.images,
    colours:
      colourMap.size > 0
        ? Array.from(colourMap.values())
        : [{ name: "Standard", hex: "#162332" }],
    sizes: Array.from(sizeMap.entries()).map(([label, inStock]) => ({
      label,
      inStock,
    })),
    specs: {
      weight: p.specs.weight || "",
      balance: p.specs.balance || "",
      flex: p.specs.flex || "",
      level: (p.specs.level || "Intermediate") as Product["specs"]["level"],
      playStyle: p.specs.playStyle as Product["specs"]["playStyle"],
      accessoryGroup: p.specs.accessoryGroup as Product["specs"]["accessoryGroup"],
      factoryStringing: p.specs.factoryStringing as Product["specs"]["factoryStringing"],
      minTensionLbs: p.specs.minTensionLbs,
      maxTensionLbs: p.specs.maxTensionLbs,
      recommendedTension: p.specs.recommendedTension,
      variantTensionLimits: p.specs.variantTensionLimits,
      frameMaterial: p.specs.frameMaterial,
      shaftMaterial: p.specs.shaftMaterial,
      cushioning: p.specs.cushioning,
      stability: p.specs.stability,
      fit: p.specs.fit,
      outsole: p.specs.outsole,
      upperMaterial: p.specs.upperMaterial,
      dimensions: p.specs.dimensions,
      compartments: p.specs.compartments,
      material: p.specs.material,
      shoeCompartment: p.specs.shoeCompartment,
      thermalProtection: p.specs.thermalProtection,
      intendedUsage: p.specs.intendedUsage,
      featherType: p.specs.featherType,
      corkType: p.specs.corkType,
      speed: p.specs.speed,
      gauge: p.specs.gauge,
      length: p.specs.length,
    },
    inStock: p.inStock,
    badges: p.badges,
    theme,
    description: p.description || "",
  };
}
