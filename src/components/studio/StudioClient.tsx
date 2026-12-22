"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Box,
  Check,
  Expand,
  Heart,
  Image as ImageIcon,
  ImageOff,
  Info,
  Loader2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  ShoppingBag,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { PRODUCTS, Product, formatINR, getProductBySlug } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";
import {
  FilterableProduct,
  FilterableVariant,
  mapStaticProductToFilterable,
} from "@/lib/collectionFilter";
import {
  VERIFIED_3D_MODELS,
  resolveProductStudioAssets,
} from "@/lib/studioModels";

const GlbStudioCanvas = dynamic(
  () =>
    import("@/components/studio/GlbStudioCanvas").then(
      (m) => m.GlbStudioCanvas
    ),
  { ssr: false }
);

const STATIC_CATALOG: FilterableProduct[] = PRODUCTS.map(
  mapStaticProductToFilterable
);

const CATEGORY_TABS = [
  { id: "all", label: "All equipment" },
  { id: "racquets", label: "Rackets" },
  { id: "shoes", label: "Shoes" },
  { id: "bags", label: "Bags" },
  { id: "apparel", label: "Apparel" },
  { id: "accessories", label: "Accessories" },
] as const;

type StudioCategoryTab = (typeof CATEGORY_TABS)[number]["id"];
type StudioViewStage = "intro" | "workspace";

function formatSpecLabel(raw: string): string {
  const key = raw.trim().toLowerCase();
  if (key === "head heavy") return "Head-heavy";
  if (key === "head light") return "Head-light";
  if (key === "even balance") return "Even balance";
  if (key === "extra stiff") return "Extra stiff";
  return raw;
}

function createArtworkFallbackModel(fp: FilterableProduct): Product {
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
    colours: [{ name: "Standard", hex: "#111C28" }],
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

export function StudioClient() {
  const {
    reducedMotion,
    bagItems,
    addItemsToBag,
    openCartDrawer,
    wishlistSlugs,
    toggleWishlist,
    acquireScrollLock,
  } = useMotionContext();

  const searchParams = useSearchParams();
  const initialProductParam = searchParams.get("product");
  const isStaticExport = process.env.NEXT_PUBLIC_GITHUB_PAGES === "true";
  const validInitialSlug =
    initialProductParam &&
    (!isStaticExport || STATIC_CATALOG.some((p) => p.slug === initialProductParam))
      ? initialProductParam
      : null;

  const [catalog, setCatalog] = useState<FilterableProduct[]>(
    isStaticExport ? STATIC_CATALOG : []
  );
  const [liveSynced, setLiveSynced] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [viewStage, setViewStage] = useState<StudioViewStage>(
    validInitialSlug ? "workspace" : "intro"
  );
  const [selectedSlug, setSelectedSlug] = useState<string>(
    validInitialSlug ?? (isStaticExport ? STATIC_CATALOG[0]?.slug ?? "" : "")
  );

  // Discovery filter controls
  const [categoryFilter, setCategoryFilter] =
    useState<StudioCategoryTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Variant & quantity state scoped cleanly by product slug
  const [selectedVariantIdBySlug, setSelectedVariantIdBySlug] = useState<
    Record<string, string>
  >({});
  const [quantity, setQuantity] = useState(1);

  // Interactive viewer controls (preserved seamlessly into & out of fullscreen)
  const [activeAngleIdx, setActiveAngleIdx] = useState(0);
  const [zoomScale, setZoomScale] = useState(1);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [autoRotate3D, setAutoRotate3D] = useState(false);
  const [reset3DToken, setReset3DToken] = useState(0);
  const [zoom3DSignal, setZoom3DSignal] = useState({ seq: 0, delta: 0 });
  const [rotate3DSignal, setRotate3DSignal] = useState({ seq: 0, deltaRad: 0 });
  const [fallback3DReasonBySlug, setFallback3DReasonBySlug] = useState<
    Record<string, string>
  >({});
  const [failedImageUrls, setFailedImageUrls] = useState<
    Record<string, boolean>
  >({});
  const [loadingImageUrl, setLoadingImageUrl] = useState<string | null>(null);

  // Bag feedback
  const [addingBusy, setAddingBusy] = useState(false);
  const [addSuccessMsg, setAddSuccessMsg] = useState<string | null>(null);
  const [addErrorMsg, setAddErrorMsg] = useState<string | null>(null);

  // Pointer drag state for zoomed panning / touch swipe
  const dragPanRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const touchSwipeStartRef = useRef<number | null>(null);
  const fullscreenBtnRef = useRef<HTMLButtonElement | null>(null);
  const fullscreenCloseBtnRef = useRef<HTMLButtonElement | null>(null);

  // Refresh live catalogue from unified DB endpoint
  const fetchLiveCatalog = useCallback(() => {
    setCatalogError(null);
    return fetch("/api/products", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (Array.isArray(json?.products) && json.products.length > 0) {
          setCatalog(json.products);
          setLiveSynced(true);
        }
      })
      .catch(() => {
        setCatalogError(
          "Could not refresh live store inventory. Showing cached catalogue details."
        );
      });
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/products", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        setCatalogError(null);
        if (Array.isArray(json?.products) && json.products.length > 0) {
          setCatalog(json.products);
          setLiveSynced(true);
        }
      })
      .catch(() => {
        if (!active) return;
        setCatalogError(
          "Could not refresh live store inventory. Showing cached catalogue details."
        );
      });
    return () => {
      active = false;
    };
  }, []);

  // Resolve currently active product from live catalogue cleanly
  const activeProduct = useMemo(() => {
    return catalog.find((p) => p.slug === selectedSlug) ?? catalog[0];
  }, [catalog, selectedSlug]);

  const staticProduct = useMemo(
    () => (activeProduct ? getProductBySlug(activeProduct.slug) : undefined),
    [activeProduct]
  );

  // Resolve active variant safely (respecting explicit user selection while never silently picking OOS)
  const activeVariant: FilterableVariant | null = useMemo(() => {
    if (!activeProduct) return null;
    const chosenId = selectedVariantIdBySlug[activeProduct.slug];
    if (chosenId) {
      const found = activeProduct.variants.find((v) => v.id === chosenId);
      if (found) return found;
    }
    return (
      activeProduct.variants.find((v) => v.inStock && v.availableOnline > 0) ??
      activeProduct.variants[0] ??
      null
    );
  }, [activeProduct, selectedVariantIdBySlug]);

  const selectedColourName = activeVariant?.colourName ?? "Standard";

  // Resolve verified 3D model URL vs genuine multi-angle studio photography
  const assetBundle = useMemo(() => {
    if (!activeProduct) {
      return {
        hasGenuine3D: false,
        modelUrl: null,
        variantAssetMatched: false,
        angles: [],
      };
    }
    return resolveProductStudioAssets(
      activeProduct,
      staticProduct,
      selectedColourName
    );
  }, [activeProduct, staticProduct, selectedColourName]);

  const safeAngleIdx =
    assetBundle.angles.length > 0
      ? Math.min(activeAngleIdx, assetBundle.angles.length - 1)
      : 0;
  const activeAngle = assetBundle.angles[safeAngleIdx] ?? null;

  const fallback3DReason = activeProduct
    ? fallback3DReasonBySlug[activeProduct.slug] ?? null
    : null;
  const showInteractive3D = Boolean(
    assetBundle.hasGenuine3D && assetBundle.modelUrl && !fallback3DReason
  );

  const selectProduct = useCallback((slug: string) => {
    setSelectedSlug(slug);
    setActiveAngleIdx(0);
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setQuantity(1);
    setAddSuccessMsg(null);
    setAddErrorMsg(null);
    if (typeof window !== "undefined") {
      const nextUrl = `/studio?product=${encodeURIComponent(slug)}`;
      window.history.replaceState(null, "", nextUrl);
      window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
    }
  }, [reducedMotion]);

  const handleResetView = useCallback(() => {
    setZoomScale(1);
    setPanOffset({ x: 0, y: 0 });
    setActiveAngleIdx(0);
    if (showInteractive3D) {
      setReset3DToken((t) => t + 1);
    }
  }, [showInteractive3D]);

  const handleZoomStep = useCallback(
    (delta: number) => {
      if (showInteractive3D) {
        setZoom3DSignal((prev) => ({ seq: prev.seq + 1, delta }));
        return;
      }
      setZoomScale((prev) => {
        const next = Math.max(1, Math.min(2.5, +(prev + delta).toFixed(2)));
        if (next === 1) setPanOffset({ x: 0, y: 0 });
        return next;
      });
    },
    [showInteractive3D]
  );

  const handleCycleAngle = useCallback(
    (dir: -1 | 1) => {
      if (showInteractive3D) {
        setRotate3DSignal((prev) => ({
          seq: prev.seq + 1,
          deltaRad: dir * (Math.PI / 6),
        }));
        return;
      }
      if (assetBundle.angles.length <= 1) return;
      setActiveAngleIdx((prev) => {
        const len = assetBundle.angles.length;
        return (prev + dir + len) % len;
      });
    },
    [assetBundle.angles.length, showInteractive3D]
  );

  // Fullscreen scroll lock & keyboard shortcuts
  useEffect(() => {
    if (!isFullscreen) return;
    const releaseLock = acquireScrollLock();
    const prevHtml = document.documentElement.style.overflow;
    const prevBody = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const raf = window.requestAnimationFrame(() =>
      fullscreenCloseBtnRef.current?.focus()
    );

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsFullscreen(false);
        window.requestAnimationFrame(() => fullscreenBtnRef.current?.focus());
      } else if (e.key === "ArrowRight") {
        handleCycleAngle(1);
      } else if (e.key === "ArrowLeft") {
        handleCycleAngle(-1);
      } else if (e.key === "+" || e.key === "=") {
        handleZoomStep(0.35);
      } else if (e.key === "-") {
        handleZoomStep(-0.35);
      } else if (e.key.toLowerCase() === "r") {
        handleResetView();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      releaseLock();
      document.documentElement.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    isFullscreen,
    acquireScrollLock,
    handleCycleAngle,
    handleZoomStep,
    handleResetView,
  ]);

  // Filtered product discovery grid
  const discoveryProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = [
          p.name,
          p.brand,
          p.series,
          p.specs.weight,
          p.specs.balance,
          p.specs.flex,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [catalog, categoryFilter, searchQuery]);

  const landingShowcase = useMemo(() => {
    const featuredSlugs = [
      "astrox-100-zz-kurenai",
      "power-cushion-65z3-sand",
      "pro-tournament-bag-white",
      "astrox-88d-pro-silver",
    ];
    return featuredSlugs
      .map((s) => catalog.find((p) => p.slug === s))
      .filter((p): p is FilterableProduct => Boolean(p));
  }, [catalog]);

  if (!activeProduct) {
    return (
      <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 py-16 text-center">
        <p className="text-[16px] font-bold text-[#111C28]">
          No equipment is currently available in the catalogue.
        </p>
      </div>
    );
  }

  const sellingPriceInr = Math.round(
    (activeVariant?.pricePaise ?? activeProduct.pricePaise) / 100
  );
  const compareInr =
    activeProduct.compareAtPricePaise &&
    activeProduct.compareAtPricePaise >
      (activeVariant?.pricePaise ?? activeProduct.pricePaise)
      ? (activeProduct.compareAtPricePaise / 100)
      : null;
  const discountPct = compareInr
    ? Math.round(((compareInr - sellingPriceInr) / compareInr) * 100)
    : null;

  const isVariantAvailable =
    activeProduct.inStock &&
    activeProduct.totalAvailable > 0 &&
    Boolean(activeVariant && activeVariant.inStock && activeVariant.availableOnline > 0);

  const maxOrderQty = activeVariant
    ? Math.max(0, activeVariant.availableOnline)
    : 0;
  const isWishlisted = wishlistSlugs.includes(activeProduct.slug);
  const distinctColours = Array.from(
    new Set(activeProduct.variants.map((v) => v.colourName))
  );
  const variantsForColour = activeProduct.variants.filter(
    (v) => v.colourName === selectedColourName
  );
  const artworkModel = staticProduct ?? createArtworkFallbackModel(activeProduct);

  const handleAddToBag = async () => {
    if (addingBusy || !activeVariant || !isVariantAvailable) {
      setAddErrorMsg("Select an available in-stock variant before adding to bag.");
      return;
    }

    const existingInBag = bagItems
      .filter(
        (b) =>
          b.slug === activeProduct.slug &&
          (b.sku === activeVariant.sku ||
            (b.colour === activeVariant.colourName &&
              b.size === activeVariant.sizeLabel))
      )
      .reduce((s, b) => s + b.quantity, 0);

    if (existingInBag + quantity > activeVariant.availableOnline) {
      setAddErrorMsg(
        existingInBag > 0
          ? `Only ${activeVariant.availableOnline} available online (${existingInBag} already in your bag).`
          : `Only ${activeVariant.availableOnline} available online.`
      );
      return;
    }

    setAddingBusy(true);
    setAddSuccessMsg(null);
    setAddErrorMsg(null);

    const ok = await addItemsToBag([
      {
        slug: activeProduct.slug,
        variantId: activeVariant.id,
        sku: activeVariant.sku,
        category: staticProduct?.category ?? activeProduct.category,
        name: activeProduct.name,
        brand: activeProduct.brand,
        price: sellingPriceInr,
        racketPrice: sellingPriceInr,
        image: assetBundle.angles[0]?.src ?? "",
        size: activeVariant.sizeLabel,
        colour: activeVariant.colourName,
        quantity,
      },
    ]);

    setAddingBusy(false);
    if (!ok) {
      setAddErrorMsg(
        "Could not update your shopping bag. Please check your connection and try again."
      );
      return;
    }

    setAddSuccessMsg(
      `Added ${activeProduct.name} (${activeVariant.sizeLabel}) to your shopping bag.`
    );
  };

  // Interactive Stage Renderer (shared between inline viewer and Fullscreen modal without resetting selection!)
  const renderViewerStage = (fullscreenMode: boolean) => {
    const activeSrc = activeAngle?.src ?? "";
    const imageFailed = activeSrc ? Boolean(failedImageUrls[activeSrc]) : false;

    return (
      <div
        className={`relative flex flex-col justify-between bg-[#F2F4F7] border border-[#111C28]/12 overflow-hidden select-none ${
          fullscreenMode
            ? "w-full h-full rounded-none sm:rounded-2xl"
            : "rounded-2xl min-h-[380px] sm:min-h-[470px] lg:min-h-[540px]"
        }`}
        tabIndex={fullscreenMode ? -1 : 0}
        aria-label={`Product studio viewer for ${activeProduct.name}`}
        onKeyDown={(e) => {
          if (fullscreenMode) return;
          if (e.key === "ArrowRight") handleCycleAngle(1);
          else if (e.key === "ArrowLeft") handleCycleAngle(-1);
          else if (e.key === "+" || e.key === "=") handleZoomStep(0.35);
          else if (e.key === "-") handleZoomStep(-0.35);
          else if (e.key.toLowerCase() === "r") handleResetView();
        }}
      >
        {/* Top Viewer Bar */}
        <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 pt-3.5 sm:pt-4">
          <div className="flex flex-wrap items-center gap-2">
            {showInteractive3D ? (
              <span className="px-3 py-1 rounded-full bg-[#162332] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5">
                <Box size={13} />
                <span>Interactive 3D model</span>
              </span>
            ) : (
              <span className="px-3 py-1 rounded-full bg-white border border-[#111C28]/15 text-[#111C28] text-[11.5px] font-semibold inline-flex items-center gap-1.5">
                <ImageIcon size={13} />
                <span>Studio photo inspection</span>
              </span>
            )}
            {activeAngle && !showInteractive3D && (
              <span className="text-[11.5px] font-medium text-[#475569]">
                {activeAngle.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {showInteractive3D && (
              <button
                type="button"
                onClick={() => setAutoRotate3D((prev) => !prev)}
                aria-label={autoRotate3D ? "Pause rotation" : "Auto rotate"}
                className="min-h-[36px] px-3 rounded-lg border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {autoRotate3D ? <Pause size={13} /> : <Play size={13} />}
                <span className="hidden sm:inline">
                  {autoRotate3D ? "Pause" : "Spin"}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetView}
              aria-label="Reset camera view"
              className="min-h-[36px] px-3 rounded-lg border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={13} />
              <span className="hidden sm:inline">Reset</span>
            </button>

            {fullscreenMode ? (
              <button
                ref={fullscreenCloseBtnRef}
                type="button"
                onClick={() => setIsFullscreen(false)}
                aria-label="Exit fullscreen studio view"
                className="min-h-[36px] px-3 rounded-lg bg-[#162332] hover:bg-[#111C28] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 size={13} />
                <span>Exit fullscreen</span>
              </button>
            ) : (
              <button
                ref={fullscreenBtnRef}
                type="button"
                onClick={() => setIsFullscreen(true)}
                aria-label="Open fullscreen studio view"
                className="min-h-[36px] px-3 rounded-lg border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Expand size={13} />
                <span className="hidden sm:inline">Fullscreen</span>
              </button>
            )}
          </div>
        </div>

        {/* Honest 3D Notice / WebGL Fallback Banner */}
        {fallback3DReason ? (
          <div className="mx-4 sm:mx-5 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11.5px] text-amber-950 flex items-center gap-1.5">
            <AlertTriangle size={13} className="shrink-0 text-amber-700" />
            <span>{fallback3DReason}</span>
          </div>
        ) : !showInteractive3D ? (
          <div className="mx-4 sm:mx-5 mt-2 rounded-lg border border-[#111C28]/10 bg-white/80 px-3 py-1.5 text-[11.5px] text-[#475569] flex items-center gap-1.5">
            <Info size={13} className="shrink-0 text-[#162332]" />
            <span>
              Viewing studio photography angles for this SKU; dedicated GLB 3D
              meshes are not yet supplied for this product.
            </span>
          </div>
        ) : null}

        {/* Center Interactive Stage */}
        <div
          className={`relative flex-1 flex items-center justify-center p-4 sm:p-6 overflow-hidden ${
            zoomScale > 1 ? "cursor-grab active:cursor-grabbing touch-none" : "touch-pan-y"
          }`}
          onPointerDown={(e) => {
            if (showInteractive3D || zoomScale <= 1) return;
            dragPanRef.current = {
              active: true,
              startX: e.clientX,
              startY: e.clientY,
              origX: panOffset.x,
              origY: panOffset.y,
            };
          }}
          onPointerMove={(e) => {
            if (!dragPanRef.current.active) return;
            const dx = e.clientX - dragPanRef.current.startX;
            const dy = e.clientY - dragPanRef.current.startY;
            setPanOffset({
              x: Math.max(-180, Math.min(180, dragPanRef.current.origX + dx)),
              y: Math.max(-180, Math.min(180, dragPanRef.current.origY + dy)),
            });
          }}
          onPointerUp={() => {
            dragPanRef.current.active = false;
          }}
          onPointerCancel={() => {
            dragPanRef.current.active = false;
          }}
          onTouchStart={(e) => {
            if (showInteractive3D || zoomScale > 1) return;
            touchSwipeStartRef.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (
              showInteractive3D ||
              zoomScale > 1 ||
              touchSwipeStartRef.current === null
            ) {
              return;
            }
            const endX = e.changedTouches[0]?.clientX;
            if (endX === undefined) return;
            const diff = endX - touchSwipeStartRef.current;
            touchSwipeStartRef.current = null;
            if (Math.abs(diff) >= 42) {
              handleCycleAngle(diff < 0 ? 1 : -1);
            }
          }}
        >
          {showInteractive3D && assetBundle.modelUrl ? (
            <div className="w-full h-[300px] sm:h-[380px] lg:h-[420px]">
              <GlbStudioCanvas
                modelUrl={assetBundle.modelUrl}
                productName={activeProduct.name}
                reducedMotion={reducedMotion}
                autoRotate={autoRotate3D}
                resetToken={reset3DToken}
                zoomStepSignal={zoom3DSignal}
                rotateStepSignal={rotate3DSignal}
                onFallbackRequired={(reason) => {
                  setFallback3DReasonBySlug((prev) => ({
                    ...prev,
                    [activeProduct.slug]: reason,
                  }));
                }}
              />
            </div>
          ) : activeSrc && !imageFailed ? (
            <div
              className={`relative w-full ${
                fullscreenMode
                  ? "h-[60vh] max-w-[780px]"
                  : "h-[280px] sm:h-[360px] lg:h-[400px]"
              } flex items-center justify-center transition-transform duration-200 ease-out`}
              style={{
                transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomScale})`,
              }}
              onClick={() => {
                if (zoomScale === 1) handleZoomStep(0.6);
              }}
            >
              {loadingImageUrl === activeSrc && (
                <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
                  <Loader2 size={24} className="animate-spin text-[#162332]" />
                </div>
              )}
              <Image
                key={`${activeProduct.slug}:${activeSrc}`}
                src={activeSrc}
                unoptimized={/^https?:\/\//i.test(activeSrc)}
                alt={`${activeProduct.brand} ${activeProduct.name} — ${
                  activeAngle?.label ?? "Studio view"
                }`}
                fill
                sizes={
                  fullscreenMode
                    ? "(max-width: 768px) 94vw, 760px"
                    : "(max-width: 1024px) 90vw, 680px"
                }
                priority
                draggable={false}
                onLoad={() =>
                  setLoadingImageUrl((curr) => (curr === activeSrc ? null : curr))
                }
                onError={() => {
                  setFailedImageUrls((prev) => ({
                    ...prev,
                    [activeSrc]: true,
                  }));
                  setLoadingImageUrl(null);
                }}
                className="object-contain object-center"
              />
            </div>
          ) : activeSrc && imageFailed ? (
            <div className="rounded-2xl border border-[#111C28]/15 bg-white p-8 text-center space-y-3 max-w-xs">
              <ImageOff size={28} className="mx-auto text-[#64748B]" />
              <p className="text-[14px] font-bold text-[#111C28]">
                Studio image failed to load
              </p>
              <button
                type="button"
                onClick={() =>
                  setFailedImageUrls((prev) => {
                    const next = { ...prev };
                    delete next[activeSrc];
                    return next;
                  })
                }
                className="min-h-[38px] px-4 rounded-xl bg-[#162332] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>Retry image</span>
              </button>
            </div>
          ) : (
            <div className="w-full h-[260px] sm:h-[320px] flex flex-col items-center justify-center gap-3">
              <AccessoryArtwork
                product={artworkModel}
                className="max-h-[210px] max-w-[210px] object-contain"
              />
              <span className="text-[12px] text-[#475569]">
                Specification illustration (no camera photography uploaded for
                this SKU)
              </span>
            </div>
          )}
        </div>

        {/* Bottom Studio Toolbar: Angle Switchers + Zoom Controls */}
        <div className="relative z-20 border-t border-[#111C28]/10 bg-white/90 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Angle Thumbnails or Rotation Buttons */}
          {showInteractive3D ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCycleAngle(-1)}
                aria-label="Rotate left"
                className="min-h-[36px] px-3 rounded-lg border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={13} />
                <span>Rotate left</span>
              </button>
              <button
                type="button"
                onClick={() => handleCycleAngle(1)}
                aria-label="Rotate right"
                className="min-h-[36px] px-3 rounded-lg border border-[#111C28]/15 bg-white hover:border-[#111C28] text-[12px] font-semibold text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCw size={13} />
                <span>Rotate right</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {assetBundle.angles.length > 0 ? (
                assetBundle.angles.map((ang, idx) => {
                  const isActive = idx === safeAngleIdx;
                  return (
                    <button
                      key={ang.id}
                      type="button"
                      onClick={() => {
                        setActiveAngleIdx(idx);
                        setZoomScale(1);
                        setPanOffset({ x: 0, y: 0 });
                      }}
                      className={`min-h-[36px] px-3 rounded-lg border text-[12px] font-semibold transition-colors cursor-pointer ${
                        isActive
                          ? "bg-[#162332] text-white border-[#162332]"
                          : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                      }`}
                    >
                      {ang.label}
                    </button>
                  );
                })
              ) : (
                <span className="text-[12px] text-[#64748B]">Single view</span>
              )}
            </div>
          )}

          {/* Zoom Controls */}
          <div className="flex items-center gap-2 ml-auto">
            <div className="inline-flex items-center rounded-lg border border-[#111C28]/15 bg-[#F7F8FA] h-9">
              <button
                type="button"
                aria-label="Zoom out"
                disabled={!showInteractive3D && zoomScale <= 1}
                onClick={() => handleZoomStep(-0.35)}
                className="w-9 h-full inline-flex items-center justify-center text-[#111C28] disabled:opacity-35 cursor-pointer"
              >
                <ZoomOut size={14} />
              </button>
              {!showInteractive3D && (
                <span className="px-2 text-[12px] font-semibold tabular-nums text-[#111C28] min-w-[46px] text-center">
                  {Math.round(zoomScale * 100)}%
                </span>
              )}
              <button
                type="button"
                aria-label="Zoom in"
                disabled={!showInteractive3D && zoomScale >= 2.5}
                onClick={() => handleZoomStep(0.35)}
                className="w-9 h-full inline-flex items-center justify-center text-[#111C28] disabled:opacity-35 cursor-pointer"
              >
                <ZoomIn size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 space-y-8">
      {/* Live Inventory Notice */}
      {catalogError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-[13px] text-amber-950">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-700 shrink-0" />
            <span>{catalogError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchLiveCatalog()}
            className="text-[12.5px] font-semibold underline underline-offset-4 text-[#111C28] cursor-pointer"
          >
            Retry live stock
          </button>
        </div>
      )}

      {viewStage === "intro" ? (
        /* ==================== SECTION A: STUDIO LANDING ==================== */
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
                  3D Product Studio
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
                  Explore every detail.
                </h1>
                <p className="text-[15px] sm:text-[16.5px] text-[#475569] max-w-xl leading-relaxed">
                  Get closer to your equipment. Explore supported products from
                  different angles, inspect their specifications and find the
                  right setup for your game.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setViewStage("workspace")}
                  className="min-h-[48px] px-7 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[14px] font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <span>Explore the studio</span>
                  <ArrowRight size={15} />
                </button>
                <TransitionLink
                  href="/collections/racquets"
                  className="min-h-[48px] px-6 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[#111C28] text-[14px] font-semibold inline-flex items-center transition-colors"
                >
                  Browse equipment
                </TransitionLink>
              </div>

              <p className="text-[12.5px] text-[#475569]">
                Inspecting {catalog.length} published catalogue products ·{" "}
                {Object.keys(VERIFIED_3D_MODELS).length > 0
                  ? `${Object.keys(VERIFIED_3D_MODELS).length} interactive 3D models & studio photography`
                  : "Multi-angle studio photography with instant variant & stock sync"}
              </p>
            </div>

            {/* Real Catalogue Visual Composition */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
              {landingShowcase.map((item) => {
                const st = getProductBySlug(item.slug);
                const imgSrc = item.images[0] || st?.front || "";
                const hasModel = Boolean(VERIFIED_3D_MODELS[item.slug]);
                const priceInr = (item.pricePaise / 100);
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => {
                      selectProduct(item.slug);
                      setViewStage("workspace");
                    }}
                    className="group text-left rounded-2xl border border-[#111C28]/10 bg-white p-3.5 flex flex-col justify-between gap-2.5 hover:border-[#111C28]/28 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px] font-semibold">
                      <span className="text-[#475569] truncate">{item.brand}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#F7F8FA] border border-[#111C28]/10 text-[#111C28] whitespace-nowrap shrink-0">
                        {hasModel ? "3D Model" : "Studio photos"}
                      </span>
                    </div>

                    <div className="relative aspect-[5/4] w-full bg-[#F2F4F7] rounded-xl overflow-hidden p-2">
                      {imgSrc && (
                        <Image
                          src={imgSrc}
                          unoptimized={/^https?:\/\//i.test(imgSrc)}
                          alt={`${item.brand} ${item.name}`}
                          fill
                          sizes="(max-width: 1024px) 42vw, 240px"
                          priority
                          className="object-contain object-center transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      )}
                    </div>

                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[13px] font-semibold text-[#111C28] truncate">
                        {item.name}
                      </p>
                      <p className="text-[12.5px] font-bold text-[#162332] tabular-nums">
                        {formatINR(priceInr)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Concise Inspection Highlights */}
          <section
            aria-label="Studio capabilities"
            className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5"
          >
            {[
              {
                title: "Multi-angle inspection",
                desc: "Inspect verified front and back views, pan zoomed areas closely and expand any item to fullscreen without losing your selection.",
              },
              {
                title: "Real specification transparency",
                desc: "Switch between colour and size/weight variants to verify pricing, discount savings and exact online stock before adding to bag.",
              },
              {
                title: "Honest asset labeling",
                desc: "Only verified product meshes display as interactive 3D models; products backed by photography clearly show their studio inspection state.",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-2xl border border-[#111C28]/10 bg-white p-5 space-y-1.5"
              >
                <h2 className="text-[15.5px] font-bold text-[#111C28]">
                  {card.title}
                </h2>
                <p className="text-[13.5px] text-[#475569] leading-relaxed">
                  {card.desc}
                </p>
              </div>
            ))}
          </section>
        </div>
      ) : (
        /* ==================== SECTIONS B–H: STUDIO WORKSPACE ==================== */
        <div className="space-y-8">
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
                  3D Product Studio
                </button>
                <span aria-hidden="true">/</span>
                <span className="text-[#111C28] font-medium">
                  {activeProduct.name}
                </span>
              </nav>

              <h1
                className="text-[26px] sm:text-[32px] font-bold tracking-[-0.025em] leading-[1.12] text-[#111C28]"
                style={{
                  fontFamily:
                    'var(--font-inter-tight), "Inter Tight", sans-serif',
                }}
              >
                FEATHERS Product Studio
              </h1>
            </div>

            <TransitionLink
              href={`/collections/${activeProduct.category}`}
              className="min-h-[40px] px-4 rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] text-[12.5px] font-semibold text-[#111C28] inline-flex items-center transition-colors"
            >
              Browse equipment
            </TransitionLink>
          </div>

          {/* Two-Column Studio Inspection Workspace */}
          <section
            aria-label="Interactive product workspace"
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start"
          >
            {/* Left: Large Interactive Viewer + Instructions */}
            <div className="lg:col-span-7 space-y-2.5">
              {renderViewerStage(false)}
              <p className="text-[12px] text-[#64748B] px-1">
                {showInteractive3D
                  ? "Drag to orbit · Scroll or +/− to zoom · Use R to reset camera"
                  : "Switch Front/Back angles · Click product or +/− to zoom · Drag to pan when zoomed · Arrow keys cycle angles"}
                {liveSynced ? " · Live store inventory active" : ""}
              </p>
            </div>

            {/* Right: Synchronized Catalogue Info, Variant Selection & Bag Actions */}
            <aside className="lg:col-span-5 rounded-2xl border border-[#111C28]/12 bg-white p-5 sm:p-7 space-y-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12.5px] font-medium text-[#475569]">
                    {activeProduct.brand}
                    {activeProduct.series ? ` · ${activeProduct.series}` : ""}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${
                      isVariantAvailable ? "text-emerald-700" : "text-[#64748B]"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isVariantAvailable ? "bg-emerald-600" : "bg-[#94A3B8]"
                      }`}
                      aria-hidden="true"
                    />
                    {isVariantAvailable
                      ? `In stock (${activeVariant?.availableOnline ?? activeProduct.totalAvailable} available)`
                      : "Out of stock"}
                  </span>
                </div>

                <div>
                  <h2
                    className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
                    style={{
                      fontFamily:
                        'var(--font-inter-tight), "Inter Tight", sans-serif',
                    }}
                  >
                    {activeProduct.name}
                  </h2>

                  <div className="flex flex-wrap items-baseline gap-2.5 mt-2">
                    <span className="text-[24px] font-bold text-[#111C28] tabular-nums">
                      {formatINR(sellingPriceInr)}
                    </span>
                    {compareInr && (
                      <>
                        <span className="text-[14px] text-[#64748B] line-through tabular-nums">
                          {formatINR(compareInr)}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#111C28] text-white text-[11px] font-semibold tabular-nums">
                          {discountPct}% OFF
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {activeProduct.description && (
                  <p className="text-[13.5px] text-[#475569] leading-relaxed">
                    {activeProduct.description}
                  </p>
                )}
              </div>

              {/* Relevant Specifications */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#111C28]/10 bg-[#F7F8FA] p-3.5 text-[12.5px]">
                {activeProduct.specs.weight && (
                  <div>
                    <span className="block text-[11px] text-[#64748B]">
                      Weight
                    </span>
                    <span className="font-semibold text-[#111C28]">
                      {activeProduct.specs.weight}
                    </span>
                  </div>
                )}
                {activeProduct.specs.balance && (
                  <div>
                    <span className="block text-[11px] text-[#64748B]">
                      {activeProduct.category === "racquets"
                        ? "Balance"
                        : "Profile"}
                    </span>
                    <span className="font-semibold text-[#111C28]">
                      {formatSpecLabel(activeProduct.specs.balance)}
                    </span>
                  </div>
                )}
                {activeProduct.specs.flex && (
                  <div>
                    <span className="block text-[11px] text-[#64748B]">
                      {activeProduct.category === "racquets"
                        ? "Shaft flex"
                        : "Construction"}
                    </span>
                    <span className="font-semibold text-[#111C28]">
                      {formatSpecLabel(activeProduct.specs.flex)}
                    </span>
                  </div>
                )}
                {activeProduct.specs.level && (
                  <div>
                    <span className="block text-[11px] text-[#64748B]">
                      Player level
                    </span>
                    <span className="font-semibold text-[#111C28]">
                      {activeProduct.specs.level}
                    </span>
                  </div>
                )}
              </div>

              {/* Colour Variants */}
              {distinctColours.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="font-semibold text-[#111C28]">
                      Colour:{" "}
                      <span className="font-normal text-[#475569]">
                        {selectedColourName}
                      </span>
                    </span>
                    {showInteractive3D && !assetBundle.variantAssetMatched && (
                      <span className="text-[11px] text-[#64748B]">
                        3D model shows default finish
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {distinctColours.map((col) => {
                      const colVars = activeProduct.variants.filter(
                        (v) => v.colourName === col
                      );
                      const availVar =
                        colVars.find((v) => v.inStock && v.availableOnline > 0) ??
                        colVars[0];
                      const active = selectedColourName === col;
                      return (
                        <button
                          key={col}
                          type="button"
                          onClick={() => {
                            if (!availVar) return;
                            setSelectedVariantIdBySlug((prev) => ({
                              ...prev,
                              [activeProduct.slug]: availVar.id,
                            }));
                            setActiveAngleIdx(0);
                            setQuantity(1);
                            setAddSuccessMsg(null);
                            setAddErrorMsg(null);
                          }}
                          className={`min-h-[36px] px-3 rounded-xl border text-[12px] font-semibold cursor-pointer transition-colors ${
                            active
                              ? "bg-[#162332] text-white border-[#162332]"
                              : "bg-[#F7F8FA] text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                          }`}
                        >
                          {col}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Size / Weight / Grip Variants */}
              {variantsForColour.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[12.5px] font-semibold text-[#111C28] block">
                    {activeProduct.category === "racquets"
                      ? "Weight & grip"
                      : activeProduct.category === "bags"
                      ? "Capacity"
                      : "Size / variant"}
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {variantsForColour.map((v) => {
                      const disabled = !v.inStock || v.availableOnline <= 0;
                      const isSel = activeVariant?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={disabled}
                          aria-pressed={isSel}
                          onClick={() => {
                            setSelectedVariantIdBySlug((prev) => ({
                              ...prev,
                              [activeProduct.slug]: v.id,
                            }));
                            setQuantity(1);
                            setAddSuccessMsg(null);
                            setAddErrorMsg(null);
                          }}
                          className={`min-h-[38px] px-3.5 rounded-xl border text-[12.5px] font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:line-through disabled:cursor-not-allowed ${
                            isSel
                              ? "bg-[#162332] text-white border-[#162332]"
                              : "bg-[#F7F8FA] text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                          }`}
                        >
                          {v.sizeLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity & Purchase Actions */}
              <div className="space-y-3 pt-2 border-t border-[#111C28]/10">
                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center rounded-xl border border-[#111C28]/18 bg-[#F7F8FA] h-11">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-10 h-full inline-flex items-center justify-center text-[#111C28] disabled:opacity-35 cursor-pointer"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="px-3 text-[13.5px] font-bold tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={!isVariantAvailable || quantity >= maxOrderQty}
                      onClick={() =>
                        setQuantity((q) => Math.min(maxOrderQty, q + 1))
                      }
                      className="w-10 h-full inline-flex items-center justify-center text-[#111C28] disabled:opacity-35 cursor-pointer"
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={!isVariantAvailable || addingBusy}
                    onClick={() => void handleAddToBag()}
                    className="flex-1 min-h-[44px] px-5 rounded-xl bg-[#162332] hover:bg-[#111C28] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    <ShoppingBag size={15} />
                    <span>
                      {addingBusy
                        ? "Adding..."
                        : isVariantAvailable
                        ? "Add to bag"
                        : "Out of stock"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleWishlist(activeProduct.slug)}
                    aria-label={
                      isWishlisted
                        ? `Remove ${activeProduct.name} from wishlist`
                        : `Save ${activeProduct.name} to wishlist`
                    }
                    aria-pressed={isWishlisted}
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      isWishlisted
                        ? "bg-[#111C28] text-white border-[#111C28]"
                        : "bg-white text-[#111C28] border-[#111C28]/20 hover:border-[#111C28]"
                    }`}
                  >
                    <Heart
                      size={16}
                      fill={isWishlisted ? "currentColor" : "none"}
                    />
                  </button>
                </div>

                {addErrorMsg && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12.5px] text-red-900 flex items-start gap-2"
                  >
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{addErrorMsg}</span>
                  </div>
                )}

                {addSuccessMsg && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12.5px] text-emerald-950 space-y-1.5"
                  >
                    <div className="flex items-start gap-2">
                      <Check
                        size={15}
                        className="shrink-0 mt-0.5 text-emerald-700"
                      />
                      <span>{addSuccessMsg}</span>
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <TransitionLink
                    href={`/products/${activeProduct.slug}`}
                    className="min-h-[42px] px-4 rounded-xl border border-[#111C28]/20 bg-[#F7F8FA] hover:border-[#111C28] text-[13px] font-semibold text-[#111C28] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>View full product details</span>
                    <ArrowRight size={13} />
                  </TransitionLink>

                  {activeProduct.category === "racquets" && (
                    <TransitionLink
                      href={`/products/${activeProduct.slug}#custom-stringing`}
                      className="text-[12.5px] font-semibold text-[#162332] hover:underline underline-offset-4"
                    >
                      Customize stringing →
                    </TransitionLink>
                  )}
                </div>
              </div>
            </aside>
          </section>

          {/* ==================== SECTION D: CATALOGUE PRODUCT DISCOVERY ==================== */}
          <section
            aria-label="Select equipment to inspect"
            className="rounded-2xl border border-[#111C28]/12 bg-[#F7F8FA] p-5 sm:p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2
                  className="text-[20px] sm:text-[22px] font-bold text-[#111C28]"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                  }}
                >
                  Select product to inspect
                </h2>
                <p className="text-[13px] text-[#475569] mt-0.5">
                  Browse {discoveryProducts.length} matching catalogue items by
                  category or keyword.
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[#64748B]"
                  aria-hidden="true"
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search equipment..."
                  aria-label="Search studio equipment"
                  className="w-full h-10 rounded-xl border border-[#111C28]/18 bg-white pl-9 pr-3 text-[13px] text-[#111C28] placeholder:text-[#64748B] focus:outline-none focus:border-[#162332]"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {CATEGORY_TABS.map((tab) => {
                const active = categoryFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl border text-[12.5px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? "bg-[#162332] text-white border-[#162332]"
                        : "bg-white text-[#111C28] border-[#111C28]/15 hover:border-[#111C28]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {discoveryProducts.length === 0 ? (
              <div className="rounded-xl border border-[#111C28]/10 bg-white p-8 text-center space-y-3">
                <p className="text-[15px] font-bold text-[#111C28]">
                  No equipment matches your search or category filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("all");
                    setSearchQuery("");
                  }}
                  className="min-h-[38px] px-4 rounded-xl bg-[#162332] text-white text-[12.5px] font-semibold cursor-pointer"
                >
                  Clear filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                {discoveryProducts.map((p) => {
                  const st = getProductBySlug(p.slug);
                  const thumbSrc = p.images[0] || st?.front || "";
                  const isSel = p.slug === activeProduct.slug;
                  const hasModel = Boolean(VERIFIED_3D_MODELS[p.slug]);
                  const priceInr = (p.pricePaise / 100);
                  const fallbackArtwork = st ?? createArtworkFallbackModel(p);

                  return (
                    <button
                      key={p.slug}
                      type="button"
                      onClick={() => selectProduct(p.slug)}
                      aria-pressed={isSel}
                      className={`text-left rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-colors cursor-pointer ${
                        isSel
                          ? "bg-white border-[#162332] ring-1 ring-[#162332]/25"
                          : "bg-white border-[#111C28]/10 hover:border-[#111C28]/30"
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-semibold text-[#475569] truncate">
                            {hasModel ? "3D Model" : "Studio view"}
                          </span>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              p.inStock && p.totalAvailable > 0
                                ? "bg-emerald-600"
                                : "bg-[#94A3B8]"
                            }`}
                            title={
                              p.inStock && p.totalAvailable > 0
                                ? "In stock"
                                : "Out of stock"
                            }
                          />
                        </div>

                        <div className="relative aspect-square w-full bg-[#F2F4F7] rounded-lg overflow-hidden p-1.5 flex items-center justify-center">
                          {thumbSrc ? (
                            <Image
                              src={thumbSrc}
                              unoptimized={/^https?:\/\//i.test(thumbSrc)}
                              alt={p.name}
                              fill
                              sizes="(max-width: 768px) 42vw, 180px"
                              className="object-contain object-center"
                            />
                          ) : (
                            <AccessoryArtwork
                              product={fallbackArtwork}
                              className="max-h-[82%] max-w-[82%] object-contain"
                            />
                          )}
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5">
                        <p className="text-[12px] font-bold text-[#111C28] truncate">
                          {p.name}
                        </p>
                        <p className="text-[11.5px] font-semibold text-[#162332] tabular-nums">
                          {formatINR(priceInr)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Fullscreen Modal Overlay (preserves current product, variant & angle) */}
      {isFullscreen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fullscreen studio viewer: ${activeProduct.name}`}
          className="fixed inset-0 z-[95] bg-[#111C28]/80 backdrop-blur-sm p-0 sm:p-6 flex items-center justify-center"
        >
          <div className="w-full h-full max-w-[1360px] max-h-full flex flex-col">
            {renderViewerStage(true)}
          </div>
        </div>
      )}
    </div>
  );
}
