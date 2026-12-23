"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  GitCompareArrows,
  Heart,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Star,
  X,
} from "lucide-react";
import { MOTION } from "@/config/site";
import { Product, formatINR } from "@/data/products";
import {
  FilterableProduct,
  mapStaticProductToFilterable,
} from "@/lib/collectionFilter";
import {
  getFriendlyAvailabilityLabel,
  getVariantHeadingForProduct,
  normalizeCompareTerm,
  resolveCompareVariantSelection,
  resolveProductThumbnail,
} from "@/lib/compareSpecs";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { AccessoryArtwork } from "@/components/AccessoryArtwork";

interface QuickViewDrawerProps {
  product: Product | null;
  onClose: () => void;
}

interface QuickViewSpecItem {
  label: string;
  value: string;
}

function getCategorySpecsSummary(
  product: FilterableProduct
): QuickViewSpecItem[] {
  const cat = product.category.toLowerCase();
  const group = product.specs.accessoryGroup?.toLowerCase() ?? "";
  const list: QuickViewSpecItem[] = [];

  if (cat === "racquets") {
    if (product.specs.weight) list.push({ label: "Weight", value: product.specs.weight });
    if (product.specs.balance) {
      list.push({ label: "Balance", value: normalizeCompareTerm(product.specs.balance) });
    }
    if (product.specs.flex) {
      list.push({ label: "Flexibility", value: normalizeCompareTerm(product.specs.flex) });
    }
    if (product.specs.playStyle) {
      list.push({ label: "Playing style", value: product.specs.playStyle });
    }
    return list.slice(0, 4);
  }

  if (cat === "shoes") {
    if (product.specs.balance) list.push({ label: "Court profile", value: product.specs.balance });
    if (product.specs.flex) list.push({ label: "Cushioning", value: product.specs.flex });
    if (product.specs.weight) list.push({ label: "Weight", value: product.specs.weight });
    if (product.specs.level) list.push({ label: "Playing level", value: product.specs.level });
    return list.slice(0, 4);
  }

  if (cat === "bags") {
    const capacities = Array.from(
      new Set(product.variants.map((v) => v.sizeLabel).filter(Boolean))
    );
    if (capacities[0]) list.push({ label: "Capacity", value: capacities[0] });
    if (product.specs.balance) list.push({ label: "Compartments", value: product.specs.balance });
    if (product.specs.flex) list.push({ label: "Structure", value: product.specs.flex });
    if (product.specs.weight) list.push({ label: "Weight", value: product.specs.weight });
    return list.slice(0, 4);
  }

  if (cat === "apparel") {
    if (product.specs.weight) list.push({ label: "Fabric weight", value: product.specs.weight });
    if (product.specs.balance) list.push({ label: "Comfort", value: product.specs.balance });
    if (product.specs.flex) list.push({ label: "Construction", value: product.specs.flex });
    if (product.specs.level) list.push({ label: "Playing level", value: product.specs.level });
    return list.slice(0, 4);
  }

  if (cat === "accessories" && group === "shuttles") {
    const speeds = Array.from(
      new Set(product.variants.map((v) => v.sizeLabel).filter(Boolean))
    );
    if (speeds.length) list.push({ label: "Speed", value: speeds.join(", ") });
    if (product.specs.flex) list.push({ label: "Base", value: product.specs.flex });
    if (product.specs.weight) list.push({ label: "Quantity", value: product.specs.weight });
    if (product.specs.balance) list.push({ label: "Grade", value: product.specs.balance });
    return list.slice(0, 4);
  }

  if (cat === "accessories" && group === "strings") {
    if (product.specs.weight) list.push({ label: "Gauge", value: product.specs.weight });
    if (product.specs.flex) list.push({ label: "Material", value: product.specs.flex });
    if (product.specs.balance) list.push({ label: "Characteristics", value: product.specs.balance });
    if (product.specs.level) list.push({ label: "Playing level", value: product.specs.level });
    return list.slice(0, 4);
  }

  if (product.specs.weight) list.push({ label: "Specification", value: product.specs.weight });
  if (product.specs.balance) list.push({ label: "Profile", value: product.specs.balance });
  if (product.specs.flex) list.push({ label: "Material", value: product.specs.flex });
  if (product.specs.level) list.push({ label: "Playing level", value: product.specs.level });
  return list.slice(0, 4);
}

function getQuickViewSelectionPrompt(
  product: FilterableProduct,
  fallbackHint: string | null
): string {
  const cat = product.category.toLowerCase();
  if ((cat === "shoes" || cat === "apparel") && fallbackHint?.includes("size")) {
    return "Select your size";
  }
  return fallbackHint || "Unavailable";
}

export function QuickViewDrawer({ product, onClose }: QuickViewDrawerProps) {
  const router = useRouter();
  const {
    reducedMotion,
    addToBag,
    wishlistSlugs,
    toggleWishlist,
    isCompared,
    toggleCompare,
    compareLimitNotice,
    clearCompareLimitNotice,
    acquireScrollLock,
  } = useMotionContext();

  const [liveProduct, setLiveProduct] = useState<FilterableProduct | null>(null);
  const [liveFetchState, setLiveFetchState] = useState<
    "idle" | "loading" | "ready" | "error" | "not_found"
  >("idle");
  const [retryTick, setRetryTick] = useState(0);

  const [selectedColour, setSelectedColour] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [added, setAdded] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const drawerRef = useRef<HTMLElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const submittingRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Reset per-product state & fetch authoritative live API record
  useEffect(() => {
    if (!product) return;
    const controller = new AbortController();
    const raf = window.requestAnimationFrame(() => {
      setLiveProduct(null);
      setLiveFetchState("loading");
      setSelectedColour("");
      setSelectedSize("");
      setActiveImgIdx(0);
      setQuantity(1);
      setAdded(false);
      setActionError(null);
      submittingRef.current = false;
      setSubmitting(false);
    });

    fetch(`/api/products/${encodeURIComponent(product.slug)}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (controller.signal.aborted) return;
        if (res.status === 404) {
          setLiveFetchState("not_found");
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (controller.signal.aborted) return;
        const p = json?.product;
        if (!p || !Array.isArray(p.variants)) {
          throw new Error("Invalid response");
        }
        const totalAvailable = p.variants.reduce(
          (sum: number, v: { availableOnline?: number }) =>
            sum + Math.max(0, v.availableOnline ?? 0),
          0
        );
        setLiveProduct({
          id: p.id,
          slug: p.slug,
          name: p.name,
          brand: p.brand,
          series: p.series,
          category: p.category,
          description: p.description,
          pricePaise: p.pricePaise,
          compareAtPricePaise: p.compareAtPricePaise,
          hsnCode: p.hsnCode,
          gstRateBps: p.gstRateBps,
          theme: p.theme,
          badges: Array.isArray(p.badges) && p.badges.length > 0 ? p.badges : product.badges,
          specs: p.specs ?? product.specs,
          images: Array.isArray(p.images) ? p.images : [],
          variants: p.variants,
          totalAvailable,
          inStock: totalAvailable > 0,
          ratingAverage: p.ratingAverage ?? null,
          ratingCount: p.ratingCount ?? 0,
        });
        setLiveFetchState("ready");
      })
      .catch((err) => {
        if (controller.signal.aborted || err?.name === "AbortError") return;
        setLiveFetchState("error");
      });

    return () => {
      window.cancelAnimationFrame(raf);
      controller.abort();
    };
  }, [product, retryTick]);

  const productSlug = product?.slug ?? null;

  // Background scroll lock (html + body + Lenis), Escape handling & keyboard focus trap
  useEffect(() => {
    if (!productSlug) return;

    prevFocusedRef.current = document.activeElement as HTMLElement | null;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const releaseScrollLock = acquireScrollLock();

    const raf = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusable = Array.from(
          drawerRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null || el === drawerRef.current);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !drawerRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      releaseScrollLock();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      prevFocusedRef.current?.focus?.();
    };
  }, [acquireScrollLock, productSlug]);

  const activeCatalogProduct = useMemo(() => {
    if (!product) return null;
    return liveProduct ?? mapStaticProductToFilterable(product);
  }, [liveProduct, product]);

  const variantResolution = useMemo(() => {
    if (!activeCatalogProduct) return null;
    return resolveCompareVariantSelection(
      activeCatalogProduct,
      selectedColour,
      selectedSize
    );
  }, [activeCatalogProduct, selectedColour, selectedSize]);

  const galleryImages = useMemo(() => {
    if (!product || !activeCatalogProduct) return [];
    const activeColourObj = product.colours.find(
      (c) => c.name === (variantResolution?.selectedColour || selectedColour)
    );
    const candidates = [
      activeColourObj?.front,
      activeColourObj?.back,
      ...(liveProduct?.images ?? []),
      product.front,
      product.back,
      ...(product.gallery ?? []),
    ].filter((src): src is string => Boolean(src && src.trim().length > 0));
    return Array.from(new Set(candidates));
  }, [
    activeCatalogProduct,
    liveProduct?.images,
    product,
    selectedColour,
    variantResolution?.selectedColour,
  ]);

  const safeActiveImgIdx =
    activeImgIdx < galleryImages.length ? activeImgIdx : 0;

  const isUnavailable = liveFetchState === "not_found";
  const maxAllowedQty = variantResolution?.resolvedVariant
    ? Math.max(1, variantResolution.resolvedVariant.availableOnline)
    : 1;
  const clampedQuantity = Math.min(Math.max(1, quantity), maxAllowedQty);

  const isWishlisted = product ? wishlistSlugs.includes(product.slug) : false;
  const compared = product ? isCompared(product.slug) : false;

  const priceInr = activeCatalogProduct && variantResolution
    ? (variantResolution.unitPricePaise / 100)
    : product?.price ?? 0;

  const compareCandidatePaise = activeCatalogProduct?.compareAtPricePaise ??
    (product?.compareAtPrice ? product.compareAtPrice * 100 : null);
  const compareAtInr =
    compareCandidatePaise &&
    variantResolution &&
    compareCandidatePaise > variantResolution.unitPricePaise
      ? (compareCandidatePaise / 100)
      : null;
  const discountPct = compareAtInr
    ? Math.round(((compareAtInr - priceInr) / compareAtInr) * 100)
    : null;

  const pdpQueryParams = (() => {
    const qs = new URLSearchParams();
    if (variantResolution?.selectedColour) {
      qs.set("colour", variantResolution.selectedColour);
    }
    if (variantResolution?.selectedSize) {
      qs.set("size", variantResolution.selectedSize);
    }
    const str = qs.toString();
    return str ? `?${str}` : "";
  })();

  const handleColourClick = (colourName: string) => {
    setSelectedColour(colourName);
    setActiveImgIdx(0);
    setAdded(false);
    setActionError(null);
  };

  const handleSizeClick = (sizeLabel: string) => {
    setSelectedSize(sizeLabel);
    setAdded(false);
    setActionError(null);
  };

  const isDraftPreview = Boolean(
    activeCatalogProduct?.badges.includes("PREVIEW · DRAFT") ||
      product?.badges.includes("PREVIEW · DRAFT") ||
      activeCatalogProduct?.variants.some(
        (v) => typeof v.previewPhysicalStock === "number"
      )
  );
  const isShowcaseOnly = Boolean(
    !isDraftPreview &&
      (activeCatalogProduct?.badges.includes("IN-STORE ONLY") ||
        product?.badges.includes("IN-STORE ONLY"))
  );
  const isNonPurchasable = isDraftPreview || isShowcaseOnly;
  const previewPhysicalTotal = isDraftPreview
    ? activeCatalogProduct?.variants.reduce(
        (s, v) => s + (v.previewPhysicalStock ?? 0),
        0
      ) ?? 0
    : null;
  const canSubmitPurchase = Boolean(
    !isNonPurchasable && !isUnavailable && variantResolution?.canAddToBag
  );

  const handleAddToBag = async (redirectToCheckout = false) => {
    if (
      !product ||
      !activeCatalogProduct ||
      !variantResolution ||
      submittingRef.current ||
      submitting ||
      isUnavailable ||
      isNonPurchasable
    ) {
      return;
    }

    if (!variantResolution.canAddToBag || !variantResolution.resolvedVariant) {
      setActionError(
        getQuickViewSelectionPrompt(
          activeCatalogProduct,
          variantResolution.actionHint
        )
      );
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    if (redirectToCheckout) setBuyingNow(true);
    setActionError(null);

    try {
      let verifiedVariant = variantResolution.resolvedVariant;

      // Re-validate live stock and pricing with server before adding to bag
      const res = await fetch(
        `/api/products/${encodeURIComponent(product.slug)}`
      ).catch(() => null);

      if (!res) {
        setActionError("Could not verify latest stock. Please try again.");
        return;
      }

      if (res.status === 404) {
        setLiveFetchState("not_found");
        setActionError("This product is currently unavailable.");
        return;
      }

      if (!res.ok) {
        setActionError("Could not verify latest stock. Please try again.");
        return;
      }

      const json = await res.json().catch(() => null);
      const serverVariants = Array.isArray(json?.product?.variants)
        ? json.product.variants
        : null;

      if (serverVariants) {
        const match = serverVariants.find(
          (v: {
            id?: string;
            sku?: string;
            colourName?: string;
            sizeLabel?: string;
            pricePaise?: number;
            availableOnline?: number;
            inStock?: boolean;
          }) =>
            v.sku === verifiedVariant.sku ||
            (v.colourName === verifiedVariant.colourName &&
              v.sizeLabel === verifiedVariant.sizeLabel)
        );
        if (!match || !match.inStock || (match.availableOnline ?? 0) <= 0) {
          setActionError(
            "Selected variant just went out of stock. Choose another option."
          );
          return;
        }
        if ((match.availableOnline ?? 0) < clampedQuantity) {
          setQuantity(match.availableOnline);
          setActionError(
            `Only ${match.availableOnline} available for this option.`
          );
          return;
        }
        verifiedVariant = {
          ...verifiedVariant,
          id: match.id ?? verifiedVariant.id,
          sku: match.sku ?? verifiedVariant.sku,
          pricePaise:
            typeof match.pricePaise === "number"
              ? match.pricePaise
              : verifiedVariant.pricePaise,
          availableOnline:
            typeof match.availableOnline === "number"
              ? match.availableOnline
              : verifiedVariant.availableOnline,
          inStock: Boolean(match.inStock),
        };
      }

      const imageSrc =
        galleryImages[safeActiveImgIdx] ||
        resolveProductThumbnail(
          activeCatalogProduct,
          product,
          verifiedVariant.colourName
        );

      addToBag({
        slug: product.slug,
        variantId: verifiedVariant.id,
        sku: verifiedVariant.sku,
        category: product.category,
        name: product.name,
        brand: product.brand,
        price: (verifiedVariant.pricePaise / 100),
        racketPrice: (verifiedVariant.pricePaise / 100),
        image: imageSrc,
        size: verifiedVariant.sizeLabel || "Standard",
        colour: verifiedVariant.colourName || "Standard",
        quantity: clampedQuantity,
      });

      if (redirectToCheckout) {
        onClose();
        router.push("/checkout");
        return;
      }
      setAdded(true);
      window.setTimeout(() => setAdded(false), 2200);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setBuyingNow(false);
    }
  };

  const specsSummary = activeCatalogProduct
    ? getCategorySpecsSummary(activeCatalogProduct)
    : [];
  const availability =
    activeCatalogProduct && variantResolution
      ? variantResolution.resolvedVariant
        ? getFriendlyAvailabilityLabel(
            activeCatalogProduct,
            variantResolution.resolvedVariant
          )
        : getFriendlyAvailabilityLabel(activeCatalogProduct)
      : null;

  const hasGenuineRating = Boolean(
    liveProduct &&
      (liveProduct.ratingCount ?? 0) > 0 &&
      liveProduct.ratingAverage != null
  );

  const buttonText = submitting && !buyingNow
    ? "Adding..."
    : added
    ? "Added to bag"
    : isUnavailable
    ? "Unavailable"
    : isShowcaseOnly
    ? "In-store only"
    : isDraftPreview
    ? "Preview only"
    : variantResolution?.canAddToBag
    ? "Add to bag"
    : activeCatalogProduct && variantResolution
    ? getQuickViewSelectionPrompt(
        activeCatalogProduct,
        variantResolution.actionHint
      )
    : "Add to bag";

  return (
    <AnimatePresence>
      {product && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-view-heading"
          data-lenis-prevent
          className="fixed inset-0 z-[90] flex justify-end overflow-hidden"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.65 }}
            exit={{ opacity: 0 }}
            transition={{
              duration: reducedMotion ? 0.05 : MOTION.durations.micro,
              ease: MOTION.easeMotion,
            }}
            onClick={onClose}
            className="fixed inset-0 bg-[#0B131C]"
          />

          {/* Slide-in Drawer (Strict Flex Column Header / Body / Footer) */}
          <motion.aside
            ref={drawerRef}
            initial={reducedMotion ? { opacity: 0 } : { x: "100%" }}
            animate={reducedMotion ? { opacity: 1 } : { x: "0%" }}
            exit={reducedMotion ? { opacity: 0 } : { x: "100%" }}
            transition={{
              duration: reducedMotion ? 0.05 : MOTION.durations.cartDrawer,
              ease: MOTION.easeMotion,
            }}
            className="relative z-10 w-full max-w-[470px] h-full max-h-[100dvh] bg-white text-[#111C28] border-l border-[#111C28]/14 shadow-[-20px_0_50px_rgba(11,19,28,0.18)] flex flex-col overflow-hidden"
          >
            {/* Non-Shrinking Header */}
            <div className="shrink-0 px-4 sm:px-5 py-3.5 border-b border-[#111C28]/10 bg-[#FAFBFD] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-[#475569] block">
                  Quick view
                </span>
                <span className="text-[12.5px] font-semibold text-[#111C28] truncate block">
                  {[product.brand, product.series].filter(Boolean).join(" · ")}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-pressed={isWishlisted}
                  aria-label={
                    isWishlisted
                      ? `Remove ${product.name} from wishlist`
                      : `Save ${product.name} to wishlist`
                  }
                  title={isWishlisted ? "Saved in wishlist" : "Save to wishlist"}
                  onClick={() => toggleWishlist(product.slug)}
                  className={`w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                    isWishlisted
                      ? "bg-[#162332] border-[#162332] text-white"
                      : "bg-white border-[#111C28]/15 text-[#111C28] hover:border-[#111C28]"
                  }`}
                >
                  <Heart
                    size={15}
                    className={isWishlisted ? "fill-white" : ""}
                  />
                </button>

                <button
                  type="button"
                  aria-pressed={compared}
                  onClick={() => toggleCompare(product.slug)}
                  className={`h-9 px-3 rounded-full border text-[11.5px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    compared
                      ? "bg-[#162332] border-[#162332] text-white"
                      : "bg-white border-[#111C28]/15 text-[#111C28] hover:border-[#111C28]"
                  }`}
                >
                  {compared ? (
                    <Check size={13} />
                  ) : (
                    <GitCompareArrows size={13} />
                  )}
                  <span>{compared ? "Added to compare" : "Compare"}</span>
                </button>

                <button
                  ref={closeBtnRef}
                  type="button"
                  aria-label="Close quick view"
                  onClick={onClose}
                  className="w-9 h-9 rounded-full border border-[#111C28]/15 bg-white text-[#111C28] flex items-center justify-center hover:bg-[#162332] hover:text-white hover:border-[#162332] transition-colors cursor-pointer"
                >
                  <X size={16} strokeWidth={1.85} />
                </button>
              </div>
            </div>

            {/* Independent Scrollable Body */}
            <div
              data-lenis-prevent
              tabIndex={0}
              aria-label="Quick view details scrollable region"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4 focus:outline-none"
              style={{
                WebkitOverflowScrolling: "touch",
                touchAction: "pan-y pan-x",
              }}
            >
              {compareLimitNotice && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-amber-950"
                >
                  <span>{compareLimitNotice}</span>
                  <button
                    type="button"
                    onClick={clearCompareLimitNotice}
                    aria-label="Dismiss notice"
                    className="p-0.5 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {liveFetchState === "error" && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12px] text-amber-950"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle size={14} className="shrink-0" />
                    <span>Unable to refresh latest live stock.</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setRetryTick((t) => t + 1)}
                    className="h-7 px-2.5 rounded-full bg-white border border-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={11} />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {isUnavailable && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#111C28]/12 bg-[#F7F8FA] p-4 text-[12.5px] text-[#475569]"
                >
                  This product is currently unavailable in the store catalogue.
                </div>
              )}

              {/* Image Gallery Stage */}
              <div className="space-y-2">
                <div className="relative w-full h-[215px] sm:h-[235px] rounded-2xl bg-[#F2F4F7] border border-[#111C28]/[0.07] overflow-hidden p-3">
                  {discountPct && discountPct > 0 && (
                    <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full bg-[#111C28] text-white text-[10.5px] font-semibold tabular-nums leading-none">
                      {discountPct}% OFF
                    </span>
                  )}

                  {availability && (
                    <span
                      className={`absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1 rounded-full bg-white/95 border border-[#111C28]/10 inline-flex items-center gap-1.5 text-[11px] font-medium ${
                        isNonPurchasable
                          ? "text-amber-700"
                          : availability.status === "low_stock"
                          ? "text-amber-700"
                          : availability.status === "in_stock"
                          ? "text-emerald-700"
                          : "text-[#64748B]"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isNonPurchasable
                            ? "bg-amber-500"
                            : availability.status === "low_stock"
                            ? "bg-amber-500"
                            : availability.status === "in_stock"
                            ? "bg-emerald-600"
                            : "bg-[#94A3B8]"
                        }`}
                        aria-hidden="true"
                      />
                      {isUnavailable
                        ? "Unavailable"
                        : isShowcaseOnly
                        ? "In-store only"
                        : isDraftPreview
                        ? previewPhysicalTotal === 0 || previewPhysicalTotal === null
                          ? "Out of stock"
                          : previewPhysicalTotal === 1
                          ? "Only 1 left"
                          : previewPhysicalTotal === 2
                          ? "Only 2 left"
                          : `Stock: ${previewPhysicalTotal} units`
                        : availability.label}
                    </span>
                  )}

                  {galleryImages[safeActiveImgIdx] ? (
                    <Image
                      src={galleryImages[safeActiveImgIdx]}
                      alt={`${product.brand} ${product.name}`}
                      fill
                      unoptimized={/^https?:\/\//i.test(galleryImages[safeActiveImgIdx])}
                      sizes="420px"
                      className="object-contain object-center p-3"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <AccessoryArtwork
                        product={product}
                        className="max-h-full max-w-full"
                      />
                    </div>
                  )}
                </div>

                {galleryImages.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    {galleryImages.map((src, idx) => {
                      const active = idx === safeActiveImgIdx;
                      return (
                        <button
                          key={`${src}-${idx}`}
                          type="button"
                          aria-label={`View image ${idx + 1} for ${product.name}`}
                          aria-pressed={active}
                          onClick={() => setActiveImgIdx(idx)}
                          className={`relative w-14 h-14 rounded-xl bg-[#F2F4F7] border overflow-hidden p-1.5 shrink-0 cursor-pointer transition-colors ${
                            active
                              ? "border-[#162332] ring-1 ring-[#162332]"
                              : "border-[#111C28]/12 hover:border-[#111C28]/35"
                          }`}
                        >
                          <Image
                            src={src}
                            alt={`${product.name} preview ${idx + 1}`}
                            fill
                            unoptimized={/^https?:\/\//i.test(src)}
                            sizes="56px"
                            className="object-contain object-center"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Title, Price, Verified Rating & Description */}
              <div className="space-y-2">
                <h2
                  id="quick-view-heading"
                  className="text-[22px] sm:text-[24px] font-bold tracking-[-0.025em] leading-[1.15] text-[#111C28]"
                  style={{
                    fontFamily:
                      'var(--font-inter-tight), "Inter Tight", sans-serif',
                  }}
                >
                  {product.name}
                </h2>

                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-baseline gap-2.5">
                    <span className="text-[20px] font-bold text-[#111C28] tabular-nums">
                      {formatINR(priceInr)}
                    </span>
                    {compareAtInr && (
                      <span className="text-[13.5px] text-[#64748B] line-through tabular-nums">
                        {formatINR(compareAtInr)}
                      </span>
                    )}
                  </div>

                  {hasGenuineRating && (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-[#111C28] bg-[#F7F8FA] border border-[#111C28]/10 px-2.5 py-1 rounded-full">
                      <Star
                        size={12}
                        className="fill-[#162332] text-[#162332]"
                        aria-hidden="true"
                      />
                      <span>{liveProduct!.ratingAverage!.toFixed(1)}</span>
                      <span className="text-[#475569]">
                        ({liveProduct!.ratingCount})
                      </span>
                    </span>
                  )}
                </div>

                {(activeCatalogProduct?.description || product.description) && (
                  <p className="text-[13px] text-[#475569] leading-relaxed">
                    {activeCatalogProduct?.description || product.description}
                  </p>
                )}
              </div>

              {/* Category-Specific Variants */}
              {activeCatalogProduct && variantResolution && !isUnavailable && (
                <div className="space-y-3 pt-2 border-t border-[#111C28]/10">
                  {variantResolution.colourOptions.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[12px] text-[#475569] block">
                        Colour:{" "}
                        <span className="font-semibold text-[#111C28]">
                          {variantResolution.selectedColour || "Choose a colour"}
                        </span>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {variantResolution.colourOptions.map((c) => {
                          const active =
                            c.name === variantResolution.selectedColour;
                          return (
                            <button
                              key={c.name}
                              type="button"
                              aria-pressed={active}
                              onClick={() => handleColourClick(c.name)}
                              className={`h-8 px-2.5 rounded-full border text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                                active
                                  ? "border-[#162332] bg-[#162332] text-white"
                                  : "border-[#111C28]/15 bg-[#F7F8FA] text-[#111C28] hover:border-[#111C28]"
                              }`}
                            >
                              <span
                                className="w-3 h-3 rounded-full border border-black/20 shrink-0"
                                style={{ backgroundColor: c.hex }}
                                aria-hidden="true"
                              />
                              <span>{c.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {variantResolution.sizeOptions.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-[12px] text-[#475569] block">
                        {getVariantHeadingForProduct(activeCatalogProduct)}:{" "}
                        <span className="font-semibold text-[#111C28]">
                          {variantResolution.selectedSize || "Select option"}
                        </span>
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {variantResolution.sizeOptions.map((s) => {
                          const active = s.label === variantResolution.selectedSize;
                          const disabled = !s.existsInColour || !s.inStock;
                          return (
                            <button
                              key={s.label}
                              type="button"
                              disabled={disabled}
                              aria-pressed={active}
                              onClick={() => handleSizeClick(s.label)}
                              title={
                                !s.existsInColour
                                  ? `Unavailable in ${variantResolution.selectedColour}`
                                  : !s.inStock
                                  ? "Out of stock"
                                  : s.label
                              }
                              className={`h-8 px-3 rounded-xl border text-[12px] font-medium transition-colors ${
                                disabled
                                  ? "border-[#111C28]/10 bg-[#F7F8FA] text-[#94A3B8] line-through cursor-not-allowed"
                                  : active
                                  ? "border-[#162332] bg-[#162332] text-white cursor-pointer"
                                  : "border-[#111C28]/15 bg-white text-[#111C28] hover:border-[#111C28] cursor-pointer"
                              }`}
                            >
                              {s.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Custom Stringing Handoff (Eligible Rackets Only) */}
              {product.category === "racquets" && !isUnavailable && (
                <div className="rounded-xl border border-[#111C28]/10 bg-[#F7F8FA] p-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-semibold text-[#111C28]">
                      Custom racket stringing
                    </p>
                    <p className="text-[11.5px] text-[#475569]">
                      Choose your preferred string and tension on the product
                      page.
                    </p>
                  </div>
                  <TransitionLink
                    href={`/products/${product.slug}${pdpQueryParams}#custom-stringing`}
                    onClick={onClose}
                    className="h-8 px-3 rounded-full border border-[#162332]/25 bg-white text-[#162332] hover:bg-[#162332] hover:text-white text-[11.5px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                  >
                    <span>Customize stringing</span>
                    <ArrowRight size={11} />
                  </TransitionLink>
                </div>
              )}

              {/* Compact Category-Specific Key Specs */}
              {specsSummary.length > 0 && (
                <div className="rounded-xl border border-[#111C28]/10 bg-[#F7F8FA] p-3.5">
                  <div className="grid grid-cols-2 gap-3">
                    {specsSummary.map((spec) => (
                      <div key={spec.label} className="min-w-0">
                        <span className="text-[11px] font-medium text-[#475569] block">
                          {spec.label}
                        </span>
                        <span className="text-[13px] font-semibold text-[#111C28] block truncate mt-0.5">
                          {normalizeCompareTerm(spec.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Non-Shrinking Footer with Quantity + Purchase + Full Details */}
            <div className="shrink-0 border-t border-[#111C28]/10 bg-white p-4 sm:p-5 space-y-2.5">
              {actionError && (
                <p
                  role="alert"
                  className="text-[12px] font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2"
                >
                  {actionError}
                </p>
              )}

              {added && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 flex items-center justify-between text-[12px] text-emerald-800">
                  <span>Added to your shopping bag.</span>
                  <TransitionLink
                    href="/cart"
                    onClick={onClose}
                    className="font-semibold underline underline-offset-2 shrink-0"
                  >
                    View bag →
                  </TransitionLink>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                {/* Quantity Stepper clamped to live stock */}
                <div className="h-11 inline-flex items-center border border-[#111C28]/18 rounded-xl bg-white px-2 gap-2 shrink-0">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={
                      clampedQuantity <= 1 ||
                      !variantResolution?.canAddToBag ||
                      submitting
                    }
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#111C28]/75 hover:bg-[#F2F4F7] hover:text-[#111C28] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Minus size={14} strokeWidth={1.85} />
                  </button>
                  <span className="text-[13.5px] font-semibold tabular-nums w-5 text-center text-[#111C28]">
                    {clampedQuantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={
                      !variantResolution?.canAddToBag ||
                      clampedQuantity >= maxAllowedQty ||
                      submitting
                    }
                    onClick={() =>
                      setQuantity((q) => Math.min(maxAllowedQty, q + 1))
                    }
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-[#111C28]/75 hover:bg-[#F2F4F7] hover:text-[#111C28] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus size={14} strokeWidth={1.85} />
                  </button>
                </div>

                {/* Primary Add to Bag */}
                <button
                  type="button"
                  disabled={submitting || !canSubmitPurchase}
                  onClick={() => handleAddToBag(false)}
                  className={`flex-1 h-11 px-4 rounded-xl text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                    added
                      ? "bg-emerald-700 text-white"
                      : canSubmitPurchase
                      ? "bg-[#162332] text-white hover:bg-[#0B131C] cursor-pointer"
                      : "bg-[#E2E8F0] text-[#475569] cursor-not-allowed"
                  }`}
                >
                  {submitting && !buyingNow ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Verifying stock...</span>
                    </>
                  ) : added ? (
                    <>
                      <Check size={15} strokeWidth={2.2} />
                      <span>Added to bag</span>
                    </>
                  ) : (
                    <>
                      {canSubmitPurchase && (
                        <ShoppingBag size={15} strokeWidth={1.9} />
                      )}
                      <span className="truncate">{buttonText}</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                disabled={submitting || !canSubmitPurchase}
                onClick={() => handleAddToBag(true)}
                className="h-9 w-full rounded-xl border border-[#111C28]/20 bg-white hover:border-[#111C28] hover:bg-[#F7F8FA] disabled:opacity-45 disabled:cursor-not-allowed text-[12.5px] font-semibold text-[#111C28] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {buyingNow ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Proceeding to checkout...</span>
                  </>
                ) : (
                  <span>Buy now</span>
                )}
              </button>

              {!isNonPurchasable &&
                variantResolution?.resolvedVariant &&
                clampedQuantity >= maxAllowedQty && (
                  <p className="text-[11px] text-[#475569] text-center">
                    Maximum available quantity ({maxAllowedQty}) selected.
                  </p>
                )}

              <TransitionLink
                href={`/products/${product.slug}${pdpQueryParams}`}
                onClick={onClose}
                className="h-9 w-full rounded-xl border border-[#111C28]/14 bg-[#F7F8FA] hover:border-[#111C28] hover:bg-white text-[12.5px] font-semibold text-[#111C28] flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>View full product details</span>
                <ArrowRight size={13} strokeWidth={1.85} />
              </TransitionLink>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
