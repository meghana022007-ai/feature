"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  ChevronDown,
  GitCompareArrows,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { MOTION } from "@/config/site";
import { PRODUCTS, Product, formatINR } from "@/data/products";
import { CATEGORY_SEO, getSubcategoryDisplay, normalizeCategorySlug } from "@/lib/seo";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { CollectionProductCard } from "@/components/CollectionProductCard";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import {
  CollectionFacets,
  CollectionFilterState,
  createEmptyFilterState,
  FilterableProduct,
  filterAndSortProducts,
  mapStaticProductToFilterable,
  parseCollectionFilterParams,
  serializeCollectionFilterParams,
  SortOption,
} from "@/lib/collectionFilter";

const STATIC_POOL: FilterableProduct[] = PRODUCTS.map(
  mapStaticProductToFilterable
);

type FilterGroupKey =
  | "brands"
  | "series"
  | "weights"
  | "balances"
  | "flexes"
  | "levels"
  | "playStyles"
  | "gripSizes"
  | "sizes"
  | "cms"
  | "colours"
  | "groups"
  | "features";

interface FilterChip {
  key: FilterGroupKey | "price" | "inStockOnly";
  value?: string;
  label: string;
}

function formatTechnicalLabel(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === "head heavy") return "Head-heavy";
  if (key === "head light") return "Head-light";
  if (key === "even balance") return "Even balance";
  if (key === "extra stiff") return "Extra stiff";
  return raw;
}

const CATEGORY_COPY: Record<
  string,
  { subtitle: string }
> = {
  racquets: {
    subtitle:
      "Find the right racket for your playing style, from powerful smashes to fast, controlled rallies.",
  },
  shoes: {
    subtitle:
      "Move confidently on court with lightweight, comfortable shoes built for grip and stability.",
  },
  bags: {
    subtitle:
      "Carry everything you need for the court, from everyday practice to competitive tournaments.",
  },
  accessories: {
    subtitle:
      "Complete your game with strings, grips, towels and everyday court essentials.",
  },
  apparel: {
    subtitle:
      "Stay comfortable on court with breathable sportswear designed for unrestricted movement.",
  },
};

interface PriceRangeControlProps {
  boundMin: number;
  boundMax: number;
  activeMin?: number;
  activeMax?: number;
  onCommit: (minPrice: number | undefined, maxPrice: number | undefined) => void;
  debounceOnSlider?: boolean;
}

function PriceRangeControl({
  boundMin,
  boundMax,
  activeMin,
  activeMax,
  onCommit,
  debounceOnSlider = true,
}: PriceRangeControlProps) {
  const safeMin = Math.max(0, boundMin);
  const safeMax = Math.max(safeMin + 100, boundMax);
  const resolvedMin = activeMin !== undefined ? Math.max(safeMin, Math.min(activeMin, safeMax)) : safeMin;
  const resolvedMax = activeMax !== undefined ? Math.min(safeMax, Math.max(activeMax, safeMin)) : safeMax;

  const [sliderMin, setSliderMin] = useState(resolvedMin);
  const [sliderMax, setSliderMax] = useState(resolvedMax);
  const [minText, setMinText] = useState(activeMin !== undefined ? String(activeMin) : "");
  const [maxText, setMaxText] = useState(activeMax !== undefined ? String(activeMax) : "");
  const [validationError, setValidationError] = useState("");
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const scheduleCommit = (nextMin: number, nextMax: number, immediate = false) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const cleanMin = nextMin > safeMin ? nextMin : undefined;
    const cleanMax = nextMax < safeMax ? nextMax : undefined;
    if (!debounceOnSlider || immediate) {
      onCommit(cleanMin, cleanMax);
      return;
    }
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      onCommit(cleanMin, cleanMax);
    }, 240);
  };

  const applyTypedRange = () => {
    const rawMin = minText.trim() ? Number(minText) : undefined;
    const rawMax = maxText.trim() ? Number(maxText) : undefined;
    if (
      (rawMin !== undefined && (!Number.isFinite(rawMin) || rawMin < 0)) ||
      (rawMax !== undefined && (!Number.isFinite(rawMax) || rawMax < 0))
    ) {
      setValidationError("Enter valid positive amounts.");
      return;
    }
    if (rawMin !== undefined && rawMax !== undefined && rawMin > rawMax) {
      setValidationError("Minimum price cannot exceed maximum price.");
      return;
    }
    setValidationError("");
    const clampedMin = rawMin !== undefined ? Math.max(safeMin, Math.min(rawMin, safeMax)) : undefined;
    const clampedMax = rawMax !== undefined ? Math.min(safeMax, Math.max(rawMax, safeMin)) : undefined;
    setSliderMin(clampedMin ?? safeMin);
    setSliderMax(clampedMax ?? safeMax);
    setMinText(clampedMin !== undefined && clampedMin > safeMin ? String(clampedMin) : "");
    setMaxText(clampedMax !== undefined && clampedMax < safeMax ? String(clampedMax) : "");
    onCommit(
      clampedMin !== undefined && clampedMin > safeMin ? clampedMin : undefined,
      clampedMax !== undefined && clampedMax < safeMax ? clampedMax : undefined
    );
  };

  const span = Math.max(1, safeMax - safeMin);
  const leftPct = Math.max(0, Math.min(100, ((sliderMin - safeMin) / span) * 100));
  const rightPct = Math.max(leftPct, Math.min(100, ((sliderMax - safeMin) / span) * 100));
  const stepSize =
    span <= 5000
      ? 10
      : Math.max(50, Math.round(span / 40 / 50) * 50 || 100);

  return (
    <div className="border-b border-black/10 py-2.5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[12.5px] font-semibold text-[#111C28]">
          Price (₹)
        </span>
        <span className="text-[11px] text-[#475569] tabular-nums">
          {formatINR(sliderMin)}–{formatINR(sliderMax)}
        </span>
      </div>

      {/* Dual-Handle Slider */}
      <div className="relative h-6 flex items-center my-1.5 select-none">
        <div className="w-full h-1 bg-black/15 rounded-full relative">
          <div
            className="absolute top-0 bottom-0 bg-black rounded-full"
            style={{ left: `${leftPct}%`, right: `${100 - rightPct}%` }}
          />
        </div>
        <input
          type="range"
          min={safeMin}
          max={safeMax}
          step={stepSize}
          value={sliderMin}
          aria-label="Minimum price slider"
          onChange={(e) => {
            const v = Math.min(Number(e.target.value), sliderMax);
            setSliderMin(v);
            setMinText(v > safeMin ? String(v) : "");
            setValidationError("");
            scheduleCommit(v, sliderMax, false);
          }}
          onPointerUp={() => scheduleCommit(sliderMin, sliderMax, true)}
          onKeyUp={() => scheduleCommit(sliderMin, sliderMax, true)}
          className="feathers-dual-range absolute inset-0 w-full appearance-none bg-transparent pointer-events-none"
        />
        <input
          type="range"
          min={safeMin}
          max={safeMax}
          step={stepSize}
          value={sliderMax}
          aria-label="Maximum price slider"
          onChange={(e) => {
            const v = Math.max(Number(e.target.value), sliderMin);
            setSliderMax(v);
            setMaxText(v < safeMax ? String(v) : "");
            setValidationError("");
            scheduleCommit(sliderMin, v, false);
          }}
          onPointerUp={() => scheduleCommit(sliderMin, sliderMax, true)}
          onKeyUp={() => scheduleCommit(sliderMin, sliderMax, true)}
          className="feathers-dual-range absolute inset-0 w-full appearance-none bg-transparent pointer-events-none"
        />
      </div>

      <div className="grid grid-cols-2 gap-1.5 mt-1.5">
        <input
          type="number"
          inputMode="numeric"
          min={0}
          aria-label="Minimum price"
          placeholder={String(safeMin)}
          value={minText}
          onChange={(e) => {
            setMinText(e.target.value);
            setValidationError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              applyTypedRange();
            }
          }}
          onBlur={() => {
            if (minText.trim() || maxText.trim()) applyTypedRange();
          }}
          className="w-full border border-black/20 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-black"
        />
        <input
          type="number"
          inputMode="numeric"
          min={0}
          aria-label="Maximum price"
          placeholder={String(safeMax)}
          value={maxText}
          onChange={(e) => {
            setMaxText(e.target.value);
            setValidationError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              applyTypedRange();
            }
          }}
          onBlur={() => {
            if (minText.trim() || maxText.trim()) applyTypedRange();
          }}
          className="w-full border border-black/20 rounded-lg px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-black"
        />
      </div>

      {validationError && (
        <p className="text-[11px] text-red-600 mt-1.5 leading-snug" role="alert">
          {validationError}
        </p>
      )}

      {debounceOnSlider && (
        <button
          type="button"
          onClick={applyTypedRange}
          className="mt-2 w-full h-8 rounded-lg border border-[#111C28]/20 bg-white text-[12px] font-semibold text-[#111C28] hover:bg-[#162332] hover:text-white hover:border-[#162332] transition-colors cursor-pointer"
        >
          Apply
        </button>
      )}

      <style jsx>{`
        .feathers-dual-range::-webkit-slider-thumb {
          pointer-events: auto;
          -webkit-appearance: none;
          appearance: none;
          width: 14px;
          height: 14px;
          border-radius: 9999px;
          background: #000000;
          border: 2px solid #ffffff;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
          cursor: pointer;
        }
        .feathers-dual-range::-moz-range-thumb {
          pointer-events: auto;
          width: 14px;
          height: 14px;
          border-radius: 9999px;
          background: #000000;
          border: 2px solid #ffffff;
          box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
          cursor: pointer;
        }
      `}</style>
    </div>
  );
}

function sortEntries(
  record: Record<string, number>,
  preferredOrder?: string[]
): Array<[string, number]> {
  const entries = Object.entries(record).filter(([, c]) => c > 0);
  if (preferredOrder?.length) {
    const orderMap = new Map(preferredOrder.map((v, i) => [v.toLowerCase(), i]));
    return entries.sort(([a], [b]) => {
      const ia = orderMap.get(a.toLowerCase()) ?? 999;
      const ib = orderMap.get(b.toLowerCase()) ?? 999;
      if (ia !== ib) return ia - ib;
      return a.localeCompare(b);
    });
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

function FilterSection({
  title,
  options,
  selected,
  onToggle,
  defaultOpen = true,
}: {
  title: string;
  options: Array<[string, number]>;
  selected: string[];
  onToggle: (value: string) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  if (!options.length) return null;

  return (
    <div className="border-b border-black/10 py-2.5">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="w-full flex items-center justify-between text-left text-[12.5px] font-semibold text-[#111C28]"
      >
        <span>
          {title}
          {selected.length > 0 ? ` (${selected.length})` : ""}
        </span>
        <ChevronDown
          size={14}
          className={`text-black/65 transition-transform duration-200 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="mt-2 flex flex-col gap-1.5">
          {options.map(([val, count]) => {
            const active = selected.some(
              (s) => s.toLowerCase() === val.toLowerCase()
            );
            return (
              <label
                key={val}
                className="flex items-center justify-between gap-2 text-xs cursor-pointer group select-none py-0.5"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={() => onToggle(val)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center shrink-0 transition-colors ${
                      active
                        ? "bg-[#162332] border-[#162332] text-white"
                        : "bg-white border-black/30 group-hover:border-black text-transparent"
                    }`}
                  >
                    <Check size={10} strokeWidth={2.5} />
                  </span>
                  <span className="truncate text-[12.5px] font-medium text-[#111C28]/85">
                    {formatTechnicalLabel(val)}
                  </span>
                </span>
                <span className="text-[11px] text-[#475569] tabular-nums shrink-0">
                  {count}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface CollectionClientProps {
  slug: string;
  scopedBrand?: string;
  hideHeader?: boolean;
  initialPool?: FilterableProduct[];
}

const CATEGORY_FILTER_LABELS: Record<string, string> = {
  racquets: "Rackets",
  shoes: "Court shoes",
  bags: "Kit bags",
  accessories: "Accessories",
  apparel: "Apparel",
};

const CATEGORY_ORDER = ["racquets", "shoes", "bags", "accessories", "apparel"];

export function CollectionClient({
  slug,
  scopedBrand,
  hideHeader = false,
  initialPool,
}: CollectionClientProps) {
  const category = slug.toLowerCase();
  const normalizedBrand = scopedBrand?.trim() || null;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {
    reducedMotion,
    wishlistSlugs,
    toggleWishlist,
    compareSlugs,
    isCompared,
    toggleCompare,
    openCompare,
    acquireScrollLock,
  } = useMotionContext();

  const storageKey = normalizedBrand
    ? `feathers_brand_filters_${normalizedBrand.toLowerCase()}`
    : `feathers_collection_filters_${category}`;
  const searchParamsString = searchParams.toString();
  const hydratedRef = useRef(false);
  const hadUrlParamsRef = useRef(Boolean(searchParamsString));
  const [liveCatalog, setLiveCatalog] = useState<FilterableProduct[] | null>(
    initialPool && initialPool.length > 0 ? initialPool : null
  );

  const staticScopedPool = useMemo(() => {
    if (process.env.NEXT_PUBLIC_GITHUB_PAGES !== "true") return [] as FilterableProduct[];
    if (!normalizedBrand) return STATIC_POOL;
    return STATIC_POOL.filter(
      (p) => p.brand.toLowerCase() === normalizedBrand.toLowerCase()
    );
  }, [normalizedBrand]);

  const activePool = useMemo(() => {
    const source = liveCatalog ?? staticScopedPool;
    if (!normalizedBrand) return source;
    return source.filter(
      (p) => p.brand.toLowerCase() === normalizedBrand.toLowerCase()
    );
  }, [liveCatalog, normalizedBrand, staticScopedPool]);

  const [filterState, setFilterState] = useState<CollectionFilterState>(() => {
    const parsed = parseCollectionFilterParams(
      new URLSearchParams(searchParamsString),
      category
    );
    if (normalizedBrand) {
      parsed.brands = [];
    }
    return parsed;
  });

  // Restore saved filters from sessionStorage when landing on bare /collections/[slug] URL
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;
    if (normalizedBrand || searchParamsString) return;
    let rafId = 0;
    try {
      const saved = window.sessionStorage.getItem(storageKey);
      if (saved) {
        const restored = parseCollectionFilterParams(
          new URLSearchParams(saved),
          category
        );
        if (normalizedBrand) {
          restored.brands = [];
        }
        const qs = serializeCollectionFilterParams(
          restored,
          Boolean(normalizedBrand)
        ).toString();
        rafId = window.requestAnimationFrame(() => {
          setFilterState(restored);
          if (qs) {
            hadUrlParamsRef.current = true;
            router.replace(`${pathname}?${qs}`, { scroll: false });
          }
        });
      }
    } catch {
      // Ignore storage failures
    }
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [category, normalizedBrand, pathname, router, searchParamsString, storageKey]);

  // Synchronize filterState on external URL changes including browser Back/Forward to empty params
  useEffect(() => {
    if (!searchParamsString && !hadUrlParamsRef.current) return;
    if (searchParamsString) {
      hadUrlParamsRef.current = true;
    } else {
      hadUrlParamsRef.current = false;
    }

    const parsed = parseCollectionFilterParams(
      new URLSearchParams(searchParamsString),
      category
    );
    if (normalizedBrand) {
      parsed.brands = [];
    }
    const rafId = window.requestAnimationFrame(() => setFilterState(parsed));
    try {
      if (searchParamsString) {
        window.sessionStorage.setItem(storageKey, searchParamsString);
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore storage failures
    }
    return () => window.cancelAnimationFrame(rafId);
  }, [category, normalizedBrand, searchParamsString, storageKey]);

  const initialStatic = useMemo(
    () => filterAndSortProducts(activePool, filterState),
    [activePool, filterState]
  );

  const [products, setProducts] = useState<FilterableProduct[]>(
    initialStatic.products
  );
  const [facets, setFacets] = useState<CollectionFacets>(initialStatic.facets);
  const [isUpdating, setIsUpdating] = useState(false);
  const [apiNotice, setApiNotice] = useState(false);

  // Mobile drawer + Quick View state
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const mobileFilterCloseRef = useRef<HTMLButtonElement>(null);
  const [mobileDraft, setMobileDraft] =
    useState<CollectionFilterState>(filterState);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(
    null
  );

  // Lock background page scroll, manage focus, and support Escape key when mobile filter drawer is open
  useEffect(() => {
    if (!mobileFiltersOpen) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const releaseLock = acquireScrollLock();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileFiltersOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const raf = window.requestAnimationFrame(() => {
      mobileFilterCloseRef.current?.focus();
    });
    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      releaseLock();
      window.removeEventListener("keydown", onKeyDown);
      prevFocused?.focus?.();
    };
  }, [mobileFiltersOpen, acquireScrollLock]);

  const applyFilterState = useCallback(
    (next: CollectionFilterState) => {
      const sanitized = normalizedBrand ? { ...next, brands: [] } : next;
      const optimistic = filterAndSortProducts(activePool, sanitized);
      setProducts(optimistic.products);
      setFacets(optimistic.facets);
      setFilterState(sanitized);
      const qs = serializeCollectionFilterParams(
        sanitized,
        Boolean(normalizedBrand)
      ).toString();
      try {
        if (qs) window.sessionStorage.setItem(storageKey, qs);
        else window.sessionStorage.removeItem(storageKey);
      } catch {
        // Ignore storage failures
      }
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [activePool, normalizedBrand, pathname, router, storageKey]
  );

  // Sync filtered & sorted results from /api/products without wiping the existing grid
  useEffect(() => {
    const controller = new AbortController();
    let settled = false;
    const apiState = normalizedBrand
      ? {
          ...filterState,
          category: "all",
          brands: [normalizedBrand],
        }
      : filterState;
    const apiParams = serializeCollectionFilterParams(apiState, true);
    const fallback = filterAndSortProducts(activePool, filterState);

    const loadingTimer = window.setTimeout(() => {
      if (!settled && !controller.signal.aborted) {
        setIsUpdating(true);
      }
    }, 120);

    fetch(`/api/products?${apiParams.toString()}`, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        settled = true;
        window.clearTimeout(loadingTimer);
        if (json && Array.isArray(json.products) && json.facets) {
          if (normalizedBrand) {
            const brandLivePool = (json.products as FilterableProduct[]).filter(
              (p) => p.brand.toLowerCase() === normalizedBrand.toLowerCase()
            );
            const hasNarrowingFilters =
              apiState.category !== "all" ||
              apiState.series.length > 0 ||
              apiState.weights.length > 0 ||
              apiState.balances.length > 0 ||
              apiState.flexes.length > 0 ||
              apiState.levels.length > 0 ||
              apiState.playStyles.length > 0 ||
              apiState.gripSizes.length > 0 ||
              apiState.sizes.length > 0 ||
              apiState.cms.length > 0 ||
              apiState.colours.length > 0 ||
              apiState.groups.length > 0 ||
              apiState.features.length > 0 ||
              apiState.minPrice !== undefined ||
              apiState.maxPrice !== undefined ||
              apiState.inStockOnly;
            if (!hasNarrowingFilters) {
              setLiveCatalog(brandLivePool);
              const computed = filterAndSortProducts(brandLivePool, filterState);
              setProducts(computed.products);
              setFacets(computed.facets);
            } else {
              setProducts(json.products);
              setFacets(json.facets);
            }
          } else {
            setProducts(json.products);
            setFacets(json.facets);
            if (json.products.length === json.facets.totalMatched) {
              setLiveCatalog((prev) => prev ?? json.products);
            }
          }
          setApiNotice(false);
        } else {
          setProducts(fallback.products);
          setFacets(fallback.facets);
          setApiNotice(true);
        }
        setIsUpdating(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        settled = true;
        window.clearTimeout(loadingTimer);
        setProducts(fallback.products);
        setFacets(fallback.facets);
        setApiNotice(true);
        setIsUpdating(false);
      });

    return () => {
      settled = true;
      window.clearTimeout(loadingTimer);
      controller.abort();
    };
  }, [activePool, filterState, normalizedBrand]);

  const toggleGroupValue = useCallback(
    (
      state: CollectionFilterState,
      key: FilterGroupKey,
      value: string
    ): CollectionFilterState => {
      const curr = state[key];
      const exists = curr.some((v) => v.toLowerCase() === value.toLowerCase());
      const nextList = exists
        ? curr.filter((v) => v.toLowerCase() !== value.toLowerCase())
        : [...curr, value];
      return { ...state, [key]: nextList };
    },
    []
  );

  const clearAllFilters = useCallback(() => {
    const empty = createEmptyFilterState(normalizedBrand ? "all" : category);
    empty.sort = filterState.sort;
    applyFilterState(empty);
  }, [applyFilterState, category, filterState.sort, normalizedBrand]);

  const activeCategory = normalizedBrand ? filterState.category : category;

  const brandCategoryTabs = useMemo(() => {
    if (!normalizedBrand) return [];
    const counts = facets.categories;
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    const orderedCats = Object.keys(counts)
      .filter((k) => (counts[k] ?? 0) > 0)
      .sort((a, b) => {
        const ia = CATEGORY_ORDER.indexOf(a.toLowerCase());
        const ib = CATEGORY_ORDER.indexOf(b.toLowerCase());
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      });

    return [
      { id: "all", label: "All products", count: total },
      ...orderedCats.map((catId) => ({
        id: catId.toLowerCase(),
        label: CATEGORY_FILTER_LABELS[catId.toLowerCase()] ?? catId,
        count: counts[catId] ?? 0,
      })),
    ];
  }, [facets.categories, normalizedBrand]);

  const activeChips = useMemo<FilterChip[]>(() => {
    const chips: FilterChip[] = [];
    const pushList = (
      key: FilterGroupKey,
      prefix: string,
      list: string[]
    ) => {
      list.forEach((value) =>
        chips.push({
          key,
          value,
          label: `${prefix}: ${formatTechnicalLabel(value)}`,
        })
      );
    };

    if (!normalizedBrand) {
      pushList("brands", "Brand", filterState.brands);
    }
    pushList("series", "Series", filterState.series);
    pushList("weights", "Weight", filterState.weights);
    pushList("balances", "Balance", filterState.balances);
    pushList("flexes", "Flex", filterState.flexes);
    pushList("levels", "Level", filterState.levels);
    pushList("playStyles", "Style", filterState.playStyles);
    pushList("gripSizes", "Grip", filterState.gripSizes);
    pushList(
      "groups",
      activeCategory === "bags" ? "Bag type" : "Type",
      filterState.groups
    );
    pushList(
      "sizes",
      activeCategory === "bags" ? "Capacity" : "Size",
      filterState.sizes
    );
    pushList("cms", "Foot length", filterState.cms);
    pushList("colours", "Colour", filterState.colours);
    pushList("features", "Feature", filterState.features);

    if (
      filterState.minPrice !== undefined ||
      filterState.maxPrice !== undefined
    ) {
      const minStr =
        filterState.minPrice !== undefined
          ? formatINR(filterState.minPrice)
          : formatINR(facets.priceRange.min);
      const maxStr =
        filterState.maxPrice !== undefined
          ? formatINR(filterState.maxPrice)
          : formatINR(facets.priceRange.max);
      chips.push({ key: "price", label: `Price: ${minStr} – ${maxStr}` });
    }
    if (filterState.inStockOnly) {
      chips.push({ key: "inStockOnly", label: "In stock only" });
    }
    return chips;
  }, [activeCategory, facets.priceRange.max, facets.priceRange.min, filterState, normalizedBrand]);

  const removeChip = (chip: FilterChip) => {
    if (chip.key === "price") {
      applyFilterState({
        ...filterState,
        minPrice: undefined,
        maxPrice: undefined,
      });
    } else if (chip.key === "inStockOnly") {
      applyFilterState({ ...filterState, inStockOnly: false });
    } else if (chip.value) {
      applyFilterState(toggleGroupValue(filterState, chip.key, chip.value));
    }
  };

  const renderFilterSections = (
    targetState: CollectionFilterState,
    onChangeState: (next: CollectionFilterState) => void,
    isMobile = false
  ) => {
    const toggle = (key: FilterGroupKey, val: string) =>
      onChangeState(toggleGroupValue(targetState, key, val));

    return (
      <div className="flex flex-col">
        {/* Availability */}
        <div className="border-b border-black/15 py-4">
          <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
            <span className="inline-flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={targetState.inStockOnly}
                onChange={(e) =>
                  onChangeState({
                    ...targetState,
                    inStockOnly: e.target.checked,
                  })
                }
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`w-3.5 h-3.5 rounded-[3px] border flex items-center justify-center transition-colors ${
                  targetState.inStockOnly
                    ? "bg-[#162332] border-[#162332] text-white"
                    : "bg-white border-black/30 text-transparent"
                }`}
              >
                <Check size={10} strokeWidth={2.5} />
              </span>
              <span className="text-[12.5px] font-semibold text-[#111C28]">
                In stock only
              </span>
            </span>
            <span className="text-[11px] text-[#475569] tabular-nums">
              {facets.inStockCount}
            </span>
          </label>
        </div>

        {/* Brand (omitted when already scoped to a single brand page) */}
        {!normalizedBrand && (
          <FilterSection
            title="Brand"
            options={sortEntries(facets.brands)}
            selected={targetState.brands}
            onToggle={(v) => toggle("brands", v)}
          />
        )}

        {/* Price Range (Dual-Handle Slider across all categories with varying prices) */}
        {facets.priceRange.max > facets.priceRange.min && (
          <PriceRangeControl
            key={`${targetState.minPrice ?? ""}-${targetState.maxPrice ?? ""}-${facets.priceRange.min}-${facets.priceRange.max}`}
            boundMin={facets.priceRange.min}
            boundMax={facets.priceRange.max}
            activeMin={targetState.minPrice}
            activeMax={targetState.maxPrice}
            debounceOnSlider={!isMobile}
            onCommit={(nextMin, nextMax) =>
              onChangeState({
                ...targetState,
                minPrice: nextMin,
                maxPrice: nextMax,
              })
            }
          />
        )}

        {/* Cross-category filters when viewing all categories of a brand */}
        {(normalizedBrand ? targetState.category : category) === "all" && (
          <>
            <FilterSection
              title="Series"
              options={sortEntries(facets.series)}
              selected={targetState.series}
              onToggle={(v) => toggle("series", v)}
            />
            <FilterSection
              title="Playing level"
              options={sortEntries(facets.levels, [
                "Beginner",
                "Intermediate",
                "Advanced",
                "Pro",
              ])}
              selected={targetState.levels}
              onToggle={(v) => toggle("levels", v)}
            />
            <FilterSection
              title="Colour"
              options={sortEntries(facets.colours)}
              selected={targetState.colours}
              onToggle={(v) => toggle("colours", v)}
              defaultOpen={false}
            />
          </>
        )}

        {/* Category-Specific Badminton Filters */}
        {(normalizedBrand ? targetState.category : category) === "racquets" && (
          <>
            <FilterSection
              title="Racket weight"
              options={sortEntries(facets.weights, [
                "2U",
                "3U",
                "4U",
                "5U",
                "6U",
              ])}
              selected={targetState.weights}
              onToggle={(v) => toggle("weights", v)}
            />
            <FilterSection
              title="Balance type"
              options={sortEntries(facets.balances, [
                "Head Heavy",
                "Even Balance",
                "Head Light",
              ])}
              selected={targetState.balances}
              onToggle={(v) => toggle("balances", v)}
            />
            <FilterSection
              title="Shaft flexibility"
              options={sortEntries(facets.flexes, [
                "Flexible",
                "Medium",
                "Stiff",
                "Extra Stiff",
              ])}
              selected={targetState.flexes}
              onToggle={(v) => toggle("flexes", v)}
            />
            <FilterSection
              title="Playing level"
              options={sortEntries(facets.levels, [
                "Beginner",
                "Intermediate",
                "Advanced",
                "Pro",
              ])}
              selected={targetState.levels}
              onToggle={(v) => toggle("levels", v)}
            />
            <FilterSection
              title="Playing style"
              options={sortEntries(facets.playStyles, [
                "Attacking",
                "Speed",
                "Balanced",
                "Defensive",
              ])}
              selected={targetState.playStyles}
              onToggle={(v) => toggle("playStyles", v)}
            />
            <FilterSection
              title="Grip size"
              options={sortEntries(facets.gripSizes, ["G4", "G5", "G6"])}
              selected={targetState.gripSizes}
              onToggle={(v) => toggle("gripSizes", v)}
            />
            <FilterSection
              title="Series"
              options={sortEntries(facets.series)}
              selected={targetState.series}
              onToggle={(v) => toggle("series", v)}
              defaultOpen={false}
            />
          </>
        )}

        {(normalizedBrand ? targetState.category : category) === "shoes" && (
          <>
            <FilterSection
              title="Shoe size"
              options={sortEntries(facets.sizes, [
                "UK 6",
                "UK 7",
                "UK 8",
                "UK 9",
                "UK 10",
                "UK 11",
              ])}
              selected={targetState.sizes}
              onToggle={(v) => toggle("sizes", v)}
            />
            <FilterSection
              title="Foot length (cm)"
              options={sortEntries(facets.cms)}
              selected={targetState.cms}
              onToggle={(v) => toggle("cms", v)}
            />
            <FilterSection
              title="Court grip & cushioning"
              options={sortEntries(facets.features)}
              selected={targetState.features}
              onToggle={(v) => toggle("features", v)}
            />
            <FilterSection
              title="Colour"
              options={sortEntries(facets.colours)}
              selected={targetState.colours}
              onToggle={(v) => toggle("colours", v)}
              defaultOpen={false}
            />
            <FilterSection
              title="Playing level"
              options={sortEntries(facets.levels, [
                "Intermediate",
                "Advanced",
                "Pro",
              ])}
              selected={targetState.levels}
              onToggle={(v) => toggle("levels", v)}
              defaultOpen={false}
            />
          </>
        )}

        {(normalizedBrand ? targetState.category : category) === "bags" && (
          <>
            <FilterSection
              title="Bag type"
              options={sortEntries(facets.groups)}
              selected={targetState.groups}
              onToggle={(v) => toggle("groups", v)}
            />
            <FilterSection
              title="Racket capacity"
              options={sortEntries(facets.sizes, [
                "4-Racquet",
                "6-Racquet",
                "9-Racquet",
              ])}
              selected={targetState.sizes}
              onToggle={(v) => toggle("sizes", v)}
            />
            <FilterSection
              title="Compartments & design"
              options={sortEntries(facets.features)}
              selected={targetState.features}
              onToggle={(v) => toggle("features", v)}
            />
          </>
        )}

        {(normalizedBrand ? targetState.category : category) === "accessories" && (
          <>
            <FilterSection
              title="Product type"
              options={sortEntries(facets.groups, [
                "Shuttles",
                "Grips",
                "Strings",
                "Bands",
                "Bottles",
              ])}
              selected={targetState.groups}
              onToggle={(v) => toggle("groups", v)}
            />
            <FilterSection
              title="Size and speed"
              options={sortEntries(facets.sizes)}
              selected={targetState.sizes}
              onToggle={(v) => toggle("sizes", v)}
            />
            <FilterSection
              title="Playing level"
              options={sortEntries(facets.levels, [
                "Intermediate",
                "Advanced",
                "Pro",
              ])}
              selected={targetState.levels}
              onToggle={(v) => toggle("levels", v)}
              defaultOpen={false}
            />
          </>
        )}

        {(normalizedBrand ? targetState.category : category) === "apparel" && (
          <>
            <FilterSection
              title="Size"
              options={sortEntries(facets.sizes)}
              selected={targetState.sizes}
              onToggle={(v) => toggle("sizes", v)}
            />
            <FilterSection
              title="Colour"
              options={sortEntries(facets.colours)}
              selected={targetState.colours}
              onToggle={(v) => toggle("colours", v)}
            />
            <FilterSection
              title="Playing level"
              options={sortEntries(facets.levels)}
              selected={targetState.levels}
              onToggle={(v) => toggle("levels", v)}
            />
          </>
        )}
      </div>
    );
  };

  const copy = CATEGORY_COPY[category] ?? {
    subtitle: "Tournament-spec badminton equipment curated by discipline.",
  };

  // Check for subcategory context (e.g., Shuttlecocks within Accessories)
  const normalizedCat = normalizeCategorySlug(slug);
  const groupParam = filterState.groups.length === 1 ? filterState.groups[0] : null;
  const subcategoryDisplay =
    normalizedCat === "accessories"
      ? getSubcategoryDisplay(normalizedCat, groupParam)
      : null;

  const displayHeading =
    subcategoryDisplay?.displayHeading ??
    (normalizedCat ? CATEGORY_SEO[normalizedCat].displayHeading : slug);
  
  const displayDescription = subcategoryDisplay?.displayDescription ?? copy.subtitle;

  return (
    <div
      className={
        hideHeader
          ? "w-full"
          : "w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 pt-[56px] sm:pt-[52px] md:pt-[44px] lg:pt-[48px]"
      }
    >
      {/* Compact Collection Header (omitted when rendered inside a Brand page) */}
      {!hideHeader && (
        <div className="border-b border-[#111C28]/10 pb-6 mb-6 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            {category === "racquets" ? (
              <nav
                aria-label="Breadcrumb"
                className="text-[12px] text-[#475569] mb-2 flex items-center gap-1.5"
              >
                <TransitionLink
                  href="/"
                  className="hover:text-[#111C28] transition-colors"
                >
                  Home
                </TransitionLink>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">Rackets</span>
              </nav>
            ) : null}
            <h1
              className="text-[28px] sm:text-[36px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              {displayHeading}
            </h1>
            <p className="text-[13.5px] sm:text-[14.5px] text-[#475569] mt-2 leading-relaxed">
              {displayDescription}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {category === "racquets" ? (
              <>
                <TransitionLink
                  href="/racket-finder"
                  className="h-10 px-5 rounded-full bg-[#162332] hover:bg-[#0B131C] text-white text-[13px] font-semibold inline-flex items-center transition-colors"
                >
                  Find My Racket
                </TransitionLink>
                {compareSlugs.length > 0 && (
                  <button
                    type="button"
                    onClick={openCompare}
                    className="h-10 px-4 rounded-full border border-[#111C28]/25 bg-white text-[#111C28] hover:border-[#111C28] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <GitCompareArrows size={13} />
                    <span>Compare ({compareSlugs.length})</span>
                  </button>
                )}
              </>
            ) : (
              <>
                <TransitionLink
                  href="/court-kit-builder"
                  className="h-9 px-4 rounded-full border border-black/20 bg-white text-black hover:border-black text-[11px] font-semibold inline-flex items-center transition-colors"
                >
                  Build your kit
                </TransitionLink>
                {compareSlugs.length > 0 && (
                  <button
                    type="button"
                    onClick={openCompare}
                    className="h-9 px-4 rounded-full border border-[#111C28]/25 bg-white text-[#111C28] hover:border-[#111C28] text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <GitCompareArrows size={13} />
                    <span>Compare ({compareSlugs.length})</span>
                  </button>
                )}
                <TransitionLink
                  href="/search"
                  className="h-9 px-5 rounded-full bg-black text-white hover:bg-black/85 text-[11px] font-semibold inline-flex items-center transition-colors"
                >
                  Browse all products
                </TransitionLink>
              </>
            )}
          </div>
        </div>
      )}

      {/* Dynamic Brand Category Navigation */}
      {normalizedBrand && brandCategoryTabs.length > 1 && (
        <nav
          aria-label={`${normalizedBrand} categories`}
          className="flex flex-wrap items-center gap-2 mb-5"
        >
          {brandCategoryTabs.map((tab) => {
            const isSelected = filterState.category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  const reset = createEmptyFilterState(tab.id);
                  reset.sort = filterState.sort;
                  applyFilterState(reset);
                }}
                className={`min-h-[38px] px-4 py-1.5 rounded-full border text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-[#162332] text-white border-[#162332] font-semibold"
                    : "bg-white text-[#111C28] border-[#111C28]/18 hover:border-[#111C28]"
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    isSelected ? "text-white/85" : "text-[#475569]"
                  }`}
                >
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Top Toolbar: Count + Mobile Filter Trigger + Active Chips + Sort */}
      <div
        id="collection-results"
        className="scroll-mt-[84px] flex flex-col gap-3 pb-4 mb-5 border-b border-black/10"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setMobileDraft(filterState);
                setMobileFiltersOpen(true);
              }}
              className="lg:hidden inline-flex items-center gap-2 border border-[#111C28]/25 rounded-full px-4 py-2 text-[12.5px] font-semibold text-[#111C28] bg-white hover:bg-[#162332] hover:text-white hover:border-[#162332] transition-colors"
            >
              <SlidersHorizontal size={14} />
              <span>
                Filters
                {activeChips.length > 0 ? ` (${activeChips.length})` : ""}
              </span>
            </button>

            <span className="text-[13px] font-medium text-[#475569] tabular-nums">
              {(() => {
                const singular =
                  activeCategory === "racquets" ? "racket" : "product";
                const plural =
                  activeCategory === "racquets" ? "rackets" : "products";
                const noun = products.length === 1 ? singular : plural;
                return products.length < facets.totalMatched
                  ? `${products.length} of ${facets.totalMatched} ${plural}`
                  : `${products.length} ${noun}`;
              })()}
              {isUpdating ? " · Updating results…" : ""}
            </span>

            {apiNotice && (
              <span className="text-[11px] text-[#64748B] hidden sm:inline">
                · Catalog sync mode
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <label
              htmlFor="collection-sort"
              className="text-[13px] font-medium text-[#475569] hidden sm:inline"
            >
              Sort by:
            </label>
            <select
              id="collection-sort"
              aria-label="Sort collection"
              value={filterState.sort}
              onChange={(e) =>
                applyFilterState({
                  ...filterState,
                  sort: e.target.value as SortOption,
                })
              }
              className="border border-[#111C28]/25 rounded-full px-4 py-2 text-[13px] font-medium text-[#111C28] bg-white cursor-pointer"
            >
              <option value="featured">Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Newest Arrivals</option>
              {facets.hasDiscounts && (
                <option value="discount_desc">Biggest Discount</option>
              )}
              {facets.hasRatings && (
                <option value="rating_desc">Highest Rated</option>
              )}
            </select>
          </div>
        </div>

        {/* Active Filter Chips + Clear All */}
        {activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {activeChips.map((chip) => (
              <button
                key={`${chip.key}-${chip.value ?? "all"}`}
                type="button"
                onClick={() => removeChip(chip)}
                aria-label={`Remove filter ${chip.label}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#162332] bg-[#162332] text-white text-[12px] font-medium hover:bg-[#0B131C] transition-colors cursor-pointer"
              >
                <span>{chip.label}</span>
                <X size={12} />
              </button>
            ))}

            <button
              type="button"
              onClick={clearAllFilters}
              className="px-3 py-1.5 rounded-full border border-[#111C28]/25 hover:border-[#111C28] text-[12px] font-medium text-[#111C28] transition-colors cursor-pointer"
            >
              Clear all
            </button>
          </div>
        )}
      </div>

      {/* Main Layout: Compact Filter Sidebar + Responsive Product Grid */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <aside
          aria-label="Collection filters"
          className="hidden lg:block w-[235px] shrink-0 sticky top-[80px] max-h-[calc(100vh-100px)] overflow-y-auto thin-scrollbar border border-black/10 rounded-xl p-4 bg-[#F8F9FA]"
        >
          <div className="flex items-center justify-between pb-2.5 border-b border-black/12">
            <span className="text-[13px] font-semibold text-[#111C28]">
              Filters
            </span>
            {activeChips.length > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[12px] font-medium underline underline-offset-4 text-[#475569] hover:text-[#111C28] cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          {renderFilterSections(filterState, applyFilterState, false)}
        </aside>

        {/* Product Grid */}
        <div className="flex-1 w-full min-w-0">
          {products.length === 0 ? (
            <div className="border border-black/15 rounded-xl p-10 sm:p-14 text-center flex flex-col items-center gap-4 bg-[#F8F9FA]">
              <h2 className="text-[20px] font-bold tracking-[-0.02em] text-[#111C28]">
                No products found
              </h2>
              <p className="text-[13.5px] text-[#475569] max-w-lg leading-relaxed">
                Try adjusting your filters to find the right equipment.
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="h-10 px-5 rounded-full bg-[#162332] text-white hover:bg-[#0B131C] text-[13px] font-semibold cursor-pointer transition-colors"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <>
              <h2 className="sr-only">
                {normalizedBrand
                  ? `${normalizedBrand} lineup (${products.length})`
                  : `${
                      normalizeCategorySlug(slug)
                        ? CATEGORY_SEO[normalizeCategorySlug(slug)!].displayHeading
                        : "Badminton Gear"
                    } Lineup (${products.length})`}
              </h2>
              <div className="grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 items-stretch">
                {products.map((product) => (
                  <CollectionProductCard
                    key={product.slug}
                    product={product}
                    isWishlisted={wishlistSlugs.includes(product.slug)}
                    isCompared={isCompared(product.slug)}
                    onToggleWishlist={toggleWishlist}
                    onToggleCompare={toggleCompare}
                    onQuickView={(prod) => setQuickViewProduct(prod)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer / Bottom Sheet */}
      <AnimatePresence>
        {mobileFiltersOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Filter collection"
            className="fixed inset-0 z-[90] lg:hidden flex justify-end"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.72 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileFiltersOpen(false)}
              className="fixed inset-0 bg-black"
            />

            <motion.aside
              initial={reducedMotion ? { opacity: 0 } : { x: "100%" }}
              animate={reducedMotion ? { opacity: 1 } : { x: "0%" }}
              exit={reducedMotion ? { opacity: 0 } : { x: "100%" }}
              transition={{
                duration: reducedMotion ? 0.05 : MOTION.durations.cartDrawer,
                ease: MOTION.easeMotion,
              }}
              className="relative z-10 w-full max-w-[390px] h-full bg-white text-black border-l border-black flex flex-col justify-between"
            >
              <div className="px-6 py-5 border-b border-black flex items-center justify-between">
                <div>
                  <span className="text-[12px] font-medium text-[#475569] block capitalize">
                    {normalizedBrand
                      ? `${normalizedBrand} · ${
                          activeCategory === "all"
                            ? "All products"
                            : CATEGORY_FILTER_LABELS[activeCategory] ??
                              activeCategory
                        }`
                      : category === "racquets"
                      ? "Rackets"
                      : slug}
                  </span>
                  <h3 className="text-[20px] font-bold text-[#111C28]">Filters</h3>
                </div>
                <button
                  ref={mobileFilterCloseRef}
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setMobileFiltersOpen(false)}
                  className="w-9 h-9 rounded-full border border-black flex items-center justify-center"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-2">
                {renderFilterSections(mobileDraft, setMobileDraft, true)}
              </div>

              <div className="p-5 border-t border-black flex items-center gap-3 bg-white">
                <button
                  type="button"
                  onClick={() => {
                    const empty = createEmptyFilterState(
                      normalizedBrand ? "all" : category
                    );
                    empty.sort = filterState.sort;
                    setMobileDraft(empty);
                    applyFilterState(empty);
                    setMobileFiltersOpen(false);
                  }}
                  className="px-5 py-3 rounded-full border border-[#111C28]/25 text-[12.5px] font-semibold text-[#111C28]"
                >
                  Clear all
                </button>
                <button
                  type="button"
                  onClick={() => {
                    applyFilterState(mobileDraft);
                    setMobileFiltersOpen(false);
                  }}
                  className="flex-1 bg-[#162332] hover:bg-[#0B131C] text-white rounded-full py-3 px-6 text-[12.5px] font-semibold transition-colors"
                >
                  Show results (
                  {
                    filterAndSortProducts(activePool, mobileDraft).products
                      .length
                  }
                  )
                </button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Quick View Drawer */}
      <QuickViewDrawer
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
