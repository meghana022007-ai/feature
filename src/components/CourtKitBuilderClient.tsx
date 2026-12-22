"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  Copy,
  Edit3,
  Eye,
  FolderOpen,
  Heart,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { PRODUCTS, Product, formatINR, getProductBySlug } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import {
  FilterableProduct,
  FilterableVariant,
  extractRacquetWeightClasses,
  mapStaticProductToFilterable,
} from "@/lib/collectionFilter";
import {
  ActiveKitSlotKey,
  ESSENTIAL_SUBCATEGORIES,
  EssentialSubcategory,
  KIT_WORKFLOW_STEPS,
  KitBuilderItem,
  KitMode,
  KitPlayerPreferences,
  KitWorkflowStepKey,
  buildStarterKit,
  filterProductsForKitStep,
  getEssentialSubcategory,
  normalizeKitSlot,
  pickPreferredVariantForProduct,
  recommendProductsForStep,
} from "@/lib/courtKitBuilder";

interface SavedKitRecord {
  id: string;
  name: string;
  mode: KitMode;
  items: KitBuilderItem[];
  couponCode: string | null;
  updatedAt?: string;
}

interface ActiveStoreCoupon {
  code: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrderPaise: number;
}

interface ServerQuoteLineItem {
  slug: string;
  sku: string;
  name: string;
  category: string;
  colour: string;
  size: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  availableOnline: number;
  inStock: boolean;
}

interface ServerQuoteResult {
  valid: boolean;
  stockErrors: string[];
  lineItems?: ServerQuoteLineItem[];
  originalTotalPaise: number;
  discountPaise: number;
  couponCode: string | null;
  couponDescription: string | null;
  couponError: string | null;
  shippingPaise: number;
  freeShippingThresholdPaise: number;
  finalTotalPaise: number;
}

type BuilderViewStage = "intro" | "builder";

const STATIC_ALL: FilterableProduct[] = PRODUCTS.map(
  mapStaticProductToFilterable
);
const GUEST_ACTIVE_KIT_KEY = "feathers_guest_active_kit_v1";
const GUEST_SAVED_KITS_KEY = "feathers_guest_saved_kits_v1";

function formatSpecChip(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === "head heavy") return "Head-heavy";
  if (key === "head light") return "Head-light";
  if (key === "even balance") return "Even balance";
  if (key === "extra stiff") return "Extra stiff";
  return raw;
}

function getCardImageSrc(
  fp: FilterableProduct,
  fallback?: Product
): string {
  return fp.images[0] || fallback?.front || "";
}

function getProductArtworkModel(fp: FilterableProduct): Product {
  const staticMatch = getProductBySlug(fp.slug);
  if (staticMatch) return staticMatch;
  return {
    slug: fp.slug,
    name: fp.name,
    brand: fp.brand,
    series: fp.series,
    category:
      fp.category === "racquets" ||
      fp.category === "shoes" ||
      fp.category === "bags" ||
      fp.category === "apparel"
        ? fp.category
        : "accessories",
    price: (fp.pricePaise / 100),
    front: fp.images[0] ?? "",
    back: fp.images[1] ?? fp.images[0] ?? "",
    gallery: fp.images,
    colours: [{ name: "Standard", hex: "#111111" }],
    sizes: fp.variants.map((v) => ({
      label: v.sizeLabel,
      inStock: v.inStock,
    })),
    specs: {
      weight: fp.specs.weight || "Standard",
      balance: fp.specs.balance || "Standard",
      flex: fp.specs.flex || "Standard",
      level:
        fp.specs.level === "Beginner" ||
        fp.specs.level === "Intermediate" ||
        fp.specs.level === "Advanced" ||
        fp.specs.level === "Pro"
          ? fp.specs.level
          : "Intermediate",
    },
    theme: "light",
    badges: fp.badges,
    inStock: fp.inStock,
  };
}

export function CourtKitBuilderClient() {
  const {
    bagItems,
    addItemsToBag,
    openCartDrawer,
    wishlistSlugs,
    toggleWishlist,
    customerUser,
    customerAuthLoaded,
  } = useMotionContext();

  const searchParams = useSearchParams();
  const requestedModeParam = searchParams.get("mode");
  const requestedMode: KitMode | null =
    requestedModeParam === "beginner" ||
    requestedModeParam === "tournament" ||
    requestedModeParam === "custom"
      ? requestedModeParam
      : null;

  const [pool, setPool] = useState<FilterableProduct[]>(
    process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" ? STATIC_ALL : []
  );
  const [liveSynced, setLiveSynced] = useState(false);
  const [catalogLoadError, setCatalogLoadError] = useState<string | null>(null);

  const [viewStage, setViewStage] = useState<BuilderViewStage>(
    requestedMode ? "builder" : "intro"
  );
  const [mode, setMode] = useState<KitMode>(requestedMode ?? "custom");
  const [activeStep, setActiveStep] = useState<KitWorkflowStepKey>("racquets");
  const [visitedSteps, setVisitedSteps] = useState<Set<KitWorkflowStepKey>>(
    () => new Set(["racquets"])
  );
  const [kitItems, setKitItems] = useState<KitBuilderItem[]>(() =>
    process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" && requestedMode
      ? buildStarterKit(STATIC_ALL, requestedMode).items
      : []
  );
  const [kitInitialized, setKitInitialized] = useState(() =>
    process.env.NEXT_PUBLIC_GITHUB_PAGES === "true" ? Boolean(requestedMode) : false
  );

  const [prefs, setPrefs] = useState<KitPlayerPreferences>({
    level: null,
    style: null,
    preferredBrand: null,
    budgetMaxInr: null,
    shoeSizeUk: null,
    racketBalance: null,
  });

  // Category-specific step filters
  const [stepQuery, setStepQuery] = useState("");
  const [onlyInStock, setOnlyInStock] = useState(true);
  const [racketWeightFilter, setRacketWeightFilter] = useState("All");
  const [racketBalanceFilter, setRacketBalanceFilter] = useState("All");
  const [racketFlexFilter, setRacketFlexFilter] = useState("All");
  const [shoeSizeFilter, setShoeSizeFilter] = useState("All");
  const [shoeStyleFilter, setShoeStyleFilter] = useState("All");
  const [bagCapacityFilter, setBagCapacityFilter] = useState("All");
  const [bagFeatureFilter, setBagFeatureFilter] = useState("All");
  const [essentialSubFilter, setEssentialSubFilter] =
    useState<EssentialSubcategory>("All");

  // Draft variant choices per product slug
  const [cardVariantSelection, setCardVariantSelection] = useState<
    Record<string, { colour: string; size: string; variantId?: string }>
  >({});

  // Coupons & Server Quote
  const [activeCoupons, setActiveCoupons] = useState<ActiveStoreCoupon[]>([]);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState("");
  const [quote, setQuote] = useState<ServerQuoteResult | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);

  // Saved Kits
  const [savedKits, setSavedKits] = useState<SavedKitRecord[]>([]);
  const [saveKitName, setSaveKitName] = useState("");
  const [renamingKitId, setRenamingKitId] = useState<string | null>(null);
  const [renameKitInput, setRenameKitInput] = useState("");
  const [activeSavedKitId, setActiveSavedKitId] = useState<string | null>(null);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Quick View Drawer
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(
    null
  );

  // Add Kit to Bag outcome banners
  const [addingKitBusy, setAddingKitBusy] = useState(false);
  const [bagConfirmMessage, setBagConfirmMessage] = useState<string | null>(
    null
  );
  const [bagPartialWarning, setBagPartialWarning] = useState<string | null>(
    null
  );
  const [bagErrorMessage, setBagErrorMessage] = useState<string | null>(null);

  // Fetch live catalogue & active coupons
  const refreshLiveCatalogue = useCallback(() => {
    setCatalogLoadError(null);
    return Promise.all([
      fetch("/api/products", { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`Catalog HTTP ${r.status}`);
        return r.json();
      }),
      fetch("/api/kits/quote", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([prodJson, quoteInfoJson]) => {
        if (Array.isArray(prodJson?.products)) {
          setPool(prodJson.products);
          setLiveSynced(true);
        }
        if (Array.isArray(quoteInfoJson?.activeCoupons)) {
          setActiveCoupons(quoteInfoJson.activeCoupons);
        }
      })
      .catch(() => {
        setCatalogLoadError(
          "Could not refresh live store inventory. Showing cached catalogue information."
        );
      });
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/api/products", { cache: "no-store" }).then((r) => {
        if (!r.ok) throw new Error(`Catalog HTTP ${r.status}`);
        return r.json();
      }),
      fetch("/api/kits/quote", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([prodJson, quoteInfoJson]) => {
        if (!active) return;
        setCatalogLoadError(null);
        if (Array.isArray(prodJson?.products)) {
          setPool(prodJson.products);
          setLiveSynced(true);
        }
        if (Array.isArray(quoteInfoJson?.activeCoupons)) {
          setActiveCoupons(quoteInfoJson.activeCoupons);
        }
      })
      .catch(() => {
        if (!active) return;
        setCatalogLoadError(
          "Could not refresh live store inventory. Showing cached catalogue information."
        );
      });
    return () => {
      active = false;
    };
  }, []);

  // Load saved kits & player preferences
  const loadSavedKits = useCallback(async () => {
    if (customerUser) {
      const [kitsRes, prefsRes] = await Promise.all([
        fetch("/api/customer/kits"),
        fetch("/api/customer/preferences"),
      ]);
      if (kitsRes.ok) {
        const kJson = await kitsRes.json();
        setSavedKits(kJson.kits ?? []);
      }
      if (prefsRes.ok) {
        const pJson = await prefsRes.json();
        const gp = pJson.preferences;
        if (gp && gp.enabled) {
          setPrefs({
            level: gp.playingLevel ?? null,
            style: gp.playingStyle ?? null,
            preferredBrand: gp.preferredBrand ?? null,
            budgetMaxInr: gp.budgetMaxInr ?? null,
            shoeSizeUk: gp.shoeSizeUk ?? null,
            racketBalance: gp.racketBalance ?? null,
          });
        }
      }
      return;
    }

    try {
      const rawSaved = window.localStorage.getItem(GUEST_SAVED_KITS_KEY);
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (Array.isArray(parsed)) setSavedKits(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, [customerUser]);

  useEffect(() => {
    if (!customerAuthLoaded) return;
    let active = true;
    Promise.resolve().then(() => {
      if (active) return loadSavedKits();
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [customerAuthLoaded, loadSavedKits]);

  // Hydrate guest draft asynchronously after mount when no ?mode= URL param was supplied
  useEffect(() => {
    if (kitInitialized || pool.length === 0) return;
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const savedDraft = window.localStorage.getItem(GUEST_ACTIVE_KIT_KEY);
        if (savedDraft) {
          const parsed = JSON.parse(savedDraft) as {
            mode?: KitMode;
            items?: KitBuilderItem[];
          };
          if (Array.isArray(parsed.items)) {
            setMode(parsed.mode ?? "custom");
            setKitItems(
              parsed.items.map((item) => ({
                ...item,
                slot: normalizeKitSlot(item.slot),
              }))
            );
          }
        }
      } catch {
        // ignore storage errors
      } finally {
        if (active) setKitInitialized(true);
      }
    });
    return () => {
      active = false;
    };
  }, [kitInitialized, pool.length]);

  // Persist working draft across session reloads
  useEffect(() => {
    if (!kitInitialized) return;
    try {
      window.localStorage.setItem(
        GUEST_ACTIVE_KIT_KEY,
        JSON.stringify({ mode, items: kitItems })
      );
    } catch {
      // ignore storage errors
    }
  }, [mode, kitItems, kitInitialized]);

  // Keep server-validated quote synchronized with kitItems and coupon
  useEffect(() => {
    if (kitItems.length === 0) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setQuoteBusy(true);
        return fetch("/api/kits/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: kitItems.map((i) => ({
              slug: i.slug,
              sku: i.sku,
              colour: i.colour,
              size: i.size,
              quantity: i.quantity,
            })),
            couponCode: appliedCouponCode || undefined,
          }),
        });
      })
      .then((r) => (r.ok ? r.json() : null))
      .then((json: ServerQuoteResult | null) => {
        if (active && json) setQuote(json);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setQuoteBusy(false);
      });

    return () => {
      active = false;
    };
  }, [kitItems, appliedCouponCode]);

  const effectiveQuote = kitItems.length === 0 ? null : quote;

  const resetStepFilters = useCallback(() => {
    setStepQuery("");
    setRacketWeightFilter("All");
    setRacketBalanceFilter("All");
    setRacketFlexFilter("All");
    setShoeSizeFilter("All");
    setShoeStyleFilter("All");
    setBagCapacityFilter("All");
    setBagFeatureFilter("All");
    setEssentialSubFilter("All");
  }, []);

  const navigateStep = useCallback(
    (nextStep: KitWorkflowStepKey) => {
      setActiveStep(nextStep);
      setVisitedSteps((prev) => new Set(prev).add(nextStep));
      resetStepFilters();
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    },
    [resetStepFilters]
  );

  const handleSwitchMode = (nextMode: KitMode) => {
    setMode(nextMode);
    setActiveSavedKitId(null);
    setBagConfirmMessage(null);
    setBagPartialWarning(null);
    setBagErrorMessage(null);
    const starter = buildStarterKit(pool, nextMode, prefs);
    setKitItems(starter.items);
  };

  const currentStepIndex = KIT_WORKFLOW_STEPS.findIndex(
    (s) => s.key === activeStep
  );
  const currentStepDef =
    KIT_WORKFLOW_STEPS[currentStepIndex] ?? KIT_WORKFLOW_STEPS[0];

  const handleStepContinue = () => {
    if (currentStepIndex < KIT_WORKFLOW_STEPS.length - 1) {
      navigateStep(KIT_WORKFLOW_STEPS[currentStepIndex + 1].key);
    }
  };

  const handleStepBack = () => {
    if (currentStepIndex > 0) {
      navigateStep(KIT_WORKFLOW_STEPS[currentStepIndex - 1].key);
    } else {
      setViewStage("intro");
    }
  };

  // Base pool for the active equipment category (empty array on Review step)
  const rawCategoryPool = useMemo(() => {
    if (activeStep === "review") return [];
    return filterProductsForKitStep(pool, activeStep, "All");
  }, [pool, activeStep]);

  // Dynamic filter options derived strictly from actual catalogue attributes
  const categoryFilterOptions = useMemo(() => {
    const weights = new Set<string>();
    const balances = new Set<string>();
    const flexes = new Set<string>();
    const shoeSizes = new Set<string>();
    const shoeStyles = new Set<string>();
    const bagCaps = new Set<string>();
    const bagFeatures = new Set<string>();

    for (const p of rawCategoryPool) {
      if (activeStep === "racquets") {
        for (const w of extractRacquetWeightClasses(p)) weights.add(w);
        if (p.specs.balance) balances.add(p.specs.balance);
        if (p.specs.flex) flexes.add(p.specs.flex);
      } else if (activeStep === "shoes") {
        for (const v of p.variants) {
          if (v.inStock && v.availableOnline > 0 && v.sizeLabel) {
            shoeSizes.add(v.sizeLabel);
          }
        }
        if (p.specs.balance) shoeStyles.add(p.specs.balance);
      } else if (activeStep === "bags") {
        for (const v of p.variants) {
          if (v.sizeLabel) bagCaps.add(v.sizeLabel);
        }
        if (p.specs.balance) bagFeatures.add(p.specs.balance);
        if (p.specs.flex) bagFeatures.add(p.specs.flex);
      }
    }

    return {
      weights: Array.from(weights).sort(),
      balances: Array.from(balances),
      flexes: Array.from(flexes),
      shoeSizes: Array.from(shoeSizes).sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
      ),
      shoeStyles: Array.from(shoeStyles),
      bagCaps: Array.from(bagCaps).sort(),
      bagFeatures: Array.from(bagFeatures),
    };
  }, [rawCategoryPool, activeStep]);

  // Filtered products for current equipment step
  const stepProducts = useMemo(() => {
    if (activeStep === "review") return [];
    const base =
      activeStep === "essentials"
        ? filterProductsForKitStep(pool, "essentials", essentialSubFilter)
        : rawCategoryPool;

    const q = stepQuery.trim().toLowerCase();

    return base.filter((p) => {
      if (onlyInStock && (!p.inStock || p.totalAvailable <= 0)) return false;

      if (q) {
        const hay = [
          p.name,
          p.brand,
          p.series,
          p.specs.weight,
          p.specs.balance,
          p.specs.flex,
          p.specs.accessoryGroup,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (activeStep === "racquets") {
        if (racketWeightFilter !== "All") {
          const weights = extractRacquetWeightClasses(p);
          const hasWeight =
            weights.includes(racketWeightFilter) ||
            p.variants.some(
              (v) =>
                v.sizeLabel.toUpperCase().includes(racketWeightFilter) &&
                (!onlyInStock || v.inStock)
            );
          if (!hasWeight) return false;
        }
        if (
          racketBalanceFilter !== "All" &&
          p.specs.balance !== racketBalanceFilter
        ) {
          return false;
        }
        if (racketFlexFilter !== "All" && p.specs.flex !== racketFlexFilter) {
          return false;
        }
      }

      if (activeStep === "shoes") {
        if (shoeSizeFilter !== "All") {
          const hasSize = p.variants.some(
            (v) =>
              v.sizeLabel === shoeSizeFilter &&
              (!onlyInStock || (v.inStock && v.availableOnline > 0))
          );
          if (!hasSize) return false;
        }
        if (
          shoeStyleFilter !== "All" &&
          p.specs.balance !== shoeStyleFilter
        ) {
          return false;
        }
      }

      if (activeStep === "bags") {
        if (bagCapacityFilter !== "All") {
          const hasCap = p.variants.some(
            (v) =>
              v.sizeLabel === bagCapacityFilter &&
              (!onlyInStock || (v.inStock && v.availableOnline > 0))
          );
          if (!hasCap) return false;
        }
        if (
          bagFeatureFilter !== "All" &&
          p.specs.balance !== bagFeatureFilter &&
          p.specs.flex !== bagFeatureFilter
        ) {
          return false;
        }
      }

      return true;
    });
  }, [
    activeStep,
    pool,
    rawCategoryPool,
    essentialSubFilter,
    stepQuery,
    onlyInStock,
    racketWeightFilter,
    racketBalanceFilter,
    racketFlexFilter,
    shoeSizeFilter,
    shoeStyleFilter,
    bagCapacityFilter,
    bagFeatureFilter,
  ]);

  const stepRecommendations = useMemo(() => {
    if (activeStep === "review") return [];
    return recommendProductsForStep(stepProducts, activeStep, mode, prefs);
  }, [stepProducts, activeStep, mode, prefs]);

  // Resolve draft or valid default variant for a product card without ever picking an OOS variant
  const resolveCardVariant = useCallback(
    (fp: FilterableProduct, existing?: KitBuilderItem): FilterableVariant | null => {
      const draft = cardVariantSelection[fp.slug];
      if (draft) {
        const matched = fp.variants.find(
          (v) =>
            v.colourName === draft.colour &&
            v.sizeLabel === draft.size &&
            v.inStock &&
            v.availableOnline > 0
        );
        if (matched) return matched;
      }
      if (existing) {
        const existingMatch = fp.variants.find(
          (v) =>
            (existing.sku ? v.sku === existing.sku : true) &&
            v.colourName === existing.colour &&
            v.sizeLabel === existing.size &&
            v.inStock &&
            v.availableOnline > 0
        );
        if (existingMatch) return existingMatch;
      }
      return pickPreferredVariantForProduct(fp, prefs);
    },
    [cardVariantSelection, prefs]
  );

  const handleSelectOrReplaceProduct = (fp: FilterableProduct) => {
    if (activeStep === "review") return;
    const existing = kitItems.find(
      (i) => i.slug === fp.slug && normalizeKitSlot(i.slot) === activeStep
    );
    const chosenVar = resolveCardVariant(fp, existing);
    if (!chosenVar || !chosenVar.inStock || chosenVar.availableOnline <= 0) {
      return;
    }

    const newEntry: KitBuilderItem = {
      slot: activeStep as ActiveKitSlotKey,
      slug: fp.slug,
      variantId: chosenVar.id,
      sku: chosenVar.sku,
      colour: chosenVar.colourName,
      size: chosenVar.sizeLabel,
      quantity: existing?.quantity ?? 1,
      unitPricePaise: chosenVar.pricePaise || fp.pricePaise,
    };

    setBagConfirmMessage(null);
    setBagPartialWarning(null);
    setBagErrorMessage(null);

    setKitItems((prev) => {
      const sameProductIdx = prev.findIndex((x) => x.slug === fp.slug);
      if (sameProductIdx >= 0) {
        const next = [...prev];
        next[sameProductIdx] = newEntry;
        return next;
      }

      if (!currentStepDef.allowMultiple) {
        const withoutSlot = prev.filter(
          (x) => normalizeKitSlot(x.slot) !== activeStep
        );
        return [...withoutSlot, newEntry];
      }
      return [...prev, newEntry];
    });
  };

  const handleRemoveKitItem = (slug: string, sku?: string) => {
    setBagConfirmMessage(null);
    setBagPartialWarning(null);
    setBagErrorMessage(null);
    setKitItems((prev) =>
      prev.filter((i) => !(i.slug === slug && i.sku === sku))
    );
  };

  const handleUpdateKitQty = (
    slug: string,
    sku: string | undefined,
    delta: number
  ) => {
    setBagConfirmMessage(null);
    setBagPartialWarning(null);
    setBagErrorMessage(null);
    setKitItems((prev) =>
      prev
        .map((item) => {
          if (item.slug !== slug || item.sku !== sku) return item;
          const prod = pool.find((p) => p.slug === slug);
          const v = prod?.variants.find((x) => x.sku === sku);
          const maxQty = v ? Math.max(0, v.availableOnline) : 10;
          const nextQty = Math.max(0, Math.min(maxQty, item.quantity + delta));
          return { ...item, quantity: nextQty };
        })
        .filter((i) => i.quantity > 0)
    );
  };

  // Validate kit items cleanly against live pool + server quote + existing bag items
  const validationDetails = useMemo(() => {
    const unavailableSlugs = new Set<string>();
    const issueMessages: string[] = [];
    const priceChangedMessages: string[] = [];

    for (const item of kitItems) {
      const prod = pool.find((p) => p.slug === item.slug);
      if (!prod) {
        unavailableSlugs.add(item.slug);
        issueMessages.push(
          `"${item.slug}" is no longer available in the catalogue.`
        );
        continue;
      }

      const matchedVar =
        prod.variants.find((v) => v.sku === item.sku) ??
        prod.variants.find(
          (v) => v.colourName === item.colour && v.sizeLabel === item.size
        );

      if (!matchedVar || !matchedVar.inStock || matchedVar.availableOnline <= 0) {
        unavailableSlugs.add(item.slug);
        issueMessages.push(
          `${prod.name} (${item.colour} · ${item.size}) is currently out of stock.`
        );
        continue;
      }

      const existingBagQty = bagItems
        .filter(
          (b) =>
            b.slug === item.slug &&
            (matchedVar.sku
              ? b.sku === matchedVar.sku ||
                (b.colour === item.colour && b.size === item.size)
              : b.colour === item.colour && b.size === item.size)
        )
        .reduce((s, b) => s + b.quantity, 0);

      if (item.quantity + existingBagQty > matchedVar.availableOnline) {
        unavailableSlugs.add(item.slug);
        issueMessages.push(
          existingBagQty > 0
            ? `${prod.name} (${matchedVar.sizeLabel}): ${existingBagQty} already in your bag + ${item.quantity} in kit exceeds ${matchedVar.availableOnline} available online.`
            : `${prod.name} (${matchedVar.sizeLabel}) only has ${matchedVar.availableOnline} available online.`
        );
      }

      const liveUnitPaise = matchedVar.pricePaise || prod.pricePaise;
      if (
        typeof item.unitPricePaise === "number" &&
        item.unitPricePaise > 0 &&
        liveUnitPaise !== item.unitPricePaise
      ) {
        priceChangedMessages.push(
          `${prod.name} price updated from ${formatINR(
            (item.unitPricePaise / 100)
          )} to ${formatINR((liveUnitPaise / 100))}.`
        );
      }
    }

    return {
      unavailableSlugs,
      issueMessages,
      priceChangedMessages,
    };
  }, [kitItems, pool, bagItems]);

  // Real subtotal & genuine product savings (compareAtPricePaise - selling price)
  const pricingSummary = useMemo(() => {
    let sellingPaise = 0;
    let compareAtTotalPaise = 0;

    for (const item of kitItems) {
      const prod = pool.find((x) => x.slug === item.slug);
      const matchedVar = prod?.variants.find((x) => x.sku === item.sku);
      const unitPaise = matchedVar?.pricePaise ?? prod?.pricePaise ?? 0;
      const compareUnitPaise =
        prod?.compareAtPricePaise && prod.compareAtPricePaise > unitPaise
          ? prod.compareAtPricePaise
          : unitPaise;
      sellingPaise += unitPaise * item.quantity;
      compareAtTotalPaise += compareUnitPaise * item.quantity;
    }

    const originalInr = effectiveQuote
      ? (effectiveQuote.originalTotalPaise / 100)
      : (sellingPaise / 100);
    const productSavingsInr = Math.max(
      0,
      Math.round((compareAtTotalPaise - sellingPaise) / 100)
    );
    const couponDiscountInr = effectiveQuote
      ? (effectiveQuote.discountPaise / 100)
      : 0;
    const totalInr = effectiveQuote
      ? (effectiveQuote.finalTotalPaise / 100)
      : (sellingPaise / 100);

    return {
      originalInr,
      productSavingsInr,
      couponDiscountInr,
      totalInr,
    };
  }, [kitItems, pool, effectiveQuote]);

  // Add complete kit to existing bag with live validation and transparent partial failure handling
  const handleAddKitToBag = async () => {
    if (kitItems.length === 0 || addingKitBusy) return;
    setAddingKitBusy(true);
    setBagConfirmMessage(null);
    setBagPartialWarning(null);
    setBagErrorMessage(null);

    try {
      const res = await fetch("/api/kits/quote", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: kitItems.map((i) => ({
            slug: i.slug,
            sku: i.sku,
            colour: i.colour,
            size: i.size,
            quantity: i.quantity,
          })),
          couponCode: appliedCouponCode || undefined,
        }),
      });

      const latestQuote: ServerQuoteResult | null = await res
        .json()
        .catch(() => null);

      if (!res.ok || !latestQuote) {
        setBagErrorMessage(
          "Could not validate live kit inventory against the store. Please check your connection and try again."
        );
        return;
      }

      setQuote(latestQuote);

      const lineMap = new Map<string, ServerQuoteLineItem>();
      for (const li of latestQuote.lineItems ?? []) {
        lineMap.set(`${li.slug}::${li.sku}`, li);
      }

      const validPayloads: Parameters<typeof addItemsToBag>[0] = [];
      const failedReasons: string[] = [];

      for (const item of kitItems) {
        const prod = pool.find((p) => p.slug === item.slug);
        const staticP = getProductBySlug(item.slug);
        const matchedVar =
          prod?.variants.find((v) => v.sku === item.sku) ??
          prod?.variants.find(
            (v) => v.colourName === item.colour && v.sizeLabel === item.size
          );

        const serverLine =
          (matchedVar
            ? lineMap.get(`${item.slug}::${matchedVar.sku}`)
            : undefined) ??
          (item.sku ? lineMap.get(`${item.slug}::${item.sku}`) : undefined);

        if (!prod || !matchedVar || !serverLine) {
          failedReasons.push(
            `${prod?.name ?? staticP?.name ?? item.slug}: unavailable or unlisted in live catalogue.`
          );
          continue;
        }

        const existingBagQty = bagItems
          .filter(
            (b) =>
              b.slug === item.slug &&
              (b.sku === serverLine.sku ||
                (b.colour === item.colour && b.size === item.size))
          )
          .reduce((s, b) => s + b.quantity, 0);

        if (
          !serverLine.inStock ||
          serverLine.availableOnline < item.quantity ||
          existingBagQty + item.quantity > serverLine.availableOnline
        ) {
          failedReasons.push(
            existingBagQty > 0
              ? `${serverLine.name} (${serverLine.size}): only ${serverLine.availableOnline} online (${existingBagQty} already in your bag).`
              : `${serverLine.name} (${serverLine.size}): only ${serverLine.availableOnline} available online.`
          );
          continue;
        }

        const unitInr = (serverLine.unitPricePaise / 100);
        validPayloads.push({
          slug: item.slug,
          variantId: matchedVar.id,
          sku: serverLine.sku,
          category: staticP?.category ?? prod.category,
          name: serverLine.name,
          brand: prod.brand ?? staticP?.brand ?? "Yonex",
          price: unitInr,
          racketPrice: unitInr,
          image: getCardImageSrc(prod, staticP),
          size: serverLine.size,
          colour: serverLine.colour,
          quantity: item.quantity,
        });
      }

      if (validPayloads.length === 0) {
        setBagErrorMessage(
          failedReasons[0] ??
            latestQuote.stockErrors[0] ??
            "No items in this kit could be validated for purchase."
        );
        return;
      }

      const synced = await addItemsToBag(validPayloads);
      if (!synced) {
        setBagErrorMessage(
          "Could not save your kit items to your account bag. Your previous bag has been preserved."
        );
        return;
      }

      const addedUnits = validPayloads.reduce((s, x) => s + x.quantity, 0);

      if (failedReasons.length > 0) {
        setBagPartialWarning(
          `Added ${addedUnits} item${addedUnits === 1 ? "" : "s"} to your bag. Skipped ${
            failedReasons.length
          } unavailable item${
            failedReasons.length === 1 ? "" : "s"
          }: ${failedReasons.join(" ")}`
        );
        return;
      }

      setBagConfirmMessage(
        `Added ${addedUnits} kit item${addedUnits === 1 ? "" : "s"} to your shopping bag.${
          latestQuote.couponCode && latestQuote.discountPaise > 0
            ? ` Apply code ${latestQuote.couponCode} at checkout.`
            : ""
        }`
      );
    } catch {
      setBagErrorMessage(
        "Unexpected error while adding your kit to bag. Your previous bag was not changed."
      );
    } finally {
      setAddingKitBusy(false);
    }
  };

  // Saved Kits persistence helpers
  const persistGuestSavedKits = (nextList: SavedKitRecord[]) => {
    if (customerUser) return;
    try {
      window.localStorage.setItem(
        GUEST_SAVED_KITS_KEY,
        JSON.stringify(nextList)
      );
    } catch {
      // ignore storage errors
    }
  };

  const handleSaveKit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = saveKitName.trim();
    if (!cleanName || kitItems.length === 0) return;
    setSaveFeedback(null);

    if (customerUser) {
      if (activeSavedKitId) {
        const res = await fetch("/api/customer/kits", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: activeSavedKitId,
            name: cleanName,
            mode,
            items: kitItems,
            couponCode: appliedCouponCode || null,
          }),
        });
        if (res.ok) {
          await loadSavedKits();
          setSaveFeedback(`Updated "${cleanName}".`);
        }
      } else {
        const res = await fetch("/api/customer/kits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: cleanName,
            mode,
            items: kitItems,
            couponCode: appliedCouponCode || null,
          }),
        });
        if (res.ok) {
          const j = await res.json();
          setActiveSavedKitId(j.kit.id);
          await loadSavedKits();
          setSaveFeedback(`Saved "${cleanName}" to your account.`);
        }
      }
    } else {
      const created: SavedKitRecord = {
        id: activeSavedKitId ?? `guest_kit_${crypto.randomUUID()}`,
        name: cleanName,
        mode,
        items: kitItems,
        couponCode: appliedCouponCode || null,
        updatedAt: new Date().toISOString(),
      };
      const nextList = activeSavedKitId
        ? savedKits.map((k) => (k.id === activeSavedKitId ? created : k))
        : [created, ...savedKits];
      setSavedKits(nextList);
      setActiveSavedKitId(created.id);
      persistGuestSavedKits(nextList);
      setSaveFeedback(`Saved "${cleanName}" in this browser session.`);
    }

    setSaveKitName("");
    window.setTimeout(() => setSaveFeedback(null), 2600);
  };

  const handleDuplicateSavedKit = async (kit: SavedKitRecord) => {
    const dupName = `${kit.name} (Copy)`.slice(0, 60);
    if (customerUser) {
      const res = await fetch("/api/customer/kits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: dupName,
          mode: kit.mode,
          items: kit.items,
          couponCode: kit.couponCode,
        }),
      });
      if (res.ok) await loadSavedKits();
    } else {
      const next = [
        { ...kit, id: `guest_kit_${crypto.randomUUID()}`, name: dupName },
        ...savedKits,
      ];
      setSavedKits(next);
      persistGuestSavedKits(next);
    }
  };

  const handleRenameSavedKit = async (id: string) => {
    const clean = renameKitInput.trim();
    if (!clean) return;
    if (customerUser) {
      const res = await fetch("/api/customer/kits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name: clean }),
      });
      if (res.ok) await loadSavedKits();
    } else {
      const next = savedKits.map((k) =>
        k.id === id ? { ...k, name: clean } : k
      );
      setSavedKits(next);
      persistGuestSavedKits(next);
    }
    setRenamingKitId(null);
    setRenameKitInput("");
  };

  const handleDeleteSavedKit = async (id: string) => {
    if (customerUser) {
      const res = await fetch(
        `/api/customer/kits?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (res.ok) await loadSavedKits();
    } else {
      const next = savedKits.filter((k) => k.id !== id);
      setSavedKits(next);
      persistGuestSavedKits(next);
    }
    if (activeSavedKitId === id) setActiveSavedKitId(null);
  };

  const handleReopenKit = (kit: SavedKitRecord) => {
    setMode(kit.mode);
    setKitItems(
      kit.items.map((item) => ({
        ...item,
        slot: normalizeKitSlot(item.slot),
      }))
    );
    setAppliedCouponCode(kit.couponCode ?? "");
    setCouponInput(kit.couponCode ?? "");
    setActiveSavedKitId(kit.id);
    setSaveKitName(kit.name);
    setShowSavedDrawer(false);
    setViewStage("builder");
    navigateStep("review");
  };

  const landingShowcase = useMemo(() => {
    const slugs = [
      "astrox-100-zz-kurenai",
      "power-cushion-65z3-sand",
      "pro-tournament-bag-white",
      "super-grap-ac102ex",
    ];
    return slugs
      .map((s) => pool.find((p) => p.slug === s))
      .filter((p): p is FilterableProduct => Boolean(p));
  }, [pool]);

  const totalKitUnits = kitItems.reduce((s, x) => s + x.quantity, 0);
  const completedCategoryCount = (
    ["racquets", "shoes", "bags", "essentials"] as ActiveKitSlotKey[]
  ).filter((slot) =>
    kitItems.some((item) => normalizeKitSlot(item.slot) === slot)
  ).length;

  const progressPct = Math.round(
    ((currentStepIndex + 1) / KIT_WORKFLOW_STEPS.length) * 100
  );

  // Saved Kits Panel reusable snippet
  const renderSavedKitsDrawer = () =>
    showSavedDrawer ? (
      <section
        aria-label="Saved kits"
        className="rounded-2xl border border-[#111C28]/14 bg-[#F7F8FA] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold text-[#111C28]">
              {customerUser
                ? `${customerUser.name.split(" ")[0]}'s saved kits`
                : "Saved browser kits"}
            </h2>
            {!customerUser && (
              <p className="text-[12.5px] text-[#475569] mt-0.5">
                <TransitionLink
                  href="/account"
                  className="underline underline-offset-4 text-[#162332] font-medium"
                >
                  Sign in
                </TransitionLink>{" "}
                to save custom kits across devices.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowSavedDrawer(false)}
            className="w-8 h-8 rounded-full border border-[#111C28]/15 bg-white text-[#111C28] inline-flex items-center justify-center cursor-pointer hover:border-[#111C28]"
            aria-label="Close saved kits"
          >
            <X size={14} />
          </button>
        </div>

        {savedKits.length === 0 ? (
          <p className="text-[13px] text-[#475569]">
            No saved kits yet. Save an assembled kit from the summary panel or
            review step.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {savedKits.map((k) => (
              <div
                key={k.id}
                className={`rounded-2xl border p-4 space-y-3 bg-white ${
                  activeSavedKitId === k.id
                    ? "border-[#162332] ring-1 ring-[#162332]/15"
                    : "border-[#111C28]/12"
                }`}
              >
                {renamingKitId === k.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRenameSavedKit(k.id);
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={renameKitInput}
                      onChange={(e) => setRenameKitInput(e.target.value)}
                      className="flex-1 rounded-lg border border-[#111C28]/20 bg-[#F7F8FA] px-3 py-1.5 text-[12.5px] text-[#111C28]"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#162332] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[14px] text-[#111C28]">
                        {k.name}
                      </div>
                      <div className="text-[12px] text-[#475569] capitalize">
                        {k.mode} loadout · {k.items.length}{" "}
                        {k.items.length === 1 ? "item" : "items"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Rename ${k.name}`}
                        onClick={() => {
                          setRenamingKitId(k.id);
                          setRenameKitInput(k.name);
                        }}
                        className="p-1.5 rounded-lg border border-[#111C28]/12 text-[#475569] hover:text-[#111C28] cursor-pointer"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Duplicate ${k.name}`}
                        onClick={() => void handleDuplicateSavedKit(k)}
                        className="p-1.5 rounded-lg border border-[#111C28]/12 text-[#475569] hover:text-[#111C28] cursor-pointer"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${k.name}`}
                        onClick={() => void handleDeleteSavedKit(k.id)}
                        className="p-1.5 rounded-lg border border-[#111C28]/12 text-red-700 hover:border-red-300 cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => handleReopenKit(k)}
                  className="w-full min-h-[38px] rounded-xl border border-[#111C28]/20 text-[12.5px] font-semibold text-[#111C28] hover:border-[#111C28] transition-colors cursor-pointer"
                >
                  Open in kit builder
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    ) : null;

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-8">
      {/* Catalogue Fetch Warning */}
      {catalogLoadError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-amber-950">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-700 shrink-0" />
            <span>{catalogLoadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void refreshLiveCatalogue()}
            className="text-[12.5px] font-semibold underline underline-offset-4 text-[#111C28] cursor-pointer"
          >
            Retry live stock
          </button>
        </div>
      )}

      {viewStage === "intro" ? (
        /* ==================== SECTION A: LANDING EXPERIENCE ==================== */
        <div className="space-y-8">
          <section className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-6 sm:p-8 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-5">
              <nav
                aria-label="Breadcrumb"
                className="text-[12px] text-[#475569] flex items-center gap-1.5"
              >
                <TransitionLink
                  href="/"
                  className="hover:text-[#111C28] transition-colors"
                >
                  Home
                </TransitionLink>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">
                  Court Kit Builder
                </span>
              </nav>

              <div className="space-y-3">
                <h1
                  className="text-[32px] sm:text-[42px] lg:text-[48px] font-bold tracking-[-0.03em] leading-[1.08] text-[#111C28]"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                  }}
                >
                  Build your court kit.
                </h1>
                <p className="text-[15px] sm:text-[16.5px] text-[#475569] max-w-xl leading-relaxed">
                  Choose your racket, court shoes, kit bag and essentials. Build
                  a complete setup that matches your game.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setViewStage("builder");
                    navigateStep("racquets");
                  }}
                  className="min-h-[48px] px-7 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Start building</span>
                  <ArrowRight size={15} />
                </button>
                <TransitionLink
                  href="/collections/racquets"
                  className="min-h-[48px] px-6 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[#111C28] text-[14px] font-semibold inline-flex items-center transition-colors"
                >
                  Browse equipment
                </TransitionLink>
                {savedKits.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSavedDrawer((s) => !s)}
                    className="min-h-[48px] px-5 rounded-xl border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[#111C28] text-[13.5px] font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <FolderOpen size={15} />
                    <span>Saved kits ({savedKits.length})</span>
                  </button>
                )}
              </div>

              <p className="text-[12.5px] text-[#475569]">
                Live pricing and variant stock across {pool.length} catalogue
                products · Skip any category or adjust anytime
              </p>
            </div>

            {/* Real Catalogue Equipment Composition */}
            <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
              {landingShowcase.map((item) => {
                const fallback = getProductBySlug(item.slug);
                const imgSrc = getCardImageSrc(item, fallback);
                const priceInr = (item.pricePaise / 100);
                const categoryTitle =
                  item.category === "racquets"
                    ? "Racket"
                    : item.category === "shoes"
                    ? "Court shoes"
                    : item.category === "bags"
                    ? "Kit bag"
                    : "Essentials";
                return (
                  <TransitionLink
                    key={item.slug}
                    href={`/products/${item.slug}`}
                    className="group rounded-2xl border border-[#111C28]/10 bg-white p-3.5 flex flex-col justify-between gap-2.5 hover:border-[#111C28]/25 transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px] font-medium text-[#475569]">
                      <span>{categoryTitle}</span>
                      <span>{item.brand}</span>
                    </div>
                    <div className="relative aspect-[5/4] w-full bg-[#F2F4F7] rounded-xl overflow-hidden p-2">
                      {imgSrc ? (
                        <Image
                          src={imgSrc}
                          unoptimized={/^https?:\/\//i.test(imgSrc)}
                          alt={`${item.brand} ${item.name}`}
                          fill
                          sizes="(max-width: 1024px) 42vw, 240px"
                          priority
                          className="object-contain object-center transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : fallback ? (
                        <AccessoryArtwork
                          product={fallback}
                          className="w-full h-full object-contain"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[13px] font-semibold text-[#111C28] truncate">
                        {item.name}
                      </p>
                      <p className="text-[12.5px] font-bold text-[#162332] tabular-nums">
                        {formatINR(priceInr)}
                      </p>
                    </div>
                  </TransitionLink>
                );
              })}
            </div>
          </section>

          {renderSavedKitsDrawer()}

          {/* Quick Overview + Optional Preset Starting Points */}
          <section
            aria-label="Choose how to start"
            className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5"
          >
            {[
              {
                id: "custom" as KitMode,
                title: "Build from scratch",
                desc: "Step through rackets, shoes, kit bag and essentials and add only what your game needs.",
                cta: "Start custom kit",
              },
              {
                id: "beginner" as KitMode,
                title: "Club & progression loadout",
                desc: "Pre-fills approachable Medium-flex racket, comfortable shoes, carry bag and match shuttles as a starting point.",
                cta: "Load club setup",
              },
              {
                id: "tournament" as KitMode,
                title: "Tournament performance loadout",
                desc: "Pre-fills Pro Tour racket, stability footwear, thermo-lined bag, string, grip and tournament shuttles.",
                cta: "Load tournament setup",
              },
            ].map((preset) => (
              <div
                key={preset.id}
                className="rounded-2xl border border-[#111C28]/12 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <h2 className="text-[16px] font-bold text-[#111C28]">
                    {preset.title}
                  </h2>
                  <p className="text-[13.5px] text-[#475569] leading-relaxed">
                    {preset.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleSwitchMode(preset.id);
                    setViewStage("builder");
                    navigateStep("racquets");
                  }}
                  className="min-h-[42px] px-4 rounded-xl border border-[#111C28]/20 bg-[#F7F8FA] hover:border-[#111C28] hover:bg-white text-[13px] font-semibold text-[#111C28] inline-flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>{preset.cta}</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            ))}
          </section>
        </div>
      ) : (
        /* ==================== SECTIONS B–H: 5-STEP WORKSPACE ==================== */
        <div className="space-y-6">
          {/* Header Bar */}
          <div className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#111C28]/10">
            <div className="space-y-1.5">
              <nav
                aria-label="Breadcrumb"
                className="text-[12px] text-[#475569] flex items-center gap-1.5"
              >
                <TransitionLink
                  href="/"
                  className="hover:text-[#111C28] transition-colors"
                >
                  Home
                </TransitionLink>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => setViewStage("intro")}
                  className="hover:text-[#111C28] transition-colors cursor-pointer"
                >
                  Court Kit Builder
                </button>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">
                  {currentStepDef.label}
                </span>
              </nav>

              <h1
                className="text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] leading-[1.12] text-[#111C28]"
                style={{
                  fontFamily:
                    'var(--font-inter-tight), "Inter Tight", sans-serif',
                }}
              >
                Build your court kit
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowSavedDrawer((s) => !s)}
                className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12.5px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <FolderOpen size={14} />
                <span>Saved kits ({savedKits.length})</span>
              </button>
              <TransitionLink
                href="/cart"
                className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12.5px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 transition-colors"
              >
                <ShoppingBag size={14} />
                <span>View bag</span>
              </TransitionLink>
            </div>
          </div>

          {renderSavedKitsDrawer()}

          {/* Preset Mode Bar (Optional Loadout Switcher) */}
          <div className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[12.5px] text-[#475569]">
              <Layers size={15} className="text-[#162332] shrink-0" />
              <span>
                Starting loadout:{" "}
                <strong className="text-[#111C28]">
                  {mode === "custom"
                    ? "Custom setup"
                    : mode === "beginner"
                    ? "Club & progression"
                    : "Tournament"}
                </strong>
                {liveSynced ? " · live inventory" : ""}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "custom" as KitMode, label: "Custom (empty)" },
                  { id: "beginner" as KitMode, label: "Club preset" },
                  { id: "tournament" as KitMode, label: "Tournament preset" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={mode === m.id}
                  onClick={() => handleSwitchMode(m.id)}
                  className={`min-h-[34px] px-3 rounded-lg border text-[12px] font-semibold transition-colors cursor-pointer ${
                    mode === m.id
                      ? "bg-[#162332] text-white border-[#162332]"
                      : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* 5-Step Progress Indicator & Navigable Pills */}
          <div className="space-y-3">
            <div className="flex items-center justify-between text-[12.5px] font-medium text-[#475569]">
              <span>
                Step {currentStepDef.stepNumber} of {KIT_WORKFLOW_STEPS.length}:{" "}
                {currentStepDef.label}
              </span>
              <span className="tabular-nums">{progressPct}%</span>
            </div>

            <div
              className="h-2 w-full rounded-full bg-[#F2F4F7] overflow-hidden"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-[#162332] transition-all duration-300 ease-out"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-0.5">
              {KIT_WORKFLOW_STEPS.map((s) => {
                const isCurrent = activeStep === s.key;
                const countInSlot =
                  s.key === "review"
                    ? totalKitUnits
                    : kitItems
                        .filter((i) => normalizeKitSlot(i.slot) === s.key)
                        .reduce((sum, i) => sum + i.quantity, 0);
                const wasSkipped =
                  s.key !== "review" &&
                  !isCurrent &&
                  visitedSteps.has(s.key) &&
                  countInSlot === 0;

                return (
                  <button
                    key={s.key}
                    type="button"
                    aria-current={isCurrent ? "step" : undefined}
                    onClick={() => navigateStep(s.key)}
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-[12.5px] font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                      isCurrent
                        ? "bg-[#162332] text-white border-[#162332]"
                        : countInSlot > 0
                        ? "bg-white text-[#111C28] border-[#111C28]/25 hover:border-[#111C28]"
                        : "bg-[#F7F8FA] text-[#475569] border-[#111C28]/12 hover:border-[#111C28]"
                    }`}
                  >
                    <span>
                      {s.stepNumber}. {s.label}
                    </span>
                    {s.key !== "review" && countInSlot > 0 && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] tabular-nums ${
                          isCurrent
                            ? "bg-white text-[#162332]"
                            : "bg-[#162332] text-white"
                        }`}
                      >
                        {countInSlot}
                      </span>
                    )}
                    {wasSkipped && (
                      <span className="text-[11px] font-normal text-[#64748B]">
                        (Skipped)
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Two-Column Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-start">
            {/* LEFT COLUMN: Product Selection Workspace OR Step 5 Review */}
            <div className="lg:col-span-8 space-y-5">
              {activeStep === "review" ? (
                /* ==================== STEP 5: REVIEW KIT ==================== */
                <section
                  aria-label="Review court kit"
                  className="rounded-2xl border border-[#111C28]/12 bg-white p-5 sm:p-7 space-y-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#111C28]/10 pb-4">
                    <div>
                      <h2
                        className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
                        style={{
                          fontFamily:
                            'var(--font-inter-tight), "Inter Tight", sans-serif',
                        }}
                      >
                        Review your court kit
                      </h2>
                      <p className="text-[13.5px] text-[#475569] mt-1">
                        {kitItems.length === 0
                          ? "No equipment selected yet. Pick items from any category to build your setup."
                          : `${totalKitUnits} ${
                              totalKitUnits === 1 ? "item" : "items"
                            } across ${completedCategoryCount} of 4 categories. You can edit, adjust quantities or remove items before adding to bag.`}
                      </p>
                    </div>
                  </div>

                  {/* Validation & Price Drift Alerts */}
                  {validationDetails.issueMessages.length > 0 && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-200 bg-red-50 p-4 text-[13px] text-red-900 space-y-1.5"
                    >
                      <div className="flex items-center gap-2 font-semibold">
                        <AlertCircle size={16} className="shrink-0" />
                        <span>Action needed before checkout</span>
                      </div>
                      <ul className="list-disc pl-5 space-y-1">
                        {validationDetails.issueMessages.map((msg) => (
                          <li key={msg}>{msg}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {validationDetails.priceChangedMessages.length > 0 && (
                    <div
                      role="status"
                      className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-950 space-y-1"
                    >
                      <p className="font-semibold">
                        Store price updates detected
                      </p>
                      <ul className="list-disc pl-5 space-y-0.5">
                        {validationDetails.priceChangedMessages.map((msg) => (
                          <li key={msg}>{msg}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {kitItems.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#111C28]/20 bg-[#F7F8FA] p-8 text-center space-y-4">
                      <p className="text-[16px] font-bold text-[#111C28]">
                        Your kit is currently empty.
                      </p>
                      <p className="text-[13.5px] text-[#475569] max-w-md mx-auto">
                        Jump back to any equipment category below to add what
                        you need, or load a starter setup above.
                      </p>
                      <div className="flex flex-wrap justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => navigateStep("racquets")}
                          className="min-h-[42px] px-5 rounded-xl bg-[#162332] text-white text-[13px] font-semibold cursor-pointer"
                        >
                          Select a racket
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateStep("shoes")}
                          className="min-h-[42px] px-4 rounded-xl border border-[#111C28]/20 bg-white text-[13px] font-semibold text-[#111C28] cursor-pointer"
                        >
                          Select court shoes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {(
                        [
                          { key: "racquets" as ActiveKitSlotKey, label: "Racket" },
                          { key: "shoes" as ActiveKitSlotKey, label: "Court shoes" },
                          { key: "bags" as ActiveKitSlotKey, label: "Kit bag" },
                          { key: "essentials" as ActiveKitSlotKey, label: "Essentials" },
                        ] as const
                      ).map((group) => {
                        const groupItems = kitItems.filter(
                          (i) => normalizeKitSlot(i.slot) === group.key
                        );
                        return (
                          <div
                            key={group.key}
                            className="rounded-2xl border border-[#111C28]/10 bg-[#F7F8FA] p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[13.5px] font-bold text-[#111C28]">
                                  {group.label}
                                </span>
                                <span className="text-[12px] text-[#64748B]">
                                  {groupItems.length === 0
                                    ? "Skipped"
                                    : `${groupItems.reduce(
                                        (s, x) => s + x.quantity,
                                        0
                                      )} selected`}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => navigateStep(group.key)}
                                className="text-[12.5px] font-semibold text-[#162332] hover:underline underline-offset-4 cursor-pointer"
                              >
                                {groupItems.length === 0 ? "Add item" : "Edit"}
                              </button>
                            </div>

                            {groupItems.length > 0 && (
                              <div className="space-y-2.5">
                                {groupItems.map((item) => {
                                  const prod = pool.find(
                                    (p) => p.slug === item.slug
                                  );
                                  const staticP = getProductBySlug(item.slug);
                                  const matchedVar =
                                    prod?.variants.find(
                                      (v) => v.sku === item.sku
                                    ) ??
                                    prod?.variants.find(
                                      (v) =>
                                        v.colourName === item.colour &&
                                        v.sizeLabel === item.size
                                    );
                                  const imgSrc = prod
                                    ? getCardImageSrc(prod, staticP)
                                    : staticP?.front ?? "";
                                  const unitInr = matchedVar
                                    ? (matchedVar.pricePaise / 100)
                                    : prod
                                    ? (prod.pricePaise / 100)
                                    : staticP?.price ?? 0;
                                  const hasIssue =
                                    validationDetails.unavailableSlugs.has(
                                      item.slug
                                    );
                                  const maxStock = matchedVar
                                    ? matchedVar.availableOnline
                                    : 10;

                                  return (
                                    <div
                                      key={`${item.slug}-${item.sku ?? item.size}`}
                                      className={`rounded-xl border bg-white p-3.5 flex flex-wrap sm:flex-nowrap items-center gap-3.5 ${
                                        hasIssue
                                          ? "border-red-300 bg-red-50/40"
                                          : "border-[#111C28]/10"
                                      }`}
                                    >
                                      <TransitionLink
                                        href={`/products/${item.slug}`}
                                        className="relative w-16 h-16 rounded-lg bg-[#F2F4F7] p-1.5 flex items-center justify-center shrink-0 overflow-hidden"
                                      >
                                        {imgSrc ? (
                                          <Image
                                            src={imgSrc}
                                            unoptimized={/^https?:\/\//i.test(imgSrc)}
                                            alt={prod?.name ?? item.slug}
                                            fill
                                            sizes="64px"
                                            className="object-contain"
                                          />
                                        ) : staticP ? (
                                          <AccessoryArtwork
                                            product={staticP}
                                            className="max-h-full max-w-full"
                                          />
                                        ) : null}
                                      </TransitionLink>

                                      <div className="flex-1 min-w-[160px] space-y-0.5">
                                        <p className="text-[11.5px] text-[#475569]">
                                          {prod?.brand ?? staticP?.brand}
                                        </p>
                                        <TransitionLink
                                          href={`/products/${item.slug}`}
                                          className="text-[14px] font-bold text-[#111C28] hover:underline underline-offset-4 block"
                                        >
                                          {prod?.name ?? staticP?.name ?? item.slug}
                                        </TransitionLink>
                                        <p className="text-[12px] text-[#475569]">
                                          Variant: {item.colour} · {item.size}
                                        </p>
                                        {hasIssue && (
                                          <p className="text-[11.5px] font-medium text-red-700">
                                            Stock unavailable or limit exceeded
                                          </p>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-3 ml-auto">
                                        <div className="inline-flex items-center rounded-lg border border-[#111C28]/15 bg-[#F7F8FA] h-9">
                                          <button
                                            type="button"
                                            aria-label={`Decrease quantity for ${
                                              prod?.name ?? item.slug
                                            }`}
                                            onClick={() =>
                                              handleUpdateKitQty(
                                                item.slug,
                                                item.sku,
                                                -1
                                              )
                                            }
                                            className="w-8 h-full inline-flex items-center justify-center text-[#111C28] cursor-pointer"
                                          >
                                            <Minus size={12} />
                                          </button>
                                          <span className="px-2 text-[12.5px] font-semibold tabular-nums">
                                            {item.quantity}
                                          </span>
                                          <button
                                            type="button"
                                            aria-label={`Increase quantity for ${
                                              prod?.name ?? item.slug
                                            }`}
                                            disabled={item.quantity >= maxStock}
                                            onClick={() =>
                                              handleUpdateKitQty(
                                                item.slug,
                                                item.sku,
                                                1
                                              )
                                            }
                                            className="w-8 h-full inline-flex items-center justify-center text-[#111C28] disabled:opacity-35 cursor-pointer"
                                          >
                                            <Plus size={12} />
                                          </button>
                                        </div>

                                        <span className="text-[14px] font-bold text-[#111C28] tabular-nums min-w-[78px] text-right">
                                          {formatINR(unitInr * item.quantity)}
                                        </span>

                                        <button
                                          type="button"
                                          aria-label={`Remove ${
                                            prod?.name ?? item.slug
                                          } from kit`}
                                          onClick={() =>
                                            handleRemoveKitItem(
                                              item.slug,
                                              item.sku
                                            )
                                          }
                                          className="p-2 rounded-lg text-[#64748B] hover:text-red-700 cursor-pointer"
                                        >
                                          <Trash2 size={15} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Step 5 Bottom Controls */}
                  <div className="pt-4 border-t border-[#111C28]/10 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleStepBack}
                      className="min-h-[44px] px-5 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13.5px] font-semibold text-[#111C28] inline-flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <ArrowLeft size={14} />
                      <span>Back to essentials</span>
                    </button>

                    <button
                      type="button"
                      disabled={kitItems.length === 0 || addingKitBusy}
                      onClick={() => void handleAddKitToBag()}
                      className="min-h-[46px] px-7 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[14px] font-semibold inline-flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                    >
                      <ShoppingBag size={15} />
                      <span>
                        {addingKitBusy
                          ? "Validating inventory..."
                          : "Add kit to bag"}
                      </span>
                    </button>
                  </div>
                </section>
              ) : (
                /* ==================== STEPS 1–4: PRODUCT SELECTION WORKSPACE ==================== */
                <div className="space-y-5">
                  {/* Category Header + Specific Filters */}
                  <div className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2
                          className="text-[20px] sm:text-[22px] font-bold text-[#111C28]"
                          style={{
                            fontFamily:
                              'var(--font-inter-tight), "Inter Tight", sans-serif',
                          }}
                        >
                          Step {currentStepDef.stepNumber}:{" "}
                          {currentStepDef.label}
                        </h2>
                        <p className="text-[13px] text-[#475569] mt-0.5">
                          {currentStepDef.subtitle}
                        </p>
                      </div>

                      <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#111C28] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={onlyInStock}
                          onChange={(e) => setOnlyInStock(e.target.checked)}
                          className="w-4 h-4 accent-[#162332] rounded"
                        />
                        <span>In stock only</span>
                      </label>
                    </div>

                    {/* Essentials Subcategory Tabs (Step 4) */}
                    {activeStep === "essentials" && (
                      <div className="flex flex-wrap gap-1.5">
                        {ESSENTIAL_SUBCATEGORIES.map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            aria-pressed={essentialSubFilter === sub}
                            onClick={() => setEssentialSubFilter(sub)}
                            className={`min-h-[34px] px-3 rounded-lg border text-[12px] font-semibold transition-colors cursor-pointer ${
                              essentialSubFilter === sub
                                ? "bg-[#162332] text-white border-[#162332]"
                                : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                            }`}
                          >
                            {sub === "All" ? "All essentials" : sub}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Search + Dynamic Category-Specific Filters */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <div className="relative sm:col-span-2 lg:col-span-1">
                        <Search
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                          aria-hidden="true"
                        />
                        <input
                          value={stepQuery}
                          onChange={(e) => setStepQuery(e.target.value)}
                          placeholder={`Search ${currentStepDef.label.toLowerCase()}...`}
                          aria-label={`Search ${currentStepDef.label}`}
                          className="w-full h-10 rounded-xl border border-[#111C28]/18 bg-white pl-9 pr-3 text-[13px] text-[#111C28] placeholder:text-[#64748B] focus:outline-none focus:border-[#162332]"
                        />
                      </div>

                      {activeStep === "racquets" && (
                        <>
                          <select
                            aria-label="Filter rackets by weight"
                            value={racketWeightFilter}
                            onChange={(e) =>
                              setRacketWeightFilter(e.target.value)
                            }
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Weight: All</option>
                            {categoryFilterOptions.weights.map((w) => (
                              <option key={w} value={w}>
                                Weight: {w}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Filter rackets by balance"
                            value={racketBalanceFilter}
                            onChange={(e) =>
                              setRacketBalanceFilter(e.target.value)
                            }
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Balance: All</option>
                            {categoryFilterOptions.balances.map((b) => (
                              <option key={b} value={b}>
                                {formatSpecChip(b)}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Filter rackets by shaft flexibility"
                            value={racketFlexFilter}
                            onChange={(e) =>
                              setRacketFlexFilter(e.target.value)
                            }
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Shaft flex: All</option>
                            {categoryFilterOptions.flexes.map((f) => (
                              <option key={f} value={f}>
                                {formatSpecChip(f)}
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      {activeStep === "shoes" && (
                        <>
                          <select
                            aria-label="Filter shoes by UK size"
                            value={shoeSizeFilter}
                            onChange={(e) => setShoeSizeFilter(e.target.value)}
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Size: All UK sizes</option>
                            {categoryFilterOptions.shoeSizes.map((sz) => (
                              <option key={sz} value={sz}>
                                {sz}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Filter shoes by support profile"
                            value={shoeStyleFilter}
                            onChange={(e) => setShoeStyleFilter(e.target.value)}
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Profile: All</option>
                            {categoryFilterOptions.shoeStyles.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      {activeStep === "bags" && (
                        <>
                          <select
                            aria-label="Filter bags by capacity"
                            value={bagCapacityFilter}
                            onChange={(e) =>
                              setBagCapacityFilter(e.target.value)
                            }
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Capacity: All</option>
                            {categoryFilterOptions.bagCaps.map((cap) => (
                              <option key={cap} value={cap}>
                                {cap}
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label="Filter bags by build feature"
                            value={bagFeatureFilter}
                            onChange={(e) =>
                              setBagFeatureFilter(e.target.value)
                            }
                            className="h-10 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] font-medium text-[#111C28]"
                          >
                            <option value="All">Features: All</option>
                            {categoryFilterOptions.bagFeatures.map((ft) => (
                              <option key={ft} value={ft}>
                                {ft}
                              </option>
                            ))}
                          </select>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Step Recommendation Note when using Preset */}
                  {stepRecommendations.length > 0 && mode !== "custom" && (
                    <div className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-4 py-3 flex flex-wrap items-center gap-2 text-[12.5px] text-[#111C28]">
                      <Sparkles
                        size={15}
                        className="shrink-0 text-[#162332]"
                        aria-hidden="true"
                      />
                      <span>
                        Suggested for{" "}
                        <strong>
                          {mode === "beginner" ? "Club" : "Tournament"}
                        </strong>{" "}
                        setup:{" "}
                        <strong>
                          {
                            stepProducts.find(
                              (p) => p.slug === stepRecommendations[0].slug
                            )?.name
                          }
                        </strong>{" "}
                        — {stepRecommendations[0].reason}
                      </span>
                    </div>
                  )}

                  {/* Product Grid */}
                  {stepProducts.length === 0 ? (
                    <div className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-10 text-center space-y-3">
                      <p className="text-[16px] font-bold text-[#111C28]">
                        No {currentStepDef.label.toLowerCase()} match your
                        current filters.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          resetStepFilters();
                          setOnlyInStock(false);
                        }}
                        className="min-h-[40px] px-5 rounded-xl bg-[#162332] text-white text-[13px] font-semibold cursor-pointer"
                      >
                        Reset step filters
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 items-stretch">
                      {stepProducts.map((fp) => {
                        const staticProd = getProductBySlug(fp.slug);
                        const artworkProd = getProductArtworkModel(fp);
                        const imgSrc = getCardImageSrc(fp, staticProd);
                        const existingInKit = kitItems.find(
                          (i) =>
                            i.slug === fp.slug &&
                            normalizeKitSlot(i.slot) === activeStep
                        );

                        const activeVariant = resolveCardVariant(
                          fp,
                          existingInKit
                        );
                        const sellingInr = Math.round(
                          (activeVariant?.pricePaise ?? fp.pricePaise) / 100
                        );
                        const compareInr =
                          fp.compareAtPricePaise &&
                          fp.compareAtPricePaise >
                            (activeVariant?.pricePaise ?? fp.pricePaise)
                            ? (fp.compareAtPricePaise / 100)
                            : null;
                        const discountPct = compareInr
                          ? Math.round(
                              ((compareInr - sellingInr) / compareInr) * 100
                            )
                          : null;

                        const recInfo = stepRecommendations.find(
                          (r) => r.slug === fp.slug
                        );

                        const slotHasOther =
                          !currentStepDef.allowMultiple &&
                          kitItems.some(
                            (i) =>
                              normalizeKitSlot(i.slot) === activeStep &&
                              i.slug !== fp.slug
                          );

                        const isProductAvailable =
                          fp.inStock &&
                          fp.totalAvailable > 0 &&
                          Boolean(activeVariant);

                        const isWishlisted = wishlistSlugs.includes(fp.slug);

                        const isExactVariantInKit =
                          Boolean(existingInKit) &&
                          Boolean(activeVariant) &&
                          existingInKit!.colour === activeVariant!.colourName &&
                          existingInKit!.size === activeVariant!.sizeLabel;

                        const distinctColours = Array.from(
                          new Set(fp.variants.map((v) => v.colourName))
                        );
                        const variantsForSelectedColour = fp.variants.filter(
                          (v) =>
                            activeVariant
                              ? v.colourName === activeVariant.colourName
                              : true
                        );

                        const stageAspect =
                          fp.category === "racquets"
                            ? "aspect-[10/11]"
                            : fp.category === "shoes" || fp.category === "bags"
                            ? "aspect-[5/4]"
                            : "aspect-square";

                        return (
                          <article
                            key={fp.slug}
                            className={`rounded-2xl border bg-white overflow-hidden flex flex-col justify-between transition-colors ${
                              existingInKit
                                ? "border-[#162332] ring-1 ring-[#162332]/20"
                                : "border-[#111C28]/12 hover:border-[#111C28]/25"
                            }`}
                          >
                            <div>
                              {/* Cool Grey Product Image Stage */}
                              <div
                                className={`relative ${stageAspect} w-full bg-[#F2F4F7] border-b border-[#111C28]/8 p-3 overflow-hidden flex items-center justify-center`}
                              >
                                <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap gap-1.5">
                                  {existingInKit && (
                                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10.5px] font-semibold">
                                      In kit
                                    </span>
                                  )}
                                  {!existingInKit &&
                                    recInfo &&
                                    mode !== "custom" && (
                                      <span className="px-2.5 py-0.5 rounded-full bg-[#162332] text-white text-[10.5px] font-semibold">
                                        Recommended
                                      </span>
                                    )}
                                  {discountPct && discountPct > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-[#111C28] text-white text-[10.5px] font-semibold tabular-nums">
                                      {discountPct}% OFF
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => toggleWishlist(fp.slug)}
                                  aria-label={
                                    isWishlisted
                                      ? `Remove ${fp.name} from wishlist`
                                      : `Save ${fp.name} to wishlist`
                                  }
                                  aria-pressed={isWishlisted}
                                  className={`absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                                    isWishlisted
                                      ? "bg-[#111C28] text-white border-[#111C28]"
                                      : "bg-white/95 border-[#111C28]/15 text-[#111C28] hover:border-[#111C28]"
                                  }`}
                                >
                                  <Heart
                                    size={14}
                                    fill={isWishlisted ? "currentColor" : "none"}
                                  />
                                </button>

                                <TransitionLink
                                  href={`/products/${fp.slug}`}
                                  className="relative w-full h-full flex items-center justify-center"
                                >
                                  {imgSrc ? (
                                    <Image
                                      src={imgSrc}
                                      unoptimized={/^https?:\/\//i.test(imgSrc)}
                                      alt={`${fp.brand} ${fp.name}`}
                                      fill
                                      sizes="(max-width: 768px) 84vw, (max-width: 1280px) 40vw, 280px"
                                      className="object-contain object-center"
                                    />
                                  ) : (
                                    <AccessoryArtwork
                                      product={artworkProd}
                                      className="max-h-[82%] max-w-[82%] object-contain"
                                    />
                                  )}
                                </TransitionLink>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setQuickViewProduct(staticProd ?? artworkProd)
                                  }
                                  className="absolute bottom-2.5 right-2.5 z-10 h-7 px-2.5 rounded-full border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[11px] font-semibold text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye size={12} />
                                  <span>Quick view</span>
                                </button>
                              </div>

                              {/* Product Info */}
                              <div className="p-4 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                                  <span className="text-[#475569] font-medium truncate">
                                    {fp.brand}
                                    {fp.category === "accessories" &&
                                    fp.specs.accessoryGroup
                                      ? ` · ${getEssentialSubcategory(fp)}`
                                      : fp.series
                                      ? ` · ${fp.series}`
                                      : ""}
                                  </span>
                                  <span
                                    className={
                                      isProductAvailable
                                        ? "text-emerald-700 font-medium shrink-0"
                                        : "text-[#64748B] shrink-0"
                                    }
                                  >
                                    {isProductAvailable
                                      ? "In stock"
                                      : "Out of stock"}
                                  </span>
                                </div>

                                <h3 className="text-[15.5px] font-bold text-[#111C28] leading-snug">
                                  <TransitionLink
                                    href={`/products/${fp.slug}`}
                                    className="hover:underline underline-offset-4"
                                  >
                                    {fp.name}
                                  </TransitionLink>
                                </h3>

                                <div className="flex items-baseline gap-2">
                                  <span className="text-[16.5px] font-bold text-[#111C28] tabular-nums">
                                    {formatINR(sellingInr)}
                                  </span>
                                  {compareInr && (
                                    <span className="text-[12px] text-[#64748B] line-through tabular-nums">
                                      {formatINR(compareInr)}
                                    </span>
                                  )}
                                </div>

                                <div className="flex flex-wrap gap-1">
                                  {[
                                    fp.specs.weight,
                                    fp.specs.balance
                                      ? formatSpecChip(fp.specs.balance)
                                      : "",
                                    fp.specs.flex
                                      ? formatSpecChip(fp.specs.flex)
                                      : "",
                                  ]
                                    .filter(Boolean)
                                    .slice(0, 3)
                                    .map((chip) => (
                                      <span
                                        key={chip}
                                        className="px-2 py-0.5 rounded-md bg-[#F7F8FA] border border-[#111C28]/10 text-[11px] font-medium text-[#111C28]"
                                      >
                                        {chip}
                                      </span>
                                    ))}
                                </div>
                              </div>
                            </div>

                            {/* Variants + Card Actions */}
                            <div className="p-4 pt-0 space-y-3">
                              {/* Colour swatches/buttons when multiple colours exist */}
                              {distinctColours.length > 1 && (
                                <div className="space-y-1">
                                  <span className="text-[11px] font-medium text-[#64748B] block">
                                    Colour: {activeVariant?.colourName ?? "Select"}
                                  </span>
                                  <div className="flex flex-wrap gap-1.5">
                                    {distinctColours.map((col) => {
                                      const colVars = fp.variants.filter(
                                        (v) => v.colourName === col
                                      );
                                      const availInCol = colVars.find(
                                        (v) => v.inStock && v.availableOnline > 0
                                      );
                                      const isSelectedCol =
                                        activeVariant?.colourName === col;
                                      return (
                                        <button
                                          key={col}
                                          type="button"
                                          disabled={!availInCol}
                                          onClick={() => {
                                            if (!availInCol) return;
                                            setCardVariantSelection((prev) => ({
                                              ...prev,
                                              [fp.slug]: {
                                                colour: availInCol.colourName,
                                                size: availInCol.sizeLabel,
                                                variantId: availInCol.id,
                                              },
                                            }));
                                          }}
                                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:line-through disabled:cursor-not-allowed ${
                                            isSelectedCol
                                              ? "border-[#162332] bg-[#162332] text-white"
                                              : "border-[#111C28]/15 bg-[#F7F8FA] text-[#111C28] hover:border-[#111C28]"
                                          }`}
                                        >
                                          {col}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Size / Weight / Capacity Variant Chips */}
                              {variantsForSelectedColour.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {variantsForSelectedColour.map((v) => {
                                    const disabled =
                                      !v.inStock || v.availableOnline <= 0;
                                    const active =
                                      activeVariant?.sku === v.sku;
                                    return (
                                      <button
                                        key={v.sku}
                                        type="button"
                                        disabled={disabled}
                                        onClick={() =>
                                          setCardVariantSelection((prev) => ({
                                            ...prev,
                                            [fp.slug]: {
                                              colour: v.colourName,
                                              size: v.sizeLabel,
                                              variantId: v.id,
                                            },
                                          }))
                                        }
                                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:line-through disabled:cursor-not-allowed ${
                                          active
                                            ? "bg-[#162332] text-white border-[#162332]"
                                            : "border-[#111C28]/15 bg-[#F7F8FA] text-[#111C28] hover:border-[#111C28]"
                                        }`}
                                      >
                                        {v.sizeLabel}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}

                              {/* Inline quantity adjustment when Essentials (or multi-slot item) is already in kit */}
                              {existingInKit &&
                                (activeStep === "essentials" ||
                                  currentStepDef.allowMultiple) && (
                                  <div className="flex items-center justify-between rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] px-3 py-1.5">
                                    <span className="text-[12px] font-medium text-[#475569]">
                                      Quantity in kit
                                    </span>
                                    <div className="inline-flex items-center gap-2">
                                      <button
                                        type="button"
                                        aria-label={`Decrease ${fp.name} quantity`}
                                        onClick={() =>
                                          handleUpdateKitQty(
                                            existingInKit.slug,
                                            existingInKit.sku,
                                            -1
                                          )
                                        }
                                        className="w-7 h-7 rounded-lg bg-white border border-[#111C28]/15 inline-flex items-center justify-center text-[#111C28] cursor-pointer"
                                      >
                                        <Minus size={11} />
                                      </button>
                                      <span className="text-[12.5px] font-bold tabular-nums min-w-[16px] text-center">
                                        {existingInKit.quantity}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={`Increase ${fp.name} quantity`}
                                        onClick={() =>
                                          handleUpdateKitQty(
                                            existingInKit.slug,
                                            existingInKit.sku,
                                            1
                                          )
                                        }
                                        className="w-7 h-7 rounded-lg bg-white border border-[#111C28]/15 inline-flex items-center justify-center text-[#111C28] cursor-pointer"
                                      >
                                        <Plus size={11} />
                                      </button>
                                    </div>
                                  </div>
                                )}

                              <div className="flex items-center gap-2">
                                {existingInKit && isExactVariantInKit ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleRemoveKitItem(
                                        existingInKit.slug,
                                        existingInKit.sku
                                      )
                                    }
                                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-emerald-700 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                                  >
                                    <Check size={14} />
                                    <span>Selected · Remove</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!isProductAvailable}
                                    onClick={() =>
                                      handleSelectOrReplaceProduct(fp)
                                    }
                                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                                  >
                                    {existingInKit ? (
                                      <>
                                        <RefreshCw size={13} />
                                        <span>Update variant</span>
                                      </>
                                    ) : slotHasOther ? (
                                      <>
                                        <RefreshCw size={13} />
                                        <span>Replace in kit</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus size={14} />
                                        <span>
                                          {isProductAvailable
                                            ? "Add to kit"
                                            : "Out of stock"}
                                        </span>
                                      </>
                                    )}
                                  </button>
                                )}

                                <TransitionLink
                                  href={`/products/${fp.slug}`}
                                  className="min-h-[42px] px-3.5 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12.5px] font-semibold text-[#111C28] inline-flex items-center"
                                >
                                  Details
                                </TransitionLink>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {/* Step Footer Controls: Back / Skip / Continue */}
                  <div className="pt-4 border-t border-[#111C28]/10 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleStepBack}
                      className="min-h-[44px] px-5 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[13.5px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowLeft size={14} />
                      <span>Back</span>
                    </button>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleStepContinue}
                        className="min-h-[44px] px-4 rounded-xl border border-[#111C28]/15 bg-[#F7F8FA] hover:border-[#111C28] text-[13px] font-medium text-[#475569] hover:text-[#111C28] cursor-pointer transition-colors"
                      >
                        Skip step
                      </button>
                      <button
                        type="button"
                        onClick={handleStepContinue}
                        className="min-h-[44px] px-6 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <span>
                          {currentStepIndex === KIT_WORKFLOW_STEPS.length - 2
                            ? "Review kit"
                            : "Continue"}
                        </span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: PERSISTENT LIVE KIT SUMMARY */}
            <aside
              aria-label="Live kit summary"
              className="lg:col-span-4 lg:sticky lg:top-[132px] rounded-2xl border border-[#111C28]/14 bg-[#F7F8FA] p-5 sm:p-6 space-y-5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-[#111C28]/10 pb-4">
                <div>
                  <p className="text-[12px] font-semibold text-[#475569]">
                    Live kit summary
                  </p>
                  <h2
                    className="text-[20px] font-bold text-[#111C28]"
                    style={{
                      fontFamily:
                        'var(--font-inter-tight), "Inter Tight", sans-serif',
                    }}
                  >
                    {totalKitUnits} {totalKitUnits === 1 ? "item" : "items"}{" "}
                    selected
                  </h2>
                </div>
                {kitItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setKitItems([]);
                      setBagConfirmMessage(null);
                      setBagPartialWarning(null);
                      setBagErrorMessage(null);
                    }}
                    className="text-[12px] font-semibold text-[#475569] hover:text-[#111C28] cursor-pointer"
                  >
                    Clear kit
                  </button>
                )}
              </div>

              {/* Category Completion Indicators */}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: "racquets" as ActiveKitSlotKey, label: "Racket" },
                    { key: "shoes" as ActiveKitSlotKey, label: "Shoes" },
                    { key: "bags" as ActiveKitSlotKey, label: "Kit bag" },
                    { key: "essentials" as ActiveKitSlotKey, label: "Essentials" },
                  ] as const
                ).map((cat) => {
                  const hasCat = kitItems.some(
                    (i) => normalizeKitSlot(i.slot) === cat.key
                  );
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      onClick={() => navigateStep(cat.key)}
                      className={`px-2.5 py-1.5 rounded-lg border text-left text-[12px] font-medium flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                        hasCat
                          ? "bg-white border-emerald-700/35 text-[#111C28]"
                          : "bg-white/60 border-[#111C28]/10 text-[#64748B] hover:border-[#111C28]/25"
                      }`}
                    >
                      <span>{cat.label}</span>
                      {hasCat ? (
                        <Check size={12} className="text-emerald-700 shrink-0" />
                      ) : (
                        <span className="text-[10.5px]">Optional</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Items List */}
              {kitItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#111C28]/18 bg-white p-6 text-center space-y-1.5">
                  <p className="text-[14px] font-bold text-[#111C28]">
                    Your kit is empty.
                  </p>
                  <p className="text-[12.5px] text-[#475569]">
                    Select equipment from any step on the left or choose a
                    starting loadout above.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[320px] overflow-y-auto pr-1">
                  {kitItems.map((item) => {
                    const prod = pool.find((p) => p.slug === item.slug);
                    const staticP = getProductBySlug(item.slug);
                    const matchedVar = prod?.variants.find(
                      (v) => v.sku === item.sku
                    );
                    const imgSrc = prod
                      ? getCardImageSrc(prod, staticP)
                      : staticP?.front ?? "";
                    const unitPriceInr = matchedVar
                      ? (matchedVar.pricePaise / 100)
                      : prod
                      ? (prod.pricePaise / 100)
                      : staticP?.price ?? 0;

                    return (
                      <div
                        key={`${item.slot}-${item.slug}-${item.sku ?? item.size}`}
                        className="rounded-xl border border-[#111C28]/12 bg-white p-3 flex items-center gap-3"
                      >
                        <div className="relative w-12 h-12 rounded-lg bg-[#F2F4F7] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          {imgSrc ? (
                            <Image
                              src={imgSrc}
                              unoptimized={/^https?:\/\//i.test(imgSrc)}
                              alt={prod?.name ?? item.slug}
                              fill
                              sizes="48px"
                              className="object-contain"
                            />
                          ) : staticP ? (
                            <AccessoryArtwork
                              product={staticP}
                              className="max-h-full max-w-full"
                            />
                          ) : null}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="text-[12.5px] font-bold text-[#111C28] truncate">
                            {prod?.name ?? staticP?.name ?? item.slug}
                          </div>
                          <div className="text-[11px] text-[#475569] truncate">
                            {item.colour} · {item.size}
                          </div>
                          <div className="flex items-center justify-between gap-2 mt-1.5">
                            <div className="inline-flex items-center border border-[#111C28]/15 rounded-lg bg-[#F7F8FA] p-0.5 gap-0.5 text-[11.5px] font-semibold">
                              <button
                                type="button"
                                aria-label="Decrease kit quantity"
                                onClick={() =>
                                  handleUpdateKitQty(item.slug, item.sku, -1)
                                }
                                className="w-7 h-7 rounded inline-flex items-center justify-center hover:bg-white cursor-pointer transition-colors"
                              >
                                <Minus size={11} />
                              </button>
                              <span className="tabular-nums min-w-[1.25rem] text-center">{item.quantity}</span>
                              <button
                                type="button"
                                aria-label="Increase kit quantity"
                                onClick={() =>
                                  handleUpdateKitQty(item.slug, item.sku, 1)
                                }
                                className="w-7 h-7 rounded inline-flex items-center justify-center hover:bg-white cursor-pointer transition-colors"
                              >
                                <Plus size={11} />
                              </button>
                            </div>

                            <span className="text-[12.5px] font-bold text-[#111C28] tabular-nums">
                              {formatINR(unitPriceInr * item.quantity)}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              navigateStep(normalizeKitSlot(item.slot))
                            }
                            aria-label={`Edit ${prod?.name ?? item.slug}`}
                            className="px-2 py-1 min-h-[28px] rounded text-[11.5px] font-semibold text-[#162332] hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            aria-label="Remove item from kit"
                            onClick={() =>
                              handleRemoveKitItem(item.slug, item.sku)
                            }
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#64748B] hover:text-red-700 hover:bg-red-50/70 cursor-pointer transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Store Coupon Input */}
              {kitItems.length > 0 && (
                <div className="space-y-2 border-t border-[#111C28]/10 pt-4">
                  <div className="flex items-center justify-between text-[12px] text-[#475569]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[#111C28]">
                      <Tag size={12} />
                      <span>Promo code</span>
                    </span>
                    <span className="text-[11px]">Standard catalogue pricing</span>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      setAppliedCouponCode(couponInput.trim().toUpperCase());
                    }}
                    className="flex gap-2"
                  >
                    <input
                      value={couponInput}
                      onChange={(e) =>
                        setCouponInput(e.target.value.toUpperCase())
                      }
                      placeholder="Enter promo code"
                      className="flex-1 h-9 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] uppercase text-[#111C28] focus:outline-none focus:border-[#162332]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3.5 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] cursor-pointer"
                    >
                      Apply
                    </button>
                  </form>

                  {activeCoupons.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeCoupons.map((c) => (
                        <button
                          key={c.code}
                          type="button"
                          onClick={() => {
                            setCouponInput(c.code);
                            setAppliedCouponCode(c.code);
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            appliedCouponCode === c.code
                              ? "bg-[#162332] text-white border-[#162332]"
                              : "bg-white border-[#111C28]/15 text-[#111C28] hover:border-[#111C28]"
                          }`}
                          title={c.description}
                        >
                          {c.code}
                        </button>
                      ))}
                    </div>
                  )}

                  {effectiveQuote?.couponError && (
                    <p className="text-[11.5px] text-amber-800">
                      {effectiveQuote.couponError}
                    </p>
                  )}
                  {effectiveQuote?.couponCode && effectiveQuote.discountPaise > 0 && (
                    <p className="text-[11.5px] text-emerald-700 font-medium">
                      Applied {effectiveQuote.couponCode}: {effectiveQuote.couponDescription}
                    </p>
                  )}
                </div>
              )}

              {/* Subtotal & Genuine Savings Breakdown */}
              {kitItems.length > 0 && (
                <div className="border-t border-[#111C28]/10 pt-4 space-y-2 text-[13px]">
                  <div className="flex justify-between text-[#475569]">
                    <span>Kit subtotal</span>
                    <span className="font-semibold text-[#111C28] tabular-nums">
                      {formatINR(pricingSummary.originalInr)}
                    </span>
                  </div>

                  {pricingSummary.productSavingsInr > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Product discount savings</span>
                      <span className="font-semibold tabular-nums">
                        -{formatINR(pricingSummary.productSavingsInr)}
                      </span>
                    </div>
                  )}

                  {pricingSummary.couponDiscountInr > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Promo discount ({effectiveQuote?.couponCode})</span>
                      <span className="font-semibold tabular-nums">
                        -{formatINR(pricingSummary.couponDiscountInr)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between text-[#475569]">
                    <span>Shipping</span>
                    <span className="font-medium text-[#111C28]">
                      {effectiveQuote
                        ? effectiveQuote.shippingPaise === 0
                          ? "FREE"
                          : formatINR((effectiveQuote.shippingPaise / 100))
                        : "Calculated at checkout"}
                    </span>
                  </div>

                  <div className="flex justify-between text-[12px] text-[#64748B]">
                    <span>Taxes</span>
                    <span>Inclusive of GST</span>
                  </div>

                  <div className="flex justify-between text-[16px] font-bold text-[#111C28] pt-2 border-t border-[#111C28]/10">
                    <span>Estimated total</span>
                    <span className="tabular-nums">
                      {quoteBusy ? "..." : formatINR(pricingSummary.totalInr)}
                    </span>
                  </div>
                </div>
              )}

              {/* Validation & Bag Sync Outcome Alerts */}
              {bagErrorMessage && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-[12.5px] text-red-900 flex items-start gap-2"
                >
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{bagErrorMessage}</span>
                </div>
              )}

              {bagPartialWarning && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-[12.5px] text-amber-950 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <span>{bagPartialWarning}</span>
                  </div>
                  <div className="flex flex-wrap gap-3 pl-6">
                    <TransitionLink
                      href="/cart"
                      className="font-semibold underline underline-offset-4 text-[#111C28]"
                    >
                      View shopping bag →
                    </TransitionLink>
                    <button
                      type="button"
                      onClick={openCartDrawer}
                      className="font-semibold underline underline-offset-4 text-[#162332] cursor-pointer"
                    >
                      Open bag drawer
                    </button>
                  </div>
                </div>
              )}

              {bagConfirmMessage && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-[12.5px] text-emerald-950 space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <Check size={15} className="shrink-0 mt-0.5 text-emerald-700" />
                    <span>{bagConfirmMessage}</span>
                  </div>
                  <div className="flex flex-wrap gap-3 pl-6">
                    <TransitionLink
                      href="/cart"
                      className="font-semibold underline underline-offset-4 text-[#111C28]"
                    >
                      View shopping bag →
                    </TransitionLink>
                    <button
                      type="button"
                      onClick={openCartDrawer}
                      className="font-semibold underline underline-offset-4 text-[#162332] cursor-pointer"
                    >
                      Open bag drawer
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Summary CTA */}
              {activeStep === "review" ? (
                <button
                  type="button"
                  disabled={kitItems.length === 0 || addingKitBusy}
                  onClick={() => void handleAddKitToBag()}
                  className="w-full min-h-[46px] px-5 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <ShoppingBag size={15} />
                  <span>
                    {addingKitBusy
                      ? "Validating inventory..."
                      : "Add kit to bag"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigateStep("review")}
                  className="w-full min-h-[46px] px-5 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Review kit ({totalKitUnits})</span>
                  <ArrowRight size={15} />
                </button>
              )}

              {/* Save Kit Form */}
              {kitItems.length > 0 && (
                <form
                  onSubmit={(e) => void handleSaveKit(e)}
                  className="border-t border-[#111C28]/10 pt-4 space-y-2"
                >
                  <label
                    htmlFor="save-kit-name"
                    className="text-[12px] font-semibold text-[#475569] block"
                  >
                    {customerUser
                      ? "Save kit to your account"
                      : "Save kit for this session"}
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="save-kit-name"
                      required
                      value={saveKitName}
                      onChange={(e) => setSaveKitName(e.target.value)}
                      placeholder="e.g. Weekend doubles kit"
                      className="flex-1 h-9 rounded-xl border border-[#111C28]/18 bg-white px-3 text-[12.5px] text-[#111C28] focus:outline-none focus:border-[#162332]"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3.5 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Bookmark size={12} />
                      <span>{activeSavedKitId ? "Update" : "Save"}</span>
                    </button>
                  </div>
                  {saveFeedback && (
                    <p className="text-[12px] text-emerald-700 font-medium">
                      {saveFeedback}
                    </p>
                  )}
                </form>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* Mobile Compact Sticky Bottom Summary Bar */}
      {viewStage === "builder" && (
        <div
          aria-label="Mobile kit summary bar"
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#111C28]/15 bg-white/95 backdrop-blur-md px-4 py-3 shadow-[0_-8px_24px_rgba(17,28,40,0.08)]"
        >
          <div className="max-w-[1580px] mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11.5px] font-medium text-[#475569]">
                {totalKitUnits} {totalKitUnits === 1 ? "item" : "items"} in kit
              </p>
              <p className="text-[16px] font-bold text-[#111C28] tabular-nums">
                {quoteBusy ? "..." : formatINR(pricingSummary.totalInr)}
              </p>
            </div>

            {activeStep === "review" ? (
              <button
                type="button"
                disabled={kitItems.length === 0 || addingKitBusy}
                onClick={() => void handleAddKitToBag()}
                className="min-h-[44px] px-5 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
              >
                <ShoppingBag size={14} />
                <span>{addingKitBusy ? "Validating..." : "Add kit to bag"}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigateStep("review")}
                className="min-h-[44px] px-5 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Review kit ({totalKitUnits})</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      <QuickViewDrawer
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
