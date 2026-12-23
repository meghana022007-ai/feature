"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronRight,
  Footprints,
  GitCompareArrows,
  Layers,
  Loader2,
  Minus,
  Package,
  Plus,
  Ruler,
  Scale,
  ShoppingBag,
  Star,
  Truck,
  Weight,
  X,
  Zap,
} from "lucide-react";
import { Product, formatINR } from "@/data/products";
import { useMotionContext } from "@/providers/MotionProvider";
import { TransitionLink } from "@/components/TransitionLink";
import { ProductGallery } from "@/components/ProductGallery";
import { CollectionProductCard } from "@/components/CollectionProductCard";
import { QuickViewDrawer } from "@/components/QuickViewDrawer";
import {
  FilterableProduct,
  SHOE_UK_TO_CM,
} from "@/lib/collectionFilter";
import { ProductSizeOptionState } from "@/lib/shoeFitFinder";
import { ShoeFitFinderModal } from "@/components/ShoeFitFinderModal";
import { ShoeSizeGuideModal } from "@/components/ShoeSizeGuideModal";
import { RecentlyViewedSection } from "@/components/RecentlyViewedSection";
import {
  CustomStringingSelection,
  StringingConfigurator,
} from "@/components/StringingConfigurator";
import {
  LiveProductMeta,
  normalizeTechnicalTerm,
  ProductDetailsTabs,
} from "@/components/ProductDetailsTabs";
import { ProductReviewsSection } from "@/components/ProductReviewsSection";
import type { ProductReviewSummary } from "@/lib/reviews";

function getBreadcrumbCategory(product: Product): {
  label: string;
  href: string;
} {
  if (product.category === "racquets") {
    return { label: "Rackets", href: "/collections/racquets" };
  }
  if (product.category === "shoes") {
    return { label: "Shoes", href: "/collections/shoes" };
  }
  if (product.category === "bags") {
    return { label: "Bags", href: "/collections/bags" };
  }
  if (product.category === "apparel") {
    return { label: "Apparel", href: "/collections/apparel" };
  }
  if (
    product.category === "accessories" &&
    product.specs.accessoryGroup === "Shuttles"
  ) {
    return {
      label: "Shuttlecocks",
      href: "/collections/accessories?group=Shuttles",
    };
  }
  return { label: "Accessories", href: "/collections/accessories" };
}

function getConciseIntro(fullDescription: string): string {
  const clean = fullDescription.trim();
  if (!clean) return "";
  const match = clean.match(/^[^.!?]+[.!?]/);
  return match ? match[0].trim() : clean;
}

export function ProductDetailClient({
  product,
  relatedProducts: initialRelatedProducts = [],
  liveAvailableSlugs = null,
}: {
  product: Product;
  relatedProducts?: FilterableProduct[];
  liveAvailableSlugs?: string[] | null;
}) {
  const router = useRouter();
  const {
    addToBag,
    wishlistSlugs,
    toggleWishlist,
    recordProductView,
    compareOpen,
    compareSlugs,
    isCompared,
    toggleCompare,
    compareLimitNotice,
    clearCompareLimitNotice,
    acquireScrollLock,
  } = useMotionContext();
  const isWishlisted = wishlistSlugs.includes(product.slug);

  const [liveMeta, setLiveMeta] = useState<LiveProductMeta | null>(null);
  const [selectedColour, setSelectedColour] = useState(
    product.colours[0]?.name ?? "Standard"
  );
  const [selectedSize, setSelectedSize] = useState<string>(
    product.sizes.find((s) => s.inStock)?.label ??
      product.sizes[0]?.label ??
      "Standard"
  );
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [galleryFullscreenOpen, setGalleryFullscreenOpen] = useState(false);

  const [quantity, setQuantity] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [added, setAdded] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const [fitFinderOpen, setFitFinderOpen] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [apparelGuideOpen, setApparelGuideOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(
    null
  );
  const [reviewSummary, setReviewSummary] =
    useState<ProductReviewSummary | null>(null);

  const [stringingSelection, setStringingSelection] =
    useState<CustomStringingSelection>({
      mode: "standard",
      canPurchaseCustom: false,
      selectedString: null,
      selectedTensionLbs: null,
      serviceChargeInr: null,
      configuredTotalInr: product.price,
    });

  const handleStringingChange = useCallback(
    (next: CustomStringingSelection) => {
      setStringingSelection(next);
    },
    []
  );

  // PIN-code delivery serviceability check
  const [pincode, setPincode] = useState("");
  const [pinStatus, setPinStatus] = useState<{
    type: "ok" | "error";
    text: string;
    shippingText?: string;
    codText?: string;
  } | null>(null);
  const [pinChecking, setPinChecking] = useState(false);

  // Sticky mobile CTA visibility tracking
  const primaryActionsRef = useRef<HTMLDivElement>(null);
  const [showStickyMobileBar, setShowStickyMobileBar] = useState(false);

  useEffect(() => {
    const updateStickyVisibility = () => {
      const el = primaryActionsRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setShowStickyMobileBar(rect.bottom < 72);
    };
    const raf = window.requestAnimationFrame(updateStickyVisibility);
    window.addEventListener("scroll", updateStickyVisibility, { passive: true });
    window.addEventListener("resize", updateStickyVisibility, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("scroll", updateStickyVisibility);
      window.removeEventListener("resize", updateStickyVisibility);
    };
  }, []);

  useEffect(() => {
    recordProductView(product.slug);
  }, [product.slug, recordProductView]);

  // Preserve valid colour & size query handoff when arriving from Quick View
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paramColour = params.get("colour")?.trim();
    const paramSize = params.get("size")?.trim();
    const validColour = paramColour
      ? product.colours.find(
          (c) => c.name.toLowerCase() === paramColour.toLowerCase()
        )?.name
      : undefined;
    const validSize = paramSize
      ? product.sizes.find(
          (s) => s.label.toLowerCase() === paramSize.toLowerCase() && s.inStock
        )?.label
      : undefined;
    if (!validColour && !validSize) return;
    const raf = window.requestAnimationFrame(() => {
      if (validColour) setSelectedColour(validColour);
      if (validSize) setSelectedSize(validSize);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [product.colours, product.sizes]);

  useEffect(() => {
    let active = true;
    fetch(`/api/products/${product.slug}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (active && json?.product) {
          setLiveMeta(json.product as LiveProductMeta);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [product.slug]);

  const liveVariants = liveMeta?.variants ?? null;

  const activeVariant = useMemo(() => {
    if (!liveVariants || liveVariants.length === 0 || !selectedSize) {
      return null;
    }
    return (
      liveVariants.find(
        (v) =>
          v.colourName === selectedColour && v.sizeLabel === selectedSize
      ) ?? null
    );
  }, [liveVariants, selectedColour, selectedSize]);

  const activeColourObj =
    product.colours.find((c) => c.name === selectedColour) ?? product.colours[0];

  // Genuine deduplicated gallery images only (colour-specific prioritized when selected)
  const galleryImages = useMemo(() => {
    const candidates = [
      activeColourObj?.front,
      activeColourObj?.back,
      product.front,
      product.back,
      ...(product.gallery ?? []),
      ...(liveMeta?.images ?? []),
    ].filter((src): src is string => Boolean(src && src.trim().length > 0));
    return Array.from(new Set(candidates));
  }, [activeColourObj, liveMeta?.images, product.back, product.front, product.gallery]);

  const priceInr = activeVariant
    ? (activeVariant.pricePaise / 100)
    : product.price;

  const compareAtInr =
    product.compareAtPrice && product.compareAtPrice > priceInr
      ? product.compareAtPrice
      : liveMeta?.compareAtPricePaise &&
        (liveMeta.compareAtPricePaise / 100) > priceInr
      ? (liveMeta.compareAtPricePaise / 100)
      : null;

  const savingsInr =
    compareAtInr && compareAtInr > priceInr ? compareAtInr - priceInr : null;

  const discountPct =
    savingsInr && compareAtInr
      ? Math.round((savingsInr / compareAtInr) * 100)
      : null;

  const sizeOptions: Array<
    ProductSizeOptionState & { existsInColour: boolean }
  > = useMemo(() => {
    const hasColourVariants =
      Boolean(
        liveVariants?.some((v) => v.colourName === selectedColour)
      );
    return product.sizes.map((s) => {
      const matchedVar = liveVariants?.find(
        (v) => v.colourName === selectedColour && v.sizeLabel === s.label
      );
      const existsInColour =
        !liveVariants || !hasColourVariants ? true : Boolean(matchedVar);
      return {
        label: s.label,
        existsInColour,
        inStock: existsInColour
          ? matchedVar
            ? matchedVar.availableOnline > 0
            : s.inStock
          : false,
        availableOnline: matchedVar?.availableOnline ?? null,
      };
    });
  }, [product.sizes, liveVariants, selectedColour]);

  const selectedSizeState = sizeOptions.find((s) => s.label === selectedSize);
  const availableStock = activeVariant ? activeVariant.availableOnline : null;
  const maxAllowedQty = availableStock !== null ? Math.max(1, availableStock) : 20;
  const effectiveMaxQty =
    product.category === "racquets" &&
    stringingSelection.mode === "custom" &&
    stringingSelection.canPurchaseCustom &&
    stringingSelection.selectedString
      ? Math.min(
          maxAllowedQty,
          Math.max(1, stringingSelection.selectedString.availableOnline)
        )
      : maxAllowedQty;
  const clampedQuantity = Math.max(1, Math.min(quantity, effectiveMaxQty));

  const customBlocked =
    product.category === "racquets" &&
    stringingSelection.mode === "custom" &&
    !stringingSelection.canPurchaseCustom;

  const sizeRequiredMissing =
    product.sizes.length > 0 && (!selectedSize || !selectedSizeState?.existsInColour);

  const inStockForSelection =
    !sizeRequiredMissing &&
    (selectedSizeState ? selectedSizeState.inStock : product.inStock) &&
    (availableStock === null ? product.inStock : availableStock > 0);

  const isLowStock =
    inStockForSelection &&
    availableStock !== null &&
    availableStock > 0 &&
    typeof activeVariant?.lowStockThreshold === "number" &&
    availableStock <= activeVariant.lowStockThreshold;

  const isDraftPreview = product.badges.includes("PREVIEW · DRAFT");
  const isShowcaseOnly = product.badges.includes("IN-STORE ONLY");
  const isNonPurchasable = isDraftPreview || isShowcaseOnly;
  const canPurchase = !isNonPurchasable && !customBlocked && inStockForSelection;

  const effectivePriceInr =
    product.category === "racquets" &&
    stringingSelection.mode === "custom" &&
    stringingSelection.canPurchaseCustom
      ? stringingSelection.configuredTotalInr
      : priceInr;

  const handleColourChange = (colourName: string) => {
    setSelectedColour(colourName);
    setActiveImgIdx(0);
    setActionError(null);

    if (liveVariants && selectedSize) {
      const hasForColour = liveVariants.some((v) => v.colourName === colourName);
      if (hasForColour) {
        const match = liveVariants.find(
          (v) => v.colourName === colourName && v.sizeLabel === selectedSize
        );
        if (!match || match.availableOnline <= 0) {
          // Do not silently assign an arbitrary unavailable variant
          setSelectedSize("");
        } else {
          setQuantity((q) => Math.min(q, match.availableOnline));
        }
      }
    }
  };

  const handleSizeSelect = (label: string) => {
    setSelectedSize(label);
    setActionError(null);
    const nextMatch = liveVariants?.find(
      (v) => v.colourName === selectedColour && v.sizeLabel === label
    );
    if (nextMatch && nextMatch.availableOnline > 0) {
      setQuantity((q) => Math.min(q, nextMatch.availableOnline));
    }
  };

  const handleAdd = async (goToCart = false) => {
    if (submittingRef.current || submitting) return;
    if (sizeRequiredMissing) {
      setActionError("Please select an available variant option before continuing.");
      return;
    }
    if (customBlocked) {
      setActionError(
        "Custom pre-stringing is unavailable online. Switch to Standard racket to continue."
      );
      return;
    }
    if (!inStockForSelection) {
      setActionError("The selected configuration is currently out of stock.");
      return;
    }
    if (availableStock !== null && clampedQuantity > availableStock) {
      setQuantity(Math.max(1, availableStock));
      setActionError(`Only ${availableStock} unit(s) available for this variant.`);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setActionError(null);
    if (goToCart) setBuyingNow(true);

    try {
      let verifiedVariantId = activeVariant?.id;
      let verifiedSku = activeVariant?.sku;
      let verifiedRacketPriceInr = priceInr;
      let maxRacketQty = maxAllowedQty;

      // Authoritative live inventory & price check on the server before adding to bag
      const prodRes = await fetch(
        `/api/products/${encodeURIComponent(product.slug)}`
      ).catch(() => null);

      if (!prodRes) {
        setActionError("Could not verify live stock. Please try again.");
        setBuyingNow(false);
        return;
      }
      if (prodRes.status === 404) {
        setActionError("This product is currently unavailable.");
        setBuyingNow(false);
        return;
      }
      if (!prodRes.ok) {
        setActionError("Could not verify live stock. Please try again.");
        setBuyingNow(false);
        return;
      }

      const prodJson = await prodRes.json().catch(() => null);
      if (prodJson?.product) {
        setLiveMeta(prodJson.product as LiveProductMeta);
        const serverVariants = Array.isArray(prodJson.product.variants)
          ? prodJson.product.variants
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
              (verifiedSku && v.sku === verifiedSku) ||
              (v.colourName === selectedColour &&
                (!selectedSize || v.sizeLabel === selectedSize))
          );
          if (!match || !match.inStock || (match.availableOnline ?? 0) <= 0) {
            setActionError(
              "Selected variant just went out of stock. Choose another option."
            );
            setBuyingNow(false);
            return;
          }
          if ((match.availableOnline ?? 0) < clampedQuantity) {
            setQuantity(Math.max(1, match.availableOnline));
            setActionError(
              `Only ${match.availableOnline} unit(s) available for this variant.`
            );
            setBuyingNow(false);
            return;
          }
          verifiedVariantId = match.id ?? verifiedVariantId;
          verifiedSku = match.sku ?? verifiedSku;
          verifiedRacketPriceInr =
            typeof match.pricePaise === "number"
              ? (match.pricePaise / 100)
              : verifiedRacketPriceInr;
          maxRacketQty = Math.max(1, match.availableOnline ?? maxAllowedQty);
        }
      }

      let verifiedStringing:
        | {
            mode: "custom";
            stringSlug: string;
            stringVariantId?: string;
            stringSku?: string;
            stringName: string;
            stringGauge?: string;
            stringPrice: number;
            tensionLbs: number | null;
            serviceCharge: number | null;
          }
        | undefined;

      let verifiedUnitTotalInr = verifiedRacketPriceInr;
      let maxByString = maxRacketQty;

      if (
        product.category === "racquets" &&
        stringingSelection.mode === "custom" &&
        stringingSelection.canPurchaseCustom &&
        stringingSelection.selectedString
      ) {
        const qs = new URLSearchParams({ slug: product.slug });
        if (selectedSize && selectedSize !== "Standard") {
          qs.set("size", selectedSize);
        }
        const strRes = await fetch(
          `/api/stringing/options?${qs.toString()}`
        ).catch(() => null);
        const strJson = strRes?.ok ? await strRes.json().catch(() => null) : null;
        if (!strJson || !strJson.serviceAvailable) {
          setActionError(
            "Custom stringing is currently unavailable online. Switch to Standard racket to continue."
          );
          setBuyingNow(false);
          return;
        }
        const liveStrings = Array.isArray(strJson.strings) ? strJson.strings : [];
        const matchedStr = liveStrings.find(
          (s: { slug?: string }) =>
            s.slug === stringingSelection.selectedString?.slug
        );
        if (!matchedStr || !matchedStr.inStock || matchedStr.availableOnline <= 0) {
          setActionError(
            `${stringingSelection.selectedString.name} just went out of stock. Select another string.`
          );
          setBuyingNow(false);
          return;
        }
        if (clampedQuantity > matchedStr.availableOnline) {
          setQuantity(Math.max(1, matchedStr.availableOnline));
          setActionError(
            `Only ${matchedStr.availableOnline} unit(s) of ${matchedStr.name} available.`
          );
          setBuyingNow(false);
          return;
        }
        const liveTensions: number[] = Array.isArray(strJson.tensionOptionsLbs)
          ? strJson.tensionOptionsLbs
          : [];
        if (
          !stringingSelection.selectedTensionLbs ||
          !liveTensions.includes(stringingSelection.selectedTensionLbs)
        ) {
          setActionError(
            "Selected tension is not supported for this variant. Choose an available tension."
          );
          setBuyingNow(false);
          return;
        }

        const stringPriceInr = Math.round((matchedStr.pricePaise ?? 0) / 100);
        const serviceChargeInr =
          typeof strJson.serviceChargePaise === "number"
            ? (strJson.serviceChargePaise / 100)
            : stringingSelection.serviceChargeInr ?? 0;

        verifiedUnitTotalInr =
          verifiedRacketPriceInr + stringPriceInr + serviceChargeInr;
        maxByString = Math.min(maxRacketQty, Math.max(1, matchedStr.availableOnline));

        verifiedStringing = {
          mode: "custom",
          stringSlug: matchedStr.slug,
          stringVariantId: matchedStr.variantId,
          stringSku: matchedStr.sku,
          stringName: matchedStr.name,
          stringGauge: matchedStr.thickness,
          stringPrice: stringPriceInr,
          tensionLbs: stringingSelection.selectedTensionLbs,
          serviceCharge: serviceChargeInr,
        };
      }

      addToBag({
        slug: product.slug,
        variantId: verifiedVariantId,
        sku: verifiedSku,
        category: product.category,
        name: product.name,
        brand: product.brand,
        price: verifiedUnitTotalInr,
        racketPrice: verifiedRacketPriceInr,
        image: galleryImages[0] || product.front || "",
        size: selectedSize || "Standard",
        colour: selectedColour,
        quantity: Math.min(clampedQuantity, maxByString),
        ...(verifiedStringing ? { stringing: verifiedStringing } : {}),
      });

      if (goToCart) {
        router.push("/checkout");
        return;
      }
      setAdded(true);
      window.setTimeout(() => setAdded(false), 2400);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handlePinCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = pincode.trim();
    if (!/^\d{6}$/.test(trimmed)) {
      setPinStatus({
        type: "error",
        text: "Enter a valid 6-digit Indian PIN code.",
      });
      return;
    }
    setPinChecking(true);
    try {
      const res = await fetch(
        `/api/checkout/options?pincode=${encodeURIComponent(trimmed)}`
      );
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        setPinStatus({
          type: "error",
          text:
            json?.error ||
            "Could not verify PIN code serviceability right now.",
        });
        return;
      }
      if (json.serviceable === false) {
        setPinStatus({
          type: "error",
          text:
            json.unavailableReason ||
            `Delivery is currently unavailable for PIN ${trimmed}.`,
        });
        return;
      }
      const freeThresholdInr = Math.round(
        (json.freeShippingThresholdPaise ?? 499900) / 100
      );
      const stdShippingInr = Math.round(
        (json.defaultShippingPaise ?? 14900) / 100
      );
      const orderSubtotal = effectivePriceInr * clampedQuantity;
      const qualifiesFree = orderSubtotal >= freeThresholdInr;
      const shippingText = qualifiesFree
        ? `Free shipping (order qualifies above ${formatINR(freeThresholdInr)})`
        : `Shipping ${formatINR(stdShippingInr)} (free above ${formatINR(freeThresholdInr)})`;
      const codText = json.codEligibleForPincode
        ? `Cash on Delivery available up to ${formatINR(
            Math.round((json.codMaxOrderPaise ?? 1500000) / 100)
          )}`
        : "Prepaid UPI, cards & net banking only for this PIN code";

      setPinStatus({
        type: "ok",
        text: `Estimated delivery in ${json.estimatedDays} business days`,
        shippingText,
        codText,
      });
    } catch {
      setPinStatus({
        type: "error",
        text: "Unable to check delivery availability right now.",
      });
    } finally {
      setPinChecking(false);
    }
  };

  // Essential specs positioned cleanly ABOVE variant selection
  const essentialSpecs = useMemo(() => {
    const items: Array<{ label: string; value: string; icon: "weight" | "balance" | "flex" | "shoe" | "bag" }> = [];
    if (product.category === "racquets") {
      if (product.specs.weight) {
        const pickedWeight = selectedSize.match(/\b([2-6]U)\b/i)?.[1]?.toUpperCase();
        const defaultWeight = product.specs.weight.match(/\b([2-6]U)\b/i)?.[1]?.toUpperCase();
        const weightDisplay =
          pickedWeight && defaultWeight && pickedWeight !== defaultWeight
            ? pickedWeight
            : product.specs.weight;
        items.push({ label: "Weight", value: weightDisplay, icon: "weight" });
      }
      if (product.specs.balance) {
        items.push({
          label: "Balance",
          value: normalizeTechnicalTerm(product.specs.balance),
          icon: "balance",
        });
      }
      if (product.specs.flex) {
        items.push({
          label: "Flexibility",
          value: normalizeTechnicalTerm(product.specs.flex),
          icon: "flex",
        });
      }
    } else if (product.category === "shoes") {
      if (product.specs.weight) {
        items.push({ label: "Weight", value: product.specs.weight, icon: "weight" });
      }
      if (product.specs.balance) {
        items.push({ label: "Court profile", value: product.specs.balance, icon: "shoe" });
      }
      if (product.specs.flex) {
        items.push({ label: "Chassis", value: product.specs.flex, icon: "flex" });
      }
    } else if (product.category === "bags") {
      const cap = selectedSize || product.sizes[0]?.label;
      if (cap) items.push({ label: "Capacity", value: cap, icon: "bag" });
      if (product.specs.balance) {
        items.push({ label: "Compartments", value: product.specs.balance, icon: "flex" });
      }
      if (product.specs.weight) {
        items.push({ label: "Weight", value: product.specs.weight, icon: "weight" });
      }
    } else if (
      product.category === "accessories" &&
      product.specs.accessoryGroup === "Shuttles"
    ) {
      const material = selectedColour.includes("/")
        ? selectedColour.split("/")[0].trim()
        : product.specs.flex;
      if (material) items.push({ label: "Material", value: material, icon: "flex" });
      if (selectedSize) items.push({ label: "Speed", value: selectedSize, icon: "balance" });
      if (product.specs.weight) items.push({ label: "Pack", value: product.specs.weight, icon: "bag" });
    } else {
      if (product.specs.weight) {
        items.push({ label: "Spec", value: product.specs.weight, icon: "weight" });
      }
      if (product.specs.balance) {
        items.push({ label: "Profile", value: product.specs.balance, icon: "balance" });
      }
      if (product.specs.flex) {
        items.push({ label: "Build", value: product.specs.flex, icon: "flex" });
      }
    }
    return items.slice(0, 3);
  }, [product, selectedColour, selectedSize]);

  // Same-category alternative recommendations strictly from live database catalogue
  const relatedProducts = useMemo(() => {
    return initialRelatedProducts.filter((p) => p.slug !== product.slug).slice(0, 4);
  }, [initialRelatedProducts, product.slug]);

  const liveSlugSet = useMemo(
    () => (liveAvailableSlugs ? new Set(liveAvailableSlugs) : null),
    [liveAvailableSlugs]
  );

  const fallbackSpecLine = [
    product.specs.weight,
    product.specs.balance,
    product.specs.flex,
  ]
    .filter((v) => Boolean(v && v.trim()))
    .join(" · ");

  const productDescription =
    product.description ||
    liveMeta?.description?.trim() ||
    `${product.name}${fallbackSpecLine ? ` (${fallbackSpecLine})` : ""}${product.specs.level ? `, suited for ${product.specs.level.toLowerCase()} play` : ""}.`;

  const conciseIntro = useMemo(
    () => getConciseIntro(productDescription),
    [productDescription]
  );

  const breadcrumbCat = getBreadcrumbCategory(product);

  const anyModalOpen =
    galleryFullscreenOpen ||
    Boolean(quickViewProduct) ||
    compareOpen ||
    fitFinderOpen ||
    sizeGuideOpen ||
    apparelGuideOpen;

  useEffect(() => {
    if (!fitFinderOpen && !sizeGuideOpen && !apparelGuideOpen) return;
    const release = acquireScrollLock();
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      release();
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [fitFinderOpen, sizeGuideOpen, apparelGuideOpen, acquireScrollLock]);

  useEffect(() => {
    if (!apparelGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setApparelGuideOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [apparelGuideOpen]);

  const sizeLabelHeading =
    product.category === "shoes"
      ? "Shoe size (UK)"
      : product.category === "racquets"
      ? "Weight & grip size"
      : product.category === "bags"
      ? "Capacity"
      : product.category === "accessories" &&
        product.specs.accessoryGroup === "Shuttles"
      ? "Speed"
      : "Size";

  return (
    <div className="w-full max-w-[1580px] mx-auto px-3.5 sm:px-6 lg:px-10 pt-[56px] sm:pt-[52px] md:pt-[44px] lg:pt-[48px] space-y-10 sm:space-y-12 pb-16 md:pb-0">
      {/* 1. Minimal Breadcrumb Navigation */}
      <nav
        aria-label="Breadcrumb"
        className="flex items-center gap-1.5 text-[12px] text-[#475569]"
      >
        <TransitionLink
          href="/"
          className="hover:text-[#111C28] transition-colors"
        >
          Home
        </TransitionLink>
        <ChevronRight size={12} aria-hidden="true" className="shrink-0" />
        <TransitionLink
          href={breadcrumbCat.href}
          className="hover:text-[#111C28] transition-colors"
        >
          {breadcrumbCat.label}
        </TransitionLink>
        <ChevronRight size={12} aria-hidden="true" className="shrink-0" />
        <span className="text-[#111C28] font-medium truncate">
          {product.name}
        </span>
      </nav>

      {/* 2. Two-Column Product Gallery (~54%) & Purchase Panel (~46%) */}
      <div className="grid grid-cols-1 md:grid-cols-[54fr_46fr] gap-6 lg:gap-10 xl:gap-12 items-start">
        {/* Left Column: Clean Gallery */}
        <ProductGallery
          product={product}
          images={galleryImages}
          activeIndex={activeImgIdx}
          selectedColour={selectedColour}
          isWishlisted={isWishlisted}
          onSelectIndex={setActiveImgIdx}
          onToggleWishlist={() => toggleWishlist(product.slug)}
          onFullscreenChange={setGalleryFullscreenOpen}
        />

        {/* Right Column: Purchase Panel */}
        <div className="w-full flex flex-col gap-5">
          {/* Identity, Availability, Pricing & Concise Intro */}
          <div className="space-y-2.5 pb-5 border-b border-[#111C28]/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12.5px] font-medium text-[#475569]">
                {[product.brand, product.series].filter(Boolean).join(" · ")}
              </span>
              {(() => {
                const previewPhys = isDraftPreview
                  ? activeVariant?.previewPhysicalStock ??
                    liveMeta?.variants?.reduce((s, v) => s + (v.previewPhysicalStock ?? 0), 0) ??
                    0
                  : null;
                return (
                  <span
                    className={`inline-flex items-center gap-1.5 text-[11.5px] font-semibold px-2.5 py-0.5 rounded-full ${
                      isNonPurchasable
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : isLowStock
                        ? "bg-amber-50 text-amber-800 border border-amber-200"
                        : inStockForSelection
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-[#F2F4F7] text-[#475569] border border-[#111C28]/10"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isNonPurchasable
                          ? "bg-amber-500"
                          : isLowStock
                          ? "bg-amber-500"
                          : inStockForSelection
                          ? "bg-emerald-600"
                          : "bg-[#94A3B8]"
                      }`}
                      aria-hidden="true"
                    />
                    {isShowcaseOnly
                      ? "In-store only"
                      : isDraftPreview
                      ? previewPhys === 0 || previewPhys === null
                        ? "Out of stock"
                        : previewPhys === 1
                        ? "Only 1 left"
                        : previewPhys === 2
                        ? "Only 2 left"
                        : `Stock: ${previewPhys} units`
                      : isLowStock && availableStock !== null && availableStock <= 2
                      ? `Only ${availableStock} left`
                      : isLowStock
                      ? "Low stock"
                      : inStockForSelection && availableStock !== null
                      ? `${availableStock} in stock`
                      : inStockForSelection
                      ? "In stock"
                      : "Out of stock"}
                  </span>
                );
              })()}
            </div>

            <h1
              className="text-[26px] sm:text-[32px] lg:text-[36px] font-bold tracking-[-0.028em] leading-[1.1] text-[#111C28]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              {product.name}
            </h1>

            {reviewSummary &&
              reviewSummary.totalReviews > 0 &&
              reviewSummary.averageRating !== null && (
                <a
                  href="#customer-reviews"
                  className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#475569] hover:text-[#111C28] transition-colors"
                >
                  <Star size={14} className="fill-[#111C28] text-[#111C28]" />
                  <span className="font-semibold tabular-nums text-[#111C28]">
                    {reviewSummary.averageRating.toFixed(1)}
                  </span>
                  <span>
                    ({reviewSummary.totalReviews} review
                    {reviewSummary.totalReviews === 1 ? "" : "s"})
                  </span>
                </a>
              )}

            {/* Pricing Hierarchy */}
            <div className="pt-1 space-y-1">
              <div className="flex items-baseline flex-wrap gap-2.5">
                <span className="text-[26px] sm:text-[28px] font-bold tracking-[-0.02em] text-[#111C28] tabular-nums leading-none">
                  {formatINR(priceInr)}
                </span>
                {compareAtInr && (
                  <span className="text-[15px] text-[#64748B] line-through tabular-nums leading-none">
                    {formatINR(compareAtInr)}
                  </span>
                )}
                {savingsInr && savingsInr > 0 && (
                  <span className="inline-flex items-center text-[12px] font-semibold px-2.5 py-0.5 rounded-full bg-[#162332]/8 text-[#162332] border border-[#162332]/15 tabular-nums">
                    Save {formatINR(savingsInr)}
                    {discountPct ? ` (${discountPct}% OFF)` : ""}
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#64748B]">
                Inclusive of all taxes
              </p>
            </div>

            {conciseIntro && (
              <p className="text-[14px] text-[#475569] leading-[1.6] pt-1">
                {conciseIntro}
              </p>
            )}
          </div>

          {/* Essential Specifications Strip (Placed ABOVE Variant Selection) */}
          {essentialSpecs.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5 rounded-xl border border-[#111C28]/10 bg-[#F7F8FA] p-3.5">
              {essentialSpecs.map((item) => (
                <div key={item.label} className="min-w-0 space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#475569]">
                    {item.icon === "weight" && <Weight size={12} aria-hidden="true" />}
                    {item.icon === "balance" && <Scale size={12} aria-hidden="true" />}
                    {item.icon === "flex" && <Zap size={12} aria-hidden="true" />}
                    {item.icon === "shoe" && <Layers size={12} aria-hidden="true" />}
                    {item.icon === "bag" && <Package size={12} aria-hidden="true" />}
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="text-[13px] font-semibold text-[#111C28] block truncate">
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Variant Selection */}
          <div className="space-y-4">
            {product.colours.length > 0 && (
              <div className="space-y-2">
                <span className="text-[13px] font-semibold text-[#111C28] block">
                  Colour:{" "}
                  <span className="font-normal text-[#475569]">
                    {selectedColour}
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {product.colours.map((c) => {
                    const selected = c.name === selectedColour;
                    return (
                      <button
                        key={c.name}
                        type="button"
                        aria-label={`Select colour ${c.name}`}
                        aria-pressed={selected}
                        onClick={() => handleColourChange(c.name)}
                        className={`h-9 inline-flex items-center gap-2 px-3.5 rounded-full border text-[12.5px] font-medium transition-colors cursor-pointer ${
                          selected
                            ? "border-[#162332] bg-[#162332] text-white"
                            : "border-[#111C28]/18 bg-white text-[#111C28] hover:border-[#111C28]"
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                          style={{ backgroundColor: c.hex }}
                        />
                        <span>{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {product.sizes.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#111C28]">
                    {sizeLabelHeading}
                    {selectedSize ? (
                      <span className="font-normal text-[#475569]">
                        {" "}
                        · {selectedSize}
                      </span>
                    ) : null}
                  </span>

                  {product.category === "shoes" && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setFitFinderOpen(true)}
                        className="text-[12px] font-semibold text-[#111C28] underline underline-offset-4 hover:opacity-75 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Footprints size={13} />
                        <span>Find my size</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSizeGuideOpen(true)}
                        className="text-[12px] font-medium text-[#475569] hover:text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Ruler size={13} />
                        <span>Size chart</span>
                      </button>
                    </div>
                  )}

                  {product.category === "apparel" && (
                    <button
                      type="button"
                      onClick={() => setApparelGuideOpen(true)}
                      className="text-[12px] font-medium text-[#475569] hover:text-[#111C28] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Ruler size={13} />
                      <span>Size &amp; fit guide</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {sizeOptions.map((s) => {
                    const footCm =
                      product.category === "shoes"
                        ? SHOE_UK_TO_CM[s.label]
                        : undefined;
                    const active = selectedSize === s.label;
                    const disabled = !s.existsInColour || !s.inStock;
                    const statusHint = !s.existsInColour
                      ? "Unavailable in selected colour"
                      : isShowcaseOnly
                      ? "In-store only (online ordering coming soon)"
                      : isDraftPreview
                      ? "Draft preview (non-purchasable)"
                      : !s.inStock
                      ? "Out of stock"
                      : "In stock";
                    return (
                      <button
                        key={s.label}
                        type="button"
                        title={statusHint}
                        aria-label={`${s.label}${footCm ? ` (${footCm})` : ""} — ${statusHint}`}
                        aria-pressed={active}
                        disabled={disabled}
                        onClick={() => handleSizeSelect(s.label)}
                        className={`h-10 px-3.5 rounded-xl border text-[12.5px] font-medium transition-colors ${
                          !s.existsInColour
                            ? "border-dashed border-[#111C28]/15 bg-[#F7F8FA] text-[#94A3B8] cursor-not-allowed"
                            : !s.inStock
                            ? "border-[#111C28]/10 bg-[#F2F4F7] text-[#94A3B8] line-through cursor-not-allowed"
                            : active
                            ? "bg-[#162332] text-white border-[#162332] font-semibold cursor-pointer"
                            : "bg-white text-[#111C28] border-[#111C28]/20 hover:border-[#111C28] cursor-pointer"
                        }`}
                      >
                        {s.label}
                        {footCm ? ` · ${footCm}` : ""}
                      </button>
                    );
                  })}
                </div>

                {sizeRequiredMissing && (
                  <p className="text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    Select an available option above for {selectedColour}.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Custom Stringing Configurator (Rackets only) */}
          {product.category === "racquets" && (
            <div id="custom-stringing" className="scroll-mt-28">
              <StringingConfigurator
                key={product.slug}
                product={product}
                racketPriceInr={priceInr}
                quantity={clampedQuantity}
                selectedColour={selectedColour}
                selectedSize={selectedSize || "Select option"}
                variantSupportsStringing={inStockForSelection}
                onChange={handleStringingChange}
              />
            </div>
          )}

          {/* Purchase Actions (Single Wishlist kept in Gallery) */}
          <div ref={primaryActionsRef} className="space-y-2.5 pt-1">
            <div className="flex items-center gap-2.5">
              {/* Quantity Control */}
              <div className="h-11 inline-flex items-center border border-[#111C28]/20 rounded-xl bg-white px-1 gap-0.5 shrink-0">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={clampedQuantity <= 1 || !canPurchase || submitting}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#111C28]/75 hover:bg-[#F7F8FA] hover:text-[#111C28] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Minus size={14} strokeWidth={1.85} />
                </button>
                <span className="text-[13.5px] font-semibold tabular-nums w-6 text-center text-[#111C28]">
                  {clampedQuantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={
                    clampedQuantity >= effectiveMaxQty ||
                    !canPurchase ||
                    submitting
                  }
                  onClick={() =>
                    setQuantity((q) => Math.min(effectiveMaxQty, q + 1))
                  }
                  className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#111C28]/75 hover:bg-[#F7F8FA] hover:text-[#111C28] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Plus size={14} strokeWidth={1.85} />
                </button>
              </div>

              {/* Primary Add to bag */}
              <button
                type="button"
                disabled={!canPurchase || buyingNow || submitting}
                onClick={() => handleAdd(false)}
                className={`flex-1 h-11 px-5 rounded-xl text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  added
                    ? "bg-emerald-700 text-white"
                    : canPurchase
                    ? "bg-[#162332] text-white hover:bg-[#0B131C] cursor-pointer"
                    : "bg-[#E2E8F0] text-[#475569] cursor-not-allowed"
                }`}
              >
                {submitting && !buyingNow ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>Verifying stock...</span>
                  </>
                ) : added ? (
                  <>
                    <Check size={16} strokeWidth={2.2} />
                    <span>Added to bag</span>
                  </>
                ) : customBlocked ? (
                  <span>Select Standard racket above</span>
                ) : sizeRequiredMissing ? (
                  <span>Select variant above</span>
                ) : isShowcaseOnly ? (
                  <span>In-store only</span>
                ) : isDraftPreview ? (
                  <span>Preview only</span>
                ) : !inStockForSelection ? (
                  <span>Out of stock</span>
                ) : (
                  <>
                    <ShoppingBag size={16} strokeWidth={1.9} />
                    <span>Add to bag</span>
                  </>
                )}
              </button>
            </div>

            {/* Secondary Buy now + Compare */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!canPurchase || buyingNow || submitting}
                onClick={() => handleAdd(true)}
                className="sm:col-span-2 h-11 px-5 rounded-xl border border-[#111C28]/25 bg-white text-[#111C28] hover:border-[#111C28] hover:bg-[#F7F8FA] disabled:opacity-45 disabled:cursor-not-allowed text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {buyingNow ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Proceeding to checkout...</span>
                  </>
                ) : (
                  <span>Buy now</span>
                )}
              </button>

              <button
                type="button"
                aria-pressed={isCompared(product.slug)}
                onClick={() => toggleCompare(product.slug)}
                className={`h-11 px-4 rounded-xl border text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isCompared(product.slug)
                    ? "border-[#162332] bg-[#162332] text-white"
                    : "border-[#111C28]/25 bg-white text-[#111C28] hover:border-[#111C28] hover:bg-[#F7F8FA]"
                }`}
              >
                <GitCompareArrows size={14} />
                <span>
                  {isCompared(product.slug) ? "Added to compare" : "Compare"}
                </span>
              </button>
            </div>

            {compareLimitNotice && (
              <div
                role="status"
                className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 flex items-center justify-between gap-2 text-[12px] text-amber-950"
              >
                <span>{compareLimitNotice}</span>
                <button
                  type="button"
                  onClick={clearCompareLimitNotice}
                  aria-label="Dismiss compare limit notice"
                  className="p-0.5 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {actionError && (
              <p
                role="alert"
                className="text-[12.5px] text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2"
              >
                {actionError}
              </p>
            )}

            {added && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center justify-between text-[12.5px] text-emerald-800">
                <span>Added {product.name} to your bag.</span>
                <TransitionLink
                  href="/cart"
                  className="font-semibold underline underline-offset-2 shrink-0"
                >
                  View bag →
                </TransitionLink>
              </div>
            )}
          </div>

          {/* Delivery Availability Checker */}
          <form
            onSubmit={handlePinCheck}
            className="rounded-xl border border-[#111C28]/10 bg-white p-4 space-y-2.5"
          >
            <label
              htmlFor="pdp-pincode"
              className="text-[13px] font-semibold text-[#111C28] flex items-center gap-2"
            >
              <Truck size={15} className="text-[#162332]" />
              <span>Check delivery availability</span>
            </label>
            <div className="flex gap-2">
              <input
                id="pdp-pincode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pincode}
                onChange={(e) => {
                  setPincode(e.target.value);
                  if (pinStatus) setPinStatus(null);
                }}
                placeholder="Enter 6-digit PIN (e.g. 560038)"
                className="flex-1 h-10 border border-[#111C28]/20 rounded-xl px-3.5 text-[13px] text-[#111C28] bg-white focus:outline-none focus:border-[#162332]"
              />
              <button
                type="submit"
                disabled={pinChecking}
                className="h-10 px-5 rounded-xl bg-[#162332] text-white hover:bg-[#0B131C] disabled:opacity-50 text-[12.5px] font-semibold transition-colors shrink-0 cursor-pointer"
              >
                {pinChecking ? "Checking..." : "Check"}
              </button>
            </div>
            {pinStatus && (
              <div
                aria-live="polite"
                className={`text-[12.5px] leading-relaxed pt-0.5 space-y-0.5 ${
                  pinStatus.type === "error"
                    ? "text-red-700"
                    : "text-[#111C28]"
                }`}
              >
                <p
                  className={
                    pinStatus.type === "ok" ? "font-semibold text-emerald-700" : ""
                  }
                >
                  {pinStatus.text}
                </p>
                {pinStatus.shippingText && (
                  <p className="text-[12px] text-[#475569]">
                    {pinStatus.shippingText}
                  </p>
                )}
                {pinStatus.codText && (
                  <p className="text-[12px] text-[#475569]">
                    {pinStatus.codText}
                  </p>
                )}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* 3 & 4. Product Details Tabs (Specifications [Default], Description, Key features) + Shipping & Returns */}
      <ProductDetailsTabs
        product={product}
        liveMeta={liveMeta}
        selectedColour={selectedColour}
        selectedSize={selectedSize}
        selectedSku={activeVariant?.sku ?? null}
        description={productDescription}
      />

      {/* 5. Customer Reviews */}
      <ProductReviewsSection
        productSlug={product.slug}
        productName={product.name}
        onSummaryChange={setReviewSummary}
      />

      {/* 6. Recommended Products (Reusing CollectionProductCard, 4 per desktop row) */}
      {relatedProducts.length > 0 && (
        <section
          aria-labelledby="recommended-products-heading"
          className="pt-8 border-t border-[#111C28]/10 space-y-5"
        >
          <div className="flex items-end justify-between gap-4">
            <h2
              id="recommended-products-heading"
              className="text-[22px] sm:text-[26px] font-bold tracking-[-0.02em] text-[#111C28]"
              style={{
                fontFamily: 'var(--font-inter-tight), "Inter Tight", sans-serif',
              }}
            >
              You may also like
            </h2>

            <TransitionLink
              href={breadcrumbCat.href}
              className="text-[12.5px] font-semibold text-[#111C28] hover:underline underline-offset-4 transition-colors"
            >
              View all {breadcrumbCat.label.toLowerCase()} →
            </TransitionLink>
          </div>

          <div className="grid grid-cols-1 min-[375px]:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 items-stretch">
            {relatedProducts.map((rel) => (
              <CollectionProductCard
                key={rel.slug}
                product={rel}
                isWishlisted={wishlistSlugs.includes(rel.slug)}
                isCompared={isCompared(rel.slug)}
                onToggleWishlist={toggleWishlist}
                onToggleCompare={toggleCompare}
                onQuickView={(fallback) => setQuickViewProduct(fallback)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 7. Recently Viewed */}
      <RecentlyViewedSection
        excludeSlug={product.slug}
        liveAvailableSlugs={liveSlugSet}
      />

      {/* Compact Sticky Mobile Purchase Bar (Shown only after scrolling past CTA, hidden when modals or compare bar are open) */}
      {showStickyMobileBar && !anyModalOpen && compareSlugs.length === 0 && (
        <div
          aria-label="Quick mobile purchase bar"
          className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur border-t border-[#111C28]/12 px-4 py-2.5 flex items-center justify-between gap-3 shadow-[0_-4px_16px_rgba(17,28,40,0.06)]"
        >
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-[#111C28] truncate">
              {product.name}
            </p>
            <p className="text-[14px] font-bold text-[#111C28] tabular-nums">
              {formatINR(effectivePriceInr)}
            </p>
          </div>
          <button
            type="button"
            disabled={!canPurchase || buyingNow || submitting}
            onClick={() => handleAdd(false)}
            className={`h-10 px-4 rounded-xl text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${
              added
                ? "bg-emerald-700 text-white"
                : canPurchase
                ? "bg-[#162332] text-white"
                : "bg-[#E2E8F0] text-[#475569]"
            }`}
          >
            {added ? (
              <>
                <Check size={14} />
                <span>Added</span>
              </>
            ) : customBlocked ? (
              <span>Select Standard</span>
            ) : sizeRequiredMissing ? (
              <span>Select variant</span>
            ) : isShowcaseOnly ? (
              <span>In-store only</span>
            ) : isDraftPreview ? (
              <span>Preview only</span>
            ) : !inStockForSelection ? (
              <span>Out of stock</span>
            ) : (
              <>
                <ShoppingBag size={14} />
                <span>Add to bag</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Shoe Fit Modals */}
      {product.category === "shoes" && (
        <>
          <ShoeFitFinderModal
            open={fitFinderOpen}
            product={product}
            activeColourName={selectedColour}
            activeImage={galleryImages[0] || product.front || ""}
            sizeOptions={sizeOptions}
            onClose={() => setFitFinderOpen(false)}
            onSelectSize={handleSizeSelect}
          />
          <ShoeSizeGuideModal
            open={sizeGuideOpen}
            product={product}
            sizeOptions={sizeOptions}
            onClose={() => setSizeGuideOpen(false)}
            onOpenFitFinder={() => setFitFinderOpen(true)}
          />
        </>
      )}

      {/* Apparel Size & Fit Guide Dialog */}
      {product.category === "apparel" && apparelGuideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${product.brand} apparel size and fit guide`}
          onClick={() => setApparelGuideOpen(false)}
          className="fixed inset-0 z-[120] bg-[#0B131C]/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl bg-white border border-[#111C28]/12 p-5 sm:p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#111C28]/10 pb-3.5">
              <div>
                <p className="text-[11px] font-medium text-[#475569]">
                  {product.brand} Apparel Fit Guide
                </p>
                <h2 className="text-[18px] font-bold text-[#111C28] mt-0.5">
                  {product.name}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close apparel size guide"
                onClick={() => setApparelGuideOpen(false)}
                className="w-8 h-8 rounded-full border border-[#111C28]/15 flex items-center justify-center text-[#111C28] hover:bg-[#162332] hover:text-white transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-3 text-[13px] text-[#475569] leading-relaxed">
              <div className="rounded-xl bg-[#F7F8FA] border border-[#111C28]/10 p-3.5 space-y-1.5">
                <p className="font-semibold text-[#111C28]">
                  Available options &amp; stock
                </p>
                <div className="flex flex-wrap gap-2">
                  {sizeOptions.map((s) => (
                    <span
                      key={s.label}
                      className={`px-2.5 py-1 rounded-lg border text-[12px] font-medium ${
                        s.inStock
                          ? "bg-white border-[#111C28]/15 text-[#111C28]"
                          : "bg-[#F2F4F7] border-[#111C28]/10 text-[#94A3B8] line-through"
                      }`}
                    >
                      {s.label} ·{" "}
                      {isShowcaseOnly
                        ? "In-store only"
                        : isDraftPreview
                        ? "Preview only"
                        : s.inStock
                        ? "In stock"
                        : "Out of stock"}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-[#111C28]">Fit &amp; fabric notes</p>
                <p>
                  Constructed with {product.specs.weight} fabric ({product.specs.balance}, {product.specs.flex}) tailored for {product.specs.level.toLowerCase()} court movement. Choose your usual athletic size for standard room across the shoulders, or select sock sizes by exact foot length in centimetres.
                </p>
              </div>

              <div className="space-y-1">
                <p className="font-semibold text-[#111C28]">Care instructions</p>
                <p>
                  Machine wash cold on a gentle cycle with similar colours. Do not bleach, iron prints directly, or tumble dry on high heat.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick View Drawer */}
      <QuickViewDrawer
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
